import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import {
  extractSheetRowAnchors,
  normalizeSheetTitle,
  processExtractedExcelImageBytes,
  RawAnchorImage,
} from './excelImagesImport';

export interface ParsedXlsxRow {
  rowIndex: number; // 1-based Excel row number
  espacio: string;
  codigo: string;
  descripcion: string;
  acabado: string;
  acabadoImagen: string;
  cantidad: number;
  unidad: string;
  valorUnitario: number;
  valor: number;
  imagenUrl: string;
  paginaOrigen?: number;
  imageSource?: 'row_anchor' | 'cell_url' | 'sku_fallback' | 'none';
}

export interface ParsedXlsxResult {
  sheetNameUsed: string;
  sheetNames: string[];
  headerRowIndex: number; // 0-based index (-1 if none detected)
  items: ParsedXlsxRow[];
  embeddedImagesCount: number;
  skuFallbackMatchedCount: number;
  ignoredCount: number;
  warnings: string[];
}

export interface DetectedHeaderColumns {
  headerRowIndex: number; // 0-based sheet row
  score: number;
  espacioCol: number;
  codigoCol: number;
  descripcionCol: number;
  acabadoCol: number;
  acabadoImagenCol: number;
  cantidadCol: number;
  unidadCol: number;
  valorUnitarioCol: number;
  valorCol: number;
  imagenCol: number;
  paginaCol: number;
}

