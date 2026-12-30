import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { QuoteCurrency, QuoteDocument } from '../../types/quotes';
import { QuotePdfTemplateSpec, ZONA_ORIGINAL_PDF_TEMPLATE } from './quotePdfTemplate';

interface LoadedLogoAsset {
  dataUrl: string;
  width: number;
  height: number;
}

export interface QuotePdfRenderOptions {
  /** Opcional: permite inyectar el logo en entornos sin DOM (ej. pruebas automatizadas Node). */
  logoAsset?: LoadedLogoAsset | null;
}

let cachedLogoPromise: Promise<LoadedLogoAsset | null> | null = null;

async function loadLogoAsDataUrl(logoPath: string): Promise<LoadedLogoAsset | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  if (!cachedLogoPromise) {
    cachedLogoPromise = new Promise<LoadedLogoAsset | null>((resolve) => {
      try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || 1068;
            canvas.height = img.naturalHeight || 347;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.drawImage(img, 0, 0);
            resolve({
              dataUrl: canvas.toDataURL('image/png'),
              width: canvas.width,
              height: canvas.height,
            });
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = logoPath;
      } catch {
        resolve(null);
      }
    });
  }

  return cachedLogoPromise;
}

export function getCurrencyShortSymbol(currency: QuoteCurrency): string {
  if (currency === 'USD') return '$';
  if (currency === 'EUR') return '€';
  return 'Bs';
}

export function formatQuoteNumberCell(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatQtyCell(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  if (Number.isInteger(safe) && safe >= 0 && safe < 10) {
    return String(safe).padStart(2, '0');
  }
  return String(safe);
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

function safeText(value?: string | null): string {
  if (!value) return '';
  return String(value).replace(/\r\n/g, '\n').trim();
}

function drawFooter(doc: jsPDF, template: QuotePdfTemplateSpec, pageNum: number, totalPages: number): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const centerX = pageWidth / 2;

  const { footerName, address, phones, email } = template.companyInfo;
  const phonesLine = phones.length > 0 ? `Teléfonos: ${phones.join(' – ')}` : '';
  const emailLine = email ? `Correo: ${email}` : '';

  let y = pageHeight - 21;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...template.colors.textDark);
  doc.text(footerName, centerX, y, { align: 'center' });
  y += 3.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...template.colors.textDark);
  if (address) {
    const addrLines = doc.splitTextToSize(address, pageWidth - template.margins.left - template.margins.right - 6) as string[];
    doc.text(addrLines, centerX, y, { align: 'center' });
    y += addrLines.length * 3.5;
  }

  if (phonesLine) {
    doc.text(phonesLine, centerX, y, { align: 'center' });
    y += 3.5;
  }

  if (emailLine) {
    doc.text(emailLine, centerX, y, { align: 'center' });
  }

  // Page numbering discreetly at bottom right
  if (totalPages > 1) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...template.colors.textMuted);
    doc.text(`Página ${pageNum} de ${totalPages}`, pageWidth - template.margins.right, pageHeight - 6.5, {
      align: 'right',
    });
  }
}

export interface QuotePdfRenderer {
  buildDocument: (
    quote: QuoteDocument,
    template?: QuotePdfTemplateSpec,
    options?: QuotePdfRenderOptions
  ) => Promise<jsPDF>;
}

/**
 * Renderizador vectorial puro (jsPDF + jspdf-autotable) fiel al formato original A4 vertical de Zona Coworking.
 * NO utiliza capturas de pantalla ni html2canvas.
 */
