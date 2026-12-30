import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { VisualReferenceItem, VisualReferenceSize } from '../types/proforma';
import { loadImageElement } from './logoUtils';

export interface ExcelImagesExtractionResult {
  sheetFound: boolean;
  sheetName?: string;
  images: VisualReferenceItem[];
  skippedUnsupportedCount: number;
  warning?: string;
}

export function normalizeSheetTitle(raw: string): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function normalizeZipPath(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/');
  const resolved: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function resolveRelativeZipPath(baseFilePath: string, target: string): string {
  const cleanTarget = target.trim().replace(/\\/g, '/');
  if (cleanTarget.startsWith('/')) {
    return normalizeZipPath(cleanTarget.slice(1));
  }
  const baseDir = baseFilePath.includes('/')
    ? baseFilePath.slice(0, baseFilePath.lastIndexOf('/'))
    : '';
  return normalizeZipPath(baseDir ? `${baseDir}/${cleanTarget}` : cleanTarget);
}

function getRelsPathForPart(partPath: string): string {
  const idx = partPath.lastIndexOf('/');
  if (idx < 0) return `_rels/${partPath}.rels`;
  const dir = partPath.slice(0, idx);
  const file = partPath.slice(idx + 1);
  return `${dir}/_rels/${file}.rels`;
}

function getElementsByLocalName(
  root: Document | Element,
  localName: string
): Element[] {
  const all = root.getElementsByTagName('*');
  const out: Element[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName || el.nodeName.endsWith(`:${localName}`)) {
      out.push(el);
    }
  }
  return out;
}

function getDirectChildByLocalName(
  parent: Element | null | undefined,
  localName: string
): Element | null {
  if (!parent) return null;
  const children = parent.children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (
      child.localName === localName ||
      child.nodeName.endsWith(`:${localName}`)
    ) {
      return child;
    }
  }
  return null;
}

function getAttrAnyNs(el: Element, names: string[]): string {
  for (const name of names) {
    const val = el.getAttribute(name);
    if (val) return val;
  }
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    const local = attr.localName || attr.name.split(':').pop() || '';
    if (names.includes(attr.name) || names.includes(local)) {
      if (attr.value) return attr.value;
    }
  }
  return '';
}

function parseIntSafe(text: string | null | undefined, fallback = 0): number {
  const n = Number.parseInt((text ?? '').trim(), 10);
  return Number.isFinite(n) ? n : fallback;
}

interface ParsedRelsMap {
  byId: Map<string, { target: string; type: string }>;
  all: Array<{ id: string; target: string; type: string }>;
}

function parseRelsXml(xmlText: string, partPath: string): ParsedRelsMap {
  const byId = new Map<string, { target: string; type: string }>();
  const all: Array<{ id: string; target: string; type: string }> = [];
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const rels = getElementsByLocalName(doc, 'Relationship');
  for (const rel of rels) {
    const id = getAttrAnyNs(rel, ['Id', 'id']);
    const rawTarget = getAttrAnyNs(rel, ['Target', 'target']);
    const type = getAttrAnyNs(rel, ['Type', 'type']);
    const targetMode = getAttrAnyNs(rel, ['TargetMode', 'targetMode']);
    if (!id || !rawTarget || targetMode.toLowerCase() === 'external') continue;
    const resolvedTarget = resolveRelativeZipPath(partPath, rawTarget);
    const entry = { id, target: resolvedTarget, type };
    byId.set(id, entry);
    all.push(entry);
  }
  return { byId, all };
}

export interface RawAnchorImage {
  mediaPath: string;
  fromRow: number;
  fromCol: number;
  toRow: number;
  toCol: number;
  anchorWidthPx: number;
  anchorHeightPx: number;
  orderIndex: number;
}

