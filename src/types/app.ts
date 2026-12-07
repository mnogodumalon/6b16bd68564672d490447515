import { lookupLabel } from '@/i18n';

// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
/** A raw record URL (applookup reference). NEVER render this directly
 *  in JSX — it is a URL, not a display value. Show the enriched `*Name`
 *  field or resolve it via the entity map instead. Assignable to/from
 *  string everywhere; the `& {}` keeps the alias NAME visible in tsc
 *  error messages (a plain primitive alias gets normalized away). */
export type RecordUrl = string & {};
export type GeoLocation = { lat: number; long: number; info?: string };
/** A geo value as the REST API takes it on WRITE: `info` is required there
 *  (400 illegal_field_value "must contain the key 'info'" without it). A point
 *  nobody named — the device's position, a map click — is named by its
 *  coordinates. Every write path calls this (service, public client); anything
 *  that is not a point passes through untouched. */
export function geoForWire(v: unknown): unknown {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const g = v as { lat?: unknown; long?: unknown; info?: unknown };
  if (typeof g.lat !== 'number' || typeof g.long !== 'number') return v;
  if (typeof g.info === 'string' && g.info.trim()) return v;
  return { ...g, info: `${g.lat.toFixed(5)}, ${g.long.toFixed(5)}` };
}

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Gaeste {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    gast_firstname?: string;
    gast_lastname?: string;
    email?: string;
    telefon?: string;
    strasse?: string;
    hausnummer?: string;
    plz?: string;
    ort?: string;
    land?: string;
    bemerkungen?: string;
  };
}

export interface Zimmer {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    zimmernummer?: string;
    kategorie?: LookupValue;
    etage?: number;
    max_personen?: number;
    preis_nacht?: number;
    ausstattung?: LookupValue[];
    beschreibung?: string;
  };
}

export interface Reservierungen {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    gast?: RecordUrl; // applookup -> URL zu 'Gaeste' Record
    zimmer?: RecordUrl; // applookup -> URL zu 'Zimmer' Record
    anreise?: string; // Format: YYYY-MM-DD oder ISO String
    abreise?: string; // Format: YYYY-MM-DD oder ISO String
    anzahl_erwachsene?: number;
    anzahl_kinder?: number;
    zusatzleistungen?: LookupValue[];
    status?: LookupValue;
    zahlungsart?: LookupValue;
    anmerkungen?: string;
  };
}

