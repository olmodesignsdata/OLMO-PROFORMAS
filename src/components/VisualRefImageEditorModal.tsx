import {
  Check,
  Loader2,
  Maximize2,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import { PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { VisualReferenceFitMode, VisualReferenceItem } from '../types/proforma';
import { normalizeVisualReferenceFitMode } from '../utils/formatters';
import { cropImageSrc, rotateImageSrc90 } from '../utils/logoUtils';
import { ResilientImage } from './ResilientImage';

interface VisualRefImageEditorModalProps {
  item: VisualReferenceItem | null;
  onClose: () => void;
  onApplyPatch: (refId: string, patch: Partial<VisualReferenceItem>) => void;
}

interface CropRectPct {
  x: number;
  y: number;
  w: number;
  h: number;
}

const FULL_CROP_RECT: CropRectPct = { x: 0, y: 0, w: 100, h: 100 };

export function VisualRefImageEditorModal({
  item,
  onClose,
  onApplyPatch,
}: VisualRefImageEditorModalProps) {
  const [workingSrc, setWorkingSrc] = useState('');
  const [rotation, setRotation] = useState(0);
  const [fitMode, setFitMode] = useState<VisualReferenceFitMode>('contain');
  const [cropZoom, setCropZoom] = useState(1);
  const [cropX, setCropX] = useState(50);
  const [cropY, setCropY] = useState(50);
  const [cropRect, setCropRect] = useState<CropRectPct>(FULL_CROP_RECT);
  const [cropDirty, setCropDirty] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragActionRef = useRef<{
    kind: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startX: number;
    startY: number;
    startRect: CropRectPct;
  } | null>(null);

  useEffect(() => {
    if (!item) return;
    setWorkingSrc(item.imageDataUrl);
    setRotation(((Math.round((item.rotation ?? 0) / 90) * 90) % 360 + 360) % 360);
    setFitMode(normalizeVisualReferenceFitMode(item.fitMode));
    setCropZoom(
      typeof item.cropZoom === 'number' && Number.isFinite(item.cropZoom)
        ? Math.max(1, Math.min(2.5, item.cropZoom))
        : 1
    );
    setCropX(
      typeof item.cropX === 'number' && Number.isFinite(item.cropX)
        ? Math.max(0, Math.min(100, item.cropX))
        : 50
    );
    setCropY(
      typeof item.cropY === 'number' && Number.isFinite(item.cropY)
        ? Math.max(0, Math.min(100, item.cropY))
        : 50
    );
    setCropRect(FULL_CROP_RECT);
    setCropDirty(false);
    setFeedback(null);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [item, isProcessing, onClose]);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const action = dragActionRef.current;
      const stage = stageRef.current;
      if (!action || !stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dxPct = ((e.clientX - action.startX) / rect.width) * 100;
      const dyPct = ((e.clientY - action.startY) / rect.height) * 100;
      const s = action.startRect;
      const minSize = 15;

      if (action.kind === 'move') {
        const nextX = Math.max(0, Math.min(100 - s.w, s.x + dxPct));
        const nextY = Math.max(0, Math.min(100 - s.h, s.y + dyPct));
        setCropRect({ ...s, x: nextX, y: nextY });
        setCropDirty(true);
        return;
      }

      let left = s.x;
      let top = s.y;
      let right = s.x + s.w;
      let bottom = s.y + s.h;

      if (action.kind === 'nw' || action.kind === 'sw') {
        left = Math.max(0, Math.min(right - minSize, s.x + dxPct));
      }
      if (action.kind === 'ne' || action.kind === 'se') {
        right = Math.min(100, Math.max(left + minSize, s.x + s.w + dxPct));
      }
      if (action.kind === 'nw' || action.kind === 'ne') {
        top = Math.max(0, Math.min(bottom - minSize, s.y + dyPct));
      }
      if (action.kind === 'sw' || action.kind === 'se') {
        bottom = Math.min(100, Math.max(top + minSize, s.y + s.h + dyPct));
      }

      setCropRect({
        x: left,
        y: top,
        w: right - left,
        h: bottom - top,
      });
      setCropDirty(true);
    };

    const handlePointerUp = () => {
      dragActionRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, []);

  if (!item) return null;

  const startDrag = (
    kind: 'move' | 'nw' | 'ne' | 'sw' | 'se',
    e: ReactPointerEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    dragActionRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...cropRect },
    };
  };

  const handleRotate = async (direction: 'left' | 'right') => {
    setFeedback(null);
    setIsProcessing(true);
    try {
      const baked = await rotateImageSrc90(workingSrc, direction);
      if (baked) {
        setWorkingSrc(baked.dataUrl);
        setRotation(0);
        setCropZoom(1);
        setCropX(50);
        setCropY(50);
        setCropRect(FULL_CROP_RECT);
        setCropDirty(false);
      } else {
        setRotation((prev) =>
          (((prev + (direction === 'right' ? 90 : -90)) % 360) + 360) % 360
        );
        setFeedback(
          'Rotación aplicada como ajuste visual; pulsa "Aplicar y guardar" para confirmar.'
        );
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleResetCropSelection = () => {
    setCropRect(FULL_CROP_RECT);
    setCropDirty(false);
    setFeedback(null);
  };

  const handleApplyAndSave = async () => {
    setFeedback(null);
    setIsProcessing(true);
    try {
      let finalSrc = workingSrc;
      let finalRotation = rotation;
      let finalFitMode = fitMode;
      let finalCropZoom = cropZoom;
      let finalCropX = cropX;
      let finalCropY = cropY;

      const hasCropSelection =
        cropDirty &&
        (cropRect.x > 0.5 ||
          cropRect.y > 0.5 ||
          cropRect.w < 99.5 ||
          cropRect.h < 99.5);

      if (hasCropSelection) {
        const cropped = await cropImageSrc(workingSrc, cropRect, rotation);
        if (cropped) {
          finalSrc = cropped.dataUrl;
          finalRotation = 0;
          finalCropZoom = 1;
          finalCropX = 50;
          finalCropY = 50;
        } else {
          const centerX = Math.max(
            0,
            Math.min(100, Math.round(cropRect.x + cropRect.w / 2))
          );
          const centerY = Math.max(
            0,
            Math.min(100, Math.round(cropRect.y + cropRect.h / 2))
          );
          const approxZoom = Math.max(
            1,
            Math.min(
              2.5,
              Number(
                (100 / Math.max(40, Math.min(cropRect.w, cropRect.h))).toFixed(2)
              )
            )
          );
          finalFitMode = 'cover';
          finalCropZoom = approxZoom;
          finalCropX = centerX;
          finalCropY = centerY;
        }
      }

      onApplyPatch(item.id, {
        imageDataUrl: finalSrc,
        rotation: finalRotation,
        fitMode: finalFitMode,
        cropZoom: finalCropZoom,
        cropX: finalCropX,
        cropY: finalCropY,
      });
      onClose();
    } finally {
      setIsProcessing(false);
    }
  };

  const hasVisibleCropTrim =
    cropRect.x > 0.5 ||
    cropRect.y > 0.5 ||
    cropRect.w < 99.5 ||
    cropRect.h < 99.5;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Recortar encuadre y rotar imagen"
      onClick={() => !isProcessing && onClose()}
      className="no-print fixed inset-0 z-[10200] flex items-center justify-center overflow-y-auto bg-zinc-950/70 p-4 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="my-auto flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
      >
        <div className="flex items-center justify-between gap-2 border-b border-zinc-200 bg-white px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
          <h3 className="text-xs font-semibold text-zinc-900 truncate dark:text-zinc-100">
            Recortar encuadre y rotar ·{' '}
            {item.caption.trim() || item.name || `Espacio ${item.slotIndex + 1}`}
          </h3>
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            aria-label="Cerrar editor de imagen"
            className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Barra superior simple: Rotar y ajuste de encuadre */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-zinc-200 bg-white px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-950/60">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleRotate('left')}
              title="Rotar 90° a la izquierda"
              className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              <span>90°</span>
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => void handleRotate('right')}
              title="Rotar 90° a la derecha"
              className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <RotateCw className="h-3 w-3" />
              <span>90°</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() =>
                setFitMode((prev) => (prev === 'cover' ? 'contain' : 'cover'))
              }
              title="Alternar encuadre completa o llenar cuadro"
              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                fitMode === 'cover'
                  ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                  : 'border-[#DCDAD3] bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
              }`}
            >
              <Maximize2 className="h-3 w-3" />
              <span>{fitMode === 'cover' ? 'Llenar cuadro' : 'Completa'}</span>
            </button>
            <button
              type="button"
              disabled={isProcessing || !hasVisibleCropTrim}
              onClick={handleResetCropSelection}
              title="Restablecer el marco al 100% de la imagen"
              className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              Imagen completa
            </button>
          </div>
        </div>

        {/* Lienzo interactivo */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          {feedback && (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
              {feedback}
            </div>
          )}

          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Arrastra las esquinas del recuadro para recortar el encuadre o rota la imagen, y luego pulsa &ldquo;Aplicar y guardar&rdquo;.
          </p>

          <div className="flex items-center justify-center rounded-lg border border-[#E5E4DF] bg-zinc-900/5 p-2.5 dark:border-zinc-800 dark:bg-zinc-950">
            <div
              ref={stageRef}
              className="relative inline-block select-none overflow-hidden rounded border border-zinc-300 bg-white dark:border-zinc-700"
            >
              <ResilientImage
                src={workingSrc}
                alt="Recortar y rotar imagen"
                style={{
                  objectPosition: `${cropX}% ${cropY}%`,
                  transform: `rotate(${rotation}deg) scale(${cropZoom})`,
                  transformOrigin: 'center center',
                }}
                className="block max-h-[42vh] max-w-full w-auto h-auto pointer-events-none select-none"
              />

              <div
                onPointerDown={(e) => startDrag('move', e)}
                style={{
                  left: `${cropRect.x}%`,
                  top: `${cropRect.y}%`,
                  width: `${cropRect.w}%`,
                  height: `${cropRect.h}%`,
                  boxShadow: '0 0 0 9999px rgba(9, 9, 11, 0.5)',
                }}
                className="absolute cursor-move border-2 border-white"
              >
                <div className="pointer-events-none absolute inset-0 border border-dashed border-amber-300/80" />
                {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => {
                  const posClass =
                    corner === 'nw'
                      ? '-left-1.5 -top-1.5 cursor-nwse-resize'
                      : corner === 'ne'
                        ? '-right-1.5 -top-1.5 cursor-nesw-resize'
                        : corner === 'sw'
                          ? '-left-1.5 -bottom-1.5 cursor-nesw-resize'
                          : '-right-1.5 -bottom-1.5 cursor-nwse-resize';
                  return (
                    <button
                      key={corner}
                      type="button"
                      aria-label={`Ajustar esquina ${corner}`}
                      onPointerDown={(e) => startDrag(corner, e)}
                      className={`absolute h-3.5 w-3.5 rounded-full border border-zinc-900 bg-white shadow ${posClass}`}
                    />
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-zinc-200 bg-white px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => void handleApplyAndSave()}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#8C5A32] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#744825] disabled:opacity-50 cursor-pointer"
          >
            {isProcessing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>{isProcessing ? 'Aplicando...' : 'Aplicar y guardar'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') {
    return modalContent;
  }
  return createPortal(modalContent, document.body);
}
