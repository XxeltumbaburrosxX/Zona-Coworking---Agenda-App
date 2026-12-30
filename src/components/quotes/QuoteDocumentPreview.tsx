import React from 'react';
import { QUOTES_MODULE_CONFIG } from '../../config/quotesConfig';
import { QuoteCurrency, QuoteLineItem } from '../../types/quotes';
import {
  formatQtyCell,
  formatQuoteNumberCell,
  getCurrencyShortSymbol,
} from '../../services/pdf/quotePdfGenerator';
import { DocumentPreviewViewport } from '../documents/DocumentPreviewViewport';

export interface QuotePreviewData {
  quoteNumber: string;
  issueDate: string;
  expirationDate?: string;
  client: {
    name: string;
    attention?: string;
    taxId?: string;
    phone?: string;
    email?: string;
  };
  commercialConditions?: {
    observationsLabel?: string;
    validityText?: string;
    paymentMode?: string;
    reservationText?: string;
    preReservationText?: string;
  };
  eventDateFallback?: string;
  items: QuoteLineItem[];
  currency: QuoteCurrency;
  subtotal: number;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  discountAmount: number;
  taxEnabled: boolean;
  taxLabel?: string;
  taxRate: number;
  taxAmount: number;
  total: number;
  observations?: string;
  termsAndConditions?: string;
}

function formatDateDMY(dateStr?: string): string {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  const parts = trimmed.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return trimmed;
}

/**
 * Vista previa HTML fiel al documento A4 vertical de Zona Coworking C.A.
 * Refleja en tiempo real cada cambio del formulario antes de generar el PDF vectorial.
 */
