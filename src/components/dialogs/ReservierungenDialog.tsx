/**
 * ReservierungenDialog — pre-generated create/edit dialog for Reservierungen.
 *
 * Props: open, onClose, onSubmit(fields) => Promise<void>, defaultValues?,
 * recordId? (pass when EDITING — enables the attachments section),
 * gaesteList (full hook array — resolves the Gaeste applookup),
 * zimmerList (full hook array — resolves the Zimmer applookup),
 * enablePhotoScan?, enablePhotoLocation?.
 *
 * defaultValues is SHAPE-TOLERANT and its prop type is the EXPORTED
 * ReservierungenDialogDefaults — NOT the entity field type: lookup fields accept
 * the bare KEY string (or LookupValue), applookup fields the bare record id
 * (or record URL); the dialog normalizes. Type prefill STATE with the export:
 *  ❌ useState<Partial<Reservierungen['fields']>>({ … })   // LookupValue fields reject string prefills (TS2322)
 *  ✓ useState<ReservierungenDialogDefaults | undefined>(undefined)
 */
import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import type { Reservierungen, Gaeste, Zimmer, LookupValue, CreateReservierungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { extractRecordId, createRecordUrl, cleanFieldsForApi, getUserProfile, LivingAppsService } from '@/services/livingAppsService';
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ComputedContext } from '@/config/form-enhancements/types';
import { applyFieldOrder, flattenFieldOrder, applyDefaults, evalComputed, numberInputProps, clampNumberValue, classifyComputed, extractApplookupRefs, mergeApplookupRefs, resolveApplookupRef, dialogLabel, dropHidden } from '@/config/form-enhancements/types';
import { formEnhancements, computedDeps, computedApplookupRefs } from '@/config/form-enhancements/Reservierungen';
import { AttachmentsSection } from '@/components/AttachmentsSection';
import { requiredMessage } from '@/lib/journey/messages';
import { displayNameOf } from '@/lib/journey/rules';
import { t, appLabel, fieldLabel, lookupLabel, localeTag, CURRENCY } from '@/i18n';
import { Textarea } from '@/components/ui/textarea';
import { Combobox } from '@/components/Combobox';
import { GaesteDialog } from '@/components/dialogs/GaesteDialog';
import { ZimmerDialog } from '@/components/dialogs/ZimmerDialog';
import { DatePicker } from '@/components/DatePicker';
import { Checkbox } from '@/components/ui/checkbox';
import { IconAlertCircle, IconCamera, IconChevronDown, IconCircleCheck, IconClipboard, IconFileText, IconLoader2, IconPhotoPlus, IconSparkles, IconUpload, IconX } from '@tabler/icons-react';
import { fileToDataUri, extractFromInput, extractPhotoMeta, reverseGeocode } from '@/lib/ai';
import { lookupKey, lookupKeys } from '@/lib/formatters';

/** Widened prefill type for ReservierungenDialog.defaultValues — see file header. */
export type ReservierungenDialogDefaults = Omit<Reservierungen['fields'], 'zusatzleistungen' | 'status' | 'zahlungsart'> & {
    zusatzleistungen?: (LookupValue | string)[];
    status?: LookupValue | string;
    zahlungsart?: LookupValue | string;
  };

interface ReservierungenDialogProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (fields: Reservierungen['fields']) => Promise<void>;
  /** SHAPE-TOLERANT: lookup fields accept the bare key (string) or the
   *  LookupValue object; applookup fields the bare record id or the full
   *  record URL — the dialog normalizes both. */
  defaultValues?: ReservierungenDialogDefaults;
  /** Record id when editing — enables the attachments section. Omit on create. */
  recordId?: string;
  gaesteList: Gaeste[];
  zimmerList: Zimmer[];
  enablePhotoScan?: boolean;
  enablePhotoLocation?: boolean;
}

// defaultValues are SHAPE-TOLERANT: the dialog resolves bare lookup keys via
// its own options and bare record ids via the field's target app — consumers
// never carry the LookupValue/record-URL shape in their head.
const NORMALIZE_LOOKUPS: Record<string, readonly { key: string; label: string }[]> = {
  zusatzleistungen: LOOKUP_OPTIONS['reservierungen']?.['zusatzleistungen'] ?? [],
  status: LOOKUP_OPTIONS['reservierungen']?.['status'] ?? [],
  zahlungsart: LOOKUP_OPTIONS['reservierungen']?.['zahlungsart'] ?? [],
};
const NORMALIZE_APPLOOKUPS: Record<string, string> = {
  gast: APP_IDS.GAESTE,
  zimmer: APP_IDS.ZIMMER,
};
function normalizeDefaults(values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...values };
  for (const [k, opts] of Object.entries(NORMALIZE_LOOKUPS)) {
    const v = out[k];
    if (typeof v === 'string') out[k] = opts.find(o => o.key === v) ?? { key: v, label: v };
    else if (Array.isArray(v)) out[k] = v.map(x => (typeof x === 'string' ? opts.find(o => o.key === x) ?? { key: x, label: x } : x));
  }
  for (const [k, appId] of Object.entries(NORMALIZE_APPLOOKUPS)) {
    const v = out[k];
    if (typeof v === 'string' && v !== '' && !v.startsWith('http')) out[k] = createRecordUrl(appId, v);
    else if (Array.isArray(v)) out[k] = v.map(x => (typeof x === 'string' && x !== '' && !x.startsWith('http') ? createRecordUrl(appId, x) : x));
  }
  return out;
}