function parseDrawingAnchors(
  drawingXmlText: string,
  rels: ParsedRelsMap,
  startingOrderIndex: number
): RawAnchorImage[] {
  const doc = new DOMParser().parseFromString(drawingXmlText, 'application/xml');
  const root = doc.documentElement;
  if (!root) return [];

  const extracted: RawAnchorImage[] = [];
  let orderCounter = startingOrderIndex;

  const anchorTags = new Set([
    'twoCellAnchor',
    'oneCellAnchor',
    'absoluteAnchor',
  ]);

  const anchorElements: Element[] = [];
  for (let i = 0; i < root.children.length; i++) {
    const child = root.children[i];
    const local = child.localName || child.nodeName.split(':').pop() || '';
    if (anchorTags.has(local)) {
      anchorElements.push(child);
    }
  }

  for (const anchor of anchorElements) {
    const fromEl = getDirectChildByLocalName(anchor, 'from');
    const toEl = getDirectChildByLocalName(anchor, 'to');
    const directExtEl = getDirectChildByLocalName(anchor, 'ext');
    const posEl = getDirectChildByLocalName(anchor, 'pos');

    const fromCol = fromEl
      ? parseIntSafe(getDirectChildByLocalName(fromEl, 'col')?.textContent, 0)
      : posEl
        ? Math.max(0, Math.round(parseIntSafe(posEl.getAttribute('x'), 0) / (72 * 9525)))
        : 0;
    const fromRow = fromEl
      ? parseIntSafe(getDirectChildByLocalName(fromEl, 'row')?.textContent, 0)
      : posEl
        ? Math.max(0, Math.round(parseIntSafe(posEl.getAttribute('y'), 0) / (20 * 9525)))
        : 0;
    const fromColOff = fromEl
      ? parseIntSafe(getDirectChildByLocalName(fromEl, 'colOff')?.textContent, 0)
      : 0;
    const fromRowOff = fromEl
      ? parseIntSafe(getDirectChildByLocalName(fromEl, 'rowOff')?.textContent, 0)
      : 0;

    const toCol = toEl
      ? parseIntSafe(getDirectChildByLocalName(toEl, 'col')?.textContent, fromCol)
      : fromCol;
    const toRow = toEl
      ? parseIntSafe(getDirectChildByLocalName(toEl, 'row')?.textContent, fromRow)
      : fromRow;
    const toColOff = toEl
      ? parseIntSafe(getDirectChildByLocalName(toEl, 'colOff')?.textContent, 0)
      : 0;
    const toRowOff = toEl
      ? parseIntSafe(getDirectChildByLocalName(toEl, 'rowOff')?.textContent, 0)
      : 0;

    const directCx = directExtEl
      ? parseIntSafe(directExtEl.getAttribute('cx'), 0)
      : 0;
    const directCy = directExtEl
      ? parseIntSafe(directExtEl.getAttribute('cy'), 0)
      : 0;

    // Extract every blip inside this anchor (supports <xdr:pic> and grouped <xdr:grpSp>)
    const pics = getElementsByLocalName(anchor, 'pic');
    const picNodes = pics.length > 0 ? pics : [anchor];

    const seenBlipsInAnchor = new Set<Element>();
    for (const pic of picNodes) {
      const blips = getElementsByLocalName(pic, 'blip');
      if (blips.length === 0) continue;

      let picCx = directCx;
      let picCy = directCy;
      const spPr = getDirectChildByLocalName(pic, 'spPr');
      const xfrm = getDirectChildByLocalName(spPr, 'xfrm');
      const picExt = getDirectChildByLocalName(xfrm, 'ext');
      if (picExt) {
        const cx = parseIntSafe(picExt.getAttribute('cx'), 0);
        const cy = parseIntSafe(picExt.getAttribute('cy'), 0);
        if (cx > 0) picCx = cx;
        if (cy > 0) picCy = cy;
      }

      let widthPx = picCx > 0 ? Math.round(picCx / 9525) : 0;
      let heightPx = picCy > 0 ? Math.round(picCy / 9525) : 0;

      if ((widthPx <= 0 || heightPx <= 0) && toEl) {
        const colDelta = Math.max(0, toCol - fromCol);
        const rowDelta = Math.max(0, toRow - fromRow);
        const estW = Math.round(colDelta * 68 + (toColOff - fromColOff) / 9525);
        const estH = Math.round(rowDelta * 20 + (toRowOff - fromRowOff) / 9525);
        if (widthPx <= 0 && estW > 0) widthPx = estW;
        if (heightPx <= 0 && estH > 0) heightPx = estH;
      }

      for (const blip of blips) {
        if (seenBlipsInAnchor.has(blip)) continue;
        seenBlipsInAnchor.add(blip);
        const embedId = getAttrAnyNs(blip, ['r:embed', 'embed', 'r:link', 'link']);
        if (!embedId) continue;
        const rel = rels.byId.get(embedId);
        if (!rel) continue;
        extracted.push({
          mediaPath: rel.target,
          fromRow,
          fromCol,
          toRow,
          toCol,
          anchorWidthPx: Math.max(0, widthPx),
          anchorHeightPx: Math.max(0, heightPx),
          orderIndex: orderCounter++,
        });
      }
    }
  }

  return extracted;
}

