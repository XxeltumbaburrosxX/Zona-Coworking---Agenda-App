import React from 'react';
import {
  CheckCircle2,
  Clock,
  FileEdit,
  Send,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { QuoteStatus } from '../../types/quotes';

interface Props {
  status: QuoteStatus;
  isVisuallyExpired?: boolean;
}

const STATUS_STYLE_MAP: Record<
  QuoteStatus,
  { container: string; label: string; Icon: React.ComponentType<{ size?: number; className?: string }> }
> = {
  Borrador: {
    container: 'bg-slate-100 text-slate-700 border-slate-200',
    label: 'Borrador',
    Icon: FileEdit,
  },
  Enviada: {
    container: 'bg-blue-50 text-[#182865] border-blue-200',
    label: 'Enviada',
    Icon: Send,
  },
  Aceptada: {
    container: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    label: 'Aceptada',
    Icon: CheckCircle2,
  },
  Rechazada: {
    container: 'bg-rose-50 text-rose-700 border-rose-200',
    label: 'Rechazada',
    Icon: XCircle,
  },
  Vencida: {
    container: 'bg-amber-50 text-amber-800 border-amber-200',
    label: 'Vencida',
    Icon: Clock,
  },
};

export function QuoteStatusBadge({ status, isVisuallyExpired }: Props) {
  const cfg = STATUS_STYLE_MAP[status] || STATUS_STYLE_MAP.Borrador;
  const Icon = cfg.Icon;

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap ${cfg.container}`}
      >
        <Icon size={13} className="shrink-0" />
        <span>{cfg.label}</span>
      </span>
      {isVisuallyExpired && status !== 'Vencida' && (
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-300 bg-amber-50 text-amber-800 text-[11px] font-semibold whitespace-nowrap"
          title="La fecha de vencimiento ya pasó; puedes actualizar su estado manualmente si corresponde."
        >
          <AlertTriangle size={11} className="shrink-0" />
          <span>Vigencia vencida</span>
        </span>
      )}
    </div>
  );
}