export function ReservierungenDialog({ open, onClose, onSubmit, defaultValues, recordId, gaesteList, zimmerList, enablePhotoScan = true, enablePhotoLocation = true }: ReservierungenDialogProps) {
  const [fields, setFields] = useState<Partial<Reservierungen['fields']>>({});
  const [saving, setSaving] = useState(false);
  const normalizedDefaults = useMemo<Record<string, unknown> | undefined>(
    () => (defaultValues ? normalizeDefaults(defaultValues as Record<string, unknown>) : undefined),
    [defaultValues],
  );
  // Dirty-tracking: in edit-mode the Speichern button is disabled until the
  // user actually changes something. JSON.stringify is good enough for our
  // fields (plain values + LookupValue objects + string arrays).
  const isDirty = useMemo(() => {
    if (!normalizedDefaults) return true;  // create-mode: always allow submit
    try {
      return JSON.stringify(fields) !== JSON.stringify(normalizedDefaults);
    } catch {
      return true;
    }
  }, [fields, normalizedDefaults]);
  // Inline-Create state for "Gaeste" target. The dropdown's
  // "+ Neuer …" option opens a sub-dialog; on submit we POST, add the new
  // record to the local `extraGaeste` list, and select it in
  // the originating Combobox via the captured `createGaesteField`.
  const [createGaesteOpen, setCreateGaesteOpen] = useState(false);
  const [createGaesteInitial, setCreateGaesteInitial] = useState('');
  const [createGaesteField, setCreateGaesteField] = useState<string>('');
  const [extraGaeste, setExtraGaeste] = useState< Gaeste[]>([]);
  const gaesteListAll = useMemo(
    () => [...gaesteList, ...extraGaeste],
    [gaesteList, extraGaeste],
  );
  function openCreateGaeste(fieldKey: string, q: string) {
    setCreateGaesteField(fieldKey);
    setCreateGaesteInitial(q);
    setCreateGaesteOpen(true);
  }
  // Inline-Create state for "Zimmer" target. The dropdown's
  // "+ Neuer …" option opens a sub-dialog; on submit we POST, add the new
  // record to the local `extraZimmer` list, and select it in
  // the originating Combobox via the captured `createZimmerField`.
  const [createZimmerOpen, setCreateZimmerOpen] = useState(false);
  const [createZimmerInitial, setCreateZimmerInitial] = useState('');
  const [createZimmerField, setCreateZimmerField] = useState<string>('');
  const [extraZimmer, setExtraZimmer] = useState< Zimmer[]>([]);
  const zimmerListAll = useMemo(
    () => [...zimmerList, ...extraZimmer],
    [zimmerList, extraZimmer],
  );
  function openCreateZimmer(fieldKey: string, q: string) {
    setCreateZimmerField(fieldKey);
    setCreateZimmerInitial(q);
    setCreateZimmerOpen(true);
  }
  // Fields the plan assigns to a tool (empty without a plan).
  const SYSTEM_ASSIGNED: string[] = [];
  const PLAN_CREATE_PRESETS: Partial<CreateReservierungen> = {"status": "angefragt"};
  const [showErrors, setShowErrors] = useState(false);
  const REQUIRED_FIELDS = ['gast', 'zimmer', 'anreise', 'abreise', 'anzahl_erwachsene', 'status'] as const;
  const missingRequired = REQUIRED_FIELDS.filter(k => {
    const v = (fields as Record<string, unknown>)[k];
    return v == null || v === '' || (Array.isArray(v) && v.length === 0);
  });
  const [aiOpen, setAiOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanSuccess, setScanSuccess] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [usePersonalInfo, setUsePersonalInfo] = useState(() => {
    try { return localStorage.getItem('ai-use-personal-info') === 'true'; } catch { return false; }
  });
  const [showProfileInfo, setShowProfileInfo] = useState(false);
  const [profileData, setProfileData] = useState<Record<string, unknown> | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [aiText, setAiText] = useState('');

  // Computed-field plumbing. Pure no-op when formEnhancements.computed is {}.
  // The number renderer uses computedValues only as a fallback when the user
  // hasn't typed anything — clearing the input always restores the computation.
  // computedContext exposes applookup list props so { kind: 'applookup', ... }
  // operands can resolve to numeric fields on the target record.
  const computedContext = useMemo<ComputedContext>(() => ({
    lookupLists: {
      'gast': gaesteList,
      'zimmer': zimmerList,
    },
  }), [gaesteList, zimmerList, ]);
  const computedValues = useMemo<Record<string, number | null>>(() => {
    let out: Record<string, number | null> = {};
    const entries = Object.entries(formEnhancements.computed);
    for (let i = 0; i < 5; i++) {
      const merged: Record<string, unknown> = { ...(fields as Record<string, unknown>) };
      for (const [k, v] of Object.entries(out)) {
        if (v === null) continue;
        const cur = merged[k];
        if (cur === undefined || cur === null || cur === '') merged[k] = v;
      }
      const next: Record<string, number | null> = {};
      let changed = false;
      for (const [key, spec] of entries) {
        const v = evalComputed(spec, merged, computedContext);
        next[key] = v;
        if (v !== out[key]) changed = true;
      }
      out = next;
      if (!changed) break;
    }
    return out;
  }, [fields, computedContext]);

  useEffect(() => {
    if (open) {
      setFields(applyDefaults({ ...(recordId ? {} : normalizeDefaults(PLAN_CREATE_PRESETS)), ...(normalizedDefaults ?? {}) }, formEnhancements.defaults) as Partial<Reservierungen['fields']>);
      setPreview(null);
      setScanSuccess(false);
      setAiText('');
      setSubmitError(null);
    }
  }, [open, normalizedDefaults]);
  useEffect(() => {
    try { localStorage.setItem('ai-use-personal-info', String(usePersonalInfo)); } catch {}
  }, [usePersonalInfo]);
  async function handleShowProfileInfo() {
    if (showProfileInfo) { setShowProfileInfo(false); return; }
    setProfileLoading(true);
    try {
      const p = await getUserProfile();
      setProfileData(p);
    } catch {
      setProfileData(null);
    } finally {
      setProfileLoading(false);
      setShowProfileInfo(true);
    }
  }

  // Submit errors surface IN the dialog (it is modal — a banner in the page
  // body would be hidden behind it). A consumer onSubmit that THROWS (the
  // documented "throw to prevent closing" validation pattern) lands here:
  // the dialog stays open, nothing is saved, the message is visible.
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (missingRequired.length > 0) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    setSubmitError(null);
    try {
      // Fill empty number slots from computed values; user-typed values always win.
      // CRITICAL: only backend-mapped keys may be backfilled. Virtual computeds
      // (sub-agent invents `_netto`, `_bestellung_gesamtbetrag` etc. for the
      // "Berechnungen" display) have no backend counterpart — writing them
      // triggers a 422 from the Living-Apps API ("field does not exist").
      const merged = { ...fields };
      for (const [key, val] of Object.entries(computedValues)) {
        if (val === null) continue;
        if (!backendFieldSet.has(key)) continue;
        const cur = (merged as Record<string, unknown>)[key];
        if (cur === undefined || cur === null || cur === '') {
          (merged as Record<string, unknown>)[key] = val;
        }
      }
      const clean = cleanFieldsForApi(merged, 'reservierungen');
      await onSubmit(clean as Reservierungen['fields']);
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error && err.message ? err.message : t('submit_error'));
    } finally {
      setSaving(false);
    }
  }

  async function handleAiExtract(file?: File) {
    if (!file && !aiText.trim()) return;
    setScanning(true);
    setScanSuccess(false);
    try {
      let uri: string | undefined;
      let gps: { latitude: number; longitude: number } | null = null;
      let geoAddr = '';
      const parts: string[] = [];
      if (file) {
        const [dataUri, meta] = await Promise.all([fileToDataUri(file), extractPhotoMeta(file)]);
        uri = dataUri;
        if (file.type.startsWith('image/')) setPreview(uri);
        gps = enablePhotoLocation ? meta?.gps ?? null : null;
        if (gps) {
          geoAddr = await reverseGeocode(gps.latitude, gps.longitude);
          parts.push(`Location coordinates: ${gps.latitude}, ${gps.longitude}`);
          if (geoAddr) parts.push(`Reverse-geocoded address: ${geoAddr}`);
        }
        if (meta?.dateTime) {
          parts.push(`Date taken: ${meta.dateTime.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')}`);
        }
      }
      const contextParts: string[] = [];
      if (parts.length) {
        contextParts.push(`<photo-metadata>\nThe following metadata was extracted from the photo\'s EXIF data:\n${parts.join('\n')}\n</photo-metadata>`);
      }
      contextParts.push(`<available-records field="gast" entity="Gäste">\n${JSON.stringify(gaesteList.map(r => ({ record_id: r.record_id, ...r.fields })), null, 2)}\n</available-records>`);
      contextParts.push(`<available-records field="zimmer" entity="Zimmer">\n${JSON.stringify(zimmerList.map(r => ({ record_id: r.record_id, ...r.fields })), null, 2)}\n</available-records>`);
      if (usePersonalInfo) {
        try {
          const profile = await getUserProfile();
          contextParts.push(`<user-profile>\nThe following is the logged-in user\'s personal information. Use this to pre-fill relevant fields like name, email, address, company etc. when appropriate:\n${JSON.stringify(profile, null, 2)}\n</user-profile>`);
        } catch (err) {
          console.warn('Failed to fetch user profile:', err);
        }
      }
      const photoContext = contextParts.length ? contextParts.join('\n') : undefined;
      const schema = `{\n  "gast": string | null, // Display name from Gäste (see <available-records>)\n  "zimmer": string | null, // Display name from Zimmer (see <available-records>)\n  "anreise": string | null, // YYYY-MM-DD\n  "abreise": string | null, // YYYY-MM-DD\n  "anzahl_erwachsene": number | null, // Anzahl Erwachsene\n  "anzahl_kinder": number | null, // Anzahl Kinder\n  "zusatzleistungen": LookupValue[] | null, // Zusatzleistungen (select one or more keys: "fruehstueck" | "halbpension" | "parkplatz" | "haustier" | "flughafentransfer" | "spa_zugang") mapping: fruehstueck=Frühstück, halbpension=Halbpension, parkplatz=Parkplatz, haustier=Haustier, flughafentransfer=Flughafentransfer, spa_zugang=Spa-Zugang\n  "status": LookupValue | null, // Status (select one key: "angefragt" | "bestaetigt" | "eingecheckt" | "ausgecheckt" | "storniert") mapping: angefragt=Angefragt, bestaetigt=Bestätigt, eingecheckt=Eingecheckt, ausgecheckt=Ausgecheckt, storniert=Storniert\n  "zahlungsart": LookupValue | null, // Zahlungsart (select one key: "bar" | "kreditkarte" | "ec_karte" | "ueberweisung") mapping: bar=Bar, kreditkarte=Kreditkarte, ec_karte=EC-Karte, ueberweisung=Überweisung\n  "anmerkungen": string | null, // Anmerkungen\n}`;
      const raw = await extractFromInput<Record<string, unknown>>(schema, {
        dataUri: uri,
        userText: aiText.trim() || undefined,
        photoContext,
        intent: DIALOG_INTENT,
      });
      setFields(prev => {
        const merged = { ...prev } as Record<string, unknown>;
        function matchName(name: string, candidates: string[]): boolean {
          const n = name.toLowerCase().trim();
          return candidates.some(c => c.toLowerCase().includes(n) || n.includes(c.toLowerCase()));
        }
        const applookupKeys = new Set<string>(["gast", "zimmer"]);
        for (const [k, v] of Object.entries(raw)) {
          if (applookupKeys.has(k)) continue;
          if (v != null) merged[k] = v;
        }
        const gastName = raw['gast'] as string | null;
        if (gastName) {
          const gastMatch = gaesteList.find(r => matchName(gastName!, [String(r.fields.gast_firstname ?? '')]));
          if (gastMatch) merged['gast'] = createRecordUrl(APP_IDS.GAESTE, gastMatch.record_id);
        }
        const zimmerName = raw['zimmer'] as string | null;
        if (zimmerName) {
          const zimmerMatch = zimmerList.find(r => matchName(zimmerName!, [String(r.fields.zimmernummer ?? '')]));
          if (zimmerMatch) merged['zimmer'] = createRecordUrl(APP_IDS.ZIMMER, zimmerMatch.record_id);
        }
        return merged as Partial<Reservierungen['fields']>;
      });
      setAiText('');
      setScanSuccess(true);
      setTimeout(() => setScanSuccess(false), 3000);
    } catch (err) {
      console.error(`${t('scan_error')}:`, err);
      alert(err instanceof Error ? err.message : String(err));
    } finally {
      setScanning(false);
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (f) handleAiExtract(f);
    e.target.value = '';
  }

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file && (file.type.startsWith('image/') || file.type === 'application/pdf')) {
      handleAiExtract(file);
    }
  }, []);

  // EDIT is a record, not a prefill: openCreate(defaults) used to read „bearbeiten“
  // (acceptance 4, L-42) because the title keyed on defaultValues
  const DIALOG_INTENT = recordId
    ? (formEnhancements.title?.edit ?? t('edit_entity', { entity: appLabel('reservierungen') }))
    : (formEnhancements.title?.create ?? t('new_entity', { entity: appLabel('reservierungen') }));
  // the dialog's word for a field — the config may rename it (S-3)
  const labelFor = (k: string) => dialogLabel(formEnhancements, k, fieldLabel('reservierungen', k));

  const fieldBlocks: Record<string, React.ReactNode> = {
    'gast': (
      <div key="gast" className="space-y-1.5">
        <Label htmlFor="gast">{labelFor('gast')} <span className="text-destructive" aria-hidden="true">*</span></Label>
        <Combobox
          id="gast"
          placeholder="Welcher Gast?"
          items={gaesteListAll.map(r => ({
            id: r.record_id,
            label: displayNameOf('gaeste', r.fields as Record<string, unknown>) || r.record_id,
          }))}
          value={extractRecordId(fields.gast)}
          onChange={id => setFields(f => ({ ...f, gast: id ? createRecordUrl(APP_IDS.GAESTE, id) : undefined }))}
          onCreateNew={(q) => openCreateGaeste("gast", q)}
          createLabel={t('create_in', { entity: appLabel('gaeste') })}
        />
        {showErrors && !fields.gast && (
          <p className="text-xs text-destructive mt-1" role="alert">{requiredMessage('reservierungen', 'gast')}</p>
        )}
      </div>
    ),
    'zimmer': (
      <div key="zimmer" className="space-y-1.5">
        <Label htmlFor="zimmer">{labelFor('zimmer')} <span className="text-destructive" aria-hidden="true">*</span></Label>
        <Combobox
          id="zimmer"
          placeholder="Welches Zimmer?"
          items={zimmerListAll.map(r => ({
            id: r.record_id,
            label: displayNameOf('zimmer', r.fields as Record<string, unknown>) || r.record_id,
          }))}
          value={extractRecordId(fields.zimmer)}
          onChange={id => setFields(f => ({ ...f, zimmer: id ? createRecordUrl(APP_IDS.ZIMMER, id) : undefined }))}
          onCreateNew={(q) => openCreateZimmer("zimmer", q)}
          createLabel={t('create_in', { entity: appLabel('zimmer') })}
        />
        {showErrors && !fields.zimmer && (
          <p className="text-xs text-destructive mt-1" role="alert">{requiredMessage('reservierungen', 'zimmer')}</p>
        )}
      </div>
    ),
    'anreise': (
      <div key="anreise" className="space-y-1.5">
        <Label htmlFor="anreise">{labelFor('anreise')} <span className="text-destructive" aria-hidden="true">*</span></Label>
        <DatePicker
          id="anreise"
          placeholder="Wann reist der Gast an?"
          mode="date"
          value={fields.anreise ?? null}
          onChange={v => setFields(f => ({ ...f, anreise: v ?? undefined }))}
          required
        />
        {showErrors && !fields.anreise && (
          <p className="text-xs text-destructive mt-1" role="alert">{requiredMessage('reservierungen', 'anreise')}</p>
        )}
      </div>
    ),
    'abreise': (
      <div key="abreise" className="space-y-1.5">
        <Label htmlFor="abreise">{labelFor('abreise')} <span className="text-destructive" aria-hidden="true">*</span></Label>
        <DatePicker
          id="abreise"
          placeholder="Wann reist der Gast ab?"
          mode="date"
          value={fields.abreise ?? null}
          onChange={v => setFields(f => ({ ...f, abreise: v ?? undefined }))}
          required
        />
        {showErrors && !fields.abreise && (
          <p className="text-xs text-destructive mt-1" role="alert">{requiredMessage('reservierungen', 'abreise')}</p>
        )}
      </div>
    ),
    'anzahl_erwachsene': (
      <div key="anzahl_erwachsene" className="space-y-1.5">
        <Label htmlFor="anzahl_erwachsene">{labelFor('anzahl_erwachsene')} <span className="text-destructive" aria-hidden="true">*</span></Label>
        <Input
          id="anzahl_erwachsene"
          type="number"
          inputMode="decimal"
          step="any"
          {...numberInputProps(formEnhancements, 'anzahl_erwachsene')}
          placeholder="z. B. 2"
          value={fields.anzahl_erwachsene !== undefined ? fields.anzahl_erwachsene : (computedValues['anzahl_erwachsene'] ?? '')}
          onChange={e => setFields(f => ({ ...f, anzahl_erwachsene: clampNumberValue(formEnhancements, 'anzahl_erwachsene', e.target.value) }))}
        />
        {showErrors && !fields.anzahl_erwachsene && (
          <p className="text-xs text-destructive mt-1" role="alert">{requiredMessage('reservierungen', 'anzahl_erwachsene')}</p>
        )}
      </div>
    ),
    'anzahl_kinder': (
      <div key="anzahl_kinder" className="space-y-1.5">
        <Label htmlFor="anzahl_kinder">{labelFor('anzahl_kinder')}</Label>
        <Input
          id="anzahl_kinder"
          type="number"
          inputMode="decimal"
          step="any"
          {...numberInputProps(formEnhancements, 'anzahl_kinder')}
          placeholder="z. B. 0"
          value={fields.anzahl_kinder !== undefined ? fields.anzahl_kinder : (computedValues['anzahl_kinder'] ?? '')}
          onChange={e => setFields(f => ({ ...f, anzahl_kinder: clampNumberValue(formEnhancements, 'anzahl_kinder', e.target.value) }))}
        />
      </div>
    ),
    'zusatzleistungen': (
      <div key="zusatzleistungen" className="space-y-1.5">
        <Label htmlFor="zusatzleistungen">{labelFor('zusatzleistungen')}</Label>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Checkbox
              id="zusatzleistungen_fruehstueck"
              checked={lookupKeys(fields.zusatzleistungen).includes('fruehstueck')}
              onCheckedChange={(checked) => {
                setFields(f => {
                  const current = lookupKeys(f.zusatzleistungen);
                  const next = checked ? [...current, 'fruehstueck'] : current.filter(k => k !== 'fruehstueck');
                  return { ...f, zusatzleistungen: next.length ? next as any : undefined };
                });
              }}
            />
            <Label htmlFor="zusatzleistungen_fruehstueck" className="font-normal">{lookupLabel('reservierungen', 'zusatzleistungen', 'fruehstueck') ?? 'Frühstück'}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="zusatzleistungen_halbpension"
              checked={lookupKeys(fields.zusatzleistungen).includes('halbpension')}
              onCheckedChange={(checked) => {
                setFields(f => {
                  const current = lookupKeys(f.zusatzleistungen);
                  const next = checked ? [...current, 'halbpension'] : current.filter(k => k !== 'halbpension');
                  return { ...f, zusatzleistungen: next.length ? next as any : undefined };
                });
              }}
            />
            <Label htmlFor="zusatzleistungen_halbpension" className="font-normal">{lookupLabel('reservierungen', 'zusatzleistungen', 'halbpension') ?? 'Halbpension'}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="zusatzleistungen_parkplatz"
              checked={lookupKeys(fields.zusatzleistungen).includes('parkplatz')}
              onCheckedChange={(checked) => {
                setFields(f => {
                  const current = lookupKeys(f.zusatzleistungen);
                  const next = checked ? [...current, 'parkplatz'] : current.filter(k => k !== 'parkplatz');
                  return { ...f, zusatzleistungen: next.length ? next as any : undefined };
                });
              }}
            />
            <Label htmlFor="zusatzleistungen_parkplatz" className="font-normal">{lookupLabel('reservierungen', 'zusatzleistungen', 'parkplatz') ?? 'Parkplatz'}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="zusatzleistungen_haustier"
              checked={lookupKeys(fields.zusatzleistungen).includes('haustier')}
              onCheckedChange={(checked) => {
                setFields(f => {
                  const current = lookupKeys(f.zusatzleistungen);
                  const next = checked ? [...current, 'haustier'] : current.filter(k => k !== 'haustier');
                  return { ...f, zusatzleistungen: next.length ? next as any : undefined };
                });
              }}
            />
            <Label htmlFor="zusatzleistungen_haustier" className="font-normal">{lookupLabel('reservierungen', 'zusatzleistungen', 'haustier') ?? 'Haustier'}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="zusatzleistungen_flughafentransfer"
              checked={lookupKeys(fields.zusatzleistungen).includes('flughafentransfer')}
              onCheckedChange={(checked) => {
                setFields(f => {
                  const current = lookupKeys(f.zusatzleistungen);
                  const next = checked ? [...current, 'flughafentransfer'] : current.filter(k => k !== 'flughafentransfer');
                  return { ...f, zusatzleistungen: next.length ? next as any : undefined };
                });
              }}
            />
            <Label htmlFor="zusatzleistungen_flughafentransfer" className="font-normal">{lookupLabel('reservierungen', 'zusatzleistungen', 'flughafentransfer') ?? 'Flughafentransfer'}</Label>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="zusatzleistungen_spa_zugang"
              checked={lookupKeys(fields.zusatzleistungen).includes('spa_zugang')}
              onCheckedChange={(checked) => {
                setFields(f => {
                  const current = lookupKeys(f.zusatzleistungen);
                  const next = checked ? [...current, 'spa_zugang'] : current.filter(k => k !== 'spa_zugang');
                  return { ...f, zusatzleistungen: next.length ? next as any : undefined };
                });
              }}
            />
            <Label htmlFor="zusatzleistungen_spa_zugang" className="font-normal">{lookupLabel('reservierungen', 'zusatzleistungen', 'spa_zugang') ?? 'Spa-Zugang'}</Label>
          </div>
        </div>
      </div>
    ),
    'status': (
      <div key="status" className="space-y-1.5">
        <Label htmlFor="status">{labelFor('status')} <span className="text-destructive" aria-hidden="true">*</span></Label>
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.status) === 'angefragt'}
            onClick={() => setFields(f => ({ ...f, status: (lookupKey(f.status) === 'angefragt' ? undefined : 'angefragt') as any }))}
            className={`inline-flex items-center justify-center min-h-9 max-sm:min-h-11 max-sm:px-4 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.status) === 'angefragt'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            {lookupLabel('reservierungen', 'status', 'angefragt') ?? 'Angefragt'}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.status) === 'bestaetigt'}
            onClick={() => setFields(f => ({ ...f, status: (lookupKey(f.status) === 'bestaetigt' ? undefined : 'bestaetigt') as any }))}
            className={`inline-flex items-center justify-center min-h-9 max-sm:min-h-11 max-sm:px-4 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.status) === 'bestaetigt'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            {lookupLabel('reservierungen', 'status', 'bestaetigt') ?? 'Bestätigt'}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.status) === 'eingecheckt'}
            onClick={() => setFields(f => ({ ...f, status: (lookupKey(f.status) === 'eingecheckt' ? undefined : 'eingecheckt') as any }))}
            className={`inline-flex items-center justify-center min-h-9 max-sm:min-h-11 max-sm:px-4 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.status) === 'eingecheckt'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            {lookupLabel('reservierungen', 'status', 'eingecheckt') ?? 'Eingecheckt'}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.status) === 'ausgecheckt'}
            onClick={() => setFields(f => ({ ...f, status: (lookupKey(f.status) === 'ausgecheckt' ? undefined : 'ausgecheckt') as any }))}
            className={`inline-flex items-center justify-center min-h-9 max-sm:min-h-11 max-sm:px-4 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.status) === 'ausgecheckt'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            {lookupLabel('reservierungen', 'status', 'ausgecheckt') ?? 'Ausgecheckt'}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.status) === 'storniert'}
            onClick={() => setFields(f => ({ ...f, status: (lookupKey(f.status) === 'storniert' ? undefined : 'storniert') as any }))}
            className={`inline-flex items-center justify-center min-h-9 max-sm:min-h-11 max-sm:px-4 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.status) === 'storniert'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            {lookupLabel('reservierungen', 'status', 'storniert') ?? 'Storniert'}
          </button>
        </div>
        {showErrors && !fields.status && (
          <p className="text-xs text-destructive mt-1" role="alert">{requiredMessage('reservierungen', 'status')}</p>
        )}
      </div>
    ),
    'zahlungsart': (
      <div key="zahlungsart" className="space-y-1.5">
        <Label htmlFor="zahlungsart">{labelFor('zahlungsart')}</Label>
        <div role="radiogroup" className="flex flex-wrap gap-1.5">
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.zahlungsart) === 'bar'}
            onClick={() => setFields(f => ({ ...f, zahlungsart: (lookupKey(f.zahlungsart) === 'bar' ? undefined : 'bar') as any }))}
            className={`inline-flex items-center justify-center min-h-9 max-sm:min-h-11 max-sm:px-4 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.zahlungsart) === 'bar'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            {lookupLabel('reservierungen', 'zahlungsart', 'bar') ?? 'Bar'}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.zahlungsart) === 'kreditkarte'}
            onClick={() => setFields(f => ({ ...f, zahlungsart: (lookupKey(f.zahlungsart) === 'kreditkarte' ? undefined : 'kreditkarte') as any }))}
            className={`inline-flex items-center justify-center min-h-9 max-sm:min-h-11 max-sm:px-4 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.zahlungsart) === 'kreditkarte'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            {lookupLabel('reservierungen', 'zahlungsart', 'kreditkarte') ?? 'Kreditkarte'}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.zahlungsart) === 'ec_karte'}
            onClick={() => setFields(f => ({ ...f, zahlungsart: (lookupKey(f.zahlungsart) === 'ec_karte' ? undefined : 'ec_karte') as any }))}
            className={`inline-flex items-center justify-center min-h-9 max-sm:min-h-11 max-sm:px-4 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.zahlungsart) === 'ec_karte'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            {lookupLabel('reservierungen', 'zahlungsart', 'ec_karte') ?? 'EC-Karte'}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={lookupKey(fields.zahlungsart) === 'ueberweisung'}
            onClick={() => setFields(f => ({ ...f, zahlungsart: (lookupKey(f.zahlungsart) === 'ueberweisung' ? undefined : 'ueberweisung') as any }))}
            className={`inline-flex items-center justify-center min-h-9 max-sm:min-h-11 max-sm:px-4 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
              lookupKey(fields.zahlungsart) === 'ueberweisung'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-background text-foreground border-input hover:bg-accent'
            }`}
          >
            {lookupLabel('reservierungen', 'zahlungsart', 'ueberweisung') ?? 'Überweisung'}
          </button>
        </div>
      </div>
    ),
    'anmerkungen': (
      <div key="anmerkungen" className="space-y-1.5">
        <Label htmlFor="anmerkungen">{labelFor('anmerkungen')}</Label>
        <Textarea
          id="anmerkungen"
          placeholder="Besondere Wünsche oder Hinweise"
          value={fields.anmerkungen ?? ''}
          onChange={e => setFields(f => ({ ...f, anmerkungen: e.target.value }))}
          rows={3}
        />
      </div>
    ),
  };
  // Fields this dialog never shows: the config's `hidden` and the fields the
  // OVERVIEW changes with its own button (plan.dashboard.writes, how: button —
  // a control, not a form value; S-3). A required field stays visible.
  const DASHBOARD_BUTTON_FIELDS: string[] = [];
  const ALWAYS_SHOWN: string[] = ['gast', 'zimmer', 'anreise', 'abreise', 'anzahl_erwachsene', 'status'];
  // the values the plan's create flow sets itself (fixed:…): preset on create and
  // not asked — the dialog is the record's door, the flow's rule still holds (S-12)
  const HIDDEN = new Set<string>([...(formEnhancements.hidden ?? []), ...DASHBOARD_BUTTON_FIELDS, ...(recordId ? [] : Object.keys(PLAN_CREATE_PRESETS))].filter(k => !ALWAYS_SHOWN.includes(k)));
  const orderedFields = dropHidden(applyFieldOrder(Object.keys(fieldBlocks), formEnhancements.fieldOrder), HIDDEN);
  const orderedFieldsKey = orderedFields.map((it) => typeof it === 'string' ? it : it.row.join('+')).join(',');

  // Render-Modell für Computed-Felder:
  //
  //   • BACKEND-FELDER mit computed-Eintrag (z.B. gesamtpreis bei einer
  //     Katzenpension) bleiben als normales Eingabe-Feld stehen. Der Number-
  //     Input nutzt den computed-Wert als Vorschlag, der User kann jederzeit
  //     überschreiben (clearing → restore computed).
  //   • VIRTUELLE computed-Keys (Eintrag in formEnhancements.computed, ABER
  //     kein passendes Backend-Feld in orderedFields) erscheinen NICHT als
  //     Input, sondern unten als kompakte 'Berechnungen'-Übersicht oder als
  //     Inline-Hint unter dem letzten beitragenden Input.
  const FIELD_LABELS: Record<string, string> = {"gast": "Gast", "zimmer": "Zimmer", "anreise": "Anreisedatum", "abreise": "Abreisedatum", "anzahl_erwachsene": "Anzahl Erwachsene", "anzahl_kinder": "Anzahl Kinder", "zusatzleistungen": "Zusatzleistungen", "status": "Status", "zahlungsart": "Zahlungsart", "anmerkungen": "Anmerkungen"};
  const CURRENCY_KEYS = new Set<string>([]);
  // Applookup-Referenz-Labels: pro applookup-Feld in dieser Form (ownKey)
  // eine Map { lookupKey: label } für ALLE Felder des Target-Schemas. Wird
  // beim Render-Walk gefiltert auf die in der computed-Formel tatsächlich
  // referenzierten lookupKeys (siehe applookupRefs unten).
  const APPLOOKUP_LABELS: Record<string, Record<string, string>> = {"gast": {"gast_firstname": "Vorname", "gast_lastname": "Nachname", "email": "E-Mail", "telefon": "Telefon", "strasse": "Straße", "hausnummer": "Hausnummer", "plz": "Postleitzahl", "ort": "Ort", "land": "Land", "bemerkungen": "Bemerkungen"}, "zimmer": {"zimmernummer": "Zimmernummer", "kategorie": "Zimmerkategorie", "etage": "Etage", "max_personen": "Maximale Personenzahl", "preis_nacht": "Preis pro Nacht in Euro", "ausstattung": "Ausstattung", "beschreibung": "Beschreibung"}};
  const inputFields = useMemo(() => flattenFieldOrder(orderedFields), [orderedFieldsKey]);
  const backendFieldSet = useMemo(() => new Set(inputFields), [inputFields.join(',')]);
  const virtualComputed = useMemo(
    () => Object.fromEntries(
      Object.entries(formEnhancements.computed).filter(([k]) => !backendFieldSet.has(k)),
    ),
    [backendFieldSet],
  );
  const virtualFormEnhancements = useMemo(
    () => ({ ...formEnhancements, computed: virtualComputed }),
    [virtualComputed],
  );
  const computedLayout = useMemo(
    () => classifyComputed(virtualFormEnhancements, inputFields, computedDeps),
    [virtualFormEnhancements, inputFields.join(',')],
  );
  // Applookup-Referenzen: pro ownKey (Lookup-Feld im Form) die Liste der
  // lookupKeys, die in irgendeiner computed-Formel referenziert werden.
  // MODUS-1: aus dem Spec-Tree extrahiert. MODUS-2: aus dem Build-Time-
  // Export computedApplookupRefs (parse-formulas hat Regex-Pairs gesammelt).
  // Pro (ownKey, lookupKey)-Paar nur einmal; pro ownKey können aber mehrere
  // lookupKeys gleichzeitig auftauchen (z.B. einzelpreis UND karten10_preis
  // beim Yoga-Kurs), und alle werden separat als Inline-Hint gerendert.
  const applookupRefs = useMemo(
    () => mergeApplookupRefs(
      extractApplookupRefs(formEnhancements.computed),
      computedApplookupRefs,
    ),
    [],
  );
  function summaryLabel(k: string): string {
    if (FIELD_LABELS[k]) return FIELD_LABELS[k];
    // Leading underscore(s) als Virtual-Marker abstreifen; Unterstriche zu
    // Leerzeichen, jedes Wort kapitalisieren. Umlaute kommen vom Sub-Agent
    // direkt im Key (z. B. `_buchung_dauer_nächte`) — JS/TS/Vite unterstützen
    // Unicode-Identifier nativ, daher keine ASCII-Transliteration nötig.
    return k.replace(/^_+/, '')
      .split('_')
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
  function formatSummaryValue(k: string, v: unknown): string {
    if (v === undefined || v === null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return '—';
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n)) return String(v);
    // Backend-Feld mit €-Label ODER virtueller Computed-Key, dessen Name nach Geld aussieht.
    const looksLikeCurrency = CURRENCY_KEYS.has(k) || /(?:kosten|preis|betrag|gesamt|netto|brutto|summe|mwst|rabatt|anzahlung|umsatz|saldo)/i.test(k);
    if (looksLikeCurrency) {
      return n.toLocaleString(localeTag(), { style: 'currency', currency: CURRENCY, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return n.toLocaleString(localeTag(), { maximumFractionDigits: 2 });
  }

  return (
    <>
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg max-h-[92vh] flex flex-col overflow-hidden p-0 gap-0 max-sm:[&>button]:size-10 max-sm:[&>button]:grid max-sm:[&>button]:place-items-center max-sm:[&>button]:rounded-full max-sm:[&>button]:border max-sm:[&>button]:border-input max-sm:[&>button]:bg-background max-sm:[&>button]:opacity-100 max-sm:[&>button>svg]:size-5">
        <DialogHeader className="px-6 pt-5 pb-3 border-b flex flex-row items-center gap-3 space-y-0">
          <DialogTitle className="flex-1 truncate text-left">{DIALOG_INTENT}</DialogTitle>
          {enablePhotoScan && (
            <button
              type="button"
              onClick={() => setAiOpen(o => !o)}
              aria-expanded={aiOpen}
              aria-controls="ai-fill-panel"
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 max-sm:py-2.5 max-sm:px-4 text-xs font-semibold transition-all mr-7 max-sm:mr-12 shadow-sm ${
                aiOpen
                  ? 'bg-primary text-primary-foreground ring-2 ring-primary/30'
                  : 'bg-primary/10 text-primary border border-primary/30 hover:bg-primary/15 hover:border-primary/50'
              }`}
            >
              <IconSparkles className={`h-3.5 w-3.5 ${aiOpen ? '' : 'text-primary'}`} />
              <span className="hidden sm:inline">{t('smart_fill')}</span>
              <IconChevronDown className={`h-3 w-3 transition-transform ${aiOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
        </DialogHeader>
        {enablePhotoScan && aiOpen && (
          <div id="ai-fill-panel" className="border-b bg-muted/20 px-6 py-4 space-y-3">
            <p className="text-xs text-muted-foreground">{t('scan_header_sub')}</p>
            <div className="flex items-start gap-2 pl-0.5">
              <Checkbox
                id="ai-use-personal-info"
                checked={usePersonalInfo}
                onCheckedChange={(v) => setUsePersonalInfo(!!v)}
                className="mt-0.5"
              />
              <span className="text-xs text-muted-foreground leading-snug">
                <Label htmlFor="ai-use-personal-info" className="text-xs font-normal text-muted-foreground cursor-pointer inline">
                  {t('useinfo_label')}
                </Label>
                {' '}
                <button type="button" onClick={handleShowProfileInfo} className="text-xs text-primary hover:underline whitespace-nowrap">
                  {profileLoading ? t('useinfo_loading') : `(${t('useinfo_more')})`}
                </button>
              </span>
            </div>
            {showProfileInfo && (
              <div className="rounded-md border bg-muted/50 p-2 text-xs max-h-40 overflow-y-auto">
                <p className="font-medium mb-1">{t('profile_preamble')}</p>
                {profileData ? Object.values(profileData).map((v, i) => (
                  <span key={i}>{i > 0 && ", "}{typeof v === "object" ? JSON.stringify(v) : String(v)}</span>
                )) : (
                  <span className="text-muted-foreground">{t('useinfo_error')}</span>
                )}
              </div>
            )}

            <input ref={fileInputRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={handleFileSelect} />
            <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFileSelect} />

            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => !scanning && fileInputRef.current?.click()}
              className={`
                relative rounded-xl border-2 border-dashed transition-all duration-200 cursor-pointer
                ${scanning
                  ? 'border-primary/40 bg-primary/5'
                  : scanSuccess
                    ? 'border-green-500/40 bg-green-50/50'
                    : dragOver
                      ? 'border-primary bg-primary/10 scale-[1.01]'
                      : 'border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/50'
                }
              `}
            >
              {scanning ? (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center">
                    <IconLoader2 className="h-7 w-7 text-primary animate-spin" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium">{t('scan_analyzing')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('scan_analyzing_sub')}</p>
                  </div>
                </div>
              ) : scanSuccess ? (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="h-14 w-14 rounded-full bg-green-100 flex items-center justify-center">
                    <IconCircleCheck className="h-7 w-7 text-green-600" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium text-green-700">{t('scan_success')}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{t('scan_success_sub')}</p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 gap-3">
                  <div className="h-14 w-14 rounded-full bg-primary/8 flex items-center justify-center">
                    <IconPhotoPlus className="h-7 w-7 text-primary/70" />
                  </div>
                  <div className="text-center">
                    <p className="text-sm font-medium">{t('scan_upload')}</p>
                  </div>
                </div>
              )}

              {preview && !scanning && (
                <div className="absolute top-2 right-2">
                  <div className="relative group">
                    <img src={preview} alt="" className="h-10 w-10 rounded-md object-cover border shadow-sm" />
                    <button
                      type="button"
                      onClick={e => { e.stopPropagation(); setPreview(null); }}
                      className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-muted-foreground/80 text-white flex items-center justify-center"
                    >
                      <IconX className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <Button type="button" variant="outline" size="sm" className="h-10 text-xs" disabled={scanning}
                onClick={e => { e.stopPropagation(); cameraInputRef.current?.click(); }}>
                <IconCamera className="h-3.5 w-3.5 mr-1" />{t('scan_camera_btn')}
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-10 text-xs" disabled={scanning}
                onClick={e => { e.stopPropagation(); fileInputRef.current?.click(); }}>
                <IconUpload className="h-3.5 w-3.5 mr-1" />{t('scan_file_btn')}
              </Button>
              <Button type="button" variant="outline" size="sm" className="h-10 text-xs" disabled={scanning}
                onClick={e => {
                  e.stopPropagation();
                  if (fileInputRef.current) {
                    fileInputRef.current.accept = 'application/pdf,.pdf';
                    fileInputRef.current.click();
                    setTimeout(() => { if (fileInputRef.current) fileInputRef.current.accept = 'image/*,application/pdf'; }, 100);
                  }
                }}>
                <IconFileText className="h-3.5 w-3.5 mr-1" />{t('scan_doc_btn')}
              </Button>
            </div>

            <div className="relative">
              <Textarea
                placeholder={t('scan_text_placeholder')}
                value={aiText}
                onChange={e => {
                  setAiText(e.target.value);
                  const el = e.target;
                  el.style.height = 'auto';
                  el.style.height = Math.min(Math.max(el.scrollHeight, 56), 96) + 'px';
                }}
                onKeyDown={e => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && aiText.trim() && !scanning) {
                    e.preventDefault();
                    handleAiExtract();
                  }
                }}
                disabled={scanning}
                rows={2}
                className="pr-12 resize-none text-sm overflow-y-auto"
              />
              <button
                type="button"
                className="absolute right-2 top-2 h-8 w-8 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                disabled={scanning}
                onClick={async () => {
                  try {
                    const text = await navigator.clipboard.readText();
                    if (text) setAiText(prev => prev ? prev + '\n' + text : text);
                  } catch {}
                }}
                title={t('paste')}
              >
                <IconClipboard className="h-4 w-4" />
              </button>
            </div>
            {aiText.trim() && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full h-9 text-xs"
                disabled={scanning}
                onClick={() => handleAiExtract()}
              >
                <IconSparkles className="h-3.5 w-3.5 mr-1.5" />{t('scan_text_analyze')}
              </Button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col min-h-0 min-w-0 max-sm:[&_input]:h-11">
          <div className="flex-1 overflow-y-auto overflow-x-hidden px-6 py-4 space-y-4 min-w-0">
            {(() => {
              const renderField = (k: string) => {
                const inlineHints = computedLayout.anchors[k] ?? [];
                const refs = applookupRefs[k] ?? [];
                // A field the plan gives to a TOOL. On CREATE it is not shown
                // at all — the value does not exist yet and typing one only
                // gets overwritten. On EDIT it stays a normal input with a
                // note: when a tool could not compose its value (a missing
                // ingredient), this is the only place to repair the record.
                if (SYSTEM_ASSIGNED.includes(k) && !recordId) {
                  return (
                    <div key={k} className="space-y-1.5 min-w-0">
                      <Label>{labelFor(k)}</Label>
                      <p className="text-sm text-muted-foreground">{t('assigned_by_system')}</p>
                    </div>
                  );
                }
                return (
                  <div key={k} className="space-y-1.5 min-w-0">
                    {fieldBlocks[k]}
                    {SYSTEM_ASSIGNED.includes(k) && (
                      <p className="text-xs text-muted-foreground">{t('assigned_by_system')}</p>
                    )}
                    {refs.map(({ lookupKey }) => {
                      // Show the live numeric value the formula will pull from
                      // the selected lookup target (e.g. "Monatspreis: 34,90 €"
                      // under the Tarif combobox). Hidden while no lookup is
                      // selected or the target field is non-numeric.
                      const v = resolveApplookupRef(k, lookupKey, fields as Record<string, unknown>, computedContext);
                      if (v === null) return null;
                      const lbl = APPLOOKUP_LABELS[k]?.[lookupKey] ?? lookupKey;
                      const text = formatSummaryValue(lookupKey, v);
                      return (
                        <div key={`alh-${k}-${lookupKey}`} className="flex items-center gap-1.5 pl-3 text-xs text-muted-foreground">
                          <span className="text-primary/70">→</span>
                          <span>{lbl}</span>
                          <span className="ml-auto font-medium tabular-nums text-foreground">{text}</span>
                        </div>
                      );
                    })}
                    {inlineHints.map((cKey) => {
                      const v = computedValues[cKey];
                      const text = formatSummaryValue(cKey, v);
                      if (text === '—') return null;
                      return (
                        <div key={cKey} className="flex items-center gap-1.5 pl-3 text-xs text-muted-foreground">
                          <span className="text-primary/70">→</span>
                          <span>{summaryLabel(cKey)}</span>
                          <span className="ml-auto font-medium tabular-nums text-foreground">{text}</span>
                        </div>
                      );
                    })}
                  </div>
                );
              };
              return orderedFields.map((item, idx) => {
                if (typeof item === 'string') return renderField(item);
                const cols = item.cols ?? `repeat(${item.row.length}, minmax(0, 1fr))`;
                return (
                  <div key={`row-${idx}`} className="grid gap-3" style={{ gridTemplateColumns: cols }}>
                    {item.row.map(renderField)}
                  </div>
                );
              });
            })()}
            {(computedLayout.aggregates.length > 0 || computedLayout.finalTotal) && (
              <div className="mt-6 pt-4 border-t border-border space-y-1.5">
                {computedLayout.aggregates.length > 0 && (
                  <dl className="space-y-1.5 pb-2">
                    {computedLayout.aggregates.map((k) => {
                      const userVal = (fields as Record<string, unknown>)[k];
                      const computed = computedValues[k];
                      const v = userVal !== undefined && userVal !== null && userVal !== '' ? userVal : computed;
                      return (
                        <div key={k} className="flex justify-between items-baseline gap-3">
                          <dt className="text-sm text-muted-foreground truncate">{summaryLabel(k)}</dt>
                          <dd className="text-sm font-medium tabular-nums whitespace-nowrap">{formatSummaryValue(k, v)}</dd>
                        </div>
                      );
                    })}
                  </dl>
                )}
                {computedLayout.finalTotal && (() => {
                  const k = computedLayout.finalTotal;
                  const userVal = (fields as Record<string, unknown>)[k];
                  const computed = computedValues[k];
                  const v = userVal !== undefined && userVal !== null && userVal !== '' ? userVal : computed;
                  // Innere Border nur wenn aggregates existieren — sonst hätten wir
                  // zwei direkt aufeinanderfolgende Striche (Outer + Inner) mit nur
                  // einer Aggregat-Zeile dazwischen → zu viel visuelles Rauschen.
                  const sep = computedLayout.aggregates.length > 0 ? 'pt-3 border-t border-border' : 'pt-1';
                  return (
                    <div className={`flex justify-between items-baseline gap-3 ${sep}`}>
                      <span className="text-base font-semibold text-foreground">{summaryLabel(k)}</span>
                      <span className="text-lg font-bold tabular-nums whitespace-nowrap text-foreground">{formatSummaryValue(k, v)}</span>
                    </div>
                  );
                })()}
              </div>
            )}
            {showErrors && missingRequired.length > 0 && (
              <p className="text-xs text-destructive flex items-center gap-1.5" role="alert">
                <IconAlertCircle className="h-3.5 w-3.5 shrink-0" />
                {t('missing_required')}
              </p>
            )}
            {recordId && (
              <div className="pt-2 border-t border-border">
                <AttachmentsSection appId={APP_IDS.RESERVIERUNGEN} recordId={recordId} />
              </div>
            )}
          </div>
          {submitError && (
            <div className="flex items-start gap-2 border-t border-destructive/20 bg-destructive/10 px-6 py-2.5 text-sm text-destructive" role="alert">
              <IconAlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span className="min-w-0 break-words">{submitError}</span>
            </div>
          )}
          <DialogFooter className="sticky bottom-0 border-t bg-background/95 backdrop-blur px-6 py-3 gap-2 max-sm:flex-row">
            <Button type="button" variant="outline" onClick={onClose} className="max-sm:h-12 max-sm:flex-1 max-sm:text-base">{t('cancel')}</Button>
            <Button
              type="submit"
              className="max-sm:h-12 max-sm:flex-1 max-sm:text-base"
              disabled={saving || !isDirty || (showErrors && missingRequired.length > 0)}
            >
              {saving ? t('saving') : defaultValues ? t('save') : t('create')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {createGaesteOpen && (
      <GaesteDialog
        open={createGaesteOpen}
        onClose={() => setCreateGaesteOpen(false)}
        onSubmit={async (newFields) => {
          const result = await LivingAppsService.createGaesteEntry(newFields as any) as { id?: string };
          if (result?.id) {
            const newRec = { record_id: result.id, fields: newFields } as unknown as Gaeste;
            setExtraGaeste(prev => [...prev, newRec]);
            const url = createRecordUrl(APP_IDS.GAESTE, result.id);
            setFields(prev => ({ ...prev, [createGaesteField]: url } as any));
          }
          setCreateGaesteOpen(false);
        }}
        defaultValues={createGaesteInitial
          ? ({ gast_firstname: createGaesteInitial } as any)
          : undefined}
      />
    )}
    {createZimmerOpen && (
      <ZimmerDialog
        open={createZimmerOpen}
        onClose={() => setCreateZimmerOpen(false)}
        onSubmit={async (newFields) => {
          const result = await LivingAppsService.createZimmerEntry(newFields as any) as { id?: string };
          if (result?.id) {
            const newRec = { record_id: result.id, fields: newFields } as unknown as Zimmer;
            setExtraZimmer(prev => [...prev, newRec]);
            const url = createRecordUrl(APP_IDS.ZIMMER, result.id);
            setFields(prev => ({ ...prev, [createZimmerField]: url } as any));
          }
          setCreateZimmerOpen(false);
        }}
        defaultValues={createZimmerInitial
          ? ({ zimmernummer: createZimmerInitial } as any)
          : undefined}
      />
    )}
    </>
  );
}