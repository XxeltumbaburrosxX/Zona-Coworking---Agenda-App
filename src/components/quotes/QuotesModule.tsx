import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Archive,
  ArchiveRestore,
  CalendarCheck,
  Copy,
  Download,
  Eye,
  FileEdit,
  FileText,
  FlaskConical,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import Swal from 'sweetalert2';
import { getQuotesStorageMode, QUOTES_MODULE_CONFIG } from '../../config/quotesConfig';
import { EventData } from '../../types';
import {
  QUOTE_STATUSES,
  QuoteDocument,
  QuoteDraftInput,
  QuoteStatus,
  QuoteToReservationPrefill,
  ReceiptDocument,
} from '../../types/quotes';
import { downloadQuotePdf } from '../../services/pdf/quotePdfGenerator';
import {
  getDisplayQuoteStatus,
  getQuotesRepository,
  QuoteActor,
} from '../../services/quotesService';
import { useDemoRuntime } from '../../demo/DemoRuntimeContext';
import { matchesDocumentSearch } from '../../utils/documentSearch';
import { formatQuoteMoney } from '../../utils/quoteCalculations';
import { findLinkedReceiptsForQuote } from '../../utils/receiptPrefill';
import { DocumentDeleteModal } from '../documents/DocumentDeleteModal';
import { ConvertQuoteToReservationModal } from './ConvertQuoteToReservationModal';
import { QuoteDetailModal } from './QuoteDetailModal';
import { QuoteFormModal } from './QuoteFormModal';
import { QuoteStatusBadge } from './QuoteStatusBadge';

interface Props {
  user: User;
  userDisplayName?: string;
  events: EventData[];
  onStartReservationFromQuote: (
    prefill: QuoteToReservationPrefill,
    markConvertedCallback: (eventId: string) => Promise<void>
  ) => void;
  embedded?: boolean;
  openNewTrigger?: number;
  receiptsList?: ReceiptDocument[];
  onQuotesLoaded?: (quotes: QuoteDocument[]) => void;
  onCreateReceiptFromQuote?: (quote: QuoteDocument) => void;
  onViewLinkedReceipt?: (receipt: ReceiptDocument) => void;
  openQuoteId?: string | null;
  onClearOpenQuote?: () => void;
}

