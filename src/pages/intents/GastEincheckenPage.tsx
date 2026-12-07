/**
 * Gast einchecken — 3-Schritt-Wizard.
 * Steps: 1) Reservierung mit Anreise heute wählen → 2) Daten prüfen und Zahlungsart ergänzen → 3) Einchecken bestätigen.
 * Reads: reservierungen (gast, zimmer, anreise, abreise, status). Writes: reservierungen (status = eingecheckt, zahlungsart).
 * Composes: IntentWizardShell, EntitySelectStep, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldDate, fieldLookup } from '@/lib/journey';
import { useGastEincheckenFlow } from '@/lib/journey/flows/GastEinchecken';
import { tx } from '@/i18n';

export default function GastEincheckenPage() {
  const [step, setStep] = useState(1);
  const flow = useGastEincheckenFlow({
    steps: { reservierungen: 1, zahlungsart: 2 },
    items: {
      reservierungen: (r, ctx) => ({
        id: r.id,
        title: tx`${ctx.ref('gast') ?? tx('Ohne Gast')} — Zimmer ${ctx.ref('zimmer') ?? '?'}`,
        subtitle: tx`${fieldDate(r, 'anreise') ?? '?'} bis ${fieldDate(r, 'abreise') ?? '?'}`,
        status: fieldLookup(r, 'status') ?? undefined,
      }),
    },
    where: {
      reservierungen: r => {
        const key = fieldLookup(r, 'status')?.key;
        return key === 'angefragt' || key === 'bestaetigt';
      },
    },
  });

  return (
    <IntentWizardShell
      title={tx('Gast einchecken')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Eine Reservierung wählen und auf Eingecheckt setzen.'),
        needs: [tx('Name des Gastes oder Zimmernummer'), tx('Gewählte Zahlungsart')],
      }}
    >
      <WizardStep label={tx('Reservierung')} description={tx('Wähle die Reservierung, die heute anreist.')}>
        <EntitySelectStep
          {...flow.picks.reservierungen.select}
          {...flow.pick('reservierungen')}
          searchPlaceholder={tx('Gast oder Zimmer suchen …')}
          emptyText={tx('Keine angefragte oder bestätigte Reservierung gefunden.')}
        />
      </WizardStep>
      <WizardStep
        label={tx('Zahlungsart')}
        description={tx('Prüfe die Daten und ergänze die Zahlungsart.')}
        needs={['reservierungen']}
      >
        <div className="space-y-4">
          <Bound form={flow.forms.reservierungen} name="zahlungsart" />
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Prüfen')}
          />
        </div>
      </WizardStep>
      <WizardStep label={tx('Prüfen')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            items={[{ key: 'status', label: tx('Neuer Status'), value: tx('Eingecheckt') }]}
            whatHappensNext={tx('Die Reservierung wird auf „Eingecheckt“ gesetzt.')}
          />
        )}
      </WizardStep>
      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          next={[
            { label: tx('Weiteren Gast einchecken'), onClick: () => { flow.reset(); setStep(1); } },
            { label: tx('Auschecken oder stornieren'), href: '#/intents/gast-auschecken-oder-stornieren' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
