import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  Eye,
  FileEdit,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import Swal from 'sweetalert2';
import {
  RECEIPT_STATUSES,
  ReceiptDocument,
  ReceiptDraftInput,
  ReceiptStatus,
} from '../../types/quotes';
import { downloadReceiptPdf } from '../../services/pdf/receiptPdfGenerator';
import { getReceiptsRepository } from '../../services/receiptsService';
import { QuoteActor } from '../../services/quotesService';
import { useDemoRuntime } from '../../demo/DemoRuntimeContext';
import { matchesDocumentSearch } from '../../utils/documentSearch';
import { formatQuoteMoney } from '../../utils/quoteCalculations';
import { DocumentDeleteModal } from '../documents/DocumentDeleteModal';
import { ReceiptDetailModal } from './ReceiptDetailModal';
import { ReceiptFormModal } from './ReceiptFormModal';
import { ReceiptStatusBadge } from './ReceiptStatusBadge';

interface Props {
  user: User;
  userDisplayName?: string;
  openNewTrigger?: number;
  onCountChange?: (count: number) => void;
  onReceiptsLoaded?: (receipts: ReceiptDocument[]) => void;
  initialPrefill?: ReceiptDraftInput | null;
  onClearPrefill?: () => void;
  openReceiptId?: string | null;
  onClearOpenReceipt?: () => void;
  onViewSourceQuote?: (sourceQuoteId?: string, sourceQuoteNumber?: string) => void;
}

