import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  CheckCircle2,
  FilePlus2,
  History,
  Receipt,
  X,
} from 'lucide-react';

export {
  DOCUMENTS_TUTORIAL_VERSION,
  getTutorialStorageKey,
  hasCompletedDocumentsTutorial,
  markDocumentsTutorialCompleted,
} from '../../utils/documentsTutorialStorage';

interface TutorialStep {
  title: string;
  description: string;
  icon: React.ReactNode;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: 'Dónde crear una cotización',
    description:
      'En la pestaña COTIZACIONES pulsa «Nueva cotización». Completa cliente, salones y servicios, condiciones e importes; la vista previa se actualiza al instante y puedes guardar como borrador o emitir.',
    icon: <FilePlus2 size={22} className="text-[#FF9305]" />,
  },
  {
    title: 'Dónde consultar cotizaciones anteriores',
    description:
      'Debajo del botón de creación tienes el historial con buscador por número o cliente, filtro por estado y rango de fechas. Toca cualquier fila para verla, duplicarla o descargar su PDF.',
    icon: <History size={22} className="text-[#FF9305]" />,
  },
  {
    title: 'Cómo generar un recibo',
    description:
      'Cambia a la pestaña RECIBOS y pulsa «Nuevo recibo». Ingresa los datos del cliente, los conceptos, las condiciones de pago y revisa si corresponde aplicar descuento o impuesto antes de emitir el PDF.',
    icon: <Receipt size={22} className="text-[#FF9305]" />,
  },
  {
    title: 'Crear un recibo desde una cotización',
    description:
      'Abre cualquier cotización o pulsa el ícono de recibo en la lista y elige «Crear recibo desde esta cotización». Se copian los datos automáticamente sin alterar la cotización original.',
    icon: <ArrowRightLeft size={22} className="text-[#FF9305]" />,
  },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onComplete: () => void;
}

export function DocumentsTutorialModal({ isOpen, onClose, onComplete }: Props) {
  const [stepIdx, setStepIdx] = useState(0);

  if (!isOpen) return null;

  const step = TUTORIAL_STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TUTORIAL_STEPS.length - 1;

  const handleFinish = () => {
    setStepIdx(0);
    onComplete();
  };

  const handleSkip = () => {
    setStepIdx(0);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-slate-900/55 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="docs-tutorial-title"
    >
      <div className="bg-white w-full max-w-md rounded-2xl shadow-xl border border-slate-200 overflow-hidden my-auto max-h-[90dvh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#182865] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="text-[11px] font-bold text-amber-300 uppercase tracking-wider block">
              Paso {stepIdx + 1} de {TUTORIAL_STEPS.length}
            </span>
            <h2 id="docs-tutorial-title" className="text-base font-bold leading-snug">
              Guía rápida de Documentos
            </h2>
          </div>
          <button
            type="button"
            onClick={handleSkip}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Omitir guía"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
              {step.icon}
            </div>
            <div className="space-y-1.5 min-w-0">
              <h3 className="text-base font-bold text-[#182865] leading-snug">
                {step.title}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {step.description}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5 pt-1">
            {TUTORIAL_STEPS.map((s, idx) => (
              <button
                key={s.title}
                type="button"
                onClick={() => setStepIdx(idx)}
                aria-label={`Ir al paso ${idx + 1}`}
                className={`h-2 rounded-full cursor-pointer ${
                  idx === stepIdx
                    ? 'w-6 bg-[#FF9305]'
                    : idx < stepIdx
                    ? 'w-2 bg-[#182865]'
                    : 'w-2 bg-slate-200'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          {isFirst ? (
            <button
              type="button"
              onClick={handleSkip}
              className="px-3 min-h-[42px] sm:min-h-[38px] rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-200/70 cursor-pointer"
            >
              Omitir
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="px-3 min-h-[42px] sm:min-h-[38px] rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Anterior</span>
            </button>
          )}

          {isLast ? (
            <button
              type="button"
              onClick={handleFinish}
              className="px-4 min-h-[42px] sm:min-h-[38px] rounded-xl bg-[#FF9305] hover:bg-[#e58404] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 size={15} />
              <span>Listo</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(TUTORIAL_STEPS.length - 1, i + 1))}
              className="px-4 min-h-[42px] sm:min-h-[38px] rounded-xl bg-[#182865] hover:bg-[#1f3280] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <span>Siguiente</span>
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