interface SheetCellText {
  r: number;
  c: number;
  text: string;
}

const GENERIC_IMAGE_HEADER_TOKENS = new Set([
  'imagen',
  'imagenes',
  'foto',
  'fotos',
  'titulo',
  'nombre',
  'descripcion',
  'descripciones',
  'referencia',
  'referencias',
  'texto',
  'tamano',
  'tamanos',
  'size',
  'ancho',
  'alto',
  'medida',
  'medidas',
  'nota',
  'notas',
]);

function extractWorksheetTextCells(ws: XLSX.WorkSheet | undefined): SheetCellText[] {
  if (!ws || !ws['!ref']) return [];
  const range = XLSX.utils.decode_range(ws['!ref']);
  const cells: SheetCellText[] = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr] as XLSX.CellObject | undefined;
      if (!cell) continue;
      const formatted =
        typeof cell.w === 'string' && cell.w.trim()
          ? cell.w.trim()
          : cell.v !== undefined && cell.v !== null
            ? String(cell.v).trim()
            : '';
      if (!formatted) continue;
      // Ignore Excel DISPIMG formulas
      if (/^=?_?xlfn\.DISPIMG\s*\(/i.test(formatted) || /^=?DISPIMG\s*\(/i.test(formatted)) {
        continue;
      }
      cells.push({ r, c, text: formatted });
    }
  }

  // Filter out pure header row at r === 0 if majority of row 0 cells match known column headers
  const row0 = cells.filter((cell) => cell.r === 0);
  if (row0.length > 0 && cells.some((cell) => cell.r > 0)) {
    const headerMatches = row0.filter((cell) =>
      GENERIC_IMAGE_HEADER_TOKENS.has(normalizeSheetTitle(cell.text).toLowerCase())
    ).length;
    if (headerMatches >= Math.max(1, Math.ceil(row0.length / 2))) {
      return cells.filter((cell) => cell.r > 0);
    }
  }
  return cells;
}

function parseExplicitSizeHint(
  texts: string[]
): {
  size?: VisualReferenceSize;
  customWidthPct?: number;
  customHeightPx?: number;
  remainingTexts: string[];
} {
  let size: VisualReferenceSize | undefined;
  let customWidthPct: number | undefined;
  let customHeightPx: number | undefined;
  const remainingTexts: string[] = [];

  for (const raw of texts) {
    const trimmed = raw.trim();
    const normalized = normalizeSheetTitle(trimmed).toLowerCase();

    const sizeMatch = normalized.match(
      /^(?:tamano\s*[:=-]?\s*)?(pequeno|pequena|small|chico|chica|mediano|mediana|medium|grande|large)$/
    );
    if (sizeMatch) {
      const word = sizeMatch[1];
      if (
        word === 'pequeno' ||
        word === 'pequena' ||
        word === 'small' ||
        word === 'chico' ||
        word === 'chica'
      ) {
        size = 'small';
      } else if (word === 'grande' || word === 'large') {
        size = 'large';
      } else {
        size = 'medium';
      }
      continue;
    }

    const pctMatch = normalized.match(/^(\d{2,3})\s*%$/);
    if (pctMatch) {
      const pct = Number(pctMatch[1]);
      if (pct >= 25 && pct <= 100) {
        customWidthPct = pct;
        continue;
      }
    }

    const dimMatch = normalized.match(
      /^(?:(\d{2,4})\s*[x×]\s*(\d{2,4})(?:\s*px)?|(\d{3})\s*px)$/
    );
    if (dimMatch) {
      if (dimMatch[2]) {
        const h = Number(dimMatch[2]);
        if (h >= 100 && h <= 420) customHeightPx = h;
        const w = Number(dimMatch[1]);
        if (w >= 480) size = 'large';
        else if (w <= 220) size = 'small';
        else size = 'medium';
      } else if (dimMatch[3]) {
        const h = Number(dimMatch[3]);
        if (h >= 100 && h <= 420) customHeightPx = h;
      }
      continue;
    }

    remainingTexts.push(trimmed);
  }

  return { size, customWidthPct, customHeightPx, remainingTexts };
}