export function QuoteDocumentPreview({
  data,
  onDownloadPdf,
  downloadingPdf,
}: {
  data: QuotePreviewData;
  onDownloadPdf?: () => void;
  downloadingPdf?: boolean;
}) {
  const company = QUOTES_MODULE_CONFIG.companyInfo;
  const curSym = getCurrencyShortSymbol(data.currency);
  const cond = data.commercialConditions || {};

  const validityValue =
    cond.validityText?.trim() ||
    (data.expirationDate ? `Hasta ${formatDateDMY(data.expirationDate)}` : '—');
  const paymentValue = cond.paymentMode?.trim() || '—';
  const reservationValue = cond.reservationText?.trim() || '—';
  const preReservationValue =
    cond.preReservationText?.trim() ||
    (data.eventDateFallback ? formatDateDMY(data.eventDateFallback) : '—');

  const contactLine = [
    data.client.phone?.trim() ? `Tel: ${data.client.phone.trim()}` : '',
    data.client.email?.trim() || '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <DocumentPreviewViewport
      label="A4 Vertical"
      onDownloadPdf={onDownloadPdf}
      downloadingPdf={downloadingPdf}
    >
      <div
        className="bg-white text-[#111827] shadow-md border border-slate-300 font-sans flex flex-col"
        style={{
          width: '720px',
          minHeight: '920px',
          padding: '28px 34px 24px 34px',
        }}
      >
        {/* 1. Official Logo Top Right */}
        <div className="flex justify-end mb-3">
          <img
            src={company.logoPath}
            alt="Zona Coworking"
            className="h-14 w-auto object-contain"
          />
        </div>

        {/* 2. Top Grid: Company Box + Client Box + Number/Date Table */}
        <div className="grid grid-cols-12 items-start">
          {/* LEFT: Company Box + Quote Number/Date */}
          <div className="col-span-6">
            <div className="border-[1.5px] border-neutral-800">
              <div className="bg-white py-2 px-3 text-center border-b border-neutral-800">
                <h2 className="text-xl font-bold tracking-tight leading-none text-neutral-900">
                  COTIZACIÓN
                </h2>
              </div>
              <div className="bg-[#DCE6F1] py-2 px-3 text-center leading-tight">
                <p className="text-[13px] font-medium text-neutral-900">
                  {company.legalName}
                </p>
                <p className="text-xs text-neutral-800 mt-0.5">
                  RIF {company.taxId}
                </p>
              </div>
            </div>

            <div className="mt-5 border-[1.5px] border-neutral-800">
              <div className="grid grid-cols-12 bg-[#DCE6F1] border-b border-neutral-800 text-[10px] font-medium text-neutral-900 text-center">
                <div className="col-span-5 py-1.5 px-1 border-r border-neutral-800 leading-tight">
                  NÚMERO
                  <br />
                  COTIZACIÓN
                </div>
                <div className="col-span-7 py-1.5 px-1 flex items-center justify-center">
                  FECHA
                </div>
              </div>
              <div className="grid grid-cols-12 bg-white text-[11px] text-center">
                <div className="col-span-5 py-1.5 px-1 border-r border-neutral-800 font-bold break-all">
                  {data.quoteNumber || 'AUTO'}
                </div>
                <div className="col-span-7 py-1.5 px-1">
                  {formatDateDMY(data.issueDate) || '—'}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Client Pink Box (snaps to bottom edge of Company Box) */}
          <div className="col-span-6 pt-[70px]">
            <div className="bg-[#F2DCDB] border-[1.5px] border-neutral-800 text-[11px] leading-snug">
              <div className="grid grid-cols-12 px-2 py-1 gap-1">
                <span className="col-span-4 font-bold">CLIENTE:</span>
                <span className="col-span-8 break-words">
                  {data.client.name.trim() || '—'}
                </span>
              </div>
              <div className="grid grid-cols-12 px-2 py-1 gap-1">
                <span className="col-span-4">Atención:</span>
                <span className="col-span-8 break-words">
                  {data.client.attention?.trim() || ''}
                </span>
              </div>
              <div className="grid grid-cols-12 px-2 py-1 gap-1 border-t border-neutral-700/60">
                <span className="col-span-4">RIF/CÉDULA:</span>
                <span className="col-span-8 break-words">
                  {data.client.taxId?.trim() || '—'}
                </span>
              </div>
            </div>
            {contactLine && (
              <p className="text-[10px] text-neutral-500 mt-1 px-1 break-words">
                {contactLine}
              </p>
            )}
          </div>
        </div>

        {/* 3. Commercial Conditions Table */}
        <div className="mt-5 border-[1.5px] border-neutral-800 text-[10.5px]">
          <div className="bg-white border-b border-neutral-800 px-2 py-1 font-bold text-neutral-900">
            OBSERVACIONES / COTIZACIÓN:{' '}
            <span className="font-normal">{cond.observationsLabel?.trim() || ''}</span>
          </div>
          <div className="grid grid-cols-12 bg-[#DCE6F1] border-b border-neutral-800 font-bold text-center">
            <div className="col-span-3 py-1.5 px-1 border-r border-neutral-800 leading-tight">
              VALIDEZ
              <br />
              COTIZACIÓN
            </div>
            <div className="col-span-4 py-1.5 px-1 border-r border-neutral-800 flex items-center justify-center">
              CRÉDITO/CONTADO
            </div>
            <div className="col-span-2 py-1.5 px-1 border-r border-neutral-800 flex items-center justify-center">
              RESERVA:
            </div>
            <div className="col-span-3 py-1.5 px-1 flex items-center justify-center">
              PRE RESERVA.
            </div>
          </div>
          <div className="grid grid-cols-12 bg-white text-center">
            <div className="col-span-3 py-1.5 px-1 border-r border-neutral-800 break-words">
              {validityValue}
            </div>
            <div className="col-span-4 py-1.5 px-1 border-r border-neutral-800 break-words">
              {paymentValue}
            </div>
            <div className="col-span-2 py-1.5 px-1 border-r border-neutral-800 break-words">
              {reservationValue}
            </div>
            <div className="col-span-3 py-1.5 px-1 break-words">
              {preReservationValue}
            </div>
          </div>
        </div>

        {/* 4. Items Table */}
        <div className="mt-5 border-[1.5px] border-neutral-800 text-[11px]">
          <div className="grid grid-cols-12 bg-[#F2DCDB] border-b border-neutral-800 font-bold text-center">
            <div className="col-span-2 py-1.5 px-1 border-r border-neutral-800">
              CANTIDAD
            </div>
            <div className="col-span-6 py-1.5 px-2 border-r border-neutral-800">
              ARTÍCULO
            </div>
            <div className="col-span-2 py-1.5 px-1 border-r border-neutral-800">
              P/UNIT {curSym}
            </div>
            <div className="col-span-2 py-1.5 px-1">
              P/TOTAL {curSym}
            </div>
          </div>

          {data.items.length === 0 ? (
            <div className="py-6 text-center text-neutral-400 text-xs">
              Agrega conceptos o salones para previsualizar la tabla.
            </div>
          ) : (
            data.items.map((item, idx) => (
              <div
                key={item.id || idx}
                className={`grid grid-cols-12 ${
                  idx > 0 ? 'border-t border-neutral-800' : ''
                }`}
              >
                <div className="col-span-2 py-1.5 px-1 border-r border-neutral-800 text-center tabular-nums leading-tight">
                  <span>{formatQtyCell(item.quantity)}</span>
                  {item.unitLabel?.trim() && (
                    <span className="block text-[9px] text-neutral-600 font-normal">
                      {item.unitLabel.trim()}
                    </span>
                  )}
                </div>
                <div className="col-span-6 py-1.5 px-2 border-r border-neutral-800 break-words">
                  <p className="font-medium leading-snug">
                    {item.serviceName.trim() || 'Servicio / Espacio'}
                  </p>
                  {item.description.trim() && (
                    <div className="bg-[#DCE6F1] px-2 py-1 mt-1 text-[10px] leading-snug text-neutral-800 whitespace-pre-line">
                      {item.description.trim()}
                    </div>
                  )}
                </div>
                <div className="col-span-2 py-1.5 px-1 border-r border-neutral-800 text-center tabular-nums">
                  {formatQuoteNumberCell(item.unitPrice)}
                </div>
                <div className="col-span-2 py-1.5 px-1 text-center font-semibold tabular-nums">
                  {formatQuoteNumberCell(item.subtotal)}
                </div>
              </div>
            ))
          )}
        </div>

        {/* 5. Bottom Split: Conditions + Economic Summary */}
        <div className="mt-5 border-[1.5px] border-neutral-800 text-[10.5px]">
          {/* Header Row */}
          <div className="grid grid-cols-12 bg-[#F2DCDB] border-b border-neutral-800 font-bold text-center">
            <div className="col-span-8 py-1 border-r border-neutral-800">&nbsp;</div>
            <div className="col-span-2 py-1 px-1 border-r border-neutral-800">
              P/UNIT {curSym}
            </div>
            <div className="col-span-2 py-1 px-1">
              P/TOTAL {curSym}
            </div>
          </div>

          <div className="grid grid-cols-12">
            {/* LEFT: Conditions Notes */}
            <div className="col-span-8 border-r border-neutral-800 flex flex-col">
              <div className="bg-white border-b border-neutral-800 py-1 text-center font-bold text-[10.5px]">
                Ciertas Condiciones Aplican
              </div>
              <div className="p-2 text-[9.5px] leading-relaxed whitespace-pre-line flex-1">
                {data.observations?.trim() || (
                  <span className="text-neutral-400 italic">
                    Sin observaciones adicionales registradas.
                  </span>
                )}
              </div>
              {data.termsAndConditions?.trim() && (
                <div className="border-t border-neutral-800 p-2 text-[9.5px] leading-relaxed whitespace-pre-line">
                  {data.termsAndConditions.trim()}
                </div>
              )}
            </div>

            {/* RIGHT: Economic Summary */}
            <div className="col-span-4 flex flex-col text-[10.5px]">
              {/* SUB TOTAL */}
              <div className="grid grid-cols-2 bg-[#F2DCDB] border-b border-neutral-800 min-h-[42px]">
                <div className="px-2 pb-1.5 flex items-end font-bold border-r border-neutral-800">
                  SUB TOTAL
                </div>
                <div className="px-1 pb-1.5 flex items-end justify-center font-bold tabular-nums">
                  {formatQuoteNumberCell(data.subtotal)}
                </div>
              </div>

              {/* Optional Discount */}
              {data.discountAmount > 0 && (
                <div className="grid grid-cols-2 bg-white border-b border-neutral-800 min-h-[30px]">
                  <div className="px-2 pb-1 flex items-end font-bold border-r border-neutral-800 leading-tight text-[9.5px]">
                    {data.discountType === 'percentage'
                      ? `DESC. (${data.discountValue}%)`
                      : 'DESCUENTO'}
                  </div>
                  <div className="px-1 pb-1 flex items-end justify-center tabular-nums">
                    - {formatQuoteNumberCell(data.discountAmount)}
                  </div>
                </div>
              )}

              {/* Tax row (configurable / optional) */}
              <div className="grid grid-cols-2 bg-[#DCE6F1] border-b border-neutral-800 flex-1 min-h-[46px]">
                <div className="px-2 pb-1.5 flex items-end leading-tight border-r border-neutral-800 text-[10px]">
                  {data.taxEnabled
                    ? `${data.taxLabel?.trim() || 'Impuesto'}\n(${data.taxRate}%)`
                    : 'No incluye\nImpuesto'}
                </div>
                <div className="px-1 pb-1.5 flex items-end justify-center font-bold tabular-nums">
                  {data.taxEnabled ? formatQuoteNumberCell(data.taxAmount) : '—'}
                </div>
              </div>

              {/* TOTAL */}
              <div className="grid grid-cols-2 bg-white min-h-[30px]">
                <div className="px-2 py-1.5 flex items-center font-bold border-r border-neutral-800">
                  TOTAL
                </div>
                <div className="px-1 py-1.5 flex items-center justify-center font-bold tabular-nums">
                  {formatQuoteNumberCell(data.total)}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 6. Centered Corporate Footer */}
        <footer className="mt-auto pt-8 text-center text-[10.5px] leading-snug text-neutral-900">
          <p className="font-bold">{company.footerName}</p>
          <p>{company.address}</p>
          <p>Teléfonos: {company.phones.join(' – ')}</p>
          <p>Correo: {company.email}</p>
        </footer>
      </div>
    </DocumentPreviewViewport>
  );
}
