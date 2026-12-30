import {
  AlertTriangle,
  GripVertical,
  Link2,
  RotateCcw,
  Unlink,
} from 'lucide-react';
import {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_OLMO_MAIN_LOGO,
  resolveShowProductImageColumn,
  resolveTerminosBlocks,
} from '../data/defaults';
import {
  ComputedTotals,
  DocumentTranslationOptions,
  EditorTab,
  LogoAsset,
  ProductMergeableColumn,
  ProformaData,
  ProformaType,
  TableColumnWidths,
  VisualReferenceItem,
  VisualReferenceSize,
} from '../types/proforma';
import {
  clampFooterLogoHeightPx,
  clampFooterLogoWidthPx,
  clampVisualReferenceHeightPx,
  clampVisualReferenceWidthPct,
  computeProductCellMergeMap,
  computeSpaceSubtotals,
  EditableTableColumnKey,
  formatCurrencyInlineLabel,
  formatMoney,
  formatProformaNumberLabel,
  getColumnMinWidthPct,
  getCompanyHeaderLines,
  getConsecutiveSpaceRuns,
  getEditableTableColumnKeys,
  getFooterLogoDimensionsPx,
  getProductItemImageLayout,
  getProductItemImages,
  getVisualReferenceBoxHeightPx,
  getVisualReferenceWidthPct,
  hasAnyItemSpace,
  isProformaDraft,
  isVisualReferenceActive,
  normalizeSpreadsheetParagraphs,
  normalizeVisualReferenceSize,
  packVisualReferenceRows,
  resolveFooterLogosForData,
  resolveShowAcabadoColumn,
  resolveShowSpaceSubtotals,
  resolveTableColumnWidths,
} from '../utils/formatters';
import {
  DEFAULT_DOCUMENT_TRANSLATION_OPTIONS,
  formatDateForDocument,
  getPreviewDocLabels,
  getTranslatedProformaForDocument,
} from '../utils/documentTranslator';
import {
  clampPreviewZoom,
  CtrlWheelZoomBox,
  PreviewZoomControls,
} from './PreviewZoomControls';
import { ResilientImage } from './ResilientImage';
import { VisualRefImageFrame } from './VisualRefImageFrame';

interface ProformaPreviewProps {
  data: ProformaData;
  totals: ComputedTotals;
  mainLogo: LogoAsset;
  footerLogos: Array<LogoAsset | null>;
  canEditVisualRefs?: boolean;
  showPageThumbnails?: boolean;
  compactReadOnly?: boolean;
  idPrefix?: string;
  onChangeVisualReferenceSize?: (
    refId: string,
    nextSize: VisualReferenceSize
  ) => void;
  onUpdateVisualReference?: (
    refId: string,
    patch: Partial<VisualReferenceItem>
  ) => void;
  onReorderVisualReferences?: (fromId: string, toId: string) => void;
  onChangeTableColumnWidths?: (
    proformaType: ProformaType,
    widths: TableColumnWidths
  ) => void;
  onUpdateFooterLogo?: (logoId: string, patch: Partial<LogoAsset>) => void;
  onToggleProductCellMerge?: (
    itemId: string,
    col: ProductMergeableColumn
  ) => void;
  onUnmergeProductCellSpan?: (
    anchorItemId: string,
    col: ProductMergeableColumn
  ) => void;
  onNavigateToEditorSection?: (tab: EditorTab, targetKey: string) => void;
  translationOptions?: DocumentTranslationOptions;
  onChangeTranslationOptions?: (next: DocumentTranslationOptions) => void;
}

const SHEET_BASE_WIDTH_PX = 816;