export function QuotesModule({
  user,
  userDisplayName,
  events,
  onStartReservationFromQuote,
  embedded = false,
  openNewTrigger = 0,
  receiptsList = [],
  onQuotesLoaded,
  onCreateReceiptFromQuote,
  onViewLinkedReceipt,
  openQuoteId,
  onClearOpenQuote,
}: Props) {
  const demoRuntime = useDemoRuntime();
  const isDemoMode = Boolean(demoRuntime?.isDemo);
  const repository = useMemo(
    () =>
      demoRuntime?.isDemo
        ? getQuotesRepository({ db: demoRuntime.db, auth: demoRuntime.auth, isDemo: true })
        : getQuotesRepository(),
    [demoRuntime?.isDemo, demoRuntime?.db, demoRuntime?.auth]
  );
  const storageMode = getQuotesStorageMode();

  const actor: QuoteActor = useMemo(
    () => ({
      uid: user.uid,
      email: user.email,
      displayName: userDisplayName || user.displayName || user.email || 'Staff Zona Coworking',
    }),
    [user.uid, user.email, user.displayName, userDisplayName]
  );

  const [quotes, setQuotes] = useState<QuoteDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [archiveView, setArchiveView] = useState<'activos' | 'archivados'>('activos');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todas' | QuoteStatus>('Todas');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Active modals & double-click guard
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<QuoteDocument | null>(null);
  const [selectedQuote, setSelectedQuote] = useState<QuoteDocument | null>(null);
  const [convertingQuote, setConvertingQuote] = useState<QuoteDocument | null>(null);
  const [pendingDeleteQuote, setPendingDeleteQuote] = useState<QuoteDocument | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);

  const usesLiveSync = Boolean(repository.subscribeQuotes);
  const [syncRetryKey, setSyncRetryKey] = useState(0);
  const onQuotesLoadedRef = useRef(onQuotesLoaded);
  useEffect(() => {
    onQuotesLoadedRef.current = onQuotesLoaded;
  }, [onQuotesLoaded]);

  const loadQuotes = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const list = await repository.listQuotes(actor);
      setQuotes(list);
      onQuotesLoadedRef.current?.(list);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'No fue posible cargar las cotizaciones.'
      );
    } finally {
      setLoading(false);
    }
  }, [repository, actor]);

  useEffect(() => {
    if (repository.subscribeQuotes) {
      setLoading(true);
      setLoadError(null);
      const unsubscribe = repository.subscribeQuotes(
        actor,
        (list) => {
          setQuotes(list);
          onQuotesLoadedRef.current?.(list);
          setSelectedQuote((prev) =>
            prev ? list.find((item) => item.id === prev.id) ?? null : null
          );
          setLoadError(null);
          setLoading(false);
        },
        (err) => {
          setLoadError(err.message || 'No fue posible cargar las cotizaciones.');
          setLoading(false);
        }
      );
      return unsubscribe;
    }
    loadQuotes();
    return undefined;
  }, [repository, actor, loadQuotes, syncRetryKey]);

  useEffect(() => {
    if (openNewTrigger > 0) {
      setEditingDraft(null);
      setIsFormOpen(true);
    }
  }, [openNewTrigger]);

  useEffect(() => {
    if (!openQuoteId || quotes.length === 0) return;
    const found = quotes.find((q) => q.id === openQuoteId);
    if (found) {
      setArchiveView(found.archived ? 'archivados' : 'activos');
      setSelectedQuote(found);
      onClearOpenQuote?.();
    }
  }, [openQuoteId, quotes, onClearOpenQuote]);

  const activeQuotes = useMemo(() => quotes.filter((item) => !item.archived), [quotes]);
  const archivedQuotes = useMemo(() => quotes.filter((item) => Boolean(item.archived)), [quotes]);
  const scopedQuotes = archiveView === 'archivados' ? archivedQuotes : activeQuotes;

  const filteredQuotes = useMemo(() => {
    return scopedQuotes.filter((item) => {
      if (statusFilter !== 'Todas' && item.status !== statusFilter) return false;
      if (dateFrom && item.issueDate < dateFrom) return false;
      if (dateTo && item.issueDate > dateTo) return false;
      if (
        !matchesDocumentSearch(
          {
            documentNumber: item.quoteNumber,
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
  }, [scopedQuotes, searchTerm, statusFilter, dateFrom, dateTo]);

  const summary = useMemo(() => {
    return activeQuotes.reduce(
      (acc, q) => {
        acc.total += 1;
        if (q.status === 'Borrador') acc.drafts += 1;
        else if (q.status === 'Enviada') acc.sent += 1;
        else if (q.status === 'Aceptada') acc.accepted += 1;
        return acc;
      },
      { total: 0, drafts: 0, sent: 0, accepted: 0 }
    );
  }, [activeQuotes]);

  const handleSaveQuote = async (input: QuoteDraftInput) => {
    try {
      let saved: QuoteDocument;
      if (input.id) {
        saved = await repository.updateDraftQuote(input.id, input, actor);
      } else {
        saved = await repository.createQuote(input, actor);
      }
      if (!usesLiveSync) await loadQuotes();
      setIsFormOpen(false);
      setEditingDraft(null);
      setSelectedQuote(saved);

      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: input.id
          ? `Cotización ${saved.quoteNumber} actualizada`
          : `Cotización ${saved.quoteNumber} creada`,
        showConfirmButton: false,
        timer: 2500,
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al guardar',
        text: err instanceof Error ? err.message : 'No se pudo guardar la cotización.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    }
  };

  const handleDuplicate = async (quote: QuoteDocument) => {
    try {
      const copy = await repository.duplicateQuote(quote.id, actor);
      if (!usesLiveSync) await loadQuotes();
      setSelectedQuote(copy);
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: `Duplicada como borrador (${copy.quoteNumber})`,
        showConfirmButton: false,
        timer: 2500,
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al duplicar',
        text: err instanceof Error ? err.message : 'No se pudo duplicar la cotización.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    }
  };

  const handleChangeStatus = async (quoteId: string, newStatus: QuoteStatus) => {
    try {
      const updated = await repository.updateQuoteStatus(quoteId, newStatus, actor);
      if (!usesLiveSync) await loadQuotes();
      setSelectedQuote(updated);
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

  const handleDownloadPdf = async (quote: QuoteDocument) => {
    try {
      await downloadQuotePdf(quote);
    } catch (err) {
      Swal.fire({
        title: 'Error al generar PDF',
        text: err instanceof Error ? err.message : 'No se pudo generar el documento PDF.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    }
  };

  const handleToggleArchive = async (quote: QuoteDocument) => {
    if (busyDocId) return;
    const nextArchived = !quote.archived;
    const linked = findLinkedReceiptsForQuote(quote, receiptsList);

    if (nextArchived) {
      const linkedWarning =
        linked.length > 0
          ? ` Tiene ${linked.length} ${linked.length === 1 ? 'recibo vinculado' : 'recibos vinculados'} que permanecerán intactos en su historial.`
          : '';
      const confirm = await Swal.fire({
        title: `¿Archivar cotización ${quote.quoteNumber}?`,
        text: `Pasará a la vista de Archivados sin eliminar sus datos ni montos originales. Podrás restaurarla cuando quieras.${linkedWarning}`,
        icon: linked.length > 0 ? 'warning' : 'question',
        showCancelButton: true,
        confirmButtonText: 'Sí, archivar',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#182865',
        cancelButtonColor: '#64748b',
      });
      if (!confirm.isConfirmed) return;
    }

    setBusyDocId(quote.id);
    try {
      const updated = await repository.setQuoteArchived(quote.id, nextArchived, actor);
      if (!usesLiveSync) await loadQuotes();
      setSelectedQuote((prev) => (prev && prev.id === updated.id ? updated : prev));
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title: nextArchived
          ? `Cotización ${updated.quoteNumber} archivada`
          : `Cotización ${updated.quoteNumber} restaurada`,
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

  const handleConfirmDeleteQuote = async () => {
    if (!pendingDeleteQuote || busyDocId) return;
    const target = pendingDeleteQuote;
    const linked = findLinkedReceiptsForQuote(target, receiptsList);
    setBusyDocId(target.id);
    try {
      await repository.softDeleteQuote(target.id, actor);
      if (!usesLiveSync) await loadQuotes();
      setPendingDeleteQuote(null);
      setSelectedQuote((prev) => (prev && prev.id === target.id ? null : prev));
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'success',
        title:
          linked.length > 0
            ? `Cotización ${target.quoteNumber} eliminada (${linked.length} recibo(s) intactos)`
            : `Cotización ${target.quoteNumber} eliminada`,
        showConfirmButton: false,
        timer: 3000,
      });
    } catch (err) {
      Swal.fire({
        title: 'Error al eliminar',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la cotización.',
        icon: 'error',
        confirmButtonColor: '#182865',
      });
    } finally {
      setBusyDocId(null);
    }
  };

  const handleProceedToReservation = (prefill: QuoteToReservationPrefill) => {
    const quoteId = prefill.quoteId;
    setConvertingQuote(null);
    setSelectedQuote(null);

    onStartReservationFromQuote(prefill, async (createdEventId: string) => {
      const updated = await repository.markQuoteConverted(quoteId, createdEventId, actor);
      setQuotes((prev) => prev.map((q) => (q.id === updated.id ? updated : q)));
    });
  };

  const hasActiveFilters = Boolean(searchTerm || statusFilter !== 'Todas' || dateFrom || dateTo);
  const pendingDeleteLinked = pendingDeleteQuote
    ? findLinkedReceiptsForQuote(pendingDeleteQuote, receiptsList)
    : [];

  return (
    <div className={embedded ? 'space-y-5' : 'space-y-6 pb-10'}>
      {/* Evaluation / Demo Notice (hidden when hosted inside DocumentsModule) */}
      {!embedded && isDemoMode ? (
        <div className="p-3 sm:p-4 rounded-2xl bg-teal-50 border border-teal-200 flex items-center gap-2.5 text-xs text-teal-950">
          <FlaskConical size={16} className="text-teal-700 shrink-0" />
          <span>
            <strong className="font-bold">Entorno de demostración aislado: </strong>
            Documentos ficticios almacenados exclusivamente en la base de datos de demostración.
          </span>
        </div>
      ) : (
        !embedded && !QUOTES_MODULE_CONFIG.enabledForProduction && (
          <div className="p-3.5 sm:p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
            <div className="flex items-start sm:items-center gap-2.5">
              <FlaskConical size={18} className="text-[#FF9305] shrink-0 mt-0.5 sm:mt-0" />
              <div>
                <span className="font-bold">Fase de preparación y evaluación privada: </span>
                <span className="text-amber-900">
                  No visible para usuarios de producción ·{' '}
                  {storageMode === 'sandbox'
                    ? 'Almacenamiento aislado local (no modifica la base de datos real ni las métricas)'
                    : 'Conectado a colección independiente /quotes'}
                  . Plantilla PDF provisional sujeta al Word original.
                </span>
              </div>
            </div>
          </div>
        )
      )}

      {/* Header */}
      {embedded ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-display font-bold text-[#182865]">
              Historial de Cotizaciones
            </h2>
            <p className="text-xs text-slate-500">
              Gestión comercial, emisión de documentos PDF y conversión controlada a reservas
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingDraft(null);
              setIsFormOpen(true);
            }}
            className="px-4 py-2 min-h-[42px] bg-[#182865] hover:bg-[#1f3280] text-white rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus size={16} />
            <span>Nueva cotización</span>
          </button>
        </div>
      ) : (
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-display font-bold text-[#182865] tracking-tight">
              Cotizaciones
            </h1>
            <p className="text-slate-500 text-xs md:text-sm mt-1">
              Gestión comercial, emisión de documentos PDF y conversión controlada a reservas
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingDraft(null);
              setIsFormOpen(true);
            }}
            className="px-5 py-2.5 min-h-[44px] bg-[#FF9305] hover:bg-[#e58404] text-white rounded-xl font-bold text-sm flex items-center justify-center gap-2 shadow-sm shadow-orange-500/20 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus size={17} />
            <span>Nueva cotización</span>
          </button>
        </header>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90">
          <span className="text-xs font-semibold text-slate-500 block">Total Cotizaciones</span>
          <span className="text-2xl font-extrabold text-[#182865] tabular-nums mt-1 block">
            {summary.total}
          </span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90">
          <span className="text-xs font-semibold text-slate-500 block">Borradores</span>
          <span className="text-2xl font-extrabold text-slate-700 tabular-nums mt-1 block">
            {summary.drafts}
          </span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90">
          <span className="text-xs font-semibold text-slate-500 block">Enviadas</span>
          <span className="text-2xl font-extrabold text-[#182865] tabular-nums mt-1 block">
            {summary.sent}
          </span>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/90">
          <span className="text-xs font-semibold text-slate-500 block">Aceptadas</span>
          <span className="text-2xl font-extrabold text-emerald-700 tabular-nums mt-1 block">
            {summary.accepted}
          </span>
        </div>
      </div>

      {/* Filters Bar */}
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
              <span>Activas</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] tabular-nums ${
                  archiveView === 'activos' ? 'bg-white/15 text-white' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {activeQuotes.length}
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
              <span>Archivadas</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] tabular-nums ${
                  archiveView === 'archivados' ? 'bg-white/15 text-white' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {archivedQuotes.length}
              </span>
            </button>
          </div>
          {archiveView === 'archivados' && (
            <span className="text-[11px] font-medium text-slate-500">
              Las cotizaciones archivadas conservan intactos sus montos e historial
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
              aria-label="Buscar cotizaciones por número, cliente o persona de atención"
              className="w-full pl-10 pr-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#182865]/20"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'Todas' | QuoteStatus)}
              className="w-full px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-base sm:text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#182865]/20"
            >
              <option value="Todas">Todos los estados</option>
              {QUOTE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 md:contents gap-2.5">
            <div className="md:col-span-2">
              <label
                htmlFor="quotes-date-from"
                className="text-[11px] font-bold text-slate-600 block mb-1"
              >
                Desde
              </label>
              <input
                id="quotes-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                title="Desde fecha de emisión"
                className="w-full px-2.5 sm:px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-medium text-slate-700"
              />
            </div>

            <div className="md:col-span-2 flex items-end gap-2">
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="quotes-date-to"
                  className="text-[11px] font-bold text-slate-600 block mb-1"
                >
                  Hasta
                </label>
                <input
                  id="quotes-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  title="Hasta fecha de emisión"
                  className="w-full px-2.5 sm:px-3 py-2 min-h-[44px] sm:min-h-[40px] sm:h-10 bg-slate-50 border border-slate-200 rounded-xl text-sm sm:text-xs font-medium text-slate-700"
                />
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('Todas');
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
                setStatusFilter('Todas');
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

      {/* Quotes List */}
      {loading ? (
        <div className="space-y-3">
          <div className="h-16 bg-slate-200 animate-pulse rounded-2xl" />
          <div className="h-16 bg-slate-200 animate-pulse rounded-2xl" />
          <div className="h-16 bg-slate-200 animate-pulse rounded-2xl" />
        </div>
      ) : loadError ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center space-y-2">
          <p className="text-sm font-bold text-rose-800">Error al cargar cotizaciones</p>
          <p className="text-xs text-rose-700">{loadError}</p>
          <button
            type="button"
            onClick={() => (usesLiveSync ? setSyncRetryKey((k) => k + 1) : loadQuotes())}
            className="mt-2 px-4 py-2 rounded-xl bg-rose-700 text-white text-xs font-bold cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : filteredQuotes.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 mx-auto flex items-center justify-center text-slate-400">
            {archiveView === 'archivados' ? <Archive size={24} /> : <FileText size={24} />}
          </div>
          <p className="text-sm font-semibold text-slate-700">
            {hasActiveFilters
              ? 'No hay cotizaciones que coincidan con tu búsqueda o filtros.'
              : archiveView === 'archivados'
              ? 'No hay cotizaciones archivadas.'
              : 'Aún no hay cotizaciones registradas.'}
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {archiveView === 'archivados'
              ? 'Aquí aparecerán las cotizaciones que archives para despejar el historial principal sin eliminarlas.'
              : 'Crea una cotización para preparar propuestas comerciales en PDF profesional sin afectar la ocupación ni las métricas de la agenda.'}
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
              <span>Crear Primera Cotización</span>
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
                  <th className="py-3 px-4 font-bold">Emisión</th>
                  <th className="py-3 px-4 font-bold">Vencimiento</th>
                  <th className="py-3 px-4 font-bold text-right">Monto Total</th>
                  <th className="py-3 px-4 font-bold">Estado</th>
                  <th className="py-3 px-4 font-bold text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredQuotes.map((q) => {
                  const { isVisuallyExpired } = getDisplayQuoteStatus(q);
                  const canConvert = q.status === 'Aceptada' && !q.convertedEventId;
                  const linkedCount = findLinkedReceiptsForQuote(q, receiptsList).length;
                  return (
                    <tr key={q.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-[#182865] whitespace-nowrap tabular-nums">
                        {q.quoteNumber}
                        {linkedCount > 0 && (
                          <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-sans font-bold text-amber-800 align-middle">
                            <Receipt size={10} />
                            {linkedCount}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-800 truncate max-w-[230px]">
                          {q.client.name}
                        </p>
                        <p className="text-xs text-slate-400 truncate max-w-[230px]">
                          {q.items.length} {q.items.length === 1 ? 'concepto' : 'conceptos'} · Resp: {q.responsibleName}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {q.issueDate}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {q.expirationDate || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-[#182865] tabular-nums whitespace-nowrap">
                        {formatQuoteMoney(q.total, q.currency)}
                      </td>
                      <td className="py-3.5 px-4">
                        <QuoteStatusBadge status={q.status} isVisuallyExpired={isVisuallyExpired} />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedQuote(q)}
                            className="p-2 rounded-lg text-slate-500 hover:text-[#182865] hover:bg-slate-100 cursor-pointer"
                            title="Ver documento"
                          >
                            <Eye size={16} />
                          </button>
                          {q.status === 'Borrador' && !q.archived && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDraft(q);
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
                            onClick={() => handleDownloadPdf(q)}
                            className="p-2 rounded-lg text-slate-500 hover:text-[#182865] hover:bg-slate-100 cursor-pointer"
                            title="Descargar PDF"
                          >
                            <Download size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicate(q)}
                            disabled={busyDocId === q.id}
                            className="p-2 rounded-lg text-slate-500 hover:text-[#182865] hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                            title="Duplicar cotización"
                          >
                            <Copy size={16} />
                          </button>
                          {onCreateReceiptFromQuote && !q.archived && (
                            <button
                              type="button"
                              onClick={() => onCreateReceiptFromQuote(q)}
                              className="p-2 rounded-lg text-[#FF9305] hover:bg-amber-50 cursor-pointer"
                              title="Crear recibo desde esta cotización"
                            >
                              <Receipt size={16} />
                            </button>
                          )}
                          {canConvert && !q.archived && (
                            <button
                              type="button"
                              onClick={() => setConvertingQuote(q)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#FF9305] hover:bg-[#e58404] text-white text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title="Convertir en reserva"
                            >
                              <CalendarCheck size={14} />
                              <span>Reservar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleArchive(q)}
                            disabled={busyDocId === q.id}
                            className="p-2 rounded-lg text-slate-400 hover:text-[#182865] hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                            title={q.archived ? 'Restaurar al historial activo' : 'Archivar cotización'}
                          >
                            {q.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteQuote(q)}
                            disabled={busyDocId === q.id}
                            className="p-2 rounded-lg text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                            title="Eliminar cotización"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile / Tablet Cards */}
          <div className="lg:hidden space-y-3">
            {filteredQuotes.map((q) => {
              const { isVisuallyExpired } = getDisplayQuoteStatus(q);
              const canConvert = q.status === 'Aceptada' && !q.convertedEventId;
              const linkedCount = findLinkedReceiptsForQuote(q, receiptsList).length;
              return (
                <div
                  key={q.id}
                  onClick={() => setSelectedQuote(q)}
                  className="bg-white p-4 rounded-2xl border border-slate-200/90 space-y-3 cursor-pointer active:bg-slate-50 hover:border-[#182865]/30 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-[#182865] tabular-nums">
                          {q.quoteNumber}
                        </span>
                        {linkedCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                            <Receipt size={10} />
                            {linkedCount} {linkedCount === 1 ? 'recibo' : 'recibos'}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 leading-snug mt-0.5 break-words">
                        {q.client.name}
                      </h3>
                    </div>
                    <span className="text-base font-extrabold text-[#182865] tabular-nums whitespace-nowrap shrink-0">
                      {formatQuoteMoney(q.total, q.currency)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="tabular-nums">
                      {q.issueDate}
                      {q.expirationDate ? ` · Vence ${q.expirationDate}` : ''}
                    </span>
                    <QuoteStatusBadge status={q.status} isVisuallyExpired={isVisuallyExpired} />
                  </div>

                  <div
                    className="pt-2.5 border-t border-slate-100 flex flex-wrap gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(q)}
                      className="flex-1 min-w-[92px] px-3 min-h-[42px] rounded-xl bg-[#182865] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Download size={14} /> PDF
                    </button>
                    {onCreateReceiptFromQuote && !q.archived && (
                      <button
                        type="button"
                        onClick={() => onCreateReceiptFromQuote(q)}
                        className="flex-1 min-w-[116px] px-3 min-h-[42px] rounded-xl bg-amber-50 border border-amber-300 text-[#182865] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Receipt size={14} className="text-[#FF9305]" /> Crear recibo
                      </button>
                    )}
                    {q.status === 'Borrador' && !q.archived && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDraft(q);
                          setIsFormOpen(true);
                        }}
                        className="px-3.5 min-h-[42px] rounded-xl border border-slate-200 text-[#182865] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <FileEdit size={14} /> Editar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDuplicate(q)}
                      disabled={busyDocId === q.id}
                      className="px-3.5 min-h-[42px] rounded-xl border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Copy size={14} /> Duplicar
                    </button>
                    {canConvert && !q.archived && (
                      <button
                        type="button"
                        onClick={() => setConvertingQuote(q)}
                        className="w-full sm:w-auto px-3.5 min-h-[42px] rounded-xl bg-[#FF9305] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CalendarCheck size={14} /> Convertir a Reserva
                      </button>
                    )}
                  </div>

                  {/* Secondary discreet management actions */}
                  <div
                    className="pt-2 border-t border-slate-100/80 flex items-center justify-end gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleArchive(q)}
                      disabled={busyDocId === q.id}
                      className="px-3 min-h-[36px] rounded-lg text-slate-600 hover:text-[#182865] hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      {q.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                      <span>{q.archived ? 'Restaurar' : 'Archivar'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteQuote(q)}
                      disabled={busyDocId === q.id}
                      className="px-3 min-h-[36px] rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 size={14} />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Modals */}
      {isFormOpen && (
        <QuoteFormModal
          isOpen={isFormOpen}
          editingDraft={editingDraft}
          defaultResponsibleName={actor.displayName || 'Staff Zona Coworking'}
          onClose={() => {
            setIsFormOpen(false);
            setEditingDraft(null);
          }}
          onSave={handleSaveQuote}
        />
      )}

      {selectedQuote && (
        <QuoteDetailModal
          quote={selectedQuote}
          linkedReceipts={findLinkedReceiptsForQuote(selectedQuote, receiptsList)}
          onClose={() => setSelectedQuote(null)}
          onEditDraft={(q) => {
            setSelectedQuote(null);
            setEditingDraft(q);
            setIsFormOpen(true);
          }}
          onDuplicate={handleDuplicate}
          onDownloadPdf={handleDownloadPdf}
          onChangeStatus={handleChangeStatus}
          onRequestConvert={(q) => {
            setConvertingQuote(q);
          }}
          onCreateReceiptFromQuote={
            onCreateReceiptFromQuote
              ? (q) => {
                  setSelectedQuote(null);
                  onCreateReceiptFromQuote(q);
                }
              : undefined
          }
          onViewLinkedReceipt={
            onViewLinkedReceipt
              ? (r) => {
                  setSelectedQuote(null);
                  onViewLinkedReceipt(r);
                }
              : undefined
          }
          onToggleArchive={handleToggleArchive}
          onRequestDelete={(q) => setPendingDeleteQuote(q)}
          archiveBusy={busyDocId === selectedQuote.id}
        />
      )}

      {convertingQuote && (
        <ConvertQuoteToReservationModal
          quote={convertingQuote}
          events={events}
          onClose={() => setConvertingQuote(null)}
          onConfirmProceed={handleProceedToReservation}
        />
      )}

      {pendingDeleteQuote && (
        <DocumentDeleteModal
          isOpen={Boolean(pendingDeleteQuote)}
          kind="cotizacion"
          documentNumber={pendingDeleteQuote.quoteNumber}
          clientName={pendingDeleteQuote.client.name}
          totalLabel={formatQuoteMoney(pendingDeleteQuote.total, pendingDeleteQuote.currency)}
          statusLabel={pendingDeleteQuote.archived ? `${pendingDeleteQuote.status} · Archivada` : pendingDeleteQuote.status}
          relatedCount={pendingDeleteLinked.length}
          relatedSummary={
            pendingDeleteLinked.length > 0
              ? `Recibo(s): ${pendingDeleteLinked.map((r) => r.receiptNumber).join(', ')}`
              : undefined
          }
          busy={busyDocId === pendingDeleteQuote.id}
          onCancel={() => {
            if (!busyDocId) setPendingDeleteQuote(null);
          }}
          onConfirm={handleConfirmDeleteQuote}
        />
      )}
    </div>
  );
}
