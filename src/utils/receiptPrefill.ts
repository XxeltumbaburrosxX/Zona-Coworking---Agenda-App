import { QuoteDocument, ReceiptDocument, ReceiptDraftInput } from '../types/quotes';
import { computeLineItemSubtotal } from './quoteCalculations';

function createFreshItemId(): string {
  return `r_item_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Construye un borrador prellenado de RECIBO a partir de una COTIZACIÓN existente.
 *
 * Reglas de negocio:
 * - Copia datos reutilizables del cliente (sin mezclar datos propios de la cotización).
 * - Copia salones, servicios, descripciones, cantidades, unidades, precios unitarios y moneda.
 * - Conserva descuentos cuando correspondan.
 * - NO copia automáticamente validez de cotización, pre-reserva ni cláusulas exclusivas de cotización.
 * - NO copia el número ni la fecha de emisión de la cotización: el recibo recibe su propio
 *   correlativo independiente (receipts_YYYY_MM) y la fecha de hoy editable.
 * - Impuesto permanece desactivado por defecto para que el usuario decida antes de emitir.
 */
export function buildReceiptPrefillFromQuote(
  quote: QuoteDocument,
  defaultResponsibleName: string,
  issueDateOverride?: string
): ReceiptDraftInput {
  const todayStr = issueDateOverride || new Date().toISOString().split('T')[0];

  return {
    issueDate: todayStr,
    responsibleName: defaultResponsibleName || quote.responsibleName || 'Staff Zona Coworking',
    status: 'Borrador',
    client: {
      name: quote.client.name,
      ...(quote.client.attention?.trim() ? { attention: quote.client.attention.trim() } : {}),
      ...(quote.client.address?.trim() ? { address: quote.client.address.trim() } : {}),
      ...(quote.client.taxId?.trim() ? { taxId: quote.client.taxId.trim() } : {}),
      phone: quote.client.phone || '',
      ...(quote.client.email?.trim() ? { email: quote.client.email.trim() } : {}),
    },
    commercialInfo: {
      observationsLabel: quote.commercialConditions?.observationsLabel?.trim() || '',
      paymentMode: '',
      reservationText: '',
    },
    items: quote.items.map((item) => ({
      id: createFreshItemId(),
      ...(item.roomId ? { roomId: item.roomId } : {}),
      serviceName: item.serviceName,
      description: item.description,
      quantity: item.quantity,
      ...(item.unitLabel ? { unitLabel: item.unitLabel } : {}),
      unitPrice: item.unitPrice,
      subtotal: computeLineItemSubtotal(item.quantity, item.unitPrice),
    })),
    currency: quote.currency,
    discountType: quote.discountType,
    discountValue: quote.discountValue,
    taxEnabled: false,
    ...(quote.taxLabel ? { taxLabel: quote.taxLabel } : {}),
    taxRate: quote.taxRate > 0 ? quote.taxRate : 16,
    note: '',
    sourceQuoteId: quote.id,
    sourceQuoteNumber: quote.quoteNumber,
  };
}

/**
 * Busca los recibos vinculados a una cotización usando el enlace interno `sourceQuoteId`
 * o, para registros anteriores, coincidencia exacta por `sourceQuoteNumber`.
 */
export function findLinkedReceiptsForQuote(
  quote: QuoteDocument,
  receipts: ReceiptDocument[]
): ReceiptDocument[] {
  const targetNum = quote.quoteNumber.trim().toLowerCase();
  return receipts.filter((r) => {
    if (r.deletedAt) return false;
    if (r.sourceQuoteId && r.sourceQuoteId === quote.id) return true;
    if (
      !r.sourceQuoteId &&
      r.sourceQuoteNumber &&
      r.sourceQuoteNumber.trim().toLowerCase() === targetNum
    ) {
      return true;
    }
    return false;
  });
}