export const defaultQuotePdfRenderer: QuotePdfRenderer = {
  async buildDocument(
    quote: QuoteDocument,
    template: QuotePdfTemplateSpec = ZONA_ORIGINAL_PDF_TEMPLATE,
    options?: QuotePdfRenderOptions
  ): Promise<jsPDF> {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: template.pageFormat, // A4: 210 x 297 mm
      compress: true,
    });

    const pageWidth = doc.internal.pageSize.getWidth();   // 210
    const pageHeight = doc.internal.pageSize.getHeight(); // 297
    const { left, right, top, bottom } = template.margins;
    const contentWidth = pageWidth - left - right;        // 174
    const maxBodyY = pageHeight - bottom;

    // Proportional grid matching the original document exactly
    const leftColWidth = 92;                              // Company box + Number/Date table (~52.9%)
    const rightColWidth = contentWidth - leftColWidth;    // Client box (82mm, ~47.1%)

    // 4-column grid shared by Items Table and Bottom Conditions/Summary Split
    const colQtyW = 24;
    const colItemW = 98;
    const colUnitW = 26;
    const colTotalW = 26;                                 // 24+98+26+26 = 174mm
    const leftCondW = colQtyW + colItemW;                 // 122mm
    const rightSumW = colUnitW + colTotalW;               // 52mm

    const curSym = getCurrencyShortSymbol(quote.currency);
    const pUnitHeader = `P/UNIT ${curSym}`;
    const pTotalHeader = `P/TOTAL ${curSym}`;

    // Resolve logo asset (keep natural proportions — never stretch or distort)
    const logoAsset =
      options?.logoAsset !== undefined
        ? options.logoAsset
        : await loadLogoAsDataUrl(template.companyInfo.logoPath);

    // 1. TOP RIGHT OFFICIAL LOGO
    const logoMaxW = 74;
    const logoMaxH = 24;
    let headerStartY = top;
    if (logoAsset && logoAsset.dataUrl) {
      const ratio = logoAsset.height > 0 && logoAsset.width > 0 ? logoAsset.height / logoAsset.width : 347 / 1068;
      let drawW = logoMaxW;
      let drawH = drawW * ratio;
      if (drawH > logoMaxH) {
        drawH = logoMaxH;
        drawW = drawH / ratio;
      }
      const logoX = pageWidth - right - drawW;
      doc.addImage(logoAsset.dataUrl, 'PNG', logoX, headerStartY, drawW, drawH);
      headerStartY += drawH + 5;
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(...template.colors.primaryNavy);
      doc.text('ZONA COWORKING', pageWidth - right, headerStartY + 10, { align: 'right' });
      headerStartY += 22;
    }

    // 2. COMPANY BOX (LEFT, light blue) + CLIENT BOX (RIGHT, light pink)
    const companyBoxTop = headerStartY;
    const companyTitleH = 9.5;
    const companyBodyH = 14.5;
    const companyBoxH = companyTitleH + companyBodyH; // 24mm

    // Draw Company Box
    doc.setDrawColor(...template.colors.borderDark);
    doc.setLineWidth(0.35);

    // White title row with COTIZACIÓN
    doc.setFillColor(...template.colors.white);
    doc.rect(left, companyBoxTop, leftColWidth, companyTitleH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(...template.colors.textDark);
    doc.text(template.documentTitle, left + leftColWidth / 2, companyBoxTop + 6.8, { align: 'center' });

    // Light-blue corporate identity band (ZONA COWORKING C.A. / RIF)
    doc.setFillColor(...template.colors.lightBlue);
    doc.rect(left, companyBoxTop + companyTitleH, leftColWidth, companyBodyH, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(...template.colors.textDark);
    doc.text(template.companyInfo.legalName, left + leftColWidth / 2, companyBoxTop + companyTitleH + 6, {
      align: 'center',
    });

    doc.setFontSize(9.5);
    doc.text(`RIF ${template.companyInfo.taxId}`, left + leftColWidth / 2, companyBoxTop + companyTitleH + 11.2, {
      align: 'center',
    });

    // Outer thick border around Company Box
    doc.setLineWidth(0.45);
    doc.rect(left, companyBoxTop, leftColWidth, companyBoxH, 'S');

    // Quote Number & Date Table (directly beneath Company Box)
    const numTableTop = companyBoxTop + companyBoxH + 11;
    const numCol1W = 36;
    const numCol2W = leftColWidth - numCol1W; // 56mm
    const numHeaderH = 9.5;
    const numValueH = 6.5;

    doc.setLineWidth(0.35);
    doc.setFillColor(...template.colors.lightBlue);
    doc.rect(left, numTableTop, numCol1W, numHeaderH, 'FD');
    doc.rect(left + numCol1W, numTableTop, numCol2W, numHeaderH, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...template.colors.textDark);
    const numTitleLines = template.labels.quoteNumberTitle.split('\n');
    doc.text(numTitleLines, left + numCol1W / 2, numTableTop + 3.8, { align: 'center', lineHeightFactor: 1.25 });
    doc.text(template.labels.dateTitle, left + numCol1W + numCol2W / 2, numTableTop + 7.2, { align: 'center' });

    // Quote Number & Date values row
    doc.setFillColor(...template.colors.white);
    doc.rect(left, numTableTop + numHeaderH, numCol1W, numValueH, 'FD');
    doc.rect(left + numCol1W, numTableTop + numHeaderH, numCol2W, numValueH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    const quoteNumberWrapped = doc.splitTextToSize(safeText(quote.quoteNumber), numCol1W - 3) as string[];
    doc.text(quoteNumberWrapped[0] || quote.quoteNumber, left + numCol1W / 2, numTableTop + numHeaderH + 4.4, {
      align: 'center',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(formatDateDMY(quote.issueDate), left + numCol1W + numCol2W / 2, numTableTop + numHeaderH + 4.4, {
      align: 'center',
    });

    doc.setLineWidth(0.45);
    doc.rect(left, numTableTop, leftColWidth, numHeaderH + numValueH, 'S');

    // Client Info Box (RIGHT, light pink, dynamically sized for long company names!)
    const clientBoxX = left + leftColWidth;
    const clientBoxTop = companyBoxTop + companyBoxH - 0.5;
    const labelColW = 24;
    const clientValMaxW = rightColWidth - labelColW - 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    const clientNameLines = doc.splitTextToSize(safeText(quote.client.name) || '—', clientValMaxW) as string[];
    const attentionLines = doc.splitTextToSize(safeText(quote.client.attention) || '', clientValMaxW) as string[];
    const taxIdLines = doc.splitTextToSize(safeText(quote.client.taxId) || '—', clientValMaxW) as string[];

    const lineH = 3.9;
    const row1H = Math.max(5.5, clientNameLines.length * lineH + 1.4);
    const row2H = Math.max(5.2, (attentionLines.length > 0 && attentionLines[0] ? attentionLines.length : 1) * lineH + 1.2);
    const row3H = Math.max(5.5, taxIdLines.length * lineH + 1.4);
    const clientBoxH = row1H + row2H + row3H + 1.4;

    doc.setLineWidth(0.45);
    doc.setFillColor(...template.colors.lightPink);
    doc.rect(clientBoxX, clientBoxTop, rightColWidth, clientBoxH, 'FD');

    let cy = clientBoxTop + 4.2;

    // Row 1: CLIENTE
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...template.colors.textDark);
    doc.text(template.labels.clientLabel, clientBoxX + 2.2, cy);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.text(clientNameLines, clientBoxX + labelColW, cy, { lineHeightFactor: 1.2 });
    cy += row1H;

    // Row 2: Atención
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(template.labels.attentionLabel, clientBoxX + 2.2, cy);
    if (attentionLines.length > 0 && attentionLines[0]) {
      doc.setFontSize(8.6);
      doc.text(attentionLines, clientBoxX + labelColW, cy, { lineHeightFactor: 1.2 });
    }
    cy += row2H;

    // Subtle divider above RIF/CÉDULA
    doc.setLineWidth(0.2);
    doc.line(clientBoxX, cy - 3.3, clientBoxX + rightColWidth, cy - 3.3);

    // Row 3: RIF/CÉDULA
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(template.labels.taxIdLabel, clientBoxX + 2.2, cy + 0.4);
    doc.setFontSize(8.6);
    doc.text(taxIdLines, clientBoxX + labelColW, cy + 0.4, { lineHeightFactor: 1.2 });

    // Optional contact line beneath pink box if user filled phone/email and there is room
    const clientContactParts = [
      quote.client.phone ? `Tel: ${safeText(quote.client.phone)}` : '',
      quote.client.email ? safeText(quote.client.email) : '',
    ].filter(Boolean);
    let clientBottomY = clientBoxTop + clientBoxH;
    if (clientContactParts.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...template.colors.textMuted);
      const contactStr = clientContactParts.join('  ·  ');
      const contactLines = doc.splitTextToSize(contactStr, rightColWidth - 2) as string[];
      doc.text(contactLines, clientBoxX + 1.5, clientBottomY + 3.4);
      clientBottomY += contactLines.length * 3.1 + 1;
    }

    let y = Math.max(numTableTop + numHeaderH + numValueH, clientBottomY) + 5.5;

    // 3. COMMERCIAL CONDITIONS TABLE (OBSERVACIONES / COTIZACIÓN + 4 columns)
    const cond = quote.commercialConditions || {};
    const obsHeaderText = safeText(cond.observationsLabel);
    const validityVal = safeText(cond.validityText) || (quote.expirationDate ? `Hasta ${formatDateDMY(quote.expirationDate)}` : '—');
    const paymentVal = safeText(cond.paymentMode) || '—';
    const reservationVal = safeText(cond.reservationText) || '—';
    const preResVal = safeText(cond.preReservationText) || (quote.eventSchedule?.eventDate ? formatDateDMY(quote.eventSchedule.eventDate) : '—');

    autoTable(doc, {
      startY: y,
      margin: { left, right, top, bottom },
      theme: 'grid',
      tableWidth: contentWidth,
      styles: {
        font: 'helvetica',
        textColor: template.colors.textDark,
        lineColor: template.colors.borderDark,
        lineWidth: 0.3,
        cellPadding: { top: 2.2, right: 2.2, bottom: 2.2, left: 2.2 },
        valign: 'middle',
        overflow: 'linebreak',
      },
      head: [
        [
          {
            content: obsHeaderText
              ? `${template.labels.observationsHeader}  ${obsHeaderText}`
              : template.labels.observationsHeader,
            colSpan: 4,
            styles: {
              fillColor: template.colors.white,
              fontStyle: 'bold',
              fontSize: 8.4,
              halign: 'left',
              cellPadding: { top: 2, right: 2.5, bottom: 2, left: 2.5 },
            },
          },
        ],
        [
          {
            content: template.labels.validityTitle,
            styles: { fillColor: template.colors.lightBlue, fontStyle: 'bold', fontSize: 8, halign: 'center' },
          },
          {
            content: template.labels.paymentModeTitle,
            styles: { fillColor: template.colors.lightBlue, fontStyle: 'bold', fontSize: 8, halign: 'center' },
          },
          {
            content: template.labels.reservationTitle,
            styles: { fillColor: template.colors.lightBlue, fontStyle: 'bold', fontSize: 8, halign: 'center' },
          },
          {
            content: template.labels.preReservationTitle,
            styles: { fillColor: template.colors.lightBlue, fontStyle: 'bold', fontSize: 8, halign: 'center' },
          },
        ],
      ],
      body: [[validityVal, paymentVal, reservationVal, preResVal]],
      bodyStyles: {
        fillColor: template.colors.white,
        fontSize: 8.6,
        halign: 'center',
        minCellHeight: 7,
      },
      columnStyles: {
        0: { cellWidth: 34 },
        1: { cellWidth: 64 },
        2: { cellWidth: 32 },
        3: { cellWidth: 44 },
      },
    });

    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20) + 5.5;

    // 4. CONCEPTS & SERVICES TABLE (Pink header + clean single-pass title & light-blue description band)
    const itemPadX = 2.4;
    const itemPadTop = 2.4;
    const itemPadBottom = 2.2;
    const titleLineH = 3.7;
    const descLineH = 3.5;
    const descPadTop = 1.6;
    const descPadBottom = 1.6;
    const gapTitleDesc = 1.2;

    const measuredItems = quote.items.map((item) => {
      const title = safeText(item.serviceName) || 'Servicio / Espacio';
      const desc = safeText(item.description);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.6);
      const titleLines = doc.splitTextToSize(title, colItemW - itemPadX * 2) as string[];

      let descLines: string[] = [];
      let descBlockH = 0;
      if (desc) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.1);
        descLines = doc.splitTextToSize(desc, colItemW - itemPadX * 2 - 3.6) as string[];
        descBlockH = descLines.length * descLineH + descPadTop + descPadBottom;
      }

      const contentH =
        itemPadTop +
        titleLines.length * titleLineH +
        (descLines.length > 0 ? gapTitleDesc + descBlockH : 0) +
        itemPadBottom;

      return {
        titleLines,
        descLines,
        descBlockH,
        minRowHeight: Math.max(8, contentH),
      };
    });

    const itemsBodyRows: Array<Array<{ content: string; styles?: Record<string, unknown> }>> =
      quote.items.map((item, idx) => [
        {
          content: item.unitLabel?.trim()
            ? `${formatQtyCell(item.quantity)}\n${item.unitLabel.trim()}`
            : formatQtyCell(item.quantity),
          styles: { halign: 'center', valign: 'top', minCellHeight: measuredItems[idx].minRowHeight },
        },
        {
          // Intentionally empty: rendered cleanly in single pass inside didDrawCell (zero duplicate/clipped text)
          content: '',
          styles: { halign: 'left', valign: 'top', minCellHeight: measuredItems[idx].minRowHeight },
        },
        {
          content: formatQuoteNumberCell(item.unitPrice),
          styles: { halign: 'center', valign: 'top', minCellHeight: measuredItems[idx].minRowHeight },
        },
        {
          content: formatQuoteNumberCell(item.subtotal),
          styles: { halign: 'center', valign: 'top', fontStyle: 'bold', minCellHeight: measuredItems[idx].minRowHeight },
        },
      ]);

    autoTable(doc, {
      startY: y,
      margin: { left, right, top: template.margins.top + 2, bottom },
      tableWidth: contentWidth,
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'grid',
      head: [
        [
          { content: template.labels.qtyColumn, styles: { halign: 'center' } },
          { content: template.labels.itemColumn, styles: { halign: 'center' } },
          { content: pUnitHeader, styles: { halign: 'center' } },
          { content: pTotalHeader, styles: { halign: 'center' } },
        ],
      ],
      body: itemsBodyRows,
      styles: {
        font: 'helvetica',
        fontSize: 8.6,
        textColor: template.colors.textDark,
        lineColor: template.colors.borderDark,
        lineWidth: 0.3,
        cellPadding: { top: 2.3, right: 2.4, bottom: 2.3, left: 2.4 },
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: template.colors.lightPink,
        textColor: template.colors.textDark,
        fontStyle: 'bold',
        fontSize: 8.4,
        lineColor: template.colors.borderDark,
        lineWidth: 0.35,
      },
      alternateRowStyles: {
        fillColor: template.colors.white,
      },
      columnStyles: {
        0: { cellWidth: colQtyW },
        1: { cellWidth: colItemW },
        2: { cellWidth: colUnitW },
        3: { cellWidth: colTotalW },
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 1) {
          const m = measuredItems[data.row.index];
          if (!m) return;

          const startTextX = data.cell.x + itemPadX;
          let cursorY = data.cell.y + itemPadTop + 2.8;

          // Draw concept title cleanly
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.6);
          doc.setTextColor(...template.colors.textDark);
          m.titleLines.forEach((line) => {
            doc.text(line, startTextX, cursorY);
            cursorY += titleLineH;
          });

          // Draw soft light-blue band + description cleanly (matches reference PDF with zero overlap)
          if (m.descLines.length > 0) {
            const bandX = data.cell.x + 1.8;
            const bandY = data.cell.y + itemPadTop + m.titleLines.length * titleLineH + gapTitleDesc;
            const bandW = data.cell.width - 3.6;
            const maxBandH = data.cell.y + data.cell.height - bandY - 1.2;
            const bandH = Math.max(m.descBlockH, maxBandH);

            doc.setFillColor(...template.colors.lightBlue);
            doc.rect(bandX, bandY, bandW, bandH, 'F');

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.1);
            doc.setTextColor(...template.colors.textDark);
            let dy = bandY + descPadTop + 2.55;
            m.descLines.forEach((line) => {
              doc.text(line, bandX + 1.8, dy);
              dy += descLineH;
            });
          }
        }
      },
    });

    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 18) + 5.5;

    // 5. CONDITIONS & ECONOMIC SUMMARY SPLIT TABLE (Exact reproduction of original PDF bottom grid)
    const note1 = safeText(quote.observations);
    const note2 = safeText(quote.termsAndConditions);

    // Build right-hand summary rows aligned strictly under P/UNIT & P/TOTAL columns
    interface SummaryRowSpec {
      label: string;
      value: string;
      fillColor: [number, number, number];
      boldLabel?: boolean;
      boldValue?: boolean;
      minHeight?: number;
    }

    const summaryRows: SummaryRowSpec[] = [
      {
        label: template.labels.subtotalLabel,
        value: formatQuoteNumberCell(quote.subtotal),
        fillColor: template.colors.lightPink,
        boldLabel: true,
        boldValue: true,
        minHeight: 15,
      },
    ];

    if (quote.discountAmount > 0) {
      const discountTxt =
        quote.discountType === 'percentage'
          ? `${template.labels.discountLabel}\n(${quote.discountValue}%)`
          : template.labels.discountLabel;
      summaryRows.push({
        label: discountTxt,
        value: `- ${formatQuoteNumberCell(quote.discountAmount)}`,
        fillColor: template.colors.white,
        boldLabel: true,
        boldValue: false,
        minHeight: 10,
      });
    }

    if (quote.taxEnabled) {
      const taxName = safeText(quote.taxLabel) || 'Impuesto';
      summaryRows.push({
        label: `${taxName}\n(${quote.taxRate}%)`,
        value: formatQuoteNumberCell(quote.taxAmount),
        fillColor: template.colors.lightBlue,
        boldLabel: false,
        boldValue: true,
        minHeight: 18,
      });
    } else {
      summaryRows.push({
        label: 'No incluye\nImpuesto',
        value: '—',
        fillColor: template.colors.lightBlue,
        boldLabel: false,
        boldValue: false,
        minHeight: 14,
      });
    }

    summaryRows.push({
      label: template.labels.totalLabel,
      value: formatQuoteNumberCell(quote.total),
      fillColor: template.colors.white,
      boldLabel: true,
      boldValue: true,
      minHeight: 8.5,
    });

    const summaryHeaderH = 5.5;
    const bannerH = 5.2;
    const totalSummaryRowsH = summaryRows.reduce((acc, r) => acc + (r.minHeight || 10), 0);

    // Measure wrapped height of NOTE 1 & NOTE 2 inside left 122mm box
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    const noteWrapW = leftCondW - 5;
    const note1Lines = note1 ? (doc.splitTextToSize(note1, noteWrapW) as string[]) : [];
    const note2Lines = note2 ? (doc.splitTextToSize(note2, noteWrapW) as string[]) : [];
    const noteLineH = 3.25;

    const note1H = note1Lines.length > 0 ? note1Lines.length * noteLineH + 5 : 0;
    const note2H = note2Lines.length > 0 ? note2Lines.length * noteLineH + 6 : 0;
    const totalNotesH =
      note1Lines.length > 0 || note2Lines.length > 0
        ? Math.max(bannerH + note1H + note2H + 2.5, totalSummaryRowsH)
        : totalSummaryRowsH;

    const fullSplitH = summaryHeaderH + totalNotesH;
    const remainingSpace = maxBodyY - y;

    // Can the entire split block fit nicely on the current page?
    if (fullSplitH <= remainingSpace) {
      drawCombinedConditionsAndSummary(
        doc,
        y,
        left,
        leftCondW,
        colUnitW,
        colTotalW,
        summaryHeaderH,
        bannerH,
        totalNotesH,
        note1Lines,
        note2Lines,
        note1H,
        noteLineH,
        pUnitHeader,
        pTotalHeader,
        summaryRows,
        template
      );
    } else if (summaryHeaderH + totalSummaryRowsH + 6 <= maxBodyY - template.margins.top && note1Lines.length + note2Lines.length > 18) {
      // Very long notes: put Economic Summary cleanly together FIRST (or on fresh page),
      // then flow the extended Notes across as many pages as needed without EVER clipping or shrinking!
      const summaryOnlyNeeded = summaryHeaderH + totalSummaryRowsH + 2;
      if (summaryOnlyNeeded > remainingSpace) {
        doc.addPage();
        y = template.margins.top + 2;
      }

      drawSummaryOnlyBlock(
        doc,
        y,
        left + leftCondW,
        colUnitW,
        colTotalW,
        summaryHeaderH,
        pUnitHeader,
        pTotalHeader,
        summaryRows,
        template
      );

      // Draw continuation banner on left side beside summary when room permits
      doc.setFillColor(...template.colors.lightPink);
      doc.setDrawColor(...template.colors.borderDark);
      doc.setLineWidth(0.35);
      doc.rect(left, y, leftCondW, summaryHeaderH, 'FD');

      doc.setFillColor(...template.colors.white);
      doc.rect(left, y + summaryHeaderH, leftCondW, bannerH, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(...template.colors.textDark);
      doc.text(template.labels.conditionsBanner, left + leftCondW / 2, y + summaryHeaderH + 3.6, {
        align: 'center',
      });

      const leftInfoBoxH = totalSummaryRowsH - bannerH;
      if (leftInfoBoxH > 0) {
        doc.setFillColor(...template.colors.white);
        doc.rect(left, y + summaryHeaderH + bannerH, leftCondW, leftInfoBoxH, 'FD');
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.8);
        doc.setTextColor(...template.colors.textMuted);
        doc.text(
          'Las observaciones y condiciones extensas continúan en el anexo siguiente.',
          left + 4,
          y + summaryHeaderH + bannerH + 8
        );
      }

      // Now flow ALL notes & conditions across full contentWidth on next page(s)
      drawMultiPageNotesAppendix(doc, note1Lines.length > 0 ? note1 : '', note2Lines.length > 0 ? note2 : '', template);
    } else {
      // Standard overflow to next page so block stays intact just like original!
      doc.addPage();
      y = template.margins.top + 4;
      const pageAvailH = maxBodyY - y;
      if (fullSplitH <= pageAvailH) {
        drawCombinedConditionsAndSummary(
          doc,
          y,
          left,
          leftCondW,
          colUnitW,
          colTotalW,
          summaryHeaderH,
          bannerH,
          totalNotesH,
          note1Lines,
          note2Lines,
          note1H,
          noteLineH,
          pUnitHeader,
          pTotalHeader,
          summaryRows,
          template
        );
      } else {
        drawSummaryOnlyBlock(
          doc,
          y,
          left + leftCondW,
          colUnitW,
          colTotalW,
          summaryHeaderH,
          pUnitHeader,
          pTotalHeader,
          summaryRows,
          template
        );
        drawMultiPageNotesAppendix(doc, note1, note2, template);
      }
    }

    // 6. DRAW CORPORATE FOOTER ON EVERY PAGE
    const totalPages = doc.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      drawFooter(doc, template, p, totalPages);
    }

    return doc;
  },
};

