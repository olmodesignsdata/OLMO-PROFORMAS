import * as XLSX from 'xlsx';
import { COSTO_MODULACION_WEBAPP_URL } from '../data/defaults';
import {
  CategoriaModulo,
  CATEGORIA_MODULO_OPTIONS,
  CostoModuloRecord,
  DEFAULT_CATEGORIA_MODULO,
  ModuloComponente,
  ModuloIconId,
  ModulacionHierarchyConfig,
} from '../types/proforma';
import { isValidModuloIconId } from '../components/ModuloIcon';
import {
  createHierarchyConfigRecord,
  extractHierarchyConfigFromRawRow,
  inferCategoriaFromNivel1,
  isHierarchyConfigRawRow,
} from './modulacionHierarchy';
import {
  DEFAULT_FACTOR_MODULACION,
  DEFAULT_LINEA_MODULACION,
  getDefaultVigencia,
  parseLocaleNumber,
  repairAranworldText,
  sanitizeLineaName,
} from './aranworldParser';
import {
  formatAuthPermissionError,
  getActiveActorPayloadFields,
  hasServerBitacoraLogFlag,
  isSafeHttpUrl,
} from './securityApi';

export { COSTO_MODULACION_WEBAPP_URL };

export interface CostoCatalogResult {
  lineas: string[];
  modulos: CostoModuloRecord[];
  hierarchyConfig?: ModulacionHierarchyConfig | null;
}

export interface CostoMutationResult {
  ok: boolean;
  message: string;
  idModulo?: string;
  linea?: string;
  bitacoraLogged?: boolean;
  raw?: Record<string, unknown>;
}

function formatCatchError(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message ?? '').trim();
    if (msg) return msg;
  }
  return 'Error de conexión';
}

