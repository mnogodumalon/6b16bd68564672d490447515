/**
 * Reservierung anlegen — 5-Schritt-Wizard.
 * Steps: 1) Gast wählen oder neu erfassen → 2) Zeitraum & Personenzahl → 3) freies Zimmer wählen
 *        → 4) Zusatzleistungen & Zahlungsart → 5) Prüfen & speichern.
 * Reads: gaeste, zimmer, reservierungen (Belegung). Writes: gaeste (nur bei neuem Gast), reservierungen.
 * Composes: IntentWizardShell, EntitySelectStep, Bound, AvailabilityRangePicker, StepNav, SummaryStep, SuccessStep.
 */
import { useEffect, useRef, useState } from 'react';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { AvailabilityRangePicker } from '@/components/blocks/AvailabilityRangePicker';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldText, fieldNumber, fieldLookup, fieldDate, refFilter, useOccupancy } from '@/lib/journey';
import type { JourneyRecord } from '@/lib/journey';
import { useReservierungAnlegenFlow } from '@/lib/journey/flows/ReservierungAnlegen';
import type { ReservierungAnlegenFlow } from '@/lib/journey/flows/ReservierungAnlegen';
import { tx } from '@/i18n';

const euro = (n: number) => new Intl.NumberFormat(undefined, { style: 'currency', currency: 'EUR' }).format(n);

