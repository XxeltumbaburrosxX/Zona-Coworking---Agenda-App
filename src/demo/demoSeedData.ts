import { User } from 'firebase/auth';
import { doc, Firestore, getDoc, writeBatch } from 'firebase/firestore';
import {
  DEMO_DISPLAY_NAME,
  DEMO_EMAIL,
  DEMO_PROFILE_COLOR,
  DEMO_ROLE,
  isDemoEmail,
} from '../config/demoConfig';
import { EventData } from '../types';
import { QuoteDocument, ReceiptDocument } from '../types/quotes';

const SEED_SENTINEL_COLLECTION = 'meta';
const SEED_SENTINEL_ID = 'demo_seed_v1';

function toDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, days: number): string {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days, 12, 0, 0);
  return toDateStr(copy);
}

function monthDate(base: Date, monthOffset: number, day: number): string {
  const target = new Date(base.getFullYear(), base.getMonth() + monthOffset, 1, 12, 0, 0);
  const maxDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, maxDay));
  return toDateStr(target);
}

function monthTag(dateStr: string): string {
  const [y, m] = dateStr.split('-');
  return `${m}-${y}`;
}

/**
 * Construye el conjunto completo de datos 100% ficticios para demostración.
 * Ningún dato proviene de clientes, asesores, montos o documentos reales.
 */