function safeNum(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : fallback;
  if (typeof raw === 'string') {
    const parsed = parseLocaleNumber(raw);
    if (parsed !== null) return parsed;
    const clean = raw.replace(/[€$£¥\s\u00A0]/g, '').replace(',', '.');
    const n = Number(clean);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

function parseJsonObjectSafe(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function parseComponentes(raw: unknown): ModuloComponente[] {
  let list: unknown = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      list = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((x): x is Record<string, unknown> =>
      Boolean(x && typeof x === 'object' && !Array.isArray(x))
    )
    .map((obj, idx) => {
      const rawNeto =
        obj.importeNeto ??
        obj.Importe_Neto_EUR ??
        obj.importe_neto ??
        obj.netoRef ??
        obj.Neto_Ref ??
        obj['Neto ref.'] ??
        obj['Neto ref'] ??
        obj.neto ??
        obj.Neto ??
        obj.precioNeto ??
        obj.totale;
      const hasNeto =
        rawNeto !== undefined && rawNeto !== null && String(rawNeto).trim() !== '';
      return {
        id: String(obj.id ?? obj.ID ?? `cmp-${idx + 1}`),
        codigo: repairAranworldText(
          String(obj.codigo ?? obj.Codigo ?? obj.CODIGO ?? obj.code ?? '')
        ).toUpperCase(),
        descripcion: repairAranworldText(
          String(obj.descripcion ?? obj.Descripcion ?? obj.DESCRIPCION ?? obj.desc ?? '')
        ),
        ...(obj.dimensiones || obj.Dimensiones || obj.DIMENSIONES
          ? {
              dimensiones: String(
                obj.dimensiones ?? obj.Dimensiones ?? obj.DIMENSIONES
              ).trim(),
            }
          : {}),
        cantidad: safeNum(obj.cantidad ?? obj.Cantidad ?? obj.qty ?? obj.Qt, 1) || 1,
        pesoKg: safeNum(
          obj.pesoKg ??
            obj.peso_kg ??
            obj.peso ??
            obj.Peso_Kg ??
            obj['Peso (kg)'] ??
            obj.Peso,
          0
        ),
        volumenM3: safeNum(
          obj.volumenM3 ??
            obj.volumen_m3 ??
            obj.volumen ??
            obj.Volumen_M3 ??
            obj['Vol. (m³)'] ??
            obj['Volumen (m³)'] ??
            obj.Volume,
          0
        ),
        bultos: safeNum(obj.bultos ?? obj.Bultos ?? obj.colli ?? obj.Colli, 0),
        ...(hasNeto ? { importeNeto: safeNum(rawNeto, 0) } : {}),
      };
    });
}

function extractGoogleDriveFileId(url: string): string | null {
  const fileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (fileMatch?.[1]) return fileMatch[1];

  const openOrUcMatch = url.match(
    /drive\.google\.com\/(?:open|uc|thumbnail)\?[^#]*\bid=([a-zA-Z0-9_-]{10,})/i
  );
  if (openOrUcMatch?.[1]) return openOrUcMatch[1];

  const lh3Match = url.match(/lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (lh3Match?.[1]) return lh3Match[1];

  return null;
}

/**
 * Normalizes any safe image URL. Converts Google Drive share links such as
 * https://drive.google.com/file/d/<ID>/view... to
 * https://drive.google.com/thumbnail?id=<ID>&sz=w800 for reliable <img> rendering.
 */
export function normalizeDriveImageUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('data:image/')) return trimmed;
  if (!isSafeHttpUrl(trimmed)) return undefined;

  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) {
    return `https://drive.google.com/thumbnail?id=${driveId}&sz=w800`;
  }
  return trimmed;
}

function isSafeImageSrc(raw: string | undefined): string | undefined {
  return normalizeDriveImageUrl(raw);
}

function firstNonEmpty(...values: unknown[]): unknown {
  for (const v of values) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string' && v.trim() === '') continue;
    return v;
  }
  return undefined;
}

function firstNonEmptyString(...values: unknown[]): string {
  const val = firstNonEmpty(...values);
  return val === undefined ? '' : String(val).trim();
}

function mapRawRowToModulo(
  raw: Record<string, unknown>,
  fallbackLinea: string,
  idx: number
): CostoModuloRecord | null {
  const moduloJson = parseJsonObjectSafe(
    firstNonEmpty(raw.Modulo_JSON, raw.moduloJson, raw.modulo_json, raw.modulo)
  );

  const codigo = repairAranworldText(
    firstNonEmptyString(
      raw.Codigo,
      raw.codigo,
      raw.CODIGO,
      moduloJson?.codigo,
      moduloJson?.Codigo,
      raw.code,
      raw.Code
    )
  ).toUpperCase();
  const idModulo = firstNonEmptyString(
    raw.idModulo,
    raw.ID_Modulo,
    raw.id_modulo,
    moduloJson?.idModulo,
    raw.id,
    raw.ID,
    codigo ? `${fallbackLinea}-${codigo}` : `MOD-${idx + 1}`
  );
  if (!codigo && !idModulo) return null;

  const linea = sanitizeLineaName(
    firstNonEmptyString(
      raw.Linea,
      raw.linea,
      raw.LINEA,
      moduloJson?.linea,
      raw.hoja,
      raw.sheet,
      fallbackLinea,
      DEFAULT_LINEA_MODULACION
    )
  );

  const componentes = parseComponentes(
    firstNonEmpty(
      raw.Componentes_JSON,
      raw.componentesJson,
      raw.componentes_json,
      raw.componentes,
      raw.Componentes,
      moduloJson?.componentes,
      moduloJson?.componentesJson
    )
  );

  const factorRaw = safeNum(
    firstNonEmpty(raw.factor, raw.Factor, raw.FACTOR, moduloJson?.factor),
    DEFAULT_FACTOR_MODULACION
  );
  const factor = factorRaw > 0 ? factorRaw : DEFAULT_FACTOR_MODULACION;

  const rawNetoCandidate = firstNonEmpty(
    raw.Importe_Neto_EUR,
    raw.importe_neto_eur,
    raw.importeNetoEur,
    raw.importeNeto,
    raw.precioNeto,
    raw.Precio_Neto,
    raw.Importe_Neto,
    raw.importe_neto,
    raw.ImporteNeto,
    moduloJson?.Importe_Neto_EUR,
    moduloJson?.importeNeto,
    moduloJson?.precioNeto,
    raw.neto,
    raw.Neto
  );

  let importeNeto = safeNum(rawNetoCandidate, 0);
  // If net price column is empty/zero, fall back to sum of Neto ref. in Componentes_JSON
  if (importeNeto <= 0 && componentes.length > 0) {
    const sumComps = componentes.reduce(
      (sum, c) => sum + (Number(c.importeNeto) || 0),
      0
    );
    if (sumComps > 0) {
      importeNeto = Math.round(sumComps * 100) / 100;
    }
  }

  const precioVenta =
    factor > 0 ? Math.round((importeNeto / factor) * 100) / 100 : importeNeto;

  const rawDim = firstNonEmptyString(
    raw.Dimensiones,
    raw.dimensiones,
    raw.DIMENSIONES,
    moduloJson?.dimensiones,
    moduloJson?.Dimensiones
  );

  const imgCandidate = firstNonEmptyString(
    raw.Imagen_Url,
    raw.Imagen_URL,
    raw.imagenUrl,
    raw.imagen_url,
    moduloJson?.imagenUrl,
    moduloJson?.Imagen_Url,
    moduloJson?.Imagen_URL,
    raw.imagen,
    raw.Imagen
  );

  const rawPeso = firstNonEmpty(
    raw.Peso_Total_Kg,
    raw.pesoTotalKg,
    raw.peso_total_kg,
    moduloJson?.pesoTotalKg,
    raw.pesoKg,
    raw.peso
  );
  let pesoTotalKg = safeNum(rawPeso, 0);
  if (pesoTotalKg <= 0 && componentes.length > 0) {
    pesoTotalKg =
      Math.round(
        componentes.reduce((s, c) => s + (Number(c.pesoKg) || 0), 0) * 1000
      ) / 1000;
  }

  const rawVol = firstNonEmpty(
    raw.Volumen_Total_M3,
    raw.volumenTotalM3,
    raw.volumen_total_m3,
    moduloJson?.volumenTotalM3,
    raw.volumenM3,
    raw.m3
  );
  let volumenTotalM3 = safeNum(rawVol, 0);
  if (volumenTotalM3 <= 0 && componentes.length > 0) {
    volumenTotalM3 =
      Math.round(
        componentes.reduce((s, c) => s + (Number(c.volumenM3) || 0), 0) * 10000
      ) / 10000;
  }

  const rawBultos = firstNonEmpty(
    raw.Bultos_Total,
    raw.bultosTotal,
    raw.bultos_total,
    moduloJson?.bultosTotal,
    raw.bultos
  );
  let bultosTotal = safeNum(rawBultos, 0);
  if (bultosTotal <= 0 && componentes.length > 0) {
    bultosTotal =
      Math.round(
        componentes.reduce((s, c) => s + (Number(c.bultos) || 0), 0) * 100
      ) / 100;
  }

  const rawFechaCreacion = firstNonEmptyString(
    raw.Fecha_Creacion,
    raw.fechaCreacion,
    raw.fecha_creacion,
    moduloJson?.fechaCreacion,
    moduloJson?.Fecha_Creacion,
    raw.createdAt,
    raw.actualizadoEn,
    raw.Actualizado,
    raw.updatedAt
  );

  const familiaIdRaw = firstNonEmptyString(
    raw.familiaId,
    raw.Familia_ID,
    raw.familia_id,
    moduloJson?.familiaId,
    moduloJson?.Familia_ID,
    moduloJson?.familia_id
  );
  const familiaNombreRaw = firstNonEmptyString(
    raw.familiaNombre,
    raw.Familia_Nombre,
    raw.familia_nombre,
    moduloJson?.familiaNombre,
    moduloJson?.Familia_Nombre,
    moduloJson?.familia_nombre
  );
  const familiaImagenRaw = firstNonEmptyString(
    raw.familiaImagenUrl,
    raw.Familia_Imagen_Url,
    raw.familia_imagen_url,
    moduloJson?.familiaImagenUrl,
    moduloJson?.Familia_Imagen_Url,
    moduloJson?.familia_imagen_url
  );
  const categoriaRaw = firstNonEmptyString(
    raw.categoriaModulo,
    raw.Categoria_Modulo,
    raw.categoria_modulo,
    raw.categoria,
    moduloJson?.categoriaModulo,
    moduloJson?.Categoria_Modulo,
    moduloJson?.categoria_modulo,
    moduloJson?.categoria
  );
  const nivel1Raw = firstNonEmptyString(
    raw.nivel1,
    raw.Nivel_1,
    raw.nivel_1,
    raw.grupoPrincipal,
    moduloJson?.nivel1,
    moduloJson?.Nivel_1,
    moduloJson?.nivel_1,
    moduloJson?.grupoPrincipal
  );
  const nivel2Raw = firstNonEmptyString(
    raw.nivel2,
    raw.Nivel_2,
    raw.nivel_2,
    raw.subgrupo,
    moduloJson?.nivel2,
    moduloJson?.Nivel_2,
    moduloJson?.nivel_2,
    moduloJson?.subgrupo
  );
  const nivel3Raw = firstNonEmptyString(
    raw.nivel3,
    raw.Nivel_3,
    raw.nivel_3,
    raw.subnivel,
    moduloJson?.nivel3,
    moduloJson?.Nivel_3,
    moduloJson?.nivel_3,
    moduloJson?.subnivel
  );
  const resolvedCategoria = nivel1Raw
    ? inferCategoriaFromNivel1(nivel1Raw, normalizeCategoriaModulo(categoriaRaw))
    : normalizeCategoriaModulo(categoriaRaw);

  const rawIconoModulo = firstNonEmptyString(
    raw.iconoModulo,
    raw.Icono_Modulo,
    raw.icono_modulo,
    moduloJson?.iconoModulo,
    moduloJson?.Icono_Modulo,
    moduloJson?.icono_modulo
  );
  const iconoModulo: ModuloIconId | undefined = isValidModuloIconId(rawIconoModulo)
    ? rawIconoModulo
    : undefined;

  const rawFamiliaIcono = firstNonEmptyString(
    raw.familiaIcono,
    raw.Familia_Icono,
    raw.familia_icono,
    moduloJson?.familiaIcono,
    moduloJson?.Familia_Icono,
    moduloJson?.familia_icono
  );
  const familiaIcono: ModuloIconId | undefined = isValidModuloIconId(rawFamiliaIcono)
    ? rawFamiliaIcono
    : undefined;

  const rawUsarPropia =
    raw.usarImagenPropia ??
    raw.Usar_Imagen_Propia ??
    moduloJson?.usarImagenPropia ??
    moduloJson?.Usar_Imagen_Propia;
  const usarImagenPropia =
    rawUsarPropia === true ||
    rawUsarPropia === 'true' ||
    rawUsarPropia === 'TRUE' ||
    rawUsarPropia === 1 ||
    rawUsarPropia === '1';

  return {
    idModulo,
    linea,
    categoriaModulo: resolvedCategoria,
    ...(nivel1Raw ? { nivel1: repairAranworldText(nivel1Raw) } : {}),
    ...(nivel2Raw ? { nivel2: repairAranworldText(nivel2Raw) } : {}),
    ...(nivel3Raw ? { nivel3: repairAranworldText(nivel3Raw) } : {}),
    codigo: codigo || idModulo,
    ...(rawDim ? { dimensiones: rawDim } : {}),
    descripcion: repairAranworldText(
      firstNonEmptyString(
        raw.Descripcion,
        raw.descripcion,
        raw.DESCRIPCION,
        moduloJson?.descripcion,
        raw.desc,
        codigo
      )
    ),
    catalogo: undefined,
    pedido: undefined,
    vigencia:
      firstNonEmptyString(raw.vigencia, raw.Vigencia, raw.VIGENCIA) ||
      getDefaultVigencia(),
    factor,
    importeNeto,
    precioVenta,
    pesoTotalKg,
    volumenTotalM3,
    bultosTotal,
    imagenUrl: normalizeDriveImageUrl(imgCandidate),
    ...(iconoModulo ? { iconoModulo } : {}),
    ...(familiaIdRaw ? { familiaId: familiaIdRaw } : {}),
    ...(familiaNombreRaw
      ? { familiaNombre: repairAranworldText(familiaNombreRaw) }
      : {}),
    ...(familiaImagenRaw
      ? { familiaImagenUrl: normalizeDriveImageUrl(familiaImagenRaw) }
      : {}),
    ...(familiaIcono ? { familiaIcono } : {}),
    ...(usarImagenPropia ? { usarImagenPropia: true } : {}),
    componentes,
    fechaCreacion: rawFechaCreacion || undefined,
    actorEmail:
      firstNonEmptyString(
        raw.Ultimo_Editor_Correo,
        raw.ultimoEditorCorreo,
        raw.actorEmail,
        raw.Actor_Email,
        raw.actualizadoPor
      ) || undefined,
    actualizadoEn:
      typeof (raw.actualizadoEn ?? raw.Actualizado ?? raw.updatedAt) === 'string'
        ? String(raw.actualizadoEn ?? raw.Actualizado ?? raw.updatedAt).trim()
        : undefined,
  };
}

export function normalizeCategoriaModulo(raw?: unknown): CategoriaModulo {
  if (typeof raw !== 'string') return DEFAULT_CATEGORIA_MODULO;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_CATEGORIA_MODULO;
  const stripAccents = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const norm = stripAccents(trimmed);
  for (const opt of CATEGORIA_MODULO_OPTIONS) {
    if (stripAccents(opt) === norm) return opt;
  }
  if (norm.includes('bajo')) return 'Módulos bajos';
  if (norm.includes('aereo') || norm.includes('alto') || norm.includes('colgante')) {
    return 'Aéreos';
  }
  if (norm.includes('columna')) return 'Columnas';
  if (norm.includes('accesorio') || norm.includes('zocalo') || norm.includes('unero')) {
    return 'Accesorios';
  }
  if (norm.includes('otro')) return 'Otros';
  return DEFAULT_CATEGORIA_MODULO;
}

export interface CostoFamiliaOption {
  familiaId: string;
  familiaNombre: string;
  familiaImagenUrl?: string;
  familiaIcono?: ModuloIconId;
  count: number;
}

export function generateFamiliaId(nombre: string): string {
  const clean = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `FAM-${clean || Date.now().toString(36).toUpperCase()}`;
}

export function extractExistingFamilias(
  modulos: CostoModuloRecord[]
): CostoFamiliaOption[] {
  const map = new Map<string, CostoFamiliaOption & { hasExplicitImg: boolean }>();
  modulos.forEach((m) => {
    const id = m.familiaId?.trim();
    if (!id) return;
    const existing = map.get(id);
    const nombre = m.familiaNombre?.trim() || id;
    const explicitImg = m.familiaImagenUrl
      ? normalizeDriveImageUrl(m.familiaImagenUrl)
      : '';
    const fallbackImg = m.imagenUrl ? normalizeDriveImageUrl(m.imagenUrl) : '';
    const candidateImg = explicitImg || fallbackImg;
    const famIcon = isValidModuloIconId(m.familiaIcono) ? m.familiaIcono : undefined;
    if (existing) {
      existing.count += 1;
      if (explicitImg && !existing.hasExplicitImg) {
        existing.familiaImagenUrl = explicitImg;
        existing.hasExplicitImg = true;
      } else if (!existing.familiaImagenUrl && candidateImg) {
        existing.familiaImagenUrl = candidateImg;
      }
      if (!existing.familiaIcono && famIcon) {
        existing.familiaIcono = famIcon;
      }
      if (existing.familiaNombre === id && nombre !== id) {
        existing.familiaNombre = nombre;
      }
    } else {
      map.set(id, {
        familiaId: id,
        familiaNombre: nombre,
        ...(candidateImg ? { familiaImagenUrl: candidateImg } : {}),
        ...(famIcon ? { familiaIcono: famIcon } : {}),
        count: 1,
        hasExplicitImg: Boolean(explicitImg),
      });
    }
  });
  return Array.from(map.values())
    .map(({ hasExplicitImg: _hasExplicitImg, ...opt }) => opt)
    .sort((a, b) =>
      a.familiaNombre.localeCompare(b.familiaNombre, 'es', {
        sensitivity: 'base',
      })
    );
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown> | null> {
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchCostoModulacionCatalog(
  linea?: string
): Promise<CostoCatalogResult> {
  const url = new URL(COSTO_MODULACION_WEBAPP_URL);
  url.searchParams.set('action', 'list');
  if (linea && linea !== 'ALL') {
    url.searchParams.set('linea', linea);
  }
  url.searchParams.set('_ts', String(Date.now()));

  const response = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(
      `El Web App de COSTO_MODULACION respondió HTTP ${response.status}.`
    );
  }

  const json = await parseJsonSafe(response);
  if (!json) {
    throw new Error(
      'La respuesta de COSTO_MODULACION no tiene formato JSON válido.'
    );
  }
  if (json.ok === false) {
    throw new Error(
      formatAuthPermissionError(
        json.error ?? json.message,
        'No se pudo leer el catálogo de COSTO_MODULACION.'
      )
    );
  }

  const lineasSet = new Set<string>([DEFAULT_LINEA_MODULACION]);
  const rawLineas = json.lineas ?? json.sheets ?? json.tabs ?? json.hojas;
  if (Array.isArray(rawLineas)) {
    rawLineas.forEach((l) => {
      if (typeof l === 'string' && l.trim()) {
        lineasSet.add(sanitizeLineaName(l));
      }
    });
  }

  const modulos: CostoModuloRecord[] = [];
  let hierarchyConfig: ModulacionHierarchyConfig | null = null;
  const pickNewestConfig = (candidate: ModulacionHierarchyConfig | null) => {
    if (!candidate) return;
    if (!hierarchyConfig) {
      hierarchyConfig = candidate;
      return;
    }
    const prevTs = Date.parse(hierarchyConfig.updatedAt) || 0;
    const nextTs = Date.parse(candidate.updatedAt) || 0;
    if (nextTs >= prevTs) {
      hierarchyConfig = candidate;
    }
  };

  const processRawRow = (
    rowObj: Record<string, unknown>,
    fallbackLinea: string,
    idx: number
  ) => {
    if (isHierarchyConfigRawRow(rowObj)) {
      pickNewestConfig(extractHierarchyConfigFromRawRow(rowObj));
      return;
    }
    const mapped = mapRawRowToModulo(rowObj, fallbackLinea, idx);
    if (mapped) {
      if (mapped.idModulo === '__OLMO_HIERARCHY_V1__' || mapped.codigo === '__OLMO_HIERARCHY_V1__') {
        return;
      }
      lineasSet.add(mapped.linea);
      modulos.push(mapped);
    }
  };

  const rawModulos = json.modulos ?? json.items ?? json.rows ?? json.data;
  if (Array.isArray(rawModulos)) {
    rawModulos.forEach((row, idx) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return;
      processRawRow(
        row as Record<string, unknown>,
        linea && linea !== 'ALL' ? linea : DEFAULT_LINEA_MODULACION,
        idx
      );
    });
  }

  // Also support responses grouped by sheet name: { byLinea: { ERIKA_LPL: [...] } }
  const byLinea = json.byLinea ?? json.porLinea;
  if (byLinea && typeof byLinea === 'object' && !Array.isArray(byLinea)) {
    Object.entries(byLinea as Record<string, unknown>).forEach(([sheetName, rows]) => {
      const cleanSheet = sanitizeLineaName(sheetName);
      lineasSet.add(cleanSheet);
      if (Array.isArray(rows)) {
        rows.forEach((row, idx) => {
          if (!row || typeof row !== 'object' || Array.isArray(row)) return;
          processRawRow(row as Record<string, unknown>, cleanSheet, idx);
        });
      }
    });
  }

  return {
    lineas: Array.from(lineasSet),
    modulos,
    hierarchyConfig,
  };
}

export interface FindDriveImageResult {
  found: boolean;
  url?: string;
  fileName?: string;
  message?: string;
}

export async function findModuloImageInDrive(
  codigo: string
): Promise<FindDriveImageResult> {
  const cleanCodigo = codigo.trim().toUpperCase();
  if (!cleanCodigo) {
    return { found: false };
  }

  const url = new URL(COSTO_MODULACION_WEBAPP_URL);
  url.searchParams.set('action', 'findImage');
  url.searchParams.set('codigo', cleanCodigo);
  url.searchParams.set('_ts', String(Date.now()));

  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
    });
    if (!response.ok) {
      return { found: false, message: `HTTP ${response.status}` };
    }
    const json = await parseJsonSafe(response);
    if (!json || json.ok === false || json.found === false) {
      return {
        found: false,
        message: typeof json?.message === 'string' ? json.message : undefined,
      };
    }

    const fileId =
      typeof json.fileId === 'string' && json.fileId.trim()
        ? json.fileId.trim()
        : typeof json.id === 'string' && json.id.trim()
          ? json.id.trim()
          : '';
    const rawUrl = String(
      json.Imagen_Url ??
        json.imagenUrl ??
        json.imageUrl ??
        json.url ??
        json.thumbnailUrl ??
        json.dataUrl ??
        json.link ??
        (fileId ? `https://drive.google.com/thumbnail?id=${fileId}&sz=w800` : '')
    ).trim();

    const safeUrl = normalizeDriveImageUrl(rawUrl);
    if (!safeUrl) {
      return { found: false };
    }

    return {
      found: true,
      url: safeUrl,
      fileName:
        typeof (json.fileName ?? json.nombre ?? json.name) === 'string'
          ? String(json.fileName ?? json.nombre ?? json.name).trim()
          : undefined,
    };
  } catch {
    return { found: false };
  }
}

