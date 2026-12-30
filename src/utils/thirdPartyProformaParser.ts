export interface PositionedToken {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface VisualLine {
  y: number;
  tokens: PositionedToken[];
  text: string;
}

export interface DetectedColumns {
  codigo?: number;
  descripcion?: number;
  acabado?: number;
  cantidad?: number;
  precioUnit?: number;
  precioTotal?: number;
}

export interface ParsedProformaCandidate {
  ambiente: string;
  codigo: string;
  descripcion: string;
  acabado: string;
  cantidad: number;
  precioListaUsd: number;
  paginaOrigen: number;
  needsReview: boolean;
  reviewReason: string;
}

export interface ParserState {
  currentAmbiente: string;
  activeCols: DetectedColumns | null;
  runningItemCount: number;
}

export type PageRangeValidation =
  | { ok: true; from: number; to: number }
  | { ok: false; error: string };

const FOOTER_NOISE_PATTERNS = [
  /\bpage\s+\d+\s+(?:of|de|di)\s+\d+\b/i,
  /\bp[aá]gina\s+\d+\s+de\s+\d+\b/i,
  /\bpagina\s+\d+\s+di\s+\d+\b/i,
  /file:\/\/\/[^\s]*/i,
  /^www\./i,
];

const METADATA_LINE_RE =
  /\b(?:quote\s*(?:#|no\.?|number)?|invoice\s*(?:#|no\.?)?|order\s*(?:#|no\.?)?|p\.?o\.?\s*(?:#|no\.?)?|reference\s*:|ref\s*:|tel(?:ephone)?\s*:|phone\s*:|fax\s*:|email\s*:|e-mail\s*:|prepared\s+(?:for|by)|bill\s+to|ship\s+to|sold\s+to|address\s*:|direcci[oó]n\s*:|tel[eé]fono\s*:|cliente\s*:|proyecto\s*:|fecha\s*:|date\s*:|valid\s+until|v[aá]lida\s+hasta)\b/i;

const SUMMARY_LINE_RE =
  /^(?:sub[\s-]?total|total(?:\s+general|\s+usd|\s+eur|\s+neto|\s+bruto|\s+list|\s+price|\s+amount|\s+for|\s+quote|\s+order)?|grand\s+total|tax|sales\s+tax|iva|impuesto|discount|descuento|shipping|flete|freight|handling|delivery|installation|instalaci[oó]n|balance(?:\s+due)?|deposit|dep[oó]sito|summary|resumen|terms(?:\s+and\s+conditions)?|t[eé]rminos|conditions|condiciones|notes|notas|warranty|garant[ií]a|page|p[aá]gina)\b/i;

const ROOM_HEADER_BASE_RE =
  /\b(?:kitchen|cocina|island|isla|scullery|laundry|lavander[ií]a|pantry|butler(?:'s)?\s+pantry|alacena|despensa|bath(?:room)?|ba[ñn]o|master(?:\s+(?:bath(?:room)?|bed(?:room)?|closet|suite|vanity))?|powder(?:\s+room)?|guest(?:\s+bath(?:room)?|\s+room)?|ensuite|en-suite|half\s+bath|vanity|closet|walk[-\s]?in(?:\s+closet)?|dressing(?:\s+room)?|vestidor|bar|wet\s+bar|wine(?:\s+room|\s+cellar)?|office|oficina|study|estudio|library|media(?:\s+room)?|living(?:\s+room)?|sala|dining(?:\s+room)?|comedor|foyer|entry|mudroom|garage|outdoor(?:\s+kitchen)?|bbq|terraza|terrace|pool\s+bath|rec[aá]mara|habitaci[oó]n|ambiente|espacio|room|zone|zona)\b/i;

const NON_ROOM_HEADER_RE =
  /\b(?:DATE|FECHA|CLIENT|CLIENTE|PROJECT|PROYECTO|ADDRESS|DIRECCI[OÓ]N|EMAIL|PHONE|TEL|FAX|QUOTE|PROFORMA|SPECIFICATIONS?|TERMS|CONDITIONS|SUMMARY|TOTAL|SUBTOTAL|INVOICE|ORDER|BILL\s+TO|SHIP\s+TO|NOTES|SIGNATURE|WARRANTY|DESCRIPTION|UNIT\s+PRICE|QTY|QUANTITY|AMOUNT)\b/i;

const FINISH_LABEL_RE =
  /\b(?:finish(?:es)?|acabado|color|colour|finitura|material|front|door\s+finish|trim|hardware\s+finish)\s*[:=\-]\s*(.+)$/i;

const NON_SKU_WORD_DIGIT_RE =
  /^(?:room|bath(?:room)?|master|powder|kitchen|floor|level|phase|stage|page|pag|fig|zone|area|section|sec|unit|qty|usd|eur|date|tel|ext|rev|ver|v|no|item|line|pos|part|mod|model|spec|drawing|dwg|elev|sheet|ref|po|inv|quote|order|step|option|alt|box|pkg|pack|set|pair|lot|tier|col|row|group|grp)\d*$/i;

const DIMENSION_TOKEN_RE =
  /^\d+(?:[.,]\d+)?(?:\s*(?:x|×)\s*\d+(?:[.,]\d+)?)*(?:mm|cm|in|ft|m|kg|lb|lbs|oz|g|v|w|h|d|a|hz|gal|pcs|ea|und|unds|sf|sq|sf|l|ml|deg|°)?$/i;

const EXPLICIT_CURRENCY_PATTERNS = [
  /\bUSD\s*\$\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,]\d{1,2}))?/gi,
  /\bUS\$\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,]\d{1,2}))?/gi,
  /\bEUR\s*€?\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,]\d{1,2}))?/gi,
  /\$\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,]\d{1,2}))?/g,
  /€\s*(\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,]\d{1,2}))?/g,
  /\bUSD\s+(\d{1,3}(?:[.,]\d{3})+|\d+)(?:([.,]\d{1,2}))?/gi,
  /(\d{1,3}(?:[.,]\d{3})+|\d+)([.,]\d{1,2})\s*(?:USD|EUR)\b/gi,
  /(\d{1,3}(?:[.,]\d{3})+|\d+)\s*(?:USD|EUR)\b/gi,
];

