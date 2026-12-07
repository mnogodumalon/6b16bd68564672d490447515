import type { Reservierungen } from './app';

export type EnrichedReservierungen = Reservierungen & {
  gastName: string;
  zimmerName: string;
};