export interface CostoDriveFolderItem {
  id: string;
  name: string;
  updatedAt?: string;
}

export interface CostoDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  kind?: string;
  size?: number;
  thumbnailUrl?: string;
  updatedAt?: string;
}

export interface BrowseCostoDriveResult {
  folderId: string;
  folderName: string;
  isRoot?: boolean;
  parentFolderId: string | null;
  folders: CostoDriveFolderItem[];
  files: CostoDriveFileItem[];
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function resolveDriveContainer(
  json: Record<string, unknown>
): Record<string, unknown> {
  const topTree = asRecord(json.tree);
  if (topTree) return topTree;

  const dataObj = asRecord(json.data);
  if (dataObj) {
    const dataTree = asRecord(dataObj.tree);
    if (dataTree) return dataTree;
    return dataObj;
  }

  return json;
}

export async function browseCostoModulacionDrive(
  folderId?: string
): Promise<BrowseCostoDriveResult> {
  const url = new URL(COSTO_MODULACION_WEBAPP_URL);
  url.searchParams.set('action', 'browseDrive');
  if (folderId && folderId.trim()) {
    url.searchParams.set('folderId', folderId.trim());
  }
  url.searchParams.set('_ts', String(Date.now()));

  const response = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(
      `Error HTTP ${response.status} al explorar carpetas de Drive.`
    );
  }

