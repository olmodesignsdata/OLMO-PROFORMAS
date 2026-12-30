import { getDefaultShowImageColumn, PRESET_FOOTER_LOGOS } from '../data/defaults';
import {
  CompanyInfo,
  ComputedTotals,
  FooterLogoSizePreset,
  LogoAsset,
  ProductCellMergedMap,
  ProductImageLayout,
  ProductLineItem,
  ProductMergeableColumn,
  ProformaData,
  ProformaType,
  TableColumnWidths,
  VisualReferenceFitMode,
  VisualReferenceSize,
} from '../types/proforma';
import { extractGoogleDriveFileId } from './logoUtils';

export const PRODUCT_MERGEABLE_COLUMNS: readonly ProductMergeableColumn[] = [
  'producto',
  'imagen',
  'acabado',
  'descripcion',
  'cantidad',
  'valor',
];

export interface ProductCellSpanState {
  isMergedChild: boolean;
  anchorIndex: number;
  rowSpan: number;
  anchorItemId?: string;
}

export function normalizeMergedWithPrev(
  raw: unknown
): ProductCellMergedMap | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const normalized: ProductCellMergedMap = {};
  let hasAny = false;
  for (const col of PRODUCT_MERGEABLE_COLUMNS) {
    if (obj[col] === true) {
      normalized[col] = true;
      hasAny = true;
    }
  }
  return hasAny ? normalized : undefined;
}

export function sanitizeMergedItemsOrder(
  items: ProductLineItem[]
): ProductLineItem[] {
  return items.map((item, idx) => {
    const cleanMerge =
      idx === 0 ? undefined : normalizeMergedWithPrev(item.mergedWithPrev);
    if (cleanMerge === item.mergedWithPrev) return item;
    if (!cleanMerge && item.mergedWithPrev === undefined) return item;
    const next = { ...item };
    if (cleanMerge) {
      next.mergedWithPrev = cleanMerge;
    } else {
      delete next.mergedWithPrev;
    }
    return next;
  });
}

export function computeProductCellMergeMap(
  items: ProductLineItem[]
): Array<Record<ProductMergeableColumn, ProductCellSpanState>> {
  const safeItems = Array.isArray(items) ? items : [];
  const result: Array<Record<ProductMergeableColumn, ProductCellSpanState>> =
    safeItems.map(() => ({
      producto: { isMergedChild: false, anchorIndex: 0, rowSpan: 1 },
      imagen: { isMergedChild: false, anchorIndex: 0, rowSpan: 1 },
      acabado: { isMergedChild: false, anchorIndex: 0, rowSpan: 1 },
      descripcion: { isMergedChild: false, anchorIndex: 0, rowSpan: 1 },
      cantidad: { isMergedChild: false, anchorIndex: 0, rowSpan: 1 },
      valor: { isMergedChild: false, anchorIndex: 0, rowSpan: 1 },
    }));

  for (const col of PRODUCT_MERGEABLE_COLUMNS) {
    let currentAnchorIdx = 0;
    for (let i = 0; i < safeItems.length; i++) {
      const item = safeItems[i];
      const wantsMergePrev = i > 0 && item?.mergedWithPrev?.[col] === true;
      if (wantsMergePrev) {
        result[i][col] = {
          isMergedChild: true,
          anchorIndex: currentAnchorIdx,
          rowSpan: 0,
          anchorItemId: safeItems[currentAnchorIdx]?.id,
        };
        result[currentAnchorIdx][col].rowSpan += 1;
      } else {
        currentAnchorIdx = i;
        result[i][col] = {
          isMergedChild: false,
          anchorIndex: i,
          rowSpan: 1,
          anchorItemId: item?.id,
        };
      }
    }
  }

  return result;
}

export function getProductItemImages(
  item: Pick<ProductLineItem, 'imagen' | 'imagenes'> | null | undefined
): string[] {
  if (!item) return [];
  if (Array.isArray(item.imagenes)) {
    const cleaned = item.imagenes
      .map((src) => (typeof src === 'string' ? src.trim() : ''))
      .filter((src) => src.length > 0);
    if (cleaned.length > 0) return cleaned;
  }
  const single = typeof item.imagen === 'string' ? item.imagen.trim() : '';
  return single ? [single] : [];
}

export function buildItemImagesPatch(images: string[]): {
  imagen: string;
  imagenes?: string[];
} {
  const clean = images
    .map((src) => (typeof src === 'string' ? src.trim() : ''))
    .filter((src) => src.length > 0);
  return {
    imagen: clean[0] ?? '',
    imagenes: clean.length > 1 ? clean : undefined,
  };
}