export default function ReservierungAnlegenPage() {
  const [step, setStep] = useState(1);
  const flowRef = useRef<ReservierungAnlegenFlow | null>(null);
  const roomFilter = useRef<(r: JourneyRecord) => boolean>(() => true);

  const flow = useReservierungAnlegenFlow({
    steps: {
      gast: 1, gast_firstname: 1, gast_lastname: 1, email: 1, telefon: 1,
      anreise: 2, abreise: 2, anzahl_erwachsene: 2, anzahl_kinder: 2,
      zimmer: 3,
      zusatzleistungen: 4, zahlungsart: 4, anmerkungen: 4,
    },
    items: {
      gast: g => ({ id: g.id, title: `${fieldText(g, 'gast_firstname')} ${fieldText(g, 'gast_lastname')}`.trim(), subtitle: fieldText(g, 'email') }),
      zimmer: z => {
        const max = fieldNumber(z, 'max_personen');
        const preis = fieldNumber(z, 'preis_nacht');
        return {
          id: z.id,
          title: tx`Zimmer ${fieldText(z, 'zimmernummer')}`,
          subtitle: tx`${fieldLookup(z, 'kategorie')?.label ?? ''} · bis ${max ?? '?'} Personen`,
          stats: preis != null ? [{ label: tx('pro Nacht'), value: euro(preis) }] : undefined,
        };
      },
    },
    where: { zimmer: r => roomFilter.current(r) },
    check: async ({ port }) => {
      const f = flowRef.current?.forms.reservierungen;
      if (!f) return null;
      const zimmerId = String(f.get('zimmer') ?? '');
      const from = String(f.get('anreise') ?? '');
      const to = String(f.get('abreise') ?? '');
      if (!zimmerId) return null;
      const stays = await port.list('reservierungen', { filter: refFilter('zimmer', zimmerId) });
      const clash = stays.some(s => {
        const st = fieldLookup(s, 'status')?.key;
        if (st === 'storniert' || st === 'ausgecheckt') return false;
        const a = fieldDate(s, 'anreise');
        const b = fieldDate(s, 'abreise');
        return Boolean(a && b && a < to && b > from);
      });
      if (clash) return tx('Das Zimmer ist im gewählten Zeitraum bereits belegt.');
      const room = await port.get('zimmer', zimmerId);
      const max = room ? fieldNumber(room, 'max_personen') : null;
      if (max != null && Number(f.get('anzahl_erwachsene') ?? 0) > max) {
        return tx('Das Zimmer hat nicht genug Plätze für die angegebene Personenzahl.');
      }
      return null;
    },
  });
  flowRef.current = flow;

  const res = flow.forms.reservierungen;
  const gastForm = flow.forms.gaeste;
  const anreise = String(res.get('anreise') ?? '');
  const abreise = String(res.get('abreise') ?? '');
  const erwachsene = Number(res.get('anzahl_erwachsene') ?? 0);
  const zimmerId = res.get('zimmer') as string | null;

  const belegung = useOccupancy(flow.port, 'reservierungen');
  const freeIn = belegung.freeIn(anreise || null, abreise || null);
  roomFilter.current = r => {
    const max = fieldNumber(r, 'max_personen');
    if (max != null && erwachsene > max) return false;
    return freeIn(r);
  };
  const reloadRooms = flow.picks.zimmer.reload;
  useEffect(() => {
    if (!belegung.loading) void reloadRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anreise, abreise, erwachsene, belegung.loading, belegung.records.length]);

  const nights = anreise && abreise ? differenceInCalendarDays(parseISO(abreise), parseISO(anreise)) : 0;
  const room = zimmerId ? flow.picks.zimmer.recordOf(zimmerId) : undefined;
  const preis = room ? fieldNumber(room, 'preis_nacht') : null;

  const guestNext = () => {
    const picked = Boolean(res.get('gast'));
    const typed = ['gast_firstname', 'gast_lastname', 'email', 'telefon'].some(k => String(gastForm.get(k) ?? '').trim() !== '');
    if (picked && typed) return tx('Bitte entweder einen bestehenden Gast wählen oder einen neuen erfassen — nicht beides.');
    if (!picked && !typed) return tx('Wähle einen Gast oder erfasse einen neuen.');
    if (typed) return gastForm.validate(['gast_firstname', 'gast_lastname']);
    return true;
  };

  const summaryItems = nights > 0 && preis != null
    ? [{ key: 'total', label: tx('Voraussichtlicher Preis'), value: tx`${euro(preis * nights)} für ${nights} Nächte` }]
    : [];

  return (
    <IntentWizardShell
      title={tx('Reservierung anlegen')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{ description: tx('Gast, Zeitraum und Zimmer wählen und die Anfrage speichern.'), needs: [tx('Name des Gastes'), tx('An- und Abreisedatum'), tx('Personenzahl')] }}
    >
      <WizardStep label={tx('Gast')} heading={tx('Gast auswählen')} description={tx('Wähle einen bestehenden Gast oder erfasse einen neuen.')}>
        <div className="space-y-6">
          <EntitySelectStep {...flow.picks.gast.select} {...flow.pick('gast')} avatar="initials" searchPlaceholder={tx('Name oder E-Mail …')} />
          <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <p className="text-sm font-medium text-foreground">{tx('Oder neuen Gast erfassen')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Bound form={gastForm} name="gast_firstname" />
              <Bound form={gastForm} name="gast_lastname" />
              <Bound form={gastForm} name="email" />
              <Bound form={gastForm} name="telefon" />
            </div>
          </div>
          <StepNav hideBack onNext={guestNext} nextStepLabel={tx('Zeitraum')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Zeitraum')} description={tx('An- und Abreise wählen und die Personenzahl angeben.')}>
        <div className="space-y-4">
          <AvailabilityRangePicker {...res.range('anreise', 'abreise', { blocked: [] })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Bound form={res} name="anzahl_erwachsene" />
            <Bound form={res} name="anzahl_kinder" />
          </div>
          <StepNav onBack={() => setStep(1)} onNext={() => flow.validateStep(2)} nextStepLabel={tx('Zimmer')} />
        </div>
      </WizardStep>

      <WizardStep
        label={tx('Zimmer')}
        needs={['anreise', 'abreise']}
        description={nights > 0 ? tx`Freie Zimmer für ${nights} Nächte — nur passende Zimmer werden angezeigt.` : tx('Wähle ein freies Zimmer für den Zeitraum.')}
      >
        <EntitySelectStep
          {...flow.picks.zimmer.select}
          {...flow.pick('zimmer')}
          avatar="none"
          searchPlaceholder={tx('Zimmernummer …')}
          emptyText={tx('Kein Zimmer ist im gewählten Zeitraum für diese Personenzahl frei.')}
        />
      </WizardStep>

      <WizardStep label={tx('Extras')} heading={tx('Zusatzleistungen und Zahlung')} description={tx('Optionale Leistungen, Zahlungsart und Anmerkungen.')}>
        <div className="space-y-4">
          <Bound form={res} name="zusatzleistungen" />
          <Bound form={res} name="zahlungsart" allowClear />
          <Bound form={res} name="anmerkungen" rows={3} />
          <StepNav onBack={() => setStep(3)} onNext={() => flow.validateStep(4)} nextStepLabel={tx('Prüfen')} />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            variants={flow.actions}
            items={summaryItems}
            whatHappensNext={tx('Die Reservierung wird gespeichert und das Zimmer für den Zeitraum belegt.')}
          />
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          restartLabel={tx('Weitere Reservierung')}
          next={[
            { label: tx('Gast einchecken'), href: '#/intents/gast-einchecken' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
