import type { Gaeste, Reservierungen } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import {
  RecordSection, RecordField, RecordRelation, RecordAttachments,
} from '@/components/widgets/RecordView';
import { t, appLabel, fieldLabel } from '@/i18n';
import { SatelliteSection } from '@/components/SatelliteSection';
import { usePermissions } from '@/lib/permissions';
import { displayNameOf, displayPart } from '@/lib/journey/rules';

export interface GaesteDetailsProps {
  /** Der Record — enriched oder roh; alle Felder werden hier gerendert. */
  record: Gaeste;
  /** 1:N „Reservierungen" (gast): VOLLE Liste — der Block filtert auf diesen Record. */
  reservierungenList: Reservierungen[];
  /** Zeilen-Klick → overlay.push auf das Reservierungen-Detail (nie der Edit-Dialog). */
  onOpenReservierungen: (record: Reservierungen) => void;
  /** Kontextuelles „+": öffnet den Reservierungen-Dialog mit diesem Record vorgesetzt. */
  onAddReservierungen?: () => void;
}

export function GaesteDetails({
  record,
  reservierungenList,
  onOpenReservierungen,
  onAddReservierungen,
}: GaesteDetailsProps) {
  // attachments are a write to this record — read-only without the platform right
  const perms = usePermissions();
  return (
    <>
      <RecordSection title={t('details')} cols={2}>
        <RecordField label={fieldLabel('gaeste', 'gast_firstname')} value={record.fields.gast_firstname} format="text" />
        <RecordField label={fieldLabel('gaeste', 'gast_lastname')} value={record.fields.gast_lastname} format="text" />
        <RecordField label={fieldLabel('gaeste', 'email')} value={record.fields.email} format="email" />
        <RecordField label={fieldLabel('gaeste', 'telefon')} value={record.fields.telefon} format="text" />
        <RecordField label={fieldLabel('gaeste', 'strasse')} value={record.fields.strasse} format="text" />
        <RecordField label={fieldLabel('gaeste', 'hausnummer')} value={record.fields.hausnummer} format="text" />
        <RecordField label={fieldLabel('gaeste', 'plz')} value={record.fields.plz} format="text" />
        <RecordField label={fieldLabel('gaeste', 'ort')} value={record.fields.ort} format="text" />
        <RecordField label={fieldLabel('gaeste', 'land')} value={record.fields.land} format="text" />
        <RecordField label={fieldLabel('gaeste', 'bemerkungen')} value={record.fields.bemerkungen} format="longtext" className="md:col-span-2" />
      </RecordSection>

      <SatelliteSection
        title={appLabel('reservierungen')}
        items={reservierungenList.filter(r => extractRecordId(r.fields.gast) === record.record_id)}
        map={r => ({ name: displayNameOf('reservierungen', r.fields as Record<string, unknown>) || appLabel('reservierungen'), meta: displayPart(r.fields.anreise) })}
        onOpen={onOpenReservierungen}
        onAdd={onAddReservierungen}
        getKey={r => r.record_id}
      />

      <RecordAttachments appId={APP_IDS.GAESTE} recordId={record.record_id} readOnly={!perms.canWrite('gaeste')} />
    </>
  );
}
