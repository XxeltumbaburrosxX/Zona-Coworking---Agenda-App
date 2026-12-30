import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import { FileText, FlaskConical, HelpCircle, Receipt } from 'lucide-react';
import Swal from 'sweetalert2';
import { getQuotesStorageMode, QUOTES_MODULE_CONFIG } from '../../config/quotesConfig';
import { EventData } from '../../types';
import {
  QuoteDocument,
  QuoteToReservationPrefill,
  ReceiptDocument,
  ReceiptDraftInput,
} from '../../types/quotes';
import {
  buildReceiptPrefillFromQuote,
  findLinkedReceiptsForQuote,
} from '../../utils/receiptPrefill';
import { useDemoRuntime } from '../../demo/DemoRuntimeContext';
import { QuotesModule } from '../quotes/QuotesModule';
import { ReceiptsHistoryPanel } from '../receipts/ReceiptsHistoryPanel';
import {
  hasCompletedDocumentsTutorial,
  markDocumentsTutorialCompleted,
} from '../../utils/documentsTutorialStorage';

const DocumentsTutorialModal = lazy(() =>
  import('./DocumentsTutorialModal').then((m) => ({ default: m.DocumentsTutorialModal }))
);
const DocumentsHelpModal = lazy(() =>
  import('./DocumentsHelpModal').then((m) => ({ default: m.DocumentsHelpModal }))
);

interface Props {
  user: User;
  userDisplayName?: string;
  events: EventData[];
  onStartReservationFromQuote: (
    prefill: QuoteToReservationPrefill,
    markConvertedCallback: (eventId: string) => Promise<void>
  ) => void;
}

type DocumentsTab = 'cotizaciones' | 'recibos';

const TAB_STORAGE_KEY = 'zona_docs_active_tab_v1';

function readInitialTab(): DocumentsTab {
  try {
    const saved = sessionStorage.getItem(TAB_STORAGE_KEY);
    if (saved === 'recibos' || saved === 'cotizaciones') return saved;
  } catch {
    // ignore storage errors
  }
  return 'cotizaciones';
}

/**
 * Sección administrativa unificada: DOCUMENTOS
 * Navegación directa mediante pestañas independientes: COTIZACIONES | RECIBOS.
 * Cada sección muestra inmediatamente su historial, búsqueda, filtros y su propio botón de creación.
 */
