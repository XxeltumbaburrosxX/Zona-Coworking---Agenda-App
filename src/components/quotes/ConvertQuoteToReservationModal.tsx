import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  MapPin,
  X,
} from 'lucide-react';
import { EventData, formatTime12h, formatTimeRange12h, ROOMS, RoomLayout } from '../../types';
import { QuoteDocument, QuoteToReservationPrefill } from '../../types/quotes';
import { findRoomAvailabilityConflicts } from '../../services/quotesService';
import { formatQuoteMoney } from '../../utils/quoteCalculations';

interface Props {
  quote: QuoteDocument;
  events: EventData[];
  onClose: () => void;
  onConfirmProceed: (prefill: QuoteToReservationPrefill) => void;
}

export function ConvertQuoteToReservationModal({
  quote,
  events,
  onClose,
  onConfirmProceed,
}: Props) {
  const quoteRoomItems = useMemo(
    () => quote.items.filter((item) => Boolean(item.roomId)),
    [quote.items]
  );

  const [selectedRoomId, setSelectedRoomId] = useState<string>(() => {
    if (quoteRoomItems.length > 0 && quoteRoomItems[0].roomId) {
      return quoteRoomItems[0].roomId;
    }
    return ROOMS[0]?.id || '1';
  });

  const [targetDate, setTargetDate] = useState<string>(
    quote.eventSchedule?.eventDate || new Date().toISOString().split('T')[0]
  );
  const [startTime, setStartTime] = useState<string>(quote.eventSchedule?.startTime || '09:00');
  const [endTime, setEndTime] = useState<string>(quote.eventSchedule?.endTime || '13:00');

  const conflicts = useMemo(() => {
    if (!selectedRoomId || !targetDate || !startTime || !endTime || startTime >= endTime) {
      return [];
    }
    return findRoomAvailabilityConflicts(events, selectedRoomId, targetDate, startTime, endTime);
  }, [events, selectedRoomId, targetDate, startTime, endTime]);

  const isTimeRangeValid = Boolean(targetDate && startTime && endTime && startTime < endTime);
  const hasConflict = conflicts.length > 0;
  const selectedRoom = ROOMS.find((r) => r.id === selectedRoomId);

  const handleConfirm = () => {
    if (!isTimeRangeValid || hasConflict || !selectedRoomId) return;

    const itemSummary = quote.items
      .map(
        (item, idx) =>
          `${idx + 1}. ${item.serviceName} (Cant: ${item.quantity} · ${formatQuoteMoney(item.subtotal, quote.currency)})`
      )
      .join('\n');

    const notesLines = [
      `Origen: Cotización ${quote.quoteNumber}`,
      quote.observations ? `Observaciones: ${quote.observations}` : '',
      `Conceptos cotizados:\n${itemSummary}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const validLayouts: RoomLayout[] = ['Escuela', 'Auditorio', 'Mesa en U', 'Directorio', 'Otro'];
    const matchedLayout = validLayouts.includes(quote.eventSchedule?.roomLayout as RoomLayout)
      ? (quote.eventSchedule?.roomLayout as RoomLayout)
      : undefined;

    const prefill: QuoteToReservationPrefill = {
      quoteId: quote.id,
      quoteNumber: quote.quoteNumber,
      eventName:
        quote.eventSchedule?.eventName ||
        quote.items[0]?.serviceName ||
        `Evento ${quote.client.name}`,
      clientName: quote.client.name,
      clientPhone: quote.client.phone || '',
      roomId: selectedRoomId,
      attendees: quote.eventSchedule?.attendees || selectedRoom?.capacity || 10,
      date: targetDate,
      startTime,
      endTime,
      roomLayout: matchedLayout,
      totalCost: quote.total,
      notes: notesLines,
    };

    onConfirmProceed(prefill);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-slate-900/55 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
        <div className="px-6 py-4 bg-[#182865] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarCheck size={20} className="text-[#FF9305]" />
            <div>
              <h3 className="text-base font-bold">Convertir Cotización en Reserva</h3>
              <p className="text-xs text-blue-100/80">
                {quote.quoteNumber} · {quote.client.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Summary */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs sm:text-sm">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 font-medium">Cliente:</span>
              <span className="font-bold text-slate-800 text-right">{quote.client.name}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 font-medium">Teléfono:</span>
              <span className="font-semibold text-slate-700 tabular-nums">{quote.client.phone}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500 font-medium">Monto cotizado ({quote.currency}):</span>
              <span className="font-extrabold text-[#182865] tabular-nums">
                {formatQuoteMoney(quote.total, quote.currency)}
              </span>
            </div>
            {quoteRoomItems.length > 1 && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1">
                Esta cotización incluye {quoteRoomItems.length} espacios. Selecciona el salón principal para esta reserva (el detalle completo de todos los conceptos se copiará en las notas).
              </p>
            )}
          </div>

          {/* Room and Date/Time verification */}
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                <MapPin size={14} className="text-[#FF9305]" />
                <span>Salón a verificar y reservar</span>
              </label>
              <select
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
                className="w-full px-3.5 py-2.5 h-11 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold text-slate-800"
              >
                {ROOMS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} · {r.location} (Cap. {r.capacity} pers)
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                  <Calendar size={14} className="text-[#182865]" />
                  <span>Fecha</span>
                </label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full px-3 py-2 h-11 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Clock size={14} className="text-[#182865]" /> Inicio
                  </span>
                  {startTime && (
                    <span className="text-[11px] font-bold text-[#182865] tabular-nums">
                      {formatTime12h(startTime)}
                    </span>
                  )}
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 h-11 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Clock size={14} className="text-[#182865]" /> Fin
                  </span>
                  {endTime && (
                    <span className="text-[11px] font-bold text-[#182865] tabular-nums">
                      {formatTime12h(endTime)}
                    </span>
                  )}
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 h-11 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium text-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Availability check status */}
          {!isTimeRangeValid ? (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold flex items-center gap-2">
              <AlertTriangle size={16} className="shrink-0 text-amber-600" />
              <span>Selecciona una fecha y un rango de horas válido (inicio menor que fin).</span>
            </div>
          ) : hasConflict ? (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-1.5">
              <div className="flex items-center gap-2 font-bold">
                <AlertTriangle size={16} className="shrink-0 text-rose-600" />
                <span>Conflicto de disponibilidad en {selectedRoom?.name}:</span>
              </div>
              <ul className="list-disc pl-5 space-y-1">
                {conflicts.map((c) => (
                  <li key={c.eventId}>
                    {c.eventName} ({formatTimeRange12h(c.startTime, c.endTime)})
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center gap-2">
              <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
              <span>
                Espacio disponible para el {targetDate} ({formatTimeRange12h(startTime, endTime)}). Al confirmar, se abrirá el formulario oficial de reserva con las reglas vigentes (incluyendo validación de abono del 20%).
              </span>
            </div>
          )}
        </div>

        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 min-h-[44px] rounded-xl border border-slate-200 text-slate-600 hover:bg-white font-bold text-xs sm:text-sm cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!isTimeRangeValid || hasConflict}
            className="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#FF9305] hover:bg-[#e58404] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm flex items-center gap-2 cursor-pointer"
          >
            <CalendarCheck size={16} />
            <span>Confirmar y Abrir Reserva</span>
          </button>
        </div>
      </div>
    </div>
  );
}
