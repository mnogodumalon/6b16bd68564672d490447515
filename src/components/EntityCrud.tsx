/**
 * EntityCrud — pre-generated CRUD + overlay plumbing for the dashboard.
 * Compose it; NEVER re-roll dialog state, submit handlers, an overlay stack
 * or a RecordOverlayHost in the page — this file owns all of it.
 *
 * API at a glance:
 *   const data = useDashboardData();
 *   const crud = useEntityCrud(data, {
 *     // optional — the ONE semantic slot on the overlay: the record's next
 *     // workflow step. Return undefined for types without one.
 *     footer: (top) => top.type === 'gaeste'
 *       ? { label: …, onClick: () => … }
 *       : undefined,
 *   });
 *
 *   `top.type` is the SAME camelCase key as `crud.<entity>` — one spelling
 *   per entity, everywhere in this API.
 *   …
 *   crud.gaeste.openCreate({ …defaults })   // create dialog, prefilled — defaults are
 *                                       // shape-tolerant: bare lookup keys / record ids are fine
 *   crud.gaeste.openEdit(record)            // edit dialog (recordId + defaults wired)
 *   crud.gaeste.openDetail(record)          // record overlay — pass the RAW record,
 *                                       // enrichment is resolved inside
 *   crud.overlay                         // RecordOverlayStack<OverlayItem> for drills:
 *                                       // push / pop / replace / close
 *   crud.enriched.gaeste              // the display-ready array for EVERY entity —
 *                                       // Enriched* where relations exist, the raw array
 *                                       // otherwise. Reuse these; never call enrich*()
 *                                       // in the page, and never guess which entity has
 *                                       // one: they all do.
 *   {crud.surfaces}                      // render ONCE at the end of the page JSX:
 *                                       // all entity dialogs + the overlay host
 *
 * Built in (do NOT re-implement): optimistic update + Rückgängig counter-write
 * on edit, fetchAll-on-error, edit-from-overlay, and per-entity overlay bodies
 * (RecordHeader + <{Entity}Details> with every relation reachable and the
 * contextual "+" prefilled; list-field back-references additionally get a
 * "choose existing" picker that links an EXISTING record — built in, do not
 * re-roll). Drag writes (onEventDrop/onCardMove) stay YOURS:
 * optimistic setter first, PATCH in background, undoToast with counter-write.
 *
 * Overlay content per entity (the host renders these — you never compose
 * Details blocks yourself):
 *   gaeste: gast_firstname, gast_lastname, email, telefon, strasse, hausnummer, plz, ort, …  ·  ← reservierungen (list + contextual +)
 *   zimmer: zimmernummer, kategorie, etage, max_personen, preis_nacht, ausstattung, beschreibung  ·  ← reservierungen (list + contextual +)
 *   reservierungen: gast, zimmer, anreise, abreise, anzahl_erwachsene, anzahl_kinder, zusatzleistungen, status, …  ·  → gaeste · → zimmer
 */
