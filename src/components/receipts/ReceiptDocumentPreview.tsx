import React from 'react';
import { QUOTES_MODULE_CONFIG } from '../../config/quotesConfig';
import { QuoteCurrency, QuoteLineItem } from '../../types/quotes';
import {
  formatQtyCell,
  formatQuoteNumberCell,
  getCurrencyShortSymbol,
} from '../../services/pdf/quotePdfGenerator';
import { DocumentPreviewViewport } from '../documents/DocumentPreviewViewport';

export interface ReceiptPreviewData {
  receiptNumber: string;
  issueDate: string;
  client: {
    name: string;
    address?: string;
    taxId?: string;
    phone?: string;
    email?: string;
  };
  commercialInfo?: {
    observationsLabel?: string;
    paymentMode?: string;
    reservationText?: string;
  };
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
  note?: string;
  sourceQuoteNumber?: string;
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
 * Vista previa HTML fiel al documento REAL de RECIBO A4 vertical de Zona Coworking C.A.
 * Diferente estructuralmente de Cotización:
 * - Bloque rosa: CLIENTE / Dirección / RIF
 * - Banda de condiciones: OBSERVACIONES + 2 columnas (CRÉDITO/CONTADO | RESERVA)
 * - Tabla de conceptos con fondo azul claro en ARTÍCULO y P/TOTAL
 * - Bloque inferior: banda rosa lateral izquierda + NOTA editable + SUB TOTAL / DESCUENTO (opcional) / Impuesto (opcional) / TOTAL
 */
export function ReceiptDocumentPreview({
  data,
  onDownloadPdf,
  downloadingPdf,
}: {
  data: ReceiptPreviewData;
  onDownloadPdf?: () => void;
  downloadingPdf?: boolean;
}) {
  const company = QUOTES_MODULE_CONFIG.companyInfo;
  const curSym = getCurrencyShortSymbol(data.currency);
  const info = data.commercialInfo || {};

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

        {/* 2. Top Grid: Company Box (RECIBO) + Client Box (CLIENTE / Dirección / RIF) */}
        <div className="grid grid-cols-12 items-start">
          {/* LEFT: Company Box + Number/Date Table */}
          <div className="col-span-6">
            <div className="border-[1.5px] border-neutral-800">
              <div className="bg-white py-2 px-3 text-center border-b border-neutral-800">
                <h2 className="text-xl font-bold tracking-tight leading-none text-neutral-900">
                  RECIBO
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

            <div className="mt-12 border-[1.5px] border-neutral-800 border-b-0">
              <div className="grid grid-cols-12 bg-[#DCE6F1] border-b border-neutral-800 text-[10px] font-medium text-neutral-900 text-center">
                <div className="col-span-5 py-1 px-1 border-r border-neutral-800">
                  NÚMERO RECIBO
                </div>
                <div className="col-span-7 py-1 px-1">FECHA</div>
              </div>
              <div className="grid grid-cols-12 bg-white text-[11px] text-center">
                <div className="col-span-5 py-1.5 px-1 border-r border-neutral-800 font-bold break-all">
                  {data.receiptNumber || 'AUTO'}
                </div>
                <div className="col-span-7 py-1.5 px-1">
                  {formatDateDMY(data.issueDate) || '—'}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Pink Client Box (CLIENTE / Dirección / RIF) */}
          <div className="col-span-6 pt-[70px]">
            <div className="bg-[#F2DCDB] border-[1.5px] border-neutral-800 text-[11px] leading-snug">
              <div className="grid grid-cols-12 px-2 py-1 gap-1">
                <span className="col-span-4 font-bold">CLIENTE:</span>
                <span className="col-span-8 text-center break-words">
                  {data.client.name.trim() || '—'}
                </span>
              </div>
              <div className="grid grid-cols-12 px-2 py-1 gap-1">
                <span className="col-span-4">Dirección:</span>
                <span className="col-span-8 text-center break-words">
                  {data.client.address?.trim() || '—'}
                </span>
              </div>
              <div className="grid grid-cols-12 px-2 py-1 gap-1 border-t border-neutral-700/60">
                <span className="col-span-4">RIF:</span>
                <span className="col-span-8 text-center break-words">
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

        {/* 3. Full-width OBSERVACIONES + 2 columns (CRÉDITO/CONTADO | RESERVA) */}
        <div className="border-[1.5px] border-neutral-800 text-[10.5px]">
          <div className="bg-white border-b border-neutral-800 px-2.5 py-1.5 font-bold text-neutral-900">
            OBSERVACIONES:{' '}
            <span className="font-normal">{info.observationsLabel?.trim() || ''}</span>
          </div>
          <div className="grid grid-cols-12 bg-[#DCE6F1] border-b border-neutral-800 font-bold text-center">
            <div className="col-span-7 py-1 px-2 border-r border-neutral-800">
              CRÉDITO/CONTADO
            </div>
            <div className="col-span-5 py-1 px-2">RESERVA</div>
          </div>
          <div className="grid grid-cols-12 bg-white text-center">
            <div className="col-span-7 py-1.5 px-2 border-r border-neutral-800 break-words">
              {info.paymentMode?.trim() || '—'}
            </div>
            <div className="col-span-5 py-1.5 px-2 break-words">
              {info.reservationText?.trim() || '—'}
            </div>
          </div>
        </div>

