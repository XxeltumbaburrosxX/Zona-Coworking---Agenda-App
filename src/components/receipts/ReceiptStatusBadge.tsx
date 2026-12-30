import React from 'react';
import { ReceiptStatus } from '../../types/quotes';

export function ReceiptStatusBadge({ status }: { status: ReceiptStatus }) {
  const styles: Record<ReceiptStatus, string> = {
    Borrador: 'bg-slate-100 text-slate-700 border-slate-200',
    Emitido: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Anulado: 'bg-rose-50 text-rose-700 border-rose-200',
  };

  const dots: Record<ReceiptStatus, string> = {
    Borrador: 'bg-slate-400',
    Emitido: 'bg-emerald-500',
    Anulado: 'bg-rose-500',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap ${styles[status]}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dots[status]}`} />
      <span>{status}</span>
    </span>
  );
}