export function getProductItemImageLayout(
  item: Pick<ProductLineItem, 'imagenLayout'> | null | undefined
): ProductImageLayout {
  return item?.imagenLayout === 'vertical' ? 'vertical' : 'horizontal';
}

export function getCurrencySymbol(moneda: string): string {
  if (moneda.includes('₡') || moneda.toUpperCase().includes('CRC')) return '₡';
  if (moneda.includes('€') || moneda.toUpperCase().includes('EUR')) return '€';
  return '$';
}

export function getCurrencyCode(moneda: string): string {
  if (moneda.toUpperCase().includes('CRC') || moneda.includes('₡')) return 'CRC';
  if (moneda.toUpperCase().includes('EUR') || moneda.includes('€')) return 'EUR';
  return 'USD';
}

export function formatCurrencyInlineLabel(moneda: string): string {
  return `${getCurrencyCode(moneda)} ${getCurrencySymbol(moneda)}`;
}

export function formatMoney(amount: number, moneda: string): string {
  const symbol = getCurrencySymbol(moneda);
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${symbol} ${formatted}`;
}

export function formatDateSpanish(isoDate: string): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  const months = [
    'ene',
    'feb',
    'mar',
    'abr',
    'may',
    'jun',
    'jul',
    'ago',
    'sep',
    'oct',
    'nov',
    'dic',
  ];
  const monthIdx = Number(m) - 1;
  const monthLabel = months[monthIdx] ?? m;
  return `${d} ${monthLabel} ${y}`;
}

export function computeProformaTotals(data: ProformaData): ComputedTotals {
  const safeItems = Array.isArray(data?.items)
    ? data.items.filter((item): item is NonNullable<typeof item> =>
        Boolean(item && typeof item === 'object')
      )
    : [];
  const safePaymentSchedule = Array.isArray(data?.paymentSchedule)
    ? data.paymentSchedule.filter((p): p is NonNullable<typeof p> =>
        Boolean(p && typeof p === 'object')
      )
    : [];

  const mergeMap = computeProductCellMergeMap(safeItems);

  const subtotal = safeItems.reduce((acc, item, idx) => {
    if (mergeMap[idx]?.valor.isMergedChild) return acc;
    const val = Number(item.valor);
    return acc + (Number.isFinite(val) ? val : 0);
  }, 0);

  const totalUnidades = safeItems.reduce((acc, item, idx) => {
    if (mergeMap[idx]?.cantidad.isMergedChild) return acc;
    const qty = Number(item.cantidad);
    return acc + (Number.isFinite(qty) ? qty : 0);
  }, 0);

  const nonEmptyUnits = Array.from(
    new Set(
      safeItems
        .filter((_, idx) => !mergeMap[idx]?.cantidad.isMergedChild)
        .map((i) => String(i.unidad ?? '').trim())
        .filter((u) => u.length > 0)
    )
  );
  const isCielosPisos = data?.proformaType === 'cielos_pisos';
  const unitSuffix =
    nonEmptyUnits.length === 1
      ? nonEmptyUnits[0]
      : isCielosPisos
        ? 'm²'
        : 'und(s)';
  const roundedQty = Math.round(totalUnidades * 100) / 100;
  const unidadResumen = `${Number.isInteger(roundedQty) ? roundedQty : roundedQty.toFixed(2)} ${unitSuffix}`;

  const rate = Number.isFinite(Number(data?.taxRate)) ? Number(data.taxRate) : 0;
  const impuesto = subtotal * (rate / 100);
  const total = subtotal + impuesto;

  const paymentRows = safePaymentSchedule.map((p) => {
    const pct = Number.isFinite(Number(p.porcentaje)) ? Number(p.porcentaje) : 0;
    return {
      ...p,
      porcentaje: pct,
      monto: total * (pct / 100),
    };
  });

  const totalPorcentajePagos = paymentRows.reduce((acc, p) => acc + p.porcentaje, 0);

  return {
    totalUnidades,
    unidadResumen,
    subtotal,
    impuesto,
    total,
    paymentRows,
    totalPorcentajePagos,
  };
}

export interface SpaceSubtotalRow {
  key: string;
  label: string;
  subtotal: number;
  lineCount: number;
}

export function normalizeSpaceLabel(raw?: string | null): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSpaceKey(raw?: string | null): string {
  return normalizeSpaceLabel(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function hasAnyItemSpace(
  items: ProductLineItem[] | undefined | null
): boolean {
  if (!Array.isArray(items)) return false;
  return items.some((item) => normalizeSpaceLabel(item?.espacio).length > 0);
}

export function resolveShowAcabadoColumn(
  data: Partial<Pick<ProformaData, 'showAcabadoColumn' | 'items'>> | null | undefined
): boolean {
  if (typeof data?.showAcabadoColumn === 'boolean') {
    return data.showAcabadoColumn;
  }
  const items = Array.isArray(data?.items) ? data.items : [];
  return items.some(
    (item) =>
      String(item?.acabado ?? '').trim().length > 0 ||
      String(item?.acabadoImagen ?? '').trim().length > 0
  );
}

export function resolveShowSpaceSubtotals(
  data: Partial<Pick<ProformaData, 'showSpaceSubtotals' | 'items'>> | null | undefined
): boolean {
  if (!hasAnyItemSpace(data?.items)) return false;
  if (typeof data?.showSpaceSubtotals === 'boolean') {
    return data.showSpaceSubtotals;
  }
  return true;
}

export function computeSpaceSubtotals(
  items: ProductLineItem[] | undefined | null
): SpaceSubtotalRow[] {
  const safeItems = Array.isArray(items) ? items : [];
  if (!hasAnyItemSpace(safeItems)) return [];

  const mergeMap = computeProductCellMergeMap(safeItems);
  const buckets = new Map<string, SpaceSubtotalRow>();

  safeItems.forEach((item, idx) => {
    const rawLabel = normalizeSpaceLabel(item?.espacio);
    const label = rawLabel || 'SIN ESPACIO';
    const key = normalizeSpaceKey(label) || '__sin_espacio__';
    const existing = buckets.get(key);
    const isMergedValorChild = mergeMap[idx]?.valor.isMergedChild === true;
    const val = isMergedValorChild
      ? 0
      : Number.isFinite(Number(item?.valor))
        ? Number(item.valor)
        : 0;

    if (existing) {
      existing.subtotal += val;
      existing.lineCount += 1;
    } else {
      buckets.set(key, {
        key,
        label,
        subtotal: val,
        lineCount: 1,
      });
    }
  });

  return Array.from(buckets.values());
}

export function getConsecutiveSpaceRuns(
  items: ProductLineItem[] | undefined | null
): Array<{ key: string; label: string; startIndex: number; endIndex: number; subtotal: number }> {
  const safeItems = Array.isArray(items) ? items : [];
  if (!hasAnyItemSpace(safeItems)) return [];

  const mergeMap = computeProductCellMergeMap(safeItems);
  const runs: Array<{
    key: string;
    label: string;
    startIndex: number;
    endIndex: number;
    subtotal: number;
  }> = [];

  safeItems.forEach((item, idx) => {
    const rawLabel = normalizeSpaceLabel(item?.espacio);
    const label = rawLabel || 'SIN ESPACIO';
    const key = normalizeSpaceKey(label) || '__sin_espacio__';
    const isMergedValorChild = mergeMap[idx]?.valor.isMergedChild === true;
    const val = isMergedValorChild
      ? 0
      : Number.isFinite(Number(item?.valor))
        ? Number(item.valor)
        : 0;

    const last = runs[runs.length - 1];
    if (last && last.key === key) {
      last.endIndex = idx;
      last.subtotal += val;
    } else {
      runs.push({ key, label, startIndex: idx, endIndex: idx, subtotal: val });
    }
  });

  return runs;
}

export interface ProformaDraftSubject {
  consecutivo?: number;
  isDraft?: boolean;
  draftCode?: string;
  data?: {
    consecutivo?: number;
    isDraft?: boolean;
    draftCode?: string;
  };
}

export function extractDraftSequenceNumber(value?: string | null): number | null {
  const str = String(value ?? '').trim();
  if (!str) return null;
  const match = str.match(/borrador\s*[-#:]?\s*(\d+)/i);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function formatDraftCode(seq: number): string {
  const safe = Math.max(1, Math.floor(Number(seq) || 1));
  return `Borrador ${String(safe).padStart(2, '0')}`;
}

export function getProformaDraftCode(
  subject: ProformaDraftSubject | null | undefined
): string {
  const explicit =
    subject?.draftCode?.trim() || subject?.data?.draftCode?.trim() || '';
  return explicit || 'Borrador';
}

export function isProformaDraft(
  subject: ProformaDraftSubject | null | undefined
): boolean {
  if (!subject) return false;
  if (subject.isDraft || subject.data?.isDraft) return true;
  const num = Number(subject.consecutivo ?? subject.data?.consecutivo ?? 0);
  return !Number.isFinite(num) || num <= 0;
}

export function computeNextDraftCode(
  localHistory: Array<ProformaDraftSubject> = [],
  remoteHistory: Array<ProformaDraftSubject> = [],
  extraDraftCodes: Array<string | undefined | null> = []
): string {
  let highestSeq = 0;
  const usedSeqs = new Set<number>();

  const inspectCode = (raw?: string | null) => {
    const seq = extractDraftSequenceNumber(raw);
    if (seq !== null) {
      usedSeqs.add(seq);
      if (seq > highestSeq) {
        highestSeq = seq;
      }
    }
  };

  for (const item of [...localHistory, ...remoteHistory]) {
    if (!isProformaDraft(item)) continue;
    inspectCode(item?.draftCode);
    inspectCode(item?.data?.draftCode);
  }

  for (const extra of extraDraftCodes) {
    inspectCode(extra);
  }

  let candidate = highestSeq + 1;
  while (usedSeqs.has(candidate)) {
    candidate += 1;
  }
  return formatDraftCode(candidate);
}

export function formatProformaNumberLabel(
  subject: ProformaDraftSubject | null | undefined,
  prefix = 'Nº '
): string {
  if (!subject) return 'Borrador';
  if (isProformaDraft(subject)) return getProformaDraftCode(subject);
  const num = Number(subject.consecutivo ?? subject.data?.consecutivo ?? 0);
  return `${prefix}${num}`;
}

export function buildPdfFileName(
  consecutivo: number,
  proyecto: string,
  ext = 'pdf',
  clienteFallback = '',
  isDraft = false,
  draftCode?: string,
  proformaType?: ProformaType
): string {
  const sanitize = (val: string) =>
    String(val ?? '')
      .replace(/[\/\\:*?"<>|\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const typeLabelMap: Record<ProformaType, string> = {
    mobiliario: 'Mobiliario',
    puertas: 'Puertas',
    griferia: 'Grifería y Losa Sanitaria',
    cielos_pisos: 'Cielos o Pisos',
    accesorios_otros: 'Accesorios-Otros',
  };

  const projectPart =
    sanitize(proyecto) || sanitize(clienteFallback) || 'Sin proyecto';
  const categoryPart =
    (proformaType && typeLabelMap[proformaType]) || typeLabelMap.mobiliario;

  if (isDraft || !Number.isFinite(consecutivo) || consecutivo <= 0) {
    const draftPart = sanitize(draftCode || '') || 'Borrador';
    return `Proforma ${draftPart} – ${projectPart} – ${categoryPart}.${ext}`;
  }
  return `Proforma #${consecutivo} – ${projectPart} – ${categoryPart}.${ext}`;
}