function drawSummaryOnlyBlock(
  doc: jsPDF,
  startY: number,
  startX: number,
  colUnitW: number,
  colTotalW: number,
  summaryHeaderH: number,
  pUnitHeader: string,
  pTotalHeader: string,
  summaryRows: Array<{
    label: string;
    value: string;
    fillColor: [number, number, number];
    boldLabel?: boolean;
    boldValue?: boolean;
    minHeight?: number;
  }>,
  template: QuotePdfTemplateSpec
): number {
  doc.setLineWidth(0.35);
  doc.setDrawColor(...template.colors.borderDark);

  // Pink header matching P/UNIT & P/TOTAL
  doc.setFillColor(...template.colors.lightPink);
  doc.rect(startX, startY, colUnitW, summaryHeaderH, 'FD');
  doc.rect(startX + colUnitW, startY, colTotalW, summaryHeaderH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...template.colors.textDark);
  doc.text(pUnitHeader, startX + colUnitW / 2, startY + 3.8, { align: 'center' });
  doc.text(pTotalHeader, startX + colUnitW + colTotalW / 2, startY + 3.8, { align: 'center' });

  let sy = startY + summaryHeaderH;
  summaryRows.forEach((row) => {
    const h = row.minHeight || 10;
    doc.setFillColor(...row.fillColor);
    doc.rect(startX, sy, colUnitW, h, 'FD');
    doc.rect(startX + colUnitW, sy, colTotalW, h, 'FD');

    const labelLines = row.label.split('\n');
    doc.setFont('helvetica', row.boldLabel ? 'bold' : 'normal');
    doc.setFontSize(row.label === template.labels.totalLabel ? 8.6 : 8);
    doc.setTextColor(...template.colors.textDark);

    const lblStartY =
      labelLines.length === 1
        ? sy + h - 2.6
        : sy + h - 2.6 - (labelLines.length - 1) * 3.3;
    doc.text(labelLines, startX + 2.2, lblStartY, { lineHeightFactor: 1.15 });

    doc.setFont('helvetica', row.boldValue ? 'bold' : 'normal');
    doc.setFontSize(row.label === template.labels.totalLabel ? 8.8 : 8.4);
    doc.text(row.value, startX + colUnitW + colTotalW / 2, sy + h - 2.6, { align: 'center' });
    sy += h;
  });

  return sy;
}