function assignNearbyTextToAnchors(
  anchors: RawAnchorImage[],
  cells: SheetCellText[]
): Map<number, string[]> {
  const result = new Map<number, string[]>();
  if (anchors.length === 0 || cells.length === 0) return result;

  for (const cell of cells) {
    let bestOrderIndex = -1;
    let bestScore = Number.POSITIVE_INFINITY;

    for (const anchor of anchors) {
      const rowTop = anchor.fromRow;
      const rowBottom = Math.max(anchor.fromRow, anchor.toRow);
      const colLeft = anchor.fromCol;
      const colRight = Math.max(anchor.fromCol, anchor.toCol);

      // Must be within a tight window around the anchor
      if (
        cell.r < rowTop - 1 ||
        cell.r > rowBottom + 2 ||
        cell.c < colLeft - 2 ||
        cell.c > colRight + 3
      ) {
        continue;
      }

      const rowDist =
        cell.r >= rowTop && cell.r <= rowBottom
          ? 0
          : cell.r < rowTop
            ? rowTop - cell.r
            : cell.r - rowBottom;
      const colDist =
        cell.c >= colLeft && cell.c <= colRight
          ? 0
          : cell.c < colLeft
            ? colLeft - cell.c
            : cell.c - colRight;

      const score = rowDist * 3 + colDist + (rowDist === 0 ? 0 : 0.5);
      if (score < bestScore) {
        bestScore = score;
        bestOrderIndex = anchor.orderIndex;
      }
    }

    if (bestOrderIndex >= 0 && bestScore <= 6) {
      const list = result.get(bestOrderIndex) ?? [];
      list.push(cell.text);
      result.set(bestOrderIndex, list);
    }
  }

  return result;
}

function guessMimeFromMediaPath(mediaPath: string, bytes: Uint8Array): string | null {
  const lower = mediaPath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.emf') || lower.endsWith('.wmf') || lower.endsWith('.tif') || lower.endsWith('.tiff')) {
    return null;
  }

  // Fallback magic bytes inspection
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return 'image/gif';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('No se pudo convertir la imagen extraída.'));
      }
    };
    reader.onerror = () =>
      reject(new Error('Error leyendo el binario de imagen de Excel.'));
    reader.readAsDataURL(blob);
  });
}

export async function processExtractedExcelImageBytes(
  bytes: Uint8Array,
  mediaPath: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  const mime = guessMimeFromMediaPath(mediaPath, bytes);
  if (!mime) return null;

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const rawDataUrl = await blobToDataUrl(new Blob([copy.buffer], { type: mime }));

  if (mime === 'image/svg+xml') {
    return { dataUrl: rawDataUrl, width: 400, height: 300 };
  }

  try {
    const img = await loadImageElement(rawDataUrl);
    const naturalW = img.naturalWidth || 400;
    const naturalH = img.naturalHeight || 300;
    const maxWidth = 800;
    const maxHeight = 1200;
    const scale = Math.min(1, maxWidth / naturalW, maxHeight / naturalH);
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    if (scale === 1 && rawDataUrl.length < 24_000) {
      return { dataUrl: rawDataUrl, width: naturalW, height: naturalH };
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { dataUrl: rawDataUrl, width: naturalW, height: naturalH };
    }

    if (mime === 'image/png' || mime === 'image/webp') {
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const pngCandidate = canvas.toDataURL('image/png');
      if (pngCandidate.length <= 24_000) {
        return { dataUrl: pngCandidate, width: targetW, height: targetH };
      }
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);
    return {
      dataUrl: canvas.toDataURL('image/jpeg', 0.65),
      width: targetW,
      height: targetH,
    };
  } catch {
    return null;
  }
}

