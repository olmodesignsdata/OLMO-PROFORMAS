import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns2,
  Copy,
  Eraser,
  FileSpreadsheet,
  GripVertical,
  ImagePlus,
  Languages,
  Link2,
  Loader2,
  Lock,
  PanelLeft,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Rows2,
  Search,
  Trash2,
  Unlock,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CURRENCY_OPTIONS,
  DEFAULT_BANK_ACCOUNT,
  DEFAULT_NOTAS_FINALES,
  DEFAULT_OLMO_MAIN_LOGO,
  DEFAULT_PAYMENT_SCHEDULE,
  DEFAULT_SPEC_BLOCKS,
  DEFAULT_SPECS_SHEET_URL,
  DEFAULT_TERMINO_BLOCKS,
  DEFAULT_TERMINOS_CONDICIONES,
  getDefaultShowImageColumn,
  joinTerminosBlocksToString,
  PRESET_FOOTER_LOGOS,
  PresetFooterLogo,
  PROFORMA_TYPE_OPTIONS,
  resolveShowProductImageColumn,
  resolveTerminosBlocks,
} from '../data/defaults';
import {
  AranSpecTemplate,
  BankAccountInfo,
  CompanyInfo,
  ComputedTotals,
  DocumentTranslationOptions,
  EditorTab,
  FooterLogoSizePreset,
  GoogleSheetsConfig,
  LogoAsset,
  PaymentScheduleItem,
  ProductImageLayout,
  ProductLineItem,
  ProductMergeableColumn,
  ProductTemplate,
  ProformaData,
  ProformaPipelineStage,
  ProformaType,
  SavedClient,
  SpecBlock,
  TerminoBlock,
  TerminoTemplate,
  VisualReferenceItem,
  VisualReferenceSize,
  WorkspaceLayoutMode,
} from '../types/proforma';
import { DEFAULT_DOCUMENT_TRANSLATION_OPTIONS } from '../utils/documentTranslator';
import { findBestTerminoForProformaType } from '../utils/cloudSync';
import { getConnectionButtonClasses } from '../utils/connectionStyles';
import {
  buildItemImagesPatch,
  computeProductCellMergeMap,
  computeSpaceSubtotals,
  formatMoney,
  getConsecutiveSpaceRuns,
  getCurrencyCode,
  getFooterLogoDimensionsPx,
  getProductItemImageLayout,
  getProductItemImages,
  getVisualReferenceWidthPct,
  hasAnyItemSpace,
  isVisualReferenceActive,
  normalizeFooterLogoSizePreset,
  normalizeSpaceKey,
  normalizeSpaceLabel,
  normalizeSpreadsheetParagraphs,
  normalizeVisualReferenceSize,
  PRODUCT_MERGEABLE_COLUMNS,
  resolveShowAcabadoColumn,
  resolveShowSpaceSubtotals,
  sanitizeMergedItemsOrder,
} from '../utils/formatters';
import {
  extractImagesFromExcelBuffer,
  LoadedVisualExcelWorkbook,
  readVisualExcelWorkbookFile,
} from '../utils/excelImagesImport';
import {
  DEFAULT_IMPORT_SHEET_NAME,
  fetchAndParseGoogleSheetProducts,
  GoogleSheetsImportResult,
  isSpreadsheetExcelFile,
  LoadedExcelWorkbook,
  parseUploadedSpreadsheetFile,
  parseWorkbookSheetByName,
  readExcelWorkbookFile,
  SpreadsheetSheetNotFoundError,
} from '../utils/googleSheets';
import { matchUploadedImagesToItems } from '../utils/imageCodeMatcher';
import {
  DriveFolderImageEntry,
  matchDriveImagesToRecords,
} from '../utils/driveFolderImages';
import { parseXlsxWithImages } from '../utils/parseXlsxWithImages';
import {
  ACCEPTED_LOGO_INPUT,
  processProductImageFile,
  resolveAndValidateImageUrl,
} from '../utils/logoUtils';
import {
  loadRemoteHistoryCache,
  loadSavedProformas,
} from '../utils/storage';
import {
  BulkFinishAssignPanel,
  BulkFinishScope,
} from './BulkFinishAssignPanel';
import { ThirdPartyDriveBrowser } from './ThirdPartyDriveBrowser';
import { ClientDraftPayload } from './ClientsView';
import { GoogleSheetShortcutButton } from './GoogleSheetShortcutButton';
import { ResilientImage } from './ResilientImage';
import { PIPELINE_STAGES } from './SeguimientoTable';
import { VisualRefImageEditorModal } from './VisualRefImageEditorModal';
import {
  VisualRefImageFrame,
  VisualRefMissingPlaceholder,
} from './VisualRefImageFrame';

interface EditorPanelProps {
  data: ProformaData;
  totals: ComputedTotals;
  nextStoredConsecutivo: number;
  mainLogo: LogoAsset;
  footerLogos: Array<LogoAsset | null>;
  sheetsConfig: GoogleSheetsConfig;
  productTemplates: ProductTemplate[];
  savedClients: SavedClient[];
  savedProjects?: string[];
  projectRecords?: Array<{
    idProyecto: string;
    nombre: string;
    ubicacion: string;
  }>;
  onRegisterProject?: (name: string) => void;
  onChange: (updater: (prev: ProformaData) => ProformaData) => void;
  onSyncNextConsecutivo: () => void;
  onSaveCompanyDefaults: (info: CompanyInfo) => void;
  onSaveBankDefaults: (info: BankAccountInfo) => void;
  onUploadMainLogo: (file: File) => void;
  onApplyMainLogoUrl: (url: string) => Promise<{ ok: boolean; error?: string }>;
  onResetMainLogo: () => void;
  onTogglePresetFooterLogo: (preset: PresetFooterLogo, checked: boolean) => void;
  onAddFooterLogoFile: (file: File) => void;
  onAddFooterLogoUrl: (url: string) => Promise<{ ok: boolean; error?: string }>;
  onChangeFooterLogoSize: (logoId: string, preset: FooterLogoSizePreset) => void;
  onRemoveFooterLogoById: (logoId: string) => void;
  onClearFooterLogos?: () => void;
  onSheetsConfigChange: (next: GoogleSheetsConfig) => void;
  onSaveProductTemplate: (item: ProductLineItem) => void;
  onDeleteProductTemplate: (templateId: string) => void;
  onSaveClientToDirectory: (
    payload: ClientDraftPayload,
    mode: 'upsert' | 'create'
  ) => void;
  onGoToClientsDirectory: () => void;
  onGoToProjectsEditor?: () => void;
  aranTemplates: AranSpecTemplate[];
  terminosTemplates?: TerminoTemplate[];
  specsSheetUrl?: string;
  aranScriptUrl: string;
  aranLastStatus?: 'ok' | 'error';
  aranLastMessage?: string;
  isSyncingAran: boolean;
  onSyncAranTemplates: () => void;
  onGoToIntegration: () => void;
  isSplitScrollContainer?: boolean;
  layoutMode?: WorkspaceLayoutMode;
  onChangeLayoutMode?: (mode: WorkspaceLayoutMode) => void;
  activeTab?: EditorTab;
  onChangeActiveTab?: (tab: EditorTab) => void;
  tabScrollPositions?: Partial<Record<EditorTab, number>>;
  onSaveTabScrollPosition?: (tab: EditorTab, scrollTop: number) => void;
  undoHighlight?: { targetKey: string; token: number } | null;
  isActiveInViewport?: boolean;
  translationOptions?: DocumentTranslationOptions;
  onChangeTranslationOptions?: (next: DocumentTranslationOptions) => void;
  onConfirmManualConsecutivo?: (nextConsecutivo: number) => void;
  activeActorName?: string;
  driveImagesWebhookUrl?: string;
  driveImagesSecretToken?: string;
}

type ClearableSectionKey =
  | 'cliente'
  | 'footerLogos'
  | 'productos'
  | 'referencias'
  | 'terminos'
  | 'specs';

type CollapsibleSectionKey =
  | 'section-control'
  | 'section-cliente'
  | 'section-logos'
  | 'section-terminos'
  | 'section-specs'
  | 'section-banco'
  | 'section-pagos'
  | 'section-firmas';