/**
 * Normaliza saltos de línea simples innecesarios y espacios múltiples provenientes
 * de celdas de Excel o Google Sheets, preservando saltos de párrafo dobles (\n\n)
 * y viñetas o listas numeradas para que los párrafos alcancen el margen derecho limpiamente.
 */
export function normalizeSpreadsheetParagraphs(rawText: string): string {
  const raw = String(rawText ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u2028\u2029\u000b\f]/g, '\n')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();
  if (!raw) return '';

  const bulletOrListStart = /^(?:[•\-\*▪‣◦–—]|(?:\d{1,3}|[a-zA-Z])[.)]\s+)/;
  const paragraphs = raw.split(/\n\s*\n+/);

  return paragraphs
    .map((para) => {
      const lines = para
        .split('\n')
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .filter((line) => line.length > 0);

      if (lines.length === 0) return '';

      const rebuilt: string[] = [];
      lines.forEach((line, idx) => {
        if (idx === 0) {
          rebuilt.push(line);
          return;
        }
        if (bulletOrListStart.test(line)) {
          rebuilt.push(`\n${line}`);
        } else {
          rebuilt[rebuilt.length - 1] = `${rebuilt[rebuilt.length - 1]} ${line}`;
        }
      });
      return rebuilt.join('');
    })
    .filter(Boolean)
    .join('\n\n');
}

