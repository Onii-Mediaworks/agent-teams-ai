import { CheckCircle2 } from 'lucide-react';

import type { JSX, ReactNode } from 'react';

interface SetupStepProps {
  readonly number: number;
  readonly title: string;
  readonly description: string;
  readonly complete: boolean;
  readonly icon: ReactNode;
  readonly children: ReactNode;
}

export const SetupStep = ({
  number,
  title,
  description,
  complete,
  icon,
  children,
}: SetupStepProps): JSX.Element => (
  <section
    aria-labelledby={`runtime-local-provider-step-${number}`}
    data-testid={`runtime-local-provider-step-${number}`}
    className="grid gap-4 border-b border-white/[0.07] py-4 last:border-b-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-6"
  >
    <div className="flex items-start gap-3 sm:pr-2">
      <div
        className={`relative flex size-9 shrink-0 items-center justify-center rounded-lg ${
          complete
            ? 'bg-emerald-400/[0.09] text-emerald-300'
            : 'bg-indigo-400/[0.08] text-indigo-300'
        }`}
        aria-label={complete ? `Step ${number} complete` : `Step ${number}`}
      >
        {icon}
        <span
          className={`absolute -bottom-1 -right-1 flex size-4 items-center justify-center rounded-full text-[9px] font-semibold ${
            complete
              ? 'bg-emerald-400 text-slate-950'
              : 'bg-[var(--color-surface-raised)] text-[var(--color-text-secondary)] ring-1 ring-white/15'
          }`}
          aria-hidden="true"
        >
          {complete ? <CheckCircle2 className="size-2.5" /> : number}
        </span>
      </div>
      <div className="min-w-0">
        <h3
          id={`runtime-local-provider-step-${number}`}
          className="text-sm font-semibold text-[var(--color-text)]"
        >
          {title}
        </h3>
        <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-text-muted)]">
          {description}
        </p>
      </div>
    </div>
    <div className="min-w-0 space-y-3">{children}</div>
  </section>
);

interface SetupProgressProps {
  readonly serverComplete: boolean;
  readonly scopeComplete: boolean;
  readonly modelComplete: boolean;
}

export const SetupProgress = ({
  serverComplete,
  scopeComplete,
  modelComplete,
}: SetupProgressProps): JSX.Element => {
  const steps = [
    { number: 1, label: 'Server', complete: serverComplete },
    { number: 2, label: 'Scope', complete: scopeComplete },
    { number: 3, label: 'Model', complete: modelComplete },
  ];
  const activeStep = !serverComplete ? 1 : !scopeComplete ? 2 : 3;

  return (
    <ol aria-label="Model endpoint setup progress" className="grid grid-cols-3 px-2">
      {steps.map((step, index) => {
        const active = step.number === activeStep;
        return (
          <li key={step.label} className="relative flex flex-col items-center gap-1.5">
            {index > 0 ? (
              <span
                aria-hidden="true"
                className={`absolute right-1/2 top-2.5 h-px w-full ${
                  steps[index - 1]?.complete ? 'bg-emerald-400/45' : 'bg-white/10'
                }`}
              />
            ) : null}
            <span
              className={`relative z-10 flex size-5 items-center justify-center rounded-full text-[9px] font-semibold ring-1 ${
                step.complete
                  ? 'bg-emerald-400 text-slate-950 ring-emerald-300/50'
                  : active
                    ? 'bg-indigo-400/20 text-indigo-200 shadow-[0_0_16px_rgba(129,140,248,0.35)] ring-indigo-300/70'
                    : 'bg-[var(--color-surface)] text-[var(--color-text-muted)] ring-white/15'
              }`}
              aria-label={step.complete ? `${step.label} complete` : step.label}
            >
              {step.complete ? <CheckCircle2 className="size-3" aria-hidden="true" /> : step.number}
            </span>
            <span
              className={`text-[10px] font-medium ${
                step.complete || active
                  ? 'text-[var(--color-text-secondary)]'
                  : 'text-[var(--color-text-muted)]'
              }`}
            >
              {step.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
};
