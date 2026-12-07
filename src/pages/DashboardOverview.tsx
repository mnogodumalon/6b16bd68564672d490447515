import { useMemo, useRef, useState } from 'react';
import { format, addDays } from 'date-fns';
import { IconAlertTriangle, IconPlus, IconBed, IconLogin, IconLogout, IconCalendarPlus } from '@tabler/icons-react';
import type { DashboardData } from '@/hooks/useDashboardData';
import { useEntityCrud } from '@/components/EntityCrud';
import { flowActionFor, countOf } from '@/config/plan';
import type { EnrichedReservierungen } from '@/types/enriched';
import { LOOKUP_OPTIONS } from '@/types/app';
import { formatDate, lookupKey } from '@/lib/formatters';
import { tx, appLabel } from '@/i18n';
import { useClock, gruss, namen } from '@/lib/polish';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { Button } from '@/components/ui/button';
import { KanbanWidget, type KanbanCard, type KanbanColumn, type KanbanTone } from '@/components/widgets/KanbanWidget';

type Filter = 'arrival' | 'departure' | null;

const day = (s?: string) => (s ?? '').slice(0, 10);

function toneFor(status?: string): KanbanTone {
  if (status === 'eingecheckt') return 'success';
  if (status === 'bestaetigt') return 'primary';
  if (status === 'angefragt') return 'warning';
  return 'default';
}

