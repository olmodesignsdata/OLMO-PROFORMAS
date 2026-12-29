import { getModuloElevationFrontLinesMarkup } from '../components/ModuloIcon';
import { CategoriaModulo, ModuloIconId } from '../types/proforma';

export type PlanShape = 'recta' | 'l_izq' | 'l_der' | 'u' | 'isla';
export type ElevationWall = 'frontal' | 'lat_izq' | 'lat_der' | 'trasera' | 'isla';
export type PlanViewMode = 'bajos' | 'aereos' | 'unificada';
export type ExportStyleMode = 'visual' | 'sketch';
export type FixtureType = 'cooktop' | 'sink' | 'fridge_1' | 'fridge_2';

export interface PlanLayerVisibility {
  bajos: boolean;
  aereos: boolean;
  columnas: boolean;
}

export const DEFAULT_PLAN_LAYERS: PlanLayerVisibility = {
  bajos: true,
  aereos: true,
  columnas: true,
};

export interface ElevationDimensionSegment {
  startMm: number;
  endMm: number;
  lengthMm: number;
  kind: 'module' | 'gap';
  label: string;
}

export interface SmartElevationDimensions {
  segments: ElevationDimensionSegment[];
  occupiedMm: number;
  freeMm: number;
  totalMm: number;
}

export interface PlacedWallItem {
  instanceId: string;
  sourceKey: string;
  codigo: string;
  descripcion: string;
  categoria: CategoriaModulo;
  iconoModulo?: ModuloIconId;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  planX: number;
  planY: number;
  elevX: number;
  elevY: number;
  rotation: 0 | 90 | 180 | 270;
  flipped: boolean;
  wallSegment: 'frontal' | 'lat_izq' | 'lat_der' | 'isla';
}

export interface WallFixtureItem {
  id: string;
  type: FixtureType;
  label: string;
  enabled: boolean;
  widthMm: number;
  heightMm: number;
  depthMm: number;
  planX: number;
  planY: number;
  elevX: number;
  elevY: number;
  wallSegment: 'frontal' | 'lat_izq' | 'lat_der' | 'isla';
}