  const json = await parseJsonSafe(response);
  if (!json) {
    throw new Error(
      'La respuesta de browseDrive no tiene formato JSON válido.'
    );
  }
  if (json.ok === false) {
    throw new Error(
      formatAuthPermissionError(
        json.error ?? json.message,
        'No se pudo explorar la carpeta de Drive.'
      )
    );
  }

  const container = resolveDriveContainer(json);
  const currentFolder =
    asRecord(container.currentFolder) ?? asRecord(json.currentFolder);

  const rawFolders =
    container.folders ??
    container.subfolders ??
    container.carpetas ??
    container.children ??
    json.folders ??
    json.subfolders ??
    json.carpetas ??
    [];
  const folders: CostoDriveFolderItem[] = Array.isArray(rawFolders)
    ? rawFolders
        .map((f) => asRecord(f))
        .filter((f): f is Record<string, unknown> => f !== null)
        .filter((f) => {
          const typeStr = firstNonEmptyString(f.type, f.kind, f.mimeType).toLowerCase();
          return !typeStr || typeStr.includes('folder');
        })
        .map((f) => {
          const updatedAt = firstNonEmptyString(f.updatedAt, f.modifiedTime);
          return {
            id: firstNonEmptyString(f.id, f.folderId, f.ID),
            name: firstNonEmptyString(f.name, f.nombre, f.folderName, 'Carpeta'),
            ...(updatedAt ? { updatedAt } : {}),
          };
        })
        .filter((f) => Boolean(f.id))
    : [];

  const rawFiles =
    container.files ?? container.archivos ?? json.files ?? json.archivos ?? [];
  const files: CostoDriveFileItem[] = Array.isArray(rawFiles)
    ? rawFiles
        .map((f) => asRecord(f))
        .filter((f): f is Record<string, unknown> => f !== null)
        .map((f) => {
          const id = firstNonEmptyString(f.id, f.fileId, f.ID);
          const name = firstNonEmptyString(f.name, f.nombre, f.fileName, 'Archivo');
          const mimeType = firstNonEmptyString(f.mimeType, f.type, f.mime);
          const kind = firstNonEmptyString(f.kind).toLowerCase();
          const isImg =
            kind === 'image' ||
            mimeType.toLowerCase().startsWith('image/') ||
            /\.(png|jpe?g|webp|gif)$/i.test(name);
          const thumbRaw = firstNonEmptyString(
            f.thumbnailUrl,
            f.imagenUrl,
            f.imageUrl,
            f.url,
            isImg && id ? `https://drive.google.com/thumbnail?id=${id}&sz=w800` : ''
          );
          const sizeVal = safeNum(f.size ?? f.bytes, 0);
          const updatedAt = firstNonEmptyString(f.updatedAt, f.modifiedTime);
          const normalizedThumb = thumbRaw
            ? normalizeDriveImageUrl(thumbRaw)
            : undefined;
          return {
            id,
            name,
            mimeType,
            ...(kind ? { kind } : {}),
            ...(sizeVal > 0 ? { size: sizeVal } : {}),
            ...(normalizedThumb ? { thumbnailUrl: normalizedThumb } : {}),
            ...(updatedAt ? { updatedAt } : {}),
          };
        })
        .filter((f) => Boolean(f.id))
    : [];

  const parentRaw = firstNonEmptyString(
    container.parentFolderId,
    container.parentId,
    container.parent,
    currentFolder?.parentFolderId,
    currentFolder?.parentId,
    json.parentFolderId,
    json.parentId,
    json.parent
  );

  const isRootFlag =
    currentFolder?.isRoot === true ||
    container.isRoot === true ||
    json.isRoot === true;

  return {
    folderId: firstNonEmptyString(
      currentFolder?.id,
      container.folderId,
      container.currentFolderId,
      container.id,
      json.folderId,
      json.currentFolderId,
      json.id,
      folderId
    ),
    folderName: firstNonEmptyString(
      currentFolder?.name,
      container.folderName,
      container.currentFolderName,
      container.name,
      json.folderName,
      json.currentFolderName,
      json.name,
      'MODULACION'
    ),
    ...(isRootFlag ? { isRoot: true } : {}),
    parentFolderId: isRootFlag ? null : parentRaw || null,
    folders,
    files,
  };
}

export interface ParsedDriveModuloResult {
  modulos: CostoModuloRecord[];
  sourceFileName: string;
}