export function getCompanyHeaderLines(company: CompanyInfo): string[] {
  const razon = (company.razonSocial ?? '').trim();
  const cedula = (company.cedulaJuridica ?? '').trim();
  const tel = (company.telefono ?? '').trim();
  const correo = (company.correo ?? '').trim();
  const web = (company.sitioWeb ?? '').trim();
  const direccion = (company.direccion ?? '').trim();

  const line2 = [
    cedula ? `Céd. Jur.: ${cedula}` : '',
    tel ? `Tel: ${tel}` : '',
  ]
    .filter(Boolean)
    .join('  ·  ');

  const line3 = [correo, web].filter(Boolean).join('  ·  ');

  return [razon, line2, line3, direccion].filter(Boolean);
}

export function getCompanyFooterText(company: CompanyInfo): string {
  return [
    (company.razonSocial ?? '').trim(),
    (company.correo ?? '').trim(),
    (company.telefono ?? '').trim(),
  ]
    .filter(Boolean)
    .join('  ·  ');
}

export function normalizeVisualReferenceSize(
  size?: string
): VisualReferenceSize {
  const clean = String(size ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (
    clean === 'small' ||
    clean === 'pequeno' ||
    clean === 'pequena' ||
    clean === 'chico' ||
    clean === 'chica' ||
    clean === 'p'
  ) {
    return 'small';
  }
  if (clean === 'large' || clean === 'grande' || clean === 'g') {
    return 'large';
  }
  return 'medium';
}

export function visualReferenceSizeToPreset(
  size?: VisualReferenceSize
): 'P' | 'M' | 'G' {
  const normalized = normalizeVisualReferenceSize(size);
  if (normalized === 'small') return 'P';
  if (normalized === 'large') return 'G';
  return 'M';
}

export function isVisualReferenceActive(
  ref?: {
    imageDataUrl?: string;
    missingImage?: boolean;
    caption?: string;
    name?: string;
    width?: number;
    height?: number;
    customWidthPct?: number;
    customHeightPx?: number;
  } | null
): boolean {
  if (!ref) return false;
  return Boolean(
    ref.imageDataUrl?.trim() ||
      ref.missingImage ||
      ref.caption?.trim() ||
      ref.name?.trim() ||
      (typeof ref.width === 'number' && Number.isFinite(ref.width) && ref.width > 0) ||
      (typeof ref.height === 'number' && Number.isFinite(ref.height) && ref.height > 0) ||
      (typeof ref.customWidthPct === 'number' && Number.isFinite(ref.customWidthPct)) ||
      (typeof ref.customHeightPx === 'number' && Number.isFinite(ref.customHeightPx))
  );
}

export function normalizeVisualReferenceFitMode(
  fitMode?: string
): VisualReferenceFitMode {
  return fitMode === 'cover' ? 'cover' : 'contain';
}

export function clampVisualReferenceWidthPct(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 50;
  return Math.max(25, Math.min(100, Math.round(value * 10) / 10));
}

export function clampVisualReferenceHeightPx(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 204;
  return Math.max(100, Math.min(420, Math.round(value)));
}

export function getVisualReferenceWidthPct(item: {
  size?: VisualReferenceSize;
  customWidthPct?: number;
}): number {
  if (
    typeof item.customWidthPct === 'number' &&
    Number.isFinite(item.customWidthPct)
  ) {
    return clampVisualReferenceWidthPct(item.customWidthPct);
  }
  const normalized = normalizeVisualReferenceSize(item.size);
  if (normalized === 'small') return 33.333;
  if (normalized === 'large') return 100;
  return 50;
}

export function getVisualReferenceBoxHeightPx(item: {
  size?: VisualReferenceSize;
  customHeightPx?: number;
}): number {
  if (
    typeof item.customHeightPx === 'number' &&
    Number.isFinite(item.customHeightPx)
  ) {
    return clampVisualReferenceHeightPx(item.customHeightPx);
  }
  const normalized = normalizeVisualReferenceSize(item.size);
  if (normalized === 'small') return 152;
  if (normalized === 'large') return 210;
  return 204;
}

export function getVisualReferenceColumnWeight(
  size?: VisualReferenceSize
): number {
  const normalized = normalizeVisualReferenceSize(size);
  if (normalized === 'small') return 2; // hasta 3 por fila (6 / 2 = 3)
  if (normalized === 'large') return 6; // 1 por fila (6 / 6 = 1)
  return 3; // mediano: hasta 2 por fila (6 / 3 = 2)
}

export function packVisualReferenceRows<
  T extends { size?: VisualReferenceSize; customWidthPct?: number },
>(items: T[]): T[][] {
  const rows: T[][] = [];
  let currentRow: T[] = [];
  let currentPct = 0;

  for (const item of items) {
    const pct = getVisualReferenceWidthPct(item);
    if (currentRow.length > 0 && currentPct + pct > 100.3) {
      rows.push(currentRow);
      currentRow = [item];
      currentPct = pct;
    } else {
      currentRow.push(item);
      currentPct += pct;
    }
  }

  if (currentRow.length > 0) {
    rows.push(currentRow);
  }

  return rows;
}

export const TABLE_INDEX_COL_PCT = 5;
export const TABLE_EDITABLE_TOTAL_PCT = 100 - TABLE_INDEX_COL_PCT; // 95%

export interface ResolvedTableColumnWidths {
  indexPct: number;
  productoPct: number;
  imagenPct: number;
  acabadoPct: number;
  descripcionPct: number;
  cantidadPct: number;
  valorUnitarioPct: number;
  valorPct: number;
}

export type EditableTableColumnKey =
  | 'productoPct'
  | 'imagenPct'
  | 'acabadoPct'
  | 'descripcionPct'
  | 'cantidadPct'
  | 'valorUnitarioPct'
  | 'valorPct';

const DEFAULT_WIDTHS_BY_TYPE: Record<ProformaType, ResolvedTableColumnWidths> = {
  mobiliario: {
    indexPct: TABLE_INDEX_COL_PCT,
    productoPct: 14,
    imagenPct: 11,
    acabadoPct: 15,
    descripcionPct: 53,
    cantidadPct: 11,
    valorUnitarioPct: 0,
    valorPct: 14,
  },
  puertas: {
    indexPct: TABLE_INDEX_COL_PCT,
    productoPct: 16,
    imagenPct: 11,
    acabadoPct: 15,
    descripcionPct: 51,
    cantidadPct: 11,
    valorUnitarioPct: 0,
    valorPct: 14,
  },
  griferia: {
    indexPct: TABLE_INDEX_COL_PCT,
    productoPct: 15,
    imagenPct: 11,
    acabadoPct: 15,
    descripcionPct: 41,
    cantidadPct: 11,
    valorUnitarioPct: 0,
    valorPct: 14,
  },
  cielos_pisos: {
    indexPct: TABLE_INDEX_COL_PCT,
    productoPct: 15,
    imagenPct: 11,
    acabadoPct: 15,
    descripcionPct: 41,
    cantidadPct: 11,
    valorUnitarioPct: 0,
    valorPct: 14,
  },
  accesorios_otros: {
    indexPct: TABLE_INDEX_COL_PCT,
    productoPct: 15,
    imagenPct: 11,
    acabadoPct: 15,
    descripcionPct: 52,
    cantidadPct: 11,
    valorUnitarioPct: 0,
    valorPct: 14,
  },
};

export function getEditableTableColumnKeys(
  proformaType: ProformaType,
  showImageColumn?: boolean,
  showAcabadoColumn?: boolean
): EditableTableColumnKey[] {
  const includeImage =
    typeof showImageColumn === 'boolean'
      ? showImageColumn
      : getDefaultShowImageColumn(proformaType);
  const includeAcabado = showAcabadoColumn === true;
  const keys: EditableTableColumnKey[] = ['productoPct'];
  if (includeImage) keys.push('imagenPct');
  if (includeAcabado) keys.push('acabadoPct');
  keys.push('descripcionPct', 'cantidadPct', 'valorPct');
  return keys;
}

export function getColumnMinWidthPct(key: EditableTableColumnKey): number {
  if (key === 'descripcionPct') return 20;
  if (key === 'acabadoPct') return 11;
  return 8;
}

export function resolveTableColumnWidths(
  proformaType: ProformaType,
  storedByType?: Partial<Record<ProformaType, TableColumnWidths>>,
  showImageColumn?: boolean,
  showAcabadoColumn?: boolean
): ResolvedTableColumnWidths {
  const defaults = DEFAULT_WIDTHS_BY_TYPE[proformaType] ?? DEFAULT_WIDTHS_BY_TYPE.mobiliario;
  const override = storedByType?.[proformaType];
  const includeImage =
    typeof showImageColumn === 'boolean'
      ? showImageColumn
      : getDefaultShowImageColumn(proformaType);
  const includeAcabado = showAcabadoColumn === true;
  const keys = getEditableTableColumnKeys(proformaType, includeImage, includeAcabado);

  const rawValues: Record<EditableTableColumnKey, number> = {
    productoPct: defaults.productoPct,
    imagenPct: includeImage ? (defaults.imagenPct > 0 ? defaults.imagenPct : 11) : 0,
    acabadoPct: includeAcabado ? (defaults.acabadoPct > 0 ? defaults.acabadoPct : 15) : 0,
    descripcionPct: defaults.descripcionPct,
    cantidadPct: defaults.cantidadPct,
    valorUnitarioPct: 0,
    valorPct: defaults.valorPct,
  };

  if (override) {
    keys.forEach((k) => {
      const val = override[k];
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
        rawValues[k] = Math.max(getColumnMinWidthPct(k), val);
      }
    });
  }

  const sum = keys.reduce((acc, k) => acc + rawValues[k], 0);
  if (sum <= 0) {
    return { ...defaults };
  }

  const normalized: ResolvedTableColumnWidths = {
    indexPct: TABLE_INDEX_COL_PCT,
    productoPct: 0,
    imagenPct: 0,
    acabadoPct: 0,
    descripcionPct: 0,
    cantidadPct: 0,
    valorUnitarioPct: 0,
    valorPct: 0,
  };

  let running = 0;
  keys.forEach((k, idx) => {
    if (idx === keys.length - 1) {
      normalized[k] = Math.max(
        getColumnMinWidthPct(k),
        Math.round((TABLE_EDITABLE_TOTAL_PCT - running) * 10) / 10
      );
    } else {
      const scaled =
        Math.round(((rawValues[k] / sum) * TABLE_EDITABLE_TOTAL_PCT) * 10) / 10;
      normalized[k] = scaled;
      running += scaled;
    }
  });

  return normalized;
}