export interface CountertopRun {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const WALL_HEIGHT_MM = 3000;
export const UPPER_GUIDE_Y_MM = 1500;
export const COUNTERTOP_THICKNESS_MM = 40;
export const PLAN_PAD_MM = 260;

export function getPlanFootprint(item: {
  widthMm: number;
  depthMm: number;
  rotation: number;
}): { w: number; h: number } {
  const rotated = item.rotation === 90 || item.rotation === 270;
  return {
    w: rotated ? item.depthMm : item.widthMm,
    h: rotated ? item.widthMm : item.depthMm,
  };
}

export function isBaseCabinet(cat: CategoriaModulo): boolean {
  return cat === 'Módulos bajos' || cat === 'Accesorios' || cat === 'Otros';
}

export function isColumnCabinet(cat: CategoriaModulo): boolean {
  return cat === 'Columnas';
}

export function isUpperCabinet(cat: CategoriaModulo): boolean {
  return cat === 'Aéreos';
}

export function isFridgeFixture(type: FixtureType): boolean {
  return type === 'fridge_1' || type === 'fridge_2';
}

export function isItemVisibleInLayers(
  categoria: CategoriaModulo,
  layers: PlanLayerVisibility
): boolean {
  if (isColumnCabinet(categoria)) return layers.columnas;
  if (isUpperCabinet(categoria)) return layers.aereos;
  return layers.bajos;
}

function clampCoord(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function computeSyncedElevFromPlan(params: {
  segment: 'frontal' | 'lat_izq' | 'lat_der' | 'isla';
  planX: number;
  planY: number;
  widthMm: number;
  wallLengthMm: number;
  wingLengthMm: number;
}): number {
  const { segment, planX, planY, widthMm, wallLengthMm, wingLengthMm } = params;
  const segLen = getElevationWallLength(segment, wallLengthMm, wingLengthMm);
  const rawElevX =
    segment === 'lat_izq' || segment === 'lat_der'
      ? planY - PLAN_PAD_MM
      : planX - PLAN_PAD_MM;
  return Math.round(clampCoord(rawElevX, 0, Math.max(0, segLen - widthMm)));
}

export function computeSyncedPlanFromElev(params: {
  segment: 'frontal' | 'lat_izq' | 'lat_der' | 'isla';
  elevX: number;
  currentPlanX: number;
  currentPlanY: number;
  fpW: number;
  fpH: number;
  planShape: PlanShape;
  wallLengthMm: number;
  wingLengthMm: number;
}): { planX: number; planY: number } {
  const {
    segment,
    elevX,
    currentPlanX,
    currentPlanY,
    fpW,
    fpH,
    planShape,
    wallLengthMm,
    wingLengthMm,
  } = params;
  const bounds = getPlanCanvasBounds(planShape, wallLengthMm, wingLengthMm);
  if (segment === 'lat_izq' || segment === 'lat_der') {
    const planY = Math.round(
      clampCoord(
        PLAN_PAD_MM + elevX,
        PLAN_PAD_MM,
        Math.max(PLAN_PAD_MM, bounds.height - PLAN_PAD_MM - fpH)
      )
    );
    const planX =
      segment === 'lat_izq'
        ? PLAN_PAD_MM
        : Math.max(PLAN_PAD_MM, PLAN_PAD_MM + wallLengthMm - fpW);
    return { planX: currentPlanX > PLAN_PAD_MM && segment === 'lat_izq' ? currentPlanX : planX, planY };
  }
  const planX = Math.round(
    clampCoord(
      PLAN_PAD_MM + elevX,
      PLAN_PAD_MM,
      Math.max(PLAN_PAD_MM, bounds.width - PLAN_PAD_MM - fpW)
    )
  );
  const planY =
    segment === 'isla'
      ? currentPlanY >= PLAN_PAD_MM + 1200
        ? currentPlanY
        : PLAN_PAD_MM + 1650
      : Math.min(currentPlanY, Math.max(PLAN_PAD_MM, bounds.height - PLAN_PAD_MM - fpH));
  return { planX, planY };
}

export function assignDisplayNumbers(
  items: PlacedWallItem[]
): Map<string, number> {
  const segRank: Record<PlacedWallItem['wallSegment'], number> = {
    frontal: 0,
    lat_izq: 1,
    lat_der: 2,
    isla: 3,
  };
  const catRank = (c: CategoriaModulo) =>
    c === 'Columnas' ? 0 : c === 'Módulos bajos' ? 1 : c === 'Aéreos' ? 2 : 3;

  const sorted = items.slice().sort((a, b) => {
    const sr = segRank[a.wallSegment] - segRank[b.wallSegment];
    if (sr !== 0) return sr;
    const xr = a.elevX - b.elevX;
    if (xr !== 0) return xr;
    const cr = catRank(a.categoria) - catRank(b.categoria);
    if (cr !== 0) return cr;
    return a.codigo.localeCompare(b.codigo, 'es', { numeric: true });
  });

  const map = new Map<string, number>();
  sorted.forEach((item, idx) => {
    map.set(item.instanceId, idx + 1);
  });
  return map;
}

export function computeSmartElevationDimensions(
  items: Array<{ elevX: number; widthMm: number; categoria: CategoriaModulo }>,
  wallLengthMm: number
): SmartElevationDimensions {
  const totalMm = Math.max(0, Math.round(wallLengthMm));
  if (totalMm === 0) {
    return { segments: [], occupiedMm: 0, freeMm: 0, totalMm: 0 };
  }

  // Prefer floor-standing units (bases & columns) as primary width ticks;
  // include upper-only spans so floating uppers also generate real dimensions.
  const floorIntervals = items
    .filter((i) => !isUpperCabinet(i.categoria))
    .map((i) => ({
      start: Math.max(0, Math.min(totalMm, Math.round(i.elevX))),
      end: Math.max(0, Math.min(totalMm, Math.round(i.elevX + i.widthMm))),
    }))
    .filter((iv) => iv.end > iv.start);

  const upperIntervals = items
    .filter((i) => isUpperCabinet(i.categoria))
    .map((i) => ({
      start: Math.max(0, Math.min(totalMm, Math.round(i.elevX))),
      end: Math.max(0, Math.min(totalMm, Math.round(i.elevX + i.widthMm))),
    }))
    .filter((iv) => iv.end > iv.start);

  const activeIntervals =
    floorIntervals.length > 0 ? floorIntervals : upperIntervals;
  const allCoverage = [...floorIntervals, ...upperIntervals];

  const boundarySet = new Set<number>([0, totalMm]);
  activeIntervals.forEach((iv) => {
    boundarySet.add(iv.start);
    boundarySet.add(iv.end);
  });
  // Also add upper edges that fall inside uncovered gaps
  upperIntervals.forEach((iv) => {
    const mid = (iv.start + iv.end) / 2;
    const coveredByFloor = floorIntervals.some(
      (f) => f.start <= mid && f.end >= mid
    );
    if (!coveredByFloor) {
      boundarySet.add(iv.start);
      boundarySet.add(iv.end);
    }
  });

  const boundaries = Array.from(boundarySet).sort((a, b) => a - b);
  const segments: ElevationDimensionSegment[] = [];
  let occupiedMm = 0;

  for (let i = 0; i < boundaries.length - 1; i++) {
    const startMm = boundaries[i];
    const endMm = boundaries[i + 1];
    const lengthMm = endMm - startMm;
    if (lengthMm <= 0) continue;
    const mid = startMm + lengthMm / 2;
    const isCovered = allCoverage.some(
      (iv) => iv.start <= mid && iv.end >= mid
    );
    if (isCovered) occupiedMm += lengthMm;
    segments.push({
      startMm,
      endMm,
      lengthMm,
      kind: isCovered ? 'module' : 'gap',
      label: `${lengthMm}`,
    });
  }

  const freeMm = Math.max(0, totalMm - occupiedMm);
  return { segments, occupiedMm, freeMm, totalMm };
}

export function getPlanCanvasBounds(
  shape: PlanShape,
  wallLengthMm: number,
  wingLengthMm: number
): { width: number; height: number } {
  const w = wallLengthMm + PLAN_PAD_MM * 2;
  if (shape === 'recta') return { width: w, height: 1450 + PLAN_PAD_MM * 2 };
  if (shape === 'isla') return { width: w, height: 2500 + PLAN_PAD_MM * 2 };
  return { width: w, height: Math.max(wingLengthMm, 1800) + PLAN_PAD_MM * 2 };
}

export function getElevationWallLength(
  wall: ElevationWall,
  wallLengthMm: number,
  wingLengthMm: number
): number {
  if (wall === 'lat_izq' || wall === 'lat_der') return wingLengthMm;
  return wallLengthMm;
}

export function getElevationWallLabel(wall: ElevationWall): string {
  switch (wall) {
    case 'frontal':
      return 'Frontal';
    case 'lat_izq':
      return 'Lateral Izquierda';
    case 'lat_der':
      return 'Lateral Derecha';
    case 'trasera':
      return 'Trasera / Fondo';
    case 'isla':
      return 'Isla';
  }
}

export function getPlanShapeLabel(shape: PlanShape): string {
  switch (shape) {
    case 'recta':
      return 'Recta';
    case 'l_izq':
      return 'L Izquierda';
    case 'l_der':
      return 'L Derecha';
    case 'u':
      return 'U';
    case 'isla':
      return 'Isla';
  }
}

/**
 * Merges adjacent base modules into continuous 40 mm countertop slabs for elevation view.
 */
export function computeElevationCountertopRuns(
  items: PlacedWallItem[],
  gapToleranceMm = 20
): Array<{ x: number; w: number; topY: number }> {
  const bases = items
    .filter((i) => isBaseCabinet(i.categoria))
    .slice()
    .sort((a, b) => a.elevX - b.elevX);
  if (bases.length === 0) return [];

  const runs: Array<{ x: number; w: number; topY: number }> = [];
  bases.forEach((b) => {
    const topY = b.elevY + b.heightMm;
    const prev = runs[runs.length - 1];
    if (
      prev &&
      b.elevX <= prev.x + prev.w + gapToleranceMm &&
      Math.abs(topY - prev.topY) <= 40
    ) {
      const end = Math.max(prev.x + prev.w, b.elevX + b.widthMm);
      prev.w = end - prev.x;
      prev.topY = Math.max(prev.topY, topY);
    } else {
      runs.push({ x: b.elevX, w: b.widthMm, topY });
    }
  });
  return runs;
}

/**
 * Merges contiguous base modules in floor-plan view into continuous countertop bands (horizontal & vertical runs).
 */
export function computePlanCountertopRuns(
  items: PlacedWallItem[],
  gapToleranceMm = 25
): CountertopRun[] {
  const bases = items.filter((i) => isBaseCabinet(i.categoria));
  if (bases.length === 0) return [];

  const rawRects = bases.map((b) => {
    const fp = getPlanFootprint(b);
    return { x: b.planX, y: b.planY, w: fp.w, h: fp.h, used: false };
  });

  // Merge rectangles that touch or overlap horizontally/vertically with matching edge alignment
  const merged: CountertopRun[] = [];
  const remaining = rawRects.slice();

  while (remaining.length > 0) {
    const seed = remaining.shift()!;
    let curX = seed.x;
    let curY = seed.y;
    let curW = seed.w;
    let curH = seed.h;
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = remaining.length - 1; i >= 0; i--) {
        const r = remaining[i];
        const sameRow =
          Math.abs(r.y - curY) <= 40 && Math.abs(r.h - curH) <= 40;
        const touchingH =
          r.x <= curX + curW + gapToleranceMm &&
          r.x + r.w >= curX - gapToleranceMm;
        const sameCol =
          Math.abs(r.x - curX) <= 40 && Math.abs(r.w - curW) <= 40;
        const touchingV =
          r.y <= curY + curH + gapToleranceMm &&
          r.y + r.h >= curY - gapToleranceMm;

        if ((sameRow && touchingH) || (sameCol && touchingV)) {
          const minX = Math.min(curX, r.x);
          const minY = Math.min(curY, r.y);
          const maxX = Math.max(curX + curW, r.x + r.w);
          const maxY = Math.max(curY + curH, r.y + r.h);
          curX = minX;
          curY = minY;
          curW = maxX - minX;
          curH = maxY - minY;
          remaining.splice(i, 1);
          changed = true;
        }
      }
    }
    merged.push({ x: curX, y: curY, w: curW, h: curH });
  }
  return merged;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getPalette(cat: CategoriaModulo, mode: ExportStyleMode) {
  if (mode === 'sketch') {
    return {
      fill: '#FFFFFF',
      stroke: '#0F172A',
      text: '#0F172A',
      counterFill: '#E2E8F0',
      counterStroke: '#0F172A',
      wallFill: '#FFFFFF',
      wallStroke: '#0F172A',
      guideStroke: '#334155',
      gridStroke: '#E2E8F0',
      fixtureStroke: '#0F172A',
      fixtureFill: '#F8FAFC',
    };
  }
  if (cat === 'Aéreos') {
    return {
      fill: '#E0E7FF',
      stroke: '#4F46E5',
      text: '#1E1B4B',
      counterFill: '#CBD5E1',
      counterStroke: '#334155',
      wallFill: '#F8FAFC',
      wallStroke: '#94A3B8',
      guideStroke: '#4F46E5',
      gridStroke: '#E2E8F0',
      fixtureStroke: '#0F172A',
      fixtureFill: '#F1F5F9',
    };
  }
  if (cat === 'Columnas') {
    return {
      fill: '#FEF3C7',
      stroke: '#D97706',
      text: '#78350F',
      counterFill: '#CBD5E1',
      counterStroke: '#334155',
      wallFill: '#F8FAFC',
      wallStroke: '#94A3B8',
      guideStroke: '#4F46E5',
      gridStroke: '#E2E8F0',
      fixtureStroke: '#0F172A',
      fixtureFill: '#F1F5F9',
    };
  }
  return {
    fill: '#D1FAE5',
    stroke: '#059669',
    text: '#064E3B',
    counterFill: '#CBD5E1',
    counterStroke: '#334155',
    wallFill: '#F8FAFC',
    wallStroke: '#94A3B8',
    guideStroke: '#4F46E5',
    gridStroke: '#E2E8F0',
    fixtureStroke: '#0F172A',
    fixtureFill: '#F1F5F9',
  };
}

export function buildElevationSvgString(params: {
  items: PlacedWallItem[];
  fixtures: WallFixtureItem[];
  activeWall: ElevationWall;
  wallLengthMm: number;
  wingLengthMm: number;
  showCountertop: boolean;
  renderMode: ExportStyleMode;
  layers?: PlanLayerVisibility;
  itemNumbers?: Map<string, number>;
}): string {
  const {
    items,
    fixtures,
    activeWall,
    wallLengthMm,
    wingLengthMm,
    showCountertop,
    renderMode,
    layers = DEFAULT_PLAN_LAYERS,
    itemNumbers,
  } = params;
  const activeLen = getElevationWallLength(activeWall, wallLengthMm, wingLengthMm);
  const viewW = activeLen + 420;
  const viewH = WALL_HEIGHT_MM + 620;
  const ox = 270;
  const topY = 230;
  const floorY = topY + WALL_HEIGHT_MM;
  const isSketch = renderMode === 'sketch';
  const basePal = getPalette('Módulos bajos', renderMode);
  const resolvedNumbers = itemNumbers ?? assignDisplayNumbers(items);

  const segmentMatches = (seg: string) =>
    activeWall === 'trasera' ? seg === 'frontal' : seg === activeWall;

  const visibleItems = items
    .filter((i) => segmentMatches(i.wallSegment) && isItemVisibleInLayers(i.categoria, layers))
    .map((i) =>
      activeWall === 'trasera'
        ? { ...i, elevX: Math.max(0, activeLen - i.elevX - i.widthMm), flipped: !i.flipped }
        : i
    );
  const visibleFixtures = fixtures
    .filter((f) => f.enabled && segmentMatches(f.wallSegment))
    .map((f) =>
      activeWall === 'trasera'
        ? { ...f, elevX: Math.max(0, activeLen - f.elevX - f.widthMm) }
        : f
    );

  const smartDims = computeSmartElevationDimensions(visibleItems, activeLen);

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewW} ${viewH}" width="${viewW}" height="${viewH}" style="background:#FFFFFF">`,
    `<rect x="0" y="0" width="${viewW}" height="${viewH}" fill="#FFFFFF"/>`,
    `<text x="${ox}" y="120" fill="#0F172A" font-size="88" font-weight="bold" font-family="Arial, sans-serif">ALZADO ${escapeXml(getElevationWallLabel(activeWall).toUpperCase())} (${activeLen} × 3000 mm)${isSketch ? ' — BOSQUEJO' : ''}</text>`,
    `<rect x="${ox}" y="${topY}" width="${activeLen}" height="${WALL_HEIGHT_MM}" fill="${basePal.wallFill}" stroke="${basePal.wallStroke}" stroke-width="${isSketch ? 20 : 18}"/>`,
  ];

  // Smart bottom dimension bar based on real module widths & free gaps
  const dimLineY = floorY + 125;
  parts.push(
    `<line x1="${ox}" y1="${dimLineY}" x2="${ox + activeLen}" y2="${dimLineY}" stroke="#475569" stroke-width="8"/>`
  );
  smartDims.segments.forEach((seg) => {
    const sx = ox + seg.startMm;
    const ex = ox + seg.endMm;
    const mid = (sx + ex) / 2;
    const isGap = seg.kind === 'gap';
    parts.push(
      `<line x1="${sx}" y1="${floorY + 18}" x2="${sx}" y2="${dimLineY + 26}" stroke="${isGap ? '#94A3B8' : '#334155'}" stroke-width="6" stroke-dasharray="${isGap ? '16 14' : 'none'}"/>`,
      `<line x1="${sx}" y1="${dimLineY}" x2="${ex}" y2="${dimLineY}" stroke="${isGap ? '#94A3B8' : '#1E293B'}" stroke-width="${isGap ? 6 : 10}" stroke-dasharray="${isGap ? '20 14' : 'none'}"/>`,
      `<text x="${mid}" y="${dimLineY - 24}" text-anchor="middle" fill="${isGap ? '#64748B' : '#0F172A'}" font-size="${seg.lengthMm < 220 ? 46 : 58}" font-weight="${isGap ? 'normal' : 'bold'}" font-family="Arial, sans-serif">${seg.label}</text>`
    );
  });
  parts.push(
    `<line x1="${ox + activeLen}" y1="${floorY + 18}" x2="${ox + activeLen}" y2="${dimLineY + 26}" stroke="#334155" stroke-width="6"/>`,
    `<text x="${ox + activeLen / 2}" y="${dimLineY + 110}" text-anchor="middle" fill="#334155" font-size="60" font-weight="bold" font-family="Arial, sans-serif">Total tramo: ${smartDims.totalMm} mm  ·  Ocupado: ${smartDims.occupiedMm} mm  ·  Libre: ${smartDims.freeMm} mm</text>`
  );

  // 1500 mm guide line
  parts.push(
    `<line x1="${ox - 40}" y1="${floorY - UPPER_GUIDE_Y_MM}" x2="${ox + activeLen + 40}" y2="${floorY - UPPER_GUIDE_Y_MM}" stroke="${basePal.guideStroke}" stroke-width="10" stroke-dasharray="60 40"/>`,
    `<text x="${ox - 58}" y="${floorY - UPPER_GUIDE_Y_MM + 24}" text-anchor="end" fill="${basePal.guideStroke}" font-size="72" font-weight="bold" font-family="Arial, sans-serif">1500</text>`,
    `<text x="${ox - 58}" y="${topY + 26}" text-anchor="end" fill="#334155" font-size="72" font-weight="bold" font-family="Arial, sans-serif">3000</text>`,
    `<line x1="${ox - 60}" y1="${floorY}" x2="${ox + activeLen + 60}" y2="${floorY}" stroke="#0F172A" stroke-width="24"/>`,
    `<text x="${ox - 58}" y="${floorY + 24}" text-anchor="end" fill="#0F172A" font-size="72" font-weight="bold" font-family="Arial, sans-serif">0</text>`
  );

  // Continuous 40 mm countertop runs
  if (showCountertop) {
    const runs = computeElevationCountertopRuns(visibleItems);
    runs.forEach((run) => {
      const cy = floorY - run.topY - COUNTERTOP_THICKNESS_MM;
      parts.push(
        `<rect x="${ox + run.x}" y="${cy}" width="${run.w}" height="${COUNTERTOP_THICKNESS_MM}" fill="${basePal.counterFill}" stroke="${basePal.counterStroke}" stroke-width="10"/>`,
        `<text x="${ox + run.x + run.w + 18}" y="${cy + 30}" fill="#334155" font-size="44" font-weight="bold" font-family="Arial, sans-serif">40</text>`
      );
    });
  }

  // Cabinet modules
  visibleItems.forEach((item) => {
    const pal = getPalette(item.categoria, renderMode);
    const rx = ox + item.elevX;
    const ry = floorY - item.elevY - item.heightMm;
    const isFiller = item.iconoModulo === 'filler';
    const visualW = isFiller ? Math.max(item.widthMm, 60) : item.widthMm;
    const visualX = isFiller ? rx - (visualW - item.widthMm) / 2 : rx;
    const isNarrow = visualW < 150;
    const cx = visualX + visualW / 2;
    const cy = ry + item.heightMm / 2;
    const fillCol = isFiller && !isSketch ? '#F1F5F9' : pal.fill;

    parts.push(
      `<rect x="${visualX}" y="${ry}" width="${visualW}" height="${item.heightMm}" fill="${fillCol}" stroke="${pal.stroke}" stroke-width="${isSketch ? 12 : isFiller ? 10 : 12}" rx="${isFiller ? 4 : 8}"/>`,
      getModuloElevationFrontLinesMarkup(
        item.iconoModulo,
        visualX,
        ry,
        visualW,
        item.heightMm,
        pal.stroke,
        item.flipped
      ),
      isNarrow
        ? `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 ${cx} ${cy})" fill="${pal.text}" font-size="${Math.min(54, Math.max(34, visualW * 0.58))}" font-weight="bold" font-family="monospace">${escapeXml(item.codigo)} · ${item.widthMm}</text>`
        : `<text x="${rx + item.widthMm / 2}" y="${ry + item.heightMm / 2 - 14}" text-anchor="middle" fill="${pal.text}" font-size="${Math.min(82, Math.max(52, item.widthMm / 6))}" font-weight="bold" font-family="monospace">${escapeXml(item.codigo)}</text><text x="${rx + item.widthMm / 2}" y="${ry + item.heightMm / 2 + 64}" text-anchor="middle" fill="${pal.text}" font-size="${Math.min(64, Math.max(42, item.widthMm / 8))}" font-family="Arial, sans-serif">${item.widthMm} mm</text>`
    );
    const num = resolvedNumbers.get(item.instanceId);
    if (num !== undefined && !isNarrow) {
      parts.push(
        `<circle cx="${visualX + 58}" cy="${ry + 58}" r="42" fill="#FFFFFF" stroke="${pal.stroke}" stroke-width="8" opacity="0.95"/>`,
        `<text x="${visualX + 58}" y="${ry + 76}" text-anchor="middle" fill="#0F172A" font-size="50" font-weight="bold" font-family="Arial, sans-serif">${num}</text>`
      );
    }
  });

  // Fixtures (cooktop, sink, fridge)
  visibleFixtures.forEach((f) => {
    const fx = ox + f.elevX;
    if (isFridgeFixture(f.type)) {
      const fy = floorY - f.heightMm;
      parts.push(
        `<rect x="${fx}" y="${fy}" width="${f.widthMm}" height="${f.heightMm}" fill="${isSketch ? '#FFFFFF' : '#E2E8F0'}" stroke="#0F172A" stroke-width="14" rx="10"/>`
      );
      if (f.type === 'fridge_2') {
        const cx = fx + f.widthMm / 2;
        parts.push(
          `<line x1="${cx}" y1="${fy + 30}" x2="${cx}" y2="${floorY - 30}" stroke="#0F172A" stroke-width="10"/>`,
          `<line x1="${cx - 32}" y1="${fy + 620}" x2="${cx - 32}" y2="${fy + 980}" stroke="#0F172A" stroke-width="14" stroke-linecap="round"/>`,
          `<line x1="${cx + 32}" y1="${fy + 620}" x2="${cx + 32}" y2="${fy + 980}" stroke="#0F172A" stroke-width="14" stroke-linecap="round"/>`
        );
      } else {
        parts.push(
          `<line x1="${fx + 70}" y1="${fy + 620}" x2="${fx + 70}" y2="${fy + 980}" stroke="#0F172A" stroke-width="14" stroke-linecap="round"/>`
        );
      }
      parts.push(
        `<text x="${fx + f.widthMm / 2}" y="${fy + 160}" text-anchor="middle" fill="#0F172A" font-size="60" font-weight="bold" font-family="Arial, sans-serif">REF ${f.type === 'fridge_2' ? '2P' : '1P'}</text>`,
        `<text x="${fx + f.widthMm / 2}" y="${fy + 235}" text-anchor="middle" fill="#475569" font-size="50" font-family="Arial, sans-serif">${f.widthMm} mm</text>`
      );
    } else if (f.type === 'cooktop') {
      const fy = floorY - f.elevY - 28;
      parts.push(
        `<rect x="${fx}" y="${fy}" width="${f.widthMm}" height="28" fill="#1E293B" stroke="#0F172A" stroke-width="8" rx="4"/>`,
        `<text x="${fx + f.widthMm / 2}" y="${fy - 22}" text-anchor="middle" fill="#0F172A" font-size="44" font-weight="bold" font-family="Arial, sans-serif">PARRILLA</text>`
      );
    } else if (f.type === 'sink') {
      const fy = floorY - f.elevY - 22;
      const cx = fx + f.widthMm / 2;
      parts.push(
        `<rect x="${fx}" y="${fy}" width="${f.widthMm}" height="22" fill="${isSketch ? '#FFFFFF' : '#94A3B8'}" stroke="#0F172A" stroke-width="8"/>`,
        `<path d="M ${cx} ${fy} L ${cx} ${fy - 180} Q ${cx} ${fy - 240} ${cx + 55} ${fy - 240} Q ${cx + 95} ${fy - 240} ${cx + 95} ${fy - 180}" fill="none" stroke="#0F172A" stroke-width="14" stroke-linecap="round"/>`,
        `<text x="${cx}" y="${fy - 260}" text-anchor="middle" fill="#0F172A" font-size="44" font-weight="bold" font-family="Arial, sans-serif">TARJA</text>`
      );
    }
  });

  parts.push(`</svg>`);
  return parts.join('');
}