import { useState, useMemo, type ReactNode } from 'react';
import type { Gaeste, Zimmer, Reservierungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { enrichReservierungen } from '@/lib/enrich';
import type { EnrichedReservierungen } from '@/types/enriched';
import { useDashboardData } from '@/hooks/useDashboardData';
import {
  useRecordOverlayStack, RecordOverlayHost, RecordHeader,
  type RecordOverlayStack,
} from '@/components/widgets/RecordView';
import { GaesteDialog, type GaesteDialogDefaults } from '@/components/dialogs/GaesteDialog';
import { GaesteDetails } from '@/components/details/GaesteDetails';
import { ZimmerDialog, type ZimmerDialogDefaults } from '@/components/dialogs/ZimmerDialog';
import { ZimmerDetails } from '@/components/details/ZimmerDetails';
import { ReservierungenDialog, type ReservierungenDialogDefaults } from '@/components/dialogs/ReservierungenDialog';
import { ReservierungenDetails } from '@/components/details/ReservierungenDetails';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { t, appLabel } from '@/i18n';
import { undoToast } from '@/lib/polish';
import { usePermissions } from '@/lib/permissions';
import { toast } from 'sonner';
import { syncDoorsAfterWrite } from '@/lib/publicDoors';
import { displayNameOf, displayPart } from '@/lib/journey/rules';
import { formatDate } from '@/lib/formatters';

// The overlay union — one branch per entity, `record` typed the way the data
// flows: Enriched* where enrichment exists, the raw record type otherwise.
// The host resolves enrichment itself; pages pass raw records everywhere.
export type OverlayItem =
  | { type: 'gaeste'; record: Gaeste }
  | { type: 'zimmer'; record: Zimmer }
  | { type: 'reservierungen'; record: EnrichedReservierungen };

/** The useDashboardData() return — pass it in, never re-fetch inside. */
export type EntityCrudData = ReturnType<typeof useDashboardData>;

export interface EntityCrudOptions {
  /** Per-type overlay footer — the record's next workflow step. */
  /** The action may return a sentence — the reason the step was NOT taken; the overlay shows it under the button. */
  footer?: (top: OverlayItem) => ReactNode | { label: ReactNode; onClick: () => void | string | Promise<void | string> } | undefined;
  placement?: 'side' | 'center';
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

export interface EntityCrudApi<TRecord, TDefaults> {
  /** Open the create dialog, optionally prefilled (shape-tolerant defaults). */
  openCreate: (defaults?: TDefaults) => void;
  /** Open the edit dialog for a record (recordId + defaults are wired). */
  openEdit: (record: TRecord) => void;
  /** Open the record overlay (raw record is fine — enrichment resolved inside). */
  openDetail: (record: TRecord) => void;
  /** May the signed-in user create/change records of this list? (the
   *  platform's rights — show a „+ Neu“ only when true; openCreate/openEdit
   *  refuse with a notice otherwise). */
  canWrite: boolean;
}

export interface EntityCrud {
  /** The overlay stack for drills: push / pop / replace / close. */
  overlay: RecordOverlayStack<OverlayItem>;
  /** Render ONCE at the end of the page JSX — all dialogs + the overlay host. */
  surfaces: ReactNode;
  gaeste: EntityCrudApi<Gaeste, GaesteDialogDefaults>;
  zimmer: EntityCrudApi<Zimmer, ZimmerDialogDefaults>;
  reservierungen: EntityCrudApi<Reservierungen, ReservierungenDialogDefaults>;
  /** The display-ready array per entity: Enriched* where an enrich function
   *  exists, the raw array otherwise. One key per entity so no page has to
   *  know which is which. Reuse these; never re-enrich in the page. */
  enriched: { gaeste: Gaeste[]; zimmer: Zimmer[]; reservierungen: EnrichedReservierungen[] };
}

export function useEntityCrud(data: EntityCrudData, options?: EntityCrudOptions): EntityCrud {
  const overlay = useRecordOverlayStack<OverlayItem>();
  // the platform's rights of the signed-in user (lib/permissions.ts) — unknown = allowed
  const perms = usePermissions();
  const refuse = () => { toast.error(t('perm_denied_title'), { description: t('perm_denied_desc') }); };
  const [gaesteDialog, setGaesteDialog] = useState<{ defaults?: GaesteDialogDefaults; editing?: Gaeste } | null>(null);
  const [zimmerDialog, setZimmerDialog] = useState<{ defaults?: ZimmerDialogDefaults; editing?: Zimmer } | null>(null);
  const [reservierungenDialog, setReservierungenDialog] = useState<{ defaults?: ReservierungenDialogDefaults; editing?: Reservierungen } | null>(null);
  const enrichedReservierungen = useMemo(() => enrichReservierungen(data.reservierungen, { gaesteMap: data.gaesteMap, zimmerMap: data.zimmerMap }), [data.reservierungen, data.gaesteMap, data.zimmerMap]);

  function detailGaeste(record: Gaeste, push = false) {
    const item: OverlayItem = { type: 'gaeste', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitGaeste(fields: Gaeste['fields']) {
    const editing = gaesteDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setGaeste(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateGaesteEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('gaeste')} — ${t('crud_updated')}`, async () => {
        data.setGaeste(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateGaesteEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('gaeste', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createGaesteEntry(fields);
      undoToast(`${appLabel('gaeste')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('gaeste', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailZimmer(record: Zimmer, push = false) {
    const item: OverlayItem = { type: 'zimmer', record };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitZimmer(fields: Zimmer['fields']) {
    const editing = zimmerDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setZimmer(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateZimmerEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('zimmer')} — ${t('crud_updated')}`, async () => {
        data.setZimmer(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateZimmerEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('zimmer', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createZimmerEntry(fields);
      undoToast(`${appLabel('zimmer')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('zimmer', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  function detailReservierungen(record: Reservierungen, push = false) {
    const rec = enrichedReservierungen.find(r => r.record_id === record.record_id);
    if (!rec) return;
    const item: OverlayItem = { type: 'reservierungen', record: rec };
    if (push) overlay.push(item); else overlay.replace(item);
  }

  async function submitReservierungen(fields: Reservierungen['fields']) {
    const editing = reservierungenDialog?.editing;
    if (editing) {
      const prev = editing;
      data.setReservierungen(list => list.map(r => (r.record_id === editing.record_id ? { ...r, fields } : r)));
      try {
        await LivingAppsService.updateReservierungenEntry(editing.record_id, fields);
      } catch (err) {
        data.fetchAll();
        throw err;
      }
      undoToast(`${appLabel('reservierungen')} — ${t('crud_updated')}`, async () => {
        data.setReservierungen(list => list.map(r => (r.record_id === prev.record_id ? prev : r)));
        try { await LivingAppsService.updateReservierungenEntry(prev.record_id, prev.fields); } catch { data.fetchAll(); }
      });
      void syncDoorsAfterWrite('reservierungen', editing.record_id, fields as Record<string, unknown>);
    } else {
      const made = await LivingAppsService.createReservierungenEntry(fields);
      undoToast(`${appLabel('reservierungen')} — ${t('crud_created')}`);
      // EF-51: a new parent record gets its pair of doors right away (the record's own link)
      const madeId = (made as { id?: string; record_id?: string } | undefined)?.id ?? (made as { record_id?: string } | undefined)?.record_id;
      if (madeId) void syncDoorsAfterWrite('reservierungen', madeId, fields as Record<string, unknown>).then(r => { if (!r.ok) toast.error(r.message ? `${t('door_failed')}: ${r.message}` : t('door_failed_later')); });
      data.fetchAll();
    }
  }

  const surfaces = (
    <>
      <GaesteDialog
        open={gaesteDialog !== null}
        onClose={() => setGaesteDialog(null)}
        onSubmit={submitGaeste}
        defaultValues={gaesteDialog?.defaults}
        recordId={gaesteDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Gaeste']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Gaeste']}
      />
      <ZimmerDialog
        open={zimmerDialog !== null}
        onClose={() => setZimmerDialog(null)}
        onSubmit={submitZimmer}
        defaultValues={zimmerDialog?.defaults}
        recordId={zimmerDialog?.editing?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Zimmer']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Zimmer']}
      />
      <ReservierungenDialog
        open={reservierungenDialog !== null}
        onClose={() => setReservierungenDialog(null)}
        onSubmit={submitReservierungen}
        defaultValues={reservierungenDialog?.defaults}
        recordId={reservierungenDialog?.editing?.record_id}
        gaesteList={data.gaeste}
        zimmerList={data.zimmer}
        enablePhotoScan={AI_PHOTO_SCAN['Reservierungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Reservierungen']}
      />
      <RecordOverlayHost
        overlay={overlay}
        placement={options?.placement}
        size={options?.size}
        footer={options?.footer}
        render={(top) => {
          if (top.type === 'gaeste') {
            return (
              <>
                <RecordHeader title={displayNameOf('gaeste', top.record.fields as Record<string, unknown>) || appLabel('gaeste')} subtitle={undefined} />
                <GaesteDetails
                  record={top.record}
                  reservierungenList={data.reservierungen}
                  onOpenReservierungen={(r) => detailReservierungen(r, true)}
                  onAddReservierungen={perms.canWrite('reservierungen') ? () => setReservierungenDialog({ defaults: { gast: createRecordUrl(APP_IDS.GAESTE, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'zimmer') {
            return (
              <>
                <RecordHeader title={displayNameOf('zimmer', top.record.fields as Record<string, unknown>) || appLabel('zimmer')} subtitle={undefined} />
                <ZimmerDetails
                  record={top.record}
                  reservierungenList={data.reservierungen}
                  onOpenReservierungen={(r) => detailReservierungen(r, true)}
                  onAddReservierungen={perms.canWrite('reservierungen') ? () => setReservierungenDialog({ defaults: { zimmer: createRecordUrl(APP_IDS.ZIMMER, top.record.record_id) } }) : undefined}
                />
              </>
            );
          }
          if (top.type === 'reservierungen') {
            return (
              <>
                <RecordHeader title={displayNameOf('reservierungen', top.record.fields as Record<string, unknown>) || appLabel('reservierungen')} subtitle={top.record.fields.anreise ? formatDate(top.record.fields.anreise) : undefined} />
                <ReservierungenDetails
                  record={top.record}
                  gaesteList={data.gaeste}
                  onOpenGaeste={(r) => detailGaeste(r, true)}
                  zimmerList={data.zimmer}
                  onOpenZimmer={(r) => detailZimmer(r, true)}
                />
              </>
            );
          }
          return null;
        }}
        canEdit={(top) => {
          if (top.type === 'gaeste') return perms.canWrite('gaeste');
          if (top.type === 'zimmer') return perms.canWrite('zimmer');
          if (top.type === 'reservierungen') return perms.canWrite('reservierungen');
          return true;
        }}
        onEdit={(top) => {
          overlay.close();
          if (top.type === 'gaeste') setGaesteDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'zimmer') setZimmerDialog({ editing: top.record, defaults: top.record.fields });
          if (top.type === 'reservierungen') setReservierungenDialog({ editing: top.record, defaults: top.record.fields });
        }}
      />
    </>
  );

  return {
    overlay,
    surfaces,
    gaeste: {
      openCreate: (defaults?: GaesteDialogDefaults) => (perms.canWrite('gaeste') ? setGaesteDialog({ defaults }) : refuse()),
      openEdit: (record: Gaeste) => (perms.canWrite('gaeste') ? setGaesteDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Gaeste) => detailGaeste(record, false),
      canWrite: perms.canWrite('gaeste'),
    },
    zimmer: {
      openCreate: (defaults?: ZimmerDialogDefaults) => (perms.canWrite('zimmer') ? setZimmerDialog({ defaults }) : refuse()),
      openEdit: (record: Zimmer) => (perms.canWrite('zimmer') ? setZimmerDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Zimmer) => detailZimmer(record, false),
      canWrite: perms.canWrite('zimmer'),
    },
    reservierungen: {
      openCreate: (defaults?: ReservierungenDialogDefaults) => (perms.canWrite('reservierungen') ? setReservierungenDialog({ defaults }) : refuse()),
      openEdit: (record: Reservierungen) => (perms.canWrite('reservierungen') ? setReservierungenDialog({ editing: record, defaults: record.fields }) : refuse()),
      openDetail: (record: Reservierungen) => detailReservierungen(record, false),
      canWrite: perms.canWrite('reservierungen'),
    },
    enriched: { gaeste: data.gaeste, zimmer: data.zimmer, reservierungen: enrichedReservierungen },
  };
}
