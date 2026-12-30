import React, { useEffect, useMemo, useState } from 'react';
import { CalendarClock, CalendarDays, ChevronRight } from 'lucide-react';
import { EventData, formatTime12h } from '../types';
import {
  formatSmartCountdown,
  formatUpcomingDateTime,
  getNextTickDelayMs,
  getRelatedPersonLabel,
  selectUpcomingEvents,
  UpcomingEventItem,
} from '../utils/upcomingEvents';

interface Props {
  events: EventData[];
  isLoading?: boolean;
  onSelectEvent?: (event: EventData) => void;
  onViewFullAgenda?: () => void;
}

function getKindMeta(item: UpcomingEventItem): {
  label: string;
  barClass: string;
  textClass: string;
} {
  if (item.itemKind === 'reunion') {
    return {
      label: 'Reunión',
      barClass: 'bg-[#FF9305]',
      textClass: 'text-[#b86700]',
    };
  }
  if (item.itemKind === 'recordatorio') {
    return {
      label: 'Recordatorio',
      barClass: 'bg-amber-400',
      textClass: 'text-amber-700',
    };
  }
  return {
    label: 'Reserva',
    barClass: 'bg-[#182865]',
    textClass: 'text-[#182865]',
  };
}

export function NextEventCounter({
  events,
  isLoading,
  onSelectEvent,
  onViewFullAgenda,
}: Props) {
  const [now, setNow] = useState(() => new Date());

  const summary = useMemo(() => selectUpcomingEvents(events, now), [events, now]);

  // Temporizador único adaptativo: no corre cuando no hay eventos futuros/en curso.
  useEffect(() => {
    const delayMs = getNextTickDelayMs(summary, now);
    if (delayMs === null) return undefined;
    const timeoutId = window.setTimeout(() => {
      setNow(new Date());
    }, delayMs);
    return () => window.clearTimeout(timeoutId);
  }, [summary, now]);

  // Refresco puntual al volver a la pestaña para evitar desfases si el dispositivo estuvo en reposo.
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNow(new Date());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  if (isLoading) {
    return (
      <div className="w-full h-24 bg-slate-200 animate-pulse rounded-2xl mb-8" />
    );
  }

  if (!summary.primary) {
    return (
      <div className="w-full bg-white/75 backdrop-blur-md border border-slate-100 rounded-2xl p-5 mb-8 shadow-sm flex items-center gap-4">
        <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
          <CalendarClock size={20} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-600">Próximos eventos</h3>
          <p className="text-sm text-slate-400">No hay próximos eventos programados</p>
        </div>
      </div>
    );
  }

  const primary = summary.primary;
  const primaryCountdown = formatSmartCountdown(primary, now);
  const primaryPerson = getRelatedPersonLabel(primary.event);
  const primaryDateLabel = formatUpcomingDateTime(
    primary.startDate,
    primary.event.startTime,
    now
  );
  const primaryKindMeta = getKindMeta(primary);
  const primaryEndLabel =
    primary.isOngoing && primary.endDate && primary.event.endTime
      ? formatTime12h(primary.event.endTime)
      : '';

  return (
    <section
      aria-label="Próximos eventos en agenda"
      className="w-full bg-white/90 backdrop-blur-xl border-l-[6px] border-l-brand-orange border-y border-r border-slate-100 rounded-2xl mb-8 shadow-sm hover:shadow-md transition-shadow relative overflow-hidden"
    >
      {/* Subtle brand accent glow */}
      <div className="absolute -right-12 -top-12 w-32 h-32 bg-brand-blue/5 rounded-full blur-2xl pointer-events-none" />

      {/* A. Evento principal */}
      <div
        role={onSelectEvent ? 'button' : undefined}
        tabIndex={onSelectEvent ? 0 : undefined}
        onClick={() => onSelectEvent?.(primary.event)}
        onKeyDown={(e) => {
          if (onSelectEvent && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onSelectEvent(primary.event);
          }
        }}
        className={`relative z-10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4 transition-colors ${
          onSelectEvent ? 'cursor-pointer hover:bg-slate-50/70' : ''
        }`}
      >
        <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-brand-blue/5 flex items-center justify-center text-brand-blue shrink-0 mt-0.5 sm:mt-0">
            <CalendarClock size={22} className="sm:w-6 sm:h-6" />
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[11px] font-bold text-brand-orange uppercase tracking-wider">
                Siguiente en agenda
              </span>
              {primary.itemKind !== 'reserva' && (
                <span className={`text-[11px] font-semibold ${primaryKindMeta.textClass}`}>
                  · {primaryKindMeta.label}
                </span>
              )}
              {primary.isOngoing && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700 uppercase tracking-wide">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  En curso
                </span>
              )}
              {!primary.isOngoing &&
                primary.itemKind === 'reserva' &&
                primary.event.reservationStatus === 'Pre-reserva' && (
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                    Pre-reserva
                  </span>
                )}
            </div>

            <h3 className="text-base sm:text-lg font-display font-bold text-brand-blue leading-snug truncate">
              {primary.event.eventName}
            </h3>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm">
              {primaryPerson && (
                <span className="font-medium text-slate-600 truncate max-w-[220px] sm:max-w-[260px]">
                  {primaryPerson}
                </span>
              )}
              {primaryPerson && (
                <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                  •
                </span>
              )}
              <span className="text-slate-500 font-medium tabular-nums whitespace-nowrap">
                {primaryDateLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Cuenta regresiva inteligente o indicador EN CURSO */}
        <div className="relative z-10 bg-brand-blue px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl shadow-sm self-start sm:self-center border border-brand-blue/20 flex flex-col items-center sm:items-end shrink-0 min-w-[132px]">
          {primaryCountdown.mode === 'ongoing' ? (
            <>
              <span className="text-[10px] font-bold text-emerald-300 uppercase tracking-widest mb-0.5">
                Ahora mismo
              </span>
              <span className="text-sm sm:text-base font-display font-bold text-white tracking-wide">
                EN CURSO
              </span>
              {primaryEndLabel && (
                <span className="text-[10px] text-white/70 font-medium mt-0.5 tabular-nums">
                  Hasta {primaryEndLabel}
                </span>
              )}
            </>
          ) : (
            <>
              <span className="text-[10px] font-bold text-brand-orange uppercase tracking-widest mb-1 opacity-95">
                Inicia en
              </span>
              <div className="flex items-center gap-2.5 sm:gap-3 text-white font-display tabular-nums">
                <div className="flex flex-col items-center min-w-[30px]">
                  <span className="text-lg sm:text-xl font-bold leading-none">
                    {primaryCountdown.firstValue}
                  </span>
                  <span className="text-[9px] sm:text-[10px] text-white/65 font-medium mt-1">
                    {primaryCountdown.firstLabel}
                  </span>
                </div>
                <span className="text-white/40 pb-3 font-mono">:</span>
                <div className="flex flex-col items-center min-w-[30px]">
                  <span className="text-lg sm:text-xl font-bold leading-none">
                    {primaryCountdown.secondValue}
                  </span>
                  <span className="text-[9px] sm:text-[10px] text-white/65 font-medium mt-1">
                    {primaryCountdown.secondLabel}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* B. Eventos siguientes (máximo 2, solo cuando existen) */}
      {summary.secondary.length > 0 && (
        <div className="relative z-10 border-t border-slate-100 bg-slate-50/55">
          <div className="divide-y divide-slate-100">
            {summary.secondary.map((item) => {
              const person = getRelatedPersonLabel(item.event);
              const dateLabel = formatUpcomingDateTime(
                item.startDate,
                item.event.startTime,
                now
              );
              const meta = getKindMeta(item);

              return (
                <button
                  key={item.event.id}
                  type="button"
                  onClick={() => onSelectEvent?.(item.event)}
                  disabled={!onSelectEvent}
                  className="w-full px-4 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-3 text-left hover:bg-white transition-colors cursor-pointer disabled:cursor-default group"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className={`w-1.5 h-7 rounded-full shrink-0 ${meta.barClass}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs sm:text-sm font-bold text-[#182865] truncate">
                          {item.event.eventName}
                        </span>
                        {item.isOngoing && (
                          <span className="shrink-0 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                            En curso
                          </span>
                        )}
                        {!item.isOngoing &&
                          item.itemKind === 'reserva' &&
                          item.event.reservationStatus === 'Pre-reserva' && (
                            <span className="shrink-0 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                              Pre-reserva
                            </span>
                          )}
                        {item.itemKind !== 'reserva' && (
                          <span className={`shrink-0 text-[10px] font-semibold ${meta.textClass}`}>
                            {meta.label}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-x-2 text-[11px] sm:text-xs text-slate-500 min-w-0">
                        {person && (
                          <>
                            <span className="truncate">{person}</span>
                            <span className="text-slate-300 shrink-0" aria-hidden="true">
                              •
                            </span>
                          </>
                        )}
                        <span className="tabular-nums whitespace-nowrap shrink-0 font-medium">
                          {dateLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {onSelectEvent && (
                    <ChevronRight
                      size={16}
                      className="text-slate-300 group-hover:text-brand-blue shrink-0 transition-colors"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Enlace discreto solo si existen más de 3 eventos futuros */}
          {summary.hasMore && onViewFullAgenda && (
            <div className="px-4 sm:px-5 py-2 border-t border-slate-100/90 flex justify-end">
              <button
                type="button"
                onClick={onViewFullAgenda}
                className="text-xs font-bold text-brand-blue hover:text-brand-orange inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <CalendarDays size={13} />
                <span>
                  Ver toda la agenda (+{summary.remainingHiddenCount})
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
