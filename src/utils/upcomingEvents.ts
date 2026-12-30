import { EventData, formatTime12h } from '../types';

export interface UpcomingEventItem {
  event: EventData;
  startDate: Date;
  endDate: Date | null;
  isOngoing: boolean;
  itemKind: 'reserva' | 'reunion' | 'recordatorio';
}

export interface UpcomingEventsSummary {
  primary: UpcomingEventItem | null;
  secondary: UpcomingEventItem[];
  totalUpcoming: number;
  hasMore: boolean;
  remainingHiddenCount: number;
}

export type CountdownMode = 'ongoing' | 'days-hours' | 'hours-minutes' | 'minutes-seconds';

export interface SmartCountdown {
  mode: CountdownMode;
  firstValue: string;
  firstLabel: string;
  secondValue: string;
  secondLabel: string;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^(\d{2}):(\d{2})$/;

/**
 * Parsea fecha (YYYY-MM-DD) y hora (HH:MM) en hora local de forma estricta.
 * Devuelve null si el formato o la fecha de calendario no son válidos.
 */
export function parseEventDateTime(dateStr?: string | null, timeStr?: string | null): Date | null {
  if (!dateStr || !timeStr) return null;
  const dateMatch = DATE_PATTERN.exec(dateStr.trim());
  const timeMatch = TIME_PATTERN.exec(timeStr.trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;

  const result = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    result.getFullYear() !== year ||
    result.getMonth() !== month - 1 ||
    result.getDate() !== day
  ) {
    return null;
  }
  return result;
}

function resolveItemKind(event: EventData): 'reserva' | 'reunion' | 'recordatorio' {
  if (event.itemType === 'reunion') return 'reunion';
  if (event.itemType === 'recordatorio') return 'recordatorio';
  return 'reserva';
}

const ITEM_KIND_PRIORITY: Record<'reserva' | 'reunion' | 'recordatorio', number> = {
  reserva: 0,
  reunion: 1,
  recordatorio: 2,
};

/**
 * Selecciona y ordena cronológicamente los eventos en curso o futuros
 * considerando fecha Y hora completas (múltiples eventos en el mismo día,
 * reprogramaciones, eliminaciones, empates de hora y tipos distintos).
 *
 * - Los eventos finalizados nunca se incluyen.
 * - Un evento se marca como `isOngoing` solo cuando su horario (`endTime`) permite determinarlo.
 * - Los recordatorios completados o sin hora de inicio no se muestran en la cuenta regresiva.
 */
export function selectUpcomingEvents(events: EventData[], now: Date): UpcomingEventsSummary {
  const nowMs = now.getTime();
  const candidates: UpcomingEventItem[] = [];

  for (const event of events) {
    const itemKind = resolveItemKind(event);
    if (itemKind === 'recordatorio' && event.isCompleted) continue;

    const startDate = parseEventDateTime(event.date, event.startTime);
    if (!startDate) continue;

    const parsedEnd = parseEventDateTime(event.date, event.endTime);
    const endDate = parsedEnd && parsedEnd.getTime() > startDate.getTime() ? parsedEnd : null;

    const startMs = startDate.getTime();
    const isOngoing = Boolean(endDate && nowMs >= startMs && nowMs < endDate.getTime());
    const isFuture = startMs > nowMs;

    if (!isOngoing && !isFuture) continue;

    candidates.push({
      event,
      startDate,
      endDate,
      isOngoing,
      itemKind,
    });
  }

  candidates.sort((a, b) => {
    const startDiff = a.startDate.getTime() - b.startDate.getTime();
    if (startDiff !== 0) return startDiff;

    const aEnd = a.endDate ? a.endDate.getTime() : Number.MAX_SAFE_INTEGER;
    const bEnd = b.endDate ? b.endDate.getTime() : Number.MAX_SAFE_INTEGER;
    if (aEnd !== bEnd) return aEnd - bEnd;

    const kindDiff = ITEM_KIND_PRIORITY[a.itemKind] - ITEM_KIND_PRIORITY[b.itemKind];
    if (kindDiff !== 0) return kindDiff;

    const nameDiff = (a.event.eventName || '').localeCompare(b.event.eventName || '', 'es');
    if (nameDiff !== 0) return nameDiff;

    return (a.event.id || '').localeCompare(b.event.id || '');
  });

  const primary = candidates[0] ?? null;
  const secondary = candidates.slice(1, 3);
  const totalUpcoming = candidates.length;
  const hasMore = totalUpcoming > 3;

  return {
    primary,
    secondary,
    totalUpcoming,
    hasMore,
    remainingHiddenCount: hasMore ? totalUpcoming - 3 : 0,
  };
}

/**
 * Calcula la cuenta regresiva inteligente según el tiempo restante:
 * - >= 24h: días y horas
 * - < 24h y >= 60m: horas y minutos
 * - < 60m: minutos y segundos
 * - <= 0: EN CURSO
 */
export function formatSmartCountdown(item: UpcomingEventItem, now: Date): SmartCountdown {
  if (item.isOngoing) {
    return {
      mode: 'ongoing',
      firstValue: '',
      firstLabel: '',
      secondValue: '',
      secondLabel: '',
    };
  }

  const diffMs = Math.max(0, item.startDate.getTime() - now.getTime());
  const totalSeconds = Math.floor(diffMs / 1000);
  const HOUR_SEC = 3600;
  const DAY_SEC = 86400;

  if (totalSeconds >= DAY_SEC) {
    const days = Math.floor(totalSeconds / DAY_SEC);
    const hours = Math.floor((totalSeconds % DAY_SEC) / HOUR_SEC);
    return {
      mode: 'days-hours',
      firstValue: String(days).padStart(2, '0'),
      firstLabel: days === 1 ? 'DÍA' : 'DÍAS',
      secondValue: String(hours).padStart(2, '0'),
      secondLabel: 'HRS',
    };
  }

  if (totalSeconds >= HOUR_SEC) {
    const hours = Math.floor(totalSeconds / HOUR_SEC);
    const minutes = Math.floor((totalSeconds % HOUR_SEC) / 60);
    return {
      mode: 'hours-minutes',
      firstValue: String(hours).padStart(2, '0'),
      firstLabel: 'HRS',
      secondValue: String(minutes).padStart(2, '0'),
      secondLabel: 'MIN',
    };
  }

  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return {
    mode: 'minutes-seconds',
    firstValue: String(minutes).padStart(2, '0'),
    firstLabel: 'MIN',
    secondValue: String(seconds).padStart(2, '0'),
    secondLabel: 'SEG',
  };
}

/**
 * Formatea fecha y hora legible (Hoy · 9:00 AM, Mañana · 11:00 AM, Lun 28 dic · 2:00 PM).
 */
export function formatUpcomingDateTime(
  eventDate: Date,
  startTime?: string,
  now: Date = new Date()
): string {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfEventDay = new Date(
    eventDate.getFullYear(),
    eventDate.getMonth(),
    eventDate.getDate()
  ).getTime();
  const dayDiff = Math.round((startOfEventDay - startOfToday) / 86400000);

  let dayLabel: string;
  if (dayDiff === 0) {
    dayLabel = 'Hoy';
  } else if (dayDiff === 1) {
    dayLabel = 'Mañana';
  } else {
    dayLabel = eventDate
      .toLocaleDateString('es-ES', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
      .replace(/\.$/g, '');
    dayLabel = dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1);
  }

  const timeLabel = formatTime12h(startTime);
  return timeLabel ? `${dayLabel} · ${timeLabel}` : dayLabel;
}

/**
 * Calcula cuántos milisegundos esperar hasta la próxima actualización exacta del reloj.
 * Devuelve null si no hay eventos pendientes (evita temporizadores inactivos).
 */
export function getNextTickDelayMs(summary: UpcomingEventsSummary, now: Date): number | null {
  const primary = summary.primary;
  if (!primary) return null;

  const nowMs = now.getTime();

  if (primary.isOngoing) {
    if (!primary.endDate) return null;
    const untilEnd = primary.endDate.getTime() - nowMs;
    if (untilEnd <= 0) return 50;
    return Math.min(untilEnd + 50, 60_000);
  }

  const untilStart = primary.startDate.getTime() - nowMs;
  if (untilStart <= 0) return 50;

  const ONE_HOUR_MS = 60 * 60 * 1000;
  if (untilStart <= ONE_HOUR_MS) {
    // Alinear al próximo segundo para una cuenta regresiva MIN:SEG fluida
    const rem = nowMs % 1000;
    return Math.max(100, 1000 - rem);
  }

  // Cuando falta >= 1 hora, actualizar al minuto o al entrar en la última hora
  const remMin = nowMs % 60_000;
  const toNextMinute = Math.max(1000, 60_000 - remMin);
  const toOneHourMark = untilStart - ONE_HOUR_MS + 50;
  return Math.min(toNextMinute, toOneHourMark, 60_000);
}

/**
 * Devuelve el nombre de persona/cliente relacionado según el tipo de evento.
 */
export function getRelatedPersonLabel(event: EventData): string {
  if (event.itemType === 'recordatorio') {
    return (event.assignedTo || '').trim();
  }
  return (event.clientName || '').trim();
}
