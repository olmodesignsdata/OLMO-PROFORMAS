import {
  AlertTriangle,
  ArrowRightLeft,
  Box,
  ChevronDown,
  ChevronRight,
  Copy,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Ruler,
  Search,
  Send,
  Settings,
  Trash2,
  Upload,
  Weight,
  X,
  ZoomIn,
} from 'lucide-react';
import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COSTO_MODULACION_SHEET_URL } from '../data/defaults';
import {
  CategoriaModulo,
  CostoModulacionSendProformaItem,
  CostoModuloRecord,
  DEFAULT_CATEGORIA_MODULO,
  ModulacionHierarchyConfig,
} from '../types/proforma';
import {
  parseAranCucinePdfFile,
  ParsedAranCucinePdfResult,
} from '../utils/aranCucinePdfParser';
import {
  DEFAULT_FACTOR_MODULACION,
  DEFAULT_LINEA_MODULACION,
  getDefaultVigencia,
  parseAranworldFile,
  ParsedAranworldResult,
  sanitizeLineaName,
} from '../utils/aranworldParser';
import {
  CotizacionExportRow,
  deleteModuloFromSheet,
  exportCotizacionToExcel,
  extractExistingFamilias,
  fetchCostoModulacionCatalog,
  formatCotizacionRowsForClipboard,
  moveModuloLineInSheet,
  normalizeCategoriaModulo,
  saveHierarchyConfigToSheet,
  saveModuloToSheet,
} from '../utils/costoModulacionCloudSync';
import {
  getNivel1Options,
  getNivel2Options,
  getNivel3Options,
  getNodeOrderIndex,
  inferCategoriaFromNivel1,
  loadLocalHierarchy,
  resolveModuleHierarchyPath,
  saveLocalHierarchy,
} from '../utils/modulacionHierarchy';
import { getInMemoryAuthSession, logSecurityBitacora } from '../utils/securityApi';
import {
  CostoFamiliaPickerSection,
  DriveFolderImageOption,
  FamiliaPickerValue,
  resolveFamiliaFromPicker,
} from './CostoFamiliaPickerSection';
import { CostoModulacionDriveBrowserModal } from './CostoModulacionDriveBrowserModal';
import { CostoModuloModal } from './CostoModuloModal';
import { GoogleSheetShortcutButton } from './GoogleSheetShortcutButton';
import { ModulacionHierarchyEditorModal } from './ModulacionHierarchyEditorModal';
import { ResilientImage } from './ResilientImage';

interface CostoModulacionWorkspaceProps {
  mode?: 'quoter' | 'catalog';
  onBackToHub: () => void;
  onGoToCatalogManager?: () => void;
  onNotify: (text: string, isError?: boolean) => void;
  onSendToProforma?: (items: CostoModulacionSendProformaItem[]) => void;
}

const CATEGORIA_STYLE_MAP: Record<
  CategoriaModulo,
  {
    wrapper: string;
    header: string;
    icon: string;
    badge: string;
    accentLeft: string;
    familyTint: string;
  }
> = {
  'Módulos bajos': {
    wrapper: 'border-emerald-200 dark:border-emerald-900/70',
    header:
      'bg-emerald-50/80 text-emerald-950 hover:bg-emerald-100/70 dark:bg-emerald-950/35 dark:text-emerald-100 dark:hover:bg-emerald-950/55',
    icon: 'text-emerald-700 dark:text-emerald-400',
    badge:
      'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/70 dark:text-emerald-200',
    accentLeft: 'border-l-emerald-500',
    familyTint:
      'border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20',
  },
  'Aéreos': {
    wrapper: 'border-indigo-200 dark:border-indigo-900/70',
    header:
      'bg-indigo-50/80 text-indigo-950 hover:bg-indigo-100/70 dark:bg-indigo-950/35 dark:text-indigo-100 dark:hover:bg-indigo-950/55',
    icon: 'text-indigo-700 dark:text-indigo-400',
    badge:
      'bg-indigo-100 text-indigo-900 dark:bg-indigo-900/70 dark:text-indigo-200',
    accentLeft: 'border-l-indigo-500',
    familyTint:
      'border-indigo-200/80 bg-indigo-50/40 dark:border-indigo-900/60 dark:bg-indigo-950/20',
  },
  'Columnas': {
    wrapper: 'border-amber-200 dark:border-amber-900/70',
    header:
      'bg-amber-50/85 text-amber-950 hover:bg-amber-100/75 dark:bg-amber-950/35 dark:text-amber-100 dark:hover:bg-amber-950/55',
    icon: 'text-amber-700 dark:text-amber-400',
    badge:
      'bg-amber-100 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200',
    accentLeft: 'border-l-amber-500',
    familyTint:
      'border-amber-200/80 bg-amber-50/40 dark:border-amber-900/60 dark:bg-amber-950/20',
  },
  'Accesorios': {
    wrapper: 'border-violet-200 dark:border-violet-900/70',
    header:
      'bg-violet-50/80 text-violet-950 hover:bg-violet-100/70 dark:bg-violet-950/35 dark:text-violet-100 dark:hover:bg-violet-950/55',
    icon: 'text-violet-700 dark:text-violet-400',
    badge:
      'bg-violet-100 text-violet-900 dark:bg-violet-900/70 dark:text-violet-200',
    accentLeft: 'border-l-violet-500',
    familyTint:
      'border-violet-200/80 bg-violet-50/40 dark:border-violet-900/60 dark:bg-violet-950/20',
  },
  'Otros': {
    wrapper: 'border-slate-200 dark:border-zinc-700',
    header:
      'bg-slate-50 text-slate-900 hover:bg-slate-100 dark:bg-zinc-800/70 dark:text-zinc-100 dark:hover:bg-zinc-800',
    icon: 'text-slate-600 dark:text-zinc-400',
    badge:
      'bg-slate-200/80 text-slate-800 dark:bg-zinc-700 dark:text-zinc-200',
    accentLeft: 'border-l-slate-400',
    familyTint:
      'border-slate-200 bg-slate-50/60 dark:border-zinc-700 dark:bg-zinc-800/40',
  },
};

const QUOTER_STORAGE_KEY = 'olmo_modulacion_cotizador_v1';

interface PersistedQuoterState {
  selectedRows: Record<string, boolean>;
  quantities: Record<string, number>;
  globalFactorInput: string;
  expandedLineas: Record<string, boolean>;
  expandedCategorias: Record<string, boolean>;
  expandedFamilies: Record<string, boolean>;
}

function loadQuoterState(): PersistedQuoterState | null {
  try {
    const raw = localStorage.getItem(QUOTER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedQuoterState>;
    if (!parsed || typeof parsed !== 'object') return null;
    const toBoolMap = (val: unknown): Record<string, boolean> => {
      if (!val || typeof val !== 'object') return {};
      const out: Record<string, boolean> = {};
      Object.entries(val as Record<string, unknown>).forEach(([k, v]) => {
        if (typeof v === 'boolean' && v) out[k] = true;
      });
      return out;
    };
    const toNumMap = (val: unknown): Record<string, number> => {
      if (!val || typeof val !== 'object') return {};
      const out: Record<string, number> = {};
      Object.entries(val as Record<string, unknown>).forEach(([k, v]) => {
        const n = Number(v);
        if (Number.isFinite(n) && n > 0) out[k] = n;
      });
      return out;
    };
    return {
      selectedRows: toBoolMap(parsed.selectedRows),
      quantities: toNumMap(parsed.quantities),
      globalFactorInput:
        typeof parsed.globalFactorInput === 'string' &&
        parsed.globalFactorInput.trim().length > 0
          ? parsed.globalFactorInput
          : String(DEFAULT_FACTOR_MODULACION),
      expandedLineas: toBoolMap(parsed.expandedLineas),
      expandedCategorias: toBoolMap(parsed.expandedCategorias),
      expandedFamilies: toBoolMap(parsed.expandedFamilies),
    };
  } catch {
    return null;
  }
}

function saveQuoterState(state: PersistedQuoterState): void {
  try {
    localStorage.setItem(QUOTER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

function CategoryIcon({
  categoria,
  className = 'h-4 w-4 shrink-0',
}: {
  categoria: CategoriaModulo;
  className?: string;
}) {
  if (categoria === 'Módulos bajos') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        <path d="M3 8h18" />
        <rect x="4" y="8" width="16" height="10" rx="1" />
        <path d="M4 12.5h16" />
        <path d="M12 12.5V18" />
        <path d="M10.5 10.25h3" />
        <path d="M6 18v2.5M18 18v2.5" />
      </svg>
    );
  }
  if (categoria === 'Aéreos') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        <rect x="3.5" y="4.5" width="17" height="10" rx="1.2" />
        <path d="M12 4.5v10" />
        <path d="M9.5 12v.01M14.5 12v.01" strokeWidth="2.4" />
        <path d="M3 18.5h18" strokeOpacity="0.45" />
      </svg>
    );
  }
  if (categoria === 'Columnas') {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        <rect x="6" y="2.5" width="12" height="17" rx="1.2" />
        <path d="M6 11h12" />
        <path d="M6 19.5v2M18 19.5v2" />
        <path d="M15 8v1.5M15 13v2" />
      </svg>
    );
  }
  if (categoria === 'Accesorios') {
    return <Settings className={className} aria-hidden="true" />;
  }
  return <MoreHorizontal className={className} aria-hidden="true" />;
}