async function extractCellImagesForSheet(
  zip: JSZip,
  ws: XLSX.WorkSheet | undefined
): Promise<RawAnchorImage[]> {
  if (!ws || !ws['!ref']) return [];
  const cellImagesEntry =
    zip.file('xl/cellimages.xml') ?? zip.file('xl/cellImages.xml');
  if (!cellImagesEntry) return [];

  const cellImagesPath = cellImagesEntry.name;
  const relsEntry = zip.file(getRelsPathForPart(cellImagesPath));
  if (!relsEntry) return [];

  const cellImagesXml = await cellImagesEntry.async('text');
  const relsXml = await relsEntry.async('text');
  const rels = parseRelsXml(relsXml, cellImagesPath);
  const doc = new DOMParser().parseFromString(cellImagesXml, 'application/xml');

  const idToMedia = new Map<string, string>();
  const cellImagesNodes = getElementsByLocalName(doc, 'cellImage');
  for (const node of cellImagesNodes) {
    const cNvPr = getElementsByLocalName(node, 'cNvPr')[0];
    const nameAttr = cNvPr ? getAttrAnyNs(cNvPr, ['name', 'id']) : '';
    const blip = getElementsByLocalName(node, 'blip')[0];
    const embedId = blip
      ? getAttrAnyNs(blip, ['r:embed', 'embed', 'r:link', 'link'])
      : '';
    const rel = embedId ? rels.byId.get(embedId) : undefined;
    if (nameAttr && rel) {
      idToMedia.set(nameAttr.trim(), rel.target);
    }
  }
  if (idToMedia.size === 0) return [];

  const range = XLSX.utils.decode_range(ws['!ref']);
  const anchors: RawAnchorImage[] = [];
  let order = 0;

  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr] as XLSX.CellObject | undefined;
      if (!cell) continue;
      const formula = String(cell.f ?? cell.v ?? '');
      const match = formula.match(/DISPIMG\s*\(\s*"([^"]+)"/i);
      if (match) {
        const mediaPath = idToMedia.get(match[1].trim());
        if (mediaPath) {
          anchors.push({
            mediaPath,
            fromRow: r,
            fromCol: c,
            toRow: r,
            toCol: c,
            anchorWidthPx: 0,
            anchorHeightPx: 0,
            orderIndex: order++,
          });
        }
      }
    }
  }
  return anchors;
}

/**
 * Resuelve `workbook.xml -> workbook.xml.rels -> sheetN.xml -> sheetN.xml.rels
 * -> drawingN.xml -> drawingN.xml.rels -> media/image*` y aplica respaldo de
 * `cellimages.xml` (DISPIMG) para devolver las anclas de imagen de una hoja.
 */