export async function parseDriveCostoModulacionFile(params: {
  fileId: string;
  fileName?: string;
  fallbackLinea?: string;
  fallbackImageUrl?: string;
}): Promise<ParsedDriveModuloResult> {
  const url = new URL(COSTO_MODULACION_WEBAPP_URL);
  url.searchParams.set('action', 'parseDriveFile');
  url.searchParams.set('fileId', params.fileId.trim());
  url.searchParams.set('_ts', String(Date.now()));

  const response = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(
      `Error HTTP ${response.status} al analizar el archivo de Drive.`
    );
  }

  const json = await parseJsonSafe(response);
  if (!json) {
    throw new Error(
      'La respuesta de parseDriveFile no tiene formato JSON válido.'
    );
  }
  if (json.ok === false) {
    const rawErr = firstNonEmptyString(json.error, json.message);
    if (/Drive is not defined/i.test(rawErr)) {
      throw new Error(
        `El servicio avanzado Drive API no está habilitado en Apps Script (${rawErr}). Actívalo en Servicios → Drive API del Web App o importa el archivo desde tu equipo.`
      );
    }
    throw new Error(
      formatAuthPermissionError(
        rawErr,
        'No se pudo leer el archivo seleccionado en Drive.'
      )
    );
  }

  const fallbackLinea = params.fallbackLinea?.trim()
    ? sanitizeLineaName(params.fallbackLinea)
    : DEFAULT_LINEA_MODULACION;

  const dataObj = asRecord(json.data);
  const fileObj = asRecord(json.file);
  const topImageFileId = firstNonEmptyString(
    json.imageFileId,
    json.imagenFileId,
    json.siblingImageId,
    dataObj?.imageFileId,
    dataObj?.imagenFileId
  );
  const topImageRaw = firstNonEmptyString(
    json.Imagen_Url,
    json.imagenUrl,
    json.imageUrl,
    json.driveImageUrl,
    json.folderImageUrl,
    json.thumbnailUrl,
    dataObj?.Imagen_Url,
    dataObj?.imagenUrl,
    dataObj?.imageUrl,
    dataObj?.thumbnailUrl,
    fileObj?.thumbnailUrl,
    topImageFileId
      ? `https://drive.google.com/thumbnail?id=${topImageFileId}&sz=w800`
      : '',
    params.fallbackImageUrl
  );
  const topImageUrl = normalizeDriveImageUrl(topImageRaw);

  const rawList: Array<Record<string, unknown>> = [];
  if (Array.isArray(json.modulos)) {
    json.modulos.forEach((item) => {
      const rec = asRecord(item);
      if (rec) rawList.push(rec);
    });
  } else if (Array.isArray(json.data)) {
    json.data.forEach((item) => {
      const rec = asRecord(item);
      if (rec) rawList.push(rec);
    });
  } else if (asRecord(json.modulo)) {
    rawList.push(asRecord(json.modulo)!);
  } else if (asRecord(json.item)) {
    rawList.push(asRecord(json.item)!);
  } else if (dataObj && Array.isArray(dataObj.modulos)) {
    dataObj.modulos.forEach((item) => {
      const rec = asRecord(item);
      if (rec) rawList.push(rec);
    });
  } else if (dataObj && asRecord(dataObj.modulo)) {
    rawList.push(asRecord(dataObj.modulo)!);
  } else if (dataObj) {
    rawList.push(dataObj);
  } else if (
    firstNonEmptyString(json.Codigo, json.codigo, json.Descripcion, json.descripcion)
  ) {
    rawList.push(json);
  }

  const modulos: CostoModuloRecord[] = rawList
    .map((row, idx): CostoModuloRecord | null => {
      const mapped = mapRawRowToModulo(row, fallbackLinea, idx);
      if (!mapped) return null;
      const finalImg = mapped.imagenUrl || topImageUrl;
      return {
        ...mapped,
        linea: mapped.linea || fallbackLinea,
        ...(finalImg ? { imagenUrl: finalImg } : {}),
        fechaCreacion: mapped.fechaCreacion || new Date().toISOString(),
      };
    })
    .filter((m): m is CostoModuloRecord => m !== null);

  if (modulos.length === 0) {
    throw new Error(
      'El archivo de Drive no devolvió ningún módulo válido para importar.'
    );
  }

  return {
    modulos,
    sourceFileName: firstNonEmptyString(
      json.fileName,
      json.sourceFileName,
      dataObj?.fileName,
      params.fileName,
      'Archivo Drive'
    ),
  };
}

export function extractAnchoMmValue(
  dimensiones?: string,
  codigo?: string,
  descripcion?: string
): number {
  if (dimensiones) {
    const cleaned = dimensiones.trim().replace(/\s*mm$/i, '');
    const parts = cleaned.split(/\s*[x×X*]\s*/).filter(Boolean);
    if (parts.length >= 2 && /^\d+(?:[.,]\d+)?$/.test(parts[0])) {
      const val = Number(parts[0].replace(',', '.'));
      if (Number.isFinite(val) && val > 0) {
        return val;
      }
    }
    const explicitA = cleaned.match(/\bA\s*[:.]\s*(\d+(?:[.,]\d+)?)/i);
    if (explicitA) {
      const val = Number(explicitA[1].replace(',', '.'));
      if (Number.isFinite(val) && val > 0) {
        return val < 180 ? Math.round(val * 10) : val;
      }
    }
  }
  if (codigo && !codigo.includes('.')) {
    const m = codigo.trim().toUpperCase().match(/^[A-Z]+(\d{2,4})[A-Z0-9]*$/);
    if (m) {
      const numMatch = codigo.trim().toUpperCase().match(/^[A-Z]+(\d{2,3})[A-Z]*$/);
      if (numMatch) {
        const n = Number(numMatch[1]);
        if (Number.isFinite(n) && n >= 10) {
          return n <= 180 ? n * 10 : n;
        }
      }
    }
  }
  if (descripcion) {
    const dimInDesc = descripcion.match(/\b(\d{2,4})\s*[x×X*]\s*\d{2,4}\s*[x×X*]\s*\d{2,4}\b/);
    if (dimInDesc) {
      const val = Number(dimInDesc[1]);
      if (Number.isFinite(val) && val > 0) {
        return val < 180 ? Math.round(val * 10) : val;
      }
    }
    const aInDesc = descripcion.match(/\b[ALW]\s*[:.]\s*(\d{2,4}(?:[.,]\d+)?)/i);
    if (aInDesc) {
      const val = Number(aInDesc[1].replace(',', '.'));
      if (Number.isFinite(val) && val > 0) {
        return val < 180 ? Math.round(val * 10) : val;
      }
    }
  }
  return 0;
}

export function extractAnchoMm(
  dimensiones?: string,
  codigo?: string,
  descripcion?: string
): string {
  const val = extractAnchoMmValue(dimensiones, codigo, descripcion);
  if (val > 0) {
    return `A: ${Number.isInteger(val) ? val : val}`;
  }
  return '';
}

export function buildFamilyAnchoLabel(items: CostoModuloRecord[]): string {
  const seen = new Set<string>();
  const nums: number[] = [];
  items.forEach((m) => {
    const val = extractAnchoMmValue(m.dimensiones, m.codigo, m.descripcion);
    if (val <= 0) return;
    const key = String(val);
    if (seen.has(key)) return;
    seen.add(key);
    nums.push(val);
  });
  if (nums.length > 0) {
    nums.sort((a, b) => a - b);
    return `A: ${nums.join(' / ')}`;
  }
  return '';
}

export function compareModulesByWidthAsc(
  a: CostoModuloRecord,
  b: CostoModuloRecord
): number {
  const wa = extractAnchoMmValue(a.dimensiones, a.codigo, a.descripcion);
  const wb = extractAnchoMmValue(b.dimensiones, b.codigo, b.descripcion);
  if (wa > 0 && wb > 0 && wa !== wb) return wa - wb;
  if (wa > 0 && wb <= 0) return -1;
  if (wb > 0 && wa <= 0) return 1;
  return a.codigo.localeCompare(b.codigo, 'es', { sensitivity: 'base' });
}

