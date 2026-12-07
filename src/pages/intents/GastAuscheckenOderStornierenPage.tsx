/**
 * Auschecken oder stornieren — 3-Schritt-Wizard.
 * Steps: 1) Offene Reservierung wählen → 2) Auschecken oder Stornieren wählen → 3) Anmerkung ergänzen & bestätigen.
 * Reads: reservierungen (Gast, Zimmer, Zeitraum, Status). Writes: reservierungen (status, anmerkungen — update).
 * Composes: IntentWizardShell, EntitySelectStep, Field, ChoiceGroup, Bound, StepNav, SummaryStep, SuccessStep.
 */
import { useState } from 'react';
import { IntentWizardShell, WizardStep } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Bound } from '@/components/blocks/Bound';
import { Field } from '@/components/blocks/Field';
import { ChoiceGroup } from '@/components/blocks/ChoiceGroup';
import { StepNav } from '@/components/blocks/StepNav';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { fieldLookup, fieldText, fieldDate } from '@/lib/journey';
import { useGastAuscheckenOderStornierenFlow } from '@/lib/journey/flows/GastAuscheckenOderStornieren';
import { tx } from '@/i18n';

export default function GastAuscheckenOderStornierenPage() {
  const [step, setStep] = useState(1);
  const flow = useGastAuscheckenOderStornierenFlow({
    steps: { reservierungen: 1, status: 2, anmerkungen: 3 },
    items: {
      reservierungen: (r, ctx) => ({
        id: r.id,
        title: ctx.ref('gast') ?? tx('Ohne Gast'),
        subtitle: tx`Zimmer ${ctx.ref('zimmer') ?? '—'} · ${fieldDate(r, 'anreise') ?? '?'} bis ${fieldDate(r, 'abreise') ?? '?'}`,
        status: fieldLookup(r, 'status') ?? undefined,
      }),
    },
    where: {
      reservierungen: r => {
        const key = fieldLookup(r, 'status')?.key;
        return key !== 'ausgecheckt' && key !== 'storniert';
      },
    },
  });

  const form = flow.forms.reservierungen;
  const statusChoice = form.choice('status');
  const finishOptions = statusChoice.options.filter(o => o.key === 'ausgecheckt' || o.key === 'storniert');

  return (
    <IntentWizardShell
      title={tx('Auschecken oder stornieren')}
      currentStep={step}
      onStepChange={setStep}
      forms={flow.formList}
      draftKey={flow.draftKey}
      intro={{
        description: tx('Eine Reservierung abschließen — das Zimmer wird danach wieder frei.'),
        needs: [tx('Die Reservierung des Gastes')],
      }}
    >
      <WizardStep label={tx('Reservierung')} description={tx('Welche Reservierung soll abgeschlossen werden?')}>
        <EntitySelectStep
          {...flow.picks.reservierungen.select}
          {...flow.pick('reservierungen')}
          searchPlaceholder={tx('Anmerkung suchen …')}
          emptyText={tx('Es gibt keine offene Reservierung zum Auschecken oder Stornieren.')}
        />
      </WizardStep>

      <WizardStep label={tx('Auschecken oder stornieren')} description={tx('Checkt der Gast aus oder wird die Reservierung storniert?')} needs={['reservierungen']}>
        <div className="space-y-4">
          <Field form={form} name="status">
            <ChoiceGroup {...statusChoice} options={finishOptions} />
          </Field>
          <StepNav
            onBack={() => setStep(1)}
            onNext={() => flow.validateStep(2)}
            nextStepLabel={tx('Anmerkung')}
          />
        </div>
      </WizardStep>

      <WizardStep label={tx('Prüfen')} description={tx('Optional eine Anmerkung ergänzen und bestätigen.')}>
        {!flow.submit.done && (
          <SummaryStep
            forms={flow.formList}
            submit={flow.submit}
            variants={flow.actions}
            whatHappensNext={tx('Die Reservierung bekommt den neuen Status, das Zimmer ist danach wieder frei.')}
          >
            <Bound form={form} name="anmerkungen" rows={3} hint={tx('Optional')} />
          </SummaryStep>
        )}
      </WizardStep>

      {flow.submit.result && (
        <SuccessStep
          result={flow.submit.result}
          forms={flow.formList}
          submit={flow.submit}
          undo={flow.undo}
          actions={{ copy: false, print: false }}
          next={[
            { label: tx('Reservierung anlegen'), href: '#/intents/reservierung-anlegen' },
            { label: tx('Gast einchecken'), href: '#/intents/gast-einchecken' },
            { label: tx('Zum Dashboard'), href: '#/' },
          ]}
          whatHappensNext={tx('Das Zimmer steht für neue Reservierungen wieder zur Verfügung.')}
        />
      )}
    </IntentWizardShell>
  );
}