function normalizeProductSearchText(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function EditorPanel({
  data,
  totals,
  nextStoredConsecutivo,
  mainLogo,
  footerLogos,
  sheetsConfig,
  productTemplates,
  savedClients,
  projectRecords = [],
  onChange,
  onSyncNextConsecutivo,
  onSaveCompanyDefaults,
  onSaveBankDefaults,
  onUploadMainLogo,
  onApplyMainLogoUrl,
  onResetMainLogo,
  onTogglePresetFooterLogo,
  onAddFooterLogoFile,
  onAddFooterLogoUrl,
  onChangeFooterLogoSize,
  onRemoveFooterLogoById,
  onClearFooterLogos,
  onSheetsConfigChange,
  onSaveProductTemplate,
  onDeleteProductTemplate,
  onSaveClientToDirectory,
  onGoToClientsDirectory,
  onGoToProjectsEditor,
  aranTemplates,
  terminosTemplates = [],
  specsSheetUrl = '',
  aranScriptUrl,
  aranLastStatus,
  aranLastMessage,
  isSyncingAran,
  onSyncAranTemplates,
  onGoToIntegration,
  isSplitScrollContainer = false,
  layoutMode = 'split',
  onChangeLayoutMode,
  activeTab: propActiveTab,
  onChangeActiveTab,
  tabScrollPositions,
  onSaveTabScrollPosition,
  undoHighlight = null,
  isActiveInViewport = true,
  translationOptions = DEFAULT_DOCUMENT_TRANSLATION_OPTIONS,
  onChangeTranslationOptions,
  onConfirmManualConsecutivo,
  activeActorName,
  driveImagesWebhookUrl,
  driveImagesSecretToken,
}: EditorPanelProps) {
  const [internalActiveTab, setInternalActiveTab] = useState<EditorTab>('cliente');
  const activeTab = propActiveTab ?? internalActiveTab;
  const [manualConsecutivoDraft, setManualConsecutivoDraft] = useState<string>(
    data.consecutivo > 0 ? String(data.consecutivo) : ''
  );
  useEffect(() => {
    setManualConsecutivoDraft(
      data.consecutivo > 0 ? String(data.consecutivo) : ''
    );
  }, [data.id, data.consecutivo]);

  const parsedDraftConsecutivo = parseInt(manualConsecutivoDraft.trim(), 10);
  const isManualConsecutivoValid =
    !Number.isNaN(parsedDraftConsecutivo) && parsedDraftConsecutivo >= 1;
  const isManualConsecutivoDirty =
    isManualConsecutivoValid && parsedDraftConsecutivo !== data.consecutivo;

  const commitManualConsecutivo = () => {
    if (!isManualConsecutivoValid) {
      setManualConsecutivoDraft(
        data.consecutivo > 0 ? String(data.consecutivo) : ''
      );
      return;
    }
    if (onConfirmManualConsecutivo) {
      onConfirmManualConsecutivo(parsedDraftConsecutivo);
    } else {
      onChange((prev) => ({
        ...prev,
        consecutivo: parsedDraftConsecutivo,
        isDraft: false,
        previousConsecutivo: undefined,
        draftCode: undefined,
      }));
    }
  };
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const clientBlurTimerRef = useRef<number | null>(null);
  const [showProjectSuggestions, setShowProjectSuggestions] = useState(false);
  const projectBlurTimerRef = useRef<number | null>(null);
  const [openTerminoTitleId, setOpenTerminoTitleId] = useState<string | null>(null);
  const terminoTitleBlurRef = useRef<number | null>(null);
  const [openSpecTitleId, setOpenSpecTitleId] = useState<string | null>(null);
  const specTitleBlurRef = useRef<number | null>(null);
  const [openSections, setOpenSections] = useState<
    Record<CollapsibleSectionKey, boolean>
  >({
    'section-control': true,
    'section-cliente': true,
    'section-logos': false,
    'section-terminos': true,
    'section-specs': true,
    'section-banco': false,
    'section-pagos': true,
    'section-firmas': false,
  });
  const toggleCollapsibleSection = useCallback(
    (key: CollapsibleSectionKey) => {
      setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
    },
    []
  );
  const expandSectionForTargetKey = useCallback((targetKey: string) => {
    if (
      targetKey === 'section-control' ||
      targetKey === 'doc.consecutivo' ||
      targetKey === 'doc.proformaType' ||
      targetKey === 'doc.seguimientoStage' ||
      targetKey === 'cp.moneda' ||
      targetKey === 'doc.taxRate'
    ) {
      setOpenSections((prev) =>
        prev['section-control'] ? prev : { ...prev, 'section-control': true }
      );
      return;
    }
    if (
      targetKey === 'section-cliente' ||
      targetKey === 'section-cliente-proyecto' ||
      targetKey.startsWith('cp.')
    ) {
      setOpenSections((prev) =>
        prev['section-cliente'] ? prev : { ...prev, 'section-cliente': true }
      );
      return;
    }
    if (targetKey === 'section-logos') {
      setOpenSections((prev) =>
        prev['section-logos'] ? prev : { ...prev, 'section-logos': true }
      );
      return;
    }
    if (targetKey === 'doc.company') {
      setShowCompanyDrawer(true);
      return;
    }
    if (targetKey.startsWith('item.')) {
      const itemId = targetKey.split('.')[1];
      if (itemId) {
        setCollapsedProductIds((prev) =>
          prev[itemId] ? { ...prev, [itemId]: false } : prev
        );
        setProductSearchQuery((curr) => (curr.trim() ? '' : curr));
        setHighlightedProductId(itemId);
        window.setTimeout(() => {
          setHighlightedProductId((curr) => (curr === itemId ? null : curr));
        }, 1600);
      }
      return;
    }
    if (targetKey === 'section-terminos' || targetKey.startsWith('termino.')) {
      setOpenSections((prev) =>
        prev['section-terminos'] ? prev : { ...prev, 'section-terminos': true }
      );
      return;
    }
    if (targetKey === 'section-specs' || targetKey.startsWith('spec.')) {
      setOpenSections((prev) =>
        prev['section-specs'] ? prev : { ...prev, 'section-specs': true }
      );
      return;
    }
    if (targetKey === 'section-banco' || targetKey.startsWith('bank.')) {
      setOpenSections((prev) =>
        prev['section-banco'] ? prev : { ...prev, 'section-banco': true }
      );
      return;
    }
    if (targetKey === 'section-pagos' || targetKey.startsWith('payment.')) {
      setOpenSections((prev) =>
        prev['section-pagos'] ? prev : { ...prev, 'section-pagos': true }
      );
      return;
    }
    if (targetKey === 'section-firmas' || targetKey.startsWith('sig.')) {
      setOpenSections((prev) =>
        prev['section-firmas'] ? prev : { ...prev, 'section-firmas': true }
      );
    }
  }, []);
  const [showCompanyDrawer, setShowCompanyDrawer] = useState(false);
  const [showSheetsDrawer, setShowSheetsDrawer] = useState(
    sheetsConfig.mode === 'sheets' && Boolean(sheetsConfig.sheetUrl.trim())
  );
  const [sheetsLoading, setSheetsLoading] = useState(false);
  const [sheetsStatus, setSheetsStatus] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);
  const [pendingSheetChoice, setPendingSheetChoice] = useState<{
    error: SpreadsheetSheetNotFoundError;
    action: 'import' | 'update';
    sourceKind: 'sheets' | 'file';
  } | null>(null);
  const [loadedExcel, setLoadedExcel] = useState<LoadedExcelWorkbook | null>(
    null
  );
  const [selectedExcelSheet, setSelectedExcelSheet] = useState('');
  const [loadedVisualExcel, setLoadedVisualExcel] =
    useState<LoadedVisualExcelWorkbook | null>(null);
  const [selectedVisualExcelSheet, setSelectedVisualExcelSheet] = useState('');
  const [excelImagesStrategy, setExcelImagesStrategy] = useState<
    'replace' | 'append'
  >('replace');
  const [excelVisualImportLoading, setExcelVisualImportLoading] =
    useState(false);
  const [excelVisualImportStatus, setExcelVisualImportStatus] = useState<{
    text: string;
    isError?: boolean;
  } | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [visualRefError, setVisualRefError] = useState<string | null>(null);
  const [productSearchQuery, setProductSearchQuery] = useState('');
  const [collapsedProductIds, setCollapsedProductIds] = useState<Record<string, boolean>>({});
  const [unlockedUnitIds, setUnlockedUnitIds] = useState<Record<string, boolean>>({});
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const [dragOverItemId, setDragOverItemId] = useState<string | null>(null);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);
  const terminosBlocks = useMemo(() => resolveTerminosBlocks(data), [data]);

  const [mainLogoUrlInput, setMainLogoUrlInput] = useState('');
  const [mainLogoUrlLoading, setMainLogoUrlLoading] = useState(false);
  const [mainLogoUrlError, setMainLogoUrlError] = useState<string | null>(null);

  const [customFooterUrlInput, setCustomFooterUrlInput] = useState('');
  const [customFooterUrlLoading, setCustomFooterUrlLoading] = useState(false);
  const [customFooterUrlError, setCustomFooterUrlError] = useState<string | null>(
    null
  );

  const [itemImageUrlInputs, setItemImageUrlInputs] = useState<
    Record<string, string>
  >({});
  const [itemImageLoading, setItemImageLoading] = useState<
    Record<string, boolean>
  >({});
  const [itemImageErrors, setItemImageErrors] = useState<
    Record<string, string | null>
  >({});

  const [visualRefUrlInputs, setVisualRefUrlInputs] = useState<
    Record<string, string>
  >({});
  const [visualRefLoading, setVisualRefLoading] = useState<
    Record<string, boolean>
  >({});
  const [visualRefSlotErrors, setVisualRefSlotErrors] = useState<
    Record<string, string | null>
  >({});
  const [showStarterVisualRefs, setShowStarterVisualRefs] = useState(true);
  const [draggedVisualRefId, setDraggedVisualRefId] = useState<string | null>(
    null
  );
  const [dragOverVisualRefId, setDragOverVisualRefId] = useState<string | null>(
    null
  );
  const [editingVisualRefModal, setEditingVisualRefModal] =
    useState<VisualReferenceItem | null>(null);
  const [openVisualRefInsertMenuId, setOpenVisualRefInsertMenuId] = useState<string | null>(null);
  const [openVisualRefUrlSlotIds, setOpenVisualRefUrlSlotIds] = useState<Record<string, boolean>>({});

  const mainLogoInputRef = useRef<HTMLInputElement | null>(null);
  const spreadsheetFileInputRef = useRef<HTMLInputElement | null>(null);
  const loadedExcelBufferRef = useRef<ArrayBuffer | null>(null);
  const batchMatchImagesInputRef = useRef<HTMLInputElement | null>(null);
  const batchMatchFolderInputRef = useRef<HTMLInputElement | null>(null);
  const finishImageInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [batchMatchLoading, setBatchMatchLoading] = useState(false);
  const [linkedDriveEntries, setLinkedDriveEntries] = useState<
    DriveFolderImageEntry[]
  >([]);
  const [driveMissingCodes, setDriveMissingCodes] = useState<string[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(
    new Set()
  );
  const visualRefsExcelInputRef = useRef<HTMLInputElement | null>(null);
  const customFooterLogoInputRef = useRef<HTMLInputElement | null>(null);
  const visualRefFileInputRefs = useRef<
    Record<string, HTMLInputElement | null>
  >({});
  const visualRefCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const itemImageFileInputRefs = useRef<Record<string, HTMLInputElement | null>>(
    {}
  );
  const pendingReplaceImageIdxRef = useRef<Record<string, number | null>>({});
  const productCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const manualUnitItemIdsRef = useRef<Set<string>>(new Set());
  const editorRootRef = useRef<HTMLDivElement | null>(null);
  const [pendingClearSection, setPendingClearSection] = useState<{
    key: ClearableSectionKey;
    title: string;
    description: string;
  } | null>(null);
  const [activeUndoTarget, setActiveUndoTarget] = useState<string | null>(null);
  const isRestoringScrollRef = useRef(false);
  const lastHandledUndoTokenRef = useRef<number | null>(null);
  const activeTabRef = useRef<EditorTab>(activeTab);
  activeTabRef.current = activeTab;
  const tabScrollPositionsRef = useRef(tabScrollPositions);
  tabScrollPositionsRef.current = tabScrollPositions;
  const onSaveTabScrollPositionRef = useRef(onSaveTabScrollPosition);
  onSaveTabScrollPositionRef.current = onSaveTabScrollPosition;

  const getScrollContainerElement = useCallback((): HTMLElement | null => {
    const scrollParent = editorRootRef.current?.closest('.olmo-editor-scroll');
    if (
      scrollParent instanceof HTMLElement &&
      scrollParent.scrollHeight > scrollParent.clientHeight + 8
    ) {
      return scrollParent;
    }
    return null;
  }, []);

  const getCurrentEditorScrollTop = useCallback((): number => {
    const container = getScrollContainerElement();
    if (container) return Math.max(0, Math.round(container.scrollTop));
    return Math.max(0, Math.round(window.scrollY));
  }, [getScrollContainerElement]);

  const applyEditorScrollTop = useCallback(
    (top: number) => {
      const target = Math.max(0, Math.round(top));
      isRestoringScrollRef.current = true;
      const container = getScrollContainerElement();
      if (container) {
        container.scrollTo({ top: target, behavior: 'auto' });
      } else {
        window.scrollTo({ top: target, behavior: 'auto' });
      }
      requestAnimationFrame(() => {
        isRestoringScrollRef.current = false;
      });
    },
    [getScrollContainerElement]
  );

  // Guardar desplazamiento continuamente mientras el Editor está visible
  useEffect(() => {
    if (!isActiveInViewport) return;
    const container = getScrollContainerElement();
    const handleScroll = () => {
      if (isRestoringScrollRef.current) return;
      onSaveTabScrollPositionRef.current?.(
        activeTabRef.current,
        getCurrentEditorScrollTop()
      );
    };
    if (container) {
      container.addEventListener('scroll', handleScroll, { passive: true });
    }
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      if (container) {
        container.removeEventListener('scroll', handleScroll);
      }
      window.removeEventListener('scroll', handleScroll);
    };
  }, [isActiveInViewport, layoutMode, getScrollContainerElement, getCurrentEditorScrollTop]);

  // Restaurar posición guardada al volver al Editor o cambiar de sub-pestaña
  useEffect(() => {
    if (!isActiveInViewport) return;
    if (
      undoHighlight?.token &&
      lastHandledUndoTokenRef.current !== undoHighlight.token
    ) {
      return;
    }
    const saved = tabScrollPositionsRef.current?.[activeTab];
    if (typeof saved === 'number' && saved >= 0) {
      const raf = requestAnimationFrame(() => {
        applyEditorScrollTop(saved);
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [activeTab, isActiveInViewport, layoutMode, applyEditorScrollTop, undoHighlight?.token]);

  // Resaltar, desplegar si estaba plegado, enfocar campo y desplazar hacia el elemento afectado tras Deshacer / Rehacer o clic desde Vista Previa
  useEffect(() => {
    if (!undoHighlight || !isActiveInViewport) return;
    lastHandledUndoTokenRef.current = undoHighlight.token;
    const targetKey = undoHighlight.targetKey;
    expandSectionForTargetKey(targetKey);
    let timerId: number | null = null;
    let retryTimerId: number | null = null;
    let raf2Id: number | null = null;

    const findFocusableControl = (el: HTMLElement): HTMLElement | null => {
      if (
        (el instanceof HTMLInputElement ||
          el instanceof HTMLTextAreaElement ||
          el instanceof HTMLSelectElement) &&
        !el.disabled &&
        el.type !== 'hidden' &&
        el.type !== 'file'
      ) {
        return el;
      }
      if (targetKey === 'doc.consecutivo') {
        const cInput = el.querySelector<HTMLInputElement>('#consecutivo-input');
        if (cInput && !cInput.disabled) return cInput;
      }
      if (targetKey.startsWith('termino.') || targetKey.startsWith('spec.')) {
        const txtArea = el.querySelector<HTMLTextAreaElement>('textarea:not([disabled])');
        if (txtArea) return txtArea;
      }
      return el.querySelector<HTMLElement>(
        'input:not([disabled]):not([type="hidden"]):not([type="file"]):not([type="search"]), textarea:not([disabled]), select:not([disabled])'
      );
    };

    const locateAndFocus = (allowRetry: boolean) => {
      const root = editorRootRef.current;
      if (!root) return;
      const targetEl = root.querySelector<HTMLElement>(
        `[data-undo-target="${targetKey}"]`
      );
      if (!targetEl) {
        if (allowRetry) {
          retryTimerId = window.setTimeout(() => locateAndFocus(false), 70);
        }
        return;
      }
      isRestoringScrollRef.current = true;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const focusable = findFocusableControl(targetEl);
      if (focusable) {
        try {
          focusable.focus({ preventScroll: true });
        } catch {
          focusable.focus();
        }
      }
      window.setTimeout(() => {
        isRestoringScrollRef.current = false;
        onSaveTabScrollPositionRef.current?.(
          activeTabRef.current,
          getCurrentEditorScrollTop()
        );
      }, 420);
      setActiveUndoTarget(targetKey);
      timerId = window.setTimeout(() => {
        setActiveUndoTarget((curr) => (curr === targetKey ? null : curr));
      }, 1850);
    };

    const raf1 = requestAnimationFrame(() => {
      raf2Id = requestAnimationFrame(() => {
        locateAndFocus(true);
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2Id !== null) cancelAnimationFrame(raf2Id);
      if (retryTimerId !== null) window.clearTimeout(retryTimerId);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [undoHighlight, isActiveInViewport, getCurrentEditorScrollTop, expandSectionForTargetKey]);

  useEffect(() => {
    if (!pendingClearSection) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPendingClearSection(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pendingClearSection]);

  const undoFlashClass = (targetKey: string) =>
    activeUndoTarget === targetKey
      ? 'olmo-undo-highlight ring-2 ring-[#8C5A32]/60 dark:ring-amber-400/60'
      : '';

  const handleSelectEditorTab = (nextTab: EditorTab) => {
    onSaveTabScrollPositionRef.current?.(activeTab, getCurrentEditorScrollTop());
    setInternalActiveTab(nextTab);
    onChangeActiveTab?.(nextTab);
  };

  const executeConfirmClearSection = () => {
    if (!pendingClearSection) return;
    const target = pendingClearSection.key;
    setPendingClearSection(null);

    if (target === 'cliente') {
      onChange((prev) => ({
        ...prev,
        clientProject: {
          ...prev.clientProject,
          cliente: '',
          contacto: '',
          telefono: '',
          correo: '',
          ubicacion: '',
          proyecto: '',
        },
      }));
      flashBanner('Se limpiaron los datos del cliente y proyecto.');
      return;
    }

    if (target === 'footerLogos') {
      setCustomFooterUrlInput('');
      setCustomFooterUrlError(null);
      onClearFooterLogos?.();
      flashBanner('Se limpiaron los logos adicionales del pie de página.');
      return;
    }

    if (target === 'productos') {
      setProductSearchQuery('');
      setCollapsedProductIds({});
      onChange((prev) => ({
        ...prev,
        items: [],
      }));
      flashBanner('Se limpiaron las líneas de producto.');
      return;
    }

    if (target === 'referencias') {
      setShowStarterVisualRefs(false);
      setVisualRefError(null);
      setVisualRefUrlInputs({});
      setVisualRefSlotErrors({});
      onChange((prev) => ({
        ...prev,
        visualReferences: [],
      }));
      flashBanner('Se limpiaron las referencias visuales.');
      return;
    }

    if (target === 'terminos') {
      onChange((prev) => ({
        ...prev,
        terminosBlocks: [],
        terminosCondiciones: '',
      }));
      flashBanner('Se limpiaron los términos y condiciones.');
      return;
    }

    if (target === 'specs') {
      onChange((prev) => ({
        ...prev,
        specBlocks: [],
      }));
      flashBanner('Se limpiaron las especificaciones técnicas.');
    }
  };

  const renderClearSectionButton = (
    key: ClearableSectionKey,
    title: string,
    description: string
  ) => (
    <button
      type="button"
      onClick={() => setPendingClearSection({ key, title, description })}
      title={`Limpiar ${title}`}
      className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-300 whitespace-nowrap shrink-0 cursor-pointer"
    >
      <Eraser className="h-3 w-3" aria-hidden="true" />
      <span>Limpiar sección</span>
    </button>
  );

  const proformaType: ProformaType = data.proformaType ?? 'mobiliario';
  const showProductImageColumn = resolveShowProductImageColumn(data);
  const showAcabadoColumn = resolveShowAcabadoColumn(data);
  const anySpaceDefined = hasAnyItemSpace(data.items);
  const showSpaceSubtotals = resolveShowSpaceSubtotals(data);
  const spaceSubtotals = useMemo(
    () => computeSpaceSubtotals(data.items),
    [data.items]
  );
  const spaceRuns = useMemo(
    () => getConsecutiveSpaceRuns(data.items),
    [data.items]
  );
  const spaceSuggestions = useMemo(() => {
    const base = ['KITCHEN', 'POWDER', 'BATHROOM 1', 'MASTER 1', 'LAUNDRY'];
    const map = new Map<string, string>();
    [...base, ...data.items.map((it) => normalizeSpaceLabel(it.espacio))].forEach(
      (s) => {
        if (!s) return;
        const k = normalizeSpaceKey(s);
        if (!map.has(k)) map.set(k, s);
      }
    );
    return Array.from(map.values());
  }, [data.items]);
  const effectiveMainLogo = mainLogo?.dataUrl ? mainLogo : DEFAULT_OLMO_MAIN_LOGO;

  const projectRecordByKey = useMemo(() => {
    const map = new Map<
      string,
      { idProyecto: string; nombre: string; ubicacion: string }
    >();
    projectRecords.forEach((rec) => {
      const name = String(rec?.nombre ?? '').trim();
      if (!name) return;
      const key = normalizeProductSearchText(name);
      if (!map.has(key)) {
        map.set(key, {
          idProyecto: rec.idProyecto,
          nombre: name,
          ubicacion: String(rec.ubicacion ?? '').trim(),
        });
      }
    });
    return map;
  }, [projectRecords]);

  const projectSuggestionsList = useMemo(() => {
    const dedup = new Map<string, string>();
    projectRecords.forEach((rec) => {
      const trimmed = String(rec?.nombre ?? '').trim();
      if (!trimmed) return;
      const key = normalizeProductSearchText(trimmed);
      if (!dedup.has(key)) dedup.set(key, trimmed);
    });
    return Array.from(dedup.values()).sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' })
    );
  }, [projectRecords]);

  const applySelectedProjectSuggestion = (projName: string) => {
    const matched = projectRecordByKey.get(
      normalizeProductSearchText(projName)
    );
    // Snapshot copy: store literal text values on the proforma so future project edits never mutate older proformas
    const snapshotNombre = String(matched?.nombre ?? projName).trim();
    const snapshotUbicacion = matched
      ? String(matched.ubicacion ?? '').trim()
      : undefined;
    onChange((prev) => ({
      ...prev,
      clientProject: {
        ...prev.clientProject,
        proyecto: snapshotNombre,
        ...(snapshotUbicacion !== undefined
          ? { ubicacion: snapshotUbicacion }
          : {}),
      },
    }));
    setShowProjectSuggestions(false);
  };

  const filteredProjectSuggestions = useMemo(() => {
    const q = normalizeProductSearchText(data.clientProject.proyecto);
    if (!q) return projectSuggestionsList.slice(0, 30);
    return projectSuggestionsList
      .filter((proj) => {
        const rec = projectRecordByKey.get(normalizeProductSearchText(proj));
        const haystack = rec
          ? `${proj} ${rec.ubicacion} ${rec.idProyecto}`
          : proj;
        return normalizeProductSearchText(haystack).includes(q);
      })
      .slice(0, 30);
  }, [projectSuggestionsList, projectRecordByKey, data.clientProject.proyecto]);

  useEffect(() => {
    return () => {
      if (projectBlurTimerRef.current !== null) {
        window.clearTimeout(projectBlurTimerRef.current);
      }
      if (clientBlurTimerRef.current !== null) {
        window.clearTimeout(clientBlurTimerRef.current);
      }
      if (terminoTitleBlurRef.current !== null) {
        window.clearTimeout(terminoTitleBlurRef.current);
      }
      if (specTitleBlurRef.current !== null) {
        window.clearTimeout(specTitleBlurRef.current);
      }
    };
  }, []);

  const filteredProductEntries = useMemo(() => {
    const q = normalizeProductSearchText(productSearchQuery);
    return data.items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (!q) return true;
        const haystack = normalizeProductSearchText(
          `${item.producto} ${item.descripcion} ${item.espacio ?? ''} ${item.acabado ?? ''}`
        );
        return haystack.includes(q);
      });
  }, [data.items, productSearchQuery]);

  const productMergeMap = useMemo(
    () => computeProductCellMergeMap(data.items),
    [data.items]
  );

  const handleMainLogoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setMainLogoUrlError(null);
      onUploadMainLogo(file);
    }
    e.target.value = '';
  };

  const handleLoadMainLogoUrl = async () => {
    setMainLogoUrlError(null);
    setMainLogoUrlLoading(true);
    try {
      const res = await onApplyMainLogoUrl(mainLogoUrlInput);
      if (res.ok) {
        setMainLogoUrlInput('');
      } else {
        setMainLogoUrlError(
          res.error || 'No se pudo cargar el logo desde la URL.'
        );
      }
    } finally {
      setMainLogoUrlLoading(false);
    }
  };

  const handleAddCustomFooterLogoFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setCustomFooterUrlError(null);
      onAddFooterLogoFile(file);
    }
    e.target.value = '';
  };

  const handleLoadCustomFooterLogoUrl = async () => {
    setCustomFooterUrlError(null);
    setCustomFooterUrlLoading(true);
    try {
      const res = await onAddFooterLogoUrl(customFooterUrlInput);
      if (res.ok) {
        setCustomFooterUrlInput('');
      } else {
        setCustomFooterUrlError(
          res.error || 'No se pudo cargar el logo desde la URL.'
        );
      }
    } finally {
      setCustomFooterUrlLoading(false);
    }
  };

  const applyImportedResult = (
    result: GoogleSheetsImportResult,
    action: 'import' | 'update',
    sourceLabel: string,
    extraNote?: string
  ) => {
    const incomingHasImages = result.items.some((it) => Boolean(it.imagen?.trim()));
    const incomingHasAcabado = result.items.some(
      (it) => Boolean(it.acabado?.trim()) || Boolean(it.acabadoImagen?.trim())
    );
    const incomingHasSpaces = result.items.some((it) =>
      Boolean(it.espacio?.trim())
    );

    onChange((prev) => {
      const currentItems = prev.items;
      const isOnlyEmptyRow =
        currentItems.length === 1 &&
        !currentItems[0].producto.trim() &&
        !currentItems[0].descripcion.trim() &&
        currentItems[0].valor === 0;

      const extraFlags: Partial<ProformaData> = {
        ...(incomingHasImages ? { showProductImageColumn: true } : {}),
        ...(incomingHasAcabado ? { showAcabadoColumn: true } : {}),
        ...(incomingHasSpaces && prev.showSpaceSubtotals === undefined
          ? { showSpaceSubtotals: true }
          : {}),
      };

      if (action === 'update' && sheetsConfig.strategy === 'append') {
        const byName = new Map(
          result.items.map((it) => [it.producto.trim().toLowerCase(), it])
        );
        const matchedNames = new Set<string>();

        const updatedExisting = (isOnlyEmptyRow ? [] : currentItems).map(
          (existing) => {
            const key = existing.producto.trim().toLowerCase();
            const incoming = byName.get(key);
            if (incoming) {
              matchedNames.add(key);
              return {
                ...existing,
                descripcion: incoming.descripcion || existing.descripcion,
                cantidad: incoming.cantidad,
                unidad: incoming.unidad,
                valor: incoming.valor,
                ...(incoming.espacio ? { espacio: incoming.espacio } : {}),
                ...(incoming.acabado ? { acabado: incoming.acabado } : {}),
                ...(incoming.acabadoImagen
                  ? { acabadoImagen: incoming.acabadoImagen }
                  : {}),
                ...(incoming.imagen && !existing.imagen
                  ? { imagen: incoming.imagen }
                  : {}),
              };
            }
            return existing;
          }
        );

        const newlyAdded = result.items.filter(
          (it) => !matchedNames.has(it.producto.trim().toLowerCase())
        );

        return {
          ...prev,
          ...extraFlags,
          items: [...updatedExisting, ...newlyAdded],
        };
      }

      if (sheetsConfig.strategy === 'append' && !isOnlyEmptyRow) {
        return {
          ...prev,
          ...extraFlags,
          items: [...currentItems, ...result.items],
        };
      }

      return {
        ...prev,
        ...extraFlags,
        items: result.items,
      };
    });

    const sheetInfo = result.sheetNameUsed
      ? ` (hoja "${result.sheetNameUsed}")`
      : '';
    const ignoredNote =
      result.ignoredCount > 0
        ? ` (${result.ignoredCount} fila${result.ignoredCount === 1 ? '' : 's'} ignorada${result.ignoredCount === 1 ? '' : 's'} por estar vacía, tener Valor 0/no numérico o fila de totales)`
        : '';
    setSheetsStatus({
      text: `${sourceLabel}${sheetInfo}: ${result.items.length} línea${result.items.length === 1 ? '' : 's'} ${action === 'update' ? 'actualizada' : 'importada'}${result.items.length === 1 ? '' : 's'}${extraNote ? ` · ${extraNote}` : ''}${ignoredNote}.`,
    });
  };

  const targetSheetName =
    sheetsConfig.sheetName.trim() || DEFAULT_IMPORT_SHEET_NAME;

  const handleImportFromSheets = async (action: 'import' | 'update') => {
    setSheetsLoading(true);
    setSheetsStatus(null);
    setPendingSheetChoice(null);
    try {
      const result = await fetchAndParseGoogleSheetProducts(
        sheetsConfig.sheetUrl,
        targetSheetName
      );
      applyImportedResult(result, action, 'Google Sheets');
      onSheetsConfigChange({
        ...sheetsConfig,
        mode: 'sheets',
        lastImportedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof SpreadsheetSheetNotFoundError) {
        setPendingSheetChoice({
          error: err,
          action,
          sourceKind: 'sheets',
        });
      }
      setSheetsStatus({
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo importar desde Google Sheets.',
        isError: true,
      });
    } finally {
      setSheetsLoading(false);
    }
  };

  const applyExtractedExcelImagesToProforma = (
    incomingImages: VisualReferenceItem[],
    mode: 'replace' | 'append'
  ): number => {
    if (!Array.isArray(incomingImages) || incomingImages.length === 0) {
      return 0;
    }

    setShowStarterVisualRefs(true);
    setVisualRefError(null);
    onChange((prev) => {
      const currentActive = (prev.visualReferences ?? []).filter((r) =>
        isVisualReferenceActive(r)
      );

      let priorRefsForRestore: VisualReferenceItem[] = currentActive;
      if (priorRefsForRestore.length === 0) {
        const localRec = loadSavedProformas().find(
          (rec) =>
            rec.id === prev.id ||
            (prev.consecutivo > 0 && rec.consecutivo === prev.consecutivo)
        );
        const remoteRec = loadRemoteHistoryCache().records.find(
          (rec) =>
            rec.id === prev.id ||
            (prev.consecutivo > 0 && rec.consecutivo === prev.consecutivo)
        );
        const historicRefs =
          localRec?.data?.visualReferences ??
          remoteRec?.data?.visualReferences ??
          [];
        priorRefsForRestore = historicRefs.filter((r) =>
          isVisualReferenceActive(r)
        );
      }

      const normLabel = (val?: string) =>
        String(val ?? '')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim()
          .toLowerCase();

      const resolveIncomingWithHistory = (
        img: VisualReferenceItem,
        idx: number
      ): VisualReferenceItem => {
        const baseId = `vref-xlsx-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
        if (priorRefsForRestore.length > 0) {
          const imgCaption = normLabel(img.caption);
          const imgName = normLabel(img.name);
          const byText =
            imgCaption || (imgName && !/^imagen\s+\d+$/.test(imgName))
              ? priorRefsForRestore.find((p) => {
                  const pCap = normLabel(p.caption);
                  const pName = normLabel(p.name);
                  return (
                    (imgCaption && pCap && imgCaption === pCap) ||
                    (imgName && pName && imgName === pName)
                  );
                })
              : undefined;
          const match =
            byText ??
            priorRefsForRestore.find((p) => p.slotIndex === idx) ??
            priorRefsForRestore[idx];

          if (match) {
            return {
              ...img,
              id: baseId,
              size: match.size ?? img.size ?? 'small',
              ...(match.customWidthPct !== undefined
                ? { customWidthPct: match.customWidthPct }
                : {}),
              ...(match.customHeightPx !== undefined
                ? { customHeightPx: match.customHeightPx }
                : {}),
            };
          }
        }

        return {
          ...img,
          id: baseId,
          size: img.size ?? 'small',
        };
      };

      const existingActive = mode === 'append' ? currentActive : [];
      const baseIndex = existingActive.length;
      const clonedIncoming = incomingImages.map((img, idx) =>
        resolveIncomingWithHistory(img, baseIndex + idx)
      );

      const merged = [...existingActive, ...clonedIncoming].map((item, idx) => ({
        ...item,
        slotIndex: idx,
      }));
      return {
        ...prev,
        visualReferences: merged,
      };
    });
    return incomingImages.length;
  };

  const handleSpreadsheetFileUpload = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSheetsLoading(true);
    setSheetsStatus(null);
    setPendingSheetChoice(null);
    try {
      if (isSpreadsheetExcelFile(file)) {
        const rawBuf = await file.arrayBuffer();
        loadedExcelBufferRef.current = rawBuf;
        const loaded = await readExcelWorkbookFile(file, targetSheetName);
        setLoadedExcel(loaded);
        setSelectedExcelSheet(loaded.defaultSheet);
        setSheetsStatus({
          text: `Archivo "${loaded.fileName}" cargado (${loaded.sheetNames.length} ${
            loaded.sheetNames.length === 1 ? 'hoja' : 'hojas'
          }). Hoja preseleccionada: "${loaded.defaultSheet}". Al hacer clic en "Importar hoja" se extraerán códigos, espacios, acabados, fórmulas y fotos incrustadas automáticamente.`,
        });
      } else {
        loadedExcelBufferRef.current = null;
        setLoadedExcel(null);
        setSelectedExcelSheet('');
        const result = await parseUploadedSpreadsheetFile(file, targetSheetName);
        applyImportedResult(result, 'import', `Archivo "${file.name}"`);
      }
    } catch (err) {
      if (err instanceof SpreadsheetSheetNotFoundError) {
        setPendingSheetChoice({
          error: err,
          action: 'import',
          sourceKind: 'file',
        });
      }
      setSheetsStatus({
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo leer el archivo seleccionado.',
        isError: true,
      });
    } finally {
      setSheetsLoading(false);
    }
  };

  const handleImportSelectedExcelSheet = async () => {
    if (!loadedExcel) return;
    const sheetToRead = selectedExcelSheet || loadedExcel.defaultSheet;
    setSheetsLoading(true);
    setSheetsStatus(null);

    try {
      if (
        loadedExcelBufferRef.current &&
        loadedExcel.fileName.toLowerCase().endsWith('.xlsx')
      ) {
        const parsed = await parseXlsxWithImages(loadedExcelBufferRef.current, {
          sheetName: sheetToRead,
          fileName: loadedExcel.fileName,
          includeSkuFallback: true,
        });
        if (parsed.items.length > 0) {
          const defaultUnit = proformaType === 'cielos_pisos' ? 'm²' : 'und(s)';
          const mappedItems: ProductLineItem[] = parsed.items.map((row, idx) => ({
            id: `xlsx-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
            producto: row.codigo || `ITEM-${idx + 1}`,
            descripcion: row.descripcion,
            cantidad: row.cantidad > 0 ? row.cantidad : 1,
            unidad: row.unidad || defaultUnit,
            valor: Math.round(row.valor * 100) / 100,
            valorUnitario:
              row.valorUnitario > 0
                ? Math.round(row.valorUnitario * 100) / 100
                : row.cantidad > 0
                  ? Math.round((row.valor / row.cantidad) * 100) / 100
                  : Math.round(row.valor * 100) / 100,
            cantidadUnlocked: true,
            ...(row.espacio ? { espacio: row.espacio } : {}),
            ...(row.acabado ? { acabado: row.acabado } : {}),
            ...(row.acabadoImagen ? { acabadoImagen: row.acabadoImagen } : {}),
            ...(row.imagenUrl ? { imagen: row.imagenUrl } : {}),
          }));
          const imgParts: string[] = [];
          const withImg = mappedItems.filter((it) => Boolean(it.imagen)).length;
          if (withImg > 0) imgParts.push(`${withImg} con imagen`);
          if (parsed.skuFallbackMatchedCount > 0) {
            imgParts.push(`${parsed.skuFallbackMatchedCount} por respaldo SKU`);
          }
          if (parsed.headerRowIndex > 0) {
            imgParts.push(`encabezado fila ${parsed.headerRowIndex + 1}`);
          }
          applyImportedResult(
            {
              items: mappedItems,
              ignoredCount: parsed.ignoredCount,
              sheetNameUsed: parsed.sheetNameUsed,
            },
            'import',
            `Archivo "${loadedExcel.fileName}"`,
            imgParts.join(', ')
          );
          return;
        }
      }

      const result = parseWorkbookSheetByName(
        loadedExcel.workbook,
        sheetToRead,
        `el archivo "${loadedExcel.fileName}"`
      );
      applyImportedResult(
        result,
        'import',
        `Archivo "${loadedExcel.fileName}"`
      );
    } catch (err) {
      setSheetsStatus({
        text:
          err instanceof Error
            ? err.message
            : `No se pudo leer la hoja "${sheetToRead}".`,
        isError: true,
      });
    } finally {
      setSheetsLoading(false);
    }
  };

  const handleBatchMatchImagesByCode = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files || files.length === 0) return;
    setBatchMatchLoading(true);
    try {
      const res = await matchUploadedImagesToItems(files, data.items, {
        overwriteExisting: true,
      });
      onChange((prev) => ({
        ...prev,
        items: res.updatedItems,
        ...(res.matchedProductCount > 0 ? { showProductImageColumn: true } : {}),
        ...(res.matchedFinishCount > 0 ? { showAcabadoColumn: true } : {}),
      }));
      setSheetsStatus({
        text: `Emparejado completado (${res.totalFilesScanned} archivo(s)): ${res.matchedProductCount} imagen(es) de producto y ${res.matchedFinishCount} de acabado asignadas.${
          res.unmatchedFileNames.length > 0
            ? ` Sin coincidencia: ${res.unmatchedFileNames.slice(0, 6).join(', ')}${res.unmatchedFileNames.length > 6 ? '...' : ''}.`
            : ''
        }`,
      });
      flashBanner(
        `${res.matchedProductCount + res.matchedFinishCount} imagen(es) emparejadas`
      );
    } catch (err) {
      setSheetsStatus({
        text:
          err instanceof Error
            ? err.message
            : 'No se pudieron emparejar las imágenes.',
        isError: true,
      });
    } finally {
      setBatchMatchLoading(false);
    }
  };

  const handleFinishImageUpload = (itemId: string, file: File) => {
    processProductImageFile(file)
      .then((res) => {
        onChange((prev) => ({
          ...prev,
          showAcabadoColumn: true,
          items: prev.items.map((it) =>
            it.id === itemId ? { ...it, acabadoImagen: res.dataUrl } : it
          ),
        }));
      })
      .catch((err) => {
        flashBanner(
          err instanceof Error ? err.message : 'No se pudo cargar la muestra.'
        );
      });
  };

  const handlePickAvailableSheet = (chosenSheet: string) => {
    if (!pendingSheetChoice) return;
    try {
      const result = parseWorkbookSheetByName(
        pendingSheetChoice.error.workbook,
        chosenSheet,
        pendingSheetChoice.error.sourceLabel
      );
      applyImportedResult(
        result,
        pendingSheetChoice.action,
        pendingSheetChoice.sourceKind === 'sheets'
          ? 'Google Sheets'
          : pendingSheetChoice.error.sourceLabel
      );
      if (pendingSheetChoice.sourceKind === 'sheets') {
        onSheetsConfigChange({
          ...sheetsConfig,
          mode: 'sheets',
          lastImportedAt: new Date().toISOString(),
        });
      }
      setPendingSheetChoice(null);
    } catch (err) {
      setSheetsStatus({
        text:
          err instanceof Error
            ? err.message
            : `No se pudo leer la hoja "${chosenSheet}".`,
        isError: true,
      });
    }
  };

  const flashBanner = (msg: string) => {
    setSavedBanner(msg);
    setTimeout(() => setSavedBanner(null), 2600);
  };

  const filteredSavedClients = useMemo(() => {
    const q = normalizeProductSearchText(data.clientProject.cliente);
    if (!q) return savedClients;
    return savedClients.filter((c) =>
      normalizeProductSearchText(
        [c.cliente, c.contacto, c.telefono, c.correo, c.ubicacion].join(' ')
      ).includes(q)
    );
  }, [savedClients, data.clientProject.cliente]);

  const matchingSavedClientByName = useMemo(() => {
    const currentName = data.clientProject.cliente.trim().toLowerCase();
    if (!currentName) return undefined;
    return savedClients.find(
      (c) => c.cliente.trim().toLowerCase() === currentName
    );
  }, [savedClients, data.clientProject.cliente]);

  const handleSelectSavedClient = (clientId: string) => {
    const chosen = savedClients.find((c) => c.id === clientId);
    if (!chosen) return;
    onChange((prev) => ({
      ...prev,
      clientProject: {
        ...prev.clientProject,
        cliente: chosen.cliente,
        contacto: chosen.contacto,
        telefono: chosen.telefono,
        correo: chosen.correo,
        ubicacion: chosen.ubicacion,
      },
    }));
    setShowClientSuggestions(false);
    flashBanner(
      `Datos de "${chosen.cliente}" cargados. Puedes editar cualquier campo para esta cotización.`
    );
  };

  const handleQuickSaveClient = (mode: 'upsert' | 'create') => {
    const cp = data.clientProject;
    if (!cp.cliente.trim()) return;
    onSaveClientToDirectory(
      {
        cliente: cp.cliente.trim(),
        contacto: cp.contacto.trim(),
        telefono: cp.telefono.trim(),
        correo: cp.correo.trim(),
        ubicacion: cp.ubicacion.trim(),
      },
      mode
    );
  };

  const updateClientProject = (
    field: keyof ProformaData['clientProject'],
    value: string
  ) => {
    onChange((prev) => ({
      ...prev,
      clientProject: {
        ...prev.clientProject,
        [field]: value,
      },
    }));
  };

  const updateCompany = (field: keyof CompanyInfo, value: string) => {
    onChange((prev) => ({
      ...prev,
      company: {
        ...prev.company,
        [field]: value,
      },
    }));
  };

  const handleChangeProformaType = (nextType: ProformaType) => {
    const matchedTermino = findBestTerminoForProformaType(
      terminosTemplates,
      nextType
    );
    const defaultShowImg = getDefaultShowImageColumn(nextType);

    onChange((prev) => {
      const prevType: ProformaType = prev.proformaType ?? 'mobiliario';
      let nextTerminosUpdate: Partial<
        Pick<ProformaData, 'terminosBlocks' | 'terminosCondiciones'>
      > = {};
      if (matchedTermino) {
        const currentBlocks = resolveTerminosBlocks(prev);
        const normalizedContent = normalizeSpreadsheetParagraphs(
          matchedTermino.contenido
        );
        const firstId =
          currentBlocks[0]?.id ??
          `term-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        const nextFirstBlock: TerminoBlock = {
          id: firstId,
          titulo: matchedTermino.titulo,
          subtitulo: '',
          contenido: normalizedContent,
          tipoCotizacion: matchedTermino.tipoCotizacion,
        };
        const nextBlocks =
          currentBlocks.length > 0
            ? [nextFirstBlock, ...currentBlocks.slice(1)]
            : [nextFirstBlock];
        nextTerminosUpdate = {
          terminosBlocks: nextBlocks,
          terminosCondiciones: joinTerminosBlocksToString(nextBlocks),
        };
      }
      return {
        ...prev,
        proformaType: nextType,
        showProductImageColumn: defaultShowImg,
        ...nextTerminosUpdate,
        items: prev.items.map((item) => {
          if (nextType === 'cielos_pisos') {
            const qty = Number(item.cantidad) > 0 ? Number(item.cantidad) : 1;
            const unitPrice =
              typeof item.valorUnitario === 'number'
                ? item.valorUnitario
                : Number(item.valor) > 0 && qty > 0
                  ? Number((Number(item.valor) / qty).toFixed(2))
                  : 0;
            return {
              ...item,
              unidad: 'm²',
              valorUnitario: unitPrice,
            };
          }

          const trimmedUnit = item.unidad.trim();
          const isSquareMeterUnit = /^(m²|m2|m\^2)$/i.test(trimmedUnit);
          const hasManualUnit = manualUnitItemIdsRef.current.has(item.id);
          const shouldResetToDefaultUnit =
            (prevType === 'cielos_pisos' && (!hasManualUnit || isSquareMeterUnit || !trimmedUnit)) ||
            (!hasManualUnit && (isSquareMeterUnit || !trimmedUnit));

          if (shouldResetToDefaultUnit) {
            return {
              ...item,
              unidad: 'und(s)',
            };
          }

          return item;
        }),
      };
    });

    if (matchedTermino) {
      flashBanner(
        `Términos y condiciones actualizados desde "${matchedTermino.titulo}".`
      );
    }
  };

  const updateItem = (
    id: string,
    field: keyof ProductLineItem,
    value: string | number | boolean | string[] | ProductImageLayout | undefined
  ) => {
    if (field === 'unidad') {
      const unitStr = String(value ?? '').trim();
      if (unitStr && unitStr !== 'und(s)' && !/^(m²|m2|m\^2)$/i.test(unitStr)) {
        manualUnitItemIdsRef.current.add(id);
      } else if (!unitStr || unitStr === 'und(s)') {
        manualUnitItemIdsRef.current.delete(id);
      }
    }
    onChange((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      ),
    }));
  };

  const getEffectiveUnitPrice = (item: ProductLineItem): number => {
    if (
      typeof item.valorUnitario === 'number' &&
      Number.isFinite(item.valorUnitario)
    ) {
      return item.valorUnitario;
    }
    const qty = Number(item.cantidad);
    const totalVal = Number(item.valor);
    if (Number.isFinite(qty) && qty > 0 && Number.isFinite(totalVal)) {
      return Math.round((totalVal / qty) * 100) / 100;
    }
    return 0;
  };

  const updateItemPricing = (
    id: string,
    field: 'cantidad' | 'valorUnitario' | 'valor',
    numericValue: number,
    isCielosPisos: boolean
  ) => {
    const safeVal = Number.isFinite(numericValue)
      ? Math.max(0, numericValue)
      : 0;
    onChange((prev) => {
      const mergeMap = computeProductCellMergeMap(prev.items);
      return {
        ...prev,
        items: prev.items.map((item, idx) => {
          if (item.id !== id) return item;
          const rowMerge = mergeMap[idx];
          if (field === 'cantidad' && rowMerge?.cantidad.isMergedChild) {
            return item;
          }
          if (
            (field === 'valor' || field === 'valorUnitario') &&
            rowMerge?.valor.isMergedChild
          ) {
            return item;
          }
          if (field === 'cantidad') {
            const unitPrice = getEffectiveUnitPrice(item);
            const nextTotal = rowMerge?.valor.isMergedChild
              ? item.valor
              : Math.round(safeVal * unitPrice * 100) / 100;
            return {
              ...item,
              cantidad: safeVal,
              ...(isCielosPisos && !item.unidad.trim() ? { unidad: 'm²' } : {}),
              ...(!rowMerge?.valor.isMergedChild
                ? { valorUnitario: unitPrice, valor: nextTotal }
                : {}),
            };
          }
          if (field === 'valorUnitario') {
            const qty = Number.isFinite(Number(item.cantidad))
              ? Math.max(0, Number(item.cantidad))
              : 0;
            const nextTotal = Math.round(qty * safeVal * 100) / 100;
            return {
              ...item,
              ...(isCielosPisos && !item.unidad.trim() ? { unidad: 'm²' } : {}),
              valorUnitario: safeVal,
              valor: nextTotal,
            };
          }
          if (rowMerge?.cantidad.isMergedChild) {
            return {
              ...item,
              valor: safeVal,
              valorUnitario: safeVal,
            };
          }
          const qty = Number.isFinite(Number(item.cantidad))
            ? Number(item.cantidad)
            : 0;
          const nextUnit =
            qty > 0
              ? Math.round((safeVal / qty) * 100) / 100
              : getEffectiveUnitPrice(item);
          return {
            ...item,
            valor: safeVal,
            valorUnitario: nextUnit,
          };
        }),
      };
    });
  };

  const applyItemImagesChange = (
    itemId: string,
    buildNext: (currentImages: string[]) => string[]
  ) => {
    onChange((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id !== itemId) return it;
        const nextList = buildNext(getProductItemImages(it));
        const patch = buildItemImagesPatch(nextList);
        return {
          ...it,
          imagen: patch.imagen,
          imagenes: patch.imagenes,
        };
      }),
    }));
  };

  const handleItemImageUpload = async (itemId: string, files: File[]) => {
    if (!files || files.length === 0) return;
    setItemImageErrors((prev) => ({ ...prev, [itemId]: null }));
    const replaceIdx = pendingReplaceImageIdxRef.current[itemId] ?? null;
    pendingReplaceImageIdxRef.current[itemId] = null;
    try {
      const processedList = await Promise.all(
        files.map((f) => processProductImageFile(f))
      );
      const uploadedUrls = processedList.map((p) => p.dataUrl).filter(Boolean);
      if (uploadedUrls.length === 0) return;
      applyItemImagesChange(itemId, (curr) => {
        if (replaceIdx !== null && replaceIdx >= 0 && replaceIdx < curr.length) {
          const next = [...curr];
          next[replaceIdx] = uploadedUrls[0];
          if (uploadedUrls.length > 1) {
            next.push(...uploadedUrls.slice(1));
          }
          return next;
        }
        return [...curr, ...uploadedUrls];
      });
      flashBanner(
        replaceIdx !== null
          ? 'Imagen de producto reemplazada.'
          : uploadedUrls.length > 1
            ? `${uploadedUrls.length} imágenes agregadas al producto.`
            : 'Imagen agregada al producto.'
      );
    } catch (err) {
      setItemImageErrors((prev) => ({
        ...prev,
        [itemId]:
          err instanceof Error ? err.message : 'No se pudo cargar la imagen.',
      }));
    }
  };

  const handleLoadItemImageUrl = async (itemId: string) => {
    const rawUrl = (itemImageUrlInputs[itemId] ?? '').trim();
    if (!rawUrl) {
      setItemImageErrors((prev) => ({
        ...prev,
        [itemId]: 'Pega una URL de imagen o enlace de Google Drive para agregar.',
      }));
      return;
    }
    setItemImageErrors((prev) => ({ ...prev, [itemId]: null }));
    setItemImageLoading((prev) => ({ ...prev, [itemId]: true }));
    try {
      const resolved = await resolveAndValidateImageUrl(rawUrl);
      applyItemImagesChange(itemId, (curr) => [...curr, resolved.url]);
      setItemImageUrlInputs((prev) => ({ ...prev, [itemId]: '' }));
      flashBanner(
        resolved.isGoogleDrive
          ? 'Imagen de Google Drive agregada al producto.'
          : 'Imagen desde URL agregada al producto.'
      );
    } catch (err) {
      setItemImageErrors((prev) => ({
        ...prev,
        [itemId]:
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la imagen desde el enlace.',
      }));
    } finally {
      setItemImageLoading((prev) => ({ ...prev, [itemId]: false }));
    }
  };

  const removeItemImageAt = (itemId: string, imgIdx: number) => {
    applyItemImagesChange(itemId, (curr) =>
      curr.filter((_, idx) => idx !== imgIdx)
    );
    setItemImageErrors((prev) => ({ ...prev, [itemId]: null }));
  };

  const starterVisualRefs: VisualReferenceItem[] = [
    {
      id: 'vref-starter-0',
      slotIndex: 0,
      imageDataUrl: '',
      caption: '',
      size: 'medium',
    },
    {
      id: 'vref-starter-1',
      slotIndex: 1,
      imageDataUrl: '',
      caption: '',
      size: 'medium',
    },
  ];

  const getMaterializedVisualRefs = (
    list: VisualReferenceItem[] | undefined
  ): VisualReferenceItem[] => {
    if (Array.isArray(list) && list.length > 0) {
      return [...list]
        .sort((a, b) => a.slotIndex - b.slotIndex)
        .map((item, idx) => ({
          ...item,
          slotIndex: idx,
          size: normalizeVisualReferenceSize(item.size),
        }));
    }
    return showStarterVisualRefs
      ? starterVisualRefs.map((item) => ({ ...item }))
      : [];
  };

  const editorVisualRefs = getMaterializedVisualRefs(data.visualReferences);

  const upsertVisualRefPatch = (
    refId: string,
    patch: Partial<VisualReferenceItem>
  ) => {
    onChange((prev) => {
      const list = getMaterializedVisualRefs(prev.visualReferences);
      const next = list.map((item, idx) =>
        item.id === refId
          ? {
              ...item,
              ...patch,
              slotIndex: idx,
            }
          : { ...item, slotIndex: idx }
      );
      return { ...prev, visualReferences: next };
    });
  };

  const handleAddVisualRefSlot = () => {
    setVisualRefError(null);
    setShowStarterVisualRefs(true);
    onChange((prev) => {
      const list = getMaterializedVisualRefs(prev.visualReferences);
      const newSlot: VisualReferenceItem = {
        id: `vref-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        slotIndex: list.length,
        imageDataUrl: '',
        caption: '',
        size: 'medium',
      };
      return { ...prev, visualReferences: [...list, newSlot] };
    });
  };

  const handleVisualRefUpload = async (refId: string, file: File) => {
    setVisualRefError(null);
    setVisualRefSlotErrors((prev) => ({ ...prev, [refId]: null }));
    try {
      const processed = await processProductImageFile(file);
      upsertVisualRefPatch(refId, {
        imageDataUrl: processed.dataUrl,
        name: processed.name,
        width: processed.width,
        height: processed.height,
        missingImage: false,
      });
      setVisualRefUrlInputs((prev) => ({ ...prev, [refId]: '' }));
      setOpenVisualRefInsertMenuId((curr) => (curr === refId ? null : curr));
      setOpenVisualRefUrlSlotIds((prev) => ({ ...prev, [refId]: false }));
    } catch (err) {
      setVisualRefSlotErrors((prev) => ({
        ...prev,
        [refId]:
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la imagen.',
      }));
    }
  };

  const handleImportVisualRefsFromExcelFile = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setExcelVisualImportLoading(true);
    setExcelVisualImportStatus(null);
    setVisualRefError(null);
    try {
      const loaded = await readVisualExcelWorkbookFile(file);
      setLoadedVisualExcel(loaded);
      setSelectedVisualExcelSheet(loaded.defaultSheet);
      setExcelVisualImportStatus({
        text: `Archivo "${loaded.fileName}" cargado (${loaded.sheetNames.length} ${
          loaded.sheetNames.length === 1 ? 'hoja' : 'hojas'
        }). Hoja preseleccionada: "${loaded.defaultSheet}". Elige la hoja y pulsa "Importar imágenes de esta hoja".`,
      });
    } catch (err) {
      setLoadedVisualExcel(null);
      setSelectedVisualExcelSheet('');
      setExcelVisualImportStatus({
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo procesar el archivo .xlsx.',
        isError: true,
      });
    } finally {
      setExcelVisualImportLoading(false);
    }
  };

  const handleImportSelectedVisualExcelSheet = async () => {
    if (!loadedVisualExcel) return;
    const sheetToRead =
      selectedVisualExcelSheet || loadedVisualExcel.defaultSheet;

    setExcelVisualImportLoading(true);
    setExcelVisualImportStatus(null);
    setVisualRefError(null);
    try {
      const extracted = await extractImagesFromExcelBuffer(
        loadedVisualExcel.buffer,
        loadedVisualExcel.workbook,
        sheetToRead
      );
      if (!extracted.sheetFound) {
        setExcelVisualImportStatus({
          text: `No se encontró la hoja "${sheetToRead}" en "${loadedVisualExcel.fileName}".`,
          isError: true,
        });
        return;
      }
      if (extracted.images.length === 0) {
        setExcelVisualImportStatus({
          text:
            extracted.warning ||
            `La hoja "${extracted.sheetName}" de "${loadedVisualExcel.fileName}" no contiene imágenes incrustadas. Puedes elegir otra hoja en el selector.`,
          isError: true,
        });
        return;
      }
      const count = applyExtractedExcelImagesToProforma(
        extracted.images,
        excelImagesStrategy
      );
      const modeDesc =
        excelImagesStrategy === 'append'
          ? 'añadida(s) al final de las existentes'
          : 'importada(s) reemplazando las existentes';
      setExcelVisualImportStatus({
        text: `"${loadedVisualExcel.fileName}" (hoja "${extracted.sheetName}"): ${count} imagen(es) ${modeDesc}.${
          extracted.warning ? ` ${extracted.warning}` : ''
        }`,
      });
      flashBanner(
        `${count} imagen(es) importada(s) desde la hoja "${extracted.sheetName}".`
      );
    } catch (err) {
      setExcelVisualImportStatus({
        text:
          err instanceof Error
            ? err.message
            : `No se pudo extraer imágenes de la hoja "${sheetToRead}".`,
        isError: true,
      });
    } finally {
      setExcelVisualImportLoading(false);
    }
  };

  const handleLoadVisualRefUrl = async (refId: string, slotPos: number) => {
    const rawUrl = visualRefUrlInputs[refId] ?? '';
    setVisualRefError(null);
    setVisualRefSlotErrors((prev) => ({ ...prev, [refId]: null }));
    setVisualRefLoading((prev) => ({ ...prev, [refId]: true }));
    try {
      const resolved = await resolveAndValidateImageUrl(rawUrl);
      upsertVisualRefPatch(refId, {
        imageDataUrl: resolved.url,
        name: resolved.name,
        missingImage: false,
      });
      setVisualRefUrlInputs((prev) => ({ ...prev, [refId]: resolved.url }));
      setOpenVisualRefInsertMenuId((curr) => (curr === refId ? null : curr));
      setOpenVisualRefUrlSlotIds((prev) => ({ ...prev, [refId]: false }));
      flashBanner(
        resolved.isGoogleDrive
          ? `Referencia ${slotPos + 1} cargada desde Google Drive.`
          : `Referencia ${slotPos + 1} cargada desde enlace.`
      );
    } catch (err) {
      setVisualRefSlotErrors((prev) => ({
        ...prev,
        [refId]:
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la imagen desde la URL.',
      }));
    } finally {
      setVisualRefLoading((prev) => ({ ...prev, [refId]: false }));
    }
  };

  const handleVisualRefCaptionChange = (refId: string, caption: string) => {
    upsertVisualRefPatch(refId, { caption });
  };

  const handleVisualRefSizeChange = (
    refId: string,
    size: VisualReferenceSize
  ) => {
    upsertVisualRefPatch(refId, {
      size,
      customWidthPct: undefined,
      customHeightPx: undefined,
    });
  };

  const handleClearVisualRefImage = (refId: string) => {
    setVisualRefError(null);
    setVisualRefSlotErrors((prev) => ({ ...prev, [refId]: null }));
    setVisualRefUrlInputs((prev) => ({ ...prev, [refId]: '' }));
    setOpenVisualRefInsertMenuId((curr) => (curr === refId ? null : curr));
    setOpenVisualRefUrlSlotIds((prev) => ({ ...prev, [refId]: false }));
    upsertVisualRefPatch(refId, {
      imageDataUrl: '',
      name: '',
      width: undefined,
      height: undefined,
      missingImage: undefined,
      rotation: 0,
      fitMode: 'contain',
      cropZoom: 1,
      cropX: 50,
      cropY: 50,
    });
  };

  const handleDeleteVisualRefSlot = (refId: string) => {
    setVisualRefError(null);
    setVisualRefSlotErrors((prev) => ({ ...prev, [refId]: null }));
    setVisualRefUrlInputs((prev) => ({ ...prev, [refId]: '' }));
    const current = editorVisualRefs;
    const remaining = current
      .filter((r) => r.id !== refId)
      .map((item, idx) => ({ ...item, slotIndex: idx }));
    if (remaining.length === 0) {
      setShowStarterVisualRefs(false);
    }
    onChange((prev) => ({
      ...prev,
      visualReferences: remaining,
    }));
  };

  const handleReorderVisualRefs = (fromId: string, toId: string) => {
    if (!fromId || !toId || fromId === toId) return;
    onChange((prev) => {
      const list = getMaterializedVisualRefs(prev.visualReferences);
      const fromIdx = list.findIndex((r) => r.id === fromId);
      const toIdx = list.findIndex((r) => r.id === toId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const reordered = [...list];
      const [moved] = reordered.splice(fromIdx, 1);
      reordered.splice(toIdx, 0, moved);
      return {
        ...prev,
        visualReferences: reordered.map((item, idx) => ({
          ...item,
          slotIndex: idx,
        })),
      };
    });
  };

  const moveVisualRefByStep = (refId: string, delta: -1 | 1) => {
    const idx = editorVisualRefs.findIndex((r) => r.id === refId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= editorVisualRefs.length) return;
    handleReorderVisualRefs(refId, editorVisualRefs[targetIdx].id);
  };

  const addItem = (presetName = '') => {
    const newItem: ProductLineItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      producto: presetName,
      descripcion: '',
      cantidad: 1,
      unidad: proformaType === 'cielos_pisos' ? 'm²' : 'und(s)',
      valor: 0,
      valorUnitario: 0,
      imagen: '',
    };
    if (productSearchQuery.trim()) {
      setProductSearchQuery('');
    }
    onChange((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
    }));
  };

  const toggleProductCollapsed = (itemId: string) => {
    setCollapsedProductIds((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  };

  const handleCollapseAllProducts = () => {
    const next: Record<string, boolean> = {};
    data.items.forEach((item) => {
      next[item.id] = true;
    });
    setCollapsedProductIds(next);
  };

  const handleExpandAllProducts = () => {
    setCollapsedProductIds({});
  };

  const handleJumpToProduct = (itemId: string) => {
    const wasCollapsed = Boolean(collapsedProductIds[itemId]);
    if (wasCollapsed) {
      setCollapsedProductIds((prev) => ({
        ...prev,
        [itemId]: false,
      }));
    }
    setHighlightedProductId(itemId);
    window.setTimeout(() => {
      setHighlightedProductId((current) => (current === itemId ? null : current));
    }, 1500);

    const scrollNow = () => {
      const el = productCardRefs.current[itemId];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    if (wasCollapsed) {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(scrollNow);
      });
    } else {
      scrollNow();
    }
  };

  const applyTemplate = (tpl: ProductTemplate) => {
    const newItem: ProductLineItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      producto: tpl.producto,
      descripcion: tpl.descripcion,
      cantidad: tpl.cantidad > 0 ? tpl.cantidad : 1,
      unidad:
        proformaType === 'cielos_pisos' ? 'm²' : tpl.unidad || 'und(s)',
      valor: tpl.valor >= 0 ? tpl.valor : 0,
      valorUnitario: tpl.valorUnitario,
      imagen: tpl.imagen,
      ...(Array.isArray(tpl.imagenes) && tpl.imagenes.length > 1
        ? { imagenes: tpl.imagenes }
        : {}),
      ...(tpl.imagenLayout === 'vertical'
        ? { imagenLayout: 'vertical' }
        : {}),
    };
    onChange((prev) => {
      const isOnlyEmptyRow =
        prev.items.length === 1 &&
        !prev.items[0].producto.trim() &&
        !prev.items[0].descripcion.trim() &&
        prev.items[0].valor === 0;
      return {
        ...prev,
        items: isOnlyEmptyRow ? [newItem] : [...prev.items, newItem],
      };
    });
  };

  const duplicateItem = (index: number) => {
    const source = data.items[index];
    if (!source) return;
    const { mergedWithPrev: _dropMerge, ...restSource } = source;
    const copy: ProductLineItem = {
      ...restSource,
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      producto: `${source.producto} (Copia)`,
    };
    onChange((prev) => {
      const next = [...prev.items];
      next.splice(index + 1, 0, copy);
      return { ...prev, items: sanitizeMergedItemsOrder(next) };
    });
  };

  const reorderItems = (fromId: string, toId: string) => {
    if (!fromId || !toId || fromId === toId) return;
    onChange((prev) => {
      const fromIdx = prev.items.findIndex((it) => it.id === fromId);
      const toIdx = prev.items.findIndex((it) => it.id === toId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev.items];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, items: sanitizeMergedItemsOrder(next) };
    });
  };

  const removeItem = (id: string) => {
    onChange((prev) => ({
      ...prev,
      items: sanitizeMergedItemsOrder(prev.items.filter((item) => item.id !== id)),
    }));
  };

  const updateTerminoBlock = (
    id: string,
    field: 'titulo' | 'subtitulo' | 'contenido',
    value: string
  ) => {
    onChange((prev) => {
      const nextBlocks = resolveTerminosBlocks(prev).map((b) =>
        b.id === id ? { ...b, [field]: value } : b
      );
      return {
        ...prev,
        terminosBlocks: nextBlocks,
        terminosCondiciones: joinTerminosBlocksToString(nextBlocks),
      };
    });
  };

  const addTerminoBlock = () => {
    const newBlock: TerminoBlock = {
      id: `term-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      titulo: '',
      subtitulo: '',
      contenido: '',
    };
    onChange((prev) => {
      const nextBlocks = [...resolveTerminosBlocks(prev), newBlock];
      return {
        ...prev,
        terminosBlocks: nextBlocks,
        terminosCondiciones: joinTerminosBlocksToString(nextBlocks),
      };
    });
  };

  const removeTerminoBlock = (id: string) => {
    onChange((prev) => {
      const nextBlocks = resolveTerminosBlocks(prev).filter((b) => b.id !== id);
      return {
        ...prev,
        terminosBlocks: nextBlocks,
        terminosCondiciones: joinTerminosBlocksToString(nextBlocks),
      };
    });
  };

  const moveTerminoBlock = (id: string, direction: 'up' | 'down') => {
    onChange((prev) => {
      const list = [...resolveTerminosBlocks(prev)];
      const idx = list.findIndex((b) => b.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= list.length) return prev;
      [list[idx], list[targetIdx]] = [list[targetIdx], list[idx]];
      return {
        ...prev,
        terminosBlocks: list,
        terminosCondiciones: joinTerminosBlocksToString(list),
      };
    });
  };

  const applyTerminoTemplateToBlock = (blockId: string, templateId: string) => {
    if (!templateId) return;
    const tpl = terminosTemplates.find((item) => item.id === templateId);
    if (!tpl) return;

    onChange((prev) => {
      const nextBlocks = resolveTerminosBlocks(prev).map((b) =>
        b.id === blockId
          ? {
              ...b,
              titulo: tpl.titulo,
              subtitulo: '',
              tipoCotizacion: tpl.tipoCotizacion,
              contenido: normalizeSpreadsheetParagraphs(tpl.contenido),
            }
          : b
      );
      return {
        ...prev,
        terminosBlocks: nextBlocks,
        terminosCondiciones: joinTerminosBlocksToString(nextBlocks),
      };
    });
    setOpenTerminoTitleId(null);
    flashBanner(`Términos "${tpl.titulo}" aplicados desde TERMINOS_Y_CONDICIONES.`);
  };

  const updateSpecBlock = (
    id: string,
    field: keyof SpecBlock,
    value: string
  ) => {
    onChange((prev) => ({
      ...prev,
      specBlocks: prev.specBlocks.map((b) =>
        b.id === id ? { ...b, [field]: value } : b
      ),
    }));
  };

  const addSpecBlock = () => {
    const newBlock: SpecBlock = {
      id: `spec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      titulo: '',
      subtitulo: '',
      contenido: '',
    };
    onChange((prev) => ({
      ...prev,
      specBlocks: [...prev.specBlocks, newBlock],
    }));
  };

  const removeSpecBlock = (id: string) => {
    onChange((prev) => ({
      ...prev,
      specBlocks: prev.specBlocks.filter((b) => b.id !== id),
    }));
  };

  const moveSpecBlock = (id: string, direction: 'up' | 'down') => {
    onChange((prev) => {
      const list = [...prev.specBlocks];
      const idx = list.findIndex((b) => b.id === id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= list.length) return prev;
      [list[idx], list[targetIdx]] = [list[targetIdx], list[idx]];
      return {
        ...prev,
        specBlocks: list,
      };
    });
  };

  const applyAranTemplateToBlock = (blockId: string, templateId: string) => {
    if (!templateId) return;
    const tpl = aranTemplates.find((item) => item.id === templateId);
    if (!tpl) return;

    onChange((prev) => ({
      ...prev,
      specBlocks: prev.specBlocks.map((b) =>
        b.id === blockId
          ? {
              ...b,
              titulo: tpl.titulo,
              subtitulo: tpl.subtitulo,
              contenido: normalizeSpreadsheetParagraphs(tpl.contenido),
            }
          : b
      ),
    }));
    setOpenSpecTitleId(null);
    flashBanner(`Plantilla "${tpl.titulo}" aplicada desde ESPECIFICACIONES.`);
  };

  const updateBank = (field: keyof BankAccountInfo, value: string) => {
    onChange((prev) => ({
      ...prev,
      bankAccount: {
        ...prev.bankAccount,
        [field]: value,
      },
    }));
  };

  const updatePaymentRow = (
    id: string,
    field: keyof PaymentScheduleItem,
    value: string | number
  ) => {
    onChange((prev) => ({
      ...prev,
      paymentSchedule: prev.paymentSchedule.map((row) =>
        row.id === id ? { ...row, [field]: value } : row
      ),
    }));
  };

  const addPaymentRow = () => {
    onChange((prev) => ({
      ...prev,
      paymentSchedule: [
        ...prev.paymentSchedule,
        {
          id: `pago-${Date.now()}`,
          concepto: `${prev.paymentSchedule.length + 1}° Pago — Hito adicional`,
          porcentaje: 0,
        },
      ],
    }));
  };

  const removePaymentRow = (id: string) => {
    onChange((prev) => ({
      ...prev,
      paymentSchedule: prev.paymentSchedule.filter((r) => r.id !== id),
    }));
  };

  const inputClass =
    'w-full rounded-md border border-[#DCDAD3] bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 transition-colors focus:border-[#8C5A32] focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-amber-500';
  const labelClass =
    'mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400';

  const isSheetsImportReady =
    Boolean(sheetsConfig.sheetUrl.trim()) && !sheetsStatus?.isError;
  const isExcelFileImportReady =
    Boolean(loadedExcel) || (sheetsStatus !== null && !sheetsStatus.isError);
  const isExcelSheetReady =
    Boolean(selectedExcelSheet.trim()) && !sheetsStatus?.isError;
  const isAranConnected =
    Boolean(aranScriptUrl.trim()) && aranLastStatus !== 'error';

  const activeVisualRefsCount = (data.visualReferences ?? []).filter((r) =>
    isVisualReferenceActive(r)
  ).length;

  const tabs: Array<{ id: EditorTab; label: string }> = [
    { id: 'cliente', label: '1. Cliente y Proyecto' },
    { id: 'productos', label: `2. Productos (${data.items.length})` },
    {
      id: 'referencias',
      label:
        activeVisualRefsCount > 0
          ? `3. Referencias Visuales (${activeVisualRefsCount})`
          : '3. Referencias Visuales',
    },
    { id: 'terminos', label: '4. Términos y Acabados' },
    { id: 'banco', label: '5. Banco y Pagos' },
  ];

  return (
    <div
      ref={editorRootRef}
      className="flex flex-col rounded-xl border border-[#E3E1DA] bg-white shadow-[0_1px_3px_rgba(24,24,27,0.04)] transition-all duration-150 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none"
    >
      {/* Selector Dividido / Solo Editor centrado encima + sub-pestañas sticky del formulario */}
      <div
        className={`sticky z-10 rounded-t-xl border-b border-[#E5E4DF] bg-[#FAF9F6] shadow-[0_1px_2px_rgba(24,24,27,0.03)] dark:border-zinc-800 dark:bg-zinc-900 ${
          isSplitScrollContainer
            ? 'top-[var(--olmo-workspace-top,0px)] xl:top-0'
            : 'top-[var(--olmo-workspace-top,0px)]'
        }`}
      >
        {(onChangeLayoutMode || onChangeTranslationOptions) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEAE3] px-3 py-1.5 dark:border-zinc-800">
            {onChangeLayoutMode ? (
              <div
                role="group"
                aria-label="Modo de vista del editor"
                className="hidden xl:inline-flex items-center rounded-md border border-[#E5E4DF] bg-white p-0.5 shadow-2xs dark:border-zinc-700 dark:bg-zinc-950"
              >
                <button
                  type="button"
                  onClick={() => onChangeLayoutMode('split')}
                  aria-pressed={layoutMode === 'split'}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    layoutMode === 'split'
                      ? 'bg-[#FAF6F1] font-semibold text-zinc-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Dividido</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLayoutMode('editor')}
                  aria-pressed={layoutMode === 'editor'}
                  className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    layoutMode === 'editor'
                      ? 'bg-[#FAF6F1] font-semibold text-zinc-900 shadow-2xs dark:bg-zinc-800 dark:text-zinc-100'
                      : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                  }`}
                >
                  <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Solo Editor</span>
                </button>
              </div>
            ) : (
              <span />
            )}

            {onChangeTranslationOptions && (
              <div
                className="flex flex-wrap items-center gap-1.5 ml-auto"
                title="Traduce únicamente Vista Previa y PDF sin alterar tus textos guardados en español"
              >
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <Languages className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]" aria-hidden="true" />
                  <span className="hidden sm:inline">Previa/PDF:</span>
                </span>
                <div
                  role="group"
                  aria-label="Idioma de Vista Previa y PDF"
                  className="inline-flex items-center rounded-md border border-[#E5E4DF] bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTranslationOptions({
                        language: 'es',
                        forceEnglishAll: false,
                      })
                    }
                    aria-pressed={
                      translationOptions.language === 'es' &&
                      !translationOptions.forceEnglishAll
                    }
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      translationOptions.language === 'es' &&
                      !translationOptions.forceEnglishAll
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    Español
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTranslationOptions({
                        ...translationOptions,
                        language: 'en',
                      })
                    }
                    aria-pressed={translationOptions.language === 'en'}
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      translationOptions.language === 'en'
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    Inglés
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onChangeTranslationOptions({
                      language: !translationOptions.forceEnglishAll
                        ? 'en'
                        : translationOptions.language,
                      forceEnglishAll: !translationOptions.forceEnglishAll,
                    })
                  }
                  aria-pressed={translationOptions.forceEnglishAll}
                  className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    translationOptions.forceEnglishAll
                      ? 'border-[#8C5A32] bg-[#FAF6F1] text-[#8C5A32] dark:border-[#C68B59] dark:bg-zinc-800 dark:text-[#D59B69]'
                      : 'border-[#E5E4DF] bg-white text-zinc-600 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:text-zinc-100'
                  }`}
                >
                  Forzar inglés todo el documento
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto px-2.5 py-2">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectEditorTab(tab.id)}
                className={`rounded-lg px-3 py-2 text-xs whitespace-nowrap shrink-0 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C5A32] dark:focus-visible:ring-amber-500 ${
                  active
                    ? 'border border-[#DCDAD3] border-b-2 border-b-[#8C5A32] bg-white font-semibold text-zinc-900 shadow-xs dark:border-zinc-700 dark:border-b-amber-500 dark:bg-zinc-800 dark:text-zinc-100'
                    : 'border border-transparent font-medium text-zinc-600 hover:bg-white/75 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {savedBanner && (
        <div className="flex items-center gap-2 border-b border-[#E5E4DF] bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800 dark:border-zinc-800 dark:bg-emerald-950/70 dark:text-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{savedBanner}</span>
        </div>
      )}

      <div className="p-5 sm:p-6">
        {/* ================================================================
            TAB 1: CLIENTE, PROYECTO, CONSECUTIVO Y CONFIGURACIÓN
            ================================================================ */}
        {activeTab === 'cliente' && (
          <div className="space-y-4">
            {(activeActorName || data.trazabilidad?.trabajadoPor || (data.trazabilidad?.participantes?.length ?? 0) > 0) && (
              <div className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3.5 py-2.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-950/60">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-zinc-600 dark:text-zinc-300">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-100">
                    <Users className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#D59B69]" aria-hidden="true" />
                    <span>Trabajando ahora: {activeActorName || data.trazabilidad?.trabajadoPor || '—'}</span>
                  </span>
                  {(data.ultimoEditor || data.trazabilidad?.trabajadoPor) && (
                    <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 border border-[#ECEAE3] text-[10.5px] dark:bg-zinc-900 dark:border-zinc-700">
                      <span>Último en editar:</span>
                      <strong className="font-semibold text-zinc-800 dark:text-zinc-100">
                        {data.ultimoEditor || data.trazabilidad?.trabajadoPor}
                      </strong>
                      {(data.ultimaEdicion || data.trazabilidad?.actualizadoEn) && (
                        <span className="font-mono text-[10px] text-zinc-500">
                          (
                          {new Date(
                            data.ultimaEdicion ||
                              data.trazabilidad?.actualizadoEn ||
                              ''
                          ).toLocaleString('es-CR', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          )
                        </span>
                      )}
                    </span>
                  )}
                  {data.trazabilidad?.creadoPor && (
                    <span>Creada por: <strong className="font-semibold text-zinc-800 dark:text-zinc-200">{data.trazabilidad.creadoPor}</strong></span>
                  )}
                  {(data.trazabilidad?.participantes?.length ?? 0) > 0 && (
                    <span>
                      Han trabajado:{' '}
                      <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                        {data.trazabilidad?.participantes?.join(', ')}
                      </strong>
                    </span>
                  )}
                </div>
                {(data.trazabilidad?.historial?.length ?? 0) > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 border-t border-[#ECEAE3] pt-1.5 dark:border-zinc-800">
                    {(data.trazabilidad?.historial ?? []).slice(0, 4).map((ev, i) => (
                      <span
                        key={`${ev.at}-${i}`}
                        className="rounded bg-white px-2 py-0.5 text-[10.5px] text-zinc-600 border border-[#ECEAE3] dark:bg-zinc-900 dark:border-zinc-700 dark:text-zinc-300"
                      >
                        <strong className="text-zinc-800 dark:text-zinc-100">{ev.actor}</strong> · {ev.action} ·{' '}
                        <span className="font-mono text-[10px] text-zinc-400">
                          {new Date(ev.at).toLocaleDateString('es-CR', { day: '2-digit', month: '2-digit' })}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Consecutivo, tipo y parámetros generales (plegable, desplegada por defecto) */}
            <div
              data-undo-target="doc.consecutivo"
              className={`scroll-mt-36 transition-colors ${undoFlashClass('doc.consecutivo')}`}
            >
              <button
                type="button"
                onClick={() => toggleCollapsibleSection('section-control')}
                aria-expanded={openSections['section-control']}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2.5 text-left transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Control de Consecutivo, Tipo y Moneda
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="hidden sm:inline text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    Siguiente disponible: Nº {nextStoredConsecutivo}
                  </span>
                  {openSections['section-control'] ? (
                    <ChevronUp className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  )}
                </span>
              </button>

              {openSections['section-control'] && (
              <div className="mt-3 grid grid-cols-1 gap-4 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-4 sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-800/50">
                <div>
                  <label htmlFor="consecutivo-input" className={labelClass}>
                    Nº de Proforma (Consecutivo)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="consecutivo-input"
                      type="number"
                      min={1}
                      placeholder="Ej: 2800"
                      value={manualConsecutivoDraft}
                      onChange={(e) => {
                        setManualConsecutivoDraft(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitManualConsecutivo();
                        }
                      }}
                      className={`${inputClass} font-mono font-semibold tabular-nums`}
                    />
                    <button
                      type="button"
                      onClick={commitManualConsecutivo}
                      disabled={!isManualConsecutivoValid}
                      title="Confirmar número de consecutivo y verificar si existe en el Sheet PROFORMAS"
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        isManualConsecutivoDirty
                          ? 'border-stone-900 bg-stone-900 text-white hover:bg-stone-800 dark:border-amber-500 dark:bg-amber-600 dark:text-white'
                          : 'border-[#DCDAD3] bg-white text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Confirmar</span>
                    </button>
                    <button
                      type="button"
                      onClick={onSyncNextConsecutivo}
                      title="Asignar siguiente consecutivo automático"
                      className="rounded-md border border-[#DCDAD3] bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Auto
                    </button>
                  </div>
                  {isManualConsecutivoDirty && (
                    <p className="mt-1 text-[11px] font-medium text-[#8C5A32] dark:text-amber-400">
                      Presiona «Confirmar» o Enter para aplicar Nº {parsedDraftConsecutivo}.
                    </p>
                  )}
                </div>

                <div
                  data-undo-target="doc.proformaType"
                  className={`scroll-mt-36 ${undoFlashClass('doc.proformaType')}`}
                >
                  <label htmlFor="proforma-type-select" className={labelClass}>
                    Tipo de Proforma
                  </label>
                  <select
                    id="proforma-type-select"
                    value={proformaType}
                    onChange={(e) =>
                      handleChangeProformaType(e.target.value as ProformaType)
                    }
                    className={`${inputClass} font-medium`}
                  >
                    {PROFORMA_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  data-undo-target="cp.moneda"
                  className={`scroll-mt-36 ${undoFlashClass('cp.moneda')}`}
                >
                  <label htmlFor="moneda-select" className={labelClass}>
                    Moneda
                  </label>
                  <select
                    id="moneda-select"
                    value={
                      CURRENCY_OPTIONS.includes(data.clientProject.moneda)
                        ? data.clientProject.moneda
                        : 'CUSTOM'
                    }
                    onChange={(e) => {
                      if (e.target.value !== 'CUSTOM') {
                        updateClientProject('moneda', e.target.value);
                      }
                    }}
                    className={inputClass}
                  >
                    {CURRENCY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                    {!CURRENCY_OPTIONS.includes(data.clientProject.moneda) && (
                      <option value="CUSTOM">
                        {data.clientProject.moneda}
                      </option>
                    )}
                  </select>
                </div>

                <div
                  data-undo-target="doc.taxRate"
                  className={`scroll-mt-36 ${undoFlashClass('doc.taxRate')}`}
                >
                  <label htmlFor="tax-rate-input" className={labelClass}>
                    Impuesto de Venta (%)
                  </label>
                  <input
                    id="tax-rate-input"
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={data.taxRate}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      onChange((prev) => ({
                        ...prev,
                        taxRate: Number.isNaN(val) ? 0 : Math.max(0, val),
                      }));
                    }}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>

                <div
                  data-undo-target="doc.seguimientoStage"
                  className={`scroll-mt-36 sm:col-span-2 ${undoFlashClass('doc.seguimientoStage')}`}
                >
                  <label htmlFor="commercial-stage-select" className={labelClass}>
                    Estado Comercial
                  </label>
                  <select
                    id="commercial-stage-select"
                    value={data.seguimiento?.stage ?? 'En proceso'}
                    onChange={(e) => {
                      const nextStage = e.target.value as ProformaPipelineStage;
                      const nowIso = new Date().toISOString();
                      onChange((prev) => ({
                        ...prev,
                        seguimiento: {
                          stage: nextStage,
                          notes: prev.seguimiento?.notes ?? [],
                          reminders: prev.seguimiento?.reminders ?? [],
                          updatedAt: nowIso,
                        },
                      }));
                    }}
                    className={`${inputClass} font-medium`}
                  >
                    {PIPELINE_STAGES.map((stage) => (
                      <option key={stage} value={stage}>
                        {stage}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              )}
            </div>

            {/* Datos del Cliente y Proyecto (plegable, desplegada por defecto) */}
            <div
              data-undo-target="section-cliente-proyecto"
              className={`border-t border-[#E5E4DF] pt-4 scroll-mt-36 dark:border-zinc-800 ${undoFlashClass('section-cliente-proyecto')}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2 dark:border-zinc-800 dark:bg-zinc-800/60">
                <button
                  type="button"
                  onClick={() => toggleCollapsibleSection('section-cliente')}
                  aria-expanded={openSections['section-cliente']}
                  className="flex flex-1 min-w-0 items-center justify-between gap-2 py-0.5 text-left cursor-pointer"
                >
                  <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Datos del Cliente y Proyecto
                  </span>
                  {openSections['section-cliente'] ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  )}
                </button>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {renderClearSectionButton(
                    'cliente',
                    'Datos del Cliente y Proyecto',
                    'Se borrarán los campos de Cliente, Contacto, Teléfono, Correo, Proyecto y Ubicación de la proforma actual. La fecha, validez, moneda y consecutivo se conservarán.'
                  )}
                </div>
              </div>

              {openSections['section-cliente'] && (
              <div className="mt-3">

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div
                  data-undo-target="cp.cliente"
                  className={`relative scroll-mt-36 ${undoFlashClass('cp.cliente')}`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="cliente-input"
                      className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                    >
                      Cliente
                    </label>
                    {savedClients.length > 0 && (
                      <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                        {savedClients.length} en directorio
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="cliente-input"
                      type="text"
                      autoComplete="off"
                      placeholder="Escribir o seleccionar cliente del directorio..."
                      value={data.clientProject.cliente}
                      onFocus={() => {
                        if (clientBlurTimerRef.current !== null) {
                          window.clearTimeout(clientBlurTimerRef.current);
                          clientBlurTimerRef.current = null;
                        }
                        setShowClientSuggestions(true);
                      }}
                      onBlur={() => {
                        clientBlurTimerRef.current = window.setTimeout(() => {
                          setShowClientSuggestions(false);
                        }, 160);
                      }}
                      onChange={(e) => {
                        updateClientProject('cliente', e.target.value);
                        setShowClientSuggestions(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setShowClientSuggestions(false);
                        } else if (
                          e.key === 'Enter' &&
                          showClientSuggestions &&
                          filteredSavedClients.length === 1 &&
                          data.clientProject.cliente.trim()
                        ) {
                          e.preventDefault();
                          handleSelectSavedClient(filteredSavedClients[0].id);
                        }
                      }}
                      className={`${inputClass} pr-8`}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Mostrar lista de clientes guardados"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setShowClientSuggestions((prev) => !prev);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    {showClientSuggestions && (
                      <div className="absolute left-0 right-0 z-[85] mt-1 max-h-60 overflow-y-auto rounded-md border border-[#DCDAD3] bg-white py-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setShowClientSuggestions(false);
                            onGoToClientsDirectory();
                          }}
                          className="flex w-full items-center gap-2 border-b border-[#ECEAE3] bg-[#FAF6F1] px-3 py-2 text-left text-xs font-semibold text-[#8C5A32] transition-colors hover:bg-[#F3EBE1] dark:border-zinc-800 dark:bg-amber-950/35 dark:text-amber-300 dark:hover:bg-amber-950/60 cursor-pointer"
                        >
                          <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Ir al editor de Base de Datos de Clientes</span>
                        </button>
                        {savedClients.length === 0 ? (
                          <div className="px-3 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                            Aún no hay clientes guardados en el directorio.
                          </div>
                        ) : filteredSavedClients.length === 0 ? (
                          <div className="px-3 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                            Sin coincidencias. Puedes continuar escribiendo o crear este cliente con los botones debajo.
                          </div>
                        ) : (
                          filteredSavedClients.map((client) => {
                            const isCurrent =
                              normalizeProductSearchText(client.cliente) ===
                              normalizeProductSearchText(data.clientProject.cliente);
                            return (
                              <button
                                key={client.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleSelectSavedClient(client.id);
                                }}
                                className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                  isCurrent
                                    ? 'bg-zinc-100 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                                    : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-zinc-800'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate">{client.cliente}</p>
                                  {(client.contacto || client.ubicacion) && (
                                    <p className="truncate text-[10.5px] font-normal text-zinc-500 dark:text-zinc-400">
                                      {[client.contacto, client.ubicacion]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    </p>
                                  )}
                                </div>
                                {isCurrent && (
                                  <Check
                                    className="h-3.5 w-3.5 shrink-0 text-[#8C5A32] dark:text-amber-400"
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div
                  data-undo-target="cp.contacto"
                  className={`scroll-mt-36 ${undoFlashClass('cp.contacto')}`}
                >
                  <label htmlFor="contacto-input" className={labelClass}>
                    Contacto
                  </label>
                  <input
                    id="contacto-input"
                    type="text"
                    placeholder="Nombre de contacto / arquitecto"
                    value={data.clientProject.contacto}
                    onChange={(e) =>
                      updateClientProject('contacto', e.target.value)
                    }
                    className={inputClass}
                  />
                </div>

                <div
                  data-undo-target="cp.telefono"
                  className={`scroll-mt-36 ${undoFlashClass('cp.telefono')}`}
                >
                  <label htmlFor="tel-input" className={labelClass}>
                    Teléfono
                  </label>
                  <input
                    id="tel-input"
                    type="tel"
                    placeholder="+506 8800-0000"
                    value={data.clientProject.telefono}
                    onChange={(e) =>
                      updateClientProject('telefono', e.target.value)
                    }
                    className={inputClass}
                  />
                </div>

                <div
                  data-undo-target="cp.correo"
                  className={`scroll-mt-36 ${undoFlashClass('cp.correo')}`}
                >
                  <label htmlFor="correo-input" className={labelClass}>
                    Correo electrónico
                  </label>
                  <input
                    id="correo-input"
                    type="email"
                    placeholder="correo@cliente.com"
                    value={data.clientProject.correo}
                    onChange={(e) =>
                      updateClientProject('correo', e.target.value)
                    }
                    className={inputClass}
                  />
                </div>

                <div
                  data-undo-target="cp.proyecto"
                  className={`relative scroll-mt-36 ${undoFlashClass('cp.proyecto')}`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="proyecto-input"
                      className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
                    >
                      Proyecto
                    </label>
                    {projectSuggestionsList.length > 0 && (
                      <span className="text-[10.5px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                        {projectSuggestionsList.length} en Control de Proyectos
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="proyecto-input"
                      type="text"
                      autoComplete="off"
                      placeholder="Buscar proyecto de CONTROL_PROYECTOS..."
                      value={data.clientProject.proyecto}
                      onFocus={() => {
                        if (projectBlurTimerRef.current !== null) {
                          window.clearTimeout(projectBlurTimerRef.current);
                          projectBlurTimerRef.current = null;
                        }
                        setShowProjectSuggestions(true);
                      }}
                      onBlur={() => {
                        projectBlurTimerRef.current = window.setTimeout(() => {
                          setShowProjectSuggestions(false);
                        }, 160);
                      }}
                      onChange={(e) => {
                        updateClientProject('proyecto', e.target.value);
                        setShowProjectSuggestions(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setShowProjectSuggestions(false);
                        } else if (
                          e.key === 'Enter' &&
                          showProjectSuggestions &&
                          filteredProjectSuggestions.length === 1 &&
                          data.clientProject.proyecto.trim()
                        ) {
                          e.preventDefault();
                          applySelectedProjectSuggestion(
                            filteredProjectSuggestions[0]
                          );
                        }
                      }}
                      className={`${inputClass} pr-8`}
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label="Mostrar lista de proyectos de CONTROL_PROYECTOS"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setShowProjectSuggestions((prev) => !prev);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>

                    {showProjectSuggestions && (
                        <div className="absolute left-0 right-0 z-[85] mt-1 max-h-60 overflow-y-auto rounded-md border border-[#DCDAD3] bg-white py-1 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setShowProjectSuggestions(false);
                              if (onGoToProjectsEditor) {
                                onGoToProjectsEditor();
                              } else {
                                onGoToClientsDirectory();
                              }
                            }}
                            className="flex w-full items-center gap-2 border-b border-[#ECEAE3] bg-[#FAF6F1] px-3 py-2 text-left text-xs font-semibold text-[#8C5A32] transition-colors hover:bg-[#F3EBE1] dark:border-zinc-800 dark:bg-amber-950/35 dark:text-amber-300 dark:hover:bg-amber-950/60 cursor-pointer"
                          >
                            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Ir al editor de Base de Datos de Proyectos</span>
                          </button>
                          {projectSuggestionsList.length === 0 ? (
                            <div className="px-3 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                              Sin proyectos en CONTROL_PROYECTOS todavía. Créalos en Base de Datos &gt; Proyectos.
                            </div>
                          ) : filteredProjectSuggestions.length === 0 ? (
                            <div className="px-3 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                              Sin coincidencias en CONTROL_PROYECTOS. Para crear uno nuevo ve a{' '}
                              <strong className="text-zinc-700 dark:text-zinc-200">
                                Base de Datos &gt; Proyectos
                              </strong>
                              .
                            </div>
                          ) : null}
                          {filteredProjectSuggestions.map((proj) => {
                            const normKey = normalizeProductSearchText(proj);
                            const matchedRec = projectRecordByKey.get(normKey);
                            const isCurrent =
                              normKey ===
                              normalizeProductSearchText(
                                data.clientProject.proyecto
                              );
                            return (
                              <button
                                key={proj}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  applySelectedProjectSuggestion(proj);
                                }}
                                className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                                  isCurrent
                                    ? 'bg-zinc-100 font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                                    : 'text-zinc-700 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-zinc-800'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate">{proj}</p>
                                  {matchedRec?.ubicacion && (
                                    <p className="truncate text-[10.5px] font-normal text-zinc-500 dark:text-zinc-400">
                                      {matchedRec.ubicacion}
                                    </p>
                                  )}
                                </div>
                                {isCurrent && (
                                  <Check
                                    className="h-3.5 w-3.5 shrink-0 text-[#8C5A32] dark:text-amber-400"
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                  </div>
                </div>

                <div
                  data-undo-target="cp.ubicacion"
                  className={`scroll-mt-36 ${undoFlashClass('cp.ubicacion')}`}
                >
                  <label htmlFor="ubicacion-input" className={labelClass}>
                    Ubicación
                  </label>
                  <input
                    id="ubicacion-input"
                    type="text"
                    placeholder="Provincia, cantón o condominio"
                    value={data.clientProject.ubicacion}
                    onChange={(e) =>
                      updateClientProject('ubicacion', e.target.value)
                    }
                    className={inputClass}
                  />
                </div>

                <div
                  data-undo-target="cp.fecha"
                  className={`scroll-mt-36 ${undoFlashClass('cp.fecha')}`}
                >
                  <label htmlFor="fecha-input" className={labelClass}>
                    Fecha de Emisión
                  </label>
                  <input
                    id="fecha-input"
                    type="date"
                    value={data.clientProject.fecha}
                    onChange={(e) =>
                      updateClientProject('fecha', e.target.value)
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>

                <div
                  data-undo-target="cp.validez"
                  className={`scroll-mt-36 ${undoFlashClass('cp.validez')}`}
                >
                  <label htmlFor="validez-input" className={labelClass}>
                    Validez de la Proforma
                  </label>
                  <input
                    id="validez-input"
                    type="text"
                    placeholder="15 Días"
                    value={data.clientProject.validez}
                    onChange={(e) =>
                      updateClientProject('validez', e.target.value)
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-[#ECEAE3] pt-3 dark:border-zinc-800">
                <button
                  type="button"
                  disabled={!matchingSavedClientByName}
                  onClick={() => handleQuickSaveClient('upsert')}
                  title={
                    matchingSavedClientByName
                      ? `Actualizar "${matchingSavedClientByName.cliente}" en el directorio con estos datos`
                      : 'Selecciona o escribe el nombre exacto de un cliente existente para actualizarlo'
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer disabled:cursor-not-allowed"
                >
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-[#8C5A32] dark:text-amber-400"
                    aria-hidden="true"
                  />
                  <span>Actualizar cliente en directorio</span>
                </button>
                <button
                  type="button"
                  disabled={!data.clientProject.cliente.trim()}
                  onClick={() => handleQuickSaveClient('create')}
                  title={
                    data.clientProject.cliente.trim()
                      ? 'Crear nuevo cliente en el directorio con estos datos'
                      : 'Ingresa al menos el nombre del cliente para guardarlo'
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D9C7B5] bg-[#FAF6F1] px-3 py-1.5 text-xs font-medium text-[#8C5A32] transition-colors hover:bg-[#F3EBE1] disabled:opacity-45 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-950/70 cursor-pointer disabled:cursor-not-allowed"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Crear nuevo cliente desde estos datos</span>
                </button>
              </div>
              </div>
              )}
            </div>

            {/* Logos de Encabezado y Pie de Página (plegable) */}
            <div
              data-undo-target="section-logos"
              className={`border-t border-[#E5E4DF] pt-4 scroll-mt-36 dark:border-zinc-800 ${undoFlashClass('section-logos')}`}
            >
              <button
                type="button"
                onClick={() => toggleCollapsibleSection('section-logos')}
                aria-expanded={openSections['section-logos']}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2.5 text-left transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Logos de la Proforma
                </span>
                {openSections['section-logos'] ? (
                  <ChevronUp className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                )}
              </button>

              {openSections['section-logos'] && (
              <div className="mt-3 space-y-4">
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                El logo principal de OLMO B.N. permanece fijo en el encabezado. Los logos adicionales del pie de página son opcionales, inician desmarcados por defecto y se guardan en la nube con cada proforma.
              </p>

              <input
                ref={mainLogoInputRef}
                type="file"
                accept={ACCEPTED_LOGO_INPUT}
                onChange={handleMainLogoFileChange}
                className="hidden"
                aria-label="Reemplazar logo principal de OLMO"
              />

              {/* Logo Principal OLMO B.N. (Fijo por defecto) */}
              <div className="rounded-lg border border-[#E5E4DF] bg-white p-3.5 space-y-3 dark:border-zinc-800 dark:bg-zinc-900/60">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-14 w-32 shrink-0 items-center justify-center rounded border border-[#DCDAD3] bg-white px-2 dark:border-zinc-700">
                      <ResilientImage
                        src={effectiveMainLogo.dataUrl}
                        alt={effectiveMainLogo.name || 'OLMO B.N.'}
                        crossOrigin="anonymous"
                        className="max-h-11 max-w-full w-auto h-auto object-contain"
                        fallback={
                          <img
                            src={DEFAULT_OLMO_MAIN_LOGO.dataUrl}
                            alt="OLMO B.N."
                            crossOrigin="anonymous"
                            className="max-h-11 max-w-full w-auto h-auto object-contain"
                          />
                        }
                      />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Logo Principal — {effectiveMainLogo.name || 'OLMO B.N.'}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                        Fijo por defecto en encabezado y PDF
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {effectiveMainLogo.id !== DEFAULT_OLMO_MAIN_LOGO.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setMainLogoUrlError(null);
                          onResetMainLogo();
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Restaurar OLMO B.N.</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => mainLogoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                    >
                      <Upload className="h-3 w-3 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                      <span>Subir archivo</span>
                    </button>
                  </div>
                </div>

                {/* URL o Google Drive para Logo Principal */}
                <div className="border-t border-[#E5E4DF] pt-2.5 dark:border-zinc-800">
                  <label
                    htmlFor="main-logo-url-input"
                    className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400"
                  >
                    O cargar logo principal desde URL / Google Drive
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="main-logo-url-input"
                      type="url"
                      placeholder="https://... o enlace de Google Drive"
                      value={mainLogoUrlInput}
                      onChange={(e) => {
                        setMainLogoUrlInput(e.target.value);
                        if (mainLogoUrlError) setMainLogoUrlError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleLoadMainLogoUrl();
                        }
                      }}
                      className="min-w-0 flex-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-amber-500"
                    />
                    <button
                      type="button"
                      disabled={mainLogoUrlLoading}
                      onClick={handleLoadMainLogoUrl}
                      className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {mainLogoUrlLoading ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                      ) : (
                        <Link2 className="h-3 w-3 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                      )}
                      <span>Aplicar URL</span>
                    </button>
                  </div>
                  {mainLogoUrlError && (
                    <p className="mt-1.5 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                      {mainLogoUrlError}
                    </p>
                  )}
                </div>
              </div>

              {/* Galería preestablecida (con check) + Logos manuales ilimitados en Pie de Página */}
              {(() => {
                const activeFooterLogoList = (
                  Array.isArray(data.additionalLogos)
                    ? data.additionalLogos
                    : footerLogos
                ).filter(
                  (l): l is LogoAsset => l !== null && Boolean(l.dataUrl)
                );
                const manualFooterLogos = activeFooterLogoList.filter(
                  (l) =>
                    !l.presetId &&
                    !PRESET_FOOTER_LOGOS.some((p) => p.dataUrl === l.dataUrl)
                );
                const sizeOptions: Array<{
                  val: FooterLogoSizePreset;
                  title: string;
                }> = [
                  { val: 'P', title: 'Pequeño' },
                  { val: 'M', title: 'Mediano' },
                  { val: 'G', title: 'Grande' },
                ];

                return (
                  <div className="rounded-lg border border-[#E5E4DF] bg-white p-3.5 space-y-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          Logos en Pie de Página ({activeFooterLogoList.length} activo
                          {activeFooterLogoList.length === 1 ? '' : 's'})
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Marca las marcas que desees incluir o agrega logos adicionales desde tu PC o URL / Google Drive. Puedes ajustar su tamaño con P / M / G o arrastrando sus esquinas en Vista Previa.
                        </div>
                      </div>
                      {activeFooterLogoList.length > 0 &&
                        renderClearSectionButton(
                          'footerLogos',
                          'Logos Adicionales en Pie de Página',
                          'Se desmarcarán y quitarán todos los logos incluidos en el pie de página de esta proforma.'
                        )}
                    </div>

                    {/* Galería preestablecida con checkbox */}
                    <div>
                      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                        Galería preestablecida
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {PRESET_FOOTER_LOGOS.map((preset) => {
                          const selectedAsset = activeFooterLogoList.find(
                            (l) =>
                              l.presetId === preset.id ||
                              l.dataUrl === preset.dataUrl
                          );
                          const isChecked = Boolean(selectedAsset);
                          const currentSizePreset = selectedAsset
                            ? normalizeFooterLogoSizePreset(
                                selectedAsset.sizePreset
                              )
                            : 'M';
                          const hasDraggedDims = Boolean(
                            selectedAsset &&
                              (selectedAsset.customWidthPx !== undefined ||
                                selectedAsset.customHeightPx !== undefined)
                          );
                          const customDims = selectedAsset
                            ? getFooterLogoDimensionsPx(selectedAsset)
                            : null;

                          return (
                            <div
                              key={preset.id}
                              className={`flex flex-col justify-between rounded-md border p-2.5 transition-colors ${
                                isChecked
                                  ? 'border-[#8C5A32] bg-white ring-1 ring-[#8C5A32]/20 dark:border-amber-500/80 dark:bg-zinc-900'
                                  : 'border-[#E5E4DF] bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700'
                              }`}
                            >
                              <label className="flex cursor-pointer items-center gap-2 select-none">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) =>
                                    onTogglePresetFooterLogo(
                                      preset,
                                      e.target.checked
                                    )
                                  }
                                  className="h-3.5 w-3.5 rounded border-zinc-300 text-[#8C5A32] accent-[#8C5A32] cursor-pointer dark:border-zinc-600"
                                />
                                <span className="truncate text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                                  {preset.name}
                                </span>
                              </label>

                              <div
                                onClick={() =>
                                  onTogglePresetFooterLogo(preset, !isChecked)
                                }
                                className="mt-2 flex h-10 cursor-pointer items-center justify-center rounded border border-[#E5E4DF] bg-white px-2 dark:border-zinc-700"
                              >
                                <ResilientImage
                                  src={preset.dataUrl}
                                  alt={preset.name}
                                  crossOrigin="anonymous"
                                  className="max-h-7 max-w-full w-auto h-auto object-contain"
                                />
                              </div>

                              {isChecked && selectedAsset && (
                                <div className="mt-2 flex items-center justify-between gap-1.5 border-t border-[#E5E4DF]/80 pt-2 dark:border-zinc-700/70">
                                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                                    {hasDraggedDims && customDims
                                      ? `${customDims.widthPx}×${customDims.heightPx}px`
                                      : 'Tamaño:'}
                                  </span>
                                  <div
                                    role="group"
                                    aria-label={`Tamaño de logo ${preset.name}`}
                                    className="inline-flex items-center gap-0.5 rounded border border-[#DCDAD3] bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
                                  >
                                    {sizeOptions.map((opt) => {
                                      const isSelectedPreset =
                                        !hasDraggedDims &&
                                        currentSizePreset === opt.val;
                                      return (
                                        <button
                                          key={opt.val}
                                          type="button"
                                          title={opt.title}
                                          onClick={() =>
                                            onChangeFooterLogoSize(
                                              selectedAsset.id,
                                              opt.val
                                            )
                                          }
                                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
                                            isSelectedPreset
                                              ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                                              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                                          }`}
                                        >
                                          {opt.val}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Carga manual adicional (archivo PC o URL / Google Drive) */}
                    <div className="border-t border-[#E5E4DF] pt-3 space-y-2.5 dark:border-zinc-800">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                        Agregar logo adicional manualmente
                      </div>

                      <input
                        ref={customFooterLogoInputRef}
                        type="file"
                        accept={ACCEPTED_LOGO_INPUT}
                        onChange={handleAddCustomFooterLogoFile}
                        className="hidden"
                        aria-label="Subir logo adicional de pie de página desde PC"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            customFooterLogoInputRef.current?.click()
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
                        >
                          <ImagePlus
                            className="h-3.5 w-3.5 text-[#8C5A32] dark:text-amber-400"
                            aria-hidden="true"
                          />
                          <span>Subir desde PC</span>
                        </button>

                        <div className="flex min-w-[220px] flex-1 items-center gap-1.5">
                          <input
                            type="url"
                            aria-label="URL o enlace de Google Drive para logo adicional"
                            placeholder="https://... o enlace de Google Drive"
                            value={customFooterUrlInput}
                            onChange={(e) => {
                              setCustomFooterUrlInput(e.target.value);
                              if (customFooterUrlError) {
                                setCustomFooterUrlError(null);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleLoadCustomFooterLogoUrl();
                              }
                            }}
                            className="min-w-0 flex-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-amber-500"
                          />
                          <button
                            type="button"
                            disabled={customFooterUrlLoading}
                            onClick={() => void handleLoadCustomFooterLogoUrl()}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {customFooterUrlLoading ? (
                              <Loader2
                                className="h-3 w-3 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Link2
                                className="h-3 w-3 text-[#8C5A32] dark:text-amber-400"
                                aria-hidden="true"
                              />
                            )}
                            <span>Cargar</span>
                          </button>
                        </div>
                      </div>

                      {customFooterUrlError && (
                        <p className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                          {customFooterUrlError}
                        </p>
                      )}

                      {manualFooterLogos.length > 0 && (
                        <div className="space-y-2 pt-1">
                          {manualFooterLogos.map((logo) => {
                            const currentSizePreset =
                              normalizeFooterLogoSizePreset(logo.sizePreset);
                            const hasDraggedDims = Boolean(
                              logo.customWidthPx !== undefined ||
                                logo.customHeightPx !== undefined
                            );
                            const customDims = getFooterLogoDimensionsPx(logo);

                            return (
                              <div
                                key={logo.id}
                                className="flex flex-wrap items-center justify-between gap-2.5 rounded-md border border-[#E5E4DF] bg-white px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-900/60"
                              >
                                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                                  <div className="flex h-10 w-20 shrink-0 items-center justify-center rounded border border-[#E5E4DF] bg-white px-1.5 dark:border-zinc-700">
                                    <ResilientImage
                                      src={logo.dataUrl}
                                      alt={logo.name || 'Logo adicional'}
                                      crossOrigin="anonymous"
                                      className="max-h-7 max-w-full w-auto h-auto object-contain"
                                      fallback={
                                        <span className="text-[9px] text-amber-700">
                                          Sin vista
                                        </span>
                                      }
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                                      {logo.name || 'Logo personalizado'}
                                    </div>
                                    {hasDraggedDims && (
                                      <div className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                                        {customDims.widthPx}×
                                        {customDims.heightPx}px
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <div
                                    role="group"
                                    aria-label={`Tamaño de ${logo.name || 'logo'}`}
                                    className="inline-flex items-center gap-0.5 rounded border border-[#DCDAD3] bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
                                  >
                                    {sizeOptions.map((opt) => {
                                      const isSelectedPreset =
                                        !hasDraggedDims &&
                                        currentSizePreset === opt.val;
                                      return (
                                        <button
                                          key={opt.val}
                                          type="button"
                                          title={opt.title}
                                          onClick={() =>
                                            onChangeFooterLogoSize(
                                              logo.id,
                                              opt.val
                                            )
                                          }
                                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
                                            isSelectedPreset
                                              ? 'bg-zinc-900 text-white dark:bg-amber-500 dark:text-zinc-950'
                                              : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                                          }`}
                                        >
                                          {opt.val}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      onRemoveFooterLogoById(logo.id)
                                    }
                                    title={`Quitar ${logo.name || 'logo'}`}
                                    aria-label={`Quitar ${logo.name || 'logo'}`}
                                    className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-700 dark:text-zinc-500 dark:hover:bg-red-950/60 dark:hover:text-red-300 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
              </div>
              )}
            </div>

            {/* Datos de la Empresa (Acordeón discreto) */}
            <div
              data-undo-target="doc.company"
              className={`border-t border-[#E5E4DF] pt-4 scroll-mt-36 dark:border-zinc-800 ${undoFlashClass('doc.company')}`}
            >
              <button
                type="button"
                onClick={() => setShowCompanyDrawer((v) => !v)}
                className="flex w-full items-center justify-between rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2.5 text-left text-xs font-semibold text-zinc-800 hover:bg-zinc-100 transition-colors dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  <span>
                    Datos del Estudio Emisor
                    {data.company.nombreComercial.trim()
                      ? ` (${data.company.nombreComercial.trim()})`
                      : ''}
                  </span>
                </span>
                {showCompanyDrawer ? (
                  <ChevronUp className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                )}
              </button>

              {showCompanyDrawer && (
                <div className="mt-3 space-y-4 rounded-lg border border-[#E5E4DF] p-4 dark:border-zinc-800 dark:bg-zinc-900/50">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>Nombre Comercial</label>
                      <input
                        type="text"
                        value={data.company.nombreComercial}
                        onChange={(e) =>
                          updateCompany('nombreComercial', e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Razón Social</label>
                      <input
                        type="text"
                        value={data.company.razonSocial}
                        onChange={(e) =>
                          updateCompany('razonSocial', e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Cédula Jurídica</label>
                      <input
                        type="text"
                        value={data.company.cedulaJuridica}
                        onChange={(e) =>
                          updateCompany('cedulaJuridica', e.target.value)
                        }
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Teléfono</label>
                      <input
                        type="text"
                        value={data.company.telefono}
                        onChange={(e) =>
                          updateCompany('telefono', e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Correo</label>
                      <input
                        type="email"
                        value={data.company.correo}
                        placeholder="Opcional"
                        onChange={(e) =>
                          updateCompany('correo', e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Sitio Web</label>
                      <input
                        type="text"
                        value={data.company.sitioWeb}
                        placeholder="Opcional"
                        onChange={(e) =>
                          updateCompany('sitioWeb', e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Dirección</label>
                      <input
                        type="text"
                        value={data.company.direccion}
                        onChange={(e) =>
                          updateCompany('direccion', e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        onSaveCompanyDefaults(data.company);
                        flashBanner(
                          'Datos de empresa guardados como predeterminados.'
                        );
                      }}
                      className="rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                    >
                      Guardar como predeterminado
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 2: CONSTRUCTOR DINÁMICO DE LÍNEAS DE PRODUCTO
            ================================================================ */}
        {activeTab === 'productos' && (
          <div
            data-undo-target="section-productos"
            className={`space-y-5 scroll-mt-36 ${undoFlashClass('section-productos')}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Líneas de Producto y Alcance
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Agrega, duplica, reordena o edita los ítems cotizados según el tipo de proforma.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {renderClearSectionButton(
                  'productos',
                  'Líneas de Producto y Alcance',
                  'Se eliminarán todas las líneas de producto de esta proforma (el subtotal quedará en 0 hasta agregar o importar nuevos ítems).'
                )}
                <select
                  aria-label="Tipo de Proforma"
                  value={proformaType}
                  onChange={(e) =>
                    handleChangeProformaType(e.target.value as ProformaType)
                  }
                  className="rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-2 text-xs font-medium text-zinc-800 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:focus:border-amber-500"
                >
                  {PROFORMA_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      Tipo: {opt.label}
                    </option>
                  ))}
                </select>
                <label
                  title="Mostrar u ocultar la columna de Imagen en la tabla de productos (Vista Previa, PDF y Editor)"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer select-none whitespace-nowrap shrink-0"
                >
                  <input
                    type="checkbox"
                    checked={showProductImageColumn}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        showProductImageColumn: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-zinc-300 accent-[#8C5A32] cursor-pointer dark:border-zinc-600"
                  />
                  <span>Columna Imagen</span>
                </label>
                <label
                  title="Mostrar u ocultar la columna de Acabado (texto y/o miniatura) entre Imagen y Descripción"
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer select-none whitespace-nowrap shrink-0"
                >
                  <input
                    type="checkbox"
                    checked={showAcabadoColumn}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        showAcabadoColumn: e.target.checked,
                      }))
                    }
                    className="h-3.5 w-3.5 rounded border-zinc-300 accent-[#3F4D36] cursor-pointer dark:border-zinc-600"
                  />
                  <span>Columna Acabado</span>
                </label>
                {anySpaceDefined && (
                  <label
                    title="Mostrar u ocultar el desglose de subtotales por Espacio / Ambiente"
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer select-none whitespace-nowrap shrink-0"
                  >
                    <input
                      type="checkbox"
                      checked={showSpaceSubtotals}
                      onChange={(e) =>
                        onChange((prev) => ({
                          ...prev,
                          showSpaceSubtotals: e.target.checked,
                        }))
                      }
                      className="h-3.5 w-3.5 rounded border-zinc-300 accent-[#3F4D36] cursor-pointer dark:border-zinc-600"
                    />
                    <span>Subtotales espacio</span>
                  </label>
                )}
                <button
                  type="button"
                  onClick={() => addItem()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Agregar Ítem</span>
                </button>
              </div>
            </div>

            {/* Panel opcional plegable: Importar desde Google Sheets / Excel */}
            <div className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] dark:border-zinc-800 dark:bg-zinc-800/40">
              <button
                type="button"
                onClick={() => setShowSheetsDrawer((v) => !v)}
                className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-800 hover:bg-zinc-100/70 transition-colors dark:text-zinc-200 dark:hover:bg-zinc-800/70 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <FileSpreadsheet
                    className={`h-4 w-4 ${
                      isSheetsImportReady || isExcelFileImportReady
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>Importar desde Google Sheets / Excel</span>
                  <span className="rounded border border-[#DCDAD3] bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                    Opcional
                  </span>
                </span>
                {showSheetsDrawer ? (
                  <ChevronUp className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                )}
              </button>

              {showSheetsDrawer && (
                <div className="space-y-4 border-t border-[#E5E4DF] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <input
                    ref={spreadsheetFileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                    onChange={handleSpreadsheetFileUpload}
                    className="hidden"
                    aria-label="Subir archivo CSV o Excel (.xlsx)"
                  />

                  {/* Elegir Reemplazar o Agregar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-800/60">
                    <span className="font-medium text-zinc-700 dark:text-zinc-300">
                      Al importar filas:
                    </span>
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="sheets-strategy"
                          checked={sheetsConfig.strategy === 'replace'}
                          onChange={() =>
                            onSheetsConfigChange({
                              ...sheetsConfig,
                              strategy: 'replace',
                            })
                          }
                          className="accent-[#8C5A32]"
                        />
                        <span className="font-medium text-zinc-800 dark:text-zinc-200">
                          Reemplazar líneas actuales
                        </span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="sheets-strategy"
                          checked={sheetsConfig.strategy === 'append'}
                          onChange={() =>
                            onSheetsConfigChange({
                              ...sheetsConfig,
                              strategy: 'append',
                            })
                          }
                          className="accent-[#8C5A32]"
                        />
                        <span className="font-medium text-zinc-800 dark:text-zinc-200">
                          Agregar a las líneas existentes
                        </span>
                      </label>
                    </div>
                  </div>

                  {/* Nombre de pestaña configurable (EXPORTACION por defecto) */}
                  <div className="rounded-md border border-[#E5E4DF] bg-[#FAF9F6] p-3 dark:border-zinc-800 dark:bg-zinc-800/50">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <div className="min-w-[210px] flex-1">
                        <label
                          htmlFor="gsheets-sheetname-input"
                          className={labelClass}
                        >
                          Nombre de la hoja / pestaña a leer (Excel y Google Sheets)
                        </label>
                        <input
                          id="gsheets-sheetname-input"
                          type="text"
                          placeholder={DEFAULT_IMPORT_SHEET_NAME}
                          value={sheetsConfig.sheetName}
                          onChange={(e) =>
                            onSheetsConfigChange({
                              ...sheetsConfig,
                              sheetName: e.target.value,
                            })
                          }
                          className={inputClass}
                        />
                      </div>
                      {sheetsConfig.sheetName.trim().toUpperCase() !==
                        DEFAULT_IMPORT_SHEET_NAME && (
                        <button
                          type="button"
                          onClick={() =>
                            onSheetsConfigChange({
                              ...sheetsConfig,
                              sheetName: DEFAULT_IMPORT_SHEET_NAME,
                            })
                          }
                          className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                        >
                          Usar EXPORTACION
                        </button>
                      )}
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      Por defecto busca la hoja{' '}
                      <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                        EXPORTACION
                      </span>{' '}
                      sin importar su orden (insensible a mayúsculas y espacios extra). Los CSV publicados sin pestañas se leen directamente.
                    </p>
                  </div>

                  {/* Opción A: URL de Google Sheets */}
                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor="gsheets-url-input"
                        className={labelClass}
                      >
                        Enlace de Google Sheets (enlace normal o publicado como CSV)
                      </label>
                      <input
                        id="gsheets-url-input"
                        type="url"
                        placeholder="https://docs.google.com/spreadsheets/d/... o .../pub?output=csv"
                        value={sheetsConfig.sheetUrl}
                        onChange={(e) =>
                          onSheetsConfigChange({
                            ...sheetsConfig,
                            sheetUrl: e.target.value,
                          })
                        }
                        className={inputClass}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={sheetsLoading}
                        onClick={() => handleImportFromSheets('import')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 cursor-pointer ${getConnectionButtonClasses(isSheetsImportReady, 'solid')}`}
                      >
                        {sheetsLoading ? (
                          <Loader2
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <FileSpreadsheet
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        )}
                        <span>Importar desde Google Sheets</span>
                      </button>

                      <button
                        type="button"
                        disabled={sheetsLoading}
                        onClick={() => handleImportFromSheets('update')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 cursor-pointer ${getConnectionButtonClasses(isSheetsImportReady, 'outline')}`}
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            sheetsLoading ? 'animate-spin' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>Actualizar precios/filas</span>
                      </button>
                    </div>
                  </div>

                  {/* Opción B: Archivo local .csv o .xlsx */}
                  <div className="space-y-3 border-t border-[#E5E4DF] pt-3 dark:border-zinc-800">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          O subir archivo local (.csv o .xlsx)
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Columnas: Producto, Descripcion, Cantidad, Unidad y Valor. Se omiten filas vacías, con Valor 0/no numérico o totales (TOTAL, SUBTOTAL, IVA, IMPUESTO, RESUMEN).
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={sheetsLoading}
                        onClick={() => spreadsheetFileInputRef.current?.click()}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer ${getConnectionButtonClasses(isExcelFileImportReady, 'outline')}`}
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Subir archivo (.csv / .xlsx)</span>
                      </button>
                    </div>

                    {loadedExcel && (
                      <div className="rounded-md border border-[#DCDAD3] bg-[#FAF9F6] p-3 space-y-2.5 dark:border-zinc-700 dark:bg-zinc-800/60">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            Archivo Excel: {loadedExcel.fileName}{' '}
                            <span className="font-normal text-zinc-500 dark:text-zinc-400">
                              ({loadedExcel.sheetNames.length}{' '}
                              {loadedExcel.sheetNames.length === 1
                                ? 'hoja'
                                : 'hojas'}
                              )
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setLoadedExcel(null);
                              setSelectedExcelSheet('');
                            }}
                            title="Cerrar selección de archivo Excel"
                            aria-label="Cerrar selección de archivo Excel"
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-end gap-2">
                          <div className="min-w-[210px] flex-1">
                            <label
                              htmlFor="excel-sheet-select"
                              className={labelClass}
                            >
                              Seleccionar hoja del archivo
                            </label>
                            <select
                              id="excel-sheet-select"
                              value={selectedExcelSheet}
                              onChange={(e) =>
                                setSelectedExcelSheet(e.target.value)
                              }
                              className={inputClass}
                            >
                              {loadedExcel.sheetNames.map((sheetName) => (
                                <option key={sheetName} value={sheetName}>
                                  {sheetName}
                                </option>
                              ))}
                            </select>
                          </div>

                          <button
                            type="button"
                            onClick={handleImportSelectedExcelSheet}
                            className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${getConnectionButtonClasses(isExcelSheetReady, 'solid')}`}
                          >
                            <FileSpreadsheet
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Importar hoja</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Opción C: Emparejamiento masivo de imágenes por código / acabado */}
                  <div className="space-y-2.5 border-t border-[#E5E4DF] pt-3 dark:border-zinc-800">
                    <input
                      ref={batchMatchImagesInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={(e) => void handleBatchMatchImagesByCode(e)}
                      className="hidden"
                    />
                    <input
                      ref={batchMatchFolderInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                      onChange={(e) => void handleBatchMatchImagesByCode(e)}
                      className="hidden"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          Emparejar imágenes por Código o Acabado
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          Nombra cada archivo como el código (<span className="font-medium">1BGNLSNSN.png</span>) o acabado (<span className="font-medium">Satin Nickel.png</span>) para asignarlo automáticamente a cada fila.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={batchMatchLoading}
                          onClick={() => batchMatchImagesInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        >
                          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{batchMatchLoading ? 'Emparejando...' : 'Subir imágenes'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={batchMatchLoading}
                          onClick={() => batchMatchFolderInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                        >
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Subir carpeta</span>
                        </button>
                      </div>
                    </div>
                    <ThirdPartyDriveBrowser
                      webhookUrl={driveImagesWebhookUrl}
                      secretToken={driveImagesSecretToken}
                      collapsible
                      defaultCollapsed
                      onFolderLoaded={setLinkedDriveEntries}
                      disableLinkButton={data.items.length === 0}
                      onLinkFolderImages={({
                        imagesByKey,
                        entries,
                        folderName,
                      }) => {
                        setLinkedDriveEntries(entries);
                        setDriveMissingCodes([]);
                        const report = matchDriveImagesToRecords(
                          data.items,
                          imagesByKey,
                          (it) =>
                            it.producto.trim() ||
                            it.descripcion.split(/\s+/)[0]?.trim() ||
                            '',
                          (it, url) => ({ ...it, imagen: url })
                        );
                        onChange((prev) => ({
                          ...prev,
                          items: report.updatedRows,
                        }));
                        setDriveMissingCodes(report.missingCodes);
                        setSheetsStatus({
                          text:
                            report.missingCodes.length > 0
                              ? `${report.matchedCount} imagen(es) vinculada(s) desde "${folderName}" (${entries.length} archivos). Faltaron ${report.missingCodes.length} código(s).`
                              : `Todas las líneas coincidieron: ${report.matchedCount} imagen(es) vinculada(s) desde "${folderName}".`,
                          isError: false,
                        });
                      }}
                    />

                    {driveMissingCodes.length > 0 && (
                      <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200">
                        <p className="font-semibold">
                          Códigos sin imagen en Google Drive (
                          {driveMissingCodes.length}):
                        </p>
                        <p className="mt-0.5 break-words font-mono text-[11px] leading-relaxed">
                          {driveMissingCodes.join(', ')}
                        </p>
                      </div>
                    )}

                    <BulkFinishAssignPanel
                      title="Asignar Acabado rápido (texto + imagen Drive)"
                      totalCount={data.items.length}
                      selectedCount={
                        data.items.filter((it) => selectedProductIds.has(it.id))
                          .length
                      }
                      withFinishTextCount={
                        data.items.filter((it) => Boolean(it.acabado?.trim()))
                          .length
                      }
                      driveEntries={linkedDriveEntries}
                      onApply={({
                        acabado,
                        acabadoImagen,
                        scope,
                      }: {
                        acabado: string;
                        acabadoImagen: string;
                        scope: BulkFinishScope;
                      }) => {
                        let affected = 0;
                        onChange((prev) => ({
                          ...prev,
                          showAcabadoColumn: true,
                          items: prev.items.map((it) => {
                            const matches =
                              scope === 'all'
                                ? true
                                : scope === 'has_finish_text'
                                  ? Boolean(it.acabado?.trim())
                                  : selectedProductIds.has(it.id);
                            if (!matches) return it;
                            affected += 1;
                            return {
                              ...it,
                              ...(acabado ? { acabado } : {}),
                              ...(acabadoImagen ? { acabadoImagen } : {}),
                            };
                          }),
                        }));
                        setSheetsStatus({
                          text:
                            affected > 0
                              ? `Acabado aplicado a ${affected} línea(s) de producto.`
                              : 'Ninguna línea cumplió el alcance seleccionado.',
                          isError: affected === 0,
                        });
                      }}
                    />
                  </div>

                  {sheetsStatus && (
                    <div
                      className={`rounded-md border px-3 py-2 text-xs ${
                        sheetsStatus.isError
                          ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-200'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-200'
                      }`}
                    >
                      <p>{sheetsStatus.text}</p>

                      {pendingSheetChoice &&
                        pendingSheetChoice.error.availableSheets.length > 0 && (
                          <div className="mt-2.5 border-t border-amber-200/80 pt-2 dark:border-amber-800/60">
                            <span className="block text-[11px] font-semibold text-amber-950 dark:text-amber-200">
                              Selecciona una de las hojas disponibles para importar:
                            </span>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {pendingSheetChoice.error.availableSheets.map(
                                (sheetOption) => (
                                  <button
                                    key={sheetOption}
                                    type="button"
                                    onClick={() =>
                                      handlePickAvailableSheet(sheetOption)
                                    }
                                    className="rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:border-[#8C5A32] hover:bg-[#FAF9F6] dark:border-amber-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                                  >
                                    {sheetOption}
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Plantillas rápidas guardadas por el usuario */}
            <div className="flex flex-wrap items-center gap-1.5 border-y border-[#E5E4DF] py-2.5 dark:border-zinc-800">
              <span className="mr-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Plantillas rápidas:
              </span>
              {productTemplates.length === 0 ? (
                <span className="text-[11px] text-zinc-400 dark:text-zinc-500">
                  Sin plantillas guardadas. Usa &ldquo;Guardar plantilla&rdquo; en cualquier producto para reutilizarlo.
                </span>
              ) : (
                productTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="inline-flex items-center overflow-hidden rounded border border-[#E5E4DF] bg-[#FAF9F6] dark:border-zinc-700 dark:bg-zinc-800"
                  >
                    <button
                      type="button"
                      onClick={() => applyTemplate(tpl)}
                      title={`Aplicar plantilla: ${tpl.producto} · ${tpl.cantidad} ${tpl.unidad} · ${formatMoney(tpl.valor, data.clientProject.moneda)}`}
                      className="px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 transition-colors dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                    >
                      + {tpl.producto}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProductTemplate(tpl.id)}
                      aria-label={`Eliminar plantilla ${tpl.producto}`}
                      title={`Eliminar plantilla ${tpl.producto}`}
                      className="border-l border-[#E5E4DF] px-1.5 py-1 text-zinc-400 hover:bg-red-50 hover:text-red-700 transition-colors dark:border-zinc-700 dark:text-zinc-500 dark:hover:bg-red-950/60 dark:hover:text-red-300 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))
              )}
            </div>

            {data.items.length > 0 && (
              <div className="space-y-3 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3.5 dark:border-zinc-800 dark:bg-zinc-800/50">
                {/* Buscador dentro de productos */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[210px] flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400 dark:text-zinc-500"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      aria-label="Buscar productos por nombre o descripción"
                      placeholder="Buscar producto por nombre o descripción..."
                      value={productSearchQuery}
                      onChange={(e) => setProductSearchQuery(e.target.value)}
                      className="w-full rounded-md border border-[#DCDAD3] bg-white py-1.5 pl-8 pr-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-amber-500"
                    />
                    {productSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setProductSearchQuery('')}
                        title="Limpiar búsqueda"
                        aria-label="Limpiar filtro de productos"
                        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {productSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setProductSearchQuery('')}
                      className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      <span>Limpiar filtro ({filteredProductEntries.length}/{data.items.length})</span>
                    </button>
                  )}
                </div>

                {/* Resumen comprimido con navegación por clic y comprimir/expandir detalle */}
                <div className="rounded-md border border-[#E5E4DF] bg-white dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F0EFEA] px-3 py-2 dark:border-zinc-800">
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                        Resumen rápido de productos
                      </span>
                      <span className="rounded border border-[#E5E4DF] bg-[#FAF9F6] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-600 tabular-nums dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                        {filteredProductEntries.length}
                        {productSearchQuery ? ` de ${data.items.length}` : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleCollapseAllProducts}
                        title="Comprimir detalle de todos los productos"
                        className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-[#FAF9F6] px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      >
                        <ChevronsDownUp className="h-3 w-3 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                        <span>Comprimir detalle</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExpandAllProducts}
                        title="Expandir detalle de todos los productos"
                        className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      >
                        <ChevronsUpDown className="h-3 w-3 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                        <span>Expandir detalle</span>
                      </button>
                    </div>
                  </div>

                  {filteredProductEntries.length === 0 ? (
                    <div className="px-3 py-3 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
                      Ningún producto coincide con &ldquo;{productSearchQuery}&rdquo;.
                    </div>
                  ) : (
                    <div className="max-h-44 divide-y divide-[#F0EFEA] overflow-y-auto dark:divide-zinc-800">
                      {filteredProductEntries.map(({ item, idx }) => {
                        const unitLabel =
                          item.unidad.trim() ||
                          (proformaType === 'cielos_pisos' ? 'm²' : 'und(s)');
                        const isCollapsed = Boolean(collapsedProductIds[item.id]);
                        const rowMerge = productMergeMap[idx];
                        const isQtyMerged = Boolean(rowMerge?.cantidad.isMergedChild);
                        const isValorMerged = Boolean(rowMerge?.valor.isMergedChild);
                        const qtyAnchorLabel = rowMerge
                          ? `#${String(rowMerge.cantidad.anchorIndex + 1).padStart(2, '0')}`
                          : '';
                        const valAnchorLabel = rowMerge
                          ? `#${String(rowMerge.valor.anchorIndex + 1).padStart(2, '0')}`
                          : '';
                        return (
                          <button
                            key={`summary-${item.id}`}
                            type="button"
                            onClick={() => handleJumpToProduct(item.id)}
                            title="Ir a este producto en el listado principal"
                            className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition-colors hover:bg-[#FAF9F6] dark:hover:bg-zinc-800/70 cursor-pointer"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-2">
                              <span className="font-mono text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                                #{String(idx + 1).padStart(2, '0')}
                              </span>
                              <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                                {item.producto.trim() || 'Sin título'}
                              </span>
                              {isCollapsed && (
                                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400 shrink-0">
                                  Comprimido
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] tabular-nums">
                              <span className="text-zinc-500 dark:text-zinc-400">
                                {isQtyMerged
                                  ? `Unida (${qtyAnchorLabel})`
                                  : `${item.cantidad} ${unitLabel}`}
                              </span>
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                                {isValorMerged
                                  ? `Unida (${valAnchorLabel})`
                                  : formatMoney(item.valor, data.clientProject.moneda)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {data.items.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-6 py-10 text-center dark:border-zinc-700 dark:bg-zinc-800/40">
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  No hay líneas de producto en esta proforma
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Agrega una línea vacía o importa filas desde Google Sheets / Excel para
                  calcular el subtotal e impuesto.
                </p>
                <button
                  type="button"
                  onClick={() => addItem()}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Agregar primer ítem</span>
                </button>
              </div>
            ) : filteredProductEntries.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-6 py-8 text-center dark:border-zinc-700 dark:bg-zinc-800/40">
                <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                  No se encontraron productos para &ldquo;{productSearchQuery}&rdquo;
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  Limpia el filtro de búsqueda para volver a ver los {data.items.length} productos de la cotización.
                </p>
                <button
                  type="button"
                  onClick={() => setProductSearchQuery('')}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Limpiar filtro y ver todos</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Arrastra las tarjetas desde el ícono lateral para reordenar productos. Para unir o separar celdas verticalmente entre filas, pasa el cursor sobre las celdas en la <strong className="font-semibold text-zinc-700 dark:text-zinc-200">Vista Previa</strong>.
                </p>

                <datalist id="olmo-space-suggestions">
                  {spaceSuggestions.map((sp) => (
                    <option key={sp} value={sp} />
                  ))}
                </datalist>

                {anySpaceDefined && showSpaceSubtotals && spaceSubtotals.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-y border-zinc-200 py-2 text-xs text-zinc-700 tabular-nums dark:border-zinc-800 dark:text-zinc-300">
                    {spaceSubtotals.map((sp) => (
                      <div key={sp.key} className="inline-flex items-center gap-1.5">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {sp.label}:
                        </span>
                        <span>{formatMoney(sp.subtotal, data.clientProject.moneda)}</span>
                        <span className="text-[11px] text-zinc-400">
                          ({sp.lineCount})
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-4">
                  {filteredProductEntries.map(({ item, idx }) => {
                    const isCollapsed = Boolean(collapsedProductIds[item.id]);
                    const isHighlighted = highlightedProductId === item.id;
                    const isCielos = proformaType === 'cielos_pisos';
                    const unitLabel =
                      item.unidad.trim() || (isCielos ? 'm²' : 'und(s)');
                    const isUnitUnlocked = Boolean(unlockedUnitIds[item.id]);
                    const rowMerge = productMergeMap[idx];
                    const startingRun = spaceRuns.find((r) => r.startIndex === idx);
                    const mergeColShortNames: Record<ProductMergeableColumn, string> = {
                      producto: isCielos ? 'Espacio' : 'Producto',
                      imagen: 'Imagen',
                      acabado: 'Acabado',
                      descripcion: isCielos ? 'Acabado' : 'Desc.',
                      cantidad: 'Cant.',
                      valor: 'Valor',
                    };
                    const mergedAboveCols = PRODUCT_MERGEABLE_COLUMNS.filter(
                      (col) => Boolean(rowMerge?.[col].isMergedChild)
                    );
                    const mergedBelowCols = PRODUCT_MERGEABLE_COLUMNS.filter(
                      (col) =>
                        !rowMerge?.[col].isMergedChild &&
                        (rowMerge?.[col].rowSpan ?? 1) > 1
                    );
                    const hasAnyMerge =
                      mergedAboveCols.length > 0 || mergedBelowCols.length > 0;
                    const isProductoMerged = Boolean(rowMerge?.producto.isMergedChild);
                    const isImagenMerged = Boolean(rowMerge?.imagen.isMergedChild);
                    const isDescMerged = Boolean(rowMerge?.descripcion.isMergedChild);
                    const isCantidadMerged = Boolean(rowMerge?.cantidad.isMergedChild);
                    const isValorMerged = Boolean(rowMerge?.valor.isMergedChild);
                    const formatAnchorNum = (col: ProductMergeableColumn) =>
                      `#${String((rowMerge?.[col].anchorIndex ?? 0) + 1).padStart(2, '0')}`;
                    const itemImages = getProductItemImages(item);
                    const imageLayout = getProductItemImageLayout(item);
                    const isDragged = draggedItemId === item.id;
                    const isDragTarget =
                      dragOverItemId === item.id && draggedItemId !== item.id;

                    return (
                      <div key={item.id} className="space-y-2">
                        {startingRun && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#3F4D36] px-1 pt-2 pb-1 text-xs dark:border-[#9AB089]">
                            <span className="font-semibold tracking-wide text-[#3F4D36] dark:text-[#9AB089]">
                              {startingRun.label}
                            </span>
                            {showSpaceSubtotals && (
                              <span className="font-medium text-zinc-600 tabular-nums dark:text-zinc-300">
                                Subtotal {startingRun.label}:{' '}
                                <strong className="text-zinc-900 dark:text-zinc-100">
                                  {formatMoney(startingRun.subtotal, data.clientProject.moneda)}
                                </strong>
                              </span>
                            )}
                          </div>
                        )}
                      <div
                        data-undo-target={`item.${item.id}`}
                        ref={(el) => {
                          productCardRefs.current[item.id] = el;
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverItemId !== item.id) {
                            setDragOverItemId(item.id);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverItemId === item.id) {
                            setDragOverItemId(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const fromId =
                            draggedItemId || e.dataTransfer.getData('text/plain');
                          if (fromId) {
                            reorderItems(fromId, item.id);
                          }
                          setDraggedItemId(null);
                          setDragOverItemId(null);
                        }}
                        onDragEnd={() => {
                          setDraggedItemId(null);
                          setDragOverItemId(null);
                        }}
                        className={`rounded-lg border bg-white transition-all scroll-mt-36 dark:bg-zinc-900 ${
                          isDragTarget
                            ? 'border-[#8C5A32] ring-2 ring-[#8C5A32]/30 dark:border-amber-400 dark:ring-amber-400/30'
                            : isHighlighted
                              ? 'border-[#8C5A32] ring-2 ring-[#8C5A32]/25 dark:border-amber-500'
                              : hasAnyMerge
                                ? 'border-[#E5E4DF] border-l-4 border-l-[#8C5A32] dark:border-zinc-800 dark:border-l-amber-500'
                                : 'border-[#E5E4DF] dark:border-zinc-800'
                        } ${isDragged ? 'opacity-50' : ''} ${undoFlashClass(`item.${item.id}`)}`}
                      >
                        {/* Encabezado de tarjeta del producto */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEAE3] bg-[#FAF9F6] px-3.5 py-2.5 rounded-t-lg dark:border-zinc-800 dark:bg-zinc-800/60">
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <span
                              draggable
                              onDragStart={(e) => {
                                setDraggedItemId(item.id);
                                e.dataTransfer.effectAllowed = 'move';
                                e.dataTransfer.setData('text/plain', item.id);
                                const cardEl = productCardRefs.current[item.id];
                                if (cardEl && e.dataTransfer.setDragImage) {
                                  e.dataTransfer.setDragImage(cardEl, 24, 24);
                                }
                              }}
                              onDragEnd={() => {
                                setDraggedItemId(null);
                                setDragOverItemId(null);
                              }}
                              title="Arrastra desde aquí para reordenar este producto"
                              aria-label={`Arrastrar producto #${idx + 1}`}
                              className="inline-flex cursor-grab items-center gap-0.5 rounded border border-transparent px-1.5 py-1 text-zinc-400 hover:border-[#DCDAD3] hover:bg-white hover:text-zinc-700 active:cursor-grabbing dark:text-zinc-500 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 select-none shrink-0"
                            >
                              <GripVertical className="h-4 w-4" aria-hidden="true" />
                            </span>

                            <input
                              type="checkbox"
                              checked={selectedProductIds.has(item.id)}
                              onChange={() =>
                                setSelectedProductIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(item.id)) next.delete(item.id);
                                  else next.add(item.id);
                                  return next;
                                })
                              }
                              aria-label={`Seleccionar producto #${idx + 1}`}
                              title="Seleccionar para asignar acabado en lote"
                              className="h-3.5 w-3.5 rounded border-zinc-300 accent-[#3F4D36] cursor-pointer shrink-0"
                            />

                            <span className="font-mono text-xs font-bold text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                              #{String(idx + 1).padStart(2, '0')}
                            </span>

                            <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                              {isProductoMerged
                                ? `Unido a línea ${formatAnchorNum('producto')}`
                                : item.producto.trim() || 'Sin título'}
                            </span>

                            {mergedAboveCols.length > 0 && (
                              <span
                                title={`Unida ↑ (${mergedAboveCols.map((c) => mergeColShortNames[c]).join(', ')})`}
                                className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 shrink-0"
                              >
                                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>
                                  {mergedAboveCols.map((c) => mergeColShortNames[c]).join(', ')}
                                </span>
                              </span>
                            )}
                            {mergedBelowCols.length > 0 && (
                              <span
                                title={`Principal ↓ (${mergedBelowCols.map((c) => mergeColShortNames[c]).join(', ')})`}
                                className="inline-flex items-center gap-1 rounded border border-[#8C5A32]/30 bg-[#8C5A32]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#8C5A32] dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300 shrink-0"
                              >
                                <span>
                                  Principal ({mergedBelowCols.map((c) => mergeColShortNames[c]).join(', ')})
                                </span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isCollapsed && (
                              <span className="hidden sm:inline font-mono text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 tabular-nums mr-1">
                                {isCantidadMerged
                                  ? `Cant. ${formatAnchorNum('cantidad')}`
                                  : `${item.cantidad} ${unitLabel}`}{' '}
                                ·{' '}
                                {isValorMerged
                                  ? `Valor ${formatAnchorNum('valor')}`
                                  : formatMoney(item.valor, data.clientProject.moneda)}
                              </span>
                            )}

                            <button
                              type="button"
                              onClick={() => toggleProductCollapsed(item.id)}
                              aria-expanded={!isCollapsed}
                              aria-label={
                                isCollapsed
                                  ? 'Expandir detalle del producto'
                                  : 'Comprimir detalle del producto'
                              }
                              title={isCollapsed ? 'Expandir detalle' : 'Comprimir detalle'}
                              className="inline-flex items-center gap-1 rounded border border-[#E5E4DF] bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
                            >
                              {isCollapsed ? (
                                <>
                                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span className="hidden sm:inline">Expandir</span>
                                </>
                              ) : (
                                <>
                                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span className="hidden sm:inline">Comprimir</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onSaveProductTemplate(item)}
                              disabled={!item.producto.trim()}
                              aria-label="Guardar línea como plantilla"
                              title={
                                item.producto.trim()
                                  ? 'Guardar como plantilla rápida'
                                  : 'Escribe el nombre del producto para guardar plantilla'
                              }
                              className="flex items-center justify-center rounded border border-[#E5E4DF] bg-white p-1.5 text-[#8C5A32] hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-amber-400 dark:hover:bg-zinc-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <BookmarkPlus className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => duplicateItem(idx)}
                              aria-label="Duplicar línea"
                              title="Duplicar producto"
                              className="flex items-center justify-center rounded border border-[#E5E4DF] bg-white p-1.5 text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              aria-label="Eliminar línea"
                              title="Eliminar producto"
                              className="flex items-center justify-center rounded border border-[#E5E4DF] bg-white p-1.5 text-zinc-500 hover:border-red-200 hover:bg-red-50 hover:text-red-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-red-950/60 dark:hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Cuerpo de la tarjeta */}
                        {!isCollapsed && (
                          <div className="space-y-4 p-4">
                            {/* Espacio / Ambiente y Acabado */}
                            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                              <div className={showAcabadoColumn ? 'md:col-span-5' : 'md:col-span-6'}>
                                <label className={labelClass}>
                                  Espacio / Ambiente
                                </label>
                                <input
                                  type="text"
                                  list="olmo-space-suggestions"
                                  aria-label={`Espacio fila ${idx + 1}`}
                                  placeholder="Ej. KITCHEN, POWDER, BATHROOM 1, MASTER 1"
                                  value={item.espacio ?? ''}
                                  onChange={(e) =>
                                    updateItem(item.id, 'espacio', e.target.value)
                                  }
                                  className={inputClass}
                                />
                              </div>

                              {(showAcabadoColumn || item.acabado || item.acabadoImagen) && (
                                <div className="md:col-span-7">
                                  <label className={labelClass}>
                                    Acabado (texto y/o muestra)
                                  </label>
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      aria-label={`Acabado fila ${idx + 1}`}
                                      placeholder="Ej. Satin Nickel, Matte Black, Brushed Gold"
                                      value={item.acabado ?? ''}
                                      onChange={(e) =>
                                        updateItem(item.id, 'acabado', e.target.value)
                                      }
                                      className={`${inputClass} flex-1`}
                                    />
                                    <input
                                      ref={(el) => {
                                        finishImageInputRefs.current[item.id] = el;
                                      }}
                                      type="file"
                                      accept={ACCEPTED_LOGO_INPUT}
                                      className="hidden"
                                      onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        e.target.value = '';
                                        if (f) handleFinishImageUpload(item.id, f);
                                      }}
                                    />
                                    {item.acabadoImagen ? (
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            finishImageInputRefs.current[item.id]?.click()
                                          }
                                          title="Cambiar imagen de acabado"
                                          className="h-9 w-9 overflow-hidden rounded border border-zinc-300 bg-white cursor-pointer"
                                        >
                                          <img
                                            src={item.acabadoImagen}
                                            alt={item.acabado || 'Acabado'}
                                            className="h-full w-full object-cover"
                                          />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateItem(item.id, 'acabadoImagen', undefined)
                                          }
                                          title="Quitar imagen de acabado"
                                          className="rounded border border-zinc-200 p-1.5 text-zinc-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                        >
                                          <X className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          finishImageInputRefs.current[item.id]?.click()
                                        }
                                        title="Subir miniatura de acabado"
                                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-2 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                                      >
                                        <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                                        <span>Muestra</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                              {/* Producto / Espacio / Código */}
                              <div
                                data-undo-target={`item.${item.id}.producto`}
                                className={`md:col-span-5 scroll-mt-36 ${undoFlashClass(`item.${item.id}.producto`)}`}
                              >
                                <label className={labelClass}>
                                  {isCielos
                                    ? 'Espacio'
                                    : proformaType === 'griferia'
                                      ? 'Código Producto'
                                      : 'Producto'}
                                </label>
                                {isProductoMerged ? (
                                  <div className="relative flex items-center justify-between gap-2 rounded-md border border-[#DCDAD3] bg-zinc-100 px-3 py-2 text-xs text-zinc-500 select-none dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400">
                                    <span className="truncate italic">
                                      {item.producto || 'Celda combinada'}
                                    </span>
                                    <span className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 shrink-0 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200">
                                      <Lock className="h-2.5 w-2.5 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                                      <span>Unido a línea {formatAnchorNum('producto')}</span>
                                    </span>
                                  </div>
                                ) : (
                                  <input
                                    type="text"
                                    aria-label={`Producto fila ${idx + 1}`}
                                    placeholder={
                                      isCielos
                                        ? 'Ej. Sala Principal / Cocina'
                                        : proformaType === 'griferia'
                                          ? 'Ej. K-22020-CP'
                                          : proformaType === 'puertas'
                                            ? 'Ej. Puerta Principal Pivotante'
                                            : proformaType === 'accesorios_otros'
                                              ? 'Ej. Espejo LED / Accesorio'
                                              : 'Ej. COCINA N1'
                                    }
                                    value={item.producto}
                                    onChange={(e) =>
                                      updateItem(item.id, 'producto', e.target.value)
                                    }
                                    className={`${inputClass} font-semibold`}
                                  />
                                )}
                              </div>

                              {/* Descripción / Acabado */}
                              <div
                                data-undo-target={`item.${item.id}.descripcion`}
                                className={`md:col-span-7 scroll-mt-36 ${undoFlashClass(`item.${item.id}.descripcion`)}`}
                              >
                                <label className={labelClass}>
                                  {isCielos ? 'Acabado' : 'Descripción'}
                                </label>
                                {isDescMerged ? (
                                  <div className="relative flex min-h-[70px] items-center justify-between gap-2 rounded-md border border-[#DCDAD3] bg-zinc-100 px-3 py-2 text-xs text-zinc-500 select-none dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400">
                                    <span className="line-clamp-2 italic">
                                      {item.descripcion || 'Descripción combinada con la fila superior'}
                                    </span>
                                    <span className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 shrink-0 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200">
                                      <Lock className="h-2.5 w-2.5 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                                      <span>Unido a línea {formatAnchorNum('descripcion')}</span>
                                    </span>
                                  </div>
                                ) : (
                                  <textarea
                                    rows={3}
                                    aria-label={`Descripción fila ${idx + 1}`}
                                    placeholder={
                                      isCielos
                                        ? 'Tipo de piso o cielo, formato, tono, acabado, zócalo...'
                                        : proformaType === 'puertas'
                                          ? 'Medidas, espesor, núcleo, chapa/acabado, marco, herrajes...'
                                          : proformaType === 'griferia'
                                            ? 'Marca, línea, acabado, especificaciones técnicas...'
                                            : proformaType === 'accesorios_otros'
                                              ? 'Marca, medidas, acabado, especificaciones...'
                                              : 'Detalle constructivo, acabados, herrajes, módulos...'
                                    }
                                    value={item.descripcion}
                                    onChange={(e) =>
                                      updateItem(item.id, 'descripcion', e.target.value)
                                    }
                                    className={`${inputClass} resize-y text-xs leading-relaxed`}
                                  />
                                )}
                              </div>
                            </div>

                            {/* Unidad (bloqueada por defecto con candado sobrepuesto), Cantidad, Valor Unitario y Valor Total */}
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                              {/* Unidad */}
                              <div>
                                <div className="mb-1.5 flex items-center justify-between gap-1">
                                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                                    Unidad
                                  </label>
                                  {!isCantidadMerged && isUnitUnlocked && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setUnlockedUnitIds((prev) => ({
                                          ...prev,
                                          [item.id]: false,
                                        }))
                                      }
                                      title="Volver a bloquear unidad"
                                      className="inline-flex items-center gap-0.5 text-[10px] font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                                    >
                                      <Unlock className="h-2.5 w-2.5" aria-hidden="true" />
                                      <span>Bloquear</span>
                                    </button>
                                  )}
                                </div>

                                {isCantidadMerged ? (
                                  <div className="flex items-center justify-between gap-1.5 rounded-md border border-[#DCDAD3] bg-zinc-100 px-2.5 py-2 text-xs text-zinc-500 select-none dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400">
                                    <span className="truncate font-mono">{unitLabel}</span>
                                    <span className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 shrink-0 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200">
                                      <Lock className="h-2.5 w-2.5 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                                      <span>Unido {formatAnchorNum('cantidad')}</span>
                                    </span>
                                  </div>
                                ) : isUnitUnlocked ? (
                                  <input
                                    type="text"
                                    aria-label={`Unidad fila ${idx + 1}`}
                                    placeholder={isCielos ? 'm²' : 'und(s)'}
                                    value={item.unidad}
                                    onChange={(e) =>
                                      updateItem(item.id, 'unidad', e.target.value)
                                    }
                                    className={inputClass}
                                  />
                                ) : (
                                  <div className="relative">
                                    <input
                                      type="text"
                                      disabled
                                      readOnly
                                      aria-label={`Unidad bloqueada fila ${idx + 1}`}
                                      value={unitLabel}
                                      className="w-full rounded-md border border-[#DCDAD3] bg-zinc-100 px-3 py-2 pr-10 text-sm text-zinc-500 select-none dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setUnlockedUnitIds((prev) => ({
                                          ...prev,
                                          [item.id]: true,
                                        }))
                                      }
                                      title="Unidad bloqueada por defecto. Clic para desbloquear y editar."
                                      aria-label={`Desbloquear unidad de fila ${idx + 1}`}
                                      className="absolute inset-0 flex items-center justify-end rounded-md bg-zinc-200/20 px-2 transition-colors hover:bg-zinc-200/45 dark:bg-zinc-900/25 dark:hover:bg-zinc-800/50 cursor-pointer"
                                    >
                                      <span className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white/95 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 shadow-2xs dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200">
                                        <Lock className="h-3 w-3 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                                      </span>
                                    </button>
                                  </div>
                                )}
                              </div>

                              {/* Cantidad (siempre libre y editable por defecto; solo bloqueada si está unida hacia arriba) */}
                              <div
                                data-undo-target={`item.${item.id}.cantidad`}
                                className={`scroll-mt-36 ${undoFlashClass(`item.${item.id}.cantidad`)}`}
                              >
                                <label className={labelClass}>Cantidad</label>
                                {isCantidadMerged ? (
                                  <div className="flex items-center justify-between gap-1.5 rounded-md border border-[#DCDAD3] bg-zinc-100 px-2.5 py-2 text-xs text-zinc-500 select-none dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400">
                                    <span className="font-mono">—</span>
                                    <span className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 shrink-0 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200">
                                      <Lock className="h-2.5 w-2.5 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                                      <span>Unido a línea {formatAnchorNum('cantidad')}</span>
                                    </span>
                                  </div>
                                ) : (
                                  <input
                                    type="number"
                                    aria-label={`Cantidad fila ${idx + 1}`}
                                    min={0}
                                    step="any"
                                    value={item.cantidad}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value);
                                      updateItemPricing(
                                        item.id,
                                        'cantidad',
                                        Number.isNaN(val) ? 0 : Math.max(0, val),
                                        isCielos
                                      );
                                    }}
                                    className={`${inputClass} font-mono tabular-nums`}
                                  />
                                )}
                              </div>

                              {/* Valor Unitario */}
                              <div>
                                <label className={labelClass}>Valor Unitario</label>
                                {isValorMerged || isCantidadMerged ? (
                                  <div className="flex items-center justify-between gap-1.5 rounded-md border border-[#DCDAD3] bg-zinc-100 px-2.5 py-2 text-xs text-zinc-500 select-none dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400">
                                    <span className="font-mono">—</span>
                                    <span className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 shrink-0 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200">
                                      <Lock className="h-2.5 w-2.5 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                                      <span>
                                        Unido a línea{' '}
                                        {isValorMerged
                                          ? formatAnchorNum('valor')
                                          : formatAnchorNum('cantidad')}
                                      </span>
                                    </span>
                                  </div>
                                ) : (
                                  <input
                                    type="number"
                                    aria-label={`Valor unitario fila ${idx + 1}`}
                                    min={0}
                                    step="0.01"
                                    value={getEffectiveUnitPrice(item)}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value);
                                      updateItemPricing(
                                        item.id,
                                        'valorUnitario',
                                        Number.isNaN(val) ? 0 : Math.max(0, val),
                                        isCielos
                                      );
                                    }}
                                    className={`${inputClass} font-mono text-right tabular-nums`}
                                  />
                                )}
                              </div>

                              {/* Valor Total */}
                              <div
                                data-undo-target={`item.${item.id}.valor`}
                                className={`scroll-mt-36 ${undoFlashClass(`item.${item.id}.valor`)}`}
                              >
                                <label className={labelClass}>
                                  Valor ({getCurrencyCode(data.clientProject.moneda)})
                                </label>
                                {isValorMerged ? (
                                  <div className="flex items-center justify-between gap-1.5 rounded-md border border-[#DCDAD3] bg-zinc-100 px-2.5 py-2 text-xs text-zinc-500 select-none dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400">
                                    <span className="font-mono">No suma</span>
                                    <span className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 shrink-0 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200">
                                      <Lock className="h-2.5 w-2.5 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                                      <span>Unido a línea {formatAnchorNum('valor')}</span>
                                    </span>
                                  </div>
                                ) : (
                                  <input
                                    type="number"
                                    aria-label={`Valor total fila ${idx + 1}`}
                                    min={0}
                                    step="0.01"
                                    value={item.valor}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value);
                                      updateItemPricing(
                                        item.id,
                                        'valor',
                                        Number.isNaN(val) ? 0 : Math.max(0, val),
                                        isCielos
                                      );
                                    }}
                                    className={`${inputClass} font-mono text-right font-semibold tabular-nums`}
                                  />
                                )}
                              </div>
                            </div>

                            {/* Imagen del producto (condicional) */}
                            {showProductImageColumn && (
                              <div
                                data-undo-target={`item.${item.id}.imagen`}
                                className={`border-t border-[#ECEAE3] pt-3 scroll-mt-36 dark:border-zinc-800 ${undoFlashClass(`item.${item.id}.imagen`)}`}
                              >
                                <label className={labelClass}>
                                  Imagen de referencia del producto
                                </label>
                                <input
                                  ref={(el) => {
                                    itemImageFileInputRefs.current[item.id] = el;
                                  }}
                                  type="file"
                                  multiple
                                  accept={ACCEPTED_LOGO_INPUT}
                                  onChange={(e) => {
                                    const fileList = e.target.files
                                      ? Array.from(e.target.files)
                                      : [];
                                    e.target.value = '';
                                    if (fileList.length > 0) {
                                      handleItemImageUpload(item.id, fileList);
                                    }
                                  }}
                                  className="hidden"
                                  aria-label={`Subir imágenes para ${item.producto || 'ítem'}`}
                                />
                                {isImagenMerged ? (
                                  <div className="flex items-center justify-between gap-2 rounded-md border border-[#DCDAD3] bg-zinc-100 px-3 py-2 text-xs text-zinc-500 select-none dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-400">
                                    <span>Imagen compartida desde la fila superior</span>
                                    <span className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 shrink-0 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200">
                                      <Lock className="h-2.5 w-2.5 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                                      <span>Unido a línea {formatAnchorNum('imagen')}</span>
                                    </span>
                                  </div>
                                ) : (
                                  <div className="space-y-2">
                                    {itemImages.length > 0 && (
                                      <div
                                        className={
                                          imageLayout === 'vertical'
                                            ? 'flex flex-col items-start gap-2 rounded-md border border-[#EFECE6] bg-white p-2 dark:border-zinc-800 dark:bg-zinc-950/50'
                                            : 'flex flex-wrap items-center gap-2 rounded-md border border-[#EFECE6] bg-white p-2 dark:border-zinc-800 dark:bg-zinc-950/50'
                                        }
                                      >
                                        {itemImages.map((imgSrc, imgIdx) => (
                                          <div
                                            key={`${item.id}-img-${imgIdx}`}
                                            className="flex items-center gap-1.5 rounded border border-[#DCDAD3] bg-white p-1.5 dark:border-zinc-700"
                                          >
                                            <button
                                              type="button"
                                              onClick={() => {
                                                pendingReplaceImageIdxRef.current[item.id] = imgIdx;
                                                itemImageFileInputRefs.current[item.id]?.click();
                                              }}
                                              title={`Reemplazar imagen #${imgIdx + 1}`}
                                              className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded bg-white hover:ring-1 hover:ring-[#8C5A32] cursor-pointer"
                                            >
                                              <ResilientImage
                                                src={imgSrc}
                                                alt={`${item.producto || 'Producto'} (${imgIdx + 1})`}
                                                className="max-h-11 max-w-11 object-contain"
                                                fallback={
                                                  <div className="flex h-full w-full items-center justify-center rounded bg-[#e5e7eb] px-0.5 text-[8px] font-medium text-zinc-600 text-center leading-tight">
                                                    Sin vista
                                                  </div>
                                                }
                                              />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => removeItemImageAt(item.id, imgIdx)}
                                              title="Eliminar esta imagen"
                                              aria-label={`Eliminar imagen ${imgIdx + 1}`}
                                              className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                                            >
                                              <X className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        ))}
                                      </div>
                                    )}

                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          pendingReplaceImageIdxRef.current[item.id] = null;
                                          itemImageFileInputRefs.current[item.id]?.click();
                                        }}
                                        className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:border-[#8C5A32]/50 hover:bg-[#FAF9F6] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                                      >
                                        <Plus className="h-3.5 w-3.5 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                                        <span>{itemImages.length > 0 ? 'Agregar imagen' : 'Subir imagen'}</span>
                                      </button>

                                      {itemImages.length > 1 && (
                                        <div
                                          role="group"
                                          aria-label="Disposición de múltiples imágenes"
                                          className="inline-flex items-center rounded border border-[#DCDAD3] bg-[#FAF9F6] p-0.5 dark:border-zinc-700 dark:bg-zinc-800"
                                        >
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateItem(item.id, 'imagenLayout', 'horizontal')
                                            }
                                            title="Horizontal (Al lado)"
                                            className={`rounded px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                                              imageLayout === 'horizontal'
                                                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                                                : 'text-zinc-600 dark:text-zinc-300'
                                            }`}
                                          >
                                            <Columns2 className="h-3 w-3" aria-hidden="true" />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateItem(item.id, 'imagenLayout', 'vertical')
                                            }
                                            title="Vertical (Abajo)"
                                            className={`rounded px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                                              imageLayout === 'vertical'
                                                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                                                : 'text-zinc-600 dark:text-zinc-300'
                                            }`}
                                          >
                                            <Rows2 className="h-3 w-3" aria-hidden="true" />
                                          </button>
                                        </div>
                                      )}

                                      <div className="flex min-w-[200px] flex-1 items-center gap-1.5">
                                        <input
                                          type="url"
                                          aria-label={`URL de imagen adicional para ${item.producto || 'ítem'}`}
                                          placeholder="Pegar URL de imagen o enlace de Google Drive..."
                                          value={itemImageUrlInputs[item.id] ?? ''}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setItemImageUrlInputs((prev) => ({
                                              ...prev,
                                              [item.id]: val,
                                            }));
                                            if (itemImageErrors[item.id]) {
                                              setItemImageErrors((prev) => ({
                                                ...prev,
                                                [item.id]: null,
                                              }));
                                            }
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                              e.preventDefault();
                                              handleLoadItemImageUrl(item.id);
                                            }
                                          }}
                                          className="min-w-0 flex-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                        />
                                        <button
                                          type="button"
                                          disabled={Boolean(itemImageLoading[item.id])}
                                          onClick={() => handleLoadItemImageUrl(item.id)}
                                          title="Agregar imagen desde URL"
                                          className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 disabled:opacity-50 cursor-pointer"
                                        >
                                          {itemImageLoading[item.id] ? (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                          ) : (
                                            'Aplicar URL'
                                          )}
                                        </button>
                                      </div>

                                      {itemImages.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            applyItemImagesChange(item.id, () => []);
                                            setItemImageUrlInputs((prev) => ({
                                              ...prev,
                                              [item.id]: '',
                                            }));
                                            setItemImageErrors((prev) => ({
                                              ...prev,
                                              [item.id]: null,
                                            }));
                                          }}
                                          title="Quitar todas las imágenes"
                                          className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-300 cursor-pointer"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </div>

                                    {itemImageErrors[item.id] && (
                                      <p className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                                        {itemImageErrors[item.id]}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Resumen en tiempo real */}
            <div className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-4 dark:border-zinc-800 dark:bg-zinc-800/50">
              <div className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
                <div>
                  <span className="block text-zinc-500 dark:text-zinc-400">
                    {proformaType === 'cielos_pisos'
                      ? 'Total m²'
                      : 'Total de Unidades'}
                  </span>
                  <span className="mt-1 block font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {totals.unidadResumen}
                  </span>
                </div>
                <div>
                  <span className="block text-zinc-500 dark:text-zinc-400">Valor de Producto</span>
                  <span className="mt-1 block font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {formatMoney(totals.subtotal, data.clientProject.moneda)}
                  </span>
                </div>
                <div>
                  <span className="block text-zinc-500 dark:text-zinc-400">
                    Impuesto ({data.taxRate}%)
                  </span>
                  <span className="mt-1 block font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
                    {formatMoney(totals.impuesto, data.clientProject.moneda)}
                  </span>
                </div>
                <div>
                  <span className="block text-zinc-500 dark:text-zinc-400">Total Cotizado</span>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span
                      className={`font-mono text-base font-bold tabular-nums ${
                        totals.total <= 0
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-[#8C5A32] dark:text-amber-400'
                      }`}
                    >
                      {formatMoney(totals.total, data.clientProject.moneda)}
                    </span>
                    {totals.total <= 0 && (
                      <span
                        role="status"
                        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:border-amber-700/80 dark:bg-amber-950/60 dark:text-amber-200"
                      >
                        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Total en cero o negativo</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {totals.total <= 0 && (
                <div className="mt-3 flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/80 dark:bg-amber-950/50 dark:text-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                  <span>
                    Advertencia: el total general de la cotización es menor o igual a 0. Revisa las cantidades o precios antes de exportar el PDF.
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 3: REFERENCIAS VISUALES (ESPACIOS ILIMITADOS, TAMAÑOS Y ORDEN)
            ================================================================ */}
        {activeTab === 'referencias' && (
          <div
            data-undo-target="section-referencias"
            className={`space-y-4 scroll-mt-36 ${undoFlashClass('section-referencias')}`}
          >
            <div className="space-y-2.5">
              <div>
                <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Referencias Visuales
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  Agrega tantos espacios de imagen como necesites desde tu PC o URL. Elige el tamaño por espacio (<strong className="font-medium text-zinc-700 dark:text-zinc-300">Pequeño</strong> hasta 3/fila, <strong className="font-medium text-zinc-700 dark:text-zinc-300">Mediano</strong> hasta 2/fila o <strong className="font-medium text-zinc-700 dark:text-zinc-300">Grande</strong> 1/fila) y arrastra para reordenar dentro del área de impresión.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded border border-[#DCDAD3] bg-[#FAF9F6] px-2 py-1 font-mono text-[11px] font-medium text-zinc-600 tabular-nums dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {activeVisualRefsCount} cargada(s) · {editorVisualRefs.length} espacio(s)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {renderClearSectionButton(
                    'referencias',
                    'Referencias Visuales',
                    'Se limpiarán todas las imágenes, enlaces y espacios agregados en Referencias Visuales.'
                  )}
                  <button
                    type="button"
                    onClick={handleAddVisualRefSlot}
                    className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Agregar espacio</span>
                  </button>
                </div>
              </div>
            </div>

            {visualRefError && (
              <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                {visualRefError}
              </div>
            )}

            <input
              ref={visualRefsExcelInputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => {
                void handleImportVisualRefsFromExcelFile(e);
              }}
              className="hidden"
              aria-label="Importar imágenes desde archivo Excel (.xlsx)"
            />

            <div className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-2.5 space-y-2.5 dark:border-zinc-800 dark:bg-zinc-800/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Importación masiva desde Excel (.xlsx)
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Sube un archivo .xlsx, selecciona la hoja que contiene las imágenes y extrae todas sus fotos con texto cercano y tamaño inicial (Pequeño por defecto).
                  </p>
                </div>

                <button
                  type="button"
                  disabled={excelVisualImportLoading}
                  onClick={() => visualRefsExcelInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {excelVisualImportLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5 text-[#8C5A32] dark:text-amber-400" />
                  )}
                  <span>Seleccionar .xlsx</span>
                </button>
              </div>

              {loadedVisualExcel && (
                <div className="rounded-md border border-[#DCDAD3] bg-white p-2.5 space-y-2.5 dark:border-zinc-700 dark:bg-zinc-900">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Archivo Excel: {loadedVisualExcel.fileName}{' '}
                      <span className="font-normal text-zinc-500 dark:text-zinc-400">
                        ({loadedVisualExcel.sheetNames.length}{' '}
                        {loadedVisualExcel.sheetNames.length === 1
                          ? 'hoja'
                          : 'hojas'}
                        )
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLoadedVisualExcel(null);
                        setSelectedVisualExcelSheet('');
                        setExcelVisualImportStatus(null);
                      }}
                      title="Cerrar selección de archivo Excel"
                      aria-label="Cerrar selección de archivo Excel"
                      className="rounded p-1 text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[200px] flex-1">
                      <label
                        htmlFor="visual-excel-sheet-select"
                        className={labelClass}
                      >
                        Seleccionar hoja del archivo
                      </label>
                      <select
                        id="visual-excel-sheet-select"
                        value={selectedVisualExcelSheet}
                        onChange={(e) =>
                          setSelectedVisualExcelSheet(e.target.value)
                        }
                        className={inputClass}
                      >
                        {loadedVisualExcel.sheetNames.map((sheetName) => (
                          <option key={sheetName} value={sheetName}>
                            {sheetName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={excelVisualImportLoading}
                      onClick={() => void handleImportSelectedVisualExcelSheet()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {excelVisualImportLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="h-3.5 w-3.5" />
                      )}
                      <span>Importar imágenes de esta hoja</span>
                    </button>
                  </div>

                  <div className="inline-flex flex-wrap items-center gap-3 text-[11px]">
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="radio"
                        name="visual-refs-excel-strategy"
                        checked={excelImagesStrategy === 'replace'}
                        onChange={() => setExcelImagesStrategy('replace')}
                        className="accent-[#8C5A32]"
                      />
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        Reemplazar existentes
                      </span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer">
                      <input
                        type="radio"
                        name="visual-refs-excel-strategy"
                        checked={excelImagesStrategy === 'append'}
                        onChange={() => setExcelImagesStrategy('append')}
                        className="accent-[#8C5A32]"
                      />
                      <span className="font-medium text-zinc-700 dark:text-zinc-300">
                        Añadir a existentes
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {excelVisualImportStatus && (
                <p
                  className={`rounded border px-2.5 py-1.5 text-[11px] ${
                    excelVisualImportStatus.isError
                      ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                  }`}
                >
                  {excelVisualImportStatus.text}
                </p>
              )}
            </div>

            {editorVisualRefs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-4 py-8 text-center dark:border-zinc-700 dark:bg-zinc-800/40">
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  No hay espacios de referencia visual agregados.
                </p>
                <button
                  type="button"
                  onClick={handleAddVisualRefSlot}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Agregar primer espacio de imagen</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-6">
                {editorVisualRefs.map((entry, idx) => {
                  const hasImage = Boolean(entry.imageDataUrl?.trim());
                  const slotErr = visualRefSlotErrors[entry.id];
                  const slotLoading = Boolean(visualRefLoading[entry.id]);
                  const currentUrlValue =
                    visualRefUrlInputs[entry.id] ??
                    (entry.imageDataUrl && !entry.imageDataUrl.startsWith('data:')
                      ? entry.imageDataUrl
                      : '');
                  const currentSize = normalizeVisualReferenceSize(entry.size);
                  const effectiveWidthPct = getVisualReferenceWidthPct(entry);
                  const hasCustomDimensions =
                    typeof entry.customWidthPct === 'number' ||
                    typeof entry.customHeightPx === 'number';
                  const isDragged = draggedVisualRefId === entry.id;
                  const isDragTarget =
                    dragOverVisualRefId === entry.id &&
                    draggedVisualRefId !== entry.id;

                  return (
                    <div
                      key={entry.id}
                      ref={(el) => {
                        visualRefCardRefs.current[entry.id] = el;
                      }}
                      data-undo-target={`ref.${entry.id}`}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverVisualRefId !== entry.id) {
                          setDragOverVisualRefId(entry.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverVisualRefId === entry.id) {
                          setDragOverVisualRefId(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const fromId =
                          draggedVisualRefId ||
                          e.dataTransfer.getData('text/plain');
                        if (fromId) {
                          handleReorderVisualRefs(fromId, entry.id);
                        }
                        setDraggedVisualRefId(null);
                        setDragOverVisualRefId(null);
                      }}
                      onDragEnd={() => {
                        setDraggedVisualRefId(null);
                        setDragOverVisualRefId(null);
                      }}
                      className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-md border bg-white p-2.5 scroll-mt-36 transition-all dark:bg-zinc-900 ${
                        currentSize === 'large' || effectiveWidthPct > 60
                          ? 'sm:col-span-6'
                          : currentSize === 'medium' || effectiveWidthPct > 38
                            ? 'sm:col-span-3'
                            : 'sm:col-span-2'
                      } ${
                        isDragTarget
                          ? 'border-[#8C5A32] ring-2 ring-[#8C5A32]/30 dark:border-amber-400 dark:ring-amber-400/30'
                          : 'border-[#E5E4DF] dark:border-zinc-800'
                      } ${isDragged ? 'opacity-50' : ''} ${undoFlashClass(`ref.${entry.id}`)}`}
                    >
                      <input
                        ref={(el) => {
                          visualRefFileInputRefs.current[entry.id] = el;
                        }}
                        type="file"
                        accept={ACCEPTED_LOGO_INPUT}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) {
                            void handleVisualRefUpload(entry.id, file);
                          }
                        }}
                        className="hidden"
                        aria-label={`Subir imagen de referencia ${idx + 1}`}
                      />

                      <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                        <div className="flex items-center gap-1 min-w-0">
                          <span
                            draggable
                            onDragStart={(e) => {
                              setDraggedVisualRefId(entry.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', entry.id);
                              const cardEl = visualRefCardRefs.current[entry.id];
                              if (cardEl && e.dataTransfer.setDragImage) {
                                e.dataTransfer.setDragImage(cardEl, 18, 18);
                              }
                            }}
                            onDragEnd={() => {
                              setDraggedVisualRefId(null);
                              setDragOverVisualRefId(null);
                            }}
                            title="Arrastra para ordenar"
                            aria-label={`Arrastra para ordenar espacio ${idx + 1}`}
                            className="inline-flex cursor-grab items-center gap-0.5 rounded border border-transparent px-1 py-0.5 text-zinc-500 hover:border-[#DCDAD3] hover:bg-white hover:text-zinc-800 active:cursor-grabbing dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 select-none"
                          >
                            <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="text-[10px] font-medium">Arrastra</span>
                          </span>
                          <span className="font-semibold text-zinc-700 truncate dark:text-zinc-300">
                            Espacio {idx + 1}
                          </span>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveVisualRefByStep(entry.id, -1)}
                            disabled={idx === 0}
                            title="Mover antes"
                            aria-label={`Mover espacio ${idx + 1} antes`}
                            className="rounded p-0.5 text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-700 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed dark:text-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveVisualRefByStep(entry.id, 1)}
                            disabled={idx === editorVisualRefs.length - 1}
                            title="Mover después"
                            aria-label={`Mover espacio ${idx + 1} después`}
                            className="rounded p-0.5 text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-700 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed dark:text-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                          {(hasImage || entry.missingImage) && (
                            <button
                              type="button"
                              onClick={() => handleClearVisualRefImage(entry.id)}
                              title={`Quitar imagen del espacio ${idx + 1}`}
                              className="rounded px-1 py-0.5 text-[10px] font-medium text-zinc-500 hover:bg-amber-50 hover:text-amber-800 dark:text-zinc-400 dark:hover:bg-amber-950/60 dark:hover:text-amber-300 cursor-pointer"
                            >
                              Limpiar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteVisualRefSlot(entry.id)}
                            title={`Eliminar espacio ${idx + 1}`}
                            aria-label={`Eliminar espacio ${idx + 1}`}
                            className="rounded p-0.5 text-zinc-400 hover:bg-red-50 hover:text-red-700 dark:text-zinc-500 dark:hover:bg-red-950/60 dark:hover:text-red-300 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenVisualRefInsertMenuId((curr) =>
                                curr === entry.id ? null : entry.id
                              )
                            }
                            title={`Insertar imagen en espacio ${idx + 1} (archivo local o URL / Drive)`}
                            aria-label={`Insertar imagen en espacio ${idx + 1}`}
                            aria-expanded={openVisualRefInsertMenuId === entry.id}
                            className={`rounded p-0.5 transition-colors cursor-pointer ${
                              openVisualRefInsertMenuId === entry.id
                                ? 'bg-[#FAF6F1] text-[#8C5A32] dark:bg-zinc-700 dark:text-amber-300'
                                : 'text-[#8C5A32] hover:bg-[#FAF6F1] hover:text-[#744825] dark:text-amber-400 dark:hover:bg-zinc-700 dark:hover:text-amber-300'
                            }`}
                          >
                            <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      {openVisualRefInsertMenuId === entry.id && (
                        <div className="mb-2 grid grid-cols-2 gap-1.5 rounded border border-[#E5E4DF] bg-white p-1.5 dark:border-zinc-700 dark:bg-zinc-900">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenVisualRefInsertMenuId(null);
                              visualRefFileInputRefs.current[entry.id]?.click();
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded border border-[#DCDAD3] bg-[#FAF9F6] px-2 py-1 text-[10.5px] font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                          >
                            <Upload className="h-3 w-3 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                            <span>Archivo local</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenVisualRefInsertMenuId(null);
                              setOpenVisualRefUrlSlotIds((prev) => ({
                                ...prev,
                                [entry.id]: true,
                              }));
                            }}
                            className="inline-flex items-center justify-center gap-1 rounded border border-[#DCDAD3] bg-[#FAF9F6] px-2 py-1 text-[10.5px] font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
                          >
                            <Link2 className="h-3 w-3 text-[#8C5A32] dark:text-amber-400" aria-hidden="true" />
                            <span>URL / Drive</span>
                          </button>
                        </div>
                      )}

                      <div
                        className={`relative mb-2 flex items-center justify-center overflow-hidden rounded border border-[#E5E4DF] ${
                          entry.missingImage ||
                          (!hasImage && isVisualReferenceActive(entry))
                            ? 'bg-[#e5e7eb] p-1'
                            : 'bg-white p-1.5'
                        } dark:border-zinc-700 ${
                          currentSize === 'large'
                            ? 'h-40'
                            : currentSize === 'small'
                              ? 'h-24'
                              : 'h-28'
                        }`}
                      >
                        {/* Selector compacto P / M / G en la esquina superior izquierda */}
                        <div className="absolute top-1.5 left-1.5 z-10 inline-flex items-center gap-0.5 rounded border border-[#DCDAD3]/90 bg-white/90 p-0.5 shadow-2xs backdrop-blur-[2px] dark:border-zinc-700 dark:bg-zinc-900/90">
                          <div
                            role="group"
                            aria-label={`Tamaño de impresión para espacio ${idx + 1}`}
                            className="inline-flex items-center gap-0.5"
                          >
                            {(
                              [
                                {
                                  value: 'small' as VisualReferenceSize,
                                  label: 'P',
                                  hint: 'Pequeño (hasta 3 por fila)',
                                },
                                {
                                  value: 'medium' as VisualReferenceSize,
                                  label: 'M',
                                  hint: 'Mediano (hasta 2 por fila)',
                                },
                                {
                                  value: 'large' as VisualReferenceSize,
                                  label: 'G',
                                  hint: 'Grande (1 por fila)',
                                },
                              ] as const
                            ).map((opt) => {
                              const selected =
                                !hasCustomDimensions && currentSize === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  title={opt.hint}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleVisualRefSizeChange(entry.id, opt.value);
                                  }}
                                  className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none transition-colors cursor-pointer ${
                                    selected
                                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                                      : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                          {hasCustomDimensions && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                upsertVisualRefPatch(entry.id, {
                                  customWidthPct: undefined,
                                  customHeightPx: undefined,
                                });
                              }}
                              title="Restablecer tamaño P / M / G"
                              className="rounded p-0.5 text-[#8C5A32] hover:bg-[#FAF6F1] dark:text-amber-400 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        {/* Botón discreto de lápiz en la esquina superior derecha cuando hay imagen cargada */}
                        {hasImage && !entry.missingImage && (
                          <button
                            type="button"
                            onClick={() => setEditingVisualRefModal(entry)}
                            title="Recortar encuadre o rotar imagen"
                            aria-label={`Recortar encuadre o rotar imagen ${idx + 1}`}
                            className="absolute top-1.5 right-1.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded border border-[#DCDAD3]/90 bg-white/90 text-zinc-700 shadow-2xs backdrop-blur-[2px] hover:border-[#8C5A32] hover:bg-white hover:text-[#8C5A32] dark:border-zinc-700 dark:bg-zinc-900/90 dark:text-zinc-200 dark:hover:border-amber-400 dark:hover:text-amber-300 cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}

                        {hasImage && !entry.missingImage ? (
                          <VisualRefImageFrame
                            item={entry}
                            alt={
                              entry.caption.trim() ||
                              entry.name ||
                              `Referencia ${idx + 1}`
                            }
                            fallback={
                              <div className="relative h-full w-full">
                                <VisualRefMissingPlaceholder item={entry} />
                                <div className="absolute inset-x-1.5 bottom-1.5 z-20 flex flex-wrap items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      visualRefFileInputRefs.current[
                                        entry.id
                                      ]?.click()
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-800 shadow-xs hover:bg-zinc-50 cursor-pointer"
                                  >
                                    <Upload
                                      className="h-2.5 w-2.5 text-[#8C5A32]"
                                      aria-hidden="true"
                                    />
                                    <span>Reemplazar PC</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setOpenVisualRefUrlSlotIds((prev) => ({
                                        ...prev,
                                        [entry.id]: true,
                                      }))
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-800 shadow-xs hover:bg-zinc-50 cursor-pointer"
                                  >
                                    <Link2
                                      className="h-2.5 w-2.5 text-[#8C5A32]"
                                      aria-hidden="true"
                                    />
                                    <span>URL / Drive</span>
                                  </button>
                                </div>
                              </div>
                            }
                          />
                        ) : entry.missingImage || isVisualReferenceActive(entry) ? (
                          <div className="relative h-full w-full">
                            <VisualRefMissingPlaceholder item={entry} />
                            <div className="absolute inset-x-1.5 bottom-1.5 z-20 flex flex-wrap items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  visualRefFileInputRefs.current[
                                    entry.id
                                  ]?.click()
                                }
                                className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-800 shadow-xs hover:bg-zinc-50 cursor-pointer"
                              >
                                <Upload
                                  className="h-2.5 w-2.5 text-[#8C5A32]"
                                  aria-hidden="true"
                                />
                                <span>Reemplazar PC</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setOpenVisualRefUrlSlotIds((prev) => ({
                                    ...prev,
                                    [entry.id]: true,
                                  }))
                                }
                                className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-800 shadow-xs hover:bg-zinc-50 cursor-pointer"
                              >
                                <Link2
                                  className="h-2.5 w-2.5 text-[#8C5A32]"
                                  aria-hidden="true"
                                />
                                <span>URL / Drive</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenVisualRefInsertMenuId((curr) =>
                                curr === entry.id ? null : entry.id
                              )
                            }
                            className="flex h-full w-full flex-col items-center justify-center gap-1 pt-4 text-[11px] text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-300 cursor-pointer"
                          >
                            <span className="font-medium">Espacio sin imagen</span>
                          </button>
                        )}
                      </div>

                      <div className="space-y-1.5">

                        {(openVisualRefUrlSlotIds[entry.id] || Boolean(slotErr)) && (
                          <div className="flex items-center gap-1">
                            <input
                              type="url"
                              aria-label={`URL de imagen para referencia ${idx + 1}`}
                              placeholder="Pegar URL / enlace Google Drive..."
                              value={currentUrlValue}
                              onChange={(e) => {
                                const val = e.target.value;
                                setVisualRefUrlInputs((prev) => ({
                                  ...prev,
                                  [entry.id]: val,
                                }));
                                if (slotErr) {
                                  setVisualRefSlotErrors((prev) => ({
                                    ...prev,
                                    [entry.id]: null,
                                  }));
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleLoadVisualRefUrl(entry.id, idx);
                                }
                              }}
                              className="min-w-0 flex-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-amber-500"
                            />
                            <button
                              type="button"
                              disabled={slotLoading}
                              onClick={() =>
                                void handleLoadVisualRefUrl(entry.id, idx)
                              }
                              className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              {slotLoading ? (
                                <Loader2
                                  className="h-3.5 w-3.5 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Link2
                                  className="h-3.5 w-3.5 text-[#8C5A32] dark:text-amber-400"
                                  aria-hidden="true"
                                />
                              )}
                              <span>Cargar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenVisualRefUrlSlotIds((prev) => ({
                                  ...prev,
                                  [entry.id]: false,
                                }));
                                setVisualRefSlotErrors((prev) => ({
                                  ...prev,
                                  [entry.id]: null,
                                }));
                              }}
                              aria-label="Cerrar campo URL"
                              className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        {slotErr && (
                          <p className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-snug text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                            {slotErr}
                          </p>
                        )}

                        <input
                          type="text"
                          placeholder="Descripción editable (si queda vacía se omite)"
                          value={entry.caption ?? ''}
                          onChange={(e) =>
                            handleVisualRefCaptionChange(
                              entry.id,
                              e.target.value
                            )
                          }
                          className="w-full rounded border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-amber-500"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={handleAddVisualRefSlot}
                className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-[#C7C3B8] bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:border-[#8C5A32] hover:bg-[#FAF9F6] hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-amber-500 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Agregar otro espacio de imagen</span>
              </button>
            </div>

            <VisualRefImageEditorModal
              item={editingVisualRefModal}
              onClose={() => setEditingVisualRefModal(null)}
              onApplyPatch={(refId, patch) => {
                upsertVisualRefPatch(refId, patch);
                flashBanner('Imagen y encuadre actualizados.');
              }}
            />
          </div>
        )}

        {/* ================================================================
            TAB 4: TÉRMINOS Y ESPECIFICACIONES TÉCNICAS
            ================================================================ */}
        {activeTab === 'terminos' && (
          <div className="space-y-4">
            {/* Barra superior centrada con únicamente Actualizar Sheet y Abrir Sheet */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pb-1">
              <button
                type="button"
                onClick={onSyncAranTemplates}
                disabled={isSyncingAran}
                title={
                  isAranConnected
                    ? 'Sincronizar Términos y Condiciones y Especificaciones Técnicas desde Google Sheets'
                    : 'Sin URL o error en script de ESPECIFICACIONES / TERMINOS_Y_CONDICIONES: revisa la pestaña Integración'
                }
                className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${getConnectionButtonClasses(isAranConnected, 'outline')}`}
              >
                {isSyncingAran ? (
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {isSyncingAran ? 'Actualizando...' : 'Actualizar Sheet'}
                </span>
              </button>

              <GoogleSheetShortcutButton
                label="Abrir Sheet"
                sheetUrl={specsSheetUrl}
                defaultSheetUrl={DEFAULT_SPECS_SHEET_URL}
                size="sm"
              />
            </div>

            {!isAranConnected && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-[11px] text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {aranLastMessage ||
                      'Falta configurar la URL del script "ESPECIFICACIONES" en Integración.'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onGoToIntegration}
                  className="rounded border border-red-400 bg-white px-2 py-0.5 font-semibold text-red-800 hover:bg-red-100 dark:border-red-700 dark:bg-red-900/50 dark:text-red-100 dark:hover:bg-red-900 cursor-pointer"
                >
                  Ir a Integración
                </button>
              </div>
            )}

            {/* Términos y Condiciones (múltiples bloques, plegable) */}
            <div
              data-undo-target="section-terminos"
              className={`scroll-mt-36 ${undoFlashClass('section-terminos')}`}
            >
              <button
                type="button"
                onClick={() => toggleCollapsibleSection('section-terminos')}
                aria-expanded={openSections['section-terminos']}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2.5 text-left transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Términos y Condiciones
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {terminosBlocks.length} bloque(s)
                  </span>
                  {openSections['section-terminos'] ? (
                    <ChevronUp className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  )}
                </span>
              </button>

              {openSections['section-terminos'] && (
                <div className="mt-3">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Agrega, reordena o carga bloques de términos desde el Sheet dentro de cada bloque.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      {renderClearSectionButton(
                        'terminos',
                        'Términos y Condiciones',
                        'Se eliminarán todos los bloques de Términos y Condiciones de esta proforma.'
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          const restored = DEFAULT_TERMINO_BLOCKS.map((b) => ({
                            ...b,
                          }));
                          onChange((prev) => ({
                            ...prev,
                            terminosBlocks: restored,
                            terminosCondiciones: DEFAULT_TERMINOS_CONDICIONES,
                          }));
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Restaurar</span>
                      </button>
                      <button
                        type="button"
                        onClick={addTerminoBlock}
                        className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Agregar bloque</span>
                      </button>
                    </div>
                  </div>

                  {terminosBlocks.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-amber-300/80 bg-amber-50/30 px-4 py-6 text-center dark:border-amber-900/50 dark:bg-amber-950/15">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        No hay bloques de Términos y Condiciones en esta proforma.
                      </p>
                      <button
                        type="button"
                        onClick={addTerminoBlock}
                        className="mt-3 inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Agregar bloque en blanco</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {terminosBlocks.map((block, index) => {
                        const titleQ = normalizeProductSearchText(block.titulo);
                        const matchingTerminos = titleQ
                          ? terminosTemplates.filter((tpl) =>
                              normalizeProductSearchText(
                                `${tpl.titulo} ${tpl.tipoCotizacion ?? ''}`
                              ).includes(titleQ)
                            )
                          : terminosTemplates;
                        const isTitleOpen = openTerminoTitleId === block.id;
                        return (
                        <div
                          key={block.id}
                          data-undo-target={`termino.${block.id}`}
                          className={`rounded-lg border border-amber-200/85 border-l-4 border-l-amber-600/85 bg-amber-50/30 p-4 scroll-mt-36 dark:border-amber-900/50 dark:border-l-amber-500 dark:bg-amber-950/15 ${undoFlashClass(`termino.${block.id}`)}`}
                        >
                          <div className="mb-2.5 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded bg-amber-100/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                              Términos y Condiciones · Bloque {index + 1}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moveTerminoBlock(block.id, 'up')}
                                title="Subir bloque"
                                aria-label="Subir bloque de términos"
                                className="rounded p-1.5 text-zinc-500 hover:bg-amber-100/70 hover:text-zinc-900 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-amber-900/40 dark:hover:text-zinc-100 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={index === terminosBlocks.length - 1}
                                onClick={() => moveTerminoBlock(block.id, 'down')}
                                title="Bajar bloque"
                                aria-label="Bajar bloque de términos"
                                className="rounded p-1.5 text-zinc-500 hover:bg-amber-100/70 hover:text-zinc-900 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-amber-900/40 dark:hover:text-zinc-100 cursor-pointer disabled:cursor-not-allowed"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeTerminoBlock(block.id)}
                                title="Eliminar bloque"
                                aria-label="Eliminar bloque de términos"
                                className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-700 dark:text-zinc-500 dark:hover:bg-red-950/60 dark:hover:text-red-300 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>

                          <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="relative">
                              <label className={labelClass}>
                                Título del bloque (escribir o elegir plantilla)
                              </label>
                              <div className="relative">
                                <input
                                  type="text"
                                  autoComplete="off"
                                  placeholder="Ej. Condiciones Generales"
                                  value={block.titulo}
                                  onFocus={() => {
                                    if (terminoTitleBlurRef.current !== null) {
                                      window.clearTimeout(terminoTitleBlurRef.current);
                                      terminoTitleBlurRef.current = null;
                                    }
                                    setOpenTerminoTitleId(block.id);
                                  }}
                                  onBlur={() => {
                                    terminoTitleBlurRef.current = window.setTimeout(() => {
                                      setOpenTerminoTitleId((curr) =>
                                        curr === block.id ? null : curr
                                      );
                                    }, 160);
                                  }}
                                  onChange={(e) => {
                                    updateTerminoBlock(
                                      block.id,
                                      'titulo',
                                      e.target.value
                                    );
                                    setOpenTerminoTitleId(block.id);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                      setOpenTerminoTitleId(null);
                                    }
                                  }}
                                  className={`${inputClass} pr-8 font-semibold`}
                                />
                                <button
                                  type="button"
                                  tabIndex={-1}
                                  aria-label="Mostrar plantillas de términos y condiciones"
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                    setOpenTerminoTitleId((curr) =>
                                      curr === block.id ? null : block.id
                                    );
                                  }}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200 cursor-pointer"
                                >
                                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                {isTitleOpen && (
                                  <div className="absolute left-0 right-0 z-[85] mt-1 max-h-56 overflow-y-auto rounded-md border border-amber-200 bg-white py-1 shadow-xl dark:border-amber-900/60 dark:bg-zinc-900">
                                    {terminosTemplates.length === 0 ? (
                                      <div className="px-3 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                        {isSyncingAran
                                          ? 'Cargando opciones desde TERMINOS_Y_CONDICIONES...'
                                          : 'Sin plantillas cargadas. Puedes escribir un título libre.'}
                                      </div>
                                    ) : matchingTerminos.length === 0 ? (
                                      <div className="px-3 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                        Sin coincidencias. Puedes conservar el texto escrito o borrar para ver todas.
                                      </div>
                                    ) : (
                                      matchingTerminos.map((tpl) => (
                                        <button
                                          key={tpl.id}
                                          type="button"
                                          onMouseDown={(e) => {
                                            e.preventDefault();
                                            applyTerminoTemplateToBlock(block.id, tpl.id);
                                          }}
                                          className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-zinc-700 hover:bg-amber-50 dark:text-zinc-200 dark:hover:bg-amber-950/50 cursor-pointer"
                                        >
                                          <div className="min-w-0 flex-1">
                                            <p className="truncate font-medium">
                                              {tpl.titulo}
                                            </p>
                                            {tpl.tipoCotizacion && (
                                              <p className="truncate text-[10.5px] text-amber-800/80 dark:text-amber-300/80">
                                                {tpl.tipoCotizacion}
                                              </p>
                                            )}
                                          </div>
                                        </button>
                                      ))
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div>
                              <label className={labelClass}>
                                Subtítulo (opcional)
                              </label>
                              <input
                                type="text"
                                placeholder="Ej. Plazos y alcances"
                                value={block.subtitulo}
                                onChange={(e) =>
                                  updateTerminoBlock(
                                    block.id,
                                    'subtitulo',
                                    e.target.value
                                  )
                                }
                                className={inputClass}
                              />
                            </div>
                          </div>

                          <div>
                            <label className={labelClass}>
                              Contenido de términos y condiciones
                            </label>
                            <textarea
                              rows={6}
                              placeholder="Escribe aquí las cláusulas o elige una plantilla desde el campo Título..."
                              value={block.contenido}
                              onChange={(e) =>
                                updateTerminoBlock(
                                  block.id,
                                  'contenido',
                                  e.target.value
                                )
                              }
                              className={`${inputClass} resize-y text-xs leading-relaxed`}
                            />
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Especificaciones Técnicas Generales y Acabados (plegable, desplegada por defecto) */}
            <div
              data-undo-target="section-specs"
              className={`border-t border-[#E5E4DF] pt-4 scroll-mt-36 dark:border-zinc-800 ${undoFlashClass('section-specs')}`}
            >
              <button
                type="button"
                onClick={() => toggleCollapsibleSection('section-specs')}
                aria-expanded={openSections['section-specs']}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2.5 text-left transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  ESPECIFICACIONES TECNICAS GENERALES Y ACABADOS DE PRODUCTOS
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {data.specBlocks.length} bloque(s)
                  </span>
                  {openSections['section-specs'] ? (
                    <ChevronUp className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  )}
                </span>
              </button>

              {openSections['section-specs'] && (
              <div className="mt-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Bloques diferenciados (Mobiliario General, Línea tipo Aran,
                  Secciones Técnicas).
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {renderClearSectionButton(
                    'specs',
                    'ESPECIFICACIONES TECNICAS GENERALES Y ACABADOS DE PRODUCTOS',
                    'Se eliminarán todos los bloques de especificaciones técnicas de esta proforma.'
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onChange((prev) => ({
                        ...prev,
                        specBlocks: DEFAULT_SPEC_BLOCKS.map((b) => ({ ...b })),
                      }));
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Restaurar</span>
                  </button>
                  <button
                    type="button"
                    onClick={addSpecBlock}
                    className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Agregar bloque</span>
                  </button>
                </div>
              </div>

              {data.specBlocks.length === 0 ? (
                <div className="rounded-lg border border-dashed border-sky-300/80 bg-sky-50/30 px-4 py-6 text-center dark:border-sky-900/50 dark:bg-sky-950/15">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    No hay bloques de especificaciones técnicas en esta proforma.
                  </p>
                  <button
                    type="button"
                    onClick={addSpecBlock}
                    className="mt-3 inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Agregar bloque en blanco</span>
                  </button>
                </div>
              ) : (
              <div className="space-y-4">
                {data.specBlocks.map((block, index) => {
                  const titleQ = normalizeProductSearchText(block.titulo);
                  const matchingSpecs = titleQ
                    ? aranTemplates.filter((tpl) =>
                        normalizeProductSearchText(
                          `${tpl.titulo} ${tpl.subtitulo ?? ''}`
                        ).includes(titleQ)
                      )
                    : aranTemplates;
                  const isTitleOpen = openSpecTitleId === block.id;
                  return (
                  <div
                    key={block.id}
                    data-undo-target={`spec.${block.id}`}
                    className={`rounded-lg border border-sky-200/85 border-l-4 border-l-sky-700/85 bg-sky-50/30 p-4 scroll-mt-36 dark:border-sky-900/50 dark:border-l-sky-400 dark:bg-sky-950/15 ${undoFlashClass(`spec.${block.id}`)}`}
                  >
                    <div className="mb-2.5 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded bg-sky-100/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-900 dark:bg-sky-900/50 dark:text-sky-200">
                        Especificaciones Técnicas · Bloque {index + 1}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => moveSpecBlock(block.id, 'up')}
                          title="Subir bloque"
                          aria-label="Subir bloque técnico"
                          className="rounded p-1.5 text-zinc-500 hover:bg-sky-100/70 hover:text-zinc-900 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-sky-900/40 dark:hover:text-zinc-100 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === data.specBlocks.length - 1}
                          onClick={() => moveSpecBlock(block.id, 'down')}
                          title="Bajar bloque"
                          aria-label="Bajar bloque técnico"
                          className="rounded p-1.5 text-zinc-500 hover:bg-sky-100/70 hover:text-zinc-900 disabled:opacity-30 dark:text-zinc-400 dark:hover:bg-sky-900/40 dark:hover:text-zinc-100 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSpecBlock(block.id)}
                          title="Eliminar bloque"
                          aria-label="Eliminar bloque técnico"
                          className="rounded p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-700 dark:text-zinc-500 dark:hover:bg-red-950/60 dark:hover:text-red-300 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="relative">
                        <label className={labelClass}>
                          Título del bloque (escribir o elegir plantilla)
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            autoComplete="off"
                            placeholder="Ej. Mobiliario General — Acabados"
                            value={block.titulo}
                            onFocus={() => {
                              if (specTitleBlurRef.current !== null) {
                                window.clearTimeout(specTitleBlurRef.current);
                                specTitleBlurRef.current = null;
                              }
                              setOpenSpecTitleId(block.id);
                            }}
                            onBlur={() => {
                              specTitleBlurRef.current = window.setTimeout(() => {
                                setOpenSpecTitleId((curr) =>
                                  curr === block.id ? null : curr
                                );
                              }, 160);
                            }}
                            onChange={(e) => {
                              updateSpecBlock(block.id, 'titulo', e.target.value);
                              setOpenSpecTitleId(block.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setOpenSpecTitleId(null);
                              }
                            }}
                            className={`${inputClass} pr-8 font-semibold`}
                          />
                          <button
                            type="button"
                            tabIndex={-1}
                            aria-label="Mostrar plantillas de especificaciones técnicas"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setOpenSpecTitleId((curr) =>
                                curr === block.id ? null : block.id
                              );
                            }}
                            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200 cursor-pointer"
                          >
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          {isTitleOpen && (
                            <div className="absolute left-0 right-0 z-[85] mt-1 max-h-56 overflow-y-auto rounded-md border border-sky-200 bg-white py-1 shadow-xl dark:border-sky-900/60 dark:bg-zinc-900">
                              {aranTemplates.length === 0 ? (
                                <div className="px-3 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                  {isSyncingAran
                                    ? 'Cargando opciones desde ESPECIFICACIONES...'
                                    : 'Sin plantillas cargadas. Puedes escribir un título libre.'}
                                </div>
                              ) : matchingSpecs.length === 0 ? (
                                <div className="px-3 py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                  Sin coincidencias. Puedes conservar el texto escrito o borrar para ver todas.
                                </div>
                              ) : (
                                matchingSpecs.map((tpl) => (
                                  <button
                                    key={tpl.id}
                                    type="button"
                                    onMouseDown={(e) => {
                                      e.preventDefault();
                                      applyAranTemplateToBlock(block.id, tpl.id);
                                    }}
                                    className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs text-zinc-700 hover:bg-sky-50 dark:text-zinc-200 dark:hover:bg-sky-950/50 cursor-pointer"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate font-medium">
                                        {tpl.titulo}
                                      </p>
                                      {tpl.subtitulo && (
                                        <p className="truncate text-[10.5px] text-sky-800/80 dark:text-sky-300/80">
                                          {tpl.subtitulo}
                                        </p>
                                      )}
                                    </div>
                                  </button>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      <div>
                        <label className={labelClass}>Subtítulo</label>
                        <input
                          type="text"
                          placeholder="Ej. Estructuras, tableros y herrajes"
                          value={block.subtitulo}
                          onChange={(e) =>
                            updateSpecBlock(
                              block.id,
                              'subtitulo',
                              e.target.value
                            )
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={labelClass}>
                        Detalle de especificación técnica
                      </label>
                      <textarea
                        rows={5}
                        placeholder="Escribe aquí las especificaciones o elige una plantilla desde el campo Título..."
                        value={block.contenido}
                        onChange={(e) =>
                          updateSpecBlock(block.id, 'contenido', e.target.value)
                        }
                        className={`${inputClass} resize-y text-xs leading-relaxed`}
                      />
                    </div>
                  </div>
                  );
                })}
              </div>
              )}
              </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================
            TAB 5: CUENTA BANCARIA, DESGLOSE DE PAGOS Y FIRMAS
            ================================================================ */}
        {activeTab === 'banco' && (
          <div className="space-y-4">
            {/* Cuenta Bancaria (plegable) */}
            <div
              data-undo-target="section-banco"
              className={`scroll-mt-36 ${undoFlashClass('section-banco')}`}
            >
              <button
                type="button"
                onClick={() => toggleCollapsibleSection('section-banco')}
                aria-expanded={openSections['section-banco']}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2.5 text-left transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Cuenta Bancaria
                  {data.bankAccount.entidadBancaria.trim()
                    ? ` (${data.bankAccount.entidadBancaria.trim()})`
                    : ''}
                </span>
                {openSections['section-banco'] ? (
                  <ChevronUp className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                )}
              </button>

              {openSections['section-banco'] && (
              <div className="mt-3 space-y-3 rounded-lg border border-[#E5E4DF] p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div className="flex flex-wrap items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onChange((prev) => ({
                      ...prev,
                      bankAccount: { ...DEFAULT_BANK_ACCOUNT },
                    }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>Restaurar</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSaveBankDefaults(data.bankAccount);
                    flashBanner(
                      'Cuenta bancaria guardada como predeterminada.'
                    );
                  }}
                  className="rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  Guardar como predeterminada
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div
                  data-undo-target="bank.entidadBancaria"
                  className={`scroll-mt-36 ${undoFlashClass('bank.entidadBancaria')}`}
                >
                  <label className={labelClass}>Entidad Bancaria</label>
                  <input
                    type="text"
                    value={data.bankAccount.entidadBancaria}
                    onChange={(e) =>
                      updateBank('entidadBancaria', e.target.value)
                    }
                    className={inputClass}
                  />
                </div>
                <div
                  data-undo-target="bank.nombre"
                  className={`scroll-mt-36 ${undoFlashClass('bank.nombre')}`}
                >
                  <label className={labelClass}>Nombre</label>
                  <input
                    type="text"
                    value={data.bankAccount.nombre}
                    onChange={(e) => updateBank('nombre', e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div
                  data-undo-target="bank.cedulaJuridica"
                  className={`scroll-mt-36 ${undoFlashClass('bank.cedulaJuridica')}`}
                >
                  <label className={labelClass}>Cédula Jurídica</label>
                  <input
                    type="text"
                    value={data.bankAccount.cedulaJuridica}
                    onChange={(e) =>
                      updateBank('cedulaJuridica', e.target.value)
                    }
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div
                  data-undo-target="bank.moneda"
                  className={`scroll-mt-36 ${undoFlashClass('bank.moneda')}`}
                >
                  <label className={labelClass}>Moneda</label>
                  <input
                    type="text"
                    value={data.bankAccount.moneda}
                    onChange={(e) => updateBank('moneda', e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div
                  data-undo-target="bank.cuenta"
                  className={`scroll-mt-36 ${undoFlashClass('bank.cuenta')}`}
                >
                  <label className={labelClass}>Cuenta</label>
                  <input
                    type="text"
                    value={data.bankAccount.cuenta}
                    onChange={(e) => updateBank('cuenta', e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div
                  data-undo-target="bank.cuentaIban"
                  className={`scroll-mt-36 ${undoFlashClass('bank.cuentaIban')}`}
                >
                  <label className={labelClass}>Cuenta IBAN</label>
                  <input
                    type="text"
                    value={data.bankAccount.cuentaIban}
                    onChange={(e) => updateBank('cuentaIban', e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
              </div>
              )}
            </div>

            {/* Desglose de Pagos (plegable, desplegada por defecto) */}
            <div
              data-undo-target="section-pagos"
              className={`border-t border-[#E5E4DF] pt-4 scroll-mt-36 dark:border-zinc-800 ${undoFlashClass('section-pagos')}`}
            >
              <button
                type="button"
                onClick={() => toggleCollapsibleSection('section-pagos')}
                aria-expanded={openSections['section-pagos']}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2.5 text-left transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Desglose de Pagos
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {totals.totalPorcentajePagos}%
                  </span>
                  {openSections['section-pagos'] ? (
                    <ChevronUp className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                  )}
                </span>
              </button>

              {openSections['section-pagos'] && (
              <div className="mt-3">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Las filas en 0% se omiten automáticamente en la vista final
                  y PDF.
                </p>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      onChange((prev) => ({
                        ...prev,
                        paymentSchedule: DEFAULT_PAYMENT_SCHEDULE.map((p) => ({
                          ...p,
                        })),
                      }))
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>60 / 30 / 10</span>
                  </button>
                  <button
                    type="button"
                    onClick={addPaymentRow}
                    className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Agregar fila</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {totals.paymentRows.map((row) => (
                  <div
                    key={row.id}
                    data-undo-target={`payment.${row.id}`}
                    className={`grid grid-cols-1 items-center gap-2 rounded-md border border-[#E5E4DF] p-2.5 scroll-mt-36 sm:grid-cols-[1fr_92px_125px_32px] dark:border-zinc-800 dark:bg-zinc-800/30 ${undoFlashClass(`payment.${row.id}`)}`}
                  >
                    <input
                      type="text"
                      value={row.concepto}
                      onChange={(e) =>
                        updatePaymentRow(row.id, 'concepto', e.target.value)
                      }
                      aria-label="Concepto de pago"
                      className={inputClass}
                    />
                    <div className="relative">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={row.porcentaje}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          updatePaymentRow(
                            row.id,
                            'porcentaje',
                            Number.isNaN(val) ? 0 : Math.max(0, val)
                          );
                        }}
                        aria-label="Porcentaje"
                        className={`${inputClass} pr-7 text-right font-mono tabular-nums`}
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-zinc-400 dark:text-zinc-500">
                        %
                      </span>
                    </div>
                    <div className="rounded-md bg-[#FAF9F6] px-3 py-2 text-right font-mono text-xs font-semibold text-zinc-800 tabular-nums dark:bg-zinc-800 dark:text-zinc-200">
                      {formatMoney(row.monto, data.clientProject.moneda)}
                    </div>
                    <button
                      type="button"
                      onClick={() => removePaymentRow(row.id)}
                      aria-label="Eliminar fila de pago"
                      className="flex h-8 w-8 items-center justify-center rounded text-zinc-400 hover:bg-red-50 hover:text-red-700 dark:text-zinc-500 dark:hover:bg-red-950/60 dark:hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Validación de porcentaje total */}
              <div
                className={`mt-3 flex items-center justify-between rounded-md border px-3.5 py-2 text-xs ${
                  Math.abs(totals.totalPorcentajePagos - 100) < 0.01
                    ? 'border-[#E5E4DF] bg-[#FAF9F6] text-zinc-700 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-300'
                    : 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  {Math.abs(totals.totalPorcentajePagos - 100) < 0.01 ? (
                    <CheckCircle2
                      className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <AlertCircle
                      className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    {Math.abs(totals.totalPorcentajePagos - 100) < 0.01
                      ? 'El desglose de pagos suma exactamente 100%.'
                      : `Atención: la suma actual es ${totals.totalPorcentajePagos}% (se recomienda 100%).`}
                  </span>
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatMoney(
                    totals.paymentRows.reduce((acc, r) => acc + r.monto, 0),
                    data.clientProject.moneda
                  )}
                </span>
              </div>
              </div>
              )}
            </div>

            {/* Notas Finales y Firmas (plegable) */}
            <div
              data-undo-target="section-firmas"
              className={`border-t border-[#E5E4DF] pt-4 scroll-mt-36 dark:border-zinc-800 ${undoFlashClass('section-firmas')}`}
            >
              <button
                type="button"
                onClick={() => toggleCollapsibleSection('section-firmas')}
                aria-expanded={openSections['section-firmas']}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2.5 text-left transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-800/60 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Notas Finales y Bloque de Firmas
                </span>
                {openSections['section-firmas'] ? (
                  <ChevronUp className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
                )}
              </button>

              {openSections['section-firmas'] && (
              <div className="mt-3 space-y-4 rounded-lg border border-[#E5E4DF] p-4 dark:border-zinc-800 dark:bg-zinc-900/40">
              <div
                data-undo-target="sig.notasFinales"
                className={`scroll-mt-36 ${undoFlashClass('sig.notasFinales')}`}
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="proforma-notas-finales" className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                    Párrafo de formalización (Cierre / Pagos)
                  </label>
                  {data.notasFinales !== DEFAULT_NOTAS_FINALES && (
                    <button
                      type="button"
                      onClick={() =>
                        onChange((prev) => ({
                          ...prev,
                          notasFinales: DEFAULT_NOTAS_FINALES,
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#8C5A32] hover:bg-[#FAF6F1] dark:text-[#D59B69] dark:hover:bg-zinc-800 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Restaurar predeterminado</span>
                    </button>
                  )}
                </div>
                <textarea
                  id="proforma-notas-finales"
                  rows={3}
                  value={data.notasFinales}
                  placeholder={DEFAULT_NOTAS_FINALES}
                  onChange={(e) =>
                    onChange((prev) => ({
                      ...prev,
                      notasFinales: e.target.value,
                    }))
                  }
                  className={`${inputClass} resize-y text-xs leading-relaxed`}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div
                  data-undo-target="sig.representante"
                  className={`scroll-mt-36 ${undoFlashClass('sig.representante')}`}
                >
                  <label className={labelClass}>Etiqueta Firma Empresa</label>
                  <input
                    type="text"
                    value={data.signatures.representanteTitulo}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        signatures: {
                          ...prev.signatures,
                          representanteTitulo: e.target.value,
                        },
                      }))
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    Nombre / Cargo Representante
                  </label>
                  <input
                    type="text"
                    value={data.signatures.representanteNombre}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        signatures: {
                          ...prev.signatures,
                          representanteNombre: e.target.value,
                        },
                      }))
                    }
                    className={inputClass}
                  />
                </div>
                <div
                  data-undo-target="sig.cliente"
                  className={`scroll-mt-36 ${undoFlashClass('sig.cliente')}`}
                >
                  <label className={labelClass}>Etiqueta Firma Cliente</label>
                  <input
                    type="text"
                    value={data.signatures.clienteTitulo}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        signatures: {
                          ...prev.signatures,
                          clienteTitulo: e.target.value,
                        },
                      }))
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>
                    Nombre Firmante Cliente (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder={
                      data.clientProject.cliente.trim()
                        ? `Automático: ${data.clientProject.cliente.trim()}`
                        : 'Si se deja vacío, usa el campo Cliente'
                    }
                    value={data.signatures.clienteNombre}
                    onChange={(e) =>
                      onChange((prev) => ({
                        ...prev,
                        signatures: {
                          ...prev.signatures,
                          clienteNombre: e.target.value,
                        },
                      }))
                    }
                    className={inputClass}
                  />
                </div>
              </div>
              </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Navegación por pasos 1 a 5 */}
      <div className="flex items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50/70 px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900/70">
        {(() => {
          const stepIndex = tabs.findIndex((t) => t.id === activeTab);
          const prevTab = stepIndex > 0 ? tabs[stepIndex - 1] : null;
          const nextTab =
            stepIndex >= 0 && stepIndex < tabs.length - 1
              ? tabs[stepIndex + 1]
              : null;
          return (
            <>
              <button
                type="button"
                disabled={!prevTab}
                onClick={() => prevTab && handleSelectEditorTab(prevTab.id)}
                className="rounded-md border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Anterior
              </button>
              <span className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                Paso {stepIndex + 1} de {tabs.length}
              </span>
              <button
                type="button"
                disabled={!nextTab}
                onClick={() => nextTab && handleSelectEditorTab(nextTab.id)}
                className="rounded-md bg-[#3F4D36] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#313c2a] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer dark:bg-[#9AB089] dark:text-zinc-950"
              >
                Siguiente
              </button>
            </>
          );
        })()}
      </div>

      {/* Modal de confirmación para Limpiar sección */}
      {pendingClearSection && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-section-modal-title"
          className="no-print fixed inset-0 z-[150] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-[1px] dark:bg-black/70"
          onClick={() => setPendingClearSection(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-[#E5E4DF] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300">
                <Eraser className="h-4 w-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="clear-section-modal-title"
                  className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  ¿Limpiar {pendingClearSection.title}?
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {pendingClearSection.description}
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingClearSection(null)}
                className="rounded-md border border-[#DCDAD3] bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={executeConfirmClearSection}
                className="rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 dark:bg-red-700 dark:hover:bg-red-600 cursor-pointer"
              >
                Sí, limpiar sección
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
