import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  DollarSign,
  Download,
  Eye,
  FileEdit,
  Plus,
  Receipt,
  Save,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import Swal from 'sweetalert2';
import { QUOTES_MODULE_CONFIG } from '../../config/quotesConfig';
import { ROOMS } from '../../types';
import {
  QuoteCurrency,
  QuoteDiscountType,
  QuoteLineItem,
  ReceiptDocument,
  ReceiptDraftInput,
} from '../../types/quotes';
import {
  calculateQuoteTotals,
  computeLineItemSubtotal,
  formatQuoteMoney,
} from '../../utils/quoteCalculations';
import { downloadReceiptPdf } from '../../services/pdf/receiptPdfGenerator';
import { FormProgressSteps, GuidedStepItem } from '../documents/FormProgressSteps';
import { ReceiptDocumentPreview } from './ReceiptDocumentPreview';

interface Props {
  isOpen: boolean;
  editingDraft?: ReceiptDocument | null;
  initialDraft?: ReceiptDraftInput | null;
  defaultResponsibleName: string;
  onClose: () => void;
  onSave: (input: ReceiptDraftInput) => Promise<void>;
}

const UNIT_OPTIONS = ['', 'día(s)', 'hora(s)', 'unidad(es)'];

function makeItemId(): string {
  return `r_item_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyLineItem(): QuoteLineItem {
  return {
    id: makeItemId(),
    serviceName: '',
    description: '',
    quantity: 1,
    unitLabel: '',
    unitPrice: 0,
    subtotal: 0,
  };
}

export function ReceiptFormModal({
  isOpen,
  editingDraft,
  initialDraft,
  defaultResponsibleName,
  onClose,
  onSave,
}: Props) {
  const seed = editingDraft ?? initialDraft ?? null;
  const todayStr = new Date().toISOString().split('T')[0];
  const [activeTab, setActiveTab] = useState<'form' | 'preview'>('form');

  // 1. Cliente (campos exactos del Recibo: CLIENTE / Dirección / RIF)
  const [clientName, setClientName] = useState(seed?.client.name || '');
  const [clientAddress, setClientAddress] = useState(seed?.client.address || '');
  const [clientTaxId, setClientTaxId] = useState(seed?.client.taxId || '');
  const [clientPhone, setClientPhone] = useState(seed?.client.phone || '');
  const [clientEmail, setClientEmail] = useState(seed?.client.email || '');

  // 2. Información del recibo
  const [issueDate, setIssueDate] = useState(seed?.issueDate || todayStr);
  const [responsibleName, setResponsibleName] = useState(
    seed?.responsibleName || defaultResponsibleName || 'Staff Zona Coworking'
  );
  const [sourceQuoteId] = useState<string>(seed?.sourceQuoteId || '');
  const [sourceQuoteNumber, setSourceQuoteNumber] = useState(
    seed?.sourceQuoteNumber || ''
  );

  // 3. Observaciones y condiciones del recibo (2 columnas: CRÉDITO/CONTADO | RESERVA)
  const [observationsLabel, setObservationsLabel] = useState(
    seed?.commercialInfo?.observationsLabel || ''
  );
  const [paymentMode, setPaymentMode] = useState(seed?.commercialInfo?.paymentMode || '');
  const [reservationText, setReservationText] = useState(
    seed?.commercialInfo?.reservationText || ''
  );

  // 4. Conceptos / Salones (soporta múltiples salones + extras sin límite)
  const [items, setItems] = useState<QuoteLineItem[]>(() =>
    seed && seed.items.length > 0
      ? seed.items.map((item) => ({ ...item }))
      : [createEmptyLineItem()]
  );

  // 5. Nota inferior editable
  const [note, setNote] = useState(seed?.note ?? '');

  // 6. Moneda, descuento e impuesto opcionales (impuesto APAGADO por defecto)
  const [currency, setCurrency] = useState<QuoteCurrency>(
    seed?.currency || QUOTES_MODULE_CONFIG.defaultCurrency
  );
  const [discountType, setDiscountType] = useState<QuoteDiscountType>(
    seed?.discountType || 'percentage'
  );
  const [discountValueInput, setDiscountValueInput] = useState<string>(
    seed && seed.discountValue > 0 ? String(seed.discountValue) : ''
  );
  const [taxEnabled, setTaxEnabled] = useState<boolean>(seed?.taxEnabled ?? false);
  const [taxLabel, setTaxLabel] = useState<string>(
    seed?.taxLabel || QUOTES_MODULE_CONFIG.defaultTaxLabel
  );
  const [taxRateInput, setTaxRateInput] = useState<string>(
    seed && seed.taxRate > 0
      ? String(seed.taxRate)
      : String(QUOTES_MODULE_CONFIG.defaultTaxRate)
  );

  const [submitting, setSubmitting] = useState(false);
  const [downloadingPreview, setDownloadingPreview] = useState(false);

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const previewPanelRef = useRef<HTMLDivElement | null>(null);

  const totals = useMemo(() => {
    return calculateQuoteTotals({
      items,
      discountType,
      discountValue: Number(discountValueInput) || 0,
      taxEnabled,
      taxRate: Number(taxRateInput) || 0,
    });
  }, [items, discountType, discountValueInput, taxEnabled, taxRateInput]);

  const hasClient = clientName.trim().length > 0;
  const hasDocInfo = Boolean(issueDate);
  const hasValidItems = items.some((i) => i.serviceName.trim() !== '');
  const hasConditions = Boolean(
    observationsLabel.trim() || paymentMode.trim() || reservationText.trim() || note.trim()
  );
  const hasAmounts =
    hasValidItems && items.some((i) => i.serviceName.trim() !== '' && i.unitPrice >= 0) && totals.total > 0;

  const guidedSteps: GuidedStepItem[] = useMemo(
    () => [
      { id: 'cliente', label: 'Cliente', completed: hasClient },
      { id: 'documento', label: 'Recibo', completed: hasDocInfo },
      { id: 'salones', label: 'Salones', completed: hasValidItems },
      { id: 'condiciones', label: 'Condiciones', completed: hasConditions, optional: true },
      { id: 'importes', label: 'Importes', completed: hasAmounts },
      { id: 'vista', label: 'Vista PDF', completed: activeTab === 'preview', optional: true },
    ],
    [hasClient, hasDocInfo, hasValidItems, hasConditions, hasAmounts, activeTab]
  );

  const pendingSummary = useMemo(() => {
    const missing: string[] = [];
    if (!hasClient) missing.push('cliente');
    if (!hasDocInfo) missing.push('fecha');
    if (!hasValidItems) missing.push('salones o servicios');
    else if (!hasAmounts) missing.push('precios');
    return missing.length === 0
      ? 'Listo para revisar y emitir'
      : `Falta: ${missing.join(', ')}`;
  }, [hasClient, hasDocInfo, hasValidItems, hasAmounts]);

  const handleStepClick = (stepId: string) => {
    if (stepId === 'vista') {
      setActiveTab('preview');
      requestAnimationFrame(() => {
        previewPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return;
    }
    setActiveTab('form');
    requestAnimationFrame(() => {
      sectionRefs.current[stepId]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  if (!isOpen) return null;

  const addedRoomIds = new Set(items.map((i) => i.roomId).filter(Boolean));

  const handleToggleQuickRoom = (roomId: string) => {
    const room = ROOMS.find((r) => r.id === roomId);
    if (!room) return;

    const alreadyIdx = items.findIndex((i) => i.roomId === roomId);
    if (alreadyIdx >= 0 && items.length > 1) {
      setItems((prev) => prev.filter((_, idx) => idx !== alreadyIdx));
      return;
    }
    if (alreadyIdx >= 0) return;

    const newItem: QuoteLineItem = {
      id: makeItemId(),
      roomId: room.id,
      serviceName: `Alquiler ${room.name}`,
      description: `Capacidad hasta ${room.capacity} personas (${room.area} m²).`,
      quantity: 1,
      unitLabel: 'día(s)',
      unitPrice: 0,
      subtotal: 0,
    };

    setItems((prev) => {
      if (
        prev.length === 1 &&
        !prev[0].serviceName.trim() &&
        prev[0].unitPrice === 0 &&
        !prev[0].description.trim()
      ) {
        return [newItem];
      }
      return [...prev, newItem];
    });
  };

  const handleAddBlankConcept = () => {
    setItems((prev) => [...prev, createEmptyLineItem()]);
  };

  const handleRemoveConcept = (itemId: string) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((item) => item.id !== itemId)));
  };

  const handleUpdateConcept = (
    itemId: string,
    patch: Partial<Pick<QuoteLineItem, 'serviceName' | 'description' | 'quantity' | 'unitLabel' | 'unitPrice'>>
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const updated = { ...item, ...patch };
        updated.subtotal = computeLineItemSubtotal(updated.quantity, updated.unitPrice);
        return updated;
      })
    );
  };

  const previewReceiptDoc: ReceiptDocument = useMemo(() => {
    return {
      id: editingDraft?.id || 'preview',
      receiptNumber: editingDraft?.receiptNumber || 'BORRADOR',
      sequenceNumber: editingDraft?.sequenceNumber || 0,
      status: editingDraft?.status || 'Borrador',
      issueDate,
      responsibleName: responsibleName.trim() || defaultResponsibleName,
      responsibleUid: 'preview',
      client: {
        name: clientName,
        address: clientAddress || undefined,
        taxId: clientTaxId || undefined,
        phone: clientPhone,
        email: clientEmail || undefined,
      },
      commercialInfo: {
        observationsLabel: observationsLabel || undefined,
        paymentMode: paymentMode || undefined,
        reservationText: reservationText || undefined,
      },
      items: items.map((item) => ({
        ...item,
        subtotal: computeLineItemSubtotal(item.quantity, item.unitPrice),
      })),
      currency,
      discountType,
      discountValue: Number(discountValueInput) || 0,
      discountAmount: totals.discountAmount,
      taxEnabled,
      taxLabel: taxEnabled ? taxLabel.trim() || 'Impuesto' : undefined,
      taxRate: taxEnabled ? Number(taxRateInput) || 0 : 0,
      taxAmount: totals.taxAmount,
      subtotal: totals.subtotal,
      total: totals.total,
      note: note || undefined,
      sourceQuoteId: sourceQuoteId || undefined,
      sourceQuoteNumber: sourceQuoteNumber || undefined,
      snapshotVersion: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      createdBy: 'preview',
      statusHistory: [],
    };
  }, [
    editingDraft,
    issueDate,
    responsibleName,
    defaultResponsibleName,
    clientName,
    clientAddress,
    clientTaxId,
    clientPhone,
    clientEmail,
    observationsLabel,
    paymentMode,
    reservationText,
    items,
    currency,
    discountType,
    discountValueInput,
    taxEnabled,
    taxLabel,
    taxRateInput,
    totals,
    note,
    sourceQuoteId,
    sourceQuoteNumber,
  ]);

  const handleDownloadPreviewPdf = async () => {
    if (downloadingPreview) return;
    setDownloadingPreview(true);
    try {
      await downloadReceiptPdf(previewReceiptDoc);
    } finally {
      setDownloadingPreview(false);
    }
  };

  const validateAndSubmit = async (targetStatus: 'Borrador' | 'Emitido') => {
    if (submitting) return;

    if (!clientName.trim()) {
      setActiveTab('form');
      Swal.fire({
        title: 'Cliente requerido',
        text: 'Ingresa el nombre completo o razón social del cliente.',
        icon: 'warning',
        confirmButtonColor: '#182865',
      });
      return;
    }

    if (!issueDate) {
      setActiveTab('form');
      Swal.fire({
        title: 'Fecha requerida',
        text: 'Selecciona la fecha de emisión del recibo.',
        icon: 'warning',
        confirmButtonColor: '#182865',
      });
      return;
    }

    const validItems = items.filter((item) => item.serviceName.trim() !== '');
    if (validItems.length === 0) {
      setActiveTab('form');
      Swal.fire({
        title: 'Agrega al menos un concepto',
        text: 'Incluye al menos un salón o servicio con nombre válido.',
        icon: 'warning',
        confirmButtonColor: '#182865',
      });
      return;
    }

    for (const item of validItems) {
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        setActiveTab('form');
        Swal.fire({
          title: 'Cantidad inválida',
          text: `La cantidad para "${item.serviceName}" debe ser mayor a cero.`,
          icon: 'warning',
          confirmButtonColor: '#182865',
        });
        return;
      }
      if (!Number.isFinite(item.unitPrice) || item.unitPrice < 0) {
        setActiveTab('form');
        Swal.fire({
          title: 'Precio inválido',
          text: `El precio unitario para "${item.serviceName}" no puede ser negativo.`,
          icon: 'warning',
          confirmButtonColor: '#182865',
        });
        return;
      }
    }

    if (targetStatus === 'Emitido') {
      const confirmEmit = await Swal.fire({
        title: '¿Emitir recibo?',
        text: 'Al emitirlo quedará guardado como documento histórico y ya no podrá editarse directamente. Tampoco marcará ninguna reserva como pagada automáticamente.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Sí, emitir recibo',
        cancelButtonText: 'Seguir editando',
        confirmButtonColor: '#182865',
        cancelButtonColor: '#64748b',
      });
      if (!confirmEmit.isConfirmed) return;
    }

    const payload: ReceiptDraftInput = {
      id: editingDraft?.id,
      issueDate,
      responsibleName: responsibleName.trim() || defaultResponsibleName,
      status: targetStatus,
      client: {
        name: clientName.trim(),
        ...(seed?.client.attention?.trim()
          ? { attention: seed.client.attention.trim() }
          : {}),
        address: clientAddress.trim() || undefined,
        taxId: clientTaxId.trim() || undefined,
        phone: clientPhone.trim(),
        email: clientEmail.trim() || undefined,
      },
      commercialInfo:
        observationsLabel.trim() || paymentMode.trim() || reservationText.trim()
          ? {
              observationsLabel: observationsLabel.trim() || undefined,
              paymentMode: paymentMode.trim() || undefined,
              reservationText: reservationText.trim() || undefined,
            }
          : undefined,
      items: validItems.map((item) => ({
        ...item,
        subtotal: computeLineItemSubtotal(item.quantity, item.unitPrice),
      })),
      currency,
      discountType,
      discountValue: Number(discountValueInput) || 0,
      taxEnabled,
      taxLabel: taxEnabled ? taxLabel.trim() || 'Impuesto' : undefined,
      taxRate: taxEnabled ? Number(taxRateInput) || 0 : 0,
      note: note.trim() || undefined,
      sourceQuoteId: sourceQuoteId.trim() || undefined,
      sourceQuoteNumber: sourceQuoteNumber.trim() || undefined,
    };

    setSubmitting(true);
    try {
      await onSave(payload);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-0 sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white w-full max-w-[1440px] rounded-none sm:rounded-3xl shadow-2xl border-0 sm:border border-slate-200 overflow-hidden sm:my-auto h-[100dvh] sm:h-auto sm:max-h-[95vh] flex flex-col">
        {/* Top bar */}
        <div className="px-4 sm:px-7 py-3 sm:py-3.5 bg-[#182865] text-white flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/10 flex items-center justify-center text-[#FF9305] shrink-0">
              <Receipt size={19} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-lg font-bold truncate">
                {editingDraft ? `Editar borrador · Recibo ${editingDraft.receiptNumber}` : 'Nuevo recibo'}
              </h2>
              <p className="hidden sm:block text-xs text-blue-100/80 truncate">
                Formato oficial A4 vertical de Recibo · No afecta pagos ni reservas de la agenda
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Cerrar formulario"
          >
            <X size={18} />
          </button>
        </div>

        {/* Mobile / Tablet View Switcher */}
        <div className="xl:hidden px-3.5 py-2 bg-white border-b border-slate-200 grid grid-cols-2 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'form' ? 'bg-[#182865] text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <FileEdit size={14} />
            <span>Formulario</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('preview')}
            className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'preview' ? 'bg-[#182865] text-white' : 'bg-slate-100 text-slate-600'
            }`}
          >
            <Eye size={14} />
            <span>Ver documento</span>
          </button>
        </div>

        {/* Non-blocking Guided Progress Strip */}
        <FormProgressSteps
          steps={guidedSteps}
          onStepClick={handleStepClick}
          pendingSummary={pendingSummary}
        />

        {/* Main Workspace */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 xl:grid-cols-12 bg-slate-50/60">
          {/* LEFT: Form */}
          <div
            className={`xl:col-span-6 overflow-y-auto p-3.5 sm:p-6 pb-8 space-y-4 sm:space-y-5 xl:border-r border-slate-200 scroll-pb-24 ${
              activeTab === 'preview' ? 'hidden xl:block' : 'block'
            }`}
          >
            {/* Prefill Notice Banner when created from an existing quote */}
            {!editingDraft && initialDraft?.sourceQuoteNumber && (
              <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 flex items-start gap-2.5 text-xs text-[#182865]">
                <Receipt size={16} className="text-[#FF9305] shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong className="font-bold">
                    Datos recuperados de la cotización{' '}
                    <span className="font-mono">{initialDraft.sourceQuoteNumber}</span>
                  </strong>
                  <span className="block text-slate-600 mt-0.5">
                    Se copiaron cliente, salones, servicios, montos y descuento. Revisa los importes, completa la modalidad de pago y verifica si aplica impuesto antes de emitir. Este recibo tendrá su propio número correlativo y no modifica la cotización original.
                  </span>
                </div>
              </div>
            )}

            {/* 1. Datos del cliente */}
            <section
              ref={(el) => {
                sectionRefs.current.cliente = el;
              }}
              className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 space-y-3.5 scroll-mt-3"
            >
              <div className="pb-2 border-b border-slate-100 space-y-0.5">
                <div className="flex items-center gap-2 text-[#182865] font-bold text-sm">
                  <User size={16} className="text-[#FF9305]" />
                  <span>1. Datos del cliente</span>
                </div>
                <p className="text-[11px] text-slate-500 pl-6">
                  Identifica al cliente que recibe este comprobante.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-600 block">
                    CLIENTE (Nombre o razón social) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Ej. Corporación R3, C.A."
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#182865]/20"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-600 block">
                    DIRECCIÓN <span className="text-slate-400 font-normal">(aparece en el bloque rosa del recibo)</span>
                  </label>
                  <input
                    type="text"
                    value={clientAddress}
                    onChange={(e) => setClientAddress(e.target.value)}
                    placeholder="Ej. Turmero, Estado Aragua"
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#182865]/20"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    RIF / CÉDULA <span className="text-slate-400 font-normal">(Opcional)</span>
                  </label>
                  <input
                    type="text"
                    value={clientTaxId}
                    onChange={(e) => setClientTaxId(e.target.value)}
                    placeholder="Ej. J-501206708"
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    Teléfono <span className="text-slate-400 font-normal">(Opcional)</span>
                  </label>
                  <input
                    type="tel"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    placeholder="Ej. 0414-1234567"
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-600 block">
                    Correo electrónico <span className="text-slate-400 font-normal">(Opcional)</span>
                  </label>
                  <input
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="cliente@empresa.com"
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800"
                  />
                </div>
              </div>
            </section>

            {/* 2. Información del recibo */}
            <section
              ref={(el) => {
                sectionRefs.current.documento = el;
              }}
              className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 space-y-3.5 scroll-mt-3"
            >
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-[#182865] font-bold text-sm">
                    <Calendar size={16} className="text-[#FF9305]" />
                    <span>2. Información del recibo</span>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    Fecha, responsable y referencia opcional de cotización.
                  </p>
                </div>
                <span className="text-[11px] font-mono font-bold text-[#182865] bg-slate-100 px-2.5 py-1 rounded-lg shrink-0">
                  {editingDraft ? editingDraft.receiptNumber : 'Correlativo automático'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    FECHA <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    Responsable <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={responsibleName}
                    onChange={(e) => setResponsibleName(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    Ref. Cotización <span className="text-slate-400 font-normal">(Opcional)</span>
                  </label>
                  <input
                    type="text"
                    value={sourceQuoteNumber}
                    onChange={(e) => setSourceQuoteNumber(e.target.value)}
                    placeholder="Ej. 01-12-2026"
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm"
                  />
                </div>
              </div>
            </section>

            {/* 3. Salones y servicios (movido antes de condiciones del recibo) */}
            <section
              ref={(el) => {
                sectionRefs.current.salones = el;
              }}
              className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 space-y-4 scroll-mt-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-[#182865] font-bold text-sm">
                    <Building2 size={16} className="text-[#FF9305]" />
                    <span>3. Salones y servicios</span>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    Cada salón o servicio es un renglón independiente. No mezcles salones con días u horas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddBlankConcept}
                  className="h-9 px-3 bg-[#182865] hover:bg-[#1f3382] text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>Agregar salón o servicio</span>
                </button>
              </div>

              {/* Multi-room quick chips */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-500">
                  Selección rápida de salones (toca uno o varios para agregarlos con su propio precio):
                </p>
                <div className="flex flex-wrap gap-2 sm:gap-1.5">
                  {ROOMS.map((room) => {
                    const selected = addedRoomIds.has(room.id);
                    return (
                      <button
                        key={room.id}
                        type="button"
                        onClick={() => handleToggleQuickRoom(room.id)}
                        className={`px-3 sm:px-2.5 min-h-[38px] sm:min-h-0 sm:py-1.5 rounded-xl sm:rounded-lg text-xs sm:text-[11px] font-bold border transition-colors flex items-center gap-1 cursor-pointer ${
                          selected
                            ? 'bg-[#182865] text-white border-[#182865]'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#182865]/40'
                        }`}
                      >
                        {selected && <Check size={12} />}
                        <span>{room.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Items List */}
              <div className="space-y-3">
                {items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-200/70">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-bold text-[#182865] uppercase tracking-wide">
                            Renglón #{idx + 1}
                          </span>
                          {item.roomId ? (
                            <span className="text-[10px] font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-md">
                              Salón
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
                              Servicio adicional
                            </span>
                          )}
                        </div>
                        {item.serviceName.trim() && (
                          <p className="text-xs font-semibold text-slate-700 truncate">
                            {item.serviceName} · {item.quantity} {item.unitLabel || 'unid.'} × {formatQuoteMoney(item.unitPrice, currency)} ={' '}
                            <span className="font-bold text-[#182865]">
                              {formatQuoteMoney(item.subtotal, currency)}
                            </span>
                          </p>
                        )}
                      </div>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveConcept(item.id)}
                          className="text-red-600 hover:bg-red-50 px-2 py-1 rounded-lg flex items-center gap-1 text-[11px] font-bold cursor-pointer shrink-0"
                          title="Eliminar"
                          aria-label="Eliminar"
                        >
                          <Trash2 size={13} />
                          <span className="hidden sm:inline">Eliminar</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-12 gap-2.5 sm:gap-2">
                      <div className="col-span-6 sm:col-span-2 space-y-1">
                        <label className="text-[11px] sm:text-[10px] font-bold text-slate-500 block">CANT.</label>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={item.quantity}
                          onChange={(e) =>
                            handleUpdateConcept(item.id, { quantity: Number(e.target.value) || 0 })
                          }
                          className="w-full px-2.5 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-bold text-center tabular-nums"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-2 space-y-1">
                        <label className="text-[11px] sm:text-[10px] font-bold text-slate-500 block">UNIDAD</label>
                        <select
                          value={item.unitLabel || ''}
                          onChange={(e) =>
                            handleUpdateConcept(item.id, { unitLabel: e.target.value })
                          }
                          className="w-full px-2 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-[11px] font-medium"
                        >
                          {UNIT_OPTIONS.map((u) => (
                            <option key={u || 'none'} value={u}>
                              {u || '—'}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-6 sm:col-span-4 space-y-1">
                        <label className="text-[11px] sm:text-[10px] font-bold text-slate-500 block">P/UNIT ({currency})</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) =>
                            handleUpdateConcept(item.id, { unitPrice: Number(e.target.value) || 0 })
                          }
                          className="w-full px-2.5 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-semibold text-right tabular-nums"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-4 space-y-1">
                        <label className="text-[11px] sm:text-[10px] font-bold text-slate-500 block">SUBTOTAL</label>
                        <div className="min-h-[42px] sm:min-h-0 sm:h-9 px-3 bg-slate-200/70 rounded-lg flex items-center justify-end text-sm sm:text-xs font-extrabold text-[#182865] tabular-nums">
                          {formatQuoteMoney(item.subtotal, currency)}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <input
                        type="text"
                        value={item.serviceName}
                        onChange={(e) =>
                          handleUpdateConcept(item.id, { serviceName: e.target.value })
                        }
                        placeholder="Ej. Alquiler Salón Río San Juan 4 Horas"
                        className="w-full px-3 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-semibold"
                      />
                      <textarea
                        rows={2}
                        value={item.description}
                        onChange={(e) =>
                          handleUpdateConcept(item.id, { description: e.target.value })
                        }
                        placeholder="Detalle adicional (capacidad, montaje, fechas, refrigerios, equipos...)"
                        className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 rounded-lg text-base sm:text-xs resize-y"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Indica en <strong>CANT.</strong> los días, horas o unidades y en <strong>P/UNIT</strong> el precio por unidad. Los precios se ingresan manualmente mientras se define la lista oficial de tarifas.
              </p>
            </section>

            {/* 4. Condiciones del recibo (CRÉDITO/CONTADO | RESERVA) */}
            <section
              ref={(el) => {
                sectionRefs.current.condiciones = el;
              }}
              className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 space-y-3.5 scroll-mt-3"
            >
              <div className="pb-2 border-b border-slate-100 space-y-0.5">
                <div className="flex items-center gap-2 text-[#182865] font-bold text-sm">
                  <Receipt size={16} className="text-[#FF9305]" />
                  <span>4. Condiciones del recibo</span>
                </div>
                <p className="text-[11px] text-slate-500 pl-6">
                  Completa las condiciones correspondientes según el acuerdo con el cliente.
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600 block">
                  OBSERVACIONES <span className="text-slate-400 font-normal">(encabezado breve opcional)</span>
                </label>
                <input
                  type="text"
                  value={observationsLabel}
                  onChange={(e) => setObservationsLabel(e.target.value)}
                  placeholder="Ej. Alquiler de salones noviembre 2026"
                  className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">CRÉDITO / CONTADO</label>
                  <input
                    type="text"
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value)}
                    placeholder="Ej. CONTADO"
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">RESERVA</label>
                  <input
                    type="text"
                    value={reservationText}
                    onChange={(e) => setReservationText(e.target.value)}
                    placeholder="Ej. 4 HORAS / 2 DÍAS"
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm"
                  />
                </div>
              </div>
            </section>

            {/* 5. Nota del recibo */}
            <section className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="space-y-0.5">
                  <span className="text-sm font-bold text-[#182865] block">5. Nota del recibo</span>
                  <p className="text-[11px] text-slate-500">
                    Texto breve que aparecerá al pie del documento PDF.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNote(QUOTES_MODULE_CONFIG.referenceConditionsExamples.receiptNote)}
                  className="text-[11px] font-bold text-[#182865] bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles size={12} className="text-[#FF9305]" />
                  <span>Cargar nota de referencia</span>
                </button>
              </div>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej. NOTA: Precios sujetos a cambio, No incluye IVA. No nos hacemos responsables por factores externos."
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 resize-y"
              />
            </section>

            {/* 6. Resumen de importes */}
            <section
              ref={(el) => {
                sectionRefs.current.importes = el;
              }}
              className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 space-y-4 scroll-mt-3"
            >
              <div className="pb-2 border-b border-slate-100 space-y-0.5">
                <div className="flex items-center gap-2 text-[#182865] font-bold text-sm">
                  <DollarSign size={16} className="text-[#FF9305]" />
                  <span>6. Resumen de importes</span>
                </div>
                <p className="text-[11px] text-slate-500 pl-6">
                  Moneda, descuento, impuesto opcional y total final calculado automáticamente.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">Moneda</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as QuoteCurrency)}
                    className="w-full px-3 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-semibold"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="VES">VES (Bs.)</option>
                    <option value="EUR">EUR (€)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">Descuento opcional</label>
                  <div className="flex gap-2">
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as QuoteDiscountType)}
                      className="w-24 px-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs font-semibold"
                    >
                      <option value="percentage">%</option>
                      <option value="fixed">Monto</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={discountValueInput}
                      onChange={(e) => setDiscountValueInput(e.target.value)}
                      placeholder="0.00"
                      className="flex-1 min-w-0 px-3 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-semibold tabular-nums"
                    />
                  </div>
                  <span className="text-[11px] text-slate-500 block">
                    Introduce el descuento que corresponda aplicar a esta operación.
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={taxEnabled}
                    onChange={(e) => setTaxEnabled(e.target.checked)}
                    className="mt-0.5 w-5 h-5 sm:w-4 sm:h-4 accent-[#182865] shrink-0"
                  />
                  <div>
                    <span className="text-xs font-bold text-[#182865] block">
                      Aplicar impuesto en este recibo (opcional)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Verifica el porcentaje antes de generar el documento. Desactivado por defecto.
                    </span>
                  </div>
                </label>

                {taxEnabled && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">Etiqueta</label>
                      <input
                        type="text"
                        value={taxLabel}
                        onChange={(e) => setTaxLabel(e.target.value)}
                        placeholder="Impuesto / IVA"
                        className="w-full px-3 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-slate-600 block">Porcentaje (%)</label>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        step="0.01"
                        value={taxRateInput}
                        onChange={(e) => setTaxRateInput(e.target.value)}
                        className="w-full px-3 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-semibold tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-[#182865] text-white p-4 space-y-2 text-sm shadow-sm">
                <div className="flex justify-between text-blue-100/90 text-xs">
                  <span>Subtotal</span>
                  <span className="font-bold text-white tabular-nums">{formatQuoteMoney(totals.subtotal, currency)}</span>
                </div>
                <div className="flex justify-between text-blue-100/90 text-xs">
                  <span>Descuento</span>
                  <span className={`font-bold tabular-nums ${totals.discountAmount > 0 ? 'text-amber-300' : 'text-blue-200/80'}`}>
                    {totals.discountAmount > 0 ? `- ${formatQuoteMoney(totals.discountAmount, currency)}` : formatQuoteMoney(0, currency)}
                  </span>
                </div>
                <div className="flex justify-between text-blue-100/90 text-xs">
                  <span>{taxEnabled ? `${taxLabel || 'Impuesto'} (${taxRateInput}%)` : 'Impuesto'}</span>
                  <span className="font-bold text-white tabular-nums">
                    {taxEnabled ? formatQuoteMoney(totals.taxAmount, currency) : 'No incluido'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-white/20">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    TOTAL FINAL ({currency})
                  </span>
                  <span className="text-xl font-extrabold tabular-nums">
                    {formatQuoteMoney(totals.total, currency)}
                  </span>
                </div>
              </div>
            </section>
          </div>

          {/* RIGHT: Live A4 Preview */}
          <div
            ref={previewPanelRef}
            className={`xl:col-span-6 overflow-y-auto p-3 sm:p-5 bg-slate-100/80 ${
              activeTab === 'form' ? 'hidden xl:block' : 'block'
            }`}
          >
            <div className="hidden xl:flex items-center justify-between gap-2 mb-3">
              <div>
                <p className="text-xs font-bold text-[#182865]">Vista previa en vivo (Recibo A4)</p>
                <p className="text-[11px] text-slate-500">
                  Basada en el recibo original de Zona Coworking C.A.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadPreviewPdf}
                disabled={downloadingPreview}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#182865] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Download size={13} />
                <span>{downloadingPreview ? 'Generando...' : 'Probar PDF'}</span>
              </button>
            </div>

            <ReceiptDocumentPreview
              onDownloadPdf={handleDownloadPreviewPdf}
              downloadingPdf={downloadingPreview}
              data={{
                receiptNumber: editingDraft?.receiptNumber || 'BORRADOR',
                issueDate,
                client: {
                  name: clientName,
                  address: clientAddress,
                  taxId: clientTaxId,
                  phone: clientPhone,
                  email: clientEmail,
                },
                commercialInfo: {
                  observationsLabel,
                  paymentMode,
                  reservationText,
                },
                items,
                currency,
                subtotal: totals.subtotal,
                discountType,
                discountValue: Number(discountValueInput) || 0,
                discountAmount: totals.discountAmount,
                taxEnabled,
                taxLabel,
                taxRate: Number(taxRateInput) || 0,
                taxAmount: totals.taxAmount,
                total: totals.total,
                note,
                sourceQuoteNumber,
              }}
            />
          </div>
        </div>

        {/* Footer actions */}
        <div className="px-3.5 sm:px-7 py-3 sm:py-3.5 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0 shadow-[0_-4px_12px_rgba(15,23,42,0.04)] sm:shadow-none">
          {/* Mobile live total readout */}
          <div className="flex sm:hidden items-center justify-between px-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
              Total ({currency})
            </span>
            <span className="text-base font-extrabold text-[#182865] tabular-nums">
              {formatQuoteMoney(totals.total, currency)}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onClose}
              className="hidden sm:inline-flex px-4 py-2 min-h-[42px] rounded-xl text-xs sm:text-sm font-bold text-slate-600 hover:bg-slate-100 cursor-pointer items-center justify-center"
            >
              Cancelar
            </button>
            <div className="hidden sm:flex flex-col leading-tight">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total final ({currency})
              </span>
              <span className="text-base font-extrabold text-[#182865] tabular-nums">
                {formatQuoteMoney(totals.total, currency)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              disabled={submitting}
              onClick={() => validateAndSubmit('Borrador')}
              className="px-3 sm:px-4 min-h-[44px] sm:min-h-[42px] rounded-xl border border-[#182865] text-[#182865] hover:bg-blue-50 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Save size={15} />
              <span className="sm:hidden">{submitting ? 'Guardando...' : 'Borrador'}</span>
              <span className="hidden sm:inline">{submitting ? 'Guardando...' : 'Guardar borrador'}</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => validateAndSubmit('Emitido')}
              className="px-3 sm:px-5 min-h-[44px] sm:min-h-[42px] rounded-xl bg-[#FF9305] hover:bg-[#e58404] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm shadow-orange-500/20 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Send size={15} />
              <span>{submitting ? 'Emitiendo...' : 'Emitir recibo'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
