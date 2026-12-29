import {
  Database,
  LayoutGrid,
  List,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  X,
  ZoomIn,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CategoriaModulo,
  CostoModuloRecord,
  HierarchyNode,
  ModuloIconId,
} from '../types/proforma';
import {
  buildCatalogModelGroups,
  buildFamilyImageMap,
  CATALOG_MAIN_FAMILIES,
  CatalogMainFamilyId,
  CatalogModelGroup,
  classifyModuloFamilyAndSubfamily,
} from '../utils/modulacionCatalogClassifier';
import {
  getNivel1Options,
  resolveModuleHierarchyPath,
} from '../utils/modulacionHierarchy';
import {
  ModuloIconSvg,
  parseQuickWidthHeightMm,
  resolveEffectiveModuloIcon,
} from './ModuloIcon';
import { ResilientImage } from './ResilientImage';

export interface CatalogFocusRequest {
  key: string;
  token: number;
}

interface CostoCatalogSelectorProps {
  modulos: CostoModuloRecord[];
  lineas: string[];
  selectedLinea: string;
  onSelectLinea: (linea: string) => void;
  hierarchyNodes: HierarchyNode[];
  familyIconMap: Map<string, ModuloIconId>;
  familyImageMap?: Map<string, string>;
  selectedRows: Record<string, boolean>;
  quantities: Record<string, number>;
  globalFactor: number;
  globalFactorInput: string;
  onGlobalFactorChange: (value: string) => void;
  onSetQuantity: (key: string, nextQty: number) => void;
  isLoading: boolean;
  loadError: string | null;
  actionError: string | null;
  onRefresh: () => void;
  onGoToCatalogManager?: () => void;
  onPreviewImage: (preview: {
    url: string;
    codigo: string;
    descripcion: string;
    dimensiones?: string;
  }) => void;
  rowKeyOf: (modulo: CostoModuloRecord) => string;
  focusRequest: CatalogFocusRequest | null;
}