export function adjustTableColumnWidth(
  proformaType: ProformaType,
  storedByType: Partial<Record<ProformaType, TableColumnWidths>> | undefined,
  targetKey: EditableTableColumnKey,
  requestedValue: number,
  showImageColumn?: boolean,
  showAcabadoColumn?: boolean
): TableColumnWidths {
  const current = resolveTableColumnWidths(
    proformaType,
    storedByType,
    showImageColumn,
    showAcabadoColumn
  );
  const keys = getEditableTableColumnKeys(
    proformaType,
    showImageColumn,
    showAcabadoColumn
  );
  const otherKeys = keys.filter((k) => k !== targetKey);
  const minOthersSum = otherKeys.reduce(
    (acc, k) => acc + getColumnMinWidthPct(k),
    0
  );
  const minTarget = getColumnMinWidthPct(targetKey);
  const maxTarget = TABLE_EDITABLE_TOTAL_PCT - minOthersSum;
  const clampedTarget = Math.max(
    minTarget,
    Math.min(maxTarget, Math.round(requestedValue * 10) / 10)
  );

  let deltaToDistribute = clampedTarget - current[targetKey];
  const nextVals: Record<EditableTableColumnKey, number> = {
    productoPct: current.productoPct,
    imagenPct: current.imagenPct,
    acabadoPct: current.acabadoPct,
    descripcionPct: current.descripcionPct,
    cantidadPct: current.cantidadPct,
    valorUnitarioPct: current.valorUnitarioPct,
    valorPct: current.valorPct,
  };
  nextVals[targetKey] = clampedTarget;

  // Priorizar compensar primero contra Descripción (o Producto si se ajusta Descripción)
  const priorityOthers: EditableTableColumnKey[] =
    targetKey === 'descripcionPct'
      ? ['productoPct', ...otherKeys.filter((k) => k !== 'productoPct')]
      : ['descripcionPct', ...otherKeys.filter((k) => k !== 'descripcionPct')];

  for (const k of priorityOthers) {
    if (Math.abs(deltaToDistribute) < 0.05) break;
    const minK = getColumnMinWidthPct(k);
    if (deltaToDistribute > 0) {
      const reducible = Math.max(0, nextVals[k] - minK);
      const take = Math.min(reducible, deltaToDistribute);
      nextVals[k] = Math.round((nextVals[k] - take) * 10) / 10;
      deltaToDistribute = Math.round((deltaToDistribute - take) * 10) / 10;
    } else {
      const add = -deltaToDistribute;
      nextVals[k] = Math.round((nextVals[k] + add) * 10) / 10;
      deltaToDistribute = 0;
    }
  }

  const out: TableColumnWidths = {};
  keys.forEach((k) => {
    out[k] = nextVals[k];
  });
  return out;
}

