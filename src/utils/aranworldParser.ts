import * as XLSX from 'xlsx';
import { CostoModuloRecord, ModuloComponente } from '../types/proforma';

export const DEFAULT_LINEA_MODULACION = 'ERIKA_LPL';
export const DEFAULT_FACTOR_MODULACION = 1.98;

export type DetectedFileEncoding =
  | 'utf-16le'
  | 'utf-16be'
  | 'windows-1252'
  | 'utf-8'
  | 'xlsx'
  | 'pdf';

export interface ParsedAranworldResult {
  modulos: CostoModuloRecord[];
  catalogo: string;
  pedido: string;
  lineaDetectada: string;
  detectedEncoding: DetectedFileEncoding;
  importeNetoRiepilogo: number | null;
  lineasIgnoradas: number;
  ivaIgnorado: boolean;
  reparaciones: string[];
  warnings: string[];
  sourceFileName: string;
}

const NOISE_PATTERNS = [
  /var\s+sconto/i,
  /var\s+totaleimponibile/i,
  /\bvar\s+[a-z_$][\w$]*\s*=/i,
  /calcolatotale/i,
  /gestisci_/i,
  /<script/i,
  /<\/script/i,
  /function\s*\(/i,
  /\bdocument\./i,
  /\bwindow\./i,
  /javascript:/i,
  /\bonchange\s*=/i,
  /\bonclick\s*=/i,
];

const METADATA_ROW_PATTERNS = [
  /^intestazione\b/i,
  /^preventivo\s+dettagliato\b/i,
  /^dettaglio\s+preventivo\b/i,
  /^riepilogo\b/i,
  /^cat[aá]logo\b/i,
  /^pedido\b/i,
  /^ordine\b/i,
  /^commessa\b/i,
  /^(e-?mail|mail)\b/i,
  /^extra\s*\d*\b/i,
  /^rif\.?\s*(ord|cliente|prog)/i,
  /^cliente\b/i,
  /^agente\b/i,
  /^indirizzo\b/i,
  /^direcci[oó]n\b/i,
  /^tel[eé]fono?\b/i,
  /^fax\b/i,
  /^p\.?\s*iva\b/i,
  /^cod\.?\s*fisc/i,
  /^pagina\b/i,
  /^page\b/i,
  /^data\b/i,
  /^fecha\b/i,
  /^valuta\b/i,
  /^moneda\b/i,
  /^condizioni\b/i,
  /^pagamento\b/i,
  /^scadenza\b/i,
  /^consegna\b/i,
  /^trasporto\b/i,
  /^imballo\b/i,
  /^nota\s*:?/i,
  /^note\s*:?/i,
  /^observaciones\b/i,
  /^avvertenze\b/i,
  /^modello\s*:/i,
  /^finitura\s*:/i,
  /^acabado\s*:/i,
  /^colore\s*:/i,
  /^color\s*:/i,
  /^listino\b/i,
  /^descuento\b/i,
  /^sconto\b/i,
  /^resumen\b/i,
  /^totale?\b/i,
  /^subtotal\b/i,
];

const IVA_LINE_PATTERNS = [
  /\biva\b/i,
  /\bi\.v\.a\.?/i,
  /\bimposta\b/i,
  /\baliquota\b/i,
  /totale\s+iva\s+inclusa/i,
  /totale\s+lordo/i,
  /total\s+con\s+iva/i,
  /total\s+iva\s+incl/i,
  /impuesto/i,
  /vat\s*22/i,
  /22\s*%/i,
];

const RIEPILOGO_NET_PATTERNS = [
  /importe\s*neto/i,
  /importo\s*netto/i,
  /totale\s*netto/i,
  /subtotal\s*neto/i,
  /imponibile/i,
  /net\s*amount/i,
  /totale\s*imponibile/i,
  /\bneto\b/i,
  /\bnetto\b/i,
];

const DIMENSION_REGEX =
  /\b\d{2,4}(?:[.,]\d+)?\s*[xX×]\s*\d{2,4}(?:[.,]\d+)?(?:\s*[xX×]\s*\d{2,4}(?:[.,]\d+)?)?\b/;

export function getDefaultVigencia(): string {
  const now = new Date();
  const year = now.getFullYear();
  const q = Math.floor(now.getMonth() / 3) + 1;
  return `${year}-Q${q}`;
}

export function sanitizeLineaName(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || DEFAULT_LINEA_MODULACION;
}

/**
 * Normalizes ARANWORLD MODELO strings such as "1C9-Erika LPL" -> "ERIKA_LPL"
 * by removing leading catalog/model code prefixes like "1C9-".
 */
export function normalizeModeloToLinea(raw: string): string {
  const stripped = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/^[A-Z0-9]{1,5}\s*[-_:]\s*(?=[A-Za-z]{2,})/i, '')
    .trim();
  return sanitizeLineaName(stripped || raw);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Splits ARANWORLD descriptions using the "@" delimiter to move measurements
 * into `dimensiones` and strips repeated code/line prefixes (e.g.
 * "BB30S ~ MUEBLE BAJO - A.30 H.78 - 1 PUERTA @ 300x810x615" ->
 *  descripcion: "MUEBLE BAJO - A.30 H.78 - 1 PUERTA", dimensiones: "300x810x615").
 */
export function cleanModuloDescriptionWithDimensions(
  rawDesc: string,
  codigo: string,
  existingDim = '',
  lineaHints: string[] = [],
  tracker?: Set<string>
): { descripcion: string; dimensiones: string } {
  const repaired = repairAranworldText(rawDesc, tracker);
  let descPart = repaired;
  let dimPart = repairAranworldText(existingDim, tracker).replace(/\s+/g, '');

  // Split by "@" only when it's NOT an email address
  if (repaired.includes('@') && !/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(repaired)) {
    const parts = repaired
      .split('@')
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      const dimCandidateIdx = parts.findIndex((p, idx) => idx > 0 && DIMENSION_REGEX.test(p));
      if (dimCandidateIdx >= 0) {
        const m = parts[dimCandidateIdx].match(DIMENSION_REGEX);
        if (!dimPart && m?.[0]) {
          dimPart = m[0].replace(/\s+/g, '');
        }
        descPart = parts.filter((_, idx) => idx !== dimCandidateIdx).join(' ');
      } else {
        descPart = parts[0];
        if (!dimPart) {
          dimPart = parts[1].replace(/\s+/g, '');
        }
      }
    }
  }

  // Fallback: pull inline dimension token if still missing
  if (!dimPart) {
    const inlineMatch = descPart.match(DIMENSION_REGEX);
    if (inlineMatch?.[0]) {
      dimPart = inlineMatch[0].replace(/\s+/g, '');
      descPart = descPart.replace(inlineMatch[0], ' ');
    }
  }

  // Remove repeated code and line prefixes separated by "~", "-", ":", "|", "/"
  const cleanCodigo = codigo.trim();
  const normalizedCode = cleanCodigo.toUpperCase();
  const normHints = new Set<string>(
    lineaHints
      .map((h) => h.trim())
      .filter(Boolean)
      .flatMap((h) => [
        h.toUpperCase(),
        sanitizeLineaName(h),
        normalizeModeloToLinea(h),
        h.replace(/^[A-Z0-9]{1,5}\s*[-_:]\s*(?=[A-Za-z]{2,})/i, '').trim().toUpperCase(),
      ])
  );

  // First handle "~"-delimited segments (common in ARANWORLD Excel exports)
  if (descPart.includes('~')) {
    const segments = descPart
      .split('~')
      .map((s) => s.trim())
      .filter(Boolean);
    let startIdx = 0;
    while (startIdx < segments.length - 1) {
      const seg = segments[startIdx];
      const segUp = seg.toUpperCase();
      const segSan = sanitizeLineaName(seg);
      const isCodePrefix =
        Boolean(normalizedCode) &&
        (segUp === normalizedCode || segSan === sanitizeLineaName(normalizedCode));
      const isLinePrefix = normHints.has(segUp) || normHints.has(segSan);
      if (isCodePrefix || isLinePrefix) {
        startIdx++;
      } else {
        break;
      }
    }
    descPart = segments.slice(startIdx).join(' - ');
  }

  // Strip leading code/line prefix with common separators if still present
  if (cleanCodigo) {
    const codeRe = new RegExp(
      `^${escapeRegExp(cleanCodigo)}(?:\\s*[~:\\-|/]+\\s*|\\s+)(?=[A-Za-zÁÉÍÓÚÑáéíóúñ0-9])`,
      'i'
    );
    if (codeRe.test(descPart)) {
      descPart = descPart.replace(codeRe, '');
    }
  }

  for (const hint of Array.from(normHints)) {
    if (hint.length < 3 || hint.includes('_')) continue;
    const hintRe = new RegExp(`^${escapeRegExp(hint)}\\s*[~:\\-|/]+\\s*`, 'i');
    if (hintRe.test(descPart)) {
      descPart = descPart.replace(hintRe, '');
    }
  }

  const finalDesc = repairAranworldText(
    descPart
      .replace(/^[\s~:\-|/@]+/, '')
      .replace(/[\s~@]+$/, '')
      .replace(/\s+/g, ' '),
    tracker
  );

  return {
    descripcion: finalDesc || cleanCodigo,
    dimensiones: dimPart,
  };
}