export interface ParsedDriveFolderItem {
  modulo: CostoModuloRecord;
  sourceFileName?: string;
  folderPath?: string;
}

export interface ParsedDriveFolderResult {
  folderId: string;
  folderName: string;
  items: ParsedDriveFolderItem[];
  folderImages: Array<{ id: string; name: string; url: string }>;
  warnings: string[];
}

export async function parseDriveCostoModulacionFolder(params: {
  folderId: string;
  folderName?: string;
  fallbackLinea?: string;
}): Promise<ParsedDriveFolderResult> {
  const url = new URL(COSTO_MODULACION_WEBAPP_URL);
  url.searchParams.set('action', 'parseDriveFolder');
  url.searchParams.set('folderId', params.folderId.trim());
  url.searchParams.set('_ts', String(Date.now()));

  const response = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(
      `Error HTTP ${response.status} al leer la carpeta de Drive.`
    );
  }

  const json = await parseJsonSafe(response);
  if (!json) {
    throw new Error(
      'La respuesta de parseDriveFolder no tiene formato JSON válido.'
    );
  }
  if (json.ok === false) {
    const rawErr = firstNonEmptyString(json.error, json.message);
    if (/Drive is not defined/i.test(rawErr)) {
      throw new Error(
        `El servicio avanzado Drive API no está habilitado en Apps Script (${rawErr}).`
      );
    }
    throw new Error(
      formatAuthPermissionError(
        rawErr,
        'No se pudo escanear la carpeta seleccionada en Drive.'
      )
    );
  }

  const fallbackLinea = params.fallbackLinea?.trim()
    ? sanitizeLineaName(params.fallbackLinea)
    : DEFAULT_LINEA_MODULACION;

  const dataObj = asRecord(json.data);
  const rawImages =
    json.images ??
    json.folderImages ??
    dataObj?.images ??
    dataObj?.folderImages ??
    [];
  const folderImagesMap = new Map<
    string,
    { id: string; name: string; url: string }
  >();
  const registerImage = (id: string, name: string, rawUrl: string) => {
    const candidate =
      rawUrl ||
      (id ? `https://drive.google.com/thumbnail?id=${id}&sz=w800` : '');
    const safe = normalizeDriveImageUrl(candidate);
    if (!safe) return;
    const key = id || safe;
    if (!folderImagesMap.has(key)) {
      folderImagesMap.set(key, {
        id: id || key,
        name: name || 'Imagen Drive',
        url: safe,
      });
    }
  };

  if (Array.isArray(rawImages)) {
    rawImages.forEach((img) => {
      if (typeof img === 'string') {
        registerImage('', 'Imagen Drive', img);
        return;
      }
      const rec = asRecord(img);
      if (!rec) return;
      registerImage(
        firstNonEmptyString(rec.id, rec.fileId, rec.ID),
        firstNonEmptyString(rec.name, rec.fileName, rec.nombre, 'Imagen Drive'),
        firstNonEmptyString(
          rec.thumbnailUrl,
          rec.imagenUrl,
          rec.imageUrl,
          rec.url
        )
      );
    });
  }

  const topImgFileId = firstNonEmptyString(
    json.imageFileId,
    json.imagenFileId,
    dataObj?.imageFileId,
    dataObj?.imagenFileId
  );
  const topImgRaw = firstNonEmptyString(
    json.Imagen_Url,
    json.imagenUrl,
    json.imageUrl,
    json.folderImageUrl,
    json.thumbnailUrl,
    dataObj?.Imagen_Url,
    dataObj?.imagenUrl,
    dataObj?.imageUrl,
    dataObj?.folderImageUrl,
    topImgFileId
      ? `https://drive.google.com/thumbnail?id=${topImgFileId}&sz=w800`
      : ''
  );
  const topImageUrl = normalizeDriveImageUrl(topImgRaw);
  if (topImageUrl) {
    registerImage(topImgFileId, 'Imagen principal carpeta', topImageUrl);
  }

  const warnings: string[] = [];
  const rawWarnings = json.warnings ?? json.errors ?? json.skipped ?? dataObj?.warnings ?? dataObj?.errors;
  if (Array.isArray(rawWarnings)) {
    rawWarnings.forEach((w) => {
      if (typeof w === 'string' && w.trim()) warnings.push(w.trim());
      else {
        const rec = asRecord(w);
        if (rec) {
          const file = firstNonEmptyString(rec.fileName, rec.name, rec.file);
          const msg = firstNonEmptyString(rec.error, rec.message, rec.reason);
          const combined = [file, msg].filter(Boolean).join(': ');
          if (combined) warnings.push(combined);
        }
      }
    });
  }

  const items: ParsedDriveFolderItem[] = [];
  const pushRow = (
    rowObj: Record<string, unknown>,
    idx: number,
    meta?: { sourceFileName?: string; folderPath?: string; fallbackImg?: string }
  ) => {
    const mapped = mapRawRowToModulo(rowObj, fallbackLinea, idx);
    if (!mapped) return;
    if (
      mapped.idModulo === '__OLMO_HIERARCHY_V1__' ||
      mapped.codigo === '__OLMO_HIERARCHY_V1__'
    ) {
      return;
    }
    const rowImgFileId = firstNonEmptyString(
      rowObj.imageFileId,
      rowObj.imagenFileId
    );
    const rowImgRaw = firstNonEmptyString(
      mapped.imagenUrl,
      rowObj.Imagen_Url,
      rowObj.imagenUrl,
      rowObj.imageUrl,
      rowObj.thumbnailUrl,
      rowImgFileId
        ? `https://drive.google.com/thumbnail?id=${rowImgFileId}&sz=w800`
        : '',
      meta?.fallbackImg,
      topImageUrl
    );
    const finalImg = normalizeDriveImageUrl(rowImgRaw);
    if (finalImg) {
      registerImage(
        rowImgFileId || mapped.codigo,
        meta?.sourceFileName || mapped.codigo,
        finalImg
      );
    }
    const uniqueId = `MOD-${mapped.codigo.replace(/[^A-Z0-9_-]/gi, '')}-${Date.now().toString(36).toUpperCase().slice(-4)}-${idx}`;
    items.push({
      modulo: {
        ...mapped,
        idModulo: mapped.idModulo || uniqueId,
        linea: mapped.linea || fallbackLinea,
        ...(finalImg ? { imagenUrl: finalImg } : {}),
        fechaCreacion: mapped.fechaCreacion || new Date().toISOString(),
      },
      ...(meta?.sourceFileName ? { sourceFileName: meta.sourceFileName } : {}),
      ...(meta?.folderPath ? { folderPath: meta.folderPath } : {}),
    });
  };

  let idxCounter = 0;
  const rawEntries =
    json.modulos ??
    json.items ??
    json.rows ??
    json.results ??
    dataObj?.modulos ??
    dataObj?.items ??
    dataObj?.rows ??
    dataObj?.results ??
    (Array.isArray(json.data) ? json.data : []);

  if (Array.isArray(rawEntries)) {
    rawEntries.forEach((entry) => {
      const rec = asRecord(entry);
      if (!rec) return;
      const sourceFileName = firstNonEmptyString(
        rec.sourceFileName,
        rec.fileName,
        rec.archivo
      );
      const folderPath = firstNonEmptyString(
        rec.folderPath,
        rec.subfolder,
        rec.subcarpeta,
        rec.path,
        rec.folderName
      );
      const entryImg = normalizeDriveImageUrl(
        firstNonEmptyString(
          rec.Imagen_Url,
          rec.imagenUrl,
          rec.imageUrl,
          rec.thumbnailUrl
        )
      );

      if (Array.isArray(rec.modulos)) {
        rec.modulos.forEach((sub) => {
          const subRec = asRecord(sub);
          if (subRec) {
            pushRow(subRec, idxCounter++, {
              sourceFileName:
                sourceFileName ||
                firstNonEmptyString(subRec.sourceFileName, subRec.fileName),
              folderPath,
              fallbackImg: entryImg,
            });
          }
        });
      } else if (asRecord(rec.modulo)) {
        pushRow(asRecord(rec.modulo)!, idxCounter++, {
          sourceFileName,
          folderPath,
          fallbackImg: entryImg,
        });
      } else {
        pushRow(rec, idxCounter++, {
          sourceFileName,
          folderPath,
          fallbackImg: entryImg,
        });
      }
    });
  }

  // Also check if GAS returned `files` containing parsed modules
  const rawFiles = json.files ?? dataObj?.files;
  if (items.length === 0 && Array.isArray(rawFiles)) {
    rawFiles.forEach((f) => {
      const rec = asRecord(f);
      if (!rec) return;
      const sourceFileName = firstNonEmptyString(rec.fileName, rec.name);
      const folderPath = firstNonEmptyString(rec.folderPath, rec.subfolder);
      if (Array.isArray(rec.modulos)) {
        rec.modulos.forEach((sub) => {
          const subRec = asRecord(sub);
          if (subRec) {
            pushRow(subRec, idxCounter++, { sourceFileName, folderPath });
          }
        });
      } else if (asRecord(rec.modulo)) {
        pushRow(asRecord(rec.modulo)!, idxCounter++, {
          sourceFileName,
          folderPath,
        });
      }
    });
  }

  if (items.length === 0) {
    throw new Error(
      warnings.length > 0
        ? `No se encontraron módulos válidos en la carpeta (${warnings[0]}).`
        : 'No se encontraron archivos Excel/CSV con módulos válidos dentro de esta carpeta o sus subcarpetas.'
    );
  }

  items.sort((a, b) => compareModulesByWidthAsc(a.modulo, b.modulo));

  return {
    folderId: firstNonEmptyString(json.folderId, dataObj?.folderId, params.folderId),
    folderName: firstNonEmptyString(
      json.folderName,
      dataObj?.folderName,
      params.folderName,
      'Carpeta Drive'
    ),
    items,
    folderImages: Array.from(folderImagesMap.values()),
    warnings,
  };
}

