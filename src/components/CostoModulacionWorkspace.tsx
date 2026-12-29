import {
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  Image as ImageIcon,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CategoriaModulo,
  CostoModulacionSendProformaItem,
  CostoModuloRecord,
  DEFAULT_CATEGORIA_MODULO,
  ModuloIconId,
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
  extractAnchoMmValue,
  extractExistingFamilias,
  fetchCostoModulacionCatalog,
  formatCotizacionRowsForClipboard,
  moveModuloLineInSheet,
  normalizeCategoriaModulo,
  ParsedDriveFolderResult,
  saveHierarchyConfigToSheet,
  saveModuloToSheet,
} from '../utils/costoModulacionCloudSync';
import {
  buildFamilyImageMap,
  classifyModuloFamilyAndSubfamily,
  resolveEffectiveModuloImageUrl,
  saveVisualizerModulesSnapshot,
} from '../utils/modulacionCatalogClassifier';
import {
  getNivel1Options,
  getNivel2Options,
  getNivel3Options,
  inferCategoriaFromNivel1,
  loadLocalHierarchy,
  resolveModuleHierarchyPath,
  saveLocalHierarchy,
} from '../utils/modulacionHierarchy';
import { getInMemoryAuthSession, logSecurityBitacora } from '../utils/securityApi';
import { CostoDriveBatchImportModal } from './CostoDriveBatchImportModal';
import {
  DeleteFamilyGroupModal,
  EditFamilyGroupModal,
  FamilyGroupActionTarget,
} from './CostoFamilyGroupModals';
import {
  CostoFamiliaPickerSection,
  DriveFolderImageOption,
  FamiliaPickerValue,
  resolveFamiliaFromPicker,
} from './CostoFamiliaPickerSection';
import { CostoModulacionDriveBrowserModal } from './CostoModulacionDriveBrowserModal';
import {
  CatalogFocusRequest,
  CostoCatalogSelector,
} from './CostoCatalogSelector';
import { CostoModulacionCatalogView } from './CostoModulacionCatalogView';
import { CostoModuloModal } from './CostoModuloModal';
import { resolveEffectiveModuloIcon } from './ModuloIcon';
import { ModulacionHierarchyEditorModal } from './ModulacionHierarchyEditorModal';
import { ResilientImage } from './ResilientImage';

interface CostoModulacionWorkspaceProps {
  mode?: 'quoter' | 'catalog';
  onBackToHub: () => void;
  onGoToCatalogManager?: () => void;
  onNotify: (text: string, isError?: boolean) => void;
  onSendToProforma?: (items: CostoModulacionSendProformaItem[]) => void;
}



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