function drawCombinedConditionsAndSummary(
  doc: jsPDF,
  startY: number,
  left: number,
  leftCondW: number,
  colUnitW: number,
  colTotalW: number,
  summaryHeaderH: number,
  bannerH: number,
  totalNotesH: number,
  note1Lines: string[],
  note2Lines: string[],
  note1H: number,
  noteLineH: number,
  pUnitHeader: string,
  pTotalHeader: string,
  summaryRows: Array<{
    label: string;
    value: string;
    fillColor: [number, number, number];
    boldLabel?: boolean;
    boldValue?: boolean;
    minHeight?: number;
  }>,
  template: QuotePdfTemplateSpec
): void {
  const rightSumX = left + leftCondW;
  const totalSummaryRowsH = summaryRows.reduce((acc, r) => acc + (r.minHeight || 10), 0);
  const bodyH = Math.max(totalNotesH, totalSummaryRowsH);
  const scaleExtra = bodyH - totalSummaryRowsH;

  // Adjust last non-TOTAL row height slightly so left & right bottom borders align perfectly
  const alignedRows = summaryRows.map((row, idx) => {
    if (scaleExtra > 0 && idx === summaryRows.length - 2) {
      return { ...row, minHeight: (row.minHeight || 10) + scaleExtra };
    }
    return row;
  });

  // Left top pink bar (empty matching PDF)
  doc.setLineWidth(0.35);
  doc.setDrawColor(...template.colors.borderDark);
  doc.setFillColor(...template.colors.lightPink);
  doc.rect(left, startY, leftCondW, summaryHeaderH, 'FD');

  // Right summary block
  drawSummaryOnlyBlock(
    doc,
    startY,
    rightSumX,
    colUnitW,
    colTotalW,
    summaryHeaderH,
    pUnitHeader,
    pTotalHeader,
    alignedRows,
    template
  );

  // Left "Ciertas Condiciones Aplican" white banner
  doc.setFillColor(...template.colors.white);
  doc.rect(left, startY + summaryHeaderH, leftCondW, bannerH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...template.colors.textDark);
  doc.text(template.labels.conditionsBanner, left + leftCondW / 2, startY + summaryHeaderH + 3.65, {
    align: 'center',
  });

  // Left Notes Container
  const notesTopY = startY + summaryHeaderH + bannerH;
  const notesBoxH = bodyH - bannerH;
  doc.setFillColor(...template.colors.white);
  doc.rect(left, notesTopY, leftCondW, notesBoxH, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...template.colors.textDark);

  let ny = notesTopY + 3.8;
  if (note1Lines.length > 0) {
    doc.text(note1Lines, left + 2.4, ny, { lineHeightFactor: 1.2 });
    ny = notesTopY + note1H;
  }

  if (note1Lines.length > 0 && note2Lines.length > 0) {
    doc.setLineWidth(0.25);
    doc.line(left, ny - 0.5, left + leftCondW, ny - 0.5);
    ny += 3.2;
  }

  if (note2Lines.length > 0) {
    doc.text(note2Lines, left + 2.4, ny, { lineHeightFactor: 1.2 });
  }

  // Crisp outer perimeter border
  doc.setLineWidth(0.45);
  doc.rect(left, startY, leftCondW + colUnitW + colTotalW, summaryHeaderH + bodyH, 'S');
}