export function normalizeFooterLogoSizePreset(
  preset?: string | null
): FooterLogoSizePreset {
  const clean = String(preset ?? '')
    .trim()
    .toUpperCase();
  if (clean === 'P' || clean === 'S' || clean === 'SMALL') return 'P';
  if (clean === 'G' || clean === 'L' || clean === 'LARGE') return 'G';
  return 'M';
}

export function clampFooterLogoWidthPx(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 125;
  return Math.max(48, Math.min(240, Math.round(value)));
}

export function clampFooterLogoHeightPx(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 32;
  return Math.max(16, Math.min(68, Math.round(value)));
}

export function getFooterLogoDimensionsPx(
  logo: Pick<LogoAsset, 'sizePreset' | 'customWidthPx' | 'customHeightPx'>
): { widthPx: number; heightPx: number } {
  const preset = normalizeFooterLogoSizePreset(logo.sizePreset);
  const presetDefaults =
    preset === 'P'
      ? { widthPx: 86, heightPx: 22 }
      : preset === 'G'
        ? { widthPx: 170, heightPx: 44 }
        : { widthPx: 125, heightPx: 32 };

  const widthPx =
    typeof logo.customWidthPx === 'number' && Number.isFinite(logo.customWidthPx)
      ? clampFooterLogoWidthPx(logo.customWidthPx)
      : presetDefaults.widthPx;
  const heightPx =
    typeof logo.customHeightPx === 'number' && Number.isFinite(logo.customHeightPx)
      ? clampFooterLogoHeightPx(logo.customHeightPx)
      : presetDefaults.heightPx;

  return { widthPx, heightPx };
}