export function buildDemoSeedPayload(demoUid: string, now: Date = new Date()): {
  events: Array<{ id: string; data: Omit<EventData, 'id'> }>;
  quotes: QuoteDocument[];
  receipts: ReceiptDocument[];
  counters: Array<{ id: string; data: { year: number; month: number; lastSequence: number; updatedAt: number } }>;
} {
  const nowMs = now.getTime();
  const today = toDateStr(now);
  const tomorrow = addDays(now, 1);
  const inTwoDays = addDays(now, 2);
  const inFourDays = addDays(now, 4);
  const inSevenDays = addDays(now, 7);
  const mPrev2D8 = monthDate(now, -2, 8);
  const mPrev2D19 = monthDate(now, -2, 19);
  const mPrev1D5 = monthDate(now, -1, 5);
  const mPrev1D14 = monthDate(now, -1, 14);
  const mPrev1D22 = monthDate(now, -1, 22);
  const mCurrD3 = monthDate(now, 0, 3);
  const mCurrD9 = monthDate(now, 0, 9);

  const commonCreator = {
    createdBy: demoUid,
    createdBy_Name: DEMO_DISPLAY_NAME,
    createdBy_Color: DEMO_PROFILE_COLOR,
    salesRep: 'Asesor Demo',
  };

  const events: Array<{ id: string; data: Omit<EventData, 'id'> }> = [
    // Históricos mes -2 (para gráficos y comparaciones)
    {
      id: 'demo_evt_01',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Taller de Productividad',
        clientName: 'Inversiones Horizonte Demo C.A.',
        clientPhone: '0400-0000001',
        type: 'Taller',
        roomId: '1',
        attendees: 32,
        date: mPrev2D8,
        startTime: '09:00',
        endTime: '13:00',
        roomLayout: 'Escuela',
        totalCost: 260,
        depositUSD: 260,
        depositBS: 0,
        exchangeRate: 1,
        isTrustedClient: false,
        reservationStatus: 'Confirmada',
        notes: 'Registro ficticio de demostración (pagado total).',
        createdAt: nowMs - 60 * 86400_000,
      },
    },
    {
      id: 'demo_evt_02',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Reunión Directiva Trimestral',
        clientName: 'Grupo Solución Alpha (Demo)',
        clientPhone: '0400-0000002',
        type: 'Evento Corporativo',
        roomId: '5',
        attendees: 16,
        date: mPrev2D19,
        startTime: '14:00',
        endTime: '17:00',
        roomLayout: 'Directorio',
        totalCost: 145,
        depositUSD: 145,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Confirmada',
        notes: 'Registro ficticio de demostración.',
        createdAt: nowMs - 50 * 86400_000,
      },
    },
    // Históricos mes -1
    {
      id: 'demo_evt_03',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Masterclass Finanzas Ágiles',
        clientName: 'Academia Futuro Demo',
        clientPhone: '0400-0000003',
        type: 'Masterclass',
        roomId: '1',
        attendees: 40,
        date: mPrev1D5,
        startTime: '08:30',
        endTime: '12:30',
        roomLayout: 'Auditorio',
        totalCost: 310,
        depositUSD: 310,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Confirmada',
        notes: 'Registro ficticio de demostración.',
        createdAt: nowMs - 35 * 86400_000,
      },
    },
    {
      id: 'demo_evt_04',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Sesión Fotográfica Catálogo',
        clientName: 'Estudio Creativo Norte Demo',
        clientPhone: '0400-0000004',
        type: 'Sesión Fotográfica',
        roomId: '7',
        attendees: 8,
        date: mPrev1D14,
        startTime: '10:00',
        endTime: '14:00',
        roomLayout: 'Otro',
        totalCost: 120,
        depositUSD: 60,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Confirmada',
        notes: 'Registro ficticio con saldo pendiente para demostrar alertas de cobro.',
        createdAt: nowMs - 28 * 86400_000,
      },
    },
    {
      id: 'demo_evt_05',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Curso Atención al Cliente',
        clientName: 'Distribuidora Órbita Demo',
        clientPhone: '0400-0000005',
        type: 'Curso',
        roomId: '6',
        attendees: 10,
        date: mPrev1D22,
        startTime: '13:30',
        endTime: '17:30',
        roomLayout: 'Mesa en U',
        totalCost: 150,
        depositUSD: 150,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Confirmada',
        notes: 'Registro ficticio de demostración.',
        createdAt: nowMs - 21 * 86400_000,
      },
    },
    // Mes actual (completadas, con abono y deuda total)
    {
      id: 'demo_evt_06',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Jornada de Innovación',
        clientName: 'Inversiones Horizonte Demo C.A.',
        clientPhone: '0400-0000001',
        type: 'Evento Corporativo',
        roomId: '5',
        attendees: 18,
        date: mCurrD3,
        startTime: '09:00',
        endTime: '13:00',
        roomLayout: 'Escuela',
        totalCost: 190,
        depositUSD: 190,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Confirmada',
        createdAt: nowMs - 14 * 86400_000,
      },
    },
    {
      id: 'demo_evt_07',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Grabación Podcast Corporativo',
        clientName: 'Estudio Creativo Norte Demo',
        clientPhone: '0400-0000004',
        type: 'Grabación de Contenido',
        roomId: '2',
        attendees: 6,
        date: mCurrD9,
        startTime: '14:00',
        endTime: '17:00',
        roomLayout: 'Directorio',
        totalCost: 95,
        depositUSD: 40,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Confirmada',
        notes: 'Abono parcial ficticio (resta $55).',
        createdAt: nowMs - 10 * 86400_000,
      },
    },
    // HOY: múltiples elementos para mostrar «Próximos eventos»
    {
      id: 'demo_evt_08',
      data: {
        ...commonCreator,
        itemType: 'reunion',
        eventName: '[DEMO] Reunión de Seguimiento',
        clientName: 'Cliente Demo — Lucía Navarro (Ficticia)',
        clientPhone: '0400-0000006',
        roomId: '3',
        attendees: 4,
        date: today,
        startTime: '10:30',
        endTime: '11:30',
        notes: 'Reunión interna ficticia.',
        createdAt: nowMs - 3 * 86400_000,
      },
    },
    {
      id: 'demo_evt_09',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Capacitación Comercial',
        clientName: 'Grupo Solución Alpha (Demo)',
        clientPhone: '0400-0000002',
        type: 'Curso',
        roomId: '7',
        attendees: 12,
        date: today,
        startTime: '14:00',
        endTime: '17:00',
        roomLayout: 'Escuela',
        totalCost: 160,
        depositUSD: 80,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Confirmada',
        notes: 'Reserva ficticia con 50% de abono.',
        createdAt: nowMs - 2 * 86400_000,
      },
    },
    {
      id: 'demo_evt_10',
      data: {
        ...commonCreator,
        itemType: 'recordatorio',
        eventName: '[DEMO] Confirmar refrigerios de mañana',
        date: today,
        startTime: '16:30',
        endTime: '',
        roomId: '',
        assignedTo: 'Usuario Demo',
        isCompleted: false,
        notes: 'Recordatorio ficticio pendiente.',
        createdAt: nowMs - 86400_000,
      },
    },
    // Próximos días (Pre-reserva, Deuda Total, Reprogramada)
    {
      id: 'demo_evt_11',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Seminario de Liderazgo',
        clientName: 'Academia Futuro Demo',
        clientPhone: '0400-0000003',
        type: 'Masterclass',
        roomId: '1',
        attendees: 45,
        date: tomorrow,
        startTime: '09:00',
        endTime: '13:00',
        roomLayout: 'Auditorio',
        totalCost: 340,
        depositUSD: 0,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Pre-reserva',
        notes: 'Pre-reserva ficticia sin pago aún.',
        createdAt: nowMs - 5 * 86400_000,
      },
    },
    {
      id: 'demo_evt_12',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Junta de Socios',
        clientName: 'Distribuidora Órbita Demo',
        clientPhone: '0400-0000005',
        type: 'Reunión',
        roomId: '8',
        attendees: 7,
        date: inTwoDays,
        startTime: '10:00',
        endTime: '12:00',
        roomLayout: 'Directorio',
        totalCost: 85,
        depositUSD: 30,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Confirmada',
        isRescheduled: true,
        originalDate: today,
        notes: 'Ejemplo de evento reprogramado (ficticio).',
        createdAt: nowMs - 6 * 86400_000,
      },
    },
    {
      id: 'demo_evt_13',
      data: {
        ...commonCreator,
        itemType: 'recordatorio',
        eventName: '[DEMO] Revisar montaje Salón Río Amana',
        date: inFourDays,
        startTime: '08:00',
        endTime: '',
        roomId: '',
        assignedTo: 'Usuario Demo',
        isCompleted: true,
        completedAt: nowMs - 3600_000,
        notes: 'Recordatorio ficticio completado.',
        createdAt: nowMs - 4 * 86400_000,
      },
    },
    {
      id: 'demo_evt_14',
      data: {
        ...commonCreator,
        itemType: 'reserva',
        eventName: '[DEMO] Encuentro Empresarial',
        clientName: 'Inversiones Horizonte Demo C.A.',
        clientPhone: '0400-0000001',
        type: 'Evento Corporativo',
        roomId: '5',
        attendees: 20,
        date: inSevenDays,
        startTime: '14:30',
        endTime: '18:00',
        roomLayout: 'Auditorio',
        totalCost: 220,
        depositUSD: 220,
        depositBS: 0,
        exchangeRate: 1,
        reservationStatus: 'Confirmada',
        notes: 'Registro ficticio futuro pagado total.',
        createdAt: nowMs - 2 * 86400_000,
      },
    },
  ];

  const tagNow = monthTag(today);
  const yearNum = now.getFullYear();
  const monthNum = now.getMonth() + 1;

  const quotes: QuoteDocument[] = [
    {
      id: 'demo_q_01',
      quoteNumber: `01-${tagNow}`,
      sequenceNumber: 1,
      status: 'Aceptada',
      issueDate: today,
      expirationDate: inSevenDays,
      responsibleName: DEMO_DISPLAY_NAME,
      responsibleUid: demoUid,
      client: {
        name: 'Inversiones Horizonte Demo C.A.',
        attention: 'Carlos Mendoza (Demo)',
        taxId: 'J-00000001-0',
        phone: '0400-0000001',
        email: 'contacto-demo@ejemplo.local',
      },
      commercialConditions: {
        observationsLabel: 'COTIZACIÓN DE DEMOSTRACIÓN',
        validityText: '07 DÍAS',
        paymentMode: 'CONTADO',
        reservationText: '8 HORAS',
      },
      items: [
        {
          id: 'dq_i1',
          roomId: '5',
          serviceName: 'Alquiler Salón Río San Juan (Demo)',
          description: 'Jornada corporativa de 4 horas (capacidad 20 personas)',
          quantity: 1,
          unitLabel: 'día(s)',
          unitPrice: 180,
          subtotal: 180,
        },
        {
          id: 'dq_i2',
          serviceName: 'Refrigerios básicos (Demo)',
          description: 'Café, hidratación y bocadillos',
          quantity: 15,
          unitLabel: 'unidad(es)',
          unitPrice: 4,
          subtotal: 60,
        },
      ],
      currency: 'USD',
      discountType: 'percentage',
      discountValue: 0,
      discountAmount: 0,
      taxEnabled: true,
      taxLabel: 'Impuesto',
      taxRate: 16,
      taxAmount: 38.4,
      subtotal: 240,
      total: 278.4,
      observations: 'Documento 100% ficticio creado exclusivamente para demostración.',
      snapshotVersion: 1,
      createdAt: nowMs - 4 * 86400_000,
      updatedAt: nowMs - 3 * 86400_000,
      createdBy: demoUid,
      createdByEmail: DEMO_EMAIL,
      statusHistory: [
        { status: 'Borrador', changedAt: nowMs - 4 * 86400_000, changedBy: DEMO_DISPLAY_NAME, note: 'Creada (demo)' },
        { status: 'Aceptada', changedAt: nowMs - 3 * 86400_000, changedBy: DEMO_DISPLAY_NAME, note: 'Aprobada (demo)' },
      ],
    },
    {
      id: 'demo_q_02',
      quoteNumber: `02-${tagNow}`,
      sequenceNumber: 2,
      status: 'Enviada',
      issueDate: mCurrD9,
      expirationDate: inFourDays,
      responsibleName: DEMO_DISPLAY_NAME,
      responsibleUid: demoUid,
      client: {
        name: 'Grupo Solución Alpha (Demo)',
        attention: 'Sofía Ramírez (Demo)',
        taxId: 'J-00000002-0',
        phone: '0400-0000002',
      },
      items: [
        {
          id: 'dq_i3',
          roomId: '7',
          serviceName: 'Alquiler Salón Río Amana (Demo)',
          description: 'Capacitación comercial 4 horas (auditorio 12 personas)',
          quantity: 2,
          unitLabel: 'día(s)',
          unitPrice: 95,
          subtotal: 190,
        },
      ],
      currency: 'USD',
      discountType: 'percentage',
      discountValue: 10,
      discountAmount: 19,
      taxEnabled: false,
      taxRate: 16,
      taxAmount: 0,
      subtotal: 190,
      total: 171,
      observations: 'Documento ficticio de demostración.',
      snapshotVersion: 1,
      createdAt: nowMs - 2 * 86400_000,
      updatedAt: nowMs - 2 * 86400_000,
      createdBy: demoUid,
      createdByEmail: DEMO_EMAIL,
      statusHistory: [
        { status: 'Enviada', changedAt: nowMs - 2 * 86400_000, changedBy: DEMO_DISPLAY_NAME, note: 'Enviada (demo)' },
      ],
    },
    {
      id: 'demo_q_03',
      quoteNumber: `03-${tagNow}`,
      sequenceNumber: 3,
      status: 'Borrador',
      issueDate: today,
      responsibleName: DEMO_DISPLAY_NAME,
      responsibleUid: demoUid,
      client: {
        name: 'Academia Futuro Demo',
        attention: 'Pedro Navarro (Demo)',
        phone: '0400-0000003',
      },
      items: [
        {
          id: 'dq_i4',
          roomId: '1',
          serviceName: 'Alquiler Salón Río Morichal (Demo)',
          description: 'Seminario 1 día completo (formato auditorio)',
          quantity: 1,
          unitLabel: 'día(s)',
          unitPrice: 320,
          subtotal: 320,
        },
      ],
      currency: 'USD',
      discountType: 'fixed',
      discountValue: 0,
      discountAmount: 0,
      taxEnabled: false,
      taxRate: 16,
      taxAmount: 0,
      subtotal: 320,
      total: 320,
      snapshotVersion: 1,
      createdAt: nowMs - 86400_000,
      updatedAt: nowMs - 86400_000,
      createdBy: demoUid,
      createdByEmail: DEMO_EMAIL,
      statusHistory: [
        { status: 'Borrador', changedAt: nowMs - 86400_000, changedBy: DEMO_DISPLAY_NAME, note: 'Borrador (demo)' },
      ],
    },
  ];

  const receipts: ReceiptDocument[] = [
    {
      id: 'demo_r_01',
      receiptNumber: `01-${tagNow}`,
      sequenceNumber: 1,
      status: 'Emitido',
      issueDate: today,
      responsibleName: DEMO_DISPLAY_NAME,
      responsibleUid: demoUid,
      client: {
        name: 'Inversiones Horizonte Demo C.A.',
        attention: 'Carlos Mendoza (Demo)',
        address: 'Dirección ficticia de demostración',
        taxId: 'J-00000001-0',
        phone: '0400-0000001',
      },
      commercialInfo: {
        observationsLabel: 'RECIBO FICTICIO DE DEMOSTRACIÓN',
        paymentMode: 'CONTADO',
        reservationText: '4 HORAS',
      },
      items: [
        {
          id: 'dr_i1',
          roomId: '5',
          serviceName: 'Alquiler Salón Río San Juan (Demo)',
          description: 'Jornada corporativa de 4 horas',
          quantity: 1,
          unitLabel: 'día(s)',
          unitPrice: 180,
          subtotal: 180,
        },
      ],
      currency: 'USD',
      discountType: 'fixed',
      discountValue: 0,
      discountAmount: 0,
      taxEnabled: false,
      taxRate: 16,
      taxAmount: 0,
      subtotal: 180,
      total: 180,
      note: 'Recibo 100% ficticio de demostración. No tiene validez fiscal ni contable.',
      sourceQuoteId: 'demo_q_01',
      sourceQuoteNumber: `01-${tagNow}`,
      snapshotVersion: 1,
      createdAt: nowMs - 86400_000,
      updatedAt: nowMs - 86400_000,
      createdBy: demoUid,
      createdByEmail: DEMO_EMAIL,
      statusHistory: [
        { status: 'Emitido', changedAt: nowMs - 86400_000, changedBy: DEMO_DISPLAY_NAME, note: 'Emitido (demo)' },
      ],
    },
    {
      id: 'demo_r_02',
      receiptNumber: `02-${tagNow}`,
      sequenceNumber: 2,
      status: 'Borrador',
      issueDate: today,
      responsibleName: DEMO_DISPLAY_NAME,
      responsibleUid: demoUid,
      client: {
        name: 'Estudio Creativo Norte Demo',
        attention: 'Elena Vega (Demo)',
        phone: '0400-0000004',
      },
      items: [
        {
          id: 'dr_i2',
          roomId: '2',
          serviceName: 'Alquiler Salón Río Guanipa (Demo)',
          description: 'Grabación de contenido 3 horas',
          quantity: 3,
          unitLabel: 'hora(s)',
          unitPrice: 30,
          subtotal: 90,
        },
      ],
      currency: 'USD',
      discountType: 'fixed',
      discountValue: 0,
      discountAmount: 0,
      taxEnabled: false,
      taxRate: 16,
      taxAmount: 0,
      subtotal: 90,
      total: 90,
      note: 'Borrador ficticio de demostración.',
      snapshotVersion: 1,
      createdAt: nowMs - 3600_000,
      updatedAt: nowMs - 3600_000,
      createdBy: demoUid,
      createdByEmail: DEMO_EMAIL,
      statusHistory: [
        { status: 'Borrador', changedAt: nowMs - 3600_000, changedBy: DEMO_DISPLAY_NAME, note: 'Borrador (demo)' },
      ],
    },
  ];

  const mStr = String(monthNum).padStart(2, '0');
  const counters = [
    {
      id: `quotes_${yearNum}_${mStr}`,
      data: { year: yearNum, month: monthNum, lastSequence: quotes.length, updatedAt: nowMs },
    },
    {
      id: `receipts_${yearNum}_${mStr}`,
      data: { year: yearNum, month: monthNum, lastSequence: receipts.length, updatedAt: nowMs },
    },
  ];

  return { events, quotes, receipts, counters };
}

