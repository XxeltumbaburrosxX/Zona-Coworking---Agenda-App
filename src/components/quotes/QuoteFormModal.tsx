import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  DollarSign,
  Download,
  Eye,
  FileEdit,
  FileText,
  FlaskConical,
  Info,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import Swal from 'sweetalert2';
import { QUOTES_MODULE_CONFIG } from '../../config/quotesConfig';
import { formatTime12h, ROOMS, RoomLayout } from '../../types';
import {
  QuoteCurrency,
  QuoteDiscountType,
  QuoteDocument,
  QuoteDraftInput,
  QuoteLineItem,
} from '../../types/quotes';
import {
  calculateQuoteTotals,
  computeLineItemSubtotal,
  formatQuoteMoney,
} from '../../utils/quoteCalculations';
import { downloadQuotePdf } from '../../services/pdf/quotePdfGenerator';
import { FormProgressSteps, GuidedStepItem } from '../documents/FormProgressSteps';
import { QuoteDocumentPreview } from './QuoteDocumentPreview';

interface Props {
  isOpen: boolean;
  editingDraft?: QuoteDocument | null;
  defaultResponsibleName: string;
  onClose: () => void;
  onSave: (input: QuoteDraftInput) => Promise<void>;
}

const LAYOUT_OPTIONS: RoomLayout[] = ['Escuela', 'Auditorio', 'Mesa en U', 'Directorio', 'Otro'];

