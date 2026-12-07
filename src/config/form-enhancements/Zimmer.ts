// Auto-generated. Per-entity form-enhancements config for "Zimmer".
// Written by the backend form polish (app/services/form_polish.py) from the
// generator's manifest; scripts/parse-formulas.mjs expands the formula strings.
// Schema: see ./types.ts.

import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [{"row": ["zimmernummer", "kategorie"], "cols": "1fr 2fr"}, {"row": ["etage", "max_personen"], "cols": "1fr 1fr"}, "preis_nacht", "ausstattung", "beschreibung"],
  defaults: {},
  computed: {},
  numberFields: {
    'etage': { allowNegative: true },
    'max_personen': { max: 20 },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
