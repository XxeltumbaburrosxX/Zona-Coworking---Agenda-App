import React, { useEffect, useRef, useState } from 'react';
import { Download, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';

const A4_BASE_WIDTH = 720;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.0;
const ZOOM_STEP = 0.2;

interface Props {
  children: React.ReactNode;
  label?: string;
  onDownloadPdf?: () => void;
  downloadingPdf?: boolean;
}

/**
 * Contenedor A4 responsivo con ajuste proporcional automático y zoom manual.
 * Mantiene el documento en su ancho real de 720px para nunca deformar tablas ni textos
 * en teléfonos móviles, permitiendo alternar entre vista completa ajustada y lectura con zoom.
 */
export function DocumentPreviewViewport({
  children,
  label,
  onDownloadPdf,
  downloadingPdf = false,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  const [containerWidth, setContainerWidth] = useState<number>(A4_BASE_WIDTH + 32);
  const [sheetHeight, setSheetHeight] = useState<number>(920);
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit');
  const [manualScale, setManualScale] = useState<number>(1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const nextWidth = el.clientWidth;
      if (nextWidth > 0) {
        setContainerWidth(nextWidth);
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;

    const measureHeight = () => {
      const nextHeight = el.scrollHeight;
      if (nextHeight > 0) {
        setSheetHeight(nextHeight);
      }
    };

    measureHeight();
    const ro = new ResizeObserver(measureHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [children]);

  const horizontalPadding = containerWidth < 480 ? 12 : 28;
  const availableWidth = Math.max(240, containerWidth - horizontalPadding);
  const fitScale = Math.min(1, Math.max(MIN_ZOOM, availableWidth / A4_BASE_WIDTH));
  const activeScale = zoomMode === 'fit' ? fitScale : manualScale;
  const isScaled = activeScale < 0.999;

  const scaledWidth = Math.round(A4_BASE_WIDTH * activeScale);
  const scaledHeight = Math.round(sheetHeight * activeScale);
  const percent = Math.round(activeScale * 100);

  const handleZoomOut = () => {
    const base = zoomMode === 'fit' ? fitScale : manualScale;
    const next = Math.max(MIN_ZOOM, Math.round((base - ZOOM_STEP) * 100) / 100);
    setZoomMode('manual');
    setManualScale(next);
  };

  const handleZoomIn = () => {
    const base = zoomMode === 'fit' ? fitScale : manualScale;
    const next = Math.min(MAX_ZOOM, Math.round((base + ZOOM_STEP) * 100) / 100);
    setZoomMode('manual');
    setManualScale(next);
  };

  const handleFit = () => {
    setZoomMode('fit');
  };

  const handleFullSize = () => {
    setZoomMode('manual');
    setManualScale(1);
  };

  return (
    <div className="bg-slate-200/80 rounded-2xl border border-slate-300/80 overflow-hidden">
      {/* Compact zoom toolbar */}
      <div className="px-2.5 sm:px-3.5 py-2 bg-white/95 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={handleFit}
            className={`px-2.5 min-h-[38px] sm:min-h-[32px] rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
              zoomMode === 'fit'
                ? 'bg-[#182865] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Ajustar documento completo al ancho de pantalla"
          >
            <Maximize2 size={12} />
            <span>Ajustar</span>
          </button>

          <button
            type="button"
            onClick={handleZoomOut}
            disabled={activeScale <= MIN_ZOOM + 0.01}
            className="w-9 sm:w-8 min-h-[38px] sm:min-h-[32px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-40"
            aria-label="Alejar vista previa"
            title="Alejar"
          >
            <ZoomOut size={14} />
          </button>

          <span className="min-w-[44px] text-center text-[11px] font-bold text-[#182865] tabular-nums select-none">
            {percent}%
          </span>

          <button
            type="button"
            onClick={handleZoomIn}
            disabled={activeScale >= MAX_ZOOM - 0.01}
            className="w-9 sm:w-8 min-h-[38px] sm:min-h-[32px] rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer disabled:opacity-40"
            aria-label="Acercar vista previa"
            title="Acercar"
          >
            <ZoomIn size={14} />
          </button>

          <button
            type="button"
            onClick={handleFullSize}
            className={`px-2.5 min-h-[38px] sm:min-h-[32px] rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
              zoomMode === 'manual' && Math.abs(manualScale - 1) < 0.01
                ? 'bg-[#182865] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
            title="Tamaño real 100% (desliza para recorrer)"
          >
            100%
          </button>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {label && (
            <span className="hidden md:inline text-[11px] text-slate-500 font-medium">
              {label}
            </span>
          )}
          {onDownloadPdf && (
            <button
              type="button"
              onClick={onDownloadPdf}
              disabled={downloadingPdf}
              className="px-3 min-h-[38px] sm:min-h-[32px] rounded-lg bg-[#182865] hover:bg-[#1e3280] text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download size={13} />
              <span>{downloadingPdf ? 'Generando...' : 'Descargar PDF'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Subtle hint on narrow screens */}
      {fitScale < 0.92 && (
        <div className="px-3 py-1.5 bg-slate-100/90 border-b border-slate-200/80 text-[11px] text-slate-600 text-center sm:hidden">
          {zoomMode === 'fit'
            ? 'Vista A4 completa ajustada · Toca 100% o + para leer en detalle'
            : 'Desliza horizontal y verticalmente para recorrer el documento'}
        </div>
      )}

      {/* Scrollable Viewport */}
      <div
        ref={containerRef}
        className="w-full overflow-x-auto overflow-y-auto py-3 px-1.5 sm:p-4 touch-pan-x touch-pan-y"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div
          className="mx-auto relative"
          style={{
            width: `${scaledWidth}px`,
            height: `${scaledHeight}px`,
          }}
        >
          <div
            ref={sheetRef}
            style={{
              width: `${A4_BASE_WIDTH}px`,
              transform: isScaled ? `scale(${activeScale})` : undefined,
              transformOrigin: 'top left',
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
