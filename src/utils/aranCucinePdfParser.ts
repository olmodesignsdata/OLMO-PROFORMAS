import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { CostoModuloRecord, ModuloComponente } from '../types/proforma';
import {
  DEFAULT_FACTOR_MODULACION,
  DEFAULT_LINEA_MODULACION,
  getDefaultVigencia,
  isIvaLine,
  parseLocaleNumber,
  ParsedAranworldResult,
  repairAranworldText,
  sanitizeLineaName,
  sumComponentesTotals,
} from './aranworldParser';

// Configure pdf.js worker bundled by Vite
try {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
} catch {
  // Ignore if worker configuration is restricted in current runtime
}

export interface ParsedAranCucinePdfResult extends ParsedAranworldResult {
  codClienteListino: string;
  fechaDocumento: string;
  operatoreEmail: string;
  imagenExtraidaPdf: boolean;
  dettaglioPageNum: number | null;
  totalPages: number;
}

interface PositionedToken {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface VisualLine {
  y: number;
  tokens: PositionedToken[];
  text: string;
}

const FOOTER_NOISE_PATTERNS = [
  /\bpage\s+\d+\s+of\s+\d+\b/i,
  /\bp[aá]gina\s+\d+\s+de\s+\d+\b/i,
  /\bpagina\s+\d+\s+di\s+\d+\b/i,
  /file:\/\/\/[^\s]*/i,
  /[a-z]:\\evolution\\/i,
  /\/evolution\//i,
];

const DIMENSION_RE =
  /\b\d{2,4}(?:[.,]\d+)?\s*[xX×]\s*\d{2,4}(?:[.,]\d+)?(?:\s*[xX×]\s*\d{2,4}(?:[.,]\d+)?)?\b/;

const NUMERIC_TOKEN_RE = /^[+-]?(?:\d{1,3}(?:[.,]\d{3})+|\d+)?(?:[.,]\d+)?$/;

function roundTo(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * f) / f;
}

function isFooterOrPrintLine(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (FOOTER_NOISE_PATTERNS.some((re) => re.test(t))) return true;
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d{2}/.test(t) && t.length < 28) {
    return true;
  }
  return false;
}

function cleanFooterArtifacts(text: string): string {
  let out = text;
  for (const re of FOOTER_NOISE_PATTERNS) {
    out = out.replace(new RegExp(re.source, 'gi'), '');
  }
  return out.replace(/\s+/g, ' ').trim();
}

