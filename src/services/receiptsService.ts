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
import {
  ReceiptDocument,
  ReceiptDraftInput,
  ReceiptStatus,
} from '../types/quotes';
import { calculateQuoteTotals } from '../utils/quoteCalculations';
import {
  extractPeriodFromIssueDate,
  formatDocumentNumber,
  getDocumentCounterId,
} from './documentNumbering';
import { DocumentRepositoryRuntimeOptions, QuoteActor, sanitizeQuoteItems } from './quotesService';

function buildReceiptDocumentPayload(
  id: string,
  sequenceNumber: number,
  receiptNumber: string,
  input: ReceiptDraftInput,
  actor: QuoteActor,
  now: number
): ReceiptDocument {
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
      note: input.status === 'Borrador' ? 'Borrador de recibo creado' : 'Recibo emitido',
    },
  ];

  return {
    id,
    receiptNumber,
    sequenceNumber,
    status: input.status,
    issueDate: input.issueDate,
    responsibleName: input.responsibleName.trim().slice(0, 100),
    responsibleUid: actor.uid,
    client: {
      name: input.client.name.trim().slice(0, 120),
      ...(input.client.address?.trim() ? { address: input.client.address.trim().slice(0, 240) } : {}),
      ...(input.client.taxId?.trim() ? { taxId: input.client.taxId.trim().slice(0, 40) } : {}),
      phone: (input.client.phone || '').trim().slice(0, 40),
      ...(input.client.email?.trim() ? { email: input.client.email.trim().slice(0, 120) } : {}),
      ...(input.client.attention?.trim() ? { attention: input.client.attention.trim().slice(0, 120) } : {}),
    },
    ...(input.commercialInfo &&
    (input.commercialInfo.observationsLabel?.trim() ||
      input.commercialInfo.paymentMode?.trim() ||
      input.commercialInfo.reservationText?.trim())
      ? {
          commercialInfo: {
            ...(input.commercialInfo.observationsLabel?.trim()
              ? { observationsLabel: input.commercialInfo.observationsLabel.trim().slice(0, 240) }
              : {}),
            ...(input.commercialInfo.paymentMode?.trim()
              ? { paymentMode: input.commercialInfo.paymentMode.trim().slice(0, 60) }
              : {}),
            ...(input.commercialInfo.reservationText?.trim()
              ? { reservationText: input.commercialInfo.reservationText.trim().slice(0, 60) }
              : {}),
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
    ...(input.note?.trim() ? { note: input.note.trim().slice(0, 1500) } : {}),
    ...(input.sourceQuoteId?.trim()
      ? { sourceQuoteId: input.sourceQuoteId.trim().slice(0, 128) }
      : {}),
    ...(input.sourceQuoteNumber?.trim()
      ? { sourceQuoteNumber: input.sourceQuoteNumber.trim().slice(0, 40) }
      : {}),
    snapshotVersion: 1,
    createdAt: now,
    updatedAt: now,
    createdBy: actor.uid,
    ...(actor.email ? { createdByEmail: actor.email } : {}),
    statusHistory: initialHistory,
  };
}

function appendReceiptHistory(
  history: ReceiptDocument['statusHistory'],
  entry: ReceiptDocument['statusHistory'][number]
): ReceiptDocument['statusHistory'] {
  if (history.length >= 100) {
    return [history[0], ...history.slice(history.length - 98), entry];
  }
  return [...history, entry];
}

export interface ReceiptsRepository {
  listReceipts(actor: QuoteActor): Promise<ReceiptDocument[]>;
  subscribeReceipts?(
    actor: QuoteActor,
    onUpdate: (receipts: ReceiptDocument[]) => void,
    onError: (err: Error) => void
  ): () => void;
  createReceipt(input: ReceiptDraftInput, actor: QuoteActor): Promise<ReceiptDocument>;
  updateDraftReceipt(receiptId: string, input: ReceiptDraftInput, actor: QuoteActor): Promise<ReceiptDocument>;
  updateReceiptStatus(receiptId: string, newStatus: ReceiptStatus, actor: QuoteActor, note?: string): Promise<ReceiptDocument>;
  duplicateReceipt(sourceReceiptId: string, actor: QuoteActor): Promise<ReceiptDocument>;
  setReceiptArchived(receiptId: string, archived: boolean, actor: QuoteActor): Promise<ReceiptDocument>;
  softDeleteReceipt(receiptId: string, actor: QuoteActor): Promise<ReceiptDocument>;
}

const SANDBOX_RECEIPTS_KEY = 'zona_coworking_receipts_sandbox_v1';
const SANDBOX_SHARED_COUNTER_KEY = 'zona_coworking_quotes_counter_v1';
const SANDBOX_RECEIPTS_COUNTER_KEY = 'zona_coworking_receipts_counter_v1';

let sandboxReceiptsMutex: Promise<unknown> = Promise.resolve();

function withSandboxReceiptsLock<T>(task: () => Promise<T>): Promise<T> {
  const next = sandboxReceiptsMutex.then(task, task);
  sandboxReceiptsMutex = next.catch(() => undefined);
  return next;
}

function readSandboxReceipts(): ReceiptDocument[] {
  try {
    const raw = localStorage.getItem(SANDBOX_RECEIPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSandboxReceipts(receipts: ReceiptDocument[]): void {
  localStorage.setItem(SANDBOX_RECEIPTS_KEY, JSON.stringify(receipts));
}

function allocateSandboxReceiptSequence(counterKey: string): number {
  const storageKey =
    QUOTES_MODULE_CONFIG.numbering.sequenceScope === 'shared'
      ? SANDBOX_SHARED_COUNTER_KEY
      : SANDBOX_RECEIPTS_COUNTER_KEY;
  try {
    const raw = localStorage.getItem(storageKey);
    const counters: Record<string, number> = raw ? JSON.parse(raw) : {};
    const current = Number(counters[counterKey]) || 0;
    const nextSeq = current + 1;
    counters[counterKey] = nextSeq;
    localStorage.setItem(storageKey, JSON.stringify(counters));
    return nextSeq;
  } catch {
    return Date.now() % 10000;
  }
}

function createUniqueReceiptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `r_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  return `r_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Repositorio sandbox completamente aislado en localStorage.
 * NUNCA escribe en Firestore ni afecta métricas, pagos o reservas reales.
 */
export class SandboxReceiptsRepository implements ReceiptsRepository {
  async listReceipts(): Promise<ReceiptDocument[]> {
    const receipts = readSandboxReceipts();
    return receipts.filter((r) => !r.deletedAt).sort((a, b) => b.createdAt - a.createdAt);
  }

  async createReceipt(input: ReceiptDraftInput, actor: QuoteActor): Promise<ReceiptDocument> {
    return withSandboxReceiptsLock(async () => {
      const now = Date.now();
      const counterKey = getDocumentCounterId('recibo', input.issueDate);
      const sequence = allocateSandboxReceiptSequence(counterKey);
      const receiptNumber = formatDocumentNumber('recibo', sequence, input.issueDate);
      const id = createUniqueReceiptId();
      const newDoc = buildReceiptDocumentPayload(id, sequence, receiptNumber, input, actor, now);

      const all = readSandboxReceipts();
      all.unshift(newDoc);
      writeSandboxReceipts(all);
      return newDoc;
    });
  }

  async updateDraftReceipt(
    receiptId: string,
    input: ReceiptDraftInput,
    actor: QuoteActor
  ): Promise<ReceiptDocument> {
    return withSandboxReceiptsLock(async () => {
      const all = readSandboxReceipts();
      const idx = all.findIndex((r) => r.id === receiptId);
      if (idx === -1) throw new Error('No se encontró el recibo solicitado.');
      const existing = all[idx];
      if (existing.deletedAt) {
        throw new Error('Este recibo ya fue eliminado y no puede editarse.');
      }
      if (existing.status !== 'Borrador') {
        throw new Error('Solo se pueden editar recibos en estado Borrador. Para corregir uno emitido, duplícalo.');
      }

      const now = Date.now();
      // Preserva permanentemente el número correlativo y la secuencia asignados al crearse
      const rebuilt = buildReceiptDocumentPayload(
        existing.id,
        existing.sequenceNumber,
        existing.receiptNumber,
        input,
        actor,
        existing.createdAt
      );
      const statusChanged = input.status !== existing.status;
      const updated: ReceiptDocument = {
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
                note: 'Recibo emitido desde borrador',
              },
            ]
          : existing.statusHistory,
      };
      all[idx] = updated;
      writeSandboxReceipts(all);
      return updated;
    });
  }

  async updateReceiptStatus(
    receiptId: string,
    newStatus: ReceiptStatus,
    actor: QuoteActor,
    note?: string
  ): Promise<ReceiptDocument> {
    return withSandboxReceiptsLock(async () => {
      const all = readSandboxReceipts();
      const idx = all.findIndex((r) => r.id === receiptId);
      if (idx === -1) throw new Error('No se encontró el recibo.');
      const existing = all[idx];
      if (existing.deletedAt) {
        throw new Error('Este recibo ya fue eliminado.');
      }
      if (existing.status === newStatus) return existing;

      const now = Date.now();
      const updated: ReceiptDocument = {
        ...existing,
        status: newStatus,
        updatedAt: now,
        statusHistory: appendReceiptHistory(existing.statusHistory, {
          status: newStatus,
          changedAt: now,
          changedBy: actor.displayName || actor.email || actor.uid,
          ...(note ? { note } : {}),
        }),
      };
      all[idx] = updated;
      writeSandboxReceipts(all);
      return updated;
    });
  }

  async duplicateReceipt(sourceReceiptId: string, actor: QuoteActor): Promise<ReceiptDocument> {
    return withSandboxReceiptsLock(async () => {
      const all = readSandboxReceipts();
      const source = all.find((r) => r.id === sourceReceiptId);
      if (!source) throw new Error('No se encontró el recibo original para duplicar.');

      const todayStr = new Date().toISOString().split('T')[0];
      const draftInput: ReceiptDraftInput = {
        issueDate: todayStr,
        responsibleName: actor.displayName || source.responsibleName,
        status: 'Borrador',
        client: { ...source.client },
        commercialInfo: source.commercialInfo ? { ...source.commercialInfo } : undefined,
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
        note: source.note,
        sourceQuoteId: source.sourceQuoteId,
        sourceQuoteNumber: source.sourceQuoteNumber,
      };

      const now = Date.now();
      const counterKey = getDocumentCounterId('recibo', todayStr);
      const sequence = allocateSandboxReceiptSequence(counterKey);
      const receiptNumber = formatDocumentNumber('recibo', sequence, todayStr);
      const id = createUniqueReceiptId();
      const duplicated = buildReceiptDocumentPayload(id, sequence, receiptNumber, draftInput, actor, now);
      duplicated.statusHistory = [
        {
          status: 'Borrador',
          changedAt: now,
          changedBy: actor.displayName || actor.email || actor.uid,
          note: `Duplicado desde recibo ${source.receiptNumber}`,
        },
      ];

      all.unshift(duplicated);
      writeSandboxReceipts(all);
      return duplicated;
    });
  }

  async setReceiptArchived(
    receiptId: string,
    archived: boolean,
    actor: QuoteActor
  ): Promise<ReceiptDocument> {
    return withSandboxReceiptsLock(async () => {
      const all = readSandboxReceipts();
      const idx = all.findIndex((r) => r.id === receiptId);
      if (idx === -1) throw new Error('No se encontró el recibo.');
      const existing = all[idx];
      if (existing.deletedAt) {
        throw new Error('No se puede archivar o restaurar un recibo eliminado.');
      }
      if (Boolean(existing.archived) === archived) return existing;

      const now = Date.now();
      const actorLabel = (actor.displayName || actor.email || actor.uid).slice(0, 120);
      const updated: ReceiptDocument = {
        ...existing,
        archived,
        archivedAt: now,
        archivedBy: actorLabel,
        archivedByUid: actor.uid,
        updatedAt: now,
        statusHistory: appendReceiptHistory(existing.statusHistory, {
          status: existing.status,
          changedAt: now,
          changedBy: actorLabel,
          note: archived ? 'Recibo archivado' : 'Recibo restaurado al historial activo',
        }),
      };
      all[idx] = updated;
      writeSandboxReceipts(all);
      return updated;
    });
  }

  async softDeleteReceipt(receiptId: string, actor: QuoteActor): Promise<ReceiptDocument> {
    return withSandboxReceiptsLock(async () => {
      const all = readSandboxReceipts();
      const idx = all.findIndex((r) => r.id === receiptId);
      if (idx === -1) throw new Error('No se encontró el recibo.');
      const existing = all[idx];
      if (existing.deletedAt) return existing;

      const now = Date.now();
      const actorLabel = (actor.displayName || actor.email || actor.uid).slice(0, 120);
      // Soft-delete preserves traceability and NEVER decrements the monotonic sequence counter
      // nor modifies/deletes any source quote.
      const updated: ReceiptDocument = {
        ...existing,
        deletedAt: now,
        deletedBy: actorLabel,
        deletedByUid: actor.uid,
        updatedAt: now,
        statusHistory: appendReceiptHistory(existing.statusHistory, {
          status: existing.status,
          changedAt: now,
          changedBy: actorLabel,
          note: 'Eliminación confirmada con verificación ELIMINAR (registro retirado del historial)',
        }),
      };
      all[idx] = updated;
      writeSandboxReceipts(all);
      return updated;
    });
  }
}

export class FirestoreReceiptsRepository implements ReceiptsRepository {
  private readonly activeDb: Firestore | undefined;
  private readonly activeAuth: Auth | undefined;
  private readonly isDemo: boolean;

  constructor(options?: DocumentRepositoryRuntimeOptions) {
    this.isDemo = Boolean(options?.isDemo);
    if (this.isDemo && (!options?.db || options.db === db)) {
      throw new Error(
        'Bloqueo de seguridad: el repositorio de recibos demo no puede usar la base de datos de producción.'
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

  subscribeReceipts(
    actor: QuoteActor,
    onUpdate: (receipts: ReceiptDocument[]) => void,
    onError: (err: Error) => void
  ): () => void {
    if (!this.activeDb) {
      onError(new Error('Firestore no está inicializado.'));
      return () => undefined;
    }
    if (!this.isActorAuthorized(actor.email)) {
      onError(new Error('Tu cuenta no está autorizada para acceder a los recibos compartidos.'));
      return () => undefined;
    }
    const path = 'receipts';
    const q = query(collection(this.activeDb, path), orderBy('createdAt', 'desc'), limit(200));
    return onSnapshot(
      q,
      (snapshot) => {
        const results: ReceiptDocument[] = [];
        snapshot.forEach((docSnap) => {
          const data = { id: docSnap.id, ...(docSnap.data() as Omit<ReceiptDocument, 'id'>) };
          if (!data.deletedAt) results.push(data);
        });
        onUpdate(results);
      },
      (error) => {
        console.error('Firestore Receipts Listener Error:', error);
        const code = (error as { code?: string })?.code;
        if (code === 'permission-denied') {
          onError(
            new Error(
              this.isDemo
                ? 'Permiso denegado en el Firestore demo para /receipts. Verifica que DEMO_firestore.rules esté publicado en tu proyecto demo.'
                : 'Permiso denegado en Firestore para /receipts. Verifica que las reglas actualizadas estén publicadas en tu proyecto de Firebase (juego-impostor-234c7) y que tu correo esté verificado.'
            )
          );
          return;
        }
        onError(error instanceof Error ? error : new Error('Error sincronizando recibos.'));
      }
    );
  }

  async listReceipts(actor: QuoteActor): Promise<ReceiptDocument[]> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const path = 'receipts';
    if (!this.isActorAuthorized(actor.email)) {
      throw new Error('Tu cuenta no está autorizada para consultar recibos compartidos.');
    }
    const q = query(collection(this.activeDb, path), orderBy('createdAt', 'desc'), limit(200));
    const snapshot = await getDocs(q);
    const results: ReceiptDocument[] = [];
    snapshot.forEach((docSnap) => {
      const data = { id: docSnap.id, ...(docSnap.data() as Omit<ReceiptDocument, 'id'>) };
      if (!data.deletedAt) results.push(data);
    });
    return results;
  }

  async createReceipt(input: ReceiptDraftInput, actor: QuoteActor): Promise<ReceiptDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const targetDb = this.activeDb;
    const { year, month } = extractPeriodFromIssueDate(input.issueDate);
    const counterDocId = getDocumentCounterId('recibo', input.issueDate);
    const counterRef = doc(targetDb, 'counters', counterDocId);
    const receiptRef = doc(collection(targetDb, 'receipts'));

    return runTransaction(targetDb, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const currentSeq = counterSnap.exists() ? Number(counterSnap.data().lastSequence) || 0 : 0;
      const nextSeq = currentSeq + 1;
      const receiptNumber = formatDocumentNumber('recibo', nextSeq, input.issueDate);
      const now = Date.now();
      const payload = buildReceiptDocumentPayload(receiptRef.id, nextSeq, receiptNumber, input, actor, now);

      tx.set(counterRef, {
        year,
        month,
        lastSequence: nextSeq,
        updatedAt: now,
      });
      tx.set(receiptRef, payload);
      return payload;
    });
  }

  async updateDraftReceipt(
    receiptId: string,
    input: ReceiptDraftInput,
    actor: QuoteActor
  ): Promise<ReceiptDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const receiptRef = doc(this.activeDb, 'receipts', receiptId);

    return runTransaction(this.activeDb, async (tx) => {
      const snap = await tx.get(receiptRef);
      if (!snap.exists()) throw new Error('No se encontró el recibo.');
      const existing = { id: snap.id, ...(snap.data() as Omit<ReceiptDocument, 'id'>) };
      if (existing.deletedAt) {
        throw new Error('Este recibo ya fue eliminado y no puede editarse.');
      }
      if (existing.status !== 'Borrador') {
        throw new Error('Solo se pueden editar recibos en estado Borrador.');
      }

      const now = Date.now();
      const rebuilt = buildReceiptDocumentPayload(
        existing.id,
        existing.sequenceNumber,
        existing.receiptNumber,
        input,
        actor,
        existing.createdAt
      );
      const statusChanged = input.status !== existing.status;
      const newHistory = statusChanged
        ? appendReceiptHistory(existing.statusHistory, {
            status: input.status,
            changedAt: now,
            changedBy: actor.displayName || actor.email || actor.uid,
            note: 'Recibo emitido desde borrador',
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
      if (rebuilt.commercialInfo !== undefined) patch.commercialInfo = rebuilt.commercialInfo;
      if (rebuilt.taxLabel !== undefined) patch.taxLabel = rebuilt.taxLabel;
      if (rebuilt.note !== undefined) patch.note = rebuilt.note;
      if (rebuilt.sourceQuoteId !== undefined) patch.sourceQuoteId = rebuilt.sourceQuoteId;
      if (rebuilt.sourceQuoteNumber !== undefined) patch.sourceQuoteNumber = rebuilt.sourceQuoteNumber;

      const updated: ReceiptDocument = {
        ...existing,
        ...rebuilt,
        createdBy: existing.createdBy,
        ...(existing.createdByEmail ? { createdByEmail: existing.createdByEmail } : {}),
        responsibleUid: existing.responsibleUid,
        updatedAt: now,
        statusHistory: newHistory,
      };

      tx.update(receiptRef, patch);
      return updated;
    });
  }

  async updateReceiptStatus(
    receiptId: string,
    newStatus: ReceiptStatus,
    actor: QuoteActor,
    note?: string
  ): Promise<ReceiptDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const receiptRef = doc(this.activeDb, 'receipts', receiptId);

    return runTransaction(this.activeDb, async (tx) => {
      const snap = await tx.get(receiptRef);
      if (!snap.exists()) throw new Error('No se encontró el recibo.');
      const existing = { id: snap.id, ...(snap.data() as Omit<ReceiptDocument, 'id'>) };
      if (existing.deletedAt) {
        throw new Error('Este recibo ya fue eliminado.');
      }
      if (existing.status === newStatus) return existing;

      const now = Date.now();
      const newHistory = appendReceiptHistory(existing.statusHistory, {
        status: newStatus,
        changedAt: now,
        changedBy: actor.displayName || actor.email || actor.uid,
        ...(note ? { note } : {}),
      });

      tx.update(receiptRef, {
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
  }

  async duplicateReceipt(sourceReceiptId: string, actor: QuoteActor): Promise<ReceiptDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const sourceRef = doc(this.activeDb, 'receipts', sourceReceiptId);
    const todayStr = new Date().toISOString().split('T')[0];
    const { year, month } = extractPeriodFromIssueDate(todayStr);
    const counterDocId = getDocumentCounterId('recibo', todayStr);
    const counterRef = doc(this.activeDb, 'counters', counterDocId);
    const targetRef = doc(collection(this.activeDb, 'receipts'));

    return runTransaction(this.activeDb, async (tx) => {
      const sourceSnap = await tx.get(sourceRef);
      if (!sourceSnap.exists()) throw new Error('No se encontró el recibo original.');
      const source = sourceSnap.data() as ReceiptDocument;

      const counterSnap = await tx.get(counterRef);
      const currentSeq = counterSnap.exists() ? Number(counterSnap.data().lastSequence) || 0 : 0;
      const nextSeq = currentSeq + 1;
      const receiptNumber = formatDocumentNumber('recibo', nextSeq, todayStr);
      const now = Date.now();

      const draftInput: ReceiptDraftInput = {
        issueDate: todayStr,
        responsibleName: actor.displayName || source.responsibleName,
        status: 'Borrador',
        client: { ...source.client },
        commercialInfo: source.commercialInfo ? { ...source.commercialInfo } : undefined,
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
        note: source.note,
        sourceQuoteId: source.sourceQuoteId,
        sourceQuoteNumber: source.sourceQuoteNumber,
      };

      const duplicated = buildReceiptDocumentPayload(targetRef.id, nextSeq, receiptNumber, draftInput, actor, now);
      duplicated.statusHistory = [
        {
          status: 'Borrador',
          changedAt: now,
          changedBy: actor.displayName || actor.email || actor.uid,
          note: `Duplicado desde recibo ${source.receiptNumber}`,
        },
      ];

      tx.set(counterRef, { year, month, lastSequence: nextSeq, updatedAt: now });
      tx.set(targetRef, duplicated);
      return duplicated;
    });
  }

  async setReceiptArchived(
    receiptId: string,
    archived: boolean,
    actor: QuoteActor
  ): Promise<ReceiptDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const receiptRef = doc(this.activeDb, 'receipts', receiptId);

    return runTransaction(this.activeDb, async (tx) => {
      const snap = await tx.get(receiptRef);
      if (!snap.exists()) throw new Error('No se encontró el recibo.');
      const existing = { id: snap.id, ...(snap.data() as Omit<ReceiptDocument, 'id'>) };
      if (existing.deletedAt) {
        throw new Error('No se puede archivar o restaurar un recibo eliminado.');
      }
      if (Boolean(existing.archived) === archived) return existing;

      const now = Date.now();
      const actorLabel = (actor.displayName || actor.email || actor.uid).slice(0, 120);
      const newHistory = appendReceiptHistory(existing.statusHistory, {
        status: existing.status,
        changedAt: now,
        changedBy: actorLabel,
        note: archived ? 'Recibo archivado' : 'Recibo restaurado al historial activo',
      });

      tx.update(receiptRef, {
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
  }

  async softDeleteReceipt(receiptId: string, actor: QuoteActor): Promise<ReceiptDocument> {
    if (!this.activeDb) throw new Error('Firestore no está inicializado.');
    const receiptRef = doc(this.activeDb, 'receipts', receiptId);

    return runTransaction(this.activeDb, async (tx) => {
      const snap = await tx.get(receiptRef);
      if (!snap.exists()) throw new Error('No se encontró el recibo.');
      const existing = { id: snap.id, ...(snap.data() as Omit<ReceiptDocument, 'id'>) };
      if (existing.deletedAt) return existing;

      const now = Date.now();
      const actorLabel = (actor.displayName || actor.email || actor.uid).slice(0, 120);
      const newHistory = appendReceiptHistory(existing.statusHistory, {
        status: existing.status,
        changedAt: now,
        changedBy: actorLabel,
        note: 'Eliminación confirmada con verificación ELIMINAR (registro retirado del historial)',
      });

      tx.update(receiptRef, {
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
  }
}

export function getReceiptsRepository(options?: DocumentRepositoryRuntimeOptions): ReceiptsRepository {
  void auth;
  if (options?.isDemo) {
    return new FirestoreReceiptsRepository(options);
  }
  return getQuotesStorageMode() === 'firestore'
    ? new FirestoreReceiptsRepository(options)
    : new SandboxReceiptsRepository();
}
