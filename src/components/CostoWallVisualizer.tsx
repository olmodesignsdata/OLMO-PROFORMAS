import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Flame,
  FlipHorizontal2,
  LayoutGrid,
  Move,
  Plus,
  Refrigerator,
  RotateCw,
  Ruler,
  SlidersHorizontal,
  Trash2,
  Wand2,
  Waves,
  X,
} from 'lucide-react';
import {
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { CategoriaModulo, ModuloIconId } from '../types/proforma';
import { extractAnchoMmValue } from '../utils/costoModulacionCloudSync';
import {
  assignDisplayNumbers,
  buildElevationSvgString,
  buildPackagePngBlob,
  buildPlanSvgString,
  computeElevationCountertopRuns,
  computePlanCountertopRuns,
  computeSmartElevationDimensions,
  computeSyncedElevFromPlan,
  computeSyncedPlanFromElev,
  COUNTERTOP_THICKNESS_MM,
  DEFAULT_PLAN_LAYERS,
  downloadBlob,
  downloadSvgFile,
  ElevationWall,
  ExportStyleMode,
  FixtureType,
  getElevationWallLabel,
  getElevationWallLength,
  getPlanCanvasBounds,
  getPlanFootprint,
  getPlanShapeLabel,
  isBaseCabinet,
  isColumnCabinet,
  isFridgeFixture,
  isItemVisibleInLayers,
  isUpperCabinet,
  PLAN_PAD_MM,
  PlacedWallItem,
  PlanLayerVisibility,
  PlanShape,
  svgStringToPngBlob,
  UPPER_GUIDE_Y_MM,
  WALL_HEIGHT_MM,
  WallFixtureItem,
} from '../utils/wallVisualizerExport';
import { ModuloElevationFrontLines } from './ModuloIcon';

const WALL_LAYOUT_STORAGE_KEY = 'olmo_wall_visualizer_layout_v1';

interface PersistedWallLayout {
  wallLengthInput?: string;
  wingLengthInput?: string;
  planShape?: PlanShape;
  showCountertop?: boolean;
  layers?: PlanLayerVisibility;
  placedItems?: PlacedWallItem[];
  fixtures?: WallFixtureItem[];
}

function loadWallLayout(): PersistedWallLayout | null {
  try {
    const raw = localStorage.getItem(WALL_LAYOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedWallLayout;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveWallLayout(layout: PersistedWallLayout): void {
  try {
    localStorage.setItem(WALL_LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // ignore storage quota errors
  }
}

export interface VisualizerSourceModule {
  key: string;
  codigo: string;
  descripcion: string;
  dimensiones?: string;
  categoria: CategoriaModulo;
  iconoModulo?: ModuloIconId;
  qty: number;
}

const SNAP_MM = 50;

function extractDimensionsMm(
  dimensiones?: string,
  codigo?: string,
  descripcion?: string,
  categoria?: CategoriaModulo
): { widthMm: number; heightMm: number; depthMm: number } {
  let widthMm = extractAnchoMmValue(dimensiones, codigo, descripcion);
  let heightMm = 0;
  let depthMm = 0;

  if (dimensiones) {
    const cleaned = dimensiones.trim().replace(/\s*mm$/i, '');
    const parts = cleaned.split(/\s*[x×X*]\s*/).filter(Boolean);
    if (parts.length >= 3 && parts.every((p) => /^\d+(?:[.,]\d+)?$/.test(p))) {
      const a = Number(parts[0].replace(',', '.'));
      const h = Number(parts[1].replace(',', '.'));
      const d = Number(parts[2].replace(',', '.'));
      if (a > 0) widthMm = a;
      if (h > 0) heightMm = h;
      if (d > 0) depthMm = d;
    }
  }

  if (!widthMm || widthMm <= 0) widthMm = 600;
  if (!heightMm || heightMm <= 0) {
    if (categoria === 'Aéreos') heightMm = 720;
    else if (categoria === 'Columnas') heightMm = 2160;
    else heightMm = 810;
  }
  if (!depthMm || depthMm <= 0) {
    if (categoria === 'Aéreos') depthMm = 350;
    else depthMm = 600;
  }
  return {
    widthMm: Math.round(widthMm),
    heightMm: Math.round(heightMm),
    depthMm: Math.round(depthMm),
  };
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

function snap(val: number): number {
  return Math.round(val / SNAP_MM) * SNAP_MM;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getCategoryColors(cat: CategoriaModulo) {
  if (cat === 'Aéreos') {
    return {
      fill: '#E0E7FF',
      stroke: '#4F46E5',
      text: '#1E1B4B',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200',
    };
  }
  if (cat === 'Columnas') {
    return {
      fill: '#FEF3C7',
      stroke: '#D97706',
      text: '#78350F',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200',
    };
  }
  return {
    fill: '#D1FAE5',
    stroke: '#059669',
    text: '#064E3B',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200',
  };
}

function inferWallSegmentFromPlan(
  planX: number,
  planY: number,
  fp: { w: number; h: number },
  shape: PlanShape,
  wallLengthMm: number
): 'frontal' | 'lat_izq' | 'lat_der' | 'isla' {
  if (shape === 'isla' && planY >= PLAN_PAD_MM + 1200) return 'isla';
  if ((shape === 'l_izq' || shape === 'u') && planX <= PLAN_PAD_MM + 120 && planY >= PLAN_PAD_MM + 620) {
    return 'lat_izq';
  }
  if (
    (shape === 'l_der' || shape === 'u') &&
    planX + fp.w >= PLAN_PAD_MM + wallLengthMm - 120 &&
    planY >= PLAN_PAD_MM + 620
  ) {
    return 'lat_der';
  }
  return 'frontal';
}

function findNextFreePlanSlot(
  candidate: PlacedWallItem,
  placed: PlacedWallItem[],
  shape: PlanShape,
  wallLengthMm: number,
  wingLengthMm: number
): { x: number; y: number; segment: 'frontal' | 'lat_izq' | 'lat_der' | 'isla' } {
  const fp = getPlanFootprint(candidate);
  const bounds = getPlanCanvasBounds(shape, wallLengthMm, wingLengthMm);
  const minX = PLAN_PAD_MM;
  const maxX = Math.max(minX, PLAN_PAD_MM + wallLengthMm - fp.w);
  const mainY = PLAN_PAD_MM;
  const isUpper = isUpperCabinet(candidate.categoria);

  const hasHit = (x: number, y: number) =>
    placed.some((other) => {
      if (other.instanceId === candidate.instanceId) return false;
      const otherIsCol = isColumnCabinet(other.categoria);
      const otherIsUpper = isUpperCabinet(other.categoria);
      if (!isColumnCabinet(candidate.categoria) && !otherIsCol && isUpper !== otherIsUpper) {
        return false;
      }
      const ofp = getPlanFootprint(other);
      return rectsOverlap(x, y, fp.w, fp.h, other.planX, other.planY, ofp.w, ofp.h);
    });

  for (let x = minX; x <= maxX; x += SNAP_MM) {
    if (!hasHit(x, mainY)) return { x, y: mainY, segment: 'frontal' };
  }
  if (shape === 'isla' && !isUpper) {
    const islandY = PLAN_PAD_MM + 1650;
    for (let x = minX; x <= maxX; x += SNAP_MM) {
      if (!hasHit(x, islandY)) return { x, y: islandY, segment: 'isla' };
    }
  }
  if (shape === 'l_izq' || shape === 'u') {
    const maxY = PLAN_PAD_MM + Math.max(600, wingLengthMm - fp.h);
    for (let y = PLAN_PAD_MM; y <= maxY; y += SNAP_MM) {
      if (!hasHit(minX, y)) return { x: minX, y, segment: 'lat_izq' };
    }
  }
  if (shape === 'l_der' || shape === 'u') {
    const rx = Math.max(minX, PLAN_PAD_MM + wallLengthMm - fp.w);
    const maxY = PLAN_PAD_MM + Math.max(600, wingLengthMm - fp.h);
    for (let y = PLAN_PAD_MM; y <= maxY; y += SNAP_MM) {
      if (!hasHit(rx, y)) return { x: rx, y, segment: 'lat_der' };
    }
  }
  const maxY = Math.max(mainY, bounds.height - PLAN_PAD_MM - fp.h);
  for (let y = mainY; y <= maxY; y += SNAP_MM) {
    for (let x = minX; x <= maxX; x += SNAP_MM) {
      if (!hasHit(x, y)) return { x, y, segment: 'frontal' };
    }
  }
  return { x: minX, y: mainY, segment: 'frontal' };
}

function findNextFreeElevSlot(
  candidate: PlacedWallItem,
  placed: PlacedWallItem[],
  wallLen: number
): { x: number; y: number } {
  const isUpper = isUpperCabinet(candidate.categoria);
  const yDefault = isUpper ? UPPER_GUIDE_Y_MM : 0;
  const maxX = Math.max(0, wallLen - candidate.widthMm);

  const hasHit = (x: number, y: number) =>
    placed.some((other) => {
      if (other.instanceId === candidate.instanceId) return false;
      if (other.wallSegment !== candidate.wallSegment) return false;
      return rectsOverlap(
        x,
        y,
        candidate.widthMm,
        candidate.heightMm,
        other.elevX,
        other.elevY,
        other.widthMm,
        other.heightMm
      );
    });

  for (let x = 0; x <= maxX; x += SNAP_MM) {
    if (!hasHit(x, yDefault)) return { x, y: yDefault };
  }
  if (isUpper) {
    for (let y = UPPER_GUIDE_Y_MM; y <= WALL_HEIGHT_MM - candidate.heightMm; y += SNAP_MM) {
      for (let x = 0; x <= maxX; x += SNAP_MM) {
        if (!hasHit(x, y)) return { x, y };
      }
    }
  }
  return { x: Math.min(maxX, 0), y: yDefault };
}

function autoPackItems(
  items: PlacedWallItem[],
  shape: PlanShape,
  wallLengthMm: number,
  wingLengthMm: number
): PlacedWallItem[] {
  const result: PlacedWallItem[] = [];
  const ordered = items.slice().sort((a, b) => {
    const rank = (c: CategoriaModulo) =>
      c === 'Columnas' ? 0 : c === 'Módulos bajos' ? 1 : c === 'Aéreos' ? 2 : 3;
    return rank(a.categoria) - rank(b.categoria) || a.codigo.localeCompare(b.codigo, 'es');
  });

  ordered.forEach((raw) => {
    const item = { ...raw };
    const pSlot = findNextFreePlanSlot(item, result, shape, wallLengthMm, wingLengthMm);
    item.planX = pSlot.x;
    item.planY = pSlot.y;
    item.wallSegment = pSlot.segment;
    item.elevX = computeSyncedElevFromPlan({
      segment: item.wallSegment,
      planX: item.planX,
      planY: item.planY,
      widthMm: item.widthMm,
      wallLengthMm,
      wingLengthMm,
    });
    item.elevY = isUpperCabinet(item.categoria) ? UPPER_GUIDE_Y_MM : 0;
    result.push(item);
  });

  return result;
}

interface FloatingToast {
  id: number;
  text: string;
  tone: 'warning' | 'info' | 'success';
}

interface CostoWallVisualizerProps {
  modules: VisualizerSourceModule[];
  standalone?: boolean;
  onClose?: () => void;
}

export function CostoWallVisualizer({
  modules,
  standalone = false,
  onClose,
}: CostoWallVisualizerProps) {
  const initialLayoutRef = useRef<PersistedWallLayout | null | undefined>(undefined);
  if (initialLayoutRef.current === undefined) {
    initialLayoutRef.current = loadWallLayout();
  }
  const initialLayout = initialLayoutRef.current;

  const [wallLengthInput, setWallLengthInput] = useState(
    () => initialLayout?.wallLengthInput || '4200'
  );
  const [wingLengthInput, setWingLengthInput] = useState(
    () => initialLayout?.wingLengthInput || '2200'
  );
  const [planShape, setPlanShape] = useState<PlanShape>(
    () => initialLayout?.planShape || 'recta'
  );
  const [layers, setLayers] = useState<PlanLayerVisibility>(() => ({
    bajos: initialLayout?.layers?.bajos ?? DEFAULT_PLAN_LAYERS.bajos,
    aereos: initialLayout?.layers?.aereos ?? DEFAULT_PLAN_LAYERS.aereos,
    columnas: initialLayout?.layers?.columnas ?? DEFAULT_PLAN_LAYERS.columnas,
  }));
  const [activeWall, setActiveWall] = useState<ElevationWall>('frontal');
  const [showCountertop, setShowCountertop] = useState(
    () => initialLayout?.showCountertop ?? true
  );

  const [placedItems, setPlacedItems] = useState<PlacedWallItem[]>(
    () => (Array.isArray(initialLayout?.placedItems) ? initialLayout.placedItems : [])
  );
  const [fixtures, setFixtures] = useState<WallFixtureItem[]>(
    () => (Array.isArray(initialLayout?.fixtures) ? initialLayout.fixtures : [])
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedFixtureId, setSelectedFixtureId] = useState<string | null>(null);

  // Persist layout changes to localStorage
  useEffect(() => {
    saveWallLayout({
      wallLengthInput,
      wingLengthInput,
      planShape,
      showCountertop,
      layers,
      placedItems,
      fixtures,
    });
  }, [wallLengthInput, wingLengthInput, planShape, showCountertop, layers, placedItems, fixtures]);

  const [isFixturesOpen, setIsFixturesOpen] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [exportStyle, setExportStyle] = useState<ExportStyleMode>('visual');
  const [isExporting, setIsExporting] = useState(false);

  // Floating toast (fixed corner — NEVER shifts layout!)
  const [toast, setToast] = useState<FloatingToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pushToast = useCallback(
    (text: string, tone: FloatingToast['tone'] = 'warning') => {
      const id = Date.now();
      setToast({ id, text, tone });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 2800);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const [dragState, setDragState] = useState<{
    view: 'elev' | 'plan';
    kind: 'module' | 'fixture';
    id: string;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    isBlocked: boolean;
  } | null>(null);

  const elevSvgRef = useRef<SVGSVGElement | null>(null);
  const planSvgRef = useRef<SVGSVGElement | null>(null);

  const wallLengthMm = useMemo(() => {
    const n = Number(wallLengthInput);
    return Number.isFinite(n) && n >= 1200 ? Math.min(12000, Math.round(n)) : 4200;
  }, [wallLengthInput]);

  const wingLengthMm = useMemo(() => {
    const n = Number(wingLengthInput);
    return Number.isFinite(n) && n >= 1200 ? Math.min(8000, Math.round(n)) : 2200;
  }, [wingLengthInput]);

  const availableElevations = useMemo<ElevationWall[]>(() => {
    const list: ElevationWall[] = ['frontal'];
    if (planShape === 'l_izq' || planShape === 'u') list.push('lat_izq');
    if (planShape === 'l_der' || planShape === 'u') list.push('lat_der');
    list.push('trasera');
    if (planShape === 'isla') list.push('isla');
    return list;
  }, [planShape]);

  useEffect(() => {
    if (!availableElevations.includes(activeWall)) {
      setActiveWall('frontal');
    }
  }, [availableElevations, activeWall]);

  // Sync placed instances whenever checked modules / quantities / icons change
  useEffect(() => {
    const expectedIds = new Map<string, { src: VisualizerSourceModule; idx: number }>();
    modules.forEach((src) => {
      const count = Math.max(0, Math.floor(src.qty));
      for (let i = 0; i < count; i++) {
        expectedIds.set(`${src.key}__${i}`, { src, idx: i });
      }
    });

    setPlacedItems((prev) => {
      const kept = prev
        .filter((item) => expectedIds.has(item.instanceId))
        .map((item) => {
          const entry = expectedIds.get(item.instanceId);
          return entry ? { ...item, iconoModulo: entry.src.iconoModulo } : item;
        });
      const keptIds = new Set(kept.map((i) => i.instanceId));
      const nextList = kept.slice();

      expectedIds.forEach(({ src }, instanceId) => {
        if (keptIds.has(instanceId)) return;
        const dims = extractDimensionsMm(
          src.dimensiones,
          src.codigo,
          src.descripcion,
          src.categoria
        );
        const draft: PlacedWallItem = {
          instanceId,
          sourceKey: src.key,
          codigo: src.codigo,
          descripcion: src.descripcion,
          categoria: src.categoria,
          iconoModulo: src.iconoModulo,
          widthMm: dims.widthMm,
          heightMm: dims.heightMm,
          depthMm: dims.depthMm,
          planX: PLAN_PAD_MM,
          planY: PLAN_PAD_MM,
          elevX: 0,
          elevY: isUpperCabinet(src.categoria) ? UPPER_GUIDE_Y_MM : 0,
          rotation: 0,
          flipped: false,
          wallSegment: 'frontal',
        };
        const pSlot = findNextFreePlanSlot(
          draft,
          nextList,
          planShape,
          wallLengthMm,
          wingLengthMm
        );
        draft.planX = pSlot.x;
        draft.planY = pSlot.y;
        draft.wallSegment = pSlot.segment;
        draft.elevX = computeSyncedElevFromPlan({
          segment: draft.wallSegment,
          planX: draft.planX,
          planY: draft.planY,
          widthMm: draft.widthMm,
          wallLengthMm,
          wingLengthMm,
        });
        draft.elevY = isUpperCabinet(src.categoria) ? UPPER_GUIDE_Y_MM : 0;
        nextList.push(draft);
      });

      return nextList;
    });
  }, [modules, planShape, wallLengthMm, wingLengthMm]);

  useEffect(() => {
    if (selectedId && !placedItems.some((i) => i.instanceId === selectedId)) {
      setSelectedId(null);
    }
  }, [placedItems, selectedId]);

  const selectedItem = placedItems.find((i) => i.instanceId === selectedId) ?? null;
  const selectedFixture = fixtures.find((f) => f.id === selectedFixtureId) ?? null;
  const planBounds = useMemo(
    () => getPlanCanvasBounds(planShape, wallLengthMm, wingLengthMm),
    [planShape, wallLengthMm, wingLengthMm]
  );

  const activeElevLen = getElevationWallLength(activeWall, wallLengthMm, wingLengthMm);
  const elevViewW = activeElevLen + 380;
  const elevViewH = WALL_HEIGHT_MM + 560;
  const elevOriginX = 240;
  const elevFloorY = 180 + WALL_HEIGHT_MM;

  const elevSegmentMatches = (seg: string) =>
    activeWall === 'trasera' ? seg === 'frontal' : seg === activeWall;

  const itemNumbers = useMemo(
    () => assignDisplayNumbers(placedItems),
    [placedItems]
  );

  const numberedSummaryItems = useMemo(
    () =>
      placedItems
        .slice()
        .sort(
          (a, b) =>
            (itemNumbers.get(a.instanceId) ?? 999) -
            (itemNumbers.get(b.instanceId) ?? 999)
        ),
    [placedItems, itemNumbers]
  );

  const visibleElevItems = useMemo(
    () =>
      placedItems
        .filter(
          (i) =>
            elevSegmentMatches(i.wallSegment) &&
            isItemVisibleInLayers(i.categoria, layers)
        )
        .map((i) =>
          activeWall === 'trasera'
            ? {
                ...i,
                renderElevX: Math.max(0, activeElevLen - i.elevX - i.widthMm),
                renderFlipped: !i.flipped,
              }
            : { ...i, renderElevX: i.elevX, renderFlipped: i.flipped }
        ),
    [placedItems, activeWall, activeElevLen, layers]
  );

  const smartElevDims = useMemo(
    () =>
      computeSmartElevationDimensions(
        visibleElevItems.map((i) => ({
          elevX: i.renderElevX,
          widthMm: i.widthMm,
          categoria: i.categoria,
        })),
        activeElevLen
      ),
    [visibleElevItems, activeElevLen]
  );

  const elevCountertopRuns = useMemo(
    () =>
      showCountertop && layers.bajos
        ? computeElevationCountertopRuns(
            visibleElevItems.map((i) => ({ ...i, elevX: i.renderElevX }))
          )
        : [],
    [visibleElevItems, showCountertop, layers.bajos]
  );

  const planCountertopRuns = useMemo(
    () =>
      showCountertop && layers.bajos ? computePlanCountertopRuns(placedItems) : [],
    [placedItems, showCountertop, layers.bajos]
  );

  const elevHasCollision = (
    targetId: string,
    segment: string,
    x: number,
    y: number,
    w: number,
    h: number
  ) =>
    placedItems.some((other) => {
      if (other.instanceId === targetId || other.wallSegment !== segment) return false;
      return rectsOverlap(x, y, w, h, other.elevX, other.elevY, other.widthMm, other.heightMm);
    });

  const planHasCollision = (
    target: PlacedWallItem,
    x: number,
    y: number,
    w: number,
    h: number
  ) => {
    const isUpper = isUpperCabinet(target.categoria);
    const isCol = isColumnCabinet(target.categoria);
    return placedItems.some((other) => {
      if (other.instanceId === target.instanceId) return false;
      const otherIsCol = isColumnCabinet(other.categoria);
      const otherIsUpper = isUpperCabinet(other.categoria);
      if (!isCol && !otherIsCol && isUpper !== otherIsUpper) return false;
      const fp = getPlanFootprint(other);
      return rectsOverlap(x, y, w, h, other.planX, other.planY, fp.w, fp.h);
    });
  };

  const handleElevPointerDown = (
    e: ReactPointerEvent<SVGGElement>,
    kind: 'module' | 'fixture',
    id: string,
    originX: number,
    originY: number
  ) => {
    e.stopPropagation();
    if (activeWall === 'trasera') {
      pushToast('La vista Trasera / Fondo es solo lectura. Usa Frontal para editar.', 'info');
      return;
    }
    if (kind === 'module') {
      setSelectedId(id);
      setSelectedFixtureId(null);
    } else {
      setSelectedFixtureId(id);
      setSelectedId(null);
    }
    (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
    setDragState({
      view: 'elev',
      kind,
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX,
      originY,
      isBlocked: false,
    });
  };

  const handlePlanPointerDown = (
    e: ReactPointerEvent<SVGGElement>,
    kind: 'module' | 'fixture',
    id: string,
    originX: number,
    originY: number,
    canDrag: boolean
  ) => {
    e.stopPropagation();
    if (kind === 'module') {
      setSelectedId(id);
      setSelectedFixtureId(null);
    } else {
      setSelectedFixtureId(id);
      setSelectedId(null);
    }
    if (!canDrag) {
      pushToast(
        'Los módulos aéreos solo pueden moverse en la vista de Alzado frontal.',
        'info'
      );
      return;
    }
    (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
    setDragState({
      view: 'plan',
      kind,
      id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX,
      originY,
      isBlocked: false,
    });
  };

  const handleElevPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragState || dragState.view !== 'elev' || !elevSvgRef.current) return;
    const rect = elevSvgRef.current.getBoundingClientRect();
    const scaleX = elevViewW / Math.max(rect.width, 1);
    const scaleY = elevViewH / Math.max(rect.height, 1);
    const dx = (e.clientX - dragState.startClientX) * scaleX;
    const dy = (e.clientY - dragState.startClientY) * scaleY;

    if (dragState.kind === 'fixture') {
      const f = fixtures.find((it) => it.id === dragState.id);
      if (!f) return;
      const nextX = clamp(
        snap(dragState.originX + dx),
        0,
        Math.max(0, activeElevLen - f.widthMm)
      );
      const nextY = isFridgeFixture(f.type)
        ? 0
        : clamp(snap(dragState.originY - dy), 600, 1100);
      const syncedPlan = computeSyncedPlanFromElev({
        segment: f.wallSegment,
        elevX: nextX,
        currentPlanX: f.planX,
        currentPlanY: f.planY,
        fpW: f.widthMm,
        fpH: f.depthMm,
        planShape,
        wallLengthMm,
        wingLengthMm,
      });
      setFixtures((prev) =>
        prev.map((it) =>
          it.id === f.id
            ? {
                ...it,
                elevX: nextX,
                elevY: nextY,
                planX: syncedPlan.planX,
                planY: syncedPlan.planY,
              }
            : it
        )
      );
      return;
    }

    const item = placedItems.find((i) => i.instanceId === dragState.id);
    if (!item) return;

    const nextX = clamp(
      snap(dragState.originX + dx),
      0,
      Math.max(0, activeElevLen - item.widthMm)
    );
    const nextY = isUpperCabinet(item.categoria)
      ? clamp(
          snap(dragState.originY - dy),
          900,
          Math.max(900, WALL_HEIGHT_MM - item.heightMm)
        )
      : 0;

    if (
      elevHasCollision(
        item.instanceId,
        item.wallSegment,
        nextX,
        nextY,
        item.widthMm,
        item.heightMm
      )
    ) {
      if (!dragState.isBlocked) {
        setDragState((prev) => (prev ? { ...prev, isBlocked: true } : null));
        pushToast(`Colisión bloqueada al mover ${item.codigo}.`);
      }
      return;
    }

    const fp = getPlanFootprint(item);
    const syncedPlan = computeSyncedPlanFromElev({
      segment: item.wallSegment,
      elevX: nextX,
      currentPlanX: item.planX,
      currentPlanY: item.planY,
      fpW: fp.w,
      fpH: fp.h,
      planShape,
      wallLengthMm,
      wingLengthMm,
    });
    setDragState((prev) => (prev ? { ...prev, isBlocked: false } : null));
    setPlacedItems((prev) =>
      prev.map((it) =>
        it.instanceId === item.instanceId
          ? {
              ...it,
              elevX: nextX,
              elevY: nextY,
              planX: syncedPlan.planX,
              planY: syncedPlan.planY,
            }
          : it
      )
    );
  };

  const handlePlanPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!dragState || dragState.view !== 'plan' || !planSvgRef.current) return;
    const rect = planSvgRef.current.getBoundingClientRect();
    const scaleX = planBounds.width / Math.max(rect.width, 1);
    const scaleY = planBounds.height / Math.max(rect.height, 1);
    const dx = (e.clientX - dragState.startClientX) * scaleX;
    const dy = (e.clientY - dragState.startClientY) * scaleY;

    if (dragState.kind === 'fixture') {
      const f = fixtures.find((it) => it.id === dragState.id);
      if (!f) return;
      const nextX = clamp(
        snap(dragState.originX + dx),
        PLAN_PAD_MM,
        Math.max(PLAN_PAD_MM, planBounds.width - PLAN_PAD_MM - f.widthMm)
      );
      const nextY = clamp(
        snap(dragState.originY + dy),
        PLAN_PAD_MM,
        Math.max(PLAN_PAD_MM, planBounds.height - PLAN_PAD_MM - f.depthMm)
      );
      const seg = inferWallSegmentFromPlan(
        nextX,
        nextY,
        { w: f.widthMm, h: f.depthMm },
        planShape,
        wallLengthMm
      );
      const syncedElevX = computeSyncedElevFromPlan({
        segment: seg,
        planX: nextX,
        planY: nextY,
        widthMm: f.widthMm,
        wallLengthMm,
        wingLengthMm,
      });
      setFixtures((prev) =>
        prev.map((it) =>
          it.id === f.id
            ? {
                ...it,
                planX: nextX,
                planY: nextY,
                elevX: syncedElevX,
                wallSegment: seg,
              }
            : it
        )
      );
      return;
    }

    const item = placedItems.find((i) => i.instanceId === dragState.id);
    if (!item) return;
    const fp = getPlanFootprint(item);

    const nextX = clamp(
      snap(dragState.originX + dx),
      PLAN_PAD_MM,
      Math.max(PLAN_PAD_MM, planBounds.width - PLAN_PAD_MM - fp.w)
    );
    const nextY = clamp(
      snap(dragState.originY + dy),
      PLAN_PAD_MM,
      Math.max(PLAN_PAD_MM, planBounds.height - PLAN_PAD_MM - fp.h)
    );

    if (planHasCollision(item, nextX, nextY, fp.w, fp.h)) {
      if (!dragState.isBlocked) {
        setDragState((prev) => (prev ? { ...prev, isBlocked: true } : null));
        pushToast(`Superposición bloqueada en planta para ${item.codigo}.`);
      }
      return;
    }

    const nextSeg = inferWallSegmentFromPlan(nextX, nextY, fp, planShape, wallLengthMm);
    const syncedElevX = computeSyncedElevFromPlan({
      segment: nextSeg,
      planX: nextX,
      planY: nextY,
      widthMm: item.widthMm,
      wallLengthMm,
      wingLengthMm,
    });
    setDragState((prev) => (prev ? { ...prev, isBlocked: false } : null));
    setPlacedItems((prev) =>
      prev.map((it) =>
        it.instanceId === item.instanceId
          ? {
              ...it,
              planX: nextX,
              planY: nextY,
              elevX: syncedElevX,
              wallSegment: nextSeg,
            }
          : it
      )
    );
  };

  const handlePointerUp = () => setDragState(null);

  const handleRotateSelected = () => {
    if (!selectedItem) return;
    const nextRot = ((selectedItem.rotation + 90) % 360) as 0 | 90 | 180 | 270;
    const rotatedItem: PlacedWallItem = { ...selectedItem, rotation: nextRot };
    const fp = getPlanFootprint(rotatedItem);

    if (!isUpperCabinet(rotatedItem.categoria)) {
      const cx = clamp(
        rotatedItem.planX,
        PLAN_PAD_MM,
        Math.max(PLAN_PAD_MM, planBounds.width - PLAN_PAD_MM - fp.w)
      );
      const cy = clamp(
        rotatedItem.planY,
        PLAN_PAD_MM,
        Math.max(PLAN_PAD_MM, planBounds.height - PLAN_PAD_MM - fp.h)
      );
      if (planHasCollision(rotatedItem, cx, cy, fp.w, fp.h)) {
        const free = findNextFreePlanSlot(
          rotatedItem,
          placedItems,
          planShape,
          wallLengthMm,
          wingLengthMm
        );
        rotatedItem.planX = free.x;
        rotatedItem.planY = free.y;
        rotatedItem.wallSegment = free.segment;
        pushToast(`${rotatedItem.codigo} rotado y movido al siguiente hueco libre.`, 'info');
      } else {
        rotatedItem.planX = cx;
        rotatedItem.planY = cy;
      }
    }

    setPlacedItems((prev) =>
      prev.map((it) => (it.instanceId === rotatedItem.instanceId ? rotatedItem : it))
    );
  };

  const handleFlipSelected = () => {
    if (!selectedItem) return;
    setPlacedItems((prev) =>
      prev.map((it) =>
        it.instanceId === selectedItem.instanceId ? { ...it, flipped: !it.flipped } : it
      )
    );
  };

  const handleAssignWallSegment = (seg: 'frontal' | 'lat_izq' | 'lat_der' | 'isla') => {
    if (!selectedItem) return;
    const segLen = getElevationWallLength(seg, wallLengthMm, wingLengthMm);
    const updated = { ...selectedItem, wallSegment: seg };
    const slot = findNextFreeElevSlot(updated, placedItems, segLen);
    updated.elevX = slot.x;
    const fp = getPlanFootprint(updated);
    const syncedPlan = computeSyncedPlanFromElev({
      segment: seg,
      elevX: slot.x,
      currentPlanX: seg === 'isla' ? PLAN_PAD_MM : updated.planX,
      currentPlanY: seg === 'isla' ? PLAN_PAD_MM + 1650 : PLAN_PAD_MM,
      fpW: fp.w,
      fpH: fp.h,
      planShape,
      wallLengthMm,
      wingLengthMm,
    });
    updated.planX = syncedPlan.planX;
    updated.planY = syncedPlan.planY;
    setPlacedItems((prev) =>
      prev.map((it) => (it.instanceId === updated.instanceId ? updated : it))
    );
    pushToast(`${updated.codigo} asignado a ${getElevationWallLabel(seg)}.`, 'info');
  };

  const handleAutoPack = (nextShape = planShape) => {
    setPlacedItems((prev) => autoPackItems(prev, nextShape, wallLengthMm, wingLengthMm));
    pushToast('Módulos acomodados sin solapamientos.', 'success');
  };

  const handleAddFixture = (type: FixtureType) => {
    const id = `fx-${type}-${Date.now().toString(36)}`;
    const defaults: Record<
      FixtureType,
      { label: string; w: number; h: number; d: number; elevY: number }
    > = {
      cooktop: {
        label: 'Parrilla / plantilla',
        w: 600,
        h: 40,
        d: 520,
        elevY: 850,
      },
      sink: {
        label: 'Fregadero / tarja',
        w: 600,
        h: 40,
        d: 520,
        elevY: 850,
      },
      fridge_1: {
        label: 'Refrigeradora 1 puerta',
        w: 600,
        h: 1850,
        d: 650,
        elevY: 0,
      },
      fridge_2: {
        label: 'Refrigeradora 2 puertas',
        w: 900,
        h: 1850,
        d: 700,
        elevY: 0,
      },
    };
    const cfg = defaults[type];
    const targetSeg: 'frontal' | 'lat_izq' | 'lat_der' | 'isla' =
      activeWall === 'trasera' ? 'frontal' : activeWall;
    const baseRef = placedItems.find(
      (i) => i.wallSegment === targetSeg && isBaseCabinet(i.categoria)
    );
    const fx: WallFixtureItem = {
      id,
      type,
      label: cfg.label,
      enabled: true,
      widthMm: cfg.w,
      heightMm: cfg.h,
      depthMm: cfg.d,
      planX: baseRef && !isFridgeFixture(type) ? baseRef.planX : PLAN_PAD_MM + 120,
      planY: baseRef && !isFridgeFixture(type) ? baseRef.planY + 30 : PLAN_PAD_MM,
      elevX: baseRef && !isFridgeFixture(type) ? baseRef.elevX : 0,
      elevY: baseRef && !isFridgeFixture(type) ? baseRef.elevY + baseRef.heightMm + COUNTERTOP_THICKNESS_MM : cfg.elevY,
      wallSegment: targetSeg,
    };
    setFixtures((prev) => [...prev, fx]);
    setSelectedFixtureId(id);
    setSelectedId(null);
    pushToast(`${cfg.label} agregado al diseño.`, 'success');
  };

  const handleExport = async (
    target: 'elev_svg' | 'elev_png' | 'plan_svg' | 'plan_png' | 'package_png' | 'copy_png'
  ) => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      const styleTag = exportStyle === 'sketch' ? 'bosquejo' : 'visual';
      const elevationSvg = buildElevationSvgString({
        items: placedItems,
        fixtures,
        activeWall,
        wallLengthMm,
        wingLengthMm,
        showCountertop,
        renderMode: exportStyle,
        layers,
        itemNumbers,
      });
      const planBajosSvg = buildPlanSvgString({
        items: placedItems,
        fixtures,
        planShape,
        planViewMode: 'bajos',
        wallLengthMm,
        wingLengthMm,
        showCountertop,
        renderMode: exportStyle,
        itemNumbers,
      });
      const planAereosSvg = buildPlanSvgString({
        items: placedItems,
        fixtures,
        planShape,
        planViewMode: 'aereos',
        wallLengthMm,
        wingLengthMm,
        showCountertop,
        renderMode: exportStyle,
        itemNumbers,
      });
      const activePlanSvg = buildPlanSvgString({
        items: placedItems,
        fixtures,
        planShape,
        planViewMode: 'unificada',
        wallLengthMm,
        wingLengthMm,
        showCountertop,
        renderMode: exportStyle,
        layers,
        itemNumbers,
      });

      if (target === 'elev_svg') {
        downloadSvgFile(elevationSvg, `olmo-alzado-${activeWall}-${styleTag}-${stamp}.svg`);
        pushToast('Alzado SVG descargado.', 'success');
      } else if (target === 'plan_svg') {
        downloadSvgFile(activePlanSvg, `olmo-planta-unificada-${styleTag}-${stamp}.svg`);
        pushToast('Planta SVG descargada.', 'success');
      } else if (target === 'elev_png') {
        const png = await svgStringToPngBlob(elevationSvg, 1800);
        downloadBlob(png, `olmo-alzado-${activeWall}-${styleTag}-${stamp}.png`);
        pushToast('Alzado PNG descargado.', 'success');
      } else if (target === 'plan_png') {
        const png = await svgStringToPngBlob(activePlanSvg, 1800);
        downloadBlob(png, `olmo-planta-unificada-${styleTag}-${stamp}.png`);
        pushToast('Planta PNG descargada.', 'success');
      } else if (target === 'package_png') {
        const pkg = await buildPackagePngBlob({
          elevationSvg,
          planBajosSvg,
          planAereosSvg,
        });
        downloadBlob(pkg, `olmo-paquete-distribucion-${styleTag}-${stamp}.png`);
        pushToast('Paquete (alzado + plantas) PNG descargado.', 'success');
      } else if (target === 'copy_png') {
        const pkg = await buildPackagePngBlob({
          elevationSvg,
          planBajosSvg,
          planAereosSvg,
        });
        if (navigator.clipboard && 'ClipboardItem' in window) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': pkg })]);
          pushToast('Imagen copiada al portapapeles.', 'success');
        } else {
          downloadBlob(pkg, `olmo-paquete-distribucion-${styleTag}-${stamp}.png`);
          pushToast('Tu navegador no permite copiar imágenes; se descargó el PNG.', 'info');
        }
      }
      setIsExportOpen(false);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'No se pudo exportar la vista.',
        'warning'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const renderUnifiedPlanSvg = () => (
    <svg
      ref={planSvgRef}
      viewBox={`0 0 ${planBounds.width} ${planBounds.height}`}
      className="h-auto w-full min-w-[420px] select-none touch-none"
      onPointerMove={handlePlanPointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerDown={() => {
        setSelectedId(null);
        setSelectedFixtureId(null);
      }}
    >
      {/* Floor area */}
      <rect
        x={PLAN_PAD_MM}
        y={PLAN_PAD_MM}
        width={wallLengthMm}
        height={planBounds.height - PLAN_PAD_MM * 2}
        fill="#F8FAFC"
        stroke="#E2E8F0"
        strokeWidth={10}
      />

      {/* Structural walls */}
      <line
        x1={PLAN_PAD_MM}
        y1={PLAN_PAD_MM}
        x2={PLAN_PAD_MM + wallLengthMm}
        y2={PLAN_PAD_MM}
        stroke="#0F172A"
        strokeWidth={54}
      />
      {(planShape === 'l_izq' || planShape === 'u') && (
        <line
          x1={PLAN_PAD_MM}
          y1={PLAN_PAD_MM}
          x2={PLAN_PAD_MM}
          y2={PLAN_PAD_MM + wingLengthMm}
          stroke="#0F172A"
          strokeWidth={54}
        />
      )}
      {(planShape === 'l_der' || planShape === 'u') && (
        <line
          x1={PLAN_PAD_MM + wallLengthMm}
          y1={PLAN_PAD_MM}
          x2={PLAN_PAD_MM + wallLengthMm}
          y2={PLAN_PAD_MM + wingLengthMm}
          stroke="#0F172A"
          strokeWidth={54}
        />
      )}

      {planShape === 'isla' && (
        <g>
          <line
            x1={PLAN_PAD_MM}
            y1={PLAN_PAD_MM + 1650}
            x2={PLAN_PAD_MM + wallLengthMm}
            y2={PLAN_PAD_MM + 1650}
            stroke="#0E7490"
            strokeWidth={14}
            strokeDasharray="60 45"
          />
          <text
            x={PLAN_PAD_MM + 55}
            y={PLAN_PAD_MM + 1580}
            fill="#0E7490"
            fontSize={70}
            fontWeight="bold"
            fontFamily="Arial, sans-serif"
          >
            Línea de isla (paso libre ~1050 mm)
          </text>
        </g>
      )}

      <text
        x={PLAN_PAD_MM + wallLengthMm / 2}
        y={PLAN_PAD_MM - 82}
        textAnchor="middle"
        fill="#334155"
        fontSize={76}
        fontWeight="bold"
        fontFamily="Arial, sans-serif"
      >
        Pared principal: {wallLengthMm} mm
      </text>

      {/* Continuous 40 mm countertop silhouette */}
      {showCountertop &&
        layers.bajos &&
        planCountertopRuns.map((run, idx) => (
          <rect
            key={`ct-plan-${idx}`}
            x={run.x - 14}
            y={run.y - 14}
            width={run.w + 28}
            height={run.h + 28}
            fill="#CBD5E1"
            stroke="#475569"
            strokeWidth={10}
            rx={10}
            opacity={0.55}
          />
        ))}

      {/* Unified floor plan modules controlled by independent layer toggles */}
      {placedItems
        .filter((item) => isItemVisibleInLayers(item.categoria, layers))
        .map((item) => {
          const isUpper = isUpperCabinet(item.categoria);
          const colors = getCategoryColors(item.categoria);
          const fp = getPlanFootprint(item);
          const isSel = selectedId === item.instanceId;
          const isDragging =
            dragState?.view === 'plan' &&
            dragState.kind === 'module' &&
            dragState.id === item.instanceId;
          const blocked = isDragging && dragState?.isBlocked;
          const num = itemNumbers.get(item.instanceId);

          return (
            <g
              key={`plan-u-${item.instanceId}`}
              onPointerDown={(e) =>
                handlePlanPointerDown(
                  e,
                  'module',
                  item.instanceId,
                  item.planX,
                  item.planY,
                  true
                )
              }
              className="cursor-grab active:cursor-grabbing"
            >
              <rect
                x={item.planX}
                y={item.planY}
                width={fp.w}
                height={fp.h}
                fill={blocked ? '#FEE2E2' : colors.fill}
                stroke={blocked ? '#DC2626' : isSel ? '#3F4D36' : colors.stroke}
                strokeWidth={isSel ? 28 : 14}
                strokeDasharray={isUpper ? '34 18' : undefined}
                opacity={isUpper ? 0.8 : 1}
                rx={10}
              />
              {!isUpper && (
                <line
                  x1={item.planX + 24}
                  y1={item.planY + fp.h - 26}
                  x2={item.planX + fp.w - 24}
                  y2={item.planY + fp.h - 26}
                  stroke={colors.stroke}
                  strokeWidth={16}
                  opacity={0.55}
                />
              )}
              <text
                x={item.planX + fp.w / 2}
                y={item.planY + fp.h / 2 - 12}
                textAnchor="middle"
                fill={blocked ? '#991B1B' : colors.text}
                fontSize={Math.min(78, Math.max(48, fp.w / 5.5))}
                fontWeight="bold"
                fontFamily="monospace"
              >
                {item.codigo}
              </text>
              <text
                x={item.planX + fp.w / 2}
                y={item.planY + fp.h / 2 + 60}
                textAnchor="middle"
                fill={blocked ? '#991B1B' : colors.text}
                fontSize={Math.min(60, Math.max(40, fp.w / 7.5))}
                fontFamily="Arial, sans-serif"
                opacity={0.85}
              >
                {fp.w}×{fp.h}
              </text>
              {num !== undefined && fp.w >= 130 && (
                <g className="pointer-events-none">
                  <circle
                    cx={item.planX + 54}
                    cy={item.planY + 54}
                    r={38}
                    fill="#FFFFFF"
                    stroke={isSel ? '#3F4D36' : colors.stroke}
                    strokeWidth={8}
                    opacity={0.96}
                  />
                  <text
                    x={item.planX + 54}
                    y={item.planY + 70}
                    textAnchor="middle"
                    fill="#1A1A18"
                    fontSize={46}
                    fontWeight="bold"
                    fontFamily="Arial, sans-serif"
                  >
                    {num}
                  </text>
                </g>
              )}
            </g>
          );
        })}

      {/* Fixtures in plan */}
      {fixtures
        .filter((f) => f.enabled)
        .map((f) => {
          const fridge = isFridgeFixture(f.type);
          if (!fridge && !layers.bajos) return null;
          if (fridge && !layers.columnas) return null;
          const isSel = selectedFixtureId === f.id;
          return (
            <g
              key={`fx-plan-u-${f.id}`}
              onPointerDown={(e) =>
                handlePlanPointerDown(e, 'fixture', f.id, f.planX, f.planY, true)
              }
              className="cursor-grab active:cursor-grabbing"
            >
              <rect
                x={f.planX}
                y={f.planY}
                width={f.widthMm}
                height={f.depthMm}
                fill={fridge ? '#E2E8F0' : '#FFFFFF'}
                stroke={isSel ? '#0E7490' : '#0F172A'}
                strokeWidth={isSel ? 26 : 14}
                rx={10}
              />
              {f.type === 'cooktop' && (
                <>
                  <circle
                    cx={f.planX + f.widthMm * 0.3}
                    cy={f.planY + f.depthMm * 0.3}
                    r={Math.min(f.widthMm, f.depthMm) * 0.13}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth={11}
                  />
                  <circle
                    cx={f.planX + f.widthMm * 0.7}
                    cy={f.planY + f.depthMm * 0.3}
                    r={Math.min(f.widthMm, f.depthMm) * 0.1}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth={11}
                  />
                  <circle
                    cx={f.planX + f.widthMm * 0.3}
                    cy={f.planY + f.depthMm * 0.7}
                    r={Math.min(f.widthMm, f.depthMm) * 0.11}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth={11}
                  />
                  <circle
                    cx={f.planX + f.widthMm * 0.7}
                    cy={f.planY + f.depthMm * 0.7}
                    r={Math.min(f.widthMm, f.depthMm) * 0.14}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth={11}
                  />
                </>
              )}
              {f.type === 'sink' && (
                <>
                  <rect
                    x={f.planX + 45}
                    y={f.planY + 55}
                    width={Math.max(40, f.widthMm - 90)}
                    height={Math.max(40, f.depthMm - 110)}
                    fill="#F1F5F9"
                    stroke="#0F172A"
                    strokeWidth={11}
                    rx={18}
                  />
                  <circle
                    cx={f.planX + f.widthMm / 2}
                    cy={f.planY + f.depthMm / 2}
                    r={22}
                    fill="#0F172A"
                  />
                </>
              )}
              {fridge && (
                <text
                  x={f.planX + f.widthMm / 2}
                  y={f.planY + f.depthMm / 2 + 20}
                  textAnchor="middle"
                  fill="#0F172A"
                  fontSize={62}
                  fontWeight="bold"
                  fontFamily="Arial, sans-serif"
                >
                  REF {f.type === 'fridge_2' ? '2P' : '1P'}
                </text>
              )}
            </g>
          );
        })}
    </svg>
  );

  const shapeOptions: Array<{ id: PlanShape; label: string }> = [
    { id: 'recta', label: 'Recta' },
    { id: 'l_izq', label: 'L Izquierda' },
    { id: 'l_der', label: 'L Derecha' },
    { id: 'u', label: 'U' },
    { id: 'isla', label: 'Isla' },
  ];

  const totalLinearMm = placedItems.reduce((sum, i) => sum + i.widthMm, 0);

  return (
    <section
      aria-label="Visualizador de cocina"
      className={`relative space-y-3.5 bg-white dark:bg-zinc-900 ${
        standalone
          ? 'min-h-screen p-4 sm:p-6'
          : 'rounded-2xl border border-[#E6E3DC] p-4 shadow-2xs dark:border-zinc-700'
      }`}
    >
      {/* Floating non-invasive toast (fixed corner — ZERO layout shift) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-[170] flex max-w-sm items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-xl transition-all ${
            toast.tone === 'warning'
              ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100'
              : toast.tone === 'success'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-100'
                : 'border-cyan-300 bg-cyan-50 text-cyan-950 dark:border-cyan-700 dark:bg-cyan-950 dark:text-cyan-100'
          }`}
        >
          {toast.tone === 'success' ? (
            <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
          )}
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Cerrar aviso"
            className="ml-1 rounded p-0.5 opacity-60 hover:opacity-100 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Header & Top Toolbar */}
      <div className="flex flex-col gap-3 border-b border-[#ECEAE3] pb-3 xl:flex-row xl:items-center xl:justify-between dark:border-zinc-800">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="mr-1 inline-flex items-center gap-1 rounded-lg border border-[#DCD8CF] bg-[#F7F6F3] px-2.5 py-1 text-xs font-semibold text-[#1A1A18] hover:bg-[#ECE9E1] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>{standalone ? 'Volver' : 'Cerrar'}</span>
              </button>
            )}
            <LayoutGrid className="h-4 w-4 text-[#3F4D36] dark:text-[#9AB089]" />
            <h2 className="font-display text-sm font-bold text-[#1A1A18] dark:text-zinc-100">
              Visualizador de cocina
            </h2>
            <span className="rounded bg-[#F2F4EF] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#3F4D36] dark:bg-[#232B1E] dark:text-[#9AB089]">
              Beta
            </span>
          </div>
          <p className="text-[11.5px] text-slate-500 dark:text-zinc-400">
            {placedItems.length} unidad(es) ·{' '}
            <span className="caudal-kpi-num font-semibold text-slate-700 dark:text-zinc-200">
              {(totalLinearMm / 1000).toFixed(2)} m
            </span>{' '}
            lineales · Pared 3000 mm alto · Guía aéreos 1500 mm.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#F8FAFC] px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-800">
            <Ruler className="h-3.5 w-3.5 text-slate-500" />
            <span className="font-semibold text-slate-600 dark:text-zinc-300">
              Pared (mm)
            </span>
            <input
              type="number"
              min="1200"
              max="12000"
              step="100"
              value={wallLengthInput}
              onChange={(e) => setWallLengthInput(e.target.value)}
              className="caudal-kpi-num w-18 rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-right text-xs font-bold text-slate-900 focus:border-cyan-700 focus:outline-none dark:border-zinc-600 dark:bg-zinc-950 dark:text-white"
            />
          </label>

          {(planShape === 'l_izq' || planShape === 'l_der' || planShape === 'u') && (
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#F8FAFC] px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-800">
              <span className="font-semibold text-slate-600 dark:text-zinc-300">
                Retorno (mm)
              </span>
              <input
                type="number"
                min="1200"
                max="8000"
                step="100"
                value={wingLengthInput}
                onChange={(e) => setWingLengthInput(e.target.value)}
                className="caudal-kpi-num w-16 rounded border border-[#CBD5E1] bg-white px-1.5 py-0.5 text-right text-xs font-bold text-slate-900 focus:border-cyan-700 focus:outline-none dark:border-zinc-600 dark:bg-zinc-950 dark:text-white"
              />
            </label>
          )}

          {/* Elements popover toggle */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setIsFixturesOpen((v) => !v);
                setIsExportOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                isFixturesOpen || fixtures.some((f) => f.enabled)
                  ? 'border-slate-700 bg-slate-900 text-white dark:border-slate-300 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-[#DCDAD3] bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Elementos ({fixtures.filter((f) => f.enabled).length})</span>
            </button>

            {isFixturesOpen && (
              <div className="absolute right-0 top-10 z-50 w-72 space-y-2.5 rounded-xl border border-[#DCDAD3] bg-white p-3.5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    Elementos configurables
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsFixturesOpen(false)}
                    className="rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAddFixture('cooktop')}
                    className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Flame className="h-3.5 w-3.5 text-orange-600" />
                      <span>Parrilla / plantilla</span>
                    </span>
                    <Plus className="h-3.5 w-3.5 text-slate-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddFixture('sink')}
                    className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Waves className="h-3.5 w-3.5 text-cyan-700" />
                      <span>Fregadero / tarja</span>
                    </span>
                    <Plus className="h-3.5 w-3.5 text-slate-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddFixture('fridge_1')}
                    className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Refrigerator className="h-3.5 w-3.5 text-slate-700 dark:text-zinc-300" />
                      <span>Refrigeradora 1 puerta</span>
                    </span>
                    <Plus className="h-3.5 w-3.5 text-slate-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddFixture('fridge_2')}
                    className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Refrigerator className="h-3.5 w-3.5 text-slate-700 dark:text-zinc-300" />
                      <span>Refrigeradora 2 puertas</span>
                    </span>
                    <Plus className="h-3.5 w-3.5 text-slate-500" />
                  </button>
                </div>

                {fixtures.length > 0 && (
                  <div className="max-h-44 space-y-1.5 overflow-y-auto border-t border-[#ECEAE3] pt-2 dark:border-zinc-800">
                    {fixtures.map((f) => (
                      <div
                        key={f.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] px-2 py-1 text-[11px] dark:border-zinc-700"
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={f.enabled}
                            onChange={(e) =>
                              setFixtures((prev) =>
                                prev.map((it) =>
                                  it.id === f.id
                                    ? { ...it, enabled: e.target.checked }
                                    : it
                                )
                              )
                            }
                            className="h-3.5 w-3.5 rounded accent-cyan-700"
                          />
                          <span className="truncate font-semibold text-slate-800 dark:text-zinc-200">
                            {f.label}
                          </span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setFixtures((prev) => prev.filter((it) => it.id !== f.id))
                          }
                          aria-label={`Eliminar ${f.label}`}
                          className="rounded p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={placedItems.length === 0}
            onClick={() => handleAutoPack()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1.5 text-xs font-semibold text-cyan-900 hover:bg-cyan-100 disabled:opacity-40 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200 cursor-pointer"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>Acomodar</span>
          </button>

          {/* Export Views popover */}
          <div className="relative">
            <button
              type="button"
              disabled={placedItems.length === 0}
              onClick={() => {
                setIsExportOpen((v) => !v);
                setIsFixturesOpen(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-40 dark:bg-cyan-500 dark:text-zinc-950 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Exportar vistas</span>
            </button>

            {isExportOpen && (
              <div className="absolute right-0 top-10 z-50 w-72 space-y-2.5 rounded-xl border border-[#DCDAD3] bg-white p-3.5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                    Exportar vistas técnicas
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsExportOpen(false)}
                    className="rounded p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setExportStyle('visual')}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                      exportStyle === 'visual'
                        ? 'border-cyan-700 bg-cyan-50 text-cyan-950 dark:border-cyan-400 dark:bg-cyan-950/60 dark:text-cyan-100'
                        : 'border-[#DCDAD3] bg-white text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    Visual actual
                  </button>
                  <button
                    type="button"
                    onClick={() => setExportStyle('sketch')}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                      exportStyle === 'sketch'
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                        : 'border-[#DCDAD3] bg-white text-slate-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    Bosquejo (CAD)
                  </button>
                </div>

                <div className="space-y-1.5 border-t border-[#ECEAE3] pt-2 dark:border-zinc-800">
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => void handleExport('package_png')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1A1A1A] px-2.5 py-1.5 text-[11.5px] font-semibold text-white hover:bg-cyan-800 disabled:opacity-50 dark:bg-cyan-500 dark:text-zinc-950 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Paquete completo (PNG)</span>
                  </button>
                  <button
                    type="button"
                    disabled={isExporting}
                    onClick={() => void handleExport('copy_png')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1.5 text-[11.5px] font-semibold text-cyan-900 hover:bg-cyan-100 disabled:opacity-50 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200 cursor-pointer"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copiar imagen al portapapeles</span>
                  </button>
                  <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => void handleExport('elev_png')}
                      className="rounded-lg border border-[#DCDAD3] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Alzado PNG
                    </button>
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => void handleExport('elev_svg')}
                      className="rounded-lg border border-[#DCDAD3] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Alzado SVG
                    </button>
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => void handleExport('plan_png')}
                      className="rounded-lg border border-[#DCDAD3] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Planta PNG
                    </button>
                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => void handleExport('plan_svg')}
                      className="rounded-lg border border-[#DCDAD3] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:text-zinc-200 cursor-pointer"
                    >
                      Planta SVG
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Shape selector + Countertop 40mm toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
            Forma en planta:
          </span>
          {shapeOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setPlanShape(opt.id);
                handleAutoPack(opt.id);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                planShape === opt.id
                  ? 'border-cyan-700 bg-cyan-800 text-white dark:border-cyan-400 dark:bg-cyan-500 dark:text-zinc-950'
                  : 'border-[#DCDAD3] bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Independent layer toggles: Bajos, Aéreos, Columnas, Encimera 40 mm */}
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-slate-700 dark:text-zinc-200">
            <input
              type="checkbox"
              checked={layers.bajos}
              onChange={(e) =>
                setLayers((prev) => ({ ...prev, bajos: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded accent-[#3F4D36]"
            />
            <span>Bajos</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-slate-700 dark:text-zinc-200">
            <input
              type="checkbox"
              checked={layers.aereos}
              onChange={(e) =>
                setLayers((prev) => ({ ...prev, aereos: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded accent-[#3F4D36]"
            />
            <span>Aéreos</span>
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-slate-700 dark:text-zinc-200">
            <input
              type="checkbox"
              checked={layers.columnas}
              onChange={(e) =>
                setLayers((prev) => ({ ...prev, columnas: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded accent-[#3F4D36]"
            />
            <span>Columnas</span>
          </label>
          <span className="h-4 w-px bg-[#DCD8CF] dark:bg-zinc-700" aria-hidden="true" />
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-slate-700 dark:text-zinc-200">
            <input
              type="checkbox"
              checked={showCountertop}
              onChange={(e) => setShowCountertop(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[#3F4D36]"
            />
            <span>Encimera 40 mm</span>
          </label>
        </div>
      </div>

      {/* Selected module / fixture compact bar */}
      {selectedItem && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 dark:border-zinc-700 dark:bg-zinc-800/60">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-bold text-slate-950 dark:text-white">
              {selectedItem.codigo}
            </span>
            <span
              className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${getCategoryColors(selectedItem.categoria).badge}`}
            >
              {selectedItem.categoria}
            </span>
            <span className="caudal-kpi-num text-[11px] text-slate-600 dark:text-zinc-300">
              A:{selectedItem.widthMm} · H:{selectedItem.heightMm} · D:{selectedItem.depthMm} mm · {selectedItem.rotation}°
              {selectedItem.flipped ? ' · Invertido' : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {availableElevations.filter((w) => w !== 'trasera').length > 1 && (
              <select
                value={selectedItem.wallSegment}
                onChange={(e) =>
                  handleAssignWallSegment(
                    e.target.value as 'frontal' | 'lat_izq' | 'lat_der' | 'isla'
                  )
                }
                aria-label="Tramo de pared"
                className="rounded-lg border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {availableElevations
                  .filter((w) => w !== 'trasera')
                  .map((w) => (
                    <option key={w} value={w}>
                      {getElevationWallLabel(w)}
                    </option>
                  ))}
              </select>
            )}
            <button
              type="button"
              onClick={handleRotateSelected}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 cursor-pointer"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Rotar 90°</span>
            </button>
            <button
              type="button"
              onClick={handleFlipSelected}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 cursor-pointer"
            >
              <FlipHorizontal2 className="h-3.5 w-3.5" />
              <span>Invertir</span>
            </button>
          </div>
        </div>
      )}

      {selectedFixture && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-800/70">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-900 dark:text-white">
              {selectedFixture.label}
            </span>
            {isFridgeFixture(selectedFixture.type) && (
              <select
                value={selectedFixture.type}
                onChange={(e) => {
                  const nextType = e.target.value as FixtureType;
                  setFixtures((prev) =>
                    prev.map((it) =>
                      it.id === selectedFixture.id
                        ? {
                            ...it,
                            type: nextType,
                            label:
                              nextType === 'fridge_2'
                                ? 'Refrigeradora 2 puertas'
                                : 'Refrigeradora 1 puerta',
                            widthMm: nextType === 'fridge_2' ? 900 : 600,
                          }
                        : it
                    )
                  );
                }}
                className="rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[11px] font-semibold dark:border-zinc-600 dark:bg-zinc-900"
              >
                <option value="fridge_1">1 puerta</option>
                <option value="fridge_2">2 puertas</option>
              </select>
            )}
            <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
              <span>Ancho mm:</span>
              <input
                type="number"
                min="300"
                max="1500"
                step="50"
                value={selectedFixture.widthMm}
                onChange={(e) => {
                  const v = Math.max(300, Math.min(1500, Number(e.target.value) || 600));
                  setFixtures((prev) =>
                    prev.map((it) =>
                      it.id === selectedFixture.id ? { ...it, widthMm: v } : it
                    )
                  );
                }}
                className="caudal-kpi-num w-14 rounded border border-[#CBD5E1] bg-white px-1 py-0.5 text-right font-bold dark:border-zinc-600 dark:bg-zinc-950"
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => {
              setFixtures((prev) => prev.filter((it) => it.id !== selectedFixture.id));
              setSelectedFixtureId(null);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            <span>Quitar</span>
          </button>
        </div>
      )}

      {placedItems.length === 0 && fixtures.filter((f) => f.enabled).length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#F8FAFC] px-4 py-10 text-center text-xs text-slate-500 dark:border-zinc-700 dark:bg-zinc-950/40 dark:text-zinc-400">
          Marca al menos un módulo con cantidad mayor a 0 (o agrega un elemento adicional) para visualizarlo en Alzado y Plantas.
        </div>
      ) : (
        <div className="space-y-4">
          {/* 1. ALZADO con selector de paredes */}
          <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 dark:border-zinc-700 dark:bg-zinc-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-slate-900 dark:text-zinc-100 mr-1">
                  Alzado:
                </span>
                {availableElevations.map((wall) => (
                  <button
                    key={wall}
                    type="button"
                    onClick={() => setActiveWall(wall)}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                      activeWall === wall
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                        : 'border-[#DCDAD3] bg-white text-slate-600 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                    }`}
                  >
                    {getElevationWallLabel(wall)}
                  </button>
                ))}
              </div>
              <span className="inline-flex items-center gap-1 text-[10.5px] text-slate-500 dark:text-zinc-400">
                <Move className="h-3 w-3" />
                <span>Pared 3000 mm · Guía aéreos 1500 mm</span>
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#E5E7EB] bg-white p-2 dark:border-zinc-800 dark:bg-zinc-900">
              <svg
                ref={elevSvgRef}
                viewBox={`0 0 ${elevViewW} ${elevViewH}`}
                className="h-auto w-full min-w-[460px] select-none touch-none"
                onPointerMove={handleElevPointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerDown={() => {
                  setSelectedId(null);
                  setSelectedFixtureId(null);
                }}
              >
                <rect
                  x={elevOriginX}
                  y={180}
                  width={activeElevLen}
                  height={WALL_HEIGHT_MM}
                  fill="#F8FAFC"
                  stroke="#94A3B8"
                  strokeWidth={18}
                />
                {/* Smart bottom dimension bar (real module widths & free spaces) */}
                <line
                  x1={elevOriginX}
                  y1={elevFloorY + 125}
                  x2={elevOriginX + activeElevLen}
                  y2={elevFloorY + 125}
                  stroke="#475569"
                  strokeWidth={8}
                />
                {smartElevDims.segments.map((seg, idx) => {
                  const sx = elevOriginX + seg.startMm;
                  const ex = elevOriginX + seg.endMm;
                  const mid = (sx + ex) / 2;
                  const isGap = seg.kind === 'gap';
                  return (
                    <g key={`dim-seg-${idx}-${seg.startMm}`}>
                      <line
                        x1={sx}
                        y1={elevFloorY + 18}
                        x2={sx}
                        y2={elevFloorY + 150}
                        stroke={isGap ? '#94A3B8' : '#334155'}
                        strokeWidth={6}
                        strokeDasharray={isGap ? '16 14' : undefined}
                      />
                      <line
                        x1={sx}
                        y1={elevFloorY + 125}
                        x2={ex}
                        y2={elevFloorY + 125}
                        stroke={isGap ? '#94A3B8' : '#0F172A'}
                        strokeWidth={isGap ? 6 : 10}
                        strokeDasharray={isGap ? '20 14' : undefined}
                      />
                      <text
                        x={mid}
                        y={elevFloorY + 98}
                        textAnchor="middle"
                        fill={isGap ? '#64748B' : '#0F172A'}
                        fontSize={seg.lengthMm < 220 ? 48 : 62}
                        fontWeight={isGap ? 'normal' : 'bold'}
                        fontFamily="Arial, sans-serif"
                      >
                        {seg.label}
                      </text>
                    </g>
                  );
                })}
                <line
                  x1={elevOriginX + activeElevLen}
                  y1={elevFloorY + 18}
                  x2={elevOriginX + activeElevLen}
                  y2={elevFloorY + 150}
                  stroke="#334155"
                  strokeWidth={6}
                />
                <text
                  x={elevOriginX + activeElevLen / 2}
                  y={elevFloorY + 245}
                  textAnchor="middle"
                  fill="#334155"
                  fontSize={62}
                  fontWeight="bold"
                  fontFamily="Arial, sans-serif"
                >
                  Total tramo: {smartElevDims.totalMm} mm · Ocupado: {smartElevDims.occupiedMm} mm · Libre: {smartElevDims.freeMm} mm
                </text>

                {/* 1500 mm guide line */}
                <line
                  x1={elevOriginX - 40}
                  y1={elevFloorY - UPPER_GUIDE_Y_MM}
                  x2={elevOriginX + activeElevLen + 40}
                  y2={elevFloorY - UPPER_GUIDE_Y_MM}
                  stroke="#4F46E5"
                  strokeWidth={12}
                  strokeDasharray="60 40"
                />
                <text
                  x={elevOriginX - 60}
                  y={elevFloorY - UPPER_GUIDE_Y_MM + 24}
                  textAnchor="end"
                  fill="#4338CA"
                  fontSize={76}
                  fontWeight="bold"
                  fontFamily="Arial, sans-serif"
                >
                  1500
                </text>
                <text
                  x={elevOriginX - 60}
                  y={180 + 28}
                  textAnchor="end"
                  fill="#475569"
                  fontSize={76}
                  fontWeight="bold"
                  fontFamily="Arial, sans-serif"
                >
                  3000
                </text>
                <line
                  x1={elevOriginX - 60}
                  y1={elevFloorY}
                  x2={elevOriginX + activeElevLen + 60}
                  y2={elevFloorY}
                  stroke="#0F172A"
                  strokeWidth={24}
                />
                <text
                  x={elevOriginX - 60}
                  y={elevFloorY + 24}
                  textAnchor="end"
                  fill="#0F172A"
                  fontSize={76}
                  fontWeight="bold"
                  fontFamily="Arial, sans-serif"
                >
                  0
                </text>

                {/* Continuous 40 mm countertop */}
                {elevCountertopRuns.map((run, idx) => {
                  const cy = elevFloorY - run.topY - COUNTERTOP_THICKNESS_MM;
                  return (
                    <g key={`ct-el-${idx}`}>
                      <rect
                        x={elevOriginX + run.x}
                        y={cy}
                        width={run.w}
                        height={COUNTERTOP_THICKNESS_MM}
                        fill="#94A3B8"
                        stroke="#334155"
                        strokeWidth={10}
                      />
                      <text
                        x={elevOriginX + run.x + run.w + 18}
                        y={cy + 30}
                        fill="#334155"
                        fontSize={44}
                        fontWeight="bold"
                        fontFamily="Arial, sans-serif"
                      >
                        40mm
                      </text>
                    </g>
                  );
                })}

                {/* Modules in elevation with door/drawer icon fronts */}
                {visibleElevItems.map((item) => {
                  const colors = getCategoryColors(item.categoria);
                  const isSel = selectedId === item.instanceId;
                  const isDragging =
                    dragState?.view === 'elev' &&
                    dragState.kind === 'module' &&
                    dragState.id === item.instanceId;
                  const blocked = isDragging && dragState?.isBlocked;
                  const rx = elevOriginX + item.renderElevX;
                  const ry = elevFloorY - item.elevY - item.heightMm;

                  const isFiller = item.iconoModulo === 'filler';
                  const visualW = isFiller
                    ? Math.max(item.widthMm, 60)
                    : item.widthMm;
                  const visualX = isFiller
                    ? rx - (visualW - item.widthMm) / 2
                    : rx;
                  const isNarrow = visualW < 150;

                  return (
                    <g
                      key={`elev-${item.instanceId}`}
                      onPointerDown={(e) =>
                        handleElevPointerDown(
                          e,
                          'module',
                          item.instanceId,
                          item.elevX,
                          item.elevY
                        )
                      }
                      className={
                        activeWall === 'trasera'
                          ? 'cursor-default'
                          : 'cursor-grab active:cursor-grabbing'
                      }
                    >
                      <rect
                        x={visualX}
                        y={ry}
                        width={visualW}
                        height={item.heightMm}
                        fill={blocked ? '#FEE2E2' : isFiller ? '#F1F5F9' : colors.fill}
                        stroke={blocked ? '#DC2626' : isSel ? '#0E7490' : colors.stroke}
                        strokeWidth={isSel ? 28 : isFiller ? 12 : 14}
                        rx={isFiller ? 4 : 10}
                      />
                      <ModuloElevationFrontLines
                        id={item.iconoModulo}
                        x={visualX}
                        y={ry}
                        w={visualW}
                        h={item.heightMm}
                        stroke={blocked ? '#DC2626' : colors.stroke}
                        flipped={item.renderFlipped}
                      />
                      {isNarrow ? (
                        <text
                          x={visualX + visualW / 2}
                          y={ry + item.heightMm / 2}
                          textAnchor="middle"
                          dominantBaseline="central"
                          transform={`rotate(-90 ${visualX + visualW / 2} ${ry + item.heightMm / 2})`}
                          fill={blocked ? '#991B1B' : colors.text}
                          fontSize={Math.min(58, Math.max(36, visualW * 0.6))}
                          fontWeight="bold"
                          fontFamily="monospace"
                        >
                          {item.codigo} · {item.widthMm}
                        </text>
                      ) : (
                        <>
                          <text
                            x={rx + item.widthMm / 2}
                            y={ry + item.heightMm / 2 - 18}
                            textAnchor="middle"
                            fill={blocked ? '#991B1B' : colors.text}
                            fontSize={Math.min(86, Math.max(54, item.widthMm / 5.5))}
                            fontWeight="bold"
                            fontFamily="monospace"
                          >
                            {item.codigo}
                          </text>
                          <text
                            x={rx + item.widthMm / 2}
                            y={ry + item.heightMm / 2 + 68}
                            textAnchor="middle"
                            fill={blocked ? '#991B1B' : colors.text}
                            fontSize={Math.min(68, Math.max(46, item.widthMm / 7.5))}
                            fontFamily="Arial, sans-serif"
                            opacity={0.85}
                          >
                            {item.widthMm} mm
                          </text>
                        </>
                      )}
                      {(() => {
                        const num = itemNumbers.get(item.instanceId);
                        if (num === undefined || isNarrow) return null;
                        return (
                          <g className="pointer-events-none">
                            <circle
                              cx={visualX + 58}
                              cy={ry + 58}
                              r={42}
                              fill="#FFFFFF"
                              stroke={isSel ? '#3F4D36' : colors.stroke}
                              strokeWidth={8}
                              opacity={0.96}
                            />
                            <text
                              x={visualX + 58}
                              y={ry + 76}
                              textAnchor="middle"
                              fill="#1A1A18"
                              fontSize={50}
                              fontWeight="bold"
                              fontFamily="Arial, sans-serif"
                            >
                              {num}
                            </text>
                          </g>
                        );
                      })()}
                    </g>
                  );
                })}

                {/* Fixtures in elevation */}
                {fixtures
                  .filter((f) => f.enabled && elevSegmentMatches(f.wallSegment))
                  .map((f) => {
                    const fxPos =
                      activeWall === 'trasera'
                        ? Math.max(0, activeElevLen - f.elevX - f.widthMm)
                        : f.elevX;
                    const fx = elevOriginX + fxPos;
                    const isSel = selectedFixtureId === f.id;
                    return (
                      <g
                        key={`fx-el-${f.id}`}
                        onPointerDown={(e) =>
                          handleElevPointerDown(e, 'fixture', f.id, f.elevX, f.elevY)
                        }
                        className="cursor-grab active:cursor-grabbing"
                      >
                        {isFridgeFixture(f.type) && (
                          <>
                            <rect
                              x={fx}
                              y={elevFloorY - f.heightMm}
                              width={f.widthMm}
                              height={f.heightMm}
                              fill="#E2E8F0"
                              stroke={isSel ? '#0E7490' : '#0F172A'}
                              strokeWidth={isSel ? 26 : 14}
                              rx={10}
                            />
                            {f.type === 'fridge_2' ? (
                              <>
                                <line
                                  x1={fx + f.widthMm / 2}
                                  y1={elevFloorY - f.heightMm + 30}
                                  x2={fx + f.widthMm / 2}
                                  y2={elevFloorY - 30}
                                  stroke="#0F172A"
                                  strokeWidth={10}
                                />
                                <line
                                  x1={fx + f.widthMm / 2 - 34}
                                  y1={elevFloorY - 1220}
                                  x2={fx + f.widthMm / 2 - 34}
                                  y2={elevFloorY - 860}
                                  stroke="#0F172A"
                                  strokeWidth={14}
                                  strokeLinecap="round"
                                />
                                <line
                                  x1={fx + f.widthMm / 2 + 34}
                                  y1={elevFloorY - 1220}
                                  x2={fx + f.widthMm / 2 + 34}
                                  y2={elevFloorY - 860}
                                  stroke="#0F172A"
                                  strokeWidth={14}
                                  strokeLinecap="round"
                                />
                              </>
                            ) : (
                              <line
                                x1={fx + 70}
                                y1={elevFloorY - 1220}
                                x2={fx + 70}
                                y2={elevFloorY - 860}
                                stroke="#0F172A"
                                strokeWidth={14}
                                strokeLinecap="round"
                              />
                            )}
                            <text
                              x={fx + f.widthMm / 2}
                              y={elevFloorY - f.heightMm + 160}
                              textAnchor="middle"
                              fill="#0F172A"
                              fontSize={62}
                              fontWeight="bold"
                              fontFamily="Arial, sans-serif"
                            >
                              REF {f.type === 'fridge_2' ? '2P' : '1P'}
                            </text>
                          </>
                        )}
                        {f.type === 'cooktop' && (
                          <>
                            <rect
                              x={fx}
                              y={elevFloorY - f.elevY - 28}
                              width={f.widthMm}
                              height={28}
                              fill="#1E293B"
                              stroke={isSel ? '#0E7490' : '#0F172A'}
                              strokeWidth={isSel ? 18 : 8}
                              rx={4}
                            />
                            <text
                              x={fx + f.widthMm / 2}
                              y={elevFloorY - f.elevY - 52}
                              textAnchor="middle"
                              fill="#0F172A"
                              fontSize={44}
                              fontWeight="bold"
                              fontFamily="Arial, sans-serif"
                            >
                              PARRILLA
                            </text>
                          </>
                        )}
                        {f.type === 'sink' && (
                          <>
                            <rect
                              x={fx}
                              y={elevFloorY - f.elevY - 22}
                              width={f.widthMm}
                              height={22}
                              fill="#94A3B8"
                              stroke={isSel ? '#0E7490' : '#0F172A'}
                              strokeWidth={isSel ? 18 : 8}
                            />
                            <path
                              d={`M ${fx + f.widthMm / 2} ${elevFloorY - f.elevY - 22} L ${fx + f.widthMm / 2} ${elevFloorY - f.elevY - 200} Q ${fx + f.widthMm / 2} ${elevFloorY - f.elevY - 260} ${fx + f.widthMm / 2 + 55} ${elevFloorY - f.elevY - 260} Q ${fx + f.widthMm / 2 + 95} ${elevFloorY - f.elevY - 260} ${fx + f.widthMm / 2 + 95} ${elevFloorY - f.elevY - 200}`}
                              fill="none"
                              stroke="#0F172A"
                              strokeWidth={14}
                              strokeLinecap="round"
                            />
                            <text
                              x={fx + f.widthMm / 2}
                              y={elevFloorY - f.elevY - 285}
                              textAnchor="middle"
                              fill="#0F172A"
                              fontSize={44}
                              fontWeight="bold"
                              fontFamily="Arial, sans-serif"
                            >
                              TARJA
                            </text>
                          </>
                        )}
                      </g>
                    );
                  })}
              </svg>
            </div>
          </div>

          {/* 2. VISTA UNIFICADA EN PLANTA */}
          <div className="space-y-2 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 dark:border-zinc-700 dark:bg-zinc-950/50">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900 dark:text-zinc-100">
                Planta unificada ({getPlanShapeLabel(planShape)})
              </span>
              <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                Arrastra módulos en planta o alzado: ambas vistas se sincronizan automáticamente.
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#E5E7EB] bg-white p-2 dark:border-zinc-800 dark:bg-zinc-900">
              {renderUnifiedPlanSvg()}
            </div>
          </div>

          {/* 3. RESUMEN NUMERADO INFERIOR */}
          {numberedSummaryItems.length > 0 && (
            <div className="rounded-xl border border-[#E6E3DC] bg-white p-3.5 dark:border-zinc-700 dark:bg-zinc-900">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#1A1A18] dark:text-zinc-100">
                  Módulos colocados ({numberedSummaryItems.length})
                </h3>
                <span className="text-[11.5px] text-[#6B6860] dark:text-zinc-400">
                  Haz clic en una fila para seleccionarla en el plano.
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[#ECE9E1] text-[11px] uppercase tracking-wide text-[#6B6860] dark:border-zinc-800 dark:text-zinc-400">
                      <th className="py-1.5 pr-3 font-semibold">#</th>
                      <th className="py-1.5 pr-3 font-semibold">Código</th>
                      <th className="py-1.5 pr-3 font-semibold">Descripción</th>
                      <th className="py-1.5 pr-3 font-semibold">Categoría</th>
                      <th className="py-1.5 pr-3 font-semibold">Medidas (A×H×D)</th>
                      <th className="py-1.5 font-semibold">Tramo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {numberedSummaryItems.map((item) => {
                      const num = itemNumbers.get(item.instanceId);
                      const isSel = selectedId === item.instanceId;
                      return (
                        <tr
                          key={`sum-${item.instanceId}`}
                          onClick={() => {
                            setSelectedId(item.instanceId);
                            setSelectedFixtureId(null);
                            if (availableElevations.includes(item.wallSegment)) {
                              setActiveWall(item.wallSegment);
                            }
                          }}
                          className={`border-b border-[#F2F0EA] transition-colors last:border-b-0 cursor-pointer dark:border-zinc-800 ${
                            isSel
                              ? 'bg-[#F2F4EF] dark:bg-[#232B1E]'
                              : 'hover:bg-[#F7F6F3] dark:hover:bg-zinc-800/60'
                          }`}
                        >
                          <td className="py-2 pr-3 font-semibold tabular-nums">
                            <span
                              className={`inline-flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-bold ${
                                isSel
                                  ? 'border-[#3F4D36] bg-[#3F4D36] text-white dark:border-[#9AB089] dark:bg-[#9AB089] dark:text-[#182014]'
                                  : 'border-[#DCD8CF] bg-white text-[#1A1A18] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200'
                              }`}
                            >
                              {num}
                            </span>
                          </td>
                          <td className="py-2 pr-3 font-mono font-semibold text-[#1A1A18] dark:text-zinc-100">
                            {item.codigo}
                          </td>
                          <td className="py-2 pr-3 max-w-[260px] truncate text-[#4A4944] dark:text-zinc-300">
                            {item.descripcion}
                          </td>
                          <td className="py-2 pr-3 text-[#6B6860] dark:text-zinc-400">
                            {item.categoria}
                          </td>
                          <td className="py-2 pr-3 tabular-nums text-[#1A1A18] dark:text-zinc-200">
                            {item.widthMm} × {item.heightMm} × {item.depthMm} mm
                          </td>
                          <td className="py-2 text-[#6B6860] dark:text-zinc-400">
                            {getElevationWallLabel(item.wallSegment)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