async function postCostoAction(
  payload: Record<string, unknown>,
  actionLabel: string
): Promise<CostoMutationResult> {
  const actor = getActiveActorPayloadFields();
  let response: Response;
  try {
    response = await fetch(COSTO_MODULACION_WEBAPP_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        ...actor,
        ...payload,
        actorEmail:
          typeof payload.actorEmail === 'string' && payload.actorEmail.trim()
            ? payload.actorEmail.trim().toLowerCase()
            : actor.actorEmail,
      }),
    });
  } catch (err) {
    return {
      ok: false,
      message: `No se pudo ${actionLabel} (${formatCatchError(err)}).`,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      message: `Error HTTP ${response.status} al ${actionLabel} en COSTO_MODULACION.`,
    };
  }

  const resJson = await parseJsonSafe(response);
  if (!resJson || resJson.ok === false || resJson.success === false) {
    return {
      ok: false,
      message: formatAuthPermissionError(
        resJson?.error ?? resJson?.message,
        `El Web App de COSTO_MODULACION rechazó la operación (${actionLabel}).`
      ),
      raw: resJson ?? undefined,
    };
  }

  const msg =
    typeof resJson.message === 'string' && resJson.message.trim()
      ? resJson.message.trim()
      : `Operación completada correctamente (${actionLabel}).`;

  return {
    ok: true,
    message: msg,
    idModulo:
      typeof resJson.idModulo === 'string' ? resJson.idModulo : undefined,
    linea: typeof resJson.linea === 'string' ? resJson.linea : undefined,
    bitacoraLogged: hasServerBitacoraLogFlag(resJson),
    raw: resJson,
  };
}

export async function saveModuloToSheet(
  modulo: CostoModuloRecord,
  actorEmail?: string
): Promise<CostoMutationResult> {
  const linea = sanitizeLineaName(modulo.linea || DEFAULT_LINEA_MODULACION);
  const factor = modulo.factor > 0 ? modulo.factor : DEFAULT_FACTOR_MODULACION;
  const importeNeto = Number(modulo.importeNeto) || 0;
  const precioVenta = Math.round((importeNeto / factor) * 100) / 100;
  const safeImagen = isSafeImageSrc(modulo.imagenUrl) ?? '';
  const fechaCreacion =
    modulo.fechaCreacion?.trim() ||
    modulo.actualizadoEn?.trim() ||
    new Date().toISOString();

  const nivel1 = modulo.nivel1?.trim() || '';
  const nivel2 = modulo.nivel2?.trim() || '';
  const nivel3 = modulo.nivel3?.trim() || '';
  const categoriaModulo = nivel1
    ? inferCategoriaFromNivel1(nivel1, normalizeCategoriaModulo(modulo.categoriaModulo))
    : normalizeCategoriaModulo(modulo.categoriaModulo);
  const familiaId = modulo.familiaId?.trim() || '';
  const familiaNombre = familiaId ? modulo.familiaNombre?.trim() || familiaId : '';
  const familiaImagenUrl = familiaId
    ? isSafeImageSrc(modulo.familiaImagenUrl) ?? ''
    : '';
  const familiaIcono =
    familiaId && isValidModuloIconId(modulo.familiaIcono)
      ? modulo.familiaIcono
      : '';
  const iconoModulo = isValidModuloIconId(modulo.iconoModulo)
    ? modulo.iconoModulo
    : '';
  const usarImagenPropia = Boolean(modulo.usarImagenPropia);

  const normalizedPayload = {
    ...modulo,
    linea,
    categoriaModulo,
    ...(nivel1 ? { nivel1 } : {}),
    ...(nivel2 ? { nivel2 } : {}),
    ...(nivel3 ? { nivel3 } : {}),
    factor,
    importeNeto,
    precioVenta,
    imagenUrl: safeImagen,
    iconoModulo,
    familiaId,
    familiaNombre,
    familiaImagenUrl,
    familiaIcono,
    usarImagenPropia,
    fechaCreacion,
    componentes: modulo.componentes ?? [],
  };

  return postCostoAction(
    {
      action: 'saveModulo',
      linea,
      categoriaModulo,
      ...(nivel1 ? { nivel1 } : {}),
      ...(nivel2 ? { nivel2 } : {}),
      ...(nivel3 ? { nivel3 } : {}),
      idModulo: modulo.idModulo,
      codigo: modulo.codigo.trim().toUpperCase(),
      dimensiones: modulo.dimensiones?.trim() || '',
      descripcion: modulo.descripcion.trim(),
      catalogo: modulo.catalogo?.trim() || '',
      pedido: modulo.pedido?.trim() || '',
      codClienteListino: modulo.codClienteListino?.trim() || '',
      fechaDocumento: modulo.fechaDocumento?.trim() || '',
      operatoreEmail: modulo.operatoreEmail?.trim() || '',
      fechaCreacion,
      vigencia: modulo.vigencia?.trim() || getDefaultVigencia(),
      factor,
      importeNeto,
      precioVenta,
      pesoTotalKg: Number(modulo.pesoTotalKg) || 0,
      volumenTotalM3: Number(modulo.volumenTotalM3) || 0,
      bultosTotal: Number(modulo.bultosTotal) || 0,
      cantBase: 1,
      imagenUrl: safeImagen,
      iconoModulo,
      familiaId,
      familiaNombre,
      familiaImagenUrl,
      familiaIcono,
      usarImagenPropia,
      componentes: normalizedPayload.componentes,
      componentesJson: JSON.stringify(normalizedPayload.componentes),
      modulo: normalizedPayload,
      ...(actorEmail ? { actorEmail: actorEmail.trim().toLowerCase() } : {}),
    },
    `guardar ${modulo.codigo} en ${linea}`
  );
}

