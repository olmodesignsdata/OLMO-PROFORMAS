import {
  CategoriaModulo,
  CostoModuloRecord,
  ModuloIconId,
} from '../types/proforma';
import {
  compareModulesByWidthAsc,
  extractAnchoMmValue,
  normalizeDriveImageUrl,
} from './costoModulacionCloudSync';

export function buildFamilyImageMap(
  modulos: CostoModuloRecord[],
  existingFamilias?: Array<{ familiaId: string; familiaImagenUrl?: string }>
): Map<string, string> {
  const map = new Map<string, string>();
  // First pass: strictly explicit familiaImagenUrl from catalog modules
  modulos.forEach((m) => {
    const famId = m.familiaId?.trim();
    const explicit = m.familiaImagenUrl?.trim();
    if (famId && explicit && !map.has(famId)) {
      const normalized = normalizeDriveImageUrl(explicit);
      if (normalized) map.set(famId, normalized);
    }
  });
  // Second pass: fall back to existingFamilias entries (already explicit-first)
  existingFamilias?.forEach((f) => {
    const famId = f.familiaId?.trim();
    const img = f.familiaImagenUrl?.trim();
    if (famId && img && !map.has(famId)) {
      const normalized = normalizeDriveImageUrl(img);
      if (normalized) map.set(famId, normalized);
    }
  });
  return map;
}

export function resolveEffectiveModuloImageUrl(
  modulo: Pick<
    CostoModuloRecord,
    'familiaId' | 'familiaImagenUrl' | 'imagenUrl' | 'usarImagenPropia'
  >,
  familyImageMap?: Map<string, string>,
  _mainFamily?: CatalogMainFamilyId
): string | undefined {
  const preferOwn = Boolean(modulo.usarImagenPropia);
  const own = modulo.imagenUrl?.trim()
    ? normalizeDriveImageUrl(modulo.imagenUrl.trim()) || undefined
    : undefined;
  if (preferOwn && own) {
    return own;
  }
  const explicitFamily = modulo.familiaImagenUrl?.trim();
  if (explicitFamily) {
    return normalizeDriveImageUrl(explicitFamily) || own;
  }
  const famId = modulo.familiaId?.trim();
  if (famId && familyImageMap) {
    const mapped = familyImageMap.get(famId)?.trim();
    if (mapped) return normalizeDriveImageUrl(mapped) || own;
  }
  return own;
}

export type CatalogMainFamilyId =
  | 'puertas'
  | 'extraibles'
  | 'angulares'
  | 'fregadero'
  | 'adicionales';

export interface CatalogMainFamilyMeta {
  id: CatalogMainFamilyId;
  label: string;
}

export const CATALOG_MAIN_FAMILIES: CatalogMainFamilyMeta[] = [
  { id: 'puertas', label: 'Puertas' },
  { id: 'extraibles', label: 'Extraíbles' },
  { id: 'angulares', label: 'Angulares' },
  { id: 'fregadero', label: 'Fregadero' },
  { id: 'adicionales', label: 'Piezas adicionales' },
];

export const VISUALIZER_MODULES_STORAGE_KEY =
  'olmo_modulacion_visualizer_modules_v1';

export interface VisualizerModuleSnapshotItem {
  key: string;
  codigo: string;
  descripcion: string;
  dimensiones?: string;
  categoria: CategoriaModulo;
  iconoModulo?: ModuloIconId;
  qty: number;
}

export interface VisualizerModuleSnapshot {
  updatedAt: string;
  modules: VisualizerModuleSnapshotItem[];
}

export function saveVisualizerModulesSnapshot(
  modules: VisualizerModuleSnapshotItem[]
): void {
  try {
    const payload: VisualizerModuleSnapshot = {
      updatedAt: new Date().toISOString(),
      modules,
    };
    localStorage.setItem(
      VISUALIZER_MODULES_STORAGE_KEY,
      JSON.stringify(payload)
    );
  } catch {
    // ignore storage quota errors
  }
}