const inFlightDemoSeeds = new Map<string, Promise<boolean>>();

/**
 * Inicializa UNA sola vez la base de datos Firestore del proyecto demo independiente.
 * Protegida por documento centinela `meta/demo_seed_v1`, deduplicación en vuelo y validación estricta de correo.
 */
export async function ensureDemoSeeded(
  targetDb: Firestore,
  demoUser: User,
  productionDbRef?: Firestore
): Promise<boolean> {
  if (productionDbRef && targetDb === productionDbRef) {
    throw new Error('Bloqueo de seguridad: prohibido sembrar datos demo en Firestore de producción.');
  }
  if (!isDemoEmail(demoUser.email)) {
    throw new Error('Solo la cuenta demo@zonacoworking.com puede inicializar el entorno demo.');
  }

  const existingPromise = inFlightDemoSeeds.get(demoUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<boolean> => {
    const sentinelRef = doc(targetDb, SEED_SENTINEL_COLLECTION, SEED_SENTINEL_ID);
    let sentinelExists = false;
    try {
      const sentinelSnap = await getDoc(sentinelRef);
      sentinelExists = sentinelSnap.exists();
    } catch (err) {
      if (err && typeof err === 'object') {
        (err as { demoStep?: string }).demoStep = 'meta/demo_seed_v1 (lectura)';
      }
      throw err;
    }
    if (sentinelExists) {
      return false;
    }

    const nowMs = Date.now();
    const payload = buildDemoSeedPayload(demoUser.uid, new Date(nowMs));
    const batch = writeBatch(targetDb);

    // Perfil preconfigurado del Usuario Demo (evita pantalla de selección de color)
    batch.set(doc(targetDb, 'users_config', demoUser.uid), {
      color: DEMO_PROFILE_COLOR,
      displayName: DEMO_DISPLAY_NAME,
      email: DEMO_EMAIL,
      role: DEMO_ROLE,
    });

    for (const evt of payload.events) {
      batch.set(doc(targetDb, 'events', evt.id), evt.data);
    }
    for (const q of payload.quotes) {
      batch.set(doc(targetDb, 'quotes', q.id), q);
    }
    for (const r of payload.receipts) {
      batch.set(doc(targetDb, 'receipts', r.id), r);
    }
    for (const c of payload.counters) {
      batch.set(doc(targetDb, 'counters', c.id), c.data);
    }

    batch.set(sentinelRef, {
      seededAt: nowMs,
      seededBy: demoUser.uid,
      role: DEMO_ROLE,
      version: 1,
    });

    try {
      await batch.commit();
    } catch (err) {
      if (err && typeof err === 'object') {
        (err as { demoStep?: string }).demoStep = 'carga inicial (batch.commit)';
      }
      throw err;
    }
    return true;
  })().finally(() => {
    inFlightDemoSeeds.delete(demoUser.uid);
  });

  inFlightDemoSeeds.set(demoUser.uid, task);
  return task;
}