function formatEur(value: number): string {
  return value.toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatNivel1Label(label: string): string {
  const cleaned = label.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Otros';
  return cleaned
    .replace(/\bMOD\.\s*/i, 'Mod. ')
    .replace(/\bBAJOS\b/i, 'bajos')
    .replace(/\bAEREOS\b/i, 'aéreos')
    .replace(/\bCOLUMNAS\b/i, 'columnas')
    .replace(/\bACCESORIOS\b/i, 'Accesorios')
    .replace(/\bOTROS\b/i, 'Otros')
    .replace(/(\d+)\s*mm/i, '$1 mm');
}

function TechnicalFallbackDrawing({
  categoria,
  effectiveIcon,
  dimensiones,
}: {
  categoria: CategoriaModulo;
  effectiveIcon?: ModuloIconId;
  dimensiones?: string;
}) {
  if (effectiveIcon) {
    const parsedDims = parseQuickWidthHeightMm(dimensiones);
    return (
      <ModuloIconSvg
        id={effectiveIcon}
        widthMm={parsedDims.widthMm}
        heightMm={parsedDims.heightMm}
        className="h-24 w-24 text-[#3F4D36] dark:text-[#9AB089]"
      />
    );
  }
  if (categoria === 'Aéreos') {
    return (
      <svg
        viewBox="0 0 80 80"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-24 w-24 text-[#4A4944] dark:text-zinc-300"
        aria-hidden="true"
      >
        <rect x="16" y="14" width="48" height="44" rx="2" />
        <line x1="40" y1="14" x2="40" y2="58" />
        <line x1="35" y1="45" x2="35" y2="52" strokeWidth="2.5" />
        <line x1="45" y1="45" x2="45" y2="52" strokeWidth="2.5" />
      </svg>
    );
  }
  if (categoria === 'Columnas') {
    return (
      <svg
        viewBox="0 0 80 80"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-24 w-24 text-[#4A4944] dark:text-zinc-300"
        aria-hidden="true"
      >
        <rect x="22" y="8" width="36" height="62" rx="2" />
        <line x1="22" y1="28" x2="58" y2="28" />
        <line x1="22" y1="48" x2="58" y2="48" />
        <rect x="28" y="33" width="24" height="11" rx="1" strokeWidth="1.5" />
        <line x1="25" y1="70" x2="25" y2="74" strokeWidth="2.5" />
        <line x1="55" y1="70" x2="55" y2="74" strokeWidth="2.5" />
      </svg>
    );
  }
  if (categoria === 'Accesorios' || categoria === 'Otros') {
    return (
      <svg
        viewBox="0 0 80 80"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-24 w-24 text-[#4A4944] dark:text-zinc-300"
        aria-hidden="true"
      >
        <rect x="28" y="14" width="24" height="52" rx="2" />
        <line x1="28" y1="28" x2="52" y2="28" strokeOpacity="0.45" />
        <line x1="28" y1="42" x2="52" y2="42" strokeOpacity="0.45" />
        <line x1="28" y1="56" x2="52" y2="56" strokeOpacity="0.45" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 80 80"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-24 w-24 text-[#4A4944] dark:text-zinc-300"
      aria-hidden="true"
    >
      <rect x="14" y="16" width="52" height="46" rx="2" />
      <line x1="14" y1="31" x2="66" y2="31" />
      <line x1="14" y1="46" x2="66" y2="46" />
      <line x1="34" y1="23.5" x2="46" y2="23.5" strokeWidth="2.5" />
      <line x1="34" y1="38.5" x2="46" y2="38.5" strokeWidth="2.5" />
      <line x1="34" y1="54" x2="46" y2="54" strokeWidth="2.5" />
      <line x1="18" y1="62" x2="18" y2="68" strokeWidth="2.5" />
      <line x1="62" y1="62" x2="62" y2="68" strokeWidth="2.5" />
    </svg>
  );
}

export function CostoCatalogSelector({
  modulos,
  lineas,
  selectedLinea,
  onSelectLinea,
  hierarchyNodes,
  familyIconMap,
  familyImageMap: familyImageMapProp,
  selectedRows,
  quantities,
  globalFactorInput,
  onGlobalFactorChange,
  onSetQuantity,
  isLoading,
  loadError,
  actionError,
  onRefresh,
  onGoToCatalogManager,
  onPreviewImage,
  rowKeyOf,
  focusRequest,
}: CostoCatalogSelectorProps) {
  const [selectedNivel1, setSelectedNivel1] = useState<string>('ALL');
  const [activeFamily, setActiveFamily] =
    useState<CatalogMainFamilyId>('puertas');
  const [selectedSubfamily, setSelectedSubfamily] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activeVariantByGroup, setActiveVariantByGroup] = useState<
    Record<string, string>
  >({});
  const [highlightedGroupId, setHighlightedGroupId] = useState<string | null>(
    null
  );
  const [viewMode, setViewMode] = useState<'grid' | 'row'>(() => {
    try {
      const saved = window.localStorage.getItem(
        'olmo_costo_catalog_view_mode_v1'
      );
      return saved === 'row' ? 'row' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const handleChangeViewMode = (mode: 'grid' | 'row') => {
    setViewMode(mode);
    try {
      window.localStorage.setItem('olmo_costo_catalog_view_mode_v1', mode);
    } catch {
      // ignore storage errors
    }
  };
  const highlightTimerRef = useRef<number | null>(null);
  const lastFocusTokenRef = useRef<number | null>(null);
  const autoPickedDefaultLineRef = useRef(false);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Auto-select the first real line once loaded so the top bar opens cleanly like a catalog
  useEffect(() => {
    if (autoPickedDefaultLineRef.current || lineas.length === 0) return;
    if (selectedLinea === 'ALL') {
      onSelectLinea(lineas[0]);
    }
    autoPickedDefaultLineRef.current = true;
  }, [lineas, selectedLinea, onSelectLinea]);

  // Fallback family image map if parent did not pass one
  const effectiveFamilyImageMap = useMemo(
    () => familyImageMapProp ?? buildFamilyImageMap(modulos),
    [familyImageMapProp, modulos]
  );

  // Enrich every module with its hierarchy path, family, subfamily, and effective icon
  const classifiedModules = useMemo(() => {
    return modulos.map((modulo) => {
      const key = rowKeyOf(modulo);
      const path = resolveModuleHierarchyPath(modulo, hierarchyNodes);
      const effectiveIcon = resolveEffectiveModuloIcon(modulo, familyIconMap);
      const { mainFamily, subfamily } = classifyModuloFamilyAndSubfamily(
        modulo,
        path,
        effectiveIcon
      );
      return {
        key,
        modulo,
        nivel1: path.nivel1,
        categoriaBase: path.categoriaBase,
        mainFamily,
        subfamily,
        effectiveIcon,
      };
    });
  }, [modulos, hierarchyNodes, familyIconMap, rowKeyOf]);

  // Scope by selected line
  const lineScopedModules = useMemo(() => {
    if (selectedLinea === 'ALL') return classifiedModules;
    return classifiedModules.filter((e) => e.modulo.linea === selectedLinea);
  }, [classifiedModules, selectedLinea]);

  // Nivel 1 options ordered by hierarchyConfig
  const nivel1Options = useMemo(() => {
    const present = new Set<string>();
    lineScopedModules.forEach((e) => present.add(e.nivel1));
    const ordered: string[] = [];
    getNivel1Options(hierarchyNodes).forEach((node) => {
      if (present.has(node.label)) {
        ordered.push(node.label);
        present.delete(node.label);
      }
    });
    Array.from(present)
      .sort((a, b) => a.localeCompare(b, 'es'))
      .forEach((extra) => ordered.push(extra));
    return ordered;
  }, [lineScopedModules, hierarchyNodes]);

  // Reset selectedNivel1 if it no longer exists in the selected line
  useEffect(() => {
    if (selectedNivel1 !== 'ALL' && !nivel1Options.includes(selectedNivel1)) {
      setSelectedNivel1('ALL');
    }
  }, [nivel1Options, selectedNivel1]);

  // Default to the first Nivel 1 ("Mod. bajos 780 mm") when switching to a line that has it
  const prevLineRef = useRef<string>(selectedLinea);
  useEffect(() => {
    if (prevLineRef.current !== selectedLinea) {
      prevLineRef.current = selectedLinea;
      if (nivel1Options.length > 0 && selectedNivel1 === 'ALL') {
        const bajosOpt = nivel1Options.find((l) =>
          l.toLowerCase().includes('bajo')
        );
        if (bajosOpt) setSelectedNivel1(bajosOpt);
      }
      setSelectedSubfamily('ALL');
    }
  }, [selectedLinea, nivel1Options, selectedNivel1]);

  // Scope by selected Nivel 1 group
  const groupScopedModules = useMemo(() => {
    if (selectedNivel1 === 'ALL') return lineScopedModules;
    return lineScopedModules.filter((e) => e.nivel1 === selectedNivel1);
  }, [lineScopedModules, selectedNivel1]);

  // Selected module count per main family (shown ONLY when > 0)
  const selectedCountByFamily = useMemo(() => {
    const counts: Record<CatalogMainFamilyId, number> = {
      puertas: 0,
      extraibles: 0,
      angulares: 0,
      fregadero: 0,
      adicionales: 0,
    };
    groupScopedModules.forEach((e) => {
      const qty = selectedRows[e.key] ? Number(quantities[e.key] ?? 0) : 0;
      if (qty > 0) {
        counts[e.mainFamily] += qty;
      }
    });
    return counts;
  }, [groupScopedModules, selectedRows, quantities]);

  // Total available count per family in current line + group (used only to pick a non-empty family on switch)
  const availableCountByFamily = useMemo(() => {
    const counts: Record<CatalogMainFamilyId, number> = {
      puertas: 0,
      extraibles: 0,
      angulares: 0,
      fregadero: 0,
      adicionales: 0,
    };
    groupScopedModules.forEach((e) => {
      counts[e.mainFamily] += 1;
    });
    return counts;
  }, [groupScopedModules]);

  // Modules matching search query (when searching, show results across all families & subfamilies of the active line+group)
  const trimmedSearch = searchTerm.trim().toLowerCase();
  const familyScopedModules = useMemo(() => {
    if (trimmedSearch) {
      return groupScopedModules.filter((e) => {
        const hay = [
          e.modulo.codigo,
          e.modulo.descripcion,
          e.modulo.familiaNombre,
          e.modulo.dimensiones,
          e.subfamily,
          e.nivel1,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(trimmedSearch);
      });
    }
    return groupScopedModules.filter((e) => e.mainFamily === activeFamily);
  }, [groupScopedModules, trimmedSearch, activeFamily]);

  // Subfamily pill options derived dynamically from the active family
  const subfamilyOptions = useMemo(() => {
    const counts = new Map<string, number>();
    familyScopedModules.forEach((e) => {
      counts.set(e.subfamily, (counts.get(e.subfamily) ?? 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true }));
  }, [familyScopedModules]);

  // Keep subfamily valid when switching family/group
  useEffect(() => {
    if (
      selectedSubfamily !== 'ALL' &&
      !subfamilyOptions.some((o) => o.label === selectedSubfamily)
    ) {
      setSelectedSubfamily('ALL');
    }
  }, [subfamilyOptions, selectedSubfamily]);

  // Model groups after subfamily filter
  const modelGroups: CatalogModelGroup[] = useMemo(() => {
    const filtered =
      selectedSubfamily === 'ALL'
        ? familyScopedModules
        : familyScopedModules.filter((e) => e.subfamily === selectedSubfamily);
    return buildCatalogModelGroups({
      items: filtered,
      familyImageMap: effectiveFamilyImageMap,
    });
  }, [familyScopedModules, selectedSubfamily, effectiveFamilyImageMap]);

  // All model groups index so jump-from-summary can locate any card immediately
  const allModelGroupsByKey = useMemo(() => {
    const groups = buildCatalogModelGroups({
      items: classifiedModules,
      familyImageMap: effectiveFamilyImageMap,
    });
    const map = new Map<string, CatalogModelGroup>();
    groups.forEach((g) => {
      g.variants.forEach((v) => {
        map.set(v.key, g);
      });
    });
    return map;
  }, [classifiedModules, effectiveFamilyImageMap]);

  // Jump/focus request from right Resumen de cotización panel
  useEffect(() => {
    if (!focusRequest || focusRequest.token === lastFocusTokenRef.current) {
      return;
    }
    lastFocusTokenRef.current = focusRequest.token;
    const targetGroup = allModelGroupsByKey.get(focusRequest.key);
    const targetEntry = classifiedModules.find(
      (e) => e.key === focusRequest.key
    );
    if (!targetGroup || !targetEntry) return;

    if (
      selectedLinea !== 'ALL' &&
      targetEntry.modulo.linea &&
      targetEntry.modulo.linea !== selectedLinea
    ) {
      onSelectLinea(targetEntry.modulo.linea);
    }
    if (selectedNivel1 !== 'ALL' && selectedNivel1 !== targetEntry.nivel1) {
      setSelectedNivel1(targetEntry.nivel1);
    }
    setSearchTerm('');
    setActiveFamily(targetEntry.mainFamily);
    setSelectedSubfamily('ALL');
    setActiveVariantByGroup((prev) => ({
      ...prev,
      [targetGroup.groupId]: focusRequest.key,
    }));
    setHighlightedGroupId(targetGroup.groupId);

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    window.setTimeout(() => {
      const domId = `olmo-card-${targetGroup.groupId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
      document
        .getElementById(domId)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedGroupId((curr) =>
        curr === targetGroup.groupId ? null : curr
      );
    }, 2200);
  }, [
    focusRequest,
    allModelGroupsByKey,
    classifiedModules,
    selectedLinea,
    selectedNivel1,
    onSelectLinea,
  ]);

  const activeFamilyLabel =
    CATALOG_MAIN_FAMILIES.find((f) => f.id === activeFamily)?.label ??
    'Módulos';

  return (
    <section
      aria-label="Selección de módulos"
      className="font-catalog rounded-xl border border-[#E6E3DC] bg-white dark:border-zinc-800 dark:bg-zinc-950"
    >
      {/* Top Bar: Line, Group/Nivel1, Search + subtle actions */}
      <div className="flex flex-col gap-3 border-b border-[#E6E3DC] px-4 py-3.5 sm:px-5 dark:border-zinc-800">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 min-w-[160px] flex-1 sm:flex-none">
            <label
              htmlFor="catalog-line-select"
              className="sr-only"
            >
              Línea o proyecto
            </label>
            <select
              id="catalog-line-select"
              value={selectedLinea}
              onChange={(e) => onSelectLinea(e.target.value)}
              className="w-full sm:w-44 rounded-lg border border-[#DCD8CF] bg-[#F7F6F3] px-3 py-2 text-[13px] font-medium text-[#1A1A18] focus:border-[#3F4D36] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-[#9AB089]"
            >
              <option value="ALL">Todas las líneas</option>
              {lineas.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 min-w-[175px] flex-1 sm:flex-none">
            <label
              htmlFor="catalog-nivel1-select"
              className="sr-only"
            >
              Grupo o línea de altura
            </label>
            <select
              id="catalog-nivel1-select"
              value={selectedNivel1}
              onChange={(e) => {
                setSelectedNivel1(e.target.value);
                setSelectedSubfamily('ALL');
              }}
              className="w-full sm:w-52 rounded-lg border border-[#DCD8CF] bg-[#F7F6F3] px-3 py-2 text-[13px] font-medium text-[#1A1A18] focus:border-[#3F4D36] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-[#9AB089]"
            >
              <option value="ALL">Todos los grupos</option>
              {nivel1Options.map((n1) => (
                <option key={n1} value={n1}>
                  {formatNivel1Label(n1)}
                </option>
              ))}
            </select>
          </div>

          <div className="relative min-w-[200px] flex-1 max-w-xs xl:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6860] dark:text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por código, nombre o ancho..."
              className="w-full rounded-lg border border-[#DCD8CF] bg-[#F7F6F3] py-2 pl-9 pr-8 text-[13px] text-[#1A1A18] placeholder:text-[#7F7C73] focus:border-[#3F4D36] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-[#9AB089]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B6860] hover:text-[#1A1A18] dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Subtle operational controls */}
          <div className="flex items-center gap-2 ml-auto">
            <div
              role="group"
              aria-label="Modo de vista del catálogo"
              className="inline-flex items-center rounded-lg border border-[#DCD8CF] bg-[#F7F6F3] p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
            >
              <button
                type="button"
                onClick={() => handleChangeViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                title="Vista en cuadrícula"
                aria-label="Vista en cuadrícula"
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-white text-[#3F4D36] shadow-2xs dark:bg-zinc-800 dark:text-[#9AB089]'
                    : 'text-[#6B6860] hover:text-[#1A1A18] dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="hidden 2xl:inline">Cuadrícula</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('row')}
                aria-pressed={viewMode === 'row'}
                title="Vista en fila"
                aria-label="Vista en fila"
                className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium transition-colors cursor-pointer ${
                  viewMode === 'row'
                    ? 'bg-white text-[#3F4D36] shadow-2xs dark:bg-zinc-800 dark:text-[#9AB089]'
                    : 'text-[#6B6860] hover:text-[#1A1A18] dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span className="hidden 2xl:inline">Fila</span>
              </button>
            </div>
            <label
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8CF] bg-[#F7F6F3] px-2.5 py-1.5 text-[12px] text-[#6B6860] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              title="Factor de descuento global (Total Neto ÷ Factor)"
            >
              <span className="font-medium whitespace-nowrap">Factor ÷</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                aria-label="Factor de descuento global (división)"
                value={globalFactorInput}
                onChange={(e) => onGlobalFactorChange(e.target.value)}
                className="caudal-kpi-num w-14 rounded border border-[#E6E3DC] bg-white px-1.5 py-0.5 text-right text-[13px] font-semibold tabular-nums text-[#1A1A18] focus:border-[#3F4D36] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </label>

            <button
              type="button"
              disabled={isLoading}
              onClick={onRefresh}
              title="Actualizar catálogo"
              aria-label="Actualizar catálogo"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#DCD8CF] bg-white text-[#4A4944] hover:border-[#8E9B84] hover:text-[#3F4D36] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-[#9AB089] cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
            </button>

            {onGoToCatalogManager && (
              <button
                type="button"
                onClick={onGoToCatalogManager}
                title="Gestionar catálogo en Base de Datos"
                aria-label="Gestionar catálogo en Base de Datos"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DCD8CF] bg-white px-2.5 text-[12px] font-medium text-[#4A4944] hover:border-[#8E9B84] hover:text-[#3F4D36] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-[#9AB089] cursor-pointer"
              >
                <Database className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Catálogo</span>
              </button>
            )}
          </div>
        </div>

        {(loadError || actionError) && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[13px] text-red-800 dark:border-red-900/80 dark:bg-red-950/40 dark:text-red-200"
          >
            {actionError || loadError}
          </div>
        )}
      </div>

      {/* Body: Narrow Family Sidebar + Subfamily Pills + Model Card Grid */}
      <div className="flex flex-col md:flex-row">
        {/* Narrow left menu: 5 main families */}
        <nav
          aria-label="Familias principales"
          className="flex md:flex-col gap-1 overflow-x-auto border-b md:border-b-0 md:border-r border-[#E6E3DC] bg-[#F7F6F3]/60 p-2.5 md:w-[178px] xl:w-[196px] shrink-0 dark:border-zinc-800 dark:bg-zinc-900/50"
        >
          {CATALOG_MAIN_FAMILIES.map((family) => {
            const isActive = !trimmedSearch && activeFamily === family.id;
            const selectedCount = selectedCountByFamily[family.id];
            const isEmpty = availableCountByFamily[family.id] === 0;
            return (
              <button
                key={family.id}
                type="button"
                aria-current={isActive ? 'true' : undefined}
                onClick={() => {
                  setSearchTerm('');
                  setActiveFamily(family.id);
                  setSelectedSubfamily('ALL');
                }}
                className={`group flex items-center justify-between gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-left text-[13px] transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#3F4D36] font-semibold text-white dark:bg-[#9AB089] dark:text-[#182014]'
                    : isEmpty
                      ? 'text-[#9A968D] hover:bg-[#ECE9E1] hover:text-[#1A1A18] dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200'
                      : 'font-medium text-[#3C3B37] hover:bg-[#ECE9E1] hover:text-[#1A1A18] dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white'
                }`}
              >
                <span className="truncate">{family.label}</span>
                {selectedCount > 0 && (
                  <span
                    className={`caudal-kpi-num inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${
                      isActive
                        ? 'bg-white text-[#3F4D36] dark:bg-[#182014] dark:text-[#9AB089]'
                        : 'bg-[#3F4D36] text-white dark:bg-[#9AB089] dark:text-[#182014]'
                    }`}
                  >
                    {selectedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Main catalog stage */}
        <div className="min-w-0 flex-1 p-4 sm:p-5">
          {/* Subfamily filter pills */}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {trimmedSearch ? (
              <p className="text-[13px] text-[#6B6860] dark:text-zinc-400">
                Resultados para{' '}
                <strong className="font-semibold text-[#1A1A18] dark:text-zinc-100">
                  “{searchTerm.trim()}”
                </strong>{' '}
                (<span className="tabular-nums">{modelGroups.length}</span>{' '}
                {modelGroups.length === 1 ? 'modelo' : 'modelos'})
              </p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setSelectedSubfamily('ALL')}
                  className={`rounded-full border px-3.5 py-1 text-[12.5px] font-medium transition-colors cursor-pointer ${
                    selectedSubfamily === 'ALL'
                      ? 'border-[#3F4D36] bg-[#3F4D36] text-white dark:border-[#9AB089] dark:bg-[#9AB089] dark:text-[#182014]'
                      : 'border-[#DCD8CF] bg-white text-[#4A4944] hover:border-[#8E9B84] hover:text-[#1A1A18] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-[#9AB089]'
                  }`}
                >
                  Todas
                </button>
                {subfamilyOptions.map((opt) => {
                  const active = selectedSubfamily === opt.label;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setSelectedSubfamily(opt.label)}
                      className={`rounded-full border px-3.5 py-1 text-[12.5px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-[#3F4D36] bg-[#3F4D36] text-white dark:border-[#9AB089] dark:bg-[#9AB089] dark:text-[#182014]'
                          : 'border-[#DCD8CF] bg-white text-[#4A4944] hover:border-[#8E9B84] hover:text-[#1A1A18] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-[#9AB089]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </>
            )}
          </div>

          {/* Cards grid */}
          {isLoading && modulos.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-[13px] text-[#6B6860] dark:text-zinc-400">
              <Loader2 className="h-5 w-5 animate-spin text-[#3F4D36] dark:text-[#9AB089]" />
              <span>Cargando catálogo...</span>
            </div>
          ) : modelGroups.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#DCD8CF] bg-[#F7F6F3]/50 px-6 py-16 text-center dark:border-zinc-800 dark:bg-zinc-900/40">
              <p className="text-[14px] font-medium text-[#1A1A18] dark:text-zinc-100">
                No hay módulos en{' '}
                {trimmedSearch ? `“${searchTerm.trim()}”` : activeFamilyLabel}
              </p>
              <p className="text-[13px] text-[#6B6860] dark:text-zinc-400">
                Cambia la familia, el grupo superior o limpia el filtro de
                búsqueda.
              </p>
              {(trimmedSearch ||
                selectedSubfamily !== 'ALL' ||
                selectedNivel1 !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setSelectedSubfamily('ALL');
                    setSelectedNivel1('ALL');
                  }}
                  className="mt-2 rounded-lg border border-[#3F4D36] px-3.5 py-1.5 text-[12.5px] font-medium text-[#3F4D36] hover:bg-[#F2F4EF] dark:border-[#9AB089] dark:text-[#9AB089] dark:hover:bg-[#232B1E] cursor-pointer"
                >
                  Mostrar todo en esta línea
                </button>
              )}
            </div>
          ) : (
            <div
              className={
                viewMode === 'row'
                  ? 'flex flex-col gap-3'
                  : 'grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3'
              }
            >
              {modelGroups.map((group) => {
                const rememberedKey = activeVariantByGroup[group.groupId];
                const activeVariant =
                  group.variants.find((v) => v.key === rememberedKey) ??
                  group.variants[0];
                if (!activeVariant) return null;

                const currentQty = selectedRows[activeVariant.key]
                  ? Number(quantities[activeVariant.key] ?? 0)
                  : 0;
                const groupHasSelection = group.variants.some(
                  (v) =>
                    Boolean(selectedRows[v.key]) &&
                    Number(quantities[v.key] ?? 0) > 0
                );
                const isHighlighted = highlightedGroupId === group.groupId;
                const cardDomId = `olmo-card-${group.groupId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
                const preferVariantOwn = Boolean(
                  activeVariant.modulo.usarImagenPropia
                );
                const displayImgUrl = preferVariantOwn
                  ? activeVariant.imageUrl || group.imageUrl || ''
                  : group.imageUrl || activeVariant.imageUrl || '';

                const isRow = viewMode === 'row';

                return (
                  <article
                    key={group.groupId}
                    id={cardDomId}
                    className={`flex overflow-hidden rounded-xl border bg-white transition-all dark:bg-zinc-900 ${
                      isRow ? 'flex-col sm:flex-row sm:items-stretch' : 'flex-col'
                    } ${
                      isHighlighted
                        ? 'border-[#3F4D36] ring-2 ring-[#3F4D36]/30 dark:border-[#9AB089] dark:ring-[#9AB089]/30'
                        : currentQty > 0 || groupHasSelection
                          ? 'border-[#3F4D36]/75 bg-[#F2F4EF]/35 dark:border-[#9AB089]/70 dark:bg-[#20271C]'
                          : 'border-[#E6E3DC] hover:border-[#C7C2B6] dark:border-zinc-800 dark:hover:border-zinc-700'
                    }`}
                  >
                    {/* Technical drawing / image stage (maximized, no excess empty margin) */}
                    <div
                      className={`relative flex items-center justify-center bg-[#FAFAFA] dark:bg-zinc-950/60 ${
                        isRow
                          ? 'h-44 w-full shrink-0 border-b border-[#ECE9E1] p-2 sm:h-auto sm:min-h-[10rem] sm:w-52 sm:border-b-0 sm:border-r md:w-64 dark:border-zinc-800'
                          : 'aspect-[4/3] w-full p-1.5 sm:p-2'
                      }`}
                    >
                      {displayImgUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewImage({
                              url: displayImgUrl,
                              codigo: activeVariant.modulo.codigo,
                              descripcion: activeVariant.modulo.descripcion,
                              dimensiones: activeVariant.modulo.dimensiones,
                            })
                          }
                          className="group relative flex h-full w-full items-center justify-center cursor-zoom-in"
                          aria-label={`Ampliar dibujo técnico de ${group.displayName}`}
                        >
                          <ResilientImage
                            src={displayImgUrl}
                            alt={group.displayName}
                            className="h-full w-full object-contain transition-transform duration-200 group-hover:scale-[1.03]"
                            fallback={
                              <TechnicalFallbackDrawing
                                categoria={group.categoriaBase}
                                effectiveIcon={
                                  activeVariant.effectiveIcon ??
                                  group.effectiveIcon
                                }
                                dimensiones={activeVariant.modulo.dimensiones}
                              />
                            }
                          />
                          <span className="pointer-events-none absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-md bg-white/90 text-[#4A4944] opacity-0 transition-opacity group-hover:opacity-100 dark:bg-zinc-900/90 dark:text-zinc-200">
                            <ZoomIn className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      ) : (
                        <TechnicalFallbackDrawing
                          categoria={group.categoriaBase}
                          effectiveIcon={
                            activeVariant.effectiveIcon ?? group.effectiveIcon
                          }
                          dimensiones={activeVariant.modulo.dimensiones}
                        />
                      )}
                    </div>

                    {/* Card body */}
                    <div
                      className={`flex flex-1 flex-col ${
                        isRow ? 'justify-between gap-3 p-4' : 'gap-2.5 px-3.5 pb-3.5 pt-2.5'
                      }`}
                    >
                      <div className="space-y-1">
                        <h3 className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-[#1A1A18] dark:text-zinc-100">
                          {group.displayName}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-[#6B6860] dark:text-zinc-400">
                          <span className="font-medium text-[#55524B] dark:text-zinc-300 tabular-nums">
                            {activeVariant.modulo.codigo}
                          </span>
                          <span className="tabular-nums">
                            {activeVariant.dimensionsLabel}
                          </span>
                        </div>
                      </div>

                      {/* Width selector buttons */}
                      {group.variants.length > 0 && (
                        <div
                          className="flex flex-wrap items-center gap-1.5"
                          role="group"
                          aria-label={`Anchos disponibles para ${group.displayName}`}
                        >
                          {group.variants.map((variant) => {
                            const isVariantActive =
                              variant.key === activeVariant.key;
                            const variantQty = selectedRows[variant.key]
                              ? Number(quantities[variant.key] ?? 0)
                              : 0;
                            return (
                              <button
                                key={variant.key}
                                type="button"
                                aria-pressed={isVariantActive}
                                onClick={() =>
                                  setActiveVariantByGroup((prev) => ({
                                    ...prev,
                                    [group.groupId]: variant.key,
                                  }))
                                }
                                className={`relative inline-flex min-w-[44px] items-center justify-center rounded-md border px-2 py-1 text-[12.5px] font-medium tabular-nums transition-colors cursor-pointer ${
                                  isVariantActive
                                    ? 'border-[#3F4D36] bg-[#3F4D36] text-white dark:border-[#9AB089] dark:bg-[#9AB089] dark:text-[#182014]'
                                    : variantQty > 0
                                      ? 'border-[#8E9B84] bg-[#F2F4EF] text-[#3F4D36] dark:border-[#9AB089]/70 dark:bg-[#232B1E] dark:text-[#C8D8BB]'
                                      : 'border-[#DCD8CF] bg-white text-[#4A4944] hover:border-[#8E9B84] hover:text-[#1A1A18] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:border-zinc-500'
                                }`}
                              >
                                <span>{variant.widthLabel}</span>
                                {variantQty > 0 && !isVariantActive && (
                                  <span
                                    className="ml-1 h-1.5 w-1.5 rounded-full bg-[#3F4D36] dark:bg-[#9AB089]"
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Footer: Net price + quantity stepper (no checkboxes) */}
                      <div className="mt-auto flex items-center justify-between gap-2 border-t border-[#ECE9E1] pt-3 dark:border-zinc-800">
                        <div className="min-w-0">
                          <div className="caudal-kpi-num text-[15px] font-semibold tabular-nums text-[#1A1A18] dark:text-zinc-100">
                            {formatEur(activeVariant.modulo.importeNeto)}{' '}
                            <span className="text-[12px] font-normal text-[#6B6860] dark:text-zinc-400">
                              EUR
                            </span>
                          </div>
                          <div className="text-[11px] text-[#7F7C73] dark:text-zinc-500">
                            Neto unitario
                          </div>
                        </div>

                        <div
                          className={`inline-flex items-center rounded-lg border ${
                            currentQty > 0
                              ? 'border-[#3F4D36] bg-[#3F4D36] text-white dark:border-[#9AB089] dark:bg-[#9AB089] dark:text-[#182014]'
                              : 'border-[#DCD8CF] bg-white text-[#1A1A18] dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={currentQty <= 0}
                            onClick={() =>
                              onSetQuantity(
                                activeVariant.key,
                                Math.max(0, currentQty - 1)
                              )
                            }
                            aria-label={`Reducir cantidad de ${activeVariant.modulo.codigo}`}
                            className="flex h-8 w-8 items-center justify-center rounded-l-lg hover:bg-black/10 disabled:opacity-35 dark:hover:bg-white/10 cursor-pointer disabled:cursor-default"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            value={currentQty}
                            aria-label={`Cantidad de ${activeVariant.modulo.codigo}`}
                            onChange={(e) => {
                              const parsed = parseInt(e.target.value, 10);
                              onSetQuantity(
                                activeVariant.key,
                                Number.isFinite(parsed) && parsed > 0
                                  ? parsed
                                  : 0
                              );
                            }}
                            className={`caudal-kpi-num h-8 w-9 bg-transparent text-center text-[13px] font-semibold tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
                              currentQty > 0
                                ? 'text-white dark:text-[#182014]'
                                : 'text-[#1A1A18] dark:text-zinc-100'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onSetQuantity(activeVariant.key, currentQty + 1)
                            }
                            aria-label={`Aumentar cantidad de ${activeVariant.modulo.codigo}`}
                            className="flex h-8 w-8 items-center justify-center rounded-r-lg hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