/**
 * Reads a File as ArrayBuffer using FileReader.readAsArrayBuffer()
 * as required for reliable BOM / UTF-16 / Windows-1252 detection.
 */
function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo leer el archivo como binario.'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Error de lectura del archivo.'));
    };
    reader.readAsArrayBuffer(file);
  });
}

function countReplacementChars(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 0xfffd) count++;
  }
  return count;
}

/**
 * Automatic encoding detection for ARANWORLD CSV/TXT files:
 * 1) Checks UTF-16LE (FF FE), UTF-16BE (FE FF), and UTF-8 (EF BB BF) BOMs.
 * 2) Checks excess null bytes (0x00) in odd indices (UTF-16LE) or even indices (UTF-16BE).
 * 3) If UTF-16 decoding fails or produces replacement chars, retries Windows-1252 before UTF-8.
 * 4) Otherwise prefers valid strict UTF-8, falling back to Windows-1252 if invalid UTF-8 bytes exist.
 */
function decodeAranworldTextBuffer(buffer: ArrayBuffer): {
  text: string;
  encoding: DetectedFileEncoding;
} {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) {
    return { text: '', encoding: 'utf-8' };
  }

  const tryDecode = (
    enc: 'utf-16le' | 'utf-16be' | 'windows-1252' | 'utf-8',
    fatal = false
  ): string | null => {
    try {
      return new TextDecoder(enc, { fatal }).decode(bytes);
    } catch {
      return null;
    }
  };

  // 1) Explicit BOM detection
  let utf16Candidate: 'utf-16le' | 'utf-16be' | null = null;
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    utf16Candidate = 'utf-16le';
  } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    utf16Candidate = 'utf-16be';
  } else if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    const utf8BomText = tryDecode('utf-8', false) ?? '';
    return { text: utf8BomText.replace(/^\uFEFF/, ''), encoding: 'utf-8' };
  }

  // 2) Null-byte cadence detection for BOM-less UTF-16LE / UTF-16BE
  if (!utf16Candidate && bytes.length >= 4) {
    const sampleLen = Math.min(bytes.length, 4096);
    const pairs = Math.floor(sampleLen / 2);
    let evenNulls = 0;
    let oddNulls = 0;
    for (let i = 0; i < sampleLen; i++) {
      if (bytes[i] === 0x00) {
        if (i % 2 === 0) evenNulls++;
        else oddNulls++;
      }
    }
    if (pairs > 0) {
      const oddRatio = oddNulls / pairs;
      const evenRatio = evenNulls / pairs;
      if (oddRatio >= 0.2 && oddNulls > evenNulls * 2) {
        utf16Candidate = 'utf-16le';
      } else if (evenRatio >= 0.2 && evenNulls > oddNulls * 2) {
        utf16Candidate = 'utf-16be';
      }
    }
  }

  // 3) Decode UTF-16 candidate; retry Windows-1252 then UTF-8 if it fails or produces U+FFFD
  if (utf16Candidate) {
    const utf16Text = tryDecode(utf16Candidate, false);
    if (utf16Text !== null && countReplacementChars(utf16Text) === 0) {
      return {
        text: utf16Text.replace(/^\uFEFF/, '').replace(/\u0000/g, ''),
        encoding: utf16Candidate,
      };
    }
    const winText = tryDecode('windows-1252', false);
    if (winText !== null && countReplacementChars(winText) === 0) {
      return { text: winText.replace(/\u0000/g, ''), encoding: 'windows-1252' };
    }
    const utf8Text = tryDecode('utf-8', false);
    if (utf8Text !== null) {
      const candidates: Array<{ text: string; encoding: DetectedFileEncoding; repl: number }> = [
        ...(utf16Text !== null
          ? [{ text: utf16Text, encoding: utf16Candidate, repl: countReplacementChars(utf16Text) }]
          : []),
        ...(winText !== null
          ? [{ text: winText, encoding: 'windows-1252' as const, repl: countReplacementChars(winText) }]
          : []),
        { text: utf8Text, encoding: 'utf-8', repl: countReplacementChars(utf8Text) },
      ];
      candidates.sort((a, b) => a.repl - b.repl);
      return {
        text: candidates[0].text.replace(/^\uFEFF/, '').replace(/\u0000/g, ''),
        encoding: candidates[0].encoding,
      };
    }
  }

  // 4) Non-UTF-16: try strict UTF-8 first; if invalid bytes (e.g. Latin-1/CP1252), use Windows-1252
  const strictUtf8 = tryDecode('utf-8', true);
  if (strictUtf8 !== null) {
    return {
      text: strictUtf8.replace(/^\uFEFF/, '').replace(/\u0000/g, ''),
      encoding: 'utf-8',
    };
  }

  const win1252 = tryDecode('windows-1252', false);
  if (win1252 !== null) {
    return {
      text: win1252.replace(/^\uFEFF/, '').replace(/\u0000/g, ''),
      encoding: 'windows-1252',
    };
  }

  const fallbackUtf8 = tryDecode('utf-8', false) ?? '';
  return {
    text: fallbackUtf8.replace(/^\uFEFF/, '').replace(/\u0000/g, ''),
    encoding: 'utf-8',
  };
}

/**
 * Repairs damaged Spanish/Italian characters common in ARANWORLD CSV/TXT exports.
 * Example: "Uero" -> "Uñero", "Zcalo" -> "Zócalo", "N.1" -> "N° 1".
 */
export function repairAranworldText(
  input: string,
  tracker?: Set<string>
): string {
  if (!input) return '';
  let out = input.replace(/\u0000/g, '').replace(/\uFEFF/g, '');

  const rules: Array<{ re: RegExp; repl: string; label: string }> = [
    { re: /\bU(?:[\uFFFD?]+|Ã±)?ero(s?)\b/g, repl: 'Uñero$1', label: 'Uero → Uñero' },
    { re: /\bu(?:[\uFFFD?]+|Ã±)?ero(s?)\b/g, repl: 'uñero$1', label: 'uero → uñero' },
    { re: /\bU(?:[\uFFFD?]+)?ERO(S?)\b/g, repl: 'UÑERO$1', label: 'UERO → UÑERO' },
    { re: /\bZ(?:[\uFFFD?]+|Ã³)?calo(s?)\b/g, repl: 'Zócalo$1', label: 'Zcalo → Zócalo' },
    { re: /\bz(?:[\uFFFD?]+|Ã³)?calo(s?)\b/g, repl: 'zócalo$1', label: 'zcalo → zócalo' },
    { re: /\bZ(?:[\uFFFD?]+)?CALO(S?)\b/g, repl: 'ZÓCALO$1', label: 'ZCALO → ZÓCALO' },
    { re: /\bZocalo(s?)\b/g, repl: 'Zócalo$1', label: 'Zocalo → Zócalo' },
    { re: /\bzocalo(s?)\b/g, repl: 'zócalo$1', label: 'zocalo → zócalo' },
    { re: /\bZOCALO(S?)\b/g, repl: 'ZÓCALO$1', label: 'ZOCALO → ZÓCALO' },
    { re: /\bN\.\s*(\d+)\b/g, repl: 'N° $1', label: 'N.1 → N° 1' },
    { re: /\bn\.\s*(\d+)\b/g, repl: 'N° $1', label: 'n.1 → N° 1' },
    { re: /\bM[\uFFFD?]dulo(s?)\b/g, repl: 'Módulo$1', label: 'Módulo' },
    { re: /\bm[\uFFFD?]dulo(s?)\b/g, repl: 'módulo$1', label: 'módulo' },
    { re: /\bCaj[\uFFFD?]n\b/g, repl: 'Cajón', label: 'Cajón' },
    { re: /\bcaj[\uFFFD?]n\b/g, repl: 'cajón', label: 'cajón' },
    { re: /\bCaj[\uFFFD?]nes\b/g, repl: 'Cajones', label: 'Cajones' },
    { re: /\bDescripci[\uFFFD?]n\b/g, repl: 'Descripción', label: 'Descripción' },
    { re: /\bdescripci[\uFFFD?]n\b/g, repl: 'descripción', label: 'descripción' },
    { re: /\bCat[\uFFFD?]logo\b/g, repl: 'Catálogo', label: 'Catálogo' },
    { re: /\bcat[\uFFFD?]logo\b/g, repl: 'catálogo', label: 'catálogo' },
    { re: /\bC[\uFFFD?]digo\b/g, repl: 'Código', label: 'Código' },
    { re: /\bc[\uFFFD?]digo\b/g, repl: 'código', label: 'código' },
    { re: /\bEst[\uFFFD?]ndar\b/g, repl: 'Estándar', label: 'Estándar' },
    { re: /\best[\uFFFD?]ndar\b/g, repl: 'estándar', label: 'estándar' },
    { re: /\bDise[\uFFFD?]o\b/g, repl: 'Diseño', label: 'Diseño' },
    { re: /\bdise[\uFFFD?]o\b/g, repl: 'diseño', label: 'diseño' },
    { re: /\bPeque[\uFFFD?]o\b/g, repl: 'Pequeño', label: 'Pequeño' },
    { re: /\bTama[\uFFFD?]o\b/g, repl: 'Tamaño', label: 'Tamaño' },
    { re: /\bL[\uFFFD?]nea\b/g, repl: 'Línea', label: 'Línea' },
    { re: /\bPl[\uFFFD?]stico\b/g, repl: 'Plástico', label: 'Plástico' },
    { re: /\bAngulo\b/g, repl: 'Ángulo', label: 'Ángulo' },
    { re: /Ã±/g, repl: 'ñ', label: 'Ã± → ñ' },
    { re: /Ã³/g, repl: 'ó', label: 'Ã³ → ó' },
    { re: /Ã¡/g, repl: 'á', label: 'Ã¡ → á' },
    { re: /Ã©/g, repl: 'é', label: 'Ã© → é' },
    { re: /Ã­/g, repl: 'í', label: 'Ã­ → í' },
    { re: /Ãº/g, repl: 'ú', label: 'Ãº → ú' },
    { re: /Ã‘/g, repl: 'Ñ', label: 'Ã‘ → Ñ' },
    { re: /Â³/g, repl: '³', label: 'Â³ → ³' },
    { re: /Â°/g, repl: '°', label: 'Â° → °' },
    { re: /â‚¬/g, repl: '€', label: 'â‚¬ → €' },
  ];

  for (const rule of rules) {
    if (rule.re.test(out)) {
      out = out.replace(rule.re, rule.repl);
      tracker?.add(rule.label);
    }
  }

  return out.replace(/\s+/g, ' ').trim();
}