const STANDALONE_DECIMAL_PRICE_RE =
  /(?<![A-Za-z0-9/])(\d{1,3}(?:,\d{3})+\.\d{2}|\d{1,3}(?:\.\d{3})+,\d{2}|\d+\.\d{2}|\d+,\d{2})(?![A-Za-z0-9])/g;

const QTY_LABELED_RE =
  /(?<![A-Za-z0-9])(?:qty|q\.?ty|quantity|cant(?:idad)?|qta)\s*(?:[:.#=\-]\s*|\s+)(\d{1,4}(?:[.,]\d+)?)(?![A-Za-z0-9])/i;

const QTY_LABELED_GLOBAL_RE =
  /(?<![A-Za-z0-9])(?:qty|q\.?ty|quantity|cant(?:idad)?|qta)\s*(?:[:.#=\-]\s*|\s+)(\d{1,4}(?:[.,]\d+)?)(?![A-Za-z0-9])/gi;

const QTY_UNIT_SUFFIX_RE =
  /\b(\d{1,4})\s*(?:pcs|pc|ea|each|und|unds|units?|u\.?)\b/i;

const ROUGH_IN_RE =
  /\b(?:rough[\s-]?in|valve\s+body|in[\s-]?wall\s+(?:body|rough|valve)|concealed\s+body|mounting\s+box|cartridge\s+only|extension\s+kit\s+rough)\b/i;

const KNOWN_FINISH_NAMES = [
  'Brushed Stainless Steel',
  'Polished Stainless Steel',
  'Brushed Satin Nickel',
  'Aged Brushed Brass',
  'Antique Brushed Brass',
  'Unlacquered Brass',
  'Oil Rubbed Bronze',
  'Champagne Bronze',
  'Venetian Bronze',
  'Brushed Bronze',
  'Rubbed Bronze',
  'Antique Bronze',
  'Polished Nickel',
  'Brushed Nickel',
  'Satin Nickel',
  'Polished Chrome',
  'Brushed Chrome',
  'Satin Chrome',
  'Brushed Gold',
  'Polished Gold',
  'Satin Gold',
  'Rose Gold',
  'Matte Black',
  'Satin Black',
  'Flat Black',
  'Gloss Black',
  'Matte White',
  'Gloss White',
  'Satin White',
  'Brushed Brass',
  'Polished Brass',
  'Satin Brass',
  'Aged Brass',
  'Antique Brass',
  'Brushed Copper',
  'Polished Copper',
  'Antique Copper',
  'Satin Copper',
  'Stainless Steel',
  'Brushed Pewter',
  'Antique Pewter',
  'Brushed Titanium',
  'Graphite',
  'Gunmetal',
  'Titanium',
  'Chrome',
  'Pewter',
  'Bronze',
  'Nickel',
  'Brass',
  'Copper',
];

const KNOWN_FINISH_REGEXES = KNOWN_FINISH_NAMES.map((name) => ({
  name,
  re: new RegExp(
    `(?<![A-Za-z0-9])${name.replace(/\s+/g, '\\s+')}(?![A-Za-z0-9])`,
    'i'
  ),
}));

const SPEC_FOOTER_NOISE_PATTERNS = [
  /spec\s*sheet\s*[·•|\-–—:]?\s*specifications?\s*p\.?\s*\d*/gi,
  /\bspecifications?\s*p\.?\s*\d+\b/gi,
  /\bthe\s+rubinet\s+faucet\s+company(?:\s+inc\.?|\s+ltd\.?)?(?:[^.\n]{0,120})?/gi,
  /\brubinet\s+faucet\s+company\b/gi,
  /\b\+?1?[\s.-]?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g,
  /\b\d[\s.-]?8(?:00|88|77|66|55|44|33)[\s.-]\d{3}[\s.-]\d{4}\b/g,
  /https?:\/\/\S+/gi,
  /\bwww\.[a-z0-9.-]+\.[a-z]{2,}(?:\/\S*)?/gi,
  /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi,
  /\brubinet\.com(?:\/\S*)?/gi,
  /\bpage\s+\d+\s+(?:of|de|di)\s+\d+\b/gi,
  /\bp[aá]gina\s+\d+\s+de\s+\d+\b/gi,
  /\bprinted\s+on\s+\d{1,2}\/\d{1,2}\/\d{2,4}\b/gi,
];

export function isRoughInItem(text: string): boolean {
  return ROUGH_IN_RE.test(text);
}

export function detectFinishInText(
  text: string,
  options?: { skipIfRoughIn?: boolean }
): { finish: string; matchedText: string; isExplicitLabel: boolean } | null {
  const labeled = text.match(FINISH_LABEL_RE);
  if (labeled?.[1]) {
    const raw = labeled[1]
      .replace(/[·•|].*$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (raw) {
      return { finish: raw, matchedText: labeled[0], isExplicitLabel: true };
    }
  }
  if (options?.skipIfRoughIn && isRoughInItem(text)) {
    return null;
  }
  for (const entry of KNOWN_FINISH_REGEXES) {
    const m = text.match(entry.re);
    if (m?.[0]) {
      return { finish: entry.name, matchedText: m[0], isExplicitLabel: false };
    }
  }
  return null;
}

export function cleanExtractedDescriptionNoise(
  rawDesc: string,
  codigo: string,
  acabado?: string
): string {
  let out = String(rawDesc ?? '');
  for (const pat of SPEC_FOOTER_NOISE_PATTERNS) {
    out = out.replace(pat, ' ');
  }
  // Separar Qty <n> residuales de la descripción (incluyendo "(Qty 2)")
  out = out
    .replace(/\(\s*(?:qty|q\.?ty|quantity|cant(?:idad)?|qta)\s*(?:[:.#=\-]\s*|\s+)\d+(?:[.,]\d+)?\s*\)/gi, ' ')
    .replace(QTY_LABELED_GLOBAL_RE, ' ')
    .replace(QTY_UNIT_SUFFIX_RE, ' ');
  // Quitar etiqueta explícita de acabado residual
  out = out.replace(FINISH_LABEL_RE, ' ');
  // Quitar código repetido al inicio (o exactamente repetido con separador)
  const cleanCode = String(codigo ?? '').trim();
  if (cleanCode && !/^ITEM-\d+$/i.test(cleanCode)) {
    const escCode = cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`^\\s*${escCode}\\s*[:\\-–—·•,|]?\\s*`, 'i'), ' ');
    out = out.replace(new RegExp(`\\b${escCode}\\b`, 'gi'), ' ');
  }
  // Quitar nombre de acabado ya extraído de la descripción
  const cleanFinish = String(acabado ?? '').trim();
  if (cleanFinish && cleanFinish !== '—') {
    for (const part of cleanFinish.split(';').map((s) => s.trim()).filter(Boolean)) {
      const escFin = part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      out = out.replace(new RegExp(`(?<![A-Za-z0-9])${escFin}(?![A-Za-z0-9])`, 'gi'), ' ');
    }
  }
  out = out
    .replace(/\(\s*\)/g, ' ')
    .replace(/\[\s*\]/g, ' ')
    .replace(/\b(?:t|tel|phone|fax|ph)\s*[:.]?\s*$/gi, ' ')
    .replace(/[·•]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—:|,;·•.]+|[\s\-–—:|,;·•.]+$/g, '')
    .trim();
  return out;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function parsePageInput(raw: string): number | null {
  const cleaned = raw.trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const parsed = Number.parseInt(cleaned, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return null;
  return parsed;
}

export function validatePageRange(
  rawFrom: string,
  rawTo: string,
  totalPages: number
): PageRangeValidation {
  const from = parsePageInput(rawFrom);
  if (from === null) {
    return { ok: false, error: 'Ingresa un número de página válido en "Desde" (ej. 2 o 02).' };
  }
  const to = parsePageInput(rawTo);
  if (to === null) {
    return { ok: false, error: 'Ingresa un número de página válido en "Hasta" (ej. 18).' };
  }
  if (from < 1) {
    return { ok: false, error: '"Desde" debe ser mayor o igual a 1.' };
  }
  if (from > totalPages) {
    return { ok: false, error: `"Desde" (${from}) no puede superar el total de páginas (${totalPages}).` };
  }
  if (to > totalPages) {
    return { ok: false, error: `"Hasta" (${to}) no puede superar el total de páginas (${totalPages}).` };
  }
  if (from > to) {
    return { ok: false, error: `"Desde" (${from}) no puede ser mayor que "Hasta" (${to}).` };
  }
  return { ok: true, from, to };
}

export function parseLocaleMoneyValue(raw: string): number | null {
  const cleaned = raw.replace(/(?:USD|EUR|US\$|\$|€|\s)/gi, '').trim();
  if (!cleaned || !/^[+-]?\d[\d.,]*$/.test(cleaned)) return null;

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  let normalized = cleaned;

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const decimals = cleaned.length - lastComma - 1;
    if (decimals === 2 || decimals === 1) {
      normalized = cleaned.replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastDot > -1) {
    const decimals = cleaned.length - lastDot - 1;
    if (decimals === 3 && cleaned.split('.').length > 1) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const num = Number.parseFloat(normalized);
  return Number.isFinite(num) ? num : null;
}

function isNoiseLine(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (FOOTER_NOISE_PATTERNS.some((re) => re.test(t))) return true;
  if (/^spec\s*sheet\s*[·•|\-–—:]?\s*specifications?/i.test(t)) return true;
  if (/^the\s+rubinet\s+faucet\s+company\b/i.test(t)) return true;
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d{2}/.test(t) && t.length < 30) {
    return true;
  }
  return false;
}

export function extractVisualLinesFromTextItems(items: unknown[]): VisualLine[] {
  const tokens: PositionedToken[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as {
      str?: string;
      transform?: number[];
      width?: number;
      height?: number;
    };
    const str = String(rec.str ?? '').trim();
    if (!str) continue;
    const tr = Array.isArray(rec.transform) ? rec.transform : [1, 0, 0, 1, 0, 0];
    tokens.push({
      str,
      x: Number(tr[4]) || 0,
      y: Number(tr[5]) || 0,
      w: Number(rec.width) || 0,
      h: Math.abs(Number(rec.height) || Number(tr[3]) || 10),
    });
  }
  if (tokens.length === 0) return [];

  const sorted = tokens.sort((a, b) => {
    if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
    return a.x - b.x;
  });

  const groups: PositionedToken[][] = [];
  for (const tok of sorted) {
    const prev = groups[groups.length - 1];
    if (!prev) {
      groups.push([tok]);
      continue;
    }
    const avgY = prev.reduce((s, t) => s + t.y, 0) / prev.length;
    if (Math.abs(tok.y - avgY) <= 4.5) {
      prev.push(tok);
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
    .filter((l) => !isNoiseLine(l.text));
}

export function detectHeaderColumns(line: VisualLine): DetectedColumns | null {
  const lower = line.text.toLowerCase();
  const hasCode = /\b(cod(?:e|igo|ice)?|sku|part\s*(?:no|#|number)?|item(?:\s*#)?|ref)\b/.test(lower);
  const hasDesc = /\b(desc(?:ription|ripci[oó]n|rizione)?|product(?:o)?|model(?:o)?|detalle)\b/.test(lower);
  const hasPrice = /\b(price|precio|prezzo|unit|list|amount|total|importe|valor|usd|eur)\b/.test(lower);
  if (!(hasPrice && (hasCode || hasDesc))) return null;

  const cols: DetectedColumns = {};
  for (const tok of line.tokens) {
    const t = tok.str.toLowerCase();
    if (cols.codigo === undefined && /^(cod|code|codigo|código|codice|sku|item|ref|part)/.test(t)) {
      cols.codigo = tok.x;
    } else if (cols.descripcion === undefined && /^(desc|description|descripción|descripcion|descrizione|product|producto)/.test(t)) {
      cols.descripcion = tok.x;
    } else if (cols.acabado === undefined && /^(finish|acabado|color|colour|finitura)/.test(t)) {
      cols.acabado = tok.x;
    } else if (cols.cantidad === undefined && /^(qty|qt|q\.?ty|cant|cantidad|qta|pcs|und)/.test(t)) {
      cols.cantidad = tok.x;
    } else if (cols.precioTotal === undefined && /^(total|ext|extended|amount|importe|subtotal|line\s*total)/.test(t)) {
      cols.precioTotal = tok.x;
    } else if (cols.precioUnit === undefined && /^(unit|price|precio|prezzo|list|lista|msrp|valor|rate)/.test(t)) {
      cols.precioUnit = tok.x;
    }
  }
  return Object.keys(cols).length >= 2 ? cols : null;
}

export function looksLikeSkuCode(raw: string, strictStandalone = false): boolean {
  const clean = raw.replace(/^[\s,;:()[\]#]+|[\s,;:()[\]]+$/g, '').trim();
  if (!clean) return false;
  if (/[$€%]/.test(clean)) return false;
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(clean)) return false;
  if (/^\d+\/\d+$/.test(clean)) return false;
  if (/^\d{4}$/.test(clean)) return false;
  if (DIMENSION_TOKEN_RE.test(clean)) return false;
  if (/^\d+[xX×]\d+/.test(clean)) return false;
  if (/^\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})$/.test(clean)) return false;
  if (/^(?:USD|EUR|US\$|QTY|TOT|SUB|TAX|IVA|PAGE|PAG|POS|NO|REF|SKU|CODE|EA|EACH|PCS|UNIT|UNITS|UND|UNDS|LIST|PRICE|TOTAL|SUBTOTAL|NET|GROSS|MSRP|STD|MAX|MIN)$/i.test(clean)) {
    return false;
  }
  if (NON_SKU_WORD_DIGIT_RE.test(clean)) return false;
  if (/^(?:https?:|www\.)/i.test(clean)) return false;
  if (/@/.test(clean)) return false;
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{1,25}$/.test(clean)) return false;

  const hasDigit = /\d/.test(clean);
  const hasLetter = /[A-Za-z]/.test(clean);

  // Classic SKU patterns like 8MGNRLSNSN, 1JR100, 9DPU13SNSN, B30FH, TCD-102
  if (hasDigit && hasLetter) {
    if (clean.length >= 4) {
      // Avoid things like 100mm, 24in, 30W, 12V already handled, plus 2025A? Keep >= 4 valid
      if (/^(?:19|20)\d{2}[A-Z]?$/i.test(clean)) return false;
      if (/^\d{1,4}(?:mm|cm|in|ft|kg|lb|lbs|oz|ml|gal|hz|rpm|deg|sq|sf)$/i.test(clean)) return false;
      if (/^\d{1,2}(?:st|nd|rd|th)$/i.test(clean)) return false;
      if (/^\d+(?:-[A-Z]{1,2})?$/i.test(clean) && clean.length <= 4) return false;
      return true;
    }
    return !strictStandalone && clean.length >= 2;
  }

  // Hyphenated uppercase code without digits (e.g. OLMO-XL)
  if (/^[A-Z]{2,}-[A-Z0-9]{2,}$/.test(clean) && clean.length >= 5) {
    return true;
  }

  return false;
}

export function isLikelyRoomHeader(line: VisualLine): string | null {
  const text = line.text.trim();
  if (!text || text.length < 3 || text.length > 56) return null;
  if (SUMMARY_LINE_RE.test(text)) return null;
  if (METADATA_LINE_RE.test(text)) return null;
  if (/[$€]|\bUSD\b|\bEUR\b|\bQTY\b|\bCANT\b/i.test(text)) return null;
  if (/\d+[.,]\d{2}\b/.test(text)) return null;
  if (detectHeaderColumns(line)) return null;

  const cleaned = text.replace(/[:\-–|]+$/, '').trim();
  const lettersOnly = cleaned.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
  if (lettersOnly.length < 3) return null;

  // Reject lines that contain real SKU tokens like 8MGNRLSNSN
  if (line.tokens.some((tok) => looksLikeSkuCode(tok.str, true))) {
    return null;
  }

  if (ROOM_HEADER_BASE_RE.test(cleaned) && cleaned.split(/\s+/).length <= 5) {
    // Allow "KITCHEN", "POWDER", "BATHROOM 1", "MASTER 1", "MASTER BATH 2", etc.
    if (NON_ROOM_HEADER_RE.test(cleaned)) return null;
    return cleaned;
  }

  const isAllUpper = lettersOnly === lettersOnly.toUpperCase();
  if (isAllUpper && line.tokens.length <= 4 && !/\d{3,}/.test(cleaned)) {
    if (NON_ROOM_HEADER_RE.test(cleaned)) return null;
    return cleaned;
  }
  return null;
}

interface MoneyHit {
  raw: string;
  value: number;
  explicitCurrency: boolean;
  labelHint: 'unit' | 'total' | 'unknown';
  start: number;
  end: number;
}

function inferLabelHint(text: string): 'unit' | 'total' | 'unknown' {
  const lower = text.toLowerCase();
  if (/\b(?:ext(?:ended)?|line\s+total|total\s+price|subtotal|amount|importe)\b/.test(lower)) {
    return 'total';
  }
  if (/\b(?:unit(?:\s+price)?|list(?:\s+price)?|each|ea\b|msrp|rate|precio\s+unit|valor\s+unit)\b/.test(lower)) {
    return 'unit';
  }
  return 'unknown';
}

function extractMoneyHitsFromText(text: string): MoneyHit[] {
  const hits: MoneyHit[] = [];
  const usedRanges: Array<[number, number]> = [];
  const overlaps = (s: number, e: number) =>
    usedRanges.some(([us, ue]) => s < ue && e > us);

  const labelHint = inferLabelHint(text);

  for (const baseRe of EXPLICIT_CURRENCY_PATTERNS) {
    const re = new RegExp(baseRe.source, baseRe.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const start = m.index;
      const end = m.index + m[0].length;
      if (overlaps(start, end)) continue;
      const val = parseLocaleMoneyValue(m[0]);
      if (val !== null && val > 0 && val < 10_000_000) {
        usedRanges.push([start, end]);
        hits.push({
          raw: m[0].trim(),
          value: val,
          explicitCurrency: true,
          labelHint,
          start,
          end,
        });
      }
    }
  }

  // Standalone decimal amounts like 1,250.00 or 450.00
  const decRe = new RegExp(STANDALONE_DECIMAL_PRICE_RE.source, STANDALONE_DECIMAL_PRICE_RE.flags);
  let dm: RegExpExecArray | null;
  while ((dm = decRe.exec(text)) !== null) {
    const start = dm.index;
    const end = dm.index + dm[0].length;
    if (overlaps(start, end)) continue;
    const before = text.slice(Math.max(0, start - 18), start).toLowerCase();
    const after = text.slice(end, Math.min(text.length, end + 8)).toLowerCase();
    if (/(?:width|height|depth|dim|size|weight|mm|cm|in|ft|kg|lb|dia|x)\s*[:=]?\s*$/.test(before)) {
      continue;
    }
    if (/^\s*(?:mm|cm|in|ft|kg|lb|lbs|oz|v|w|h|d|%|°|x|×)\b/.test(after)) {
      continue;
    }
    const val = parseLocaleMoneyValue(dm[1]);
    if (val !== null && val > 0 && val < 10_000_000) {
      usedRanges.push([start, end]);
      hits.push({
        raw: dm[1],
        value: val,
        explicitCurrency: false,
        labelHint,
        start,
        end,
      });
    }
  }

  return hits.sort((a, b) => a.start - b.start);
}

function extractQtyFromText(text: string): { value: number; confident: boolean; raw: string } | null {
  const labeled = text.match(QTY_LABELED_RE);
  if (labeled?.[1]) {
    const num = parseLocaleMoneyValue(labeled[1]);
    if (num !== null && num > 0 && num <= 9999) {
      const normalized = Math.abs(num - Math.round(num)) < 1e-6 ? Math.round(num) : num;
      return { value: normalized, confident: true, raw: labeled[0] };
    }
  }
  const suffix = text.match(QTY_UNIT_SUFFIX_RE);
  if (suffix?.[1]) {
    const num = Number.parseInt(suffix[1], 10);
    if (Number.isFinite(num) && num > 0 && num <= 9999) {
      return { value: num, confident: true, raw: suffix[0] };
    }
  }
  return null;
}

function stripMoneyAndQtyNoise(text: string): string {
  let out = text;
  for (const baseRe of EXPLICIT_CURRENCY_PATTERNS) {
    const re = new RegExp(baseRe.source, baseRe.flags);
    out = out.replace(re, ' ');
  }
  out = out
    .replace(/\(\s*(?:qty|q\.?ty|quantity|cant(?:idad)?|qta)\s*(?:[:.#=\-]\s*|\s+)\d+(?:[.,]\d+)?\s*\)/gi, ' ')
    .replace(QTY_LABELED_GLOBAL_RE, ' ')
    .replace(QTY_UNIT_SUFFIX_RE, ' ')
    .replace(/\b(?:unit\s+price|list\s+price|ext(?:ended)?\s+price|line\s+total|price|usd|eur)\s*[:\-]?\s*/gi, ' ')
    .replace(STANDALONE_DECIMAL_PRICE_RE, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–:|,;]+|[\s\-–:|,;]+$/g, '')
    .trim();
  return out;
}

interface PendingBlock {
  codigo: string;
  ambiente: string;
  lines: VisualLine[];
  descParts: string[];
  acabado: string;
  moneyHits: MoneyHit[];
  qty: number | null;
  qtyConfident: boolean;
  startY: number;
  lastY: number;
  fromColumnHint: boolean;
}

function finalizeBlock(
  block: PendingBlock,
  pageNum: number,
  state: ParserState
): ParsedProformaCandidate | null {
  const moneyExplicit = block.moneyHits.filter((h) => h.explicitCurrency);
  const chosenPool = moneyExplicit.length > 0 ? moneyExplicit : block.moneyHits;

  let qty = block.qty && block.qty > 0 ? block.qty : 1;
  let precioListaUsd = 0;
  const reasons: string[] = [];

  if (chosenPool.length === 0) {
    // Keep SKU block for manual review instead of discarding!
    const hasMeaningfulDesc = block.descParts.join(' ').trim().length >= 3;
    const isLikelySku = looksLikeSkuCode(block.codigo, true);
    if (!isLikelySku && !hasMeaningfulDesc && !block.qtyConfident) {
      return null;
    }
    reasons.push('Precio faltante o no detectado');
  } else if (chosenPool.length === 1) {
    const only = chosenPool[0];
    if (only.labelHint === 'total' && qty > 1) {
      precioListaUsd = round2(only.value / qty);
      reasons.push('Solo total detectado; verificar unitario');
    } else {
      precioListaUsd = round2(only.value);
      if (!only.explicitCurrency && !block.qtyConfident) {
        reasons.push('Verificar precio unitario y cantidad');
      }
    }
  } else {
    // Multiple money values in the same block: resolve unit vs total
    const unitTagged = chosenPool.find((h) => h.labelHint === 'unit');
    const totalTagged = chosenPool.find((h) => h.labelHint === 'total');

    if (unitTagged) {
      precioListaUsd = round2(unitTagged.value);
      if (totalTagged && qty === 1 && totalTagged.value > unitTagged.value) {
        const inferred = totalTagged.value / unitTagged.value;
        if (Math.abs(inferred - Math.round(inferred)) < 0.04 && inferred >= 1 && inferred <= 999) {
          qty = Math.round(inferred);
          block.qtyConfident = true;
        }
      }
    } else {
      // Check if qty * p1 ≈ p2
      let matchedPair = false;
      for (let i = 0; i < chosenPool.length; i++) {
        for (let j = i + 1; j < chosenPool.length; j++) {
          const low = Math.min(chosenPool[i].value, chosenPool[j].value);
          const high = Math.max(chosenPool[i].value, chosenPool[j].value);
          if (qty > 1 && Math.abs(qty * low - high) <= Math.max(2, high * 0.03)) {
            precioListaUsd = round2(low);
            matchedPair = true;
            break;
          }
          if (qty === 1 && high > low * 1.5) {
            const ratio = high / low;
            if (Math.abs(ratio - Math.round(ratio)) < 0.03 && ratio <= 100) {
              qty = Math.round(ratio);
              precioListaUsd = round2(low);
              block.qtyConfident = true;
              matchedPair = true;
              break;
            }
          }
        }
        if (matchedPair) break;
      }

      if (!matchedPair) {
        // Pick first / smallest reasonable price and flag for manual review
        const sortedVals = [...chosenPool].sort((a, b) => a.value - b.value);
        precioListaUsd = round2(sortedVals[0].value);
        reasons.push('Múltiples precios; verificar unitario');
      }
    }
  }

  if (qty <= 0) {
    qty = 1;
    reasons.push('Cantidad dudosa');
  }
  if (/^ITEM-\d+$/i.test(block.codigo)) {
    reasons.push('Código no detectado');
  }

  let descripcion = block.descParts
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  let acabado = block.acabado.trim();

  // Respaldo de Qty si aún apareciera en el texto combinado o en las líneas del bloque
  const rawBlockText = block.lines.map((l) => l.text).join(' ');
  const combinedQty = extractQtyFromText(rawBlockText) ?? extractQtyFromText(descripcion);
  if (combinedQty && (!block.qtyConfident || block.qty === null || (qty === 1 && combinedQty.value > 1))) {
    qty = combinedQty.value;
    block.qtyConfident = combinedQty.confident;
  }

  const combinedTextForFinish = `${descripcion} ${acabado}`;
  const isRough = isRoughInItem(combinedTextForFinish);
  if (!acabado) {
    const finishHit = detectFinishInText(descripcion, { skipIfRoughIn: true });
    if (finishHit) {
      acabado = finishHit.finish;
    }
  } else if (isRough && !FINISH_LABEL_RE.test(block.lines.map((l) => l.text).join(' '))) {
    // Dejar vacío en rough-ins salvo que traigan etiqueta explícita Finish:
    acabado = '';
  }

  descripcion = cleanExtractedDescriptionNoise(descripcion, block.codigo, acabado);

  state.runningItemCount += 1;

  return {
    ambiente: block.ambiente || state.currentAmbiente || 'General',
    codigo: block.codigo.toUpperCase(),
    descripcion: descripcion || block.codigo.toUpperCase(),
    acabado,
    cantidad: qty,
    precioListaUsd: round2(precioListaUsd),
    paginaOrigen: pageNum,
    needsReview: reasons.length > 0,
    reviewReason: reasons.join(' · '),
  };
}

function findSkuTokenInLine(
  line: VisualLine,
  activeCols: DetectedColumns | null
): { idx: number; code: string; fromColumnHint: boolean } | null {
  if (activeCols?.codigo !== undefined) {
    let bestDist = 90;
    let bestIdx = -1;
    line.tokens.forEach((tok, idx) => {
      if (!looksLikeSkuCode(tok.str, false)) return;
      const d = Math.abs(tok.x - activeCols.codigo!);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    if (bestIdx !== -1) {
      const code = line.tokens[bestIdx].str.replace(/^[\s,;:()[\]#]+|[\s,;:()[\]]+$/g, '').trim();
      return { idx: bestIdx, code, fromColumnHint: true };
    }
  }

  // Scan first 4 tokens for a strong SKU token (like 8MGNRLSNSN, 1JR100, 9DPU13SNSN)
  const limit = Math.min(line.tokens.length, 4);
  for (let i = 0; i < limit; i++) {
    const raw = line.tokens[i].str;
    if (looksLikeSkuCode(raw, true)) {
      const code = raw.replace(/^[\s,;:()[\]#]+|[\s,;:()[\]]+$/g, '').trim();
      return { idx: i, code, fromColumnHint: false };
    }
  }

  // Fallback: check any token if line is short and has NO price (standalone SKU line)
  if (line.tokens.length <= 3 && extractMoneyHitsFromText(line.text).length === 0) {
    for (let i = 0; i < line.tokens.length; i++) {
      const raw = line.tokens[i].str;
      if (looksLikeSkuCode(raw, true)) {
        const code = raw.replace(/^[\s,;:()[\]#]+|[\s,;:()[\]]+$/g, '').trim();
        return { idx: i, code, fromColumnHint: false };
      }
    }
  }

  return null;
}

function appendLineDetailsToBlock(block: PendingBlock, line: VisualLine, skuIdx = -1): void {
  block.lines.push(line);
  block.lastY = line.y;

  const text = line.text.trim();
  const moneyHits = extractMoneyHitsFromText(text);
  if (moneyHits.length > 0) {
    block.moneyHits.push(...moneyHits);
  }

  const qtyHit = extractQtyFromText(text);
  if (qtyHit) {
    block.qty = qtyHit.value;
    block.qtyConfident = qtyHit.confident;
  } else if (block.qty === null && skuIdx !== -1 && moneyHits.length > 0) {
    // Check bare integer token before price on tabular single-line items
    for (let i = 0; i < line.tokens.length; i++) {
      if (i === skuIdx) continue;
      const t = line.tokens[i].str.trim();
      if (/^\d{1,3}$/.test(t)) {
        const val = Number.parseInt(t, 10);
        if (val >= 1 && val <= 500) {
          block.qty = val;
          block.qtyConfident = false;
          break;
        }
      }
    }
  }

  const finishOnly = text.match(FINISH_LABEL_RE);
  if (finishOnly?.[1] && moneyHits.length === 0) {
    const fin = finishOnly[1].trim();
    block.acabado = block.acabado ? `${block.acabado}; ${fin}` : fin;
    return;
  }

  const rawRemaining =
    skuIdx !== -1
      ? line.tokens
          .filter((_, idx) => idx !== skuIdx)
          .map((t) => t.str)
          .join(' ')
      : text;

  const finishHit = detectFinishInText(rawRemaining, {
    skipIfRoughIn: isRoughInItem(`${block.descParts.join(' ')} ${rawRemaining}`),
  });
  if (finishHit) {
    if (!block.acabado) {
      block.acabado = finishHit.finish;
    } else if (!block.acabado.toLowerCase().includes(finishHit.finish.toLowerCase())) {
      block.acabado = `${block.acabado}; ${finishHit.finish}`;
    }
  }

  const cleaned = cleanExtractedDescriptionNoise(
    stripMoneyAndQtyNoise(rawRemaining),
    block.codigo,
    finishHit?.finish ?? block.acabado
  );
  if (!cleaned) return;

  if (!block.descParts.includes(cleaned)) {
    // Avoid duplicating exact bare SKU string
    if (cleaned.toUpperCase() !== block.codigo.toUpperCase()) {
      block.descParts.push(cleaned);
    }
  }
}

export function parseVisualLinesToProformaCandidates(
  lines: VisualLine[],
  pageNum: number,
  state: ParserState
): ParsedProformaCandidate[] {
  const candidates: ParsedProformaCandidate[] = [];
  let pending: PendingBlock | null = null;
  let lastFinalized: ParsedProformaCandidate | null = null;

  const flushPending = () => {
    if (!pending) return;
    const finalized = finalizeBlock(pending, pageNum, state);
    if (finalized) {
      candidates.push(finalized);
      lastFinalized = finalized;
    }
    pending = null;
  };

  for (const line of lines) {
    const text = line.text.trim();
    if (!text) continue;

    // Detect table header columns
    const headerCols = detectHeaderColumns(line);
    if (headerCols) {
      flushPending();
      state.activeCols = headerCols;
      lastFinalized = null;
      continue;
    }

    // Stop blocks at summary / total / terms lines
    if (SUMMARY_LINE_RE.test(text)) {
      flushPending();
      lastFinalized = null;
      continue;
    }

    // Skip metadata headers (quote #, date, address, phone)
    if (METADATA_LINE_RE.test(text) && extractMoneyHitsFromText(text).length === 0) {
      if (!pending || pending.descParts.length === 0) {
        pending = null;
      }
      continue;
    }

    // Detect room / ambiente header (KITCHEN, POWDER, BATHROOM 1, MASTER 1, etc.)
    const roomCandidate = isLikelyRoomHeader(line);
    if (roomCandidate) {
      flushPending();
      state.currentAmbiente = roomCandidate;
      lastFinalized = null;
      continue;
    }

    const skuHit = findSkuTokenInLine(line, state.activeCols);
    const lineMoneyHits = extractMoneyHitsFromText(text);
    const lineQtyHit = extractQtyFromText(text);

    if (skuHit) {
      // New SKU starts a fresh block! Flush whatever was open before.
      flushPending();

      const block: PendingBlock = {
        codigo: skuHit.code.toUpperCase(),
        ambiente: state.currentAmbiente || 'General',
        lines: [],
        descParts: [],
        acabado: '',
        moneyHits: [],
        qty: null,
        qtyConfident: false,
        startY: line.y,
        lastY: line.y,
        fromColumnHint: skuHit.fromColumnHint,
      };
      appendLineDetailsToBlock(block, line, skuHit.idx);

      // If this line already contains an explicit price AND qty (or looks like a full tabular row),
      // keep it open briefly ONLY when it's missing price/qty, otherwise finalize cleanly so trailing
      // finish/description lines still attach to `lastFinalized`.
      const hasExplicitPrice = block.moneyHits.some((h) => h.explicitCurrency);
      if (block.moneyHits.length > 0 && (hasExplicitPrice || state.activeCols !== null)) {
        const finalized = finalizeBlock(block, pageNum, state);
        if (finalized) {
          candidates.push(finalized);
          lastFinalized = finalized;
        }
        pending = null;
      } else {
        pending = block;
      }
      continue;
    }

    // No SKU on this line:
    if (pending) {
      const yGap = Math.abs(pending.lastY - line.y);
      if (pending.lines.length >= 12 || (pending.lines.length >= 2 && yGap > 95)) {
        flushPending();
      } else {
        appendLineDetailsToBlock(pending, line, -1);
        continue;
      }
    }

    // If previous finalized row had no price yet and this line brings USD $... / Qty ...
    if (lastFinalized && lastFinalized.precioListaUsd <= 0 && (lineMoneyHits.length > 0 || lineQtyHit)) {
      if (lineQtyHit) {
        lastFinalized.cantidad = lineQtyHit.value;
      }
      if (lineMoneyHits.length > 0) {
        const explicit = lineMoneyHits.filter((h) => h.explicitCurrency);
        const pick = (explicit.length > 0 ? explicit : lineMoneyHits)[0];
        lastFinalized.precioListaUsd = round2(pick.value);
        lastFinalized.needsReview = lineMoneyHits.length > 1;
        lastFinalized.reviewReason =
          lineMoneyHits.length > 1 ? 'Múltiples precios; verificar unitario' : '';
      }
      continue;
    }

    // Check finish continuation on lastFinalized
    const finishOnly = text.match(FINISH_LABEL_RE);
    if (finishOnly?.[1] && lastFinalized && lineMoneyHits.length === 0) {
      const fin = finishOnly[1].trim();
      lastFinalized.acabado = lastFinalized.acabado
        ? `${lastFinalized.acabado}; ${fin}`
        : fin;
      continue;
    }

    // Standalone line with explicit price and meaningful description text (no SKU)
    if (lineMoneyHits.length > 0) {
      const cleaned = stripMoneyAndQtyNoise(text);
      const wordCount = cleaned.split(/\s+/).filter((w) => /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}/.test(w)).length;
      if (wordCount >= 2 && lineMoneyHits.some((h) => h.explicitCurrency || line.tokens.length >= 3)) {
        const block: PendingBlock = {
          codigo: `ITEM-${state.runningItemCount + 1}`,
          ambiente: state.currentAmbiente || 'General',
          lines: [],
          descParts: [],
          acabado: '',
          moneyHits: [],
          qty: null,
          qtyConfident: false,
          startY: line.y,
          lastY: line.y,
          fromColumnHint: false,
        };
        appendLineDetailsToBlock(block, line, -1);
        const finalized = finalizeBlock(block, pageNum, state);
        if (finalized) {
          candidates.push(finalized);
          lastFinalized = finalized;
        }
        continue;
      }
    }

    // Plain description / Qty / Finish continuation on lastFinalized
    if (
      lastFinalized &&
      lineMoneyHits.length === 0 &&
      text.length <= 160 &&
      !ROOM_HEADER_BASE_RE.test(text)
    ) {
      if (lineQtyHit && (lastFinalized.cantidad <= 1 || lineQtyHit.confident)) {
        lastFinalized.cantidad = lineQtyHit.value;
      }
      const finHit = detectFinishInText(text, {
        skipIfRoughIn: isRoughInItem(`${lastFinalized.descripcion} ${text}`),
      });
      if (finHit && !lastFinalized.acabado) {
        lastFinalized.acabado = finHit.finish;
      }
      const cleanedCont = cleanExtractedDescriptionNoise(
        stripMoneyAndQtyNoise(text),
        lastFinalized.codigo,
        lastFinalized.acabado || finHit?.finish
      );
      if (cleanedCont && !lastFinalized.descripcion.includes(cleanedCont)) {
        lastFinalized.descripcion = cleanExtractedDescriptionNoise(
          `${lastFinalized.descripcion} ${cleanedCont}`,
          lastFinalized.codigo,
          lastFinalized.acabado
        );
      }
    }
  }

  flushPending();
  return candidates;
}