export function loadVisualizerModulesSnapshot(): VisualizerModuleSnapshotItem[] {
  try {
    const raw = localStorage.getItem(VISUALIZER_MODULES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<VisualizerModuleSnapshot>;
    if (!parsed || !Array.isArray(parsed.modules)) return [];
    return parsed.modules.filter(
      (item): item is VisualizerModuleSnapshotItem =>
        Boolean(
          item &&
            typeof item.key === 'string' &&
            typeof item.codigo === 'string' &&
            typeof item.qty === 'number' &&
            item.qty > 0
        )
    );
  } catch {
    return [];
  }
}

function normalizeText(value?: string): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function toSentenceLabel(raw?: string): string {
  const cleaned = (raw ?? '')
    .replace(/^(modulos?|mod\.?|aereos?|columna|torre)\s+(bajos?|altos?)?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
}

function formatExplicitNodeLabel(raw?: string): string {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  const lettersOnly = cleaned.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '');
  const isAllUpper = lettersOnly.length > 2 && lettersOnly === lettersOnly.toUpperCase();
  if (isAllUpper) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

const GENERIC_MAIN_NODE_PATTERNS =
  /^(puertas|extraibles|angulares|fregadero|fregaderos|piezas adicionales|adicionales|accesorios|otros|complementos?|adicionales modulos? (bajos?|altos?|aereos?|columnas?))$/;

function isGenericBranchLabel(raw?: string): boolean {
  const norm = normalizeText(raw);
  if (!norm) return true;
  return GENERIC_MAIN_NODE_PATTERNS.test(norm);
}

const ADICIONALES_CONTAINER_RE =
  /\b(piezas?\s*adicionales?|adicionales|accesorios|otros|complementos?)\b/;
const ADICIONALES_PIECE_RE =
  /zocal|zoccol|costad|fianc|pannell|panel|remat|chiusur|cornic|coprif|mensol|alzat|piedin|\blat\s*mod\b|lateral|filler|reglet|tampon/;
const FREGADERO_ROUTE_RE = /fregad|tarja|lavello|sottolav|sink|\bfreg\b/;
const ANGULARES_ROUTE_RE =
  /angul|esquin|rincon|angol|corner|blind\s*corner|\bbab\d{2,}[a-z0-9]*\b/;
const EXTRAIBLES_ROUTE_RE =
  /extraib|estraz|gavet|cajon|casset|cest|multifunc|basurer|pattum|botell|bottigl|horno|forno/;
const PUERTAS_ROUTE_RE =
  /\bpuert|\banta\b|\bante\b|elevab|abatib|vasist|flip|lift|campan|extract|cappa|hood|frig|never|helad|escober|limpiez|despens|dispens/;

function matchMainFamilyFromText(
  text: string,
  options?: { explicitAdicionalesContainer?: boolean }
): CatalogMainFamilyId | null {
  if (!text) return null;
  // 1. Explicit "Piezas adicionales / Adicionales / Accesorios / Otros" container node wins.
  if (options?.explicitAdicionalesContainer && ADICIONALES_CONTAINER_RE.test(text)) {
    return 'adicionales';
  }
  // 2. Sink and Angular cabinets MUST win over "filler" mentions inside descriptions/names
  //    (e.g. BAB115S, BAB130S, "BLIND CORNER WITH FILLER").
  if (FREGADERO_ROUTE_RE.test(text)) return 'fregadero';
  if (ANGULARES_ROUTE_RE.test(text)) return 'angulares';
  // 3. Standalone decorative/additional pieces (only when not an angular or sink cabinet).
  if (ADICIONALES_CONTAINER_RE.test(text) || ADICIONALES_PIECE_RE.test(text)) {
    return 'adicionales';
  }
  if (EXTRAIBLES_ROUTE_RE.test(text)) return 'extraibles';
  if (PUERTAS_ROUTE_RE.test(text)) return 'puertas';
  return null;
}

function resolveExplicitSubfamily(
  mainFamily: CatalogMainFamilyId,
  path: { nivel2?: string; nivel3?: string },
  familiaNombre?: string,
  icon?: ModuloIconId,
  routeText?: string
): string | null {
  const n3 = path.nivel3?.trim();
  const n2 = path.nivel2?.trim();
  const fam = familiaNombre?.trim();

  if (n3 && !isGenericBranchLabel(n3)) {
    return formatExplicitNodeLabel(n3);
  }
  if (n2 && !isGenericBranchLabel(n2)) {
    // Prefer specific familiaNombre only when n2 is still a broad container
    return formatExplicitNodeLabel(n2);
  }
  if (fam && !isGenericBranchLabel(fam)) {
    const famNorm = normalizeText(fam);
    if (mainFamily === 'adicionales' && /\blat\b|lat\s*mod|lateral|costad/.test(famNorm)) {
      return formatExplicitNodeLabel(fam);
    }
    if (mainFamily === 'adicionales' && /filler|reglet/.test(famNorm)) {
      return 'Filler';
    }
    if (n2 && isGenericBranchLabel(n2)) {
      return formatExplicitNodeLabel(fam);
    }
  }
  if (routeText) {
    if (mainFamily === 'adicionales') {
      if (icon === 'filler' || /filler|reglet|tampon/.test(routeText)) return 'Filler';
      if (/\blat\b|lat\s*mod|lateral|costad|fianc/.test(routeText)) return 'Costado / panel';
      if (/zocal|zoccol/.test(routeText)) return 'Zócalo';
      if (/panel|pannell/.test(routeText)) return 'Costado / panel';
      if (/herraj|accesori|piedin/.test(routeText)) return 'Herrajes';
    } else if (mainFamily === 'fregadero') {
      if (/2\s*p|2\s*puert|due\s*ant|ante/.test(routeText)) return '2 puertas';
      if (/1\s*p|1\s*puert|una\s*ant/.test(routeText)) return '1 puerta';
      if (/cest|gavet|cajon|basurer|pattum/.test(routeText)) return 'Con cestos';
    } else if (mainFamily === 'angulares') {
      if (/cest|extraib|estraz|le\s*mans|magic|girator/.test(routeText)) return 'Con cestas';
      if (/cieg|ciec|penins|blind/.test(routeText)) return 'Rinconera ciega';
      if (/2\s*p|2\s*puert/.test(routeText)) return '2 puertas';
      if (/1\s*p|1\s*puert/.test(routeText)) return '1 puerta';
    } else if (mainFamily === 'extraibles') {
      if (icon === 'bajo_3_gavetas' || /3\s*g|3\s*gav|3\s*caj|2\s*caj.*1\s*gav|1\s*caj.*2\s*gav|tre\s*cass/.test(routeText)) {
        return '3 gavetas';
      }
      if (icon === 'bajo_2_gavetas' || /2\s*g|2\s*gav|2\s*caj|due\s*cest|dos\s*gav/.test(routeText)) {
        return '2 gavetas';
      }
      if (/basurer|pattum|recicl|waste|ecob/.test(routeText)) return 'Basurero';
      if (/multifunc|botell|bottigl|portabott|oil|especier/.test(routeText)) return 'Multifunción';
      if (/cest|cestell|wire|basket/.test(routeText)) return 'Cesta';
      if (/horno|forno/.test(routeText)) return 'Horno';
      if (/1\s*g|1\s*gav|1\s*caj/.test(routeText)) return '1 gaveta';
    } else if (mainFamily === 'puertas') {
      if (/elevab|abatib|vasist|flip|lift/.test(routeText)) return 'Elevable';
      if (/campan|extract|cappa|hood/.test(routeText)) return 'Campana';
      if (/frig|never|helad/.test(routeText)) return 'Frigorífico';
      if (/horno|forno/.test(routeText)) return 'Torre hornos';
      if (/escober|limpiez/.test(routeText)) return 'Escobero';
      if (/despens|dispens/.test(routeText)) return 'Despensa';
      if (icon === 'bajo_2_puertas' || /2\s*p|2\s*puert|due\s*ant/.test(routeText)) return '2 puertas';
      if (icon === 'bajo_1_puerta' || /1\s*p|1\s*puert|una\s*ant/.test(routeText)) return '1 puerta';
    }
  }
  return null;
}

export interface ClassifiedModulo {
  mainFamily: CatalogMainFamilyId;
  subfamily: string;
}

export function classifyModuloFamilyAndSubfamily(
  modulo: Pick<
    CostoModuloRecord,
    | 'codigo'
    | 'descripcion'
    | 'familiaNombre'
    | 'categoriaModulo'
    | 'iconoModulo'
    | 'familiaIcono'
    | 'nivel1'
    | 'nivel2'
    | 'nivel3'
  >,
  path: {
    nivel1: string;
    nivel2?: string;
    nivel3?: string;
    categoriaBase: CategoriaModulo;
  },
  effectiveIcon?: ModuloIconId
): ClassifiedModulo {
  const icon = effectiveIcon ?? modulo.iconoModulo ?? modulo.familiaIcono;
  const n1Text = normalizeText(path.nivel1);
  const explicitHierarchyText = normalizeText(
    [path.nivel2, path.nivel3].filter(Boolean).join(' ')
  );
  const explicitFamilyText = normalizeText(
    [path.nivel2, path.nivel3, modulo.familiaNombre].filter(Boolean).join(' ')
  );
  const hasExplicitHierarchyRoute = Boolean(
    path.nivel2?.trim() || path.nivel3?.trim()
  );

  // STEP 1: Respect explicit hierarchy node route FIRST (never let codigo/descripcion override it).
  let explicitMain: CatalogMainFamilyId | null = null;
  const n2Norm = normalizeText(path.nivel2);
  const n3Norm = normalizeText(path.nivel3);
  if (explicitHierarchyText) {
    // Only treat as explicit Piezas adicionales if the hierarchy node itself is an
    // adicionales/accesorios/otros branch (NOT just mentioning "filler" on an angular cabinet).
    if (ADICIONALES_CONTAINER_RE.test(n2Norm) || ADICIONALES_CONTAINER_RE.test(n3Norm)) {
      explicitMain = 'adicionales';
    } else if (n2Norm) {
      explicitMain = matchMainFamilyFromText(n2Norm, {
        explicitAdicionalesContainer: false,
      });
    }
    if (!explicitMain && n3Norm) {
      explicitMain = matchMainFamilyFromText(n3Norm, {
        explicitAdicionalesContainer: false,
      });
    }
  }
  if (
    !explicitMain &&
    (path.categoriaBase === 'Accesorios' || path.categoriaBase === 'Otros')
  ) {
    explicitMain = 'adicionales';
  }
  if (!explicitMain && modulo.familiaNombre?.trim()) {
    explicitMain = matchMainFamilyFromText(normalizeText(modulo.familiaNombre), {
      explicitAdicionalesContainer: false,
    });
  }

  if (explicitMain) {
    const explicitSub =
      resolveExplicitSubfamily(
        explicitMain,
        path,
        modulo.familiaNombre,
        icon,
        explicitFamilyText
      ) ||
      (explicitMain === 'adicionales'
        ? 'Complemento'
        : explicitMain === 'fregadero'
          ? 'Fregadero'
          : explicitMain === 'angulares'
            ? 'Angular'
            : explicitMain === 'extraibles'
              ? 'Extraíble'
              : '1 puerta');
    return { mainFamily: explicitMain, subfamily: explicitSub };
  }

  // If the module has an explicit nivel2/nivel3 that doesn't match a known keyword
  // (e.g. a custom folder name), still preserve its subfamily label cleanly and avoid
  // aggressive keyword reclassification from descripcion/codigo for LAT/FILLER/ANGULAR.
  if (hasExplicitHierarchyRoute) {
    const rawFallbackSub = path.nivel3?.trim() || path.nivel2?.trim() || '';
    const iconFamily: CatalogMainFamilyId =
      icon === 'filler'
        ? 'adicionales'
        : icon === 'bajo_2_gavetas' || icon === 'bajo_3_gavetas'
          ? 'extraibles'
          : 'puertas';
    return {
      mainFamily: iconFamily,
      subfamily: rawFallbackSub
        ? formatExplicitNodeLabel(rawFallbackSub)
        : iconFamily === 'adicionales'
          ? 'Filler'
          : iconFamily === 'extraibles'
            ? 'Extraíble'
            : '1 puerta',
    };
  }

  // STEP 2: Fallback classification when no explicit hierarchy route is assigned.
  const fullText = normalizeText(
    [modulo.familiaNombre, modulo.descripcion, modulo.codigo]
      .filter(Boolean)
      .join(' ')
  );

  // 1. Fregadero (sink cabinets)
  if (FREGADERO_ROUTE_RE.test(fullText)) {
    let subfamily = 'Fregadero';
    if (/2\s*p|2\s*puert|due\s*ant|ante/.test(fullText)) subfamily = '2 puertas';
    else if (/1\s*p|1\s*puert|una\s*ant/.test(fullText)) subfamily = '1 puerta';
    else if (/cest|gavet|cajon|basurer|pattum/.test(fullText))
      subfamily = 'Con cestos';
    return { mainFamily: 'fregadero', subfamily };
  }

  // 2. Angulares (corner cabinets MUST come BEFORE standalone filler/panel checks
  //    so BAB115S, BAB130S, and "BLIND CORNER WITH FILLER" stay in Angulares).
  if (ANGULARES_ROUTE_RE.test(fullText)) {
    let subfamily = 'Angular';
    if (/cest|extraib|estraz|le\s*mans|magic|girator/.test(fullText))
      subfamily = 'Con cestas';
    else if (/cieg|ciec|penins|blind|\bbab\d{2,}/.test(fullText))
      subfamily = 'Rinconera ciega';
    else if (/2\s*p|2\s*puert/.test(fullText)) subfamily = '2 puertas';
    else if (/1\s*p|1\s*puert/.test(fullText)) subfamily = '1 puerta';
    return { mainFamily: 'angulares', subfamily };
  }

  // 3. Piezas adicionales (only standalone fillers, laterals, plinths, panels, accessories)
  if (
    icon === 'filler' ||
    /\b(filler|regleta|zocalo|zoccolo|tamponamento|fianco|costado|lateral)\b|\blat\s*mod\b/.test(
      fullText
    )
  ) {
    let subfamily = 'Complemento';
    if (icon === 'filler' || /filler|reglet|tampon/.test(fullText))
      subfamily = 'Filler';
    else if (/zocal|zoccol/.test(fullText)) subfamily = 'Zócalo';
    else if (/\blat\b|lat\s*mod|lateral|costad|fianc|panel|pannell/.test(fullText))
      subfamily = 'Costado / panel';
    else if (/herraj|accesori|piedin/.test(fullText))
      subfamily = 'Herrajes';
    return { mainFamily: 'adicionales', subfamily };
  }

  // 4. Extraíbles (drawers, baskets, multifunction, waste bins, bottle racks, oven bases)
  if (
    icon === 'bajo_2_gavetas' ||
    icon === 'bajo_3_gavetas' ||
    /extraib|estraz|gaveta|cajon|casset|cestell|multifunc|basurer|pattum|botell|bottigl/.test(
      fullText
    )
  ) {
    let subfamily = 'Extraíble';
    if (icon === 'bajo_3_gavetas' || /3\s*g|3\s*gav|3\s*caj|2\s*caj.*1\s*gav|1\s*caj.*2\s*gav|tre\s*cass/.test(fullText)) {
      subfamily = '3 gavetas';
    } else if (icon === 'bajo_2_gavetas' || /2\s*g|2\s*gav|2\s*caj|due\s*cest|dos\s*gav/.test(fullText)) {
      subfamily = '2 gavetas';
    } else if (/basurer|pattum|recicl|waste|ecob/.test(fullText)) {
      subfamily = 'Basurero';
    } else if (/multifunc|botell|bottigl|portabott|oil|especier/.test(fullText)) {
      subfamily = 'Multifunción';
    } else if (/cest|cestell|wire|basket/.test(fullText)) {
      subfamily = 'Cesta';
    } else if (/horno|forno/.test(fullText)) {
      subfamily = 'Horno';
    } else if (/1\s*g|1\s*gav|1\s*caj/.test(fullText)) {
      subfamily = '1 gaveta';
    }
    return { mainFamily: 'extraibles', subfamily };
  }

  // 5. Puertas (default for standard hinged/lift/tall cabinets)
  let subfamily = '1 puerta';
  if (/elevab|abatib|vasist|flip|lift/.test(fullText)) {
    subfamily = 'Elevable';
  } else if (/campan|extract|cappa|hood/.test(fullText)) {
    subfamily = 'Campana';
  } else if (/frig|never|helad/.test(fullText)) {
    subfamily = 'Frigorífico';
  } else if (/horno|forno/.test(fullText)) {
    subfamily = 'Torre hornos';
  } else if (/escober|limpiez/.test(fullText)) {
    subfamily = 'Escobero';
  } else if (/despens|dispens/.test(fullText)) {
    subfamily = 'Despensa';
  } else if (icon === 'bajo_2_puertas' || /2\s*p|2\s*puert|due\s*ant/.test(fullText)) {
    subfamily = '2 puertas';
  } else if (icon === 'bajo_1_puerta' || /1\s*p|1\s*puert|una\s*ant/.test(fullText)) {
    subfamily = '1 puerta';
  } else if (/columna|torre/.test(n1Text) && modulo.familiaNombre?.trim()) {
    subfamily = toSentenceLabel(modulo.familiaNombre);
  } else if (/aereo|alto/.test(n1Text) && modulo.familiaNombre?.trim()) {
    subfamily = toSentenceLabel(modulo.familiaNombre);
  }

  return { mainFamily: 'puertas', subfamily };
}

export interface CatalogModelVariant {
  key: string;
  modulo: CostoModuloRecord;
  widthMm: number;
  widthLabel: string;
  dimensionsLabel: string;
  effectiveIcon?: ModuloIconId;
  imageUrl?: string;
}

export interface CatalogModelGroup {
  groupId: string;
  displayName: string;
  mainFamily: CatalogMainFamilyId;
  subfamily: string;
  nivel1: string;
  categoriaBase: CategoriaModulo;
  imageUrl?: string;
  effectiveIcon?: ModuloIconId;
  variants: CatalogModelVariant[];
}

export function formatCatalogDimensions(
  dimensiones?: string,
  widthMm?: number
): string {
  const raw = dimensiones?.trim();
  if (raw) {
    return raw.replace(/\s*[x×]\s*/gi, ' × ').replace(/\s*mm$/i, '') + ' mm';
  }
  if (widthMm && widthMm > 0) return `Ancho ${widthMm} mm`;
  return '—';
}

export function buildCatalogModelGroups(params: {
  items: Array<{
    key: string;
    modulo: CostoModuloRecord;
    nivel1: string;
    categoriaBase: CategoriaModulo;
    mainFamily: CatalogMainFamilyId;
    subfamily: string;
    effectiveIcon?: ModuloIconId;
  }>;
  familyImageMap?: Map<string, string>;
}): CatalogModelGroup[] {
  const grouped = new Map<
    string,
    {
      displayName: string;
      mainFamily: CatalogMainFamilyId;
      subfamily: string;
      nivel1: string;
      categoriaBase: CategoriaModulo;
      familyImageUrl?: string;
      fallbackImageUrl?: string;
      effectiveIcon?: ModuloIconId;
      rawItems: typeof params.items;
    }
  >();

  params.items.forEach((entry) => {
    const famId = entry.modulo.familiaId?.trim();
    const key = famId
      ? `fam::${entry.modulo.linea || 'DEF'}::${entry.nivel1}::${entry.mainFamily}::${entry.subfamily}::${famId}`
      : `mod::${entry.key}`;
    const existing = grouped.get(key);
    const explicitFamImg = entry.modulo.familiaImagenUrl?.trim()
      ? normalizeDriveImageUrl(entry.modulo.familiaImagenUrl.trim())
      : famId && params.familyImageMap?.get(famId)
        ? normalizeDriveImageUrl(params.familyImageMap.get(famId)!)
        : undefined;
    const ownImg = entry.modulo.imagenUrl?.trim()
      ? normalizeDriveImageUrl(entry.modulo.imagenUrl.trim())
      : undefined;

    if (existing) {
      existing.rawItems.push(entry);
      if (!existing.familyImageUrl && explicitFamImg) {
        existing.familyImageUrl = explicitFamImg;
      }
      if (!existing.fallbackImageUrl && ownImg) {
        existing.fallbackImageUrl = ownImg;
      }
      if (!existing.effectiveIcon && entry.effectiveIcon) {
        existing.effectiveIcon = entry.effectiveIcon;
      }
    } else {
      grouped.set(key, {
        displayName:
          entry.modulo.familiaNombre?.trim() ||
          entry.modulo.descripcion?.trim() ||
          entry.modulo.codigo,
        mainFamily: entry.mainFamily,
        subfamily: entry.subfamily,
        nivel1: entry.nivel1,
        categoriaBase: entry.categoriaBase,
        familyImageUrl: explicitFamImg,
        fallbackImageUrl: ownImg,
        effectiveIcon: entry.effectiveIcon,
        rawItems: [entry],
      });
    }
  });

  const groups: CatalogModelGroup[] = [];
  grouped.forEach((bucket, groupId) => {
    const sortedRaw = bucket.rawItems
      .slice()
      .sort((a, b) => compareModulesByWidthAsc(a.modulo, b.modulo));

    // Strictly respect familiaImagenUrl unless usarImagenPropia === true.
    const groupImageUrl = bucket.familyImageUrl || bucket.fallbackImageUrl;

    const variants: CatalogModelVariant[] = sortedRaw.map((entry) => {
      const widthMm = extractAnchoMmValue(
        entry.modulo.dimensiones,
        entry.modulo.codigo,
        entry.modulo.descripcion
      );
      const preferOwn = Boolean(entry.modulo.usarImagenPropia);
      const resolvedOwn = entry.modulo.imagenUrl?.trim()
        ? normalizeDriveImageUrl(entry.modulo.imagenUrl.trim()) || undefined
        : undefined;
      const resolvedVariantImg = preferOwn
        ? resolvedOwn || bucket.familyImageUrl || groupImageUrl
        : bucket.familyImageUrl ||
          resolveEffectiveModuloImageUrl(
            entry.modulo,
            params.familyImageMap,
            entry.mainFamily
          ) ||
          groupImageUrl;
      return {
        key: entry.key,
        modulo: entry.modulo,
        widthMm,
        widthLabel: widthMm > 0 ? String(widthMm) : entry.modulo.codigo,
        dimensionsLabel: formatCatalogDimensions(
          entry.modulo.dimensiones,
          widthMm
        ),
        effectiveIcon: entry.effectiveIcon,
        imageUrl: resolvedVariantImg,
      };
    });

    const firstPreferOwn = Boolean(variants[0]?.modulo.usarImagenPropia);

    groups.push({
      groupId,
      displayName: bucket.displayName,
      mainFamily: bucket.mainFamily,
      subfamily: bucket.subfamily,
      nivel1: bucket.nivel1,
      categoriaBase: bucket.categoriaBase,
      imageUrl: firstPreferOwn
        ? variants[0]?.imageUrl || groupImageUrl
        : groupImageUrl,
      effectiveIcon: bucket.effectiveIcon,
      variants,
    });
  });

  return groups.sort((a, b) =>
    a.displayName.localeCompare(b.displayName, 'es', { numeric: true })
  );
}
