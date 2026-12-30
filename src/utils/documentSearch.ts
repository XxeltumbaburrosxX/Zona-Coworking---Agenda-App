/**
 * Normaliza texto para búsquedas en memoria:
 * - sin distinción de mayúsculas/minúsculas
 * - sin tildes ni acentos
 * - sin espacios sobrantes
 */
export function normalizeSearchText(value?: string | null): string {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface SearchableDocumentFields {
  documentNumber?: string | null;
  clientName?: string | null;
  clientAttention?: string | null;
}

/**
 * Comprueba si un documento (cotización o recibo) coincide con la búsqueda de texto.
 * Considera número del documento, nombre del cliente/empresa y persona de atención.
 * Tolera documentos antiguos sin `clientAttention`.
 */
export function matchesDocumentSearch(
  fields: SearchableDocumentFields,
  rawQuery: string
): boolean {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;

  const parts = [
    normalizeSearchText(fields.documentNumber),
    normalizeSearchText(fields.clientName),
    normalizeSearchText(fields.clientAttention),
  ].filter(Boolean);

  if (parts.length === 0) return false;
  if (parts.some((part) => part.includes(query))) return true;

  const tokens = query.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const combined = parts.join(' ');
    return tokens.every((token) => combined.includes(token));
  }

  return false;
}
