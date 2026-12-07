import type { Reservierungen, Gaeste, Zimmer } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf } from '@/lib/journey/rules';

export interface ReservierungenDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Reservierungen;
  /** N:1-Ziel „Gaeste": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  gaesteList: Gaeste[];
  /** Klick auf die Gaeste-Relation → overlay.push auf dessen Detail. */
  onOpenGaeste?: (record: Gaeste) => void;
  /** N:1-Ziel „Zimmer": volle Liste (Hook-Array) — der Block löst Name + Schlüsselfelder selbst auf. */
  zimmerList: Zimmer[];
  /** Klick auf die Zimmer-Relation → overlay.push auf dessen Detail. */
  onOpenZimmer?: (record: Zimmer) => void;
}

export function ReservierungenDetails({
  record,
  gaesteList,
  onOpenGaeste,
  zimmerList,
  onOpenZimmer,
}: ReservierungenDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  const gastTarget = gaesteList.find(r => r.record_id === extractRecordId(record.fields.gast));
  const zimmerTarget = zimmerList.find(r => r.record_id === extractRecordId(record.fields.zimmer));
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('reservierungen', 'anreise')} value={record.fields.anreise} format="date" />
        <RecordField label={fieldLabel('reservierungen', 'abreise')} value={record.fields.abreise} format="date" />
        <RecordField label={fieldLabel('reservierungen', 'anzahl_erwachsene')} value={record.fields.anzahl_erwachsene} format="text" />
        <RecordField label={fieldLabel('reservierungen', 'anzahl_kinder')} value={record.fields.anzahl_kinder} format="text" />
        <RecordField label={fieldLabel('reservierungen', 'zusatzleistungen')} value={Array.isArray(record.fields.zusatzleistungen) ? record.fields.zusatzleistungen.map((v: unknown) => (v && typeof v === 'object' && 'label' in v) ? (v as {label: unknown}).label : v).join(', ') : null} format="text" />
        <RecordField label={fieldLabel('reservierungen', 'status')} value={record.fields.status} format="pill" />
        <RecordField label={fieldLabel('reservierungen', 'zahlungsart')} value={record.fields.zahlungsart} format="pill" />
        <RecordField label={fieldLabel('reservierungen', 'anmerkungen')} value={record.fields.anmerkungen} format="longtext" className="md:col-span-2" />
      </RecordSection>

      {/* N:1 — verknüpfte Records: IMMER klickbar, nie eine Text-Sackgasse. */}
      <RecordSection title={t('relations')} cols={2}>
        <RecordRelation
          label={fieldLabel('reservierungen', 'gast')}
          name={gastTarget ? (displayNameOf('gaeste', gastTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={[gastTarget?.fields.email, gastTarget?.fields.telefon].filter(Boolean).join(' · ') || undefined}
          onClick={gastTarget && onOpenGaeste ? () => onOpenGaeste!(gastTarget!) : undefined}
        />
        <RecordRelation
          label={fieldLabel('reservierungen', 'zimmer')}
          name={zimmerTarget ? (displayNameOf('zimmer', zimmerTarget.fields as Record<string, unknown>) || '—') : '—'}
          meta={undefined}
          onClick={zimmerTarget && onOpenZimmer ? () => onOpenZimmer!(zimmerTarget!) : undefined}
        />
      </RecordSection>

      <RecordAttachments appId={APP_IDS.RESERVIERUNGEN} recordId={record.record_id} readOnly={!perms.canWrite('reservierungen')} />
    </>
  );
}
