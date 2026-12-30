import React from 'react';
import { Check, Circle } from 'lucide-react';

export interface GuidedStepItem {
  id: string;
  label: string;
  completed: boolean;
  optional?: boolean;
}

interface Props {
  steps: GuidedStepItem[];
  onStepClick: (stepId: string) => void;
  pendingSummary?: string;
}

/**
 * Barra discreta y no bloqueante que muestra el progreso del formulario
 * y permite saltar directamente a cualquier sección con un clic/toque.
 */
export function FormProgressSteps({ steps, onStepClick, pendingSummary }: Props) {
  const requiredSteps = steps.filter((s) => !s.optional);
  const doneRequired = requiredSteps.filter((s) => s.completed).length;

  return (
    <div className="px-3.5 sm:px-6 py-2 bg-slate-50 border-b border-slate-200 shrink-0">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-[11px] font-bold text-[#182865]">
          Pasos completados: {doneRequired}/{requiredSteps.length}
        </span>
        {pendingSummary && (
          <span className="text-[11px] text-slate-500 truncate">
            {pendingSummary}
          </span>
        )}
      </div>

      <div
        className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
        style={{ scrollbarWidth: 'none' }}
      >
        {steps.map((step, idx) => (
          <button
            key={step.id}
            type="button"
            onClick={() => onStepClick(step.id)}
            className={`shrink-0 px-2.5 min-h-[34px] sm:min-h-[30px] rounded-lg text-[11px] font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
              step.completed
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                : 'bg-white border-slate-200 text-slate-600 hover:border-[#182865]/40 hover:text-[#182865]'
            }`}
          >
            {step.completed ? (
              <Check size={12} className="text-emerald-600 shrink-0" />
            ) : (
              <Circle size={10} className="text-slate-300 shrink-0" />
            )}
            <span className="whitespace-nowrap">
              {idx + 1}. {step.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
