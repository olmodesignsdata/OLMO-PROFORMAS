import {
  AlertTriangle,
  CloudUpload,
  FileJson,
  FilePlus2,
  GripVertical,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useProformaUndoRedo } from './hooks/useProformaUndoRedo';
import { AuthView } from './components/AuthView';
import {
  ClientDraftPayload,
  ClientsImportSummary,
  ClientsView,
  DatabaseSectionTab,
  SaveSpecTemplateOptions,
  SaveTerminoTemplateOptions,
} from './components/ClientsView';
import { BlockingLoadingOverlay } from './components/BlockingLoadingOverlay';
import { CaudalSidebar } from './components/CaudalSidebar';
import { CostoWallVisualizer } from './components/CostoWallVisualizer';
import { EditorPanel } from './components/EditorPanel';
import { HistoryView, mergeProformaHistoryRecords } from './components/HistoryView';
import { ImportFromSheetModal } from './components/ImportFromSheetModal';
import { IntegrationView } from './components/IntegrationView';
import { PdfExportDriveModal } from './components/PdfExportDriveModal';
import {
  getProformaFollowUpData,
  getSeguimientoRecordKey,
  shouldTriggerFollowUpBell,
} from './components/SeguimientoTable';
import { PdfIcon } from './components/PdfIcon';
import {
  clampPreviewZoom,
  COMPARE_PREVIEW_ZOOM_STEP,
  CtrlWheelZoomBox,
  DEFAULT_COMPARE_PREVIEW_ZOOM,
  PreviewZoomControls,
} from './components/PreviewZoomControls';
import { ProformaHistoryPreviewView } from './components/ProformaHistoryPreviewView';
import { ProformaPreview } from './components/ProformaPreview';
import { ProjectsSubView } from './components/ProjectsControlWorkspace';
import { SettingsView } from './components/SettingsView';
import { TeamAdminModal } from './components/TeamAdminModal';
import { ActiveToolModule, ToolsHubView } from './components/ToolsHubView';
import { NavReturnOrigin, SecondaryNavItem, TopBar } from './components/TopBar';
import {
  loadVisualizerModulesSnapshot,
  VISUALIZER_MODULES_STORAGE_KEY,
  VisualizerModuleSnapshotItem,
} from './utils/modulacionCatalogClassifier';
import {
  createEmptyProductLine,
  createInitialProforma,
  DEFAULT_NOTAS_FINALES,
  normalizeCompanyDefaults,
  PresetFooterLogo,
  resolveTerminosBlocks,
} from './data/defaults';
import {
  AppNotification,
  AppSection,
  AranSpecTemplate,
  AutoRefreshMinutes,
  BankAccountInfo,
  ClientsImportConfig,
  ClientsImportStrategy,
  CloudSyncConfig,
  CompanyInfo,
  CostoModulacionSendProformaItem,
  DocumentTranslationOptions,
  DriveFolderNode,
  DrivePdfRef,
  EditorTab,
  FooterLogoSizePreset,
  GoogleSheetsConfig,
  LogoAsset,
  NotificationStateRecord,
  ProductLineItem,
  ProductMergeableColumn,
  ProductTemplate,
  ProformaData,
  ProformaFollowUpData,
  ProformaType,
  ProjectRecord,
  SavedClient,
  SavedProformaRecord,
  SheetShortcutUrls,
  TableColumnWidths,
  BitacoraAuditEntry,
  AuthUserSession,
  TeamMember,
  TerminoTemplate,
  ThemeMode,
  ToolsNavigationTarget,
  VisualReferenceItem,
  VisualReferenceSize,
  WorkspaceLayoutMode,
} from './types/proforma';
import {
  logSecurityBitacora,
  setInMemoryAuthSession,
} from './utils/securityApi';
import {
  appendBitacoraEntry,
  applyProformaTraceability,
  loadActiveTeamActorName,
  loadBitacoraEntries,
  loadTeamMembers,
  saveActiveTeamActorName,
  saveTeamMembers,
} from './utils/teamAccess';
import {
  deleteClientFromGoogleSheet,
  deleteProformaFromSheet,
  detectProformaLinesIntegrity,
  DRIVE_OPERATIONAL_PDF_FOLDER_ID,
  DRIVE_PROFORMAS_PDF_FOLDER_ID,
  DriveCatalogTipo,
  DrivePdfCatalogResult,
  fetchClientsFromAppsScript,
  fetchDrivePdfsFromAppsScript,
  fetchDriveSubfolderFromAppsScript,
  fetchEspecificacionesYTerminosFromAppsScript,
  fetchRemoteProformasFromAppsScript,
  flattenDriveTreeFiles,
  hasPendingPostSync,
  mergeDriveSubtreeNode,
  mergeUniqueDrivePdfs,
  parseProformaFromJsonInput,
  sanitizeProformaForSheetDatosJson,
  saveSpecTemplateToGoogleSheet,
  saveTerminoTemplateToGoogleSheet,
  sendClientToGoogleSheet,
  sendProformaToWebhook,
  uploadPdfToDriveViaAppsScript,
  validateProformaLinesJson,
} from './utils/cloudSync';
import {
  generateProformaPDF,
  savePdfBlobLocally,
} from './utils/exporters';
import {
  computeProductCellMergeMap,
  computeProformaTotals,
  formatDateSpanish,
  formatMoney,
  formatProformaNumberLabel,
  isProformaDraft,
  isVisualReferenceActive,
  normalizeMergedWithPrev,
  sanitizeMergedItemsOrder,
} from './utils/formatters';
import {
  ClientImportRow,
  DEFAULT_CLIENTS_SHEET_NAME,
  fetchAndParseGoogleSheetClients,
  SpreadsheetSheetNotFoundError,
} from './utils/googleSheets';
import {
  processLogoFile,
  processLogoUrl,
  rasterizeLogoForPdf,
} from './utils/logoUtils';
import {
  clearAuthSession,
  clearDraftProforma,
  clearRemoteHistoryCache,
  computeNextConsecutivoFromRecords,
  deleteProformaFromHistory,
  loadActiveProformaConfirmed,
  loadAranTemplatesCache,
  loadAutoRefreshMinutes,
  loadClientsImportConfig,
  loadCloudConfig,
  loadDocumentLanguagePrefs,
  loadDraftProforma,
  loadDraftSavedAt,
  loadFooterLogos,
  loadGoogleSheetsConfig,
  loadIntegrationTabEnabled,
  loadMainLogo,
  loadNotificationsEnabled,
  loadNotificationState,
  loadProductTemplates,
  loadRemoteHistoryCache,
  loadSavedBankDefaults,
  loadSavedClients,
  loadSavedCompanyDefaults,
  loadSavedProformas,
  loadSavedProjects,
  loadSavedProjectsCache,
  loadSheetShortcutUrls,
  replaceSavedProjectsCache,
  loadTerminosTemplatesCache,
  loadThemeMode,
  loadUiFontScale,
  loadUiThemePreset,
  normalizeProjectDirectoryList,
  registerSavedProject,
  saveActiveProformaConfirmed,
  saveAranTemplatesCache,
  saveAutoRefreshMinutes,
  saveBankDefaults,
  saveClientsImportConfig,
  saveCloudConfig,
  saveCompanyDefaults,
  saveDocumentLanguagePrefs,
  saveDraftProforma,
  saveGoogleSheetsConfig,
  saveIntegrationTabEnabled,
  saveLocalHistoryList,
  saveMainLogo,
  saveNotificationsEnabled,
  saveNotificationState,
  saveProductTemplates,
  saveProformaToHistory,
  saveRemoteHistoryCache,
  saveSavedClients,
  saveSheetShortcutUrls,
  saveTerminosTemplatesCache,
  saveThemeMode,
  saveUiFontScale,
  saveUiThemePreset,
  setNextConsecutivo,
  UiFontScale,
  UiThemePreset,
} from './utils/storage';

function isUntouchedLegacySampleDraft(draft: ProformaData): boolean {
  if (draft.items.length !== 4) return false;
  return (
    draft.items[0]?.id === 'item-1' &&
    draft.items[0]?.producto === 'COCINA N1' &&
    draft.items[0]?.valor === 14850 &&
    draft.items[1]?.id === 'item-2' &&
    draft.items[2]?.id === 'item-3' &&
    draft.items[3]?.id === 'item-4'
  );
}

function normalizeProformaClientContact(data: ProformaData): ProformaData {
  const cp = data.clientProject ?? ({} as ProformaData['clientProject']);
  const normalizedCompany = normalizeCompanyDefaults(data.company);
  const hasCompanyChanges =
    !data.company ||
    normalizedCompany.nombreComercial !== data.company.nombreComercial ||
    normalizedCompany.razonSocial !== data.company.razonSocial ||
    normalizedCompany.cedulaJuridica !== data.company.cedulaJuridica ||
    normalizedCompany.telefono !== data.company.telefono ||
    normalizedCompany.correo !== data.company.correo ||
    normalizedCompany.sitioWeb !== data.company.sitioWeb ||
    normalizedCompany.direccion !== data.company.direccion;

  const hasLegacyClientSigner =
    data.signatures?.clienteNombre === 'Nombre y Cédula / Aprobación';
  const needsTypeOrRefs =
    !data.proformaType ||
    !Array.isArray(data.visualReferences) ||
    !Array.isArray(data.additionalLogos);

  const hasMissingNotasFinales = typeof data.notasFinales !== 'string';
  const hasMissingTerminosBlocks = !Array.isArray(data.terminosBlocks);

  if (
    typeof cp.telefono === 'string' &&
    typeof cp.correo === 'string' &&
    typeof cp.cliente === 'string' &&
    typeof cp.proyecto === 'string' &&
    !hasCompanyChanges &&
    !hasLegacyClientSigner &&
    !needsTypeOrRefs &&
    !hasMissingNotasFinales &&
    !hasMissingTerminosBlocks
  ) {
    return data;
  }

  let telefono = typeof cp.telefono === 'string' ? cp.telefono : '';
  let correo = typeof cp.correo === 'string' ? cp.correo : '';

  const legacy = (cp.telefonoCorreo ?? '').trim();
  if (legacy && !telefono && !correo) {
    const parts = legacy.split('/').map((part) => part.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const emailPart = parts.find((p) => p.includes('@')) ?? '';
      const phonePart = parts.find((p) => !p.includes('@')) ?? '';
      telefono = phonePart;
      correo = emailPart || (parts.length > 1 && !phonePart ? parts[1] : '');
    } else if (legacy.includes('@')) {
      correo = legacy;
    } else {
      telefono = legacy;
    }
  }

  return {
    ...data,
    company: normalizedCompany,
    proformaType: data.proformaType ?? 'mobiliario',
    additionalLogos: Array.isArray(data.additionalLogos)
      ? data.additionalLogos
      : [],
    visualReferences: Array.isArray(data.visualReferences)
      ? data.visualReferences
      : [],
    notasFinales: hasMissingNotasFinales
      ? DEFAULT_NOTAS_FINALES
      : data.notasFinales,
    terminosBlocks: resolveTerminosBlocks(data),
    clientProject: {
      cliente: typeof cp.cliente === 'string' ? cp.cliente : '',
      contacto: typeof cp.contacto === 'string' ? cp.contacto : '',
      ubicacion: typeof cp.ubicacion === 'string' ? cp.ubicacion : '',
      proyecto: typeof cp.proyecto === 'string' ? cp.proyecto : '',
      fecha: typeof cp.fecha === 'string' ? cp.fecha : '',
      validez: typeof cp.validez === 'string' && cp.validez ? cp.validez : '15 Días',
      moneda: typeof cp.moneda === 'string' && cp.moneda ? cp.moneda : 'USD ($)',
      telefono,
      correo,
    },
    signatures: hasLegacyClientSigner
      ? {
          ...data.signatures,
          clienteNombre: '',
        }
      : data.signatures,
  };
}

function serializeForDiff(data: ProformaData): string {
  return JSON.stringify({
    consecutivo: data.consecutivo,
    proformaType: data.proformaType ?? 'mobiliario',
    showProductImageColumn: data.showProductImageColumn,
    company: data.company,
    additionalLogos: data.additionalLogos ?? [],
    clientProject: data.clientProject,
    items: data.items,
    visualReferences: data.visualReferences ?? [],
    tableColumnWidthsByType: data.tableColumnWidthsByType ?? {},
    taxRate: data.taxRate,
    terminosCondiciones: data.terminosCondiciones,
    terminosBlocks: resolveTerminosBlocks(data),
    specBlocks: data.specBlocks,
    bankAccount: data.bankAccount,
    paymentSchedule: data.paymentSchedule,
    signatures: data.signatures,
    notasFinales: data.notasFinales,
    seguimiento: data.seguimiento ?? null,
  });
}

const SHEET_AUTO_BACKUP_INTERVAL_MS = 5 * 60 * 1000;
const LAST_SHEET_BASELINE_KEY = 'olmo_proforma_last_sheet_baseline_v1';

interface SheetSavedBaseline {
  id: string;
  consecutivo: number;
  serialized: string;
}

function loadLastSheetBaseline(): SheetSavedBaseline | null {
  try {
    const raw = localStorage.getItem(LAST_SHEET_BASELINE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SheetSavedBaseline>;
    if (
      typeof parsed.serialized === 'string' &&
      typeof parsed.id === 'string'
    ) {
      return {
        id: parsed.id,
        consecutivo: Number(parsed.consecutivo) || 0,
        serialized: parsed.serialized,
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function persistLastSheetBaseline(baseline: SheetSavedBaseline | null): void {
  try {
    if (!baseline) {
      localStorage.removeItem(LAST_SHEET_BASELINE_KEY);
    } else {
      localStorage.setItem(LAST_SHEET_BASELINE_KEY, JSON.stringify(baseline));
    }
  } catch {
    // ignore
  }
}

function hasProformaUserContent(current: ProformaData): boolean {
  const cp = current.clientProject;
  const hasClientContent = Boolean(
    (cp?.cliente ?? '').trim() ||
      (cp?.contacto ?? '').trim() ||
      (cp?.telefono ?? '').trim() ||
      (cp?.correo ?? '').trim() ||
      (cp?.ubicacion ?? '').trim() ||
      (cp?.proyecto ?? '').trim()
  );
  if (hasClientContent) return true;

  if ((current.signatures?.clienteNombre ?? '').trim()) return true;
  if (
    (current.notasFinales ?? '').trim() &&
    (current.notasFinales ?? '').trim() !== DEFAULT_NOTAS_FINALES.trim()
  ) {
    return true;
  }

  const hasVisualRefs = (current.visualReferences ?? []).some((ref) =>
    isVisualReferenceActive(ref)
  );
  if (hasVisualRefs) return true;

  if ((current.additionalLogos ?? []).some((logo) => Boolean(logo?.dataUrl))) {
    return true;
  }

  if (
    current.seguimiento &&
    (current.seguimiento.stage !== 'En proceso' ||
      (current.seguimiento.notes ?? []).length > 0 ||
      (current.seguimiento.reminders ?? []).length > 0 ||
      (current.seguimiento.actions ?? []).length > 0 ||
      (current.seguimiento.proformaPdfs ?? []).length > 0 ||
      (current.seguimiento.operationalSections ?? []).length > 0 ||
      Boolean(current.seguimiento.groupId))
  ) {
    return true;
  }

  const itemsList = Array.isArray(current.items) ? current.items : [];
  if (itemsList.length > 1) return true;
  const first = itemsList[0];
  if (
    first &&
    ((first.producto ?? '').trim() ||
      (first.descripcion ?? '').trim() ||
      (first.imagen ?? '').trim() ||
      first.valor > 0 ||
      (first.valorUnitario ?? 0) > 0 ||
      first.cantidad !== 1)
  ) {
    return true;
  }

  return false;
}

function hasUnsavedProformaChanges(
  current: ProformaData,
  history: SavedProformaRecord[]
): boolean {
  const savedMatch = history.find((rec) => rec.id === current.id);
  if (savedMatch) {
    return (
      serializeForDiff(current) !==
      serializeForDiff(normalizeProformaClientContact(savedMatch.data))
    );
  }

  return hasProformaUserContent(current);
}

function isTextEditingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const type = ((target as HTMLInputElement).type || 'text').toLowerCase();
    const nonTextTypes = new Set([
      'button',
      'checkbox',
      'radio',
      'submit',
      'reset',
      'file',
      'range',
      'color',
      'image',
      'hidden',
    ]);
    return !nonTextTypes.has(type);
  }
  return false;
}

function pickNewerSeguimiento(
  localFollowUp?: ProformaFollowUpData,
  remoteFollowUp?: ProformaFollowUpData
): ProformaFollowUpData | undefined {
  if (!localFollowUp && !remoteFollowUp) return undefined;
  if (!localFollowUp) return remoteFollowUp;
  if (!remoteFollowUp) return localFollowUp;
  const localTs = Date.parse(localFollowUp.updatedAt ?? '') || 0;
  const remoteTs = Date.parse(remoteFollowUp.updatedAt ?? '') || 0;
  return remoteTs > localTs ? remoteFollowUp : localFollowUp;
}

function applyServerDriveImageUrls(
  local: ProformaData,
  server?: ProformaData
): ProformaData {
  if (!server) return local;
  const isHttp = (val?: string) =>
    typeof val === 'string' &&
    (val.trim().startsWith('https://') || val.trim().startsWith('http://'));

  let changed = false;
  const nextItems = local.items.map((item, idx) => {
    const match =
      server.items.find((s) => s.id === item.id) ?? server.items[idx];
    if (!match) return item;
    const srvImg = match.imagen?.trim();
    const curImg = item.imagen?.trim() ?? '';
    const srvImgs = Array.isArray(match.imagenes) ? match.imagenes : null;
    let itemChanged = false;
    let nextImagen = item.imagen;
    if (
      srvImg &&
      isHttp(srvImg) &&
      curImg.startsWith('data:image/') &&
      srvImg !== curImg
    ) {
      nextImagen = srvImg;
      itemChanged = true;
    }
    let nextImagenes = item.imagenes;
    if (Array.isArray(item.imagenes) && item.imagenes.length > 0) {
      const patchedArr = item.imagenes.map((src, imgIdx) => {
        const cur = (src ?? '').trim();
        const srvCandidate = (
          srvImgs?.[imgIdx] ?? (imgIdx === 0 ? srvImg : undefined) ?? ''
        ).trim();
        if (
          srvCandidate &&
          isHttp(srvCandidate) &&
          cur.startsWith('data:image/') &&
          srvCandidate !== cur
        ) {
          itemChanged = true;
          return srvCandidate;
        }
        return src;
      });
      if (itemChanged) {
        nextImagenes = patchedArr;
        nextImagen = patchedArr[0] ?? nextImagen;
      }
    }
    if (itemChanged) {
      changed = true;
      return {
        ...item,
        imagen: nextImagen,
        ...(nextImagenes ? { imagenes: nextImagenes } : {}),
      };
    }
    return item;
  });

  const nextRefs = (local.visualReferences ?? []).map((ref, idx) => {
    const srvList = server.visualReferences ?? [];
    const match = srvList.find((s) => s.id === ref.id) ?? srvList[idx];
    const srvUrl = match?.imageDataUrl?.trim();
    const curUrl = ref.imageDataUrl?.trim() ?? '';
    if (
      srvUrl &&
      isHttp(srvUrl) &&
      curUrl.startsWith('data:image/') &&
      srvUrl !== curUrl
    ) {
      changed = true;
      return { ...ref, imageDataUrl: srvUrl, missingImage: undefined };
    }
    return ref;
  });

  return changed
    ? { ...local, items: nextItems, visualReferences: nextRefs }
    : local;
}

function insertDriveFileIntoFolderNode(
  node: DriveFolderNode,
  targetFolderId: string,
  file: DrivePdfRef
): DriveFolderNode {
  const cleanFile: DrivePdfRef = {
    id: file.id,
    name: file.name,
    previewUrl: file.previewUrl,
    ...(file.viewUrl ? { viewUrl: file.viewUrl } : {}),
    ...(file.note ? { note: file.note } : {}),
  };
  if (node.id === targetFolderId) {
    const filtered = node.files.filter((f) => f.id !== cleanFile.id);
    return {
      ...node,
      files: [cleanFile, ...filtered],
    };
  }
  return {
    ...node,
    folders: node.folders.map((sub) =>
      insertDriveFileIntoFolderNode(sub, targetFolderId, cleanFile)
    ),
  };
}

const STORAGE_KEY_SESSION_NAV = 'olmo_app_session_nav_v1';

interface SessionNavMemory {
  lastProformasSection: 'history' | 'editor' | 'preview';
  lastDatabaseTab: DatabaseSectionTab;
  lastProjectsSubView: ProjectsSubView;
  lastStatsViewMode: 'table' | 'kanban';
}

const DEFAULT_SESSION_NAV: SessionNavMemory = {
  lastProformasSection: 'history',
  lastDatabaseTab: 'clientes',
  lastProjectsSubView: 'db',
  lastStatsViewMode: 'table',
};

function loadSessionNavMemory(): SessionNavMemory {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY_SESSION_NAV);
    if (!raw) return DEFAULT_SESSION_NAV;
    const parsed = JSON.parse(raw) as Partial<SessionNavMemory>;
    const lastProformasSection: 'history' | 'editor' | 'preview' =
      parsed.lastProformasSection === 'editor' ||
      parsed.lastProformasSection === 'preview' ||
      parsed.lastProformasSection === 'history'
        ? parsed.lastProformasSection
        : 'history';
    const lastDatabaseTab: DatabaseSectionTab =
      parsed.lastDatabaseTab === 'clientes' ||
      parsed.lastDatabaseTab === 'proyectos' ||
      parsed.lastDatabaseTab === 'terminos' ||
      parsed.lastDatabaseTab === 'especificaciones' ||
      parsed.lastDatabaseTab === 'modulacion'
        ? parsed.lastDatabaseTab
        : 'clientes';
    const lastProjectsSubView: ProjectsSubView =
      parsed.lastProjectsSubView === 'db' ||
      parsed.lastProjectsSubView === 'timeline' ||
      parsed.lastProjectsSubView === 'reminders'
        ? parsed.lastProjectsSubView
        : 'db';
    const lastStatsViewMode: 'table' | 'kanban' =
      parsed.lastStatsViewMode === 'kanban' ||
      parsed.lastStatsViewMode === 'table'
        ? parsed.lastStatsViewMode
        : 'table';
    return {
      lastProformasSection,
      lastDatabaseTab,
      lastProjectsSubView,
      lastStatsViewMode,
    };
  } catch {
    return DEFAULT_SESSION_NAV;
  }
}

function saveSessionNavMemory(next: SessionNavMemory): void {
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY_SESSION_NAV,
      JSON.stringify(next)
    );
  } catch {
    // ignore storage errors
  }
}

interface ReturnOriginSnapshot {
  label: string;
  section: AppSection;
  toolModule: ActiveToolModule;
  proformasContext: boolean;
  databaseTab: DatabaseSectionTab;
  projectsSubView: ProjectsSubView;
}

