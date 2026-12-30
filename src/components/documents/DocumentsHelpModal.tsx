import React, { useState } from 'react';
import {
  ArrowRightLeft,
  Building2,
  ChevronDown,
  FileDown,
  FileText,
  Hash,
  HelpCircle,
  PlayCircle,
  Receipt,
  X,
} from 'lucide-react';

interface HelpTopic {
  id: string;
  title: string;
  summary: string;
  points: string[];
  icon: React.ReactNode;
}

const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'cotizaciones',
    title: 'Cotizaciones',
    summary: 'Propuestas comerciales en PDF antes de confirmar una reserva.',
    points: [
      'Pulsa «Nueva cotización» dentro de la pestaña COTIZACIONES.',
      'Completa cliente, fechas, salones/servicios, condiciones e importes.',
      'Guarda como borrador si aún debes editarla, o emítela cuando esté lista para enviar.',
      'Una cotización emitida no se modifica directamente para cuidar el historial: si necesitas cambios, usa «Duplicar».',
    ],
    icon: <FileText size={16} className="text-[#182865]" />,
  },
  {
    id: 'recibos',
    title: 'Recibos',
    summary: 'Comprobantes en PDF independientes de la agenda y los pagos.',
    points: [
      'Pulsa «Nuevo recibo» en la pestaña RECIBOS o crea uno desde una cotización existente.',
      'Puedes registrar dirección del cliente, modalidad (crédito/contado), reserva y una nota al pie.',
      'Emitir o anular un recibo no marca automáticamente ninguna reserva como pagada en la agenda.',
    ],
    icon: <Receipt size={16} className="text-[#FF9305]" />,
  },
  {
    id: 'numeracion',
    title: 'Numeración automática',
    summary: 'Correlativo mensual automático con formato NN-MM-AAAA.',
    points: [
      'Cada mes y año lleva su propia secuencia empezando en 01 (ejemplo: 01-12-2026, 02-12-2026).',
      'Cotizaciones y recibos tienen contadores independientes.',
      'Una vez asignado el número a un borrador, se conserva aunque edites el documento.',
    ],
    icon: <Hash size={16} className="text-[#182865]" />,
  },
  {
    id: 'salones',
    title: 'Múltiples salones y servicios',
    summary: 'Cada espacio y servicio se registra como un concepto separado.',
    points: [
      'Pulsa varios botones de salones para añadir 1, 2, 3 o más en un mismo documento.',
      'En cada renglón define la cantidad de días, horas o unidades (no la mezcles con la cantidad de salones).',
      'Ingresa el precio unitario de cada concepto; el subtotal y el total se calculan solos.',
    ],
    icon: <Building2 size={16} className="text-[#182865]" />,
  },
  {
    id: 'pdf',
    title: 'Vista previa y generación de PDF',
    summary: 'Revisa el formato oficial A4 antes de descargar.',
    points: [
      'En computadora ves la hoja A4 junto al formulario; en teléfono toca «Ver documento».',
      'Usa «Ajustar» para ver la hoja completa o «+» / «100%» para leer de cerca sin deformar el diseño.',
      'Pulsa «Descargar PDF» para guardar el archivo listo para compartir con el cliente.',
    ],
    icon: <FileDown size={16} className="text-[#FF9305]" />,
  },
  {
    id: 'conversion',
    title: 'Crear recibo desde una cotización',
    summary: 'Reutiliza los datos de una cotización sin escribir todo de nuevo.',
    points: [
      'Abre la cotización o usa el ícono de recibo en la lista y pulsa «Crear recibo desde esta cotización».',
      'Se recuperan cliente, salones, servicios, precios, moneda y descuento.',
      'El impuesto inicia desactivado para que verifiques si aplica antes de emitir.',
      'Si la cotización ya tiene recibos vinculados, el sistema te avisará para evitar duplicados accidentales.',
    ],
    icon: <ArrowRightLeft size={16} className="text-[#182865]" />,
  },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onReplayTutorial: () => void;
}

export function DocumentsHelpModal({ isOpen, onClose, onReplayTutorial }: Props) {
  const [openTopicId, setOpenTopicId] = useState<string>('cotizaciones');

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center p-0 sm:p-4 bg-slate-900/50 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="docs-help-title"
    >
      <div className="bg-white w-full max-w-2xl rounded-none sm:rounded-3xl shadow-2xl border-0 sm:border border-slate-200 overflow-hidden sm:my-auto h-[100dvh] sm:h-auto sm:max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#182865] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 text-[#FF9305] flex items-center justify-center shrink-0">
              <HelpCircle size={20} />
            </div>
            <div className="min-w-0">
              <h2 id="docs-help-title" className="text-base sm:text-lg font-bold truncate">
                Ayuda y cómo funciona
              </h2>
              <p className="text-xs text-blue-100/80 truncate">
                Guía práctica de Cotizaciones y Recibos de Zona Coworking
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Cerrar ayuda"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-slate-50/60">
          <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-amber-950">
              <p className="font-bold">¿Prefieres un recorrido guiado paso a paso?</p>
              <p className="text-amber-900 mt-0.5">
                Repasa en menos de 1 minuto cómo usar todas las secciones del módulo.
              </p>
            </div>
            <button
              type="button"
              onClick={onReplayTutorial}
              className="px-4 min-h-[42px] sm:min-h-[38px] rounded-xl bg-[#FF9305] hover:bg-[#e58404] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <PlayCircle size={15} />
              <span>Volver a ver el tutorial</span>
            </button>
          </div>

          <div className="space-y-2">
            {HELP_TOPICS.map((topic) => {
              const expanded = openTopicId === topic.id;
              return (
                <div
                  key={topic.id}
                  className="bg-white rounded-2xl border border-slate-200 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenTopicId(expanded ? '' : topic.id)}
                    aria-expanded={expanded}
                    className="w-full px-4 py-3.5 min-h-[54px] flex items-center justify-between gap-3 text-left hover:bg-slate-50 cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
                        {topic.icon}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#182865] leading-snug">
                          {topic.title}
                        </p>
                        <p className="text-xs text-slate-500 leading-snug">
                          {topic.summary}
                        </p>
                      </div>
                    </div>
                    <ChevronDown
                      size={18}
                      className={`text-slate-400 shrink-0 transition-transform ${
                        expanded ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {expanded && (
                    <div className="px-4 pb-4 pt-1 border-t border-slate-100">
                      <ul className="space-y-2 text-xs text-slate-700 leading-relaxed list-disc pl-5">
                        {topic.points.map((point) => (
                          <li key={point}>{point}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 bg-white border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 min-h-[44px] sm:min-h-[40px] rounded-xl bg-[#182865] hover:bg-[#1f3280] text-white text-xs sm:text-sm font-bold cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