export async function extractSheetRowAnchors(
  zip: JSZip,
  workbook: XLSX.WorkBook,
  sheetName: string
): Promise<RawAnchorImage[]> {
  const workbookXmlFile = zip.file('xl/workbook.xml');
  const workbookRelsFile = zip.file('xl/_rels/workbook.xml.rels');
  if (!workbookXmlFile || !workbookRelsFile) {
    return [];
  }

  const workbookXml = await workbookXmlFile.async('text');
  const workbookRelsXml = await workbookRelsFile.async('text');
  const wbRels = parseRelsXml(workbookRelsXml, 'xl/workbook.xml');
  const wbDoc = new DOMParser().parseFromString(workbookXml, 'application/xml');

  const targetNorm = normalizeSheetTitle(sheetName);
  let sheetXmlPath: string | null = null;
  const sheetElements = getElementsByLocalName(wbDoc, 'sheet');
  for (const sheetEl of sheetElements) {
    const rawName = getAttrAnyNs(sheetEl, ['name']);
    if (normalizeSheetTitle(rawName) === targetNorm) {
      const rId = getAttrAnyNs(sheetEl, ['r:id', 'id']);
      const rel = rId ? wbRels.byId.get(rId) : undefined;
      if (rel) sheetXmlPath = rel.target;
      break;
    }
  }

  if (!sheetXmlPath) {
    const idx = workbook.SheetNames.indexOf(sheetName);
    if (idx >= 0) {
      const fallbackPath = `xl/worksheets/sheet${idx + 1}.xml`;
      if (zip.file(fallbackPath)) sheetXmlPath = fallbackPath;
    }
  }
  if (!sheetXmlPath) return [];

  const drawingPaths = new Set<string>();
  const sheetFile = zip.file(sheetXmlPath);
  const sheetRelsFile = zip.file(getRelsPathForPart(sheetXmlPath));
  const sheetRels = sheetRelsFile
    ? parseRelsXml(await sheetRelsFile.async('text'), sheetXmlPath)
    : { byId: new Map(), all: [] };

  if (sheetFile) {
    const sheetXml = await sheetFile.async('text');
    const sheetDoc = new DOMParser().parseFromString(sheetXml, 'application/xml');
    const drawingEls = getElementsByLocalName(sheetDoc, 'drawing');
    for (const dEl of drawingEls) {
      const rId = getAttrAnyNs(dEl, ['r:id', 'id']);
      const rel = rId ? sheetRels.byId.get(rId) : undefined;
      if (rel) drawingPaths.add(rel.target);
    }
  }

  for (const rel of sheetRels.all) {
    if (
      rel.type.toLowerCase().includes('/drawing') ||
      rel.target.toLowerCase().includes('/drawings/')
    ) {
      drawingPaths.add(rel.target);
    }
  }

  const rawAnchors: RawAnchorImage[] = [];
  for (const drawingPath of drawingPaths) {
    const drawingFile = zip.file(drawingPath);
    const drawingRelsFile = zip.file(getRelsPathForPart(drawingPath));
    if (!drawingFile || !drawingRelsFile) continue;
    const drawingXmlText = await drawingFile.async('text');
    const drawingRels = parseRelsXml(
      await drawingRelsFile.async('text'),
      drawingPath
    );
    rawAnchors.push(
      ...parseDrawingAnchors(drawingXmlText, drawingRels, rawAnchors.length)
    );
  }

  const worksheetObj = workbook.Sheets[sheetName];
  if (rawAnchors.length === 0) {
    rawAnchors.push(...(await extractCellImagesForSheet(zip, worksheetObj)));
  }

  return rawAnchors;
}

export interface LoadedVisualExcelWorkbook {
  fileName: string;
  buffer: ArrayBuffer;
  workbook: XLSX.WorkBook;
  sheetNames: string[];
  defaultSheet: string;
}

export async function readVisualExcelWorkbookFile(
  file: File
): Promise<LoadedVisualExcelWorkbook> {
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
    throw new Error('Formato no compatible. Sube un archivo Excel (.xlsx).');
  }
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetNames = (workbook.SheetNames ?? []).filter((name) =>
    Boolean(String(name ?? '').trim())
  );
  if (sheetNames.length === 0) {
    throw new Error(`El archivo "${file.name}" no contiene hojas visibles.`);
  }
  const suggestedSheet =
    sheetNames.find((name) => normalizeSheetTitle(name) === 'IMAGENES') ??
    sheetNames[0];

  return {
    fileName: file.name,
    buffer,
    workbook,
    sheetNames,
    defaultSheet: suggestedSheet,
  };
}

