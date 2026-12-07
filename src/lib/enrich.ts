import type { EnrichedReservierungen } from '@/types/enriched';
import type { Gaeste, Reservierungen, Zimmer } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';
import { displayPart } from '@/lib/journey/rules';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveDisplay(url: unknown, map: Map<string, any>, ...fields: string[]): string {
  if (!url) return '';
  const id = extractRecordId(url);
  if (!id) return '';
  const r = map.get(id);
  if (!r) return '';
  return fields.map(f => displayPart(r.fields[f])).filter(Boolean).join(' ').trim();
}

interface ReservierungenMaps {
  gaesteMap: Map<string, Gaeste>;
  zimmerMap: Map<string, Zimmer>;
}

export function enrichReservierungen(
  reservierungen: Reservierungen[],
  maps: ReservierungenMaps
): EnrichedReservierungen[] {
  return reservierungen.map(r => ({
    ...r,
    gastName: resolveDisplay(r.fields.gast, maps.gaesteMap, 'gast_firstname'),
    zimmerName: resolveDisplay(r.fields.zimmer, maps.zimmerMap, 'zimmernummer'),
  }));
}