export function ProformaPreview({
  data,
  totals,
  mainLogo,
  footerLogos,
  canEditVisualRefs = false,
  showPageThumbnails = false,
  compactReadOnly = false,
  idPrefix = '',
  onChangeVisualReferenceSize,
  onUpdateVisualReference,
  onReorderVisualReferences,
  onChangeTableColumnWidths,
  onUpdateFooterLogo,
  onToggleProductCellMerge,
  onUnmergeProductCellSpan,
  onNavigateToEditorSection,
  translationOptions = DEFAULT_DOCUMENT_TRANSLATION_OPTIONS,
  onChangeTranslationOptions,
}: ProformaPreviewProps) {
  const [zoom, setZoom] = useState<number>(100);
  const [containerWidthPx, setContainerWidthPx] = useState<number>(0);
  const [unscaledHeightPx, setUnscaledHeightPx] = useState<number>(0);
  const [activePageId, setActivePageId] = useState<string>(`${idPrefix}proforma-page-1`);
  const [draggedRefId, setDraggedRefId] = useState<string | null>(null);
  const [dragOverRefId, setDragOverRefId] = useState<string | null>(null);
  const [resizingRefId, setResizingRefId] = useState<string | null>(null);
  const [resizingFooterLogoId, setResizingFooterLogoId] = useState<string | null>(null);
  const [resizingColKey, setResizingColKey] = useState<EditableTableColumnKey | null>(null);

  type VisualRefCorner = 'nw' | 'ne' | 'sw' | 'se';

  const previewViewportRef = useRef<HTMLDivElement | null>(null);
  const zoomRootRef = useRef<HTMLDivElement | null>(null);
  const suppressClickUntilRef = useRef<number>(0);

  const resizeSessionRef = useRef<{
    refId: string;
    corner: VisualRefCorner;
    startX: number;
    startY: number;
    startWidthPct: number;
    startHeightPx: number;
    rowWidthPx: number;
    zoomFactor: number;
  } | null>(null);

  const footerLogoResizeSessionRef = useRef<{
    logoId: string;
    startX: number;
    startY: number;
    startWidthPx: number;
    startHeightPx: number;
    zoomFactor: number;
  } | null>(null);

  const colResizeSessionRef = useRef<{
    leftKey: EditableTableColumnKey;
    rightKey: EditableTableColumnKey;
    proformaType: ProformaType;
    showImageColumn: boolean;
    showAcabadoColumn: boolean;
    startX: number;
    tableWidthPx: number;
    zoomFactor: number;
    startWidths: Record<EditableTableColumnKey, number>;
  } | null>(null);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const colSession = colResizeSessionRef.current;
      if (colSession && onChangeTableColumnWidths) {
        const scale = Math.max(0.25, colSession.zoomFactor);
        const dxPx = (e.clientX - colSession.startX) / scale;
        const deltaPct = (dxPx / Math.max(240, colSession.tableWidthPx)) * 100;
        const minL = getColumnMinWidthPct(colSession.leftKey);
        const minR = getColumnMinWidthPct(colSession.rightKey);
        const startL = colSession.startWidths[colSession.leftKey];
        const startR = colSession.startWidths[colSession.rightKey];
        const clampedDelta = Math.max(
          minL - startL,
          Math.min(startR - minR, deltaPct)
        );
        const nextL = Math.round((startL + clampedDelta) * 10) / 10;
        const nextR = Math.round((startR - clampedDelta) * 10) / 10;
        const nextWidths: TableColumnWidths = {};
        for (const k of getEditableTableColumnKeys(
          colSession.proformaType,
          colSession.showImageColumn,
          colSession.showAcabadoColumn
        )) {
          if (k === colSession.leftKey) nextWidths[k] = nextL;
          else if (k === colSession.rightKey) nextWidths[k] = nextR;
          else nextWidths[k] = colSession.startWidths[k];
        }
        suppressClickUntilRef.current = Date.now() + 250;
        onChangeTableColumnWidths(colSession.proformaType, nextWidths);
        return;
      }

      const fSession = footerLogoResizeSessionRef.current;
      if (fSession && onUpdateFooterLogo) {
        const scale = Math.max(0.25, fSession.zoomFactor);
        const dxPx = (e.clientX - fSession.startX) / scale;
        const dyPx = (e.clientY - fSession.startY) / scale;
        const nextWidthPx = clampFooterLogoWidthPx(fSession.startWidthPx + dxPx);
        const nextHeightPx = clampFooterLogoHeightPx(fSession.startHeightPx + dyPx);
        suppressClickUntilRef.current = Date.now() + 250;
        onUpdateFooterLogo(fSession.logoId, {
          customWidthPx: nextWidthPx,
          customHeightPx: nextHeightPx,
        });
        return;
      }

      const session = resizeSessionRef.current;
      if (!session || !onUpdateVisualReference) return;

      const scale = Math.max(0.25, session.zoomFactor);
      const xSign = session.corner === 'nw' || session.corner === 'sw' ? -1 : 1;
      const ySign = session.corner === 'nw' || session.corner === 'ne' ? -1 : 1;
      const dxPx = ((e.clientX - session.startX) / scale) * xSign;
      const dyPx = ((e.clientY - session.startY) / scale) * ySign;

      const rowWidth = Math.max(240, session.rowWidthPx);
      const deltaPct = (dxPx / rowWidth) * 100;
      const nextWidthPct = clampVisualReferenceWidthPct(
        session.startWidthPct + deltaPct
      );
      const nextHeightPx = clampVisualReferenceHeightPx(
        session.startHeightPx + dyPx
      );

      suppressClickUntilRef.current = Date.now() + 250;
      onUpdateVisualReference(session.refId, {
        customWidthPct: nextWidthPct,
        customHeightPx: nextHeightPx,
      });
    };

    const handlePointerUp = () => {
      if (colResizeSessionRef.current) {
        colResizeSessionRef.current = null;
        setResizingColKey(null);
        suppressClickUntilRef.current = Date.now() + 250;
      }
      if (footerLogoResizeSessionRef.current) {
        footerLogoResizeSessionRef.current = null;
        setResizingFooterLogoId(null);
        suppressClickUntilRef.current = Date.now() + 250;
      }
      if (resizeSessionRef.current) {
        resizeSessionRef.current = null;
        setResizingRefId(null);
        suppressClickUntilRef.current = Date.now() + 250;
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [onUpdateVisualReference, onChangeTableColumnWidths, onUpdateFooterLogo]);

  useEffect(() => {
    if (compactReadOnly) return;
    const viewportEl = previewViewportRef.current;
    const rootEl = zoomRootRef.current;
    const updateSizes = () => {
      if (viewportEl) {
        setContainerWidthPx(viewportEl.clientWidth);
      }
      if (rootEl) {
        setUnscaledHeightPx(rootEl.offsetHeight);
      }
    };
    updateSizes();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      updateSizes();
    });
    if (viewportEl) observer.observe(viewportEl);
    if (rootEl) observer.observe(rootEl);
    return () => observer.disconnect();
  }, [compactReadOnly]);

  const fitScale =
    !compactReadOnly && containerWidthPx > 0
      ? Math.min(
          1,
          Math.max(0.28, (containerWidthPx - 12) / SHEET_BASE_WIDTH_PX)
        )
      : 1;
  const effectiveScale = !compactReadOnly
    ? Math.round((zoom / 100) * fitScale * 1000) / 1000
    : 1;

  const startResizeFooterLogo = (
    logo: LogoAsset,
    e: ReactPointerEvent<HTMLButtonElement>
  ) => {
    if (!onUpdateFooterLogo) return;
    e.preventDefault();
    e.stopPropagation();
    const dims = getFooterLogoDimensionsPx(logo);
    const zoomFactor = !compactReadOnly ? effectiveScale : 1;
    setResizingFooterLogoId(logo.id);
    footerLogoResizeSessionRef.current = {
      logoId: logo.id,
      startX: e.clientX,
      startY: e.clientY,
      startWidthPx: dims.widthPx,
      startHeightPx: dims.heightPx,
      zoomFactor,
    };
  };

  const startResizeVisualRef = (
    ref: VisualReferenceItem,
    corner: VisualRefCorner,
    e: ReactPointerEvent<HTMLButtonElement>
  ) => {
    if (!onUpdateVisualReference) return;
    e.preventDefault();
    e.stopPropagation();
    const cardEl = e.currentTarget.closest('figure');
    const rowEl = cardEl?.parentElement;
    const rowWidthPx = rowEl ? rowEl.getBoundingClientRect().width : 728;
    const zoomFactor = !compactReadOnly ? effectiveScale : 1;

    setResizingRefId(ref.id);
    resizeSessionRef.current = {
      refId: ref.id,
      corner,
      startX: e.clientX,
      startY: e.clientY,
      startWidthPct: getVisualReferenceWidthPct(ref),
      startHeightPx: getVisualReferenceBoxHeightPx(ref),
      rowWidthPx: rowWidthPx / Math.max(0.25, zoomFactor),
      zoomFactor,
    };
  };

  const proformaType = data.proformaType ?? 'mobiliario';
  const { data: viewData, totals: viewTotals, isEnglish } =
    getTranslatedProformaForDocument(data, totals, translationOptions);
  const showImageColumn = resolveShowProductImageColumn(viewData);
  const showAcabadoColumn = resolveShowAcabadoColumn(viewData);
  const hasSpaces = hasAnyItemSpace(viewData.items);
  const showSpaceSubtotals = resolveShowSpaceSubtotals(viewData);
  const spaceSubtotals = hasSpaces ? computeSpaceSubtotals(viewData.items) : [];
  const spaceRuns = hasSpaces ? getConsecutiveSpaceRuns(viewData.items) : [];
  const docLabels = getPreviewDocLabels(
    proformaType,
    translationOptions,
    showImageColumn,
    showAcabadoColumn
  );
  const colWidths = resolveTableColumnWidths(
    proformaType,
    viewData.tableColumnWidthsByType,
    showImageColumn,
    showAcabadoColumn
  );
  const hasCustomColWidths = Boolean(
    viewData.tableColumnWidthsByType?.[proformaType] &&
      Object.keys(viewData.tableColumnWidthsByType[proformaType] ?? {}).length > 0
  );

  const startResizeTableColumn = (
    leftKey: EditableTableColumnKey,
    rightKey: EditableTableColumnKey,
    e: ReactPointerEvent<HTMLSpanElement>
  ) => {
    if (!onChangeTableColumnWidths || compactReadOnly) return;
    e.preventDefault();
    e.stopPropagation();
    const tableEl = e.currentTarget.closest('table');
    const zoomFactor = !compactReadOnly ? effectiveScale : 1;
    const rawTableW = tableEl ? tableEl.getBoundingClientRect().width : 728;
    setResizingColKey(leftKey);
    colResizeSessionRef.current = {
      leftKey,
      rightKey,
      proformaType,
      showImageColumn,
      showAcabadoColumn,
      startX: e.clientX,
      tableWidthPx: rawTableW / Math.max(0.25, zoomFactor),
      zoomFactor,
      startWidths: {
        productoPct: colWidths.productoPct,
        imagenPct: colWidths.imagenPct,
        acabadoPct: colWidths.acabadoPct,
        descripcionPct: colWidths.descripcionPct,
        cantidadPct: colWidths.cantidadPct,
        valorUnitarioPct: colWidths.valorUnitarioPct,
        valorPct: colWidths.valorPct,
      },
    };
  };

  const getClickableSectionProps = (
    tab: EditorTab,
    targetKey: string,
    label: string,
    isThumbnail: boolean
  ) => {
    if (isThumbnail || compactReadOnly || !onNavigateToEditorSection) {
      return {};
    }
    return {
      onClick: (e: ReactMouseEvent<HTMLElement>) => {
        if (Date.now() < suppressClickUntilRef.current) return;
        const selection = window.getSelection();
        if (selection && selection.toString().trim().length > 0) return;
        e.stopPropagation();
        onNavigateToEditorSection(tab, targetKey);
      },
      title: `Clic para editar: ${label}`,
      className:
        'cursor-pointer rounded-sm transition-shadow hover:ring-1 hover:ring-[#8C5A32]/35',
    };
  };

  const renderColumnResizeHandle = (
    leftKey: EditableTableColumnKey,
    rightKey: EditableTableColumnKey,
    isThumbnail: boolean
  ) => {
    if (isThumbnail || compactReadOnly || !onChangeTableColumnWidths) return null;
    const isActive = resizingColKey === leftKey;
    return (
      <span
        role="separator"
        aria-orientation="vertical"
        title="Arrastra para ajustar el ancho de esta columna"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => startResizeTableColumn(leftKey, rightKey, e)}
        className="no-print group/colhandle absolute -right-1.5 top-0 bottom-0 z-10 flex w-3 cursor-col-resize items-center justify-center select-none"
      >
        <span
          className={`h-4/5 w-[2px] rounded-full transition-colors ${
            isActive
              ? 'bg-[#D59B69]'
              : 'bg-white/25 group-hover/colhandle:bg-[#D59B69]'
          }`}
        />
      </span>
    );
  };

  const effectiveMainLogo = mainLogo?.dataUrl ? mainLogo : DEFAULT_OLMO_MAIN_LOGO;
  const activeFooterLogos = resolveFooterLogosForData(viewData, footerLogos);
  const companyHeaderLines = getCompanyHeaderLines(viewData.company);

  const renderFooterLogosBand = (
    isThumbnail: boolean,
    allowResizeHandles: boolean
  ) => {
    if (activeFooterLogos.length === 0) return null;
    const logosNav = getClickableSectionProps(
      'cliente',
      'section-logos',
      'Logos de Pie de Página',
      isThumbnail
    );
    const canDragResize =
      allowResizeHandles &&
      !isThumbnail &&
      !compactReadOnly &&
      Boolean(onUpdateFooterLogo);

    return (
      <div className="mb-3">
        <div
          onClick={logosNav.onClick}
          title={logosNav.title}
          className={`flex flex-wrap items-center gap-4 ${logosNav.className ?? ''}`}
        >
          {activeFooterLogos.map((logo) => {
            const dims = getFooterLogoDimensionsPx(logo);
            const isResizingLogo =
              canDragResize && resizingFooterLogoId === logo.id;
            return (
              <div
                key={logo.id}
                style={{
                  width: `${dims.widthPx}px`,
                  height: `${dims.heightPx}px`,
                }}
                className={`group/flogo relative flex shrink-0 items-center justify-start transition-shadow bg-transparent ${
                  isResizingLogo
                    ? 'rounded-xs ring-1 ring-[#8C5A32] bg-white/80'
                    : canDragResize
                      ? 'rounded-xs hover:ring-1 hover:ring-[#8C5A32]/40'
                      : ''
                }`}
              >
                <ResilientImage
                  src={logo.dataUrl}
                  alt={logo.name || 'Logo aliado'}
                  crossOrigin="anonymous"
                  style={{
                    maxWidth: `${dims.widthPx}px`,
                    maxHeight: `${dims.heightPx}px`,
                  }}
                  className="w-auto h-auto object-contain object-left select-none"
                />
                {isResizingLogo && (
                  <span className="no-print pointer-events-none absolute -top-5 left-0 rounded bg-zinc-900/85 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-white tabular-nums whitespace-nowrap shadow-xs">
                    {dims.widthPx}×{dims.heightPx}px
                  </span>
                )}
                {canDragResize && (
                  <button
                    type="button"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => startResizeFooterLogo(logo, e)}
                    title="Arrastra desde esta esquina para cambiar el tamaño del logo"
                    aria-label={`Redimensionar logo ${logo.name || 'aliado'}`}
                    className={`no-print absolute -right-1 -bottom-1 z-10 flex h-3 w-3 cursor-nwse-resize items-center justify-center rounded-xs border border-[#8C5A32] bg-white shadow-xs transition-opacity ${
                      isResizingLogo
                        ? 'opacity-100'
                        : 'opacity-0 group-hover/flogo:opacity-100'
                    }`}
                  >
                    <span className="h-1 w-1 rounded-full bg-[#8C5A32]" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const loadedVisualRefs = [...(viewData.visualReferences ?? [])]
    .filter((ref) => isVisualReferenceActive(ref))
    .sort((a, b) => a.slotIndex - b.slotIndex);

  const packedVisualRows = packVisualReferenceRows(loadedVisualRefs);
  const visualRefPages: VisualReferenceItem[][][] = [];
  const maxBodyBudgetPx = activeFooterLogos.length > 0 ? 790 : 830;
  let currentPageRows: VisualReferenceItem[][] = [];
  let currentPageHeightPx = 0;

  for (const row of packedVisualRows) {
    const imgBoxHeightPx = Math.max(
      ...row.map((r) => getVisualReferenceBoxHeightPx(r))
    );
    const maxCaptionLines = row.reduce((maxLines, item) => {
      const cap = item.caption.trim();
      if (!cap) return maxLines;
      const widthPct = getVisualReferenceWidthPct(item);
      const charsPerLine = Math.max(20, Math.round((widthPct / 100) * 92));
      return Math.max(maxLines, Math.ceil(cap.length / charsPerLine));
    }, 0);
    const captionPx = maxCaptionLines > 0 ? 18 + maxCaptionLines * 16 : 0;
    const estimatedRowPx = imgBoxHeightPx + captionPx + 16;

    if (
      currentPageRows.length > 0 &&
      currentPageHeightPx + estimatedRowPx > maxBodyBudgetPx
    ) {
      visualRefPages.push(currentPageRows);
      currentPageRows = [row];
      currentPageHeightPx = estimatedRowPx;
    } else {
      currentPageRows.push(row);
      currentPageHeightPx += estimatedRowPx;
    }
  }
  if (currentPageRows.length > 0) {
    visualRefPages.push(currentPageRows);
  }

  const totalPages = 3 + visualRefPages.length;
  const termsPageNumber = 2 + visualRefPages.length;
  const bankPageNumber = 3 + visualRefPages.length;

  const activePayments = viewTotals.paymentRows.filter((p) => p.porcentaje > 0);
  const displayedPayments =
    activePayments.length > 0 ? activePayments : viewTotals.paymentRows;

  const scrollToPage = (pageId: string) => {
    setActivePageId(pageId);
    const el = document.getElementById(pageId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  type ThumbnailKind = 'products' | 'refs' | 'terms' | 'bank';
  const pageThumbnails: Array<{
    id: string;
    pageNumber: number;
    shortTitle: string;
    navLabel: string;
    kind: ThumbnailKind;
    pageRefs?: VisualReferenceItem[][];
    pageIdx?: number;
  }> = [
    {
      id: `${idPrefix}proforma-page-1`,
      pageNumber: 1,
      shortTitle: isEnglish ? 'Products & Totals' : 'Productos y Totales',
      navLabel: isEnglish ? 'Pg. 1 · Products' : 'Pág. 1 · Productos',
      kind: 'products',
    },
    ...visualRefPages.map((pageRows, pageIdx) => ({
      id: `${idPrefix}proforma-page-refs-${pageIdx}`,
      pageNumber: 2 + pageIdx,
      shortTitle: isEnglish
        ? pageIdx === 0
          ? 'Visual References'
          : 'Visual Refs (cont.)'
        : pageIdx === 0
          ? 'Referencias Visuales'
          : 'Referencias (cont.)',
      navLabel: isEnglish
        ? pageIdx === 0
          ? `Pg. ${2 + pageIdx} · Visual Refs`
          : `Pg. ${2 + pageIdx} · Refs (${pageIdx + 1})`
        : pageIdx === 0
          ? `Pág. ${2 + pageIdx} · Referencias`
          : `Pág. ${2 + pageIdx} · Ref. (${pageIdx + 1})`,
      kind: 'refs' as const,
      pageRefs: pageRows,
      pageIdx,
    })),
    {
      id: `${idPrefix}proforma-page-2`,
      pageNumber: termsPageNumber,
      shortTitle: isEnglish ? 'Terms & Specs' : 'Términos y Especif.',
      navLabel: isEnglish
        ? `Pg. ${termsPageNumber} · Terms`
        : `Pág. ${termsPageNumber} · Términos`,
      kind: 'terms',
    },
    {
      id: `${idPrefix}proforma-page-3`,
      pageNumber: bankPageNumber,
      shortTitle: isEnglish ? 'Bank, Payments & Sign.' : 'Banco, Pagos y Firmas',
      navLabel: isEnglish
        ? `Pg. ${bankPageNumber} · Bank & Sign.`
        : `Pág. ${bankPageNumber} · Banco y Firmas`,
      kind: 'bank',
    },
  ];

  const pageIdsKey = pageThumbnails.map((p) => p.id).join('|');

  useEffect(() => {
    if (!showPageThumbnails) return;
    const ids = pageIdsKey.split('|').filter(Boolean);
    if (ids.length === 0) return;

    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (elements.length === 0) return;

    const ratios = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          ratios.set(entry.target.id, entry.intersectionRatio);
        });
        let bestId = ids[0];
        let bestRatio = -1;
        ids.forEach((id) => {
          const ratio = ratios.get(id) ?? 0;
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestId = id;
          }
        });
        if (bestRatio > 0) {
          setActivePageId(bestId);
        }
      },
      {
        threshold: [0.1, 0.25, 0.5, 0.75],
        rootMargin: '-80px 0px -20% 0px',
      }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [showPageThumbnails, pageIdsKey]);

  const navButtons = pageThumbnails.map((thumb) => ({
    id: thumb.id,
    label: thumb.navLabel,
  }));

  const sheetClassName = (isThumbnail: boolean) =>
    isThumbnail
      ? 'flex w-[816px] min-h-[1056px] flex-col justify-between bg-white p-11 text-zinc-900'
      : compactReadOnly
        ? 'proforma-sheet flex w-full max-w-[816px] min-h-[1056px] flex-col justify-between border border-[#E5E4DF] bg-white p-9 sm:p-11 shadow-xs scroll-mt-[calc(var(--olmo-workspace-top,155px)+72px)]'
        : 'proforma-sheet flex w-[816px] shrink-0 min-h-[1056px] flex-col justify-between border border-[#E5E4DF] bg-white p-11 shadow-xs scroll-mt-[calc(var(--olmo-workspace-top,155px)+72px)]';

  const renderPage1Sheet = (isThumbnail = false) => {
    const SheetTag = isThumbnail ? 'div' : 'article';
    return (
      <SheetTag
        id={isThumbnail ? undefined : `${idPrefix}proforma-page-1`}
        className={sheetClassName(isThumbnail)}
      >
        <div>
          {/* Encabezado Principal */}
          <div className="flex flex-col justify-between gap-6 border-b-2 border-[#27272a] pb-5 sm:flex-row sm:items-start">
            <div className="min-w-0 flex-1">
              {/* Logo principal fijo OLMO B.N. */}
              {(() => {
                const logoNav = getClickableSectionProps(
                  'cliente',
                  'section-logos',
                  'Logos de la Proforma',
                  isThumbnail
                );
                return (
                  <div
                    onClick={logoNav.onClick}
                    title={logoNav.title}
                    className={`flex h-14 max-w-[210px] items-center ${logoNav.className ?? ''}`}
                  >
                    <ResilientImage
                      src={effectiveMainLogo.dataUrl}
                      alt={effectiveMainLogo.name || 'OLMO B.N.'}
                      crossOrigin="anonymous"
                      className="max-h-14 max-w-[210px] w-auto h-auto object-contain object-left"
                      fallback={
                        <img
                          src={DEFAULT_OLMO_MAIN_LOGO.dataUrl}
                          alt="OLMO B.N."
                          crossOrigin="anonymous"
                          className="max-h-14 max-w-[210px] w-auto h-auto object-contain object-left"
                        />
                      }
                    />
                  </div>
                );
              })()}

              {companyHeaderLines.length > 0 && (() => {
                const compNav = getClickableSectionProps(
                  'cliente',
                  'doc.company',
                  'Datos del Estudio Emisor',
                  isThumbnail
                );
                return (
                  <div
                    onClick={compNav.onClick}
                    title={compNav.title}
                    className={`mt-2.5 w-full max-w-none space-y-0.5 text-[11.5px] leading-relaxed text-zinc-600 ${compNav.className ?? ''}`}
                  >
                    {companyHeaderLines.map((line, idx) => (
                      <p
                        key={idx}
                        className={`w-full max-w-none break-words ${
                          idx === 0 && viewData.company.razonSocial.trim()
                            ? 'font-medium text-zinc-800'
                            : ''
                        }`}
                      >
                        {line}
                      </p>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* Caja Consecutivo */}
            {(() => {
              const ctrlNav = getClickableSectionProps(
                'cliente',
                'doc.consecutivo',
                'Nº de Proforma (Consecutivo)',
                isThumbnail
              );
              const fechaNav = getClickableSectionProps(
                'cliente',
                'cp.fecha',
                'Fecha de Emisión',
                isThumbnail
              );
              const validezNav = getClickableSectionProps(
                'cliente',
                'cp.validez',
                'Validez de la Proforma',
                isThumbnail
              );
              const monedaNav = getClickableSectionProps(
                'cliente',
                'cp.moneda',
                'Moneda',
                isThumbnail
              );
              return (
                <div
                  onClick={ctrlNav.onClick}
                  title={ctrlNav.title}
                  className={`min-w-[210px] shrink-0 rounded border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-3 text-right sm:text-center ${ctrlNav.className ?? ''}`}
                >
                  <div className="text-[10px] font-semibold tracking-wider text-zinc-500">
                    {isEnglish ? 'PROFORMA QUOTATION' : 'PROFORMA DE COTIZACIÓN'}
                  </div>
                  <div className="mt-1 font-mono text-2xl font-bold text-zinc-900 tabular-nums">
                    {isProformaDraft(viewData)
                      ? formatProformaNumberLabel(viewData).toUpperCase()
                      : `${docLabels.numberPrefix} ${viewData.consecutivo}`}
                  </div>
                  <div className="mt-2.5 space-y-1 border-t border-[#E5E4DF] pt-2 text-left text-[11px] text-zinc-600">
                    <div
                      onClick={fechaNav.onClick}
                      title={fechaNav.title}
                      className={`flex justify-between gap-3 px-1 -mx-1 ${fechaNav.className ?? ''}`}
                    >
                      <span className="text-zinc-500">
                        {isEnglish ? 'Date:' : 'Fecha:'}
                      </span>
                      <span className="font-medium text-zinc-800 tabular-nums">
                        {formatDateForDocument(viewData.clientProject.fecha, translationOptions)}
                      </span>
                    </div>
                    <div
                      onClick={validezNav.onClick}
                      title={validezNav.title}
                      className={`flex justify-between gap-3 px-1 -mx-1 ${validezNav.className ?? ''}`}
                    >
                      <span className="text-zinc-500">
                        {isEnglish ? 'Validity:' : 'Validez:'}
                      </span>
                      <span className="font-medium text-zinc-800">
                        {viewData.clientProject.validez || (isEnglish ? '15 Days' : '15 Días')}
                      </span>
                    </div>
                    <div
                      onClick={monedaNav.onClick}
                      title={monedaNav.title}
                      className={`flex justify-between gap-3 px-1 -mx-1 ${monedaNav.className ?? ''}`}
                    >
                      <span className="text-zinc-500">
                        {isEnglish ? 'Currency:' : 'Moneda:'}
                      </span>
                      <span className="font-medium text-zinc-800">
                        {viewData.clientProject.moneda}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Datos del Cliente y Proyecto */}
          {(() => {
            const clientSectionNav = getClickableSectionProps(
              'cliente',
              'section-cliente-proyecto',
              'Datos del Cliente y Proyecto',
              isThumbnail
            );
            const clienteNav = getClickableSectionProps('cliente', 'cp.cliente', 'Cliente', isThumbnail);
            const contactoNav = getClickableSectionProps('cliente', 'cp.contacto', 'Contacto', isThumbnail);
            const telefonoNav = getClickableSectionProps('cliente', 'cp.telefono', 'Teléfono', isThumbnail);
            const correoNav = getClickableSectionProps('cliente', 'cp.correo', 'Correo', isThumbnail);
            const proyectoNav = getClickableSectionProps('cliente', 'cp.proyecto', 'Proyecto', isThumbnail);
            const ubicacionNav = getClickableSectionProps('cliente', 'cp.ubicacion', 'Ubicación', isThumbnail);
            const fechaCellNav = getClickableSectionProps('cliente', 'cp.fecha', 'Fecha de Emisión', isThumbnail);
            const validezCellNav = getClickableSectionProps('cliente', 'cp.validez', 'Validez de la Proforma', isThumbnail);
            return (
              <div className="mt-6">
                <h2
                  onClick={clientSectionNav.onClick}
                  title={clientSectionNav.title}
                  className={`mb-2 inline-block text-[11px] font-bold tracking-wider text-zinc-900 ${clientSectionNav.className ?? ''}`}
                >
                  {docLabels.clientSectionTitle}
                </h2>
                <div className="grid grid-cols-1 border border-[#E5E4DF] text-[12px] sm:grid-cols-2">
                  <div className="divide-y divide-[#E5E4DF] sm:border-r sm:border-[#E5E4DF]">
                    <div
                      onClick={clienteNav.onClick}
                      title={clienteNav.title}
                      className={`grid grid-cols-[105px_1fr] ${clienteNav.className ?? ''}`}
                    >
                      <div className="bg-[#FAF9F6] px-3 py-1.5 font-semibold text-zinc-600">
                        {docLabels.clientLabel}
                      </div>
                      <div className="px-3 py-1.5 font-medium text-zinc-900">
                        {viewData.clientProject.cliente || '—'}
                      </div>
                    </div>
                    <div
                      onClick={contactoNav.onClick}
                      title={contactoNav.title}
                      className={`grid grid-cols-[105px_1fr] ${contactoNav.className ?? ''}`}
                    >
                      <div className="bg-[#FAF9F6] px-3 py-1.5 font-semibold text-zinc-600">
                        {docLabels.contactLabel}
                      </div>
                      <div className="px-3 py-1.5 text-zinc-800">
                        {viewData.clientProject.contacto || '—'}
                      </div>
                    </div>
                    <div
                      onClick={telefonoNav.onClick}
                      title={telefonoNav.title}
                      className={`grid grid-cols-[105px_1fr] ${telefonoNav.className ?? ''}`}
                    >
                      <div className="bg-[#FAF9F6] px-3 py-1.5 font-semibold text-zinc-600">
                        {isEnglish ? 'Phone' : 'Teléfono'}
                      </div>
                      <div className="px-3 py-1.5 text-zinc-800 break-words">
                        {viewData.clientProject.telefono || '—'}
                      </div>
                    </div>
                    <div
                      onClick={correoNav.onClick}
                      title={correoNav.title}
                      className={`grid grid-cols-[105px_1fr] ${correoNav.className ?? ''}`}
                    >
                      <div className="bg-[#FAF9F6] px-3 py-1.5 font-semibold text-zinc-600">
                        {isEnglish ? 'Email' : 'Correo'}
                      </div>
                      <div className="px-3 py-1.5 text-zinc-800 break-words">
                        {viewData.clientProject.correo || '—'}
                      </div>
                    </div>
                  </div>

                  <div className="divide-y divide-[#E5E4DF] border-t border-[#E5E4DF] sm:border-t-0">
                    <div
                      onClick={proyectoNav.onClick}
                      title={proyectoNav.title}
                      className={`grid grid-cols-[105px_1fr] ${proyectoNav.className ?? ''}`}
                    >
                      <div className="bg-[#FAF9F6] px-3 py-1.5 font-semibold text-zinc-600">
                        {docLabels.projectLabel}
                      </div>
                      <div className="px-3 py-1.5 font-medium text-zinc-900">
                        {viewData.clientProject.proyecto || '—'}
                      </div>
                    </div>
                    <div
                      onClick={ubicacionNav.onClick}
                      title={ubicacionNav.title}
                      className={`grid grid-cols-[105px_1fr] ${ubicacionNav.className ?? ''}`}
                    >
                      <div className="bg-[#FAF9F6] px-3 py-1.5 font-semibold text-zinc-600">
                        {docLabels.locationLabel}
                      </div>
                      <div className="px-3 py-1.5 text-zinc-800">
                        {viewData.clientProject.ubicacion || '—'}
                      </div>
                    </div>
                    <div
                      onClick={fechaCellNav.onClick}
                      title={fechaCellNav.title}
                      className={`grid grid-cols-[105px_1fr] ${fechaCellNav.className ?? ''}`}
                    >
                      <div className="bg-[#FAF9F6] px-3 py-1.5 font-semibold text-zinc-600">
                        {isEnglish ? 'Date' : 'Fecha'}
                      </div>
                      <div className="px-3 py-1.5 text-zinc-800 tabular-nums">
                        {formatDateForDocument(viewData.clientProject.fecha, translationOptions)}
                      </div>
                    </div>
                    <div
                      onClick={validezCellNav.onClick}
                      title={validezCellNav.title}
                      className={`grid grid-cols-[105px_1fr] ${validezCellNav.className ?? ''}`}
                    >
                      <div className="bg-[#FAF9F6] px-3 py-1.5 font-semibold text-zinc-600">
                        {isEnglish ? 'Validity' : 'Validez'}
                      </div>
                      <div className="px-3 py-1.5 text-zinc-800">
                        {viewData.clientProject.validez || (isEnglish ? '15 Days' : '15 Días')}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Tabla de Productos según Tipo de Proforma */}
          {(() => {
            const prodNav = getClickableSectionProps(
              'productos',
              'section-productos',
              'Líneas de Producto',
              isThumbnail
            );
            const canManageCellMerges =
              !isThumbnail &&
              !compactReadOnly &&
              viewData.items.length > 1 &&
              Boolean(onToggleProductCellMerge);
            return (
          <div className="mt-6">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2
                onClick={prodNav.onClick}
                title={prodNav.title}
                className={`text-[11px] font-bold tracking-wider text-zinc-900 ${prodNav.className ?? ''}`}
              >
                {docLabels.detailHeading}
              </h2>
              <div className="no-print flex flex-wrap items-center gap-2">
                {canManageCellMerges && (
                  <span className="text-[10px] text-zinc-400">
                    Pasa el cursor por una celda para Unir ↑ / Separar filas
                  </span>
                )}
                {!isThumbnail &&
                  !compactReadOnly &&
                  onChangeTableColumnWidths &&
                  hasCustomColWidths && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangeTableColumnWidths(proformaType, {});
                      }}
                      className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-[#FAF9F6] px-2 py-0.5 text-[10px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer"
                    >
                      <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                      <span>Restablecer columnas</span>
                    </button>
                  )}
              </div>
            </div>
            <div className="overflow-hidden border border-[#E5E4DF]">
              {(() => {
                let hIdx = 0;
                const prodHeader = docLabels.columnHeaders[hIdx++] ?? (isEnglish ? 'PRODUCT' : 'PRODUCTO');
                const imgHeader = showImageColumn
                  ? (docLabels.columnHeaders[hIdx++] ?? (isEnglish ? 'IMAGE' : 'IMAGEN'))
                  : '';
                const acabadoHeader = showAcabadoColumn
                  ? (docLabels.columnHeaders[hIdx++] ?? (isEnglish ? 'FINISH' : 'ACABADO'))
                  : '';
                const descHeader = docLabels.columnHeaders[hIdx++] ?? (isEnglish ? 'DESCRIPTION' : 'DESCRIPCIÓN');
                const qtyHeader = docLabels.columnHeaders[hIdx++] ?? (isEnglish ? 'QTY' : 'CANTIDAD');
                const valHeader = docLabels.columnHeaders[hIdx++] ?? (isEnglish ? 'VALUE' : 'VALOR');
                const totalCols = 4 + (showImageColumn ? 1 : 0) + (showAcabadoColumn ? 1 : 0);
                const afterProductoKey: EditableTableColumnKey = showImageColumn
                  ? 'imagenPct'
                  : showAcabadoColumn
                    ? 'acabadoPct'
                    : 'descripcionPct';
                const afterImagenKey: EditableTableColumnKey = showAcabadoColumn
                  ? 'acabadoPct'
                  : 'descripcionPct';

                return (
                  <table className="w-full table-fixed border-collapse text-left text-[12px]">
                    <colgroup>
                      <col style={{ width: `${colWidths.indexPct}%` }} />
                      <col style={{ width: `${colWidths.productoPct}%` }} />
                      {showImageColumn && (
                        <col style={{ width: `${colWidths.imagenPct}%` }} />
                      )}
                      {showAcabadoColumn && (
                        <col style={{ width: `${colWidths.acabadoPct}%` }} />
                      )}
                      <col style={{ width: `${colWidths.descripcionPct}%` }} />
                      <col style={{ width: `${colWidths.cantidadPct}%` }} />
                      <col style={{ width: `${colWidths.valorPct}%` }} />
                    </colgroup>
                    <thead>
                      <tr className="bg-[#27272a] text-[10.5px] font-semibold tracking-wide text-white">
                        <th className="px-2 py-2.5 text-center">#</th>
                        <th className="relative px-2.5 py-2.5">
                          {prodHeader}
                          {renderColumnResizeHandle(
                            'productoPct',
                            afterProductoKey,
                            isThumbnail
                          )}
                        </th>
                        {showImageColumn && (
                          <th className="relative px-2 py-2.5 text-center">
                            {imgHeader}
                            {renderColumnResizeHandle(
                              'imagenPct',
                              afterImagenKey,
                              isThumbnail
                            )}
                          </th>
                        )}
                        {showAcabadoColumn && (
                          <th className="relative whitespace-nowrap px-2 py-2.5 text-center min-w-[82px]">
                            {acabadoHeader}
                            {renderColumnResizeHandle(
                              'acabadoPct',
                              'descripcionPct',
                              isThumbnail
                            )}
                          </th>
                        )}
                        <th className="relative px-2.5 py-2.5">
                          {descHeader}
                          {renderColumnResizeHandle(
                            'descripcionPct',
                            'cantidadPct',
                            isThumbnail
                          )}
                        </th>
                        <th className="relative px-2.5 py-2.5 text-right">
                          {qtyHeader}
                          {renderColumnResizeHandle(
                            'cantidadPct',
                            'valorPct',
                            isThumbnail
                          )}
                        </th>
                        <th className="px-2.5 py-2.5 text-right">
                          {valHeader}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="[&_td]:border-t [&_td]:border-[#E5E4DF] [&>tr:first-child_td]:border-t-0">
                      {viewData.items.length === 0 ? (
                        <tr
                          onClick={prodNav.onClick}
                          title={prodNav.title}
                          className={prodNav.className ?? ''}
                        >
                          <td
                            colSpan={totalCols}
                            className="px-4 py-8 text-center text-xs text-zinc-500"
                          >
                            {docLabels.emptyItemsNotice}
                          </td>
                        </tr>
                      ) : (() => {
                        const mergeMap = computeProductCellMergeMap(viewData.items);
                        const hasAnyRowMerge = mergeMap.some(
                          (rowM) =>
                            rowM.producto.rowSpan > 1 ||
                            rowM.imagen.rowSpan > 1 ||
                            rowM.acabado.rowSpan > 1 ||
                            rowM.descripcion.rowSpan > 1 ||
                            rowM.cantidad.rowSpan > 1 ||
                            rowM.valor.rowSpan > 1
                        );
                        const cellDividerClass = hasAnyRowMerge
                          ? 'border-r border-[#F0EFEA] last:border-r-0'
                          : '';
                        const renderCellMergeOverlay = (
                          itemId: string,
                          rowIdx: number,
                          col: ProductMergeableColumn,
                          span: { rowSpan: number; isMergedChild: boolean } | undefined
                        ) => {
                          if (!canManageCellMerges || !span) return null;
                          if (span.rowSpan > 1) {
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUnmergeProductCellSpan?.(itemId, col);
                                }}
                                title={`Celda unida (${span.rowSpan} filas). Clic para separar filas`}
                                className="no-print absolute right-1 top-1 z-20 inline-flex items-center gap-1 rounded border border-[#8C5A32]/50 bg-white/95 px-1.5 py-0.5 font-sans text-[9.5px] font-semibold text-[#8C5A32] shadow-xs opacity-0 transition-opacity group-hover/mergecell:opacity-100 focus-visible:opacity-100 hover:bg-[#FAF6F1] cursor-pointer"
                              >
                                <Unlink className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Separar ({span.rowSpan})</span>
                              </button>
                            );
                          }
                          if (rowIdx > 0) {
                            return (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleProductCellMerge?.(itemId, col);
                                }}
                                title="Unir esta celda verticalmente con la fila superior"
                                className="no-print absolute right-1 top-1 z-20 inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white/95 px-1.5 py-0.5 font-sans text-[9.5px] font-medium text-zinc-700 shadow-xs opacity-0 transition-opacity group-hover/mergecell:opacity-100 focus-visible:opacity-100 hover:border-[#8C5A32] hover:bg-[#FAF6F1] hover:text-[#8C5A32] cursor-pointer"
                              >
                                <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Unir ↑</span>
                              </button>
                            );
                          }
                          return null;
                        };

                        return (
                          <>
                            {viewData.items.flatMap((item, idx) => {
                              const rowMerge = mergeMap[idx];
                              const itemImages = getProductItemImages(item);
                              const imgLayout = getProductItemImageLayout(item);
                              const rowNumLabel = `#${String(idx + 1).padStart(2, '0')}`;
                              const startingRun = spaceRuns.find((r) => r.startIndex === idx);
                              const endingRun = spaceRuns.find((r) => r.endIndex === idx);
                              const itemIdxNav = getClickableSectionProps(
                                'productos',
                                `item.${item.id}`,
                                `Producto ${rowNumLabel}`,
                                isThumbnail
                              );
                              const itemProdNav = getClickableSectionProps(
                                'productos',
                                `item.${item.id}.producto`,
                                `${rowNumLabel} · ${item.producto || 'Nombre de producto'}`,
                                isThumbnail
                              );
                              const itemImgNav = getClickableSectionProps(
                                'productos',
                                `item.${item.id}.imagen`,
                                `${rowNumLabel} · Imagen`,
                                isThumbnail
                              );
                              const itemDescNav = getClickableSectionProps(
                                'productos',
                                `item.${item.id}.descripcion`,
                                `${rowNumLabel} · Descripción`,
                                isThumbnail
                              );
                              const itemCantNav = getClickableSectionProps(
                                'productos',
                                `item.${item.id}.cantidad`,
                                `${rowNumLabel} · Cantidad`,
                                isThumbnail
                              );
                              const itemValorNav = getClickableSectionProps(
                                'productos',
                                `item.${item.id}.valor`,
                                `${rowNumLabel} · Valor`,
                                isThumbnail
                              );
                              const elements: React.ReactNode[] = [];
                              if (startingRun) {
                                elements.push(
                                  <tr
                                    key={`sp-head-${startingRun.key}-${idx}`}
                                    className="proforma-row bg-[#f2f4f0]"
                                  >
                                    <td
                                      colSpan={totalCols}
                                      className="border-t border-[#d8ddd3] px-2.5 py-1.5 text-[10.5px] font-bold tracking-wider text-[#3F4D36] uppercase"
                                    >
                                      {startingRun.label}
                                    </td>
                                  </tr>
                                );
                              }
                              elements.push(
                                <tr
                                  key={item.id}
                                  className="proforma-row align-top bg-white"
                                >
                                  <td
                                    onClick={itemIdxNav.onClick}
                                    title={itemIdxNav.title}
                                    className={`px-2 py-3 text-center font-mono text-[11px] text-zinc-500 tabular-nums ${cellDividerClass} ${itemIdxNav.className ?? ''}`}
                                  >
                                    {String(idx + 1).padStart(2, '0')}
                                  </td>
                                  {!rowMerge?.producto.isMergedChild && (
                                    <td
                                      rowSpan={
                                        rowMerge && rowMerge.producto.rowSpan > 1
                                          ? rowMerge.producto.rowSpan
                                          : undefined
                                      }
                                      onClick={itemProdNav.onClick}
                                      title={itemProdNav.title}
                                      className={`group/mergecell relative px-2.5 py-3 font-semibold text-zinc-900 break-words ${cellDividerClass} ${
                                        rowMerge && rowMerge.producto.rowSpan > 1
                                          ? 'align-middle'
                                          : ''
                                      } ${itemProdNav.className ?? ''}`}
                                    >
                                      {renderCellMergeOverlay(
                                        item.id,
                                        idx,
                                        'producto',
                                        rowMerge?.producto
                                      )}
                                      {item.producto || '—'}
                                    </td>
                                  )}
                                  {showImageColumn && !rowMerge?.imagen.isMergedChild && (
                                    <td
                                      rowSpan={
                                        rowMerge && rowMerge.imagen.rowSpan > 1
                                          ? rowMerge.imagen.rowSpan
                                          : undefined
                                      }
                                      onClick={itemImgNav.onClick}
                                      title={itemImgNav.title}
                                      className={`group/mergecell relative bg-white px-2 py-2 text-center align-middle ${cellDividerClass} ${itemImgNav.className ?? ''}`}
                                    >
                                      {renderCellMergeOverlay(
                                        item.id,
                                        idx,
                                        'imagen',
                                        rowMerge?.imagen
                                      )}
                                      {itemImages.length === 1 ? (
                                        <ResilientImage
                                          src={itemImages[0]}
                                          alt={item.producto || (isEnglish ? 'Product' : 'Producto')}
                                          className="mx-auto max-h-14 max-w-full w-auto h-auto bg-white object-contain"
                                          fallback={
                                            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded border border-zinc-300 bg-[#e5e7eb] px-1 text-[9px] font-medium text-zinc-600">
                                              {isEnglish ? 'No image' : 'Sin imagen'}
                                            </div>
                                          }
                                        />
                                      ) : itemImages.length > 1 ? (
                                        <div
                                          className={
                                            imgLayout === 'vertical'
                                              ? 'flex w-full flex-col items-center justify-center gap-1.5 bg-white'
                                              : itemImages.length <= 3
                                                ? 'flex w-full items-center justify-center gap-1 bg-white'
                                                : 'grid w-full grid-cols-2 items-center justify-items-center gap-1 bg-white'
                                          }
                                        >
                                          {itemImages.map((imgSrc, imgIdx) => (
                                            <div
                                              key={`${item.id}-prev-img-${imgIdx}`}
                                              className={
                                                imgLayout === 'vertical'
                                                  ? 'flex w-full items-center justify-center'
                                                  : 'min-w-0 flex-1 flex items-center justify-center'
                                              }
                                            >
                                              <ResilientImage
                                                src={imgSrc}
                                                alt={`${item.producto || (isEnglish ? 'Product' : 'Producto')} (${imgIdx + 1})`}
                                                className={
                                                  imgLayout === 'vertical'
                                                    ? 'mx-auto max-h-12 max-w-full w-auto h-auto bg-white object-contain'
                                                    : 'max-h-14 max-w-full w-auto h-auto bg-white object-contain'
                                                }
                                                fallback={
                                                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded border border-zinc-300 bg-[#e5e7eb] px-1 text-[8px] font-medium text-zinc-600">
                                                    {isEnglish ? 'No img' : 'Sin img'}
                                                  </div>
                                                }
                                              />
                                            </div>
                                          ))}
                                        </div>
                                      ) : null}
                                    </td>
                                  )}
                                  {showAcabadoColumn && !rowMerge?.acabado.isMergedChild && (
                                    <td
                                      rowSpan={
                                        rowMerge && rowMerge.acabado.rowSpan > 1
                                          ? rowMerge.acabado.rowSpan
                                          : undefined
                                      }
                                      onClick={itemIdxNav.onClick}
                                      title={itemIdxNav.title}
                                      className={`group/mergecell relative px-2 py-2.5 text-center align-middle text-[10.5px] text-zinc-700 break-words ${cellDividerClass} ${itemIdxNav.className ?? ''}`}
                                    >
                                      {renderCellMergeOverlay(
                                        item.id,
                                        idx,
                                        'acabado',
                                        rowMerge?.acabado
                                      )}
                                      {(item.acabadoImagen || item.acabado?.trim()) ? (
                                        <div className="flex flex-col items-center justify-center gap-1">
                                          {item.acabadoImagen && (
                                            <ResilientImage
                                              src={item.acabadoImagen}
                                              alt={item.acabado || 'Acabado'}
                                              className="h-[28px] w-[28px] shrink-0 rounded-full border border-zinc-200 bg-white object-cover"
                                            />
                                          )}
                                          {item.acabado?.trim() && (
                                            <span className="text-center leading-[1.2] break-words">
                                              {item.acabado.trim()}
                                            </span>
                                          )}
                                        </div>
                                      ) : null}
                                    </td>
                                  )}
                                  {!rowMerge?.descripcion.isMergedChild && (
                                    <td
                                      rowSpan={
                                        rowMerge && rowMerge.descripcion.rowSpan > 1
                                          ? rowMerge.descripcion.rowSpan
                                          : undefined
                                      }
                                      onClick={itemDescNav.onClick}
                                      title={itemDescNav.title}
                                      className={`group/mergecell relative px-2.5 py-3 text-[11.5px] leading-relaxed text-zinc-700 whitespace-pre-line break-words ${cellDividerClass} ${
                                        rowMerge && rowMerge.descripcion.rowSpan > 1
                                          ? 'align-middle'
                                          : ''
                                      } ${itemDescNav.className ?? ''}`}
                                    >
                                      {renderCellMergeOverlay(
                                        item.id,
                                        idx,
                                        'descripcion',
                                        rowMerge?.descripcion
                                      )}
                                      {item.descripcion || '—'}
                                    </td>
                                  )}
                                  {!rowMerge?.cantidad.isMergedChild && (
                                    <td
                                      rowSpan={
                                        rowMerge && rowMerge.cantidad.rowSpan > 1
                                          ? rowMerge.cantidad.rowSpan
                                          : undefined
                                      }
                                      onClick={itemCantNav.onClick}
                                      title={itemCantNav.title}
                                      className={`group/mergecell relative px-2 py-3 text-right font-mono text-[11.5px] text-zinc-800 tabular-nums break-words ${cellDividerClass} ${
                                        rowMerge && rowMerge.cantidad.rowSpan > 1
                                          ? 'align-middle'
                                          : ''
                                      } ${itemCantNav.className ?? ''}`}
                                    >
                                      {renderCellMergeOverlay(
                                        item.id,
                                        idx,
                                        'cantidad',
                                        rowMerge?.cantidad
                                      )}
                                      {item.cantidad}{' '}
                                      {item.unidad?.trim()
                                        ? item.unidad.trim()
                                        : proformaType === 'cielos_pisos'
                                          ? 'm²'
                                          : isEnglish
                                            ? 'unit(s)'
                                            : 'und(s)'}
                                    </td>
                                  )}
                                  {!rowMerge?.valor.isMergedChild && (
                                    <td
                                      rowSpan={
                                        rowMerge && rowMerge.valor.rowSpan > 1
                                          ? rowMerge.valor.rowSpan
                                          : undefined
                                      }
                                      onClick={itemValorNav.onClick}
                                      title={itemValorNav.title}
                                      className={`group/mergecell relative px-2.5 py-3 text-right font-mono text-[12px] font-semibold text-zinc-900 tabular-nums break-words ${cellDividerClass} ${
                                        rowMerge && rowMerge.valor.rowSpan > 1
                                          ? 'align-middle'
                                          : ''
                                      } ${itemValorNav.className ?? ''}`}
                                    >
                                      {renderCellMergeOverlay(
                                        item.id,
                                        idx,
                                        'valor',
                                        rowMerge?.valor
                                      )}
                                      {formatMoney(item.valor, viewData.clientProject.moneda)}
                                    </td>
                                  )}
                                </tr>
                              );
                              if (endingRun && showSpaceSubtotals) {
                                elements.push(
                                  <tr
                                    key={`sp-sub-${endingRun.key}-${idx}`}
                                    className="proforma-row bg-[#fafaf9]"
                                  >
                                    <td
                                      colSpan={totalCols - 1}
                                      className="border-t border-[#e5e4df] px-2.5 py-1.5 text-right text-[10.5px] font-semibold text-zinc-600"
                                    >
                                      Subtotal {endingRun.label}
                                    </td>
                                    <td className="border-t border-[#e5e4df] px-2.5 py-1.5 text-right font-mono text-[11px] font-bold text-zinc-900 tabular-nums">
                                      {formatMoney(endingRun.subtotal, viewData.clientProject.moneda)}
                                    </td>
                                  </tr>
                                );
                              }
                              return elements;
                            })}
                            {showSpaceSubtotals && spaceSubtotals.length > 1 && (
                              spaceSubtotals.some(
                                (s) => spaceRuns.filter((r) => r.key === s.key).length > 1
                              ) && spaceSubtotals.map((sp) => (
                                <tr
                                  key={`sp-total-${sp.key}`}
                                  className="proforma-row bg-[#f4f4f5]"
                                >
                                  <td
                                    colSpan={totalCols - 1}
                                    className="px-2.5 py-1 text-right text-[10.5px] font-semibold text-zinc-700"
                                  >
                                    {isEnglish ? 'Space total' : 'Total espacio'} {sp.label}
                                  </td>
                                  <td className="px-2.5 py-1 text-right font-mono text-[11px] font-bold text-zinc-900 tabular-nums">
                                    {formatMoney(sp.subtotal, viewData.clientProject.moneda)}
                                  </td>
                                </tr>
                              ))
                            )}
                          </>
                        );
                      })()}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
            );
          })()}

          {/* Resumen de Unidades y Totales */}
          {(() => {
            const totalsNav = getClickableSectionProps(
              'productos',
              'section-productos',
              'Resumen y Totales de Productos',
              isThumbnail
            );
            const monedaTotalsNav = getClickableSectionProps(
              'cliente',
              'cp.moneda',
              'Moneda de cotización',
              isThumbnail
            );
            const taxTotalsNav = getClickableSectionProps(
              'cliente',
              'doc.taxRate',
              'Impuesto de Venta (%)',
              isThumbnail
            );
            return (
          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div
              onClick={totalsNav.onClick}
              title={totalsNav.title}
              className={`rounded border border-[#E5E4DF] bg-[#FAF9F6] p-4 text-[12px] ${totalsNav.className ?? ''}`}
            >
              <div className="text-[10px] font-bold tracking-wider text-zinc-500">
                {isEnglish ? 'QUANTITY & CURRENCY SUMMARY' : 'RESUMEN DE CANTIDADES Y MONEDA'}
              </div>
              <div className="mt-2.5 flex items-center justify-between border-b border-[#E5E4DF] pb-2">
                <span className="text-zinc-600">
                  {proformaType === 'cielos_pisos'
                    ? isEnglish
                      ? 'Total area (m²):'
                      : 'Total de m²:'
                    : isEnglish
                      ? 'Total units:'
                      : 'Total de unidades:'}
                </span>
                <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                  {viewTotals.unidadResumen}
                </span>
              </div>
              <div className="mt-2 space-y-1 text-[11px] text-zinc-600">
                <div
                  onClick={monedaTotalsNav.onClick}
                  title={monedaTotalsNav.title}
                  className={`flex justify-between px-1 -mx-1 ${monedaTotalsNav.className ?? ''}`}
                >
                  <span>{isEnglish ? 'Quotation currency:' : 'Moneda de cotización:'}</span>
                  <span className="font-medium text-zinc-800">
                    {viewData.clientProject.moneda}
                  </span>
                </div>
              </div>
            </div>

            <div className="border border-[#E5E4DF] text-[12.5px]">
              <div
                onClick={totalsNav.onClick}
                title={totalsNav.title}
                className={`flex items-center justify-between border-b border-[#E5E4DF] px-4 py-2.5 ${totalsNav.className ?? ''}`}
              >
                <span className="text-zinc-600">
                  {isEnglish ? 'Product Subtotal' : 'Valor de Producto'}
                </span>
                <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                  {formatMoney(viewTotals.subtotal, viewData.clientProject.moneda)}
                </span>
              </div>
              <div
                onClick={taxTotalsNav.onClick}
                title={taxTotalsNav.title}
                className={`flex items-center justify-between border-b border-[#E5E4DF] px-4 py-2.5 ${taxTotalsNav.className ?? ''}`}
              >
                <span className="text-zinc-600">
                  {isEnglish
                    ? `Sales Tax / VAT (${viewData.taxRate}%)`
                    : `Impuesto de Venta (${viewData.taxRate}%)`}
                </span>
                <span className="font-mono font-semibold text-zinc-900 tabular-nums">
                  {formatMoney(viewTotals.impuesto, viewData.clientProject.moneda)}
                </span>
              </div>
              <div
                onClick={totalsNav.onClick}
                title={totalsNav.title}
                className={`flex items-center justify-between bg-[#27272a] px-4 py-3 text-white ${totalsNav.className ?? ''}`}
              >
                <span className="font-semibold tracking-wide">
                  TOTAL ({formatCurrencyInlineLabel(viewData.clientProject.moneda)})
                </span>
                <span className="font-mono text-base font-bold tabular-nums">
                  {formatMoney(viewTotals.total, viewData.clientProject.moneda)}
                </span>
              </div>
            </div>
          </div>
            );
          })()}
        </div>

        {/* Pie Página 1 */}
        <footer className="mt-8 border-t border-[#E5E4DF] pt-3 text-[10.5px] text-zinc-500">
          {renderFooterLogosBand(isThumbnail, true)}
          <div className="flex items-center justify-end gap-4">
            <span className="font-mono tabular-nums whitespace-nowrap">
              {`Proforma ${isEnglish ? `No. ${viewData.consecutivo}` : formatProformaNumberLabel(viewData)}`} · {docLabels.pageLabel} 1 {docLabels.ofLabel}{' '}
              {totalPages}
            </span>
          </div>
        </footer>
      </SheetTag>
    );
  };

  const renderVisualRefsSheet = (
    pageRefs: VisualReferenceItem[][],
    pageIdx: number,
    isThumbnail = false
  ) => {
    const pageNum = 2 + pageIdx;
    const SheetTag = isThumbnail ? 'div' : 'article';
    const allowInteractive = canEditVisualRefs && !isThumbnail;

    return (
      <SheetTag
        key={isThumbnail ? `thumb-refs-${pageIdx}` : `refs-page-${pageIdx}`}
        id={isThumbnail ? undefined : `${idPrefix}proforma-page-refs-${pageIdx}`}
        className={sheetClassName(isThumbnail)}
      >
        <div>
          {/* Encabezado Continuación */}
          <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3 text-[11px]">
            <div className="flex items-center gap-2.5">
              <ResilientImage
                src={effectiveMainLogo.dataUrl}
                alt={effectiveMainLogo.name || 'OLMO B.N.'}
                crossOrigin="anonymous"
                className="max-h-5 max-w-[80px] w-auto h-auto object-contain"
                fallback={
                  <img
                    src={DEFAULT_OLMO_MAIN_LOGO.dataUrl}
                    alt="OLMO B.N."
                    crossOrigin="anonymous"
                    className="max-h-5 max-w-[80px] w-auto h-auto object-contain"
                  />
                }
              />
              <span className="text-zinc-300">·</span>
              <span className="text-zinc-500">
                {isEnglish
                  ? pageIdx === 0
                    ? 'Visual References'
                    : 'Visual References (cont.)'
                  : pageIdx === 0
                    ? 'Referencias Visuales'
                    : 'Referencias Visuales (cont.)'}
              </span>
            </div>
            <span className="font-mono font-semibold text-zinc-900 tabular-nums">
              {`PROFORMA ${isEnglish ? `No. ${viewData.consecutivo}` : formatProformaNumberLabel(viewData).toUpperCase()}`}
            </span>
          </div>

          <section className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {(() => {
                const refsNav = getClickableSectionProps(
                  'referencias',
                  'section-referencias',
                  'Referencias Visuales',
                  isThumbnail
                );
                return (
                  <h2
                    onClick={refsNav.onClick}
                    title={refsNav.title}
                    className={`inline-block border-b-2 border-[#8C5A32] pb-1 text-[12px] font-bold tracking-wider text-zinc-900 ${refsNav.className ?? ''}`}
                  >
                    {isEnglish
                      ? pageIdx === 0
                        ? 'VISUAL REFERENCES'
                        : 'VISUAL REFERENCES (CONTINUED)'
                      : pageIdx === 0
                        ? 'REFERENCIAS VISUALES'
                        : 'REFERENCIAS VISUALES (CONTINUACIÓN)'}
                  </h2>
                );
              })()}
              {allowInteractive && (
                <span className="no-print text-[10.5px] text-zinc-500">
                  Arrastra desde cualquier esquina de una imagen para redimensionar
                </span>
              )}
            </div>

            <div className="mt-5 space-y-4 overflow-hidden">
              {pageRefs.map((row, rowIdx) => {
                const totalRowPct = row.reduce(
                  (acc, r) => acc + getVisualReferenceWidthPct(r),
                  0
                );

                return (
                  <div
                    key={`refs-row-${pageIdx}-${rowIdx}`}
                    className="flex flex-nowrap items-start gap-4 overflow-hidden"
                  >
                    {row.map((ref) => {
                      const cleanCaption = ref.caption.trim();
                      const itemSize = normalizeVisualReferenceSize(ref.size);
                      const rawPct = getVisualReferenceWidthPct(ref);
                      const effectivePct =
                        totalRowPct > 100
                          ? (rawPct / totalRowPct) * 100
                          : rawPct;
                      const gapDeductionPx =
                        row.length > 1
                          ? (16 * (row.length - 1) * effectivePct) / 100 + 0.5
                          : 0;
                      const widthStyle =
                        row.length === 1 && effectivePct >= 99.5
                          ? '100%'
                          : `calc(${effectivePct.toFixed(3)}% - ${gapDeductionPx.toFixed(2)}px)`;
                      const boxHeightPx = getVisualReferenceBoxHeightPx(ref);

                      const isInteractive =
                        allowInteractive &&
                        Boolean(onReorderVisualReferences) &&
                        Boolean(onChangeVisualReferenceSize);
                      const isDragging = !isThumbnail && draggedRefId === ref.id;
                      const isDropTarget =
                        !isThumbnail &&
                        dragOverRefId === ref.id &&
                        draggedRefId !== ref.id;
                      const isResizing = !isThumbnail && resizingRefId === ref.id;

                      const refCardNav = getClickableSectionProps(
                        'referencias',
                        `ref.${ref.id}`,
                        cleanCaption || `Referencia visual`,
                        isThumbnail
                      );

                      return (
                        <figure
                          key={ref.id}
                          onClick={refCardNav.onClick}
                          title={refCardNav.title}
                          style={{
                            flex: `0 0 ${widthStyle}`,
                            maxWidth: widthStyle,
                          }}
                          onDragOver={
                            isInteractive
                              ? (e) => {
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = 'move';
                                  if (dragOverRefId !== ref.id) {
                                    setDragOverRefId(ref.id);
                                  }
                                }
                              : undefined
                          }
                          onDragLeave={
                            isInteractive
                              ? () => {
                                  if (dragOverRefId === ref.id) {
                                    setDragOverRefId(null);
                                  }
                                }
                              : undefined
                          }
                          onDrop={
                            isInteractive
                              ? (e) => {
                                  e.preventDefault();
                                  const fromId =
                                    draggedRefId ||
                                    e.dataTransfer.getData('text/plain');
                                  if (fromId) {
                                    onReorderVisualReferences?.(fromId, ref.id);
                                  }
                                  setDraggedRefId(null);
                                  setDragOverRefId(null);
                                }
                              : undefined
                          }
                          className={`proforma-row group relative flex min-w-0 flex-col overflow-hidden border bg-white transition-all ${
                            isDropTarget || isResizing
                              ? 'border-[#8C5A32] ring-2 ring-[#8C5A32]/35'
                              : 'border-[#E5E4DF]'
                          } ${isDragging ? 'opacity-45' : ''} ${
                            refCardNav.onClick ? 'cursor-pointer hover:border-[#8C5A32]/50' : ''
                          }`}
                        >
                          {isInteractive && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="no-print flex items-center justify-between gap-1 border-b border-[#ECEAE3] bg-[#FAF9F6] px-2 py-1 text-[10px] text-zinc-600"
                            >
                              <span
                                draggable
                                onDragStart={(e) => {
                                  setDraggedRefId(ref.id);
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', ref.id);
                                  const figureEl =
                                    e.currentTarget.closest('figure');
                                  if (
                                    figureEl &&
                                    typeof e.dataTransfer.setDragImage ===
                                      'function'
                                  ) {
                                    e.dataTransfer.setDragImage(figureEl, 24, 16);
                                  }
                                }}
                                onDragEnd={() => {
                                  setDraggedRefId(null);
                                  setDragOverRefId(null);
                                }}
                                title="Arrastra desde aquí para ordenar"
                                className="inline-flex cursor-grab items-center gap-1 rounded px-1 py-0.5 font-medium hover:bg-zinc-200/60 active:cursor-grabbing select-none"
                              >
                                <GripVertical
                                  className="h-3 w-3 text-zinc-400"
                                  aria-hidden="true"
                                />
                                <span>Arrastra</span>
                              </span>
                              <div className="inline-flex items-center gap-0.5 rounded border border-[#DCDAD3] bg-white p-0.5">
                                {(
                                  [
                                    {
                                      val: 'small' as VisualReferenceSize,
                                      short: 'P',
                                      title: 'Pequeño (hasta 3/fila)',
                                    },
                                    {
                                      val: 'medium' as VisualReferenceSize,
                                      short: 'M',
                                      title: 'Mediano (hasta 2/fila)',
                                    },
                                    {
                                      val: 'large' as VisualReferenceSize,
                                      short: 'G',
                                      title: 'Grande (1/fila · expandido)',
                                    },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.val}
                                    type="button"
                                    title={opt.title}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onChangeVisualReferenceSize?.(
                                        ref.id,
                                        opt.val
                                      );
                                    }}
                                    className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-semibold cursor-pointer ${
                                      itemSize === opt.val &&
                                      ref.customWidthPct === undefined &&
                                      ref.customHeightPx === undefined
                                        ? 'bg-zinc-900 text-white'
                                        : 'text-zinc-500 hover:text-zinc-900'
                                    }`}
                                  >
                                    {opt.short}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          <div
                            style={{ height: `${boxHeightPx}px` }}
                            className={`relative flex items-center justify-center overflow-hidden ${
                              !ref.imageDataUrl?.trim() || ref.missingImage
                                ? 'bg-[#e5e7eb] p-2'
                                : 'bg-white p-3'
                            }`}
                          >
                            <VisualRefImageFrame
                              item={ref}
                              alt={
                                cleanCaption || ref.name || 'Referencia visual'
                              }
                              isEnglish={isEnglish}
                            />
                            {isResizing && (
                              <div className="no-print pointer-events-none absolute top-1.5 right-1.5 rounded bg-zinc-900/80 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-white tabular-nums shadow-xs">
                                {Math.round(rawPct)}% · {boxHeightPx}px
                              </div>
                            )}
                            {isInteractive && onUpdateVisualReference && (
                              <>
                                {(
                                  [
                                    {
                                      corner: 'nw' as const,
                                      posClass: 'left-1 top-1 cursor-nwse-resize',
                                      label: 'Redimensionar esquina superior izquierda',
                                    },
                                    {
                                      corner: 'ne' as const,
                                      posClass: 'right-1 top-1 cursor-nesw-resize',
                                      label: 'Redimensionar esquina superior derecha',
                                    },
                                    {
                                      corner: 'sw' as const,
                                      posClass: 'left-1 bottom-1 cursor-nesw-resize',
                                      label: 'Redimensionar esquina inferior izquierda',
                                    },
                                    {
                                      corner: 'se' as const,
                                      posClass: 'right-1 bottom-1 cursor-nwse-resize',
                                      label: 'Redimensionar esquina inferior derecha',
                                    },
                                  ] as const
                                ).map((handle) => (
                                  <button
                                    key={handle.corner}
                                    type="button"
                                    onClick={(e) => e.stopPropagation()}
                                    onPointerDown={(e) =>
                                      startResizeVisualRef(
                                        ref,
                                        handle.corner,
                                        e
                                      )
                                    }
                                    title="Arrastra desde esta esquina para ajustar tamaño"
                                    aria-label={handle.label}
                                    className={`no-print absolute ${handle.posClass} z-10 flex h-3.5 w-3.5 items-center justify-center rounded-xs border border-[#8C5A32] bg-white/95 shadow-xs transition-opacity ${
                                      isResizing
                                        ? 'opacity-100'
                                        : 'opacity-0 group-hover:opacity-100'
                                    }`}
                                  >
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#8C5A32]" />
                                  </button>
                                ))}
                              </>
                            )}
                          </div>
                          {cleanCaption ? (
                            <figcaption className="select-text border-t border-[#E5E4DF] bg-white px-3.5 py-2 text-[11.5px] leading-snug text-zinc-800 break-words">
                              {cleanCaption}
                            </figcaption>
                          ) : null}
                        </figure>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <footer className="mt-8 border-t border-[#E5E4DF] pt-3 text-[10.5px] text-zinc-500">
          {renderFooterLogosBand(isThumbnail, false)}
          <div className="flex items-center justify-end gap-4">
            <span className="font-mono tabular-nums whitespace-nowrap">
              {`Proforma ${isEnglish ? `No. ${viewData.consecutivo}` : formatProformaNumberLabel(viewData)}`} · {docLabels.pageLabel}{' '}
              {pageNum} {docLabels.ofLabel} {totalPages}
            </span>
          </div>
        </footer>
      </SheetTag>
    );
  };

  const renderTermsSheet = (isThumbnail = false) => {
    const SheetTag = isThumbnail ? 'div' : 'article';
    return (
      <SheetTag
        id={isThumbnail ? undefined : `${idPrefix}proforma-page-2`}
        className={sheetClassName(isThumbnail)}
      >
        <div>
          {/* Encabezado Continuación */}
          <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3 text-[11px]">
            <div className="flex items-center gap-2.5">
              <ResilientImage
                src={effectiveMainLogo.dataUrl}
                alt={effectiveMainLogo.name || 'OLMO B.N.'}
                crossOrigin="anonymous"
                className="max-h-5 max-w-[80px] w-auto h-auto object-contain"
                fallback={
                  <img
                    src={DEFAULT_OLMO_MAIN_LOGO.dataUrl}
                    alt="OLMO B.N."
                    crossOrigin="anonymous"
                    className="max-h-5 max-w-[80px] w-auto h-auto object-contain"
                  />
                }
              />
              <span className="text-zinc-300">·</span>
              <span className="text-zinc-500">
                {isEnglish
                  ? 'Terms, Conditions & Technical Specifications'
                  : 'Términos, Condiciones y Especificaciones Técnicas'}
              </span>
            </div>
            <span className="font-mono font-semibold text-zinc-900 tabular-nums">
              {`PROFORMA ${isEnglish ? `No. ${viewData.consecutivo}` : formatProformaNumberLabel(viewData).toUpperCase()}`}
            </span>
          </div>

          {/* Términos y Condiciones */}
          {(() => {
            const termsNav = getClickableSectionProps(
              'terminos',
              'section-terminos',
              'Términos y Condiciones',
              isThumbnail
            );
            const termsBlocks = resolveTerminosBlocks(viewData).filter(
              (b) =>
                b.titulo.trim() ||
                b.subtitulo.trim() ||
                b.contenido.trim()
            );
            const isSingleUntitledBlock =
              termsBlocks.length === 1 &&
              !termsBlocks[0].titulo.trim() &&
              !termsBlocks[0].subtitulo.trim();
            return (
              <section className="mt-6 w-full max-w-none">
                <h2
                  onClick={termsNav.onClick}
                  title={termsNav.title}
                  className={`inline-block border-b-2 border-[#8C5A32] pb-1 text-[12px] font-bold tracking-wider text-zinc-900 ${termsNav.className ?? ''}`}
                >
                  {docLabels.termsSectionTitle}
                </h2>
                {isSingleUntitledBlock ? (() => {
                  const singleTermNav = getClickableSectionProps(
                    'terminos',
                    `termino.${termsBlocks[0].id}`,
                    'Términos y Condiciones',
                    isThumbnail
                  );
                  return (
                    <div
                      onClick={singleTermNav.onClick}
                      title={singleTermNav.title}
                      className={`mt-3 block w-full max-w-none space-y-2.5 text-justify text-[11.5px] leading-relaxed text-zinc-700 whitespace-pre-line break-words ${singleTermNav.className ?? ''}`}
                    >
                      {normalizeSpreadsheetParagraphs(termsBlocks[0].contenido)}
                    </div>
                  );
                })() : (
                  <div className="mt-3.5 w-full max-w-none space-y-3.5">
                    {termsBlocks.map((block) => {
                      const blockNav = getClickableSectionProps(
                        'terminos',
                        `termino.${block.id}`,
                        block.titulo || 'Bloque de Términos',
                        isThumbnail
                      );
                      return (
                        <div
                          key={block.id}
                          onClick={blockNav.onClick}
                          title={blockNav.title}
                          className={`proforma-row w-full max-w-none border border-[#E5E4DF] ${blockNav.className ?? ''}`}
                        >
                          {(block.titulo.trim() || block.subtitulo.trim()) && (
                            <div className="border-b border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2">
                              {block.titulo.trim() && (
                                <h3 className="text-[11.5px] font-bold text-zinc-900">
                                  {block.titulo}
                                </h3>
                              )}
                              {block.subtitulo.trim() && (
                                <p className="text-[10.5px] text-zinc-500">
                                  {block.subtitulo}
                                </p>
                              )}
                            </div>
                          )}
                          <div className="block w-full max-w-none px-4 py-3 text-justify text-[11px] leading-relaxed text-zinc-700 whitespace-pre-line break-words">
                            {normalizeSpreadsheetParagraphs(block.contenido)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })()}

          {/* Especificaciones Técnicas */}
          {(() => {
            const specsNav = getClickableSectionProps(
              'terminos',
              'section-specs',
              'Especificaciones Técnicas Generales y Acabados',
              isThumbnail
            );
            return (
              <section className="mt-7 w-full max-w-none">
                <h2
                  onClick={specsNav.onClick}
                  title={specsNav.title}
                  className={`inline-block border-b-2 border-[#8C5A32] pb-1 text-[12px] font-bold tracking-wider text-zinc-900 ${specsNav.className ?? ''}`}
                >
                  {isEnglish
                    ? 'GENERAL TECHNICAL SPECIFICATIONS & PRODUCT FINISHES'
                    : 'ESPECIFICACIONES TECNICAS GENERALES Y ACABADOS DE PRODUCTOS'}
                </h2>
                <div className="mt-3.5 w-full max-w-none space-y-4">
                  {viewData.specBlocks.map((block) => {
                    const specBlockNav = getClickableSectionProps(
                      'terminos',
                      `spec.${block.id}`,
                      block.titulo || 'Especificación Técnica',
                      isThumbnail
                    );
                    return (
                      <div
                        key={block.id}
                        onClick={specBlockNav.onClick}
                        title={specBlockNav.title}
                        className={`proforma-row w-full max-w-none border border-[#E5E4DF] ${specBlockNav.className ?? ''}`}
                      >
                        <div className="border-b border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2">
                          <h3 className="text-[11.5px] font-bold text-zinc-900">
                            {block.titulo}
                          </h3>
                          {block.subtitulo && (
                            <p className="text-[10.5px] text-zinc-500">
                              {block.subtitulo}
                            </p>
                          )}
                        </div>
                        <div className="block w-full max-w-none px-4 py-3 text-justify text-[11px] leading-relaxed text-zinc-700 whitespace-pre-line break-words">
                          {normalizeSpreadsheetParagraphs(block.contenido)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })()}
        </div>

        {/* Pie Página 2 */}
        <footer className="mt-8 border-t border-[#E5E4DF] pt-3 text-[10.5px] text-zinc-500">
          {renderFooterLogosBand(isThumbnail, false)}
          <div className="flex items-center justify-end gap-4">
            <span className="font-mono tabular-nums whitespace-nowrap">
              {`Proforma ${isEnglish ? `No. ${viewData.consecutivo}` : formatProformaNumberLabel(viewData)}`} · {docLabels.pageLabel}{' '}
              {termsPageNumber} {docLabels.ofLabel} {totalPages}
            </span>
          </div>
        </footer>
      </SheetTag>
    );
  };

  const renderBankSheet = (isThumbnail = false) => {
    const SheetTag = isThumbnail ? 'div' : 'article';
    return (
      <SheetTag
        id={isThumbnail ? undefined : `${idPrefix}proforma-page-3`}
        className={sheetClassName(isThumbnail)}
      >
        <div className="w-full">
          {/* Encabezado Continuación */}
          <div className="flex items-center justify-between border-b border-[#E5E4DF] pb-3 text-[11px]">
            <div className="flex items-center gap-2.5">
              <ResilientImage
                src={effectiveMainLogo.dataUrl}
                alt={effectiveMainLogo.name || 'OLMO B.N.'}
                crossOrigin="anonymous"
                className="max-h-5 max-w-[80px] w-auto h-auto object-contain"
                fallback={
                  <img
                    src={DEFAULT_OLMO_MAIN_LOGO.dataUrl}
                    alt="OLMO B.N."
                    crossOrigin="anonymous"
                    className="max-h-5 max-w-[80px] w-auto h-auto object-contain"
                  />
                }
              />
              <span className="text-zinc-300">·</span>
              <span className="text-zinc-500">
                {isEnglish
                  ? 'Bank Details, Payment Schedule & Signatures'
                  : 'Información Bancaria, Desglose de Pagos y Firmas'}
              </span>
            </div>
            <span className="font-mono font-semibold text-zinc-900 tabular-nums">
              {`PROFORMA ${isEnglish ? `No. ${viewData.consecutivo}` : formatProformaNumberLabel(viewData).toUpperCase()}`}
            </span>
          </div>

          {/* Cuenta Bancaria */}
          {(() => {
            const bankNav = getClickableSectionProps(
              'banco',
              'section-banco',
              'Cuenta Bancaria',
              isThumbnail
            );
            const bankEntityNav = getClickableSectionProps('banco', 'bank.entidadBancaria', 'Entidad Bancaria', isThumbnail);
            const bankHolderNav = getClickableSectionProps('banco', 'bank.nombre', 'Nombre del Titular', isThumbnail);
            const bankIdNav = getClickableSectionProps('banco', 'bank.cedulaJuridica', 'Cédula Jurídica', isThumbnail);
            const bankCurrNav = getClickableSectionProps('banco', 'bank.moneda', 'Moneda de la Cuenta', isThumbnail);
            const bankAccNav = getClickableSectionProps('banco', 'bank.cuenta', 'Número de Cuenta', isThumbnail);
            const bankIbanNav = getClickableSectionProps('banco', 'bank.cuentaIban', 'Cuenta IBAN', isThumbnail);
            return (
              <section className="mt-6">
                <h2
                  onClick={bankNav.onClick}
                  title={bankNav.title}
                  className={`inline-block border-b-2 border-[#8C5A32] pb-1 text-[12px] font-bold tracking-wider text-zinc-900 ${bankNav.className ?? ''}`}
                >
                  {isEnglish
                    ? 'BANK ACCOUNT FOR DEPOSITS & WIRE TRANSFERS'
                    : 'CUENTA BANCARIA PARA DEPÓSITOS Y TRANSFERENCIAS'}
                </h2>
                <div className="mt-3 overflow-hidden border border-[#E5E4DF] text-[12px]">
                  <table className="w-full border-collapse">
                    <tbody className="divide-y divide-[#E5E4DF]">
                      <tr
                        onClick={bankEntityNav.onClick}
                        title={bankEntityNav.title}
                        className={bankEntityNav.className ?? ''}
                      >
                        <td className="w-48 bg-[#FAF9F6] px-4 py-2.5 font-semibold text-zinc-600">
                          {docLabels.bankEntityLabel}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-zinc-900">
                          {viewData.bankAccount.entidadBancaria || '—'}
                        </td>
                      </tr>
                      <tr
                        onClick={bankHolderNav.onClick}
                        title={bankHolderNav.title}
                        className={bankHolderNav.className ?? ''}
                      >
                        <td className="bg-[#FAF9F6] px-4 py-2.5 font-semibold text-zinc-600">
                          {docLabels.bankHolderLabel}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-zinc-900">
                          {viewData.bankAccount.nombre || '—'}
                        </td>
                      </tr>
                      <tr
                        onClick={bankIdNav.onClick}
                        title={bankIdNav.title}
                        className={bankIdNav.className ?? ''}
                      >
                        <td className="bg-[#FAF9F6] px-4 py-2.5 font-semibold text-zinc-600">
                          {docLabels.bankIdLabel}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-zinc-800 tabular-nums">
                          {viewData.bankAccount.cedulaJuridica || '—'}
                        </td>
                      </tr>
                      <tr
                        onClick={bankCurrNav.onClick}
                        title={bankCurrNav.title}
                        className={bankCurrNav.className ?? ''}
                      >
                        <td className="bg-[#FAF9F6] px-4 py-2.5 font-semibold text-zinc-600">
                          {docLabels.bankCurrencyLabel}
                        </td>
                        <td className="px-4 py-2.5 text-zinc-800">
                          {viewData.bankAccount.moneda || '—'}
                        </td>
                      </tr>
                      <tr
                        onClick={bankAccNav.onClick}
                        title={bankAccNav.title}
                        className={bankAccNav.className ?? ''}
                      >
                        <td className="bg-[#FAF9F6] px-4 py-2.5 font-semibold text-zinc-600">
                          {docLabels.bankAccountLabel}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-zinc-800 tabular-nums">
                          {viewData.bankAccount.cuenta || '—'}
                        </td>
                      </tr>
                      <tr
                        onClick={bankIbanNav.onClick}
                        title={bankIbanNav.title}
                        className={bankIbanNav.className ?? ''}
                      >
                        <td className="bg-[#FAF9F6] px-4 py-2.5 font-semibold text-zinc-600">
                          {docLabels.bankIbanLabel}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-semibold text-zinc-900 tabular-nums">
                          {viewData.bankAccount.cuentaIban || '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })()}

          {/* Desglose de Pagos */}
          {(() => {
            const payNav = getClickableSectionProps(
              'banco',
              'section-pagos',
              'Desglose de Pagos',
              isThumbnail
            );
            return (
              <section className="mt-8">
                <h2
                  onClick={payNav.onClick}
                  title={payNav.title}
                  className={`inline-block border-b-2 border-[#8C5A32] pb-1 text-[12px] font-bold tracking-wider text-zinc-900 ${payNav.className ?? ''}`}
                >
                  {docLabels.paymentSectionTitle}
                </h2>
            <div className="mt-3 overflow-hidden border border-[#E5E4DF] text-[12px]">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-[#27272a] text-[10.5px] font-semibold tracking-wide text-white">
                    <th className="px-4 py-2.5">
                      {isEnglish ? 'CONCEPT / PAYMENT MILESTONE' : 'CONCEPTO / HITO DE PAGO'}
                    </th>
                    <th className="w-28 px-4 py-2.5 text-right">
                      {isEnglish ? 'PERCENTAGE' : 'PORCENTAJE'}
                    </th>
                    <th className="w-36 px-4 py-2.5 text-right">
                      {docLabels.paymentAmountHeader}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E4DF]">
                  {displayedPayments.map((row) => {
                    const rowNav = getClickableSectionProps(
                      'banco',
                      `payment.${row.id}`,
                      row.concepto || 'Hito de pago',
                      isThumbnail
                    );
                    return (
                      <tr
                        key={row.id}
                        onClick={rowNav.onClick}
                        title={rowNav.title}
                        className={`bg-white ${rowNav.className ?? ''}`}
                      >
                        <td className="px-4 py-3 text-zinc-800">
                          {row.concepto}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium text-zinc-700 tabular-nums">
                          {row.porcentaje}%
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-zinc-900 tabular-nums">
                          {formatMoney(row.monto, viewData.clientProject.moneda)}
                        </td>
                      </tr>
                    );
                  })}
                  <tr
                    onClick={payNav.onClick}
                    title={payNav.title}
                    className={`bg-[#FAF9F6] font-semibold ${payNav.className ?? ''}`}
                  >
                    <td className="px-4 py-3 text-zinc-900">
                      {docLabels.paymentTotalRow}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-900 tabular-nums">
                      {viewTotals.totalPorcentajePagos}%
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-900 tabular-nums">
                      {formatMoney(
                        viewTotals.paymentRows.reduce((acc, r) => acc + r.monto, 0),
                        viewData.clientProject.moneda
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
            );
          })()}

          {/* Notas finales */}
          {viewData.notasFinales.trim() && (() => {
            const notesNav = getClickableSectionProps(
              'banco',
              'sig.notasFinales',
              'Párrafo de formalización (Notas finales)',
              isThumbnail
            );
            return (
              <section
                onClick={notesNav.onClick}
                title={notesNav.title}
                className={`mt-6 w-full max-w-none rounded border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-3 text-[11.5px] leading-relaxed text-zinc-600 whitespace-pre-line break-words ${notesNav.className ?? ''}`}
              >
                {normalizeSpreadsheetParagraphs(viewData.notasFinales)}
              </section>
            );
          })()}
        </div>

        {/* Bloque de Firmas al pie de la página 3 */}
        <div>
          {(() => {
            const sigNav = getClickableSectionProps(
              'banco',
              'section-firmas',
              'Notas Finales y Bloque de Firmas',
              isThumbnail
            );
            const repSigNav = getClickableSectionProps(
              'banco',
              'sig.representante',
              'Firma Empresa / Representante',
              isThumbnail
            );
            const clientSigNav = getClickableSectionProps(
              'banco',
              'sig.cliente',
              'Firma Cliente',
              isThumbnail
            );
            return (
              <section className="mt-8">
                <h2
                  onClick={sigNav.onClick}
                  title={sigNav.title}
                  className={`mb-3 text-center text-[11px] font-bold tracking-wider text-zinc-900 ${sigNav.className ?? ''}`}
                >
                  {isEnglish
                    ? 'PROFORMA ACCEPTANCE & AUTHORIZED SIGNATURES'
                    : 'ACEPTACIÓN DE PROFORMA Y FIRMAS DE CONFORMIDAD'}
                </h2>
                <div className="grid grid-cols-1 gap-12 sm:grid-cols-2">
                  <div
                    onClick={repSigNav.onClick}
                    title={repSigNav.title}
                    className={`text-center ${repSigNav.className ?? ''}`}
                  >
                    <div className="h-9 border-b border-[#27272a]" />
                    <div className="mt-2 text-[11.5px] font-bold tracking-wide text-zinc-900">
                      {viewData.signatures.representanteTitulo ||
                        docLabels.repSignatureFallback}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500">
                      {viewData.signatures.representanteNombre.trim() ||
                        viewData.company.razonSocial.trim() ||
                        '\u00A0'}
                    </div>
                    <div className="mt-1.5 text-[10.5px] text-zinc-400">
                      {isEnglish ? 'Date' : 'Fecha'}: _____ / _____ / ________
                    </div>
                  </div>

                  <div
                    onClick={clientSigNav.onClick}
                    title={clientSigNav.title}
                    className={`text-center ${clientSigNav.className ?? ''}`}
                  >
                    <div className="h-9 border-b border-[#27272a]" />
                    <div className="mt-2 text-[11.5px] font-bold tracking-wide text-zinc-900">
                      {viewData.signatures.clienteTitulo || docLabels.clientSignatureFallback}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500">
                      {viewData.signatures.clienteNombre.trim() ||
                        viewData.clientProject.cliente.trim() ||
                        '\u00A0'}
                    </div>
                    <div className="mt-1.5 text-[10.5px] text-zinc-400">
                      {isEnglish ? 'Date' : 'Fecha'}: _____ / _____ / ________
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* Pie Página 3 */}
          <footer className="mt-8 border-t border-[#E5E4DF] pt-3 text-[10.5px] text-zinc-500">
            {renderFooterLogosBand(isThumbnail, false)}
            <div className="flex items-center justify-end gap-4">
              <span className="font-mono tabular-nums whitespace-nowrap">
                {`Proforma ${isEnglish ? `No. ${viewData.consecutivo}` : formatProformaNumberLabel(viewData)}`} · {docLabels.pageLabel}{' '}
                {bankPageNumber} {docLabels.ofLabel} {totalPages}
              </span>
            </div>
          </footer>
        </div>
      </SheetTag>
    );
  };

  return (
    <div className="flex flex-col">
      {!compactReadOnly && (
        <>
          {/* Barra sticky de controles de vista previa */}
          <div className="no-print sticky top-[var(--olmo-workspace-top,155px)] z-10 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3E1DA] bg-white px-4 py-2.5 shadow-[0_2px_8px_rgba(24,24,27,0.06)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-[0_2px_8px_rgba(0,0,0,0.45)]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Ir a página:
              </span>
              {navButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => scrollToPage(btn.id)}
                  className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showPageThumbnails && activePageId === btn.id
                      ? 'border-[#8C5A32] bg-[#FAF6F1] text-zinc-900 dark:border-[#C68B59] dark:bg-zinc-800 dark:text-zinc-100'
                      : 'border-[#E5E4DF] bg-[#FAF9F6] text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <PreviewZoomControls
                zoom={zoom / 100}
                defaultZoom={1}
                minZoom={0.5}
                maxZoom={1.5}
                step={0.1}
                contextLabel="Vista previa de proforma"
                onChangeZoom={(next) => setZoom(Math.round(next * 100))}
              />
            </div>
          </div>

          {totals.total <= 0 && (
            <div
              role="alert"
              className="no-print mb-4 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
              <span>
                Atención: el total general de esta cotización es {formatMoney(totals.total, data.clientProject.moneda)} (cero o negativo). Revisa los precios antes de exportar el PDF.
              </span>
            </div>
          )}
        </>
      )}

      {/* Contenedor principal de hojas Letter + panel lateral de miniaturas en Vista Previa */}
      <div
        className={
          showPageThumbnails && !compactReadOnly
            ? 'flex items-start justify-center gap-6'
            : ''
        }
      >
        <CtrlWheelZoomBox
          enabled={!compactReadOnly}
          onZoomStep={(dir) =>
            setZoom((prev) =>
              Math.round(
                clampPreviewZoom(prev / 100 + dir * 0.1, 0.5, 1.5) * 100
              )
            )
          }
          className={`${compactReadOnly ? 'no-print' : 'print-only-container overflow-x-auto'} flex flex-col items-center gap-6 ${
            compactReadOnly ? 'pb-2' : 'pb-8'
          } ${showPageThumbnails && !compactReadOnly ? 'min-w-0 flex-1' : 'w-full'}`}
        >
          <div
            ref={previewViewportRef}
            className="flex w-full min-w-0 flex-col items-center"
          >
            <div
              className="proforma-preview-zoom-wrapper mx-auto shrink-0"
              style={
                !compactReadOnly
                  ? {
                      width: `${Math.round(SHEET_BASE_WIDTH_PX * effectiveScale)}px`,
                      height:
                        unscaledHeightPx > 0
                          ? `${Math.round(unscaledHeightPx * effectiveScale)}px`
                          : undefined,
                    }
                  : undefined
              }
            >
              <div
                ref={zoomRootRef}
                className={`proforma-preview-zoom-root flex flex-col items-center gap-6 ${
                  !compactReadOnly ? 'w-[816px] origin-top-left' : 'w-full'
                }`}
                style={
                  !compactReadOnly && effectiveScale !== 1
                    ? { transform: `scale(${effectiveScale})` }
                    : undefined
                }
              >
                {renderPage1Sheet(false)}

                {visualRefPages.map((pageRefs, pageIdx) =>
                  renderVisualRefsSheet(pageRefs, pageIdx, false)
                )}

                {renderTermsSheet(false)}

                {renderBankSheet(false)}
              </div>
            </div>
          </div>
        </CtrlWheelZoomBox>

        {showPageThumbnails && (
          <aside
            aria-label="Miniaturas de páginas"
            className="no-print hidden lg:flex w-48 shrink-0 flex-col gap-2.5 sticky top-[calc(var(--olmo-workspace-top,155px)+64px)] max-h-[calc(100vh-var(--olmo-workspace-top,155px)-76px)] overflow-y-auto rounded-xl border border-[#E3E1DA] bg-white/95 p-3 shadow-[0_1px_3px_rgba(24,24,27,0.04)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none"
          >
            <div className="flex items-center justify-between border-b border-[#ECEAE3] pb-2 dark:border-zinc-800">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                Páginas
              </span>
              <span className="rounded bg-[#FAF6F1] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#8C5A32] tabular-nums dark:bg-zinc-800 dark:text-[#D59B69]">
                {totalPages}
              </span>
            </div>

            <div className="flex flex-col gap-2.5">
              {pageThumbnails.map((thumb) => {
                const isActive = activePageId === thumb.id;
                return (
                  <button
                    key={thumb.id}
                    type="button"
                    onClick={() => scrollToPage(thumb.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group flex flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-all cursor-pointer ${
                      isActive
                        ? 'border-[#8C5A32] bg-[#FAF6F1] ring-1 ring-[#8C5A32]/30 dark:border-[#C68B59] dark:bg-zinc-800 dark:ring-[#C68B59]/30'
                        : 'border-[#E5E4DF] bg-[#FAF9F6]/70 hover:border-zinc-400 hover:bg-white dark:border-zinc-800 dark:bg-zinc-950/60 dark:hover:border-zinc-600 dark:hover:bg-zinc-800/80'
                    }`}
                  >
                    {/* Miniatura real escalada del contenido de la página */}
                    <div className="relative aspect-[8.5/11] w-full overflow-hidden rounded border border-[#DCDAD3] bg-white shadow-2xs dark:border-zinc-700">
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute left-0 top-0 w-[816px] origin-top-left select-none"
                        style={{ transform: 'scale(0.189)' }}
                      >
                        {thumb.kind === 'products' && renderPage1Sheet(true)}
                        {thumb.kind === 'refs' &&
                          thumb.pageRefs &&
                          thumb.pageIdx !== undefined &&
                          renderVisualRefsSheet(
                            thumb.pageRefs,
                            thumb.pageIdx,
                            true
                          )}
                        {thumb.kind === 'terms' && renderTermsSheet(true)}
                        {thumb.kind === 'bank' && renderBankSheet(true)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-1 px-0.5">
                      <span className="truncate text-[11px] font-medium text-zinc-800 dark:text-zinc-200">
                        {thumb.shortTitle}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] font-semibold text-zinc-500 tabular-nums dark:text-zinc-400">
                        P.{thumb.pageNumber}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