function fmtNum(n: number, decimals = 2): string {
  return (Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function rowKeyOf(m: CostoModuloRecord): string {
  return `${m.linea}::${m.idModulo}`;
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
  const [globalFactorInput, setGlobalFactorInput] = useState<string>(
    () => persistedInit?.globalFactorInput ?? String(DEFAULT_FACTOR_MODULACION)
  );

  const [selectedRows, setSelectedRows] = useState<Record<string, boolean>>(
    () => persistedInit?.selectedRows ?? {}
  );
  const [quantities, setQuantities] = useState<Record<string, number>>(
    () => persistedInit?.quantities ?? {}
  );
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    codigo: string;
    descripcion: string;
    dimensiones?: string;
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

  // Google Drive folder browser & batch folder import modals
  const [isDriveBrowserOpen, setIsDriveBrowserOpen] = useState(false);
  const [batchFolderImport, setBatchFolderImport] =
    useState<ParsedDriveFolderResult | null>(null);

  // Full family edit / delete modals (Base de Datos > Modulación)
  const [editFamilyGroupTarget, setEditFamilyGroupTarget] =
    useState<FamilyGroupActionTarget | null>(null);
  const [deleteFamilyGroupTarget, setDeleteFamilyGroupTarget] =
    useState<FamilyGroupActionTarget | null>(null);

  // Jump/focus request targeting a card inside the catalog selector (quoter mode)
  const [catalogFocusRequest, setCatalogFocusRequest] =
    useState<CatalogFocusRequest | null>(null);

  const highlightTimerRef = useRef<number | null>(null);

  // Summary Export dropdown menu
  const [showSummaryExportMenu, setShowSummaryExportMenu] = useState(false);
  const summaryExportMenuRef = useRef<HTMLDivElement | null>(null);

  // Bulk Move / Bulk Delete states for flat Base de Datos > Modulación table
  const [bulkMoveTargets, setBulkMoveTargets] = useState<CostoModuloRecord[] | null>(
    null
  );
  const [bulkMoveDestino, setBulkMoveDestino] = useState('');
  const [bulkMoveUseCustom, setBulkMoveUseCustom] = useState(false);
  const [bulkMoveCustomLinea, setBulkMoveCustomLinea] = useState('');
  const [bulkMoveError, setBulkMoveError] = useState<string | null>(null);
  const [isBulkMoving, setIsBulkMoving] = useState(false);
  const [bulkDeleteTargets, setBulkDeleteTargets] = useState<
    CostoModuloRecord[] | null
  >(null);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!showSummaryExportMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        summaryExportMenuRef.current &&
        !summaryExportMenuRef.current.contains(e.target as Node)
      ) {
        setShowSummaryExportMenu(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowSummaryExportMenu(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showSummaryExportMenu]);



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

  const familyIconMap = useMemo(() => {
    const map = new Map<string, ModuloIconId>();
    existingFamilias.forEach((f) => {
      if (f.familiaIcono) {
        map.set(f.familiaId, f.familiaIcono);
      }
    });
    return map;
  }, [existingFamilias]);

  const familyImageMap = useMemo(
    () => buildFamilyImageMap(modulos, existingFamilias),
    [modulos, existingFamilias]
  );

  const filteredModulos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return modulos.filter((m) => {
      if (selectedLinea !== 'ALL' && m.linea !== selectedLinea) return false;
      if (q) {
        const path = resolveModuleHierarchyPath(m, hierarchyConfig.nodes);
        const hay = `${m.codigo} ${m.dimensiones ?? ''} ${m.descripcion} ${m.linea} ${m.categoriaModulo ?? ''} ${path.nivel1} ${path.nivel2 ?? ''} ${path.nivel3 ?? ''} ${m.familiaNombre ?? ''} ${(m.componentes ?? []).map((c) => `${c.codigo} ${c.descripcion}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [modulos, selectedLinea, searchTerm, hierarchyConfig.nodes]);

  const quotedSummary = useMemo(() => {
    const exportRows: CotizacionExportRow[] = [];
    const proformaItems: CostoModulacionSendProformaItem[] = [];
    const selectedDetails: Array<{
      key: string;
      codigo: string;
      descripcion: string;
      dimensiones?: string;
      categoria: CategoriaModulo;
      iconoModulo?: ModuloIconId;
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
      const anchoMm = extractAnchoMmValue(m.dimensiones, m.codigo, m.descripcion);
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
        dimensiones: m.dimensiones,
        categoria,
        iconoModulo: resolveEffectiveModuloIcon(m, familyIconMap),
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
        imagenUrl: resolveEffectiveModuloImageUrl(
          m,
          familyImageMap,
          classifyModuloFamilyAndSubfamily(
            m,
            path,
            resolveEffectiveModuloIcon(m, familyIconMap)
          ).mainFamily
        ),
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
  }, [
    modulos,
    quantities,
    selectedRows,
    globalFactor,
    hierarchyConfig.nodes,
    familyIconMap,
    familyImageMap,
  ]);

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

  const handleSetQuantity = useCallback((key: string, nextQty: number) => {
    const cleanQty = Math.max(0, Math.floor(Number(nextQty) || 0));
    if (cleanQty <= 0) {
      setSelectedRows((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      setQuantities((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }
    setSelectedRows((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
    setQuantities((prev) =>
      prev[key] === cleanQty ? prev : { ...prev, [key]: cleanQty }
    );
  }, []);

  // Keep the isolated / standalone kitchen visualizer synced with currently selected modules
  useEffect(() => {
    if (isCatalogMode) return;
    saveVisualizerModulesSnapshot(
      quotedSummary.selectedDetails.map((d) => ({
        key: d.key,
        codigo: d.codigo,
        descripcion: d.descripcion,
        dimensiones: d.dimensiones,
        categoria: d.categoria,
        iconoModulo: d.iconoModulo,
        qty: d.qty,
      }))
    );
  }, [isCatalogMode, quotedSummary.selectedDetails]);

  const moduleDomId = (key: string) =>
    `olmo-mod-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  const handleJumpToSelectedModule = useCallback(
    (key: string) => {
      if (!isCatalogMode) {
        setCatalogFocusRequest({ key, token: Date.now() + Math.random() });
        return;
      }
      const target = modulos.find((m) => rowKeyOf(m) === key);
      if (!target) return;

      const lineaKey = sanitizeLineaName(
        target.linea || DEFAULT_LINEA_MODULACION
      );
      if (selectedLinea !== 'ALL' && selectedLinea !== target.linea) {
        setSelectedLinea('ALL');
      }
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hay = `${target.codigo} ${target.dimensiones ?? ''} ${target.descripcion} ${target.linea} ${target.familiaNombre ?? ''}`.toLowerCase();
        if (!hay.includes(q)) setSearchTerm('');
      }

      const path = resolveModuleHierarchyPath(target, hierarchyConfig.nodes);
      const n1Key = `${lineaKey}::n1::${path.nivel1}`;
      const n2Key = path.nivel2 ? `${n1Key}::n2::${path.nivel2}` : '';
      const n3Key = n2Key && path.nivel3 ? `${n2Key}::n3::${path.nivel3}` : '';
      const scopeKey =
        n3Key || (n2Key ? `${n2Key}::direct` : `${n1Key}::direct`);
      const fid = target.familiaId?.trim();
      const famKey = fid ? `${scopeKey}::${fid}` : '';

      setExpandedLineas({ [lineaKey]: true });
      setExpandedCategorias({
        [n1Key]: true,
        ...(n2Key ? { [n2Key]: true } : {}),
        ...(n3Key ? { [n3Key]: true } : {}),
      });
      setExpandedFamilies(famKey ? { [famKey]: true } : {});

      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      window.setTimeout(() => {
        const el = document.getElementById(moduleDomId(key));
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 90);
    },
    [isCatalogMode, modulos, hierarchyConfig.nodes, selectedLinea, searchTerm]
  );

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
          familiaIcono: undefined,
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
      familiaIcono: resolved.familiaIcono,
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

  const handleOpenBulkMove = (targets: CostoModuloRecord[]) => {
    if (targets.length === 0) return;
    setBulkMoveTargets(targets);
    const firstLinea = targets[0].linea;
    const other = lineas.find((l) => l !== firstLinea) ?? DEFAULT_LINEA_MODULACION;
    setBulkMoveDestino(other);
    setBulkMoveUseCustom(lineas.length <= 1);
    setBulkMoveCustomLinea('');
    setBulkMoveError(null);
  };

  const handleConfirmBulkMove = async () => {
    if (!bulkMoveTargets || bulkMoveTargets.length === 0) return;
    const destino = sanitizeLineaName(
      bulkMoveUseCustom ? bulkMoveCustomLinea : bulkMoveDestino
    );
    if (!destino) {
      setBulkMoveError('Escribe o selecciona una línea de destino válida.');
      return;
    }
    const toMove = bulkMoveTargets.filter((m) => m.linea !== destino);
    if (toMove.length === 0) {
      setBulkMoveError(
        'Todos los módulos seleccionados ya pertenecen a esa línea.'
      );
      return;
    }
    setIsBulkMoving(true);
    setBulkMoveError(null);
    const actor = getInMemoryAuthSession();
    let okCount = 0;
    let failCount = 0;
    for (const mod of toMove) {
      const res = await moveModuloLineInSheet({
        lineaOrigen: mod.linea,
        linea: destino,
        idModulo: mod.idModulo,
        codigo: mod.codigo,
        actorEmail: actor?.email,
      });
      if (res.ok) okCount += 1;
      else failCount += 1;
    }
    setIsBulkMoving(false);
    setBulkMoveTargets(null);
    if (failCount > 0) {
      onNotify(
        `Se movieron ${okCount} módulo(s) a ${destino}. ${failCount} no pudieron moverse; revisa la conexión e inténtalo de nuevo.`,
        true
      );
    } else {
      onNotify(`${okCount} módulo(s) movidos a ${destino}.`);
    }
    await loadCatalog(true);
  };

  const handleConfirmBulkDelete = async () => {
    if (!bulkDeleteTargets || bulkDeleteTargets.length === 0) return;
    setIsBulkDeleting(true);
    const actor = getInMemoryAuthSession();
    let okCount = 0;
    let failCount = 0;
    const deletedKeys: string[] = [];
    for (const mod of bulkDeleteTargets) {
      const res = await deleteModuloFromSheet({
        linea: mod.linea,
        idModulo: mod.idModulo,
        codigo: mod.codigo,
        actorEmail: actor?.email,
      });
      if (res.ok) {
        okCount += 1;
        deletedKeys.push(rowKeyOf(mod));
      } else {
        failCount += 1;
      }
    }
    if (deletedKeys.length > 0) {
      setSelectedRows((prev) => {
        const next = { ...prev };
        deletedKeys.forEach((k) => delete next[k]);
        return next;
      });
      setQuantities((prev) => {
        const next = { ...prev };
        deletedKeys.forEach((k) => delete next[k]);
        return next;
      });
    }
    setIsBulkDeleting(false);
    setBulkDeleteTargets(null);
    if (failCount > 0) {
      onNotify(
        `Se eliminaron ${okCount} módulo(s). ${failCount} no pudieron eliminarse; revisa la conexión e inténtalo de nuevo.`,
        true
      );
    } else {
      onNotify(`${okCount} módulo(s) eliminados.`);
    }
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



  return (
    <div className="space-y-4">
      {/* Main Workspace Grid */}
      <div
        className={
          isCatalogMode
            ? 'space-y-4'
            : 'grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_350px] xl:grid-cols-[minmax(0,1fr)_380px] lg:items-start'
        }
      >
      {!isCatalogMode ? (
        <CostoCatalogSelector
          modulos={modulos}
          lineas={lineas}
          selectedLinea={selectedLinea}
          onSelectLinea={setSelectedLinea}
          hierarchyNodes={hierarchyConfig.nodes}
          familyIconMap={familyIconMap}
          familyImageMap={familyImageMap}
          selectedRows={selectedRows}
          quantities={quantities}
          globalFactor={globalFactor}
          globalFactorInput={globalFactorInput}
          onGlobalFactorChange={setGlobalFactorInput}
          onSetQuantity={handleSetQuantity}
          isLoading={isLoading}
          loadError={loadError}
          actionError={actionError}
          onRefresh={() => void loadCatalog(false)}
          onGoToCatalogManager={onGoToCatalogManager}
          onPreviewImage={setPreviewImage}
          rowKeyOf={rowKeyOf}
          focusRequest={catalogFocusRequest}
        />
      ) : (
        <CostoModulacionCatalogView
          modulos={modulos}
          lineas={lineas}
          selectedLinea={selectedLinea}
          onSelectLinea={setSelectedLinea}
          hierarchyNodes={hierarchyConfig.nodes}
          familyIconMap={familyIconMap}
          familyImageMap={familyImageMap}
          isLoading={isLoading}
          isParsingFile={isParsingFile}
          loadError={loadError}
          actionError={actionError}
          onRefresh={() => void loadCatalog(false)}
          onImportLocalFile={(file) => void handleImportFile(file)}
          onOpenDriveBrowser={() => setIsDriveBrowserOpen(true)}
          onCreateManual={handleOpenCreateManual}
          onOpenHierarchyEditor={() => {
            setHierarchySaveError(null);
            setIsHierarchyEditorOpen(true);
          }}
          onEditModulo={handleOpenEdit}
          onMoveModulo={handleOpenMove}
          onDeleteModulo={setDeleteTarget}
          onEditFamilyGroup={setEditFamilyGroupTarget}
          onDeleteFamilyGroup={setDeleteFamilyGroupTarget}
          onBulkMove={handleOpenBulkMove}
          onBulkDelete={setBulkDeleteTargets}
          onPreviewImage={setPreviewImage}
          rowKeyOf={rowKeyOf}
        />
      )}

      {/* Right Full-Height Printed-Proforma Summary Panel (solo en modo Cotizador) */}
      {!isCatalogMode && (
        <aside
          aria-label="Resumen lateral de cotización"
          className="font-catalog flex flex-col border-l border-[#E6E3DC] bg-white lg:sticky lg:top-14 lg:h-[calc(100vh-4.5rem)] dark:border-zinc-800 dark:bg-zinc-950"
        >
          {/* Header */}
          <div className="flex shrink-0 items-baseline justify-between gap-3 border-b border-[#E6E3DC] px-5 py-4 dark:border-zinc-800">
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold tracking-tight text-[#1A1A18] dark:text-zinc-100">
                Resumen
              </h2>
              <p className="mt-0.5 text-[13px] text-[#6B6860] tabular-nums dark:text-zinc-400">
                {quotedSummary.totalUnidades}{' '}
                {quotedSummary.totalUnidades === 1 ? 'unidad' : 'unidades'},{' '}
                {quotedSummary.totalModulos}{' '}
                {quotedSummary.totalModulos === 1 ? 'módulo' : 'módulos'}
              </p>
            </div>
            {Object.values(selectedRows).some(Boolean) && (
              <button
                type="button"
                onClick={handleClearQuoter}
                className="text-[13px] font-medium text-[#6B6860] hover:text-red-700 dark:text-zinc-400 dark:hover:text-red-300 cursor-pointer"
              >
                Limpiar
              </button>
            )}
          </div>

          {/* Scrollable proforma lines + physical figures */}
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {/* Selected modules */}
            {quotedSummary.selectedDetails.length === 0 ? (
              <p className="py-10 text-center text-[13.5px] leading-relaxed text-[#7F7C73] dark:text-zinc-500">
                Agrega cantidades en los módulos para ver el detalle.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECE9E1] dark:divide-zinc-800/80">
                {quotedSummary.selectedDetails.map((item) => (
                  <li
                    key={item.key}
                    className="group flex items-start justify-between gap-3 py-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => handleJumpToSelectedModule(item.key)}
                      title={`Ver ${item.codigo}`}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <p className="truncate text-[13.5px] font-medium text-[#1A1A18] group-hover:text-[#3F4D36] dark:text-zinc-100 dark:group-hover:text-[#9AB089]">
                        {item.descripcion}
                      </p>
                      <p className="mt-0.5 truncate text-[12.5px] text-[#6B6860] tabular-nums dark:text-zinc-400">
                        {item.codigo}
                        {item.anchoMm > 0 ? ` — ${item.anchoMm} mm` : ''}
                      </p>
                    </button>
                    <div className="flex shrink-0 items-start gap-2 text-right">
                      <div>
                        <p className="text-[13.5px] font-semibold tabular-nums text-[#1A1A18] dark:text-zinc-100">
                          {fmtNum(item.subtotalNeto, 2)} EUR
                        </p>
                        <p className="mt-0.5 text-[12px] tabular-nums text-[#6B6860] dark:text-zinc-400">
                          {item.qty} {item.qty === 1 ? 'ud.' : 'uds.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleUncheckItem(item.key)}
                        aria-label={`Quitar ${item.codigo}`}
                        title={`Quitar ${item.codigo}`}
                        className="mt-0.5 text-[15px] leading-none text-[#9A968D] hover:text-red-700 dark:text-zinc-500 dark:hover:text-red-300 cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* Metros lineales (simple text rows) */}
            <div className="mt-5 border-t border-[#E6E3DC] pt-4 dark:border-zinc-800">
              <p className="mb-2 text-[13px] font-semibold text-[#1A1A18] dark:text-zinc-100">
                Metros lineales
              </p>
              <dl className="space-y-1.5 text-[13px]">
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-[#6B6860] dark:text-zinc-400">Bajos</dt>
                  <dd className="tabular-nums text-[#1A1A18] dark:text-zinc-100">
                    {fmtNum(quotedSummary.linearMeters.bajos, 2)} m
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-[#6B6860] dark:text-zinc-400">Aéreos</dt>
                  <dd className="tabular-nums text-[#1A1A18] dark:text-zinc-100">
                    {fmtNum(quotedSummary.linearMeters.aereos, 2)} m
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <dt className="text-[#6B6860] dark:text-zinc-400">Columnas</dt>
                  <dd className="tabular-nums text-[#1A1A18] dark:text-zinc-100">
                    {fmtNum(quotedSummary.linearMeters.columnas, 2)} m
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-2 border-t border-[#ECE9E1] pt-1.5 dark:border-zinc-800">
                  <dt className="font-medium text-[#1A1A18] dark:text-zinc-100">
                    Total mobiliario
                  </dt>
                  <dd className="font-semibold tabular-nums text-[#1A1A18] dark:text-zinc-100">
                    {fmtNum(quotedSummary.linearMeters.total, 2)} m
                  </dd>
                </div>
              </dl>
            </div>

            {/* Physical logistics (simple text rows) */}
            <dl className="mt-4 space-y-1.5 border-t border-[#ECE9E1] pt-4 text-[13px] dark:border-zinc-800">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[#6B6860] dark:text-zinc-400">Volumen</dt>
                <dd className="tabular-nums text-[#1A1A18] dark:text-zinc-100">
                  {fmtNum(quotedSummary.totalM3, 3)} m³
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[#6B6860] dark:text-zinc-400">Peso</dt>
                <dd className="tabular-nums text-[#1A1A18] dark:text-zinc-100">
                  {fmtNum(quotedSummary.totalKg, 2)} kg
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[#6B6860] dark:text-zinc-400">Bultos</dt>
                <dd className="tabular-nums text-[#1A1A18] dark:text-zinc-100">
                  {fmtNum(quotedSummary.totalBultos, 0)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Sticky Footer: totals + primary action + single Exportar dropdown */}
          <div className="shrink-0 space-y-3 border-t border-[#E6E3DC] bg-white px-5 py-4 dark:border-zinc-800 dark:bg-zinc-950">
            <div className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-[13.5px]">
                <span className="text-[#6B6860] dark:text-zinc-400">
                  Subtotal neto
                </span>
                <span className="font-medium tabular-nums text-[#1A1A18] dark:text-zinc-100">
                  {fmtNum(quotedSummary.totalNeto, 2)} EUR
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 pt-1">
                <span className="text-[14px] font-medium text-[#1A1A18] dark:text-zinc-100">
                  Neto ÷ {fmtNum(globalFactor, 2)}
                </span>
                <span className="text-[24px] font-semibold leading-none tracking-tight tabular-nums text-[#3F4D36] dark:text-[#9AB089]">
                  {fmtNum(quotedSummary.totalVenta, 2)}{' '}
                  <span className="text-[14px] font-normal text-[#6B6860] dark:text-zinc-400">
                    EUR
                  </span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              {onSendToProforma && (
                <button
                  type="button"
                  disabled={quotedSummary.proformaItems.length === 0}
                  onClick={() => {
                    onSendToProforma(quotedSummary.proformaItems);
                    handleClearQuoter();
                  }}
                  className="flex-1 rounded-lg bg-[#3F4D36] px-4 py-2.5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#313D2A] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#9AB089] dark:text-[#182014] dark:hover:bg-[#B2C6A3] cursor-pointer"
                >
                  Enviar a Proformas
                </button>
              )}

              <div className="relative" ref={summaryExportMenuRef}>
                <button
                  type="button"
                  onClick={() => setShowSummaryExportMenu((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCD8CF] bg-white px-3.5 py-2.5 text-[13.5px] font-medium text-[#1A1A18] hover:border-[#8E9B84] hover:bg-[#F7F6F3] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <span>Exportar</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#6B6860] dark:text-zinc-400" />
                </button>
                {showSummaryExportMenu && (
                  <div
                    role="menu"
                    className="absolute bottom-full right-0 z-30 mb-1.5 w-48 overflow-hidden rounded-lg border border-[#E6E3DC] bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      disabled={quotedSummary.exportRows.length === 0}
                      onClick={() => {
                        setShowSummaryExportMenu(false);
                        void handleCopyRowsForExcel();
                      }}
                      title="Copia AREA | COSTO Neto EUR acumulado | ORDEN vacío | VOLUMEN M³ | PESO KG"
                      className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-[#1A1A18] hover:bg-[#F7F6F3] disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      Copiar para Excel
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowSummaryExportMenu(false);
                        handleExport('csv');
                      }}
                      className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-[#1A1A18] hover:bg-[#F7F6F3] dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      CSV
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowSummaryExportMenu(false);
                        handleExport('xlsx');
                      }}
                      className="flex w-full items-center px-3.5 py-2 text-left text-[13px] text-[#1A1A18] hover:bg-[#F7F6F3] dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      XLSX
                    </button>
                  </div>
                )}
              </div>
            </div>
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
        onImportedFolder={(res) => {
          setIsDriveBrowserOpen(false);
          setBatchFolderImport(res);
        }}
      />

      {/* Batch Drive Folder Import Modal */}
      <CostoDriveBatchImportModal
        isOpen={Boolean(batchFolderImport)}
        folderResult={batchFolderImport}
        availableLineas={lineas}
        existingFamilias={existingFamilias}
        hierarchyNodes={hierarchyConfig.nodes}
        onClose={() => setBatchFolderImport(null)}
        onSaved={async ({ saved, failed, linea }) => {
          setBatchFolderImport(null);
          if (failed > 0) {
            onNotify(
              `Importación parcial: ${saved} módulo(s) guardados en ${linea} (${failed} con error).`,
              true
            );
          } else {
            onNotify(
              `${saved} módulo(s) importados en lote en ${linea}.`
            );
          }
          await loadCatalog(true);
        }}
      />

      {/* Edit & Delete Full Family Group Modals (solo Base de Datos) */}
      {isCatalogMode && (
        <>
          <EditFamilyGroupModal
            target={editFamilyGroupTarget}
            onClose={() => setEditFamilyGroupTarget(null)}
            onCompleted={async (message, isError) => {
              setEditFamilyGroupTarget(null);
              onNotify(message, isError);
              await loadCatalog(true);
            }}
          />
          <DeleteFamilyGroupModal
            target={deleteFamilyGroupTarget}
            onClose={() => setDeleteFamilyGroupTarget(null)}
            onCompleted={async (message, isError) => {
              setDeleteFamilyGroupTarget(null);
              onNotify(message, isError);
              await loadCatalog(true);
            }}
          />
        </>
      )}



      {/* Bulk Move Modal */}
      {bulkMoveTargets && bulkMoveTargets.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mover módulos seleccionados"
          className="font-catalog fixed inset-0 z-[140] flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E6E3DC] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <h3 className="text-[16px] font-semibold text-[#1A1A18] dark:text-zinc-100">
              Mover {bulkMoveTargets.length}{' '}
              {bulkMoveTargets.length === 1 ? 'módulo' : 'módulos'}
            </h3>
            <p className="mt-1 text-[13px] text-[#6B6860] dark:text-zinc-400">
              Elige la línea donde quieres trasladar los módulos seleccionados.
            </p>
            <div className="mt-4 space-y-3">
              {!bulkMoveUseCustom && lineas.length > 0 && (
                <select
                  value={bulkMoveDestino}
                  onChange={(e) => setBulkMoveDestino(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8CF] bg-[#F7F6F3] px-3 py-2 text-[13px] text-[#1A1A18] focus:border-[#3F4D36] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {lineas.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              )}
              <label className="flex items-center gap-2 text-[13px] text-[#4A4944] dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bulkMoveUseCustom}
                  onChange={(e) => setBulkMoveUseCustom(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[#3F4D36]"
                />
                <span>Crear nueva línea</span>
              </label>
              {bulkMoveUseCustom && (
                <input
                  type="text"
                  value={bulkMoveCustomLinea}
                  onChange={(e) => setBulkMoveCustomLinea(e.target.value)}
                  placeholder="Nombre de la nueva línea"
                  className="w-full rounded-lg border border-[#DCD8CF] bg-white px-3 py-2 text-[13px] text-[#1A1A18] focus:border-[#3F4D36] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              )}
              {bulkMoveError && (
                <p className="text-[12.5px] text-red-700 dark:text-red-300">
                  {bulkMoveError}
                </p>
              )}
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={isBulkMoving}
                onClick={() => setBulkMoveTargets(null)}
                className="rounded-lg border border-[#DCD8CF] px-3.5 py-2 text-[13px] font-medium text-[#4A4944] hover:bg-[#F7F6F3] dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isBulkMoving}
                onClick={() => void handleConfirmBulkMove()}
                className="rounded-lg bg-[#3F4D36] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#313D2A] disabled:opacity-50 dark:bg-[#9AB089] dark:text-[#182014] cursor-pointer"
              >
                {isBulkMoving ? 'Moviendo...' : 'Mover ahora'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Delete Modal */}
      {bulkDeleteTargets && bulkDeleteTargets.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Eliminar módulos seleccionados"
          className="font-catalog fixed inset-0 z-[140] flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E6E3DC] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <h3 className="text-[16px] font-semibold text-[#1A1A18] dark:text-zinc-100">
              Eliminar {bulkDeleteTargets.length}{' '}
              {bulkDeleteTargets.length === 1 ? 'módulo' : 'módulos'}
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B6860] dark:text-zinc-400">
              Se eliminarán permanentemente de la hoja de cálculo. Esta acción no
              se puede deshacer.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={() => setBulkDeleteTargets(null)}
                className="rounded-lg border border-[#DCD8CF] px-3.5 py-2 text-[13px] font-medium text-[#4A4944] hover:bg-[#F7F6F3] dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isBulkDeleting}
                onClick={() => void handleConfirmBulkDelete()}
                className="rounded-lg bg-red-700 px-4 py-2 text-[13px] font-semibold text-white hover:bg-red-800 disabled:opacity-50 cursor-pointer"
              >
                {isBulkDeleting ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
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