export async function extractImagesFromExcelBuffer(
  buffer: ArrayBuffer,
  existingWorkbook?: XLSX.WorkBook,
  requestedSheetName?: string
): Promise<ExcelImagesExtractionResult> {
  const workbook = existingWorkbook ?? XLSX.read(buffer, { type: 'array' });
  const sheetNames = (workbook.SheetNames ?? []).filter((name) =>
    Boolean(String(name ?? '').trim())
  );
  const requestedNorm = requestedSheetName?.trim()
    ? normalizeSheetTitle(requestedSheetName)
    : '';
  const matchedSheetName = requestedNorm
    ? sheetNames.find((name) => normalizeSheetTitle(name) === requestedNorm)
    : sheetNames.find((name) => normalizeSheetTitle(name) === 'IMAGENES') ??
      sheetNames[0];

  if (!matchedSheetName) {
    return {
      sheetFound: false,
      images: [],
      skippedUnsupportedCount: 0,
    };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return {
      sheetFound: true,
      sheetName: matchedSheetName,
      images: [],
      skippedUnsupportedCount: 0,
      warning: `La hoja "${matchedSheetName}" existe, pero este formato antiguo (.xls) no permite extraer imágenes incrustadas. Guárdalo como .xlsx.`,
    };
  }

  const workbookXmlFile = zip.file('xl/workbook.xml');
  const workbookRelsFile = zip.file('xl/_rels/workbook.xml.rels');
  if (!workbookXmlFile || !workbookRelsFile) {
    return {
      sheetFound: true,
      sheetName: matchedSheetName,
      images: [],
      skippedUnsupportedCount: 0,
      warning: 'No se encontró la estructura interna de hojas en el archivo .xlsx.',
    };
  }

  const workbookXml = await workbookXmlFile.async('text');
  const workbookRelsXml = await workbookRelsFile.async('text');
  const wbRels = parseRelsXml(workbookRelsXml, 'xl/workbook.xml');
  const wbDoc = new DOMParser().parseFromString(workbookXml, 'application/xml');

  const targetNorm = normalizeSheetTitle(matchedSheetName);
  let sheetXmlPath: string | null = null;
  const sheetElements = getElementsByLocalName(wbDoc, 'sheet');
  for (const sheetEl of sheetElements) {
    const rawName = getAttrAnyNs(sheetEl, ['name']);
    if (normalizeSheetTitle(rawName) === targetNorm) {
      const rId = getAttrAnyNs(sheetEl, ['r:id', 'id']);
      const rel = rId ? wbRels.byId.get(rId) : undefined;
      if (rel) {
        sheetXmlPath = rel.target;
      }
      break;
    }
  }

  if (!sheetXmlPath) {
    const idx = workbook.SheetNames.indexOf(matchedSheetName);
    if (idx >= 0) {
      const fallbackPath = `xl/worksheets/sheet${idx + 1}.xml`;
      if (zip.file(fallbackPath)) {
        sheetXmlPath = fallbackPath;
      }
    }
  }

  if (!sheetXmlPath) {
    return {
      sheetFound: true,
      sheetName: matchedSheetName,
      images: [],
      skippedUnsupportedCount: 0,
      warning: `No se pudo localizar el XML interno de la hoja "${matchedSheetName}".`,
    };
  }

  const drawingPaths = new Set<string>();
  const sheetFile = zip.file(sheetXmlPath);
  const sheetRelsFile = zip.file(getRelsPathForPart(sheetXmlPath));
  const sheetRels = sheetRelsFile
    ? parseRelsXml(await sheetRelsFile.async('text'), sheetXmlPath)
    : { byId: new Map(), all: [] };

  if (sheetFile) {
    const sheetXml = await sheetFile.async('text');
    const sheetDoc = new DOMParser().parseFromString(sheetXml, 'application/xml');
    const drawingEls = getElementsByLocalName(sheetDoc, 'drawing');
    for (const dEl of drawingEls) {
      const rId = getAttrAnyNs(dEl, ['r:id', 'id']);
      const rel = rId ? sheetRels.byId.get(rId) : undefined;
      if (rel) drawingPaths.add(rel.target);
    }
  }

  for (const rel of sheetRels.all) {
    if (
      rel.type.toLowerCase().includes('/drawing') ||
      rel.target.toLowerCase().includes('/drawings/')
    ) {
      drawingPaths.add(rel.target);
    }
  }

  const rawAnchors: RawAnchorImage[] = [];
  for (const drawingPath of drawingPaths) {
    const drawingFile = zip.file(drawingPath);
    const drawingRelsFile = zip.file(getRelsPathForPart(drawingPath));
    if (!drawingFile || !drawingRelsFile) continue;
    const drawingXmlText = await drawingFile.async('text');
    const drawingRels = parseRelsXml(
      await drawingRelsFile.async('text'),
      drawingPath
    );
    const anchors = parseDrawingAnchors(
      drawingXmlText,
      drawingRels,
      rawAnchors.length
    );
    rawAnchors.push(...anchors);
  }

  const worksheetObj = workbook.Sheets[matchedSheetName];
  if (rawAnchors.length === 0) {
    const cellImgAnchors = await extractCellImagesForSheet(zip, worksheetObj);
    rawAnchors.push(...cellImgAnchors);
  }

  if (rawAnchors.length === 0) {
    return {
      sheetFound: true,
      sheetName: matchedSheetName,
      images: [],
      skippedUnsupportedCount: 0,
      warning: `La hoja "${matchedSheetName}" no contiene imágenes incrustadas.`,
    };
  }

  // Sort deterministically by visual sheet position (top-to-bottom, left-to-right), preserving stacked XML order
  rawAnchors.sort((a, b) => {
    if (a.fromRow !== b.fromRow) return a.fromRow - b.fromRow;
    if (a.fromCol !== b.fromCol) return a.fromCol - b.fromCol;
    return a.orderIndex - b.orderIndex;
  });

  const nearbyCells = extractWorksheetTextCells(worksheetObj);
  const textByOrderIdx = assignNearbyTextToAnchors(rawAnchors, nearbyCells);

  const images: VisualReferenceItem[] = [];
  let skippedUnsupportedCount = 0;

  for (let i = 0; i < rawAnchors.length; i++) {
    const anchor = rawAnchors[i];
    const mediaEntry = zip.file(anchor.mediaPath);
    if (!mediaEntry) continue;

    const bytes = await mediaEntry.async('uint8array');
    const processed = await processExtractedExcelImageBytes(
      bytes,
      anchor.mediaPath
    );
    if (!processed) {
      skippedUnsupportedCount++;
      continue;
    }

    const rawTexts = textByOrderIdx.get(anchor.orderIndex) ?? [];
    const { size: hintedSize, customWidthPct, customHeightPx, remainingTexts } =
      parseExplicitSizeHint(rawTexts);
    const caption = remainingTexts.join(' · ').trim();

    const resolvedWidth =
      anchor.anchorWidthPx > 24 ? anchor.anchorWidthPx : processed.width;
    const resolvedHeight =
      anchor.anchorHeightPx > 24 ? anchor.anchorHeightPx : processed.height;

    const inferredSize: VisualReferenceSize = hintedSize ?? 'small';

    const slotIdx = images.length;
    const baseName = caption
      ? caption.slice(0, 48)
      : `Imagen ${slotIdx + 1}`;

    images.push({
      id: `vref-xlsx-${Date.now()}-${slotIdx}-${Math.random().toString(36).slice(2, 6)}`,
      slotIndex: slotIdx,
      imageDataUrl: processed.dataUrl,
      name: baseName,
      caption,
      size: inferredSize,
      width: resolvedWidth,
      height: resolvedHeight,
      ...(customWidthPct !== undefined ? { customWidthPct } : {}),
      ...(customHeightPx !== undefined ? { customHeightPx } : {}),
      missingImage: false,
    });
  }

  return {
    sheetFound: true,
    sheetName: matchedSheetName,
    images,
    skippedUnsupportedCount,
    warning:
      skippedUnsupportedCount > 0
        ? `${skippedUnsupportedCount} objeto(s) vectorial(es) EMF/WMF en "${matchedSheetName}" fueron omitidos por no ser compatibles en navegador.`
        : undefined,
  };
}

export async function extractImagesFromExcelFile(
  file: File,
  requestedSheetName?: string
): Promise<ExcelImagesExtractionResult> {
  const buffer = await file.arrayBuffer();
  return extractImagesFromExcelBuffer(buffer, undefined, requestedSheetName);
}
