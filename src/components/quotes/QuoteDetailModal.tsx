import React, { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  CalendarCheck,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileEdit,
  FileText,
  History,
  Lock,
  Receipt,
  Trash2,
  X,
} from 'lucide-react';
import Swal from 'sweetalert2';
import { formatTimeRange12h } from '../../types';
import {
  QUOTE_STATUSES,
  QuoteDocument,
  QuoteStatus,
  ReceiptDocument,
} from '../../types/quotes';
import { formatQuoteMoney, isQuotePastExpiration } from '../../utils/quoteCalculations';
import { QuoteDocumentPreview } from './QuoteDocumentPreview';
import { QuoteStatusBadge } from './QuoteStatusBadge';

interface Props {
  quote: QuoteDocument;
  linkedReceipts?: ReceiptDocument[];
  onClose: () => void;
  onEditDraft: (quote: QuoteDocument) => void;
  onDuplicate: (quote: QuoteDocument) => Promise<void>;
  onDownloadPdf: (quote: QuoteDocument) => Promise<void>;
  onChangeStatus: (quoteId: string, newStatus: QuoteStatus) => Promise<void>;
  onRequestConvert: (quote: QuoteDocument) => void;
  onCreateReceiptFromQuote?: (quote: QuoteDocument) => void;
  onViewLinkedReceipt?: (receipt: ReceiptDocument) => void;
  onToggleArchive?: (quote: QuoteDocument) => Promise<void> | void;
  onRequestDelete?: (quote: QuoteDocument) => void;
  archiveBusy?: boolean;
}

