import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ReceiptDocument } from '../../types/quotes';
import {
  formatQtyCell,
  formatQuoteNumberCell,
  getCurrencyShortSymbol,
} from './quotePdfGenerator';
import {
  ReceiptPdfTemplateSpec,
  ZONA_ORIGINAL_RECEIPT_PDF_TEMPLATE,
} from './receiptPdfTemplate';

interface LoadedLogoAsset {
  dataUrl: string;
  width: number;
  height: number;
}

export interface ReceiptPdfRenderOptions {
  /** Opcional: permite inyectar el logo en entornos sin DOM (ej. pruebas automatizadas Node). */
  logoAsset?: LoadedLogoAsset | null;
}

let cachedReceiptLogoPromise: Promise<LoadedLogoAsset | null> | null = null;

async function loadReceiptLogo(logoPath: string): Promise<LoadedLogoAsset | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  if (!cachedReceiptLogoPromise) {
    cachedReceiptLogoPromise = new Promise<LoadedLogoAsset | null>((resolve) => {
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

  return cachedReceiptLogoPromise;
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

function drawReceiptFooter(
  doc: jsPDF,
  template: ReceiptPdfTemplateSpec,
  pageNum: number,
  totalPages: number
): void {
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
    const addrLines = doc.splitTextToSize(
      address,
      pageWidth - template.margins.left - template.margins.right - 6
    ) as string[];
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

  if (totalPages > 1) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...template.colors.textMuted);
    doc.text(`Página ${pageNum} de ${totalPages}`, pageWidth - template.margins.right, pageHeight - 6.5, {
      align: 'right',
    });
  }
}

export interface ReceiptPdfRenderer {
  buildDocument: (
    receipt: ReceiptDocument,
    template?: ReceiptPdfTemplateSpec,
    options?: ReceiptPdfRenderOptions
  ) => Promise<jsPDF>;
}

/**
 * Renderizador vectorial puro (jsPDF + jspdf-autotable) fiel al formato REAL de RECIBO A4 vertical de Zona Coworking C.A.
 * NO reutiliza la plantilla de Cotización ni usa capturas de pantalla.
 */
export const defaultReceiptPdfRenderer: ReceiptPdfRenderer = {
  async buildDocument(
    receipt: ReceiptDocument,
    template: ReceiptPdfTemplateSpec = ZONA_ORIGINAL_RECEIPT_PDF_TEMPLATE,
    options?: ReceiptPdfRenderOptions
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

    // Grid matching the reference Recibo PDF closely
    const leftColWidth = 92;
    const rightColWidth = contentWidth - leftColWidth;    // 82mm

    const colQtyW = 30;
    const colItemW = 92;
    const colUnitW = 26;
    const colTotalW = 26; // 30 + 92 + 26 + 26 = 174mm
    const leftNoteW = colQtyW + colItemW; // 122mm
    const rightSumW = colUnitW + colTotalW; // 52mm

    const curSym = getCurrencyShortSymbol(receipt.currency);
    const pUnitHeader = `P/UNIT ${curSym}`;
    const pTotalHeader = `P/TOTAL ${curSym}`;

    const logoAsset =
      options?.logoAsset !== undefined
        ? options.logoAsset
        : await loadReceiptLogo(template.companyInfo.logoPath);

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

    // 2. COMPANY BOX (LEFT: RECIBO / ZONA COWORKING C.A. / RIF)
    const companyBoxTop = headerStartY;
    const companyTitleH = 9.5;
    const companyBodyH = 14.5;
    const companyBoxH = companyTitleH + companyBodyH; // 24mm

    doc.setDrawColor(...template.colors.borderDark);
    doc.setLineWidth(0.35);

    doc.setFillColor(...template.colors.white);
    doc.rect(left, companyBoxTop, leftColWidth, companyTitleH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15.5);
    doc.setTextColor(...template.colors.textDark);
    doc.text(template.documentTitle, left + leftColWidth / 2, companyBoxTop + 6.9, { align: 'center' });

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

    doc.setLineWidth(0.45);
    doc.rect(left, companyBoxTop, leftColWidth, companyBoxH, 'S');

    // 3. RIGHT PINK CLIENT BOX (CLIENTE / Dirección / RIF — distinct from Cotización!)
    const clientBoxX = left + leftColWidth;
    const clientBoxTop = companyBoxTop + companyBoxH - 0.5;
    const labelColW = 22;
    const clientValMaxW = rightColWidth - labelColW - 4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    const clientNameLines = doc.splitTextToSize(safeText(receipt.client.name) || '—', clientValMaxW) as string[];
    const addressLines = doc.splitTextToSize(safeText(receipt.client.address) || '—', clientValMaxW) as string[];
    const taxIdLines = doc.splitTextToSize(safeText(receipt.client.taxId) || '—', clientValMaxW) as string[];

    const lineH = 3.9;
    const row1H = Math.max(5.8, clientNameLines.length * lineH + 1.6);
    const row2H = Math.max(5.8, addressLines.length * lineH + 1.6);
    const row3H = Math.max(5.8, taxIdLines.length * lineH + 1.6);
    const clientBoxH = row1H + row2H + row3H + 1.2;

    doc.setLineWidth(0.45);
    doc.setFillColor(...template.colors.lightPink);
    doc.rect(clientBoxX, clientBoxTop, rightColWidth, clientBoxH, 'FD');

    let cy = clientBoxTop + 4.3;

    // CLIENTE
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(...template.colors.textDark);
    doc.text(template.labels.clientLabel, clientBoxX + 2.2, cy);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(clientNameLines, clientBoxX + labelColW + (clientValMaxW / 2), cy, {
      align: 'center',
      lineHeightFactor: 1.18,
    });
    cy += row1H;

    // Dirección
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(template.labels.addressLabel, clientBoxX + 2.2, cy);
    doc.setFontSize(8.4);
    doc.text(addressLines, clientBoxX + labelColW + (clientValMaxW / 2), cy, {
      align: 'center',
      lineHeightFactor: 1.18,
    });
    cy += row2H;

    // Thin divider above RIF
    doc.setLineWidth(0.25);
    doc.line(clientBoxX, cy - 3.3, clientBoxX + rightColWidth, cy - 3.3);

    // RIF
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.text(template.labels.taxIdLabel, clientBoxX + 2.2, cy + 0.5);
    doc.setFontSize(8.5);
    doc.text(taxIdLines, clientBoxX + labelColW + (clientValMaxW / 2), cy + 0.5, {
      align: 'center',
      lineHeightFactor: 1.18,
    });

    // Optional contact line beneath client box if provided
    const clientContactParts = [
      receipt.client.phone ? `Tel: ${safeText(receipt.client.phone)}` : '',
      receipt.client.email ? safeText(receipt.client.email) : '',
    ].filter(Boolean);
    let clientBottomY = clientBoxTop + clientBoxH;
    if (clientContactParts.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(...template.colors.textMuted);
      const contactLines = doc.splitTextToSize(clientContactParts.join('  ·  '), rightColWidth - 2) as string[];
      doc.text(contactLines, clientBoxX + 1.5, clientBottomY + 3.4);
      clientBottomY += contactLines.length * 3.1 + 1;
    }

    // 4. RECEIPT NUMBER & DATE TABLE (snaps snugly above OBSERVACIONES)
    const numTableTop = Math.max(companyBoxTop + companyBoxH + 17.5, clientBottomY - 12);
    const numCol1W = 36;
    const numCol2W = leftColWidth - numCol1W; // 56mm
    const numHeaderH = 6.2;
    const numValueH = 6.2;

    doc.setLineWidth(0.35);
    doc.setFillColor(...template.colors.lightBlue);
    doc.rect(left, numTableTop, numCol1W, numHeaderH, 'FD');
    doc.rect(left + numCol1W, numTableTop, numCol2W, numHeaderH, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...template.colors.textDark);
    doc.text(template.labels.receiptNumberTitle, left + numCol1W / 2, numTableTop + 4.2, { align: 'center' });
    doc.text(template.labels.dateTitle, left + numCol1W + numCol2W / 2, numTableTop + 4.2, { align: 'center' });

    doc.setFillColor(...template.colors.white);
    doc.rect(left, numTableTop + numHeaderH, numCol1W, numValueH, 'FD');
    doc.rect(left + numCol1W, numTableTop + numHeaderH, numCol2W, numValueH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    const recNumWrapped = doc.splitTextToSize(safeText(receipt.receiptNumber), numCol1W - 3) as string[];
    doc.text(recNumWrapped[0] || receipt.receiptNumber, left + numCol1W / 2, numTableTop + numHeaderH + 4.3, {
      align: 'center',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(formatDateDMY(receipt.issueDate), left + numCol1W + numCol2W / 2, numTableTop + numHeaderH + 4.3, {
      align: 'center',
    });

    doc.setLineWidth(0.45);
    doc.rect(left, numTableTop, leftColWidth, numHeaderH + numValueH, 'S');

    // 5. FULL-WIDTH OBSERVACIONES + 2-COLUMN BAND (CRÉDITO/CONTADO | RESERVA)
    const obsTop = Math.max(numTableTop + numHeaderH + numValueH, clientBottomY);
    const info = receipt.commercialInfo || {};
    const obsText = safeText(info.observationsLabel);
    const paymentText = safeText(info.paymentMode);
    const reservationText = safeText(info.reservationText);

    const obsHeaderText = obsText
      ? `${template.labels.observationsHeader}  ${obsText}`
      : template.labels.observationsHeader;

    autoTable(doc, {
      startY: obsTop,
      margin: { left, right, top, bottom },
      theme: 'grid',
      tableWidth: contentWidth,
      styles: {
        font: 'helvetica',
        textColor: template.colors.textDark,
        lineColor: template.colors.borderDark,
        lineWidth: 0.3,
        cellPadding: { top: 2, right: 2.5, bottom: 2, left: 2.5 },
        valign: 'middle',
        overflow: 'linebreak',
      },
      head: [
        [
          {
            content: obsHeaderText,
            colSpan: 2,
            styles: {
              fillColor: template.colors.white,
              fontStyle: 'bold',
              fontSize: 8.5,
              halign: 'left',
              minCellHeight: 6.5,
            },
          },
        ],
        [
          {
            content: template.labels.paymentModeTitle,
            styles: {
              fillColor: template.colors.lightBlue,
              fontStyle: 'bold',
              fontSize: 8.2,
              halign: 'center',
              minCellHeight: 5.5,
            },
          },
          {
            content: template.labels.reservationTitle,
            styles: {
              fillColor: template.colors.lightBlue,
              fontStyle: 'bold',
              fontSize: 8.2,
              halign: 'center',
              minCellHeight: 5.5,
            },
          },
        ],
      ],
      body: [[paymentText || '—', reservationText || '—']],
      bodyStyles: {
        fillColor: template.colors.white,
        fontSize: 8.6,
        halign: 'center',
        minCellHeight: 7,
      },
      columnStyles: {
        0: { cellWidth: contentWidth * 0.55 },
        1: { cellWidth: contentWidth * 0.45 },
      },
    });

    let y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? obsTop + 20) + 7.5;

    // 6. ITEMS TABLE (Distinct Recibo look: bold header, clean soft blue band in items area)
    const itemPadX = 2.6;
    const itemPadTop = 2.4;
    const itemPadBottom = 2.2;
    const titleLineH = 3.8;
    const descLineH = 3.5;

    const measuredItems = receipt.items.map((item) => {
      const title = safeText(item.serviceName) || 'Servicio / Espacio';
      const desc = safeText(item.description);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.7);
      const titleLines = doc.splitTextToSize(title, colItemW - itemPadX * 2) as string[];

      let descLines: string[] = [];
      let descBlockH = 0;
      if (desc) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.0);
        descLines = doc.splitTextToSize(desc, colItemW - itemPadX * 2 - 2) as string[];
        descBlockH = descLines.length * descLineH + 2.2;
      }

      const contentH =
        itemPadTop +
        titleLines.length * titleLineH +
        (descLines.length > 0 ? 1.2 + descBlockH : 0) +
        itemPadBottom;

      const qtyDisplay = item.unitLabel?.trim()
        ? `${formatQtyCell(item.quantity)}\n${item.unitLabel.trim()}`
        : formatQtyCell(item.quantity);

      return {
        titleLines,
        descLines,
        descBlockH,
        qtyDisplay,
        minRowHeight: Math.max(9.5, contentH),
      };
    });

    const isCompactSingleTable = receipt.items.length <= 5;
    const targetTableBodyH = isCompactSingleTable ? 76 : 0;
    const rawItemsSumH = measuredItems.reduce((acc, m) => acc + m.minRowHeight, 0);
    const fillerRowH = isCompactSingleTable && rawItemsSumH < targetTableBodyH
      ? targetTableBodyH - rawItemsSumH
      : 0;

    const bodyRows: Array<Array<{ content: string; styles?: Record<string, unknown> }>> =
      receipt.items.map((item, idx) => [
        {
          content: measuredItems[idx].qtyDisplay,
          styles: { halign: 'center', valign: 'top', minCellHeight: measuredItems[idx].minRowHeight },
        },
        {
          content: '',
          styles: {
            halign: 'left',
            valign: 'top',
            fillColor: template.colors.lightBlue,
            minCellHeight: measuredItems[idx].minRowHeight,
          },
        },
        {
          content: formatQuoteNumberCell(item.unitPrice),
          styles: { halign: 'center', valign: 'top', minCellHeight: measuredItems[idx].minRowHeight },
        },
        {
          content: formatQuoteNumberCell(item.subtotal),
          styles: {
            halign: 'center',
            valign: 'top',
            fontStyle: 'bold',
            fillColor: template.colors.lightBlue,
            minCellHeight: measuredItems[idx].minRowHeight,
          },
        },
      ]);

    // Add clean spacer row ONLY when compact so the receipt retains the generous vertical body of the real PDF
    if (fillerRowH > 0) {
      bodyRows.push([
        { content: '', styles: { minCellHeight: fillerRowH, fillColor: template.colors.white } },
        { content: '', styles: { minCellHeight: fillerRowH, fillColor: template.colors.lightBlue } },
        { content: '', styles: { minCellHeight: fillerRowH, fillColor: template.colors.white } },
        { content: '', styles: { minCellHeight: fillerRowH, fillColor: template.colors.lightBlue } },
      ]);
    }

    autoTable(doc, {
      startY: y,
      margin: { left, right, top: template.margins.top + 2, bottom },
      tableWidth: contentWidth,
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
      theme: 'plain',
      head: [
        [
          { content: template.labels.qtyColumn, styles: { halign: 'center' } },
          { content: template.labels.itemColumn, styles: { halign: 'center' } },
          { content: pUnitHeader, styles: { halign: 'center' } },
          { content: pTotalHeader, styles: { halign: 'center' } },
        ],
      ],
      body: bodyRows,
      styles: {
        font: 'helvetica',
        fontSize: 8.6,
        textColor: template.colors.textDark,
        cellPadding: { top: 2.3, right: 2.4, bottom: 2.3, left: 2.4 },
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: template.colors.white,
        textColor: template.colors.textDark,
        fontStyle: 'bold',
        fontSize: 8.4,
        lineColor: template.colors.borderDark,
        lineWidth: 0.35,
      },
      columnStyles: {
        0: { cellWidth: colQtyW },
        1: { cellWidth: colItemW },
        2: { cellWidth: colUnitW },
        3: { cellWidth: colTotalW },
      },
      didDrawCell: (data) => {
        // Horizontal separator between actual item rows (skip filler row)
        if (data.section === 'body' && data.row.index < receipt.items.length && data.row.index > 0) {
          doc.setDrawColor(195, 205, 218);
          doc.setLineWidth(0.2);
          doc.line(data.cell.x, data.cell.y, data.cell.x + data.cell.width, data.cell.y);
        }

        // Single-pass text rendering inside ARTÍCULO column
        if (data.section === 'body' && data.column.index === 1 && data.row.index < receipt.items.length) {
          const m = measuredItems[data.row.index];
          if (!m) return;

          const startX = data.cell.x + itemPadX;
          let cursorY = data.cell.y + itemPadTop + 2.9;

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.7);
          doc.setTextColor(...template.colors.textDark);
          m.titleLines.forEach((line) => {
            doc.text(line, startX, cursorY);
            cursorY += titleLineH;
          });

          if (m.descLines.length > 0) {
            cursorY += 1.2;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.0);
            doc.setTextColor(55, 65, 81);
            m.descLines.forEach((line) => {
              doc.text(line, startX + 1.0, cursorY);
              cursorY += descLineH;
            });
          }
        }
      },
      didDrawPage: (data) => {
        // Crisp outer frame around table segment on each page
        const topY = data.table.head[0]?.cells[0]?.y ?? data.settings.startY ?? y;
        const bottomY = data.cursor?.y ?? topY;
        if (bottomY > topY) {
          doc.setDrawColor(...template.colors.borderDark);
          doc.setLineWidth(0.45);
          doc.rect(left, topY, contentWidth, bottomY - topY, 'S');
        }
      },
    });

    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 60) + 5.5;

    // 7. BOTTOM SPLIT BLOCK: Pink Accent + Editable NOTA | SUB TOTAL / DESCUENTO (opt) / Impuesto (opt) / TOTAL
    interface SummaryRowSpec {
      label: string;
      value: string;
      fillColor: [number, number, number];
      boldLabel?: boolean;
      boldValue?: boolean;
      minHeight: number;
    }

    const summaryRows: SummaryRowSpec[] = [
      {
        label: template.labels.subtotalLabel,
        value: formatQuoteNumberCell(receipt.subtotal),
        fillColor: template.colors.lightPink,
        boldLabel: true,
        boldValue: true,
        minHeight: 7.5,
      },
    ];

    if (receipt.discountAmount > 0) {
      const discLabel =
        receipt.discountType === 'percentage'
          ? `${receipt.discountValue}% ${template.labels.discountLabel}`
          : template.labels.discountLabel;
      summaryRows.push({
        label: discLabel,
        value: `- ${formatQuoteNumberCell(receipt.discountAmount)}`,
        fillColor: template.colors.white,
        boldLabel: false,
        boldValue: false,
        minHeight: 8.5,
      });
    }

    if (receipt.taxEnabled) {
      const taxName = safeText(receipt.taxLabel) || 'Impuesto';
      summaryRows.push({
        label: `${taxName}\n(${receipt.taxRate}%)`,
        value: formatQuoteNumberCell(receipt.taxAmount),
        fillColor: template.colors.lightBlue,
        boldLabel: false,
        boldValue: true,
        minHeight: 11,
      });
    } else if (receipt.discountAmount <= 0) {
      // Subtle clean spacer row in original light blue so there's zero misleading "16% DESCUENTO" text!
      summaryRows.push({
        label: 'No incluye IVA',
        value: '—',
        fillColor: template.colors.lightBlue,
        boldLabel: false,
        boldValue: false,
        minHeight: 10.5,
      });
    }

    summaryRows.push({
      label: template.labels.totalLabel,
      value: formatQuoteNumberCell(receipt.total),
      fillColor: template.colors.white,
      boldLabel: true,
      boldValue: true,
      minHeight: 8,
    });

    const totalSumH = summaryRows.reduce((acc, r) => acc + r.minHeight, 0);
    const noteText = safeText(receipt.note);
    const pinkRibbonW = 24;
    const noteInnerW = leftNoteW - pinkRibbonW - 8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    const noteLines = noteText ? (doc.splitTextToSize(noteText, noteInnerW) as string[]) : [];
    const noteContentH = noteLines.length > 0 ? noteLines.length * 3.8 + 8 : 0;
    const boxH = Math.max(totalSumH, noteContentH, 24);

    if (y + boxH > maxBodyY) {
      doc.addPage();
      y = template.margins.top + 4;
    }

    const remainingH = maxBodyY - y;
    if (boxH <= remainingH) {
      drawReceiptBottomBlock(
        doc,
        y,
        left,
        leftNoteW,
        pinkRibbonW,
        colUnitW,
        colTotalW,
        boxH,
        noteLines,
        summaryRows,
        template
      );
    } else {
      // Extremely long note: render totals intact first, then appendix page for full note text
      drawReceiptBottomBlock(
        doc,
        y,
        left,
        leftNoteW,
        pinkRibbonW,
        colUnitW,
        colTotalW,
        totalSumH,
        ['La nota extensa continúa en la página siguiente.'],
        summaryRows,
        template
      );
      doc.addPage();
      let ay = template.margins.top + 4;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...template.colors.primaryNavy);
      doc.text('NOTA / OBSERVACIONES DEL RECIBO (Continuación)', left, ay);
      ay += 6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.4);
      doc.setTextColor(...template.colors.textDark);
      const fullWrapped = doc.splitTextToSize(noteText, contentWidth - 4) as string[];
      fullWrapped.forEach((line) => {
        if (ay + 4.5 > maxBodyY) {
          doc.addPage();
          ay = template.margins.top + 4;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.4);
          doc.setTextColor(...template.colors.textDark);
        }
        doc.text(line, left + 1, ay);
        ay += 4.1;
      });
    }

    // Subtle reference line below box when receipt cites an original quote (informative only)
    if (safeText(receipt.sourceQuoteNumber)) {
      const refY = y + Math.min(boxH, remainingH) + 4.2;
      if (refY <= pageHeight - 25) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...template.colors.textMuted);
        doc.text(`Referencia de cotización: ${safeText(receipt.sourceQuoteNumber)}`, left, refY);
      }
    }

    // 8. DRAW FOOTER ON EVERY PAGE
    const totalPages = doc.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      drawReceiptFooter(doc, template, p, totalPages);
    }

    // Keep unused variable warning away if rightSumW referenced by specs
    void rightSumW;

    return doc;
  },
};