export function isNoiseLine(line: string): boolean {
  const t = line.trim();
  if (!t) return true;
  return NOISE_PATTERNS.some((re) => re.test(t));
}

function isMetadataOrEmptyExtraRow(cells: string[]): boolean {
  const nonEmpty = cells.map((c) => c.trim()).filter(Boolean);
  if (nonEmpty.length === 0) return true;
  const first = nonEmpty[0];
  const joined = nonEmpty.join(' ');

  // Explicitly skip empty EXTRA 1..4 rows (or EXTRA labels without real numeric data/measurements)
  if (/^extra\s*[1-9]\d*\b/i.test(first) || /^extra\b/i.test(first)) {
    const restText = nonEmpty.slice(1).join(' ');
    const hasRealMeasureOrQty =
      DIMENSION_REGEX.test(restText) ||
      nonEmpty.slice(1).some((c) => {
        const n = parseLocaleNumber(c);
        return n !== null && n > 0;
      });
    if (!hasRealMeasureOrQty) return true;
    // Even if there is a stray "0" or label, ARANWORLD "EXTRA 1..4" lines are metadata slots
    if (/^extra\s*[1-4]\s*[:=-]?$/i.test(first)) return true;
  }

  if (METADATA_ROW_PATTERNS.some((re) => re.test(first))) {
    return true;
  }
  if (/\b(intestazione|riepilogo)\b/i.test(joined) && nonEmpty.length <= 4) {
    return true;
  }
  if (/@[a-z0-9.-]+\.[a-z]{2,}/i.test(joined) && nonEmpty.length <= 4) {
    return true;
  }
  return false;
}

export function isIvaLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (
    /sin\s+iva|iva\s+excl|escl\.?\s*iva|iva\s+esclusa|senza\s+iva|neto|netto/i.test(
      t
    )
  ) {
    return false;
  }
  return IVA_LINE_PATTERNS.some((re) => re.test(t));
}

/**
 * Parses a localized number supporting European (1.234,56 / 212,20) and US/Excel (1,234.56 / 212.20).
 */
export function parseLocaleNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/[€$£¥\s\u00A0]/g, '')
    .replace(/kg|m3|m³|mc|bultos?|colli|pz|pcs?|unid\.?/gi, '')
    .trim();
  if (!cleaned) return null;

  if (!/^-?[\d.,]+$/.test(cleaned)) return null;

  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  let normalized = cleaned;
  // Support leading-dot or leading-comma decimals such as ".15", ".3", ".00039", "-.15", ",20"
  if (/^-?[.,]\d+$/.test(normalized)) {
    normalized = normalized.replace(/^\./, '0.').replace(/^-\./, '-0.').replace(/^,/, '0.').replace(/^-,/, '-0.');
  } else if (hasComma && hasDot) {
    const lastComma = cleaned.lastIndexOf(',');
    const lastDot = cleaned.lastIndexOf('.');
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 4) {
      normalized = cleaned.replace(',', '.');
    } else if (parts.length > 2) {
      normalized = cleaned.replace(/,/g, '');
    } else {
      normalized = cleaned.replace(',', '.');
    }
  }

  const num = Number(normalized);
  return Number.isFinite(num) ? num : null;
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

