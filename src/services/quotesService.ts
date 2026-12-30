import {
  collection,
  doc,
  Firestore,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
} from 'firebase/firestore';
import { Auth } from 'firebase/auth';
import { auth, db } from '../firebase';
import { isDemoEmail } from '../config/demoConfig';
import { getQuotesStorageMode, QUOTES_MODULE_CONFIG } from '../config/quotesConfig';
import { EventData, getRoomForEvent } from '../types';
import {
  QuoteDocument,
  QuoteDraftInput,
  QuoteLineItem,
  QuoteStatus,
} from '../types/quotes';
import {
  calculateQuoteTotals,
  computeLineItemSubtotal,
  isQuotePastExpiration,
} from '../utils/quoteCalculations';
import {
  extractPeriodFromIssueDate,
  formatDocumentNumber,
  getDocumentCounterId,
} from './documentNumbering';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export interface DocumentRepositoryRuntimeOptions {
  db?: Firestore;
  auth?: Auth;
  isDemo?: boolean;
}

function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  activeAuth: Auth | undefined = auth
): never {
  const currentUser = activeAuth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      email: currentUser?.email,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface QuoteActor {
  uid: string;
  email?: string | null;
  displayName?: string | null;
}

export function formatQuoteNumber(year: number, sequence: number, month?: number): string {
  const m = month ? String(month).padStart(2, '0') : String(new Date().getMonth() + 1).padStart(2, '0');
  return formatDocumentNumber('cotizacion', sequence, `${year}-${m}-01`);
}

export function sanitizeQuoteItems(items: QuoteLineItem[]): QuoteLineItem[] {
  return items.map((item) => {
    const qty = Number.isFinite(Number(item.quantity)) && Number(item.quantity) > 0 ? Number(item.quantity) : 1;
    const price = Number.isFinite(Number(item.unitPrice)) && Number(item.unitPrice) >= 0 ? Number(item.unitPrice) : 0;
    return {
      id: item.id,
      ...(item.roomId ? { roomId: item.roomId } : {}),
      serviceName: item.serviceName.trim().slice(0, 140),
      description: (item.description || '').trim().slice(0, 1000),
      quantity: qty,
      ...(item.unitLabel?.trim() ? { unitLabel: item.unitLabel.trim().slice(0, 30) } : {}),
      unitPrice: price,
      subtotal: computeLineItemSubtotal(qty, price),
    };
  });
}

function buildQuoteDocumentPayload(
  id: string,
  sequenceNumber: number,
  quoteNumber: string,
  input: QuoteDraftInput,
  actor: QuoteActor,
  now: number
): QuoteDocument {
  const sanitizedItems = sanitizeQuoteItems(input.items);
  const totals = calculateQuoteTotals({
    items: sanitizedItems,
    discountType: input.discountType,
    discountValue: input.discountValue,
    taxEnabled: input.taxEnabled,
    taxRate: input.taxRate,
  });

  const initialHistory = [
    {
      status: input.status,
      changedAt: now,
      changedBy: actor.displayName || actor.email || actor.uid,
      note: input.status === 'Borrador' ? 'Borrador creado' : 'Cotización emitida',
    },
  ];

  return {
    id,
    quoteNumber,
    sequenceNumber,
    status: input.status,
    issueDate: input.issueDate,
    ...(input.expirationDate ? { expirationDate: input.expirationDate } : {}),
    responsibleName: input.responsibleName.trim().slice(0, 100),
    responsibleUid: actor.uid,
    client: {
      name: input.client.name.trim().slice(0, 120),
      ...(input.client.attention?.trim() ? { attention: input.client.attention.trim().slice(0, 120) } : {}),
      ...(input.client.taxId?.trim() ? { taxId: input.client.taxId.trim().slice(0, 40) } : {}),
      phone: (input.client.phone || '').trim().slice(0, 40),
      ...(input.client.email?.trim() ? { email: input.client.email.trim().slice(0, 120) } : {}),
      ...(input.client.address?.trim() ? { address: input.client.address.trim().slice(0, 240) } : {}),
    },
    ...(input.commercialConditions &&
    (input.commercialConditions.observationsLabel?.trim() ||
      input.commercialConditions.validityText?.trim() ||
      input.commercialConditions.paymentMode?.trim() ||
      input.commercialConditions.reservationText?.trim() ||
      input.commercialConditions.preReservationText?.trim())
      ? {
          commercialConditions: {
            ...(input.commercialConditions.observationsLabel?.trim()
              ? { observationsLabel: input.commercialConditions.observationsLabel.trim().slice(0, 240) }
              : {}),
            ...(input.commercialConditions.validityText?.trim()
              ? { validityText: input.commercialConditions.validityText.trim().slice(0, 60) }
              : {}),
            ...(input.commercialConditions.paymentMode?.trim()
              ? { paymentMode: input.commercialConditions.paymentMode.trim().slice(0, 60) }
              : {}),
            ...(input.commercialConditions.reservationText?.trim()
              ? { reservationText: input.commercialConditions.reservationText.trim().slice(0, 60) }
              : {}),
            ...(input.commercialConditions.preReservationText?.trim()
              ? { preReservationText: input.commercialConditions.preReservationText.trim().slice(0, 60) }
              : {}),
          },
        }
      : {}),
    ...(input.eventSchedule &&
    (input.eventSchedule.eventName ||
      input.eventSchedule.eventDate ||
      input.eventSchedule.startTime ||
      input.eventSchedule.endTime ||
      input.eventSchedule.attendees ||
      input.eventSchedule.roomLayout)
      ? {
          eventSchedule: {
            ...(input.eventSchedule.eventName?.trim()
              ? { eventName: input.eventSchedule.eventName.trim().slice(0, 100) }
              : {}),
            ...(input.eventSchedule.eventDate ? { eventDate: input.eventSchedule.eventDate } : {}),
            ...(input.eventSchedule.startTime ? { startTime: input.eventSchedule.startTime } : {}),
            ...(input.eventSchedule.endTime ? { endTime: input.eventSchedule.endTime } : {}),
            ...(input.eventSchedule.attendees ? { attendees: Number(input.eventSchedule.attendees) } : {}),
            ...(input.eventSchedule.roomLayout ? { roomLayout: input.eventSchedule.roomLayout } : {}),
          },
        }
      : {}),
    items: sanitizedItems,
    currency: input.currency,
    discountType: input.discountType,
    discountValue: Number(input.discountValue) || 0,
    discountAmount: totals.discountAmount,
    taxEnabled: Boolean(input.taxEnabled),
    ...(input.taxEnabled && input.taxLabel?.trim() ? { taxLabel: input.taxLabel.trim().slice(0, 30) } : {}),
    taxRate: input.taxEnabled ? Number(input.taxRate) || 0 : 0,
    taxAmount: totals.taxAmount,
    subtotal: totals.subtotal,
    total: totals.total,
    ...(input.observations?.trim() ? { observations: input.observations.trim().slice(0, 1500) } : {}),
    ...(input.termsAndConditions?.trim()
      ? { termsAndConditions: input.termsAndConditions.trim().slice(0, 1500) }
      : {}),
    snapshotVersion: 1,
    createdAt: now,
    updatedAt: now,
    createdBy: actor.uid,
    ...(actor.email ? { createdByEmail: actor.email } : {}),
    statusHistory: initialHistory,
  };
}

function appendQuoteHistory(
  history: QuoteDocument['statusHistory'],
  entry: QuoteDocument['statusHistory'][number]
): QuoteDocument['statusHistory'] {
  if (history.length >= 100) {
    return [history[0], ...history.slice(history.length - 98), entry];
  }
  return [...history, entry];
}

export interface QuotesRepository {
  listQuotes(actor: QuoteActor): Promise<QuoteDocument[]>;
  subscribeQuotes?(
    actor: QuoteActor,
    onUpdate: (quotes: QuoteDocument[]) => void,
    onError: (err: Error) => void
  ): () => void;
  createQuote(input: QuoteDraftInput, actor: QuoteActor): Promise<QuoteDocument>;
  updateDraftQuote(quoteId: string, input: QuoteDraftInput, actor: QuoteActor): Promise<QuoteDocument>;
  updateQuoteStatus(quoteId: string, newStatus: QuoteStatus, actor: QuoteActor, note?: string): Promise<QuoteDocument>;
  duplicateQuote(sourceQuoteId: string, actor: QuoteActor): Promise<QuoteDocument>;
  markQuoteConverted(quoteId: string, eventId: string, actor: QuoteActor): Promise<QuoteDocument>;
  setQuoteArchived(quoteId: string, archived: boolean, actor: QuoteActor): Promise<QuoteDocument>;
  softDeleteQuote(quoteId: string, actor: QuoteActor): Promise<QuoteDocument>;
}

const SANDBOX_QUOTES_KEY = 'zona_coworking_quotes_sandbox_v1';
const SANDBOX_COUNTER_KEY = 'zona_coworking_quotes_counter_v1';

let sandboxMutex: Promise<unknown> = Promise.resolve();

function withSandboxLock<T>(task: () => Promise<T>): Promise<T> {
  const next = sandboxMutex.then(task, task);
  sandboxMutex = next.catch(() => undefined);
  return next;
}

function readSandboxQuotes(): QuoteDocument[] {
  try {
    const raw = localStorage.getItem(SANDBOX_QUOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSandboxQuotes(quotes: QuoteDocument[]): void {
  localStorage.setItem(SANDBOX_QUOTES_KEY, JSON.stringify(quotes));
}

function allocateSandboxSequence(counterKey: string): number {
  try {
    const raw = localStorage.getItem(SANDBOX_COUNTER_KEY);
    const counters: Record<string, number> = raw ? JSON.parse(raw) : {};
    const current = Number(counters[counterKey]) || 0;
    const nextSeq = current + 1;
    counters[counterKey] = nextSeq;
    localStorage.setItem(SANDBOX_COUNTER_KEY, JSON.stringify(counters));
    return nextSeq;
  } catch {
    return Date.now() % 10000;
  }
}

function createUniqueQuoteId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `q_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export class SandboxQuotesRepository implements QuotesRepository {
  async listQuotes(): Promise<QuoteDocument[]> {
    const quotes = readSandboxQuotes();
    return quotes.filter((q) => !q.deletedAt).sort((a, b) => b.createdAt - a.createdAt);
  }

  async createQuote(input: QuoteDraftInput, actor: QuoteActor): Promise<QuoteDocument> {
    return withSandboxLock(async () => {
      const now = Date.now();
      const counterKey = getDocumentCounterId('cotizacion', input.issueDate);
      const sequence = allocateSandboxSequence(counterKey);
      const quoteNumber = formatDocumentNumber('cotizacion', sequence, input.issueDate);
      const id = createUniqueQuoteId();
      const newDoc = buildQuoteDocumentPayload(id, sequence, quoteNumber, input, actor, now);

      const all = readSandboxQuotes();
      all.unshift(newDoc);
      writeSandboxQuotes(all);
      return newDoc;
    });
  }

  async updateDraftQuote(quoteId: string, input: QuoteDraftInput, actor: QuoteActor): Promise<QuoteDocument> {
    return withSandboxLock(async () => {
      const all = readSandboxQuotes();
      const idx = all.findIndex((q) => q.id === quoteId);
      if (idx === -1) throw new Error('No se encontró la cotización solicitada.');
      const existing = all[idx];
      if (existing.deletedAt) {
        throw new Error('Esta cotización ya fue eliminada y no puede editarse.');
      }
      if (existing.status !== 'Borrador') {
        throw new Error('Solo se pueden editar cotizaciones en estado Borrador. Para modificar una emitida, duplícala.');
      }

      const now = Date.now();
      const rebuilt = buildQuoteDocumentPayload(
        existing.id,
        existing.sequenceNumber,
        existing.quoteNumber,
        input,
        actor,
        existing.createdAt
      );
      const statusChanged = input.status !== existing.status;
      const updated: QuoteDocument = {
        ...rebuilt,
        createdBy: existing.createdBy,
        createdByEmail: existing.createdByEmail,
        responsibleUid: existing.responsibleUid,
        updatedAt: now,
        statusHistory: statusChanged
          ? [
              ...existing.statusHistory,
              {
                status: input.status,
                changedAt: now,
                changedBy: actor.displayName || actor.email || actor.uid,
                note: 'Cotización emitida desde borrador',
              },
            ]
          : existing.statusHistory,
      };
      all[idx] = updated;
      writeSandboxQuotes(all);
      return updated;
    });
  }

  async updateQuoteStatus(
    quoteId: string,
    newStatus: QuoteStatus,
    actor: QuoteActor,
    note?: string
  ): Promise<QuoteDocument> {
    return withSandboxLock(async () => {
      const all = readSandboxQuotes();
      const idx = all.findIndex((q) => q.id === quoteId);
      if (idx === -1) throw new Error('No se encontró la cotización.');
      const existing = all[idx];
      if (existing.deletedAt) {
        throw new Error('Esta cotización ya fue eliminada.');
      }
      if (existing.status === newStatus) return existing;

      const now = Date.now();
      const updated: QuoteDocument = {
        ...existing,
        status: newStatus,
        updatedAt: now,
        statusHistory: appendQuoteHistory(existing.statusHistory, {
          status: newStatus,
          changedAt: now,
          changedBy: actor.displayName || actor.email || actor.uid,
          ...(note ? { note } : {}),
        }),
      };
      all[idx] = updated;
      writeSandboxQuotes(all);
      return updated;
    });
  }

  async duplicateQuote(sourceQuoteId: string, actor: QuoteActor): Promise<QuoteDocument> {
    return withSandboxLock(async () => {
      const all = readSandboxQuotes();
      const source = all.find((q) => q.id === sourceQuoteId);
      if (!source) throw new Error('No se encontró la cotización original para duplicar.');

      const todayStr = new Date().toISOString().split('T')[0];
      const draftInput: QuoteDraftInput = {
        issueDate: todayStr,
        responsibleName: actor.displayName || source.responsibleName,
        status: 'Borrador',
        client: { ...source.client },
        commercialConditions: source.commercialConditions ? { ...source.commercialConditions } : undefined,
        eventSchedule: source.eventSchedule ? { ...source.eventSchedule } : undefined,
        items: source.items.map((item) => ({
          ...item,
          id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        })),
        currency: source.currency,
        discountType: source.discountType,
        discountValue: source.discountValue,
        taxEnabled: source.taxEnabled,
        taxLabel: source.taxLabel,
        taxRate: source.taxRate,
        observations: source.observations,
        termsAndConditions: source.termsAndConditions,
      };

      const now = Date.now();
      const counterKey = getDocumentCounterId('cotizacion', todayStr);
      const sequence = allocateSandboxSequence(counterKey);
      const quoteNumber = formatDocumentNumber('cotizacion', sequence, todayStr);
      const id = createUniqueQuoteId();
      const duplicated = buildQuoteDocumentPayload(id, sequence, quoteNumber, draftInput, actor, now);
      duplicated.statusHistory = [
        {
          status: 'Borrador',
          changedAt: now,
          changedBy: actor.displayName || actor.email || actor.uid,
          note: `Duplicada desde ${source.quoteNumber}`,
        },
      ];

      all.unshift(duplicated);
      writeSandboxQuotes(all);
      return duplicated;
    });
  }

  async markQuoteConverted(quoteId: string, eventId: string, actor: QuoteActor): Promise<QuoteDocument> {
    return withSandboxLock(async () => {
      const all = readSandboxQuotes();
      const idx = all.findIndex((q) => q.id === quoteId);
      if (idx === -1) throw new Error('No se encontró la cotización.');
      const existing = all[idx];
      if (existing.deletedAt) {
        throw new Error('Esta cotización ya fue eliminada.');
      }
      if (existing.convertedEventId) {
        throw new Error('Esta cotización ya fue convertida en una reserva.');
      }
      if (existing.status !== 'Aceptada') {
        throw new Error('Solo las cotizaciones Aceptadas pueden convertirse en reserva.');
      }

      const now = Date.now();
      const updated: QuoteDocument = {
        ...existing,
        convertedEventId: eventId,
        convertedAt: now,
        convertedBy: actor.uid,
        updatedAt: now,
        statusHistory: appendQuoteHistory(existing.statusHistory, {
          status: existing.status,
          changedAt: now,
          changedBy: actor.displayName || actor.email || actor.uid,
          note: `Convertida en reserva (${eventId})`,
        }),
      };
      all[idx] = updated;
      writeSandboxQuotes(all);
      return updated;
    });
  }

  async setQuoteArchived(
    quoteId: string,
    archived: boolean,
    actor: QuoteActor
  ): Promise<QuoteDocument> {
    return withSandboxLock(async () => {
      const all = readSandboxQuotes();
      const idx = all.findIndex((q) => q.id === quoteId);
      if (idx === -1) throw new Error('No se encontró la cotización.');
      const existing = all[idx];
      if (existing.deletedAt) {
        throw new Error('No se puede archivar o restaurar una cotización eliminada.');
      }
      if (Boolean(existing.archived) === archived) return existing;

      const now = Date.now();
      const actorLabel = (actor.displayName || actor.email || actor.uid).slice(0, 120);
      const updated: QuoteDocument = {
        ...existing,
        archived,
        archivedAt: now,
        archivedBy: actorLabel,
        archivedByUid: actor.uid,
        updatedAt: now,
        statusHistory: appendQuoteHistory(existing.statusHistory, {
          status: existing.status,
          changedAt: now,
          changedBy: actorLabel,
          note: archived ? 'Cotización archivada' : 'Cotización restaurada al historial activo',
        }),
      };
      all[idx] = updated;
      writeSandboxQuotes(all);
      return updated;
    });
  }

  async softDeleteQuote(quoteId: string, actor: QuoteActor): Promise<QuoteDocument> {
    return withSandboxLock(async () => {
      const all = readSandboxQuotes();
      const idx = all.findIndex((q) => q.id === quoteId);
      if (idx === -1) throw new Error('No se encontró la cotización.');
      const existing = all[idx];
      if (existing.deletedAt) return existing;

      const now = Date.now();
      const actorLabel = (actor.displayName || actor.email || actor.uid).slice(0, 120);
      // Soft-delete preserves traceability and NEVER decrements the monotonic sequence counter
      // nor modifies/deletes any linked receipt.
      const updated: QuoteDocument = {
        ...existing,
        deletedAt: now,
        deletedBy: actorLabel,
        deletedByUid: actor.uid,
        updatedAt: now,
        statusHistory: appendQuoteHistory(existing.statusHistory, {
          status: existing.status,
          changedAt: now,
          changedBy: actorLabel,
          note: 'Eliminación confirmada (registro retirado del historial)',
        }),
      };
      all[idx] = updated;
      writeSandboxQuotes(all);
      return updated;
    });
  }
}

export class FirestoreQuotesRepository implements QuotesRepository {
  private readonly activeDb: Firestore | undefined;
  private readonly activeAuth: Auth | undefined;
  private readonly isDemo: boolean;

  constructor(options?: DocumentRepositoryRuntimeOptions) {
    this.isDemo = Boolean(options?.isDemo);
    if (this.isDemo && (!options?.db || options.db === db)) {
      throw new Error(
        'Bloqueo de seguridad: el repositorio de demostración no puede usar la base de datos de producción.'
      );
    }
    this.activeDb = options?.db ?? db;
    this.activeAuth = options?.auth ?? auth;
  }

  private isActorAuthorized(email?: string | null): boolean {
    const normalized = (email || '').trim().toLowerCase();
    if (!normalized) return false;
    if (this.isDemo) {
      return isDemoEmail(normalized);
    }
    return QUOTES_MODULE_CONFIG.evaluatorEmails.includes(normalized);
  }

  subscribeQuotes(
    actor: QuoteActor,
    onUpdate: (quotes: QuoteDocument[]) => void,
    onError: (err: Error) => void
  ): () => void {
    if (!this.activeDb) {
      onError(new Error('Firestore no está inicializado.'));
      return () => undefined;
    }
    if (!this.isActorAuthorized(actor.email)) {
      onError(new Error('Tu cuenta no está autorizada para acceder a las cotizaciones compartidas.'));
      return () => undefined;
    }
    const path = 'quotes';
    const q = query(collection(this.activeDb, path), orderBy('createdAt', 'desc'), limit(200));
    return onSnapshot(
      q,
      (snapshot) => {
        const results: QuoteDocument[] = [];
        snapshot.forEach((docSnap) => {
          const data = { id: docSnap.id, ...(docSnap.data() as Omit<QuoteDocument, 'id'>) };
          if (!data.deletedAt) results.push(data);
        });
        onUpdate(results);
      },
      (error) => {
        console.error('Firestore Quotes Listener Error:', error);
        const code = (error as { code?: string })?.code;
        if (code === 'permission-denied') {
          onError(
            new Error(
              this.isDemo
                ? 'Permiso denegado en el Firestore demo para /quotes. Verifica que DEMO_firestore.rules esté publicado en tu proyecto demo.'
                : 'Permiso denegado en Firestore para /quotes. Verifica que las reglas actualizadas estén publicadas en tu proyecto de Firebase (juego-impostor-234c7) y que tu correo esté verificado.'
            )
          );
          return;
        }
        onError(error instanceof Error ? error : new Error('Error sincronizando cotizaciones.'));
      }
    );
  }

  async listQuotes(actor: QuoteActor): Promise<QuoteDocument[]> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const path = 'quotes';
    try {
      if (!this.isActorAuthorized(actor.email)) {
        throw new Error('Tu cuenta no está autorizada para consultar cotizaciones compartidas.');
      }
      const q = query(collection(this.activeDb, path), orderBy('createdAt', 'desc'), limit(200));
      const snapshot = await getDocs(q);
      const results: QuoteDocument[] = [];
      snapshot.forEach((docSnap) => {
        const data = { id: docSnap.id, ...(docSnap.data() as Omit<QuoteDocument, 'id'>) };
        if (!data.deletedAt) results.push(data);
      });
      return results;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path, this.activeAuth);
    }
  }

  async createQuote(input: QuoteDraftInput, actor: QuoteActor): Promise<QuoteDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const targetDb = this.activeDb;
    const { year, month } = extractPeriodFromIssueDate(input.issueDate);
    const counterDocId = getDocumentCounterId('cotizacion', input.issueDate);
    const counterRef = doc(targetDb, 'counters', counterDocId);
    const quoteRef = doc(collection(targetDb, 'quotes'));
    const path = `quotes/${quoteRef.id}`;

    try {
      return await runTransaction(targetDb, async (tx) => {
        const counterSnap = await tx.get(counterRef);
        const currentSeq = counterSnap.exists() ? Number(counterSnap.data().lastSequence) || 0 : 0;
        const nextSeq = currentSeq + 1;
        const quoteNumber = formatDocumentNumber('cotizacion', nextSeq, input.issueDate);
        const now = Date.now();
        const payload = buildQuoteDocumentPayload(quoteRef.id, nextSeq, quoteNumber, input, actor, now);

        tx.set(counterRef, {
          year,
          month,
          lastSequence: nextSeq,
          updatedAt: now,
        });
        tx.set(quoteRef, payload);

        return payload;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path, this.activeAuth);
    }
  }

  async updateDraftQuote(quoteId: string, input: QuoteDraftInput, actor: QuoteActor): Promise<QuoteDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const quoteRef = doc(this.activeDb, 'quotes', quoteId);
    const path = `quotes/${quoteId}`;

    try {
      return await runTransaction(this.activeDb, async (tx) => {
        const snap = await tx.get(quoteRef);
        if (!snap.exists()) {
          throw new Error('No se encontró la cotización.');
        }
        const existing = { id: snap.id, ...(snap.data() as Omit<QuoteDocument, 'id'>) };
        if (existing.deletedAt) {
          throw new Error('Esta cotización ya fue eliminada y no puede editarse.');
        }
        if (existing.status !== 'Borrador') {
          throw new Error('Solo se pueden editar cotizaciones en estado Borrador.');
        }

        const now = Date.now();
        const rebuilt = buildQuoteDocumentPayload(
          existing.id,
          existing.sequenceNumber,
          existing.quoteNumber,
          input,
          actor,
          existing.createdAt
        );
        const statusChanged = input.status !== existing.status;
        const newHistory = statusChanged
          ? appendQuoteHistory(existing.statusHistory, {
              status: input.status,
              changedAt: now,
              changedBy: actor.displayName || actor.email || actor.uid,
              note: 'Cotización emitida desde borrador',
            })
          : existing.statusHistory;

        const patch: Record<string, unknown> = {
          issueDate: rebuilt.issueDate,
          responsibleName: rebuilt.responsibleName,
          status: rebuilt.status,
          client: rebuilt.client,
          items: rebuilt.items,
          currency: rebuilt.currency,
          discountType: rebuilt.discountType,
          discountValue: rebuilt.discountValue,
          discountAmount: rebuilt.discountAmount,
          taxEnabled: rebuilt.taxEnabled,
          taxRate: rebuilt.taxRate,
          taxAmount: rebuilt.taxAmount,
          subtotal: rebuilt.subtotal,
          total: rebuilt.total,
          updatedAt: now,
          statusHistory: newHistory,
        };
        if (rebuilt.expirationDate !== undefined) patch.expirationDate = rebuilt.expirationDate;
        if (rebuilt.commercialConditions !== undefined) patch.commercialConditions = rebuilt.commercialConditions;
        if (rebuilt.eventSchedule !== undefined) patch.eventSchedule = rebuilt.eventSchedule;
        if (rebuilt.taxLabel !== undefined) patch.taxLabel = rebuilt.taxLabel;
        if (rebuilt.observations !== undefined) patch.observations = rebuilt.observations;
        if (rebuilt.termsAndConditions !== undefined) patch.termsAndConditions = rebuilt.termsAndConditions;

        const updated: QuoteDocument = {
          ...existing,
          ...rebuilt,
          createdBy: existing.createdBy,
          ...(existing.createdByEmail ? { createdByEmail: existing.createdByEmail } : {}),
          responsibleUid: existing.responsibleUid,
          updatedAt: now,
          statusHistory: newHistory,
        };

        tx.update(quoteRef, patch);
        return updated;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path, this.activeAuth);
    }
  }

  async updateQuoteStatus(
    quoteId: string,
    newStatus: QuoteStatus,
    actor: QuoteActor,
    note?: string
  ): Promise<QuoteDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const quoteRef = doc(this.activeDb, 'quotes', quoteId);
    const path = `quotes/${quoteId}`;

    try {
      return await runTransaction(this.activeDb, async (tx) => {
        const snap = await tx.get(quoteRef);
        if (!snap.exists()) throw new Error('No se encontró la cotización.');
        const existing = { id: snap.id, ...(snap.data() as Omit<QuoteDocument, 'id'>) };
        if (existing.deletedAt) {
          throw new Error('Esta cotización ya fue eliminada.');
        }
        if (existing.status === newStatus) return existing;

        const now = Date.now();
        const newHistory = appendQuoteHistory(existing.statusHistory, {
          status: newStatus,
          changedAt: now,
          changedBy: actor.displayName || actor.email || actor.uid,
          ...(note ? { note } : {}),
        });

        tx.update(quoteRef, {
          status: newStatus,
          updatedAt: now,
          statusHistory: newHistory,
        });

        return {
          ...existing,
          status: newStatus,
          updatedAt: now,
          statusHistory: newHistory,
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path, this.activeAuth);
    }
  }

  async duplicateQuote(sourceQuoteId: string, actor: QuoteActor): Promise<QuoteDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const sourceRef = doc(this.activeDb, 'quotes', sourceQuoteId);
    const todayStr = new Date().toISOString().split('T')[0];
    const { year, month } = extractPeriodFromIssueDate(todayStr);
    const counterDocId = getDocumentCounterId('cotizacion', todayStr);
    const counterRef = doc(this.activeDb, 'counters', counterDocId);
    const targetRef = doc(collection(this.activeDb, 'quotes'));
    const path = `quotes/${targetRef.id}`;

    try {
      return await runTransaction(this.activeDb, async (tx) => {
        const sourceSnap = await tx.get(sourceRef);
        if (!sourceSnap.exists()) throw new Error('No se encontró la cotización original.');
        const source = sourceSnap.data() as QuoteDocument;

        const counterSnap = await tx.get(counterRef);
        const currentSeq = counterSnap.exists() ? Number(counterSnap.data().lastSequence) || 0 : 0;
        const nextSeq = currentSeq + 1;
        const quoteNumber = formatDocumentNumber('cotizacion', nextSeq, todayStr);
        const now = Date.now();

        const draftInput: QuoteDraftInput = {
          issueDate: todayStr,
          responsibleName: actor.displayName || source.responsibleName,
          status: 'Borrador',
          client: { ...source.client },
          commercialConditions: source.commercialConditions ? { ...source.commercialConditions } : undefined,
          eventSchedule: source.eventSchedule ? { ...source.eventSchedule } : undefined,
          items: source.items.map((item) => ({
            ...item,
            id: `item_${now}_${Math.random().toString(36).slice(2, 7)}`,
          })),
          currency: source.currency,
          discountType: source.discountType,
          discountValue: source.discountValue,
          taxEnabled: source.taxEnabled,
          taxLabel: source.taxLabel,
          taxRate: source.taxRate,
          observations: source.observations,
          termsAndConditions: source.termsAndConditions,
        };

        const duplicated = buildQuoteDocumentPayload(targetRef.id, nextSeq, quoteNumber, draftInput, actor, now);
        duplicated.statusHistory = [
          {
            status: 'Borrador',
            changedAt: now,
            changedBy: actor.displayName || actor.email || actor.uid,
            note: `Duplicada desde ${source.quoteNumber}`,
          },
        ];

        tx.set(counterRef, { year, month, lastSequence: nextSeq, updatedAt: now });
        tx.set(targetRef, duplicated);
        return duplicated;
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path, this.activeAuth);
    }
  }

  async markQuoteConverted(quoteId: string, eventId: string, actor: QuoteActor): Promise<QuoteDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const quoteRef = doc(this.activeDb, 'quotes', quoteId);
    const path = `quotes/${quoteId}`;

    try {
      return await runTransaction(this.activeDb, async (tx) => {
        const snap = await tx.get(quoteRef);
        if (!snap.exists()) throw new Error('No se encontró la cotización.');
        const existing = { id: snap.id, ...(snap.data() as Omit<QuoteDocument, 'id'>) };
        if (existing.deletedAt) {
          throw new Error('Esta cotización ya fue eliminada.');
        }
        if (existing.convertedEventId) {
          throw new Error('Esta cotización ya fue convertida en una reserva.');
        }
        if (existing.status !== 'Aceptada') {
          throw new Error('Solo las cotizaciones Aceptadas pueden convertirse en reserva.');
        }

        const now = Date.now();
        const newHistory = appendQuoteHistory(existing.statusHistory, {
          status: existing.status,
          changedAt: now,
          changedBy: actor.displayName || actor.email || actor.uid,
          note: `Convertida en reserva (${eventId})`,
        });

        tx.update(quoteRef, {
          convertedEventId: eventId,
          convertedAt: now,
          convertedBy: actor.uid,
          updatedAt: now,
          statusHistory: newHistory,
        });

        return {
          ...existing,
          convertedEventId: eventId,
          convertedAt: now,
          convertedBy: actor.uid,
          updatedAt: now,
          statusHistory: newHistory,
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path, this.activeAuth);
    }
  }

  async setQuoteArchived(
    quoteId: string,
    archived: boolean,
    actor: QuoteActor
  ): Promise<QuoteDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const quoteRef = doc(this.activeDb, 'quotes', quoteId);
    const path = `quotes/${quoteId}`;

    try {
      return await runTransaction(this.activeDb, async (tx) => {
        const snap = await tx.get(quoteRef);
        if (!snap.exists()) throw new Error('No se encontró la cotización.');
        const existing = { id: snap.id, ...(snap.data() as Omit<QuoteDocument, 'id'>) };
        if (existing.deletedAt) {
          throw new Error('No se puede archivar o restaurar una cotización eliminada.');
        }
        if (Boolean(existing.archived) === archived) return existing;

        const now = Date.now();
        const actorLabel = (actor.displayName || actor.email || actor.uid).slice(0, 120);
        const newHistory = appendQuoteHistory(existing.statusHistory, {
          status: existing.status,
          changedAt: now,
          changedBy: actorLabel,
          note: archived ? 'Cotización archivada' : 'Cotización restaurada al historial activo',
        });

        tx.update(quoteRef, {
          archived,
          archivedAt: now,
          archivedBy: actorLabel,
          archivedByUid: actor.uid,
          updatedAt: now,
          statusHistory: newHistory,
        });

        return {
          ...existing,
          archived,
          archivedAt: now,
          archivedBy: actorLabel,
          archivedByUid: actor.uid,
          updatedAt: now,
          statusHistory: newHistory,
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path, this.activeAuth);
    }
  }

  async softDeleteQuote(quoteId: string, actor: QuoteActor): Promise<QuoteDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const quoteRef = doc(this.activeDb, 'quotes', quoteId);
    const path = `quotes/${quoteId}`;

    try {
      return await runTransaction(this.activeDb, async (tx) => {
        const snap = await tx.get(quoteRef);
        if (!snap.exists()) throw new Error('No se encontró la cotización.');
        const existing = { id: snap.id, ...(snap.data() as Omit<QuoteDocument, 'id'>) };
        if (existing.deletedAt) return existing;

        const now = Date.now();
        const actorLabel = (actor.displayName || actor.email || actor.uid).slice(0, 120);
        const newHistory = appendQuoteHistory(existing.statusHistory, {
          status: existing.status,
          changedAt: now,
          changedBy: actorLabel,
          note: 'Eliminación confirmada (registro retirado del historial)',
        });

        tx.update(quoteRef, {
          deletedAt: now,
          deletedBy: actorLabel,
          deletedByUid: actor.uid,
          updatedAt: now,
          statusHistory: newHistory,
        });

        return {
          ...existing,
          deletedAt: now,
          deletedBy: actorLabel,
          deletedByUid: actor.uid,
          updatedAt: now,
          statusHistory: newHistory,
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path, this.activeAuth);
    }
  }
}

export function getQuotesRepository(options?: DocumentRepositoryRuntimeOptions): QuotesRepository {
  if (options?.isDemo) {
    return new FirestoreQuotesRepository(options);
  }
  return getQuotesStorageMode() === 'firestore'
    ? new FirestoreQuotesRepository(options)
    : new SandboxQuotesRepository();
}

export interface RoomConflictInfo {
  eventId: string;
  eventName: string;
  startTime: string;
  endTime: string;
  reservationStatus?: string;
  itemType?: string;
}

export function findRoomAvailabilityConflicts(
  events: EventData[],
  roomId: string,
  date: string,
  startTime: string,
  endTime: string
): RoomConflictInfo[] {
  if (!roomId || !date || !startTime || !endTime) return [];
  const conflicts: RoomConflictInfo[] = [];

  for (const evt of events) {
    if (evt.itemType === 'recordatorio') continue;
    if (evt.date !== date) continue;
    const evtRoom = getRoomForEvent(evt);
    if (!evtRoom || evtRoom.id !== roomId) continue;
    if (evt.startTime && evt.endTime && startTime < evt.endTime && endTime > evt.startTime) {
      conflicts.push({
        eventId: evt.id,
        eventName: evt.eventName,
        startTime: evt.startTime,
        endTime: evt.endTime,
        reservationStatus: evt.reservationStatus,
        itemType: evt.itemType,
      });
    }
  }

  return conflicts;
}

export function getDisplayQuoteStatus(quote: QuoteDocument): {
  status: QuoteStatus;
  isVisuallyExpired: boolean;
} {
  const pastDue = isQuotePastExpiration(quote);
  return {
    status: quote.status,
    isVisuallyExpired: pastDue && quote.status !== 'Vencida',
  };
}
