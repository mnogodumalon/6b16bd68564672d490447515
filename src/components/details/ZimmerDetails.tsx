import type { Zimmer, Reservierungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface ZimmerDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Zimmer;
  /** 1:N „Reservierungen" (zimmer): VOLLE Liste — der Block filtert auf diesen Record. */
  reservierungenList: Reservierungen[];
  /** Zeilen-Klick → overlay.push auf das Reservierungen-Detail (nie der Edit-Dialog). */
  onOpenReservierungen: (record: Reservierungen) => void;
  /** Kontextuelles „+": öffnet den Reservierungen-Dialog mit diesem Record vorgesetzt. */
  onAddReservierungen?: () => void;
}

export function ZimmerDetails({
  record,
  reservierungenList,
  onOpenReservierungen,
  onAddReservierungen,
}: ZimmerDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('zimmer', 'zimmernummer')} value={record.fields.zimmernummer} format="text" />
        <RecordField label={fieldLabel('zimmer', 'kategorie')} value={record.fields.kategorie} format="pill" />
        <RecordField label={fieldLabel('zimmer', 'etage')} value={record.fields.etage} format="text" />
        <RecordField label={fieldLabel('zimmer', 'max_personen')} value={record.fields.max_personen} format="text" />
        <RecordField label={fieldLabel('zimmer', 'preis_nacht')} value={record.fields.preis_nacht} format="text" />
        <RecordField label={fieldLabel('zimmer', 'ausstattung')} value={Array.isArray(record.fields.ausstattung) ? record.fields.ausstattung.map((v: unknown) => (v && typeof v === 'object' && 'label' in v) ? (v as {label: unknown}).label : v).join(', ') : null} format="text" />
        <RecordField label={fieldLabel('zimmer', 'beschreibung')} value={record.fields.beschreibung} format="longtext" className="md:col-span-2" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('reservierungen')}
        items={reservierungenList.filter(r => extractRecordId(r.fields.zimmer) === record.record_id)}
        map={r => ({ name: displayNameOf('reservierungen', r.fields as Record<string, unknown>) || appLabel('reservierungen'), meta: displayPart(r.fields.anreise) })}
        onOpen={onOpenReservierungen}
        onAdd={onAddReservierungen}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.ZIMMER} recordId={record.record_id} readOnly={!perms.canWrite('zimmer')} />
    </>
  );
}