export const APP_IDS = {
  GAESTE: '6b16bd4a8ecdf33fb551b89d',
  ZIMMER: '6b16bd4e79a32af320e7c841',
  RESERVIERUNGEN: '6b16bd51d836c796ed7288fe',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'zimmer': {
    kategorie: [{ key: "einzelzimmer", get label() { return lookupLabel('zimmer', 'kategorie', "einzelzimmer") ?? "Einzelzimmer"; } }, { key: "doppelzimmer", get label() { return lookupLabel('zimmer', 'kategorie', "doppelzimmer") ?? "Doppelzimmer"; } }, { key: "familienzimmer", get label() { return lookupLabel('zimmer', 'kategorie', "familienzimmer") ?? "Familienzimmer"; } }, { key: "suite", get label() { return lookupLabel('zimmer', 'kategorie', "suite") ?? "Suite"; } }],
    ausstattung: [{ key: "balkon", get label() { return lookupLabel('zimmer', 'ausstattung', "balkon") ?? "Balkon"; } }, { key: "wlan", get label() { return lookupLabel('zimmer', 'ausstattung', "wlan") ?? "WLAN"; } }, { key: "klimaanlage", get label() { return lookupLabel('zimmer', 'ausstattung', "klimaanlage") ?? "Klimaanlage"; } }, { key: "minibar", get label() { return lookupLabel('zimmer', 'ausstattung', "minibar") ?? "Minibar"; } }, { key: "badewanne", get label() { return lookupLabel('zimmer', 'ausstattung', "badewanne") ?? "Badewanne"; } }, { key: "meerblick", get label() { return lookupLabel('zimmer', 'ausstattung', "meerblick") ?? "Meerblick"; } }],
  },
  'reservierungen': {
    zusatzleistungen: [{ key: "fruehstueck", get label() { return lookupLabel('reservierungen', 'zusatzleistungen', "fruehstueck") ?? "Frühstück"; } }, { key: "halbpension", get label() { return lookupLabel('reservierungen', 'zusatzleistungen', "halbpension") ?? "Halbpension"; } }, { key: "parkplatz", get label() { return lookupLabel('reservierungen', 'zusatzleistungen', "parkplatz") ?? "Parkplatz"; } }, { key: "haustier", get label() { return lookupLabel('reservierungen', 'zusatzleistungen', "haustier") ?? "Haustier"; } }, { key: "flughafentransfer", get label() { return lookupLabel('reservierungen', 'zusatzleistungen', "flughafentransfer") ?? "Flughafentransfer"; } }, { key: "spa_zugang", get label() { return lookupLabel('reservierungen', 'zusatzleistungen', "spa_zugang") ?? "Spa-Zugang"; } }],
    status: [{ key: "angefragt", get label() { return lookupLabel('reservierungen', 'status', "angefragt") ?? "Angefragt"; } }, { key: "bestaetigt", get label() { return lookupLabel('reservierungen', 'status', "bestaetigt") ?? "Bestätigt"; } }, { key: "eingecheckt", get label() { return lookupLabel('reservierungen', 'status', "eingecheckt") ?? "Eingecheckt"; } }, { key: "ausgecheckt", get label() { return lookupLabel('reservierungen', 'status', "ausgecheckt") ?? "Ausgecheckt"; } }, { key: "storniert", get label() { return lookupLabel('reservierungen', 'status', "storniert") ?? "Storniert"; } }],
    zahlungsart: [{ key: "bar", get label() { return lookupLabel('reservierungen', 'zahlungsart', "bar") ?? "Bar"; } }, { key: "kreditkarte", get label() { return lookupLabel('reservierungen', 'zahlungsart', "kreditkarte") ?? "Kreditkarte"; } }, { key: "ec_karte", get label() { return lookupLabel('reservierungen', 'zahlungsart', "ec_karte") ?? "EC-Karte"; } }, { key: "ueberweisung", get label() { return lookupLabel('reservierungen', 'zahlungsart', "ueberweisung") ?? "Überweisung"; } }],
  },
};

// Optimistic LookupValue writes: never re-type a label — resolve the schema
// option instead (its label is a locale-aware getter; falls back to the key).
// WRONG: status: { key: 'offen', label: 'Offen' }   (frozen in one language)
// RIGHT: status: lookupOption('<appKey>', 'status', 'offen')
export function lookupOption(app: string, field: string, key: string): LookupValue {
  return LOOKUP_OPTIONS[app]?.[field]?.find(o => o.key === key) ?? { key, label: key };
}

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'gaeste': {
    'gast_firstname': 'string/text',
    'gast_lastname': 'string/text',
    'email': 'string/email',
    'telefon': 'string/tel',
    'strasse': 'string/text',
    'hausnummer': 'string/text',
    'plz': 'string/text',
    'ort': 'string/text',
    'land': 'string/text',
    'bemerkungen': 'string/textarea',
  },
  'zimmer': {
    'zimmernummer': 'string/text',
    'kategorie': 'lookup/select',
    'etage': 'number',
    'max_personen': 'number',
    'preis_nacht': 'number',
    'ausstattung': 'multiplelookup/checkbox',
    'beschreibung': 'string/textarea',
  },
  'reservierungen': {
    'gast': 'applookup/select',
    'zimmer': 'applookup/select',
    'anreise': 'date/date',
    'abreise': 'date/date',
    'anzahl_erwachsene': 'number',
    'anzahl_kinder': 'number',
    'zusatzleistungen': 'multiplelookup/checkbox',
    'status': 'lookup/radio',
    'zahlungsart': 'lookup/select',
    'anmerkungen': 'string/textarea',
  },
};

export const HUB_TOPOLOGY: Record<string, { field: string; entity: string }[]> = {
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateGaeste = StripLookup<Gaeste['fields']>;
export type CreateZimmer = StripLookup<Zimmer['fields']>;
export type CreateReservierungen = StripLookup<Reservierungen['fields']>;