function makeItemId(): string {
  return `item_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyLineItem(): QuoteLineItem {
  return {
    id: makeItemId(),
    serviceName: '',
    description: '',
    quantity: 1,
    unitPrice: 0,
    subtotal: 0,
  };
}

export function QuoteFormModal({
  isOpen,
  editingDraft,
  defaultResponsibleName,
  onClose,
  onSave,
}: Props) {
  const todayStr = new Date().toISOString().split('T')[0];

  // Mode switch for mobile/tablet (on xl desktop shows form & live preview side-by-side or toggle)
  const [activeTab, setActiveTab] = useState<'form' | 'preview'>('form');

  // Section 1: Client
  const [clientName, setClientName] = useState(editingDraft?.client.name || '');
  const [clientAttention, setClientAttention] = useState(editingDraft?.client.attention || '');
  const [clientTaxId, setClientTaxId] = useState(editingDraft?.client.taxId || '');
  const [clientPhone, setClientPhone] = useState(editingDraft?.client.phone || '');
  const [clientEmail, setClientEmail] = useState(editingDraft?.client.email || '');
  const [clientAddress, setClientAddress] = useState(editingDraft?.client.address || '');

  // Section 2: Quote Info & Optional Agenda Reference
  const [issueDate, setIssueDate] = useState(editingDraft?.issueDate || todayStr);
  const [expirationDate, setExpirationDate] = useState(editingDraft?.expirationDate || '');
  const [responsibleName, setResponsibleName] = useState(
    editingDraft?.responsibleName || defaultResponsibleName || 'Staff Zona Coworking'
  );
  const [eventName, setEventName] = useState(editingDraft?.eventSchedule?.eventName || '');
  const [eventDate, setEventDate] = useState(editingDraft?.eventSchedule?.eventDate || '');
  const [eventStartTime, setEventStartTime] = useState(editingDraft?.eventSchedule?.startTime || '');
  const [eventEndTime, setEventEndTime] = useState(editingDraft?.eventSchedule?.endTime || '');
  const [eventAttendees, setEventAttendees] = useState<string>(
    editingDraft?.eventSchedule?.attendees ? String(editingDraft.eventSchedule.attendees) : ''
  );
  const [eventLayout, setEventLayout] = useState<string>(editingDraft?.eventSchedule?.roomLayout || '');

  // Section 3: Commercial Conditions (matching original PDF table!)
  const [observationsLabel, setObservationsLabel] = useState(
    editingDraft?.commercialConditions?.observationsLabel || ''
  );
  const [validityText, setValidityText] = useState(
    editingDraft?.commercialConditions?.validityText || ''
  );
  const [paymentMode, setPaymentMode] = useState(
    editingDraft?.commercialConditions?.paymentMode || ''
  );
  const [reservationText, setReservationText] = useState(
    editingDraft?.commercialConditions?.reservationText || ''
  );
  const [preReservationText, setPreReservationText] = useState(
    editingDraft?.commercialConditions?.preReservationText || ''
  );

  // Section 4: Line Items
  const [items, setItems] = useState<QuoteLineItem[]>(() =>
    editingDraft && editingDraft.items.length > 0
      ? editingDraft.items.map((item) => ({ ...item }))
      : [createEmptyLineItem()]
  );

  // Section 5: Notes & Conditions (editable, not forced!)
  const [observations, setObservations] = useState(editingDraft?.observations || '');
  const [termsAndConditions, setTermsAndConditions] = useState(
    editingDraft?.termsAndConditions || ''
  );

  // Section 6: Currency / Discount / Optional Tax (OFF by default!)
  const [currency, setCurrency] = useState<QuoteCurrency>(
    editingDraft?.currency || QUOTES_MODULE_CONFIG.defaultCurrency
  );
  const [discountType, setDiscountType] = useState<QuoteDiscountType>(
    editingDraft?.discountType || 'percentage'
  );
  const [discountValueInput, setDiscountValueInput] = useState<string>(
    editingDraft && editingDraft.discountValue > 0 ? String(editingDraft.discountValue) : ''
  );
  const [taxEnabled, setTaxEnabled] = useState<boolean>(editingDraft?.taxEnabled ?? false);
  const [taxLabel, setTaxLabel] = useState<string>(
    editingDraft?.taxLabel || QUOTES_MODULE_CONFIG.defaultTaxLabel
  );
  const [taxRateInput, setTaxRateInput] = useState<string>(
    editingDraft && editingDraft.taxRate > 0
      ? String(editingDraft.taxRate)
      : String(QUOTES_MODULE_CONFIG.defaultTaxRate)
  );

  const [selectedRoomToAdd, setSelectedRoomToAdd] = useState('');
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
    observationsLabel.trim() ||
      validityText.trim() ||
      paymentMode.trim() ||
      reservationText.trim() ||
      preReservationText.trim() ||
      observations.trim() ||
      termsAndConditions.trim()
  );
  const hasAmounts =
    hasValidItems && items.some((i) => i.serviceName.trim() !== '' && i.unitPrice >= 0) && totals.total > 0;

  const guidedSteps: GuidedStepItem[] = useMemo(
    () => [
      { id: 'cliente', label: 'Cliente', completed: hasClient },
      { id: 'documento', label: 'Documento', completed: hasDocInfo },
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

  const handleAddRoomConcept = (roomIdToAdd: string) => {
    if (!roomIdToAdd) return;
    const room = ROOMS.find((r) => r.id === roomIdToAdd);
    if (!room) return;

    const newItem: QuoteLineItem = {
      id: makeItemId(),
      roomId: room.id,
      serviceName: `Alquiler ${room.name}`,
      description: `Espacio en ${room.location || 'Zona Coworking'} · Capacidad hasta ${room.capacity} participantes (${room.area} m²).`,
      quantity: 1,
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
    setSelectedRoomToAdd('');
  };

  const addedRoomIds = new Set(items.map((i) => i.roomId).filter(Boolean));

  const handleToggleQuickRoom = (roomIdToToggle: string) => {
    const room = ROOMS.find((r) => r.id === roomIdToToggle);
    if (!room) return;
    const existingIdx = items.findIndex((i) => i.roomId === roomIdToToggle);
    if (existingIdx >= 0 && items.length > 1) {
      setItems((prev) => prev.filter((_, idx) => idx !== existingIdx));
      return;
    }
    if (existingIdx >= 0) return;
    handleAddRoomConcept(roomIdToToggle);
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

  const handleLoadReferenceConditions = () => {
    const ex = QUOTES_MODULE_CONFIG.referenceConditionsExamples;
    if (!validityText.trim()) setValidityText(ex.validityText);
    if (!paymentMode.trim()) setPaymentMode(ex.paymentMode);
    if (!reservationText.trim()) setReservationText(ex.reservationText);
  };

  const handleLoadReferenceNotes = () => {
    const ex = QUOTES_MODULE_CONFIG.referenceConditionsExamples;
    setObservations(ex.noteBlock1);
    setTermsAndConditions(ex.noteBlock2);
  };

  const handleFillTestData = () => {
    const baseDate = new Date();
    const toIso = (d: Date) => d.toISOString().split('T')[0];
    const expDate = new Date(baseDate);
    expDate.setDate(expDate.getDate() + 7);
    const evDate = new Date(baseDate);
    evDate.setDate(evDate.getDate() + 14);
    const evDmy = `${String(evDate.getDate()).padStart(2, '0')}/${String(evDate.getMonth() + 1).padStart(2, '0')}/${evDate.getFullYear()}`;

    const roomA = ROOMS.find((r) => r.id === '7') || ROOMS[0];
    const roomB = ROOMS.find((r) => r.id === '5') || ROOMS[1] || ROOMS[0];

    // 1. Cliente ficticio
    setClientName('Inversiones Horizonte Oriente C.A. (PRUEBA)');
    setClientAttention('Lic. Carlos Mendoza');
    setClientTaxId('J-40123456-7');
    setClientPhone('0414-5550199');
    setClientEmail('pruebas@ejemplo-zona.com');
    setClientAddress('Av. Bolívar, Edif. Torre Centro, Piso 2, Maturín, Estado Monagas');

    // 2. Fechas y referencia opcional de evento
    setIssueDate(toIso(baseDate));
    setExpirationDate(toIso(expDate));
    setResponsibleName(defaultResponsibleName || 'Staff Zona Coworking');
    setEventName('Taller Corporativo de Prueba');
    setEventDate(toIso(evDate));
    setEventStartTime('08:30');
    setEventEndTime('12:30');
    setEventAttendees('16');
    setEventLayout('Auditorio');

    // 3. Condiciones comerciales
    const ex = QUOTES_MODULE_CONFIG.referenceConditionsExamples;
    setObservationsLabel('Evento corporativo ficticio — Evaluación del módulo');
    setValidityText(ex.validityText);
    setPaymentMode(ex.paymentMode);
    setReservationText(ex.reservationText);
    setPreReservationText(evDmy);

    // 4. Múltiples salones + servicio adicional con precios independientes
    const testItems: QuoteLineItem[] = [
      {
        id: makeItemId(),
        roomId: roomA.id,
        serviceName: `Alquiler ${roomA.name}`,
        description: `Espacio en ${roomA.location || 'Zona Coworking'} · Organización tipo Auditórium (capacidad ${roomA.capacity} participantes, ${roomA.area} m²).`,
        quantity: 2,
        unitLabel: 'día(s)',
        unitPrice: 75,
        subtotal: computeLineItemSubtotal(2, 75),
      },
      {
        id: makeItemId(),
        roomId: roomB.id,
        serviceName: `Alquiler ${roomB.name}`,
        description: `Sesión paralela tipo Escuela (capacidad ${roomB.capacity} participantes, ${roomB.area} m²).`,
        quantity: 4,
        unitLabel: 'hora(s)',
        unitPrice: 38,
        subtotal: computeLineItemSubtotal(4, 38),
      },
      {
        id: makeItemId(),
        serviceName: 'Refrigerios: Sándwich pan cuadrado, jugos y café',
        description: 'Servicio de estación de hidratación y coffee break para asistentes.',
        quantity: 16,
        unitLabel: 'unidad(es)',
        unitPrice: 4.5,
        subtotal: computeLineItemSubtotal(16, 4.5),
      },
    ];
    setItems(testItems);

    // 5. Notas de referencia editables
    setObservations(ex.noteBlock1);
    setTermsAndConditions(ex.noteBlock2);

    // 6. Moneda, descuento de prueba e impuesto apagado por defecto
    setCurrency('USD');
    setDiscountType('percentage');
    setDiscountValueInput('5');
    setTaxEnabled(false);
    setTaxLabel(QUOTES_MODULE_CONFIG.defaultTaxLabel);
    setTaxRateInput(String(QUOTES_MODULE_CONFIG.defaultTaxRate));

    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'info',
      title: 'Datos ficticios cargados para prueba',
      showConfirmButton: false,
      timer: 2000,
    });
  };

  const previewQuoteDoc: QuoteDocument = useMemo(() => {
    return {
      id: editingDraft?.id || 'preview',
      quoteNumber: editingDraft?.quoteNumber || 'BORRADOR',
      sequenceNumber: editingDraft?.sequenceNumber || 0,
      status: editingDraft?.status || 'Borrador',
      issueDate,
      expirationDate: expirationDate || undefined,
      responsibleName: responsibleName.trim() || defaultResponsibleName,
      responsibleUid: 'preview',
      client: {
        name: clientName,
        attention: clientAttention || undefined,
        taxId: clientTaxId || undefined,
        phone: clientPhone,
        email: clientEmail || undefined,
        address: clientAddress || undefined,
      },
      commercialConditions: {
        observationsLabel: observationsLabel || undefined,
        validityText: validityText || undefined,
        paymentMode: paymentMode || undefined,
        reservationText: reservationText || undefined,
        preReservationText: preReservationText || undefined,
      },
      eventSchedule:
        eventName || eventDate || eventStartTime || eventEndTime || eventAttendees || eventLayout
          ? {
              eventName: eventName || undefined,
              eventDate: eventDate || undefined,
              startTime: eventStartTime || undefined,
              endTime: eventEndTime || undefined,
              attendees: eventAttendees ? Number(eventAttendees) : undefined,
              roomLayout: eventLayout || undefined,
            }
          : undefined,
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
      observations: observations || undefined,
      termsAndConditions: termsAndConditions || undefined,
      snapshotVersion: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      createdBy: 'preview',
      statusHistory: [],
    };
  }, [
    editingDraft,
    issueDate,
    expirationDate,
    responsibleName,
    defaultResponsibleName,
    clientName,
    clientAttention,
    clientTaxId,
    clientPhone,
    clientEmail,
    clientAddress,
    observationsLabel,
    validityText,
    paymentMode,
    reservationText,
    preReservationText,
    eventName,
    eventDate,
    eventStartTime,
    eventEndTime,
    eventAttendees,
    eventLayout,
    items,
    currency,
    discountType,
    discountValueInput,
    taxEnabled,
    taxLabel,
    taxRateInput,
    totals,
    observations,
    termsAndConditions,
  ]);

  const handleDownloadPreviewPdf = async () => {
    if (downloadingPreview) return;
    setDownloadingPreview(true);
    try {
      await downloadQuotePdf(previewQuoteDoc);
    } finally {
      setDownloadingPreview(false);
    }
  };

  const validateAndSubmit = async (targetStatus: 'Borrador' | 'Enviada') => {
    if (submitting) return;

    if (!clientName.trim()) {
      setActiveTab('form');
      Swal.fire({
        title: 'Cliente requerido',
        text: 'Ingresa al menos el nombre completo o razón social del cliente.',
        icon: 'warning',
        confirmButtonColor: '#182865',
      });
      return;
    }

    if (!issueDate) {
      setActiveTab('form');
      Swal.fire({
        title: 'Fecha requerida',
        text: 'Selecciona la fecha de emisión de la cotización.',
        icon: 'warning',
        confirmButtonColor: '#182865',
      });
      return;
    }

    if (expirationDate && expirationDate < issueDate) {
      setActiveTab('form');
      Swal.fire({
        title: 'Vigencia inválida',
        text: 'La fecha de vencimiento no puede ser anterior a la fecha de emisión.',
        icon: 'warning',
        confirmButtonColor: '#182865',
      });
      return;
    }

    if (eventStartTime && eventEndTime && eventStartTime >= eventEndTime) {
      setActiveTab('form');
      Swal.fire({
        title: 'Horario de referencia inválido',
        text: 'La hora de fin del evento debe ser posterior a la hora de inicio.',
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
        text: 'Registra al menos un espacio o servicio con nombre válido.',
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

    if (taxEnabled && (!taxRateInput || Number(taxRateInput) <= 0)) {
      setActiveTab('form');
      Swal.fire({
        title: 'Porcentaje de impuesto requerido',
        text: 'Indica el porcentaje de impuesto o desactiva la casilla si no aplica.',
        icon: 'warning',
        confirmButtonColor: '#182865',
      });
      return;
    }

    if (targetStatus === 'Enviada') {
      const confirmEmit = await Swal.fire({
        title: '¿Emitir cotización?',
        text: 'Al marcarla como Enviada quedará registrada como documento histórico y ya no podrá editarse directamente (si necesitas cambios luego podrás duplicarla).',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Sí, guardar como Enviada',
        cancelButtonText: 'Seguir editando',
        confirmButtonColor: '#182865',
        cancelButtonColor: '#64748b',
      });
      if (!confirmEmit.isConfirmed) return;
    }

    const payload: QuoteDraftInput = {
      id: editingDraft?.id,
      issueDate,
      expirationDate: expirationDate || undefined,
      responsibleName: responsibleName.trim() || defaultResponsibleName,
      status: targetStatus,
      client: {
        name: clientName.trim(),
        attention: clientAttention.trim() || undefined,
        taxId: clientTaxId.trim() || undefined,
        phone: clientPhone.trim(),
        email: clientEmail.trim() || undefined,
        address: clientAddress.trim() || undefined,
      },
      commercialConditions:
        observationsLabel.trim() ||
        validityText.trim() ||
        paymentMode.trim() ||
        reservationText.trim() ||
        preReservationText.trim()
          ? {
              observationsLabel: observationsLabel.trim() || undefined,
              validityText: validityText.trim() || undefined,
              paymentMode: paymentMode.trim() || undefined,
              reservationText: reservationText.trim() || undefined,
              preReservationText: preReservationText.trim() || undefined,
            }
          : undefined,
      eventSchedule:
        eventName.trim() || eventDate || eventStartTime || eventEndTime || eventAttendees || eventLayout
          ? {
              eventName: eventName.trim() || undefined,
              eventDate: eventDate || undefined,
              startTime: eventStartTime || undefined,
              endTime: eventEndTime || undefined,
              attendees: eventAttendees ? Number(eventAttendees) : undefined,
              roomLayout: eventLayout || undefined,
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
      observations: observations.trim() || undefined,
      termsAndConditions: termsAndConditions.trim() || undefined,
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
              <FileText size={19} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-lg font-bold truncate">
                {editingDraft ? `Editar borrador · ${editingDraft.quoteNumber}` : 'Nueva cotización'}
              </h2>
              <p className="hidden sm:block text-xs text-blue-100/80 truncate">
                Formato oficial A4 vertical · Los cambios se reflejan en la vista previa antes de descargar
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

        {/* Main Workspace: Split Form + Live Preview on xl */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 xl:grid-cols-12 bg-slate-50/60">
          {/* LEFT: 6-Section Form */}
          <div
            className={`xl:col-span-6 overflow-y-auto p-3.5 sm:p-6 pb-8 space-y-4 sm:space-y-5 xl:border-r border-slate-200 scroll-pb-24 ${
              activeTab === 'preview' ? 'hidden xl:block' : 'block'
            }`}
          >
            {/* Botón temporal solo en evaluación privada para pruebas rápidas */}
            {!QUOTES_MODULE_CONFIG.enabledForProduction && !editingDraft && (
              <div className="p-3 rounded-2xl bg-amber-50 border border-dashed border-amber-300 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 text-xs text-amber-950">
                  <FlaskConical size={16} className="text-[#FF9305] shrink-0" />
                  <span>
                    <strong className="font-bold">Prueba temporal:</strong> autocompleta todos los campos con datos ficticios.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleFillTestData}
                  className="px-3.5 py-2 rounded-xl bg-[#FF9305] hover:bg-[#e58404] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
                >
                  <Sparkles size={14} />
                  <span>Llenar datos de prueba</span>
                </button>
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
                  Identifica a quién va dirigida la cotización.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-xs font-bold text-slate-600 block">
                    CLIENTE (Nombre completo o razón social) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="Ej. Multi servicios Sídney 2000 C.A."
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#182865]/20 focus:border-[#182865]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    ATENCIÓN <span className="text-slate-400 font-normal">(Opcional)</span>
                  </label>
                  <input
                    type="text"
                    value={clientAttention}
                    onChange={(e) => setClientAttention(e.target.value)}
                    placeholder="Ej. Lic. María Pérez"
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#182865]/20 focus:border-[#182865]"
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
                    placeholder="Ej. J303731929 / V-20123456"
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#182865]/20 focus:border-[#182865]"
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
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#182865]/20 focus:border-[#182865]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    Correo electrónico <span className="text-slate-400 font-normal">(Opcional)</span>
                  </label>
                  <input
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="cliente@empresa.com"
                    className="w-full px-3.5 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#182865]/20 focus:border-[#182865]"
                  />
                </div>
              </div>
            </section>

            {/* 2. Información del documento */}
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
                    <span>2. Información del documento</span>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    Fecha, vigencia, responsable y referencia opcional del evento.
                  </p>
                </div>
                <span className="text-[11px] font-mono font-bold text-[#182865] bg-slate-100 px-2.5 py-1 rounded-lg shrink-0">
                  {editingDraft ? editingDraft.quoteNumber : 'Correlativo automático'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    FECHA <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={(e) => setIssueDate(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    Vencimiento <span className="text-slate-400 font-normal">(Opcional)</span>
                  </label>
                  <input
                    type="date"
                    value={expirationDate}
                    min={issueDate}
                    onChange={(e) => setExpirationDate(e.target.value)}
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-800"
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
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-800"
                  />
                </div>
              </div>

              {/* Optional agenda reference (does NOT block room!) */}
              <div className="pt-2.5 border-t border-slate-100 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
                  <Info size={13} className="text-[#182865] shrink-0" />
                  <span>Referencia opcional del evento (no bloquea el salón; se usa si luego conviertes a reserva):</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={eventName}
                    onChange={(e) => setEventName(e.target.value)}
                    placeholder="Nombre del evento"
                    className="col-span-2 sm:col-span-1 px-3 py-1.5 min-h-[42px] sm:min-h-0 sm:h-9 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                  />
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="px-2.5 py-1.5 min-h-[42px] sm:min-h-0 sm:h-9 bg-slate-50 border border-slate-200 rounded-lg text-sm sm:text-xs"
                  />
                  <input
                    type="number"
                    min="1"
                    value={eventAttendees}
                    onChange={(e) => setEventAttendees(e.target.value)}
                    placeholder="Asistentes"
                    className="px-3 py-1.5 min-h-[42px] sm:min-h-0 sm:h-9 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                  />
                  <div className="space-y-0.5">
                    <input
                      type="time"
                      value={eventStartTime}
                      onChange={(e) => setEventStartTime(e.target.value)}
                      className="w-full px-2.5 py-1.5 min-h-[42px] sm:min-h-0 sm:h-9 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                    />
                    {eventStartTime && (
                      <span className="text-[10px] text-slate-500 font-semibold px-1">
                        {formatTime12h(eventStartTime)}
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <input
                      type="time"
                      value={eventEndTime}
                      onChange={(e) => setEventEndTime(e.target.value)}
                      className="w-full px-2.5 py-1.5 min-h-[42px] sm:min-h-0 sm:h-9 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                    />
                    {eventEndTime && (
                      <span className="text-[10px] text-slate-500 font-semibold px-1">
                        {formatTime12h(eventEndTime)}
                      </span>
                    )}
                  </div>
                  <select
                    value={eventLayout}
                    onChange={(e) => setEventLayout(e.target.value)}
                    className="col-span-2 sm:col-span-1 px-2.5 py-1.5 min-h-[42px] sm:min-h-0 sm:h-9 bg-slate-50 border border-slate-200 rounded-lg text-base sm:text-xs"
                  >
                    <option value="">Montaje...</option>
                    {LAYOUT_OPTIONS.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* 3. Salones y servicios (movido antes de condiciones comerciales) */}
            <section
              ref={(el) => {
                sectionRefs.current.salones = el;
              }}
              className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 space-y-3.5 scroll-mt-3"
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
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedRoomToAdd}
                    onChange={(e) => handleAddRoomConcept(e.target.value)}
                    className="h-9 px-3 bg-blue-50 border border-blue-200 text-[#182865] rounded-xl text-xs font-bold cursor-pointer"
                  >
                    <option value="">+ Elegir salón...</option>
                    {ROOMS.map((room) => (
                      <option key={room.id} value={room.id}>
                        {room.name} ({room.capacity} pers.)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddBlankConcept}
                    className="h-9 px-3 bg-[#182865] hover:bg-[#1f3382] text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Agregar salón o servicio</span>
                  </button>
                </div>
              </div>

              {/* Multi-room quick selector (1-5+ rooms with independent price each) */}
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

                    <div className="grid grid-cols-12 gap-2.5">
                      <div className="col-span-6 sm:col-span-2 space-y-1">
                        <label className="text-[11px] sm:text-[10px] font-bold text-slate-500 block">CANT.</label>
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={item.quantity}
                          onChange={(e) =>
                            handleUpdateConcept(item.id, {
                              quantity: Number(e.target.value) || 0,
                            })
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
                          <option value="">—</option>
                          <option value="día(s)">día(s)</option>
                          <option value="hora(s)">hora(s)</option>
                          <option value="unidad(es)">unidad(es)</option>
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
                            handleUpdateConcept(item.id, {
                              unitPrice: Number(e.target.value) || 0,
                            })
                          }
                          className="w-full px-2.5 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-semibold text-right tabular-nums"
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-4 space-y-1">
                        <label className="text-[11px] sm:text-[10px] font-bold text-slate-500 block">P/TOTAL</label>
                        <div className="min-h-[42px] sm:min-h-0 sm:h-9 px-2.5 bg-slate-200/70 rounded-lg flex items-center justify-end text-sm sm:text-xs font-extrabold text-[#182865] tabular-nums">
                          {item.subtotal.toFixed(2)}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] sm:text-[10px] font-bold text-slate-500 block">ARTÍCULO / SERVICIO *</label>
                      <input
                        type="text"
                        value={item.serviceName}
                        onChange={(e) =>
                          handleUpdateConcept(item.id, { serviceName: e.target.value })
                        }
                        placeholder="Ej. Alquiler Salón Río Amana. Tiempo: 4 Horas"
                        className="w-full px-3 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-semibold"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] sm:text-[10px] font-bold text-slate-500 block">
                        Descripción adicional <span className="font-normal text-slate-400">(aparece resaltada en azul claro debajo del artículo)</span>
                      </label>
                      <textarea
                        rows={2}
                        value={item.description}
                        onChange={(e) =>
                          handleUpdateConcept(item.id, { description: e.target.value })
                        }
                        placeholder="Ej. Organización Espacio: Tipo Auditórium. (capacidad 12 Participantes)"
                        className="w-full px-3 py-2.5 sm:py-2 bg-white border border-slate-200 rounded-lg text-base sm:text-xs resize-y"
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Indica en <strong>CANT.</strong> los días, horas o unidades y en <strong>P/UNIT</strong> el precio por unidad. Los precios se introducen manualmente mientras se define la lista oficial de tarifas.
              </p>
            </section>

            {/* 4. Condiciones comerciales (exact table from reference PDF) */}
            <section
              ref={(el) => {
                sectionRefs.current.condiciones = el;
              }}
              className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 space-y-3.5 scroll-mt-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-[#182865] font-bold text-sm">
                    <FileText size={16} className="text-[#FF9305]" />
                    <span>4. Condiciones comerciales</span>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    Completa las condiciones correspondientes según el acuerdo con el cliente.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLoadReferenceConditions}
                  className="text-[11px] font-bold text-[#182865] bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles size={12} className="text-[#FF9305]" />
                  <span>Usar valores de ejemplo</span>
                </button>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600 block">
                  OBSERVACIONES / COTIZACIÓN <span className="text-slate-400 font-normal">(encabezado breve opcional)</span>
                </label>
                <input
                  type="text"
                  value={observationsLabel}
                  onChange={(e) => setObservationsLabel(e.target.value)}
                  placeholder="Ej. Evento corporativo noviembre 2026"
                  className="w-full px-3.5 py-2 h-10 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 block">VALIDEZ COTIZACIÓN</label>
                  <input
                    type="text"
                    value={validityText}
                    onChange={(e) => setValidityText(e.target.value)}
                    placeholder="Ej. 07 DÍAS"
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs font-medium text-slate-800"
                  />
                  <span className="text-[10px] text-slate-400 leading-tight block">
                    Indica durante cuántos días se mantiene vigente esta propuesta.
                  </span>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 block">CRÉDITO / CONTADO</label>
                  <input
                    type="text"
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value)}
                    placeholder="Ej. CONTADO"
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs font-medium text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 block">RESERVA</label>
                  <input
                    type="text"
                    value={reservationText}
                    onChange={(e) => setReservationText(e.target.value)}
                    placeholder="Ej. 8 HORAS"
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs font-medium text-slate-800"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 block">PRE RESERVA</label>
                  <input
                    type="text"
                    value={preReservationText}
                    onChange={(e) => setPreReservationText(e.target.value)}
                    placeholder="Ej. 09/10/2026"
                    className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-xs font-medium text-slate-800"
                  />
                </div>
              </div>
            </section>

            {/* 5. Observaciones y condiciones (Ciertas Condiciones Aplican) */}
            <section className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/90 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-[#182865] font-bold text-sm">
                    <FileText size={16} className="text-[#FF9305]" />
                    <span>5. Observaciones y condiciones</span>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    Textos que aparecerán al pie del documento PDF.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLoadReferenceNotes}
                  className="text-[11px] font-bold text-[#182865] bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles size={12} className="text-[#FF9305]" />
                  <span>Cargar notas de referencia</span>
                </button>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    Bloque 1 — Qué incluye / No incluye / Responsabilidades <span className="text-slate-400 font-normal">(editable)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={observations}
                    onChange={(e) => setObservations(e.target.value)}
                    placeholder="Indica qué incluye el alquiler del salón, servicios incluidos o no incluidos..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 resize-y"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    Bloque 2 — Anticipación / Cambios de fecha / Condiciones de pago <span className="text-slate-400 font-normal">(editable)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={termsAndConditions}
                    onChange={(e) => setTermsAndConditions(e.target.value)}
                    placeholder="Indica condiciones de reserva, cambios de fecha o pagos aprobados por Zona Coworking..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 resize-y"
                  />
                </div>
              </div>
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

              {/* Opt-in Tax Control (never automatic!) */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={taxEnabled}
                    onChange={(e) => setTaxEnabled(e.target.checked)}
                    className="mt-0.5 w-5 h-5 sm:w-4 sm:h-4 accent-[#182865] shrink-0"
                  />
                  <span className="text-xs font-bold text-slate-800 leading-snug">
                    Aplicar impuesto a esta cotización (desactivado por defecto)
                    <span className="block font-normal text-slate-500">
                      Verifica el porcentaje antes de generar el documento. Si está desactivado, el PDF indicará «No incluye Impuesto».
                    </span>
                  </span>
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
                        className="w-full px-3 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-semibold"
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
                        placeholder="16"
                        className="w-full px-3 min-h-[42px] sm:min-h-0 sm:h-9 bg-white border border-slate-200 rounded-lg text-base sm:text-xs font-semibold tabular-nums"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-[#182865] text-white space-y-2 text-sm shadow-sm">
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

          {/* RIGHT: Live A4 Document Preview */}
          <div
            ref={previewPanelRef}
            className={`xl:col-span-6 overflow-y-auto p-3 sm:p-5 bg-slate-200/60 ${
              activeTab === 'form' ? 'hidden xl:block' : 'block'
            }`}
          >
            <div className="hidden xl:flex items-center justify-between gap-2 mb-3">
              <div className="text-xs font-bold text-[#182865] flex items-center gap-1.5">
                <Eye size={14} className="text-[#FF9305]" />
                <span>Vista previa en vivo (A4 vertical)</span>
              </div>
              <button
                type="button"
                onClick={handleDownloadPreviewPdf}
                disabled={downloadingPreview}
                className="px-3 py-1.5 rounded-lg bg-[#182865] hover:bg-[#1e3280] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download size={13} />
                <span>{downloadingPreview ? 'Generando...' : 'Probar PDF'}</span>
              </button>
            </div>

            <QuoteDocumentPreview
              onDownloadPdf={handleDownloadPreviewPdf}
              downloadingPdf={downloadingPreview}
              data={{
                quoteNumber: editingDraft?.quoteNumber || 'AUTO',
                issueDate,
                expirationDate,
                client: {
                  name: clientName,
                  attention: clientAttention,
                  taxId: clientTaxId,
                  phone: clientPhone,
                  email: clientEmail,
                },
                commercialConditions: {
                  observationsLabel,
                  validityText,
                  paymentMode,
                  reservationText,
                  preReservationText,
                },
                eventDateFallback: eventDate,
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
                observations,
                termsAndConditions,
              }}
            />
          </div>
        </div>

        {/* Footer Actions */}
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
              disabled={submitting}
              className="hidden sm:inline-flex px-5 py-2.5 min-h-[42px] rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs sm:text-sm cursor-pointer items-center justify-center"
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

          <div className="grid grid-cols-2 sm:flex sm:flex-row gap-2 sm:gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => validateAndSubmit('Borrador')}
              disabled={submitting}
              className="px-3 sm:px-5 min-h-[44px] sm:min-h-[42px] rounded-xl border border-[#182865]/30 bg-blue-50/70 text-[#182865] hover:bg-blue-100/70 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Save size={15} />
              <span className="sm:hidden">{submitting ? 'Guardando...' : 'Borrador'}</span>
              <span className="hidden sm:inline">{submitting ? 'Guardando...' : 'Guardar borrador'}</span>
            </button>
            <button
              type="button"
              onClick={() => validateAndSubmit('Enviada')}
              disabled={submitting}
              className="px-3 sm:px-6 min-h-[44px] sm:min-h-[42px] rounded-xl bg-[#FF9305] hover:bg-[#e58404] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Send size={15} />
              <span>{submitting ? 'Emitiendo...' : 'Guardar y emitir'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