export function getFooterLogoDimensionsMm(
  logo: Pick<LogoAsset, 'sizePreset' | 'customWidthPx' | 'customHeightPx'>
): { maxW: number; maxH: number } {
  const { widthPx, heightPx } = getFooterLogoDimensionsPx(logo);
  const scale = 28 / 125; // 125px -> 28mm, 32px -> ~7.2mm
  return {
    maxW: Math.round(widthPx * scale * 10) / 10,
    maxH: Math.round(heightPx * scale * 10) / 10,
  };
}

function buildDriveLogoUrlFromId(rawId: unknown): string | undefined {
  if (typeof rawId !== 'string') return undefined;
  const cleanId = rawId.trim();
  if (!cleanId || cleanId.includes('/') || /\s/.test(cleanId)) return undefined;
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(cleanId)) return undefined;
  return `https://lh3.googleusercontent.com/d/${cleanId}`;
}

export function resolveFooterLogosForData(
  data: Partial<ProformaData> | ProformaData | null | undefined,
  fallbackLogos: Array<LogoAsset | null> = []
): LogoAsset[] {
  const sourceList = Array.isArray(data?.additionalLogos)
    ? data.additionalLogos
    : Array.isArray(fallbackLogos)
      ? fallbackLogos
      : [];

  const resolved: LogoAsset[] = [];
  const seenIds = new Set<string>();

  sourceList.forEach((rawItem, idx) => {
    if (!rawItem || typeof rawItem !== 'object') return;
    const raw = rawItem as unknown as Record<string, unknown>;

    const rawId = typeof raw.id === 'string' ? raw.id.trim() : '';
    const rawPresetId =
      typeof raw.presetId === 'string' ? raw.presetId.trim() : '';

    const urlCandidates = [
      raw.dataUrl,
      raw.url,
      raw.driveUrl,
      raw.src,
      raw.fallbackUrl,
    ];
    let candidateSrc = '';
    for (const cand of urlCandidates) {
      if (typeof cand === 'string' && cand.trim().length > 0) {
        candidateSrc = cand.trim();
        break;
      }
    }

    if (!candidateSrc) {
      const idCandidates = [raw.driveFileId, raw.fileId, raw.driveId];
      for (const idCand of idCandidates) {
        const built = buildDriveLogoUrlFromId(idCand);
        if (built) {
          candidateSrc = built;
          break;
        }
      }
    }

    const matchedPreset =
      PRESET_FOOTER_LOGOS.find(
        (p) =>
          (rawPresetId && p.id === rawPresetId) ||
          (rawId && p.id === rawId) ||
          (candidateSrc && p.dataUrl === candidateSrc)
      ) ?? null;

    if (!candidateSrc && matchedPreset) {
      candidateSrc = matchedPreset.dataUrl;
    }

    if (!candidateSrc) return;

    const driveId = extractGoogleDriveFileId(candidateSrc);
    const normalizedSrc = driveId
      ? `https://lh3.googleusercontent.com/d/${driveId}`
      : candidateSrc;

    const baseId = rawId || matchedPreset?.id || `footer-logo-${idx}`;
    const finalId = seenIds.has(baseId) ? `${baseId}-${idx}` : baseId;
    seenIds.add(finalId);

    const rawName = typeof raw.name === 'string' ? raw.name.trim() : '';
    const rawSizePreset =
      typeof raw.sizePreset === 'string' ? raw.sizePreset.trim() : '';
    const sizePreset = rawSizePreset
      ? normalizeFooterLogoSizePreset(rawSizePreset)
      : undefined;

    const customWidthPx =
      typeof raw.customWidthPx === 'number' && Number.isFinite(raw.customWidthPx)
        ? clampFooterLogoWidthPx(raw.customWidthPx)
        : undefined;
    const customHeightPx =
      typeof raw.customHeightPx === 'number' &&
      Number.isFinite(raw.customHeightPx)
        ? clampFooterLogoHeightPx(raw.customHeightPx)
        : undefined;
    const width =
      typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 0
        ? Math.round(raw.width)
        : undefined;
    const height =
      typeof raw.height === 'number' &&
      Number.isFinite(raw.height) &&
      raw.height > 0
        ? Math.round(raw.height)
        : undefined;

    resolved.push({
      id: finalId,
      name: rawName || matchedPreset?.name || `Logo ${idx + 1}`,
      dataUrl: normalizedSrc,
      ...(matchedPreset
        ? { presetId: matchedPreset.id }
        : rawPresetId
          ? { presetId: rawPresetId }
          : {}),
      ...(sizePreset ? { sizePreset } : {}),
      ...(customWidthPx !== undefined ? { customWidthPx } : {}),
      ...(customHeightPx !== undefined ? { customHeightPx } : {}),
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
    });
  });

  return resolved;
}
