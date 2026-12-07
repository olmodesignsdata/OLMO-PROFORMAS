import { ImageOff } from 'lucide-react';
import { CSSProperties, ReactNode } from 'react';
import { VisualReferenceItem } from '../types/proforma';
import { normalizeVisualReferenceFitMode } from '../utils/formatters';
import { ResilientImage } from './ResilientImage';

interface VisualRefImageFrameProps {
  item: Pick<
    VisualReferenceItem,
    | 'imageDataUrl'
    | 'caption'
    | 'name'
    | 'size'
    | 'width'
    | 'height'
    | 'missingImage'
    | 'rotation'
    | 'fitMode'
    | 'cropZoom'
    | 'cropX'
    | 'cropY'
  >;
  alt: string;
  fallback?: ReactNode;
  isEnglish?: boolean;
  hideCaptionInFallback?: boolean;
}

export function VisualRefMissingPlaceholder({
  item,
  isEnglish = false,
  hideCaption = false,
}: {
  item: Pick<
    VisualReferenceItem,
    'caption' | 'name' | 'size' | 'width' | 'height'
  >;
  isEnglish?: boolean;
  hideCaption?: boolean;
}) {
  const label = (item.caption?.trim() || item.name?.trim() || '').trim();
  const hasDims =
    typeof item.width === 'number' &&
    item.width > 0 &&
    typeof item.height === 'number' &&
    item.height > 0;

  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center gap-1 rounded border border-dashed border-[#9ca3af] bg-[#e5e7eb] px-3 py-2 text-center text-zinc-700"
      role="img"
      aria-label={
        label ||
        (isEnglish
          ? 'Image not available on this device'
          : 'Imagen no disponible en este equipo')
      }
    >
      <ImageOff className="h-5 w-5 shrink-0 text-zinc-500" aria-hidden="true" />
      {!hideCaption && label ? (
        <span className="max-w-full truncate text-[11px] font-semibold text-zinc-800">
          {label}
        </span>
      ) : null}
      <span className="text-[10.5px] leading-tight font-medium text-zinc-600">
        {isEnglish
          ? 'Image not available on this device'
          : 'Imagen no disponible en este equipo'}
      </span>
      {hasDims ? (
        <span className="font-mono text-[9.5px] text-zinc-500 tabular-nums">
          {item.width} × {item.height} px
        </span>
      ) : null}
    </div>
  );
}

export function VisualRefImageFrame({
  item,
  alt,
  fallback,
  isEnglish = false,
  hideCaptionInFallback = false,
}: VisualRefImageFrameProps) {
  const fitMode = normalizeVisualReferenceFitMode(item.fitMode);
  const rotation =
    (((Math.round((item.rotation ?? 0) / 90) * 90) % 360) + 360) % 360;
  const zoom =
    typeof item.cropZoom === 'number' && Number.isFinite(item.cropZoom)
      ? Math.max(1, Math.min(2.5, item.cropZoom))
      : 1;
  const posX =
    typeof item.cropX === 'number' && Number.isFinite(item.cropX)
      ? Math.max(0, Math.min(100, item.cropX))
      : 50;
  const posY =
    typeof item.cropY === 'number' && Number.isFinite(item.cropY)
      ? Math.max(0, Math.min(100, item.cropY))
      : 50;

  const hasTransform = rotation !== 0 || zoom > 1.005;
  const style: CSSProperties | undefined =
    fitMode === 'cover' || hasTransform
      ? {
          objectPosition: `${posX}% ${posY}%`,
          ...(hasTransform
            ? {
                transform: `${rotation !== 0 ? `rotate(${rotation}deg) ` : ''}${
                  zoom > 1.005 ? `scale(${zoom})` : ''
                }`.trim(),
                transformOrigin: 'center center',
              }
            : {}),
        }
      : undefined;

  const resolvedFallback = fallback ?? (
    <VisualRefMissingPlaceholder
      item={item}
      isEnglish={isEnglish}
      hideCaption={hideCaptionInFallback}
    />
  );

  const rawSrc = item.imageDataUrl?.trim() ?? '';
  if (!rawSrc || item.missingImage) {
    return <>{resolvedFallback}</>;
  }

  return (
    <ResilientImage
      src={rawSrc}
      alt={alt}
      style={style}
      className={
        fitMode === 'cover'
          ? 'h-full w-full object-cover'
          : 'max-h-full max-w-full w-auto h-auto object-contain'
      }
      fallback={resolvedFallback}
    />
  );
}
