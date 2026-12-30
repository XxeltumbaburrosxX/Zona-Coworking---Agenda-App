import { deleteField, Timestamp } from 'firebase/firestore';
import { AgendaItemType, EventData } from '../types';

/**
 * Política de retención de Zona Coworking para Firestore TTL.
 * SOLO aplica a documentos con itemType === 'reunion' o 'recordatorio'.
 * Las reservas (y documentos antiguos sin itemType) NUNCA deben recibir expiresAt.
 */
export const EVENT_RETENTION_DAYS = 15;

/**
 * Offset de hora local de Venezuela (UTC-4, sin horario de verano).
 * Garantiza que el día calendario completo #15 posterior al evento haya terminado
 * antes de que Firestore TTL considere elegible el documento para eliminación.
 */
const VENEZUELA_UTC_OFFSET_HOURS = 4;

export function isExpirableItemType(itemType?: AgendaItemType | string | null): boolean {
  return itemType === 'reunion' || itemType === 'recordatorio';
}

/**
 * Calcula la fecha exacta de expiración (Date UTC) a partir de la fecha del evento
 * o vencimiento (`YYYY-MM-DD`) más 15 días calendario completos en hora de Venezuela.
 *
 * Nunca usa `createdAt`. Devuelve `null` para reservas, documentos antiguos sin
 * `itemType` o fechas con formato inválido.
 */
export function computeEventExpiresAtDate(
  itemType: AgendaItemType | string | undefined | null,
  dateStr: string | undefined | null
): Date | null {
  if (!isExpirableItemType(itemType)) return null;
  if (!dateStr || typeof dateStr !== 'string') return null;

  const trimmed = dateStr.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000 || year > 2100) {
    return null;
  }

  // Validar que no haya overflow (ej. 2026-02-31)
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  // Fin del día (eventDate + 15) en Venezuela (23:59:59.999 VET = eventDate + 16 a las 03:59:59.999 UTC)
  // Equivalente exacto: 00:00:00.000 VET del día (eventDate + 16).
  return new Date(
    Date.UTC(year, month - 1, day + EVENT_RETENTION_DAYS + 1, VENEZUELA_UTC_OFFSET_HOURS, 0, 0, 0)
  );
}

/**
 * Devuelve un `Timestamp` de Firestore para reuniones y recordatorios,
 * o `null` para reservas y documentos antiguos.
 */
export function getEventExpiresAtTimestamp(
  itemType: AgendaItemType | string | undefined | null,
  dateStr: string | undefined | null
): Timestamp | null {
  const expiresDate = computeEventExpiresAtDate(itemType, dateStr);
  return expiresDate ? Timestamp.fromDate(expiresDate) : null;
}

/**
 * Helper seguro para `updateDoc` cuando se edita un evento existente:
 * - Si es `reunion` o `recordatorio`, recalcula `expiresAt` desde la fecha actual.
 * - Si se convirtió a `reserva` y antes tenía `expiresAt`, lo elimina con `deleteField()`.
 * - Si es una reserva normal (sin `expiresAt`), no agrega ni toca el campo.
 */
export function getExpiresAtUpdatePatch(
  itemType: AgendaItemType | string | undefined | null,
  dateStr: string | undefined | null,
  existingHadExpiresAt: boolean
): { expiresAt?: Timestamp | ReturnType<typeof deleteField> } {
  const ts = getEventExpiresAtTimestamp(itemType, dateStr);
  if (ts) {
    return { expiresAt: ts };
  }
  if (existingHadExpiresAt) {
    return { expiresAt: deleteField() };
  }
  return {};
}

/**
 * Utilidad pura para verificar si un documento sería elegible para expirar
 * en una fecha de referencia dada (útil en pruebas unitarias sin tocar producción).
 */
export function isEventEligibleForExpiration(
  evt: Partial<EventData>,
  referenceNow: Date = new Date()
): boolean {
  const expiresAtDate = computeEventExpiresAtDate(evt.itemType, evt.date);
  if (!expiresAtDate) return false;
  return referenceNow.getTime() >= expiresAtDate.getTime();
}