export function QuoteDetailModal({
  quote,
  linkedReceipts = [],
  onClose,
  onEditDraft,
  onDuplicate,
  onDownloadPdf,
  onChangeStatus,
  onRequestConvert,
  onCreateReceiptFromQuote,
  onViewLinkedReceipt,
  onToggleArchive,
  onRequestDelete,
  archiveBusy = false,
}: Props) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<'details' | 'document'>('details');
  const isDraft = quote.status === 'Borrador';
  const isConverted = Boolean(quote.convertedEventId);
  const canConvert = quote.status === 'Aceptada' && !isConverted;
  const isVisuallyExpired = isQuotePastExpiration(quote);

  const handleStatusSelect = async (nextStatus: QuoteStatus) => {
    if (nextStatus === quote.status || busyAction) return;

    const confirm = await Swal.fire({
      title: `¿Cambiar estado a "${nextStatus}"?`,
      text:
        nextStatus === 'Aceptada'
          ? 'La cotización quedará marcada como Aceptada manualmente (no genera reserva ni cobro automático hasta que decidas convertirla).'
          : nextStatus === 'Enviada' && isDraft
          ? 'Al cambiar de Borrador a Enviada se bloqueará la edición directa para preservar el historial.'
          : `Se registrará el cambio de estado en el historial de ${quote.quoteNumber}.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, actualizar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#182865',
      cancelButtonColor: '#64748b',
    });

    if (!confirm.isConfirmed) return;
    setBusyAction(`status:${nextStatus}`);
    try {
      await onChangeStatus(quote.id, nextStatus);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePdfClick = async () => {
    if (busyAction) return;
    setBusyAction('pdf');
    try {
      await onDownloadPdf(quote);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDuplicateClick = async () => {
    if (busyAction) return;
    setBusyAction('duplicate');
    try {
      await onDuplicate(quote);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[105] flex items-center justify-center p-0 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-4xl rounded-none sm:rounded-3xl shadow-2xl border-0 sm:border border-slate-200 overflow-hidden sm:my-auto h-[100dvh] sm:h-auto sm:max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-7 py-3.5 sm:py-4 bg-[#182865] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold font-mono tracking-tight">
                {quote.quoteNumber}
              </h2>
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/15 text-white font-semibold">
                {quote.status}
              </span>
              {quote.archived && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-400/25 text-amber-100 border border-amber-300/40">
                  <Archive size={11} /> Archivada
                </span>
              )}
            </div>
            <p className="text-xs text-blue-100/80 mt-0.5 truncate">
              Cliente: {quote.client.name} · Resp: {quote.responsibleName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Cerrar detalle"
          >
            <X size={18} />
          </button>
        </div>

        {/* View Tabs */}
        <div className="px-3.5 sm:px-7 py-2.5 bg-white border-b border-slate-200 grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setViewTab('details')}
            className={`px-3.5 min-h-[42px] sm:min-h-0 sm:py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              viewTab === 'details'
                ? 'bg-[#182865] text-white'
                : 'text-slate-600 bg-slate-100 sm:bg-transparent hover:bg-slate-100'
            }`}
          >
            <FileText size={14} />
            <span>Resumen y Acciones</span>
          </button>
          <button
            type="button"
            onClick={() => setViewTab('document')}
            className={`px-3.5 min-h-[42px] sm:min-h-0 sm:py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              viewTab === 'document'
                ? 'bg-[#182865] text-white'
                : 'text-slate-600 bg-slate-100 sm:bg-transparent hover:bg-slate-100'
            }`}
          >
            <Eye size={14} />
            <span>Ver documento</span>
          </button>
        </div>

        <div className="p-3.5 sm:p-7 overflow-y-auto space-y-5 sm:space-y-6 flex-1 bg-slate-50/50">
          {viewTab === 'document' ? (
            <QuoteDocumentPreview
              onDownloadPdf={handlePdfClick}
              downloadingPdf={busyAction === 'pdf'}
              data={{
                quoteNumber: quote.quoteNumber,
                issueDate: quote.issueDate,
                expirationDate: quote.expirationDate,
                client: {
                  name: quote.client.name,
                  attention: quote.client.attention,
                  taxId: quote.client.taxId,
                  phone: quote.client.phone,
                  email: quote.client.email,
                },
                commercialConditions: quote.commercialConditions,
                eventDateFallback: quote.eventSchedule?.eventDate,
                items: quote.items,
                currency: quote.currency,
                subtotal: quote.subtotal,
                discountType: quote.discountType,
                discountValue: quote.discountValue,
                discountAmount: quote.discountAmount,
                taxEnabled: quote.taxEnabled,
                taxLabel: quote.taxLabel,
                taxRate: quote.taxRate,
                taxAmount: quote.taxAmount,
                total: quote.total,
                observations: quote.observations,
                termsAndConditions: quote.termsAndConditions,
              }}
            />
          ) : (
          <>
          {/* Quick Actions & Status Manager */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                  Estado actual
                </span>
                <QuoteStatusBadge status={quote.status} isVisuallyExpired={isVisuallyExpired} />
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePdfClick}
                  disabled={Boolean(busyAction)}
                  className="px-4 min-h-[44px] sm:min-h-[40px] rounded-xl bg-[#182865] hover:bg-[#1e3280] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download size={15} />
                  <span>{busyAction === 'pdf' ? 'Generando...' : 'Descargar PDF'}</span>
                </button>

                {isDraft && !quote.archived && (
                  <button
                    type="button"
                    onClick={() => onEditDraft(quote)}
                    className="px-4 min-h-[44px] sm:min-h-[40px] rounded-xl border border-[#182865]/30 bg-blue-50 text-[#182865] hover:bg-blue-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileEdit size={15} />
                    <span>Editar Borrador</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDuplicateClick}
                  disabled={Boolean(busyAction) || archiveBusy}
                  className="px-4 min-h-[44px] sm:min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Copy size={15} />
                  <span>{busyAction === 'duplicate' ? 'Duplicando...' : 'Duplicar'}</span>
                </button>

                {canConvert && !quote.archived && (
                  <button
                    type="button"
                    onClick={() => onRequestConvert(quote)}
                    className="col-span-2 sm:col-span-1 px-4 min-h-[44px] sm:min-h-[40px] rounded-xl bg-[#FF9305] hover:bg-[#e58404] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <CalendarCheck size={15} />
                    <span>Convertir en Reserva</span>
                  </button>
                )}
              </div>
            </div>

            {quote.archived && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start sm:items-center gap-2">
                  <Archive size={15} className="text-[#FF9305] shrink-0 mt-0.5 sm:mt-0" />
                  <span>
                    <strong>Cotización archivada</strong> (datos e importes originales intactos).
                    {quote.archivedBy && quote.archivedAt
                      ? ` Por ${quote.archivedBy} el ${new Date(quote.archivedAt).toLocaleString('es-VE')}.`
                      : ''}
                  </span>
                </div>
                {onToggleArchive && (
                  <button
                    type="button"
                    onClick={() => onToggleArchive(quote)}
                    disabled={archiveBusy || Boolean(busyAction)}
                    className="self-start sm:self-center px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:border-[#182865] text-[#182865] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <ArchiveRestore size={14} />
                    <span>Restaurar</span>
                  </button>
                )}
              </div>
            )}

            {/* Primary workflow action: Create Receipt from this Quote */}
            {onCreateReceiptFromQuote && !quote.archived && (
              <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="text-xs text-slate-600">
                  <span className="font-bold text-[#182865]">¿El cliente confirmó o solicita recibo? </span>
                  Genera un recibo independiente con los datos y conceptos de esta cotización.
                </div>
                <button
                  type="button"
                  onClick={() => onCreateReceiptFromQuote(quote)}
                  disabled={Boolean(busyAction)}
                  className="w-full sm:w-auto px-4 min-h-[44px] sm:min-h-[40px] rounded-xl bg-[#FF9305] hover:bg-[#e58404] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm shadow-orange-500/20 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Receipt size={15} />
                  <span>Crear recibo desde esta cotización</span>
                </button>
              </div>
            )}

            {/* Existing linked receipts notice */}
            {linkedReceipts.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
                <div className="flex items-center gap-2 font-bold">
                  <Receipt size={15} className="text-[#FF9305] shrink-0" />
                  <span>
                    {linkedReceipts.length === 1
                      ? 'Ya existe 1 recibo relacionado con esta cotización:'
                      : `Ya existen ${linkedReceipts.length} recibos relacionados con esta cotización:`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {linkedReceipts.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => onViewLinkedReceipt?.(r)}
                      disabled={!onViewLinkedReceipt}
                      className="px-3 min-h-[38px] sm:min-h-[32px] rounded-lg bg-white border border-amber-300 hover:border-[#182865] text-[#182865] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:cursor-default"
                    >
                      <span className="font-mono">{r.receiptNumber}</span>
                      <span className="text-[11px] font-medium text-slate-500">({r.status})</span>
                      {onViewLinkedReceipt && <ExternalLink size={12} className="text-[#FF9305]" />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isConverted && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2 font-semibold">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                <span>
                  Ya convertida en reserva de agenda (ID: <code className="font-mono">{quote.convertedEventId}</code>). Bloqueada contra duplicados.
                </span>
              </div>
            )}

            {!isDraft && (
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                <Lock size={14} className="shrink-0 text-slate-500" />
                <span>
                  Documento histórico inmutable: los conceptos e importes originales se conservan intactos. Si necesitas cambios, usa <strong>Duplicar</strong>.
                </span>
              </div>
            )}

            {/* Manual status switcher */}
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold text-slate-500 block mb-2">
                  Actualizar estado manualmente:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {QUOTE_STATUSES.map((st) => {
                    const isCurrent = quote.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={isCurrent || Boolean(busyAction) || archiveBusy}
                        onClick={() => handleStatusSelect(st)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          isCurrent
                            ? 'bg-[#182865] text-white cursor-default'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-50'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(onToggleArchive || onRequestDelete) && (
                <div className="flex items-center gap-1.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100 shrink-0">
                  {onToggleArchive && (
                    <button
                      type="button"
                      onClick={() => onToggleArchive(quote)}
                      disabled={archiveBusy || Boolean(busyAction)}
                      className="px-3 min-h-[38px] sm:min-h-[34px] rounded-lg border border-slate-200 text-slate-600 hover:text-[#182865] hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      {quote.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                      <span>{quote.archived ? 'Restaurar' : 'Archivar'}</span>
                    </button>
                  )}
                  {onRequestDelete && (
                    <button
                      type="button"
                      onClick={() => onRequestDelete(quote)}
                      disabled={archiveBusy || Boolean(busyAction)}
                      className="px-3 min-h-[38px] sm:min-h-[34px] rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 size={14} />
                      <span>Eliminar</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Client & Metadata */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-2 text-sm">
              <h3 className="text-xs font-bold text-[#182865] uppercase tracking-wider mb-2">
                Datos del Cliente
              </h3>
              <p className="font-bold text-slate-900">{quote.client.name}</p>
              {quote.client.attention && (
                <p className="text-xs text-slate-600">Atención: {quote.client.attention}</p>
              )}
              {quote.client.taxId && (
                <p className="text-xs text-slate-600">RIF / Cédula: {quote.client.taxId}</p>
              )}
              {quote.client.phone && (
                <p className="text-xs text-slate-600">Teléfono: {quote.client.phone}</p>
              )}
              {quote.client.email && (
                <p className="text-xs text-slate-600">Email: {quote.client.email}</p>
              )}
              {quote.client.address && (
                <p className="text-xs text-slate-600">Dirección: {quote.client.address}</p>
              )}
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-2 text-sm">
              <h3 className="text-xs font-bold text-[#182865] uppercase tracking-wider mb-2">
                Detalles y Referencia
              </h3>
              <div className="grid grid-cols-2 gap-y-1.5 text-xs">
                <span className="text-slate-500">Emisión:</span>
                <span className="font-semibold text-slate-800 tabular-nums">{quote.issueDate}</span>
                <span className="text-slate-500">Vencimiento:</span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {quote.expirationDate || 'No definida'}
                </span>
                <span className="text-slate-500">Moneda:</span>
                <span className="font-semibold text-slate-800">{quote.currency}</span>
                {quote.eventSchedule?.eventDate && (
                  <>
                    <span className="text-slate-500">Fecha ref. agenda:</span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {quote.eventSchedule.eventDate}
                    </span>
                  </>
                )}
                {(quote.eventSchedule?.startTime || quote.eventSchedule?.endTime) && (
                  <>
                    <span className="text-slate-500">Horario ref.:</span>
                    <span className="font-semibold text-slate-800 tabular-nums">
                      {formatTimeRange12h(quote.eventSchedule.startTime, quote.eventSchedule.endTime)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#182865] uppercase tracking-wider">
                Conceptos Cotizados ({quote.items.length})
              </h3>
            </div>
            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-xs">
                    <th className="py-2.5 px-4 font-bold">#</th>
                    <th className="py-2.5 px-4 font-bold">Espacio / Servicio</th>
                    <th className="py-2.5 px-4 font-bold text-center">Cant.</th>
                    <th className="py-2.5 px-4 font-bold text-right">P. Unit.</th>
                    <th className="py-2.5 px-4 font-bold text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quote.items.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="py-3 px-4 text-slate-400 tabular-nums align-top">{idx + 1}</td>
                      <td className="py-3 px-4 align-top">
                        <p className="font-bold text-slate-800">{item.serviceName}</p>
                        {item.description && (
                          <p className="text-xs text-slate-500 mt-0.5 whitespace-pre-line">
                            {item.description}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center tabular-nums align-top">
                        {item.quantity} {item.unitLabel || ''}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums align-top whitespace-nowrap">
                        {formatQuoteMoney(item.unitPrice, quote.currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-[#182865] tabular-nums align-top whitespace-nowrap">
                        {formatQuoteMoney(item.subtotal, quote.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Concept Cards */}
            <div className="sm:hidden divide-y divide-slate-100">
              {quote.items.map((item, idx) => (
                <div key={item.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[11px] font-bold text-slate-400">#{idx + 1}</span>
                      <p className="text-sm font-bold text-slate-900 leading-snug">
                        {item.serviceName}
                      </p>
                    </div>
                    <span className="text-sm font-extrabold text-[#182865] tabular-nums whitespace-nowrap shrink-0">
                      {formatQuoteMoney(item.subtotal, quote.currency)}
                    </span>
                  </div>
                  {item.description && (
                    <p className="text-xs text-slate-500 whitespace-pre-line leading-relaxed">
                      {item.description}
                    </p>
                  )}
                  <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                    <span className="tabular-nums">
                      Cantidad: <strong>{item.quantity}</strong> {item.unitLabel || ''}
                    </span>
                    <span className="tabular-nums">
                      P/Unit: <strong>{formatQuoteMoney(item.unitPrice, quote.currency)}</strong>
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Totals footer */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 flex justify-end">
              <div className="w-full sm:w-72 space-y-2 text-xs sm:text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-semibold tabular-nums">
                    {formatQuoteMoney(quote.subtotal, quote.currency)}
                  </span>
                </div>
                {quote.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>
                      Descuento {quote.discountType === 'percentage' ? `(${quote.discountValue}%)` : ''}
                    </span>
                    <span className="font-semibold tabular-nums">
                      - {formatQuoteMoney(quote.discountAmount, quote.currency)}
                    </span>
                  </div>
                )}
                {quote.taxEnabled && quote.taxAmount > 0 && (
                  <div className="flex justify-between text-slate-600">
                    <span>
                      {quote.taxLabel || 'Impuesto'} ({quote.taxRate}%)
                    </span>
                    <span className="font-semibold tabular-nums">
                      {formatQuoteMoney(quote.taxAmount, quote.currency)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 flex justify-between items-center">
                  <span className="font-bold text-[#182865]">Total ({quote.currency})</span>
                  <span className="text-lg font-extrabold text-[#182865] tabular-nums">
                    {formatQuoteMoney(quote.total, quote.currency)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Observations & Terms */}
          {(quote.observations || quote.termsAndConditions) && (
            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3 text-xs sm:text-sm">
              {quote.observations && (
                <div>
                  <span className="font-bold text-[#182865] block mb-1">Observaciones</span>
                  <p className="text-slate-600 whitespace-pre-line">{quote.observations}</p>
                </div>
              )}
              {quote.termsAndConditions && (
                <div>
                  <span className="font-bold text-[#182865] block mb-1">Condiciones</span>
                  <p className="text-slate-600 whitespace-pre-line">{quote.termsAndConditions}</p>
                </div>
              )}
            </div>
          )}

          {/* Status History */}
          {quote.statusHistory && quote.statusHistory.length > 0 && (
            <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#182865] uppercase tracking-wider">
                <History size={14} className="text-[#FF9305]" />
                <span>Historial de la Cotización</span>
              </div>
              <ul className="space-y-2 text-xs">
                {quote.statusHistory.map((entry, i) => (
                  <li
                    key={`${entry.changedAt}_${i}`}
                    className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0"
                  >
                    <div>
                      <span className="font-bold text-slate-800">{entry.status}</span>
                      {entry.note && <span className="text-slate-500"> · {entry.note}</span>}
                    </div>
                    <span className="text-slate-400 tabular-nums">
                      {new Date(entry.changedAt).toLocaleString('es-VE')} · {entry.changedBy}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          </>
          )}
        </div>
      </div>
    </div>
  );
}