function drawReceiptBottomBlock(
  doc: jsPDF,
  startY: number,
  left: number,
  leftNoteW: number,
  pinkRibbonW: number,
  colUnitW: number,
  colTotalW: number,
  boxH: number,
  noteLines: string[],
  summaryRows: Array<{
    label: string;
    value: string;
    fillColor: [number, number, number];
    boldLabel?: boolean;
    boldValue?: boolean;
    minHeight: number;
  }>,
  template: ReceiptPdfTemplateSpec
): void {
  const rightX = left + leftNoteW;
  const totalSumH = summaryRows.reduce((acc, r) => acc + r.minHeight, 0);
  const extraH = Math.max(0, boxH - totalSumH);

  // Left pink ribbon accent matching the real Recibo PDF
  doc.setFillColor(...template.colors.lightPink);
  doc.rect(left, startY, pinkRibbonW, boxH, 'F');

  // Left white note body
  doc.setFillColor(...template.colors.white);
  doc.rect(left + pinkRibbonW, startY, leftNoteW - pinkRibbonW, boxH, 'F');

  // Small vertical hairline inside note area like the reference Recibo
  doc.setDrawColor(...template.colors.borderDark);
  doc.setLineWidth(0.25);
  doc.line(left + pinkRibbonW + 3, startY + boxH - 7, left + pinkRibbonW + 3, startY + boxH - 1);

  if (noteLines.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.1);
    doc.setTextColor(...template.colors.textDark);
    const textBlockH = noteLines.length * 3.8;
    const textStartY = startY + Math.max(6, (boxH - textBlockH) / 2 + 2.8);
    const noteCenterX = left + pinkRibbonW + (leftNoteW - pinkRibbonW) / 2;
    doc.text(noteLines, noteCenterX, textStartY, { align: 'center', lineHeightFactor: 1.25 });
  }

  // Right summary rows
  let sy = startY;
  summaryRows.forEach((row, idx) => {
    const h = row.minHeight + (idx === summaryRows.length - 2 ? extraH : 0);
    doc.setFillColor(...row.fillColor);
    doc.rect(rightX, sy, colUnitW, h, 'F');
    doc.rect(rightX + colUnitW, sy, colTotalW, h, 'F');

    const labelLines = row.label.split('\n');
    doc.setFont('helvetica', row.boldLabel ? 'bold' : 'normal');
    doc.setFontSize(row.label === template.labels.totalLabel ? 8.6 : 7.8);
    doc.setTextColor(...template.colors.textDark);

    const lblTotalH = labelLines.length * 3.1;
    const lblY = sy + (h - lblTotalH) / 2 + 2.5;
    doc.text(labelLines, rightX + colUnitW / 2, lblY, { align: 'center', lineHeightFactor: 1.15 });

    doc.setFont('helvetica', row.boldValue ? 'bold' : 'normal');
    doc.setFontSize(row.label === template.labels.totalLabel ? 8.8 : 8.3);
    doc.text(row.value, rightX + colUnitW + colTotalW / 2, sy + h / 2 + 1.2, { align: 'center' });

    sy += h;
  });

  // Outer crisp border around entire bottom block
  doc.setDrawColor(...template.colors.borderDark);
  doc.setLineWidth(0.45);
  doc.rect(left, startY, leftNoteW + colUnitW + colTotalW, boxH, 'S');
}

export async function downloadReceiptPdf(
  receipt: ReceiptDocument,
  template: ReceiptPdfTemplateSpec = ZONA_ORIGINAL_RECEIPT_PDF_TEMPLATE,
  renderer: ReceiptPdfRenderer = defaultReceiptPdfRenderer,
  options?: ReceiptPdfRenderOptions
): Promise<void> {
  const doc = await renderer.buildDocument(receipt, template, options);
  const safeClient = safeText(receipt.client.name)
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  const fileName = `Recibo_${receipt.receiptNumber}${safeClient ? `_${safeClient}` : ''}.pdf`;
  doc.save(fileName);
}