export function buildPlanSvgString(params: {
  items: PlacedWallItem[];
  fixtures: WallFixtureItem[];
  planShape: PlanShape;
  planViewMode: PlanViewMode;
  wallLengthMm: number;
  wingLengthMm: number;
  showCountertop: boolean;
  renderMode: ExportStyleMode;
  layers?: PlanLayerVisibility;
  itemNumbers?: Map<string, number>;
}): string {
  const {
    items,
    fixtures,
    planShape,
    planViewMode,
    wallLengthMm,
    wingLengthMm,
    showCountertop,
    renderMode,
    layers = DEFAULT_PLAN_LAYERS,
    itemNumbers,
  } = params;
  const resolvedNumbers = itemNumbers ?? assignDisplayNumbers(items);
  const bounds = getPlanCanvasBounds(planShape, wallLengthMm, wingLengthMm);
  const viewH = bounds.height + 100;
  const isSketch = renderMode === 'sketch';
  const title =
    planViewMode === 'unificada'
      ? `PLANTA UNIFICADA (${getPlanShapeLabel(planShape).toUpperCase()})`
      : planViewMode === 'bajos'
        ? `PLANTA — MÓDULOS BAJOS (${getPlanShapeLabel(planShape).toUpperCase()})`
        : `PLANTA — AÉREOS (${getPlanShapeLabel(planShape).toUpperCase()})`;

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${bounds.width} ${viewH}" width="${bounds.width}" height="${viewH}" style="background:#FFFFFF">`,
    `<rect x="0" y="0" width="${bounds.width}" height="${viewH}" fill="#FFFFFF"/>`,
    `<text x="${PLAN_PAD_MM}" y="110" fill="#0F172A" font-size="82" font-weight="bold" font-family="Arial, sans-serif">${escapeXml(title)}${isSketch ? ' — BOSQUEJO' : ''}</text>`,
    `<g transform="translate(0, 100)">`,
    `<rect x="${PLAN_PAD_MM}" y="${PLAN_PAD_MM}" width="${wallLengthMm}" height="${bounds.height - PLAN_PAD_MM * 2}" fill="${isSketch ? '#FFFFFF' : '#F8FAFC'}" stroke="#E2E8F0" stroke-width="10"/>`,
    `<line x1="${PLAN_PAD_MM}" y1="${PLAN_PAD_MM}" x2="${PLAN_PAD_MM + wallLengthMm}" y2="${PLAN_PAD_MM}" stroke="#0F172A" stroke-width="52"/>`,
  ];

  if (planShape === 'l_izq' || planShape === 'u') {
    parts.push(
      `<line x1="${PLAN_PAD_MM}" y1="${PLAN_PAD_MM}" x2="${PLAN_PAD_MM}" y2="${PLAN_PAD_MM + wingLengthMm}" stroke="#0F172A" stroke-width="52"/>`
    );
  }
  if (planShape === 'l_der' || planShape === 'u') {
    parts.push(
      `<line x1="${PLAN_PAD_MM + wallLengthMm}" y1="${PLAN_PAD_MM}" x2="${PLAN_PAD_MM + wallLengthMm}" y2="${PLAN_PAD_MM + wingLengthMm}" stroke="#0F172A" stroke-width="52"/>`
    );
  }
  if (planShape === 'isla') {
    parts.push(
      `<line x1="${PLAN_PAD_MM}" y1="${PLAN_PAD_MM + 1650}" x2="${PLAN_PAD_MM + wallLengthMm}" y2="${PLAN_PAD_MM + 1650}" stroke="${isSketch ? '#334155' : '#0E7490'}" stroke-width="12" stroke-dasharray="60 45"/>`,
      `<text x="${PLAN_PAD_MM + 40}" y="${PLAN_PAD_MM + 1580}" fill="${isSketch ? '#334155' : '#0E7490'}" font-size="66" font-weight="bold" font-family="Arial, sans-serif">Línea de isla (paso ~1050 mm)</text>`
    );
  }

  parts.push(
    `<text x="${PLAN_PAD_MM + wallLengthMm / 2}" y="${PLAN_PAD_MM - 65}" text-anchor="middle" fill="#334155" font-size="68" font-weight="bold" font-family="Arial, sans-serif">Pared principal: ${wallLengthMm} mm</text>`
  );

  // Continuous countertop in base / unified view
  if (showCountertop && (planViewMode === 'bajos' || (planViewMode === 'unificada' && layers.bajos))) {
    const runs = computePlanCountertopRuns(items);
    runs.forEach((run) => {
      parts.push(
        `<rect x="${run.x - 12}" y="${run.y - 12}" width="${run.w + 24}" height="${run.h + 24}" fill="${isSketch ? '#F1F5F9' : '#CBD5E1'}" stroke="${isSketch ? '#0F172A' : '#475569'}" stroke-width="10" rx="8" opacity="0.6"/>`
      );
    });
  }

  // Ghost projection first (only for legacy split exports)
  if (planViewMode !== 'unificada') {
    items.forEach((item) => {
      const isCol = isColumnCabinet(item.categoria);
      const isUpper = isUpperCabinet(item.categoria);
      const isGhost =
        !isCol && ((planViewMode === 'bajos' && isUpper) || (planViewMode === 'aereos' && !isUpper));
      if (!isGhost) return;
      const fp = getPlanFootprint(item);
      parts.push(
        `<rect x="${item.planX}" y="${item.planY}" width="${fp.w}" height="${fp.h}" fill="none" stroke="#64748B" stroke-width="8" stroke-dasharray="36 28" opacity="0.32" rx="8"/>`
      );
    });
  }

  // Solid items (respecting unified layer toggles)
  items.forEach((item) => {
    const isCol = isColumnCabinet(item.categoria);
    const isUpper = isUpperCabinet(item.categoria);
    const isSolid =
      planViewMode === 'unificada'
        ? isItemVisibleInLayers(item.categoria, layers)
        : isCol || (planViewMode === 'bajos' ? !isUpper : isUpper);
    if (!isSolid) return;
    const pal = getPalette(item.categoria, renderMode);
    const fp = getPlanFootprint(item);
    const num = resolvedNumbers.get(item.instanceId);
    parts.push(
      `<rect x="${item.planX}" y="${item.planY}" width="${fp.w}" height="${fp.h}" fill="${pal.fill}" stroke="${pal.stroke}" stroke-width="${isSketch ? 14 : 12}" rx="8" opacity="${planViewMode === 'unificada' && isUpper ? '0.78' : '1'}"${planViewMode === 'unificada' && isUpper ? ' stroke-dasharray="32 18"' : ''}/>`,
      `<text x="${item.planX + fp.w / 2}" y="${item.planY + fp.h / 2 - 10}" text-anchor="middle" fill="${pal.text}" font-size="${Math.min(72, Math.max(46, fp.w / 6))}" font-weight="bold" font-family="monospace">${escapeXml(item.codigo)}</text>`,
      `<text x="${item.planX + fp.w / 2}" y="${item.planY + fp.h / 2 + 54}" text-anchor="middle" fill="${pal.text}" font-size="${Math.min(54, Math.max(38, fp.w / 8))}" font-family="Arial, sans-serif">${fp.w}×${fp.h}</text>`
    );
    if (num !== undefined && fp.w >= 140) {
      parts.push(
        `<circle cx="${item.planX + 54}" cy="${item.planY + 54}" r="38" fill="#FFFFFF" stroke="${pal.stroke}" stroke-width="8" opacity="0.95"/>`,
        `<text x="${item.planX + 54}" y="${item.planY + 70}" text-anchor="middle" fill="#0F172A" font-size="46" font-weight="bold" font-family="Arial, sans-serif">${num}</text>`
      );
    }
  });

  // Fixtures (fridges in all views, cooktop/sink when bajos shown)
  fixtures
    .filter((f) => f.enabled)
    .forEach((f) => {
      const fridge = isFridgeFixture(f.type);
      if (!fridge && planViewMode === 'aereos') return;
      if (!fridge && planViewMode === 'unificada' && !layers.bajos) return;
      if (fridge && planViewMode === 'unificada' && !layers.columnas) return;
      parts.push(
        `<rect x="${f.planX}" y="${f.planY}" width="${f.widthMm}" height="${f.depthMm}" fill="${isSketch ? '#FFFFFF' : fridge ? '#E2E8F0' : '#F8FAFC'}" stroke="#0F172A" stroke-width="12" rx="8"/>`
      );
      if (f.type === 'cooktop') {
        const bx1 = f.planX + f.widthMm * 0.3;
        const bx2 = f.planX + f.widthMm * 0.7;
        const by1 = f.planY + f.depthMm * 0.3;
        const by2 = f.planY + f.depthMm * 0.7;
        const r = Math.min(f.widthMm, f.depthMm) * 0.13;
        parts.push(
          `<circle cx="${bx1}" cy="${by1}" r="${r}" fill="none" stroke="#0F172A" stroke-width="10"/>`,
          `<circle cx="${bx2}" cy="${by1}" r="${r * 0.8}" fill="none" stroke="#0F172A" stroke-width="10"/>`,
          `<circle cx="${bx1}" cy="${by2}" r="${r * 0.85}" fill="none" stroke="#0F172A" stroke-width="10"/>`,
          `<circle cx="${bx2}" cy="${by2}" r="${r * 1.1}" fill="none" stroke="#0F172A" stroke-width="10"/>`
        );
      } else if (f.type === 'sink') {
        parts.push(
          `<rect x="${f.planX + 45}" y="${f.planY + 55}" width="${Math.max(40, f.widthMm - 90)}" height="${Math.max(40, f.depthMm - 110)}" fill="none" stroke="#0F172A" stroke-width="10" rx="18"/>`,
          `<circle cx="${f.planX + f.widthMm / 2}" cy="${f.planY + f.depthMm / 2}" r="22" fill="#0F172A"/>`
        );
      } else {
        parts.push(
          `<text x="${f.planX + f.widthMm / 2}" y="${f.planY + f.depthMm / 2 + 18}" text-anchor="middle" fill="#0F172A" font-size="56" font-weight="bold" font-family="Arial, sans-serif">REF ${f.type === 'fridge_2' ? '2P' : '1P'}</text>`
        );
      }
    });

  parts.push(`</g></svg>`);
  return parts.join('');
}

