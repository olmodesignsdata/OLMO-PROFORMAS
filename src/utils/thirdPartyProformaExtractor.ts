import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import * as XLSX from 'xlsx';
import { ProductLineItem } from '../types/proforma';
import {
  DEFAULT_IMPORT_SHEET_NAME,
  GoogleSheetsImportResult,
  parseProductMatrix,
} from './googleSheets';
import { parseXlsxWithImages } from './parseXlsxWithImages';
import {
  cleanExtractedDescriptionNoise,
  detectFinishInText,
  extractVisualLinesFromTextItems,
  isRoughInItem,
  parseVisualLinesToProformaCandidates,
  ParserState,
  round2,
} from './thirdPartyProformaParser';

export {
  parsePageInput,
  validatePageRange,
} from './thirdPartyProformaParser';
export type { PageRangeValidation } from './thirdPartyProformaParser';

// Configure pdf.js worker bundled by Vite (same convention as aranCucinePdfParser)
try {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
} catch {
  // Ignore if worker configuration is restricted in current runtime
}

export interface ExtractedProformaRow {
  id: string;
  ambiente: string;
  codigo: string;
  descripcion: string;
  acabado: string;
  cantidad: number;
  precioListaUsd: number;
  paginaOrigen: number;
  margenPct: number;
  fleteUsd: number;
  otrosUsd: number;
  imagenUrl?: string;
  imagenRef?: string;
  acabadoImagen?: string;
  needsReview?: boolean;
  reviewReason?: string;
  source?: 'pdfjs' | 'gemini' | 'manual';
}

export interface PageExtractionDiagnostic {
  pageNum: number;
  charCount: number;
  lineCount: number;
  candidateCount: number;
  source: 'pdfjs' | 'gemini' | 'none';
  lowText: boolean;
  status: 'ok' | 'low_text' | 'gemini_ok' | 'gemini_error' | 'empty';
  note?: string;
}

export interface ExtractionResult {
  rows: ExtractedProformaRow[];
  diagnostics: PageExtractionDiagnostic[];
  geminiError?: string;
  geminiPagesUsed: number[];
}

export interface LoadedPdfContext {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  totalPages: number;
  fileName: string;
}

export interface PdfExtractionProgress {
  current: number;
  total: number;
  message: string;
}

const LOW_TEXT_CHAR_THRESHOLD = 100;
const LOW_TEXT_NO_CANDIDATE_THRESHOLD = 280;
const GEMINI_BATCH_SIZE = 2;

export function computeRowSaleTotalUsd(row: ExtractedProformaRow): number {
  const base = Math.max(0, Number(row.cantidad) || 0) * Math.max(0, Number(row.precioListaUsd) || 0);
  const margin = Number(row.margenPct) || 0;
  const freight = Number(row.fleteUsd) || 0;
  const other = Number(row.otrosUsd) || 0;
  return round2(base * (1 + margin / 100) + freight + other);
}

export async function loadPdfForExtraction(file: File): Promise<LoadedPdfContext> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const pdfDoc = await loadingTask.promise;
  return {
    pdfDoc,
    totalPages: pdfDoc.numPages,
    fileName: file.name,
  };
}

export async function renderPdfPageThumbnail(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNum: number,
  maxWidth = 220,
  quality = 0.72
): Promise<string> {
  const page = await pdfDoc.getPage(pageNum);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(2, Math.max(0.2, maxWidth / Math.max(1, baseViewport.width)));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  }).promise;

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}

function dataUrlToBase64(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), data: match[2] };
}

