import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Loader2,
  MoreHorizontal,
  Search,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { COSTO_MODULACION_SHEET_URL } from '../data/defaults';
import {
  CategoriaModulo,
  CostoModuloRecord,
  HierarchyNode,
  ModuloIconId,
} from '../types/proforma';
import {
  compareModulesByWidthAsc,
  extractAnchoMmValue,
} from '../utils/costoModulacionCloudSync';
import {
  CATALOG_MAIN_FAMILIES,
  CatalogMainFamilyId,
  classifyModuloFamilyAndSubfamily,
  formatCatalogDimensions,
  resolveEffectiveModuloImageUrl,
} from '../utils/modulacionCatalogClassifier';
import { resolveModuleHierarchyPath } from '../utils/modulacionHierarchy';
import { FamilyGroupActionTarget } from './CostoFamilyGroupModals';
import {
  ModuloIconSvg,
  parseQuickWidthHeightMm,
  resolveEffectiveModuloIcon,
} from './ModuloIcon';
import { ResilientImage } from './ResilientImage';

export interface CostoModulacionCatalogViewProps {
  modulos: CostoModuloRecord[];
  lineas: string[];
  selectedLinea: string;
  onSelectLinea: (linea: string) => void;
  hierarchyNodes: HierarchyNode[];
  familyIconMap: Map<string, ModuloIconId>;
  familyImageMap: Map<string, string>;
  isLoading: boolean;
  isParsingFile: boolean;
  loadError: string | null;
  actionError: string | null;
  onRefresh: () => void;
  onImportLocalFile: (file: File) => void;
  onOpenDriveBrowser: () => void;
  onCreateManual: () => void;
  onOpenHierarchyEditor: () => void;
  onEditModulo: (modulo: CostoModuloRecord) => void;
  onMoveModulo: (modulo: CostoModuloRecord) => void;
  onDeleteModulo: (modulo: CostoModuloRecord) => void;
  onEditFamilyGroup: (target: FamilyGroupActionTarget) => void;
  onDeleteFamilyGroup: (target: FamilyGroupActionTarget) => void;
  onBulkMove: (modulos: CostoModuloRecord[]) => void;
  onBulkDelete: (modulos: CostoModuloRecord[]) => void;
  onPreviewImage: (preview: {
    url: string;
    codigo: string;
    descripcion: string;
    dimensiones?: string;
  }) => void;
  rowKeyOf: (modulo: CostoModuloRecord) => string;
}

interface ParsedDimensions {
  ancho: number;
  alto: number;
  fondo: number;
}

function parseModuloDimensions(modulo: CostoModuloRecord): ParsedDimensions {
  const raw = (modulo.dimensiones ?? '').trim();
  const nums = raw.match(/\d+(?:[.,]\d+)?/g);
  if (nums && nums.length >= 3) {
    const parseN = (s: string) => Math.round(parseFloat(s.replace(',', '.')));
    return { ancho: parseN(nums[0]), alto: parseN(nums[1]), fondo: parseN(nums[2]) };
  }
  const anchoFallback = extractAnchoMmValue(
    modulo.dimensiones,
    modulo.codigo,
    modulo.descripcion
  );
  if (nums && nums.length === 2) {
    const parseN = (s: string) => Math.round(parseFloat(s.replace(',', '.')));
    return { ancho: parseN(nums[0]), alto: parseN(nums[1]), fondo: 0 };
  }
  return { ancho: anchoFallback, alto: 0, fondo: 0 };
}