export function normalizeHeaderToken(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9 %#/.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeSkuKey(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

const COLUMN_ALIASES = {
  espacio: [
    'espacio',
    'ambiente',
    'espacio ambiente',
    'ambiente espacio',
    'room',
    'area',
    'zona',
    'ubicacion',
    'space',
    'location',
    'seccion',
    'section',
  ],
  codigo: [
    'codigo de producto',
    'codigo producto',
    'product code',
    'codigo',
    'cod',
    'code',
    'sku',
    'modelo',
    'model',
    'referencia',
    'ref',
    'producto',
    'product',
    'articulo',
    'item code',
    'part number',
  ],
  descripcion: [
    'descripcion',
    'description',
    'detalle',
    'detalles',
    'desc',
    'nombre',
    'name',
    'especificacion',
    'especificaciones',
    'spec',
    'concepto',
  ],
  acabado: [
    'acabado',
    'acabados',
    'finish',
    'finishes',
    'terminacion',
    'color',
    'material',
  ],
  acabadoImagen: [
    'imagen acabado',
    'acabado imagen',
    'foto acabado',
    'finish image',
    'swatch',
    'muestra acabado',
  ],
  cantidad: [
    'cantidad',
    'cant',
    'qty',
    'quantity',
    'unidades',
    'unid',
    'pcs',
    'pzas',
    'piezas',
  ],
  unidad: ['unidad', 'unit', 'und', 'um', 'u m', 'medida'],
  valorUnitario: [
    'precio lista usd',
    'precio venta usd',
    'precio unitario usd',
    'precio unitario',
    'valor unitario',
    'unit price',
    'list price',
    'precio lista',
    'costo unitario',
    'p u',
    'pu',
    'precio',
    'price',
    'rate',
  ],
  valor: [
    'valor total',
    'precio total',
    'total usd',
    'line total',
    'valor',
    'total',
    'importe',
    'monto',
    'amount',
    'subtotal',
    'venta',
    'precio venta',
  ],
  imagen: [
    'imagen del producto',
    'imagen producto',
    'imagen url',
    'imagen ref',
    'image ref',
    'image url',
    'url imagen',
    'imagen',
    'image',
    'foto',
    'photo',
    'img',
    'thumbnail',
    'miniatura',
    'render',
    'picture',
  ],
  pagina: [
    'pagina origen',
    'pagina de origen',
    'source page',
    'pagina',
    'pag',
    'page',
  ],
} as const;

type ColumnKey = keyof typeof COLUMN_ALIASES;

function matchAliasScore(token: string, key: ColumnKey): number {
  if (!token) return 0;
  const aliases = COLUMN_ALIASES[key];
  for (const alias of aliases) {
    if (token === alias) return 10;
  }
  for (const alias of aliases) {
    if (alias.length >= 4 && token.includes(alias)) return 6;
  }
  return 0;
}

export function getCellTextSafe(cell: XLSX.CellObject | undefined): string {
  if (!cell) return '';
  if (typeof cell.w === 'string' && cell.w.trim()) {
    const trimmed = cell.w.trim();
    if (/^=?_?xlfn\.DISPIMG\s*\(/i.test(trimmed) || /^=?DISPIMG\s*\(/i.test(trimmed)) {
      return '';
    }
    return trimmed;
  }
  if (cell.v !== undefined && cell.v !== null) {
    const str = String(cell.v).trim();
    if (/^=?_?xlfn\.DISPIMG\s*\(/i.test(str) || /^=?DISPIMG\s*\(/i.test(str)) {
      return '';
    }
    return str;
  }
  return '';
}

/**
 * Conserva valores numéricos almacenados en caché aunque la celda tenga fórmula
 * (`.f`), evitando devolver 0 o perder decimales al leer archivos Excel complejos.
 */
export function parseNumericCellValue(cell: XLSX.CellObject | undefined): number {
  if (!cell) return 0;
  if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    return cell.v;
  }
  const rawStr =
    typeof cell.v === 'string' && cell.v.trim()
      ? cell.v
      : typeof cell.w === 'string'
        ? cell.w
        : '';
  return parseLooseNumber(rawStr);
}

export function parseLooseNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  let str = String(raw ?? '')
    .replace(/USD|CRC|EUR|US\$|\$|₡|€|Qty|qty|und\.?|pzas\.?|pcs\.?/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!str) return 0;

  const hasComma = str.includes(',');
  const hasDot = str.includes('.');
  if (hasComma && hasDot) {
    const lastComma = str.lastIndexOf(',');
    const lastDot = str.lastIndexOf('.');
    if (lastComma > lastDot) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = str.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      str = str.replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  }

  const parsed = Number(str.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Escanea las primeras `maxScanRows` filas (por defecto 20) para detectar
 * encabezados flexibles (p. ej. fila 5 con título o banner arriba).
 */
export function detectHeaderRowAndColumns(
  ws: XLSX.WorkSheet,
  maxScanRows = 20
): DetectedHeaderColumns {
  const empty: DetectedHeaderColumns = {
    headerRowIndex: -1,
    score: 0,
    espacioCol: -1,
    codigoCol: -1,
    descripcionCol: -1,
    acabadoCol: -1,
    acabadoImagenCol: -1,
    cantidadCol: -1,
    unidadCol: -1,
    valorUnitarioCol: -1,
    valorCol: -1,
    imagenCol: -1,
    paginaCol: -1,
  };
  if (!ws || !ws['!ref']) return empty;

  const range = XLSX.utils.decode_range(ws['!ref']);
  const lastRow = Math.min(range.e.r, range.s.r + maxScanRows - 1);
  let best = empty;

  for (let r = range.s.r; r <= lastRow; r++) {
    const colTokens: Array<{ c: number; token: string }> = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr] as XLSX.CellObject | undefined;
      const text = getCellTextSafe(cell);
      if (!text) continue;
      colTokens.push({ c, token: normalizeHeaderToken(text) });
    }
    if (colTokens.length < 2) continue;

    const assigned: Record<ColumnKey, { col: number; score: number }> = {
      espacio: { col: -1, score: 0 },
      codigo: { col: -1, score: 0 },
      descripcion: { col: -1, score: 0 },
      acabado: { col: -1, score: 0 },
      acabadoImagen: { col: -1, score: 0 },
      cantidad: { col: -1, score: 0 },
      unidad: { col: -1, score: 0 },
      valorUnitario: { col: -1, score: 0 },
      valor: { col: -1, score: 0 },
      imagen: { col: -1, score: 0 },
      pagina: { col: -1, score: 0 },
    };

    const usedCols = new Set<number>();
    const priorityOrder: ColumnKey[] = [
      'acabadoImagen',
      'valorUnitario',
      'codigo',
      'imagen',
      'acabado',
      'descripcion',
      'espacio',
      'cantidad',
      'unidad',
      'valor',
      'pagina',
    ];

    for (const key of priorityOrder) {
      let bestCol = -1;
      let bestScore = 0;
      for (const item of colTokens) {
        if (usedCols.has(item.c)) continue;
        // Avoid matching "codigo" / "imagen" headers as "descripcion" or "acabado"
        const s = matchAliasScore(item.token, key);
        if (s > bestScore) {
          bestScore = s;
          bestCol = item.c;
        }
      }
      if (bestCol >= 0 && bestScore > 0) {
        assigned[key] = { col: bestCol, score: bestScore };
        usedCols.add(bestCol);
      }
    }

    const matchedFields = priorityOrder.filter((k) => assigned[k].col >= 0);
    const hasCoreAnchor =
      assigned.codigo.col >= 0 ||
      assigned.descripcion.col >= 0 ||
      assigned.espacio.col >= 0;
    const score =
      matchedFields.reduce((acc, k) => acc + assigned[k].score, 0) +
      matchedFields.length * 4;

    if (hasCoreAnchor && matchedFields.length >= 2 && score > best.score) {
      best = {
        headerRowIndex: r,
        score,
        espacioCol: assigned.espacio.col,
        codigoCol: assigned.codigo.col,
        descripcionCol: assigned.descripcion.col,
        acabadoCol: assigned.acabado.col,
        acabadoImagenCol: assigned.acabadoImagen.col,
        cantidadCol: assigned.cantidad.col,
        unidadCol: assigned.unidad.col,
        valorUnitarioCol: assigned.valorUnitario.col,
        valorCol: assigned.valor.col,
        imagenCol: assigned.imagen.col,
        paginaCol: assigned.pagina.col,
      };
    }
  }

  return best;
}

function isSummaryRowLabel(text: string): boolean {
  const norm = normalizeHeaderToken(text);
  if (!norm) return false;
  return /^(subtotal|sub total|total|total general|grand total|iva|impuesto|tax|descuento|discount)\b/.test(
    norm
  );
}

function isLikelyImageUrl(raw: string): boolean {
  const clean = raw.trim();
  if (!clean) return false;
  return (
    clean.startsWith('data:image/') ||
    /^https?:\/\/\S+/i.test(clean)
  );
}

function pickBestAnchorForRow(
  anchors: RawAnchorImage[],
  row: number,
  preferredCol: number,
  excludedCols: number[] = []
): RawAnchorImage | null {
  const candidates = anchors.filter((a) => {
    if (excludedCols.includes(a.fromCol)) return false;
    return a.fromRow === row || (row >= a.fromRow && row <= a.toRow);
  });
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  candidates.sort((a, b) => {
    const exactA = a.fromRow === row ? 0 : 1;
    const exactB = b.fromRow === row ? 0 : 1;
    if (exactA !== exactB) return exactA - exactB;
    if (preferredCol >= 0) {
      const distA = Math.abs(a.fromCol - preferredCol);
      const distB = Math.abs(b.fromCol - preferredCol);
      if (distA !== distB) return distA - distB;
    }
    return a.orderIndex - b.orderIndex;
  });
  return candidates[0];
}

function pickBestSheetName(
  sheetNames: string[],
  requested?: string,
  preferredList?: string[]
): string {
  if (requested?.trim()) {
    const reqNorm = normalizeSheetTitle(requested);
    const exact = sheetNames.find((s) => normalizeSheetTitle(s) === reqNorm);
    if (exact) return exact;
  }
  if (preferredList && preferredList.length > 0) {
    for (const pref of preferredList) {
      const prefNorm = normalizeSheetTitle(pref);
      const match = sheetNames.find((s) => normalizeSheetTitle(s) === prefNorm);
      if (match) return match;
    }
  }
  // Prefer sheets with common quotation/product titles
  const preferredHints = [
    'DETALLE',
    'ITEMS',
    'PRODUCTOS',
    'PROFORMA',
    'COTIZACION',
    'MODULACION',
    'CONSOLIDADO',
  ];
  for (const hint of preferredHints) {
    const match = sheetNames.find((s) => normalizeSheetTitle(s).includes(hint));
    if (match) return match;
  }
  return sheetNames[0] ?? '';
}

async function resolveAnchorDataUrl(
  zip: JSZip,
  anchor: RawAnchorImage | null,
  cache: Map<string, string | null>
): Promise<string> {
  if (!anchor) return '';
  if (cache.has(anchor.mediaPath)) {
    return cache.get(anchor.mediaPath) ?? '';
  }
  const mediaFile = zip.file(anchor.mediaPath);
  if (!mediaFile) {
    cache.set(anchor.mediaPath, null);
    return '';
  }
  try {
    const bytes = await mediaFile.async('uint8array');
    const processed = await processExtractedExcelImageBytes(bytes, anchor.mediaPath);
    const dataUrl = processed?.dataUrl ?? '';
    cache.set(anchor.mediaPath, dataUrl || null);
    return dataUrl;
  } catch {
    cache.set(anchor.mediaPath, null);
    return '';
  }
}

async function buildSkuFallbackImageMap(
  zip: JSZip,
  workbook: XLSX.WorkBook,
  primarySheetName: string,
  cache: Map<string, string | null>
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const otherSheets = (workbook.SheetNames ?? []).filter(
    (name) => name !== primarySheetName
  );
  if (otherSheets.length === 0) return map;

  // Prioritize "Consolidado por SKU" or SKU/image summary sheets first
  const ordered = [...otherSheets].sort((a, b) => {
    const normA = normalizeSheetTitle(a);
    const normB = normalizeSheetTitle(b);
    const scoreSheet = (norm: string) => {
      if (norm.includes('CONSOLIDADO') && norm.includes('SKU')) return 100;
      if (norm.includes('SKU')) return 80;
      if (norm.includes('CONSOLIDADO')) return 60;
      if (norm.includes('IMAGEN') || norm.includes('CATALOGO')) return 40;
      return 10;
    };
    return scoreSheet(normB) - scoreSheet(normA);
  });

  for (const sheetName of ordered) {
    const ws = workbook.Sheets[sheetName];
    if (!ws || !ws['!ref']) continue;
    const anchors = await extractSheetRowAnchors(zip, workbook, sheetName);
    if (anchors.length === 0) continue;

    const detected = detectHeaderRowAndColumns(ws, 20);
    const range = XLSX.utils.decode_range(ws['!ref']);
    const startRow =
      detected.headerRowIndex >= 0 ? detected.headerRowIndex + 1 : range.s.r;

    for (let r = startRow; r <= range.e.r; r++) {
      const anchor = pickBestAnchorForRow(anchors, r, detected.imagenCol);
      if (!anchor) continue;

      let skuRaw = '';
      if (detected.codigoCol >= 0) {
        skuRaw = getCellTextSafe(
          ws[XLSX.utils.encode_cell({ r, c: detected.codigoCol })] as XLSX.CellObject
        );
      }
      if (!skuRaw) {
        for (let c = range.s.c; c <= Math.min(range.e.c, range.s.c + 6); c++) {
          const val = getCellTextSafe(
            ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject
          );
          if (val && /^[A-Za-z0-9][A-Za-z0-9\-_/.]{3,28}$/.test(val) && !isSummaryRowLabel(val)) {
            skuRaw = val;
            break;
          }
        }
      }
      const key = normalizeSkuKey(skuRaw);
      if (!key || map.has(key)) continue;
      const dataUrl = await resolveAnchorDataUrl(zip, anchor, cache);
      if (dataUrl) {
        map.set(key, dataUrl);
      }
    }
  }

  return map;
}

export interface ParseXlsxWithImagesOptions {
  sheetName?: string;
  preferredSheetNames?: string[];
  fileName?: string;
  includeSkuFallback?: boolean;
  externalFallbackBySku?: Record<string, string>;
}

/**
 * Parser compartido de archivos Excel (.xlsx) con extracción real de imágenes
 * flotantes (`twoCellAnchor`/`oneCellAnchor`/`absoluteAnchor` + `DISPIMG`),
 * detección flexible de encabezados, preservación de valores numéricos de fórmulas
 * y respaldo automático por SKU (p. ej. desde `Consolidado por SKU`).
 */
export async function parseXlsxWithImages(
  input: File | ArrayBuffer,
  options: ParseXlsxWithImagesOptions = {}
): Promise<ParsedXlsxResult> {
  const buffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();
  const warnings: string[] = [];

  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellFormula: true,
    cellNF: true,
  });

  const sheetNames = (workbook.SheetNames ?? []).filter((n) =>
    Boolean(String(n ?? '').trim())
  );
  if (sheetNames.length === 0) {
    return {
      sheetNameUsed: '',
      sheetNames: [],
      headerRowIndex: -1,
      items: [],
      embeddedImagesCount: 0,
      skuFallbackMatchedCount: 0,
      ignoredCount: 0,
      warnings: ['El archivo Excel no contiene hojas visibles.'],
    };
  }

  const sheetNameUsed = pickBestSheetName(
    sheetNames,
    options.sheetName,
    options.preferredSheetNames
  );
  const ws = workbook.Sheets[sheetNameUsed];
  if (!ws || !ws['!ref']) {
    return {
      sheetNameUsed,
      sheetNames,
      headerRowIndex: -1,
      items: [],
      embeddedImagesCount: 0,
      skuFallbackMatchedCount: 0,
      ignoredCount: 0,
      warnings: [`La hoja "${sheetNameUsed}" está vacía.`],
    };
  }

  let zip: JSZip | null = null;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    warnings.push(
      'Este formato (.xls antiguo) no permite extraer imágenes incrustadas; guárdalo como .xlsx para importar fotos automáticamente.'
    );
  }

  const detected = detectHeaderRowAndColumns(ws, 20);
  const range = XLSX.utils.decode_range(ws['!ref']);
  const mediaCache = new Map<string, string | null>();
  const rowAnchors = zip
    ? await extractSheetRowAnchors(zip, workbook, sheetNameUsed)
    : [];

  const skuFallbackMap =
    zip && options.includeSkuFallback !== false
      ? await buildSkuFallbackImageMap(zip, workbook, sheetNameUsed, mediaCache)
      : new Map<string, string>();

  if (options.externalFallbackBySku) {
    for (const [k, v] of Object.entries(options.externalFallbackBySku)) {
      const norm = normalizeSkuKey(k);
      if (norm && v && !skuFallbackMap.has(norm)) {
        skuFallbackMap.set(norm, v);
      }
    }
  }

  // Fallback column order if no explicit header row was found
  const startRow =
    detected.headerRowIndex >= 0 ? detected.headerRowIndex + 1 : range.s.r;
  const colCodigo =
    detected.codigoCol >= 0
      ? detected.codigoCol
      : detected.headerRowIndex < 0
        ? range.s.c
        : -1;
  const colDesc =
    detected.descripcionCol >= 0
      ? detected.descripcionCol
      : detected.headerRowIndex < 0
        ? range.s.c + 1
        : -1;
  const colQty =
    detected.cantidadCol >= 0
      ? detected.cantidadCol
      : detected.headerRowIndex < 0
        ? range.s.c + 2
        : -1;
  const colValor =
    detected.valorCol >= 0
      ? detected.valorCol
      : detected.headerRowIndex < 0
        ? range.s.c + 3
        : -1;

  const items: ParsedXlsxRow[] = [];
  let ignoredCount = 0;
  let embeddedImagesCount = 0;
  let skuFallbackMatchedCount = 0;
  let currentSpace = '';

  const readText = (r: number, c: number): string => {
    if (c < 0) return '';
    return getCellTextSafe(
      ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined
    );
  };
  const readNum = (r: number, c: number): number => {
    if (c < 0) return 0;
    return parseNumericCellValue(
      ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined
    );
  };

  for (let r = startRow; r <= range.e.r; r++) {
    const rawEspacio = readText(r, detected.espacioCol);
    const rawCodigo = readText(r, colCodigo);
    const rawDesc = readText(r, colDesc);
    const rawAcabado = readText(r, detected.acabadoCol);
    const rawUnidad = readText(r, detected.unidadCol);
    const rawQty = readNum(r, colQty);
    const rawUnitPrice = readNum(r, detected.valorUnitarioCol);
    const rawValor = readNum(r, colValor);
    const rawImgCell = readText(r, detected.imagenCol);
    const rawAcabadoImgCell = readText(r, detected.acabadoImagenCol);
    const rawPagina = readNum(r, detected.paginaCol);

    const nonEmptyCount = (() => {
      let count = 0;
      for (let c = range.s.c; c <= range.e.c; c++) {
        if (readText(r, c)) count += 1;
      }
      return count;
    })();

    if (nonEmptyCount === 0) {
      continue;
    }

    // Detect standalone section/space banner row (e.g., "KITCHEN", "BATHROOM 1")
    const hasPriceOrQty = rawQty > 0 || rawUnitPrice > 0 || rawValor > 0;
    if (
      !hasPriceOrQty &&
      nonEmptyCount <= 2 &&
      (rawEspacio || rawCodigo || rawDesc) &&
      !isSummaryRowLabel(rawEspacio || rawCodigo || rawDesc)
    ) {
      const candidateBanner = (rawEspacio || rawCodigo || rawDesc).trim();
      if (candidateBanner.length >= 2 && candidateBanner.length <= 48) {
        currentSpace = candidateBanner;
        ignoredCount += 1;
        continue;
      }
    }

    // Skip subtotal / total / tax footer rows
    if (
      isSummaryRowLabel(rawEspacio) ||
      isSummaryRowLabel(rawCodigo) ||
      isSummaryRowLabel(rawDesc)
    ) {
      ignoredCount += 1;
      continue;
    }

    if (!rawCodigo && !rawDesc) {
      ignoredCount += 1;
      continue;
    }

    if (rawEspacio) {
      currentSpace = rawEspacio;
    }

    const cantidad = rawQty > 0 ? rawQty : hasPriceOrQty ? 1 : 0;
    const valorUnitario =
      rawUnitPrice > 0
        ? rawUnitPrice
        : rawValor > 0 && cantidad > 0
          ? Math.round((rawValor / cantidad) * 100) / 100
          : 0;
    const valor =
      rawValor > 0
        ? rawValor
        : valorUnitario > 0 && cantidad > 0
          ? Math.round(valorUnitario * cantidad * 100) / 100
          : 0;

    let imagenUrl = '';
    let imageSource: ParsedXlsxRow['imageSource'] = 'none';

    if (zip && rowAnchors.length > 0) {
      const excludeCols =
        detected.acabadoImagenCol >= 0 ? [detected.acabadoImagenCol] : [];
      const rowAnchor = pickBestAnchorForRow(
        rowAnchors,
        r,
        detected.imagenCol,
        excludeCols
      );
      if (rowAnchor) {
        const extracted = await resolveAnchorDataUrl(zip, rowAnchor, mediaCache);
        if (extracted) {
          imagenUrl = extracted;
          imageSource = 'row_anchor';
          embeddedImagesCount += 1;
        }
      }
    }

    if (!imagenUrl && isLikelyImageUrl(rawImgCell)) {
      imagenUrl = rawImgCell.trim();
      imageSource = 'cell_url';
    }

    if (!imagenUrl && rawCodigo) {
      const skuKey = normalizeSkuKey(rawCodigo);
      const fallbackImg = skuFallbackMap.get(skuKey);
      if (fallbackImg) {
        imagenUrl = fallbackImg;
        imageSource = 'sku_fallback';
        skuFallbackMatchedCount += 1;
      }
    }

    let resolvedAcabado = rawAcabado;
    let acabadoImagen = '';
    if (rawAcabado) {
      const pipeIdx = rawAcabado.indexOf('|');
      if (pipeIdx > -1) {
        const left = rawAcabado.slice(0, pipeIdx).trim();
        const right = rawAcabado.slice(pipeIdx + 1).trim();
        if (isLikelyImageUrl(right)) {
          resolvedAcabado = left;
          acabadoImagen = right;
        }
      } else if (isLikelyImageUrl(rawAcabado)) {
        resolvedAcabado = '';
        acabadoImagen = rawAcabado.trim();
      }
    }
    if (!acabadoImagen && zip && rowAnchors.length > 0 && detected.acabadoImagenCol >= 0) {
      const finishAnchor = pickBestAnchorForRow(
        rowAnchors,
        r,
        detected.acabadoImagenCol
      );
      if (finishAnchor && finishAnchor.fromCol === detected.acabadoImagenCol) {
        acabadoImagen = await resolveAnchorDataUrl(zip, finishAnchor, mediaCache);
      }
    }
    if (!acabadoImagen && isLikelyImageUrl(rawAcabadoImgCell)) {
      acabadoImagen = rawAcabadoImgCell.trim();
    }

    items.push({
      rowIndex: r + 1,
      espacio: rawEspacio || currentSpace,
      codigo: rawCodigo,
      descripcion: rawDesc,
      acabado: resolvedAcabado,
      acabadoImagen,
      cantidad: cantidad > 0 ? cantidad : 1,
      unidad: rawUnidad || 'und',
      valorUnitario,
      valor,
      imagenUrl,
      ...(rawPagina > 0 ? { paginaOrigen: Math.round(rawPagina) } : {}),
      imageSource,
    });
  }

  return {
    sheetNameUsed,
    sheetNames,
    headerRowIndex: detected.headerRowIndex,
    items,
    embeddedImagesCount,
    skuFallbackMatchedCount,
    ignoredCount,
    warnings,
  };
}
