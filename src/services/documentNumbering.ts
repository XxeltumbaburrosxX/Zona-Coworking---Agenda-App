import { QUOTES_MODULE_CONFIG } from '../config/quotesConfig';
import { DocumentKind } from '../types/quotes';

export interface DocumentPeriod {
  year: number;
  month: number; // 1..12
}

export function extractPeriodFromIssueDate(issueDate?: string): DocumentPeriod {
  if (issueDate && /^\d{4}-\d{2}-\d{2}$/.test(issueDate.trim())) {
    const year = Number(issueDate.slice(0, 4));
    const month = Number(issueDate.slice(5, 7));
    if (year >= 2000 && month >= 1 && month <= 12) {
      return { year, month };
    }
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

/**
 * Devuelve el ID del documento contador según configuración central:
 * - Si resetMonthly = true y sequenceScope = 'independent':
 *     quotes_2026_12  /  receipts_2026_12
 * - Si resetMonthly = true y sequenceScope = 'shared':
 *     documents_2026_12
 * Al iniciar enero (ej. 2027-01), el contador cambia automáticamente y reinicia en 01.
 */
export function getDocumentCounterId(kind: DocumentKind, issueDate?: string): string {
  const { resetMonthly, sequenceScope } = QUOTES_MODULE_CONFIG.numbering;
  const scopePrefix =
    sequenceScope === 'shared' ? 'documents' : kind === 'recibo' ? 'receipts' : 'quotes';
  const { year, month } = extractPeriodFromIssueDate(issueDate);
  if (resetMonthly) {
    return `${scopePrefix}_${year}_${String(month).padStart(2, '0')}`;
  }
  return `${scopePrefix}_${year}`;
}

/**
 * Formatea el correlativo según la configuración centralizada.
 * Propuesta provisional de Juan: NN-MM-AAAA (ej. 01-12-2026, 02-12-2026, reinicia cada mes).
 */
export function formatDocumentNumber(
  kind: DocumentKind,
  sequence: number,
  issueDate?: string
): string {
  const { format } = QUOTES_MODULE_CONFIG.numbering;
  const { year, month } = extractPeriodFromIssueDate(issueDate);
  const mm = String(month).padStart(2, '0');
  const nn = String(sequence).padStart(2, '0');

  if (format === 'COT-AAAA-NNNN') {
    const prefix = kind === 'recibo' ? 'REC' : 'COT';
    return `${prefix}-${year}-${String(sequence).padStart(4, '0')}`;
  }

  return `${nn}-${mm}-${year}`;
}