export default function App() {
  const [nextConsecutivo, setNextConsecutivoState] = useState<number>(() => {
    const computed = computeNextConsecutivoFromRecords(
      loadSavedProformas(),
      loadRemoteHistoryCache().records
    );
    return setNextConsecutivo(computed);
  });

  const [isProformaConfirmed, setIsProformaConfirmed] = useState<boolean>(() =>
    loadActiveProformaConfirmed()
  );

  const {
    proforma,
    canUndo,
    canRedo,
    undoCount,
    redoCount,
    updateProforma,
    patchSeguimientoWithoutUndo,
    patchImagesFromServerWithoutUndo,
    resetProforma,
    undo,
    redo,
  } = useProformaUndoRedo(() => {
    const savedLocal = loadSavedProformas();
    const computedNext = computeNextConsecutivoFromRecords(
      savedLocal,
      loadRemoteHistoryCache().records
    );
    if (loadActiveProformaConfirmed()) {
      const draft = loadDraftProforma();
      if (draft) {
        const normalized = normalizeProformaClientContact(draft);
        const base = isUntouchedLegacySampleDraft(normalized)
          ? {
              ...normalized,
              items: [createEmptyProductLine()],
            }
          : normalized;
        if (isProformaDraft(base)) {
          return {
            ...base,
            consecutivo: computedNext,
            isDraft: false,
            draftCode: undefined,
            previousConsecutivo: undefined,
          };
        }
        const isSavedLocally = savedLocal.some(
          (rec) =>
            rec.id === base.id ||
            (base.consecutivo > 0 && rec.consecutivo === base.consecutivo)
        );
        if (!isSavedLocally && !hasProformaUserContent(base)) {
          return {
            ...base,
            consecutivo: computedNext,
            isDraft: false,
            draftCode: undefined,
            previousConsecutivo: undefined,
          };
        }
        return {
          ...base,
          isDraft: false,
          draftCode: undefined,
          previousConsecutivo: undefined,
        };
      }
    }
    const initial = createInitialProforma(computedNext, true);
    initial.isDraft = false;
    initial.company = loadSavedCompanyDefaults();
    initial.bankAccount = loadSavedBankDefaults();
    return initial;
  });

  const [history, setHistory] = useState<SavedProformaRecord[]>(() =>
    loadSavedProformas().map((rec) => ({
      ...rec,
      data: normalizeProformaClientContact(rec.data),
    }))
  );

  const [cloudConfig, setCloudConfig] = useState<CloudSyncConfig>(() =>
    loadCloudConfig()
  );

  const [mainLogo, setMainLogo] = useState<LogoAsset>(() => loadMainLogo());

  const [sheetsConfig, setSheetsConfig] = useState<GoogleSheetsConfig>(() =>
    loadGoogleSheetsConfig()
  );

  const [productTemplates, setProductTemplates] = useState<ProductTemplate[]>(
    () => loadProductTemplates()
  );

  const [savedClients, setSavedClients] = useState<SavedClient[]>(() =>
    loadSavedClients()
  );

  const [savedProjects, setSavedProjects] = useState<string[]>(() =>
    loadSavedProjects()
  );

  const [clientsImportConfig, setClientsImportConfig] =
    useState<ClientsImportConfig>(() => loadClientsImportConfig());

  const [remoteHistory, setRemoteHistory] = useState<SavedProformaRecord[]>(
    () =>
      loadRemoteHistoryCache().records.map((rec) => ({
        ...rec,
        source: 'sheet',
        data: normalizeProformaClientContact(rec.data),
      }))
  );
  const [lastRemoteHistorySyncAt, setLastRemoteHistorySyncAt] = useState<
    string | undefined
  >(() => loadRemoteHistoryCache().syncedAt);
  const [isSyncingRemoteHistory, setIsSyncingRemoteHistory] = useState(false);
  const [remoteHistoryFeedback, setRemoteHistoryFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [activeLinesWarning, setActiveLinesWarning] = useState<{
    proformaId: string;
    message: string;
  } | null>(null);
  const [aranTemplates, setAranTemplates] = useState<AranSpecTemplate[]>(() =>
    loadAranTemplatesCache()
  );
  const [terminosTemplates, setTerminosTemplates] = useState<TerminoTemplate[]>(
    () => loadTerminosTemplatesCache()
  );
  const [sheetShortcutUrls, setSheetShortcutUrls] = useState<SheetShortcutUrls>(
    () => loadSheetShortcutUrls()
  );
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() =>
    loadNotificationsEnabled()
  );
  const [notificationState, setNotificationState] =
    useState<NotificationStateRecord>(() => loadNotificationState());
  const [isSyncingAran, setIsSyncingAran] = useState(false);
  const [isSyncingClients, setIsSyncingClients] = useState(false);
  const [clientsSyncFeedback, setClientsSyncFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [activeAuthSession, setActiveAuthSession] =
    useState<AuthUserSession | null>(null);
  const authState = useMemo(
    () => ({
      isAuthenticated: Boolean(activeAuthSession),
      rememberOnDevice: false,
    }),
    [activeAuthSession]
  );
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(() =>
    loadTeamMembers()
  );
  const [activeActorName, setActiveActorName] = useState<string>(() =>
    loadActiveTeamActorName()
  );
  const [bitacoraEntries, setBitacoraEntries] = useState<BitacoraAuditEntry[]>(
    () => loadBitacoraEntries()
  );
  const [showTeamAdminModal, setShowTeamAdminModal] = useState(false);
  const activeActorNameRef = useRef(activeActorName);
  activeActorNameRef.current = activeActorName;
  const activeAuthSessionRef = useRef<AuthUserSession | null>(activeAuthSession);
  activeAuthSessionRef.current = activeAuthSession;
  const [translationOptions, setTranslationOptions] =
    useState<DocumentTranslationOptions>(() => loadDocumentLanguagePrefs());
  const [activeSection, setActiveSection] = useState<AppSection>('auth');
  const [editorTab, setEditorTab] = useState<EditorTab>('cliente');
  const [editorScrollByTab, setEditorScrollByTab] = useState<
    Partial<Record<EditorTab, number>>
  >({});
  const [undoHighlight, setUndoHighlight] = useState<{
    targetKey: string;
    token: number;
  } | null>(null);
  const undoHighlightTokenRef = useRef(0);
  const [showIntegrationTab, setShowIntegrationTab] = useState<boolean>(() =>
    loadIntegrationTabEnabled()
  );
  const [layoutMode, setLayoutMode] = useState<WorkspaceLayoutMode>('split');
  const [splitEditorPct, setSplitEditorPct] = useState<number>(() => {
    try {
      const raw = window.localStorage.getItem('olmo_split_editor_pct_v1');
      if (raw) {
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed)) {
          return Math.min(72, Math.max(28, parsed));
        }
      }
    } catch {
      // ignore storage errors
    }
    return 48;
  });
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const [isXlViewport, setIsXlViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const latestSplitPctRef = useRef(splitEditorPct);
  latestSplitPctRef.current = splitEditorPct;
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode());
  const [uiTheme, setUiTheme] = useState<UiThemePreset>(() =>
    loadUiThemePreset()
  );
  const [fontScale, setFontScale] = useState<UiFontScale>(() =>
    loadUiFontScale()
  );
  const [isCaudalSidebarOpen, setIsCaudalSidebarOpen] = useState(false);
  const isStandaloneVisualizer = useMemo(() => {
    if (typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('view') === 'visualizador';
    } catch {
      return false;
    }
  }, []);
  const [isKitchenVisualizerOpen, setIsKitchenVisualizerOpen] = useState(false);
  const [visualizerModules, setVisualizerModules] = useState<
    VisualizerModuleSnapshotItem[]
  >(() => loadVisualizerModulesSnapshot());

  useEffect(() => {
    const syncFromStorage = () => {
      setVisualizerModules(loadVisualizerModulesSnapshot());
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === VISUALIZER_MODULES_STORAGE_KEY) {
        syncFromStorage();
      }
    };
    window.addEventListener('storage', onStorage);
    if (isKitchenVisualizerOpen || isStandaloneVisualizer) {
      syncFromStorage();
    }
    return () => {
      window.removeEventListener('storage', onStorage);
    };
  }, [isKitchenVisualizerOpen, isStandaloneVisualizer]);

  const kitchenVisualizerHref = useMemo(() => {
    if (typeof window === 'undefined') return '?view=visualizador';
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('view', 'visualizador');
      return url.toString();
    } catch {
      return '?view=visualizador';
    }
  }, []);

  const [autoRefreshMinutes, setAutoRefreshMinutes] =
    useState<AutoRefreshMinutes>(() => loadAutoRefreshMinutes());
  const [isSendingToSheet, setIsSendingToSheet] = useState(false);
  const [showSendToSheetConfirm, setShowSendToSheetConfirm] = useState(false);
  const [pdfExportModal, setPdfExportModal] = useState<{
    fileName: string;
    pdfBlob: Blob | null;
    targetData: ProformaData;
    isActiveTarget: boolean;
    uploadedPdf: DrivePdfRef | null;
  } | null>(null);
  const [driveCatalog, setDriveCatalog] = useState<DrivePdfCatalogResult | null>(
    null
  );
  const [isLoadingDriveCatalog, setIsLoadingDriveCatalog] = useState(false);
  const [driveCatalogError, setDriveCatalogError] = useState<string | null>(
    null
  );
  const [projectsCache, setProjectsCache] = useState<ProjectRecord[]>(() =>
    loadSavedProjectsCache()
  );
  const [pendingToolsTarget, setPendingToolsTarget] =
    useState<ToolsNavigationTarget | null>(null);
  const [homeResetToken, setHomeResetToken] = useState(0);
  const [sessionNav, setSessionNav] = useState<SessionNavMemory>(() =>
    loadSessionNavMemory()
  );
  const sessionNavRef = useRef<SessionNavMemory>(sessionNav);
  sessionNavRef.current = sessionNav;
  const updateSessionNav = useCallback(
    (patch: Partial<SessionNavMemory>) => {
      setSessionNav((prev) => {
        const next: SessionNavMemory = { ...prev, ...patch };
        if (
          next.lastProformasSection === prev.lastProformasSection &&
          next.lastDatabaseTab === prev.lastDatabaseTab &&
          next.lastProjectsSubView === prev.lastProjectsSubView &&
          next.lastStatsViewMode === prev.lastStatsViewMode
        ) {
          return prev;
        }
        sessionNavRef.current = next;
        saveSessionNavMemory(next);
        return next;
      });
    },
    []
  );
  useEffect(() => {
    if (
      activeSection === 'history' ||
      activeSection === 'editor' ||
      activeSection === 'preview'
    ) {
      updateSessionNav({ lastProformasSection: activeSection });
    }
  }, [activeSection, updateSessionNav]);
  const [activeToolModule, setActiveToolModule] =
    useState<ActiveToolModule>('hub');
  const prevToolModuleRef = useRef<ActiveToolModule>('hub');
  const skipNextProjectsRestoreRef = useRef(false);
  const [proformasNavContext, setProformasNavContext] = useState(false);
  const [activeDatabaseTab, setActiveDatabaseTab] = useState<DatabaseSectionTab>(
    () => loadSessionNavMemory().lastDatabaseTab
  );
  const [activeProjectsSubView, setActiveProjectsSubView] =
    useState<ProjectsSubView>(() => loadSessionNavMemory().lastProjectsSubView);
  const [pendingProjectsSubView, setPendingProjectsSubView] = useState<{
    token: number;
    view: ProjectsSubView;
  } | null>(null);
  const [pendingDatabaseTab, setPendingDatabaseTab] = useState<{
    tab: DatabaseSectionTab;
    token: number;
  } | null>(null);
  const [returnOriginState, setReturnOriginState] =
    useState<ReturnOriginSnapshot | null>(null);

  const handleDatabaseTabChange = useCallback(
    (tab: DatabaseSectionTab) => {
      setActiveDatabaseTab(tab);
      updateSessionNav({ lastDatabaseTab: tab });
    },
    [updateSessionNav]
  );

  const handleProjectsSubViewChange = useCallback(
    (view: ProjectsSubView) => {
      setActiveProjectsSubView(view);
      updateSessionNav({ lastProjectsSubView: view });
    },
    [updateSessionNav]
  );

  const handleStatsViewModeChange = useCallback(
    (mode: 'table' | 'kanban') => {
      updateSessionNav({ lastStatsViewMode: mode });
    },
    [updateSessionNav]
  );

  const handleActiveToolChange = useCallback(
    (tool: ActiveToolModule) => {
      const prev = prevToolModuleRef.current;
      prevToolModuleRef.current = tool;
      setActiveToolModule(tool);
      if (tool === 'projects' && prev === 'hub') {
        if (skipNextProjectsRestoreRef.current) {
          skipNextProjectsRestoreRef.current = false;
        } else {
          setPendingProjectsSubView({
            token: Date.now() + Math.random(),
            view: sessionNavRef.current.lastProjectsSubView,
          });
        }
      }
    },
    []
  );
  const handleProjectsCacheChange = useCallback((next: ProjectRecord[]) => {
    const sorted = replaceSavedProjectsCache(next);
    setProjectsCache(sorted);
  }, []);
  const [isUploadingPdfToDrive, setIsUploadingPdfToDrive] = useState(false);
  const [isMutatingDatabaseSheet, setIsMutatingDatabaseSheet] = useState(false);
  const [foregroundHistorySyncCount, setForegroundHistorySyncCount] =
    useState(0);
  const [foregroundClientsSyncCount, setForegroundClientsSyncCount] =
    useState(0);
  const [foregroundAranSyncCount, setForegroundAranSyncCount] = useState(0);
  const [pendingDeleteProforma, setPendingDeleteProforma] =
    useState<SavedProformaRecord | null>(null);
  const [isDeletingProforma, setIsDeletingProforma] = useState(false);
  const [sheetPreviewModal, setSheetPreviewModal] = useState<{
    isOpen: boolean;
    mode: 'import' | 'history';
    initialRecord: SavedProformaRecord | null;
  }>({
    isOpen: false,
    mode: 'import',
    initialRecord: null,
  });
  const [historyPreviewRecord, setHistoryPreviewRecord] =
    useState<SavedProformaRecord | null>(null);
  const [showNewQuoteConfirm, setShowNewQuoteConfirm] = useState(false);
  const [showCreateOrLoadModal, setShowCreateOrLoadModal] = useState(false);
  const [showCloseQuoteConfirm, setShowCloseQuoteConfirm] = useState(false);
  const [overwriteSheetConfirm, setOverwriteSheetConfirm] = useState<{
    existingRecord: SavedProformaRecord;
    closeAfterSave: boolean;
  } | null>(null);
  const [overwriteModalTab, setOverwriteModalTab] = useState<
    'table' | 'previews'
  >('table');
  const [overwriteSheetZoom, setOverwriteSheetZoom] = useState<number>(
    DEFAULT_COMPARE_PREVIEW_ZOOM
  );
  const [overwriteNewZoom, setOverwriteNewZoom] = useState<number>(
    DEFAULT_COMPARE_PREVIEW_ZOOM
  );
  const [isClosingAndSaving, setIsClosingAndSaving] = useState(false);
  const [savingFollowUpKey, setSavingFollowUpKey] = useState<string | null>(
    null
  );
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  // Sobrescritura automática estrictamente por proforma y por sesión (solo en memoria, sin persistir)
  const [sessionAutoOverwrite, setSessionAutoOverwrite] = useState<{
    proformaId: string;
    consecutivo: number;
  } | null>(null);

  useEffect(() => {
    if (!overwriteSheetConfirm) return;
    setOverwriteSheetZoom(DEFAULT_COMPARE_PREVIEW_ZOOM);
    setOverwriteNewZoom(DEFAULT_COMPARE_PREVIEW_ZOOM);
  }, [overwriteSheetConfirm]);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mq = window.matchMedia('(min-width: 1280px)');
    const syncViewport = () => setIsXlViewport(mq.matches);
    syncViewport();
    mq.addEventListener('change', syncViewport);
    return () => mq.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const updateSplitFromClientX = (clientX: number) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPct = ((clientX - rect.left) / rect.width) * 100;
      const clamped = Math.min(
        72,
        Math.max(28, Math.round(rawPct * 10) / 10)
      );
      setSplitEditorPct(clamped);
    };

    const handlePointerMove = (e: PointerEvent) => {
      updateSplitFromClientX(e.clientX);
    };
    const handleMouseMove = (e: MouseEvent) => {
      updateSplitFromClientX(e.clientX);
    };
    const finishSplitDrag = () => {
      setIsDraggingSplit(false);
      try {
        window.localStorage.setItem(
          'olmo_split_editor_pct_v1',
          String(latestSplitPctRef.current)
        );
      } catch {
        // ignore storage errors
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('pointerup', finishSplitDrag);
    window.addEventListener('mouseup', finishSplitDrag);
    window.addEventListener('blur', finishSplitDrag);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('pointerup', finishSplitDrag);
      window.removeEventListener('mouseup', finishSplitDrag);
      window.removeEventListener('blur', finishSplitDrag);
    };
  }, [isDraggingSplit]);
  const [pendingLoadDraft, setPendingLoadDraft] = useState<{
    data: ProformaData;
    sourceLabel: string;
    markEditedOnConfirm?: boolean;
    linesWarning?: string;
  } | null>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(
    null
  );
  const [lastLocalSavedAt, setLastLocalSavedAt] = useState<string | null>(() =>
    loadDraftSavedAt()
  );
  const [autosaveStatus, setAutosaveStatus] = useState<
    'idle' | 'saving' | 'saved' | 'error'
  >(() => (loadDraftSavedAt() ? 'saved' : 'idle'));

  const totals = useMemo(() => computeProformaTotals(proforma), [proforma]);
  const activeProformaFooterLogos = useMemo(
    () =>
      (proforma.additionalLogos ?? []).filter((logo): logo is LogoAsset =>
        Boolean(logo && logo.dataUrl)
      ),
    [proforma.additionalLogos]
  );

  const latestProformaRef = useRef(proforma);
  const latestIsAuthenticatedRef = useRef(authState.isAuthenticated);
  const latestIsProformaConfirmedRef = useRef(isProformaConfirmed);
  const latestTotalsRef = useRef(totals);
  const latestHistoryRef = useRef(history);
  const latestRemoteHistoryRef = useRef(remoteHistory);
  const latestCloudConfigRef = useRef(cloudConfig);
  const latestSavedClientsRef = useRef(savedClients);
  const latestClientsImportConfigRef = useRef(clientsImportConfig);
  const driveCatalogRef = useRef(driveCatalog);
  driveCatalogRef.current = driveCatalog;
  const isSendingToSheetRef = useRef(isSendingToSheet);
  const isClosingAndSavingRef = useRef(isClosingAndSaving);
  const isAutoBackingUpSheetRef = useRef(false);
  const didInitialAranFetchRef = useRef(false);
  const didInitialProformasSyncRef = useRef(false);
  const didInitialClientsSyncRef = useRef(false);
  const isInitialAutosaveMountRef = useRef(true);
  const hasEditedSinceLoadRef = useRef(false);
  const autosaveTimerRef = useRef<number | null>(null);
  const lastSheetBaselineRef = useRef<SheetSavedBaseline | null>(
    loadLastSheetBaseline()
  );
  const syncHistoryFromSheetRef = useRef<
    ((silent?: boolean, options?: { background?: boolean; bypassCache?: boolean }) => Promise<void>) | null
  >(null);
  const recentFollowUpWritesRef = useRef<
    Record<
      string,
      {
        updatedAt: string;
        followUp: ProformaFollowUpData;
        recordedAtMs: number;
      }
    >
  >({});
  const lastSectionSyncAtRef = useRef<number>(0);

  const setSyncedBaselineForProforma = useCallback(
    (data: ProformaData | null) => {
      if (!data) {
        lastSheetBaselineRef.current = null;
        persistLastSheetBaseline(null);
        return;
      }
      const baseline: SheetSavedBaseline = {
        id: data.id,
        consecutivo: data.consecutivo,
        serialized: serializeForDiff(normalizeProformaClientContact(data)),
      };
      lastSheetBaselineRef.current = baseline;
      persistLastSheetBaseline(baseline);
    },
    []
  );

  // Actualizar reloj de recordatorios cada minuto para alertar recordatorios vencidos en tiempo real
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  latestProformaRef.current = proforma;
  latestIsAuthenticatedRef.current = authState.isAuthenticated;
  latestIsProformaConfirmedRef.current = isProformaConfirmed;
  latestTotalsRef.current = totals;
  latestHistoryRef.current = history;
  latestRemoteHistoryRef.current = remoteHistory;
  latestCloudConfigRef.current = cloudConfig;
  latestSavedClientsRef.current = savedClients;
  latestClientsImportConfigRef.current = clientsImportConfig;
  isSendingToSheetRef.current = isSendingToSheet;
  isClosingAndSavingRef.current = isClosingAndSaving;

  const isSessionAutoOverwriteEnabled = Boolean(
    isProformaConfirmed &&
      sessionAutoOverwrite &&
      sessionAutoOverwrite.proformaId === proforma.id &&
      sessionAutoOverwrite.consecutivo === proforma.consecutivo &&
      proforma.consecutivo > 0
  );

  const handleToggleSessionAutoOverwrite = useCallback(
    (checked: boolean) => {
      const current = latestProformaRef.current;
      if (!latestIsProformaConfirmedRef.current || current.consecutivo <= 0) {
        setSessionAutoOverwrite(null);
        return;
      }
      setSessionAutoOverwrite(
        checked
          ? {
              proformaId: current.id,
              consecutivo: current.consecutivo,
            }
          : null
      );
    },
    []
  );

  // Limpiar automáticamente la casilla de sobrescritura al cambiar de proforma, cambiar consecutivo o cerrar sesión
  useEffect(() => {
    if (!isProformaConfirmed) {
      setSessionAutoOverwrite(null);
      return;
    }
    setSessionAutoOverwrite((prev) => {
      if (!prev) return null;
      if (
        prev.proformaId !== proforma.id ||
        prev.consecutivo !== proforma.consecutivo
      ) {
        return null;
      }
      return prev;
    });
  }, [isProformaConfirmed, proforma.id, proforma.consecutivo]);

  const confirmActiveProforma = useCallback(() => {
    setIsProformaConfirmed(true);
    latestIsProformaConfirmedRef.current = true;
    saveActiveProformaConfirmed(true);
  }, []);

  // Aplicar tema activo en <html> (claro, oscuro o escala de grises, sin afectar el documento PDF)
  useEffect(() => {
    const root = document.documentElement;
    const isDark = themeMode === 'dark';
    root.classList.toggle('dark', isDark);
    root.classList.toggle('theme-grayscale', themeMode === 'grayscale');
    root.setAttribute('data-dark', isDark ? 'true' : 'false');
  }, [themeMode]);

  // Aplicar sistema visual no destructivo ("original" | "caudal") persistido en olmo_ui_theme
  useEffect(() => {
    const root = document.documentElement;
    if (uiTheme === 'caudal') {
      root.setAttribute('data-theme', 'caudal');
    } else {
      root.removeAttribute('data-theme');
      setIsCaudalSidebarOpen(false);
    }
  }, [uiTheme]);

  // Aplicar escala tipográfica de pantalla (--olmo-font-scale) sin afectar impresión PDF
  useEffect(() => {
    document.documentElement.style.setProperty(
      '--olmo-font-scale',
      String(fontScale)
    );
  }, [fontScale]);

  // Exclusividad de acceso y bloqueo de Editor/Vista Previa sin proforma activa
  useEffect(() => {
    if (!authState.isAuthenticated && activeSection !== 'auth') {
      setActiveSection('auth');
    } else if (authState.isAuthenticated && activeSection === 'auth') {
      setActiveSection('history');
    } else if (
      authState.isAuthenticated &&
      !isProformaConfirmed &&
      (activeSection === 'editor' || activeSection === 'preview')
    ) {
      setActiveSection('history');
    }
  }, [authState.isAuthenticated, isProformaConfirmed, activeSection]);

  // Preconvertir logos externos (principal y pie de página) a DataURL en memoria para exportación PDF sin bloqueos CORS
  useEffect(() => {
    if (!mainLogo.dataUrl || mainLogo.dataUrl.startsWith('data:')) return;
    void rasterizeLogoForPdf(mainLogo);
  }, [mainLogo]);

  useEffect(() => {
    activeProformaFooterLogos.forEach((logo) => {
      if (logo?.dataUrl && !logo.dataUrl.startsWith('data:')) {
        void rasterizeLogoForPdf(logo);
      }
    });
  }, [activeProformaFooterLogos]);

  const persistLocalBackup = useCallback(
    (forceHistoryBackup: boolean): string | null => {
      if (!latestIsProformaConfirmedRef.current) {
        return null;
      }
      const currentDraft = latestProformaRef.current;
      const currentTotals = latestTotalsRef.current;
      const savedAt = saveDraftProforma(currentDraft);
      if (!savedAt) {
        setAutosaveStatus('error');
        return null;
      }

      setLastLocalSavedAt(savedAt);
      setAutosaveStatus('saved');

      const currentIsDraft = isProformaDraft(currentDraft);
      const existsInHistory = latestHistoryRef.current.some(
        (rec) =>
          rec.id === currentDraft.id ||
          (!currentIsDraft &&
            !isProformaDraft(rec) &&
            rec.consecutivo === currentDraft.consecutivo)
      );
      if (
        forceHistoryBackup ||
        (hasEditedSinceLoadRef.current &&
          (existsInHistory || hasProformaUserContent(currentDraft)))
      ) {
        const updatedHistory = saveProformaToHistory(
          currentDraft,
          currentTotals.total
        );
        setHistory(updatedHistory);
        const updatedNext = setNextConsecutivo(
          computeNextConsecutivoFromRecords(
            updatedHistory,
            latestRemoteHistoryRef.current
          )
        );
        setNextConsecutivoState(updatedNext);
      }

      return savedAt;
    },
    []
  );

  // Autoguardado continuo con debounce de 650 ms al editar la cotización activa
  useEffect(() => {
    if (!isProformaConfirmed) {
      isInitialAutosaveMountRef.current = false;
      setAutosaveStatus('idle');
      return;
    }

    if (isInitialAutosaveMountRef.current) {
      isInitialAutosaveMountRef.current = false;
      // Garantizar que el borrador inicial quede persistido si no existía
      if (!loadDraftSavedAt()) {
        const savedAt = saveDraftProforma(proforma);
        if (savedAt) {
          setLastLocalSavedAt(savedAt);
          setAutosaveStatus('saved');
        }
      }
      return;
    }

    setAutosaveStatus('saving');
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
    }

    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      persistLocalBackup(false);
    }, 650);

    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [proforma, isProformaConfirmed, persistLocalBackup]);

  // Respaldo inmediato si se cierra o recarga la pestaña antes de que venza el debounce
  useEffect(() => {
    const handleFlushOnExit = () => {
      if (!latestIsProformaConfirmedRef.current) return;
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      const currentDraft = latestProformaRef.current;
      saveDraftProforma(currentDraft);
      const currentIsDraft = isProformaDraft(currentDraft);
      const existsInHistory = latestHistoryRef.current.some(
        (rec) =>
          rec.id === currentDraft.id ||
          (!currentIsDraft &&
            !isProformaDraft(rec) &&
            rec.consecutivo === currentDraft.consecutivo)
      );
      if (
        hasEditedSinceLoadRef.current &&
        (existsInHistory || hasProformaUserContent(currentDraft))
      ) {
        saveProformaToHistory(currentDraft, latestTotalsRef.current.total);
      }
    };

    window.addEventListener('pagehide', handleFlushOnExit);
    window.addEventListener('beforeunload', handleFlushOnExit);
    return () => {
      window.removeEventListener('pagehide', handleFlushOnExit);
      window.removeEventListener('beforeunload', handleFlushOnExit);
    };
  }, []);

  const [stickyHeaderHeight, setStickyHeaderHeight] = useState<number>(57);
  const [stickyWorkingBarHeight, setStickyWorkingBarHeight] =
    useState<number>(0);
  const workingBarRef = useRef<HTMLElement | null>(null);

  const shouldShowWorkingBar =
    authState.isAuthenticated &&
    isProformaConfirmed &&
    activeSection !== 'integration' &&
    activeSection !== 'tools' &&
    activeSection !== 'auth' &&
    activeSection !== 'clients' &&
    activeSection !== 'settings';

  useEffect(() => {
    const headerEl = document.getElementById('app-topbar-header');
    const workingEl = workingBarRef.current;

    const updateMeasurements = () => {
      setStickyHeaderHeight(
        headerEl ? Math.round(headerEl.getBoundingClientRect().height) : 57
      );
      setStickyWorkingBarHeight(
        workingEl && shouldShowWorkingBar
          ? Math.round(workingEl.getBoundingClientRect().height)
          : 0
      );
    };

    updateMeasurements();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateMeasurements);
      return () => window.removeEventListener('resize', updateMeasurements);
    }

    const observer = new ResizeObserver(updateMeasurements);
    if (headerEl) observer.observe(headerEl);
    if (workingEl) observer.observe(workingEl);
    window.addEventListener('resize', updateMeasurements);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateMeasurements);
    };
  }, [activeSection, shouldShowWorkingBar]);

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => {
      setToast((current) => (current?.text === text ? null : current));
    }, 3800);
  }, []);

  const handleSelectSection = useCallback(
    (nextSection: AppSection) => {
      if (!latestIsAuthenticatedRef.current) {
        setActiveSection('auth');
        return;
      }
      let targetSection: AppSection =
        nextSection === 'auth'
          ? 'tools'
          : nextSection === 'dashboard'
            ? 'tools'
            : nextSection;
      if (targetSection === 'tools') {
        setProformasNavContext(false);
      } else if (
        targetSection === 'history' ||
        targetSection === 'editor' ||
        targetSection === 'preview'
      ) {
        setProformasNavContext(true);
      }
      if (
        !latestIsProformaConfirmedRef.current &&
        (targetSection === 'editor' || targetSection === 'preview')
      ) {
        showToast(
          'Selecciona o crea una proforma antes de abrir Editor o Vista Previa.',
          true
        );
        targetSection = 'history';
      }
      if (
        targetSection === 'history' ||
        targetSection === 'editor' ||
        targetSection === 'preview'
      ) {
        updateSessionNav({ lastProformasSection: targetSection });
      }
      setActiveSection(targetSection);
      if (
        (targetSection === 'tools' || targetSection === 'history') &&
        latestCloudConfigRef.current.webhookUrl.trim() &&
        Date.now() - lastSectionSyncAtRef.current > 4000
      ) {
        lastSectionSyncAtRef.current = Date.now();
        void syncHistoryFromSheetRef.current?.(true);
      }
    },
    [showToast, updateSessionNav]
  );

  const captureCurrentReturnOrigin = useCallback((): ReturnOriginSnapshot => {
    let label = 'Inicio';
    if (activeSection === 'tools' || activeSection === 'dashboard') {
      if (activeToolModule === 'projects') label = 'Control de Proyectos';
      else if (activeToolModule === 'contracts') label = 'Contratos';
      else if (activeToolModule === 'stats') label = 'Estadísticas';
      else if (activeToolModule === 'costo_modulacion') label = 'Costo Modulación';
      else label = 'Inicio';
    } else if (activeSection === 'history') {
      label = 'Proformas';
    } else if (activeSection === 'editor') {
      label = 'Editor';
    } else if (activeSection === 'preview') {
      label = 'Vista Previa';
    } else if (activeSection === 'clients') {
      label = 'Base de Datos';
    } else if (activeSection === 'integration') {
      label = 'Integración';
    }
    return {
      label,
      section: activeSection,
      toolModule: activeToolModule,
      proformasContext: proformasNavContext,
      databaseTab: activeDatabaseTab,
      projectsSubView: activeProjectsSubView,
    };
  }, [
    activeSection,
    activeToolModule,
    proformasNavContext,
    activeDatabaseTab,
    activeProjectsSubView,
  ]);

  const handleReturnToOrigin = useCallback(() => {
    if (!returnOriginState) return;
    const snap = returnOriginState;
    setReturnOriginState(null);
    setProformasNavContext(snap.proformasContext);
    if (snap.section === 'tools' || snap.section === 'dashboard') {
      setActiveSection('tools');
      if (snap.toolModule === 'hub') {
        setActiveToolModule('hub');
        setHomeResetToken((n) => n + 1);
      } else {
        skipNextProjectsRestoreRef.current = true;
        setActiveToolModule(snap.toolModule);
        setPendingToolsTarget({
          token: Date.now() + Math.random(),
          tool: snap.toolModule,
        });
        if (snap.toolModule === 'projects') {
          setPendingProjectsSubView({
            token: Date.now() + Math.random(),
            view: snap.projectsSubView,
          });
        }
      }
      return;
    }
    if (snap.section === 'clients') {
      setPendingDatabaseTab({
        tab: snap.databaseTab,
        token: Date.now() + Math.random(),
      });
    }
    setActiveSection(snap.section);
  }, [returnOriginState]);

  const topBarReturnOrigin = useMemo<NavReturnOrigin | null>(
    () =>
      returnOriginState
        ? {
            label: returnOriginState.label,
            onReturn: handleReturnToOrigin,
          }
        : null,
    [returnOriginState, handleReturnToOrigin]
  );

  const handleGoHome = useCallback(() => {
    if (!latestIsAuthenticatedRef.current) {
      setActiveSection('auth');
      return;
    }
    setReturnOriginState(null);
    setProformasNavContext(false);
    setActiveToolModule('hub');
    setHomeResetToken((n) => n + 1);
    setActiveSection('tools');
  }, []);

  const handleLoginSuccess = useCallback(
    (session: AuthUserSession) => {
      setInMemoryAuthSession(session);
      setActiveAuthSession(session);
      activeAuthSessionRef.current = session;
      setActiveActorName(session.nombre);
      activeActorNameRef.current = session.nombre;
      saveActiveTeamActorName(session.nombre);
      latestIsAuthenticatedRef.current = true;
      setReturnOriginState(null);
      setProformasNavContext(false);
      setActiveToolModule('hub');
      setHomeResetToken((n) => n + 1);
      setActiveSection('tools');
      showToast(`Bienvenido, ${session.nombre}.`);
    },
    [showToast]
  );

  const handleLogoutLock = useCallback(() => {
    clearAuthSession();
    setInMemoryAuthSession(null);
    setActiveAuthSession(null);
    activeAuthSessionRef.current = null;
    latestIsAuthenticatedRef.current = false;
    setShowTeamAdminModal(false);
    setShowSendToSheetConfirm(false);
    setShowNewQuoteConfirm(false);
    setShowCreateOrLoadModal(false);
    setShowCloseQuoteConfirm(false);
    setOverwriteSheetConfirm(null);
    setPendingLoadDraft(null);
    setPdfExportModal(null);
    setPendingDeleteProforma(null);
    setSheetPreviewModal((prev) => ({ ...prev, isOpen: false }));
    setActiveSection('auth');
    showToast('Sesión cerrada y aplicación bloqueada.');
  }, [showToast]);

  const handleChangeTranslationOptions = useCallback(
    (next: DocumentTranslationOptions) => {
      setTranslationOptions(next);
      saveDocumentLanguagePrefs(next);
    },
    []
  );

  const handleSaveEditorTabScrollPosition = useCallback(
    (tab: EditorTab, scrollTop: number) => {
      setEditorScrollByTab((prev) =>
        prev[tab] === scrollTop ? prev : { ...prev, [tab]: scrollTop }
      );
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (!latestIsProformaConfirmedRef.current) return;
    const res = undo();
    if (res) {
      hasEditedSinceLoadRef.current = true;
      setActiveSection('editor');
      setEditorTab(res.change.tab);
      undoHighlightTokenRef.current += 1;
      setUndoHighlight({
        targetKey: res.change.targetKey,
        token: undoHighlightTokenRef.current,
      });
      showToast(`Cambio deshecho: ${res.change.label}.`);
    }
  }, [undo, showToast]);

  const handleRedo = useCallback(() => {
    if (!latestIsProformaConfirmedRef.current) return;
    const res = redo();
    if (res) {
      hasEditedSinceLoadRef.current = true;
      setActiveSection('editor');
      setEditorTab(res.change.tab);
      undoHighlightTokenRef.current += 1;
      setUndoHighlight({
        targetKey: res.change.targetKey,
        token: undoHighlightTokenRef.current,
      });
      showToast(`Cambio rehecho: ${res.change.label}.`);
    }
  }, [redo, showToast]);

  const handleNavigateToEditorSection = useCallback(
    (tab: EditorTab, targetKey: string) => {
      if (!latestIsProformaConfirmedRef.current) return;
      setActiveSection('editor');
      setEditorTab(tab);
      undoHighlightTokenRef.current += 1;
      setUndoHighlight({
        targetKey,
        token: undoHighlightTokenRef.current,
      });
    },
    []
  );

  // Atajos de teclado globales (Ctrl+Z / Cmd+Z y Ctrl+Y / Ctrl+Shift+Z / Cmd+Shift+Z)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!authState.isAuthenticated || !isProformaConfirmed) return;
      if (
        showNewQuoteConfirm ||
        showCreateOrLoadModal ||
        showCloseQuoteConfirm ||
        pdfExportModal ||
        overwriteSheetConfirm ||
        pendingLoadDraft ||
        showSendToSheetConfirm ||
        pendingDeleteProforma ||
        sheetPreviewModal.isOpen ||
        Boolean(historyPreviewRecord)
      ) {
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (isTextEditingElement(event.target)) return;

      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        if (canUndo) {
          event.preventDefault();
          handleUndo();
        }
      } else if (
        (key === 'y' && !event.shiftKey) ||
        (key === 'z' && event.shiftKey)
      ) {
        if (canRedo) {
          event.preventDefault();
          handleRedo();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    authState.isAuthenticated,
    isProformaConfirmed,
    showNewQuoteConfirm,
    showCreateOrLoadModal,
    showCloseQuoteConfirm,
    pdfExportModal,
    overwriteSheetConfirm,
    pendingLoadDraft,
    showSendToSheetConfirm,
    pendingDeleteProforma,
    sheetPreviewModal.isOpen,
    historyPreviewRecord,
    canUndo,
    canRedo,
    handleUndo,
    handleRedo,
  ]);

  const refreshRemoteAndComputeNextConsecutivo = useCallback(
    async (extraUsed?: number): Promise<number> => {
      let latestRemote = latestRemoteHistoryRef.current;
      let effectiveLocal = latestHistoryRef.current;
      const currentCloudCfg = latestCloudConfigRef.current;

      if (currentCloudCfg.webhookUrl.trim()) {
        setForegroundHistorySyncCount((c) => c + 1);
        setIsSyncingRemoteHistory(true);
        try {
          const fetched =
            await fetchRemoteProformasFromAppsScript(currentCloudCfg);
          latestRemote = fetched.map((rec) => ({
            ...rec,
            source: 'sheet' as const,
            syncedToSheet: true,
            unsyncedLocal: false,
            data: normalizeProformaClientContact(rec.data),
          }));
          const syncedAt = new Date().toISOString();
          latestRemoteHistoryRef.current = latestRemote;
          setRemoteHistory(latestRemote);
          setLastRemoteHistorySyncAt(syncedAt);
          saveRemoteHistoryCache({ records: latestRemote, syncedAt });

          const remoteIdSet = new Set(
            latestRemote.flatMap((r) =>
              [r.id, r.data?.id].filter((x): x is string => Boolean(x))
            )
          );
          const remoteNumSet = new Set(
            latestRemote
              .filter((r) => !isProformaDraft(r) && r.consecutivo > 0)
              .map((r) => Math.floor(Number(r.consecutivo)))
          );
          const prunedLocal = effectiveLocal.filter((localRec) => {
            if (localRec.unsyncedLocal === true) return true;
            if (remoteIdSet.has(localRec.id)) return true;
            const localIsDraft =
              isProformaDraft(localRec) || localRec.consecutivo <= 0;
            if (
              !localIsDraft &&
              remoteNumSet.has(Math.floor(Number(localRec.consecutivo)))
            ) {
              return true;
            }
            return false;
          });
          if (prunedLocal.length !== effectiveLocal.length) {
            effectiveLocal = saveLocalHistoryList(prunedLocal);
            setHistory(effectiveLocal);
            latestHistoryRef.current = effectiveLocal;
          }
        } catch {
          // Usa historial cacheado si la red falla momentáneamente
        } finally {
          setIsSyncingRemoteHistory(false);
          setForegroundHistorySyncCount((c) => Math.max(0, c - 1));
        }
      }

      const nextNum = setNextConsecutivo(
        computeNextConsecutivoFromRecords(
          effectiveLocal,
          latestRemote,
          extraUsed
        )
      );
      setNextConsecutivoState(nextNum);
      return nextNum;
    },
    []
  );

  const findExistingSheetProforma = useCallback((targetData: ProformaData) => {
    const targetIsDraft = isProformaDraft(targetData) || targetData.consecutivo <= 0;
    if (targetIsDraft) {
      const targetDraftCode = (targetData.draftCode ?? '').trim().toLowerCase();
      return (
        latestRemoteHistoryRef.current.find((rec) => {
          const recIsDraft = isProformaDraft(rec) || rec.consecutivo <= 0;
          if (!recIsDraft) return false;
          if (rec.id === targetData.id || rec.data?.id === targetData.id) {
            return true;
          }
          const recDraftCode = (rec.draftCode ?? rec.data?.draftCode ?? '')
            .trim()
            .toLowerCase();
          return (
            Boolean(targetDraftCode) &&
            targetDraftCode !== 'borrador' &&
            recDraftCode === targetDraftCode
          );
        }) ?? null
      );
    }

    const targetNum = Number(targetData.consecutivo);
    return (
      latestRemoteHistoryRef.current.find((rec) => {
        if (isProformaDraft(rec) || rec.consecutivo <= 0) return false;
        return (
          Number(rec.consecutivo) === targetNum ||
          rec.id === targetData.id ||
          rec.data?.id === targetData.id
        );
      }) ?? null
    );
  }, []);

  const handleSaveToHistory = async () => {
    if (!isProformaConfirmed) {
      showToast(
        'Primero selecciona, crea o importa una proforma para guardarla en el historial.',
        true
      );
      return;
    }
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    const tracedProforma = applyProformaTraceability(
      proforma,
      activeActorNameRef.current,
      'editar',
      'Guardado en historial',
      activeAuthSessionRef.current?.email
    );
    const savedAt = saveDraftProforma(tracedProforma);
    if (savedAt) {
      setLastLocalSavedAt(savedAt);
      setAutosaveStatus('saved');
    }
    if (tracedProforma.clientProject.proyecto.trim()) {
      setSavedProjects(
        registerSavedProject(tracedProforma.clientProject.proyecto)
      );
    }
    const updatedHistory = saveProformaToHistory(tracedProforma, totals.total, {
      unsyncedLocal: !cloudConfig.webhookUrl.trim() ? true : undefined,
    });
    setHistory(updatedHistory);
    latestHistoryRef.current = updatedHistory;
    setBitacoraEntries(
      appendBitacoraEntry({
        action: 'editar',
        actor: activeActorNameRef.current,
        actorEmail: activeAuthSessionRef.current?.email,
        targetType: 'proforma',
        targetId: tracedProforma.id,
        targetLabel: `Proforma ${formatProformaNumberLabel(tracedProforma)}`,
        detail: tracedProforma.clientProject.cliente || undefined,
      })
    );
    void logSecurityBitacora({
      action: 'editar',
      targetType: 'proforma',
      targetId: tracedProforma.id,
      targetLabel: `Proforma ${formatProformaNumberLabel(tracedProforma)}`,
      detail: tracedProforma.clientProject.cliente || undefined,
      actorEmail: activeAuthSessionRef.current?.email,
      actorName: activeActorNameRef.current,
    });
    const updatedNext = setNextConsecutivo(
      computeNextConsecutivoFromRecords(
        updatedHistory,
        latestRemoteHistoryRef.current
      )
    );
    setNextConsecutivoState(updatedNext);

    const numLabel = formatProformaNumberLabel(proforma);
    if (cloudConfig.autoSyncOnSave && cloudConfig.webhookUrl.trim()) {
      const existingSheetRecord = findExistingSheetProforma(proforma);
      if (existingSheetRecord) {
        setOverwriteModalTab('table');
        setOverwriteSheetConfirm({
          existingRecord: existingSheetRecord,
          closeAfterSave: false,
        });
      } else {
        setShowSendToSheetConfirm(true);
      }
      showToast(
        `Proforma ${numLabel} guardada en historial local. Confirma para enviarla al Sheet.`
      );
    } else {
      showToast(`Proforma ${numLabel} guardada en historial local.`);
    }
  };

  const registerNewProformaInSheet = useCallback(
    async (targetData: ProformaData) => {
      const tracedTarget = applyProformaTraceability(
        targetData,
        activeActorNameRef.current,
        'crear',
        'Registro en PROFORMAS',
        activeAuthSessionRef.current?.email
      );
      if (tracedTarget.clientProject.proyecto.trim()) {
        setSavedProjects(registerSavedProject(tracedTarget.clientProject.proyecto));
      }
      const currentTotals = computeProformaTotals(tracedTarget);
      const savedHistory = saveProformaToHistory(
        tracedTarget,
        currentTotals.total,
        {
          unsyncedLocal: !latestCloudConfigRef.current.webhookUrl.trim()
            ? true
            : undefined,
        }
      );
      setHistory(savedHistory);
      latestHistoryRef.current = savedHistory;
      setBitacoraEntries(
        appendBitacoraEntry({
          action: 'crear',
          actor: activeActorNameRef.current,
          actorEmail: activeAuthSessionRef.current?.email,
          targetType: 'proforma',
          targetId: tracedTarget.id,
          targetLabel: `Proforma ${formatProformaNumberLabel(tracedTarget)}`,
          detail: tracedTarget.clientProject.cliente || undefined,
        })
      );

      const currentCfg = latestCloudConfigRef.current;
      if (!currentCfg.webhookUrl.trim()) return;

      try {
        const res = await sendProformaToWebhook(
          currentCfg,
          tracedTarget,
          currentTotals,
          { overwrite: false }
        );
        const latestCfg = latestCloudConfigRef.current;
        const nextCfg: CloudSyncConfig = {
          ...latestCfg,
          lastSyncedAt: res.ok
            ? new Date().toISOString()
            : latestCfg.lastSyncedAt,
          lastStatus: res.ok ? 'ok' : 'error',
          lastMessage: res.message,
        };
        setCloudConfig(nextCfg);
        saveCloudConfig(nextCfg);

        if (res.ok && !res.bitacoraLogged) {
          void logSecurityBitacora({
            action: 'crear',
            targetType: 'proforma',
            targetId: tracedTarget.id,
            targetLabel: `Proforma ${formatProformaNumberLabel(tracedTarget)}`,
            detail: tracedTarget.clientProject.cliente || undefined,
            actorEmail: activeAuthSessionRef.current?.email,
            actorName: activeActorNameRef.current,
          });
        }

        if (res.ok) {
          const finalTargetData = applyServerDriveImageUrls(
            tracedTarget,
            res.serverProforma
          );
          const syncedHistory = saveProformaToHistory(
            finalTargetData,
            currentTotals.total,
            { syncedToSheet: true, unsyncedLocal: false }
          );
          setHistory(syncedHistory);
          latestHistoryRef.current = syncedHistory;
          if (
            latestIsProformaConfirmedRef.current &&
            latestProformaRef.current.id === finalTargetData.id
          ) {
            if (res.serverProforma) {
              patchImagesFromServerWithoutUndo(res.serverProforma);
              saveDraftProforma(
                applyServerDriveImageUrls(
                  latestProformaRef.current,
                  res.serverProforma
                )
              );
            }
            setSyncedBaselineForProforma(finalTargetData);
          }
          if (res.serverProforma || res.sentProforma || res.sentDatosJson) {
            const remoteData = res.serverProforma
              ? finalTargetData
              : res.sentProforma ?? finalTargetData;
            const remoteJson = res.serverProforma
              ? JSON.stringify(finalTargetData)
              : res.sentDatosJson ?? JSON.stringify(remoteData);
            const matchesRemote = (r: SavedProformaRecord) =>
              r.id === finalTargetData.id ||
              r.data?.id === finalTargetData.id ||
              (finalTargetData.consecutivo > 0 &&
                !isProformaDraft(r) &&
                Number(r.consecutivo) === Number(finalTargetData.consecutivo));
            const nextRemote = latestRemoteHistoryRef.current.some(matchesRemote)
              ? latestRemoteHistoryRef.current.map((r) =>
                  matchesRemote(r)
                    ? {
                        ...r,
                        savedAt: remoteData.updatedAt ?? new Date().toISOString(),
                        data: remoteData,
                        rawDatosJson: remoteJson,
                        total: currentTotals.total > 0 ? currentTotals.total : r.total,
                      }
                    : r
                )
              : [
                  {
                    id: finalTargetData.id,
                    consecutivo: finalTargetData.consecutivo,
                    isDraft: false,
                    savedAt: remoteData.updatedAt ?? new Date().toISOString(),
                    data: remoteData,
                    rawDatosJson: remoteJson,
                    total: currentTotals.total,
                    source: 'sheet' as const,
                    syncedToSheet: true,
                    unsyncedLocal: false,
                  },
                  ...latestRemoteHistoryRef.current,
                ];
            latestRemoteHistoryRef.current = nextRemote;
            setRemoteHistory(nextRemote);
            saveRemoteHistoryCache({
              records: nextRemote,
              syncedAt: new Date().toISOString(),
            });
          }
          if (!hasPendingPostSync()) {
            await syncHistoryFromSheetRef.current?.(true);
          }
        }
      } catch {
        // Si falla la red momentáneamente, queda guardada localmente hasta el siguiente respaldo
      }
    },
    [patchImagesFromServerWithoutUndo, setSyncedBaselineForProforma]
  );

  const executeNewProforma = async () => {
    const extraUsed =
      latestIsProformaConfirmedRef.current &&
      latestProformaRef.current.consecutivo > 0 &&
      hasProformaUserContent(latestProformaRef.current)
        ? latestProformaRef.current.consecutivo
        : undefined;
    const nextNum = await refreshRemoteAndComputeNextConsecutivo(extraUsed);

    const fresh = createInitialProforma(nextNum, true);
    fresh.isDraft = false;
    fresh.consecutivo = nextNum;
    fresh.draftCode = undefined;
    fresh.previousConsecutivo = undefined;
    fresh.company = loadSavedCompanyDefaults();
    fresh.bankAccount = loadSavedBankDefaults();
    fresh.signatures.representanteNombre =
      latestProformaRef.current.signatures.representanteNombre;

    setSessionAutoOverwrite(null);
    setSyncedBaselineForProforma(null);
    confirmActiveProforma();
    hasEditedSinceLoadRef.current = false;
    resetProforma(fresh);
    saveDraftProforma(fresh);
    setNextConsecutivoState(setNextConsecutivo(nextNum + 1));

    setShowNewQuoteConfirm(false);
    setActiveSection('editor');
    void registerNewProformaInSheet(fresh);
    showToast(
      `Nueva cotización Nº ${nextNum} iniciada y registrada en PROFORMAS.`
    );
  };

  const handleRequestNewProforma = () => {
    if (isProformaConfirmed && hasUnsavedProformaChanges(proforma, history)) {
      setShowNewQuoteConfirm(true);
      return;
    }
    void executeNewProforma();
  };

  const handleSaveAndStartNewProforma = async () => {
    await handleSaveToHistory();
    await executeNewProforma();
  };

  const handleSyncNextConsecutivo = async () => {
    if (!isProformaConfirmed) return;
    const nextNum = await refreshRemoteAndComputeNextConsecutivo();
    setNextConsecutivoState(setNextConsecutivo(nextNum + 1));
    hasEditedSinceLoadRef.current = true;
    updateProforma((prev) => ({
      ...prev,
      consecutivo: nextNum,
      isDraft: false,
      previousConsecutivo: undefined,
      draftCode: undefined,
    }));
    showToast(`Consecutivo sincronizado a Nº ${nextNum} desde PROFORMAS.`);
  };

  const handleRefreshDriveCatalog = useCallback(
    async (forceRefresh = false) => {
      const cfg = latestCloudConfigRef.current;
      if (!cfg.webhookUrl.trim()) {
        const msg =
          'Configura primero la URL de Google Apps Script (/exec) en Integración para listar PDFs de Drive.';
        setDriveCatalogError(msg);
        return null;
      }
      setIsLoadingDriveCatalog(true);
      setDriveCatalogError(null);
      try {
        const res = await fetchDrivePdfsFromAppsScript(cfg, { forceRefresh });
        setDriveCatalog(res);
        return res;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudieron consultar los PDFs de Google Drive.';
        setDriveCatalogError(msg);
        return null;
      } finally {
        setIsLoadingDriveCatalog(false);
      }
    },
    []
  );

  const handleLoadDriveSubfolder = useCallback(
    async (
      folderId: string,
      tipo: DriveCatalogTipo,
      folderName?: string
    ): Promise<void> => {
      const cfg = latestCloudConfigRef.current;
      if (!cfg.webhookUrl.trim()) return;
      setIsLoadingDriveCatalog(true);
      setDriveCatalogError(null);
      try {
        const subNode = await fetchDriveSubfolderFromAppsScript(
          cfg,
          folderId,
          tipo,
          folderName
        );
        setDriveCatalog((prev) => {
          const base: DrivePdfCatalogResult = prev ?? {
            proformasPdfs: [],
            operationalPdfs: [],
            proformasTree: {
              id: DRIVE_PROFORMAS_PDF_FOLDER_ID,
              name: 'Carpeta Drive',
              folders: [],
              files: [],
              hasLoadedChildren: false,
            },
            operativosTree: {
              id: DRIVE_OPERATIONAL_PDF_FOLDER_ID,
              name: 'Carpeta Drive',
              folders: [],
              files: [],
              hasLoadedChildren: false,
            },
          };
          if (tipo === 'proformas') {
            const nextTree = mergeDriveSubtreeNode(
              base.proformasTree,
              subNode.id,
              subNode
            );
            return {
              ...base,
              proformasTree: nextTree,
              proformasPdfs: mergeUniqueDrivePdfs([
                base.proformasPdfs,
                flattenDriveTreeFiles(nextTree),
              ]),
            };
          }
          const nextTree = mergeDriveSubtreeNode(
            base.operativosTree,
            subNode.id,
            subNode
          );
          return {
            ...base,
            operativosTree: nextTree,
            operationalPdfs: mergeUniqueDrivePdfs([
              base.operationalPdfs,
              flattenDriveTreeFiles(nextTree),
            ]),
          };
        });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la subcarpeta de Google Drive.';
        setDriveCatalogError(msg);
        showToast(msg, true);
      } finally {
        setIsLoadingDriveCatalog(false);
      }
    },
    [showToast]
  );

  const runPdfExportForData = useCallback(
    async (
      targetData: ProformaData,
      isActiveTarget: boolean,
      _promptPostPdfAction = false
    ) => {
      try {
        const targetTotals = computeProformaTotals(targetData);
        const result = await generateProformaPDF(
          targetData,
          targetTotals,
          mainLogo,
          Array.isArray(targetData.additionalLogos)
            ? targetData.additionalLogos
            : [],
          translationOptions,
          { skipLocalDownload: true }
        );
        if (isActiveTarget) {
          const savedAt = saveDraftProforma(targetData);
          if (savedAt) {
            setLastLocalSavedAt(savedAt);
            setAutosaveStatus('saved');
          }
        }
        const updatedHistory = saveProformaToHistory(
          targetData,
          targetTotals.total
        );
        setHistory(updatedHistory);
        latestHistoryRef.current = updatedHistory;
        const updatedNext = setNextConsecutivo(
          computeNextConsecutivoFromRecords(
            updatedHistory,
            latestRemoteHistoryRef.current
          )
        );
        setNextConsecutivoState(updatedNext);
        if (result.skippedExternalImages > 0) {
          showToast(
            `PDF "${result.fileName}" generado. Nota: ${result.skippedExternalImages} imagen(es) por enlace externo no pudieron incrustarse por permisos CORS del servidor (usa "Imprimir" o súbelas desde tu PC).`,
            true
          );
        } else {
          showToast(
            `PDF "${result.fileName}" listo para descargar en tu dispositivo.`
          );
        }
        setPdfExportModal({
          fileName: result.fileName,
          pdfBlob: result.pdfBlob ?? null,
          targetData,
          isActiveTarget,
          uploadedPdf: null,
        });
      } catch {
        showToast(
          'Ocurrió un error al generar el PDF. Intenta de nuevo.',
          true
        );
      }
    },
    [mainLogo, translationOptions, showToast, handleRefreshDriveCatalog]
  );

  const handleDownloadPDF = async (promptPostPdfAction = false) => {
    if (!isProformaConfirmed) {
      showToast(
        'Selecciona una proforma en PROFORMAS, crea una Nueva Cotización o importa un archivo (.json) antes de generar el PDF.',
        true
      );
      return;
    }
    await runPdfExportForData(proforma, true, promptPostPdfAction);
  };

  const handleDownloadRecordPDF = (record: SavedProformaRecord) => {
    const parsedFromDatosJson = record.rawDatosJson
      ? parseProformaFromJsonInput(record.rawDatosJson, record.consecutivo)
      : null;
    const recordData = normalizeProformaClientContact(
      parsedFromDatosJson ?? record.data
    );
    const matchesActive =
      isProformaConfirmed && proforma.id === recordData.id;

    void runPdfExportForData(recordData, matchesActive, false);
  };

  const clearActiveProformaSession = useCallback(
    (historyOverride?: SavedProformaRecord[]) => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
      clearDraftProforma();
      setLastLocalSavedAt(null);
      setAutosaveStatus('idle');
      hasEditedSinceLoadRef.current = false;
      setSessionAutoOverwrite(null);
      setSyncedBaselineForProforma(null);
      setActiveLinesWarning(null);
      setIsProformaConfirmed(false);
      latestIsProformaConfirmedRef.current = false;
      saveActiveProformaConfirmed(false);

      const effectiveHistory = historyOverride ?? latestHistoryRef.current;
      const nextNum = setNextConsecutivo(
        computeNextConsecutivoFromRecords(
          effectiveHistory,
          latestRemoteHistoryRef.current
        )
      );
      setNextConsecutivoState(nextNum);
      const fresh = createInitialProforma(nextNum, true);
      fresh.isDraft = false;
      fresh.company = loadSavedCompanyDefaults();
      fresh.bankAccount = loadSavedBankDefaults();
      fresh.signatures.representanteNombre =
        latestProformaRef.current.signatures.representanteNombre;
      resetProforma(fresh);
    },
    [resetProforma, setSyncedBaselineForProforma]
  );

  const sendActiveProformaToSheetAndSync = async ({
    overwrite,
    closeAfterSave,
  }: {
    overwrite: boolean;
    closeAfterSave: boolean;
  }) => {
    if (!latestIsProformaConfirmedRef.current || !cloudConfig.webhookUrl.trim())
      return;
    const rawActiveData = latestProformaRef.current;
    const remoteMatch = latestRemoteHistoryRef.current.find(
      (r) =>
        r.id === rawActiveData.id ||
        r.data?.id === rawActiveData.id ||
        (rawActiveData.consecutivo > 0 &&
          !isProformaDraft(r) &&
          Number(r.consecutivo) === Number(rawActiveData.consecutivo))
    );
    const mergedFollowUp = pickNewerSeguimiento(
      rawActiveData.seguimiento,
      remoteMatch ? getProformaFollowUpData(remoteMatch) : undefined
    );
    const activeDataBase: ProformaData = mergedFollowUp
      ? { ...rawActiveData, seguimiento: mergedFollowUp }
      : rawActiveData;
    const activeData: ProformaData = applyProformaTraceability(
      activeDataBase,
      activeActorNameRef.current,
      'sobrescribir',
      'Guardado en PROFORMAS',
      activeAuthSessionRef.current?.email
    );
    if (
      mergedFollowUp &&
      (Date.parse(mergedFollowUp.updatedAt ?? '') || 0) >
        (Date.parse(rawActiveData.seguimiento?.updatedAt ?? '') || 0)
    ) {
      patchSeguimientoWithoutUndo(mergedFollowUp);
    }
    const activeTotals = computeProformaTotals(activeData);
    const currentLabel = formatProformaNumberLabel(activeData);

    // Validar integridad del JSON de líneas antes de sobrescribir una proforma existente
    const sanitizedForValidation = sanitizeProformaForSheetDatosJson(activeData);
    const validation = validateProformaLinesJson(sanitizedForValidation, {
      requireNonEmptyForOverwrite: Boolean(remoteMatch || overwrite),
    });
    if (!validation.ok) {
      showToast(
        validation.error ||
          'El JSON de líneas no es válido o está truncado. No se sobrescribió la proforma en Google Sheets.',
        true
      );
      return;
    }

    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    isSendingToSheetRef.current = true;
    setIsSendingToSheet(true);
    if (closeAfterSave) {
      isClosingAndSavingRef.current = true;
      setIsClosingAndSaving(true);
    }

    try {
      const res = await sendProformaToWebhook(
        cloudConfig,
        activeData,
        activeTotals,
        {
          overwrite: true,
        }
      );

      const persistedData: ProformaData = applyServerDriveImageUrls(
        {
          ...activeData,
          isDraft: false,
          draftCode: undefined,
          previousConsecutivo: undefined,
        },
        res.ok ? res.serverProforma : undefined
      );

      if (res.ok && res.serverProforma && !closeAfterSave) {
        patchImagesFromServerWithoutUndo(res.serverProforma);
      }

      if (!closeAfterSave) {
        const savedAt = saveDraftProforma(persistedData);
        if (savedAt) {
          setLastLocalSavedAt(savedAt);
          setAutosaveStatus('saved');
        }
      }

      const updatedHistory = saveProformaToHistory(
        persistedData,
        activeTotals.total,
        {
          syncedToSheet: res.ok ? true : undefined,
          unsyncedLocal: res.ok ? false : undefined,
        }
      );
      setHistory(updatedHistory);
      latestHistoryRef.current = updatedHistory;
      const updatedNext = setNextConsecutivo(
        computeNextConsecutivoFromRecords(
          updatedHistory,
          latestRemoteHistoryRef.current
        )
      );
      setNextConsecutivoState(updatedNext);

      const latestCfg = latestCloudConfigRef.current;
      const nextCfg: CloudSyncConfig = {
        ...latestCfg,
        lastSyncedAt: res.ok
          ? new Date().toISOString()
          : latestCfg.lastSyncedAt,
        lastStatus: res.ok ? 'ok' : 'error',
        lastMessage: res.message,
      };
      setCloudConfig(nextCfg);
      saveCloudConfig(nextCfg);

      if (!res.ok) {
        showToast(
          closeAfterSave
            ? `Se guardó en el historial local, pero falló el envío al Sheet: ${res.message}`
            : res.message,
          true
        );
        return;
      }

      if (res.sentDatosJson || res.sentProforma) {
        const remotePayloadData = res.sentProforma ?? persistedData;
        const remoteRawJson =
          res.sentDatosJson ?? JSON.stringify(remotePayloadData);
        const matchesRemote = (r: SavedProformaRecord) =>
          r.id === persistedData.id ||
          r.data?.id === persistedData.id ||
          (persistedData.consecutivo > 0 &&
            !isProformaDraft(r) &&
            Number(r.consecutivo) === Number(persistedData.consecutivo));
        const hasRemoteMatch =
          latestRemoteHistoryRef.current.some(matchesRemote);
        const nextRemoteList = hasRemoteMatch
          ? latestRemoteHistoryRef.current.map((r) =>
              matchesRemote(r)
                ? {
                    ...r,
                    savedAt:
                      remotePayloadData.updatedAt ?? new Date().toISOString(),
                    data: remotePayloadData,
                    rawDatosJson: remoteRawJson,
                    total: activeTotals.total > 0 ? activeTotals.total : r.total,
                  }
                : r
            )
          : [
              {
                id: persistedData.id,
                consecutivo: persistedData.consecutivo,
                isDraft: false,
                savedAt:
                  remotePayloadData.updatedAt ?? new Date().toISOString(),
                total: activeTotals.total,
                data: remotePayloadData,
                rawDatosJson: remoteRawJson,
                source: 'sheet' as const,
                syncedToSheet: true,
                unsyncedLocal: false,
              },
              ...latestRemoteHistoryRef.current,
            ];
        latestRemoteHistoryRef.current = nextRemoteList;
        setRemoteHistory(nextRemoteList);
        saveRemoteHistoryCache({
          records: nextRemoteList,
          syncedAt: new Date().toISOString(),
        });
      }

      if (!res.bitacoraLogged) {
        void logSecurityBitacora({
          action: 'sobrescribir',
          targetType: 'proforma',
          targetId: persistedData.id,
          targetLabel: `Proforma ${formatProformaNumberLabel(persistedData)}`,
          detail: persistedData.clientProject.cliente || undefined,
          actorEmail: activeAuthSessionRef.current?.email,
          actorName: activeActorNameRef.current,
        });
      }
      setShowSendToSheetConfirm(false);
      setOverwriteSheetConfirm(null);
      setShowCloseQuoteConfirm(false);
      setPdfExportModal(null);

      if (closeAfterSave) {
        clearActiveProformaSession(updatedHistory);
      } else {
        setSyncedBaselineForProforma(persistedData);
        hasEditedSinceLoadRef.current = false;
      }

      if (!hasPendingPostSync()) {
        if (res.opaque) {
          window.setTimeout(() => {
            if (!hasPendingPostSync()) {
              void syncHistoryFromSheetRef.current?.(true);
            }
          }, 1200);
        } else {
          await syncHistoryFromSheetRef.current?.(true);
        }
      }

      if (closeAfterSave) {
        showToast(
          overwrite
            ? `Proforma ${currentLabel} sobrescrita en el Sheet PROFORMAS y cerrada.`
            : `Proforma ${currentLabel} guardada en el Sheet PROFORMAS y cerrada.`
        );
      } else {
        showToast(res.message, false);
      }
    } catch {
      showToast(
        closeAfterSave
          ? 'Se guardó en el historial local, pero ocurrió un error al enviar la proforma al Google Sheet.'
          : 'Ocurrió un error al enviar la proforma hacia Google Apps Script.',
        true
      );
    } finally {
      isSendingToSheetRef.current = false;
      isClosingAndSavingRef.current = false;
      setIsSendingToSheet(false);
      setIsClosingAndSaving(false);
    }
  };

  const runSilentSheetAutoBackup = useCallback(async () => {
    if (!latestIsAuthenticatedRef.current || !latestIsProformaConfirmedRef.current)
      return;
    const currentCfg = latestCloudConfigRef.current;
    if (!currentCfg.webhookUrl.trim()) return;
    if (
      isSendingToSheetRef.current ||
      isClosingAndSavingRef.current ||
      isAutoBackingUpSheetRef.current
    ) {
      return;
    }

    const snapshotRaw = latestProformaRef.current;
    if (!snapshotRaw || snapshotRaw.consecutivo <= 0) return;

    const remoteMatch = latestRemoteHistoryRef.current.find(
      (r) =>
        r.id === snapshotRaw.id ||
        r.data?.id === snapshotRaw.id ||
        (snapshotRaw.consecutivo > 0 &&
          !isProformaDraft(r) &&
          Number(r.consecutivo) === Number(snapshotRaw.consecutivo))
    );
    const mergedFollowUp = pickNewerSeguimiento(
      snapshotRaw.seguimiento,
      remoteMatch ? getProformaFollowUpData(remoteMatch) : undefined
    );
    if (
      mergedFollowUp &&
      (Date.parse(mergedFollowUp.updatedAt ?? '') || 0) >
        (Date.parse(snapshotRaw.seguimiento?.updatedAt ?? '') || 0)
    ) {
      patchSeguimientoWithoutUndo(mergedFollowUp);
    }

    const snapshotData: ProformaData = {
      ...snapshotRaw,
      ...(mergedFollowUp ? { seguimiento: mergedFollowUp } : {}),
      isDraft: false,
      draftCode: undefined,
      previousConsecutivo: undefined,
    };
    const tracedOverwrite = applyProformaTraceability(
      snapshotData,
      activeActorNameRef.current,
      'sobrescribir',
      'Actualización en PROFORMAS',
      activeAuthSessionRef.current?.email
    );
    const snapshotTotals = computeProformaTotals(tracedOverwrite);

    isAutoBackingUpSheetRef.current = true;
    try {
      const res = await sendProformaToWebhook(
        currentCfg,
        tracedOverwrite,
        snapshotTotals,
        { overwrite: true }
      );
      if (res.ok) {
        setBitacoraEntries(
          appendBitacoraEntry({
            action: 'sobrescribir',
            actor: activeActorNameRef.current,
            actorEmail: activeAuthSessionRef.current?.email,
            targetType: 'proforma',
            targetId: tracedOverwrite.id,
            targetLabel: `Proforma ${formatProformaNumberLabel(tracedOverwrite)}`,
            detail: tracedOverwrite.clientProject.cliente || undefined,
          })
        );
        if (!res.bitacoraLogged) {
          void logSecurityBitacora({
            action: 'sobrescribir',
            targetType: 'proforma',
            targetId: tracedOverwrite.id,
            targetLabel: `Proforma ${formatProformaNumberLabel(tracedOverwrite)}`,
            detail: tracedOverwrite.clientProject.cliente || undefined,
            actorEmail: activeAuthSessionRef.current?.email,
            actorName: activeActorNameRef.current,
          });
        }
      }

      const latestCfg = latestCloudConfigRef.current;
      const nextCfg: CloudSyncConfig = {
        ...latestCfg,
        lastSyncedAt: res.ok
          ? new Date().toISOString()
          : latestCfg.lastSyncedAt,
        lastStatus: res.ok ? 'ok' : 'error',
        lastMessage: res.message,
      };
      setCloudConfig(nextCfg);
      saveCloudConfig(nextCfg);

      if (res.ok) {
        const finalSnapshotData = applyServerDriveImageUrls(
          tracedOverwrite,
          res.serverProforma
        );
        if (
          res.serverProforma &&
          latestIsProformaConfirmedRef.current &&
          latestProformaRef.current.id === finalSnapshotData.id
        ) {
          patchImagesFromServerWithoutUndo(res.serverProforma);
          saveDraftProforma(
            applyServerDriveImageUrls(
              latestProformaRef.current,
              res.serverProforma
            )
          );
        }
        setSyncedBaselineForProforma(finalSnapshotData);
        const updatedHistory = saveProformaToHistory(
          finalSnapshotData,
          snapshotTotals.total,
          {
            syncedToSheet: true,
            unsyncedLocal: false,
          }
        );
        setHistory(updatedHistory);
        latestHistoryRef.current = updatedHistory;
        const updatedNext = setNextConsecutivo(
          computeNextConsecutivoFromRecords(
            updatedHistory,
            latestRemoteHistoryRef.current
          )
        );
        setNextConsecutivoState(updatedNext);
        if (!hasPendingPostSync()) {
          if (res.opaque) {
            window.setTimeout(() => {
              if (!hasPendingPostSync()) {
                void syncHistoryFromSheetRef.current?.(true, { background: true });
              }
            }, 1200);
          } else {
            await syncHistoryFromSheetRef.current?.(true, { background: true });
          }
        }
      }
    } catch {
      // Respaldo periódico silencioso sin interrumpir la edición
    } finally {
      isAutoBackingUpSheetRef.current = false;
    }
  }, [
    patchImagesFromServerWithoutUndo,
    patchSeguimientoWithoutUndo,
    setSyncedBaselineForProforma,
  ]);

  // Respaldo automático periódico al Google Sheet de PROFORMAS cada 5 minutos mientras haya una proforma activa/confirmada
  useEffect(() => {
    if (
      !authState.isAuthenticated ||
      !isProformaConfirmed ||
      !cloudConfig.webhookUrl.trim()
    ) {
      return;
    }
    const timerId = window.setInterval(() => {
      void runSilentSheetAutoBackup();
    }, SHEET_AUTO_BACKUP_INTERVAL_MS);
    return () => window.clearInterval(timerId);
  }, [
    authState.isAuthenticated,
    isProformaConfirmed,
    cloudConfig.webhookUrl,
    proforma.id,
    runSilentSheetAutoBackup,
  ]);

  const handleWorkingBarSave = async () => {
    if (!isProformaConfirmed || isSendingToSheet || isClosingAndSaving) return;

    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    const savedAt = saveDraftProforma(proforma);
    if (savedAt) {
      setLastLocalSavedAt(savedAt);
      setAutosaveStatus('saved');
    }

    const updatedHistory = saveProformaToHistory(proforma, totals.total, {
      unsyncedLocal: !cloudConfig.webhookUrl.trim() ? true : undefined,
    });
    setHistory(updatedHistory);
    latestHistoryRef.current = updatedHistory;
    const updatedNext = setNextConsecutivo(
      computeNextConsecutivoFromRecords(
        updatedHistory,
        latestRemoteHistoryRef.current
      )
    );
    setNextConsecutivoState(updatedNext);

    const numLabel = formatProformaNumberLabel(proforma);
    if (!cloudConfig.webhookUrl.trim()) {
      setSyncedBaselineForProforma(proforma);
      hasEditedSinceLoadRef.current = false;
      showToast(
        `Proforma ${numLabel} guardada en historial local (configura Integración para sincronizar con el Sheet).`
      );
      return;
    }

    if (isSessionAutoOverwriteEnabled) {
      await sendActiveProformaToSheetAndSync({
        overwrite: true,
        closeAfterSave: false,
      });
      return;
    }

    const existingSheetRecord = findExistingSheetProforma(proforma);
    if (existingSheetRecord) {
      setOverwriteModalTab('table');
      setOverwriteSheetConfirm({
        existingRecord: existingSheetRecord,
        closeAfterSave: false,
      });
      return;
    }

    await sendActiveProformaToSheetAndSync({
      overwrite: false,
      closeAfterSave: false,
    });
  };

  const handleSendProformaToSheet = () => {
    if (!isProformaConfirmed) {
      showToast(
        'Selecciona una proforma en PROFORMAS, crea una Nueva Cotización o importa un archivo (.json) antes de enviarla al Sheet.',
        true
      );
      return;
    }
    if (!cloudConfig.webhookUrl.trim()) {
      showToast(
        'Falta configurar la URL de Google Apps Script (/exec) en la pestaña Integración antes de enviar la proforma al Google Sheet.',
        true
      );
      return;
    }

    if (isSessionAutoOverwriteEnabled) {
      void sendActiveProformaToSheetAndSync({
        overwrite: true,
        closeAfterSave: false,
      });
      return;
    }

    const existingSheetRecord = findExistingSheetProforma(proforma);
    if (existingSheetRecord) {
      setOverwriteModalTab('table');
      setOverwriteSheetConfirm({
        existingRecord: existingSheetRecord,
        closeAfterSave: false,
      });
      return;
    }

    setShowSendToSheetConfirm(true);
  };

  const executeSendProformaToSheet = async () => {
    setShowSendToSheetConfirm(false);
    await sendActiveProformaToSheetAndSync({
      overwrite: false,
      closeAfterSave: false,
    });
  };

  const executeOverwriteSendToSheet = async () => {
    if (!overwriteSheetConfirm) return;
    const { closeAfterSave } = overwriteSheetConfirm;
    await sendActiveProformaToSheetAndSync({
      overwrite: true,
      closeAfterSave,
    });
  };

  const handleSaveAndCloseQuote = async () => {
    if (!isProformaConfirmed || isClosingAndSaving || isSendingToSheet) return;
    const currentLabel = formatProformaNumberLabel(proforma);

    if (cloudConfig.webhookUrl.trim()) {
      if (isSessionAutoOverwriteEnabled) {
        await sendActiveProformaToSheetAndSync({
          overwrite: true,
          closeAfterSave: true,
        });
        return;
      }

      const existingSheetRecord = findExistingSheetProforma(proforma);
      if (existingSheetRecord) {
        setShowCloseQuoteConfirm(false);
        setPdfExportModal(null);
        setOverwriteModalTab('table');
        setOverwriteSheetConfirm({
          existingRecord: existingSheetRecord,
          closeAfterSave: true,
        });
        return;
      }

      await sendActiveProformaToSheetAndSync({
        overwrite: false,
        closeAfterSave: true,
      });
      setPdfExportModal(null);
      return;
    }

    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    const updatedHistory = saveProformaToHistory(proforma, totals.total);
    setHistory(updatedHistory);
    latestHistoryRef.current = updatedHistory;

    setShowCloseQuoteConfirm(false);
    setPdfExportModal(null);
    clearActiveProformaSession(updatedHistory);
    showToast(
      `Proforma ${currentLabel} guardada en historial local y cerrada.`
    );
  };

  const hasPendingSheetChangesForClose = useCallback(
    (current: ProformaData): boolean => {
      const currentSerialized = serializeForDiff(
        normalizeProformaClientContact(current)
      );

      const baseline = lastSheetBaselineRef.current;
      if (
        baseline &&
        (baseline.id === current.id ||
          (current.consecutivo > 0 &&
            baseline.consecutivo === current.consecutivo))
      ) {
        return currentSerialized !== baseline.serialized;
      }

      const existingSheet = findExistingSheetProforma(current);
      if (existingSheet) {
        const sheetData = existingSheet.rawDatosJson
          ? parseProformaFromJsonInput(
              existingSheet.rawDatosJson,
              existingSheet.consecutivo
            )
          : null;
        const baselineData = normalizeProformaClientContact(
          sheetData ?? existingSheet.data
        );
        return currentSerialized !== serializeForDiff(baselineData);
      }

      if (!cloudConfig.webhookUrl.trim()) {
        return hasUnsavedProformaChanges(current, history);
      }

      return hasProformaUserContent(current) || hasEditedSinceLoadRef.current;
    },
    [cloudConfig.webhookUrl, findExistingSheetProforma, history]
  );

  const handleRequestCloseQuote = () => {
    if (!isProformaConfirmed || isSendingToSheet || isClosingAndSaving) return;
    if (hasPendingSheetChangesForClose(proforma)) {
      setShowCloseQuoteConfirm(true);
      return;
    }
    const currentLabel = formatProformaNumberLabel(proforma);
    clearActiveProformaSession();
    showToast(`Proforma ${currentLabel} cerrada.`);
  };

  const handleCloseWithoutSaving = () => {
    if (!isProformaConfirmed || isSendingToSheet || isClosingAndSaving) return;
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    const currentLabel = formatProformaNumberLabel(proforma);
    const existingSheet = findExistingSheetProforma(proforma);
    const currentLocal = latestHistoryRef.current;

    const matchesActiveProforma = (rec: SavedProformaRecord) =>
      rec.id === proforma.id ||
      (proforma.consecutivo > 0 &&
        !isProformaDraft(rec) &&
        Number(rec.consecutivo) === Number(proforma.consecutivo));

    let nextHistory = currentLocal;
    if (existingSheet) {
      const parsedSheet = existingSheet.rawDatosJson
        ? parseProformaFromJsonInput(
            existingSheet.rawDatosJson,
            existingSheet.consecutivo
          )
        : null;
      const sheetSnapshotData = normalizeProformaClientContact(
        parsedSheet ?? existingSheet.data
      );
      const sheetTotals = computeProformaTotals(sheetSnapshotData);
      const restoredRecord: SavedProformaRecord = {
        ...existingSheet,
        source: 'local',
        data: sheetSnapshotData,
        total: sheetTotals.total > 0 ? sheetTotals.total : existingSheet.total,
        syncedToSheet: true,
        unsyncedLocal: false,
      };
      const withoutDiscarded = currentLocal.filter(
        (rec) => !matchesActiveProforma(rec)
      );
      nextHistory = saveLocalHistoryList([restoredRecord, ...withoutDiscarded]);
      setHistory(nextHistory);
      latestHistoryRef.current = nextHistory;
    } else if (lastSheetBaselineRef.current === null) {
      const withoutAutosaved = currentLocal.filter(
        (rec) => !matchesActiveProforma(rec)
      );
      if (withoutAutosaved.length !== currentLocal.length) {
        nextHistory = saveLocalHistoryList(withoutAutosaved);
        setHistory(nextHistory);
        latestHistoryRef.current = nextHistory;
      }
    }

    setShowCloseQuoteConfirm(false);
    setPdfExportModal(null);
    clearActiveProformaSession(nextHistory);
    showToast(
      `Cotización ${currentLabel} cerrada sin guardar cambios recientes.`
    );
  };

  const handleUpdateProformaFollowUp = useCallback(
    async (
      record: SavedProformaRecord,
      nextFollowUp: ProformaFollowUpData
    ) => {
      const recordKey =
        record.consecutivo > 0
          ? `num:${record.consecutivo}`
          : `id:${record.id}`;
      setSavingFollowUpKey(recordKey);
      try {
        const parsedFromDatosJson = record.rawDatosJson
          ? parseProformaFromJsonInput(
              record.rawDatosJson,
              record.consecutivo
            )
          : null;
        const baseData = normalizeProformaClientContact(
          JSON.parse(
            JSON.stringify(parsedFromDatosJson ?? record.data)
          ) as ProformaData
        );
        const resolvedConsec =
          baseData.consecutivo > 0
            ? baseData.consecutivo
            : record.consecutivo > 0
              ? record.consecutivo
              : 0;
        const nowIso = new Date().toISOString();
        const stampedFollowUp: ProformaFollowUpData = {
          ...nextFollowUp,
          updatedAt: nowIso,
        };
        const updatedData: ProformaData = {
          ...baseData,
          consecutivo: resolvedConsec,
          isDraft: false,
          draftCode: undefined,
          previousConsecutivo: undefined,
          seguimiento: stampedFollowUp,
          updatedAt: nowIso,
        };
        const updatedTotals = computeProformaTotals(updatedData);
        const serializedJson = JSON.stringify(updatedData);

        recentFollowUpWritesRef.current[recordKey] = {
          updatedAt: nowIso,
          followUp: stampedFollowUp,
          recordedAtMs: Date.now(),
        };
        recentFollowUpWritesRef.current[`id:${updatedData.id}`] = {
          updatedAt: nowIso,
          followUp: stampedFollowUp,
          recordedAtMs: Date.now(),
        };

        const matchesRecord = (r: SavedProformaRecord) =>
          r.id === updatedData.id ||
          r.id === record.id ||
          (resolvedConsec > 0 &&
            !isProformaDraft(r) &&
            Number(r.consecutivo) === resolvedConsec);

        const updatedRemoteList = latestRemoteHistoryRef.current.map((r) =>
          matchesRecord(r)
            ? {
                ...r,
                savedAt: nowIso,
                data: updatedData,
                rawDatosJson: serializedJson,
                total: updatedTotals.total > 0 ? updatedTotals.total : r.total,
              }
            : r
        );
        latestRemoteHistoryRef.current = updatedRemoteList;
        setRemoteHistory(updatedRemoteList);
        saveRemoteHistoryCache({
          records: updatedRemoteList,
          syncedAt: lastRemoteHistorySyncAt,
        });

        const currentActive = latestProformaRef.current;
        if (
          latestIsProformaConfirmedRef.current &&
          (currentActive.id === updatedData.id ||
            currentActive.id === record.id ||
            (resolvedConsec > 0 && currentActive.consecutivo === resolvedConsec))
        ) {
          patchSeguimientoWithoutUndo(stampedFollowUp);
          saveDraftProforma({
            ...currentActive,
            seguimiento: stampedFollowUp,
          });
        }

        const currentCfg = latestCloudConfigRef.current;
        if (currentCfg.webhookUrl.trim()) {
          const updatedLocalPre = saveProformaToHistory(
            updatedData,
            updatedTotals.total,
            { unsyncedLocal: true }
          );
          setHistory(updatedLocalPre);
          latestHistoryRef.current = updatedLocalPre;

          const res = await sendProformaToWebhook(
            currentCfg,
            updatedData,
            updatedTotals,
            { overwrite: true }
          );

          const latestCfg = latestCloudConfigRef.current;
          const nextCfg: CloudSyncConfig = {
            ...latestCfg,
            lastSyncedAt: res.ok
              ? new Date().toISOString()
              : latestCfg.lastSyncedAt,
            lastStatus: res.ok ? 'ok' : 'error',
            lastMessage: res.message,
          };
          setCloudConfig(nextCfg);
          saveCloudConfig(nextCfg);

          if (res.ok) {
            const latestRecentWrite =
              recentFollowUpWritesRef.current[recordKey] ??
              recentFollowUpWritesRef.current[`id:${updatedData.id}`];
            const newerFollowUp = pickNewerSeguimiento(
              stampedFollowUp,
              latestRecentWrite?.followUp
            );
            const mergedUpdatedData: ProformaData =
              newerFollowUp &&
              (Date.parse(newerFollowUp.updatedAt ?? '') || 0) >
                (Date.parse(nowIso) || 0)
                ? {
                    ...updatedData,
                    seguimiento: newerFollowUp,
                    updatedAt: newerFollowUp.updatedAt ?? updatedData.updatedAt,
                  }
                : updatedData;

            const finalFollowUpData = applyServerDriveImageUrls(
              mergedUpdatedData,
              res.serverProforma
            );

            if (res.serverProforma) {
              const activeAfterPost = latestProformaRef.current;
              if (
                latestIsProformaConfirmedRef.current &&
                (activeAfterPost.id === finalFollowUpData.id ||
                  activeAfterPost.id === record.id ||
                  (resolvedConsec > 0 &&
                    activeAfterPost.consecutivo === resolvedConsec))
              ) {
                patchImagesFromServerWithoutUndo(res.serverProforma);
                saveDraftProforma(
                  applyServerDriveImageUrls(activeAfterPost, res.serverProforma)
                );
              }
            }

            if (res.sentDatosJson || res.sentProforma || res.serverProforma) {
              const baseRemotePayload = res.serverProforma
                ? finalFollowUpData
                : res.sentProforma ?? finalFollowUpData;
              const remotePayloadData: ProformaData =
                finalFollowUpData.seguimiento &&
                (Date.parse(finalFollowUpData.seguimiento.updatedAt ?? '') || 0) >
                  (Date.parse(baseRemotePayload.seguimiento?.updatedAt ?? '') || 0)
                  ? {
                      ...baseRemotePayload,
                      seguimiento: finalFollowUpData.seguimiento,
                    }
                  : baseRemotePayload;
              const remoteRawJson =
                remotePayloadData !== res.sentProforma || res.serverProforma
                  ? JSON.stringify(remotePayloadData)
                  : res.sentDatosJson ?? serializedJson;
              const refreshedRemoteList = latestRemoteHistoryRef.current.map(
                (r) =>
                  matchesRecord(r)
                    ? {
                        ...r,
                        savedAt: remotePayloadData.seguimiento?.updatedAt ?? nowIso,
                        data: remotePayloadData,
                        rawDatosJson: remoteRawJson,
                        total:
                          updatedTotals.total > 0
                            ? updatedTotals.total
                            : r.total,
                      }
                    : r
              );
              latestRemoteHistoryRef.current = refreshedRemoteList;
              setRemoteHistory(refreshedRemoteList);
              saveRemoteHistoryCache({
                records: refreshedRemoteList,
                syncedAt: new Date().toISOString(),
              });
            }

            const updatedLocalPost = saveProformaToHistory(
              finalFollowUpData,
              updatedTotals.total,
              { syncedToSheet: true, unsyncedLocal: false }
            );
            setHistory(updatedLocalPost);
            latestHistoryRef.current = updatedLocalPost;

            if (!hasPendingPostSync()) {
              if (res.opaque) {
                window.setTimeout(() => {
                  if (!hasPendingPostSync()) {
                    void syncHistoryFromSheetRef.current?.(true);
                  }
                }, 1200);
              } else {
                await syncHistoryFromSheetRef.current?.(true);
              }
            }

            showToast(
              `Seguimiento de ${formatProformaNumberLabel(finalFollowUpData)} guardado en el Sheet PROFORMAS.`
            );
          } else {
            showToast(
              `Seguimiento guardado localmente, pero falló la actualización en Sheet: ${res.message}`,
              true
            );
          }
        } else {
          const updatedLocal = saveProformaToHistory(
            updatedData,
            updatedTotals.total,
            { unsyncedLocal: true }
          );
          setHistory(updatedLocal);
          latestHistoryRef.current = updatedLocal;
          showToast(
            `Seguimiento de ${formatProformaNumberLabel(updatedData)} guardado localmente.`
          );
        }
      } finally {
        setSavingFollowUpKey(null);
      }
    },
      [
        lastRemoteHistorySyncAt,
        patchImagesFromServerWithoutUndo,
        patchSeguimientoWithoutUndo,
        showToast,
      ]
    );

  const handleUpdateProformaFollowUpBatch = useCallback(
    async (
      updates: Array<{
        record: SavedProformaRecord;
        nextFollowUp: ProformaFollowUpData;
      }>,
      toastMessage?: string
    ) => {
      if (updates.length === 0) return;
      if (updates.length === 1) {
        await handleUpdateProformaFollowUp(
          updates[0].record,
          updates[0].nextFollowUp
        );
        return;
      }

      const firstRec = updates[0].record;
      const firstKey =
        firstRec.consecutivo > 0
          ? `num:${firstRec.consecutivo}`
          : `id:${firstRec.id}`;
      setSavingFollowUpKey(firstKey);
      try {
        const nowIso = new Date().toISOString();
        const prepared = updates.map(({ record, nextFollowUp }) => {
          const parsedFromDatosJson = record.rawDatosJson
            ? parseProformaFromJsonInput(
                record.rawDatosJson,
                record.consecutivo
              )
            : null;
          const baseData = normalizeProformaClientContact(
            JSON.parse(
              JSON.stringify(parsedFromDatosJson ?? record.data)
            ) as ProformaData
          );
          const resolvedConsec =
            baseData.consecutivo > 0
              ? baseData.consecutivo
              : record.consecutivo > 0
                ? record.consecutivo
                : 0;
          const stampedFollowUp: ProformaFollowUpData = {
            ...nextFollowUp,
            updatedAt: nowIso,
          };
          const updatedData: ProformaData = {
            ...baseData,
            consecutivo: resolvedConsec,
            isDraft: false,
            draftCode: undefined,
            previousConsecutivo: undefined,
            seguimiento: stampedFollowUp,
            updatedAt: nowIso,
          };
          const updatedTotals = computeProformaTotals(updatedData);
          const serializedJson = JSON.stringify(updatedData);
          const recordKey =
            resolvedConsec > 0 ? `num:${resolvedConsec}` : `id:${updatedData.id}`;

          recentFollowUpWritesRef.current[recordKey] = {
            updatedAt: nowIso,
            followUp: stampedFollowUp,
            recordedAtMs: Date.now(),
          };
          recentFollowUpWritesRef.current[`id:${updatedData.id}`] = {
            updatedAt: nowIso,
            followUp: stampedFollowUp,
            recordedAtMs: Date.now(),
          };

          return {
            record,
            recordKey,
            resolvedConsec,
            stampedFollowUp,
            updatedData,
            updatedTotals,
            serializedJson,
          };
        });

        let nextRemoteList = [...latestRemoteHistoryRef.current];
        const currentActive = latestProformaRef.current;

        prepared.forEach((entry) => {
          const matchesEntry = (r: SavedProformaRecord) =>
            r.id === entry.updatedData.id ||
            r.id === entry.record.id ||
            (entry.resolvedConsec > 0 &&
              !isProformaDraft(r) &&
              Number(r.consecutivo) === entry.resolvedConsec);

          nextRemoteList = nextRemoteList.map((r) =>
            matchesEntry(r)
              ? {
                  ...r,
                  savedAt: nowIso,
                  data: entry.updatedData,
                  rawDatosJson: entry.serializedJson,
                  total:
                    entry.updatedTotals.total > 0
                      ? entry.updatedTotals.total
                      : r.total,
                }
              : r
          );

          if (
            latestIsProformaConfirmedRef.current &&
            (currentActive.id === entry.updatedData.id ||
              currentActive.id === entry.record.id ||
              (entry.resolvedConsec > 0 &&
                currentActive.consecutivo === entry.resolvedConsec))
          ) {
            patchSeguimientoWithoutUndo(entry.stampedFollowUp);
            saveDraftProforma({
              ...currentActive,
              seguimiento: entry.stampedFollowUp,
            });
          }
        });

        latestRemoteHistoryRef.current = nextRemoteList;
        setRemoteHistory(nextRemoteList);
        saveRemoteHistoryCache({
          records: nextRemoteList,
          syncedAt: lastRemoteHistorySyncAt,
        });

        const currentCfg = latestCloudConfigRef.current;
        if (currentCfg.webhookUrl.trim()) {
          let allOk = true;
          let lastErrorMsg = '';
          let anyOpaque = false;

          for (const entry of prepared) {
            const preList = saveProformaToHistory(
              entry.updatedData,
              entry.updatedTotals.total,
              { unsyncedLocal: true }
            );
            setHistory(preList);
            latestHistoryRef.current = preList;

            const res = await sendProformaToWebhook(
              currentCfg,
              entry.updatedData,
              entry.updatedTotals,
              { overwrite: true }
            );
            if (!res.ok) {
              allOk = false;
              lastErrorMsg = res.message;
            } else {
              if (res.opaque) anyOpaque = true;
              const finalData = applyServerDriveImageUrls(
                entry.updatedData,
                res.serverProforma
              );
              const postList = saveProformaToHistory(
                finalData,
                entry.updatedTotals.total,
                { syncedToSheet: true, unsyncedLocal: false }
              );
              setHistory(postList);
              latestHistoryRef.current = postList;
            }
          }

          const latestCfg = latestCloudConfigRef.current;
          const nextCfg: CloudSyncConfig = {
            ...latestCfg,
            lastSyncedAt: allOk ? new Date().toISOString() : latestCfg.lastSyncedAt,
            lastStatus: allOk ? 'ok' : 'error',
            lastMessage: allOk
              ? toastMessage ?? `Seguimiento de ${prepared.length} proformas actualizado.`
              : lastErrorMsg,
          };
          setCloudConfig(nextCfg);
          saveCloudConfig(nextCfg);

          if (allOk) {
            if (!hasPendingPostSync()) {
              if (anyOpaque) {
                window.setTimeout(() => {
                  if (!hasPendingPostSync()) {
                    void syncHistoryFromSheetRef.current?.(true);
                  }
                }, 1200);
              } else {
                await syncHistoryFromSheetRef.current?.(true);
              }
            }
            showToast(
              toastMessage ??
                `Seguimiento de ${prepared.length} proformas actualizado en PROFORMAS.`
            );
          } else {
            showToast(
              `Actualización guardada localmente; algunas proformas no se sincronizaron: ${lastErrorMsg}`,
              true
            );
          }
        } else {
          prepared.forEach((entry) => {
            const updatedLocal = saveProformaToHistory(
              entry.updatedData,
              entry.updatedTotals.total,
              { unsyncedLocal: true }
            );
            setHistory(updatedLocal);
            latestHistoryRef.current = updatedLocal;
          });
          showToast(
            toastMessage ??
              `Seguimiento de ${prepared.length} proformas guardado localmente.`
          );
        }
      } finally {
        setSavingFollowUpKey(null);
      }
    },
    [
      handleUpdateProformaFollowUp,
      lastRemoteHistorySyncAt,
      patchSeguimientoWithoutUndo,
      showToast,
    ]
  );

  const handleFetchDrivePdfs = useCallback(async (): Promise<DrivePdfCatalogResult> => {
    const res = await handleRefreshDriveCatalog();
    if (!res) {
      throw new Error(
        'No se pudieron consultar los PDFs de Google Drive desde Apps Script.'
      );
    }
    return res;
  }, [handleRefreshDriveCatalog]);

  const handleUploadPdfToDrive = useCallback(
    async ({
      fileName,
      folderId,
      folderName,
      note,
    }: {
      fileName: string;
      folderId: string;
      folderName: string;
      note: string;
    }) => {
      const driveUploadTemporarilyLocked = true;
      if (driveUploadTemporarilyLocked) {
        showToast(
          'El guardado directo de PDFs en Google Drive está bloqueado temporalmente por ahora.',
          true
        );
        return;
      }
      if (!pdfExportModal?.pdfBlob) {
        showToast('No hay archivo PDF generado para subir a Google Drive.', true);
        return;
      }
      const cfg = latestCloudConfigRef.current;
      if (!cfg.webhookUrl.trim()) {
        showToast(
          'Configura primero la URL de Google Apps Script (/exec) en Integración.',
          true
        );
        return;
      }
      setIsUploadingPdfToDrive(true);
      try {
        const res = await uploadPdfToDriveViaAppsScript(cfg, {
          pdfBlob: pdfExportModal.pdfBlob,
          fileName,
          folderId,
          tipo: 'proformas',
          consecutivo: pdfExportModal.targetData.consecutivo,
          proformaId: pdfExportModal.targetData.id,
          note,
        });
        if (!res.ok) {
          showToast(res.message, true);
          return;
        }

        const uploaded = res.file;
        if (uploaded) {
          const cleanNote = note.trim().slice(0, 160);
          const lightPdf: DrivePdfRef = {
            id: uploaded.id,
            name: uploaded.name,
            previewUrl: uploaded.previewUrl,
            ...(uploaded.viewUrl ? { viewUrl: uploaded.viewUrl } : {}),
            ...(cleanNote
              ? { note: cleanNote }
              : uploaded.note
                ? { note: uploaded.note }
                : {}),
          };

          setDriveCatalog((prev) => {
            const base: DrivePdfCatalogResult = prev ?? {
              proformasPdfs: [],
              operationalPdfs: [],
              proformasTree: {
                id: DRIVE_PROFORMAS_PDF_FOLDER_ID,
                name: 'Carpeta Drive',
                folders: [],
                files: [],
                hasLoadedChildren: true,
              },
              operativosTree: {
                id: DRIVE_OPERATIONAL_PDF_FOLDER_ID,
                name: 'Carpeta Drive',
                folders: [],
                files: [],
                hasLoadedChildren: false,
              },
            };
            const nextTree = insertDriveFileIntoFolderNode(
              base.proformasTree,
              folderId || DRIVE_PROFORMAS_PDF_FOLDER_ID,
              lightPdf
            );
            return {
              ...base,
              proformasTree: nextTree,
              proformasPdfs: mergeUniqueDrivePdfs([
                [lightPdf],
                base.proformasPdfs,
                flattenDriveTreeFiles(nextTree),
              ]),
            };
          });

          // Vincular automáticamente a la proforma en Datos_JSON y Sheet
          const target = pdfExportModal.targetData;
          const activeMatch =
            pdfExportModal.isActiveTarget &&
            latestIsProformaConfirmedRef.current &&
            (latestProformaRef.current.id === target.id ||
              (target.consecutivo > 0 &&
                latestProformaRef.current.consecutivo === target.consecutivo));
          const latestDataSource = activeMatch ? latestProformaRef.current : target;
          const prevFollow = latestDataSource.seguimiento;
          const existingPdfs = prevFollow?.proformaPdfs ?? [];
          const nextPdfs = [
            lightPdf,
            ...existingPdfs.filter((p) => p.id !== lightPdf.id),
          ];
          const nextFollowUp: ProformaFollowUpData = {
            stage: prevFollow?.stage ?? 'Cotizada',
            notes: prevFollow?.notes ?? [],
            reminders: prevFollow?.reminders ?? [],
            actions: prevFollow?.actions ?? [],
            ...(prevFollow?.groupId ? { groupId: prevFollow.groupId } : {}),
            ...(prevFollow?.groupName ? { groupName: prevFollow.groupName } : {}),
            proformaPdfs: nextPdfs,
            operationalSections: prevFollow?.operationalSections ?? [],
            isDefinitive: prevFollow?.isDefinitive !== false,
            updatedAt: new Date().toISOString(),
          };

          const recordToSave: SavedProformaRecord = {
            id: latestDataSource.id,
            consecutivo: latestDataSource.consecutivo,
            savedAt: nextFollowUp.updatedAt ?? new Date().toISOString(),
            total: computeProformaTotals(latestDataSource).total,
            data: latestDataSource,
          };

          await handleUpdateProformaFollowUp(recordToSave, nextFollowUp);

          setPdfExportModal((prev) =>
            prev
              ? {
                  ...prev,
                  fileName: lightPdf.name,
                  uploadedPdf: lightPdf,
                  targetData: {
                    ...latestDataSource,
                    seguimiento: nextFollowUp,
                  },
                }
              : null
          );
          showToast(
            `PDF "${lightPdf.name}" guardado en Drive (${folderName}) y vinculado a la proforma.`
          );
        } else {
          await handleRefreshDriveCatalog();
          showToast(res.message);
        }
      } catch {
        showToast('Ocurrió un error al subir el PDF a Google Drive.', true);
      } finally {
        setIsUploadingPdfToDrive(false);
      }
    },
    [
      pdfExportModal,
      handleRefreshDriveCatalog,
      handleUpdateProformaFollowUp,
      showToast,
    ]
  );

  const handleChangeVisualReferenceSize = useCallback(
    (refId: string, nextSize: VisualReferenceSize) => {
      if (!latestIsProformaConfirmedRef.current) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => ({
        ...prev,
        visualReferences: (prev.visualReferences ?? []).map((item) =>
          item.id === refId
            ? {
                ...item,
                size: nextSize,
                customWidthPct: undefined,
                customHeightPx: undefined,
              }
            : item
        ),
      }));
    },
    [updateProforma]
  );

  const handleUpdateVisualReference = useCallback(
    (refId: string, patch: Partial<VisualReferenceItem>) => {
      if (!latestIsProformaConfirmedRef.current) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => ({
        ...prev,
        visualReferences: (prev.visualReferences ?? []).map((item) =>
          item.id === refId ? { ...item, ...patch } : item
        ),
      }));
    },
    [updateProforma]
  );

  const handleChangeTableColumnWidths = useCallback(
    (proformaType: ProformaType, widths: TableColumnWidths) => {
      if (!latestIsProformaConfirmedRef.current) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => {
        const nextByType = { ...(prev.tableColumnWidthsByType ?? {}) };
        if (Object.keys(widths).length === 0) {
          delete nextByType[proformaType];
        } else {
          nextByType[proformaType] = widths;
        }
        return {
          ...prev,
          tableColumnWidthsByType: nextByType,
        };
      });
    },
    [updateProforma]
  );

  const handleToggleProductCellMerge = useCallback(
    (itemId: string, col: ProductMergeableColumn) => {
      if (!latestIsProformaConfirmedRef.current) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => {
        const targetIdx = prev.items.findIndex((it) => it.id === itemId);
        if (targetIdx <= 0) return prev;
        const target = prev.items[targetIdx];
        const nextMap = { ...(target.mergedWithPrev ?? {}) };
        if (nextMap[col] === true) {
          delete nextMap[col];
        } else {
          nextMap[col] = true;
        }
        const cleanMap = normalizeMergedWithPrev(nextMap);
        const nextItems = prev.items.map((it, idx) => {
          if (idx !== targetIdx) return it;
          const copy = { ...it };
          if (cleanMap) {
            copy.mergedWithPrev = cleanMap;
          } else {
            delete copy.mergedWithPrev;
          }
          return copy;
        });
        return {
          ...prev,
          items: sanitizeMergedItemsOrder(nextItems),
        };
      });
    },
    [updateProforma]
  );

  const handleUnmergeProductCellSpan = useCallback(
    (anchorItemId: string, col: ProductMergeableColumn) => {
      if (!latestIsProformaConfirmedRef.current) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => {
        const anchorIdx = prev.items.findIndex((it) => it.id === anchorItemId);
        if (anchorIdx < 0) return prev;
        const mergeMap = computeProductCellMergeMap(prev.items);
        const span = mergeMap[anchorIdx]?.[col]?.rowSpan ?? 1;
        if (span <= 1) return prev;
        const endIdx = anchorIdx + span - 1;
        const nextItems = prev.items.map((it, idx) => {
          if (idx <= anchorIdx || idx > endIdx) return it;
          const nextMap = { ...(it.mergedWithPrev ?? {}) };
          delete nextMap[col];
          const cleanMap = normalizeMergedWithPrev(nextMap);
          const copy = { ...it };
          if (cleanMap) {
            copy.mergedWithPrev = cleanMap;
          } else {
            delete copy.mergedWithPrev;
          }
          return copy;
        });
        return {
          ...prev,
          items: sanitizeMergedItemsOrder(nextItems),
        };
      });
    },
    [updateProforma]
  );

  const handleReorderVisualReferences = useCallback(
    (fromId: string, toId: string) => {
      if (!latestIsProformaConfirmedRef.current) return;
      if (!fromId || !toId || fromId === toId) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => {
        const list = [...(prev.visualReferences ?? [])].sort(
          (a, b) => a.slotIndex - b.slotIndex
        );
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
    },
    [updateProforma]
  );

  const handleUploadMainLogo = async (file: File) => {
    try {
      const processed = await processLogoFile(file);
      const saved = saveMainLogo(processed);
      setMainLogo(processed);
      if (saved) {
        showToast('Logo principal actualizado y guardado para futuras sesiones.');
      } else {
        showToast(
          'Logo cargado, pero superó el límite de almacenamiento local. Intenta una imagen más liviana.',
          true
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo cargar el logo.',
        true
      );
    }
  };

  const handleApplyMainLogoUrl = async (
    url: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const processed = await processLogoUrl(url);
      const saved = saveMainLogo(processed);
      setMainLogo(processed);
      if (saved) {
        showToast('Logo principal actualizado desde enlace.');
      }
      return { ok: true };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el logo desde el enlace.';
      showToast(message, true);
      return { ok: false, error: message };
    }
  };

  const handleResetMainLogo = () => {
    saveMainLogo(null);
    setMainLogo(loadMainLogo());
    showToast('Logo principal restaurado a OLMO B.N.');
  };

  const handleTogglePresetFooterLogo = useCallback(
    (preset: PresetFooterLogo, checked: boolean) => {
      if (!latestIsProformaConfirmedRef.current) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => {
        const currentList = (prev.additionalLogos ?? []).filter(
          (l): l is LogoAsset => Boolean(l && l.dataUrl)
        );
        if (checked) {
          const alreadyExists = currentList.some(
            (l) => l.presetId === preset.id || l.dataUrl === preset.dataUrl
          );
          if (alreadyExists) return prev;
          const nextLogo: LogoAsset = {
            id: preset.id,
            presetId: preset.id,
            name: preset.name,
            dataUrl: preset.dataUrl,
            sizePreset: 'M',
          };
          return {
            ...prev,
            additionalLogos: [...currentList, nextLogo],
          };
        }
        return {
          ...prev,
          additionalLogos: currentList.filter(
            (l) => l.presetId !== preset.id && l.dataUrl !== preset.dataUrl
          ),
        };
      });
    },
    [updateProforma]
  );

  const handleAddFooterLogoFile = useCallback(
    async (file: File) => {
      if (!latestIsProformaConfirmedRef.current) return;
      try {
        const processed = await processLogoFile(file);
        const logoWithSize: LogoAsset = {
          ...processed,
          sizePreset: 'M',
        };
        hasEditedSinceLoadRef.current = true;
        updateProforma((prev) => ({
          ...prev,
          additionalLogos: [
            ...(prev.additionalLogos ?? []).filter((l): l is LogoAsset =>
              Boolean(l && l.dataUrl)
            ),
            logoWithSize,
          ],
        }));
        showToast(`Logo "${logoWithSize.name}" agregado al pie de página.`);
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo cargar el logo.',
          true
        );
      }
    },
    [updateProforma, showToast]
  );

  const handleAddFooterLogoUrl = useCallback(
    async (url: string): Promise<{ ok: boolean; error?: string }> => {
      if (!latestIsProformaConfirmedRef.current) {
        return { ok: false, error: 'No hay proforma activa confirmada.' };
      }
      try {
        const processed = await processLogoUrl(url);
        const logoWithSize: LogoAsset = {
          ...processed,
          sizePreset: 'M',
        };
        hasEditedSinceLoadRef.current = true;
        updateProforma((prev) => ({
          ...prev,
          additionalLogos: [
            ...(prev.additionalLogos ?? []).filter((l): l is LogoAsset =>
              Boolean(l && l.dataUrl)
            ),
            logoWithSize,
          ],
        }));
        showToast('Logo agregado al pie de página desde enlace.');
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'No se pudo cargar el logo desde el enlace.';
        showToast(message, true);
        return { ok: false, error: message };
      }
    },
    [updateProforma, showToast]
  );

  const handleChangeFooterLogoSize = useCallback(
    (logoId: string, preset: FooterLogoSizePreset) => {
      if (!latestIsProformaConfirmedRef.current) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => ({
        ...prev,
        additionalLogos: (prev.additionalLogos ?? []).map((logo) =>
          logo.id === logoId
            ? {
                ...logo,
                sizePreset: preset,
                customWidthPx: undefined,
                customHeightPx: undefined,
              }
            : logo
        ),
      }));
    },
    [updateProforma]
  );

  const handleUpdateFooterLogo = useCallback(
    (logoId: string, patch: Partial<LogoAsset>) => {
      if (!latestIsProformaConfirmedRef.current) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => ({
        ...prev,
        additionalLogos: (prev.additionalLogos ?? []).map((logo) =>
          logo.id === logoId ? { ...logo, ...patch } : logo
        ),
      }));
    },
    [updateProforma]
  );

  const handleRemoveFooterLogoById = useCallback(
    (logoId: string) => {
      if (!latestIsProformaConfirmedRef.current) return;
      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => ({
        ...prev,
        additionalLogos: (prev.additionalLogos ?? []).filter(
          (logo) => logo.id !== logoId
        ),
      }));
      showToast('Logo eliminado del pie de página.');
    },
    [updateProforma, showToast]
  );

  const handleClearFooterLogos = useCallback(() => {
    if (!latestIsProformaConfirmedRef.current) return;
    hasEditedSinceLoadRef.current = true;
    updateProforma((prev) => ({
      ...prev,
      additionalLogos: [],
    }));
    showToast('Logos del pie de página limpiados.');
  }, [updateProforma, showToast]);

  const handleSheetsConfigChange = (next: GoogleSheetsConfig) => {
    setSheetsConfig(next);
    saveGoogleSheetsConfig(next);
  };

  const handleSaveProductTemplate = (item: ProductLineItem) => {
    const producto = item.producto.trim();
    if (!producto) {
      showToast(
        'Escribe el nombre del producto antes de guardarlo como plantilla.',
        true
      );
      return;
    }

    const normalizedName = producto.toLowerCase();
    const existingIndex = productTemplates.findIndex(
      (t) => t.producto.trim().toLowerCase() === normalizedName
    );

    const template: ProductTemplate = {
      id:
        existingIndex >= 0
          ? productTemplates[existingIndex].id
          : `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      producto,
      descripcion: item.descripcion,
      cantidad: item.cantidad > 0 ? item.cantidad : 1,
      unidad: item.unidad.trim() || 'und(s)',
      valor: item.valor >= 0 ? item.valor : 0,
      valorUnitario: item.valorUnitario,
      imagen: item.imagen,
      ...(Array.isArray(item.imagenes) && item.imagenes.length > 1
        ? { imagenes: item.imagenes }
        : {}),
      ...(item.imagenLayout === 'vertical'
        ? { imagenLayout: 'vertical' }
        : {}),
      createdAt: new Date().toISOString(),
    };

    const updated =
      existingIndex >= 0
        ? productTemplates.map((t, idx) =>
            idx === existingIndex ? template : t
          )
        : [template, ...productTemplates];

    saveProductTemplates(updated);
    setProductTemplates(updated);
    showToast(
      existingIndex >= 0
        ? `Plantilla "${producto}" actualizada.`
        : `Plantilla "${producto}" guardada en plantillas rápidas.`
    );
  };

  const handleDeleteProductTemplate = (templateId: string) => {
    const target = productTemplates.find((t) => t.id === templateId);
    const updated = productTemplates.filter((t) => t.id !== templateId);
    saveProductTemplates(updated);
    setProductTemplates(updated);
    if (target) {
      showToast(`Plantilla "${target.producto}" eliminada.`);
    }
  };

  const handleOpenRecord = (record: SavedProformaRecord) => {
    const parsedFromDatosJson = record.rawDatosJson
      ? parseProformaFromJsonInput(record.rawDatosJson, record.consecutivo)
      : null;

    const rawCandidate =
      parsedFromDatosJson ??
      normalizeProformaClientContact(
        JSON.parse(JSON.stringify(record.data)) as ProformaData
      );
    const resolvedConsec =
      rawCandidate.consecutivo > 0
        ? rawCandidate.consecutivo
        : record.consecutivo > 0
          ? record.consecutivo
          : 0;
    const localMatch = latestHistoryRef.current.find(
      (r) =>
        r.id === rawCandidate.id ||
        r.data?.id === rawCandidate.id ||
        (resolvedConsec > 0 &&
          !isProformaDraft(r) &&
          Number(r.consecutivo) === resolvedConsec)
    );
    const hydratedCandidate: ProformaData = localMatch
      ? {
          ...rawCandidate,
          items: rawCandidate.items.map((it, itemIdx) => {
            if (it.imagen?.trim()) return it;
            const localIt =
              localMatch.data.items.find((l) => l.id === it.id) ??
              localMatch.data.items[itemIdx];
            return localIt?.imagen?.trim() ? { ...it, imagen: localIt.imagen } : it;
          }),
          visualReferences: (rawCandidate.visualReferences ?? []).map(
            (ref, refIdx) => {
              if (ref.imageDataUrl?.trim() && !ref.missingImage) return ref;
              const localRef =
                (localMatch.data.visualReferences ?? []).find(
                  (l) => l.id === ref.id
                ) ??
                (localMatch.data.visualReferences ?? []).find(
                  (l) => l.slotIndex === ref.slotIndex
                ) ??
                (localMatch.data.visualReferences ?? [])[refIdx];
              return localRef?.imageDataUrl?.trim() && !localRef.missingImage
                ? {
                    ...ref,
                    imageDataUrl: localRef.imageDataUrl,
                    missingImage: undefined,
                  }
                : ref;
            }
          ),
        }
      : rawCandidate;
    const candidateData: ProformaData = {
      ...hydratedCandidate,
      consecutivo: resolvedConsec,
      isDraft: false,
      draftCode: undefined,
      previousConsecutivo: undefined,
    };

    const integrity = detectProformaLinesIntegrity(record);
    if (!isProformaConfirmed) {
      const loaded = normalizeProformaClientContact(
        JSON.parse(JSON.stringify(candidateData)) as ProformaData
      );
      setSessionAutoOverwrite(null);
      const isSyncedSource = Boolean(
        record.source === 'sheet' ||
          record.source === 'both' ||
          record.syncedToSheet ||
          findExistingSheetProforma(loaded)
      );
      setSyncedBaselineForProforma(isSyncedSource ? loaded : null);
      setActiveLinesWarning(
        integrity.linesMissing
          ? {
              proformaId: loaded.id,
              message:
                integrity.warning ||
                'Faltan líneas de producto en el registro descargado de Google Sheets. Pulsa "Reintentar sincronización desde Sheet" antes de sobrescribir.',
            }
          : null
      );
      confirmActiveProforma();
      hasEditedSinceLoadRef.current = false;
      resetProforma(loaded);
      setActiveSection('editor');
      showToast(
        integrity.linesMissing
          ? integrity.warning ||
            `Atención: Proforma ${formatProformaNumberLabel(loaded)} llegó desde Sheet sin líneas completas.`
          : `Proforma ${formatProformaNumberLabel(loaded)} cargada en el editor para continuar editando.`,
        integrity.linesMissing
      );
      return;
    }

    const sourceLabel =
      record.source === 'sheet'
        ? record.rawDatosJson
          ? 'Google Sheets (Datos_JSON completo)'
          : 'Google Sheets (PROFORMAS)'
        : 'Historial local';

    setPendingLoadDraft({
      data: candidateData,
      sourceLabel,
      markEditedOnConfirm: !(
        record.source === 'sheet' ||
        record.source === 'both' ||
        record.syncedToSheet ||
        findExistingSheetProforma(candidateData)
      ),
      ...(integrity.linesMissing
        ? {
            linesWarning:
              integrity.warning ||
              'Faltan líneas de producto en el registro descargado de Google Sheets. Pulsa "Reintentar sincronización desde Sheet" antes de sobrescribir.',
          }
        : {}),
    });
  };

  const handleImportDraftFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseProformaFromJsonInput(text, 1);
      if (!parsed) {
        showToast(
          'El archivo seleccionado no contiene una proforma válida de OLMO APP (.json).',
          true
        );
        return;
      }
      const normalized = normalizeProformaClientContact(parsed);
      const extraUsed =
        latestIsProformaConfirmedRef.current &&
        latestProformaRef.current.consecutivo > 0 &&
        hasProformaUserContent(latestProformaRef.current)
          ? latestProformaRef.current.consecutivo
          : undefined;
      const nextNum = await refreshRemoteAndComputeNextConsecutivo(extraUsed);
      const importedProforma: ProformaData = {
        ...normalized,
        id: `prof-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        consecutivo: nextNum,
        isDraft: false,
        draftCode: undefined,
        previousConsecutivo: undefined,
        updatedAt: new Date().toISOString(),
      };

      if (!isProformaConfirmed) {
        setSessionAutoOverwrite(null);
        setSyncedBaselineForProforma(null);
        confirmActiveProforma();
        hasEditedSinceLoadRef.current = true;
        resetProforma(importedProforma);
        saveDraftProforma(importedProforma);
        setNextConsecutivoState(setNextConsecutivo(nextNum + 1));
        setActiveSection('editor');
        showToast(
          `Archivo "${file.name}" importado con consecutivo Nº ${nextNum}.`
        );
        return;
      }
      setPendingLoadDraft({
        data: importedProforma,
        sourceLabel: `Archivo portátil "${file.name}"`,
        markEditedOnConfirm: true,
      });
    } catch {
      showToast('No se pudo leer el archivo .json seleccionado.', true);
    }
  };

  const executeLoadPendingDraft = () => {
    if (!pendingLoadDraft) return;
    const loaded = normalizeProformaClientContact(
      JSON.parse(JSON.stringify(pendingLoadDraft.data)) as ProformaData
    );
    const markEdited = Boolean(pendingLoadDraft.markEditedOnConfirm);
    const pendingWarning = pendingLoadDraft.linesWarning;
    setSessionAutoOverwrite(null);
    setSyncedBaselineForProforma(markEdited ? null : loaded);
    setActiveLinesWarning(
      pendingWarning
        ? { proformaId: loaded.id, message: pendingWarning }
        : null
    );
    confirmActiveProforma();
    hasEditedSinceLoadRef.current = markEdited;
    resetProforma(loaded);
    saveDraftProforma(loaded);
    if (loaded.consecutivo >= nextConsecutivo) {
      setNextConsecutivoState(setNextConsecutivo(loaded.consecutivo + 1));
    }
    setPendingLoadDraft(null);
    setActiveSection('editor');
    showToast(
      pendingWarning
        ? pendingWarning
        : `Proforma ${formatProformaNumberLabel(loaded)} cargada en el editor para continuar editando.`,
      Boolean(pendingWarning)
    );
  };

  const handleSaveCurrentAndLoadPendingDraft = async () => {
    await handleSaveToHistory();
    executeLoadPendingDraft();
  };

  const handleDuplicateRecord = async (record: SavedProformaRecord) => {
    const extraUsed = Math.max(
      isProformaConfirmed && proforma.consecutivo > 0 ? proforma.consecutivo : 0,
      record.consecutivo > 0 ? record.consecutivo : 0
    );
    const nextNum = await refreshRemoteAndComputeNextConsecutivo(
      extraUsed > 0 ? extraUsed : undefined
    );
    const parsedFromDatosJson = record.rawDatosJson
      ? parseProformaFromJsonInput(record.rawDatosJson, record.consecutivo)
      : null;
    const cloned = normalizeProformaClientContact(
      JSON.parse(
        JSON.stringify(parsedFromDatosJson ?? record.data)
      ) as ProformaData
    );
    cloned.id = `prof-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    cloned.consecutivo = nextNum;
    cloned.isDraft = false;
    cloned.draftCode = undefined;
    cloned.previousConsecutivo = undefined;
    cloned.seguimiento = {
      stage: 'En proceso',
      notes: [],
      reminders: [],
      isDefinitive: true,
      updatedAt: new Date().toISOString(),
    };
    cloned.updatedAt = new Date().toISOString();
    const tracedClone = applyProformaTraceability(
      cloned,
      activeActorNameRef.current,
      'duplicar',
      `Desde ${formatProformaNumberLabel(record)}`,
      activeAuthSessionRef.current?.email
    );
    setSessionAutoOverwrite(null);
    setSyncedBaselineForProforma(null);
    confirmActiveProforma();
    hasEditedSinceLoadRef.current = true;
    resetProforma(tracedClone);
    saveDraftProforma(tracedClone);
    setNextConsecutivoState(setNextConsecutivo(nextNum + 1));
    setActiveSection('editor');
    setBitacoraEntries(
      appendBitacoraEntry({
        action: 'duplicar',
        actor: activeActorNameRef.current,
        actorEmail: activeAuthSessionRef.current?.email,
        targetType: 'proforma',
        targetId: tracedClone.id,
        targetLabel: `Proforma ${formatProformaNumberLabel(tracedClone)}`,
        detail: `Duplicada desde ${formatProformaNumberLabel(record)}`,
      })
    );
    void logSecurityBitacora({
      action: 'duplicar',
      targetType: 'proforma',
      targetId: tracedClone.id,
      targetLabel: `Proforma ${formatProformaNumberLabel(tracedClone)}`,
      detail: `Duplicada desde ${formatProformaNumberLabel(record)}`,
      actorEmail: activeAuthSessionRef.current?.email,
      actorName: activeActorNameRef.current,
    });
    void registerNewProformaInSheet(tracedClone);
    showToast(
      `Proforma ${formatProformaNumberLabel(record)} duplicada con consecutivo Nº ${nextNum} y registrada en PROFORMAS.`
    );
  };

  const handleSaveClientInDirectory = async (
    payload: ClientDraftPayload,
    editingId?: string,
    syncToSheet = false
  ): Promise<{ ok: boolean; message: string } | void> => {
    const now = new Date().toISOString();
    const currentList = latestSavedClientsRef.current;
    const originalClient = editingId
      ? currentList.find((c) => c.id === editingId)
      : undefined;

    let savedClientId = editingId ?? '';
    let updated: SavedClient[];
    if (editingId) {
      updated = currentList.map((c) =>
        c.id === editingId ? { ...c, ...payload, updatedAt: now } : c
      );
    } else {
      const created: SavedClient = {
        id: `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ...payload,
        createdAt: now,
        updatedAt: now,
      };
      savedClientId = created.id;
      updated = [created, ...currentList];
    }
    saveSavedClients(updated);
    setSavedClients(updated);
    latestSavedClientsRef.current = updated;

    const appsScriptUrl = latestClientsImportConfigRef.current.appsScriptUrl.trim();
    const sheetName =
      latestClientsImportConfigRef.current.sheetName || DEFAULT_CLIENTS_SHEET_NAME;

    if (syncToSheet && appsScriptUrl) {
      setIsMutatingDatabaseSheet(true);
      try {
        const res = await sendClientToGoogleSheet(
          appsScriptUrl,
          payload,
          sheetName,
          originalClient?.cliente,
          savedClientId
        );
        if (res.ok) {
          try {
            const freshClients = await fetchClientsFromAppsScript(
              appsScriptUrl,
              sheetName
            );
            if (freshClients.length > 0) {
              handleImportClients(freshClients, 'replace', { silent: true });
            }
          } catch {
            // Mantiene lista actualizada localmente si doGet no responde
          }
        }
        setClientsSyncFeedback({ ok: res.ok, message: res.message });
        showToast(res.message, !res.ok);
        return { ok: res.ok, message: res.message };
      } finally {
        setIsMutatingDatabaseSheet(false);
      }
    }

    const msg = editingId
      ? `Cliente "${payload.cliente}" actualizado en el directorio.`
      : `Cliente "${payload.cliente}" guardado en el directorio.`;
    showToast(msg);
    if (syncToSheet) {
      return { ok: true, message: msg };
    }
  };

  const handleSaveClientFromEditor = (
    payload: ClientDraftPayload,
    mode: 'upsert' | 'create'
  ) => {
    const normalized = payload.cliente.trim().toLowerCase();
    const existing =
      mode === 'upsert'
        ? savedClients.find(
            (c) => c.cliente.trim().toLowerCase() === normalized
          )
        : undefined;
    void handleSaveClientInDirectory(payload, existing?.id, false);
  };

  const handleDuplicateClient = (client: SavedClient) => {
    const now = new Date().toISOString();
    const copy: SavedClient = {
      ...client,
      id: `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      cliente: `${client.cliente} (Copia)`,
      createdAt: now,
      updatedAt: now,
    };
    const updated = [copy, ...savedClients];
    saveSavedClients(updated);
    setSavedClients(updated);
    showToast(`Cliente "${client.cliente}" duplicado.`);
  };

  const handleDeleteClient = async (
    id: string
  ): Promise<{ ok: boolean; message: string } | void> => {
    const target = latestSavedClientsRef.current.find((c) => c.id === id);
    const updated = latestSavedClientsRef.current.filter((c) => c.id !== id);
    saveSavedClients(updated);
    setSavedClients(updated);
    latestSavedClientsRef.current = updated;

    if (!target) return;

    const appsScriptUrl = latestClientsImportConfigRef.current.appsScriptUrl.trim();
    const sheetName =
      latestClientsImportConfigRef.current.sheetName || DEFAULT_CLIENTS_SHEET_NAME;

    if (appsScriptUrl) {
      setIsMutatingDatabaseSheet(true);
      try {
        const res = await deleteClientFromGoogleSheet(
          appsScriptUrl,
          target.cliente,
          sheetName,
          target.id,
          target
        );
        if (res.ok) {
          try {
            const freshClients = await fetchClientsFromAppsScript(
              appsScriptUrl,
              sheetName
            );
            handleImportClients(freshClients, 'replace', { silent: true });
          } catch {
            // Mantiene lista ya filtrada localmente si doGet no responde
          }
        }
        setClientsSyncFeedback({ ok: res.ok, message: res.message });
        showToast(res.message, !res.ok);
        return { ok: res.ok, message: res.message };
      } finally {
        setIsMutatingDatabaseSheet(false);
      }
    }

    const msg = `Cliente "${target.cliente}" eliminado del directorio.`;
    showToast(msg);
    return { ok: true, message: msg };
  };

  const handleClientsImportConfigChange = (next: ClientsImportConfig) => {
    setClientsImportConfig(next);
    saveClientsImportConfig(next);
  };

  const handleImportClients = useCallback(
    (
      rows: ClientImportRow[],
      strategy: ClientsImportStrategy,
      options?: { silent?: boolean }
    ): ClientsImportSummary => {
      const now = new Date().toISOString();
      const normalizeKey = (name: string) => name.trim().toLowerCase();
      const currentClients = latestSavedClientsRef.current;

      if (strategy === 'replace') {
        const deduped = new Map<string, SavedClient>();
        rows.forEach((row, idx) => {
          const cleanName = row.cliente.trim();
          if (!cleanName) return;
          const key = normalizeKey(cleanName);
          const existing = deduped.get(key);
          deduped.set(key, {
            id:
              existing?.id ??
              `cli-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            cliente: cleanName,
            contacto: row.contacto || existing?.contacto || '',
            telefono: row.telefono || existing?.telefono || '',
            correo: row.correo || existing?.correo || '',
            ubicacion: row.ubicacion || existing?.ubicacion || '',
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
          });
        });

        const nextList = Array.from(deduped.values());
        saveSavedClients(nextList);
        setSavedClients(nextList);
        if (!options?.silent) {
          showToast(
            `Lista de clientes reemplazada con ${nextList.length} cliente(s).`
          );
        }
        return {
          added: nextList.length,
          updated: 0,
          total: nextList.length,
        };
      }

      const nextList = [...currentClients];
      const indexByName = new Map<string, number>();
      nextList.forEach((c, idx) => {
        indexByName.set(normalizeKey(c.cliente), idx);
      });

      let added = 0;
      let updated = 0;
      const updatedIndexes = new Set<number>();

      rows.forEach((row, idx) => {
        const cleanName = row.cliente.trim();
        if (!cleanName) return;
        const key = normalizeKey(cleanName);
        const matchIdx = indexByName.get(key);

        if (matchIdx !== undefined) {
          const current = nextList[matchIdx];
          nextList[matchIdx] = {
            ...current,
            cliente: cleanName,
            contacto: row.contacto || current.contacto,
            telefono: row.telefono || current.telefono,
            correo: row.correo || current.correo,
            ubicacion: row.ubicacion || current.ubicacion,
            updatedAt: now,
          };
          if (
            !updatedIndexes.has(matchIdx) &&
            matchIdx < currentClients.length
          ) {
            updated++;
            updatedIndexes.add(matchIdx);
          }
        } else {
          const newClient: SavedClient = {
            id: `cli-imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            cliente: cleanName,
            contacto: row.contacto,
            telefono: row.telefono,
            correo: row.correo,
            ubicacion: row.ubicacion,
            createdAt: now,
            updatedAt: now,
          };
          indexByName.set(key, nextList.length);
          nextList.push(newClient);
          added++;
        }
      });

      saveSavedClients(nextList);
      setSavedClients(nextList);
      if (!options?.silent) {
        showToast(
          `Importación de clientes completada: ${added} agregado(s), ${updated} actualizado(s).`
        );
      }
      return {
        added,
        updated,
        total: nextList.length,
      };
    },
    [showToast]
  );

  const handleUseClientInProforma = (client: SavedClient) => {
    if (!isProformaConfirmed) {
      showToast(
        'Primero selecciona una proforma en PROFORMAS, crea una Nueva Cotización o importa un archivo (.json) antes de asignar un cliente.',
        true
      );
      return;
    }
    hasEditedSinceLoadRef.current = true;
    updateProforma((prev) => ({
      ...prev,
      clientProject: {
        ...prev.clientProject,
        cliente: client.cliente,
        contacto: client.contacto,
        telefono: client.telefono,
        correo: client.correo,
        ubicacion: client.ubicacion,
      },
    }));
    setActiveSection('editor');
    showToast(
      `Datos de "${client.cliente}" aplicados a la proforma ${formatProformaNumberLabel(proforma)}.`
    );
  };

  const handleSaveCompanyDefaults = (info: CompanyInfo) => {
    saveCompanyDefaults(info);
  };

  const handleSaveBankDefaults = (info: BankAccountInfo) => {
    saveBankDefaults(info);
  };

  const handleSaveCloudConfig = (next: CloudSyncConfig) => {
    setCloudConfig(next);
    saveCloudConfig(next);
  };

  const handleSyncAranTemplates = useCallback(
    async (
      silent = false,
      overrideUrl?: string,
      options?: { background?: boolean }
    ): Promise<{ ok: boolean; message: string; count: number }> => {
      const currentConfig = latestCloudConfigRef.current;
      const targetUrl = (
        overrideUrl ??
        currentConfig.aranScriptUrl ??
        ''
      ).trim();

      if (!targetUrl) {
        const msg =
          'Falta configurar la URL de Google Apps Script (/exec) para "ESPECIFICACIONES" en Integración.';
        const nextCfg: CloudSyncConfig = {
          ...currentConfig,
          aranScriptUrl: '',
          aranLastStatus: 'error',
          aranLastMessage: msg,
        };
        setCloudConfig(nextCfg);
        saveCloudConfig(nextCfg);
        if (!silent) showToast(msg, true);
        return { ok: false, message: msg, count: 0 };
      }

      const isForeground = !options?.background;
      if (isForeground) setForegroundAranSyncCount((c) => c + 1);
      setIsSyncingAran(true);
      try {
        const result = await fetchEspecificacionesYTerminosFromAppsScript(
          targetUrl,
          currentConfig.secretToken
        );
        const rows = result.specs;
        const terminosRows = result.terminos;
        const syncedAt = new Date().toISOString();

        setAranTemplates(rows);
        saveAranTemplatesCache(rows);

        setTerminosTemplates(terminosRows);
        saveTerminosTemplatesCache(terminosRows);

        if (result.spreadsheetUrl) {
          setSheetShortcutUrls((prev) => {
            if (prev.specsSheetUrl.trim()) return prev;
            const next = {
              ...prev,
              specsSheetUrl: result.spreadsheetUrl!,
            };
            saveSheetShortcutUrls(next);
            return next;
          });
        }

        const msg =
          rows.length > 0 || terminosRows.length > 0
            ? `Se cargaron ${rows.length} especificación(es) y ${terminosRows.length} término(s) desde ESPECIFICACIONES / TERMINOS_Y_CONDICIONES.`
            : 'Conexión correcta con ESPECIFICACIONES, pero aún no tiene filas con datos.';
        const latest = latestCloudConfigRef.current;
        const nextCfg: CloudSyncConfig = {
          ...latest,
          aranScriptUrl: targetUrl,
          aranLastSyncedAt: syncedAt,
          aranLastStatus: 'ok',
          aranLastMessage: msg,
        };
        setCloudConfig(nextCfg);
        saveCloudConfig(nextCfg);
        if (!silent) showToast(msg);
        return { ok: true, message: msg, count: rows.length };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo consultar la hoja "ESPECIFICACIONES".';
        const latest = latestCloudConfigRef.current;
        const nextCfg: CloudSyncConfig = {
          ...latest,
          aranLastStatus: 'error',
          aranLastMessage: msg,
        };
        setCloudConfig(nextCfg);
        saveCloudConfig(nextCfg);
        if (!silent) showToast(msg, true);
        return { ok: false, message: msg, count: 0 };
      } finally {
        setIsSyncingAran(false);
        if (isForeground) {
          setForegroundAranSyncCount((c) => Math.max(0, c - 1));
        }
      }
    },
    [showToast]
  );

  const handleSaveTerminoTemplate = useCallback(
    async (
      payload: { tipoCotizacion: string; titulo: string; contenido: string },
      options: SaveTerminoTemplateOptions
    ): Promise<{ ok: boolean; message: string; savedId?: string }> => {
      const currentConfig = latestCloudConfigRef.current;
      const targetUrl = (currentConfig.aranScriptUrl ?? '').trim();
      const savedId =
        options.mode === 'update' && options.targetId
          ? options.targetId
          : `term-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const cleanTitulo =
        payload.titulo.trim() ||
        payload.tipoCotizacion.trim() ||
        'Términos y Condiciones';
      const nextRecord: TerminoTemplate = {
        id: savedId,
        tipoCotizacion: payload.tipoCotizacion.trim(),
        titulo: cleanTitulo,
        contenido: payload.contenido,
      };

      setIsMutatingDatabaseSheet(true);
      try {
        const res = await saveTerminoTemplateToGoogleSheet(
          targetUrl,
          {
            id: savedId,
            tipoCotizacion: nextRecord.tipoCotizacion,
            titulo: nextRecord.titulo,
            contenido: nextRecord.contenido,
            originalTitulo: options.originalTitulo,
            originalTipoCotizacion: options.originalTipoCotizacion,
          },
          options.mode,
          currentConfig.secretToken
        );

        if (!res.ok) {
          showToast(res.message, true);
          return { ok: false, message: res.message };
        }

        setTerminosTemplates((prev) => {
          const idx =
            options.mode === 'update' && options.targetId
              ? prev.findIndex((item) => item.id === options.targetId)
              : -1;
          const nextList =
            idx >= 0
              ? prev.map((item, i) => (i === idx ? nextRecord : item))
              : [...prev, nextRecord];
          saveTerminosTemplatesCache(nextList);
          return nextList;
        });

        showToast(res.message);
        if (res.opaque === false) {
          void handleSyncAranTemplates(true, undefined, { background: true });
        }
        return { ok: true, message: res.message, savedId };
      } finally {
        setIsMutatingDatabaseSheet(false);
      }
    },
    [handleSyncAranTemplates, showToast]
  );

  const handleSaveSpecTemplate = useCallback(
    async (
      payload: { titulo: string; subtitulo: string; contenido: string },
      options: SaveSpecTemplateOptions
    ): Promise<{ ok: boolean; message: string; savedId?: string }> => {
      const currentConfig = latestCloudConfigRef.current;
      const targetUrl = (currentConfig.aranScriptUrl ?? '').trim();
      const savedId =
        options.mode === 'update' && options.targetId
          ? options.targetId
          : `spec-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

      const cleanTitulo =
        payload.titulo.trim() ||
        payload.subtitulo.trim() ||
        'Especificación Técnica';
      const nextRecord: AranSpecTemplate = {
        id: savedId,
        titulo: cleanTitulo,
        subtitulo: payload.subtitulo.trim(),
        contenido: payload.contenido,
      };

      setIsMutatingDatabaseSheet(true);
      try {
        const res = await saveSpecTemplateToGoogleSheet(
          targetUrl,
          {
            id: savedId,
            titulo: nextRecord.titulo,
            subtitulo: nextRecord.subtitulo,
            contenido: nextRecord.contenido,
            originalTitulo: options.originalTitulo,
          },
          options.mode,
          currentConfig.secretToken
        );

        if (!res.ok) {
          showToast(res.message, true);
          return { ok: false, message: res.message };
        }

        setAranTemplates((prev) => {
          const idx =
            options.mode === 'update' && options.targetId
              ? prev.findIndex((item) => item.id === options.targetId)
              : -1;
          const nextList =
            idx >= 0
              ? prev.map((item, i) => (i === idx ? nextRecord : item))
              : [...prev, nextRecord];
          saveAranTemplatesCache(nextList);
          return nextList;
        });

        showToast(res.message);
        if (res.opaque === false) {
          void handleSyncAranTemplates(true, undefined, { background: true });
        }
        return { ok: true, message: res.message, savedId };
      } finally {
        setIsMutatingDatabaseSheet(false);
      }
    },
    [handleSyncAranTemplates, showToast]
  );

  useEffect(() => {
    if (!authState.isAuthenticated) return;
    if (didInitialAranFetchRef.current) return;
    didInitialAranFetchRef.current = true;
    if (cloudConfig.aranScriptUrl?.trim()) {
      void handleSyncAranTemplates(true);
    }
  }, [authState.isAuthenticated, cloudConfig.aranScriptUrl, handleSyncAranTemplates]);

  const handleSyncHistoryFromSheet = useCallback(
    async (
      silent = false,
      options?: { background?: boolean; bypassCache?: boolean }
    ) => {
      const currentCloudConfig = latestCloudConfigRef.current;
      if (!currentCloudConfig.webhookUrl.trim()) {
        const msg =
          'Configura primero la URL de Google Apps Script (/exec) en la pestaña Integración.';
        setRemoteHistoryFeedback({ ok: false, message: msg });
        if (!silent) showToast(msg, true);
        return;
      }

      const isForeground = !options?.background;
      if (isForeground) setForegroundHistorySyncCount((c) => c + 1);
      setIsSyncingRemoteHistory(true);
      if (!silent) {
        setRemoteHistoryFeedback(null);
      }
      if (options?.bypassCache) {
        clearRemoteHistoryCache();
      }
      try {
        const fetched = await fetchRemoteProformasFromAppsScript(
          currentCloudConfig,
          { forceRefresh: Boolean(options?.bypassCache) }
        );
        const nowMs = Date.now();
        const normalized = fetched.map((rec) => {
          const normalizedData = normalizeProformaClientContact(rec.data);
          const numKey =
            rec.consecutivo > 0 ? `num:${rec.consecutivo}` : `id:${rec.id}`;
          const idKey = `id:${normalizedData.id}`;
          const recentWrite =
            recentFollowUpWritesRef.current[numKey] ??
            recentFollowUpWritesRef.current[idKey];
          const remoteTs =
            Date.parse(normalizedData.seguimiento?.updatedAt ?? '') || 0;
          const localRecentTs = recentWrite
            ? Date.parse(recentWrite.updatedAt) || 0
            : 0;

          if (
            recentWrite &&
            nowMs - recentWrite.recordedAtMs < 20_000 &&
            localRecentTs > remoteTs
          ) {
            const patchedData: ProformaData = {
              ...normalizedData,
              seguimiento: recentWrite.followUp,
            };
            return {
              ...rec,
              source: 'sheet' as const,
              syncedToSheet: true,
              unsyncedLocal: false,
              data: patchedData,
              rawDatosJson: JSON.stringify(patchedData),
            };
          }

          if (recentWrite && (remoteTs >= localRecentTs || nowMs - recentWrite.recordedAtMs >= 20_000)) {
            delete recentFollowUpWritesRef.current[numKey];
            delete recentFollowUpWritesRef.current[idKey];
          }

          return {
            ...rec,
            source: 'sheet' as const,
            syncedToSheet: true,
            unsyncedLocal: false,
            data: normalizedData,
          };
        });
        const syncedAt = new Date().toISOString();
        latestRemoteHistoryRef.current = normalized;
        setRemoteHistory(normalized);
        setLastRemoteHistorySyncAt(syncedAt);
        saveRemoteHistoryCache({ records: normalized, syncedAt });

        // El Sheet PROFORMAS prevalece sobre copias locales cacheadas eliminadas en el Sheet
        const currentLocal = latestHistoryRef.current;
        const remoteIdSet = new Set(
          normalized.flatMap((r) =>
            [r.id, r.data?.id].filter((x): x is string => Boolean(x))
          )
        );
        const remoteNumSet = new Set(
          normalized
            .filter((r) => !isProformaDraft(r) && r.consecutivo > 0)
            .map((r) => Math.floor(Number(r.consecutivo)))
        );
        const remoteDraftCodeSet = new Set(
          normalized
            .filter((r) => isProformaDraft(r))
            .map((r) => (r.draftCode ?? r.data?.draftCode ?? '').trim().toLowerCase())
            .filter((c) => Boolean(c) && c !== 'borrador')
        );

        const prunedLocal = currentLocal.filter((localRec) => {
          if (localRec.unsyncedLocal === true) return true;
          if (remoteIdSet.has(localRec.id)) return true;
          const localIsDraft = isProformaDraft(localRec) || localRec.consecutivo <= 0;
          if (!localIsDraft && remoteNumSet.has(Math.floor(Number(localRec.consecutivo)))) {
            return true;
          }
          if (localIsDraft) {
            const localCode = (localRec.draftCode ?? localRec.data?.draftCode ?? '')
              .trim()
              .toLowerCase();
            if (localCode && remoteDraftCodeSet.has(localCode)) {
              return true;
            }
          }
          return false;
        });

        let finalLocal = prunedLocal;
        if (prunedLocal.length !== currentLocal.length) {
          finalLocal = saveLocalHistoryList(prunedLocal);
          setHistory(finalLocal);
          latestHistoryRef.current = finalLocal;
        }

        const suggestedNext = setNextConsecutivo(
          computeNextConsecutivoFromRecords(finalLocal, normalized)
        );
        setNextConsecutivoState(suggestedNext);

        const missingCount = normalized.filter(
          (r) => r.linesMissing || r.rawJsonTruncated
        ).length;

        const currentActive = latestProformaRef.current;
        if (latestIsProformaConfirmedRef.current && currentActive?.id) {
          const freshMatch = normalized.find(
            (r) =>
              r.id === currentActive.id ||
              r.data?.id === currentActive.id ||
              (currentActive.consecutivo > 0 &&
                !isProformaDraft(r) &&
                Number(r.consecutivo) === Number(currentActive.consecutivo))
          );
          if (freshMatch) {
            const freshIntegrity = detectProformaLinesIntegrity(freshMatch);
            setActiveLinesWarning(
              freshIntegrity.linesMissing
                ? {
                    proformaId: currentActive.id,
                    message:
                      freshIntegrity.warning ||
                      'Faltan líneas de producto en el registro descargado de Google Sheets.',
                  }
                : null
            );
          }
        }

        const msg =
          normalized.length > 0
            ? missingCount > 0
              ? `Se sincronizaron ${normalized.length} proforma(s) desde PROFORMAS (${missingCount} con líneas faltantes o JSON truncado).`
              : `Se sincronizaron ${normalized.length} proforma(s) desde la pestaña PROFORMAS.`
            : 'Conexión correcta con PROFORMAS, pero la hoja aún no contiene filas registradas.';
        if (!silent) {
          setRemoteHistoryFeedback({ ok: true, message: msg });
          showToast(msg, missingCount > 0);
        } else {
          setRemoteHistoryFeedback(null);
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo consultar la pestaña PROFORMAS.';
        setRemoteHistoryFeedback({ ok: false, message: msg });
        if (!silent) showToast(msg, true);
      } finally {
        setIsSyncingRemoteHistory(false);
        if (isForeground) {
          setForegroundHistorySyncCount((c) => Math.max(0, c - 1));
        }
      }
    },
    [showToast]
  );

  syncHistoryFromSheetRef.current = handleSyncHistoryFromSheet;

  const handleSyncClientsFromSheet = useCallback(
    async (
      silent = false,
      options?: { background?: boolean }
    ): Promise<{
      ok: boolean;
      message: string;
      sheetNotFoundError?: SpreadsheetSheetNotFoundError;
    }> => {
      const cfg = latestClientsImportConfigRef.current;
      const hasSheetUrl = Boolean(cfg.sheetUrl.trim());
      const hasAppsScriptUrl = Boolean(cfg.appsScriptUrl.trim());

      if (!hasSheetUrl && !hasAppsScriptUrl) {
        const msg =
          'Configura primero el enlace de tu Google Sheet / CSV de clientes (o la URL de Google Apps Script) para usar Refrescar.';
        setClientsSyncFeedback({ ok: false, message: msg });
        if (!silent) showToast(msg, true);
        return { ok: false, message: msg };
      }

      const isForeground = !options?.background;
      if (isForeground) setForegroundClientsSyncCount((c) => c + 1);
      setIsSyncingClients(true);
      if (!silent) {
        setClientsSyncFeedback(null);
      }

      try {
        const targetSheetName = cfg.sheetName || DEFAULT_CLIENTS_SHEET_NAME;

        if (hasAppsScriptUrl) {
          try {
            const rows = await fetchClientsFromAppsScript(
              cfg.appsScriptUrl,
              targetSheetName
            );
            const summary = handleImportClients(rows, 'replace', { silent: true });
            const nextCfg: ClientsImportConfig = {
              ...latestClientsImportConfigRef.current,
              sheetName: targetSheetName,
              lastImportedAt: new Date().toISOString(),
            };
            setClientsImportConfig(nextCfg);
            saveClientsImportConfig(nextCfg);

            const message =
              rows.length > 0
                ? `Clientes sincronizados desde "${targetSheetName}": ${summary.added} cliente(s) vigentes en Sheet.`
                : `Conexión correcta con "${targetSheetName}". No hay clientes registrados en el Sheet actualmente.`;

            if (!silent) {
              setClientsSyncFeedback({ ok: true, message });
              showToast(message);
            } else {
              setClientsSyncFeedback(null);
            }
            return { ok: true, message };
          } catch (appsScriptErr) {
            if (!hasSheetUrl) {
              throw appsScriptErr;
            }
          }
        }

        const result = await fetchAndParseGoogleSheetClients(
          cfg.sheetUrl,
          targetSheetName
        );
        const summary = handleImportClients(result.clients, 'replace', {
          silent: true,
        });
        const nextCfg: ClientsImportConfig = {
          ...latestClientsImportConfigRef.current,
          sheetName: result.sheetNameUsed || cfg.sheetName,
          lastImportedAt: new Date().toISOString(),
        };
        setClientsImportConfig(nextCfg);
        saveClientsImportConfig(nextCfg);

        const sheetNote = result.sheetNameUsed
          ? ` desde la hoja "${result.sheetNameUsed}"`
          : '';
        const ignoredNote =
          result.ignoredCount > 0
            ? ` (${result.ignoredCount} fila(s) vacía(s) o sin cliente omitida(s))`
            : '';
        const message = `Clientes sincronizados${sheetNote}: ${summary.added} cliente(s) vigentes en Sheet${ignoredNote}.`;

        if (!silent) {
          setClientsSyncFeedback({ ok: true, message });
          showToast(message);
        } else {
          setClientsSyncFeedback(null);
        }
        return { ok: true, message };
      } catch (err) {
        if (err instanceof SpreadsheetSheetNotFoundError) {
          const msg = `${err.message} Selecciona la pestaña correcta abajo.`;
          const nextCfg: ClientsImportConfig = {
            ...latestClientsImportConfigRef.current,
            sheetName:
              err.availableSheets[0] ||
              latestClientsImportConfigRef.current.sheetName,
          };
          setClientsImportConfig(nextCfg);
          saveClientsImportConfig(nextCfg);
          setClientsSyncFeedback({ ok: false, message: msg });
          return { ok: false, message: msg, sheetNotFoundError: err };
        }

        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo refrescar la lista de clientes desde Google Sheets.';
        setClientsSyncFeedback({ ok: false, message: msg });
        if (!silent) showToast(msg, true);
        return { ok: false, message: msg };
      } finally {
        setIsSyncingClients(false);
        if (isForeground) {
          setForegroundClientsSyncCount((c) => Math.max(0, c - 1));
        }
      }
    },
    [handleImportClients, showToast]
  );

  useEffect(() => {
    if (!authState.isAuthenticated) return;
    if (!didInitialProformasSyncRef.current) {
      didInitialProformasSyncRef.current = true;
      void handleSyncHistoryFromSheet(true);
    }
    if (!didInitialClientsSyncRef.current) {
      didInitialClientsSyncRef.current = true;
      void handleSyncClientsFromSheet(true);
    }
  }, [authState.isAuthenticated, handleSyncHistoryFromSheet, handleSyncClientsFromSheet]);

  // Auto-refresco periódico compartido para Proformas y Clientes (5 min por defecto)
  useEffect(() => {
    if (!authState.isAuthenticated) return;
    const intervalMs = autoRefreshMinutes * 60 * 1000;
    const timerId = window.setInterval(() => {
      void handleSyncHistoryFromSheet(true, { background: true });
      void handleSyncClientsFromSheet(true, { background: true });
    }, intervalMs);
    return () => window.clearInterval(timerId);
  }, [
    authState.isAuthenticated,
    autoRefreshMinutes,
    handleSyncHistoryFromSheet,
    handleSyncClientsFromSheet,
  ]);

  const handleChangeAutoRefreshMinutes = useCallback(
    (minutes: AutoRefreshMinutes) => {
      setAutoRefreshMinutes(minutes);
      saveAutoRefreshMinutes(minutes);
      showToast(
        `Auto-refresco de Proformas y Clientes configurado cada ${minutes} minutos.`
      );
    },
    [showToast]
  );

  const mergedHistoryForModal = useMemo(
    () => mergeProformaHistoryRecords(history, remoteHistory),
    [history, remoteHistory]
  );

  const handleRequestDeleteRecord = useCallback(
    (id: string) => {
      const target =
        mergedHistoryForModal.find((r) => r.id === id) ??
        latestHistoryRef.current.find((r) => r.id === id) ??
        latestRemoteHistoryRef.current.find((r) => r.id === id) ??
        null;
      if (target) {
        setPendingDeleteProforma(target);
      }
    },
    [mergedHistoryForModal]
  );

  const handleConfirmDeleteProforma = async () => {
    if (!pendingDeleteProforma || isDeletingProforma) return;
    const record = pendingDeleteProforma;
    setIsDeletingProforma(true);

    try {
      const isDraft = isProformaDraft(record);
      const targetDraftCode = (
        record.draftCode ??
        record.data?.draftCode ??
        ''
      )
        .trim()
        .toLowerCase();
      let updatedLocal = deleteProformaFromHistory(record.id);
      if (!isDraft && record.consecutivo > 0) {
        const matchingLocal = updatedLocal.filter(
          (r) =>
            !isProformaDraft(r) &&
            Number(r.consecutivo) === Number(record.consecutivo)
        );
        matchingLocal.forEach((m) => {
          updatedLocal = deleteProformaFromHistory(m.id);
        });
      } else if (isDraft && targetDraftCode && targetDraftCode !== 'borrador') {
        const matchingDrafts = updatedLocal.filter((r) => {
          if (!isProformaDraft(r)) return false;
          const rCode = (r.draftCode ?? r.data?.draftCode ?? '')
            .trim()
            .toLowerCase();
          return rCode === targetDraftCode;
        });
        matchingDrafts.forEach((m) => {
          updatedLocal = deleteProformaFromHistory(m.id);
        });
      }
      setHistory(updatedLocal);
      latestHistoryRef.current = updatedLocal;

      const nextRemote = latestRemoteHistoryRef.current.filter((r) => {
        if (r.id === record.id || r.data?.id === record.id) return false;
        if (
          !isDraft &&
          record.consecutivo > 0 &&
          !isProformaDraft(r) &&
          Number(r.consecutivo) === Number(record.consecutivo)
        ) {
          return false;
        }
        if (isDraft && targetDraftCode && targetDraftCode !== 'borrador' && isProformaDraft(r)) {
          const rCode = (r.draftCode ?? r.data?.draftCode ?? '')
            .trim()
            .toLowerCase();
          if (rCode === targetDraftCode) return false;
        }
        return true;
      });
      latestRemoteHistoryRef.current = nextRemote;
      setRemoteHistory(nextRemote);
      saveRemoteHistoryCache({
        records: nextRemote,
        syncedAt: lastRemoteHistorySyncAt,
      });

      const updatedNext = setNextConsecutivo(
        computeNextConsecutivoFromRecords(updatedLocal, nextRemote)
      );
      setNextConsecutivoState(updatedNext);

      if (
        latestIsProformaConfirmedRef.current &&
        (latestProformaRef.current.id === record.id ||
          latestProformaRef.current.id === record.data?.id)
      ) {
        clearActiveProformaSession(updatedLocal);
      }

      let remoteDeleteLogged = false;
      if (latestCloudConfigRef.current.webhookUrl.trim()) {
        const sheetRes = await deleteProformaFromSheet(
          latestCloudConfigRef.current,
          {
            id: record.id,
            consecutivo: record.consecutivo,
            isDraft: record.isDraft,
            draftCode: record.draftCode ?? record.data?.draftCode,
            cliente: record.data?.clientProject?.cliente,
            proyecto: record.data?.clientProject?.proyecto,
            data: record.data,
          }
        );
        remoteDeleteLogged = Boolean(sheetRes.bitacoraLogged);
        showToast(sheetRes.message, !sheetRes.ok);
        if (sheetRes.ok) {
          await syncHistoryFromSheetRef.current?.(true);
        } else {
          // Do not assume delete succeeded or log delete when backend denied permission
          setPendingDeleteProforma(null);
          return;
        }
      } else {
        showToast(
          `Proforma ${formatProformaNumberLabel(record)} eliminada del historial local.`
        );
      }
      setBitacoraEntries(
        appendBitacoraEntry({
          action: 'eliminar',
          actor: activeActorNameRef.current,
          actorEmail: activeAuthSessionRef.current?.email,
          targetType: 'proforma',
          targetId: record.id,
          targetLabel: `Proforma ${formatProformaNumberLabel(record)}`,
          detail: record.data?.clientProject?.cliente || undefined,
        })
      );
      if (!remoteDeleteLogged) {
        void logSecurityBitacora({
          action: 'eliminar',
          targetType: 'proforma',
          targetId: record.id,
          targetLabel: `Proforma ${formatProformaNumberLabel(record)}`,
          detail: record.data?.clientProject?.cliente || undefined,
          actorEmail: activeAuthSessionRef.current?.email,
          actorName: activeActorNameRef.current,
        });
      }
      setPendingDeleteProforma(null);
    } finally {
      setIsDeletingProforma(false);
    }
  };

  const handleOpenImportFromSheetModal = useCallback(() => {
    setSheetPreviewModal({
      isOpen: true,
      mode: 'import',
      initialRecord: null,
    });
    if (latestCloudConfigRef.current.webhookUrl.trim()) {
      void handleSyncHistoryFromSheet(true);
    }
  }, [handleSyncHistoryFromSheet]);

  useEffect(() => {
    if (activeSection !== 'history' && historyPreviewRecord) {
      setHistoryPreviewRecord(null);
    }
  }, [activeSection, historyPreviewRecord]);

  const handlePreviewHistoryRecord = useCallback(
    (record: SavedProformaRecord) => {
      setHistoryPreviewRecord(record);
    },
    []
  );

  const handleConfirmImportFromSheetRecord = (record: SavedProformaRecord) => {
    const currentMode = sheetPreviewModal.mode;
    setSheetPreviewModal((prev) => ({ ...prev, isOpen: false }));
    if (isProformaConfirmed && hasUnsavedProformaChanges(proforma, history)) {
      handleOpenRecord(record);
      return;
    }
    const parsedFromDatosJson = record.rawDatosJson
      ? parseProformaFromJsonInput(record.rawDatosJson, record.consecutivo)
      : null;
    const rawLoaded = normalizeProformaClientContact(
      JSON.parse(
        JSON.stringify(parsedFromDatosJson ?? record.data)
      ) as ProformaData
    );
    const resolvedConsec =
      rawLoaded.consecutivo > 0
        ? rawLoaded.consecutivo
        : record.consecutivo > 0
          ? record.consecutivo
          : 0;
    const loaded: ProformaData = {
      ...rawLoaded,
      consecutivo: resolvedConsec,
      isDraft: false,
      draftCode: undefined,
      previousConsecutivo: undefined,
    };
    setSessionAutoOverwrite(null);
    setSyncedBaselineForProforma(
      record.source === 'sheet' ||
        record.source === 'both' ||
        record.syncedToSheet ||
        findExistingSheetProforma(loaded)
        ? loaded
        : null
    );
    confirmActiveProforma();
    hasEditedSinceLoadRef.current = false;
    resetProforma(loaded);
    saveDraftProforma(loaded);
    setActiveSection('editor');
    const numLabel = formatProformaNumberLabel(loaded);
    showToast(
      currentMode === 'history'
        ? `Proforma ${numLabel} cargada en el editor para continuar editando.`
        : `Proforma ${numLabel} importada desde Google Sheets y lista para editar.`
    );
  };

  const handleManualConsecutivoChange = (updater: (prev: ProformaData) => ProformaData) => {
    if (!isProformaConfirmed) return;
    hasEditedSinceLoadRef.current = true;
    updateProforma((prev) => {
      let next = updater(prev);
      if (next.consecutivo !== prev.consecutivo) {
        if (next.consecutivo > 0) {
          next = {
            ...next,
            isDraft: false,
            previousConsecutivo: undefined,
            draftCode: undefined,
          };
          if (next.consecutivo >= nextConsecutivo) {
            const updatedNext = setNextConsecutivo(next.consecutivo + 1);
            setNextConsecutivoState(updatedNext);
          }
        } else {
          next = {
            ...next,
            consecutivo: 0,
            isDraft: false,
            draftCode: undefined,
            previousConsecutivo: undefined,
          };
        }
      }
      return next;
    });
  };

  const handleConfirmManualConsecutivo = useCallback(
    (nextConsecutivoNum: number) => {
      if (!latestIsAuthenticatedRef.current || !latestIsProformaConfirmedRef.current) {
        return;
      }
      const cleanNum = Math.floor(Number(nextConsecutivoNum));
      if (!Number.isFinite(cleanNum) || cleanNum < 1) return;

      const current = latestProformaRef.current;
      if (current.consecutivo === cleanNum) return;

      hasEditedSinceLoadRef.current = true;
      updateProforma((prev) => ({
        ...prev,
        consecutivo: cleanNum,
        isDraft: false,
        previousConsecutivo: undefined,
        draftCode: undefined,
      }));

      if (cleanNum >= nextConsecutivo) {
        const updatedNext = setNextConsecutivo(cleanNum + 1);
        setNextConsecutivoState(updatedNext);
      }

      const existingSheetMatch = latestRemoteHistoryRef.current.find(
        (rec) =>
          !isProformaDraft(rec) &&
          Number(rec.consecutivo) === cleanNum &&
          rec.id !== current.id &&
          rec.data?.id !== current.id
      );

      if (existingSheetMatch) {
        setOverwriteModalTab('table');
        setOverwriteSheetConfirm({
          existingRecord: existingSheetMatch,
          closeAfterSave: false,
        });
        showToast(
          `El consecutivo Nº ${cleanNum} ya existe en PROFORMAS. Confirma si deseas sobrescribirlo.`,
          true
        );
      } else {
        showToast(`Consecutivo confirmado en Nº ${cleanNum}.`);
      }
    },
    [nextConsecutivo, showToast, updateProforma]
  );

  const handleChangeThemeMode = (next: ThemeMode) => {
    setThemeMode(next);
    saveThemeMode(next);
  };

  const handleChangeUiTheme = useCallback((next: UiThemePreset) => {
    setUiTheme(next);
    saveUiThemePreset(next);
  }, []);

  const handleChangeFontScale = useCallback((next: UiFontScale) => {
    setFontScale(next);
    saveUiFontScale(next);
  }, []);

  const handleSaveSheetShortcutUrls = useCallback((next: SheetShortcutUrls) => {
    setSheetShortcutUrls(next);
    saveSheetShortcutUrls(next);
  }, []);

  const handleToggleNotificationsEnabled = useCallback(
    (enabled: boolean) => {
      setNotificationsEnabled(enabled);
      saveNotificationsEnabled(enabled);
      showToast(
        enabled
          ? 'Notificaciones de la barra superior activadas.'
          : 'Notificaciones de la barra superior desactivadas.'
      );
    },
    [showToast]
  );

  const handleMarkNotificationRead = useCallback((id: string) => {
    setNotificationState((prev) => {
      if (prev.readIds.includes(id)) return prev;
      const next: NotificationStateRecord = {
        ...prev,
        readIds: [...prev.readIds, id],
      };
      saveNotificationState(next);
      return next;
    });
  }, []);

  const handleDismissNotification = useCallback((id: string) => {
    setNotificationState((prev) => {
      const isReminder = prev.reminders.some((r) => r.id === id);
      const next: NotificationStateRecord = {
        reminders: isReminder
          ? prev.reminders.filter((r) => r.id !== id)
          : prev.reminders,
        readIds: prev.readIds.filter((rid) => rid !== id),
        dismissedIds: isReminder
          ? prev.dismissedIds
          : prev.dismissedIds.includes(id)
            ? prev.dismissedIds
            : [...prev.dismissedIds, id],
      };
      saveNotificationState(next);
      return next;
    });
  }, []);

  const handleAddReminder = useCallback(
    (title: string, message: string) => {
      const reminder: AppNotification = {
        id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'reminder',
        source: 'user',
        title,
        message,
        createdAt: new Date().toISOString(),
        read: false,
      };
      setNotificationState((prev) => {
        const next: NotificationStateRecord = {
          ...prev,
          reminders: [reminder, ...prev.reminders],
        };
        saveNotificationState(next);
        return next;
      });
      if (!notificationsEnabled) {
        setNotificationsEnabled(true);
        saveNotificationsEnabled(true);
      }
      showToast(`Recordatorio "${title}" guardado.`);
    },
    [notificationsEnabled, showToast]
  );

  const handleActivateNotification = useCallback(
    (notif: AppNotification) => {
      const origin = captureCurrentReturnOrigin();
      if (notif.targetProjectId) {
        const focusToken = Date.now() + Math.random();
        if (origin.label !== 'Control de Proyectos') {
          setReturnOriginState(origin);
        }
        skipNextProjectsRestoreRef.current = true;
        setProformasNavContext(false);
        setActiveToolModule('projects');
        setActiveSection('tools');
        setPendingToolsTarget({
          token: focusToken,
          tool: 'projects',
          projectFocus: {
            token: focusToken,
            projectId: notif.targetProjectId,
            tab: notif.targetActionId ? 'acciones' : 'recordatorios',
            ...(notif.targetActionId ? { actionId: notif.targetActionId } : {}),
            ...(notif.targetReminderId
              ? { reminderId: notif.targetReminderId }
              : {}),
          },
        });
        return;
      }
      if (notif.targetRecordKey) {
        if (origin.label !== 'Estadísticas') {
          setReturnOriginState(origin);
        }
        setProformasNavContext(false);
        setActiveToolModule('stats');
        setActiveSection('tools');
        setPendingToolsTarget({
          token: Date.now() + Math.random(),
          tool: 'stats',
        });
        return;
      }
      if (notif.actionSection) {
        setReturnOriginState(origin);
        handleSelectSection(notif.actionSection);
      }
    },
    [captureCurrentReturnOrigin, handleSelectSection]
  );

  const isHomeActive =
    (activeSection === 'tools' || activeSection === 'dashboard') &&
    activeToolModule === 'hub';

  const secondaryNavConfig = useMemo<{
    ariaLabel: string;
    items: SecondaryNavItem[];
  }>(() => {
    if (!authState.isAuthenticated) {
      return { ariaLabel: 'Navegación de módulo', items: [] };
    }

    if (activeSection === 'tools' || activeSection === 'dashboard') {
      if (activeToolModule === 'hub') {
        return { ariaLabel: 'Navegación de módulo', items: [] };
      }
      if (activeToolModule === 'projects') {
        return {
          ariaLabel: 'Sub-navegación de Control de Proyectos',
          items: [
            {
              id: 'proj-db',
              label: 'PROYECTOS',
              count: projectsCache.length,
              isActive: activeProjectsSubView === 'db',
              onClick: () =>
                setPendingProjectsSubView({
                  token: Date.now() + Math.random(),
                  view: 'db',
                }),
            },
            {
              id: 'proj-timeline',
              label: 'CRONOGRAMA',
              count: projectsCache.filter(
                (p) =>
                  (p.seguimiento.estadoVenta ?? 'Sin asignar') === 'Venta ganada'
              ).length,
              isActive: activeProjectsSubView === 'timeline',
              onClick: () =>
                setPendingProjectsSubView({
                  token: Date.now() + Math.random(),
                  view: 'timeline',
                }),
            },
            {
              id: 'proj-reminders',
              label: 'RECORDATORIOS',
              count: projectsCache.reduce(
                (acc, p) =>
                  acc +
                  (p.seguimiento.reminders ?? []).filter(
                    (r) => !r.completed
                  ).length,
                0
              ),
              isActive: activeProjectsSubView === 'reminders',
              onClick: () =>
                setPendingProjectsSubView({
                  token: Date.now() + Math.random(),
                  view: 'reminders',
                }),
            },
          ],
        };
      }
      if (activeToolModule === 'contracts') {
        return {
          ariaLabel: 'Sub-navegación de Contratos',
          items: [
            {
              id: 'contracts-main',
              label: 'CONTRATOS',
              isActive: true,
              onClick: () => {},
            },
          ],
        };
      }
      if (activeToolModule === 'stats') {
        return {
          ariaLabel: 'Sub-navegación de Estadísticas y Control de Proformas',
          items: [
            {
              id: 'stats-main',
              label: 'ESTADÍSTICAS Y CONTROL DE PROFORMAS',
              isActive: true,
              onClick: () => {},
            },
          ],
        };
      }
      if (activeToolModule === 'costo_modulacion' || activeToolModule === 'otros') {
        return { ariaLabel: 'Navegación de módulo', items: [] };
      }
      return { ariaLabel: 'Navegación de módulo', items: [] };
    }

    if (activeSection === 'integration') {
      return {
        ariaLabel: 'Sub-navegación de Integración',
        items: [
          {
            id: 'integration-main',
            label: 'INTEGRACIÓN',
            isActive: true,
            onClick: () => handleSelectSection('integration'),
          },
        ],
      };
    }

    if (
      proformasNavContext ||
      activeSection === 'history' ||
      activeSection === 'editor' ||
      activeSection === 'preview'
    ) {
      return {
        ariaLabel: 'Sub-navegación de Proformas',
        items: [
          {
            id: 'history',
            label: 'PROFORMAS',
            isActive: activeSection === 'history',
            onClick: () => handleSelectSection('history'),
          },
          {
            id: 'editor',
            label: 'EDITOR',
            isActive: activeSection === 'editor',
            isLocked: !isProformaConfirmed,
            title: isProformaConfirmed
              ? 'Abrir Editor de proforma'
              : 'Selecciona o crea una proforma primero para abrir Editor',
            onClick: () => handleSelectSection('editor'),
          },
          {
            id: 'preview',
            label: 'VISTA PREVIA',
            isActive: activeSection === 'preview',
            isLocked: !isProformaConfirmed,
            title: isProformaConfirmed
              ? 'Abrir Vista Previa de proforma'
              : 'Selecciona o crea una proforma primero para abrir Vista Previa',
            onClick: () => handleSelectSection('preview'),
          },
        ],
      };
    }

    if (activeSection === 'clients') {
      return {
        ariaLabel: 'Sub-navegación de Base de Datos',
        items: [
          {
            id: 'db-clientes',
            label: 'CLIENTES',
            count: savedClients.length,
            isActive: activeDatabaseTab === 'clientes',
            onClick: () =>
              setPendingDatabaseTab({
                tab: 'clientes',
                token: Date.now() + Math.random(),
              }),
          },
          {
            id: 'db-proyectos',
            label: 'PROYECTOS',
            count: projectsCache.length,
            isActive: activeDatabaseTab === 'proyectos',
            onClick: () =>
              setPendingDatabaseTab({
                tab: 'proyectos',
                token: Date.now() + Math.random(),
              }),
          },
          {
            id: 'db-terminos',
            label: 'TÉRMINOS Y CONDICIONES',
            count: terminosTemplates.length,
            isActive: activeDatabaseTab === 'terminos',
            onClick: () =>
              setPendingDatabaseTab({
                tab: 'terminos',
                token: Date.now() + Math.random(),
              }),
          },
          {
            id: 'db-especificaciones',
            label: 'ESPECIFICACIONES TÉCNICAS',
            count: aranTemplates.length,
            isActive: activeDatabaseTab === 'especificaciones',
            onClick: () =>
              setPendingDatabaseTab({
                tab: 'especificaciones',
                token: Date.now() + Math.random(),
              }),
          },
          {
            id: 'db-modulacion',
            label: 'MODULACIÓN',
            isActive: activeDatabaseTab === 'modulacion',
            onClick: () =>
              setPendingDatabaseTab({
                tab: 'modulacion',
                token: Date.now() + Math.random(),
              }),
          },
        ],
      };
    }

    return { ariaLabel: 'Navegación de módulo', items: [] };
  }, [
    authState.isAuthenticated,
    activeSection,
    activeToolModule,
    activeProjectsSubView,
    activeDatabaseTab,
    proformasNavContext,
    isProformaConfirmed,
    showIntegrationTab,
    handleSelectSection,
    savedClients.length,
    projectsCache,
    terminosTemplates.length,
    aranTemplates.length,
  ]);

  const appNotifications = useMemo<AppNotification[]>(() => {
    const items: AppNotification[] = [];
    const nowIso = new Date().toISOString();

    const activeIsDraft = isProformaDraft(proforma);
    const activeNumLabel = formatProformaNumberLabel(proforma);

    if (isProformaConfirmed && totals.total <= 0) {
      items.push({
        id: `sys-zero-total-${proforma.id}-${proforma.consecutivo}`,
        kind: 'warning',
        source: 'system',
        title: `Proforma ${activeNumLabel} en cero o negativo`,
        message: `El total general actual es ${formatMoney(totals.total, proforma.clientProject.moneda)}. Revisa los montos antes de exportar PDF.`,
        createdAt: nowIso,
        read: false,
        actionSection: 'editor',
        actionLabel: 'Ir al Editor',
      });
    }

    if (isProformaConfirmed) {
      const consecutivoNum = Number(proforma.consecutivo);
      const missingFields: string[] = [];
      if (!Number.isFinite(consecutivoNum) || consecutivoNum <= 0) {
        missingFields.push('Número / consecutivo');
      }
      if (!proforma.clientProject.cliente.trim()) {
        missingFields.push('Cliente');
      }
      if (!proforma.clientProject.proyecto.trim()) {
        missingFields.push('Proyecto');
      }
      if (missingFields.length > 0) {
        items.push({
          id: `sys-missing-key-fields-${proforma.id}`,
          kind: 'warning',
          source: 'system',
          title:
            Number.isFinite(consecutivoNum) && consecutivoNum > 0
              ? `Datos clave incompletos en Proforma Nº ${consecutivoNum}`
              : 'Datos clave incompletos en la proforma',
          message: `Falta completar: ${missingFields.join(', ')}.`,
          createdAt: nowIso,
          read: false,
          actionSection: 'editor',
          actionLabel: 'Completar en Editor',
        });
      }

      if (
        !activeIsDraft &&
        Number.isFinite(consecutivoNum) &&
        consecutivoNum > 0
      ) {
        const activeNum = Math.floor(consecutivoNum);
        const activeClienteNorm = proforma.clientProject.cliente
          .trim()
          .toLowerCase();

        const isSameActiveRecord = (rec: SavedProformaRecord): boolean => {
          if (rec.id === proforma.id || rec.data?.id === proforma.id) {
            return true;
          }
          if (
            rec.source === 'sheet' &&
            !rec.rawDatosJson &&
            rec.id === `sheet-prof-${rec.consecutivo}` &&
            Number(rec.consecutivo) === activeNum &&
            history.some(
              (h) =>
                h.id === proforma.id && Number(h.consecutivo) === activeNum
            ) &&
            (!activeClienteNorm ||
              rec.data.clientProject.cliente.trim().toLowerCase() ===
                activeClienteNorm)
          ) {
            return true;
          }
          return false;
        };

        const localDuplicates = history.filter(
          (rec) =>
            !isProformaDraft(rec) &&
            Number(rec.consecutivo) === activeNum &&
            !isSameActiveRecord(rec)
        );
        const remoteDuplicates = remoteHistory.filter(
          (rec) =>
            !isProformaDraft(rec) &&
            Number(rec.consecutivo) === activeNum &&
            !isSameActiveRecord(rec)
        );

        if (localDuplicates.length > 0 || remoteDuplicates.length > 0) {
          const origins: string[] = [];
          if (localDuplicates.length > 0) origins.push('Historial local');
          if (remoteDuplicates.length > 0) origins.push('Sheet PROFORMAS');
          const sampleMatch = remoteDuplicates[0] ?? localDuplicates[0];
          const sampleClient =
            sampleMatch?.data.clientProject.cliente.trim() ||
            'Cliente sin definir';
          items.push({
            id: `sys-duplicate-consecutivo-${proforma.id}-${activeNum}`,
            kind: 'warning',
            source: 'system',
            title: `Consecutivo Nº ${activeNum} duplicado`,
            message: `Ya existe otra proforma con el Nº ${activeNum} en ${origins.join(' y ')} (${sampleClient}). Ajusta o sincroniza el consecutivo para evitar choques.`,
            createdAt: nowIso,
            read: false,
            actionSection: 'history',
            actionLabel: 'Revisar en Proformas',
          });
        }
      }
    }

    if (cloudConfig.lastStatus === 'error') {
      items.push({
        id: 'sys-proformas-send-error',
        kind: 'error',
        source: 'system',
        title: 'Error de sincronización con PROFORMAS',
        message:
          cloudConfig.lastMessage ||
          'No se pudo enviar la última proforma al Google Sheet.',
        createdAt: nowIso,
        read: false,
        actionSection: 'integration',
        actionLabel: 'Revisar Integración',
      });
    }

    if (remoteHistoryFeedback?.ok === false) {
      items.push({
        id: 'sys-proformas-fetch-error',
        kind: 'error',
        source: 'system',
        title: 'Fallo al consultar hoja PROFORMAS',
        message: remoteHistoryFeedback.message,
        createdAt: nowIso,
        read: false,
        actionSection: 'integration',
        actionLabel: 'Revisar conexión',
      });
    }

    if (cloudConfig.aranLastStatus === 'error') {
      items.push({
        id: 'sys-specs-sync-error',
        kind: 'error',
        source: 'system',
        title: 'Fallo en ESPECIFICACIONES / Términos',
        message:
          cloudConfig.aranLastMessage ||
          'Error al consultar las plantillas de especificaciones.',
        createdAt: nowIso,
        read: false,
        actionSection: 'integration',
        actionLabel: 'Ir a Integración',
      });
    }

    if (clientsSyncFeedback?.ok === false) {
      items.push({
        id: 'sys-clients-sync-error',
        kind: 'error',
        source: 'system',
        title: 'Error al sincronizar Clientes',
        message: clientsSyncFeedback.message,
        createdAt: nowIso,
        read: false,
        actionSection: 'clients',
        actionLabel: 'Ir a Base de Datos',
      });
    }

    const trackedFollowUpRecords = mergeProformaHistoryRecords(
      history,
      remoteHistory
    );
    trackedFollowUpRecords.forEach((rec) => {
      const activeMatch =
        isProformaConfirmed &&
        (proforma.id === rec.id ||
          (proforma.consecutivo > 0 &&
            !isProformaDraft(rec) &&
            Number(rec.consecutivo) === Number(proforma.consecutivo)));
      const effectiveFollowUp = activeMatch && proforma.seguimiento
        ? proforma.seguimiento
        : getProformaFollowUpData(rec);
      const recKey =
        rec.consecutivo > 0 ? `num-${rec.consecutivo}` : `id-${rec.id}`;
      const seguimientoKey = getSeguimientoRecordKey(rec);
      const numLabel = formatProformaNumberLabel(rec);
      const clienteName =
        rec.data.clientProject.cliente.trim() || 'Cliente sin definir';

      effectiveFollowUp.reminders.forEach((rem) => {
        const bellKind = shouldTriggerFollowUpBell(rem, nowTick);
        if (!bellKind) return;
        const isOverdue = bellKind === 'overdue';
        const isToday = bellKind === 'today';
        const timePart = rem.dueTime ? ` · ${rem.dueTime}` : '';
        const linkedAction = (effectiveFollowUp.actions ?? []).find(
          (a) =>
            (rem.actionId && a.id === rem.actionId) ||
            a.reminderId === rem.id
        );
        items.push({
          id: `followup-rem-${recKey}-${rem.id}-${bellKind}`,
          kind: isOverdue ? 'error' : isToday ? 'warning' : 'reminder',
          source: 'system',
          title: isOverdue
            ? `Recordatorio vencido · Proforma ${numLabel}`
            : isToday
              ? `Recordatorio para hoy · Proforma ${numLabel}`
              : `Recordatorio mañana (día antes) · Proforma ${numLabel}`,
          message: `${rem.text} — ${clienteName} (${formatDateSpanish(rem.dueDate)}${timePart})`,
          createdAt: rem.createdAt || nowIso,
          read: false,
          actionSection: 'tools',
          targetTool: 'stats',
          actionLabel: 'Ir a Estadísticas',
          targetRecordKey: seguimientoKey,
          targetReminderId: rem.id,
          ...(linkedAction ? { targetActionId: linkedAction.id } : {}),
        });
      });
    });

    projectsCache.forEach((proj) => {
      const actions = proj.seguimiento?.actions ?? [];
      (proj.seguimiento?.reminders ?? []).forEach((rem) => {
        const bellKind = shouldTriggerFollowUpBell(rem, nowTick);
        if (!bellKind) return;
        const isOverdue = bellKind === 'overdue';
        const isToday = bellKind === 'today';
        const timePart = rem.dueTime ? ` · ${rem.dueTime}` : '';
        const linkedAction = actions.find(
          (a) =>
            (rem.actionId && a.id === rem.actionId) ||
            a.reminderId === rem.id
        );
        items.push({
          id: `proj-rem-${proj.idProyecto}-${rem.id}-${bellKind}`,
          kind: isOverdue ? 'error' : isToday ? 'warning' : 'reminder',
          source: 'system',
          title: isOverdue
            ? `Recordatorio vencido · Proyecto ${proj.idProyecto}`
            : isToday
              ? `Recordatorio para hoy · Proyecto ${proj.idProyecto}`
              : `Recordatorio mañana (día antes) · Proyecto ${proj.idProyecto}`,
          message: `${rem.text} — ${proj.nombre}${rem.dueDate ? ` (${formatDateSpanish(rem.dueDate)}${timePart})` : ''}`,
          createdAt: rem.createdAt || nowIso,
          read: false,
          actionSection: 'tools',
          targetTool: 'projects',
          targetProjectId: proj.idProyecto,
          targetReminderId: rem.id,
          ...(linkedAction ? { targetActionId: linkedAction.id } : {}),
          actionLabel: linkedAction ? 'Ir a la acción' : 'Ir al proyecto',
        });
      });
    });

    const merged = [...notificationState.reminders, ...items];
    return merged
      .filter((n) => !notificationState.dismissedIds.includes(n.id))
      .map((n) => ({
        ...n,
        read: notificationState.readIds.includes(n.id),
      }));
  }, [
    isProformaConfirmed,
    totals.total,
    proforma.id,
    proforma.consecutivo,
    proforma.isDraft,
    proforma.seguimiento,
    proforma.clientProject.moneda,
    proforma.clientProject.cliente,
    proforma.clientProject.proyecto,
    history,
    remoteHistory,
    projectsCache,
    cloudConfig.lastStatus,
    cloudConfig.lastMessage,
    cloudConfig.aranLastStatus,
    cloudConfig.aranLastMessage,
    remoteHistoryFeedback,
    clientsSyncFeedback,
    notificationState,
    nowTick,
  ]);

  const isSheetWebhookConnected =
    Boolean(cloudConfig.webhookUrl.trim()) && cloudConfig.lastStatus !== 'error';

  const blockingLoadingState = useMemo(() => {
    if (isUploadingPdfToDrive) {
      return {
        isVisible: true,
        message: 'Subiendo archivo PDF a Google Drive y vinculando referencia...',
      };
    }
    if (isLoadingDriveCatalog) {
      return {
        isVisible: true,
        message: 'Consultando carpetas y archivos PDF en Google Drive...',
      };
    }
    if (isSendingToSheet || isClosingAndSaving) {
      return {
        isVisible: true,
        message: 'Enviando y guardando proforma en Google Sheets...',
      };
    }
    if (isDeletingProforma) {
      return {
        isVisible: true,
        message: 'Eliminando proforma en Google Sheets...',
      };
    }
    if (Boolean(savingFollowUpKey)) {
      return {
        isVisible: true,
        message: 'Guardando seguimiento, documentos y notas en Google Sheets...',
      };
    }
    if (isMutatingDatabaseSheet) {
      return {
        isVisible: true,
        message: 'Actualizando registros en Google Sheets...',
      };
    }
    if (foregroundHistorySyncCount > 0) {
      return {
        isVisible: true,
        message: 'Leyendo proformas desde Google Sheets...',
      };
    }
    if (foregroundClientsSyncCount > 0 || foregroundAranSyncCount > 0) {
      return {
        isVisible: true,
        message: 'Consultando datos actualizados en Google Sheets...',
      };
    }
    return { isVisible: false, message: '' };
  }, [
    isUploadingPdfToDrive,
    isLoadingDriveCatalog,
    isSendingToSheet,
    isClosingAndSaving,
    isDeletingProforma,
    savingFollowUpKey,
    isMutatingDatabaseSheet,
    foregroundHistorySyncCount,
    foregroundClientsSyncCount,
    foregroundAranSyncCount,
  ]);

  const isCaudalActive = uiTheme === 'caudal' && authState.isAuthenticated;

  const caudalPageTitle = (() => {
    if (activeSection === 'clients') return 'Base de Datos';
    if (activeSection === 'history') return 'Proformas';
    if (activeSection === 'editor') return 'Editor de Proforma';
    if (activeSection === 'preview') return 'Vista Previa';
    if (activeSection === 'integration') return 'Integración';
    if (activeSection === 'settings') return 'Configuración';
    if (activeSection === 'tools' || activeSection === 'dashboard') {
      if (activeToolModule === 'contracts') return 'Contratos';
      if (activeToolModule === 'projects') return 'Control de Proyectos';
      if (activeToolModule === 'stats') return 'Estadísticas y Control de Proformas';
      if (activeToolModule === 'costo_modulacion') return 'Costo Modulación';
      if (activeToolModule === 'otros') return 'Otros';
      return 'Inicio';
    }
    return 'OLMO APP';
  })();

  const handleCaudalNavigateTool = (tool: ActiveToolModule) => {
    setReturnOriginState(null);
    setProformasNavContext(false);
    if (tool === 'hub') {
      handleGoHome();
      return;
    }
    setActiveToolModule(tool);
    setPendingToolsTarget({
      tool,
      token: Date.now() + Math.random(),
    });
    setActiveSection('tools');
  };

  if (isStandaloneVisualizer) {
    return (
      <div className="min-h-screen bg-white text-[#1A1A18] dark:bg-zinc-950 dark:text-zinc-100">
        <CostoWallVisualizer
          modules={visualizerModules}
          standalone
          onClose={() => {
            try {
              const url = new URL(window.location.href);
              url.searchParams.delete('view');
              window.location.assign(url.toString());
            } catch {
              window.location.assign('/');
            }
          }}
        />
      </div>
    );
  }

  if (!authState.isAuthenticated) {
    return (
      <AuthView
        mainLogo={mainLogo}
        isAuthenticated={false}
        activeSession={null}
        onLoginSuccess={handleLoginSuccess}
        onLogoutLock={handleLogoutLock}
        onNavigateSection={handleSelectSection}
      />
    );
  }

  return (
    <div
      id="olmo-app-shell"
      style={
        {
          '--olmo-header-h': `${stickyHeaderHeight}px`,
          '--olmo-workspace-top': `${
            stickyHeaderHeight +
            (shouldShowWorkingBar ? stickyWorkingBarHeight : 0)
          }px`,
        } as CSSProperties
      }
      className="min-h-screen bg-[#F7F7F6] text-zinc-900 transition-colors duration-150 dark:bg-zinc-950 dark:text-zinc-100"
    >
      {isCaudalActive && (
        <CaudalSidebar
          isOpenMobile={isCaudalSidebarOpen}
          onCloseMobile={() => setIsCaudalSidebarOpen(false)}
          activeSection={activeSection}
          activeToolModule={activeToolModule}
          showIntegrationTab={showIntegrationTab}
          activeActorName={activeActorName}
          onOpenTeamAdmin={() => setShowTeamAdminModal(true)}
          onLogoutLock={handleLogoutLock}
          onNavigateHome={handleGoHome}
          onNavigateDatabase={() => {
            setProformasNavContext(false);
            setPendingDatabaseTab({
              tab: sessionNavRef.current.lastDatabaseTab,
              token: Date.now() + Math.random(),
            });
            setActiveSection('clients');
          }}
          onNavigateProformas={() => {
            setProformasNavContext(true);
            const last = sessionNavRef.current.lastProformasSection;
            const safeTarget =
              !latestIsProformaConfirmedRef.current &&
              (last === 'editor' || last === 'preview')
                ? 'history'
                : last;
            setActiveSection(safeTarget);
          }}
          onNavigateTool={handleCaudalNavigateTool}
          onNavigateIntegration={() => {
            setReturnOriginState(captureCurrentReturnOrigin());
            setShowIntegrationTab(true);
            saveIntegrationTabEnabled(true);
            setActiveSection('integration');
          }}
          onNavigateSettings={() => {
            setReturnOriginState(null);
            setProformasNavContext(false);
            setActiveSection('settings');
          }}
        />
      )}

      <div className={isCaudalActive ? 'lg:pl-[252px]' : undefined}>
      <TopBar
        activeSection={activeSection}
        onSelectSection={handleSelectSection}
        secondaryNavItems={secondaryNavConfig.items}
        secondaryNavAriaLabel={secondaryNavConfig.ariaLabel}
        returnOrigin={topBarReturnOrigin}
        toast={toast}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        undoCount={undoCount}
        redoCount={redoCount}
        isProformaConfirmed={isProformaConfirmed}
        notificationsEnabled={notificationsEnabled}
        onToggleNotificationsEnabled={handleToggleNotificationsEnabled}
        notifications={appNotifications}
        onMarkNotificationRead={handleMarkNotificationRead}
        onDismissNotification={handleDismissNotification}
        onActivateNotification={handleActivateNotification}
        onAddReminder={handleAddReminder}
        isAuthenticated={authState.isAuthenticated}
        uiTheme={uiTheme}
        onOpenCaudalSidebar={() => setIsCaudalSidebarOpen(true)}
        caudalPageTitle={caudalPageTitle}
      />

      {isKitchenVisualizerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Visualizador de cocina aislado"
          className="fixed inset-0 z-[150] overflow-y-auto bg-white dark:bg-zinc-950"
        >
          <CostoWallVisualizer
            modules={visualizerModules}
            standalone
            onClose={() => setIsKitchenVisualizerOpen(false)}
          />
        </div>
      )}

      <main
        className={
          isCaudalActive
            ? 'w-full px-4 py-5 sm:px-6'
            : 'mx-auto max-w-[1440px] px-4 py-5 sm:px-6'
        }
      >
        {/* Desglose superior sticky siempre visible en todas las pestañas excepto ACCESO e INTEGRACIÓN */}
        {shouldShowWorkingBar && (
          <section
            ref={workingBarRef}
            aria-label="Trabajando en la cotización"
            className={`no-print sticky top-[var(--olmo-header-h,57px)] z-20 mb-4 overflow-hidden rounded-xl border transition-colors duration-150 ${
              !isProformaConfirmed
                ? 'border-red-300 bg-red-50 shadow-[0_4px_12px_-4px_rgba(220,38,38,0.14)] dark:border-red-800/80 dark:bg-[#261114] dark:shadow-none'
                : 'border-[#E3E1DA] bg-white shadow-[0_4px_12px_-4px_rgba(24,24,27,0.08)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none'
            }`}
          >
            <div
              className={`flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-1.5 ${
                !isProformaConfirmed
                  ? 'border-red-200 bg-gradient-to-r from-red-100 via-orange-100 to-amber-100 dark:border-red-900/70 dark:from-red-950/80 dark:via-orange-950/70 dark:to-amber-950/60'
                  : 'border-[#ECEAE3] bg-[#FAF9F6] dark:border-zinc-800 dark:bg-zinc-800/60'
              }`}
            >
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${
                  !isProformaConfirmed
                    ? 'text-red-800 dark:text-red-200'
                    : 'text-[#8C5A32] dark:text-[#D59B69]'
                }`}
              >
                {!isProformaConfirmed && (
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0 text-orange-600 dark:text-orange-400"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {!isProformaConfirmed
                    ? 'Trabajando en la cotización · Sin proforma seleccionada o confirmada'
                    : 'Trabajando en la cotización'}
                </span>
              </span>

              {isProformaConfirmed && proforma.consecutivo > 0 && (
                <label
                  className="inline-flex items-center gap-2 rounded-md border border-[#E3E1DA] bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:border-[#8C5A32]/50 cursor-pointer select-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-[#D59B69]/50"
                  title="Aplica únicamente a esta proforma durante la sesión actual. Si se marca, Guardar y Guardar y cerrar sobrescriben directamente en el Sheet sin volver a preguntar."
                >
                  <input
                    type="checkbox"
                    checked={isSessionAutoOverwriteEnabled}
                    onChange={(e) =>
                      handleToggleSessionAutoOverwrite(e.target.checked)
                    }
                    className="h-3.5 w-3.5 rounded border-zinc-300 text-[#8C5A32] accent-[#8C5A32] cursor-pointer dark:border-zinc-600"
                  />
                  <span>
                    Sobrescribir proforma #{proforma.consecutivo} automáticamente en esta sesión
                  </span>
                </label>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] border-collapse text-left text-xs">
                <thead>
                  <tr
                    className={`border-b text-[10.5px] font-semibold uppercase tracking-wide ${
                      !isProformaConfirmed
                        ? 'border-red-200/80 text-red-700 dark:border-red-900/60 dark:text-red-300'
                        : 'border-[#F0EEE8] text-zinc-500 dark:border-zinc-800/80 dark:text-zinc-400'
                    }`}
                  >
                    <th className="w-[125px] px-3.5 py-1.5">Consecutivo</th>
                    <th className="px-3.5 py-1.5">Cliente</th>
                    <th className="px-3.5 py-1.5">Proyecto</th>
                    <th className="w-[80px] px-3.5 py-1.5 text-center">Ítems</th>
                    <th className="w-[140px] px-3.5 py-1.5 text-right">Total</th>
                    <th className="min-w-[360px] px-3.5 py-1.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    className={
                      !isProformaConfirmed
                        ? 'bg-red-50/70 text-red-950 dark:bg-red-950/30 dark:text-red-100'
                        : 'text-zinc-800 dark:text-zinc-100'
                    }
                  >
                    <td className="px-3.5 py-2 font-mono font-semibold tabular-nums whitespace-nowrap">
                      {!isProformaConfirmed ? (
                        <span className="text-red-700 dark:text-red-300">
                          — Sin confirmar
                        </span>
                      ) : proforma.consecutivo > 0 ? (
                        <span className="text-zinc-900 dark:text-zinc-100">
                          Nº {proforma.consecutivo}
                        </span>
                      ) : (
                        <span className="text-zinc-500 dark:text-zinc-400">
                          Sin número
                        </span>
                      )}
                    </td>
                    <td
                      className="max-w-[230px] truncate px-3.5 py-2 font-medium"
                      title={
                        isProformaConfirmed
                          ? proforma.clientProject.cliente || 'Sin definir'
                          : 'Sin proforma confirmada'
                      }
                    >
                      {!isProformaConfirmed ? (
                        <span className="text-orange-800 dark:text-orange-300">
                          Selecciona, crea o importa una proforma
                        </span>
                      ) : (
                        proforma.clientProject.cliente.trim() || (
                          <span className="text-zinc-400 dark:text-zinc-500">
                            Sin definir
                          </span>
                        )
                      )}
                    </td>
                    <td
                      className="max-w-[230px] truncate px-3.5 py-2 font-medium"
                      title={
                        isProformaConfirmed
                          ? proforma.clientProject.proyecto || 'Sin definir'
                          : '—'
                      }
                    >
                      {!isProformaConfirmed ? (
                        <span className="text-red-500 dark:text-red-400">—</span>
                      ) : (
                        proforma.clientProject.proyecto.trim() || (
                          <span className="text-zinc-400 dark:text-zinc-500">
                            Sin definir
                          </span>
                        )
                      )}
                    </td>
                    <td className="px-3.5 py-2 text-center font-mono font-semibold tabular-nums whitespace-nowrap">
                      {!isProformaConfirmed ? (
                        <span className="text-red-700 dark:text-red-300">0</span>
                      ) : (
                        proforma.items.length
                      )}
                    </td>
                    <td
                      className={`px-3.5 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        !isProformaConfirmed
                          ? 'text-red-700 dark:text-red-300'
                          : totals.total <= 0
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-[#8C5A32] dark:text-[#D59B69]'
                      }`}
                    >
                      {!isProformaConfirmed
                        ? '—'
                        : formatMoney(totals.total, proforma.clientProject.moneda)}
                    </td>
                    <td className="px-3.5 py-1.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        {!isProformaConfirmed && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowCreateOrLoadModal(true);
                              if (cloudConfig.webhookUrl.trim()) {
                                void handleSyncHistoryFromSheet(true);
                              }
                            }}
                            title="Crear una nueva cotización o cargar una proforma existente"
                            className="inline-flex items-center gap-1.5 rounded-md bg-orange-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-orange-700 whitespace-nowrap shrink-0 cursor-pointer dark:bg-orange-600 dark:hover:bg-orange-500"
                          >
                            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Crear o cargar una proforma</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleWorkingBarSave()}
                          disabled={
                            !isProformaConfirmed ||
                            isSendingToSheet ||
                            isClosingAndSaving
                          }
                          title={
                            !isProformaConfirmed
                              ? 'Selecciona, crea o importa una proforma antes de guardar'
                              : isSessionAutoOverwriteEnabled
                                ? `Guardar y sobrescribir directamente la Proforma ${formatProformaNumberLabel(proforma)} en el Sheet durante esta sesión`
                                : `Guardar la Proforma ${formatProformaNumberLabel(proforma)} en el historial y en Google Sheets`
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-emerald-600 bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 dark:border-emerald-500 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                        >
                          {isSendingToSheet && !isClosingAndSaving ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {isSendingToSheet && !isClosingAndSaving
                              ? 'Guardando...'
                              : 'Guardar'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleDownloadPDF(true)}
                          disabled={!isProformaConfirmed}
                          title={
                            isProformaConfirmed
                              ? `Generar PDF de la Proforma ${formatProformaNumberLabel(proforma)}`
                              : 'Selecciona, crea o importa una proforma antes de generar el PDF'
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-black bg-black px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 dark:border-zinc-700"
                        >
                          <PdfIcon className="h-3.5 w-3.5 text-white" />
                          <span>Generar PDF</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleRequestCloseQuote}
                          disabled={!isProformaConfirmed || isSendingToSheet}
                          title={
                            isProformaConfirmed
                              ? `Cerrar la Proforma ${formatProformaNumberLabel(proforma)} actual`
                              : 'No hay ninguna cotización activa para cerrar'
                          }
                          className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 dark:border-red-800/80 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-900/60"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Cerrar cotización</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Vista principal según autenticación y sección (Acceso solo visible antes de iniciar sesión) */}
        {!authState.isAuthenticated && (
          <AuthView
            mainLogo={mainLogo}
            isAuthenticated={authState.isAuthenticated}
            activeSession={activeAuthSession}
            onLoginSuccess={handleLoginSuccess}
            onLogoutLock={handleLogoutLock}
            onNavigateSection={handleSelectSection}
          />
        )}

        {authState.isAuthenticated &&
          isProformaConfirmed &&
          activeSection === 'editor' && (
          <div className="w-full">
            {activeLinesWarning &&
              activeLinesWarning.proformaId === proforma.id && (
                <div
                  role="alert"
                  className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-700/80 dark:bg-amber-950/70 dark:text-amber-100"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300"
                      aria-hidden="true"
                    />
                    <span>{activeLinesWarning.message}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {cloudConfig.webhookUrl.trim() && (
                      <button
                        type="button"
                        disabled={isSyncingRemoteHistory}
                        onClick={() =>
                          void handleSyncHistoryFromSheet(false, {
                            bypassCache: true,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer dark:border-amber-600 dark:bg-amber-900/50 dark:text-amber-100"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            isSyncingRemoteHistory ? 'animate-spin' : ''
                          }`}
                          aria-hidden="true"
                        />
                        <span>Reintentar sincronización desde Sheet</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveLinesWarning(null)}
                      aria-label="Cerrar aviso"
                      className="rounded p-1 text-amber-800 hover:bg-amber-200/60 cursor-pointer dark:text-amber-200"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            <div
              ref={splitContainerRef}
              className={
                layoutMode === 'split'
                  ? 'flex flex-col gap-6 xl:flex-row xl:items-start xl:gap-0'
                  : 'mx-auto max-w-[1160px]'
              }
            >
              <section
                aria-label="Formulario de captura de proforma"
                style={
                  layoutMode === 'split' && isXlViewport
                    ? { width: `calc(${splitEditorPct}% - 10px)` }
                    : undefined
                }
                className={`no-print olmo-editor-scroll w-full ${
                  layoutMode === 'split'
                    ? 'xl:shrink-0 xl:sticky xl:top-[calc(var(--olmo-workspace-top,155px)+12px)] xl:max-h-[calc(100vh-var(--olmo-workspace-top,155px)-24px)] xl:overflow-y-auto xl:pr-1'
                    : ''
                }`}
              >
                <EditorPanel
                  key={proforma.id}
                  data={proforma}
                  totals={totals}
                  nextStoredConsecutivo={nextConsecutivo}
                  mainLogo={mainLogo}
                  footerLogos={activeProformaFooterLogos}
                  sheetsConfig={sheetsConfig}
                  productTemplates={productTemplates}
                  savedClients={savedClients}
                  savedProjects={normalizeProjectDirectoryList([
                    ...savedProjects,
                    ...projectsCache.map((p) => p.nombre),
                    ...history.map((r) => r.data.clientProject.proyecto),
                    ...remoteHistory.map((r) => r.data.clientProject.proyecto),
                    isProformaConfirmed ? proforma.clientProject.proyecto : '',
                  ])}
                  projectRecords={projectsCache}
                  onRegisterProject={(name) =>
                    setSavedProjects(registerSavedProject(name))
                  }
                  onChange={handleManualConsecutivoChange}
                  onConfirmManualConsecutivo={handleConfirmManualConsecutivo}
                  onSyncNextConsecutivo={handleSyncNextConsecutivo}
                  onSaveCompanyDefaults={handleSaveCompanyDefaults}
                  onSaveBankDefaults={handleSaveBankDefaults}
                  onUploadMainLogo={handleUploadMainLogo}
                  onApplyMainLogoUrl={handleApplyMainLogoUrl}
                  onResetMainLogo={handleResetMainLogo}
                  onTogglePresetFooterLogo={handleTogglePresetFooterLogo}
                  onAddFooterLogoFile={(file) => void handleAddFooterLogoFile(file)}
                  onAddFooterLogoUrl={handleAddFooterLogoUrl}
                  onChangeFooterLogoSize={handleChangeFooterLogoSize}
                  onRemoveFooterLogoById={handleRemoveFooterLogoById}
                  onClearFooterLogos={handleClearFooterLogos}
                  onSheetsConfigChange={handleSheetsConfigChange}
                  onSaveProductTemplate={handleSaveProductTemplate}
                  onDeleteProductTemplate={handleDeleteProductTemplate}
                  onSaveClientToDirectory={handleSaveClientFromEditor}
                  onGoToClientsDirectory={() => {
                    setReturnOriginState(captureCurrentReturnOrigin());
                    setProformasNavContext(false);
                    setPendingDatabaseTab({
                      tab: 'clientes',
                      token: Date.now() + Math.random(),
                    });
                    setActiveSection('clients');
                  }}
                  onGoToProjectsEditor={() => {
                    setReturnOriginState(captureCurrentReturnOrigin());
                    setProformasNavContext(false);
                    setPendingDatabaseTab({
                      tab: 'proyectos',
                      token: Date.now() + Math.random(),
                    });
                    setActiveSection('clients');
                  }}
                  aranTemplates={aranTemplates}
                  terminosTemplates={terminosTemplates}
                  specsSheetUrl={sheetShortcutUrls.specsSheetUrl}
                  aranScriptUrl={cloudConfig.aranScriptUrl ?? ''}
                  aranLastStatus={cloudConfig.aranLastStatus}
                  aranLastMessage={cloudConfig.aranLastMessage}
                  isSyncingAran={isSyncingAran}
                  onSyncAranTemplates={() => void handleSyncAranTemplates(false)}
                  onGoToIntegration={() => {
                    setReturnOriginState(captureCurrentReturnOrigin());
                    setActiveSection('integration');
                  }}
                  isSplitScrollContainer={layoutMode === 'split'}
                  layoutMode={layoutMode}
                  onChangeLayoutMode={setLayoutMode}
                  activeTab={editorTab}
                  onChangeActiveTab={setEditorTab}
                  tabScrollPositions={editorScrollByTab}
                  onSaveTabScrollPosition={handleSaveEditorTabScrollPosition}
                  undoHighlight={undoHighlight}
                  isActiveInViewport={activeSection === 'editor'}
                  translationOptions={translationOptions}
                  onChangeTranslationOptions={handleChangeTranslationOptions}
                  activeActorName={activeActorName}
                  driveImagesWebhookUrl={cloudConfig.webhookUrl}
                  driveImagesSecretToken={cloudConfig.secretToken}
                />
              </section>

              {layoutMode === 'split' && (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Divisor ajustable entre Editor y Vista Previa"
                  aria-valuemin={28}
                  aria-valuemax={72}
                  aria-valuenow={Math.round(splitEditorPct)}
                  tabIndex={0}
                  title="Arrastra para ajustar el ancho de Editor y Vista Previa (doble clic para centrar)"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setIsDraggingSplit(true);
                  }}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setIsDraggingSplit(true);
                  }}
                  onDoubleClick={() => {
                    setSplitEditorPct(48);
                    try {
                      window.localStorage.setItem('olmo_split_editor_pct_v1', '48');
                    } catch {
                      // ignore storage errors
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                      e.preventDefault();
                      const delta = e.key === 'ArrowLeft' ? -2 : 2;
                      setSplitEditorPct((prev) => {
                        const next = Math.min(
                          72,
                          Math.max(28, Math.round((prev + delta) * 10) / 10)
                        );
                        try {
                          window.localStorage.setItem(
                            'olmo_split_editor_pct_v1',
                            String(next)
                          );
                        } catch {
                          // ignore storage errors
                        }
                        return next;
                      });
                    }
                  }}
                  className={`no-print group hidden xl:flex xl:w-5 xl:shrink-0 xl:sticky xl:top-[calc(var(--olmo-workspace-top,155px)+12px)] xl:h-[calc(100vh-var(--olmo-workspace-top,155px)-36px)] cursor-col-resize select-none items-center justify-center focus:outline-none ${
                    isDraggingSplit ? 'z-20' : ''
                  }`}
                >
                  <div
                    className={`h-full w-0.5 rounded-full transition-colors ${
                      isDraggingSplit
                        ? 'bg-[#8C5A32] dark:bg-amber-400'
                        : 'bg-[#E5E4DF] group-hover:bg-[#8C5A32]/70 dark:bg-zinc-800 dark:group-hover:bg-amber-400/70'
                    }`}
                  />
                  <div
                    className={`absolute flex h-10 w-3.5 items-center justify-center rounded-full border shadow-xs transition-colors ${
                      isDraggingSplit
                        ? 'border-[#8C5A32] bg-[#8C5A32] text-white dark:border-amber-400 dark:bg-amber-500 dark:text-zinc-950'
                        : 'border-[#DCDAD3] bg-white text-zinc-400 group-hover:border-[#8C5A32] group-hover:text-[#8C5A32] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-500 dark:group-hover:border-amber-400 dark:group-hover:text-amber-400'
                    }`}
                  >
                    <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                </div>
              )}

              {layoutMode === 'split' && (
                <section
                  aria-label="Vista previa del documento en 3 páginas"
                  className="w-full min-w-0 xl:flex-1"
                >
                  <ProformaPreview
                    data={proforma}
                    totals={totals}
                    mainLogo={mainLogo}
                    footerLogos={activeProformaFooterLogos}
                    canEditVisualRefs={isProformaConfirmed}
                    onChangeVisualReferenceSize={handleChangeVisualReferenceSize}
                    onUpdateVisualReference={handleUpdateVisualReference}
                    onReorderVisualReferences={handleReorderVisualReferences}
                    onChangeTableColumnWidths={handleChangeTableColumnWidths}
                    onUpdateFooterLogo={handleUpdateFooterLogo}
                    onToggleProductCellMerge={handleToggleProductCellMerge}
                    onUnmergeProductCellSpan={handleUnmergeProductCellSpan}
                    translationOptions={translationOptions}
                    onChangeTranslationOptions={handleChangeTranslationOptions}
                    onNavigateToEditorSection={handleNavigateToEditorSection}
                  />
                </section>
              )}
            </div>
          </div>
        )}

        {authState.isAuthenticated &&
          isProformaConfirmed &&
          activeSection === 'preview' && (
          <div className="w-full">
            <div className="mx-auto max-w-[1060px]">
              <ProformaPreview
                data={proforma}
                totals={totals}
                mainLogo={mainLogo}
                footerLogos={activeProformaFooterLogos}
                canEditVisualRefs={isProformaConfirmed}
                showPageThumbnails
                onChangeVisualReferenceSize={handleChangeVisualReferenceSize}
                onUpdateVisualReference={handleUpdateVisualReference}
                onReorderVisualReferences={handleReorderVisualReferences}
                onChangeTableColumnWidths={handleChangeTableColumnWidths}
                onUpdateFooterLogo={handleUpdateFooterLogo}
                onToggleProductCellMerge={handleToggleProductCellMerge}
                onUnmergeProductCellSpan={handleUnmergeProductCellSpan}
                translationOptions={translationOptions}
                onChangeTranslationOptions={handleChangeTranslationOptions}
                onNavigateToEditorSection={handleNavigateToEditorSection}
              />
            </div>
          </div>
        )}

        {authState.isAuthenticated && activeSection === 'clients' && (
          <ClientsView
            clients={savedClients}
            importConfig={clientsImportConfig}
            onImportConfigChange={handleClientsImportConfigChange}
            onImportClients={handleImportClients}
            onSaveClient={(payload, id) =>
              handleSaveClientInDirectory(payload, id, true)
            }
            onDuplicateClient={handleDuplicateClient}
            onDeleteClient={handleDeleteClient}
            onUseClientInProforma={handleUseClientInProforma}
            hasActiveProforma={isProformaConfirmed}
            onGoToEditor={() => setActiveSection('editor')}
            onNotify={showToast}
            isSyncingClients={isSyncingClients}
            clientsSyncFeedback={clientsSyncFeedback}
            onSyncClientsFromSheet={() => handleSyncClientsFromSheet(false)}
            onClearClientsSyncFeedback={() => setClientsSyncFeedback(null)}
            clientsSheetUrl={sheetShortcutUrls.clientsSheetUrl}
            terminosTemplates={terminosTemplates}
            aranTemplates={aranTemplates}
            specsSheetUrl={sheetShortcutUrls.specsSheetUrl}
            aranScriptUrl={cloudConfig.aranScriptUrl ?? ''}
            aranLastStatus={cloudConfig.aranLastStatus}
            isSyncingSpecsAndTerminos={isSyncingAran}
            onSyncSpecsAndTerminos={() => handleSyncAranTemplates(false)}
            onSaveTerminoTemplate={handleSaveTerminoTemplate}
            onSaveSpecTemplate={handleSaveSpecTemplate}
            projects={projectsCache}
            onProjectsChange={handleProjectsCacheChange}
            onOpenProjectInControl={(projectId) => {
              const token = Date.now() + Math.random();
              setReturnOriginState(captureCurrentReturnOrigin());
              skipNextProjectsRestoreRef.current = true;
              setProformasNavContext(false);
              setActiveToolModule('projects');
              setActiveSection('tools');
              setPendingToolsTarget({
                token,
                tool: 'projects',
                projectFocus: {
                  token,
                  projectId,
                  tab: 'semanas',
                },
              });
            }}
            initialTabRequest={pendingDatabaseTab}
            onConsumeInitialTabRequest={() => setPendingDatabaseTab(null)}
            onActiveBlockChange={handleDatabaseTabChange}
          />
        )}

        {authState.isAuthenticated && activeSection === 'history' && (
          <>
            <HistoryView
              records={history}
              remoteRecords={remoteHistory}
              activeProformaId={isProformaConfirmed ? proforma.id : ''}
              hasAppsScriptUrl={Boolean(cloudConfig.webhookUrl.trim())}
              isSyncingSheet={isSyncingRemoteHistory}
              lastSheetSyncAt={lastRemoteHistorySyncAt}
              sheetSyncFeedback={remoteHistoryFeedback}
              onSyncFromSheet={() => void handleSyncHistoryFromSheet(false)}
              onRetrySyncBypassCache={() =>
                void handleSyncHistoryFromSheet(false, { bypassCache: true })
              }
              onGoToIntegration={() => {
                setReturnOriginState(captureCurrentReturnOrigin());
                setShowIntegrationTab(true);
                saveIntegrationTabEnabled(true);
                setActiveSection('integration');
              }}
              onPreviewRecord={handlePreviewHistoryRecord}
              onOpenRecord={handleOpenRecord}
              onDuplicateRecord={handleDuplicateRecord}
              onDeleteRecord={handleRequestDeleteRecord}
              onDownloadRecordPDF={handleDownloadRecordPDF}
              onGoToEditor={() => setActiveSection('editor')}
              onNewProforma={handleRequestNewProforma}
              proformasSheetUrl={sheetShortcutUrls.proformasSheetUrl}
              mainLogo={mainLogo}
              footerLogos={[]}
            />
            {historyPreviewRecord && (
              <ProformaHistoryPreviewView
                initialRecord={historyPreviewRecord}
                records={mergedHistoryForModal}
                mainLogo={mainLogo}
                footerLogos={[]}
                isLoading={isSyncingRemoteHistory}
                hasWebhookUrl={Boolean(cloudConfig.webhookUrl.trim())}
                onBack={() => setHistoryPreviewRecord(null)}
                onEditRecord={(record) => {
                  handleOpenRecord(record);
                }}
                onDuplicateRecord={handleDuplicateRecord}
                onDeleteRecord={handleRequestDeleteRecord}
                onRefreshList={() => void handleSyncHistoryFromSheet(false)}
                onRetrySyncBypassCache={() =>
                  void handleSyncHistoryFromSheet(false, { bypassCache: true })
                }
              />
            )}
          </>
        )}

        {authState.isAuthenticated && activeSection === 'integration' && (
          <IntegrationView
            config={cloudConfig}
            proforma={proforma}
            totals={totals}
            onSaveConfig={handleSaveCloudConfig}
            aranTemplatesCount={aranTemplates.length}
            terminosTemplatesCount={terminosTemplates.length}
            sheetShortcutUrls={sheetShortcutUrls}
            onSaveSheetShortcutUrls={handleSaveSheetShortcutUrls}
          />
        )}

        {authState.isAuthenticated && activeSection === 'settings' && (
          <SettingsView
            isProformaConfirmed={isProformaConfirmed}
            isSendingToSheet={isSendingToSheet}
            isSheetWebhookConnected={isSheetWebhookConnected}
            showIntegrationTab={showIntegrationTab}
            onToggleIntegrationTab={() => {
              setShowIntegrationTab((prev) => {
                const next = !prev;
                saveIntegrationTabEnabled(next);
                return next;
              });
            }}
            onDownloadPDF={() => void handleDownloadPDF()}
            onSendToSheet={() => void handleSendProformaToSheet()}
            onImportDraftFile={(file) => void handleImportDraftFile(file)}
            onOpenImportFromSheet={handleOpenImportFromSheetModal}
            onOpenKitchenVisualizer={() => {
              setVisualizerModules(loadVisualizerModulesSnapshot());
              setIsKitchenVisualizerOpen(true);
            }}
            kitchenVisualizerHref={kitchenVisualizerHref}
            uiTheme={uiTheme}
            onChangeUiTheme={handleChangeUiTheme}
            themeMode={themeMode}
            onChangeThemeMode={handleChangeThemeMode}
            fontScale={fontScale}
            onChangeFontScale={handleChangeFontScale}
            autoRefreshMinutes={autoRefreshMinutes}
            onChangeAutoRefreshMinutes={handleChangeAutoRefreshMinutes}
            activeActorName={activeActorName}
            onOpenTeamAdmin={() => setShowTeamAdminModal(true)}
            onLogoutLock={handleLogoutLock}
          />
        )}

        {authState.isAuthenticated &&
          (activeSection === 'tools' || activeSection === 'dashboard') && (
            <ToolsHubView
              proforma={proforma}
              isProformaConfirmed={isProformaConfirmed}
              history={history}
              remoteHistory={remoteHistory}
              companyDefaults={loadSavedCompanyDefaults()}
              mainLogo={mainLogo}
              defaultFooterLogos={
                activeProformaFooterLogos.length > 0
                  ? activeProformaFooterLogos
                  : loadFooterLogos()
              }
              themeMode={themeMode}
              translationOptions={translationOptions}
              hasAppsScriptUrl={Boolean(cloudConfig.webhookUrl.trim())}
              isSyncingSheet={isSyncingRemoteHistory}
              savingFollowUpKey={savingFollowUpKey}
              onSyncFromSheet={() => void handleSyncHistoryFromSheet(false)}
              onGoToIntegration={() => {
                setReturnOriginState(captureCurrentReturnOrigin());
                setShowIntegrationTab(true);
                saveIntegrationTabEnabled(true);
                setActiveSection('integration');
              }}
              onUpdateFollowUp={handleUpdateProformaFollowUp}
              onUpdateFollowUpBatch={handleUpdateProformaFollowUpBatch}
              onFetchDrivePdfs={handleFetchDrivePdfs}
              onGoToHistory={() => {
                setProformasNavContext(true);
                const last = sessionNavRef.current.lastProformasSection;
                const safeTarget =
                  !latestIsProformaConfirmedRef.current &&
                  (last === 'editor' || last === 'preview')
                    ? 'history'
                    : last;
                setActiveSection(safeTarget);
              }}
              onGoToDatabase={() => {
                setProformasNavContext(false);
                setPendingDatabaseTab({
                  tab: sessionNavRef.current.lastDatabaseTab,
                  token: Date.now() + Math.random(),
                });
                setActiveSection('clients');
              }}
              onGoToDatabaseProjects={() => {
                setReturnOriginState(captureCurrentReturnOrigin());
                setProformasNavContext(false);
                setPendingDatabaseTab({
                  tab: 'proyectos',
                  token: Date.now() + Math.random(),
                });
                setActiveSection('clients');
              }}
              onGoToDatabaseModulacion={() => {
                setReturnOriginState(captureCurrentReturnOrigin());
                setProformasNavContext(false);
                setPendingDatabaseTab({
                  tab: 'modulacion',
                  token: Date.now() + Math.random(),
                });
                setActiveSection('clients');
              }}
              onGoToEditor={() => {
                setReturnOriginState(captureCurrentReturnOrigin());
                handleSelectSection('editor');
              }}
              onNewProforma={handleRequestNewProforma}
              onOpenProformaRecord={handleOpenRecord}
              projects={projectsCache}
              onProjectsChange={handleProjectsCacheChange}
              driveCatalog={driveCatalog}
              isLoadingDriveCatalog={isLoadingDriveCatalog}
              driveCatalogError={driveCatalogError}
              onRefreshDriveCatalog={(forceRefresh) =>
                void handleRefreshDriveCatalog(forceRefresh)
              }
              onLoadDriveSubfolder={handleLoadDriveSubfolder}
              navigationTarget={pendingToolsTarget}
              onConsumeNavigationTarget={() => setPendingToolsTarget(null)}
              homeResetToken={homeResetToken}
              onActiveToolChange={handleActiveToolChange}
              projectsSubViewRequest={pendingProjectsSubView}
              onConsumeProjectsSubViewRequest={() =>
                setPendingProjectsSubView(null)
              }
              onProjectsSubViewChange={handleProjectsSubViewChange}
              initialStatsViewMode={sessionNav.lastStatsViewMode}
              onStatsViewModeChange={handleStatsViewModeChange}
              onNotify={showToast}
              driveImagesWebhookUrl={cloudConfig.webhookUrl}
              driveImagesSecretToken={cloudConfig.secretToken}
              onSendExtractedItemsToProforma={(items, sourceLabel) => {
                if (!items.length) return;
                const fresh = createInitialProforma(0, true);
                fresh.isDraft = true;
                fresh.consecutivo = 0;
                fresh.draftCode = 'Borrador';
                fresh.proformaType = 'mobiliario';
                fresh.company = loadSavedCompanyDefaults();
                fresh.bankAccount = loadSavedBankDefaults();
                fresh.signatures.representanteNombre =
                  latestProformaRef.current.signatures.representanteNombre;
                fresh.items = items;
                if (
                  items.some(
                    (it) =>
                      Boolean(it.acabado?.trim()) ||
                      Boolean(it.acabadoImagen?.trim())
                  )
                ) {
                  fresh.showAcabadoColumn = true;
                }
                const tracedFresh = applyProformaTraceability(
                  fresh,
                  activeActorNameRef.current,
                  'crear',
                  `Importado desde ${sourceLabel} (${items.length} línea(s))`,
                  activeAuthSessionRef.current?.email
                );
                setActiveLinesWarning(null);
                setReturnOriginState(captureCurrentReturnOrigin());
                setSessionAutoOverwrite(null);
                setSyncedBaselineForProforma(null);
                confirmActiveProforma();
                hasEditedSinceLoadRef.current = true;
                resetProforma(tracedFresh);
                saveDraftProforma(tracedFresh);
                setEditorTab('productos');
                setProformasNavContext(true);
                setActiveSection('editor');
                showToast(
                  `${items.length} línea(s) enviadas a un borrador nuevo de Proformas desde ${sourceLabel}.`
                );
              }}
              onSendCostoModulacionToProforma={(
                quotedItems: CostoModulacionSendProformaItem[]
              ) => {
                if (!quotedItems.length) return;
                void (async () => {
                  const nextNum = await refreshRemoteAndComputeNextConsecutivo();
                  const fresh = createInitialProforma(nextNum, true);
                  fresh.isDraft = false;
                  fresh.consecutivo = nextNum;
                  fresh.proformaType = 'mobiliario';
                  fresh.company = loadSavedCompanyDefaults();
                  fresh.bankAccount = loadSavedBankDefaults();
                  fresh.signatures.representanteNombre =
                    latestProformaRef.current.signatures.representanteNombre;

                  const mappedItems: ProductLineItem[] = quotedItems.map((it, idx) => {
                    const descParts = [it.descripcion];
                    if (it.componentesResumen) {
                      descParts.push(`Incluye: ${it.componentesResumen}`);
                    }
                    descParts.push(
                      `Línea: ${it.linea} · Vigencia: ${it.vigencia} · Físico: ${it.pesoTotalKg.toFixed(2)} kg / ${it.volumenTotalM3.toFixed(3)} m³ / ${it.bultosTotal.toFixed(0)} bultos`
                    );
                    const totalLine =
                      Math.round(it.precioUnitario * it.cantidad * 100) / 100;
                    return {
                      id: `cm-item-${Date.now()}-${idx}`,
                      producto: it.codigo,
                      descripcion: descParts.join('\n'),
                      cantidad: it.cantidad,
                      unidad: 'Und.',
                      valorUnitario: it.precioUnitario,
                      valor: totalLine,
                      cantidadUnlocked: true,
                      ...(it.imagenUrl ? { imagen: it.imagenUrl } : {}),
                    };
                  });

                  const totalKg = quotedItems.reduce(
                    (s, i) => s + i.pesoTotalKg,
                    0
                  );
                  const totalM3 = quotedItems.reduce(
                    (s, i) => s + i.volumenTotalM3,
                    0
                  );
                  const totalBultos = quotedItems.reduce(
                    (s, i) => s + i.bultosTotal,
                    0
                  );

                  fresh.items = mappedItems;
                  fresh.notasFinales = `${DEFAULT_NOTAS_FINALES}\nResumen físico estimado: ${totalKg.toFixed(2)} kg · ${totalM3.toFixed(3)} m³ · ${totalBultos.toFixed(0)} bultos.`;

                  const tracedFresh = applyProformaTraceability(
                    fresh,
                    activeActorNameRef.current,
                    'crear',
                    `Importado desde Costo Modulación (${quotedItems.length} módulo(s))`,
                    activeAuthSessionRef.current?.email
                  );

                  setReturnOriginState(captureCurrentReturnOrigin());
                  setSessionAutoOverwrite(null);
                  setSyncedBaselineForProforma(null);
                  confirmActiveProforma();
                  hasEditedSinceLoadRef.current = true;
                  resetProforma(tracedFresh);
                  saveDraftProforma(tracedFresh);
                  setNextConsecutivoState(setNextConsecutivo(nextNum + 1));
                  setProformasNavContext(true);
                  setActiveSection('editor');
                  setEditorTab('productos');
                  showToast(
                    `Proforma Nº ${nextNum} creada con ${quotedItems.length} módulo(s) de Costo Modulación.`
                  );
                })();
              }}
            />
          )}
      </main>
      </div>

      {showNewQuoteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-quote-dialog-title"
          className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E5E4DF] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start gap-3">
              <div className="rounded-md bg-amber-50 p-2 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex-1">
                <h2
                  id="new-quote-dialog-title"
                  className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  ¿Iniciar una nueva cotización limpia?
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  La proforma actual ({formatProformaNumberLabel(proforma)}) tiene cambios sin guardar en el historial. Al continuar se iniciará una nueva cotización con el siguiente consecutivo disponible, sin afectar las cotizaciones ya guardadas en el Historial.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewQuoteConfirm(false)}
                className="rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveAndStartNewProforma}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Guardar y crear nueva</span>
              </button>
              <button
                type="button"
                onClick={executeNewProforma}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sí, nueva cotización</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {pendingLoadDraft && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="load-draft-dialog-title"
          className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E5E4DF] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start gap-3">
              <div className="rounded-md bg-[#FAF6F1] p-2 text-[#8C5A32] dark:bg-zinc-800 dark:text-[#D59B69]">
                <FileJson className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex-1">
                <h2
                  id="load-draft-dialog-title"
                  className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  ¿Cargar Proforma {formatProformaNumberLabel(pendingLoadDraft.data)} en el editor?
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  Se reemplazará la cotización actual en el editor ({formatProformaNumberLabel(proforma)}) con todos los datos completos de esta cotización ({pendingLoadDraft.data.clientProject.cliente || 'Cliente sin definir'} · {pendingLoadDraft.data.items.length} ítem(s)) para que puedas seguir editándola y exportarla.
                </p>
                <p className="mt-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  Origen: <span className="text-zinc-800 dark:text-zinc-200">{pendingLoadDraft.sourceLabel}</span>
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingLoadDraft(null)}
                className="rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Cancelar
              </button>
              {hasUnsavedProformaChanges(proforma, history) && (
                <button
                  type="button"
                  onClick={() => void handleSaveCurrentAndLoadPendingDraft()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Guardar actual y cargar</span>
                </button>
              )}
              <button
                type="button"
                onClick={executeLoadPendingDraft}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sí, cargar y editar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showSendToSheetConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="send-sheet-dialog-title"
          className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E5E4DF] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start gap-3">
              <div className="rounded-md bg-[#FAF6F1] p-2 text-[#8C5A32] dark:bg-zinc-800 dark:text-[#D59B69]">
                <CloudUpload className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex-1">
                <h2
                  id="send-sheet-dialog-title"
                  className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  ¿Enviar Proforma {formatProformaNumberLabel(proforma)} al Google Sheet?
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  Se registrará o actualizará esta cotización en la pestaña{' '}
                  <strong className="text-zinc-900 dark:text-zinc-100">
                    PROFORMAS
                  </strong>{' '}
                  de tu Google Sheet conectado.
                </p>

                <div className="mt-3 space-y-1 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] p-3 text-xs dark:border-zinc-800 dark:bg-zinc-800/60">
                  <div>
                    <span className="font-semibold text-zinc-600 dark:text-zinc-400">
                      Consecutivo:{' '}
                    </span>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {formatProformaNumberLabel(proforma)}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-600 dark:text-zinc-400">
                      Cliente:{' '}
                    </span>
                    <span className="text-zinc-800 dark:text-zinc-200">
                      {proforma.clientProject.cliente.trim() || 'Sin definir'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-600 dark:text-zinc-400">
                      Proyecto:{' '}
                    </span>
                    <span className="text-zinc-800 dark:text-zinc-200">
                      {proforma.clientProject.proyecto.trim() || 'Sin definir'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-600 dark:text-zinc-400">
                      Total:{' '}
                    </span>
                    <span className="font-mono font-semibold text-[#8C5A32] dark:text-[#D59B69]">
                      {formatMoney(totals.total, proforma.clientProject.moneda)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSendToSheetConfirm(false)}
                className="rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void executeSendProformaToSheet()}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 cursor-pointer dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sí, enviar al Sheet</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showCreateOrLoadModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-or-load-dialog-title"
          className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-md rounded-xl border border-[#E5E4DF] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start gap-3">
              <div className="rounded-md bg-[#FAF6F1] p-2 text-[#8C5A32] dark:bg-zinc-800 dark:text-[#D59B69]">
                <FilePlus2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex-1">
                <h2
                  id="create-or-load-dialog-title"
                  className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  Crear o cargar una proforma
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  Elige si deseas iniciar una cotización nueva (con el siguiente consecutivo disponible) o importar una proforma desde Google Sheet (PROFORMAS).
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setShowCreateOrLoadModal(false);
                  handleRequestNewProforma();
                }}
                className="flex w-full items-center justify-between rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                <span className="inline-flex items-center gap-2">
                  <FilePlus2 className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" aria-hidden="true" />
                  <span>Crear nueva cotización</span>
                </span>
                <span className="font-mono text-[11px] font-semibold text-[#8C5A32] dark:text-[#D59B69]">
                  Nº {nextConsecutivo}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowCreateOrLoadModal(false);
                  handleOpenImportFromSheetModal();
                }}
                className="flex w-full items-center justify-between rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <span className="inline-flex items-center gap-2">
                  <CloudUpload className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Importar desde Google Sheet (PROFORMAS)</span>
                </span>
              </button>
            </div>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowCreateOrLoadModal(false)}
                className="rounded-md border border-[#DCDAD3] bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {showCloseQuoteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-quote-dialog-title"
          className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/45 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-lg rounded-xl border border-[#E5E4DF] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start gap-3">
              <div className="rounded-md bg-amber-50 p-2 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h2
                    id="close-quote-dialog-title"
                    className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
                  >
                    ¿Estás seguro que deseas cerrar sin guardar?
                  </h2>
                  <button
                    type="button"
                    disabled={isClosingAndSaving || isSendingToSheet}
                    onClick={() => setShowCloseQuoteConfirm(false)}
                    aria-label="Seguir editando"
                    title="Seguir editando"
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-45 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  La Proforma{' '}
                  <strong className="font-mono text-zinc-900 dark:text-zinc-100">
                    {formatProformaNumberLabel(proforma)}
                  </strong>{' '}
                  tiene cambios recientes que aún no se han guardado en el Sheet
                  desde el último guardado. Si cierras sin guardar, la cotización
                  quedará amparada a lo último guardado en el Sheet.
                </p>

                <div className="mt-3 space-y-1 rounded-md border border-[#E5E4DF] bg-[#FAF9F6] p-3 text-xs dark:border-zinc-800 dark:bg-zinc-800/60">
                  <div>
                    <span className="font-semibold text-zinc-600 dark:text-zinc-400">
                      Consecutivo:{' '}
                    </span>
                    <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                      {formatProformaNumberLabel(proforma)}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-600 dark:text-zinc-400">
                      Cliente:{' '}
                    </span>
                    <span className="text-zinc-800 dark:text-zinc-200">
                      {proforma.clientProject.cliente.trim() || 'Sin definir'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-600 dark:text-zinc-400">
                      Proyecto:{' '}
                    </span>
                    <span className="text-zinc-800 dark:text-zinc-200">
                      {proforma.clientProject.proyecto.trim() || 'Sin definir'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-600 dark:text-zinc-400">
                      Total:{' '}
                    </span>
                    <span className="font-mono font-semibold text-[#8C5A32] dark:text-[#D59B69]">
                      {formatMoney(totals.total, proforma.clientProject.moneda)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isClosingAndSaving || isSendingToSheet}
                onClick={handleCloseWithoutSaving}
                className="rounded-md border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-45 cursor-pointer dark:border-red-800/80 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-900/60"
              >
                Sí, cerrar sin guardar
              </button>
              <button
                type="button"
                disabled={isClosingAndSaving || isSendingToSheet}
                onClick={() => void handleSaveAndCloseQuote()}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-45 cursor-pointer dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {isClosingAndSaving || isSendingToSheet ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {isClosingAndSaving || isSendingToSheet
                    ? 'Guardando y enviando...'
                    : 'No, guardar y cerrar'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <PdfExportDriveModal
        isOpen={Boolean(pdfExportModal)}
        fileName={pdfExportModal?.fileName ?? 'Proforma.pdf'}
        pdfBlob={pdfExportModal?.pdfBlob ?? null}
        targetLabel={
          pdfExportModal
            ? formatProformaNumberLabel(pdfExportModal.targetData)
            : ''
        }
        clientName={
          pdfExportModal?.targetData.clientProject.cliente.trim() ?? ''
        }
        hasAppsScriptUrl={Boolean(cloudConfig.webhookUrl.trim())}
        proformasTree={driveCatalog?.proformasTree ?? null}
        isLoadingDrive={isLoadingDriveCatalog}
        driveError={driveCatalogError}
        isUploadingToDrive={isUploadingPdfToDrive}
        isClosingAndSaving={isClosingAndSaving || isSendingToSheet}
        isDriveUploadLocked
        uploadedPdf={pdfExportModal?.uploadedPdf ?? null}
        isActiveTarget={Boolean(pdfExportModal?.isActiveTarget)}
        onRefreshDriveCatalog={() => void handleRefreshDriveCatalog()}
        onLoadSubfolder={handleLoadDriveSubfolder}
        onDownloadLocal={async (customFileName) => {
          if (!pdfExportModal?.pdfBlob) return;
          const res = await savePdfBlobLocally(
            pdfExportModal.pdfBlob,
            customFileName
          );
          if (res.canceled) {
            showToast('Descarga local cancelada.');
          } else {
            showToast(`PDF "${customFileName}" descargado en tu dispositivo.`);
          }
        }}
        onUploadToDrive={handleUploadPdfToDrive}
        onContinueWorking={() => setPdfExportModal(null)}
        onSaveAndClose={
          pdfExportModal?.isActiveTarget
            ? () => void handleSaveAndCloseQuote()
            : undefined
        }
      />

      {overwriteSheetConfirm && (() => {
        const existingRec = overwriteSheetConfirm.existingRecord;
        const parsedSheetData = existingRec.rawDatosJson
          ? parseProformaFromJsonInput(
              existingRec.rawDatosJson,
              existingRec.consecutivo
            )
          : null;
        const existingData = parsedSheetData ?? existingRec.data;
        const existingTotals = computeProformaTotals(existingData);
        const existingCurrency = existingData.clientProject.moneda;
        const existingDisplayTotal =
          existingTotals.total > 0 ? existingTotals.total : existingRec.total;

        const existingCliente =
          existingData.clientProject.cliente.trim() || 'Sin definir';
        const newCliente =
          proforma.clientProject.cliente.trim() || 'Sin definir';
        const existingProyecto =
          existingData.clientProject.proyecto.trim() || 'Sin definir';
        const newProyecto =
          proforma.clientProject.proyecto.trim() || 'Sin definir';
        const existingItemsCount = existingData.items.length;
        const newItemsCount = proforma.items.length;

        const existingSubtotalStr = formatMoney(
          existingTotals.subtotal,
          existingCurrency
        );
        const newSubtotalStr = formatMoney(
          totals.subtotal,
          proforma.clientProject.moneda
        );
        const existingIvaStr = `${existingData.taxRate}% (${formatMoney(
          existingTotals.impuesto,
          existingCurrency
        )})`;
        const newIvaStr = `${proforma.taxRate}% (${formatMoney(
          totals.impuesto,
          proforma.clientProject.moneda
        )})`;
        const existingTotalStr = formatMoney(
          existingDisplayTotal,
          existingCurrency
        );
        const newTotalStr = formatMoney(
          totals.total,
          proforma.clientProject.moneda
        );

        const comparisonRows = [
          {
            label: 'Consecutivo',
            currentVal: formatProformaNumberLabel(existingRec),
            newVal: formatProformaNumberLabel(proforma),
            changed:
              formatProformaNumberLabel(existingRec) !==
              formatProformaNumberLabel(proforma),
          },
          {
            label: 'Cliente',
            currentVal: existingCliente,
            newVal: newCliente,
            changed: existingCliente !== newCliente,
          },
          {
            label: 'Proyecto',
            currentVal: existingProyecto,
            newVal: newProyecto,
            changed: existingProyecto !== newProyecto,
          },
          {
            label: 'Cantidad de ítems',
            currentVal: `${existingItemsCount} ítem(s)`,
            newVal: `${newItemsCount} ítem(s)`,
            changed: existingItemsCount !== newItemsCount,
          },
          {
            label: 'Subtotal',
            currentVal: existingSubtotalStr,
            newVal: newSubtotalStr,
            changed: existingSubtotalStr !== newSubtotalStr,
          },
          {
            label: 'IVA',
            currentVal: existingIvaStr,
            newVal: newIvaStr,
            changed: existingIvaStr !== newIvaStr,
          },
          {
            label: 'Total',
            currentVal: existingTotalStr,
            newVal: newTotalStr,
            changed: existingTotalStr !== newTotalStr,
            highlightTotal: true,
          },
        ];

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="overwrite-sheet-dialog-title"
            className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/75"
          >
            <div
              className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-xl border border-amber-300 bg-white shadow-2xl transition-all duration-150 dark:border-amber-800/80 dark:bg-zinc-900 ${
                overwriteModalTab === 'previews' ? 'max-w-6xl' : 'max-w-2xl'
              }`}
            >
              {/* Encabezado y pestañas internas */}
              <div className="border-b border-[#E5E4DF] px-5 pt-5 pb-3 dark:border-zinc-800">
                <div className="flex items-start gap-3">
                  <div className="rounded-md bg-amber-100 p-2 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                    <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2
                      id="overwrite-sheet-dialog-title"
                      className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
                    >
                      ¿Estás seguro que deseas sobrescribir la proforma {formatProformaNumberLabel(proforma)}?
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                      Ya existe una fila para la proforma{' '}
                      <strong className="font-mono text-zinc-900 dark:text-zinc-100">
                        {formatProformaNumberLabel(proforma)}
                      </strong>{' '}
                      en la pestaña{' '}
                      <strong className="text-zinc-900 dark:text-zinc-100">
                        PROFORMAS
                      </strong>{' '}
                      de Google Sheets. Si confirmas, se reemplazará la versión actual alojada en el Sheet con los nuevos datos.
                    </p>
                  </div>
                </div>

                <div
                  role="tablist"
                  aria-label="Modo de comparación de proforma"
                  className="mt-4 inline-flex items-center rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-0.5 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={overwriteModalTab === 'table'}
                    onClick={() => setOverwriteModalTab('table')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      overwriteModalTab === 'table'
                        ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-950 dark:text-zinc-100'
                        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    Cuadro comparativo
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={overwriteModalTab === 'previews'}
                    onClick={() => setOverwriteModalTab('previews')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      overwriteModalTab === 'previews'
                        ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-950 dark:text-zinc-100'
                        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                    }`}
                  >
                    Comparar vistas previas
                  </button>
                </div>
              </div>

              {/* Contenido desplazable según pestaña activa */}
              <div className="flex-1 overflow-y-auto px-5 py-4">
                {overwriteModalTab === 'table' ? (
                  <div className="overflow-hidden rounded-lg border border-[#E5E4DF] dark:border-zinc-800">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/70 dark:text-zinc-300">
                          <th className="w-[165px] px-3 py-2">Campo</th>
                          <th className="px-3 py-2">Versión actual en Sheet</th>
                          <th className="px-3 py-2">Nueva versión</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE6] dark:divide-zinc-800">
                        {comparisonRows.map((row) => (
                          <tr
                            key={row.label}
                            className={
                              row.changed
                                ? 'bg-amber-50/55 dark:bg-amber-950/20'
                                : 'bg-white dark:bg-zinc-900'
                            }
                          >
                            <td className="px-3 py-2 font-semibold text-zinc-700 dark:text-zinc-300">
                              <span>{row.label}</span>
                              {row.changed && (
                                <span className="ml-1.5 inline-block rounded bg-amber-100 px-1 py-0.5 text-[9.5px] font-bold uppercase text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">
                                  Cambia
                                </span>
                              )}
                            </td>
                            <td
                              className={`px-3 py-2 text-zinc-600 dark:text-zinc-400 ${
                                row.highlightTotal ? 'font-mono font-semibold' : ''
                              }`}
                            >
                              {row.currentVal}
                            </td>
                            <td
                              className={`px-3 py-2 font-medium text-zinc-900 dark:text-zinc-100 ${
                                row.highlightTotal
                                  ? 'font-mono font-bold text-[#8C5A32] dark:text-[#D59B69]'
                                  : ''
                              }`}
                            >
                              {row.newVal}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="flex flex-col overflow-hidden rounded-lg border border-[#E5E4DF] bg-[#F5F4EF] dark:border-zinc-700 dark:bg-zinc-950">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E4DF] bg-[#FAF9F6] px-3.5 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            Versión actual en Sheet (PROFORMAS)
                          </div>
                          <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                            {formatProformaNumberLabel(existingRec)} · {existingCliente} ·{' '}
                            {existingTotalStr}
                            {!existingRec.rawDatosJson
                              ? ' (reconstruida de columnas)'
                              : ''}
                          </div>
                        </div>
                        <PreviewZoomControls
                          zoom={overwriteSheetZoom}
                          defaultZoom={DEFAULT_COMPARE_PREVIEW_ZOOM}
                          contextLabel="Versión actual en Sheet"
                          onChangeZoom={setOverwriteSheetZoom}
                        />
                      </div>
                      <CtrlWheelZoomBox
                        onZoomStep={(dir) =>
                          setOverwriteSheetZoom((prev) =>
                            clampPreviewZoom(
                              prev + dir * COMPARE_PREVIEW_ZOOM_STEP
                            )
                          )
                        }
                        className="max-h-[54vh] overflow-auto p-3"
                      >
                        <div
                          className="mx-auto w-[816px]"
                          style={{ zoom: overwriteSheetZoom }}
                        >
                          <ProformaPreview
                            data={existingData}
                            totals={existingTotals}
                            mainLogo={mainLogo}
                            footerLogos={existingData.additionalLogos ?? []}
                            translationOptions={translationOptions}
                            compactReadOnly
                            idPrefix="cmp-sheet-"
                          />
                        </div>
                      </CtrlWheelZoomBox>
                    </div>

                    <div className="flex flex-col overflow-hidden rounded-lg border border-amber-300 bg-[#F5F4EF] dark:border-amber-800/80 dark:bg-zinc-950">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/80 px-3.5 py-2 dark:border-amber-900/60 dark:bg-amber-950/40">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                            Nueva versión (a sobrescribir)
                          </div>
                          <div className="truncate text-[11px] text-amber-900 dark:text-amber-300">
                            {formatProformaNumberLabel(proforma)} · {newCliente} ·{' '}
                            {newTotalStr}
                          </div>
                        </div>
                        <PreviewZoomControls
                          zoom={overwriteNewZoom}
                          defaultZoom={DEFAULT_COMPARE_PREVIEW_ZOOM}
                          contextLabel="Nueva versión"
                          onChangeZoom={setOverwriteNewZoom}
                        />
                      </div>
                      <CtrlWheelZoomBox
                        onZoomStep={(dir) =>
                          setOverwriteNewZoom((prev) =>
                            clampPreviewZoom(
                              prev + dir * COMPARE_PREVIEW_ZOOM_STEP
                            )
                          )
                        }
                        className="max-h-[54vh] overflow-auto p-3"
                      >
                        <div
                          className="mx-auto w-[816px]"
                          style={{ zoom: overwriteNewZoom }}
                        >
                          <ProformaPreview
                            data={proforma}
                            totals={totals}
                            mainLogo={mainLogo}
                            footerLogos={activeProformaFooterLogos}
                            translationOptions={translationOptions}
                            compactReadOnly
                            idPrefix="cmp-new-"
                          />
                        </div>
                      </CtrlWheelZoomBox>
                    </div>
                  </div>
                )}
              </div>

              {/* Pie fijo con acciones siempre visibles y operativas */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E4DF] bg-white px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                {proforma.consecutivo > 0 ? (
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 cursor-pointer select-none dark:text-zinc-200">
                    <input
                      type="checkbox"
                      checked={isSessionAutoOverwriteEnabled}
                      onChange={(e) =>
                        handleToggleSessionAutoOverwrite(e.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded border-zinc-300 text-[#8C5A32] accent-[#8C5A32] cursor-pointer dark:border-zinc-600"
                    />
                    <span>
                      Sobrescribir proforma #{proforma.consecutivo} automáticamente en esta sesión
                    </span>
                  </label>
                ) : (
                  <span />
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isSendingToSheet || isClosingAndSaving}
                    onClick={() => setOverwriteSheetConfirm(null)}
                    className="rounded-md border border-[#DCDAD3] bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-45 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isSendingToSheet || isClosingAndSaving}
                    onClick={() => void executeOverwriteSendToSheet()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-amber-700 disabled:opacity-45 cursor-pointer dark:bg-amber-600 dark:hover:bg-amber-500"
                  >
                    {isSendingToSheet || isClosingAndSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isSendingToSheet || isClosingAndSaving
                        ? 'Sobrescribiendo...'
                        : overwriteSheetConfirm.closeAfterSave
                          ? 'Sí, sobrescribir y cerrar'
                          : 'Sí, sobrescribir proforma'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {pendingDeleteProforma && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-proforma-dialog-title"
          className="no-print fixed inset-0 z-[220] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/75"
        >
          <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-5 shadow-2xl dark:border-red-900/70 dark:bg-zinc-900">
            <div className="flex items-start gap-3">
              <div className="rounded-md bg-red-50 p-2 text-red-700 dark:bg-red-950/70 dark:text-red-300">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="flex-1">
                <h2
                  id="delete-proforma-dialog-title"
                  className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
                >
                  ¿Estás seguro que deseas eliminar la proforma del Sheet?
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  Se eliminará la Proforma{' '}
                  <strong className="font-mono text-zinc-900 dark:text-zinc-100">
                    {formatProformaNumberLabel(pendingDeleteProforma)}
                  </strong>{' '}
                  ({pendingDeleteProforma.data.clientProject.cliente || 'Cliente sin definir'}) del historial local y de la pestaña{' '}
                  <strong className="text-zinc-900 dark:text-zinc-100">
                    PROFORMAS
                  </strong>{' '}
                  de Google Sheets.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeletingProforma}
                onClick={() => setPendingDeleteProforma(null)}
                className="rounded-md border border-[#DCDAD3] bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingProforma}
                onClick={() => void handleConfirmDeleteProforma()}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer dark:bg-red-600 dark:hover:bg-red-500"
              >
                {isDeletingProforma ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {isDeletingProforma ? 'Eliminando...' : 'Sí, eliminar'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ImportFromSheetModal
        isOpen={sheetPreviewModal.isOpen}
        mode={sheetPreviewModal.mode}
        initialRecord={sheetPreviewModal.initialRecord}
        records={
          sheetPreviewModal.mode === 'history'
            ? mergedHistoryForModal
            : remoteHistory
        }
        mainLogo={mainLogo}
        footerLogos={[]}
        isLoading={isSyncingRemoteHistory}
        errorMessage={
          remoteHistoryFeedback && !remoteHistoryFeedback.ok
            ? remoteHistoryFeedback.message
            : undefined
        }
        lastSyncedAt={lastRemoteHistorySyncAt}
        hasWebhookUrl={Boolean(cloudConfig.webhookUrl.trim())}
        hasUnsavedActiveChanges={
          isProformaConfirmed && hasUnsavedProformaChanges(proforma, history)
        }
        activeConsecutivo={isProformaConfirmed ? proforma.consecutivo : undefined}
        onRefreshFromSheet={() => void handleSyncHistoryFromSheet(false)}
        onGoToIntegration={() => {
          setShowIntegrationTab(true);
          saveIntegrationTabEnabled(true);
          setActiveSection('integration');
        }}
        onClose={() =>
          setSheetPreviewModal((prev) => ({ ...prev, isOpen: false }))
        }
        onConfirmImport={handleConfirmImportFromSheetRecord}
        onDuplicateRecord={handleDuplicateRecord}
        onDeleteRecord={handleRequestDeleteRecord}
      />

      <BlockingLoadingOverlay
        isVisible={blockingLoadingState.isVisible}
        message={blockingLoadingState.message}
      />

      <TeamAdminModal
        isOpen={showTeamAdminModal}
        onClose={() => setShowTeamAdminModal(false)}
        activeSession={activeAuthSession}
        teamMembers={teamMembers}
        localBitacora={bitacoraEntries}
        onUsersLoaded={(users) => {
          setTeamMembers(users);
          saveTeamMembers(users);
        }}
        onNotify={(text, isError) => showToast(text, isError)}
      />
    </div>
  );
}