export default function DashboardOverview({ data }: { data: DashboardData }) {
  const { zimmer } = data;
  const clock = useClock();
  const todayKey = format(clock, 'yyyy-MM-dd');
  const tomorrowKey = format(addDays(clock, 1), 'yyyy-MM-dd');

  const [filter, setFilter] = useState<Filter>(null);
  const [from, setFrom] = useState(todayKey);
  const [to, setTo] = useState(tomorrowKey);

  // One shared advance helper: overlay footer, hero and work-list rows.
  const editRef = useRef<(r: EnrichedReservierungen) => void>(() => {});
  const nextStep = (r: EnrichedReservierungen): { label: string; onClick: () => void } | undefined => {
    const st = lookupKey(r.fields.status);
    if (st === 'angefragt') return { label: tx('Bestätigen'), onClick: () => editRef.current(r) };
    if (st === 'bestaetigt') {
      const go = flowActionFor('reservierungen', 'status', r.record_id, 'eingecheckt');
      return go ? { label: tx('Einchecken'), onClick: go } : undefined;
    }
    if (st === 'eingecheckt') {
      const go = flowActionFor('reservierungen', 'status', r.record_id, 'ausgecheckt');
      return go ? { label: tx('Auschecken'), onClick: go } : undefined;
    }
    return undefined;
  };

  const crud = useEntityCrud(data, {
    footer: top => (top.type === 'reservierungen' ? nextStep(top.record) : undefined),
  });
  editRef.current = r => crud.reservierungen.openEdit(r);
  const all = crud.enriched.reservierungen;

  const active = all.filter(r => !['storniert', 'ausgecheckt'].includes(lookupKey(r.fields.status) ?? ''));
  const arrivals = active.filter(r => day(r.fields.anreise) === todayKey && lookupKey(r.fields.status) !== 'eingecheckt');
  const departures = active.filter(r => day(r.fields.abreise) === todayKey && lookupKey(r.fields.status) === 'eingecheckt');
  const overdue = active.filter(r => lookupKey(r.fields.status) === 'eingecheckt' && day(r.fields.abreise) !== '' && day(r.fields.abreise) < todayKey);
  const inhouse = active.filter(r => lookupKey(r.fields.status) === 'eingecheckt');
  const openRequests = all.filter(r => lookupKey(r.fields.status) === 'angefragt');

  const columns = useMemo<KanbanColumn[]>(
    () => (LOOKUP_OPTIONS['reservierungen']?.['status'] ?? []).map(o => ({ key: o.key, label: o.label, tone: toneFor(o.key) })),
    [],
  );

  const shown = all.filter(r => {
    if (filter === 'arrival') return day(r.fields.anreise) === todayKey;
    if (filter === 'departure') return day(r.fields.abreise) === todayKey;
    return true;
  });
  const cards: KanbanCard[] = shown.map(r => {
    const st = lookupKey(r.fields.status) ?? columns[0]?.key ?? '';
    return {
      id: `reservierungen:${r.record_id}`,
      column: st,
      title: r.gastName || tx('Ohne Gast'),
      subtitle: `${r.zimmerName ? r.zimmerName + ' · ' : ''}${formatDate(r.fields.anreise)} → ${formatDate(r.fields.abreise)}`,
      tone: toneFor(st),
    };
  });

  // Free rooms in the chosen period
  const busyRoomIds = new Set<string>();
  const fromK = from <= to ? from : to;
  const toK = from <= to ? to : from;
  for (const r of active) {
    const a = day(r.fields.anreise);
    const b = day(r.fields.abreise);
    const id = (r.fields.zimmer ?? '').match(/([a-f0-9]{24})$/i)?.[1];
    if (id && a < toK && b > fromK) busyRoomIds.add(id);
  }
  const freeRooms = zimmer.filter(z => !busyRoomIds.has(z.record_id));

  const rowItem = (r: EnrichedReservierungen, kind: 'in' | 'out') => {
    const step = nextStep(r);
    return {
      id: r.record_id,
      title: r.gastName || tx('Ohne Gast'),
      secondLine: (
        <>
          <span className={kind === 'in' ? 'font-medium text-primary' : 'font-medium text-amber-600'}>
            {kind === 'in' ? tx('Anreise') : tx('Abreise')}
          </span>
          <span className="text-muted-foreground"> · {r.zimmerName || '—'} · {lookupKey(r.fields.status) ? r.fields.status?.label : ''}</span>
        </>
      ),
      action: step,
    };
  };
  const todayRows = [...arrivals.map(r => rowItem(r, 'in')), ...departures.map(r => rowItem(r, 'out'))];

  const names = namen([...arrivals, ...departures].map(r => r.gastName));
  const context =
    arrivals.length + departures.length > 0
      ? tx`Heute: ${names} — ${countOf('reservierungen', arrivals.length, appLabel('reservierungen'))} Anreise, ${departures.length} Abreise.`
      : openRequests.length > 0
        ? tx`Heute keine Bewegung — ${namen(openRequests.map(r => r.gastName))} wartet auf Bestätigung.`
        : tx`Heute keine Anreisen oder Abreisen.`;

  const open = (id: string) => {
    const r = all.find(x => x.record_id === id);
    if (r) crud.reservierungen.openDetail(r);
  };

  const hero = overdue.length > 0 && (
    <HeroBanner
      icon={<IconAlertTriangle size={18} />}
      action={
        nextStep(overdue[0])
          ? { label: tx('Auschecken'), onClick: () => nextStep(overdue[0])?.onClick() }
          : { label: tx('Öffnen'), onClick: () => open(overdue[0].record_id) }
      }
    >
      <b>{namen(overdue.map(r => r.gastName))}</b> {tx('hätte schon abreisen sollen — Abreise war')} {formatDate(overdue[0].fields.abreise)}.
    </HeroBanner>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{gruss(clock)}</h1>
          <p className="text-sm text-muted-foreground">{context}</p>
        </div>
        <Button asChild className="shrink-0">
          <a href="#/intents/reservierung-anlegen">
            <IconPlus size={16} className="mr-1 shrink-0" />
            {tx('Reservierung anlegen')}
          </a>
        </Button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={hero || undefined}
        kpis={
          <StatStrip>
            <StatStripItem
              title={tx('Anreisen heute')}
              value={arrivals.length}
              icon={<IconLogin size={16} className="text-muted-foreground" />}
              onClick={() => setFilter(f => (f === 'arrival' ? null : 'arrival'))}
              active={filter === 'arrival'}
            />
            <StatStripItem
              title={tx('Abreisen heute')}
              value={departures.length}
              icon={<IconLogout size={16} className="text-muted-foreground" />}
              onClick={() => setFilter(f => (f === 'departure' ? null : 'departure'))}
              active={filter === 'departure'}
            />
            <StatStripItem
              title={tx('Belegung')}
              value={`${inhouse.length}/${zimmer.length}`}
              icon={<IconBed size={16} className="text-muted-foreground" />}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={cards}
            columns={columns}
            defaultCollapsed={['ausgecheckt', 'storniert']}
            onCardClick={card => open(card.id.split(':')[1] ?? '')}
            onAddCard={crud.reservierungen.canWrite ? column => crud.reservierungen.openCreate({ status: column }) : undefined}
          />
        }
        aside={
          <>
            <WorkList
              title={tx('Heute an der Rezeption')}
              items={todayRows}
              max={6}
              onItemClick={open}
              empty={{ text: tx('Heute keine Anreisen oder Abreisen.') }}
            />
            <div className="rounded-xl border bg-card p-4 space-y-3 overflow-hidden">
              <div className="flex items-center gap-2">
                <IconCalendarPlus size={16} className="shrink-0 text-muted-foreground" />
                <h2 className="text-sm font-semibold">{tx('Freie Zimmer im Zeitraum')}</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <input
                  type="date"
                  value={from}
                  onChange={e => setFrom(e.target.value)}
                  className="min-w-0 rounded-md border bg-background px-2 py-1"
                />
                <span className="text-muted-foreground">→</span>
                <input
                  type="date"
                  value={to}
                  onChange={e => setTo(e.target.value)}
                  className="min-w-0 rounded-md border bg-background px-2 py-1"
                />
              </div>
              {freeRooms.length === 0 ? (
                <p className="text-sm text-muted-foreground">{tx('Kein Zimmer frei in diesem Zeitraum.')}</p>
              ) : (
                <ul className="divide-y">
                  {freeRooms.slice(0, 6).map(z => (
                    <li key={z.record_id} className="flex items-center justify-between gap-2 py-2">
                      <button
                        type="button"
                        className="min-w-0 truncate text-left text-sm font-medium hover:underline"
                        onClick={() => crud.zimmer.openDetail(z)}
                      >
                        {z.fields.zimmernummer}
                        <span className="font-normal text-muted-foreground"> · {z.fields.kategorie?.label}</span>
                      </button>
                      {crud.reservierungen.canWrite && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="shrink-0"
                          onClick={() =>
                            crud.reservierungen.openCreate({ zimmer: z.record_id, anreise: fromK, abreise: toK, status: 'angefragt' })
                          }
                        >
                          {tx('Buchen')}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {freeRooms.length > 6 && (
                <p className="text-xs text-muted-foreground">{tx`+${freeRooms.length - 6} weitere frei`}</p>
              )}
            </div>
          </>
        }
      />
      {crud.surfaces}
    </div>
  );
}
