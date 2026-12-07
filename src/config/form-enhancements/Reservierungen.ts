// Auto-generated. Per-entity form-enhancements config for "Reservierungen".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: ["gast", "zimmer", {"row": ["anreise", "abreise"]}, {"row": ["anzahl_erwachsene", "anzahl_kinder"], "cols": "1fr 1fr"}, "status", "zahlungsart", "zusatzleistungen", "anmerkungen"],
  defaults: {
    'anreise': { kind: 'today' },
    'abreise': { kind: 'todayOffset', days: 3 },
    'anzahl_erwachsene': { kind: 'literal', value: 1 },
    'status': { kind: 'lookup', key: 'angefragt', label: 'Angefragt' },
  },
  computed: {
    '_reservierung_dauer_naechte': { kind: 'dateDiff', from: 'anreise', to: 'abreise', unit: 'days' },
    '_reservierung_gesamtpreis': { op: 'mul', left: { kind: 'dateDiff', from: 'anreise', to: 'abreise', unit: 'days' }, right: { kind: 'applookup', ownKey: 'zimmer', lookupKey: 'preis_nacht' } },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
