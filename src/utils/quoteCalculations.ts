import {
  QuoteCurrency,
  QuoteDiscountType,
  QuoteDocument,
  QuoteLineItem,
} from '../types/quotes';

export function toCents(value: number | string | undefined | null): number {
  const numeric = typeof value === 'string' ? Number(value) : value ?? 0;
  if (!Number.isFinite(numeric)) return 0;
  return Math.round((numeric + Number.EPSILON) * 100);
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0;
  return Math.round(cents) / 100;
}

export function roundMoney(value: number): number {
  return fromCents(toCents(value));
}

export function computeLineItemSubtotal(quantity: number, unitPrice: number): number {
  const safeQty = Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
  const unitCents = Math.max(0, toCents(unitPrice));
  return fromCents(Math.round(safeQty * unitCents));
}

export interface QuoteCalculationInput {
  items: Array<Pick<QuoteLineItem, 'quantity' | 'unitPrice'>>;
  discountType: QuoteDiscountType;
  discountValue: number;
  taxEnabled: boolean;
  taxRate: number;
}

export interface QuoteCalculationResult {
  subtotal: number;
  discountAmount: number;
  taxableBase: number;
  taxAmount: number;
  total: number;
}

export function calculateQuoteTotals(input: QuoteCalculationInput): QuoteCalculationResult {
  const subtotalCents = input.items.reduce((acc, item) => {
    const lineCents = toCents(computeLineItemSubtotal(item.quantity, item.unitPrice));
    return acc + lineCents;
  }, 0);

  let discountCents = 0;
  const safeDiscountVal = Number.isFinite(input.discountValue) && input.discountValue > 0 ? input.discountValue : 0;
  if (safeDiscountVal > 0 && subtotalCents > 0) {
    if (input.discountType === 'percentage') {
      const clampedPct = Math.min(100, Math.max(0, safeDiscountVal));
      discountCents = Math.round((subtotalCents * clampedPct) / 100);
    } else {
      discountCents = Math.min(subtotalCents, toCents(safeDiscountVal));
    }
  }

  const taxableBaseCents = Math.max(0, subtotalCents - discountCents);

  let taxCents = 0;
  if (input.taxEnabled && Number.isFinite(input.taxRate) && input.taxRate > 0) {
    const safeRate = Math.min(100, Math.max(0, input.taxRate));
    taxCents = Math.round((taxableBaseCents * safeRate) / 100);
  }

  const totalCents = taxableBaseCents + taxCents;

  return {
    subtotal: fromCents(subtotalCents),
    discountAmount: fromCents(discountCents),
    taxableBase: fromCents(taxableBaseCents),
    taxAmount: fromCents(taxCents),
    total: fromCents(totalCents),
  };
}

export function formatQuoteMoney(amount: number, currency: QuoteCurrency = 'USD'): string {
  const safeAmount = roundMoney(Number.isFinite(amount) ? amount : 0);
  const formattedNumber = safeAmount.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  if (currency === 'VES') return `Bs. ${formattedNumber}`;
  if (currency === 'EUR') return `€ ${formattedNumber}`;
  return `$ ${formattedNumber}`;
}

export function isQuotePastExpiration(
  quote: Pick<QuoteDocument, 'status' | 'expirationDate'>,
  todayStr?: string
): boolean {
  if (!quote.expirationDate) return false;
  if (quote.status === 'Aceptada' || quote.status === 'Rechazada') return false;
  const reference = todayStr || new Date().toISOString().split('T')[0];
  return quote.expirationDate < reference;
}
