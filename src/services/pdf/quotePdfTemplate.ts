import { QUOTES_MODULE_CONFIG } from '../../config/quotesConfig';

export interface QuotePdfTemplateSpec {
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
    attentionLabel: string;
    taxIdLabel: string;
    quoteNumberTitle: string;
    dateTitle: string;
    observationsHeader: string;
    validityTitle: string;
    paymentModeTitle: string;
    reservationTitle: string;
    preReservationTitle: string;
    qtyColumn: string;
    itemColumn: string;
    conditionsBanner: string;
    subtotalLabel: string;
    discountLabel: string;
    totalLabel: string;
  };
}

/**
 * Plantilla fiel al formato REAL de cotización en PDF de Zona Coworking C.A.
 * Referencia visual: A4 vertical, logo oficial arriba a la derecha, bloques en azul claro y rosa claro,
 * tabla de conceptos con columnas CANTIDAD / ARTÍCULO / P/UNIT / P/TOTAL y pie de página centralizado.
 *
 * Totalmente separada de la interfaz React para permitir ajustes futuros desde un único punto.
 */
export const ZONA_ORIGINAL_PDF_TEMPLATE: QuotePdfTemplateSpec = {
  templateId: 'zona-original-reference-v1',
  isProvisional: true,
  documentTitle: 'COTIZACIÓN',
  pageFormat: 'a4',
  colors: {
    lightBlue: [220, 230, 241],    // #DCE6F1 (encabezados azules y fila impuesto del documento original)
    lightPink: [242, 220, 219],    // #F2DCDB (bloques rosa claro: cliente, conceptos, subtotal)
    primaryNavy: [24, 40, 101],    // #182865 (corporativo)
    accentOrange: [255, 147, 5],   // #FF9305 (corporativo)
    borderDark: [35, 35, 35],      // Bordes de tabla nítidos y definidos
    textDark: [17, 24, 39],        // #111827
    textMuted: [75, 85, 99],       // #4B5563
    white: [255, 255, 255],
  },
  margins: {
    top: 14,
    bottom: 30, // Espacio reservado para el pie de página empresarial en todas las páginas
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
    attentionLabel: 'Atención:',
    taxIdLabel: 'RIF/CÉDULA:',
    quoteNumberTitle: 'NÚMERO\nCOTIZACIÓN',
    dateTitle: 'FECHA',
    observationsHeader: 'OBSERVACIONES / COTIZACIÓN:',
    validityTitle: 'VALIDEZ\nCOTIZACIÓN',
    paymentModeTitle: 'CRÉDITO/CONTADO',
    reservationTitle: 'RESERVA:',
    preReservationTitle: 'PRE RESERVA.',
    qtyColumn: 'CANTIDAD',
    itemColumn: 'ARTÍCULO',
    conditionsBanner: 'Ciertas Condiciones Aplican',
    subtotalLabel: 'SUB TOTAL',
    discountLabel: 'DESCUENTO',
    totalLabel: 'TOTAL',
  },
};

/** Alias de compatibilidad hacia atrás con importaciones previas. */
export const PROVISIONAL_CORPORATE_TEMPLATE = ZONA_ORIGINAL_PDF_TEMPLATE;