function detectDelimiter(lines: string[]): string {
  const sample = lines.slice(0, 50).filter((l) => !isNoiseLine(l));
  const counts = { ';': 0, '\t': 0, ',': 0 };
  for (const line of sample) {
    counts[';'] += (line.match(/;/g) || []).length;
    counts['\t'] += (line.match(/\t/g) || []).length;
    counts[','] += (line.match(/,/g) || []).length;
  }
  if (counts[';'] >= counts['\t'] && counts[';'] >= counts[','] && counts[';'] > 0) {
    return ';';
  }
  if (counts['\t'] >= counts[','] && counts['\t'] > 0) {
    return '\t';
  }
  if (counts[','] > 0) {
    return ',';
  }
  return ';';
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  if (delimiter === '\t') {
    return line.split('\t').map((c) => c.trim().replace(/^"|"$/g, ''));
  }
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

interface ColumnMap {
  linea: number;
  codigo: number;
  dimensiones: number;
  descripcion: number;
  cantidad: number;
  peso: number;
  pesoIsUnit: boolean;
  volumen: number;
  volumenIsUnit: boolean;
  bultos: number;
  bultosIsUnit: boolean;
  neto: number;
  netoIsUnit: boolean;
}

function detectColumnMap(row: string[]): ColumnMap | null {
  const norm = row.map((c) =>
    c
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
  );

  let hits = 0;
  const map: ColumnMap = {
    linea: -1,
    codigo: -1,
    dimensiones: -1,
    descripcion: -1,
    cantidad: -1,
    peso: -1,
    pesoIsUnit: false,
    volumen: -1,
    volumenIsUnit: false,
    bultos: -1,
    bultosIsUnit: false,
    neto: -1,
    netoIsUnit: false,
  };

  norm.forEach((cell, idx) => {
    if (!cell) return;
    if (map.linea === -1 && /(^|\b)(linea|modelo|modello|serie|collezione)(\b|$)/.test(cell)) {
      map.linea = idx;
      hits++;
      return;
    }
    if (
      map.codigo === -1 &&
      /(^|\b)(cod|codigo|codice|art|articulo|articolo|sku|ref|item)(\b|$)/.test(cell)
    ) {
      map.codigo = idx;
      hits++;
      return;
    }
    if (
      map.dimensiones === -1 &&
      /(dim|dimension|dimensiones|dimensioni|medida|misure|lxhxp|lxpxh)/.test(cell)
    ) {
      map.dimensiones = idx;
      hits++;
      return;
    }
    if (
      map.descripcion === -1 &&
      /(desc|descrip|descrizione|denominacion|producto|detalle|nome)/.test(cell)
    ) {
      map.descripcion = idx;
      hits++;
      return;
    }
    if (
      map.cantidad === -1 &&
      /(^|\b)(cant|cantidad|qta|qty|pz|pcs|unid|unidades|quantita)(\b|$)/.test(cell)
    ) {
      map.cantidad = idx;
      hits++;
      return;
    }
    if (map.peso === -1 && /(peso|kg|weight)/.test(cell)) {
      map.peso = idx;
      map.pesoIsUnit = /\bunit|u\.?|\bpz\b|\bc\/u\b/.test(cell);
      hits++;
      return;
    }
    if (map.volumen === -1 && /(vol|m3|m³|mc|cbm|volumen|volume)/.test(cell)) {
      map.volumen = idx;
      map.volumenIsUnit = /\bunit|u\.?|\bpz\b|\bc\/u\b/.test(cell);
      hits++;
      return;
    }
    if (map.bultos === -1 && /(bulto|colli|collo|pkg|pack|caja|paquete)/.test(cell)) {
      map.bultos = idx;
      map.bultosIsUnit = /\bunit|u\.?|\bpz\b|\bc\/u\b/.test(cell);
      hits++;
      return;
    }
    if (
      map.neto === -1 &&
      !isIvaLine(cell) &&
      /(neto|netto|importe|importo|prezz|precio|price|total|tot\.?|eur|€)/.test(cell)
    ) {
      map.neto = idx;
      map.netoIsUnit = /\bunit|u\.?|\bpz\b|listino|cad\.?/.test(cell);
      hits++;
    }
  });

  if (hits >= 2 && (map.codigo !== -1 || map.descripcion !== -1)) {
    return map;
  }
  return null;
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
  // Numeric/dotted codes like 7900.04 or 7980A are child components/accessories
  if (/^\d{3,5}(\.\d+)?[A-Z]?$/.test(c)) {
    return false;
  }
  // Module codes like BB30S, BL60, BP90, C120, P60D
  if (/^[A-Z]{1,4}\d{2,4}[A-Z0-9-]*$/.test(c)) {
    return true;
  }
  return false;
}

function isValidComponentCode(rawCode: string): boolean {
  const c = rawCode.trim();
  if (!c || c.length < 2 || c.length > 32) return false;
  if (
    /^(total|totale|subtotal|riepilogo|resumen|iva|nota|note|pos|pagina|page|data|fecha|pedido|ordine|catalogo|cliente|agente|modelo|modello|finitura|acabado|colore|color|intestazione|mail|e-?mail|extra\s*\d*|linea|codigo|codice|descripcion|descrizione|dimension|dimensioni|dimensiones|medidas|peso|volumen|volume|bulto|bultos|colli|importe|importo|prezzo|precio|cant|cantidad|qta|qty)$/i.test(
      c
    )
  ) {
    return false;
  }
  if (/^extra\s*\d+$/i.test(c)) return false;
  if (/@/.test(c)) return false;
  return /[A-Za-z0-9]/.test(c);
}

/**
 * Ensures extracted child component rows are real parts with measurements/quantities/values,
 * never empty metadata or header rows.
 */
function isRealParsedItem(item: ModuloComponente, hasRawMeasurements = false): boolean {
  if (!isValidComponentCode(item.codigo)) return false;
  if (/^extra\b/i.test(item.codigo) || /^extra\b/i.test(item.descripcion)) {
    return false;
  }
  const hasDim = Boolean(item.dimensiones && DIMENSION_REGEX.test(item.dimensiones)) || hasRawMeasurements;
  const hasPhysical = item.pesoKg > 0 || item.volumenM3 > 0 || item.bultos > 0;
  const hasPrice = (item.importeNeto ?? 0) > 0;
  const hasDescCodePattern =
    /^\d{3,5}(\.\d+)?[A-Z]?$/.test(item.codigo) ||
    /^[A-Z]{1,4}\d{2,4}[A-Z0-9-]*$/.test(item.codigo);
  return hasDim || hasPhysical || hasPrice || (hasDescCodePattern && item.cantidad > 0 && item.descripcion !== item.codigo);
}

function extractHeaderMeta(
  rows: string[][],
  tracker: Set<string>
): { catalogo: string; pedido: string; lineaDetectada: string } {
  let catalogo = '';
  let pedido = '';
  let lineaDetectada = '';

  for (const row of rows.slice(0, 60)) {
    const joined = row.filter(Boolean).join(' ');
    if (isNoiseLine(joined)) continue;
    const cleanJoined = repairAranworldText(joined, tracker);

    if (!catalogo) {
      const catInline = cleanJoined.match(
        /(?:cat[aá]logo|catalog|collezione|colecci[oó]n)\s*[:=-]\s*([^;|,\n]{2,60})/i
      );
      if (catInline?.[1]) {
        catalogo = catInline[1].trim();
      } else {
        const idx = row.findIndex((c) =>
          /^(cat[aá]logo|catalog|collezione|colecci[oó]n)$/i.test(c.trim())
        );
        if (idx !== -1 && row[idx + 1]?.trim()) {
          catalogo = repairAranworldText(row[idx + 1], tracker);
        }
      }
    }

    if (!lineaDetectada) {
      const linInline = cleanJoined.match(
        /(?:l[ií]nea|modelo|modello|serie)\s*[:=-]\s*([^;|,\n]{2,40})/i
      );
      if (linInline?.[1] && !/^(codigo|descripcion|precio|cantidad)/i.test(linInline[1].trim())) {
        lineaDetectada = linInline[1].trim();
      } else {
        const idx = row.findIndex((c) =>
          /^(l[ií]nea|modello|modelo|serie)$/i.test(c.trim())
        );
        if (idx !== -1 && row[idx + 1]?.trim()) {
          const val = repairAranworldText(row[idx + 1], tracker);
          if (!/^(codigo|codice|descripcion|dimension)/i.test(val)) {
            lineaDetectada = val;
          }
        }
      }
    }

    if (!pedido) {
      const pedInline = cleanJoined.match(
        /(?:n[°ºo.]?\s*)?(?:pedido|ordine|order|commessa|rif\.?\s*ord)\s*[:=-]?\s*([A-Z0-9][A-Z0-9/_-]{2,40})/i
      );
      if (pedInline?.[1] && !/^(dettagliato|fecha|data|del)$/i.test(pedInline[1])) {
        pedido = pedInline[1].trim();
      } else {
        const idx = row.findIndex((c) =>
          /^(n[°ºo.]?\s*)?(pedido|ordine|order|commessa)$/i.test(c.trim())
        );
        if (idx !== -1 && row[idx + 1]?.trim()) {
          pedido = repairAranworldText(row[idx + 1], tracker);
        }
      }
    }
  }

  return { catalogo, pedido, lineaDetectada };
}

function extractRiepilogoImporteNeto(
  rows: string[][],
  riepilogoStartIdx: number
): { importeNeto: number | null; ivaIgnorado: boolean } {
  let ivaIgnorado = false;
  let importeNeto: number | null = null;
  const searchRows =
    riepilogoStartIdx >= 0 ? rows.slice(riepilogoStartIdx) : rows.slice(-30);

  for (const row of searchRows) {
    const joined = row.filter(Boolean).join(' ');
    if (!joined || isNoiseLine(joined)) continue;

    if (isIvaLine(joined)) {
      ivaIgnorado = true;
      continue;
    }

    const matchesNet = RIEPILOGO_NET_PATTERNS.some((re) => re.test(joined));
    if (!matchesNet) continue;

    if (importeNeto !== null) continue;

    for (let i = row.length - 1; i >= 0; i--) {
      const cell = row[i];
      if (!cell) continue;
      const num = parseLocaleNumber(cell);
      if (num !== null && num > 0) {
        importeNeto = num;
        break;
      }
      const inlineMatch = cell.match(
        /(?:importe\s*neto|importo\s*netto|totale\s*netto|neto|netto|imponibile)[^0-9-]*([\d.,]+)/i
      );
      if (inlineMatch?.[1]) {
        const parsedInline = parseLocaleNumber(inlineMatch[1]);
        if (parsedInline !== null && parsedInline > 0) {
          importeNeto = parsedInline;
          break;
        }
      }
    }
  }

  return { importeNeto, ivaIgnorado };
}

function parseRowFallback(
  cells: string[],
  tracker: Set<string>
): { item: ModuloComponente; lineaHint?: string } | null {
  if (isMetadataOrEmptyExtraRow(cells)) return null;
  const cleanCells = cells
    .map((c) => repairAranworldText(c, tracker))
    .filter(Boolean);
  if (cleanCells.length < 2) return null;

  let startIdx = 0;
  let lineaHint: string | undefined;

  // Support ARANWORLD row starting with Linea ("Erika LPL", "BB30S", "300x810x615", "MUEBLE BAJO ...")
  const first = cleanCells[0];
  const second = cleanCells[1] ?? '';
  if (
    !isLikelyMainModuleCode(first, '') &&
    !/^\d{3,5}(\.\d+)?[A-Z]?$/.test(first) &&
    !/^\d{1,3}$/.test(first) &&
    (isLikelyMainModuleCode(second, '') || /^\d{3,5}(\.\d+)?[A-Z]?$/.test(second)) &&
    /[a-zA-Z]{2,}/.test(first) &&
    first.length <= 32
  ) {
    lineaHint = first;
    startIdx = 1;
  } else if (/^\d{1,3}$/.test(first) && isValidComponentCode(second)) {
    startIdx = 1;
  }

  const codigoRaw = cleanCells[startIdx] ?? '';
  if (!isValidComponentCode(codigoRaw)) return null;
  const codigo = codigoRaw.toUpperCase();

  let dimensiones = '';
  const tailTextParts: string[] = [];
  const nums: Array<{ raw: string; val: number }> = [];

  for (let i = startIdx + 1; i < cleanCells.length; i++) {
    const token = cleanCells[i];
    if (!dimensiones && DIMENSION_REGEX.test(token)) {
      const m = token.match(DIMENSION_REGEX);
      if (m?.[0]) {
        dimensiones = m[0].replace(/\s+/g, '');
        const remainder = token.replace(m[0], '').trim();
        if (remainder) tailTextParts.push(remainder);
        continue;
      }
    }
    const maybeNum = parseLocaleNumber(token);
    if (
      maybeNum !== null &&
      /^[-€$\d.,\s]+(kg|m3|m³|mc|bultos?|pz|colli)?$/i.test(token)
    ) {
      nums.push({ raw: token, val: maybeNum });
    } else if (nums.length === 0) {
      tailTextParts.push(token);
    } else {
      const m = token.match(/^([\d.,]+)\s*(kg|m3|m³|mc|bultos?|colli)$/i);
      if (m) {
        const v = parseLocaleNumber(m[1]);
        if (v !== null) nums.push({ raw: token, val: v });
      }
    }
  }

  const descripcion = tailTextParts.join(' ').trim();
  if (!descripcion && nums.length === 0 && !dimensiones) return null;

  let cantidad = 1;
  let pesoKg = 0;
  let volumenM3 = 0;
  let bultos = 0;
  let importeNeto: number | undefined;

  const unmatchedNums: number[] = [];
  nums.forEach((n) => {
    if (/kg/i.test(n.raw)) pesoKg += n.val;
    else if (/m3|m³|mc/i.test(n.raw)) volumenM3 += n.val;
    else if (/bulto|colli/i.test(n.raw)) bultos += n.val;
    else unmatchedNums.push(n.val);
  });

  if (unmatchedNums.length >= 1) {
    if (unmatchedNums.length === 1) {
      importeNeto = unmatchedNums[0];
    } else if (unmatchedNums.length >= 2) {
      cantidad =
        unmatchedNums[0] > 0 && unmatchedNums[0] <= 500 ? unmatchedNums[0] : 1;
      importeNeto = unmatchedNums[unmatchedNums.length - 1];
      if (unmatchedNums.length >= 4 && pesoKg === 0 && volumenM3 === 0) {
        pesoKg = unmatchedNums[1];
        volumenM3 = unmatchedNums[2];
      }
      if (unmatchedNums.length >= 5 && bultos === 0) {
        bultos = unmatchedNums[3];
      }
    }
  }

  const item: ModuloComponente = {
    id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    codigo,
    descripcion: descripcion || codigo,
    ...(dimensiones ? { dimensiones } : {}),
    cantidad: cantidad > 0 ? cantidad : 1,
    pesoKg: roundTo(Math.max(0, pesoKg), 3),
    volumenM3: roundTo(Math.max(0, volumenM3), 4),
    bultos: roundTo(Math.max(0, bultos), 2),
    ...(importeNeto !== undefined ? { importeNeto: roundTo(importeNeto, 2) } : {}),
  };

  if (!isRealParsedItem(item, Boolean(dimensiones))) return null;
  return { item, lineaHint };
}

function parseRowWithColumnMap(
  cells: string[],
  map: ColumnMap,
  tracker: Set<string>
): { item: ModuloComponente; lineaHint?: string } | null {
  if (isMetadataOrEmptyExtraRow(cells)) return null;

  const rawLinea = map.linea >= 0 ? (cells[map.linea] ?? '') : '';
  const rawCode = map.codigo >= 0 ? (cells[map.codigo] ?? '') : '';
  const rawDim = map.dimensiones >= 0 ? (cells[map.dimensiones] ?? '') : '';
  const rawDesc = map.descripcion >= 0 ? (cells[map.descripcion] ?? '') : '';

  const lineaHint = repairAranworldText(rawLinea, tracker) || undefined;
  const codigo = repairAranworldText(rawCode, tracker).toUpperCase();
  const descripcion = repairAranworldText(rawDesc, tracker);
  let dimensiones = repairAranworldText(rawDim, tracker).replace(/\s+/g, '');
  if (!dimensiones) {
    const dimMatch = `${descripcion} ${cells.join(' ')}`.match(DIMENSION_REGEX);
    if (dimMatch?.[0]) dimensiones = dimMatch[0].replace(/\s+/g, '');
  }

  if (!codigo || !isValidComponentCode(codigo)) return null;
  if (!descripcion && !dimensiones) return null;

  const qtyRaw = map.cantidad >= 0 ? parseLocaleNumber(cells[map.cantidad]) : null;
  const cantidad = qtyRaw !== null && qtyRaw > 0 ? qtyRaw : 1;

  const pesoRaw = map.peso >= 0 ? (parseLocaleNumber(cells[map.peso]) ?? 0) : 0;
  const volRaw = map.volumen >= 0 ? (parseLocaleNumber(cells[map.volumen]) ?? 0) : 0;
  const bultosRaw = map.bultos >= 0 ? (parseLocaleNumber(cells[map.bultos]) ?? 0) : 0;
  const netoRaw = map.neto >= 0 ? parseLocaleNumber(cells[map.neto]) : null;

  const pesoKg = map.pesoIsUnit ? pesoRaw * cantidad : pesoRaw;
  const volumenM3 = map.volumenIsUnit ? volRaw * cantidad : volRaw;
  const bultos = map.bultosIsUnit ? bultosRaw * cantidad : bultosRaw;
  const importeNeto =
    netoRaw !== null
      ? map.netoIsUnit
        ? netoRaw * cantidad
        : netoRaw
      : undefined;

  const item: ModuloComponente = {
    id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    codigo,
    descripcion: descripcion || codigo,
    ...(dimensiones ? { dimensiones } : {}),
    cantidad: roundTo(cantidad, 2),
    pesoKg: roundTo(Math.max(0, pesoKg), 3),
    volumenM3: roundTo(Math.max(0, volumenM3), 4),
    bultos: roundTo(Math.max(0, bultos), 2),
    ...(importeNeto !== undefined ? { importeNeto: roundTo(importeNeto, 2) } : {}),
  };

  if (!isRealParsedItem(item, Boolean(dimensiones))) return null;
  return { item, lineaHint };
}

export function sumComponentesTotals(componentes: ModuloComponente[]): {
  pesoTotalKg: number;
  volumenTotalM3: number;
  bultosTotal: number;
  importeNetoComponentes: number;
} {
  let peso = 0;
  let vol = 0;
  let bultos = 0;
  let neto = 0;
  for (const c of componentes) {
    peso += Number(c.pesoKg) || 0;
    vol += Number(c.volumenM3) || 0;
    bultos += Number(c.bultos) || 0;
    neto += Number(c.importeNeto) || 0;
  }
  return {
    pesoTotalKg: roundTo(peso, 3),
    volumenTotalM3: roundTo(vol, 4),
    bultosTotal: roundTo(bultos, 2),
    importeNetoComponentes: roundTo(neto, 2),
  };
}

function buildModulosFromComponents(
  parsedEntries: Array<{ item: ModuloComponente; lineaHint?: string }>,
  meta: {
    catalogo: string;
    pedido: string;
    importeNetoRiepilogo: number | null;
    defaultLinea: string;
  }
): CostoModuloRecord[] {
  if (parsedEntries.length === 0) return [];

  const groups: Array<{
    main: ModuloComponente;
    lineaHint?: string;
    children: ModuloComponente[];
  }> = [];

  const hasNonMain = parsedEntries.some(
    (x) => !isLikelyMainModuleCode(x.item.codigo, x.item.descripcion)
  );

  for (const entry of parsedEntries) {
    const looksMain = isLikelyMainModuleCode(
      entry.item.codigo,
      entry.item.descripcion
    );
    if (groups.length === 0) {
      groups.push({ main: entry.item, lineaHint: entry.lineaHint, children: [] });
    } else if (looksMain && hasNonMain) {
      groups.push({ main: entry.item, lineaHint: entry.lineaHint, children: [] });
    } else {
      groups[groups.length - 1].children.push(entry.item);
    }
  }

  const vigencia = getDefaultVigencia();
  const factor = DEFAULT_FACTOR_MODULACION;

  return groups.map((g, idx) => {
    const allComps = [g.main, ...g.children];
    const totals = sumComponentesTotals(allComps);

    let importeNeto = totals.importeNetoComponentes;
    if (
      groups.length === 1 &&
      meta.importeNetoRiepilogo !== null &&
      meta.importeNetoRiepilogo > 0
    ) {
      importeNeto = roundTo(meta.importeNetoRiepilogo, 2);
    } else if (
      importeNeto <= 0 &&
      meta.importeNetoRiepilogo !== null &&
      meta.importeNetoRiepilogo > 0
    ) {
      importeNeto = roundTo(meta.importeNetoRiepilogo / groups.length, 2);
    }

    const precioVenta = roundTo(importeNeto / factor, 2);
    const linea = g.lineaHint
      ? sanitizeLineaName(g.lineaHint)
      : meta.defaultLinea || DEFAULT_LINEA_MODULACION;
    const idModulo = `MOD-${g.main.codigo.replace(/[^A-Z0-9_-]/gi, '') || idx + 1}-${Date.now().toString(36).toUpperCase().slice(-5)}-${idx + 1}`;

    return {
      idModulo,
      linea,
      codigo: g.main.codigo,
      ...(g.main.dimensiones ? { dimensiones: g.main.dimensiones } : {}),
      descripcion: g.main.descripcion,
      catalogo: meta.catalogo || g.lineaHint || undefined,
      pedido: meta.pedido || undefined,
      vigencia,
      factor,
      importeNeto,
      precioVenta,
      pesoTotalKg: totals.pesoTotalKg,
      volumenTotalM3: totals.volumenTotalM3,
      bultosTotal: totals.bultosTotal,
      componentes: allComps,
    };
  });
}

function parseRowsMatrix(
  rawRows: string[][],
  sourceFileName: string,
  detectedEncoding: DetectedFileEncoding,
  preferredLinea?: string
): ParsedAranworldResult {
  const reparaciones = new Set<string>();
  const warnings: string[] = [];
  let lineasIgnoradas = 0;
  let ivaIgnorado = false;

  const filteredRows: string[][] = [];
  for (const row of rawRows) {
    const joined = row.filter(Boolean).join(' ').trim();
    if (!joined) continue;
    if (isNoiseLine(joined)) {
      lineasIgnoradas++;
      continue;
    }
    filteredRows.push(row.map((c) => repairAranworldText(c ?? '', reparaciones)));
  }

  const { catalogo, pedido, lineaDetectada } = extractHeaderMeta(
    filteredRows,
    reparaciones
  );

  const detStartIdx = filteredRows.findIndex((r) =>
    /preventivo\s+dettagliato|detalle\s+de\s+m[oó]dulos|dettaglio\s+preventivo/i.test(
      r.join(' ')
    )
  );
  const riepilogoIdx = filteredRows.findIndex((r, idx) => {
    if (detStartIdx >= 0 && idx <= detStartIdx) return false;
    return /\briepilogo\b|\bresumen\s+econ[oó]mico\b|\bresumen\s+final\b|\bresumen\b/i.test(
      r.join(' ')
    );
  });

  const { importeNeto: importeNetoRiepilogo, ivaIgnorado: riepIva } =
    extractRiepilogoImporteNeto(filteredRows, riepilogoIdx);
  if (riepIva) ivaIgnorado = true;

  const sliceStart = detStartIdx >= 0 ? detStartIdx + 1 : 0;
  const sliceEnd = riepilogoIdx > sliceStart ? riepilogoIdx : filteredRows.length;
  const detailRows = filteredRows.slice(sliceStart, sliceEnd);

  let colMap: ColumnMap | null = null;
  const parsedEntries: Array<{ item: ModuloComponente; lineaHint?: string }> = [];

  for (const row of detailRows) {
    const joined = row.filter(Boolean).join(' ');
    if (!joined) continue;
    if (isIvaLine(joined)) {
      ivaIgnorado = true;
      lineasIgnoradas++;
      continue;
    }
    if (!colMap) {
      const detected = detectColumnMap(row);
      if (detected) {
        colMap = detected;
        continue;
      }
    }
    if (isMetadataOrEmptyExtraRow(row)) {
      lineasIgnoradas++;
      continue;
    }
    const parsed = colMap
      ? parseRowWithColumnMap(row, colMap, reparaciones)
      : parseRowFallback(row, reparaciones);
    if (parsed) {
      parsedEntries.push(parsed);
    } else {
      lineasIgnoradas++;
    }
  }

  const firstLineaHint = parsedEntries.find((p) => p.lineaHint)?.lineaHint ?? '';
  const effectiveLineaLabel = lineaDetectada || firstLineaHint || catalogo;
  const suggestedLinea =
    preferredLinea?.trim() ||
    (effectiveLineaLabel
      ? sanitizeLineaName(effectiveLineaLabel)
      : DEFAULT_LINEA_MODULACION);

  const modulos = buildModulosFromComponents(parsedEntries, {
    catalogo: catalogo || firstLineaHint,
    pedido,
    importeNetoRiepilogo,
    defaultLinea: suggestedLinea,
  });

  if (modulos.length === 0) {
    warnings.push(
      'No se detectaron líneas de módulo en "Preventivo dettagliato". Puedes crear o completar el módulo manualmente en el modal.'
    );
    const fallbackCodigo =
      sourceFileName
        .replace(/\.[^.]+$/, '')
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 18) || 'MOD-001';
    const net =
      importeNetoRiepilogo !== null ? roundTo(importeNetoRiepilogo, 2) : 0;
    modulos.push({
      idModulo: `MOD-${fallbackCodigo}-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      linea: suggestedLinea,
      codigo: fallbackCodigo,
      descripcion: repairAranworldText(
        catalogo || sourceFileName.replace(/\.[^.]+$/, ''),
        reparaciones
      ),
      catalogo: catalogo || undefined,
      pedido: pedido || undefined,
      vigencia: getDefaultVigencia(),
      factor: DEFAULT_FACTOR_MODULACION,
      importeNeto: net,
      precioVenta: roundTo(net / DEFAULT_FACTOR_MODULACION, 2),
      pesoTotalKg: 0,
      volumenTotalM3: 0,
      bultosTotal: 0,
      componentes: [],
    });
  } else if (importeNetoRiepilogo === null) {
    warnings.push(
      'No se encontró un bloque "Riepilogo" con Importe Neto explícito; se usó la suma neta de las líneas detectadas.'
    );
  }

  return {
    modulos,
    catalogo: catalogo || firstLineaHint,
    pedido,
    lineaDetectada: suggestedLinea,
    detectedEncoding,
    importeNetoRiepilogo,
    lineasIgnoradas,
    ivaIgnorado,
    reparaciones: Array.from(reparaciones),
    warnings,
    sourceFileName,
  };
}

function findSheetByName(
  workbook: XLSX.WorkBook,
  candidates: string[]
): XLSX.WorkSheet | null {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
  const wanted = candidates.map(norm);
  const foundName = workbook.SheetNames.find((name) =>
    wanted.includes(norm(name))
  );
  return foundName ? workbook.Sheets[foundName] ?? null : null;
}

function sheetToRowsMatrix(sheet: XLSX.WorkSheet): string[][] {
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });
  return matrix
    .filter((row): row is unknown[] => Array.isArray(row))
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((cells) => cells.some(Boolean));
}

function normalizeHeaderCell(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function extractCabezaMeta(
  rows: string[][],
  tracker: Set<string>
): { catalogo: string; modelo: string; pedido: string; linea: string } {
  let catalogo = '';
  let modelo = '';
  let pedido = '';

  const readField = (patterns: RegExp[]): string => {
    // 1) Try tabular header row + next value row (common in CABEZA sheet)
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const cell = row[c];
        if (!cell) continue;
        const normCell = normalizeHeaderCell(cell);
        if (!patterns.some((p) => p.test(normCell))) continue;

        // Check inline key: value
        const inlineMatch = cell.match(/^[^:=-]{2,30}[:=]\s*(.+)$/);
        if (inlineMatch?.[1]?.trim()) {
          return repairAranworldText(inlineMatch[1], tracker);
        }

        // Check cell immediately to the right if it's a vertical key-value layout
        const rightVal = row[c + 1]?.trim();
        if (rightVal && rows.length > 2) {
          const rightNorm = normalizeHeaderCell(rightVal);
          const rightIsAnotherHeader = /^(catalogo|modelo|modello|pedido|ordine|data|fecha|cliente|listino|email|mail|cod|nota|agente|colore|finitura)/.test(
            rightNorm
          );
          if (!rightIsAnotherHeader && rightVal.length <= 60) {
            // Prefer row below when row looks like a wide column header table
            const belowVal = rows[r + 1]?.[c]?.trim();
            if (belowVal && row.filter(Boolean).length >= 3) {
              return repairAranworldText(belowVal, tracker);
            }
            return repairAranworldText(rightVal, tracker);
          }
        }

        // Check value directly below header cell
        const belowVal = rows[r + 1]?.[c]?.trim();
        if (belowVal) {
          return repairAranworldText(belowVal, tracker);
        }
      }
    }
    return '';
  };

  catalogo = readField([/^catalogo$/, /^catalog$/, /^collezione$/, /^coleccion$/]);
  modelo = readField([/^modelo$/, /^modello$/, /^linea$/, /^serie$/]);
  pedido = readField([/^pedido$/, /^ordine$/, /^order$/, /^commessa$/]);

  // Fallback: scan key-value rows joining strings
  if (!catalogo || !modelo) {
    const fallback = extractHeaderMeta(rows, tracker);
    if (!catalogo) catalogo = fallback.catalogo;
    if (!modelo) modelo = fallback.lineaDetectada;
    if (!pedido) pedido = fallback.pedido;
  }

  const linea = modelo
    ? normalizeModeloToLinea(modelo)
    : catalogo
      ? normalizeModeloToLinea(catalogo)
      : DEFAULT_LINEA_MODULACION;

  return { catalogo, modelo, pedido, linea };
}

interface SumarioTotals {
  importeNeto: number | null;
  pesoTotalKg: number | null;
  volumenTotalM3: number | null;
  bultosTotal: number | null;
  ivaIgnorado: boolean;
  lineasIgnoradas: number;
}

function extractSumarioTotals(rows: string[][]): SumarioTotals {
  let importeNeto: number | null = null;
  let pesoTotalKg: number | null = null;
  let volumenTotalM3: number | null = null;
  let bultosTotal: number | null = null;
  let ivaIgnorado = false;
  let lineasIgnoradas = 0;

  const cleanRows: string[][] = [];
  for (const row of rows) {
    const joined = row.filter(Boolean).join(' ').trim();
    if (!joined) continue;
    if (isNoiseLine(joined)) {
      lineasIgnoradas++;
      continue;
    }
    // Strip any inline JS garbage appended to cells
    const strippedRow = row.map((cell) => {
      if (isNoiseLine(cell)) {
        lineasIgnoradas++;
        return '';
      }
      return cell;
    });
    if (strippedRow.some(Boolean)) cleanRows.push(strippedRow);
  }

  const findRightmostPositiveNum = (row: string[]): number | null => {
    for (let i = row.length - 1; i >= 0; i--) {
      const c = row[i];
      if (!c) continue;
      const n = parseLocaleNumber(c);
      if (n !== null && n >= 0) return n;
      const inline = c.match(/([+-]?(?:\d{1,3}(?:[.,]\d{3})+|\d+)?[.,]\d+|\d+)\s*(?:€|eur|kg|m3|m³|bultos?|colli)?\s*$/i);
      if (inline?.[1]) {
        const pn = parseLocaleNumber(inline[1]);
        if (pn !== null && pn >= 0) return pn;
      }
    }
    return null;
  };

  for (let r = 0; r < cleanRows.length; r++) {
    const row = cleanRows[r];
    const joined = row.filter(Boolean).join(' ');
    const normJoined = normalizeHeaderCell(joined);

    if (isIvaLine(joined) && !/importe\s*neto|importo\s*netto|totale\s*netto/i.test(joined)) {
      ivaIgnorado = true;
      continue;
    }

    // Detect vertical table rows: label -> value
    if (
      importeNeto === null &&
      /(importe neto|importo netto|totale netto|subtotal neto|net amount|\bneto\b|\bnetto\b)/.test(normJoined) &&
      !/iva\s+inclusa|con\s+iva|lordo|totale\s+iva/.test(normJoined)
    ) {
      const n = findRightmostPositiveNum(row);
      if (n !== null && n > 0) {
        importeNeto = roundTo(n, 2);
      }
    }
    if (pesoTotalKg === null && /(peso total|total peso|peso totale|peso kg|\bpeso\b)/.test(normJoined)) {
      const n = findRightmostPositiveNum(row);
      if (n !== null && n > 0) pesoTotalKg = roundTo(n, 3);
    }
    if (volumenTotalM3 === null && /(volumen total|total volumen|volume totale|volumen m3|\bvolumen\b|\bvolume\b)/.test(normJoined)) {
      const n = findRightmostPositiveNum(row);
      if (n !== null && n > 0) volumenTotalM3 = roundTo(n, 4);
    }
    if (bultosTotal === null && /(total bultos|bultos total|totale colli|bultos|\bcolli\b)/.test(normJoined)) {
      const n = findRightmostPositiveNum(row);
      if (n !== null && n > 0) bultosTotal = roundTo(n, 2);
    }

    // Also detect horizontal header row + next row values
    if (r + 1 < cleanRows.length && row.filter(Boolean).length >= 2) {
      const nextRow = cleanRows[r + 1];
      row.forEach((cell, cIdx) => {
        if (!cell) return;
        const nc = normalizeHeaderCell(cell);
        const val = parseLocaleNumber(nextRow[cIdx]);
        if (val === null || val <= 0) return;
        if (
          importeNeto === null &&
          /(importe neto|importo netto|totale netto|subtotal neto|\bneto\b|\bnetto\b)/.test(nc) &&
          !/iva/.test(nc)
        ) {
          importeNeto = roundTo(val, 2);
        } else if (pesoTotalKg === null && /(peso total|peso totale|\bpeso\b)/.test(nc)) {
          pesoTotalKg = roundTo(val, 3);
        } else if (volumenTotalM3 === null && /(volumen total|volume totale|\bvolumen\b|\bvolume\b|m3)/.test(nc)) {
          volumenTotalM3 = roundTo(val, 4);
        } else if (bultosTotal === null && /(total bultos|bultos total|totale colli|bultos|\bcolli\b)/.test(nc)) {
          bultosTotal = roundTo(val, 2);
        }
      });
    }
  }

  return {
    importeNeto,
    pesoTotalKg,
    volumenTotalM3,
    bultosTotal,
    ivaIgnorado,
    lineasIgnoradas,
  };
}

function convertDriveLinkToThumbnail(raw: string): string | undefined {
  const fileMatch = raw.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (fileMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w800`;
  }
  const idMatch = raw.match(
    /drive\.google\.com\/(?:open|uc|thumbnail)\?[^#"'<>\s]*\bid=([a-zA-Z0-9_-]{10,})/i
  );
  if (idMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w800`;
  }
  const lh3Match = raw.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (lh3Match?.[1]) {
    return `https://drive.google.com/thumbnail?id=${lh3Match[1]}&sz=w800`;
  }
  return undefined;
}

/**
 * Scans every cell value, formatted text, formula (e.g. =HYPERLINK(...)),
 * and hyperlink target in a worksheet for a Google Drive image link.
 */
export function extractDriveImageUrlFromSheet(
  sheet: XLSX.WorkSheet | null | undefined
): string | undefined {
  if (!sheet) return undefined;
  for (const key of Object.keys(sheet)) {
    if (key.startsWith('!')) continue;
    const cell = sheet[key] as XLSX.CellObject | undefined;
    if (!cell) continue;
    const candidates = [
      cell.l?.Target,
      typeof cell.v === 'string' ? cell.v : undefined,
      typeof cell.w === 'string' ? cell.w : undefined,
      typeof cell.f === 'string' ? cell.f : undefined,
    ];
    for (const candidate of candidates) {
      if (!candidate) continue;
      if (!/(drive\.google\.com|lh3\.googleusercontent\.com)/i.test(candidate)) {
        continue;
      }
      const normalized = convertDriveLinkToThumbnail(candidate);
      if (normalized) return normalized;
    }
  }
  return undefined;
}

function parseAranworldStructuredWorkbook(
  workbook: XLSX.WorkBook,
  fileName: string,
  preferredLinea?: string
): ParsedAranworldResult | null {
  const cabezaSheet = findSheetByName(workbook, ['CABEZA', 'CABECERA', 'HEADER', 'INTESTAZIONE']);
  const detalleSheet = findSheetByName(workbook, ['DETALLE', 'DETTAGLIO', 'DETAIL', 'ITEMS']);
  const sumarioSheet = findSheetByName(workbook, ['SUMARIO', 'RESUMEN', 'RIEPILOGO', 'TOTALI', 'SUMMARY']);

  if (!detalleSheet && !cabezaSheet && !sumarioSheet) {
    return null;
  }

  // Scan CABEZA and DETALLE (then any remaining sheets as fallback) for Google Drive image URLs
  let detectedDriveImageUrl =
    extractDriveImageUrlFromSheet(cabezaSheet) ??
    extractDriveImageUrlFromSheet(detalleSheet);
  if (!detectedDriveImageUrl) {
    for (const name of workbook.SheetNames) {
      const found = extractDriveImageUrlFromSheet(workbook.Sheets[name]);
      if (found) {
        detectedDriveImageUrl = found;
        break;
      }
    }
  }

  const reparaciones = new Set<string>();
  const warnings: string[] = [];
  let lineasIgnoradas = 0;

  const cabezaRows = cabezaSheet ? sheetToRowsMatrix(cabezaSheet) : [];
  const detalleRows = detalleSheet ? sheetToRowsMatrix(detalleSheet) : [];
  const sumarioRows = sumarioSheet ? sheetToRowsMatrix(sumarioSheet) : [];

  const cabezaMeta = extractCabezaMeta(cabezaRows, reparaciones);
  const sumario = extractSumarioTotals(sumarioRows);
  lineasIgnoradas += sumario.lineasIgnoradas;
  let ivaIgnorado = sumario.ivaIgnorado;

  const lineaHints = [cabezaMeta.modelo, cabezaMeta.linea, cabezaMeta.catalogo].filter(Boolean);

  // Detect column map in DETALLE while explicitly ignoring any "ID" row-number column
  let headerRowIdx = -1;
  let colMap: ColumnMap | null = null;
  let idColIdx = -1;

  for (let i = 0; i < Math.min(detalleRows.length, 20); i++) {
    const row = detalleRows[i];
    const detected = detectColumnMap(row);
    if (detected) {
      headerRowIdx = i;
      colMap = detected;
      idColIdx = row.findIndex((c) => /^id$/i.test(c.trim()));
      break;
    }
  }

  const parsedEntries: Array<{ item: ModuloComponente; lineaHint?: string }> = [];
  const dataRows = headerRowIdx >= 0 ? detalleRows.slice(headerRowIdx + 1) : detalleRows;

  for (const rawRow of dataRows) {
    const joined = rawRow.filter(Boolean).join(' ').trim();
    if (!joined) continue;
    if (isNoiseLine(joined)) {
      lineasIgnoradas++;
      continue;
    }
    if (isIvaLine(joined)) {
      ivaIgnorado = true;
      lineasIgnoradas++;
      continue;
    }
    if (isMetadataOrEmptyExtraRow(rawRow)) {
      lineasIgnoradas++;
      continue;
    }

    // Blank out ID column so row numbers like "6" are never misread as code/quantity
    const row = rawRow.map((cell, idx) => (idx === idColIdx ? '' : cell));
    const parsed = colMap
      ? parseRowWithColumnMap(row, colMap, reparaciones)
      : parseRowFallback(row, reparaciones);

    if (!parsed) {
      lineasIgnoradas++;
      continue;
    }

    // Split "@" dimensions and strip repeated code / line prefixes
    const cleaned = cleanModuloDescriptionWithDimensions(
      parsed.item.descripcion,
      parsed.item.codigo,
      parsed.item.dimensiones ?? '',
      lineaHints,
      reparaciones
    );

    parsed.item = {
      ...parsed.item,
      descripcion: cleaned.descripcion,
      ...(cleaned.dimensiones ? { dimensiones: cleaned.dimensiones } : {}),
    };

    parsedEntries.push(parsed);
  }

  const targetLinea = preferredLinea?.trim()
    ? sanitizeLineaName(preferredLinea)
    : cabezaMeta.linea || DEFAULT_LINEA_MODULACION;

  const modulos = buildModulosFromComponents(parsedEntries, {
    catalogo: cabezaMeta.catalogo || cabezaMeta.modelo,
    pedido: cabezaMeta.pedido,
    importeNetoRiepilogo: sumario.importeNeto,
    defaultLinea: targetLinea,
  });

  // Override physical totals & Importe Neto with SUMARIO when there is a single module
  if (modulos.length === 1) {
    const m = modulos[0];
    const detailedVol = m.volumenTotalM3;
    let finalVol = detailedVol;
    if (sumario.volumenTotalM3 !== null && sumario.volumenTotalM3 > 0) {
      // If SUMARIO is rounded to 2 decimals (e.g. 0.18) and detailed sum is 0.1808, keep higher precision
      if (detailedVol > 0 && Math.abs(sumario.volumenTotalM3 - detailedVol) < 0.01) {
        finalVol = Math.max(detailedVol, 0);
      } else {
        finalVol = sumario.volumenTotalM3;
      }
    }
    const finalNeto =
      sumario.importeNeto !== null && sumario.importeNeto > 0
        ? roundTo(sumario.importeNeto, 2)
        : m.importeNeto;
    const finalPeso =
      sumario.pesoTotalKg !== null && sumario.pesoTotalKg > 0
        ? roundTo(sumario.pesoTotalKg, 3)
        : m.pesoTotalKg;
    const finalBultos =
      sumario.bultosTotal !== null && sumario.bultosTotal > 0
        ? roundTo(sumario.bultosTotal, 2)
        : m.bultosTotal;

    modulos[0] = {
      ...m,
      linea: targetLinea,
      catalogo: cabezaMeta.catalogo || m.catalogo,
      importeNeto: finalNeto,
      precioVenta: roundTo(finalNeto / DEFAULT_FACTOR_MODULACION, 2),
      pesoTotalKg: finalPeso,
      volumenTotalM3: roundTo(finalVol, 4),
      bultosTotal: finalBultos,
      ...(detectedDriveImageUrl ? { imagenUrl: detectedDriveImageUrl } : {}),
      fechaCreacion: new Date().toISOString(),
    };
  } else if (modulos.length > 1) {
    modulos.forEach((m, idx) => {
      modulos[idx] = {
        ...m,
        linea: targetLinea,
        catalogo: cabezaMeta.catalogo || m.catalogo,
        precioVenta: roundTo(m.importeNeto / DEFAULT_FACTOR_MODULACION, 2),
        ...(detectedDriveImageUrl ? { imagenUrl: detectedDriveImageUrl } : {}),
        fechaCreacion: new Date().toISOString(),
      };
    });
  } else {
    const fallbackCodigo =
      fileName
        .replace(/\.[^.]+$/, '')
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 18) || 'MOD-001';
    const net = sumario.importeNeto !== null ? roundTo(sumario.importeNeto, 2) : 0;
    warnings.push(
      'No se encontraron filas válidas en la pestaña DETALLE. Verifica y completa el módulo antes de guardar.'
    );
    modulos.push({
      idModulo: `MOD-${fallbackCodigo}-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      linea: targetLinea,
      codigo: fallbackCodigo,
      descripcion: cabezaMeta.modelo || cabezaMeta.catalogo || fallbackCodigo,
      catalogo: cabezaMeta.catalogo || undefined,
      pedido: cabezaMeta.pedido || undefined,
      vigencia: getDefaultVigencia(),
      factor: DEFAULT_FACTOR_MODULACION,
      importeNeto: net,
      precioVenta: roundTo(net / DEFAULT_FACTOR_MODULACION, 2),
      pesoTotalKg: sumario.pesoTotalKg ?? 0,
      volumenTotalM3: sumario.volumenTotalM3 ?? 0,
      bultosTotal: sumario.bultosTotal ?? 0,
      ...(detectedDriveImageUrl ? { imagenUrl: detectedDriveImageUrl } : {}),
      componentes: [],
      fechaCreacion: new Date().toISOString(),
    });
  }

  return {
    modulos,
    catalogo: cabezaMeta.catalogo || cabezaMeta.modelo,
    pedido: cabezaMeta.pedido,
    lineaDetectada: targetLinea,
    detectedEncoding: 'xlsx',
    importeNetoRiepilogo: sumario.importeNeto,
    lineasIgnoradas,
    ivaIgnorado,
    reparaciones: Array.from(reparaciones),
    warnings,
    sourceFileName: fileName,
  };
}

export async function parseAranworldFile(
  file: File,
  preferredLinea?: string
): Promise<ParsedAranworldResult> {
  const lowerName = file.name.toLowerCase();
  const buffer = await readFileAsArrayBuffer(file);

  if (lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls')) {
    const workbook = XLSX.read(buffer, { type: 'array' });
    const structured = parseAranworldStructuredWorkbook(
      workbook,
      file.name,
      preferredLinea
    );
    if (structured) return structured;

    let detectedDriveImageUrl: string | undefined;
    const allRows: string[][] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;
      if (!detectedDriveImageUrl) {
        detectedDriveImageUrl = extractDriveImageUrlFromSheet(sheet);
      }
      const matrix = sheetToRowsMatrix(sheet);
      allRows.push(...matrix);
      if (allRows.length > 0 && detectedDriveImageUrl) break;
    }
    const parsedGeneric = parseRowsMatrix(allRows, file.name, 'xlsx', preferredLinea);
    if (detectedDriveImageUrl) {
      parsedGeneric.modulos = parsedGeneric.modulos.map((m) => ({
        ...m,
        imagenUrl: m.imagenUrl || detectedDriveImageUrl,
      }));
    }
    return parsedGeneric;
  }

  const { text, encoding } = decodeAranworldTextBuffer(buffer);
  const rawLines = text.split(/\r?\n/);
  const delimiter = detectDelimiter(rawLines);
  const rows = rawLines.map((line) => {
    if (delimiter === ';' || delimiter === '\t' || delimiter === ',') {
      return splitDelimitedLine(line, delimiter);
    }
    return line.split(/\s{2,}/).map((c) => c.trim());
  });

  return parseRowsMatrix(rows, file.name, encoding, preferredLinea);
}