        {/* 4. Concepts Table (Distinct Recibo aesthetic: soft blue bands on ARTÍCULO & P/TOTAL) */}
        <div className="mt-6 border-[1.5px] border-neutral-800 text-[11px] flex flex-col">
          <div className="grid grid-cols-12 bg-white border-b border-neutral-800 font-bold text-center">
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

          <div className="grid grid-cols-12 min-h-[240px]">
            <div className="col-span-2 bg-white flex flex-col">
              {data.items.length === 0 ? null : data.items.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className={`py-2 px-1 text-center tabular-nums leading-tight ${
                    idx > 0 ? 'border-t border-slate-200' : ''
                  }`}
                >
                  <span>{formatQtyCell(item.quantity)}</span>
                  {item.unitLabel?.trim() && (
                    <span className="block text-[9px] text-neutral-600">
                      {item.unitLabel.trim()}
                    </span>
                  )}
                </div>
              ))}
            </div>
            <div className="col-span-6 bg-[#DCE6F1] flex flex-col">
              {data.items.length === 0 ? (
                <div className="py-10 text-center text-neutral-500 text-xs">
                  Agrega salones o servicios para previsualizar el recibo.
                </div>
              ) : (
                data.items.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className={`py-2 px-2.5 break-words ${
                      idx > 0 ? 'border-t border-slate-300/80' : ''
                    }`}
                  >
                    <p className="font-medium leading-snug text-neutral-900">
                      {item.serviceName.trim() || 'Servicio / Espacio'}
                    </p>
                    {item.description.trim() && (
                      <p className="text-[10px] text-neutral-700 whitespace-pre-line mt-0.5 leading-snug">
                        {item.description.trim()}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
            <div className="col-span-2 bg-white flex flex-col">
              {data.items.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className={`py-2 px-1 text-center tabular-nums ${
                    idx > 0 ? 'border-t border-slate-200' : ''
                  }`}
                >
                  {formatQuoteNumberCell(item.unitPrice)}
                </div>
              ))}
            </div>
            <div className="col-span-2 bg-[#DCE6F1] flex flex-col">
              {data.items.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className={`py-2 px-1 text-center font-semibold tabular-nums ${
                    idx > 0 ? 'border-t border-slate-300/80' : ''
                  }`}
                >
                  {formatQuoteNumberCell(item.subtotal)}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 5. Bottom Split Block: Pink Accent Ribbon + NOTA | SUB TOTAL / DESCUENTO (opt) / Impuesto (opt) / TOTAL */}
        <div className="mt-5 border-[1.5px] border-neutral-800 grid grid-cols-12 text-[10.5px]">
          <div className="col-span-8 flex min-h-[82px]">
            <div className="w-16 bg-[#F2DCDB] shrink-0" />
            <div className="flex-1 bg-white px-4 py-3 flex items-center justify-center relative">
              <div className="absolute left-2 bottom-0 w-px h-5 bg-neutral-800" />
              <p className="text-[10px] text-center leading-relaxed whitespace-pre-line text-neutral-900">
                {data.note?.trim() || (
                  <span className="text-neutral-400 italic">
                    Sin nota adicional registrada.
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="col-span-4 flex flex-col">
            <div className="grid grid-cols-2 bg-[#F2DCDB] py-1.5 px-2 font-bold">
              <span className="text-center">SUB TOTAL</span>
              <span className="text-center tabular-nums">
                {formatQuoteNumberCell(data.subtotal)}
              </span>
            </div>

            {data.discountAmount > 0 && (
              <div className="grid grid-cols-2 bg-white py-1.5 px-2">
                <span className="text-center leading-tight text-[9.5px]">
                  {data.discountType === 'percentage'
                    ? `${data.discountValue}% DESCUENTO`
                    : 'DESCUENTO'}
                </span>
                <span className="text-center tabular-nums">
                  - {formatQuoteNumberCell(data.discountAmount)}
                </span>
              </div>
            )}

            {data.taxEnabled ? (
              <div className="grid grid-cols-2 bg-[#DCE6F1] py-2 px-2 flex-1 items-center">
                <span className="text-center leading-tight text-[9.5px]">
                  {data.taxLabel?.trim() || 'Impuesto'}
                  <br />({data.taxRate}%)
                </span>
                <span className="text-center font-bold tabular-nums">
                  {formatQuoteNumberCell(data.taxAmount)}
                </span>
              </div>
            ) : data.discountAmount <= 0 ? (
              <div className="grid grid-cols-2 bg-[#DCE6F1] py-2 px-2 flex-1 items-center">
                <span className="text-center leading-tight text-[9.5px]">
                  No incluye IVA
                </span>
                <span className="text-center text-neutral-500">—</span>
              </div>
            ) : null}

            <div className="grid grid-cols-2 bg-white py-1.5 px-2 font-bold">
              <span className="text-center">TOTAL</span>
              <span className="text-center tabular-nums">
                {formatQuoteNumberCell(data.total)}
              </span>
            </div>
          </div>
        </div>

        {data.sourceQuoteNumber?.trim() && (
          <p className="text-[10px] text-neutral-500 mt-2">
            Referencia de cotización: {data.sourceQuoteNumber.trim()}
          </p>
        )}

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