export function ReceiptsHistoryPanel({
  user,
  userDisplayName,
  openNewTrigger = 0,
  onCountChange,
  onReceiptsLoaded,
  initialPrefill,
  onClearPrefill,
  openReceiptId,
  onClearOpenReceipt,
  onViewSourceQuote,
}: Props) {
  const demoRuntime = useDemoRuntime();
  const repository = useMemo(
    () =>
      demoRuntime?.isDemo
        ? getReceiptsRepository({ db: demoRuntime.db, auth: demoRuntime.auth, isDemo: true })
        : getReceiptsRepository(),
    [demoRuntime?.isDemo, demoRuntime?.db, demoRuntime?.auth]
  );

  const actor: QuoteActor = useMemo(
    () => ({
      uid: user.uid,
      email: user.email,
      displayName: userDisplayName || user.displayName || user.email || 'Staff Zona Coworking',
    }),
    [user.uid, user.email, user.displayName, userDisplayName]
  );

  const [receipts, setReceipts] = useState<ReceiptDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [archiveView, setArchiveView] = useState<'activos' | 'archivados'>('activos');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | ReceiptStatus>('Todos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Modals & double-click guard
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<ReceiptDocument | null>(null);
  const [activePrefill, setActivePrefill] = useState<ReceiptDraftInput | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptDocument | null>(null);
  const [pendingDeleteReceipt, setPendingDeleteReceipt] = useState<ReceiptDocument | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  const usesLiveSync = Boolean(repository.subscribeReceipts);
  const [syncRetryKey, setSyncRetryKey] = useState(0);
  const onCountChangeRef = useRef(onCountChange);
  const onReceiptsLoadedRef = useRef(onReceiptsLoaded);
  useEffect(() => {
    onCountChangeRef.current = onCountChange;
    onReceiptsLoadedRef.current = onReceiptsLoaded;
  }, [onCountChange, onReceiptsLoaded]);

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await repository.listReceipts(actor);
      setReceipts(list);
      onCountChangeRef.current?.(list.length);
      onReceiptsLoadedRef.current?.(list);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'No fue posible cargar los recibos.'
      );
    } finally {
      setLoading(false);
    }
  }, [repository, actor]);

  useEffect(() => {
    if (repository.subscribeReceipts) {
      setLoading(true);
      setLoadError(null);
      const unsubscribe = repository.subscribeReceipts(
        actor,
        (list) => {
          setReceipts(list);
          onCountChangeRef.current?.(list.length);
          onReceiptsLoadedRef.current?.(list);
          setSelectedReceipt((prev) =>
            prev ? list.find((item) => item.id === prev.id) ?? null : null
          );
          setLoadError(null);
          setLoading(false);
        },
        (err) => {
          setLoadError(err.message || 'No fue posible cargar los recibos.');
          setLoading(false);
        }
      );
      return unsubscribe;
    }
    loadReceipts();
    return undefined;
  }, [repository, actor, loadReceipts, syncRetryKey]);

  useEffect(() => {
    if (openNewTrigger > 0) {
      setEditingDraft(null);
      setActivePrefill(null);
      setIsFormOpen(true);
    }
  }, [openNewTrigger]);

  useEffect(() => {
    if (initialPrefill) {
      setEditingDraft(null);
      setActivePrefill(initialPrefill);
      setSelectedReceipt(null);
      setIsFormOpen(true);
      onClearPrefill?.();
    }
  }, [initialPrefill, onClearPrefill]);

  useEffect(() => {
    if (!openReceiptId || receipts.length === 0) return;
    const match = receipts.find((r) => r.id === openReceiptId);
    if (match) {
      setArchiveView(match.archived ? 'archivados' : 'activos');
      setIsFormOpen(false);
      setSelectedReceipt(match);
      onClearOpenReceipt?.();
    }
  }, [openReceiptId, receipts, onClearOpenReceipt]);

  const activeReceipts = useMemo(() => receipts.filter((r) => !r.archived), [receipts]);
  const archivedReceipts = useMemo(() => receipts.filter((r) => Boolean(r.archived)), [receipts]);
  const scopedReceipts = archiveView === 'archivados' ? archivedReceipts : activeReceipts;

  const filteredReceipts = useMemo(() => {
    return scopedReceipts.filter((item) => {
      if (statusFilter !== 'Todos' && item.status !== statusFilter) return false;
      if (dateFrom && item.issueDate < dateFrom) return false;
      if (dateTo && item.issueDate > dateTo) return false;
      if (
        !matchesDocumentSearch(
          {
            documentNumber: item.receiptNumber,
            clientName: item.client.name,
            clientAttention: item.client.attention,
          },
          searchTerm
        )
      ) {
        return false;
      }
      return true;
    });
  }, [scopedReceipts, searchTerm, statusFilter, dateFrom, dateTo]);

  const summary = useMemo(() => {
    return activeReceipts.reduce(
      (acc, r) => {
        acc.total += 1;
        if (r.status === 'Borrador') acc.drafts += 1;
        else if (r.status === 'Emitido') acc.issued += 1;
        else if (r.status === 'Anulado') acc.voided += 1;
        return acc;
      },
      { total: 0, drafts: 0, issued: 0, voided: 0 }
    );
  }, [activeReceipts]);

  const handleSaveReceipt = async (input: ReceiptDraftInput) => {
    try {
      const saved = input.id
        ? await repository.updateDraftReceipt(input.id, input, actor)
        : await repository.createReceipt(input, actor);
      if (!usesLiveSync) await loadReceipts();
      setIsFormOpen(false);
      setEditingDraft(null);
      setActivePrefill(null);
      setSelectedReceipt(saved);

      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: input.id
          ? `Recibo ${saved.receiptNumber} actualizado`
          : `Recibo ${saved.receiptNumber} creado`,
        showConfirmButton: false,
        timer: 2500,
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al guardar',
        text: err instanceof Error ? err.message : 'No se pudo guardar el recibo.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    }
  };

  const handleDuplicate = async (receipt: ReceiptDocument) => {
    try {
      const copy = await repository.duplicateReceipt(receipt.id, actor);
      if (!usesLiveSync) await loadReceipts();
      setSelectedReceipt(copy);
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: `Duplicado como borrador (${copy.receiptNumber})`,
        showConfirmButton: false,
        timer: 2500,
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al duplicar',
        text: err instanceof Error ? err.message : 'No se pudo duplicar el recibo.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    }
  };

  const handleChangeStatus = async (receiptId: string, newStatus: ReceiptStatus) => {
    try {
      const updated = await repository.updateReceiptStatus(receiptId, newStatus, actor);
      if (!usesLiveSync) await loadReceipts();
      setSelectedReceipt(updated);
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: `Estado actualizado a ${newStatus}`,
        showConfirmButton: false,
        timer: 2200,
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al actualizar estado',
        text: err instanceof Error ? err.message : 'No se pudo actualizar el estado.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    }
  };

  const handleDownloadPdf = async (receipt: ReceiptDocument) => {
    try {
      await downloadReceiptPdf(receipt);
    } catch (err) {
      Swal.fire({
        title: 'Error al generar PDF',
        text: err instanceof Error ? err.message : 'No se pudo generar el PDF del recibo.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    }
  };

  const handleToggleArchive = async (receipt: ReceiptDocument) => {
    if (busyDocId) return;
    const nextArchived = !receipt.archived;

    if (nextArchived) {
      const confirm = await Swal.fire({
        title: `¿Archivar recibo ${receipt.receiptNumber}?`,
        text: 'El recibo se guardará en Archivados con todos sus montos e historial intactos. No se eliminará ni afectará ninguna cotización.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Sí, archivar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#182865',
        cancelButtonColor: '#64748b',
      });
      if (!confirm.isConfirmed) return;
    }

    setBusyDocId(receipt.id);
    try {
      const updated = await repository.setReceiptArchived(receipt.id, nextArchived, actor);
      if (!usesLiveSync) await loadReceipts();
      setSelectedReceipt((prev) => (prev && prev.id === updated.id ? updated : prev));
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: nextArchived
          ? `Recibo ${updated.receiptNumber} archivado`
          : `Recibo ${updated.receiptNumber} restaurado`,
        showConfirmButton: false,
        timer: 2400,
      });
    } catch (err) {
      Swal.fire({
        title: nextArchived ? 'Error al archivar' : 'Error al restaurar',
        text: err instanceof Error ? err.message : 'No se pudo completar la acción.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleConfirmDeleteReceipt = async () => {
    if (!pendingDeleteReceipt || busyDocId) return;
    const target = pendingDeleteReceipt;
    setBusyDocId(target.id);
    try {
      await repository.softDeleteReceipt(target.id, actor);
      if (!usesLiveSync) await loadReceipts();
      setPendingDeleteReceipt(null);
      setSelectedReceipt((prev) => (prev && prev.id === target.id ? null : prev));
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: `Recibo ${target.receiptNumber} eliminado`,
        showConfirmButton: false,
        timer: 2800,
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al eliminar',
        text: err instanceof Error ? err.message : 'No se pudo eliminar el recibo.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const hasActiveFilters = Boolean(searchTerm || statusFilter !== 'Todos' || dateFrom || dateTo);

  return (
    <div className="space-y-5">
      {/* Header row inside panel */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-display font-bold text-[#182865]">
            Historial de Recibos
          </h2>
          <p className="text-xs text-slate-500">
            Registro independiente de recibos en PDF · No marca pagos ni reservas en la agenda
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingDraft(null);
            setActivePrefill(null);
            setIsFormOpen(true);
          }}
          className="px-4 py-2 min-h-[44px] sm:min-h-[42px] bg-[#FF9305] hover:bg-[#e58404] text-white rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm shadow-orange-500/20 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus size={16} />
          <span>Nuevo recibo</span>
        </button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/90">
          <span className="text-xs font-semibold text-slate-500 block">Total Recibos</span>
          <span className="text-xl font-extrabold text-[#182865] tabular-nums mt-0.5 block">
            {summary.total}
          </span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/90">
          <span className="text-xs font-semibold text-slate-500 block">Borradores</span>
          <span className="text-xl font-extrabold text-slate-700 tabular-nums mt-0.5 block">
            {summary.drafts}
          </span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/90">
          <span className="text-xs font-semibold text-slate-500 block">Emitidos</span>
          <span className="text-xl font-extrabold text-emerald-700 tabular-nums mt-0.5 block">
            {summary.issued}
          </span>
        </div>
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200/90">
          <span className="text-xs font-semibold text-slate-500 block">Anulados</span>
          <span className="text-xl font-extrabold text-rose-700 tabular-nums mt-0.5 block">
            {summary.voided}
          </span>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200/90 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/80 gap-1">
            <button
              type="button"
              onClick={() => setArchiveView('activos')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                archiveView === 'activos'
                  ? 'bg-[#182865] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#182865]'
              }`}
            >
              <span>Activos</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] tabular-nums ${
                  archiveView === 'activos' ? 'bg-white/15 text-white' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {activeReceipts.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setArchiveView('archivados')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                archiveView === 'archivados'
                  ? 'bg-[#182865] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#182865]'
              }`}
            >
              <Archive size={13} />
              <span>Archivados</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] tabular-nums ${
                  archiveView === 'archivados' ? 'bg-white/15 text-white' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {archivedReceipts.length}
              </span>
            </button>
          </div>
          {archiveView === 'archivados' && (
            <span className="text-[11px] font-medium text-slate-500">
              Los recibos archivados conservan intactos sus montos e historial
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-12 md:items-end gap-2.5 sm:gap-3">
          <div className="md:col-span-5 relative">
            <Search size={16} className="absolute left-3.5 top-3.5 sm:top-3 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por número, cliente o atención..."
              aria-label="Buscar recibos por número, cliente o persona de atención"
              className="w-full pl-10 pr-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#182865]/20"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'Todos' | ReceiptStatus)}
              className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-700"
            >
              <option value="Todos">Todos los estados</option>
              {RECEIPT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 md:contents gap-2.5">
            <div className="md:col-span-2">
              <label
                htmlFor="receipts-date-from"
                className="text-[11px] font-bold text-slate-600 block mb-1"
              >
                Desde
              </label>
              <input
                id="receipts-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                title="Desde fecha"
                className="w-full px-2.5 sm:px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-medium text-slate-700"
              />
            </div>

            <div className="md:col-span-2 flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="receipts-date-to"
                  className="text-[11px] font-bold text-slate-600 block mb-1"
                >
                  Hasta
                </label>
                <input
                  id="receipts-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  title="Hasta fecha"
                  className="w-full px-2.5 sm:px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-medium text-slate-700"
                />
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('Todos');
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="hidden md:flex px-2.5 h-10 rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 items-center justify-center shrink-0 cursor-pointer"
                  title="Limpiar filtros"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('Todos');
                setDateFrom('');
                setDateTo('');
              }}
              className="md:hidden w-full min-h-[42px] rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <X size={15} />
              <span>Limpiar filtros</span>
            </button>
          )}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          <div className="h-16 bg-slate-200 animate-pulse rounded-2xl" />
          <div className="h-16 bg-slate-200 animate-pulse rounded-2xl" />
        </div>
      ) : loadError ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center space-y-2">
          <p className="text-sm font-bold text-rose-800">Error al cargar recibos</p>
          <p className="text-xs text-rose-700">{loadError}</p>
          <button
            type="button"
            onClick={() => (usesLiveSync ? setSyncRetryKey((k) => k + 1) : loadReceipts())}
            className="mt-2 px-4 py-2 rounded-xl bg-rose-700 text-white text-xs font-bold cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : filteredReceipts.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 mx-auto flex items-center justify-center text-slate-400">
            {archiveView === 'archivados' ? <Archive size={24} /> : <Receipt size={24} />}
          </div>
          <p className="text-sm font-semibold text-slate-700">
            {hasActiveFilters
              ? 'No hay recibos que coincidan con tu búsqueda o filtros.'
              : archiveView === 'archivados'
              ? 'No hay recibos archivados.'
              : 'Aún no hay recibos registrados.'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {archiveView === 'archivados'
              ? 'Aquí aparecerán los recibos que archives para despejar el historial principal sin eliminarlos.'
              : 'Genera recibos en PDF basados en el formato oficial de Zona Coworking C.A. sin alterar la ocupación ni los pagos de la agenda.'}
          </p>
          {!hasActiveFilters && archiveView === 'activos' && (
            <button
              type="button"
              onClick={() => {
                setEditingDraft(null);
                setIsFormOpen(true);
              }}
              className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#182865] text-white text-xs font-bold hover:bg-[#1e3280] cursor-pointer"
            >
              <Plus size={15} />
              <span>Crear Primer Recibo</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden lg:block bg-white rounded-2xl border border-slate-200/90 overflow-hidden">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase tracking-wider">
                  <th className="py-3 px-4 font-bold">Número</th>
                  <th className="py-3 px-4 font-bold">Cliente</th>
                  <th className="py-3 px-4 font-bold">Fecha</th>
                  <th className="py-3 px-4 font-bold text-right">Monto Total</th>
                  <th className="py-3 px-4 font-bold">Estado</th>
                  <th className="py-3 px-4 font-bold text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredReceipts.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-[#182865] whitespace-nowrap tabular-nums">
                      {r.receiptNumber}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-800 truncate max-w-[260px]">
                        {r.client.name}
                      </p>
                      <p className="text-xs text-slate-400 truncate max-w-[260px]">
                        {r.items.length} {r.items.length === 1 ? 'concepto' : 'conceptos'} · Resp: {r.responsibleName}
                        {r.sourceQuoteNumber ? ` · Cot. ${r.sourceQuoteNumber}` : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {r.issueDate}
                    </td>
                    <td className="py-3.5 px-4 text-right font-bold text-[#182865] tabular-nums whitespace-nowrap">
                      {formatQuoteMoney(r.total, r.currency)}
                    </td>
                    <td className="py-3.5 px-4">
                      <ReceiptStatusBadge status={r.status} />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(r)}
                          className="p-2 rounded-lg text-slate-500 hover:text-[#182865] hover:bg-slate-100 cursor-pointer"
                          title="Ver documento"
                        >
                          <Eye size={16} />
                        </button>
                        {r.status === 'Borrador' && !r.archived && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDraft(r);
                              setIsFormOpen(true);
                            }}
                            className="p-2 rounded-lg text-slate-500 hover:text-[#182865] hover:bg-blue-50 cursor-pointer"
                            title="Editar borrador"
                          >
                            <FileEdit size={16} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDownloadPdf(r)}
                          className="p-2 rounded-lg text-slate-500 hover:text-[#182865] hover:bg-slate-100 cursor-pointer"
                          title="Descargar PDF"
                        >
                          <Download size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(r)}
                          disabled={busyDocId === r.id}
                          className="p-2 rounded-lg text-slate-500 hover:text-[#182865] hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                          title="Duplicar recibo"
                        >
                          <Copy size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(r)}
                          disabled={busyDocId === r.id}
                          className="p-2 rounded-lg text-slate-400 hover:text-[#182865] hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                          title={r.archived ? 'Restaurar al historial activo' : 'Archivar recibo'}
                        >
                          {r.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteReceipt(r)}
                          disabled={busyDocId === r.id}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                          title="Eliminar recibo"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="lg:hidden space-y-3">
            {filteredReceipts.map((r) => (
              <div
                key={r.id}
                onClick={() => setSelectedReceipt(r)}
                className="bg-white p-4 rounded-2xl border border-slate-200/90 space-y-3 cursor-pointer active:bg-slate-50 hover:border-[#182865]/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold text-[#182865] tabular-nums">
                        {r.receiptNumber}
                      </span>
                      {r.sourceQuoteNumber && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-bold text-[#182865]">
                          Cot. {r.sourceQuoteNumber}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug mt-0.5 break-words">
                      {r.client.name}
                    </h3>
                  </div>
                  <span className="text-base font-extrabold text-[#182865] tabular-nums whitespace-nowrap shrink-0">
                    {formatQuoteMoney(r.total, r.currency)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="tabular-nums">Fecha: {r.issueDate}</span>
                  <ReceiptStatusBadge status={r.status} />
                </div>

                <div
                  className="pt-2.5 border-t border-slate-100 flex flex-wrap gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(r)}
                    className="flex-1 min-w-[96px] px-3 min-h-[42px] rounded-xl bg-[#182865] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download size={14} /> PDF
                  </button>
                  {r.status === 'Borrador' && !r.archived && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingDraft(r);
                        setActivePrefill(null);
                        setIsFormOpen(true);
                      }}
                      className="flex-1 min-w-[96px] px-3 min-h-[42px] rounded-xl border border-slate-200 text-[#182865] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FileEdit size={14} /> Editar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDuplicate(r)}
                    disabled={busyDocId === r.id}
                    className="flex-1 min-w-[96px] px-3 min-h-[42px] rounded-xl border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Copy size={14} /> Duplicar
                  </button>
                </div>

                {/* Secondary discreet management actions */}
                <div
                  className="pt-2 border-t border-slate-100/80 flex items-center justify-end gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleArchive(r)}
                    disabled={busyDocId === r.id}
                    className="px-3 min-h-[36px] rounded-lg text-slate-600 hover:text-[#182865] hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    {r.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                    <span>{r.archived ? 'Restaurar' : 'Archivar'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteReceipt(r)}
                    disabled={busyDocId === r.id}
                    className="px-3 min-h-[36px] rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 size={14} />
                    <span>Eliminar</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Modals */}
      {isFormOpen && (
        <ReceiptFormModal
          isOpen={isFormOpen}
          editingDraft={editingDraft}
          initialDraft={activePrefill}
          defaultResponsibleName={actor.displayName || 'Staff Zona Coworking'}
          onClose={() => {
            setIsFormOpen(false);
            setEditingDraft(null);
            setActivePrefill(null);
          }}
          onSave={handleSaveReceipt}
        />
      )}

      {selectedReceipt && (
        <ReceiptDetailModal
          receipt={selectedReceipt}
          onClose={() => setSelectedReceipt(null)}
          onEditDraft={(r) => {
            setSelectedReceipt(null);
            setEditingDraft(r);
            setActivePrefill(null);
            setIsFormOpen(true);
          }}
          onDuplicate={handleDuplicate}
          onDownloadPdf={handleDownloadPdf}
          onChangeStatus={handleChangeStatus}
          onViewSourceQuote={
            onViewSourceQuote
              ? (qId, qNum) => {
                  setSelectedReceipt(null);
                  onViewSourceQuote(qId, qNum);
                }
              : undefined
          }
          onToggleArchive={handleToggleArchive}
          onRequestDelete={(r) => setPendingDeleteReceipt(r)}
          archiveBusy={busyDocId === selectedReceipt.id}
        />
      )}

      {pendingDeleteReceipt && (
        <DocumentDeleteModal
          isOpen={Boolean(pendingDeleteReceipt)}
          kind="recibo"
          documentNumber={pendingDeleteReceipt.receiptNumber}
          clientName={pendingDeleteReceipt.client.name}
          totalLabel={formatQuoteMoney(pendingDeleteReceipt.total, pendingDeleteReceipt.currency)}
          statusLabel={pendingDeleteReceipt.archived ? `${pendingDeleteReceipt.status} · Archivado` : pendingDeleteReceipt.status}
          relatedSummary={
            pendingDeleteReceipt.sourceQuoteNumber
              ? `Referencia informativa a cotización ${pendingDeleteReceipt.sourceQuoteNumber}`
              : undefined
          }
          busy={busyDocId === pendingDeleteReceipt.id}
          onCancel={() => {
            if (!busyDocId) setPendingDeleteReceipt(null);
          }}
          onConfirm={handleConfirmDeleteReceipt}
        />
      )}
    </div>
  );
}