export function DocumentsModule({
  user,
  userDisplayName,
  events,
  onStartReservationFromQuote,
}: Props) {
  const demoRuntime = useDemoRuntime();
  const isDemoMode = Boolean(demoRuntime?.isDemo);
  const storageMode = getQuotesStorageMode();
  const [activeTab, setActiveTab] = useState<DocumentsTab>(readInitialTab);

  // Shared read-only lists for cross-linking quotes <-> receipts
  const [quotesList, setQuotesList] = useState<QuoteDocument[]>([]);
  const [receiptsList, setReceiptsList] = useState<ReceiptDocument[]>([]);

  // Cross-section actions
  const [receiptPrefill, setReceiptPrefill] = useState<ReceiptDraftInput | null>(null);
  const [openReceiptId, setOpenReceiptId] = useState<string | null>(null);
  const [openQuoteId, setOpenQuoteId] = useState<string | null>(null);

  // Guided tutorial & help modals (local preference per user, never stored in Firestore)
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  useEffect(() => {
    if (!hasCompletedDocumentsTutorial(user.uid)) {
      setIsTutorialOpen(true);
    }
  }, [user.uid]);

  const handleCloseTutorial = useCallback(() => {
    markDocumentsTutorialCompleted(user.uid);
    setIsTutorialOpen(false);
  }, [user.uid]);

  const handleReplayTutorial = useCallback(() => {
    setIsHelpOpen(false);
    setIsTutorialOpen(true);
  }, []);

  const displayName = userDisplayName || user.displayName || user.email || 'Staff Zona Coworking';

  const selectTab = useCallback((tab: DocumentsTab) => {
    setActiveTab(tab);
    try {
      sessionStorage.setItem(TAB_STORAGE_KEY, tab);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleQuotesLoaded = useCallback((list: QuoteDocument[]) => {
    setQuotesList(list);
  }, []);

  const handleReceiptsLoaded = useCallback((list: ReceiptDocument[]) => {
    setReceiptsList(list);
  }, []);

  const handleViewLinkedReceipt = useCallback(
    (receipt: ReceiptDocument) => {
      selectTab('recibos');
      setOpenReceiptId(receipt.id);
    },
    [selectTab]
  );

  const handleViewSourceQuote = useCallback(
    (sourceQuoteId?: string, sourceQuoteNumber?: string) => {
      const match = quotesList.find((q) => {
        if (sourceQuoteId && q.id === sourceQuoteId) return true;
        if (
          !sourceQuoteId &&
          sourceQuoteNumber &&
          q.quoteNumber.trim().toLowerCase() === sourceQuoteNumber.trim().toLowerCase()
        ) {
          return true;
        }
        return false;
      });
      if (!match) {
        Swal.fire({
          title: 'Cotización no disponible',
          text: `La cotización ${sourceQuoteNumber || ''} fue eliminada o no se encuentra en el historial actual. Este recibo conserva su referencia informativa intacta.`,
          icon: 'info',
          confirmButtonColor: '#182865',
        });
        return;
      }
      selectTab('cotizaciones');
      setOpenQuoteId(match.id);
    },
    [quotesList, selectTab]
  );

  const handleCreateReceiptFromQuote = useCallback(
    async (quote: QuoteDocument) => {
      const linked = findLinkedReceiptsForQuote(quote, receiptsList);

      if (linked.length > 0) {
        const listSummary = linked
          .map((r) => `${r.receiptNumber} (${r.status})`)
          .join(', ');

        const decision = await Swal.fire({
          title: 'Ya existe un recibo relacionado',
          text: `La cotización ${quote.quoteNumber} ya tiene recibo(s) vinculado(s): ${listSummary}. ¿Deseas ver el recibo existente o crear uno nuevo igualmente?`,
          icon: 'warning',
          showCancelButton: true,
          showDenyButton: true,
          confirmButtonText: 'Ver recibo existente',
          denyButtonText: 'Crear otro recibo',
          cancelButtonText: 'Cancelar',
          confirmButtonColor: '#182865',
          denyButtonColor: '#FF9305',
          cancelButtonColor: '#64748b',
        });

        if (decision.isConfirmed) {
          handleViewLinkedReceipt(linked[0]);
          return;
        }
        if (!decision.isDenied) {
          return;
        }
      }

      const prefill = buildReceiptPrefillFromQuote(quote, displayName);
      setReceiptPrefill(prefill);
      selectTab('recibos');
    },
    [receiptsList, displayName, selectTab, handleViewLinkedReceipt]
  );

  return (
    <div className="space-y-5 sm:space-y-6 pb-10">
      {/* Private evaluation or isolated demo banner */}
      {isDemoMode ? (
        <div className="p-3 sm:p-3.5 rounded-2xl bg-teal-50 border border-teal-200 flex items-start sm:items-center gap-2.5 text-xs text-teal-950">
          <FlaskConical size={16} className="text-teal-700 shrink-0 mt-0.5 sm:mt-0" />
          <div className="min-w-0 leading-relaxed">
            <span className="font-bold">Entorno de demostración aislado: </span>
            <span className="text-teal-900">
              Todos los documentos, clientes y montos mostrados aquí son ficticios y se almacenan de forma independiente sin acceso a datos reales.
            </span>
          </div>
        </div>
      ) : (
        !QUOTES_MODULE_CONFIG.enabledForProduction && (
          <div className="p-3 sm:p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start sm:items-center gap-2.5 text-xs text-amber-950">
            <FlaskConical size={18} className="text-[#FF9305] shrink-0 mt-0.5 sm:mt-0" />
            <div className="min-w-0 leading-relaxed">
              <span className="font-bold">Fase de preparación y evaluación privada: </span>
              <span className="text-amber-900">
                No visible en producción ·{' '}
                {storageMode === 'sandbox'
                  ? 'Modo aislado local (sin escrituras en Firestore real, sin alterar reservas, pagos ni métricas)'
                  : 'Sincronización compartida en Firestore (/quotes y /receipts) solo para admin@zonacoworking.com'}
                . Numeración provisional mensual <strong className="font-mono">NN-MM-AAAA</strong> pendiente de aprobación final.
              </span>
            </div>
          </div>
        )
      )}

      {/* Main Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl md:text-3xl font-display font-bold text-[#182865] tracking-tight">
            Documentos
          </h1>
          <p className="text-slate-500 text-xs md:text-sm">
            Emisión y consulta de cotizaciones y recibos oficiales en PDF de Zona Coworking C.A.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsHelpOpen(true)}
          className="self-start sm:self-center px-3.5 min-h-[40px] rounded-xl bg-white border border-slate-200 hover:border-[#182865]/40 hover:bg-slate-50 text-[#182865] text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <HelpCircle size={15} className="text-[#FF9305] shrink-0" />
          <span>Cómo funciona</span>
        </button>
      </header>

      {/* Independent Segmented Navigation: COTIZACIONES | RECIBOS */}
      <div
        role="tablist"
        aria-label="Secciones de documentos"
        className="bg-slate-100 p-1.5 rounded-2xl border border-slate-200/90 grid grid-cols-2 sm:inline-grid sm:w-auto sm:min-w-[380px] gap-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cotizaciones'}
          onClick={() => selectTab('cotizaciones')}
          className={`px-3 sm:px-6 min-h-[46px] sm:min-h-[44px] rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'cotizaciones'
              ? 'bg-[#182865] text-white shadow-sm'
              : 'text-slate-600 hover:text-[#182865] hover:bg-white/70'
          }`}
        >
          <FileText size={16} className="shrink-0" />
          <span>COTIZACIONES</span>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold tabular-nums ${
              activeTab === 'cotizaciones'
                ? 'bg-white/15 text-white'
                : 'bg-slate-200/80 text-slate-600'
            }`}
          >
            {quotesList.filter((q) => !q.archived).length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'recibos'}
          onClick={() => selectTab('recibos')}
          className={`px-3 sm:px-6 min-h-[46px] sm:min-h-[44px] rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
            activeTab === 'recibos'
              ? 'bg-[#182865] text-white shadow-sm'
              : 'text-slate-600 hover:text-[#182865] hover:bg-white/70'
          }`}
        >
          <Receipt size={16} className="shrink-0" />
          <span>RECIBOS</span>
          <span
            className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold tabular-nums ${
              activeTab === 'recibos'
                ? 'bg-white/15 text-white'
                : 'bg-slate-200/80 text-slate-600'
            }`}
          >
            {receiptsList.filter((r) => !r.archived).length}
          </span>
        </button>
      </div>

      {/* Independent History Panels (always mounted to preserve filters & avoid reload flicker) */}
      <div className={activeTab === 'cotizaciones' ? 'block' : 'hidden'}>
        <QuotesModule
          user={user}
          userDisplayName={userDisplayName}
          events={events}
          onStartReservationFromQuote={onStartReservationFromQuote}
          embedded
          receiptsList={receiptsList}
          onQuotesLoaded={handleQuotesLoaded}
          onCreateReceiptFromQuote={handleCreateReceiptFromQuote}
          onViewLinkedReceipt={handleViewLinkedReceipt}
          openQuoteId={openQuoteId}
          onClearOpenQuote={() => setOpenQuoteId(null)}
        />
      </div>

      <div className={activeTab === 'recibos' ? 'block' : 'hidden'}>
        <ReceiptsHistoryPanel
          user={user}
          userDisplayName={userDisplayName}
          onReceiptsLoaded={handleReceiptsLoaded}
          initialPrefill={receiptPrefill}
          onClearPrefill={() => setReceiptPrefill(null)}
          openReceiptId={openReceiptId}
          onClearOpenReceipt={() => setOpenReceiptId(null)}
          onViewSourceQuote={handleViewSourceQuote}
        />
      </div>

      {/* Lazy-loaded Interactive Tutorial & Always-available Help */}
      {(isTutorialOpen || isHelpOpen) && (
        <Suspense fallback={null}>
          {isTutorialOpen && (
            <DocumentsTutorialModal
              isOpen={isTutorialOpen}
              onClose={handleCloseTutorial}
              onComplete={handleCloseTutorial}
            />
          )}
          {isHelpOpen && (
            <DocumentsHelpModal
              isOpen={isHelpOpen}
              onClose={() => setIsHelpOpen(false)}
              onReplayTutorial={handleReplayTutorial}
            />
          )}
        </Suspense>
      )}
    </div>
  );
}