export async function extractPagesWithGemini(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNums: number[],
  defaultAmbiente = 'General',
  onProgress?: (p: PdfExtractionProgress) => void
): Promise<{
  rows: ExtractedProformaRow[];
  perPageCount: Map<number, number>;
  error?: string;
}> {
  const uniquePages = Array.from(
    new Set(pageNums.filter((p) => Number.isInteger(p) && p >= 1 && p <= pdfDoc.numPages))
  ).sort((a, b) => a - b);

  const rows: ExtractedProformaRow[] = [];
  const perPageCount = new Map<number, number>();
  uniquePages.forEach((p) => perPageCount.set(p, 0));

  if (uniquePages.length === 0) {
    return { rows, perPageCount };
  }

  let firstError: string | undefined;
  const totalBatches = Math.ceil(uniquePages.length / GEMINI_BATCH_SIZE);

  for (let b = 0; b < totalBatches; b++) {
    const batchPages = uniquePages.slice(b * GEMINI_BATCH_SIZE, (b + 1) * GEMINI_BATCH_SIZE);
    onProgress?.({
      current: b + 1,
      total: totalBatches,
      message: `Respaldo Gemini: leyendo pág. ${batchPages.join(', ')} (lote ${b + 1}/${totalBatches})...`,
    });

    const payloadPages: Array<{ pageNum: number; mimeType: string; data: string }> = [];
    for (const p of batchPages) {
      try {
        const dataUrl = await renderPdfPageThumbnail(pdfDoc, p, 1400, 0.82);
        const decoded = dataUrlToBase64(dataUrl);
        if (decoded) {
          payloadPages.push({
            pageNum: p,
            mimeType: decoded.mimeType,
            data: decoded.data,
          });
        }
      } catch {
        // skip individual render errors
      }
    }

    if (payloadPages.length === 0) continue;

    try {
      const response = await fetch('/api/gemini/extract-proforma-pages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pages: payloadPages,
          defaultAmbiente,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as {
        items?: Array<{
          paginaOrigen?: number;
          ambiente?: string;
          codigo?: string;
          descripcion?: string;
          acabado?: string;
          cantidad?: number;
          precioListaUsd?: number;
          needsReview?: boolean;
          reviewReason?: string;
        }>;
        error?: string;
      };

      if (!response.ok) {
        const msg = body?.error || `Error del servidor Gemini (HTTP ${response.status}).`;
        firstError = firstError ?? msg;
        continue;
      }

      const items = Array.isArray(body?.items) ? body.items : [];
      items.forEach((it, idx) => {
        const pageNum = Number.isInteger(it.paginaOrigen) ? Number(it.paginaOrigen) : batchPages[0];
        const rawCodigo = String(it.codigo ?? '').trim().toUpperCase() || `ITEM-${idx + 1}`;
        const rawDesc = String(it.descripcion ?? '').trim();
        let qty = Math.max(0, Number(it.cantidad) || 0);
        const qtyInDesc = rawDesc.match(/(?<![A-Za-z0-9])(?:qty|q\.?ty|quantity|cant(?:idad)?|qta)\s*(?:[:.#=\-]\s*|\s+)(\d{1,4})(?![A-Za-z0-9])/i);
        if (qtyInDesc?.[1]) {
          const parsedQty = Number.parseInt(qtyInDesc[1], 10);
          if (Number.isFinite(parsedQty) && parsedQty > 0 && (qty <= 1 || !qty)) {
            qty = parsedQty;
          }
        }
        qty = qty > 0 ? Math.round(qty) : 1;

        const price = Math.max(0, Number(it.precioListaUsd) || 0);
        let acabado = String(it.acabado ?? '').trim();
        if (!acabado) {
          const detected = detectFinishInText(rawDesc, { skipIfRoughIn: true });
          if (detected) acabado = detected.finish;
        } else if (isRoughInItem(`${rawDesc} ${acabado}`)) {
          acabado = '';
        }
        const cleanedDesc =
          cleanExtractedDescriptionNoise(rawDesc, rawCodigo, acabado) || rawCodigo;

        const row: ExtractedProformaRow = {
          id: `ext-gem-${pageNum}-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          ambiente: String(it.ambiente ?? '').trim() || defaultAmbiente,
          codigo: rawCodigo,
          descripcion: cleanedDesc,
          acabado,
          cantidad: qty,
          precioListaUsd: round2(price),
          paginaOrigen: pageNum,
          margenPct: 0,
          fleteUsd: 0,
          otrosUsd: 0,
          needsReview: Boolean(it.needsReview) || price <= 0 || qty <= 0,
          reviewReason:
            String(it.reviewReason ?? '').trim() ||
            (price <= 0 ? 'Precio faltante o en 0' : qty <= 0 ? 'Cantidad dudosa' : ''),
          source: 'gemini',
        };
        rows.push(row);
        perPageCount.set(pageNum, (perPageCount.get(pageNum) ?? 0) + 1);
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con el respaldo Gemini en el servidor.';
      firstError = firstError ?? msg;
    }
  }

  return { rows, perPageCount, error: firstError };
}

export async function extractThirdPartyProformaLines(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  fromPage: number,
  toPage: number,
  onProgress?: (p: PdfExtractionProgress) => void,
  options?: { autoGeminiFallback?: boolean }
): Promise<ExtractionResult> {
  const start = Math.max(1, Math.min(fromPage, pdfDoc.numPages));
  const end = Math.max(start, Math.min(toPage, pdfDoc.numPages));
  const total = end - start + 1;
  const autoGeminiFallback = options?.autoGeminiFallback !== false;

  const state: ParserState = {
    currentAmbiente: 'General',
    activeCols: null,
    runningItemCount: 0,
  };

  const rows: ExtractedProformaRow[] = [];
  const diagnostics: PageExtractionDiagnostic[] = [];
  const lowTextPages: number[] = [];

  for (let pageNum = start; pageNum <= end; pageNum++) {
    onProgress?.({
      current: pageNum - start + 1,
      total,
      message: `Analizando texto de página ${pageNum} de ${end}...`,
    });

    const page = await pdfDoc.getPage(pageNum);
    const content = await page.getTextContent();
    const lines = extractVisualLinesFromTextItems(content.items);
    const charCount = lines.reduce((sum, l) => sum + l.text.length, 0);

    const candidates = parseVisualLinesToProformaCandidates(lines, pageNum, state);
    candidates.forEach((cand, idx) => {
      rows.push({
        id: `ext-${pageNum}-${rows.length + idx + 1}-${Math.random().toString(36).slice(2, 6)}`,
        ambiente: cand.ambiente,
        codigo: cand.codigo,
        descripcion: cand.descripcion,
        acabado: cand.acabado,
        cantidad: cand.cantidad,
        precioListaUsd: cand.precioListaUsd,
        paginaOrigen: cand.paginaOrigen,
        margenPct: 0,
        fleteUsd: 0,
        otrosUsd: 0,
        needsReview: cand.needsReview,
        reviewReason: cand.reviewReason || undefined,
        source: 'pdfjs',
      });
    });

    const lowText =
      charCount < LOW_TEXT_CHAR_THRESHOLD ||
      (candidates.length === 0 && charCount < LOW_TEXT_NO_CANDIDATE_THRESHOLD);

    if (lowText) {
      lowTextPages.push(pageNum);
    }

    diagnostics.push({
      pageNum,
      charCount,
      lineCount: lines.length,
      candidateCount: candidates.length,
      source: candidates.length > 0 ? 'pdfjs' : 'none',
      lowText,
      status: candidates.length > 0 ? 'ok' : lowText ? 'low_text' : 'empty',
      note: lowText
        ? charCount === 0
          ? 'Sin texto embebido'
          : 'Poco texto útil'
        : candidates.length === 0
          ? 'Sin candidatos de ítem'
          : undefined,
    });
  }

  let geminiError: string | undefined;
  const geminiPagesUsed: number[] = [];

  if (autoGeminiFallback && lowTextPages.length > 0) {
    const gemRes = await extractPagesWithGemini(
      pdfDoc,
      lowTextPages,
      state.currentAmbiente || 'General',
      onProgress
    );
    geminiError = gemRes.error;

    if (gemRes.rows.length > 0) {
      // Remove any noisy pdf.js stubs on pages that Gemini actually extracted cleanly,
      // keeping rows sorted by page order.
      const geminiSuccessfulPages = new Set<number>();
      gemRes.perPageCount.forEach((cnt, p) => {
        if (cnt > 0) geminiSuccessfulPages.add(p);
      });

      const keptPdfRows = rows.filter((r) => !geminiSuccessfulPages.has(r.paginaOrigen));
      const merged = [...keptPdfRows, ...gemRes.rows].sort(
        (a, b) => a.paginaOrigen - b.paginaOrigen
      );
      rows.length = 0;
      rows.push(...merged);
    }

    lowTextPages.forEach((p) => {
      const diag = diagnostics.find((d) => d.pageNum === p);
      if (!diag) return;
      const gCount = gemRes.perPageCount.get(p) ?? 0;
      if (gCount > 0) {
        geminiPagesUsed.push(p);
        diag.candidateCount = gCount;
        diag.source = 'gemini';
        diag.status = 'gemini_ok';
        diag.note = `Extraído con respaldo Gemini (${gCount} ítem${gCount === 1 ? '' : 's'})`;
      } else if (gemRes.error) {
        diag.status = 'gemini_error';
        diag.note = 'Error al ejecutar respaldo Gemini';
      } else {
        diag.note = 'Revisada con Gemini (0 ítems cotizados)';
      }
    });
  }

  return {
    rows,
    diagnostics,
    geminiError,
    geminiPagesUsed,
  };
}

export async function matchImagesFromPdfByCode(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  rows: ExtractedProformaRow[],
  excludedFrom: number,
  excludedTo: number,
  onProgress?: (p: PdfExtractionProgress) => void
): Promise<{
  updatedRows: ExtractedProformaRow[];
  matchedCount: number;
  scannedPages: number;
}> {
  const candidates = rows
    .filter((r) => !r.imagenUrl && r.codigo.trim().length >= 3 && !/^ITEM-\d+$/i.test(r.codigo.trim()))
    .map((r) => ({ id: r.id, codeNorm: r.codigo.trim().toUpperCase() }));

  if (candidates.length === 0) {
    return { updatedRows: rows, matchedCount: 0, scannedPages: 0 };
  }

  const outsidePages: number[] = [];
  const insidePages: number[] = [];
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    if (p < excludedFrom || p > excludedTo) outsidePages.push(p);
    else insidePages.push(p);
  }
  const scanOrder = outsidePages.length > 0 ? outsidePages : insidePages;

  const matchedByRowId = new Map<string, { imagenUrl: string; imagenRef: string }>();
  const thumbCache = new Map<number, string>();

  for (let i = 0; i < scanOrder.length; i++) {
    const pageNum = scanOrder[i];
    onProgress?.({
      current: i + 1,
      total: scanOrder.length,
      message: `Buscando códigos e imágenes en página ${pageNum}...`,
    });

    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    const pageTextUpper = textContent.items
      .map((it) => (it && typeof it === 'object' && 'str' in it ? String((it as { str?: string }).str ?? '') : ''))
      .join(' ')
      .toUpperCase();

    const hits = candidates.filter((c) => {
      if (matchedByRowId.has(c.id)) return false;
      const escaped = c.codeNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^A-Z0-9])${escaped}(?:$|[^A-Z0-9])`);
      return re.test(pageTextUpper);
    });

    if (hits.length === 0) continue;

    let thumb = thumbCache.get(pageNum);
    if (!thumb) {
      thumb = await renderPdfPageThumbnail(pdfDoc, pageNum, 520, 0.78);
      thumbCache.set(pageNum, thumb);
    }
    if (!thumb) continue;

    for (const hit of hits) {
      matchedByRowId.set(hit.id, {
        imagenUrl: thumb,
        imagenRef: `Pág. ${pageNum}`,
      });
    }
  }

  const updatedRows = rows.map((row) => {
    const match = matchedByRowId.get(row.id);
    return match ? { ...row, imagenUrl: match.imagenUrl, imagenRef: match.imagenRef } : row;
  });

  return {
    updatedRows,
    matchedCount: matchedByRowId.size,
    scannedPages: scanOrder.length,
  };
}

export function exportExtractedRowsToXlsx(
  rows: ExtractedProformaRow[],
  sourceFileName?: string
): void {
  const headers = [
    'Codigo',
    'Descripcion',
    'Ambiente',
    'Acabado',
    'Cantidad',
    'Precio_Proveedor_USD',
    'Imagen_Ref',
    'Margen_%',
    'Flete_USD',
    'Otros_USD',
    'Precio_Venta_USD',
  ];

  const aoa: unknown[][] = [headers];
  rows.forEach((row) => {
    const driveOrHttpImg =
      row.imagenUrl && /^https?:\/\//i.test(row.imagenUrl.trim())
        ? row.imagenUrl.trim()
        : row.imagenRef && /^https?:\/\//i.test(row.imagenRef.trim())
          ? row.imagenRef.trim()
          : '';
    const imagenRefCell =
      driveOrHttpImg ||
      row.imagenRef ||
      (row.imagenUrl ? `Pág. ${row.paginaOrigen}` : '');

    const cleanFinish = row.acabado.trim();
    const finishImgUrl =
      row.acabadoImagen && /^https?:\/\//i.test(row.acabadoImagen.trim())
        ? row.acabadoImagen.trim()
        : '';
    const acabadoCell =
      cleanFinish && finishImgUrl
        ? `${cleanFinish} | ${finishImgUrl}`
        : finishImgUrl || cleanFinish;

    aoa.push([
      row.codigo,
      row.descripcion,
      row.ambiente,
      acabadoCell,
      Number(row.cantidad) || 0,
      round2(Number(row.precioListaUsd) || 0),
      imagenRefCell,
      Number(row.margenPct) || 0,
      round2(Number(row.fleteUsd) || 0),
      round2(Number(row.otrosUsd) || 0),
      computeRowSaleTotalUsd(row),
    ]);
  });

  const ws = XLSX.utils.aoa_to_sheet(aoa);

  rows.forEach((row, idx) => {
    const excelRow = idx + 2;
    const cellAddr = XLSX.utils.encode_cell({ r: excelRow - 1, c: 10 });
    const saleVal = computeRowSaleTotalUsd(row);
    ws[cellAddr] = {
      t: 'n',
      f: `ROUND((E${excelRow}*F${excelRow})*(1+H${excelRow}/100)+I${excelRow}+J${excelRow},2)`,
      v: saleVal,
      z: '#,##0.00',
    };
  });

  const totalRowIdx = rows.length + 2;
  const grandTotal = round2(rows.reduce((s, r) => s + computeRowSaleTotalUsd(r), 0));
  const totalLabelAddr = XLSX.utils.encode_cell({ r: totalRowIdx - 1, c: 0 });
  const totalValAddr = XLSX.utils.encode_cell({ r: totalRowIdx - 1, c: 10 });
  ws[totalLabelAddr] = { t: 's', v: 'TOTAL' };
  ws[totalValAddr] = {
    t: 'n',
    f: `SUM(K2:K${Math.max(2, rows.length + 1)})`,
    v: grandTotal,
    z: '#,##0.00',
  };

  ws['!ref'] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: totalRowIdx - 1, c: headers.length - 1 },
  });

  ws['!cols'] = [
    { wch: 16 },
    { wch: 44 },
    { wch: 18 },
    { wch: 20 },
    { wch: 10 },
    { wch: 20 },
    { wch: 18 },
    { wch: 11 },
    { wch: 13 },
    { wch: 13 },
    { wch: 18 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, DEFAULT_IMPORT_SHEET_NAME);

  const safeBase = (sourceFileName || 'proforma_terceros')
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 48);
  XLSX.writeFile(wb, `${safeBase}_OLMO.xlsx`);
}

export interface ReimportedXlsxResult extends GoogleSheetsImportResult {
  embeddedImagesCount: number;
  skuFallbackMatchedCount: number;
  headerRowIndex: number;
  warnings: string[];
}

export async function reimportAdjustedXlsx(
  file: File
): Promise<ReimportedXlsxResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    const targetName = wb.SheetNames[0];
    if (!targetName) {
      throw new Error('El archivo CSV no contiene hojas válidas.');
    }
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[targetName], {
      header: 1,
      defval: '',
      raw: false,
    });
    const parsed = parseProductMatrix(matrix, targetName);
    return {
      ...parsed,
      embeddedImagesCount: 0,
      skuFallbackMatchedCount: 0,
      headerRowIndex: 0,
      warnings: [],
    };
  }

  const parsed = await parseXlsxWithImages(file, {
    preferredSheetNames: [DEFAULT_IMPORT_SHEET_NAME],
    fileName: file.name,
    includeSkuFallback: true,
  });

  if (parsed.items.length === 0) {
    throw new Error(
      parsed.warnings[0] ||
        'No se detectaron líneas de producto válidas en el archivo Excel.'
    );
  }

  const items: ProductLineItem[] = parsed.items.map((row, idx) => ({
    id: `xlsx-reimp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    producto: row.codigo || `ITEM-${idx + 1}`,
    descripcion: row.descripcion,
    cantidad: row.cantidad > 0 ? row.cantidad : 1,
    unidad: row.unidad || 'und(s)',
    valor: round2(row.valor),
    valorUnitario:
      row.valorUnitario > 0
        ? round2(row.valorUnitario)
        : row.cantidad > 0
          ? round2(row.valor / row.cantidad)
          : round2(row.valor),
    cantidadUnlocked: true,
    ...(row.espacio ? { espacio: row.espacio } : {}),
    ...(row.acabado ? { acabado: row.acabado } : {}),
    ...(row.acabadoImagen ? { acabadoImagen: row.acabadoImagen } : {}),
    ...(row.imagenUrl ? { imagen: row.imagenUrl } : {}),
  }));

  return {
    items,
    ignoredCount: parsed.ignoredCount,
    sheetNameUsed: parsed.sheetNameUsed,
    embeddedImagesCount: parsed.embeddedImagesCount,
    skuFallbackMatchedCount: parsed.skuFallbackMatchedCount,
    headerRowIndex: parsed.headerRowIndex,
    warnings: parsed.warnings,
  };
}

export function convertExtractedRowsToProformaItems(
  rows: ExtractedProformaRow[]
): ProductLineItem[] {
  return rows.map((row, idx) => {
    const qty = Math.max(1, Number(row.cantidad) || 1);
    const total = computeRowSaleTotalUsd(row);
    return {
      id: `ext-item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      producto: row.codigo.trim() || `ITEM-${idx + 1}`,
      descripcion: row.descripcion.trim(),
      cantidad: qty,
      unidad: 'und(s)',
      valor: total,
      valorUnitario: qty > 0 ? round2(total / qty) : total,
      cantidadUnlocked: true,
      ...(row.ambiente.trim() ? { espacio: row.ambiente.trim() } : {}),
      ...(row.acabado.trim() ? { acabado: row.acabado.trim() } : {}),
      ...(row.acabadoImagen?.trim() ? { acabadoImagen: row.acabadoImagen.trim() } : {}),
      ...(row.imagenUrl ? { imagen: row.imagenUrl } : {}),
    };
  });
}
