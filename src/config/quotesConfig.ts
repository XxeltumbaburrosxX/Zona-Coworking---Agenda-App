import { TECH_ADMIN_EMAIL } from '../types';
import { EditableTariffCatalogItem, QuoteCurrency } from '../types/quotes';

export type QuotesStorageMode = 'sandbox' | 'firestore';
export type DocumentNumberFormat = 'NN-MM-AAAA' | 'COT-AAAA-NNNN';
export type DocumentSequenceScope = 'independent' | 'shared';

/**
 * Control central del módulo de Documentos Administrativos (Cotizaciones y Recibos).
 * Sincronizado en Firestore compartido (/quotes y /receipts) únicamente para los
 * correos autorizados en Firebase Authentication y en firestore.rules.
 */
export const QUOTES_MODULE_CONFIG = {
  enabledForProduction: false,
  storageMode: 'firestore' as QuotesStorageMode,
  evaluatorEmails: [
    TECH_ADMIN_EMAIL.toLowerCase(),
  ],
  defaultCurrency: 'USD' as QuoteCurrency,
  supportedCurrencies: ['USD', 'VES', 'EUR'] as QuoteCurrency[],
  /**
   * Configuración provisional de numeración correlativa mensual (pendiente de aprobación final de Juan):
   * - Propuesta verbal de Juan: NN-MM-AAAA (ej: 01-12-2026, 02-12-2026, reiniciando en enero).
   * - Nota: Los PDFs históricos usan formatos distintos (Cotización: 08112026 / Recibo: 021126).
   * - `sequenceScope`: 'independent' (correlativo separado para cotizaciones y recibos) o 'shared'.
   */
  numbering: {
    format: 'NN-MM-AAAA' as DocumentNumberFormat,
    resetMonthly: true,
    sequenceScope: 'independent' as DocumentSequenceScope,
  },
  /**
   * Datos empresariales centralizados tomados de ambos PDFs originales de Zona Coworking C.A.
   * Actualizar aquí para reflejar cambios en ambas plantillas PDF sin editar su maquetación.
   */
  companyInfo: {
    legalName: 'ZONA COWORKING C.A.',
    footerName: 'Zona Coworking C.A.',
    taxId: 'J-501989036',
    address:
      'Prolongación Rivas con calle Cumana, Edificio María Gabriela, Local LC1, Maturín, Estado Monagas.',
    phones: ['04247660663', '0412 8322761'],
    email: 'Zonacoworkinmat@gmail.com',
    logoPath: '/logo-zona.png',
  },
  /**
   * Textos de referencia editables (NO obligatorios) extraídos de los documentos originales.
   * El usuario puede cargarlos opcionalmente, editarlos o borrarlos por completo.
   */
  referenceConditionsExamples: {
    validityText: '07 DÍAS',
    paymentMode: 'CONTADO',
    reservationText: '8 HORAS',
    noteBlock1:
      'NOTA: El alquiler incluye mobiliario, mantelería, servicio de té o café e hidratación. La adecuación del espacio se realizará de acuerdo a las necesidades del usuario. NO INCLUYE DECORACIÓN. No nos hacemos responsables por factores externos al local. Se reserva el derecho de admisión.',
    noteBlock2:
      'NOTA: La reserva debe ser realizada con antelación mínima de 3 semanas. En caso de cambio de fecha deberá informar con 2 semanas de antelación. Para hacer efectiva la reserva debe realizarse un depósito del 20 % del monto de la cotización. En caso de consumo de alimentos elaborados por Zona Coworking deben ser cancelados con 48 horas de antelación. El suministro de los mismos se realizará de acuerdo a instrucciones del cliente.',
    receiptNote:
      'NOTA: Precios sujetos a cambio, No incluye IVA. No nos hacemos responsables por factores externos.',
  },
  defaultTaxRate: 16,
  defaultTaxLabel: 'Impuesto',
  /**
   * Catálogo de tarifas editable reservado para configuración futura aprobada.
   * Permanece vacío para no inventar ni asumir precios oficiales.
   */
  preparedPriceCatalog: [] as EditableTariffCatalogItem[],
};

export function isQuotesModuleVisible(userEmail?: string | null): boolean {
  if (QUOTES_MODULE_CONFIG.enabledForProduction) return true;
  if (!userEmail) return false;
  const normalized = userEmail.trim().toLowerCase();
  return QUOTES_MODULE_CONFIG.evaluatorEmails.includes(normalized);
}

export function getQuotesStorageMode(): QuotesStorageMode {
  return QUOTES_MODULE_CONFIG.storageMode;
}