function fmtNum(val: number, decimals = 2): string {
  return val.toLocaleString('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtDateShort(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    const clean = raw.trim();
    return clean.slice(0, 10) || '—';
  }
  return d.toLocaleDateString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

function CatalogFallbackThumb({
  effectiveIcon,
  dimensiones,
  categoria,
  sizeClass = 'h-7 w-7',
}: {
  effectiveIcon?: ModuloIconId;
  dimensiones?: string;
  categoria: CategoriaModulo;
  sizeClass?: string;
}) {
  if (effectiveIcon) {
    const parsed = parseQuickWidthHeightMm(dimensiones);
    return (
      <ModuloIconSvg
        id={effectiveIcon}
        widthMm={parsed.widthMm}
        heightMm={parsed.heightMm}
        className={`${sizeClass} text-[#3F4D36] dark:text-[#9AB089]`}
      />
    );
  }
  return (
    <span className="text-[10px] font-medium text-[#7F7C73] dark:text-zinc-500">
      {categoria === 'Aéreos'
        ? 'Aéreo'
        : categoria === 'Columnas'
          ? 'Col.'
          : categoria === 'Accesorios'
            ? 'Acc.'
            : 'Mod.'}
    </span>
  );
}

interface EnrichedCatalogItem {
  key: string;
  modulo: CostoModuloRecord;
  categoriaBase: CategoriaModulo;
  nivel1: string;
  mainFamily: CatalogMainFamilyId;
  mainFamilyLabel: string;
  subfamily: string;
  effectiveIcon?: ModuloIconId;
  effectiveImageUrl?: string;
  dims: ParsedDimensions;
}

export function CostoModulacionCatalogView({
  modulos,
  lineas,
  selectedLinea,
  onSelectLinea,
  hierarchyNodes,
  familyIconMap,
  familyImageMap,
  isLoading,
  isParsingFile,
  loadError,
  actionError,
  onRefresh,
  onImportLocalFile,
  onOpenDriveBrowser,
  onCreateManual,
  onOpenHierarchyEditor,
  onEditModulo,
  onMoveModulo,
  onDeleteModulo,
  onEditFamilyGroup,
  onDeleteFamilyGroup,
  onBulkMove,
  onBulkDelete,
  onPreviewImage,
  rowKeyOf,
}: CostoModulacionCatalogViewProps) {
  const [selectedFamily, setSelectedFamily] = useState<
    CatalogMainFamilyId | 'ALL'
  >('ALL');
  const [selectedSubfamily, setSelectedSubfamily] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [widthFilter, setWidthFilter] = useState<string>('ALL');
  const [expandedLineNav, setExpandedLineNav] = useState<Record<string, boolean>>({});
  const [expandedFamNav, setExpandedFamNav] = useState<Record<string, boolean>>({});
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [drawerItemKey, setDrawerItemKey] = useState<string | null>(null);
  const [showImportMenu, setShowImportMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  // Close dropdowns on outside click / Escape
  useEffect(() => {
    if (!showImportMenu && !showMoreMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        importMenuRef.current &&
        !importMenuRef.current.contains(e.target as Node)
      ) {
        setShowImportMenu(false);
      }
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setShowMoreMenu(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowImportMenu(false);
        setShowMoreMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showImportMenu, showMoreMenu]);

  // Enrich every catalog record once
  const enrichedItems = useMemo<EnrichedCatalogItem[]>(() => {
    return modulos.map((modulo) => {
      const key = rowKeyOf(modulo);
      const path = resolveModuleHierarchyPath(modulo, hierarchyNodes);
      const effectiveIcon = resolveEffectiveModuloIcon(modulo, familyIconMap);
      const classified = classifyModuloFamilyAndSubfamily(
        modulo,
        path,
        effectiveIcon
      );
      const mainFamilyLabel =
        CATALOG_MAIN_FAMILIES.find((f) => f.id === classified.mainFamily)
          ?.label ?? 'Módulos';
      const effectiveImageUrl = resolveEffectiveModuloImageUrl(
        modulo,
        familyImageMap,
        classified.mainFamily
      );
      return {
        key,
        modulo,
        categoriaBase: path.categoriaBase,
        nivel1: path.nivel1,
        mainFamily: classified.mainFamily,
        mainFamilyLabel,
        subfamily: classified.subfamily,
        effectiveIcon,
        effectiveImageUrl,
        dims: parseModuloDimensions(modulo),
      };
    });
  }, [modulos, hierarchyNodes, familyIconMap, familyImageMap, rowKeyOf]);

  // Build left navigation tree: Línea -> Familia -> Subfamilia (strictly for navigation)
  const navTree = useMemo(() => {
    const byLinea = new Map<
      string,
      {
        linea: string;
        count: number;
        families: Map<
          CatalogMainFamilyId,
          {
            id: CatalogMainFamilyId;
            label: string;
            count: number;
            subfamilies: Map<string, number>;
          }
        >;
      }
    >();

    lineas.forEach((l) => {
      byLinea.set(l, { linea: l, count: 0, families: new Map() });
    });

    enrichedItems.forEach((item) => {
      const l = item.modulo.linea || 'SIN_LINEA';
      let lineNode = byLinea.get(l);
      if (!lineNode) {
        lineNode = { linea: l, count: 0, families: new Map() };
        byLinea.set(l, lineNode);
      }
      lineNode.count += 1;

      let famNode = lineNode.families.get(item.mainFamily);
      if (!famNode) {
        famNode = {
          id: item.mainFamily,
          label: item.mainFamilyLabel,
          count: 0,
          subfamilies: new Map(),
        };
        lineNode.families.set(item.mainFamily, famNode);
      }
      famNode.count += 1;
      famNode.subfamilies.set(
        item.subfamily,
        (famNode.subfamilies.get(item.subfamily) ?? 0) + 1
      );
    });

    return Array.from(byLinea.values()).map((lineNode) => ({
      linea: lineNode.linea,
      count: lineNode.count,
      families: CATALOG_MAIN_FAMILIES.map((meta) => lineNode.families.get(meta.id))
        .filter((f): f is NonNullable<typeof f> => Boolean(f))
        .map((f) => ({
          id: f.id,
          label: f.label,
          count: f.count,
          subfamilies: Array.from(f.subfamilies.entries())
            .map(([label, count]) => ({ label, count }))
            .sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true })),
        })),
    }));
  }, [enrichedItems, lineas]);

  // Scope items by line -> family -> subfamily (before width & search)
  const navScopedItems = useMemo(() => {
    return enrichedItems.filter((item) => {
      if (selectedLinea !== 'ALL' && item.modulo.linea !== selectedLinea) {
        return false;
      }
      if (selectedFamily !== 'ALL' && item.mainFamily !== selectedFamily) {
        return false;
      }
      if (selectedSubfamily !== 'ALL' && item.subfamily !== selectedSubfamily) {
        return false;
      }
      return true;
    });
  }, [enrichedItems, selectedLinea, selectedFamily, selectedSubfamily]);

  // Dynamic sorted width options from current scope
  const availableWidths = useMemo(() => {
    const set = new Set<number>();
    navScopedItems.forEach((i) => {
      if (i.dims.ancho > 0) set.add(i.dims.ancho);
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [navScopedItems]);

  useEffect(() => {
    if (
      widthFilter !== 'ALL' &&
      !availableWidths.some((w) => String(w) === widthFilter)
    ) {
      setWidthFilter('ALL');
    }
  }, [availableWidths, widthFilter]);

  // Final visible rows (sorted ascending by width)
  const visibleItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return navScopedItems
      .filter((item) => {
        if (widthFilter !== 'ALL' && String(item.dims.ancho) !== widthFilter) {
          return false;
        }
        if (q) {
          const hay = [
            item.modulo.codigo,
            item.modulo.descripcion,
            item.modulo.dimensiones,
            item.modulo.linea,
            item.modulo.familiaNombre,
            item.subfamily,
            ...(item.modulo.componentes ?? []).map(
              (c) => `${c.codigo} ${c.descripcion}`
            ),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice()
      .sort((a, b) => compareModulesByWidthAsc(a.modulo, b.modulo));
  }, [navScopedItems, widthFilter, searchTerm]);

  // Keep drawer item in sync
  const drawerItem = useMemo(
    () =>
      drawerItemKey
        ? enrichedItems.find((i) => i.key === drawerItemKey) ?? null
        : null,
    [drawerItemKey, enrichedItems]
  );

  // Clean selection when visible items disappear
  const selectedItems = useMemo(
    () => visibleItems.filter((i) => selectedKeys[i.key]),
    [visibleItems, selectedKeys]
  );
  const allVisibleSelected =
    visibleItems.length > 0 && selectedItems.length === visibleItems.length;
  const someVisibleSelected =
    selectedItems.length > 0 && selectedItems.length < visibleItems.length;

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedKeys((prev) => {
        const next = { ...prev };
        visibleItems.forEach((i) => {
          delete next[i.key];
        });
        return next;
      });
    } else {
      setSelectedKeys((prev) => {
        const next = { ...prev };
        visibleItems.forEach((i) => {
          next[i.key] = true;
        });
        return next;
      });
    }
  };

  const toggleSelectRow = (key: string) => {
    setSelectedKeys((prev) => {
      const next = { ...prev };
      if (next[key]) delete next[key];
      else next[key] = true;
      return next;
    });
  };

  // Detect active family group (for "Editar familia" / "Eliminar familia" in "Más")
  const activeFamilyGroupTarget = useMemo<FamilyGroupActionTarget | null>(() => {
    const uniqueFamIds = new Map<string, EnrichedCatalogItem[]>();
    const source = selectedItems.length > 0 ? selectedItems : visibleItems;
    source.forEach((item) => {
      const fid = item.modulo.familiaId?.trim();
      if (!fid) return;
      const arr = uniqueFamIds.get(fid) ?? [];
      arr.push(item);
      uniqueFamIds.set(fid, arr);
    });
    if (uniqueFamIds.size !== 1) return null;
    const [familiaId, groupItems] = Array.from(uniqueFamIds.entries())[0];
    const first = groupItems[0];
    const allInFamily = modulos.filter(
      (m) =>
        m.familiaId === familiaId &&
        (selectedLinea === 'ALL' || m.linea === selectedLinea)
    );
    return {
      familiaId,
      familiaNombre: first.modulo.familiaNombre?.trim() || familiaId,
      familiaImagenUrl:
        familyImageMap.get(familiaId) ||
        first.modulo.familiaImagenUrl ||
        undefined,
      familiaIcono: familyIconMap.get(familiaId) ?? first.modulo.familiaIcono,
      linea: first.modulo.linea,
      items: allInFamily,
    };
  }, [selectedItems, visibleItems, modulos, selectedLinea, familyImageMap, familyIconMap]);

  // Breadcrumb segments
  const breadcrumbs = useMemo(() => {
    const parts: Array<{ label: string; onClick: () => void }> = [
      {
        label: 'Modulación',
        onClick: () => {
          onSelectLinea('ALL');
          setSelectedFamily('ALL');
          setSelectedSubfamily('ALL');
        },
      },
    ];
    if (selectedLinea !== 'ALL') {
      parts.push({
        label: selectedLinea,
        onClick: () => {
          setSelectedFamily('ALL');
          setSelectedSubfamily('ALL');
        },
      });
    }
    if (selectedFamily !== 'ALL') {
      const famLabel =
        CATALOG_MAIN_FAMILIES.find((f) => f.id === selectedFamily)?.label ??
        selectedFamily;
      parts.push({
        label: famLabel,
        onClick: () => setSelectedSubfamily('ALL'),
      });
    }
    if (selectedSubfamily !== 'ALL') {
      parts.push({
        label: selectedSubfamily,
        onClick: () => {},
      });
    }
    return parts;
  }, [selectedLinea, selectedFamily, selectedSubfamily, onSelectLinea]);

  const handleToggleLineNode = (linea: string) => {
    onSelectLinea(linea);
    setSelectedFamily('ALL');
    setSelectedSubfamily('ALL');
    setExpandedLineNav((prev) => ({
      ...prev,
      [linea]: !(prev[linea] ?? linea === selectedLinea),
    }));
  };

  const handleSelectFamilyNode = (
    linea: string,
    famId: CatalogMainFamilyId
  ) => {
    onSelectLinea(linea);
    setSelectedFamily(famId);
    setSelectedSubfamily('ALL');
    const navKey = `${linea}::${famId}`;
    setExpandedFamNav((prev) => ({ ...prev, [navKey]: true }));
  };

  const handleSelectSubfamilyNode = (
    linea: string,
    famId: CatalogMainFamilyId,
    sub: string
  ) => {
    onSelectLinea(linea);
    setSelectedFamily(famId);
    setSelectedSubfamily(sub);
  };

  return (
    <section
      aria-label="Catálogo de modulación"
      className="font-catalog overflow-hidden rounded-xl border border-[#E6E3DC] bg-white dark:border-zinc-800 dark:bg-zinc-950"
    >
      {/* Hidden local file input for "Importar > Excel o PDF" */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.pdf,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/pdf,text/csv,text/plain"
        className="hidden"
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onImportLocalFile(file);
        }}
      />

      {/* Top Bar */}
      <div className="flex flex-col gap-3 border-b border-[#E6E3DC] px-4 py-3.5 sm:px-5 dark:border-zinc-800">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Breadcrumb path */}
          <nav
            aria-label="Ruta actual"
            className="flex min-w-0 flex-wrap items-center gap-1.5 text-[14px]"
          >
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
                  {idx > 0 && (
                    <span className="text-[#9A968D] dark:text-zinc-500">/</span>
                  )}
                  {isLast ? (
                    <span className="font-semibold text-[#1A1A18] dark:text-zinc-100">
                      {crumb.label}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={crumb.onClick}
                      className="text-[#6B6860] hover:text-[#1A1A18] dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      {crumb.label}
                    </button>
                  )}
                </span>
              );
            })}
            <span className="ml-1 text-[13px] text-[#7F7C73] tabular-nums dark:text-zinc-400">
              ({visibleItems.length})
            </span>
          </nav>

          {/* Primary actions: Importar, Nuevo módulo, Más */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Importar dropdown */}
            <div className="relative" ref={importMenuRef}>
              <button
                type="button"
                disabled={isParsingFile}
                onClick={() => {
                  setShowImportMenu((v) => !v);
                  setShowMoreMenu(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCD8CF] bg-white px-3.5 py-2 text-[13px] font-medium text-[#1A1A18] hover:border-[#8E9B84] hover:bg-[#F7F6F3] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {isParsingFile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Importar</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#6B6860] dark:text-zinc-400" />
              </button>
              {showImportMenu && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-1.5 w-48 overflow-hidden rounded-lg border border-[#E6E3DC] bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowImportMenu(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-[#1A1A18] hover:bg-[#F7F6F3] dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Subir Excel o PDF
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowImportMenu(false);
                      onOpenDriveBrowser();
                    }}
                    className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-[#1A1A18] hover:bg-[#F7F6F3] dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Traer desde Drive
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onCreateManual}
              className="rounded-lg bg-[#3F4D36] px-3.5 py-2 text-[13px] font-semibold text-white hover:bg-[#313D2A] dark:bg-[#9AB089] dark:text-[#182014] dark:hover:bg-[#B2C6A3] cursor-pointer"
            >
              Nuevo módulo
            </button>

            {/* Más dropdown */}
            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                aria-label="Más acciones"
                onClick={() => {
                  setShowMoreMenu((v) => !v);
                  setShowImportMenu(false);
                }}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-[#DCD8CF] bg-white px-2.5 text-[13px] font-medium text-[#4A4944] hover:border-[#8E9B84] hover:text-[#1A1A18] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100 cursor-pointer"
              >
                <span className="hidden sm:inline">Más</span>
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {showMoreMenu && (
                <div
                  role="menu"
                  className="absolute right-0 z-30 mt-1.5 w-52 overflow-hidden rounded-lg border border-[#E6E3DC] bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onOpenHierarchyEditor();
                    }}
                    className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-[#1A1A18] hover:bg-[#F7F6F3] dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Editar jerarquía
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!activeFamilyGroupTarget}
                    onClick={() => {
                      setShowMoreMenu(false);
                      if (activeFamilyGroupTarget) {
                        onEditFamilyGroup(activeFamilyGroupTarget);
                      }
                    }}
                    className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-[#1A1A18] hover:bg-[#F7F6F3] disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Editar familia
                  </button>
                  {activeFamilyGroupTarget && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowMoreMenu(false);
                        onDeleteFamilyGroup(activeFamilyGroupTarget);
                      }}
                      className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      Eliminar familia
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isLoading}
                    onClick={() => {
                      setShowMoreMenu(false);
                      onRefresh();
                    }}
                    className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-[#1A1A18] hover:bg-[#F7F6F3] disabled:opacity-50 dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Actualizar datos
                  </button>
                  <div className="my-1 border-t border-[#E6E3DC] dark:border-zinc-800" />
                  <a
                    href={COSTO_MODULACION_SHEET_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    role="menuitem"
                    onClick={() => setShowMoreMenu(false)}
                    className="flex w-full items-center justify-between px-3.5 py-2 text-left text-[13px] text-[#4A4944] hover:bg-[#F7F6F3] dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <span>Abrir hoja</span>
                    <ExternalLink className="h-3.5 w-3.5 opacity-60" />
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Filter bar: Search + Width filter */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B6860] dark:text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por código, nombre o pieza..."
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

          <select
            value={widthFilter}
            onChange={(e) => setWidthFilter(e.target.value)}
            aria-label="Filtrar por ancho"
            className="rounded-lg border border-[#DCD8CF] bg-[#F7F6F3] px-3 py-2 text-[13px] font-medium text-[#1A1A18] tabular-nums focus:border-[#3F4D36] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-[#9AB089]"
          >
            <option value="ALL">Todos los anchos</option>
            {availableWidths.map((w) => (
              <option key={w} value={String(w)}>
                Ancho {w} mm
              </option>
            ))}
          </select>
        </div>

        {(loadError || actionError) && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-800 dark:border-red-900/80 dark:bg-red-950/40 dark:text-red-200"
          >
            {actionError || loadError} Revisa tu conexión o pulsa Actualizar datos en Más.
          </div>
        )}
      </div>

      {/* Body: Left navigation tree + Single flat table + Optional right detail drawer */}
      <div className="relative flex flex-col lg:flex-row">
        {/* Left Navigation Tree (strictly navigation, no data rows) */}
        <nav
          aria-label="Navegación del catálogo"
          className="shrink-0 overflow-y-auto border-b border-[#E6E3DC] bg-[#F7F6F3]/65 p-2.5 lg:max-h-[calc(100vh-220px)] lg:w-56 lg:border-b-0 lg:border-r dark:border-zinc-800 dark:bg-zinc-900/50"
        >
          <button
            type="button"
            onClick={() => {
              onSelectLinea('ALL');
              setSelectedFamily('ALL');
              setSelectedSubfamily('ALL');
            }}
            className={`mb-1 flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors cursor-pointer ${
              selectedLinea === 'ALL' && selectedFamily === 'ALL'
                ? 'bg-[#3F4D36] font-semibold text-white dark:bg-[#9AB089] dark:text-[#182014]'
                : 'font-medium text-[#3C3B37] hover:bg-[#ECE9E1] dark:text-zinc-300 dark:hover:bg-zinc-800'
            }`}
          >
            <span className="truncate">Todas las líneas</span>
            <span className="text-[12px] tabular-nums opacity-75">
              {enrichedItems.length}
            </span>
          </button>

          <ul className="space-y-0.5">
            {navTree.map((lineNode) => {
              const isLineSelected = selectedLinea === lineNode.linea;
              const isLineExpanded =
                expandedLineNav[lineNode.linea] ?? isLineSelected;

              return (
                <li key={lineNode.linea}>
                  <button
                    type="button"
                    onClick={() => handleToggleLineNode(lineNode.linea)}
                    className={`flex w-full items-center justify-between gap-1.5 rounded-lg px-2 py-2 text-left text-[13px] transition-colors cursor-pointer ${
                      isLineSelected && selectedFamily === 'ALL'
                        ? 'bg-[#3F4D36] font-semibold text-white dark:bg-[#9AB089] dark:text-[#182014]'
                        : isLineSelected
                          ? 'bg-[#ECE9E1]/80 font-semibold text-[#1A1A18] dark:bg-zinc-800/80 dark:text-zinc-100'
                          : 'font-medium text-[#3C3B37] hover:bg-[#ECE9E1] dark:text-zinc-300 dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1">
                      {lineNode.families.length > 0 ? (
                        isLineExpanded ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
                        )
                      ) : (
                        <span className="w-3.5 shrink-0" />
                      )}
                      <span className="truncate">{lineNode.linea}</span>
                    </span>
                    <span className="text-[12px] tabular-nums opacity-70">
                      {lineNode.count}
                    </span>
                  </button>

                  {isLineExpanded && lineNode.families.length > 0 && (
                    <ul className="ml-4 mt-0.5 space-y-0.5 border-l border-[#DCD8CF] pl-2 dark:border-zinc-700">
                      {lineNode.families.map((famNode) => {
                        const famKey = `${lineNode.linea}::${famNode.id}`;
                        const isFamSelected =
                          isLineSelected && selectedFamily === famNode.id;
                        const isFamExpanded =
                          expandedFamNav[famKey] ?? isFamSelected;

                        return (
                          <li key={famNode.id}>
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectFamilyNode(
                                  lineNode.linea,
                                  famNode.id
                                )
                              }
                              className={`flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer ${
                                isFamSelected && selectedSubfamily === 'ALL'
                                  ? 'bg-[#3F4D36] font-semibold text-white dark:bg-[#9AB089] dark:text-[#182014]'
                                  : isFamSelected
                                    ? 'bg-[#ECE9E1] font-medium text-[#1A1A18] dark:bg-zinc-800 dark:text-zinc-100'
                                    : 'text-[#4A4944] hover:bg-[#ECE9E1]/80 dark:text-zinc-400 dark:hover:bg-zinc-800/70'
                              }`}
                            >
                              <span className="truncate">{famNode.label}</span>
                              <span className="text-[11.5px] tabular-nums opacity-70">
                                {famNode.count}
                              </span>
                            </button>

                            {isFamExpanded && famNode.subfamilies.length > 1 && (
                              <ul className="ml-2.5 mt-0.5 space-y-0.5 border-l border-[#E6E3DC] pl-2 dark:border-zinc-800">
                                {famNode.subfamilies.map((sub) => {
                                  const isSubActive =
                                    isFamSelected &&
                                    selectedSubfamily === sub.label;
                                  return (
                                    <li key={sub.label}>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleSelectSubfamilyNode(
                                            lineNode.linea,
                                            famNode.id,
                                            sub.label
                                          )
                                        }
                                        className={`flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1 text-left text-[12px] transition-colors cursor-pointer ${
                                          isSubActive
                                            ? 'font-semibold text-[#3F4D36] bg-[#ECE9E1] dark:bg-[#232B1E] dark:text-[#C8D8BB]'
                                            : 'text-[#6B6860] hover:bg-[#ECE9E1]/60 hover:text-[#1A1A18] dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-200'
                                        }`}
                                      >
                                        <span className="truncate">
                                          {sub.label}
                                        </span>
                                        <span className="text-[11px] tabular-nums opacity-70">
                                          {sub.count}
                                        </span>
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Right Area: Bulk Action Bar + Single Flat Table */}
        <div className="min-w-0 flex-1 flex flex-col">
          {/* Bulk action bar when rows are checked */}
          {selectedItems.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D5DCCE] bg-[#F2F4EF] px-4 py-2 text-[13px] dark:border-[#3A4733] dark:bg-[#20271C]">
              <span className="font-medium text-[#1A1A18] tabular-nums dark:text-zinc-100">
                {selectedItems.length}{' '}
                {selectedItems.length === 1
                  ? 'módulo seleccionado'
                  : 'módulos seleccionados'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onBulkMove(selectedItems.map((i) => i.modulo));
                    setSelectedKeys({});
                  }}
                  className="rounded-md border border-[#C9C4B8] bg-white px-3 py-1 text-[12.5px] font-medium text-[#1A1A18] hover:border-[#3F4D36] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 cursor-pointer"
                >
                  Mover
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onBulkDelete(selectedItems.map((i) => i.modulo));
                    setSelectedKeys({});
                  }}
                  className="rounded-md border border-red-300 bg-white px-3 py-1 text-[12.5px] font-medium text-red-700 hover:bg-red-50 dark:border-red-900/70 dark:bg-zinc-900 dark:text-red-300 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  Eliminar
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedKeys({})}
                  className="px-2 py-1 text-[12.5px] text-[#6B6860] hover:text-[#1A1A18] dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* Table */}
          {isLoading && modulos.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-20 text-[13px] text-[#6B6860] dark:text-zinc-400">
              <Loader2 className="h-5 w-5 animate-spin text-[#3F4D36] dark:text-[#9AB089]" />
              <span>Cargando catálogo...</span>
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-20 text-center">
              <p className="text-[14px] font-medium text-[#1A1A18] dark:text-zinc-100">
                {modulos.length === 0
                  ? 'Todavía no hay módulos en el catálogo'
                  : 'No hay módulos para este filtro'}
              </p>
              <p className="text-[13px] text-[#6B6860] dark:text-zinc-400">
                {modulos.length === 0
                  ? 'Pulsa Importar o Nuevo módulo para agregar el primero.'
                  : 'Cambia la línea, la familia o limpia el buscador.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E6E3DC] bg-[#F7F6F3] text-[12px] font-medium text-[#6B6860] dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400">
                    <th className="w-10 px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        aria-label="Seleccionar todos los módulos visibles"
                        checked={allVisibleSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = someVisibleSelected;
                        }}
                        onChange={toggleSelectAllVisible}
                        className="h-3.5 w-3.5 rounded border-[#C9C4B8] accent-[#3F4D36] cursor-pointer"
                      />
                    </th>
                    <th className="w-14 px-2 py-2.5">Foto</th>
                    <th className="px-2.5 py-2.5">Código</th>
                    <th className="px-2.5 py-2.5">Nombre</th>
                    <th className="px-2.5 py-2.5 text-right">Ancho</th>
                    <th className="px-2.5 py-2.5 text-right">Alto</th>
                    <th className="px-2.5 py-2.5 text-right">Fondo</th>
                    <th className="px-2.5 py-2.5 text-right">Piezas</th>
                    <th className="px-2.5 py-2.5 text-right">m³</th>
                    <th className="px-2.5 py-2.5 text-right">kg</th>
                    <th className="px-2.5 py-2.5 text-right">Neto EUR</th>
                    <th className="px-3 py-2.5 text-right">Fecha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE9E1] dark:divide-zinc-800/80">
                  {visibleItems.map((item) => {
                    const isChecked = Boolean(selectedKeys[item.key]);
                    const isDrawerOpen = drawerItemKey === item.key;
                    const piecesCount = (item.modulo.componentes ?? []).length;

                    return (
                      <tr
                        key={item.key}
                        onClick={() => setDrawerItemKey(item.key)}
                        className={`cursor-pointer transition-colors ${
                          isDrawerOpen
                            ? 'bg-[#F2F4EF] dark:bg-[#20271C]'
                            : isChecked
                              ? 'bg-[#F7F6F3] dark:bg-zinc-900'
                              : 'hover:bg-[#F7F6F3]/80 dark:hover:bg-zinc-900/60'
                        }`}
                      >
                        <td
                          className="px-3 py-2 text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Seleccionar ${item.modulo.codigo}`}
                            checked={isChecked}
                            onChange={() => toggleSelectRow(item.key)}
                            className="h-3.5 w-3.5 rounded border-[#C9C4B8] accent-[#3F4D36] cursor-pointer"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-md bg-[#F7F6F3] dark:bg-zinc-900">
                            {item.effectiveImageUrl ? (
                              <ResilientImage
                                src={item.effectiveImageUrl}
                                alt={item.modulo.familiaNombre || item.modulo.descripcion}
                                className="h-full w-full object-contain p-0.5"
                                fallback={
                                  <CatalogFallbackThumb
                                    effectiveIcon={item.effectiveIcon}
                                    dimensiones={item.modulo.dimensiones}
                                    categoria={item.categoriaBase}
                                  />
                                }
                              />
                            ) : (
                              <CatalogFallbackThumb
                                effectiveIcon={item.effectiveIcon}
                                dimensiones={item.modulo.dimensiones}
                                categoria={item.categoriaBase}
                              />
                            )}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 font-medium text-[#1A1A18] tabular-nums dark:text-zinc-100">
                          {item.modulo.codigo}
                        </td>
                        <td className="max-w-[260px] px-2.5 py-2">
                          <p className="truncate font-medium text-[#1A1A18] dark:text-zinc-100">
                            {item.modulo.descripcion}
                          </p>
                          <p className="truncate text-[12px] text-[#6B6860] dark:text-zinc-400">
                            {item.modulo.familiaNombre?.trim() || item.subfamily}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#3C3B37] dark:text-zinc-300">
                          {item.dims.ancho > 0 ? item.dims.ancho : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#6B6860] dark:text-zinc-400">
                          {item.dims.alto > 0 ? item.dims.alto : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#6B6860] dark:text-zinc-400">
                          {item.dims.fondo > 0 ? item.dims.fondo : '—'}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#6B6860] dark:text-zinc-400">
                          {piecesCount}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#6B6860] dark:text-zinc-400">
                          {fmtNum(item.modulo.volumenTotalM3, 3)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#6B6860] dark:text-zinc-400">
                          {fmtNum(item.modulo.pesoTotalKg, 1)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right font-semibold tabular-nums text-[#1A1A18] dark:text-zinc-100">
                          {fmtNum(item.modulo.importeNeto, 2)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-right text-[12px] tabular-nums text-[#7F7C73] dark:text-zinc-400">
                          {fmtDateShort(item.modulo.fechaCreacion || item.modulo.fechaDocumento)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Side Detail Drawer */}
        {drawerItem && (
          <>
            <div
              aria-hidden="true"
              onClick={() => setDrawerItemKey(null)}
              className="fixed inset-0 z-40 bg-black/25 lg:hidden"
            />
            <aside
              aria-label="Detalle del módulo"
              className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[360px] flex-col border-l border-[#E6E3DC] bg-white shadow-xl lg:static lg:z-auto lg:w-[330px] lg:max-w-none lg:shrink-0 lg:shadow-none dark:border-zinc-800 dark:bg-zinc-950"
            >
              {/* Drawer Header */}
              <div className="flex items-start justify-between gap-2 border-b border-[#E6E3DC] px-4 py-3.5 dark:border-zinc-800">
                <div className="min-w-0">
                  <p className="text-[12px] text-[#6B6860] tabular-nums dark:text-zinc-400">
                    {drawerItem.modulo.linea} / {drawerItem.modulo.codigo}
                  </p>
                  <h3 className="mt-0.5 text-[15px] font-semibold leading-snug text-[#1A1A18] dark:text-zinc-100">
                    {drawerItem.modulo.descripcion}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerItemKey(null)}
                  aria-label="Cerrar detalle"
                  className="rounded-md p-1 text-[#6B6860] hover:bg-[#F7F6F3] hover:text-[#1A1A18] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
                {/* Image preview (family image always wins) */}
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-[#F7F6F3] p-3 dark:bg-zinc-900">
                  {drawerItem.effectiveImageUrl ? (
                    <button
                      type="button"
                      onClick={() =>
                        onPreviewImage({
                          url: drawerItem.effectiveImageUrl!,
                          codigo: drawerItem.modulo.codigo,
                          descripcion: drawerItem.modulo.descripcion,
                          dimensiones: drawerItem.modulo.dimensiones,
                        })
                      }
                      className="flex h-full w-full items-center justify-center cursor-zoom-in"
                      aria-label={`Ampliar imagen de ${drawerItem.modulo.codigo}`}
                    >
                      <ResilientImage
                        src={drawerItem.effectiveImageUrl}
                        alt={
                          drawerItem.modulo.familiaNombre ||
                          drawerItem.modulo.descripcion
                        }
                        className="max-h-full max-w-full object-contain"
                        fallback={
                          <CatalogFallbackThumb
                            effectiveIcon={drawerItem.effectiveIcon}
                            dimensiones={drawerItem.modulo.dimensiones}
                            categoria={drawerItem.categoriaBase}
                            sizeClass="h-20 w-20"
                          />
                        }
                      />
                    </button>
                  ) : (
                    <CatalogFallbackThumb
                      effectiveIcon={drawerItem.effectiveIcon}
                      dimensiones={drawerItem.modulo.dimensiones}
                      categoria={drawerItem.categoriaBase}
                      sizeClass="h-20 w-20"
                    />
                  )}
                </div>

                {/* Specs as clean text rows */}
                <dl className="divide-y divide-[#ECE9E1] text-[13px] dark:divide-zinc-800">
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-[#6B6860] dark:text-zinc-400">Medidas</dt>
                    <dd className="font-medium tabular-nums text-[#1A1A18] dark:text-zinc-100">
                      {formatCatalogDimensions(
                        drawerItem.modulo.dimensiones,
                        drawerItem.dims.ancho
                      )}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-[#6B6860] dark:text-zinc-400">Familia</dt>
                    <dd className="text-right font-medium text-[#1A1A18] dark:text-zinc-100">
                      {drawerItem.mainFamilyLabel}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-[#6B6860] dark:text-zinc-400">Subfamilia</dt>
                    <dd className="text-right text-[#1A1A18] dark:text-zinc-100">
                      {drawerItem.subfamily}
                    </dd>
                  </div>
                  {drawerItem.modulo.familiaNombre?.trim() &&
                    drawerItem.modulo.familiaNombre.trim() !==
                      drawerItem.mainFamilyLabel &&
                    drawerItem.modulo.familiaNombre.trim() !==
                      drawerItem.subfamily && (
                      <div className="flex justify-between gap-2 py-2">
                        <dt className="text-[#6B6860] dark:text-zinc-400">Grupo</dt>
                        <dd className="text-right text-[#1A1A18] dark:text-zinc-100">
                          {drawerItem.modulo.familiaNombre.trim()}
                        </dd>
                      </div>
                    )}
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-[#6B6860] dark:text-zinc-400">Volumen</dt>
                    <dd className="tabular-nums text-[#1A1A18] dark:text-zinc-100">
                      {fmtNum(drawerItem.modulo.volumenTotalM3, 3)} m³
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-[#6B6860] dark:text-zinc-400">Peso</dt>
                    <dd className="tabular-nums text-[#1A1A18] dark:text-zinc-100">
                      {fmtNum(drawerItem.modulo.pesoTotalKg, 2)} kg
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-[#6B6860] dark:text-zinc-400">Bultos</dt>
                    <dd className="tabular-nums text-[#1A1A18] dark:text-zinc-100">
                      {fmtNum(drawerItem.modulo.bultosTotal, 0)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 py-2">
                    <dt className="text-[#6B6860] dark:text-zinc-400">Precio neto</dt>
                    <dd className="font-semibold tabular-nums text-[#1A1A18] dark:text-zinc-100">
                      {fmtNum(drawerItem.modulo.importeNeto, 2)} EUR
                    </dd>
                  </div>
                </dl>

                {/* Components / pieces */}
                <div>
                  <h4 className="mb-2 text-[13px] font-semibold text-[#1A1A18] dark:text-zinc-100">
                    Piezas incluidas ({(drawerItem.modulo.componentes ?? []).length})
                  </h4>
                  {(drawerItem.modulo.componentes ?? []).length === 0 ? (
                    <p className="text-[12.5px] text-[#7F7C73] dark:text-zinc-500">
                      Sin desglose de piezas registrado.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#ECE9E1] text-[12.5px] dark:divide-zinc-800">
                      {(drawerItem.modulo.componentes ?? []).map((comp, idx) => (
                        <li
                          key={`${comp.codigo}-${idx}`}
                          className="flex items-start justify-between gap-2 py-1.5"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#1A1A18] dark:text-zinc-100">
                              {comp.descripcion}
                            </p>
                            <p className="text-[11.5px] tabular-nums text-[#6B6860] dark:text-zinc-400">
                              {comp.codigo}
                            </p>
                          </div>
                          <span className="shrink-0 tabular-nums text-[#4A4944] dark:text-zinc-300">
                            {comp.cantidad}×
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Drawer Footer Actions */}
              <div className="flex items-center gap-2 border-t border-[#E6E3DC] px-4 py-3 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => onEditModulo(drawerItem.modulo)}
                  className="flex-1 rounded-lg bg-[#3F4D36] px-3 py-2 text-[13px] font-semibold text-white hover:bg-[#313D2A] dark:bg-[#9AB089] dark:text-[#182014] dark:hover:bg-[#B2C6A3] cursor-pointer"
                >
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => onMoveModulo(drawerItem.modulo)}
                  className="rounded-lg border border-[#DCD8CF] bg-white px-3 py-2 text-[13px] font-medium text-[#1A1A18] hover:border-[#8E9B84] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 cursor-pointer"
                >
                  Mover
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteModulo(drawerItem.modulo)}
                  className="rounded-lg border border-red-200 bg-white px-3 py-2 text-[13px] font-medium text-red-700 hover:bg-red-50 dark:border-red-900/70 dark:bg-zinc-900 dark:text-red-300 dark:hover:bg-red-950/40 cursor-pointer"
                >
                  Eliminar
                </button>
              </div>
            </aside>
          </>
        )}
      </div>
    </section>
  );
}
