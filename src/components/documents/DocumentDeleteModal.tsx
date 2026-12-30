import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldAlert, Trash2, X } from 'lucide-react';

interface Props {
  isOpen: boolean;
  kind: 'cotizacion' | 'recibo';
  documentNumber: string;
  clientName: string;
  totalLabel: string;
  statusLabel: string;
  relatedCount?: number;
  relatedSummary?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}

const REQUIRED_WORD = 'ELIMINAR';

/**
 * Modal de confirmación segura reutilizable (sin librerías externas ni backdrop-blur):
 * - Cotizaciones: doble confirmación explícita («Sí, eliminar definitivamente»).
 * - Recibos: triple protección (1ª confirmación → 2ª confirmación → escribir ELIMINAR).
 */
export function DocumentDeleteModal({
  isOpen,
  kind,
  documentNumber,
  clientName,
  totalLabel,
  statusLabel,
  relatedCount = 0,
  relatedSummary,
  busy = false,
  onCancel,
  onConfirm,
}: Props) {
  const isReceipt = kind === 'recibo';
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [typedWord, setTypedWord] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const inFlightRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setTypedWord('');
      setSubmitting(false);
      inFlightRef.current = false;
    }
  }, [isOpen, documentNumber]);

  useEffect(() => {
    if (isOpen && isReceipt && step === 3) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, isReceipt, step]);

  if (!isOpen) return null;

  const isBusy = busy || submitting;
  const wordMatches = typedWord.trim() === REQUIRED_WORD;
  const docLabel = isReceipt ? 'recibo' : 'cotización';
  const DocLabel = isReceipt ? 'Recibo' : 'Cotización';
  const totalSteps = isReceipt ? 3 : 2;

  const handleClose = () => {
    if (isBusy) return;
    onCancel();
  };

  const handleFinalConfirm = async () => {
    if (isBusy || inFlightRef.current) return;
    if (isReceipt && !wordMatches) return;
    inFlightRef.current = true;
    setSubmitting(true);
    try {
      await onConfirm();
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-doc-title"
    >
      <div className="bg-white w-full max-w-lg rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 bg-rose-700 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              {step === 1 ? <AlertTriangle size={18} /> : <ShieldAlert size={18} />}
            </div>
            <div className="min-w-0">
              <h2 id="delete-doc-title" className="text-sm sm:text-base font-bold leading-tight">
                {step === 1 && `Solicitar eliminación de ${docLabel}`}
                {step === 2 && !isReceipt && 'Confirmación final de eliminación'}
                {step === 2 && isReceipt && 'Segunda confirmación obligatoria'}
                {step === 3 && isReceipt && 'Verificación final de seguridad'}
              </h2>
              <p className="text-[11px] text-rose-100 mt-0.5">
                Paso {step} de {totalSteps} · Protección contra eliminaciones accidentales
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isBusy}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-50"
            aria-label="Cerrar ventana"
          >
            <X size={18} />
          </button>
        </div>

        {/* Step progress bar */}
        <div className="grid gap-1 px-5 pt-3 bg-white" style={{ gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))` }}>
          {Array.from({ length: totalSteps }).map((_, idx) => (
            <div
              key={idx}
              className={`h-1.5 rounded-full transition-colors ${
                idx + 1 <= step ? 'bg-rose-600' : 'bg-slate-200'
              }`}
            />
          ))}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Document Summary Card */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5 text-xs sm:text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">{DocLabel}</span>
              <span className="font-mono font-extrabold text-[#182865] tabular-nums">
                {documentNumber}
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="text-slate-500 font-semibold shrink-0">Cliente</span>
              <span className="font-bold text-slate-900 text-right break-words min-w-0">
                {clientName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Total</span>
              <span className="font-extrabold text-[#182865] tabular-nums">
                {totalLabel}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-semibold">Estado</span>
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-700">
                {statusLabel}
              </span>
            </div>
          </div>

          {/* Step-specific warnings */}
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                Estás solicitando eliminar {isReceipt ? 'el recibo' : 'la cotización'}{' '}
                <strong className="font-mono text-slate-900">{documentNumber}</strong>.
                {isReceipt
                  ? ' Los recibos son registros administrativos de pago, por lo que esta acción requiere una verificación adicional.'
                  : ' Se retirará del historial principal. Su número correlativo no volverá a reutilizarse.'}
              </p>

              {!isReceipt && relatedCount > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle size={15} className="text-[#FF9305] shrink-0" />
                    <span>
                      {relatedCount === 1
                        ? 'Esta cotización tiene 1 recibo relacionado'
                        : `Esta cotización tiene ${relatedCount} recibos relacionados`}
                    </span>
                  </div>
                  <p className="text-amber-900 leading-relaxed">
                    {relatedSummary ? `${relatedSummary}. ` : ''}
                    <strong>Ningún recibo será eliminado ni modificado.</strong> Los recibos conservarán su referencia informativa y sus montos intactos.
                  </p>
                </div>
              )}

              {isReceipt && relatedSummary && (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#182865]">
                  {relatedSummary}. La cotización original <strong>no</strong> será eliminada ni modificada.
                </div>
              )}
            </div>
          )}

          {step === 2 && !isReceipt && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-950 space-y-1.5">
              <p className="font-bold">¿Confirmas que deseas eliminar esta cotización?</p>
              <p className="text-xs text-rose-900 leading-relaxed">
                Quedará retirada de los historiales activos y archivados, conservando registro de trazabilidad interna. El número{' '}
                <strong className="font-mono">{documentNumber}</strong> nunca será reutilizado.
                {relatedCount > 0 && ' Los recibos vinculados seguirán existiendo intactos.'}
              </p>
            </div>
          )}

          {step === 2 && isReceipt && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-950 space-y-1.5">
              <p className="font-bold">Atención: estás eliminando un registro de pago.</p>
              <p className="text-xs text-rose-900 leading-relaxed">
                Si solo deseas guardarlo fuera de la vista principal sin eliminarlo, cancela y usa la opción{' '}
                <strong>Archivar</strong>. En el siguiente paso deberás escribir{' '}
                <strong className="font-mono">{REQUIRED_WORD}</strong> para confirmar.
              </p>
            </div>
          )}

          {step === 3 && isReceipt && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                Para habilitar el botón definitivo, escribe exactamente la palabra{' '}
                <strong className="font-mono text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
                  {REQUIRED_WORD}
                </strong>{' '}
                en mayúsculas:
              </p>
              <input
                ref={inputRef}
                type="text"
                value={typedWord}
                onChange={(e) => setTypedWord(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && wordMatches && !isBusy) {
                    handleFinalConfirm();
                  }
                }}
                placeholder={`Escribe ${REQUIRED_WORD}`}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                disabled={isBusy}
                className={`w-full px-3.5 py-2.5 min-h-[46px] rounded-xl border text-base sm:text-sm font-mono font-bold tracking-wider uppercase focus:outline-none focus:ring-2 ${
                  typedWord.length === 0
                    ? 'border-slate-300 text-slate-900 focus:ring-rose-500/20'
                    : wordMatches
                    ? 'border-rose-500 bg-rose-50/40 text-rose-900 focus:ring-rose-500/30'
                    : 'border-amber-400 bg-amber-50/30 text-slate-800 focus:ring-amber-400/30'
                }`}
              />
              <p className="text-[11px] text-slate-500">
                El número <strong className="font-mono">{documentNumber}</strong> no podrá reutilizarse y quedará constancia interna de esta eliminación.
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              if (step === 1) handleClose();
              else setStep((prev) => (prev === 3 ? 2 : 1));
            }}
            disabled={isBusy}
            className="w-full sm:w-auto px-4 min-h-[44px] sm:min-h-[40px] rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
          >
            {step === 1 ? 'Cancelar' : 'Volver'}
          </button>

          {step === 1 && (
            <button
              type="button"
              onClick={() => setStep(2)}
              disabled={isBusy}
              className="w-full sm:w-auto px-5 min-h-[44px] sm:min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              Continuar
            </button>
          )}

          {step === 2 && !isReceipt && (
            <button
              type="button"
              onClick={handleFinalConfirm}
              disabled={isBusy}
              className="w-full sm:w-auto px-5 min-h-[44px] sm:min-h-[40px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Trash2 size={15} />
              <span>{isBusy ? 'Eliminando...' : 'Sí, eliminar definitivamente'}</span>
            </button>
          )}

          {step === 2 && isReceipt && (
            <button
              type="button"
              onClick={() => setStep(3)}
              disabled={isBusy}
              className="w-full sm:w-auto px-5 min-h-[44px] sm:min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
            >
              Sí, continuar al paso final
            </button>
          )}

          {step === 3 && isReceipt && (
            <button
              type="button"
              onClick={handleFinalConfirm}
              disabled={!wordMatches || isBusy}
              className="w-full sm:w-auto px-5 min-h-[44px] sm:min-h-[40px] rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 size={15} />
              <span>{isBusy ? 'Eliminando...' : 'Sí, eliminar definitivamente'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