function drawMultiPageNotesAppendix(
  doc: jsPDF,
  note1: string,
  note2: string,
  template: QuotePdfTemplateSpec
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { left, right, top, bottom } = template.margins;
  const contentWidth = pageWidth - left - right;
  const maxBodyY = pageHeight - bottom;

  const sections: Array<{ title: string; text: string }> = [];
  if (safeText(note1)) sections.push({ title: 'Observaciones y Servicios Incluidos / No Incluidos', text: safeText(note1) });
  if (safeText(note2)) sections.push({ title: 'Condiciones Aplicables de Reserva y Pago', text: safeText(note2) });
  if (sections.length === 0) return;

  doc.addPage();
  let y = top + 2;

  // Header Banner
  doc.setFillColor(...template.colors.lightPink);
  doc.setDrawColor(...template.colors.borderDark);
  doc.setLineWidth(0.35);
  doc.rect(left, y, contentWidth, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...template.colors.textDark);
  doc.text(`${template.labels.conditionsBanner} (Detalle Completo)`, left + contentWidth / 2, y + 5.3, {
    align: 'center',
  });
  y += 12;

  sections.forEach((sec) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(...template.colors.primaryNavy);
    if (y + 10 > maxBodyY) {
      doc.addPage();
      y = top + 4;
    }
    doc.text(sec.title, left, y);
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...template.colors.textDark);
    const wrapped = doc.splitTextToSize(sec.text, contentWidth - 4) as string[];
    wrapped.forEach((line) => {
      if (y + 4.2 > maxBodyY) {
        doc.addPage();
        y = top + 4;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(...template.colors.textDark);
      }
      doc.text(line, left + 1, y);
      y += 3.9;
    });
    y += 4.5;
  });
}

export async function generateQuotePdfBlob(
  quote: QuoteDocument,
  template: QuotePdfTemplateSpec = ZONA_ORIGINAL_PDF_TEMPLATE,
  renderer: QuotePdfRenderer = defaultQuotePdfRenderer,
  options?: QuotePdfRenderOptions
): Promise<Blob> {
  const doc = await renderer.buildDocument(quote, template, options);
  return doc.output('blob');
}

export async function downloadQuotePdf(
  quote: QuoteDocument,
  template: QuotePdfTemplateSpec = ZONA_ORIGINAL_PDF_TEMPLATE,
  renderer: QuotePdfRenderer = defaultQuotePdfRenderer,
  options?: QuotePdfRenderOptions
): Promise<void> {
  const doc = await renderer.buildDocument(quote, template, options);
  const safeClient = safeText(quote.client.name)
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const fileName = `${quote.quoteNumber}${safeClient ? `_${safeClient}` : ''}.pdf`;
  doc.save(fileName);
}
