import { RoomLayout } from '../types';

export type DocumentKind = 'cotizacion' | 'recibo';

export type QuoteStatus = 'Borrador' | 'Enviada' | 'Aceptada' | 'Rechazada' | 'Vencida';

export const QUOTE_STATUSES: QuoteStatus[] = [
  'Borrador',
  'Enviada',
  'Aceptada',
  'Rechazada',
  'Vencida',
];

export type ReceiptStatus = 'Borrador' | 'Emitido' | 'Anulado';

export const RECEIPT_STATUSES: ReceiptStatus[] = [
  'Borrador',
  'Emitido',
  'Anulado',
];

export type QuoteCurrency = 'USD' | 'VES' | 'EUR';

export type QuoteDiscountType = 'percentage' | 'fixed';

export type LineUnitType = 'unidades' | 'dias' | 'horas' | 'otro';

export interface QuoteLineItem {
  id: string;
  roomId?: string;
  serviceName: string;
  description: string;
  quantity: number;
  /** Etiqueta informativa opcional (ej. 'día(s)', 'hora(s)') para no confundir días con salones. */
  unitLabel?: string;
  unitPrice: number;
  subtotal: number;
}

export interface QuoteClientInfo {
  name: string;
  /** Persona de contacto / atención (campo ATENCIÓN del formato de cotización). */
  attention?: string;
  taxId?: string;
  phone: string;
  email?: string;
  address?: string;
}

export interface QuoteCommercialConditions {
  observationsLabel?: string;
  validityText?: string;
  paymentMode?: string;
  reservationText?: string;
  preReservationText?: string;
}

export interface ReceiptCommercialInfo {
  observationsLabel?: string;
  paymentMode?: string;
  reservationText?: string;
}

export interface QuoteEventSchedule {
  eventName?: string;
  eventDate?: string;
  startTime?: string;
  endTime?: string;
  attendees?: number;
  roomLayout?: RoomLayout | string;
}

export interface QuoteStatusHistoryEntry {
  status: QuoteStatus;
  changedAt: number;
  changedBy: string;
  note?: string;
}

export interface ReceiptStatusHistoryEntry {
  status: ReceiptStatus;
  changedAt: number;
  changedBy: string;
  note?: string;
}

export interface QuoteDocument {
  id: string;
  quoteNumber: string;
  sequenceNumber: number;
  status: QuoteStatus;
  issueDate: string;
  expirationDate?: string;
  responsibleName: string;
  responsibleUid: string;
  client: QuoteClientInfo;
  commercialConditions?: QuoteCommercialConditions;
  eventSchedule?: QuoteEventSchedule;
  items: QuoteLineItem[];
  currency: QuoteCurrency;
  discountType: QuoteDiscountType;
  discountValue: number;
  discountAmount: number;
  taxEnabled: boolean;
  taxLabel?: string;
  taxRate: number;
  taxAmount: number;
  subtotal: number;
  total: number;
  observations?: string;
  termsAndConditions?: string;
  snapshotVersion: number;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
  createdByEmail?: string;
  statusHistory: QuoteStatusHistoryEntry[];
  convertedEventId?: string;
  convertedAt?: number;
  convertedBy?: string;
  archived?: boolean;
  archivedAt?: number;
  archivedBy?: string;
  archivedByUid?: string;
  deletedAt?: number;
  deletedBy?: string;
  deletedByUid?: string;
}

export interface QuoteDraftInput {
  id?: string;
  issueDate: string;
  expirationDate?: string;
  responsibleName: string;
  status: 'Borrador' | 'Enviada';
  client: QuoteClientInfo;
  commercialConditions?: QuoteCommercialConditions;
  eventSchedule?: QuoteEventSchedule;
  items: QuoteLineItem[];
  currency: QuoteCurrency;
  discountType: QuoteDiscountType;
  discountValue: number;
  taxEnabled: boolean;
  taxLabel?: string;
  taxRate: number;
  observations?: string;
  termsAndConditions?: string;
}

export interface ReceiptDocument {
  id: string;
  receiptNumber: string;
  sequenceNumber: number;
  status: ReceiptStatus;
  issueDate: string;
  responsibleName: string;
  responsibleUid: string;
  client: QuoteClientInfo;
  commercialInfo?: ReceiptCommercialInfo;
  items: QuoteLineItem[];
  currency: QuoteCurrency;
  discountType: QuoteDiscountType;
  discountValue: number;
  discountAmount: number;
  taxEnabled: boolean;
  taxLabel?: string;
  taxRate: number;
  taxAmount: number;
  subtotal: number;
  total: number;
  note?: string;
  /** Referencia opcional a una cotización de origen (informativo, no vincula ni marca pagada ninguna reserva). */
  sourceQuoteId?: string;
  sourceQuoteNumber?: string;
  snapshotVersion: number;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
  createdByEmail?: string;
  statusHistory: ReceiptStatusHistoryEntry[];
  archived?: boolean;
  archivedAt?: number;
  archivedBy?: string;
  archivedByUid?: string;
  deletedAt?: number;
  deletedBy?: string;
  deletedByUid?: string;
}

export interface ReceiptDraftInput {
  id?: string;
  issueDate: string;
  responsibleName: string;
  status: 'Borrador' | 'Emitido';
  client: QuoteClientInfo;
  commercialInfo?: ReceiptCommercialInfo;
  items: QuoteLineItem[];
  currency: QuoteCurrency;
  discountType: QuoteDiscountType;
  discountValue: number;
  taxEnabled: boolean;
  taxLabel?: string;
  taxRate: number;
  note?: string;
  sourceQuoteId?: string;
  sourceQuoteNumber?: string;
}

/**
 * Contract prepared for a future editable tariff catalog once official pricing is approved.
 */
export interface EditableTariffCatalogItem {
  id: string;
  name: string;
  roomId?: string;
  defaultDescription: string;
  unitPrice: number;
  currency: QuoteCurrency;
  unitLabel: string;
  active: boolean;
}

export interface QuoteToReservationPrefill {
  quoteId: string;
  quoteNumber: string;
  eventName: string;
  clientName: string;
  clientPhone: string;
  roomId: string;
  attendees?: number;
  date?: string;
  startTime?: string;
  endTime?: string;
  roomLayout?: RoomLayout;
  totalCost?: number;
  notes: string;
}