function buildVisualLines(tokens: PositionedToken[], yTolerance = 4.5): VisualLine[] {
  if (tokens.length === 0) return [];
  const sorted = [...tokens].sort((a, b) => {
    if (Math.abs(b.y - a.y) > yTolerance) return b.y - a.y;
    return a.x - b.x;
  });

  const groups: PositionedToken[][] = [];
  for (const tok of sorted) {
    const lastGroup = groups[groups.length - 1];
    if (!lastGroup) {
      groups.push([tok]);
      continue;
    }
    const avgY = lastGroup.reduce((s, t) => s + t.y, 0) / lastGroup.length;
    if (Math.abs(tok.y - avgY) <= yTolerance) {
      lastGroup.push(tok);
    } else {
      groups.push([tok]);
    }
  }

  return groups
    .map((group) => {
      const ordered = group.sort((a, b) => a.x - b.x);
      const avgY = ordered.reduce((s, t) => s + t.y, 0) / ordered.length;
      const text = ordered
        .map((t) => t.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      return { y: avgY, tokens: ordered, text };
    })
    .filter((line) => line.text.length > 0 && !isFooterOrPrintLine(line.text));
}

function extractValueAfterLabel(
  lines: VisualLine[],
  labelRe: RegExp,
  valueRe?: RegExp
): string {
  for (let i = 0; i < lines.length; i++) {
    const clean = cleanFooterArtifacts(lines[i].text);
    const m = clean.match(labelRe);
    if (!m) continue;
    const after = clean.slice((m.index ?? 0) + m[0].length).replace(/^[\s:=-]+/, '').trim();
    if (after) {
      if (!valueRe) return after;
      const vm = after.match(valueRe);
      if (vm?.[0]) return vm[0].trim();
    }
    // Check next line if value wraps underneath the label
    const next = lines[i + 1]?.text?.trim();
    if (next && !labelRe.test(next)) {
      if (!valueRe) return next;
      const vm = next.match(valueRe);
      if (vm?.[0]) return vm[0].trim();
    }
  }
  return '';
}

function extractPage1Header(
  page1Lines: VisualLine[],
  allLines: VisualLine[],
  tracker: Set<string>
): {
  catalogo: string;
  ordine: string;
  codClienteListino: string;
  fechaDocumento: string;
  operatoreEmail: string;
} {
  const scope = page1Lines.length > 0 ? page1Lines : allLines;
  const fullTextLines = [...scope, ...allLines];

  const catalogo = repairAranworldText(
    extractValueAfterLabel(
      fullTextLines,
      /\bcatalogo\b/i,
      /^[A-Z0-9][A-Z0-9\s_-]{1,36}/i
    ).split(/\b(?:ordine|data|cod\.?\s*cliente|operatore|email|mail)\b/i)[0] || '',
    tracker
  );

  const ordine = extractValueAfterLabel(
    fullTextLines,
    /\bordine\b/i,
    /^[A-Z0-9/_-]{1,24}/i
  );

  const codClienteListino = extractValueAfterLabel(
    fullTextLines,
    /\bcod\.?\s*cliente\s*\/?\s*listino\b|\bcod\.?\s*cliente\b/i,
    /^[A-Z0-9]+(?:\s*\/\s*[A-Z0-9]+)?/i
  ).replace(/\s+/g, '');

  const fechaDocumento = extractValueAfterLabel(
    fullTextLines,
    /\bdata\b/i,
    /\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/
  );

  let operatoreEmail = extractValueAfterLabel(
    fullTextLines,
    /\boperatore\s*\/?\s*e?-?mail\b|\boperatore\b/i
  ).split(/\b(?:cod\.?\s*cliente|catalogo|ordine|data|telefono|fax)\b/i)[0]?.trim() || '';

  if (!operatoreEmail || !operatoreEmail.includes('@')) {
    const emailLine = fullTextLines.find((l) =>
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(l.text)
    );
    const em = emailLine?.text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    if (em?.[0]) {
      operatoreEmail = operatoreEmail
        ? `${operatoreEmail} / ${em[0]}`
        : em[0];
    }
  }

  return {
    catalogo: catalogo || '',
    ordine: ordine || '',
    codClienteListino: codClienteListino || '',
    fechaDocumento: fechaDocumento || '',
    operatoreEmail: operatoreEmail || '',
  };
}

function extractTotaliImporteNetto(
  lines: VisualLine[]
): { importeNeto: number | null; ivaIgnorado: boolean } {
  let ivaIgnorado = false;
  let importeNeto: number | null = null;

  const totaliIdx = lines.findIndex((l) => /\btotali\b|\briepilogo\b/i.test(l.text));
  const search = totaliIdx >= 0 ? lines.slice(totaliIdx) : lines.slice(-35);

  for (const line of search) {
    const t = cleanFooterArtifacts(line.text);
    if (!t) continue;
    if (
      /\biva\b|\bi\.v\.a\b|importo\s+totale|totale\s+iva\s+inclusa|22\s*%/i.test(t) &&
      !/importo\s*netto|importe\s*neto/i.test(t)
    ) {
      ivaIgnorado = true;
      continue;
    }

    if (/importo\s*netto|importe\s*neto|totale\s*netto|totale\s*imponibile/i.test(t)) {
      if (importeNeto !== null) continue;
      // Pick the rightmost numeric value on the line (handles ".20", "212.2", "212,20", "€ 212.20")
      const afterNetto = t.replace(
        /^.*?(?:importo\s*netto|importe\s*neto|totale\s*netto|totale\s*imponibile)/i,
        ''
      );
      const numMatches = afterNetto.match(/[+-]?(?:\d{1,3}(?:[.,]\d{3})+|\d+)?[.,]\d+|\d+/g);
      if (numMatches && numMatches.length > 0) {
        const candidate = parseLocaleNumber(numMatches[numMatches.length - 1]);
        if (candidate !== null && candidate > 0) {
          importeNeto = candidate;
        }
      }
    }
  }

  return { importeNeto, ivaIgnorado };
}

interface PdfColBounds {
  codigo?: number;
  medidas?: number;
  descripcion?: number;
  peso?: number;
  volume?: number;
  colli?: number;
  qt?: number;
  prezzo?: number;
  totale?: number;
}

function detectPdfColumnBounds(line: VisualLine): PdfColBounds | null {
  const norm = line.text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const hitCount = [
    /\b(cod|codice|codigo|art)\b/.test(norm),
    /\b(peso|kg)\b/.test(norm),
    /\b(vol|volume|volumen|m3)\b/.test(norm),
    /\b(colli|bultos)\b/.test(norm),
    /\b(qt|qta|cant|qty)\b/.test(norm),
    /\b(prezzo|precio|price)\b/.test(norm),
    /\b(totale|total)\b/.test(norm),
  ].filter(Boolean).length;

  if (hitCount < 3) return null;

  const bounds: PdfColBounds = {};
  for (const tok of line.tokens) {
    const k = tok.str
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
    if (!k) continue;
    if (bounds.codigo === undefined && /^(cod|codice|codigo|art)/.test(k)) bounds.codigo = tok.x;
    else if (bounds.medidas === undefined && /^(mis|dim|dimension|medida)/.test(k)) bounds.medidas = tok.x;
    else if (bounds.descripcion === undefined && /^(desc|descrizione|descripcion)/.test(k)) bounds.descripcion = tok.x;
    else if (bounds.peso === undefined && /^peso/.test(k)) bounds.peso = tok.x;
    else if (bounds.volume === undefined && /^vol/.test(k)) bounds.volume = tok.x;
    else if (bounds.colli === undefined && /^(colli|bulto)/.test(k)) bounds.colli = tok.x;
    else if (bounds.qt === undefined && /^(qt|qta|cant|qty)/.test(k)) bounds.qt = tok.x;
    else if (bounds.prezzo === undefined && /^(prezz|preci|price)/.test(k)) bounds.prezzo = tok.x;
    else if (bounds.totale === undefined && /^tot/.test(k)) bounds.totale = tok.x;
  }
  return bounds;
}

function isLikelyMainModuleCode(code: string, desc: string): boolean {
  const c = code.trim().toUpperCase();
  const d = desc.toLowerCase();
  if (!c) return false;
  if (
    /z[oó]calo|u[ñn]ero|zoccol|gola|accesori|accessori|piedin|clip|bisagr|cernier|tornill|staffa|perfil|profilo|manigli|tirador|coprifilo|barra/.test(
      d
    )
  ) {
    return false;
  }
  if (/^\d{3,5}(\.\d+)?[A-Z]?$/.test(c)) return false;
  if (/^[A-Z]{1,4}\d{2,4}[A-Z0-9-]*$/.test(c)) return true;
  return false;
}

function isPdfItemCode(tok: string): boolean {
  const c = tok.trim().toUpperCase();
  if (!c || c.length < 2 || c.length > 24) return false;
  if (
    /^(MODELLO|MOD|COD|CODICE|CODIGO|PESO|VOLUME|VOL|COLLI|QT|QTA|PREZZO|TOTALE|TOTAL|TOTALI|IVA|IMPORTO|CATALOGO|ORDINE|DATA|PAGE|PAGINA|DETTAGLIO|PREVENTIVO|POS|NOTE|NOTA|DIM|DIMENSIONI|MEDIDAS|EXTRA\d*)$/.test(
      c
    )
  ) {
    return false;
  }
  if (DIMENSION_RE.test(c)) return false;
  if (/^\d{1,3}$/.test(c)) return false;
  if (NUMERIC_TOKEN_RE.test(c) && !/^\d{3,5}\.\d{1,3}$/.test(c)) return false;
  // Valid ARAN codes: BB30S, 7900.04, 7980A, BL60D, etc.
  return /^[A-Z]{1,4}\d{2,4}[A-Z0-9.-]*$/.test(c) || /^\d{3,5}(?:\.\d{1,3})?[A-Z]?$/.test(c);
}

function parseNumericTailFromLine(
  line: VisualLine,
  bounds: PdfColBounds | null,
  startX: number
): {
  peso: number;
  volume: number;
  colli: number;
  qt: number;
  prezzo: number;
  totale: number;
  usedTokenSet: Set<PositionedToken>;
} {
  const usedTokenSet = new Set<PositionedToken>();
  const numTokens = line.tokens.filter((t) => {
    if (t.x < startX) return false;
    const clean = t.str.replace(/[€$]/g, '').trim();
    if (!clean) return false;
    if (!NUMERIC_TOKEN_RE.test(clean)) return false;
    return parseLocaleNumber(clean) !== null;
  });

  // If column header x-bounds were detected, snap tokens to the nearest numeric column!
  if (
    bounds &&
    (bounds.peso !== undefined ||
      bounds.volume !== undefined ||
      bounds.colli !== undefined ||
      bounds.qt !== undefined ||
      bounds.totale !== undefined)
  ) {
    const colEntries = (
      [
        ['peso', bounds.peso],
        ['volume', bounds.volume],
        ['colli', bounds.colli],
        ['qt', bounds.qt],
        ['prezzo', bounds.prezzo],
        ['totale', bounds.totale],
      ] as Array<[keyof typeof out, number | undefined]>
    ).filter((e): e is [keyof typeof out, number] => e[1] !== undefined);

    const out = { peso: 0, volume: 0, colli: 0, qt: 0, prezzo: 0, totale: 0 };
    for (const tok of numTokens) {
      let bestCol: keyof typeof out | null = null;
      let bestDist = Infinity;
      const tokCenter = tok.x + tok.w * 0.5;
      for (const [colName, colX] of colEntries) {
        const dist = Math.abs(tokCenter - colX);
        if (dist < bestDist && dist < 58) {
          bestDist = dist;
          bestCol = colName;
        }
      }
      if (bestCol) {
        const val = parseLocaleNumber(tok.str.replace(/[€$]/g, ''));
        if (val !== null) {
          out[bestCol] = val;
          usedTokenSet.add(tok);
        }
      }
    }
    if (out.qt <= 0) out.qt = 1;
    if (out.totale <= 0 && out.prezzo > 0) out.totale = out.prezzo * out.qt;
    return { ...out, usedTokenSet };
  }

  // Positional fallback from rightmost numeric tokens: [Peso, Volume, Colli, Qt, Prezzo, Totale]
  const vals = numTokens.map((t) => ({
    tok: t,
    val: parseLocaleNumber(t.str.replace(/[€$]/g, '')) ?? 0,
  }));
  const out = { peso: 0, volume: 0, colli: 0, qt: 1, prezzo: 0, totale: 0 };
  if (vals.length >= 6) {
    const tail = vals.slice(-6);
    out.peso = tail[0].val;
    out.volume = tail[1].val;
    out.colli = tail[2].val;
    out.qt = tail[3].val > 0 ? tail[3].val : 1;
    out.prezzo = tail[4].val;
    out.totale = tail[5].val;
    tail.forEach((v) => usedTokenSet.add(v.tok));
  } else if (vals.length === 5) {
    out.peso = vals[0].val;
    out.volume = vals[1].val;
    out.colli = vals[2].val;
    out.qt = vals[3].val > 0 ? vals[3].val : 1;
    out.totale = vals[4].val;
    out.prezzo = out.qt > 0 ? out.totale / out.qt : out.totale;
    vals.forEach((v) => usedTokenSet.add(v.tok));
  } else if (vals.length >= 1) {
    out.totale = vals[vals.length - 1].val;
    out.prezzo = out.totale;
    usedTokenSet.add(vals[vals.length - 1].tok);
    if (vals.length >= 2) {
      out.qt = vals[vals.length - 2].val > 0 ? vals[vals.length - 2].val : 1;
      usedTokenSet.add(vals[vals.length - 2].tok);
    }
    if (vals.length >= 3) {
      out.colli = vals[vals.length - 3].val;
      usedTokenSet.add(vals[vals.length - 3].tok);
    }
    if (vals.length >= 4) {
      out.volume = vals[vals.length - 4].val;
      usedTokenSet.add(vals[vals.length - 4].tok);
    }
  }
  return { ...out, usedTokenSet };
}

function parseDettaglioLines(
  lines: VisualLine[],
  tracker: Set<string>
): { modello: string; componentes: ModuloComponente[] } {
  let modello = '';
  let bounds: PdfColBounds | null = null;
  const componentes: ModuloComponente[] = [];

  for (const line of lines) {
    const cleanText = cleanFooterArtifacts(line.text);
    if (!cleanText) continue;
    if (/\btotali\b|\briepilogo\b/i.test(cleanText) && !/dettaglio/i.test(cleanText)) {
      break;
    }
    if (isIvaLine(cleanText)) continue;

    // Detect "Modello: Erika LPL" or inline model header
    const modMatch = cleanText.match(/\bmodello\s*[:=-]?\s*([A-Za-z0-9][A-Za-z0-9\s_-]{1,36})/i);
    if (modMatch?.[1]) {
      const candidate = repairAranworldText(
        modMatch[1].split(/\b(?:finitura|colore|ante|struttura|zoccolo|cod|peso|volume|colli)\b/i)[0],
        tracker
      );
      if (candidate && !/^(cod|codice|desc)/i.test(candidate)) {
        modello = candidate;
      }
      continue;
    }

    const maybeBounds = detectPdfColumnBounds(line);
    if (maybeBounds) {
      bounds = maybeBounds;
      continue;
    }

    // Find an article code token inside the row (BB30S, 7900.04, 7980A, etc.)
    const codeTokIdx = line.tokens.findIndex((t, idx) => idx <= 4 && isPdfItemCode(t.str));
    if (codeTokIdx === -1) {
      // Multi-line description continuation for the previous component
      if (
        componentes.length > 0 &&
        !/^(dettaglio|preventivo|intestazione|catalogo|ordine|cod\.?\s*cliente|operatore|data|page)/i.test(
          cleanText
        ) &&
        cleanText.length <= 80 &&
        !/^\d+[.,]\d+$/.test(cleanText)
      ) {
        const last = componentes[componentes.length - 1];
        const cont = repairAranworldText(cleanText, tracker);
        const dimInCont = cont.match(DIMENSION_RE);
        if (dimInCont && !last.dimensiones) {
          last.dimensiones = dimInCont[0].replace(/\s+/g, '');
        }
        if (cont && !last.descripcion.includes(cont)) {
          last.descripcion = `${last.descripcion} ${cont}`.replace(/\s+/g, ' ').trim();
        }
      }
      continue;
    }

    const codeTok = line.tokens[codeTokIdx];
    const codigo = repairAranworldText(codeTok.str, tracker).toUpperCase();

    // Determine numeric region start X so numeric tokens inside description aren't mistaken if bounds exist
    const firstNumericColX = bounds
      ? Math.min(
          ...[bounds.peso, bounds.volume, bounds.colli, bounds.qt, bounds.prezzo, bounds.totale].filter(
            (v): v is number => v !== undefined
          )
        )
      : Number.POSITIVE_INFINITY;
    const numericStartX = Number.isFinite(firstNumericColX)
      ? Math.max(codeTok.x + codeTok.w, firstNumericColX - 42)
      : codeTok.x + codeTok.w;

    const nums = parseNumericTailFromLine(line, bounds, numericStartX);

    // Build description & dimensions from non-numeric tokens after codeTok
    let dimensiones = '';
    const descParts: string[] = [];
    for (let i = codeTokIdx + 1; i < line.tokens.length; i++) {
      const tok = line.tokens[i];
      if (nums.usedTokenSet.has(tok)) continue;
      const cleanTok = repairAranworldText(tok.str, tracker);
      if (!cleanTok) continue;
      const dimMatch = cleanTok.match(DIMENSION_RE);
      if (dimMatch && !dimensiones) {
        dimensiones = dimMatch[0].replace(/\s+/g, '');
        const rest = cleanTok.replace(dimMatch[0], '').trim();
        if (rest) descParts.push(rest);
      } else {
        descParts.push(cleanTok);
      }
    }

    const descripcion = repairAranworldText(descParts.join(' '), tracker);

    // Capture physical/price values strictly when row actually looks like a real component
    const hasRealSignal =
      Boolean(dimensiones) ||
      nums.peso > 0 ||
      nums.volume > 0 ||
      nums.colli > 0 ||
      nums.totale > 0 ||
      descripcion.length >= 3;

    if (!hasRealSignal) continue;

    componentes.push({
      id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      codigo,
      descripcion: descripcion || codigo,
      ...(dimensiones ? { dimensiones } : {}),
      cantidad: roundTo(nums.qt > 0 ? nums.qt : 1, 2),
      pesoKg: roundTo(Math.max(0, nums.peso), 3),
      volumenM3: roundTo(Math.max(0, nums.volume), 5),
      bultos: roundTo(Math.max(0, nums.colli), 2),
      ...(nums.totale > 0 ? { importeNeto: roundTo(nums.totale, 2) } : {}),
    });
  }

  return { modello, componentes };
}

function trimCanvasWhiteMargins(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext('2d');
  if (!ctx) return source;
  const { width, height } = source;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      // Non-white pixel threshold
      if (a > 20 && (r < 245 || g < 245 || b < 245)) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return source;
  const pad = 12;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const octx = out.getContext('2d');
  if (!octx) return source;
  octx.fillStyle = '#FFFFFF';
  octx.fillRect(0, 0, sw, sh);
  octx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

function encodeCompactJpeg(canvas: HTMLCanvasElement, maxDim = 480): string {
  const scale = Math.min(1, maxDim / Math.max(canvas.width, canvas.height));
  const targetW = Math.max(1, Math.round(canvas.width * scale));
  const targetH = Math.max(1, Math.round(canvas.height * scale));
  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const ctx = out.getContext('2d');
  if (!ctx) return '';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(canvas, 0, 0, targetW, targetH);
  let dataUrl = out.toDataURL('image/jpeg', 0.72);
  if (dataUrl.length > 36_000) {
    dataUrl = out.toDataURL('image/jpeg', 0.52);
  }
  return dataUrl;
}

function drawPdfImageObjToCanvas(imgObj: unknown): HTMLCanvasElement | null {
  if (!imgObj || typeof imgObj !== 'object') return null;
  const obj = imgObj as {
    width?: number;
    height?: number;
    data?: Uint8ClampedArray | Uint8Array;
    bitmap?: ImageBitmap;
  };
  const width = obj.width ?? obj.bitmap?.width ?? 0;
  const height = obj.height ?? obj.bitmap?.height ?? 0;
  if (width < 48 || height < 48) return null;
  const ratio = width / height;
  if (ratio > 6 || ratio < 0.16) return null;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (obj.bitmap) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(obj.bitmap, 0, 0);
    return canvas;
  }

  if (obj.data && obj.data.length > 0) {
    const pixelCount = width * height;
    const rgba = new Uint8ClampedArray(pixelCount * 4);
    if (obj.data.length === pixelCount * 4) {
      rgba.set(obj.data);
    } else if (obj.data.length === pixelCount * 3) {
      for (let i = 0, j = 0; i < obj.data.length; i += 3, j += 4) {
        rgba[j] = obj.data[i];
        rgba[j + 1] = obj.data[i + 1];
        rgba[j + 2] = obj.data[i + 2];
        rgba[j + 3] = 255;
      }
    } else if (obj.data.length === pixelCount) {
      for (let i = 0, j = 0; i < obj.data.length; i++, j += 4) {
        const g = obj.data[i];
        rgba[j] = g;
        rgba[j + 1] = g;
        rgba[j + 2] = g;
        rgba[j + 3] = 255;
      }
    } else {
      return null;
    }
    ctx.putImageData(new ImageData(rgba, width, height), 0, 0);
    return canvas;
  }

  return null;
}

/**
 * Extracts an embedded technical drawing image from the DETTAGLIO PREVENTIVO PDF page,
 * or falls back to rendering & cropping the drawing area near the Modello header.
 */
async function extractModuleImageFromPdfPage(
  page: pdfjsLib.PDFPageProxy,
  pageLines: VisualLine[]
): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;

  // 1) Try embedded image XObjects first
  try {
    const opList = await page.getOperatorList();
    const candidates: Array<{ canvas: HTMLCanvasElement; area: number }> = [];

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      if (fn === pdfjsLib.OPS.paintInlineImageXObject) {
        const c = drawPdfImageObjToCanvas(opList.argsArray[i]?.[0]);
        if (c) candidates.push({ canvas: c, area: c.width * c.height });
      } else if (fn === pdfjsLib.OPS.paintImageXObject) {
        const objId = opList.argsArray[i]?.[0];
        if (typeof objId === 'string') {
          try {
            const imgObj = page.objs.has(objId)
              ? page.objs.get(objId)
              : null;
            const c = drawPdfImageObjToCanvas(imgObj);
            if (c) candidates.push({ canvas: c, area: c.width * c.height });
          } catch {
            // Skip unreadable image object
          }
        }
      }
    }

    if (candidates.length > 0) {
      // Pick the largest reasonable technical drawing image (skipping full-page watermarks)
      const viewport = page.getViewport({ scale: 1 });
      const pageArea = viewport.width * viewport.height;
      const filtered = candidates
        .filter((c) => c.area < pageArea * 0.65)
        .sort((a, b) => b.area - a.area);
      const best = filtered[0] ?? candidates[0];
      const trimmed = trimCanvasWhiteMargins(best.canvas);
      const encoded = encodeCompactJpeg(trimmed, 480);
      if (encoded) return encoded;
    }
  } catch {
    // Fall through to rendered crop
  }

  // 2) Fallback: render the page and crop the drawing zone near "Modello" / "DETTAGLIO PREVENTIVO"
  try {
    const scale = 2.0;
    const viewport = page.getViewport({ scale });
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = Math.max(1, Math.floor(viewport.width));
    fullCanvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = fullCanvas.getContext('2d');
    if (!ctx) return undefined;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);

    await page.render({
      canvas: fullCanvas,
      canvasContext: ctx,
      viewport,
    }).promise;

    // Locate Modello / DETTAGLIO PREVENTIVO line in PDF coordinates (bottom-left origin)
    const modelloLine = pageLines.find((l) => /\bmodello\b/i.test(l.text));
    const dettaglioLine = pageLines.find((l) =>
      /dettaglio\s+preventivo/i.test(l.text)
    );
    const anchorY = modelloLine?.y ?? dettaglioLine?.y;
    const pageH = viewport.height / scale;

    let cropTopPx = Math.floor(fullCanvas.height * 0.14);
    let cropHeightPx = Math.floor(fullCanvas.height * 0.34);
    if (anchorY !== undefined) {
      const topPdfY = Math.max(0, pageH - anchorY);
      cropTopPx = Math.max(0, Math.floor((topPdfY - 12) * scale));
      cropHeightPx = Math.min(
        fullCanvas.height - cropTopPx,
        Math.floor(240 * scale)
      );
    }

    const cropLeftPx = Math.floor(fullCanvas.width * 0.04);
    const cropWidthPx = Math.floor(fullCanvas.width * 0.44);

    if (cropWidthPx <= 40 || cropHeightPx <= 40) return undefined;

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = cropWidthPx;
    cropCanvas.height = cropHeightPx;
    const cctx = cropCanvas.getContext('2d');
    if (!cctx) return undefined;
    cctx.fillStyle = '#FFFFFF';
    cctx.fillRect(0, 0, cropWidthPx, cropHeightPx);
    cctx.drawImage(
      fullCanvas,
      cropLeftPx,
      cropTopPx,
      cropWidthPx,
      cropHeightPx,
      0,
      0,
      cropWidthPx,
      cropHeightPx
    );

    const trimmed = trimCanvasWhiteMargins(cropCanvas);
    const encoded = encodeCompactJpeg(trimmed, 480);
    return encoded || undefined;
  } catch {
    return undefined;
  }
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo leer el archivo PDF.'));
      }
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error('Error al leer el PDF.'));
    reader.readAsArrayBuffer(file);
  });
}