export async function saveHierarchyConfigToSheet(
  config: ModulacionHierarchyConfig,
  targetLinea?: string,
  actorEmail?: string
): Promise<CostoMutationResult> {
  const cleanLinea = sanitizeLineaName(targetLinea || DEFAULT_LINEA_MODULACION);
  const record = createHierarchyConfigRecord(config, cleanLinea);
  const serializedConfig = {
    version: config.version || 1,
    updatedAt: config.updatedAt || new Date().toISOString(),
    nodes: config.nodes,
  };
  return postCostoAction(
    {
      action: 'saveModulo',
      linea: cleanLinea,
      categoriaModulo: 'Otros',
      idModulo: record.idModulo,
      codigo: record.codigo,
      dimensiones: '',
      descripcion: record.descripcion,
      vigencia: record.vigencia,
      factor: record.factor,
      importeNeto: 0,
      precioVenta: 0,
      pesoTotalKg: 0,
      volumenTotalM3: 0,
      bultosTotal: 0,
      cantBase: 1,
      imagenUrl: '',
      componentes: record.componentes,
      componentesJson: JSON.stringify(record.componentes),
      modulo: {
        ...record,
        hierarchyConfig: serializedConfig,
      },
      ...(actorEmail ? { actorEmail: actorEmail.trim().toLowerCase() } : {}),
    },
    'guardar jerarquía compartida'
  );
}

export async function moveModuloLineInSheet(params: {
  lineaOrigen: string;
  linea: string;
  idModulo: string;
  codigo: string;
  actorEmail?: string;
}): Promise<CostoMutationResult> {
  const lineaOrigen = sanitizeLineaName(params.lineaOrigen);
  const lineaDestino = sanitizeLineaName(params.linea);
  return postCostoAction(
    {
      action: 'moveLine',
      lineaOrigen,
      linea: lineaDestino,
      idModulo: params.idModulo,
      codigo: params.codigo.trim().toUpperCase(),
      ...(params.actorEmail
        ? { actorEmail: params.actorEmail.trim().toLowerCase() }
        : {}),
    },
    `trasladar ${params.codigo} de ${lineaOrigen} a ${lineaDestino}`
  );
}

export async function deleteModuloFromSheet(params: {
  linea: string;
  idModulo: string;
  codigo: string;
  actorEmail?: string;
}): Promise<CostoMutationResult> {
  const linea = sanitizeLineaName(params.linea);
  return postCostoAction(
    {
      action: 'deleteModulo',
      linea,
      idModulo: params.idModulo,
      codigo: params.codigo.trim().toUpperCase(),
      ...(params.actorEmail
        ? { actorEmail: params.actorEmail.trim().toLowerCase() }
        : {}),
    },
    `eliminar ${params.codigo} de ${linea}`
  );
}

export interface CotizacionExportRow {
  linea: string;
  vigencia: string;
  codigo: string;
  descripcion: string;
  cantidad: number;
  importeNetoUnit: number;
  factor: number;
  precioUnitFactor: number;
  importeNetoTotal: number;
  precioTotalFactor: number;
  pesoTotalKg: number;
  volumenTotalM3: number;
  bultosTotal: number;
  componentesIncluidos: string;
}

function csvSafeCell(val: string | number): string {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : '0';
  }
  const str = String(val ?? '');
  // Neutralize spreadsheet formula injection in CSV export
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function fmtDecDot(n: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(((Number(n) || 0) + Number.EPSILON) * f) / f;
}

export interface CostSheetRowTuple {
  area: string;
  costo: number;
  orden: '';
  volumenM3: number;
  pesoKg: number;
}

function formatQtyPrefix(qty: number): string {
  const clean = fmtDecDot(qty, 2);
  return Number.isInteger(clean) ? String(clean) : String(clean);
}

/**
 * Builds the exact 5-column cost sheet row for a quoted module
 * (no separate rows for included accessories; totals already include them):
 *   1) AREA:       "2x BB30S - MUEBLE BAJO - A.30 H.78 - 1 PUERTA"
 *   2) COSTO:      Importe_Neto_EUR * Cantidad (accumulated net EUR, NOT divided by factor)
 *   3) ORDEN:      "" (empty so formulas/# numbering are never overwritten)
 *   4) VOLUMEN M³: Volumen_Total_M3 * Cantidad
 *   5) PESO KG:    Peso_Total_Kg * Cantidad
 */
export function buildCostSheetRows(
  rows: CotizacionExportRow[]
): CostSheetRowTuple[] {
  return rows.map((r) => {
    const cleanCode = r.codigo.trim().toUpperCase();
    let cleanDesc = r.descripcion
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleanCode) {
      const prefixRe = new RegExp(
        `^${cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[-~:|/]+\\s*`,
        'i'
      );
      cleanDesc = cleanDesc.replace(prefixRe, '').trim();
    }
    const area = cleanDesc
      ? `${formatQtyPrefix(r.cantidad)}x ${cleanCode} - ${cleanDesc}`
      : `${formatQtyPrefix(r.cantidad)}x ${cleanCode}`;

    const netoTotal =
      Number.isFinite(r.importeNetoTotal) && r.importeNetoTotal > 0
        ? r.importeNetoTotal
        : (Number(r.importeNetoUnit) || 0) * (Number(r.cantidad) || 0);
    const costo = fmtDecDot(netoTotal, 2);
    const volumenM3 = fmtDecDot(Number(r.volumenTotalM3) || 0, 4);
    const pesoKg = fmtDecDot(Number(r.pesoTotalKg) || 0, 2);

    return {
      area,
      costo,
      orden: '',
      volumenM3,
      pesoKg,
    };
  });
}

/**
 * Formats quoted module rows as pure TSV (no header or total row)
 * so the user can paste directly into their cost sheet (Ctrl+V).
 */
export function formatCotizacionRowsForClipboard(
  rows: CotizacionExportRow[]
): string {
  const tuples = buildCostSheetRows(rows);
  return tuples
    .map(
      (t) =>
        `${t.area}\t${t.costo.toFixed(2)}\t\t${t.volumenM3.toFixed(4)}\t${t.pesoKg.toFixed(2)}`
    )
    .join('\r\n');
}

export function exportCotizacionToExcel(
  rows: CotizacionExportRow[],
  format: 'xlsx' | 'csv'
): void {
  const headers = ['AREA', 'COSTO', 'ORDEN', 'VOLUMEN M³', 'PESO KG'];
  const tuples = buildCostSheetRows(rows);
  const dataRows: Array<Array<string | number>> = tuples.map((t) => [
    t.area,
    t.costo,
    '',
    t.volumenM3,
    t.pesoKg,
  ]);

  const stamp = new Date().toISOString().slice(0, 10);

  if (format === 'csv') {
    const csvLines = [
      headers.map(csvSafeCell).join(','),
      ...dataRows.map((r) => r.map(csvSafeCell).join(',')),
    ];
    // BOM ensures Excel opens accented UTF-8 Spanish text properly while keeping decimal dots
    const blob = new Blob([`\uFEFF${csvLines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OLMO_Costo_Modulacion_${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  // Apply clean numeric formats so Excel keeps exact decimals (COSTO 0.00, VOLUMEN 0.0000, PESO 0.00)
  for (let rIdx = 1; rIdx <= dataRows.length; rIdx++) {
    const costoRef = XLSX.utils.encode_cell({ r: rIdx, c: 1 });
    const volRef = XLSX.utils.encode_cell({ r: rIdx, c: 3 });
    const pesoRef = XLSX.utils.encode_cell({ r: rIdx, c: 4 });
    if (ws[costoRef]) ws[costoRef].z = '0.00';
    if (ws[volRef]) ws[volRef].z = '0.0000';
    if (ws[pesoRef]) ws[pesoRef].z = '0.00';
  }
  ws['!cols'] = [
    { wch: 52 },
    { wch: 14 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Costo_Modulacion');
  XLSX.writeFile(wb, `OLMO_Costo_Modulacion_${stamp}.xlsx`);
}
