import { QUOTES_MODULE_CONFIG } from '../../config/quotesConfig';

export interface ReceiptPdfTemplateSpec {
  templateId: string;
  isProvisional: boolean;
  documentTitle: string;
  pageFormat: 'a4';
  colors: {
    lightBlue: [number, number, number];
    lightPink: [number, number, number];
    primaryNavy: [number, number, number];
    accentOrange: [number, number, number];
    borderDark: [number, number, number];
    textDark: [number, number, number];
    textMuted: [number, number, number];
    white: [number, number, number];
  };
  margins: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  companyInfo: {
    legalName: string;
    footerName: string;
    taxId: string;
    address: string;
    phones: string[];
    email: string;
    logoPath: string;
  };
  labels: {
    clientLabel: string;
    addressLabel: string;
    taxIdLabel: string;
    receiptNumberTitle: string;
    dateTitle: string;
    observationsHeader: string;
    paymentModeTitle: string;
    reservationTitle: string;
    qtyColumn: string;
    itemColumn: string;
    subtotalLabel: string;
    discountLabel: string;
    totalLabel: string;
  };
}

/**
 * Plantilla independiente fiel al formato REAL de RECIBO en PDF de Zona Coworking C.A.
 * Referencia visual: Recibo Zona Coworking salon san juan Empresa tigo 201126.pdf
 * Diferencias clave respecto a Cotización:
 * - Título "RECIBO"
 * - Bloque rosa de cliente: CLIENTE / Dirección / RIF (en lugar de Atención)
 * - Bloque de condiciones simplificado: OBSERVACIONES + 2 columnas (CRÉDITO/CONTADO | RESERVA)
 * - Cuerpo amplio con acento azul claro en conceptos
 * - Bloque inferior con banda rosa lateral izquierda + NOTA editable + SUB TOTAL / DESCUENTO (opcional) / Impuesto (opcional) / TOTAL
 */
export const ZONA_ORIGINAL_RECEIPT_PDF_TEMPLATE: ReceiptPdfTemplateSpec = {
  templateId: 'zona-original-receipt-v1',
  isProvisional: true,
  documentTitle: 'RECIBO',
  pageFormat: 'a4',
  colors: {
    lightBlue: [220, 230, 241],    // #DCE6F1
    lightPink: [242, 220, 219],    // #F2DCDB
    primaryNavy: [24, 40, 101],    // #182865
    accentOrange: [255, 147, 5],   // #FF9305
    borderDark: [35, 35, 35],
    textDark: [17, 24, 39],
    textMuted: [75, 85, 99],
    white: [255, 255, 255],
  },
  margins: {
    top: 14,
    bottom: 30,
    left: 18,
    right: 18,
  },
  companyInfo: {
    legalName: QUOTES_MODULE_CONFIG.companyInfo.legalName,
    footerName: QUOTES_MODULE_CONFIG.companyInfo.footerName,
    taxId: QUOTES_MODULE_CONFIG.companyInfo.taxId,
    address: QUOTES_MODULE_CONFIG.companyInfo.address,
    phones: [...QUOTES_MODULE_CONFIG.companyInfo.phones],
    email: QUOTES_MODULE_CONFIG.companyInfo.email,
    logoPath: QUOTES_MODULE_CONFIG.companyInfo.logoPath,
  },
  labels: {
    clientLabel: 'CLIENTE:',
    addressLabel: 'Dirección:',
    taxIdLabel: 'RIF:',
    receiptNumberTitle: 'NÚMERO RECIBO',
    dateTitle: 'FECHA',
    observationsHeader: 'OBSERVACIONES:',
    paymentModeTitle: 'CRÉDITO/CONTADO',
    reservationTitle: 'RESERVA',
    qtyColumn: 'CANTIDAD',
    itemColumn: 'ARTÍCULO',
    subtotalLabel: 'SUB TOTAL',
    discountLabel: 'DESCUENTO',
    totalLabel: 'TOTAL',
  },
};