function fmtNum(n: number, decimals = 2): string {
  return (Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function rowKeyOf(m: CostoModuloRecord): string {
  return `${m.linea}::${m.idModulo}`;
}

function formatFechaCreacion(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Already DD/MM/YYYY (with optional time)
  const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[1].padStart(2, '0')}/${dmyMatch[2].padStart(2, '0')}/${dmyMatch[3]}`;
  }
  // ISO or YYYY-MM-DD (avoid UTC shift for date-only values)
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymdMatch) {
    return `${ymdMatch[3].padStart(2, '0')}/${ymdMatch[2].padStart(2, '0')}/${ymdMatch[1]}`;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    const dt = new Date(parsed);
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return '';
}

function formatDimensionesAHD(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/\s*mm$/i, '');
  if (!cleaned) return '';
  const parts = cleaned.split(/\s*[x×X*]\s*/).filter(Boolean);
  if (parts.length === 3 && parts.every((p) => /^\d+(?:[.,]\d+)?$/.test(p))) {
    const [a, h, d] = parts.map((p) => p.replace(',', '.'));
    return `A: ${a} · H: ${h} · D: ${d} mm`;
  }
  return cleaned;
}

function extractAnchoMmValue(dimensiones?: string, codigo?: string): number {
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
    const m = codigo.trim().toUpperCase().match(/^[A-Z]+(\d{2,3})[A-Z]*$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 10) {
        return n <= 180 ? n * 10 : n;
      }
    }
  }
  return 0;
}

function extractAnchoMm(dimensiones?: string, codigo?: string): string {
  const val = extractAnchoMmValue(dimensiones, codigo);
  if (val > 0) {
    return `A: ${Number.isInteger(val) ? val : val}`;
  }
  return '';
}

function buildFamilyAnchoLabel(items: CostoModuloRecord[]): string {
  const seen = new Set<string>();
  const nums: number[] = [];
  items.forEach((m) => {
    const raw = extractAnchoMm(m.dimensiones, m.codigo);
    if (!raw) return;
    const numStr = raw.replace(/^A:\s*/i, '').trim();
    if (!numStr || seen.has(numStr)) return;
    seen.add(numStr);
    const parsed = Number(numStr);
    if (Number.isFinite(parsed)) nums.push(parsed);
  });
  if (nums.length > 0) {
    nums.sort((a, b) => b - a);
    return `A: ${nums.join(' / ')}`;
  }
  return '';
}

function compareModulesByWidthDesc(
  a: CostoModuloRecord,
  b: CostoModuloRecord
): number {
  const wa = extractAnchoMmValue(a.dimensiones, a.codigo);
  const wb = extractAnchoMmValue(b.dimensiones, b.codigo);
  if (wb !== wa) return wb - wa;
  return a.codigo.localeCompare(b.codigo, 'es', { sensitivity: 'base' });
}

export function CostoModulacionWorkspace({
  mode = 'quoter',
  onGoToCatalogManager,
  onNotify,
  onSendToProforma,
}: CostoModulacionWorkspaceProps) {
  const isCatalogMode = mode === 'catalog';
  const [persistedInit] = useState<PersistedQuoterState | null>(() =>
    isCatalogMode ? null : loadQuoterState()
  );
  const [lineas, setLineas] = useState<string[]>([DEFAULT_LINEA_MODULACION]);
  const [modulos, setModulos] = useState<CostoModuloRecord[]>([]);
  const [hierarchyConfig, setHierarchyConfig] =
    useState<ModulacionHierarchyConfig>(() => loadLocalHierarchy());
  const [isHierarchyEditorOpen, setIsHierarchyEditorOpen] = useState(false);
  const [isSavingHierarchy, setIsSavingHierarchy] = useState(false);
  const [hierarchySaveError, setHierarchySaveError] = useState<string | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedLinea, setSelectedLinea] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [onlyWithQty, setOnlyWithQty] = useState(false);
  const [globalFactorInput, setGlobalFactorInput] = useState<string>(
    () => persistedInit?.globalFactorInput ?? String(DEFAULT_FACTOR_MODULACION)
  );

  const [selectedRows, setSelectedRows] = useState<Record<string, boolean>>(
    () => persistedInit?.selectedRows ?? {}
  );
  const [quantities, setQuantities] = useState<Record<string, number>>(
    () => persistedInit?.quantities ?? {}
  );
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    codigo: string;
    descripcion: string;
    dimensiones?: string;
  } | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{
    url: string;
    codigo: string;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!previewImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewImage]);

  const globalFactor = useMemo(() => {
    const parsed = Number(String(globalFactorInput).replace(',', '.'));
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_FACTOR_MODULACION;
  }, [globalFactorInput]);

  // Import state (supports files with 1 or multiple parsed modules)
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [pendingImportQueue, setPendingImportQueue] = useState<{
    parsed: ParsedAranworldResult | ParsedAranCucinePdfResult;
    index: number;
  } | null>(null);
  const [pendingImportFolderImages, setPendingImportFolderImages] = useState<
    DriveFolderImageOption[]
  >([]);

  // 3-level hierarchy UI state (Línea -> Categoría -> Familia) — COLLAPSED by default, persisted in quoter mode
  const [expandedLineas, setExpandedLineas] = useState<
    Record<string, boolean>
  >(() => persistedInit?.expandedLineas ?? {});
  const [expandedCategorias, setExpandedCategorias] = useState<
    Record<string, boolean>
  >(() => persistedInit?.expandedCategorias ?? {});
  const [expandedFamilies, setExpandedFamilies] = useState<
    Record<string, boolean>
  >(() => persistedInit?.expandedFamilies ?? {});

  // Persist quoter selection, quantities, discount factor & tree expansion across tab switches
  useEffect(() => {
    if (isCatalogMode) return;
    saveQuoterState({
      selectedRows,
      quantities,
      globalFactorInput,
      expandedLineas,
      expandedCategorias,
      expandedFamilies,
    });
  }, [
    isCatalogMode,
    selectedRows,
    quantities,
    globalFactorInput,
    expandedLineas,
    expandedCategorias,
    expandedFamilies,
  ]);
  const [familyTarget, setFamilyTarget] = useState<CostoModuloRecord | null>(
    null
  );
  const [familyModalNivel1, setFamilyModalNivel1] = useState<string>('');
  const [familyModalNivel2, setFamilyModalNivel2] = useState<string>('');
  const [familyModalNivel3, setFamilyModalNivel3] = useState<string>('');
  const [familyModalPicker, setFamilyModalPicker] = useState<FamiliaPickerValue>(
    {
      mode: 'none',
      selectedFamiliaId: '',
      newNombre: '',
      newImagenUrl: '',
    }
  );
  const [isSavingFamily, setIsSavingFamily] = useState(false);
  const [familyModalError, setFamilyModalError] = useState<string | null>(null);

  // Modal state
  const [modalState, setModalState] = useState<{
    mode: 'create' | 'edit' | 'import';
    modulo: CostoModuloRecord;
  } | null>(null);
  const [isSavingModal, setIsSavingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Move line modal
  const [moveTarget, setMoveTarget] = useState<CostoModuloRecord | null>(null);
  const [moveDestinoSelect, setMoveDestinoSelect] = useState('');
  const [moveUseCustom, setMoveUseCustom] = useState(false);
  const [moveCustomLinea, setMoveCustomLinea] = useState('');
  const [isMoving, setIsMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<CostoModuloRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Google Drive folder browser modal
  const [isDriveBrowserOpen, setIsDriveBrowserOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadCatalog = useCallback(async (silent = false) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const result = await fetchCostoModulacionCatalog();
      setLineas(result.lineas);
      setModulos(result.modulos);
      if (result.hierarchyConfig) {
        const localCfg = loadLocalHierarchy();
        const cloudTs = Date.parse(result.hierarchyConfig.updatedAt) || 0;
        const localTs = Date.parse(localCfg.updatedAt) || 0;
        if (cloudTs >= localTs || localCfg.updatedAt === new Date(0).toISOString()) {
          setHierarchyConfig(result.hierarchyConfig);
          saveLocalHierarchy(result.hierarchyConfig);
        }
      }
      if (!silent) {
        onNotify(
          `${result.modulos.length} módulo(s) sincronizados en ${result.lineas.length} línea(s).`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo cargar COSTO_MODULACION.';
      setLoadError(msg);
      if (!silent) onNotify(msg, true);
    } finally {
      setIsLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadCatalog(true);
  }, [loadCatalog]);

  const existingFamilias = useMemo(
    () => extractExistingFamilias(modulos),
    [modulos]
  );

  const filteredModulos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return modulos.filter((m) => {
      const k = rowKeyOf(m);
      if (selectedLinea !== 'ALL' && m.linea !== selectedLinea) return false;
      if (onlyWithQty && (!selectedRows[k] || (quantities[k] ?? 0) <= 0)) {
        return false;
      }
      if (q) {
        const path = resolveModuleHierarchyPath(m, hierarchyConfig.nodes);
        const hay = `${m.codigo} ${m.dimensiones ?? ''} ${m.descripcion} ${m.linea} ${m.categoriaModulo ?? ''} ${path.nivel1} ${path.nivel2 ?? ''} ${path.nivel3 ?? ''} ${m.familiaNombre ?? ''} ${(m.componentes ?? []).map((c) => `${c.codigo} ${c.descripcion}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    modulos,
    selectedLinea,
    onlyWithQty,
    searchTerm,
    quantities,
    selectedRows,
    hierarchyConfig.nodes,
  ]);

  const quotedSummary = useMemo(() => {
    const exportRows: CotizacionExportRow[] = [];
    const proformaItems: CostoModulacionSendProformaItem[] = [];
    const selectedDetails: Array<{
      key: string;
      codigo: string;
      descripcion: string;
      categoria: CategoriaModulo;
      anchoMm: number;
      qty: number;
      subtotalNeto: number;
    }> = [];
    let totalModulos = 0;
    let totalUnidades = 0;
    let totalNeto = 0;
    let totalKg = 0;
    let totalM3 = 0;
    let totalBultos = 0;
    let mlBajos = 0;
    let mlAereos = 0;
    let mlColumnas = 0;

    modulos.forEach((m) => {
      const k = rowKeyOf(m);
      if (!selectedRows[k]) return;
      const qty = Number(quantities[k] ?? 0);
      if (qty <= 0) return;
      const unitConFactor = globalFactor > 0 ? m.importeNeto / globalFactor : m.importeNeto;
      const netoTot = m.importeNeto * qty;
      const ventaTot = unitConFactor * qty;
      const kgTot = m.pesoTotalKg * qty;
      const m3Tot = m.volumenTotalM3 * qty;
      const bultosTot = m.bultosTotal * qty;
      const path = resolveModuleHierarchyPath(m, hierarchyConfig.nodes);
      const categoria = path.categoriaBase;
      const anchoMm = extractAnchoMmValue(m.dimensiones, m.codigo);
      const mlItem = anchoMm > 0 ? (anchoMm / 1000) * qty : 0;
      if (categoria === 'Módulos bajos') mlBajos += mlItem;
      else if (categoria === 'Aéreos') mlAereos += mlItem;
      else if (categoria === 'Columnas') mlColumnas += mlItem;

      const compResumen = (m.componentes ?? [])
        .map((c) => `${c.codigo}${c.cantidad > 1 ? ` x${c.cantidad}` : ''} (${c.descripcion})`)
        .join(' | ');

      totalModulos++;
      totalUnidades += qty;
      totalNeto += netoTot;
      totalKg += kgTot;
      totalM3 += m3Tot;
      totalBultos += bultosTot;

      selectedDetails.push({
        key: k,
        codigo: m.codigo,
        descripcion: m.descripcion,
        categoria,
        anchoMm,
        qty,
        subtotalNeto: netoTot,
      });

      exportRows.push({
        linea: m.linea,
        vigencia: m.vigencia,
        codigo: m.codigo,
        descripcion: m.descripcion,
        cantidad: qty,
        importeNetoUnit: m.importeNeto,
        factor: globalFactor,
        precioUnitFactor: unitConFactor,
        importeNetoTotal: netoTot,
        precioTotalFactor: ventaTot,
        pesoTotalKg: kgTot,
        volumenTotalM3: m3Tot,
        bultosTotal: bultosTot,
        componentesIncluidos: compResumen,
      });

      proformaItems.push({
        codigo: m.codigo,
        descripcion: m.descripcion,
        linea: m.linea,
        vigencia: m.vigencia,
        cantidad: qty,
        importeNetoUnit: m.importeNeto,
        factor: globalFactor,
        precioUnitario: Math.round(unitConFactor * 100) / 100,
        pesoTotalKg: Math.round(kgTot * 1000) / 1000,
        volumenTotalM3: Math.round(m3Tot * 10000) / 10000,
        bultosTotal: Math.round(bultosTot * 100) / 100,
        imagenUrl: m.imagenUrl,
        componentesResumen: compResumen,
      });
    });

    const totalVenta = globalFactor > 0 ? totalNeto / globalFactor : totalNeto;

    return {
      exportRows,
      proformaItems,
      selectedDetails,
      totalModulos,
      totalUnidades,
      totalNeto,
      totalVenta,
      totalKg,
      totalM3,
      totalBultos,
      linearMeters: {
        bajos: mlBajos,
        aereos: mlAereos,
        columnas: mlColumnas,
        total: mlBajos + mlAereos + mlColumnas,
      },
    };
  }, [modulos, quantities, selectedRows, globalFactor, hierarchyConfig.nodes]);

  const handleClearQuoter = useCallback(() => {
    setSelectedRows({});
    setQuantities({});
    saveQuoterState({
      selectedRows: {},
      quantities: {},
      globalFactorInput,
      expandedLineas,
      expandedCategorias,
      expandedFamilies,
    });
  }, [globalFactorInput, expandedLineas, expandedCategorias, expandedFamilies]);

  const handleUncheckItem = useCallback((key: string) => {
    setSelectedRows((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setQuantities((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const handleImportFile = async (file: File) => {
    setIsParsingFile(true);
    setActionError(null);
    try {
      const preferredLinea =
        selectedLinea !== 'ALL' ? selectedLinea : undefined;
      const isPdf =
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf');
      const parsed = isPdf
        ? await parseAranCucinePdfFile(file, preferredLinea)
        : await parseAranworldFile(file, preferredLinea);
      if (parsed.modulos.length === 0) {
        onNotify('No se encontraron módulos válidos en el archivo.', true);
        return;
      }
      setPendingImportQueue({ parsed, index: 0 });
      setModalError(null);
      setModalState({
        mode: 'import',
        modulo: parsed.modulos[0],
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? `No se pudo leer el archivo ARAN: ${err.message}`
          : 'No se pudo leer el archivo ARAN.';
      setActionError(msg);
      onNotify(msg, true);
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleOpenCreateManual = () => {
    setModalError(null);
    setPendingImportQueue(null);
    setPendingImportFolderImages([]);
    const defaultLinea =
      selectedLinea !== 'ALL' ? selectedLinea : DEFAULT_LINEA_MODULACION;
    setModalState({
      mode: 'create',
      modulo: {
        idModulo: `MOD-${Date.now().toString(36).toUpperCase()}`,
        linea: defaultLinea,
        categoriaModulo: DEFAULT_CATEGORIA_MODULO,
        codigo: '',
        descripcion: '',
        vigencia: getDefaultVigencia(),
        factor: DEFAULT_FACTOR_MODULACION,
        importeNeto: 0,
        precioVenta: 0,
        pesoTotalKg: 0,
        volumenTotalM3: 0,
        bultosTotal: 0,
        componentes: [],
      },
    });
  };

  const handleOpenEdit = (m: CostoModuloRecord) => {
    setModalError(null);
    setPendingImportQueue(null);
    setPendingImportFolderImages([]);
    setModalState({ mode: 'edit', modulo: { ...m } });
  };

  const handleOpenFamilyModal = (m: CostoModuloRecord) => {
    setFamilyTarget(m);
    setFamilyModalError(null);
    const path = resolveModuleHierarchyPath(m, hierarchyConfig.nodes);
    setFamilyModalNivel1(path.nivel1);
    setFamilyModalNivel2(path.nivel2 ?? '');
    setFamilyModalNivel3(path.nivel3 ?? '');
    setFamilyModalPicker(
      m.familiaId
        ? {
            mode: 'existing',
            selectedFamiliaId: m.familiaId,
            newNombre: '',
            newImagenUrl: m.familiaImagenUrl ?? m.imagenUrl ?? '',
          }
        : {
            mode: existingFamilias.length > 0 ? 'existing' : 'new',
            selectedFamiliaId: existingFamilias[0]?.familiaId ?? '',
            newNombre: '',
            newImagenUrl: m.imagenUrl ?? '',
          }
    );
  };

  const handleSaveHierarchy = async (nextConfig: ModulacionHierarchyConfig) => {
    setIsSavingHierarchy(true);
    setHierarchySaveError(null);
    const targetLinea =
      selectedLinea !== 'ALL'
        ? selectedLinea
        : lineas[0] || DEFAULT_LINEA_MODULACION;
    const actor = getInMemoryAuthSession();
    // Always update local cache immediately so UI feels snappy
    setHierarchyConfig(nextConfig);
    saveLocalHierarchy(nextConfig);
    const res = await saveHierarchyConfigToSheet(
      nextConfig,
      targetLinea,
      actor?.email
    );
    setIsSavingHierarchy(false);
    if (!res.ok) {
      const msg = `${res.message} (Se guardó localmente en este equipo.)`;
      setHierarchySaveError(msg);
      onNotify(msg, true);
      return;
    }
    onNotify('Jerarquía guardada y sincronizada para todos los equipos.');
    setIsHierarchyEditorOpen(false);
  };

  const handleConfirmFamilyChange = async (forceRemove = false) => {
    if (!familyTarget) return;
    setFamilyModalError(null);

    const resolved = forceRemove
      ? {
          ok: true as const,
          familiaId: undefined,
          familiaNombre: undefined,
          familiaImagenUrl: undefined,
        }
      : resolveFamiliaFromPicker(familyModalPicker, existingFamilias);

    if (!resolved.ok) {
      setFamilyModalError(resolved.error);
      return;
    }

    const inferredCat = inferCategoriaFromNivel1(
      familyModalNivel1,
      normalizeCategoriaModulo(familyTarget.categoriaModulo)
    );
    const pathLabel = [familyModalNivel1, familyModalNivel2, familyModalNivel3]
      .filter(Boolean)
      .join(' > ');

    setIsSavingFamily(true);
    const actor = getInMemoryAuthSession();
    const updated: CostoModuloRecord = {
      ...familyTarget,
      categoriaModulo: inferredCat,
      nivel1: familyModalNivel1.trim() || undefined,
      nivel2: familyModalNivel2.trim() || undefined,
      nivel3: familyModalNivel3.trim() || undefined,
      familiaId: resolved.familiaId,
      familiaNombre: resolved.familiaNombre,
      familiaImagenUrl: resolved.familiaImagenUrl,
    };
    const res = await saveModuloToSheet(updated, actor?.email);
    setIsSavingFamily(false);

    if (!res.ok) {
      setFamilyModalError(res.message);
      onNotify(res.message, true);
      return;
    }

    if (!res.bitacoraLogged) {
      void logSecurityBitacora({
        action: 'editar',
        targetType: 'costo_modulacion',
        targetId: updated.idModulo,
        targetLabel: `${updated.linea} / ${updated.codigo}`,
        detail: resolved.familiaNombre
          ? `Asignó ${updated.codigo} a ${pathLabel} · familia "${resolved.familiaNombre}"`
          : `Actualizó ${updated.codigo} en ${pathLabel} como módulo independiente`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      });
    }

    onNotify(
      resolved.familiaNombre
        ? `${updated.codigo} guardado en ${pathLabel} → "${resolved.familiaNombre}".`
        : `${updated.codigo} guardado en ${pathLabel} (independiente).`
    );
    setFamilyTarget(null);
    await loadCatalog(true);
  };

  const handleSaveModal = async (moduloToSave: CostoModuloRecord) => {
    setIsSavingModal(true);
    setModalError(null);
    const actor = getInMemoryAuthSession();
    const res = await saveModuloToSheet(moduloToSave, actor?.email);
    setIsSavingModal(false);

    if (!res.ok) {
      setModalError(res.message);
      onNotify(res.message, true);
      return;
    }

    if (!res.bitacoraLogged) {
      void logSecurityBitacora({
        action: modalState?.mode === 'edit' ? 'editar' : 'crear',
        targetType: 'costo_modulacion',
        targetId: res.idModulo || moduloToSave.idModulo,
        targetLabel: `${moduloToSave.linea} / ${moduloToSave.codigo}`,
        detail: `${modalState?.mode === 'edit' ? 'Actualizó' : 'Guardó'} módulo ${moduloToSave.codigo} (Neto ${fmtNum(moduloToSave.importeNeto)} EUR) en hoja ${moduloToSave.linea}${moduloToSave.familiaNombre ? ` · Familia: ${moduloToSave.familiaNombre}` : ''}`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      });
    }

    onNotify(res.message);
    await loadCatalog(true);

    // If importing a multi-module file, advance to next module automatically
    if (
      pendingImportQueue &&
      pendingImportQueue.index + 1 < pendingImportQueue.parsed.modulos.length
    ) {
      const nextIdx = pendingImportQueue.index + 1;
      setPendingImportQueue({ ...pendingImportQueue, index: nextIdx });
      setModalState({
        mode: 'import',
        modulo: pendingImportQueue.parsed.modulos[nextIdx],
      });
    } else {
      setPendingImportQueue(null);
      setPendingImportFolderImages([]);
      setModalState(null);
    }
  };

  const handleOpenMove = (m: CostoModuloRecord) => {
    setMoveTarget(m);
    const other = lineas.find((l) => l !== m.linea) ?? DEFAULT_LINEA_MODULACION;
    setMoveDestinoSelect(other);
    setMoveUseCustom(lineas.length <= 1);
    setMoveCustomLinea('');
    setMoveError(null);
  };

  const handleConfirmMove = async () => {
    if (!moveTarget) return;
    const destino = sanitizeLineaName(
      moveUseCustom ? moveCustomLinea : moveDestinoSelect
    );
    if (!destino || destino === moveTarget.linea) {
      setMoveError('Selecciona o escribe una línea destino distinta a la actual.');
      return;
    }
    setIsMoving(true);
    setMoveError(null);
    const actor = getInMemoryAuthSession();
    const res = await moveModuloLineInSheet({
      lineaOrigen: moveTarget.linea,
      linea: destino,
      idModulo: moveTarget.idModulo,
      codigo: moveTarget.codigo,
      actorEmail: actor?.email,
    });
    setIsMoving(false);

    if (!res.ok) {
      setMoveError(res.message);
      onNotify(res.message, true);
      return;
    }

    if (!res.bitacoraLogged) {
      void logSecurityBitacora({
        action: 'editar',
        targetType: 'costo_modulacion',
        targetId: moveTarget.idModulo,
        targetLabel: `${moveTarget.codigo}: ${moveTarget.linea} → ${destino}`,
        detail: `Trasladó módulo ${moveTarget.codigo} de la hoja ${moveTarget.linea} a ${destino}`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      });
    }

    onNotify(res.message);
    setMoveTarget(null);
    await loadCatalog(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setActionError(null);
    const actor = getInMemoryAuthSession();
    const res = await deleteModuloFromSheet({
      linea: deleteTarget.linea,
      idModulo: deleteTarget.idModulo,
      codigo: deleteTarget.codigo,
      actorEmail: actor?.email,
    });
    setIsDeleting(false);

    if (!res.ok) {
      setActionError(res.message);
      onNotify(res.message, true);
      setDeleteTarget(null);
      return;
    }

    if (!res.bitacoraLogged) {
      void logSecurityBitacora({
        action: 'eliminar',
        targetType: 'costo_modulacion',
        targetId: deleteTarget.idModulo,
        targetLabel: `${deleteTarget.linea} / ${deleteTarget.codigo}`,
        detail: `Eliminó módulo ${deleteTarget.codigo} de la hoja ${deleteTarget.linea}`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      });
    }

    onNotify(res.message);
    const delKey = rowKeyOf(deleteTarget);
    setSelectedRows((prev) => {
      const next = { ...prev };
      delete next[delKey];
      return next;
    });
    setQuantities((prev) => {
      const next = { ...prev };
      delete next[delKey];
      return next;
    });
    setDeleteTarget(null);
    await loadCatalog(true);
  };

  const handleExport = (format: 'xlsx' | 'csv') => {
    const rowsToExport: CotizacionExportRow[] =
      quotedSummary.exportRows.length > 0
        ? quotedSummary.exportRows
        : filteredModulos.map((m) => {
            const unitConFactor =
              globalFactor > 0 ? m.importeNeto / globalFactor : m.importeNeto;
            return {
              linea: m.linea,
              vigencia: m.vigencia,
              codigo: m.codigo,
              descripcion: m.descripcion,
              cantidad: 1,
              importeNetoUnit: m.importeNeto,
              factor: globalFactor,
              precioUnitFactor: unitConFactor,
              importeNetoTotal: m.importeNeto,
              precioTotalFactor: unitConFactor,
              pesoTotalKg: m.pesoTotalKg,
              volumenTotalM3: m.volumenTotalM3,
              bultosTotal: m.bultosTotal,
              componentesIncluidos: (m.componentes ?? [])
                .map((c) => `${c.codigo}${c.cantidad > 1 ? ` x${c.cantidad}` : ''}`)
                .join(' | '),
            };
          });

    if (rowsToExport.length === 0) {
      onNotify('No hay módulos para exportar.', true);
      return;
    }

    exportCotizacionToExcel(rowsToExport, format);
    onNotify(
      quotedSummary.exportRows.length > 0
        ? `Archivo ${format.toUpperCase()} exportado (${rowsToExport.length} módulo(s) cotizados · COSTO Neto EUR acumulado).`
        : `Archivo ${format.toUpperCase()} exportado (${rowsToExport.length} módulo(s) visibles, cant. 1 · COSTO Neto EUR).`
    );
  };

  const handleCopyRowsForExcel = async () => {
    if (quotedSummary.exportRows.length === 0) {
      onNotify('Asigna cantidad mayor a 0 al menos a un módulo para copiar filas.', true);
      return;
    }
    const tsv = formatCotizacionRowsForClipboard(quotedSummary.exportRows);
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(tsv);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = tsv;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      onNotify(
        `${quotedSummary.exportRows.length} fila(s) copiadas (AREA · COSTO Neto EUR · ORDEN vacío · VOLUMEN M³ · PESO KG).`
      );
    } else {
      onNotify('No se pudo copiar al portapapeles; usa Exportar XLSX.', true);
    }
  };

  const forceExpandMatches = searchTerm.trim().length > 0 || onlyWithQty;

  return (
    <div className="space-y-4">
      {/* Header panel */}
      <section className="rounded-2xl border border-[#E3E1DA] bg-white p-4 sm:p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            {isCatalogMode ? (
              <>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Base de Datos · Catálogo Modular</span>
                </div>
                <h2 className="font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                  Modulación
                </h2>
                <p className="w-full max-w-none text-xs leading-snug text-zinc-600 dark:text-zinc-400">
                  Importa desde <strong className="font-semibold text-zinc-800 dark:text-zinc-200">Google Drive</strong> o archivos locales (<span className="font-mono">.xlsx</span>, <span className="font-mono">.csv</span>, <span className="font-mono">.pdf</span>), edita, agrupa en familias/categorías o traslada módulos entre líneas.
                </p>
              </>
            ) : (
              <>
                <div className="caudal-workspace-title flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                  <Package className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Herramientas</span>
                </div>
                <h1 className="caudal-workspace-title font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                  Costo Modulación
                </h1>
                <p className="w-full max-w-none text-xs leading-snug text-zinc-600 dark:text-zinc-400">
                  Marca los módulos que deseas cotizar, define cantidades y aplica el <strong className="font-semibold text-zinc-800 dark:text-zinc-200">Factor de descuento global (÷)</strong>. Las altas, ediciones e importaciones viven en <strong className="font-semibold text-zinc-800 dark:text-zinc-200">Base de Datos &gt; Modulación</strong>.
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isCatalogMode ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.pdf,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/pdf,text/csv,text/plain"
                  className="hidden"
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleImportFile(file);
                  }}
                />
                <button
                  type="button"
                  disabled={isParsingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#8C5A32] disabled:opacity-50 dark:bg-[#C68B59] dark:text-zinc-950 dark:hover:bg-[#D59B69] cursor-pointer"
                >
                  {isParsingFile ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  <span>Importar Excel / PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsDriveBrowserOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9C7B5] bg-[#FDF7F0] px-3 py-2 text-xs font-semibold text-[#8C5A32] hover:bg-amber-100/70 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/60 cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  <span>Importar desde Drive</span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenCreateManual}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Nuevo módulo</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setHierarchySaveError(null);
                    setIsHierarchyEditorOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-pointer"
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Editar jerarquía</span>
                </button>

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => void loadCatalog(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>

                <GoogleSheetShortcutButton
                  sheetUrl={COSTO_MODULACION_SHEET_URL}
                  label="Sheet COSTO_MODULACION"
                />
              </>
            ) : (
              <>
                {onGoToCatalogManager && (
                  <button
                    type="button"
                    onClick={onGoToCatalogManager}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                  >
                    <Database className="h-3.5 w-3.5" />
                    <span>Gestionar catálogo en Base de Datos</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => void loadCatalog(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              </>
            )}
          </div>
        </div>

        {(loadError || actionError) && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-800/80 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError || loadError}</span>
          </div>
        )}

        {/* Filters + Global Discount Factor */}
        <div
          className={`mt-4 grid grid-cols-1 gap-2.5 border-t border-[#ECEAE3] pt-3.5 dark:border-zinc-800 ${
            isCatalogMode
              ? 'sm:grid-cols-2 lg:grid-cols-3'
              : 'sm:grid-cols-2 lg:grid-cols-5'
          }`}
        >
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por código, descripción, familia o pieza (ej. BB30S, 7900.04)..."
              className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] py-1.5 pl-8 pr-3 text-xs text-zinc-900 focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
          <select
            value={selectedLinea}
            onChange={(e) => setSelectedLinea(e.target.value)}
            aria-label="Filtrar por línea"
            className="rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-zinc-800 focus:border-emerald-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          >
            <option value="ALL">Todas las líneas ({lineas.length})</option>
            {lineas.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          {!isCatalogMode && (
            <>
              <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={onlyWithQty}
                  onChange={(e) => setOnlyWithQty(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-emerald-700"
                />
                <span>Solo con cantidad</span>
              </label>
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[#D9C7B5] bg-[#FDF7F0] px-2.5 py-1 text-xs dark:border-amber-800/70 dark:bg-amber-950/30">
                <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#8C5A32] dark:text-amber-300 whitespace-nowrap">
                  Factor ÷
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  aria-label="Factor de descuento global (división)"
                  title="Total Neto ÷ Factor"
                  value={globalFactorInput}
                  onChange={(e) => setGlobalFactorInput(e.target.value)}
                  className="caudal-kpi-num w-16 rounded border border-[#D9C7B5] bg-white px-1.5 py-0.5 text-right text-xs font-bold text-[#8C5A32] focus:border-[#8C5A32] focus:outline-none dark:border-amber-700 dark:bg-zinc-950 dark:text-amber-300"
                />
              </label>
            </>
          )}
        </div>
      </section>

      {/* Main Workspace Grid: 2 columnas en escritorio para Cotizador (~65% árbol / ~35% resumen sticky) */}
      <div
        className={
          isCatalogMode
            ? 'space-y-4'
            : 'grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,65%)_minmax(0,35%)] lg:items-start'
        }
      >
      <section className="rounded-2xl border border-[#E3E1DA] bg-white p-3 sm:p-3.5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        {isLoading && modulos.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-zinc-500">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
            <span>Cargando módulos desde COSTO_MODULACION...</span>
          </div>
        ) : filteredModulos.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                {modulos.length === 0
                  ? 'Aún no hay módulos guardados en COSTO_MODULACION'
                  : 'No hay módulos que coincidan con el filtro'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {isCatalogMode
                  ? 'Importa un Excel (.xlsx), CSV o PDF desde tu equipo o directamente desde Google Drive para guardar el primer módulo.'
                  : 'Gestiona e importa módulos desde Base de Datos > Modulación.'}
              </p>
            </div>
            {isCatalogMode ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer dark:bg-emerald-500 dark:text-emerald-950"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Importar Excel / CSV / PDF</span>
              </button>
            ) : (
              onGoToCatalogManager && (
                <button
                  type="button"
                  onClick={onGoToCatalogManager}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                >
                  <Database className="h-3.5 w-3.5" />
                  <span>Ir a Base de Datos &gt; Modulación</span>
                </button>
              )
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {(() => {
              const renderThumbnailBox = (
                url: string | undefined,
                altLabel: string,
                descripcion: string,
                anchoLabel: string,
                dimLabel: string,
                sizeClass = 'h-28 w-28 sm:h-32 sm:w-32'
              ) => (
                <div className="flex flex-col items-center gap-2 shrink-0">
                  {url ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewImage({
                          url,
                          codigo: altLabel,
                          descripcion,
                          dimensiones: dimLabel || undefined,
                        })
                      }
                      onMouseEnter={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setHoverPreview({
                          url,
                          codigo: altLabel,
                          x: Math.min(window.innerWidth - 280, rect.right + 14),
                          y: Math.max(
                            16,
                            Math.min(window.innerHeight - 300, rect.top - 40)
                          ),
                        });
                      }}
                      onMouseLeave={() => setHoverPreview(null)}
                      title="Clic para ampliar imagen"
                      className={`group relative flex ${sizeClass} items-center justify-center overflow-hidden rounded-xl border border-[#E5E7EB] bg-white transition-all hover:border-emerald-500/70 dark:border-zinc-700 dark:bg-zinc-950 cursor-zoom-in`}
                    >
                      <ResilientImage
                        src={url}
                        alt={altLabel}
                        className="h-full w-full object-contain p-1.5 transition-transform duration-200 group-hover:scale-105"
                        fallback={<ImageIcon className="h-7 w-7 text-zinc-300" />}
                      />
                      <span className="pointer-events-none absolute bottom-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900/65 text-white opacity-0 transition-opacity group-hover:opacity-100">
                        <ZoomIn className="h-3 w-3" />
                      </span>
                    </button>
                  ) : (
                    <div
                      className={`flex ${sizeClass} items-center justify-center rounded-xl border border-dashed border-[#D1D5DB] bg-[#F8FAFC] dark:border-zinc-700 dark:bg-zinc-950`}
                    >
                      <ImageIcon className="h-7 w-7 text-zinc-300 dark:text-zinc-600" />
                    </div>
                  )}
                  {anchoLabel && (
                    <span className="caudal-kpi-num rounded-md border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-bold leading-none text-slate-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 whitespace-nowrap">
                      {anchoLabel}
                    </span>
                  )}
                </div>
              );

              const renderModuleDetailsRow = (
                m: CostoModuloRecord,
                hideThumb: boolean
              ) => {
                const key = rowKeyOf(m);
                const isExpanded = Boolean(expandedRows[key]);
                const isSelected = Boolean(selectedRows[key]);
                const qty = isSelected ? quantities[key] ?? 0 : 0;
                const unitConFactor =
                  globalFactor > 0 ? m.importeNeto / globalFactor : m.importeNeto;
                const subtotalNeto = m.importeNeto * qty;
                const subtotalConFactor = unitConFactor * qty;
                const comps = m.componentes ?? [];
                const dimLabel = formatDimensionesAHD(m.dimensiones);
                const anchoBadge = extractAnchoMm(m.dimensiones, m.codigo);

                const handleToggleRow = (checked: boolean) => {
                  setSelectedRows((prev) => ({
                    ...prev,
                    [key]: checked,
                  }));
                  setQuantities((prev) => {
                    if (!checked) {
                      return { ...prev, [key]: 0 };
                    }
                    const curr = prev[key] ?? 0;
                    return { ...prev, [key]: curr > 0 ? curr : 1 };
                  });
                };

                return (
                  <div
                    key={key}
                    className={`transition-colors ${
                      !isCatalogMode && isSelected
                        ? 'bg-emerald-50/45 dark:bg-emerald-950/20'
                        : 'bg-white hover:bg-[#F9FAFB] dark:bg-zinc-900 dark:hover:bg-zinc-800/35'
                    }`}
                  >
                    <div className="flex flex-col gap-2.5 px-3 py-2.5 xl:flex-row xl:items-center xl:gap-3">
                      {/* Left controls + optional thumbnail (only for independent modules) */}
                      <div className="flex items-start gap-2 xl:items-center shrink-0">
                        {!isCatalogMode && (
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => handleToggleRow(e.target.checked)}
                            aria-label={`Seleccionar módulo ${m.codigo}`}
                            className="mt-1 xl:mt-0 h-4 w-4 rounded border-zinc-300 accent-emerald-700 cursor-pointer dark:border-zinc-600 dark:accent-emerald-400"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRows((prev) => ({
                              ...prev,
                              [key]: !prev[key],
                            }))
                          }
                          aria-expanded={isExpanded}
                          title={
                            comps.length > 0
                              ? `Ver ${comps.length} pieza(s) incluida(s)`
                              : 'Sin piezas desglosadas'
                          }
                          className="mt-0.5 xl:mt-0 rounded p-1 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>
                        {!hideThumb &&
                          renderThumbnailBox(
                            m.imagenUrl,
                            m.codigo,
                            m.descripcion,
                            anchoBadge,
                            dimLabel,
                            'h-20 w-20 sm:h-22 sm:w-22'
                          )}
                      </div>

                      {/* Middle info (tighter spacing, higher contrast & legibility) */}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-mono text-[15px] font-bold tracking-tight text-slate-950 dark:text-white">
                            {m.codigo}
                          </span>
                          {hideThumb && anchoBadge && (
                            <span className="caudal-kpi-num rounded border border-[#CBD5E1] bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] font-bold text-slate-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 whitespace-nowrap">
                              {anchoBadge}
                            </span>
                          )}
                          {dimLabel && (
                            <span className="caudal-kpi-num text-xs font-semibold text-slate-700 dark:text-zinc-200 whitespace-nowrap">
                              {dimLabel}
                            </span>
                          )}
                          {formatFechaCreacion(m.fechaCreacion) && (
                            <span className="caudal-kpi-num rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                              {formatFechaCreacion(m.fechaCreacion)}
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] font-medium leading-snug text-slate-900 dark:text-zinc-100">
                          {m.descripcion}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11.5px] text-slate-600 dark:text-zinc-400">
                          <span>{comps.length} pieza(s)</span>
                          {m.volumenTotalM3 > 0 && (
                            <span className="caudal-kpi-num inline-flex items-center gap-1 font-medium text-slate-700 dark:text-zinc-300">
                              <Box className="h-3.5 w-3.5 text-slate-400 dark:text-zinc-500" aria-hidden="true" />
                              {fmtNum(m.volumenTotalM3, 3)} m³
                            </span>
                          )}
                          {m.pesoTotalKg > 0 && (
                            <span className="caudal-kpi-num inline-flex items-center gap-1 font-medium text-slate-700 dark:text-zinc-300">
                              <Weight className="h-3.5 w-3.5 text-slate-400 dark:text-zinc-500" aria-hidden="true" />
                              {fmtNum(m.pesoTotalKg, 2)} kg
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Right numeric / action cluster */}
                      {!isCatalogMode ? (
                        <div className="grid grid-cols-3 items-center gap-2 border-t border-[#F1F5F9] pt-2 xl:grid-cols-[86px_74px_102px] xl:gap-2.5 xl:border-t-0 xl:pt-0 shrink-0 dark:border-zinc-800">
                          <div className="text-left xl:text-right">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                              Neto unit.
                            </p>
                            <p className="caudal-kpi-num text-[13px] font-bold text-slate-950 dark:text-white">
                              {fmtNum(m.importeNeto, 2)} €
                            </p>
                          </div>

                          <div className="flex flex-col items-center">
                            <span className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                              Cant.
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              disabled={!isSelected}
                              aria-label={`Cantidad para ${m.codigo}`}
                              title={
                                isSelected
                                  ? `Cantidad de ${m.codigo}`
                                  : 'Marca la casilla del módulo para habilitar la cantidad'
                              }
                              value={!isSelected || qty === 0 ? '' : qty}
                              placeholder={isSelected ? '1' : '—'}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const nextVal =
                                  raw === ''
                                    ? 0
                                    : Math.max(0, Number(raw) || 0);
                                setQuantities((prev) => ({
                                  ...prev,
                                  [key]: nextVal,
                                }));
                              }}
                              className="caudal-kpi-num w-[68px] rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 text-center text-[13px] font-bold text-slate-950 focus:border-emerald-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-white dark:disabled:bg-zinc-800/70 dark:disabled:text-zinc-500"
                            />
                          </div>

                          <div className="text-right">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                              Subtotal
                            </p>
                            {isSelected && qty > 0 ? (
                              <div className="caudal-kpi-num leading-tight">
                                <div className="text-[13px] font-bold text-slate-950 dark:text-white">
                                  {fmtNum(subtotalNeto, 2)} €
                                </div>
                                <div className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                                  {fmtNum(subtotalConFactor, 2)} € desc.
                                </div>
                              </div>
                            ) : (
                              <span className="caudal-kpi-num text-xs text-slate-400">
                                —
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F1F5F9] pt-2 xl:border-t-0 xl:pt-0 xl:justify-end shrink-0 dark:border-zinc-800">
                          <div className="text-left xl:text-right min-w-[84px]">
                            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                              Neto unit.
                            </p>
                            <p className="caudal-kpi-num text-[13px] font-bold text-slate-950 dark:text-white">
                              {fmtNum(m.importeNeto, 2)} €
                            </p>
                          </div>
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenFamilyModal(m)}
                              title={
                                m.familiaId
                                  ? 'Cambiar categoría o familia'
                                  : 'Asignar categoría o familia'
                              }
                              className="rounded-md border border-transparent p-1.5 text-slate-500 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-300 cursor-pointer"
                            >
                              <Layers className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(m)}
                              title="Editar módulo"
                              className="rounded-md border border-transparent p-1.5 text-slate-500 hover:border-slate-200 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenMove(m)}
                              title="Trasladar a otra línea"
                              className="rounded-md border border-transparent p-1.5 text-slate-500 hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/50 dark:hover:text-blue-300 cursor-pointer"
                            >
                              <ArrowRightLeft className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(m)}
                              title="Eliminar módulo"
                              className="rounded-md border border-transparent p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {isExpanded && (
                      <div className="border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950/50">
                        <div className="rounded-lg border border-[#E5E7EB] bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                          <p className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                            Referencia de piezas incluidas en {m.codigo} (unidad cotizable completa)
                          </p>
                          {comps.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              No hay piezas desglosadas registradas para este módulo.
                            </p>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-[11px]">
                                <thead className="border-b border-[#ECEAE3] text-slate-500 dark:border-zinc-800">
                                  <tr>
                                    <th className="py-1.5 pr-3">Código</th>
                                    <th className="py-1.5 pr-3">Dimensiones</th>
                                    <th className="py-1.5 pr-3">Descripción</th>
                                    <th className="py-1.5 pr-3 text-right">Cant.</th>
                                    <th className="py-1.5 pr-3 text-right">Peso (kg)</th>
                                    <th className="py-1.5 pr-3 text-right">Vol. (m³)</th>
                                    <th className="py-1.5 pr-3 text-right">Bultos</th>
                                    <th className="py-1.5 text-right">Neto ref.</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#F2F0EA] dark:divide-zinc-800/70">
                                  {comps.map((c) => (
                                    <tr key={c.id}>
                                      <td className="py-1.5 pr-3 font-mono font-semibold text-slate-800 dark:text-zinc-200">
                                        {c.codigo}
                                      </td>
                                      <td className="caudal-kpi-num py-1.5 pr-3 text-slate-500 dark:text-zinc-400">
                                        {formatDimensionesAHD(c.dimensiones) || '—'}
                                      </td>
                                      <td className="py-1.5 pr-3 text-slate-700 dark:text-zinc-300">
                                        {c.descripcion}
                                      </td>
                                      <td className="caudal-kpi-num py-1.5 pr-3 text-right">
                                        {c.cantidad}
                                      </td>
                                      <td className="caudal-kpi-num py-1.5 pr-3 text-right">
                                        {fmtNum(c.pesoKg, 3)}
                                      </td>
                                      <td className="caudal-kpi-num py-1.5 pr-3 text-right">
                                        {fmtNum(c.volumenM3, 4)}
                                      </td>
                                      <td className="caudal-kpi-num py-1.5 pr-3 text-right">
                                        {fmtNum(c.bultos, 0)}
                                      </td>
                                      <td className="caudal-kpi-num py-1.5 text-right">
                                        {c.importeNeto ? fmtNum(c.importeNeto, 2) : '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              };

              // Reusable renderer for families + independent modules sorted DESC by width (mm)
              const renderLeafGroups = (
                items: CostoModuloRecord[],
                scopeKey: string,
                catStyle: (typeof CATEGORIA_STYLE_MAP)[CategoriaModulo]
              ) => {
                const famMap = new Map<
                  string,
                  {
                    familiaId: string;
                    familiaNombre: string;
                    familiaImagenUrl?: string;
                    items: CostoModuloRecord[];
                  }
                >();
                const independents: CostoModuloRecord[] = [];

                items.forEach((m) => {
                  const fid = m.familiaId?.trim();
                  if (!fid) {
                    independents.push(m);
                    return;
                  }
                  const existing = famMap.get(fid);
                  const nombre = m.familiaNombre?.trim() || fid;
                  const img = m.familiaImagenUrl || m.imagenUrl;
                  if (existing) {
                    existing.items.push(m);
                    if (!existing.familiaImagenUrl && img) {
                      existing.familiaImagenUrl = img;
                    }
                  } else {
                    famMap.set(fid, {
                      familiaId: fid,
                      familiaNombre: nombre,
                      ...(img ? { familiaImagenUrl: img } : {}),
                      items: [m],
                    });
                  }
                });

                const familyGroups = Array.from(famMap.values())
                  .map((g) => ({
                    ...g,
                    items: g.items.slice().sort(compareModulesByWidthDesc),
                  }))
                  .sort((a, b) =>
                    a.familiaNombre.localeCompare(b.familiaNombre, 'es', {
                      sensitivity: 'base',
                    })
                  );
                const sortedIndependents = independents
                  .slice()
                  .sort(compareModulesByWidthDesc);

                return (
                  <div className="space-y-2.5">
                    {familyGroups.map((group) => {
                      const famKey = `${scopeKey}::${group.familiaId}`;
                      const famExpanded =
                        forceExpandMatches || Boolean(expandedFamilies[famKey]);
                      const famSelectedCount = group.items.filter((m) =>
                        Boolean(selectedRows[rowKeyOf(m)])
                      ).length;
                      const familyAncho = buildFamilyAnchoLabel(group.items);
                      const isMulti = group.items.length > 1;

                      return (
                        <div
                          key={famKey}
                          className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white dark:border-zinc-700 dark:bg-zinc-900"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedFamilies((prev) => ({
                                ...prev,
                                [famKey]: !prev[famKey],
                              }))
                            }
                            aria-expanded={famExpanded}
                            className={`flex w-full flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:opacity-95 cursor-pointer ${catStyle.familyTint}`}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              {famExpanded ? (
                                <ChevronDown className="h-4 w-4 shrink-0 text-slate-600 dark:text-zinc-300" />
                              ) : (
                                <ChevronRight className="h-4 w-4 shrink-0 text-slate-600 dark:text-zinc-300" />
                              )}
                              {!famExpanded && (
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#E5E7EB] bg-white dark:border-zinc-700 dark:bg-zinc-950">
                                  {group.familiaImagenUrl ? (
                                    <ResilientImage
                                      src={group.familiaImagenUrl}
                                      alt={group.familiaNombre}
                                      className="h-full w-full object-contain p-0.5"
                                      fallback={
                                        <Layers className="h-4 w-4 text-slate-400" />
                                      }
                                    />
                                  ) : (
                                    <Layers className="h-4 w-4 text-slate-400" />
                                  )}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                                    {group.familiaNombre}
                                  </span>
                                  <span
                                    className={`caudal-kpi-num rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${catStyle.badge}`}
                                  >
                                    {group.items.length}{' '}
                                    {group.items.length === 1
                                      ? 'opción'
                                      : 'opciones'}
                                  </span>
                                  {!famExpanded && familyAncho && (
                                    <span className="caudal-kpi-num rounded bg-white/80 px-1.5 py-0.5 text-[10.5px] font-bold text-slate-700 dark:bg-zinc-900/70 dark:text-zinc-200">
                                      {familyAncho}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {!isCatalogMode && famSelectedCount > 0 && (
                              <span className="caudal-kpi-num rounded-md bg-emerald-700 px-1.5 py-0.5 text-[10.5px] font-semibold text-white dark:bg-emerald-500 dark:text-emerald-950">
                                {famSelectedCount} selecc.
                              </span>
                            )}
                          </button>

                          {famExpanded && (
                            <div className="flex flex-col border-t border-[#E5E7EB] md:flex-row dark:border-zinc-700">
                              <div className="flex items-center justify-center border-b border-[#E5E7EB] bg-[#F8FAFC] p-3 md:w-36 lg:w-40 md:shrink-0 md:border-b-0 md:border-r dark:border-zinc-700 dark:bg-zinc-950/40">
                                {renderThumbnailBox(
                                  group.familiaImagenUrl,
                                  group.familiaNombre,
                                  `${group.items.length} ${group.items.length === 1 ? 'variante' : 'variantes'}`,
                                  familyAncho,
                                  '',
                                  isMulti
                                    ? 'h-24 w-24 sm:h-28 sm:w-28'
                                    : 'h-20 w-20 sm:h-24 sm:w-24'
                                )}
                              </div>

                              <div className="min-w-0 flex-1 divide-y divide-[#E5E7EB] dark:divide-zinc-800">
                                {group.items.map((m) =>
                                  renderModuleDetailsRow(m, true)
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {familyGroups.length > 0 && sortedIndependents.length > 0 && (
                      <p className="px-1 pt-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                        Módulos independientes ({sortedIndependents.length})
                      </p>
                    )}

                    {sortedIndependents.map((m) => (
                      <div
                        key={`ind::${rowKeyOf(m)}`}
                        className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white dark:border-zinc-700 dark:bg-zinc-900"
                      >
                        {renderModuleDetailsRow(m, false)}
                      </div>
                    ))}
                  </div>
                );
              };

              // Build hierarchical indented tree (NO visible numbering):
              // Línea -> Nivel 1 -> Nivel 2 (opcional) -> Nivel 3 (opcional) -> Familia -> Módulos (ancho desc)
              interface Nivel3Bucket {
                label: string;
                items: CostoModuloRecord[];
              }
              interface Nivel2Bucket {
                label: string;
                directItems: CostoModuloRecord[];
                nivel3Map: Map<string, Nivel3Bucket>;
              }
              interface Nivel1Bucket {
                label: string;
                categoriaBase: CategoriaModulo;
                items: CostoModuloRecord[];
                directItems: CostoModuloRecord[];
                nivel2Map: Map<string, Nivel2Bucket>;
              }

              const lineMap = new Map<string, Map<string, Nivel1Bucket>>();
              const hNodes = hierarchyConfig.nodes;

              filteredModulos.forEach((m) => {
                const lineaKey = sanitizeLineaName(
                  m.linea || DEFAULT_LINEA_MODULACION
                );
                const path = resolveModuleHierarchyPath(m, hNodes);
                let n1Map = lineMap.get(lineaKey);
                if (!n1Map) {
                  n1Map = new Map<string, Nivel1Bucket>();
                  lineMap.set(lineaKey, n1Map);
                }
                let n1Bucket = n1Map.get(path.nivel1);
                if (!n1Bucket) {
                  n1Bucket = {
                    label: path.nivel1,
                    categoriaBase: path.categoriaBase,
                    items: [],
                    directItems: [],
                    nivel2Map: new Map(),
                  };
                  n1Map.set(path.nivel1, n1Bucket);
                }
                n1Bucket.items.push(m);

                if (path.nivel2) {
                  let n2Bucket = n1Bucket.nivel2Map.get(path.nivel2);
                  if (!n2Bucket) {
                    n2Bucket = {
                      label: path.nivel2,
                      directItems: [],
                      nivel3Map: new Map(),
                    };
                    n1Bucket.nivel2Map.set(path.nivel2, n2Bucket);
                  }
                  if (path.nivel3) {
                    let n3Bucket = n2Bucket.nivel3Map.get(path.nivel3);
                    if (!n3Bucket) {
                      n3Bucket = { label: path.nivel3, items: [] };
                      n2Bucket.nivel3Map.set(path.nivel3, n3Bucket);
                    }
                    n3Bucket.items.push(m);
                  } else {
                    n2Bucket.directItems.push(m);
                  }
                } else {
                  n1Bucket.directItems.push(m);
                }
              });

              const orderedLineas = Array.from(lineMap.keys()).sort((a, b) =>
                a.localeCompare(b, 'es', { sensitivity: 'base' })
              );

              return orderedLineas.map((lineaKey) => {
                const n1Map = lineMap.get(lineaKey)!;
                const lineItems: CostoModuloRecord[] = [];
                n1Map.forEach((b) => lineItems.push(...b.items));
                const lineExpanded =
                  forceExpandMatches || Boolean(expandedLineas[lineaKey]);
                const lineSelectedCount = lineItems.filter((m) =>
                  Boolean(selectedRows[rowKeyOf(m)])
                ).length;

                const orderedNivel1 = Array.from(n1Map.values()).sort(
                  (a, b) =>
                    getNodeOrderIndex(hNodes, 1, a.label) -
                      getNodeOrderIndex(hNodes, 1, b.label) ||
                    a.label.localeCompare(b.label, 'es', { sensitivity: 'base' })
                );

                return (
                  <div
                    key={`linea::${lineaKey}`}
                    className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    {/* Línea — cabecera gris neutra */}
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedLineas((prev) => ({
                          ...prev,
                          [lineaKey]: !prev[lineaKey],
                        }))
                      }
                      aria-expanded={lineExpanded}
                      className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-transparent bg-[#F8FAFC] px-4 py-3 text-left transition-colors hover:bg-[#F1F5F9] dark:bg-zinc-800/80 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        {lineExpanded ? (
                          <ChevronDown className="h-4 w-4 text-slate-600 dark:text-zinc-300 shrink-0" />
                        ) : (
                          <ChevronRight className="h-4 w-4 text-slate-600 dark:text-zinc-300 shrink-0" />
                        )}
                        <FolderOpen className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span className="font-display text-sm font-bold tracking-wide text-slate-900 dark:text-zinc-100">
                          {lineaKey}
                        </span>
                        <span className="caudal-kpi-num rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
                          {lineItems.length}{' '}
                          {lineItems.length === 1 ? 'módulo' : 'módulos'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {!isCatalogMode && lineSelectedCount > 0 && (
                          <span className="caudal-kpi-num rounded-md bg-emerald-700 px-2 py-0.5 text-[11px] font-semibold text-white dark:bg-emerald-500 dark:text-emerald-950">
                            {lineSelectedCount} selecc.
                          </span>
                        )}
                      </div>
                    </button>

                    {lineExpanded && (
                      <div className="space-y-3 border-t border-[#E5E7EB] bg-white p-3 sm:p-4 dark:border-zinc-700 dark:bg-zinc-900">
                        {orderedNivel1.map((n1) => {
                          const n1Key = `${lineaKey}::n1::${n1.label}`;
                          const n1Expanded =
                            forceExpandMatches ||
                            Boolean(expandedCategorias[n1Key]);
                          const catStyle =
                            CATEGORIA_STYLE_MAP[n1.categoriaBase];
                          const n1SelectedCount = n1.items.filter((m) =>
                            Boolean(selectedRows[rowKeyOf(m)])
                          ).length;

                          const orderedNivel2 = Array.from(
                            n1.nivel2Map.values()
                          ).sort(
                            (a, b) =>
                              getNodeOrderIndex(hNodes, 2, a.label, n1.label) -
                                getNodeOrderIndex(hNodes, 2, b.label, n1.label) ||
                              a.label.localeCompare(b.label, 'es', {
                                sensitivity: 'base',
                              })
                          );

                          return (
                            <div
                              key={n1Key}
                              className={`overflow-hidden rounded-xl border border-l-4 ${catStyle.wrapper} ${catStyle.accentLeft}`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCategorias((prev) => ({
                                    ...prev,
                                    [n1Key]: !prev[n1Key],
                                  }))
                                }
                                aria-expanded={n1Expanded}
                                className={`flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${catStyle.header}`}
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  {n1Expanded ? (
                                    <ChevronDown
                                      className={`h-4 w-4 shrink-0 ${catStyle.icon}`}
                                    />
                                  ) : (
                                    <ChevronRight
                                      className={`h-4 w-4 shrink-0 ${catStyle.icon}`}
                                    />
                                  )}
                                  <CategoryIcon
                                    categoria={n1.categoriaBase}
                                    className={`h-4 w-4 shrink-0 ${catStyle.icon}`}
                                  />
                                  <span className="text-[13px] font-bold">
                                    {n1.label}
                                  </span>
                                  <span
                                    className={`caudal-kpi-num rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold ${catStyle.badge}`}
                                  >
                                    {n1.items.length}{' '}
                                    {n1.items.length === 1
                                      ? 'módulo'
                                      : 'módulos'}
                                  </span>
                                </div>

                                {!isCatalogMode && n1SelectedCount > 0 && (
                                  <span className="caudal-kpi-num rounded-md bg-emerald-700 px-1.5 py-0.5 text-[10.5px] font-semibold text-white dark:bg-emerald-500 dark:text-emerald-950">
                                    {n1SelectedCount} selecc.
                                  </span>
                                )}
                              </button>

                              {n1Expanded && (
                                <div className="space-y-2.5 border-t border-[#E5E7EB] bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/95">
                                  {/* Subniveles con sangría visual (sin numeración) */}
                                  {orderedNivel2.map((n2) => {
                                    const n2Key = `${n1Key}::n2::${n2.label}`;
                                    const n2Expanded =
                                      forceExpandMatches ||
                                      Boolean(expandedCategorias[n2Key]);
                                    const n2Items: CostoModuloRecord[] = [
                                      ...n2.directItems,
                                    ];
                                    n2.nivel3Map.forEach((b) =>
                                      n2Items.push(...b.items)
                                    );
                                    const n2SelectedCount = n2Items.filter(
                                      (m) => Boolean(selectedRows[rowKeyOf(m)])
                                    ).length;

                                    const orderedNivel3 = Array.from(
                                      n2.nivel3Map.values()
                                    ).sort(
                                      (a, b) =>
                                        getNodeOrderIndex(hNodes, 3, a.label) -
                                          getNodeOrderIndex(
                                            hNodes,
                                            3,
                                            b.label
                                          ) ||
                                        a.label.localeCompare(b.label, 'es', {
                                          sensitivity: 'base',
                                        })
                                    );

                                    return (
                                      <div
                                        key={n2Key}
                                        className="ml-2 border-l-2 border-[#E5E7EB] pl-3 dark:border-zinc-700"
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedCategorias((prev) => ({
                                              ...prev,
                                              [n2Key]: !prev[n2Key],
                                            }))
                                          }
                                          aria-expanded={n2Expanded}
                                          className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-left transition-colors hover:bg-[#F1F5F9] dark:border-zinc-700 dark:bg-zinc-800/60 dark:hover:bg-zinc-800 cursor-pointer"
                                        >
                                          <div className="flex flex-wrap items-center gap-2">
                                            {n2Expanded ? (
                                              <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                                            ) : (
                                              <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                                            )}
                                            <span className="text-xs font-bold text-slate-800 dark:text-zinc-100">
                                              {n2.label}
                                            </span>
                                            <span className="caudal-kpi-num rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 border border-[#E5E7EB] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300">
                                              {n2Items.length}
                                            </span>
                                          </div>
                                          {!isCatalogMode &&
                                            n2SelectedCount > 0 && (
                                              <span className="caudal-kpi-num rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                                {n2SelectedCount} selecc.
                                              </span>
                                            )}
                                        </button>

                                        {n2Expanded && (
                                          <div className="mt-2 space-y-2">
                                            {orderedNivel3.map((n3) => {
                                              const n3Key = `${n2Key}::n3::${n3.label}`;
                                              const n3Expanded =
                                                forceExpandMatches ||
                                                Boolean(
                                                  expandedCategorias[n3Key]
                                                );
                                              const n3SelectedCount =
                                                n3.items.filter((m) =>
                                                  Boolean(
                                                    selectedRows[rowKeyOf(m)]
                                                  )
                                                ).length;

                                              return (
                                                <div
                                                  key={n3Key}
                                                  className="ml-3 border-l-2 border-[#E5E7EB] pl-3 dark:border-zinc-700/80"
                                                >
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setExpandedCategorias(
                                                        (prev) => ({
                                                          ...prev,
                                                          [n3Key]:
                                                            !prev[n3Key],
                                                        })
                                                      )
                                                    }
                                                    aria-expanded={n3Expanded}
                                                    className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 py-1.5 text-left transition-colors hover:bg-[#F8FAFC] dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800/70 cursor-pointer"
                                                  >
                                                    <div className="flex flex-wrap items-center gap-2">
                                                      {n3Expanded ? (
                                                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                                                      ) : (
                                                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                                                      )}
                                                      <span className="text-xs font-semibold text-slate-700 dark:text-zinc-200">
                                                        {n3.label}
                                                      </span>
                                                      <span className="caudal-kpi-num rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                                                        {n3.items.length}
                                                      </span>
                                                    </div>
                                                    {!isCatalogMode &&
                                                      n3SelectedCount > 0 && (
                                                        <span className="caudal-kpi-num rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                                          {n3SelectedCount}{' '}
                                                          selecc.
                                                        </span>
                                                      )}
                                                  </button>
                                                  {n3Expanded && (
                                                    <div className="mt-2">
                                                      {renderLeafGroups(
                                                        n3.items,
                                                        n3Key,
                                                        catStyle
                                                      )}
                                                    </div>
                                                  )}
                                                </div>
                                              );
                                            })}

                                            {n2.directItems.length > 0 &&
                                              renderLeafGroups(
                                                n2.directItems,
                                                `${n2Key}::direct`,
                                                catStyle
                                              )}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}

                                  {/* Módulos/familias asignados directamente al Nivel 1 */}
                                  {n1.directItems.length > 0 &&
                                    renderLeafGroups(
                                      n1.directItems,
                                      `${n1Key}::direct`,
                                      catStyle
                                    )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              });
            })()}
          </div>
        )}
      </section>

      {/* Right Sticky Summary Sidebar (solo en modo Cotizador) */}
      {!isCatalogMode && (
        <aside
          aria-label="Resumen lateral de cotización"
          className="lg:sticky lg:top-20 rounded-2xl border border-[#DCDAD3] bg-white p-4 sm:p-5 shadow-2xs dark:border-zinc-700 dark:bg-zinc-900 space-y-4"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#ECEAE3] pb-3 dark:border-zinc-800">
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Resumen de cotización
              </h2>
              <p className="caudal-kpi-num text-xs font-medium text-slate-500 dark:text-zinc-400">
                {quotedSummary.totalUnidades} u. · {quotedSummary.totalModulos}{' '}
                {quotedSummary.totalModulos === 1 ? 'módulo' : 'módulos'}
              </p>
            </div>
            {Object.values(selectedRows).some(Boolean) && (
              <button
                type="button"
                onClick={handleClearQuoter}
                className="rounded-md border border-[#DCDAD3] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-red-50 hover:border-red-200 hover:text-red-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-red-950/40 dark:hover:text-red-300 cursor-pointer"
              >
                Limpiar
              </button>
            )}
          </div>

          {/* Lista de seleccionados */}
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Seleccionados
            </p>
            {quotedSummary.selectedDetails.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D1D5DB] bg-[#F8FAFC] px-3 py-5 text-center text-[13px] text-slate-500 dark:border-zinc-700 dark:bg-zinc-950/40 dark:text-zinc-400">
                Marca los módulos en el árbol para armar tu cotización.
              </div>
            ) : (
              <ul className="max-h-[300px] divide-y divide-[#F1F5F9] overflow-y-auto rounded-xl border border-[#E5E7EB] bg-[#FAFAFA] dark:divide-zinc-800 dark:border-zinc-700 dark:bg-zinc-950/40">
                {quotedSummary.selectedDetails.map((item) => (
                  <li
                    key={item.key}
                    className="flex items-start justify-between gap-2.5 px-3 py-2.5 text-[13px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="caudal-kpi-num rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-bold text-emerald-900 dark:bg-emerald-900/60 dark:text-emerald-200">
                          {item.qty}×
                        </span>
                        <span className="font-mono text-[13px] font-bold text-slate-900 dark:text-zinc-100 truncate">
                          {item.codigo}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-600 dark:text-zinc-400">
                        {item.descripcion}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="caudal-kpi-num text-[13px] font-bold text-slate-900 dark:text-zinc-100">
                        {fmtNum(item.subtotalNeto, 2)} €
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUncheckItem(item.key)}
                        aria-label={`Quitar ${item.codigo}`}
                        title={`Quitar ${item.codigo}`}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-300 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Metros Lineales por categoría */}
          <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3.5 space-y-2.5 dark:border-zinc-700 dark:bg-zinc-950/40">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
              <Ruler className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <span>Metros Lineales</span>
            </div>
            <div className="space-y-2 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-emerald-800 dark:text-emerald-300">
                  <CategoryIcon categoria="Módulos bajos" className="h-4 w-4" />
                  <span>Módulos bajos</span>
                </span>
                <span className="caudal-kpi-num font-bold text-slate-900 dark:text-zinc-100">
                  {fmtNum(quotedSummary.linearMeters.bajos, 2)} m l
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-indigo-800 dark:text-indigo-300">
                  <CategoryIcon categoria="Aéreos" className="h-4 w-4" />
                  <span>Aéreos</span>
                </span>
                <span className="caudal-kpi-num font-bold text-slate-900 dark:text-zinc-100">
                  {fmtNum(quotedSummary.linearMeters.aereos, 2)} m l
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 font-medium text-amber-800 dark:text-amber-300">
                  <CategoryIcon categoria="Columnas" className="h-4 w-4" />
                  <span>Columnas</span>
                </span>
                <span className="caudal-kpi-num font-bold text-slate-900 dark:text-zinc-100">
                  {fmtNum(quotedSummary.linearMeters.columnas, 2)} m l
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-2 dark:border-zinc-700">
                <span className="text-[13px] font-bold text-slate-800 dark:text-zinc-200">
                  Total mobiliario
                </span>
                <span className="caudal-kpi-num text-sm font-bold text-slate-950 dark:text-white">
                  {fmtNum(quotedSummary.linearMeters.total, 2)} m l
                </span>
              </div>
            </div>
          </div>

          {/* Totales financieros y físicos */}
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between text-[13px]">
              <span className="font-semibold text-slate-600 dark:text-zinc-400">
                Subtotal Neto
              </span>
              <span className="caudal-kpi-num text-base font-bold text-slate-950 dark:text-white">
                {fmtNum(quotedSummary.totalNeto, 2)} EUR
              </span>
            </div>
            <div className="flex items-baseline justify-between rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2.5 dark:border-emerald-800/70 dark:bg-emerald-950/35">
              <span className="text-[13px] font-bold text-emerald-800 dark:text-emerald-300">
                Neto ÷ {fmtNum(globalFactor, 2)}
              </span>
              <span className="caudal-kpi-num text-base font-bold text-emerald-800 dark:text-emerald-300">
                {fmtNum(quotedSummary.totalVenta, 2)} EUR
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 text-center">
              <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-2 dark:border-zinc-700 dark:bg-zinc-950/40">
                <p className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                  <Box className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>m³</span>
                </p>
                <p className="caudal-kpi-num mt-0.5 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {fmtNum(quotedSummary.totalM3, 3)}
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-2 dark:border-zinc-700 dark:bg-zinc-950/40">
                <p className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                  <Weight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>kg</span>
                </p>
                <p className="caudal-kpi-num mt-0.5 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {fmtNum(quotedSummary.totalKg, 2)}
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-2 dark:border-zinc-700 dark:bg-zinc-950/40">
                <p className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                  <Package className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Bultos</span>
                </p>
                <p className="caudal-kpi-num mt-0.5 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  {fmtNum(quotedSummary.totalBultos, 0)}
                </p>
              </div>
            </div>
          </div>

          {/* Botones de acción */}
          <div className="space-y-2 border-t border-[#ECEAE3] pt-3 dark:border-zinc-800">
            <button
              type="button"
              disabled={quotedSummary.exportRows.length === 0}
              onClick={() => void handleCopyRowsForExcel()}
              title="Copia AREA | COSTO (Neto EUR acumulado) | ORDEN (vacío) | VOLUMEN M³ | PESO KG"
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#D9C7B5] bg-[#FDF7F0] px-3 py-2 text-xs font-semibold text-[#8C5A32] hover:bg-amber-100/70 disabled:opacity-40 disabled:cursor-not-allowed dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-300 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copiar filas p/ Excel</span>
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('xlsx')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Exportar XLSX</span>
              </button>
            </div>
            {onSendToProforma && (
              <button
                type="button"
                disabled={quotedSummary.proformaItems.length === 0}
                onClick={() => {
                  onSendToProforma(quotedSummary.proformaItems);
                  handleClearQuoter();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed dark:bg-emerald-500 dark:text-emerald-950 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Enviar a Proformas</span>
              </button>
            )}
          </div>
        </aside>
      )}
      </div>

      {/* Edit / Import Modal */}
      {modalState && (
        <CostoModuloModal
          isOpen
          mode={modalState.mode}
          initialModulo={modalState.modulo}
          availableLineas={lineas}
          existingFamilias={existingFamilias}
          hierarchyNodes={hierarchyConfig.nodes}
          driveFolderImages={pendingImportFolderImages}
          importMeta={
            modalState.mode === 'import' && pendingImportQueue
              ? {
                  sourceFileName: pendingImportQueue.parsed.sourceFileName,
                  detectedEncoding: pendingImportQueue.parsed.detectedEncoding,
                  ...('codClienteListino' in pendingImportQueue.parsed
                    ? {
                        codClienteListino:
                          pendingImportQueue.parsed.codClienteListino || undefined,
                        fechaDocumento:
                          pendingImportQueue.parsed.fechaDocumento || undefined,
                        operatoreEmail:
                          pendingImportQueue.parsed.operatoreEmail || undefined,
                        imagenExtraidaPdf:
                          pendingImportQueue.parsed.imagenExtraidaPdf,
                        dettaglioPageNum:
                          pendingImportQueue.parsed.dettaglioPageNum,
                        totalPages: pendingImportQueue.parsed.totalPages,
                      }
                    : {}),
                  reparaciones: pendingImportQueue.parsed.reparaciones,
                  ivaIgnorado: pendingImportQueue.parsed.ivaIgnorado,
                  lineasIgnoradas: pendingImportQueue.parsed.lineasIgnoradas,
                  warnings: pendingImportQueue.parsed.warnings,
                  batchIndex: pendingImportQueue.index,
                  batchTotal: pendingImportQueue.parsed.modulos.length,
                }
              : null
          }
          isSaving={isSavingModal}
          saveError={modalError}
          onClose={() => {
            if (isSavingModal) return;
            setModalState(null);
            setPendingImportQueue(null);
          }}
          onSave={handleSaveModal}
        />
      )}

      {/* Move Line Modal */}
      {moveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[130] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
                Trasladar módulo {moveTarget.codigo}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Hoja origen: <strong className="font-mono text-zinc-800 dark:text-zinc-200">{moveTarget.linea}</strong>
              </p>
            </div>

            {moveError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{moveError}</span>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Línea / Hoja destino
                </label>
                <button
                  type="button"
                  onClick={() => setMoveUseCustom((prev) => !prev)}
                  className="text-[11px] font-semibold text-[#8C5A32] hover:underline dark:text-[#D59B69] cursor-pointer"
                >
                  {moveUseCustom ? 'Elegir existente' : '+ Nueva línea'}
                </button>
              </div>
              {moveUseCustom ? (
                <input
                  type="text"
                  value={moveCustomLinea}
                  onChange={(e) => setMoveCustomLinea(e.target.value)}
                  placeholder="Ej. BIJOU_LPL"
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              ) : (
                <select
                  value={moveDestinoSelect}
                  onChange={(e) => setMoveDestinoSelect(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {lineas
                    .filter((l) => l !== moveTarget.linea)
                    .map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                </select>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isMoving}
                onClick={() => setMoveTarget(null)}
                className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isMoving}
                onClick={() => void handleConfirmMove()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#8C5A32] disabled:opacity-50 dark:bg-[#C68B59] dark:text-zinc-950 cursor-pointer"
              >
                {isMoving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                )}
                <span>Trasladar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[130] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
              Eliminar módulo {deleteTarget.codigo}
            </h2>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Se eliminará permanentemente de la hoja <strong className="font-mono text-zinc-800 dark:text-zinc-200">{deleteTarget.linea}</strong> en COSTO_MODULACION y se registrará en BITACORA.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Eliminar</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Quick Family Reassign / Remove Modal */}
      {familyTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="costo-family-modal-title"
          className="fixed inset-0 z-[135] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-xl space-y-4 rounded-2xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="costo-family-modal-title"
                  className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100"
                >
                  Cambiar familia — {familyTarget.codigo}
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {familyTarget.familiaNombre
                    ? `Actualmente en: "${familyTarget.familiaNombre}"`
                    : 'Actualmente es un módulo independiente.'}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingFamily}
                onClick={() => setFamilyTarget(null)}
                aria-label="Cerrar modal de familia"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {familyModalError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{familyModalError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="costo-quick-nivel1"
                  className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                >
                  Grupo principal
                </label>
                <select
                  id="costo-quick-nivel1"
                  value={familyModalNivel1}
                  onChange={(e) => {
                    setFamilyModalNivel1(e.target.value);
                    setFamilyModalNivel2('');
                    setFamilyModalNivel3('');
                  }}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {getNivel1Options(hierarchyConfig.nodes).map((n) => (
                    <option key={n.id} value={n.label}>
                      {n.label}
                    </option>
                  ))}
                  {familyModalNivel1 &&
                    !getNivel1Options(hierarchyConfig.nodes).some(
                      (n) => n.label === familyModalNivel1
                    ) && (
                      <option value={familyModalNivel1}>
                        {familyModalNivel1}
                      </option>
                    )}
                </select>
              </div>
              <div>
                <label
                  htmlFor="costo-quick-nivel2"
                  className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                >
                  Subgrupo
                </label>
                <select
                  id="costo-quick-nivel2"
                  value={familyModalNivel2}
                  onChange={(e) => {
                    setFamilyModalNivel2(e.target.value);
                    setFamilyModalNivel3('');
                  }}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="">— Ninguno —</option>
                  {getNivel2Options(
                    hierarchyConfig.nodes,
                    familyModalNivel1
                  ).map((n) => (
                    <option key={n.id} value={n.label}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="costo-quick-nivel3"
                  className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                >
                  Subnivel
                </label>
                <select
                  id="costo-quick-nivel3"
                  value={familyModalNivel3}
                  disabled={!familyModalNivel2}
                  onChange={(e) => setFamilyModalNivel3(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:disabled:bg-zinc-800/70"
                >
                  <option value="">— Ninguno —</option>
                  {getNivel3Options(
                    hierarchyConfig.nodes,
                    familyModalNivel1,
                    familyModalNivel2
                  ).map((n) => (
                    <option key={n.id} value={n.label}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <CostoFamiliaPickerSection
              value={familyModalPicker}
              onChange={setFamilyModalPicker}
              existingFamilias={existingFamilias}
              currentModuleImageUrl={familyTarget.imagenUrl}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {familyTarget.familiaId ? (
                <button
                  type="button"
                  disabled={isSavingFamily}
                  onClick={() => void handleConfirmFamilyChange(true)}
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300 cursor-pointer"
                >
                  Quitar de familia
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSavingFamily}
                  onClick={() => setFamilyTarget(null)}
                  className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSavingFamily}
                  onClick={() => void handleConfirmFamilyChange(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50 dark:bg-cyan-500 dark:text-zinc-950 cursor-pointer"
                >
                  {isSavingFamily && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Guardar familia</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shared Hierarchy Editor Modal (solo Base de Datos) */}
      {isCatalogMode && (
        <ModulacionHierarchyEditorModal
          isOpen={isHierarchyEditorOpen}
          config={hierarchyConfig}
          isSaving={isSavingHierarchy}
          saveError={hierarchySaveError}
          onClose={() => {
            if (isSavingHierarchy) return;
            setIsHierarchyEditorOpen(false);
          }}
          onSave={handleSaveHierarchy}
        />
      )}

      {/* Google Drive Folder Browser Modal */}
      <CostoModulacionDriveBrowserModal
        isOpen={isDriveBrowserOpen}
        onClose={() => setIsDriveBrowserOpen(false)}
        onImported={({
          modulos: importedModulos,
          sourceFileName,
          folderImages,
        }) => {
          setIsDriveBrowserOpen(false);
          if (importedModulos.length === 0) return;
          setPendingImportFolderImages(folderImages);
          setPendingImportQueue({
            parsed: {
              modulos: importedModulos,
              catalogo: '',
              pedido: '',
              lineaDetectada: importedModulos[0].linea,
              detectedEncoding: 'xlsx',
              importeNetoRiepilogo: importedModulos[0].importeNeto,
              lineasIgnoradas: 0,
              ivaIgnorado: false,
              reparaciones: [],
              warnings: [],
              sourceFileName,
            },
            index: 0,
          });
          setModalError(null);
          setModalState({
            mode: 'import',
            modulo: importedModulos[0],
          });
        }}
      />

      {/* Desktop Hover Image Preview (non-clipped fixed overlay) */}
      {hoverPreview && !previewImage && (
        <div
          style={{ left: hoverPreview.x, top: hoverPreview.y }}
          className="pointer-events-none fixed z-[140] hidden w-64 overflow-hidden rounded-xl border border-[#DCDAD3] bg-white p-2 shadow-2xl lg:block dark:border-zinc-700 dark:bg-zinc-900"
        >
          <div className="flex h-56 w-full items-center justify-center rounded-lg bg-[#FAF9F6] dark:bg-zinc-950">
            <ResilientImage
              src={hoverPreview.url}
              alt={hoverPreview.codigo}
              className="h-full w-full object-contain p-1"
              fallback={<ImageIcon className="h-8 w-8 text-zinc-300" />}
            />
          </div>
          <p className="mt-1.5 text-center font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
            {hoverPreview.codigo}
          </p>
        </div>
      )}

      {/* Click-to-zoom Image Lightbox Modal */}
      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Vista previa de ${previewImage.codigo}`}
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-[150] flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#DCDAD3] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#ECEAE3] px-4 py-3 dark:border-zinc-800">
              <div className="min-w-0">
                <p className="font-mono text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  {previewImage.codigo}
                </p>
                {previewImage.dimensiones && (
                  <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                    {previewImage.dimensiones}
                  </p>
                )}
                <p className="truncate text-xs text-zinc-600 dark:text-zinc-300">
                  {previewImage.descripcion}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Cerrar vista previa"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex min-h-[280px] flex-1 items-center justify-center bg-[#FAF9F6] p-4 dark:bg-zinc-950">
              <ResilientImage
                src={previewImage.url}
                alt={previewImage.codigo}
                className="max-h-[68vh] w-full object-contain"
                fallback={<ImageIcon className="h-12 w-12 text-zinc-300" />}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