export function downloadSvgFile(svgString: string, filename: string): void {
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function svgStringToPngBlob(
  svgString: string,
  targetWidth = 1600
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    const svgEl = doc.documentElement;
    const vb = (svgEl.getAttribute('viewBox') || '0 0 1000 600')
      .split(/\s+/)
      .map(Number);
    const ratio = vb[2] > 0 && vb[3] > 0 ? vb[3] / vb[2] : 0.6;
    const width = targetWidth;
    const height = Math.max(100, Math.round(targetWidth * ratio));

    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new window.Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('No se pudo inicializar el lienzo de exportación.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);
        canvas.toBlob((png) => {
          if (png) resolve(png);
          else reject(new Error('No se pudo generar la imagen PNG.'));
        }, 'image/png');
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo renderizar el SVG a imagen PNG.'));
    };
    img.src = url;
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function buildPackagePngBlob(params: {
  elevationSvg: string;
  planBajosSvg: string;
  planAereosSvg: string;
}): Promise<Blob> {
  const loadImg = (svg: string) =>
    new Promise<{ img: HTMLImageElement; url: string }>((resolve, reject) => {
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new window.Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Error al renderizar vista en el paquete.'));
      };
      img.src = url;
    });

  const [e, pb, pa] = await Promise.all([
    loadImg(params.elevationSvg),
    loadImg(params.planBajosSvg),
    loadImg(params.planAereosSvg),
  ]);

  try {
    const outW = 1800;
    const pad = 40;
    const halfW = (outW - pad * 3) / 2;
    const eH = Math.round((e.img.height / Math.max(1, e.img.width)) * (outW - pad * 2));
    const pbH = Math.round((pb.img.height / Math.max(1, pb.img.width)) * halfW);
    const paH = Math.round((pa.img.height / Math.max(1, pa.img.width)) * halfW);
    const bottomH = Math.max(pbH, paH);
    const outH = pad * 3 + eH + bottomH;

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo inicializar el paquete PNG.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(e.img, pad, pad, outW - pad * 2, eH);
    ctx.drawImage(pb.img, pad, pad * 2 + eH, halfW, pbH);
    ctx.drawImage(pa.img, pad * 2 + halfW, pad * 2 + eH, halfW, paH);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((png) => {
        if (png) resolve(png);
        else reject(new Error('No se pudo codificar el paquete PNG.'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(e.url);
    URL.revokeObjectURL(pb.url);
    URL.revokeObjectURL(pa.url);
  }
}