export async function parseAranCucinePdfFile(
  file: File,
  preferredLinea?: string
): Promise<ParsedAranCucinePdfResult> {
  const reparaciones = new Set<string>();
  const warnings: string[] = [];

  const buffer = await readFileAsArrayBuffer(file);
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const pdfDoc = await loadingTask.promise;

  const pageLinesList: VisualLine[][] = [];
  for (let p = 1; p <= pdfDoc.numPages; p++) {
    const page = await pdfDoc.getPage(p);
    const content = await page.getTextContent();
    const tokens: PositionedToken[] = [];
    for (const rawItem of content.items) {
      if (!('str' in rawItem) || !rawItem.str?.trim()) continue;
      const tr = rawItem.transform;
      tokens.push({
        str: rawItem.str.trim(),
        x: tr[4] ?? 0,
        y: tr[5] ?? 0,
        w: rawItem.width ?? 0,
        h: rawItem.height ?? 10,
      });
    }
    pageLinesList.push(buildVisualLines(tokens));
  }

  const allLines = pageLinesList.flat();
  const page1Lines = pageLinesList[0] ?? [];

  const header = extractPage1Header(page1Lines, allLines, reparaciones);

  // Locate DETTAGLIO PREVENTIVO page (typically Page 3, works on any page)
  let dettaglioPageIdx = pageLinesList.findIndex((lines) =>
    lines.some((l) => /dettaglio\s+preventivo/i.test(l.text))
  );
  if (dettaglioPageIdx === -1 && pageLinesList.length >= 3) {
    dettaglioPageIdx = 2; // Default to Page 3 per ARAN CUCINE layout
  } else if (dettaglioPageIdx === -1) {
    dettaglioPageIdx = 0;
  }

  // Locate TOTALI page (typically Page 4, works on any page)
  const totaliPageIdx = pageLinesList.findIndex((lines) =>
    lines.some((l) => /\btotali\b|\bimporto\s+netto\b/i.test(l.text))
  );
  const totaliLines =
    totaliPageIdx >= 0 ? pageLinesList[totaliPageIdx] : allLines;

  const { importeNeto: importeNetoTotali, ivaIgnorado } =
    extractTotaliImporteNetto(totaliLines);

  // Parse DETTAGLIO PREVENTIVO rows (starting at dettaglioPageIdx, stopping if TOTALI appears)
  const dettaglioSlice: VisualLine[] = [];
  for (let p = dettaglioPageIdx; p < pageLinesList.length; p++) {
    const lines = pageLinesList[p];
    const hasTotaliHere = p > dettaglioPageIdx && lines.some((l) => /\btotali\b/i.test(l.text));
    if (hasTotaliHere) break;
    dettaglioSlice.push(...lines);
  }

  const detStartIdx = dettaglioSlice.findIndex((l) =>
    /dettaglio\s+preventivo/i.test(l.text)
  );
  const { modello, componentes } = parseDettaglioLines(
    detStartIdx >= 0 ? dettaglioSlice.slice(detStartIdx + 1) : dettaglioSlice,
    reparaciones
  );

  // Automatically extract or crop the module technical drawing from DETTAGLIO PREVENTIVO page
  let extractedImageUrl: string | undefined;
  try {
    const detPage = await pdfDoc.getPage(dettaglioPageIdx + 1);
    extractedImageUrl = await extractModuleImageFromPdfPage(
      detPage,
      pageLinesList[dettaglioPageIdx] ?? []
    );
  } catch {
    extractedImageUrl = undefined;
  }

  const lineaLabel = modello || header.catalogo || DEFAULT_LINEA_MODULACION;
  const linea = preferredLinea?.trim()
    ? sanitizeLineaName(preferredLinea)
    : sanitizeLineaName(modello || DEFAULT_LINEA_MODULACION);

  // Group into main module(s) + secondary components
  const groups: Array<{
    main: ModuloComponente;
    children: ModuloComponente[];
  }> = [];

  const hasChildRows = componentes.some(
    (c) => !isLikelyMainModuleCode(c.codigo, c.descripcion)
  );

  for (const comp of componentes) {
    const looksMain = isLikelyMainModuleCode(comp.codigo, comp.descripcion);
    if (groups.length === 0) {
      groups.push({ main: comp, children: [] });
    } else if (looksMain && hasChildRows) {
      groups.push({ main: comp, children: [] });
    } else {
      groups[groups.length - 1].children.push(comp);
    }
  }

  const vigencia = getDefaultVigencia();
  const factor = DEFAULT_FACTOR_MODULACION;

  const modulos: CostoModuloRecord[] = groups.map((g, idx) => {
    const allComps = [g.main, ...g.children];
    const totals = sumComponentesTotals(allComps);

    let importeNeto = totals.importeNetoComponentes;
    if (
      groups.length === 1 &&
      importeNetoTotali !== null &&
      importeNetoTotali > 0
    ) {
      importeNeto = roundTo(importeNetoTotali, 2);
    } else if (
      importeNeto <= 0 &&
      importeNetoTotali !== null &&
      importeNetoTotali > 0
    ) {
      importeNeto = roundTo(importeNetoTotali / groups.length, 2);
    }

    const precioVenta = roundTo(importeNeto / factor, 2);
    const idModulo = `MOD-${g.main.codigo.replace(/[^A-Z0-9_-]/gi, '') || idx + 1}-${Date.now().toString(36).toUpperCase().slice(-5)}-${idx + 1}`;

    return {
      idModulo,
      linea,
      codigo: g.main.codigo,
      ...(g.main.dimensiones ? { dimensiones: g.main.dimensiones } : {}),
      descripcion: g.main.descripcion,
      catalogo: header.catalogo || lineaLabel || undefined,
      pedido: header.ordine || undefined,
      ...(header.codClienteListino
        ? { codClienteListino: header.codClienteListino }
        : {}),
      ...(header.fechaDocumento ? { fechaDocumento: header.fechaDocumento } : {}),
      ...(header.operatoreEmail ? { operatoreEmail: header.operatoreEmail } : {}),
      vigencia,
      factor,
      importeNeto,
      precioVenta,
      pesoTotalKg: totals.pesoTotalKg,
      volumenTotalM3: totals.volumenTotalM3,
      bultosTotal: totals.bultosTotal,
      ...(extractedImageUrl ? { imagenUrl: extractedImageUrl } : {}),
      componentes: allComps,
      fechaCreacion: new Date().toISOString(),
    };
  });

  if (modulos.length === 0) {
    warnings.push(
      'No se detectaron artículos dentro de DETTAGLIO PREVENTIVO. Revisa o completa los campos manualmente antes de guardar.'
    );
    const fallbackCode =
      file.name
        .replace(/\.[^.]+$/, '')
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 18) || 'MOD-PDF';
    const net = importeNetoTotali !== null ? roundTo(importeNetoTotali, 2) : 0;
    modulos.push({
      idModulo: `MOD-${fallbackCode}-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      linea,
      codigo: fallbackCode,
      descripcion: repairAranworldText(
        header.catalogo || file.name.replace(/\.[^.]+$/, ''),
        reparaciones
      ),
      catalogo: header.catalogo || undefined,
      pedido: header.ordine || undefined,
      ...(header.codClienteListino
        ? { codClienteListino: header.codClienteListino }
        : {}),
      ...(header.fechaDocumento ? { fechaDocumento: header.fechaDocumento } : {}),
      ...(header.operatoreEmail ? { operatoreEmail: header.operatoreEmail } : {}),
      vigencia,
      factor,
      importeNeto: net,
      precioVenta: roundTo(net / factor, 2),
      pesoTotalKg: 0,
      volumenTotalM3: 0,
      bultosTotal: 0,
      ...(extractedImageUrl ? { imagenUrl: extractedImageUrl } : {}),
      componentes: [],
      fechaCreacion: new Date().toISOString(),
    });
  } else if (importeNetoTotali === null) {
    warnings.push(
      'No se encontró IMPORTO NETTO en la sección TOTALI; se utilizó la suma neta de las líneas detectadas.'
    );
  }

  return {
    modulos,
    catalogo: header.catalogo || lineaLabel,
    pedido: header.ordine,
    codClienteListino: header.codClienteListino,
    fechaDocumento: header.fechaDocumento,
    operatoreEmail: header.operatoreEmail,
    lineaDetectada: linea,
    detectedEncoding: 'pdf',
    importeNetoRiepilogo: importeNetoTotali,
    lineasIgnoradas: 0,
    ivaIgnorado,
    reparaciones: Array.from(reparaciones),
    warnings,
    sourceFileName: file.name,
    imagenExtraidaPdf: Boolean(extractedImageUrl),
    dettaglioPageNum: dettaglioPageIdx + 1,
    totalPages: pdfDoc.numPages,
  };
}
