import React, { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileEdit,
  History,
  ListChecks,
  Lock,
  Receipt,
  Trash2,
  X,
} from 'lucide-react';
import { RECEIPT_STATUSES, ReceiptDocument, ReceiptStatus } from '../../types/quotes';
import { formatQuoteMoney } from '../../utils/quoteCalculations';
import { ReceiptDocumentPreview } from './ReceiptDocumentPreview';
import { ReceiptStatusBadge } from './ReceiptStatusBadge';

interface Props {
  receipt: ReceiptDocument;
  onClose: () => void;
  onEditDraft: (receipt: ReceiptDocument) => void;
  onDuplicate: (receipt: ReceiptDocument) => void;
  onDownloadPdf: (receipt: ReceiptDocument) => void;
  onChangeStatus: (receiptId: string, newStatus: ReceiptStatus) => void;
  onViewSourceQuote?: (sourceQuoteId?: string, sourceQuoteNumber?: string) => void;
  onToggleArchive?: (receipt: ReceiptDocument) => Promise<void> | void;
  onRequestDelete?: (receipt: ReceiptDocument) => void;
  archiveBusy?: boolean;
}

export function ReceiptDetailModal({
  receipt,
  onClose,
  onEditDraft,
  onDuplicate,
  onDownloadPdf,
  onChangeStatus,
  onViewSourceQuote,
  onToggleArchive,
  onRequestDelete,
  archiveBusy = false,
}: Props) {
  const [viewMode, setViewMode] = useState<'summary' | 'preview'>('preview');
  const isDraft = receipt.status === 'Borrador';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-5xl rounded-none sm:rounded-3xl shadow-2xl border-0 sm:border border-slate-200 overflow-hidden sm:my-auto h-[100dvh] sm:h-auto sm:max-h-[94vh] flex flex-col">
        {/* Header */}
        <div className="px-4 sm:px-7 py-3.5 sm:py-4 bg-[#182865] text-white flex items-start justify-between gap-3 shrink-0">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-base sm:text-lg font-extrabold tracking-tight font-mono">
                <Receipt size={18} className="text-[#FF9305]" />
                {receipt.receiptNumber}
              </span>
              <ReceiptStatusBadge status={receipt.status} />
              {!isDraft && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-white/15 text-blue-100">
                  <Lock size={11} /> Histórico inmutable
                </span>
              )}
              {receipt.archived && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-400/25 text-amber-100 border border-amber-300/40">
                  <Archive size={11} /> Archivado
                </span>
              )}
            </div>
            <p className="text-xs text-blue-100/80 truncate">
              {receipt.client.name} · {receipt.issueDate} · Resp: {receipt.responsibleName}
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

        {/* View switcher */}
        <div className="px-3.5 sm:px-7 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="grid grid-cols-2 sm:flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setViewMode('preview')}
              className={`px-3 min-h-[40px] sm:min-h-0 sm:py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                viewMode === 'preview'
                  ? 'bg-[#182865] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Eye size={13} />
              <span>Ver documento</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('summary')}
              className={`px-3 min-h-[40px] sm:min-h-0 sm:py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                viewMode === 'summary'
                  ? 'bg-[#182865] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ListChecks size={13} />
              <span>Datos e Historial</span>
            </button>
          </div>

          <span className="hidden sm:inline text-[11px] text-slate-500">
            Total: <strong className="text-[#182865] tabular-nums">{formatQuoteMoney(receipt.total, receipt.currency)}</strong>
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 bg-slate-50/50">
          {viewMode === 'preview' ? (
            <ReceiptDocumentPreview
              onDownloadPdf={() => onDownloadPdf(receipt)}
              data={{
                receiptNumber: receipt.receiptNumber,
                issueDate: receipt.issueDate,
                client: receipt.client,
                commercialInfo: receipt.commercialInfo,
                items: receipt.items,
                currency: receipt.currency,
                subtotal: receipt.subtotal,
                discountType: receipt.discountType,
                discountValue: receipt.discountValue,
                discountAmount: receipt.discountAmount,
                taxEnabled: receipt.taxEnabled,
                taxLabel: receipt.taxLabel,
                taxRate: receipt.taxRate,
                taxAmount: receipt.taxAmount,
                total: receipt.total,
                note: receipt.note,
                sourceQuoteNumber: receipt.sourceQuoteNumber,
              }}
            />
          ) : (
            <div className="space-y-5 max-w-4xl mx-auto">
              {receipt.archived && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-start sm:items-center gap-2">
                    <Archive size={15} className="text-[#FF9305] shrink-0 mt-0.5 sm:mt-0" />
                    <span>
                      <strong>Recibo archivado</strong> (datos e importes originales intactos).
                      {receipt.archivedBy && receipt.archivedAt
                        ? ` Por ${receipt.archivedBy} el ${new Date(receipt.archivedAt).toLocaleString('es-VE')}.`
                        : ''}
                    </span>
                  </div>
                  {onToggleArchive && (
                    <button
                      type="button"
                      onClick={() => onToggleArchive(receipt)}
                      disabled={archiveBusy}
                      className="self-start sm:self-center px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:border-[#182865] text-[#182865] font-bold flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      <ArchiveRestore size={14} />
                      <span>Restaurar</span>
                    </button>
                  )}
                </div>
              )}

              {/* Manual status selector */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold text-[#182865]">Estado del recibo (control manual)</span>
                  <span className="text-[11px] text-slate-400">
                    Emitir o anular no modifica pagos en la agenda
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {RECEIPT_STATUSES.map((st) => {
                    const active = receipt.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onChangeStatus(receipt.id, st)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#182865] text-white border-[#182865]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Client & Conditions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-1.5 text-xs">
                  <h3 className="font-bold text-[#182865] text-sm mb-2">Cliente</h3>
                  <p><span className="text-slate-500 font-semibold">Nombre:</span> {receipt.client.name}</p>
                  {receipt.client.address && (
                    <p><span className="text-slate-500 font-semibold">Dirección:</span> {receipt.client.address}</p>
                  )}
                  {receipt.client.taxId && (
                    <p><span className="text-slate-500 font-semibold">RIF/Cédula:</span> {receipt.client.taxId}</p>
                  )}
                  {receipt.client.phone && (
                    <p><span className="text-slate-500 font-semibold">Teléfono:</span> {receipt.client.phone}</p>
                  )}
                  {receipt.client.email && (
                    <p><span className="text-slate-500 font-semibold">Correo:</span> {receipt.client.email}</p>
                  )}
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-1.5 text-xs">
                  <h3 className="font-bold text-[#182865] text-sm mb-2">Condiciones</h3>
                  <p>
                    <span className="text-slate-500 font-semibold">Observaciones:</span>{' '}
                    {receipt.commercialInfo?.observationsLabel || '—'}
                  </p>
                  <p>
                    <span className="text-slate-500 font-semibold">Crédito/Contado:</span>{' '}
                    {receipt.commercialInfo?.paymentMode || '—'}
                  </p>
                  <p>
                    <span className="text-slate-500 font-semibold">Reserva:</span>{' '}
                    {receipt.commercialInfo?.reservationText || '—'}
                  </p>
                  {receipt.sourceQuoteNumber && (
                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-slate-500 font-semibold">Ref. Cotización:</span>
                      {onViewSourceQuote ? (
                        <button
                          type="button"
                          onClick={() => onViewSourceQuote(receipt.sourceQuoteId, receipt.sourceQuoteNumber)}
                          className="inline-flex items-center gap-1 font-mono font-bold text-[#182865] hover:underline cursor-pointer"
                        >
                          <span>{receipt.sourceQuoteNumber}</span>
                          <ExternalLink size={12} className="text-[#FF9305]" />
                        </button>
                      ) : (
                        <span className="font-mono font-bold text-[#182865]">{receipt.sourceQuoteNumber}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Items breakdown */}
              <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {/* Desktop Table */}
                <table className="hidden sm:table w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                    <tr>
                      <th className="py-2.5 px-3 font-bold">Cant.</th>
                      <th className="py-2.5 px-3 font-bold">Artículo / Servicio</th>
                      <th className="py-2.5 px-3 font-bold text-right">P/Unit</th>
                      <th className="py-2.5 px-3 font-bold text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {receipt.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 px-3 font-semibold tabular-nums whitespace-nowrap">
                          {item.quantity} {item.unitLabel || ''}
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-bold text-slate-800">{item.serviceName}</p>
                          {item.description && (
                            <p className="text-slate-500 whitespace-pre-line mt-0.5">{item.description}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                          {formatQuoteMoney(item.unitPrice, receipt.currency)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-[#182865] tabular-nums whitespace-nowrap">
                          {formatQuoteMoney(item.subtotal, receipt.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Mobile Stacked Cards */}
                <div className="sm:hidden divide-y divide-slate-100">
                  {receipt.items.map((item, idx) => (
                    <div key={item.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[11px] font-bold text-slate-400">#{idx + 1}</span>
                          <p className="text-sm font-bold text-slate-900 leading-snug">{item.serviceName}</p>
                        </div>
                        <span className="text-sm font-extrabold text-[#182865] tabular-nums whitespace-nowrap shrink-0">
                          {formatQuoteMoney(item.subtotal, receipt.currency)}
                        </span>
                      </div>
                      {item.description && (
                        <p className="text-xs text-slate-500 whitespace-pre-line leading-relaxed">{item.description}</p>
                      )}
                      <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                        <span className="tabular-nums">
                          Cant: <strong>{item.quantity}</strong> {item.unitLabel || ''}
                        </span>
                        <span className="tabular-nums">
                          P/Unit: <strong>{formatQuoteMoney(item.unitPrice, receipt.currency)}</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Audit history */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#182865]">
                  <History size={16} className="text-[#FF9305]" />
                  <span>Historial de cambios</span>
                </div>
                <div className="space-y-2">
                  {receipt.statusHistory.map((h, i) => (
                    <div key={`${h.changedAt}_${i}`} className="flex items-center justify-between gap-3 text-xs border-b border-slate-100 pb-2 last:border-b-0 last:pb-0">
                      <div className="flex items-center gap-2">
                        <ReceiptStatusBadge status={h.status} />
                        <span className="text-slate-700 font-medium">{h.note || `Cambio a ${h.status}`}</span>
                      </div>
                      <span className="text-slate-400 flex items-center gap-1 whitespace-nowrap">
                        <Clock size={12} />
                        {new Date(h.changedAt).toLocaleString('es-VE')} · {h.changedBy}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-4 sm:px-7 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {isDraft && !receipt.archived && (
              <button
                type="button"
                onClick={() => onEditDraft(receipt)}
                className="px-3.5 sm:px-4 min-h-[44px] sm:min-h-[40px] rounded-xl border border-[#182865] text-[#182865] hover:bg-blue-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <FileEdit size={14} />
                <span>Editar</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDuplicate(receipt)}
              disabled={archiveBusy}
              className="px-3.5 sm:px-4 min-h-[44px] sm:min-h-[40px] rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Copy size={14} />
              <span>Duplicar</span>
            </button>
            {onToggleArchive && (
              <button
                type="button"
                onClick={() => onToggleArchive(receipt)}
                disabled={archiveBusy}
                className="px-3 sm:px-3.5 min-h-[44px] sm:min-h-[40px] rounded-xl border border-slate-200 text-slate-600 hover:text-[#182865] hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                title={receipt.archived ? 'Restaurar recibo' : 'Archivar recibo'}
              >
                {receipt.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                <span>{receipt.archived ? 'Restaurar' : 'Archivar'}</span>
              </button>
            )}
            {onRequestDelete && (
              <button
                type="button"
                onClick={() => onRequestDelete(receipt)}
                disabled={archiveBusy}
                className="px-3 sm:px-3.5 min-h-[44px] sm:min-h-[40px] rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                title="Eliminar recibo"
              >
                <Trash2 size={14} />
                <span>Eliminar</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onDownloadPdf(receipt)}
            className="flex-1 sm:flex-none px-5 min-h-[44px] sm:min-h-[40px] rounded-xl bg-[#FF9305] hover:bg-[#e58404] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm shadow-orange-500/20 cursor-pointer"
          >
            <Download size={15} />
            <span>Descargar PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
