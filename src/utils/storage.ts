import {
  CONTRATOS_WEBAPP_URL,
  CONTROL_PROYECTOS_WEBAPP_URL,
  DEFAULT_ARAN_APPS_SCRIPT_URL,
  DEFAULT_BANK_ACCOUNT,
  DEFAULT_CLIENTS_APPS_SCRIPT_URL,
  DEFAULT_CLIENTS_SHEET_URL,
  DEFAULT_COMPANY_INFO,
  DEFAULT_OLMO_MAIN_LOGO,
  DEFAULT_PROFORMAS_APPS_SCRIPT_URL,
  DEFAULT_PROFORMAS_SHEET_URL,
  DEFAULT_SPECS_SHEET_URL,
  INITIAL_CONSECUTIVO,
  normalizeCompanyDefaults,
} from '../data/defaults';
import {
  AppNotification,
  AranSpecTemplate,
  AutoRefreshMinutes,
  BankAccountInfo,
  ClientsImportConfig,
  CloudSyncConfig,
  CompanyInfo,
  ContractData,
  ContractsSyncConfig,
  DocumentTranslationOptions,
  ProjectRecord,
  ProjectsSyncConfig,
  GoogleSheetsConfig,
  LogoAsset,
  NotificationStateRecord,
  ProductTemplate,
  ProformaData,
  SavedClient,
  SavedContractRecord,
  SavedProformaRecord,
  SheetShortcutUrls,
  TerminoTemplate,
  ThemeMode,
} from '../types/proforma';

const KEYS = {
  NEXT_CONSECUTIVO: 'olmo_proforma_next_consecutivo_v1',
  DRAFT: 'olmo_proforma_draft_v1',
  DRAFT_SAVED_AT: 'olmo_proforma_draft_saved_at_v1',
  HISTORY: 'olmo_proforma_history_v1',
  CLOUD_CONFIG: 'olmo_proforma_cloud_config_v1',
  COMPANY_DEFAULTS: 'olmo_proforma_company_defaults_v1',
  BANK_DEFAULTS: 'olmo_proforma_bank_defaults_v1',
  MAIN_LOGO: 'olmo_proforma_main_logo_v1',
  FOOTER_LOGOS: 'olmo_proforma_footer_logos_v1',
  GOOGLE_SHEETS: 'olmo_proforma_gsheets_config_v1',
  PRODUCT_TEMPLATES: 'olmo_proforma_product_templates_v1',
  CLIENTS: 'olmo_proforma_clients_v1',
  CLIENTS_IMPORT_CONFIG: 'olmo_proforma_clients_import_v1',
  REMOTE_HISTORY_CACHE: 'olmo_proforma_remote_history_v1',
  ARAN_TEMPLATES_CACHE: 'olmo_proforma_aran_templates_v1',
  TERMINOS_TEMPLATES_CACHE: 'olmo_proforma_terminos_templates_v1',
  SHEET_SHORTCUT_URLS: 'olmo_proforma_sheet_shortcut_urls_v1',
  NOTIFICATIONS_ENABLED: 'olmo_proforma_notifications_enabled_v1',
  NOTIFICATION_STATE: 'olmo_proforma_notification_state_v1',
  THEME_MODE: 'olmo_proforma_theme_mode_v1',
  HISTORY_SIDE_PREVIEW_ENABLED: 'olmo_proforma_history_side_preview_v1',
  INTEGRATION_TAB_ENABLED: 'olmo_proforma_integration_tab_enabled_v1',
  ACTIVE_PROFORMA_CONFIRMED: 'olmo_proforma_active_confirmed_v1',
  AUTO_REFRESH_MINUTES: 'olmo_proforma_auto_refresh_minutes_v1',
  AUTH_PERSISTENT: 'olmo_proforma_auth_persistent_v1',
  AUTH_SESSION: 'olmo_proforma_auth_session_v1',
  DOC_LANGUAGE: 'olmo_proforma_doc_language_v1',
  PROJECTS: 'olmo_proforma_saved_projects_v1',
  CONTRACT_DRAFT: 'olmo_contract_draft_v1',
  CONTRACTS_HISTORY: 'olmo_contracts_history_v1',
  CONTRACTS_SYNC_CONFIG: 'olmo_contracts_gsheets_config_v1',
  PROJECTS_CONTROL_CACHE: 'olmo_projects_control_cache_v1',
  PROJECTS_SYNC_CONFIG: 'olmo_projects_control_sync_config_v1',
};

export function getNextConsecutivo(): number {
  try {
    const raw = localStorage.getItem(KEYS.NEXT_CONSECUTIVO);
    if (!raw) {
      localStorage.setItem(KEYS.NEXT_CONSECUTIVO, String(INITIAL_CONSECUTIVO));
      return INITIAL_CONSECUTIVO;
    }
    const parsed = parseInt(raw, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      localStorage.setItem(KEYS.NEXT_CONSECUTIVO, String(INITIAL_CONSECUTIVO));
      return INITIAL_CONSECUTIVO;
    }
    return parsed;
  } catch {
    return INITIAL_CONSECUTIVO;
  }
}

export function setNextConsecutivo(nextVal: number): number {
  const safe = Math.max(1, Math.floor(Number(nextVal) || INITIAL_CONSECUTIVO));
  try {
    localStorage.setItem(KEYS.NEXT_CONSECUTIVO, String(safe));
  } catch {
    // ignore storage quota errors
  }
  return safe;
}

export function computeNextConsecutivoFromRecords(
  localHistory: SavedProformaRecord[],
  remoteHistory: SavedProformaRecord[] = [],
  usedConsecutivo?: number
): number {
  let highest = 0;

  for (const item of localHistory) {
    if (item?.isDraft || item?.data?.isDraft) continue;
    const num = Number(item?.consecutivo);
    if (Number.isFinite(num) && num > highest) {
      highest = Math.floor(num);
    }
  }

  for (const item of remoteHistory) {
    if (item?.isDraft || item?.data?.isDraft) continue;
    const num = Number(item?.consecutivo);
    if (Number.isFinite(num) && num > highest) {
      highest = Math.floor(num);
    }
  }

  if (
    typeof usedConsecutivo === 'number' &&
    Number.isFinite(usedConsecutivo) &&
    usedConsecutivo > highest
  ) {
    highest = Math.floor(usedConsecutivo);
  }

  if (highest < 1) {
    return INITIAL_CONSECUTIVO;
  }

  return highest + 1;
}

/**
 * Garantiza que el consecutivo almacenado avance al número más alto encontrado + 1
 * (usando 2800 únicamente como respaldo inicial si no existen proformas previas).
 */
export function reserveNextConsecutivo(
  usedConsecutivo?: number,
  remoteHistory: SavedProformaRecord[] = []
): number {
  const history = loadSavedProformas();
  const candidate = computeNextConsecutivoFromRecords(
    history,
    remoteHistory,
    usedConsecutivo
  );
  setNextConsecutivo(candidate);
  return candidate;
}

export function loadDraftProforma(): ProformaData | null {
  try {
    const raw = localStorage.getItem(KEYS.DRAFT);
    if (!raw) return null;
    return JSON.parse(raw) as ProformaData;
  } catch {
    return null;
  }
}

export function loadDraftSavedAt(): string | null {
  try {
    const raw = localStorage.getItem(KEYS.DRAFT_SAVED_AT);
    return raw && raw.trim() ? raw : null;
  } catch {
    return null;
  }
}

export function saveDraftProforma(data: ProformaData): string | null {
  const savedAt = new Date().toISOString();
  try {
    localStorage.setItem(KEYS.DRAFT, JSON.stringify(data));
    localStorage.setItem(KEYS.DRAFT_SAVED_AT, savedAt);
    return savedAt;
  } catch {
    try {
      const compactDraft = stripInlineBase64FromProforma(data, 0);
      localStorage.setItem(KEYS.DRAFT, JSON.stringify(compactDraft));
      localStorage.setItem(KEYS.DRAFT_SAVED_AT, savedAt);
      return savedAt;
    } catch {
      return null;
    }
  }
}

export function clearDraftProforma(): void {
  try {
    localStorage.removeItem(KEYS.DRAFT);
    localStorage.removeItem(KEYS.DRAFT_SAVED_AT);
  } catch {
    // ignore storage errors
  }
}

export function loadSavedProformas(): SavedProformaRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as SavedProformaRecord[]).map((rec) => {
      if (!rec?.data || !Array.isArray(rec.data.visualReferences)) return rec;
      let changed = false;
      const nextRefs = rec.data.visualReferences.map((ref) => {
        if (!ref || typeof ref !== 'object') return ref;
        const hasSrc = Boolean(ref.imageDataUrl?.trim());
        const shouldMarkMissing =
          !hasSrc &&
          !ref.missingImage &&
          Boolean(
            rec.syncedToSheet ||
              ref.name?.trim() ||
              ref.caption?.trim() ||
              (typeof ref.width === 'number' && ref.width > 0) ||
              (typeof ref.height === 'number' && ref.height > 0)
          );
        if (shouldMarkMissing) {
          changed = true;
          return { ...ref, missingImage: true };
        }
        return ref;
      });
      if (!changed) return rec;
      return {
        ...rec,
        data: {
          ...rec.data,
          visualReferences: nextRefs,
        },
      };
    });
  } catch {
    return [];
  }
}

function stripInlineBase64FromProforma(
  data: ProformaData,
  minCharsThreshold = 0
): ProformaData {
  let changed = false;
  const nextItems = (data.items ?? []).map((item) => {
    const img = item.imagen?.trim() ?? '';
    const stripImg = img.startsWith('data:image/') && img.length > minCharsThreshold;
    const rawImgs = Array.isArray(item.imagenes) ? item.imagenes : null;
    const hasHeavyArr = rawImgs
      ? rawImgs.some(
          (src) =>
            typeof src === 'string' &&
            src.trim().startsWith('data:image/') &&
            src.trim().length > minCharsThreshold
        )
      : false;
    if (!stripImg && !hasHeavyArr) return item;
    changed = true;
    const nextImagenes = rawImgs
      ? rawImgs
          .map((s) => (typeof s === 'string' ? s.trim() : ''))
          .filter(
            (s) =>
              s.length > 0 &&
              !(s.startsWith('data:image/') && s.length > minCharsThreshold)
          )
      : undefined;
    const nextFirst = stripImg ? nextImagenes?.[0] ?? '' : img;
    return {
      ...item,
      imagen: nextFirst,
      ...(nextImagenes && nextImagenes.length > 1
        ? { imagenes: nextImagenes }
        : { imagenes: undefined }),
    };
  });

  const nextRefs = Array.isArray(data.visualReferences)
    ? data.visualReferences.map((ref) => {
        const src = ref.imageDataUrl?.trim() ?? '';
        if (src.startsWith('data:image/') && src.length > minCharsThreshold) {
          changed = true;
          return { ...ref, imageDataUrl: '', missingImage: true };
        }
        return ref;
      })
    : [];

  if (!changed) return data;
  return {
    ...data,
    items: nextItems,
    visualReferences: nextRefs,
  };
}

function sanitizeRecordForLocalHistory(
  rec: SavedProformaRecord,
  stripInlineBase64: boolean,
  minCharsThreshold = 0
): SavedProformaRecord {
  const { rawDatosJson, ...rest } = rec;
  const keepRawJson =
    typeof rawDatosJson === 'string' && !rawDatosJson.includes('data:image/');
  return {
    ...rest,
    ...(keepRawJson ? { rawDatosJson } : {}),
    data: stripInlineBase64
      ? stripInlineBase64FromProforma(rec.data, minCharsThreshold)
      : rec.data,
  };
}

export function saveLocalHistoryList(
  records: SavedProformaRecord[]
): SavedProformaRecord[] {
  const sorted = [...records]
    .sort((a, b) => {
      if (b.consecutivo !== a.consecutivo) {
        return b.consecutivo - a.consecutivo;
      }
      return String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? ''));
    })
    .map((rec, idx) =>
      sanitizeRecordForLocalHistory(
        rec,
        Boolean(rec.syncedToSheet && idx >= 3),
        80_000
      )
    );

  const tryPersist = (list: SavedProformaRecord[]): boolean => {
    try {
      localStorage.setItem(KEYS.HISTORY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  };

  let serializedLen = 0;
  try {
    const json = JSON.stringify(sorted);
    serializedLen = json.length;
    if (serializedLen <= 2_400_000) {
      localStorage.setItem(KEYS.HISTORY, json);
      return sorted;
    }
  } catch {
    // fallback below
  }

  // Limpiar Base64 incrustado en registros sincronizados o antiguos conservando URLs https://...
  const cleanedSynced = sorted.map((rec, idx) =>
    sanitizeRecordForLocalHistory(
      rec,
      Boolean(rec.syncedToSheet || idx >= 2),
      0
    )
  );
  if (tryPersist(cleanedSynced)) {
    return cleanedSynced;
  }

  // Último respaldo: limpiar todo Base64 en historial local (manteniendo URLs remotas) y limitar cantidad si es necesario
  const strippedAll = sorted.map((rec) =>
    sanitizeRecordForLocalHistory(rec, true, 0)
  );
  if (tryPersist(strippedAll)) {
    return strippedAll;
  }

  for (let limit = Math.min(strippedAll.length - 1, 25); limit >= 1; limit -= 4) {
    if (tryPersist(strippedAll.slice(0, limit))) {
      break;
    }
  }
  return strippedAll;
}

export function saveProformaToHistory(
  data: ProformaData,
  total: number,
  options?: {
    syncedToSheet?: boolean;
    unsyncedLocal?: boolean;
  }
): SavedProformaRecord[] {
  const history = loadSavedProformas();
  const now = new Date().toISOString();
  const isDraftRecord = Boolean(
    data.isDraft || !Number.isFinite(data.consecutivo) || data.consecutivo <= 0
  );
  const normalizedConsecutivo = isDraftRecord
    ? 0
    : Math.floor(Number(data.consecutivo));
  const resolvedDraftCode = isDraftRecord
    ? (data.draftCode ?? '').trim() || 'Borrador'
    : undefined;
  const previousConsecNorm = (data.previousConsecutivo ?? '').trim().toLowerCase();

  const snapshot: ProformaData = JSON.parse(
    JSON.stringify({
      ...data,
      consecutivo: normalizedConsecutivo,
      isDraft: isDraftRecord,
      draftCode: resolvedDraftCode,
      updatedAt: now,
    })
  );

  // Si se asignó un consecutivo final a un borrador previo, limpiar cualquier fila local de ese borrador previo
  const filteredHistory =
    !isDraftRecord && previousConsecNorm
      ? history.filter((r) => {
          const rIsDraft = Boolean(
            r.isDraft || r.data?.isDraft || !Number.isFinite(r.consecutivo) || r.consecutivo <= 0
          );
          if (!rIsDraft || r.id === data.id) return true;
          const rDraftCode = (r.draftCode ?? r.data?.draftCode ?? '')
            .trim()
            .toLowerCase();
          return rDraftCode !== previousConsecNorm;
        })
      : history;

  const existingIdx = filteredHistory.findIndex(
    (r) =>
      r.id === data.id ||
      (!isDraftRecord &&
        normalizedConsecutivo > 0 &&
        !r.isDraft &&
        !r.data?.isDraft &&
        r.consecutivo === normalizedConsecutivo)
  );

  const prevExisting = existingIdx >= 0 ? filteredHistory[existingIdx] : undefined;
  const syncedToSheet =
    options?.syncedToSheet !== undefined
      ? options.syncedToSheet
      : prevExisting?.syncedToSheet;
  const unsyncedLocal =
    options?.unsyncedLocal !== undefined
      ? options.unsyncedLocal
      : syncedToSheet
        ? false
        : prevExisting?.unsyncedLocal;

  const newRecord: SavedProformaRecord = {
    id: data.id,
    consecutivo: normalizedConsecutivo,
    isDraft: isDraftRecord,
    ...(resolvedDraftCode ? { draftCode: resolvedDraftCode } : {}),
    savedAt: now,
    data: snapshot,
    total,
    ...(syncedToSheet !== undefined ? { syncedToSheet } : {}),
    ...(unsyncedLocal !== undefined ? { unsyncedLocal } : {}),
  };

  let updated: SavedProformaRecord[];
  if (existingIdx >= 0) {
    updated = [...filteredHistory];
    updated[existingIdx] = newRecord;
  } else {
    updated = [newRecord, ...filteredHistory];
  }

  // Ordenar por consecutivo descendente (borradores más recientes primero entre sí)
  const saved = saveLocalHistoryList(updated);

  // Asegurar que el próximo consecutivo sugerido supere el guardado (solo si no es borrador)
  if (!isDraftRecord && normalizedConsecutivo > 0) {
    const currentNext = getNextConsecutivo();
    if (normalizedConsecutivo >= currentNext) {
      setNextConsecutivo(normalizedConsecutivo + 1);
    }
  }

  return saved;
}

export function deleteProformaFromHistory(id: string): SavedProformaRecord[] {
  const history = loadSavedProformas();
  const updated = history.filter((r) => r.id !== id);
  try {
    localStorage.setItem(KEYS.HISTORY, JSON.stringify(updated));
  } catch {
    // ignore
  }
  return updated;
}

export function loadCloudConfig(): CloudSyncConfig {
  try {
    const raw = localStorage.getItem(KEYS.CLOUD_CONFIG);
    if (!raw) {
      return {
        webhookUrl: DEFAULT_PROFORMAS_APPS_SCRIPT_URL,
        autoSyncOnSave: false,
        secretToken: '',
        aranScriptUrl: DEFAULT_ARAN_APPS_SCRIPT_URL,
      };
    }
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
    return {
      webhookUrl:
        typeof parsed.webhookUrl === 'string' && parsed.webhookUrl.trim()
          ? parsed.webhookUrl
          : DEFAULT_PROFORMAS_APPS_SCRIPT_URL,
      autoSyncOnSave:
        typeof parsed.autoSyncOnSave === 'boolean'
          ? parsed.autoSyncOnSave
          : false,
      secretToken:
        typeof parsed.secretToken === 'string' ? parsed.secretToken : '',
      lastSyncedAt: parsed.lastSyncedAt,
      lastStatus: parsed.lastStatus,
      lastMessage: parsed.lastMessage,
      aranScriptUrl:
        typeof parsed.aranScriptUrl === 'string'
          ? parsed.aranScriptUrl
          : DEFAULT_ARAN_APPS_SCRIPT_URL,
      aranLastSyncedAt: parsed.aranLastSyncedAt,
      aranLastStatus: parsed.aranLastStatus,
      aranLastMessage: parsed.aranLastMessage,
    };
  } catch {
    return {
      webhookUrl: DEFAULT_PROFORMAS_APPS_SCRIPT_URL,
      autoSyncOnSave: false,
      secretToken: '',
      aranScriptUrl: DEFAULT_ARAN_APPS_SCRIPT_URL,
    };
  }
}

export function saveCloudConfig(config: CloudSyncConfig): void {
  try {
    localStorage.setItem(KEYS.CLOUD_CONFIG, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export function loadSavedCompanyDefaults(): CompanyInfo {
  try {
    const raw = localStorage.getItem(KEYS.COMPANY_DEFAULTS);
    if (!raw) return { ...DEFAULT_COMPANY_INFO };
    return normalizeCompanyDefaults(JSON.parse(raw) as Partial<CompanyInfo>);
  } catch {
    return { ...DEFAULT_COMPANY_INFO };
  }
}

export function saveCompanyDefaults(info: CompanyInfo): void {
  try {
    localStorage.setItem(KEYS.COMPANY_DEFAULTS, JSON.stringify(info));
  } catch {
    // ignore
  }
}

export function loadSavedBankDefaults(): BankAccountInfo {
  try {
    const raw = localStorage.getItem(KEYS.BANK_DEFAULTS);
    if (!raw) return { ...DEFAULT_BANK_ACCOUNT };
    return { ...DEFAULT_BANK_ACCOUNT, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_BANK_ACCOUNT };
  }
}

export function saveBankDefaults(info: BankAccountInfo): void {
  try {
    localStorage.setItem(KEYS.BANK_DEFAULTS, JSON.stringify(info));
  } catch {
    // ignore
  }
}

export function loadMainLogo(): LogoAsset {
  try {
    const raw = localStorage.getItem(KEYS.MAIN_LOGO);
    if (!raw) return DEFAULT_OLMO_MAIN_LOGO;
    const parsed = JSON.parse(raw) as LogoAsset;
    if (
      !parsed ||
      typeof parsed.dataUrl !== 'string' ||
      !parsed.dataUrl.trim() ||
      (parsed.id === 'default-olmo-bn' &&
        parsed.dataUrl !== DEFAULT_OLMO_MAIN_LOGO.dataUrl)
    ) {
      if (parsed?.id === 'default-olmo-bn') {
        localStorage.removeItem(KEYS.MAIN_LOGO);
      }
      return DEFAULT_OLMO_MAIN_LOGO;
    }
    return parsed;
  } catch {
    return DEFAULT_OLMO_MAIN_LOGO;
  }
}

export function saveMainLogo(logo: LogoAsset | null): boolean {
  try {
    if (!logo) {
      localStorage.removeItem(KEYS.MAIN_LOGO);
      return true;
    }
    localStorage.setItem(KEYS.MAIN_LOGO, JSON.stringify(logo));
    return true;
  } catch {
    return false;
  }
}

export function loadFooterLogos(): Array<LogoAsset | null> {
  try {
    const raw = localStorage.getItem(KEYS.FOOTER_LOGOS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LogoAsset =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.dataUrl === 'string' &&
        item.dataUrl.trim().length > 0
    );
  } catch {
    return [];
  }
}

export function saveFooterLogos(logos: Array<LogoAsset | null>): boolean {
  try {
    const normalized = logos.filter(
      (item): item is LogoAsset =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.dataUrl === 'string' &&
        item.dataUrl.trim().length > 0
    );
    localStorage.setItem(KEYS.FOOTER_LOGOS, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function loadGoogleSheetsConfig(): GoogleSheetsConfig {
  try {
    const raw = localStorage.getItem(KEYS.GOOGLE_SHEETS);
    if (!raw) {
      return {
        mode: 'manual',
        sheetUrl: '',
        sheetName: 'EXPORTACION',
        strategy: 'replace',
      };
    }
    const parsed = JSON.parse(raw) as Partial<GoogleSheetsConfig>;
    return {
      mode: parsed.mode === 'sheets' ? 'sheets' : 'manual',
      sheetUrl: typeof parsed.sheetUrl === 'string' ? parsed.sheetUrl : '',
      sheetName:
        typeof parsed.sheetName === 'string'
          ? parsed.sheetName
          : 'EXPORTACION',
      strategy: parsed.strategy === 'append' ? 'append' : 'replace',
      lastImportedAt: parsed.lastImportedAt,
    };
  } catch {
    return {
      mode: 'manual',
      sheetUrl: '',
      sheetName: 'EXPORTACION',
      strategy: 'replace',
    };
  }
}

export function saveGoogleSheetsConfig(config: GoogleSheetsConfig): void {
  try {
    localStorage.setItem(KEYS.GOOGLE_SHEETS, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export function loadProductTemplates(): ProductTemplate[] {
  try {
    const raw = localStorage.getItem(KEYS.PRODUCT_TEMPLATES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ProductTemplate =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.producto === 'string' &&
        item.producto.trim().length > 0
    );
  } catch {
    return [];
  }
}

export function saveProductTemplates(templates: ProductTemplate[]): boolean {
  try {
    localStorage.setItem(KEYS.PRODUCT_TEMPLATES, JSON.stringify(templates));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedClients(): SavedClient[] {
  try {
    const raw = localStorage.getItem(KEYS.CLIENTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedClient =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.cliente === 'string' &&
          item.cliente.trim().length > 0
      )
      .map((item) => ({
        id: item.id,
        cliente: item.cliente.trim(),
        contacto: typeof item.contacto === 'string' ? item.contacto : '',
        telefono: typeof item.telefono === 'string' ? item.telefono : '',
        correo: typeof item.correo === 'string' ? item.correo : '',
        ubicacion: typeof item.ubicacion === 'string' ? item.ubicacion : '',
        createdAt:
          typeof item.createdAt === 'string'
            ? item.createdAt
            : new Date().toISOString(),
        updatedAt:
          typeof item.updatedAt === 'string'
            ? item.updatedAt
            : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export function saveSavedClients(clients: SavedClient[]): boolean {
  try {
    localStorage.setItem(KEYS.CLIENTS, JSON.stringify(clients));
    return true;
  } catch {
    return false;
  }
}

export function loadClientsImportConfig(): ClientsImportConfig {
  try {
    const raw = localStorage.getItem(KEYS.CLIENTS_IMPORT_CONFIG);
    if (!raw) {
      return {
        sheetUrl: '',
        sheetName: 'CLIENTES',
        appsScriptUrl: DEFAULT_CLIENTS_APPS_SCRIPT_URL,
        autoSyncToSheet: true,
        strategy: 'upsert',
      };
    }
    const parsed = JSON.parse(raw) as Partial<ClientsImportConfig>;
    return {
      sheetUrl: typeof parsed.sheetUrl === 'string' ? parsed.sheetUrl : '',
      sheetName:
        typeof parsed.sheetName === 'string' ? parsed.sheetName : 'CLIENTES',
      appsScriptUrl:
        typeof parsed.appsScriptUrl === 'string' && parsed.appsScriptUrl.trim()
          ? parsed.appsScriptUrl
          : DEFAULT_CLIENTS_APPS_SCRIPT_URL,
      autoSyncToSheet:
        typeof parsed.autoSyncToSheet === 'boolean'
          ? parsed.autoSyncToSheet
          : true,
      strategy: parsed.strategy === 'replace' ? 'replace' : 'upsert',
      lastImportedAt: parsed.lastImportedAt,
    };
  } catch {
    return {
      sheetUrl: '',
      sheetName: 'CLIENTES',
      appsScriptUrl: DEFAULT_CLIENTS_APPS_SCRIPT_URL,
      autoSyncToSheet: true,
      strategy: 'upsert',
    };
  }
}

export function saveClientsImportConfig(config: ClientsImportConfig): void {
  try {
    localStorage.setItem(KEYS.CLIENTS_IMPORT_CONFIG, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export interface RemoteHistoryCache {
  records: SavedProformaRecord[];
  syncedAt?: string;
}

export function loadRemoteHistoryCache(): RemoteHistoryCache {
  try {
    const raw = localStorage.getItem(KEYS.REMOTE_HISTORY_CACHE);
    if (!raw) return { records: [] };
    const parsed = JSON.parse(raw) as Partial<RemoteHistoryCache>;
    return {
      records: Array.isArray(parsed.records) ? parsed.records : [],
      syncedAt: typeof parsed.syncedAt === 'string' ? parsed.syncedAt : undefined,
    };
  } catch {
    return { records: [] };
  }
}

export function clearRemoteHistoryCache(): void {
  try {
    localStorage.removeItem(KEYS.REMOTE_HISTORY_CACHE);
  } catch {
    // ignore
  }
}

export function saveRemoteHistoryCache(cache: RemoteHistoryCache): void {
  const dedupedRecords: SavedProformaRecord[] = cache.records.map((rec) => {
    if (
      typeof rec.rawDatosJson === 'string' &&
      rec.rawDatosJson.includes('data:image/')
    ) {
      const { rawDatosJson: _dropDupBase64, ...rest } = rec;
      return rest;
    }
    return rec;
  });

  try {
    const serialized = JSON.stringify({ ...cache, records: dedupedRecords });
    if (serialized.length <= 2_400_000) {
      localStorage.setItem(KEYS.REMOTE_HISTORY_CACHE, serialized);
      return;
    }
  } catch {
    // Fallback abajo
  }

  // Si excede la cuota local, limpiar Base64 inline de la caché remota conservando URLs https://... y sin afectar el Sheet
  try {
    const compactRecords: SavedProformaRecord[] = dedupedRecords
      .slice(0, 80)
      .map((rec) => {
        const { rawDatosJson: _drop, ...rest } = rec;
        return {
          ...rest,
          data: stripInlineBase64FromProforma(rec.data, 0),
        };
      });
    localStorage.setItem(
      KEYS.REMOTE_HISTORY_CACHE,
      JSON.stringify({ ...cache, records: compactRecords })
    );
  } catch {
    // ignore
  }
}

export function loadAranTemplatesCache(): AranSpecTemplate[] {
  try {
    const raw = localStorage.getItem(KEYS.ARAN_TEMPLATES_CACHE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AranSpecTemplate =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.titulo === 'string' &&
        typeof item.subtitulo === 'string' &&
        typeof item.contenido === 'string'
    );
  } catch {
    return [];
  }
}

export function saveAranTemplatesCache(templates: AranSpecTemplate[]): void {
  try {
    localStorage.setItem(KEYS.ARAN_TEMPLATES_CACHE, JSON.stringify(templates));
  } catch {
    // ignore
  }
}

export function loadThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(KEYS.THEME_MODE);
    if (raw === 'light' || raw === 'dark' || raw === 'grayscale') {
      return raw;
    }
    return 'light';
  } catch {
    return 'light';
  }
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(KEYS.THEME_MODE, mode);
  } catch {
    // ignore
  }
}

export type UiThemePreset = 'original' | 'caudal';

const UI_THEME_STORAGE_KEY = 'olmo_ui_theme';

export function loadUiThemePreset(): UiThemePreset {
  try {
    const raw = localStorage.getItem(UI_THEME_STORAGE_KEY);
    if (raw === 'caudal' || raw === 'original') {
      return raw;
    }
    return 'caudal';
  } catch {
    return 'caudal';
  }
}

export function saveUiThemePreset(preset: UiThemePreset): void {
  try {
    localStorage.setItem(UI_THEME_STORAGE_KEY, preset);
  } catch {
    // ignore
  }
}

export type UiFontScale = 1.0 | 1.1 | 1.2 | 1.3 | 1.4;

export const UI_FONT_SCALE_OPTIONS: Array<{
  percent: number;
  label: string;
  scale: UiFontScale;
}> = [
  { percent: 20, label: '20 %', scale: 1.0 },
  { percent: 40, label: '40 %', scale: 1.1 },
  { percent: 60, label: '60 %', scale: 1.2 },
  { percent: 80, label: '80 %', scale: 1.3 },
  { percent: 100, label: '100 %', scale: 1.4 },
];

const UI_FONT_SCALE_STORAGE_KEY = 'olmo_ui_font_scale_v1';

export function loadUiFontScale(): UiFontScale {
  try {
    const raw = Number(localStorage.getItem(UI_FONT_SCALE_STORAGE_KEY));
    if (
      raw === 1.0 ||
      raw === 1.1 ||
      raw === 1.2 ||
      raw === 1.3 ||
      raw === 1.4
    ) {
      return raw;
    }
    return 1.2;
  } catch {
    return 1.2;
  }
}

export function saveUiFontScale(scale: UiFontScale): void {
  try {
    localStorage.setItem(UI_FONT_SCALE_STORAGE_KEY, String(scale));
  } catch {
    // ignore
  }
}

export function loadTerminosTemplatesCache(): TerminoTemplate[] {
  try {
    const raw = localStorage.getItem(KEYS.TERMINOS_TEMPLATES_CACHE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TerminoTemplate =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.tipoCotizacion === 'string' &&
        typeof item.titulo === 'string' &&
        typeof item.contenido === 'string'
    );
  } catch {
    return [];
  }
}

export function saveTerminosTemplatesCache(templates: TerminoTemplate[]): void {
  try {
    localStorage.setItem(
      KEYS.TERMINOS_TEMPLATES_CACHE,
      JSON.stringify(templates)
    );
  } catch {
    // ignore
  }
}

export function loadSheetShortcutUrls(): SheetShortcutUrls {
  try {
    const raw = localStorage.getItem(KEYS.SHEET_SHORTCUT_URLS);
    if (!raw) {
      return {
        proformasSheetUrl: DEFAULT_PROFORMAS_SHEET_URL,
        clientsSheetUrl: DEFAULT_CLIENTS_SHEET_URL,
        specsSheetUrl: DEFAULT_SPECS_SHEET_URL,
      };
    }
    const parsed = JSON.parse(raw) as Partial<SheetShortcutUrls>;
    return {
      proformasSheetUrl:
        typeof parsed.proformasSheetUrl === 'string' &&
        parsed.proformasSheetUrl.trim()
          ? parsed.proformasSheetUrl
          : DEFAULT_PROFORMAS_SHEET_URL,
      clientsSheetUrl:
        typeof parsed.clientsSheetUrl === 'string' &&
        parsed.clientsSheetUrl.trim()
          ? parsed.clientsSheetUrl
          : DEFAULT_CLIENTS_SHEET_URL,
      specsSheetUrl:
        typeof parsed.specsSheetUrl === 'string' &&
        parsed.specsSheetUrl.trim()
          ? parsed.specsSheetUrl
          : DEFAULT_SPECS_SHEET_URL,
    };
  } catch {
    return {
      proformasSheetUrl: DEFAULT_PROFORMAS_SHEET_URL,
      clientsSheetUrl: DEFAULT_CLIENTS_SHEET_URL,
      specsSheetUrl: DEFAULT_SPECS_SHEET_URL,
    };
  }
}

export function saveSheetShortcutUrls(urls: SheetShortcutUrls): void {
  try {
    localStorage.setItem(KEYS.SHEET_SHORTCUT_URLS, JSON.stringify(urls));
  } catch {
    // ignore
  }
}

export function loadNotificationsEnabled(): boolean {
  try {
    const raw = localStorage.getItem(KEYS.NOTIFICATIONS_ENABLED);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function saveNotificationsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(KEYS.NOTIFICATIONS_ENABLED, String(enabled));
  } catch {
    // ignore
  }
}

export function loadNotificationState(): NotificationStateRecord {
  try {
    const raw = localStorage.getItem(KEYS.NOTIFICATION_STATE);
    if (!raw) {
      return { readIds: [], dismissedIds: [], reminders: [] };
    }
    const parsed = JSON.parse(raw) as Partial<NotificationStateRecord>;
    return {
      readIds: Array.isArray(parsed.readIds)
        ? parsed.readIds.filter((x): x is string => typeof x === 'string')
        : [],
      dismissedIds: Array.isArray(parsed.dismissedIds)
        ? parsed.dismissedIds.filter((x): x is string => typeof x === 'string')
        : [],
      reminders: Array.isArray(parsed.reminders)
        ? parsed.reminders.filter(
            (r): r is AppNotification =>
              Boolean(r) &&
              typeof r.id === 'string' &&
              typeof r.title === 'string'
          )
        : [],
    };
  } catch {
    return { readIds: [], dismissedIds: [], reminders: [] };
  }
}

export function saveNotificationState(state: NotificationStateRecord): void {
  try {
    localStorage.setItem(KEYS.NOTIFICATION_STATE, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function loadHistorySidePreviewEnabled(): boolean {
  try {
    const raw = localStorage.getItem(KEYS.HISTORY_SIDE_PREVIEW_ENABLED);
    return raw === 'true';
  } catch {
    return false;
  }
}

export function saveHistorySidePreviewEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(KEYS.HISTORY_SIDE_PREVIEW_ENABLED, String(enabled));
  } catch {
    // ignore
  }
}

export function loadIntegrationTabEnabled(): boolean {
  try {
    const raw = localStorage.getItem(KEYS.INTEGRATION_TAB_ENABLED);
    return raw === 'true';
  } catch {
    return false;
  }
}

export function saveIntegrationTabEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(KEYS.INTEGRATION_TAB_ENABLED, String(enabled));
  } catch {
    // ignore
  }
}

export function loadActiveProformaConfirmed(): boolean {
  try {
    const raw = localStorage.getItem(KEYS.ACTIVE_PROFORMA_CONFIRMED);
    return raw === 'true';
  } catch {
    return false;
  }
}

export function saveActiveProformaConfirmed(confirmed: boolean): void {
  try {
    localStorage.setItem(KEYS.ACTIVE_PROFORMA_CONFIRMED, String(confirmed));
  } catch {
    // ignore
  }
}

export function loadAutoRefreshMinutes(): AutoRefreshMinutes {
  try {
    const raw = localStorage.getItem(KEYS.AUTO_REFRESH_MINUTES);
    const parsed = Number(raw);
    if (parsed === 5 || parsed === 10 || parsed === 30) {
      return parsed;
    }
    return 5;
  } catch {
    return 5;
  }
}

export function saveAutoRefreshMinutes(minutes: AutoRefreshMinutes): void {
  try {
    localStorage.setItem(KEYS.AUTO_REFRESH_MINUTES, String(minutes));
  } catch {
    // ignore
  }
}

export interface AuthPersistenceState {
  isAuthenticated: boolean;
  rememberOnDevice: boolean;
}

export function loadAuthState(): AuthPersistenceState {
  let persistent = false;
  let sessionActive = false;
  try {
    persistent = localStorage.getItem(KEYS.AUTH_PERSISTENT) === 'true';
  } catch {
    persistent = false;
  }
  try {
    sessionActive = sessionStorage.getItem(KEYS.AUTH_SESSION) === 'true';
  } catch {
    sessionActive = false;
  }
  if (persistent) {
    return { isAuthenticated: true, rememberOnDevice: true };
  }
  if (sessionActive) {
    return { isAuthenticated: true, rememberOnDevice: false };
  }
  return { isAuthenticated: false, rememberOnDevice: false };
}

export function saveAuthLogin(rememberOnDevice: boolean): AuthPersistenceState {
  try {
    if (rememberOnDevice) {
      localStorage.setItem(KEYS.AUTH_PERSISTENT, 'true');
      sessionStorage.removeItem(KEYS.AUTH_SESSION);
      return { isAuthenticated: true, rememberOnDevice: true };
    }
    localStorage.removeItem(KEYS.AUTH_PERSISTENT);
    sessionStorage.setItem(KEYS.AUTH_SESSION, 'true');
    return { isAuthenticated: true, rememberOnDevice: false };
  } catch {
    return { isAuthenticated: true, rememberOnDevice };
  }
}

export function clearAuthSession(): AuthPersistenceState {
  try {
    localStorage.removeItem(KEYS.AUTH_PERSISTENT);
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(KEYS.AUTH_SESSION);
  } catch {
    // ignore
  }
  return { isAuthenticated: false, rememberOnDevice: false };
}

export function loadDocumentLanguagePrefs(): DocumentTranslationOptions {
  try {
    const raw = localStorage.getItem(KEYS.DOC_LANGUAGE);
    if (!raw) return { language: 'es', forceEnglishAll: false };
    const parsed = JSON.parse(raw) as Partial<DocumentTranslationOptions>;
    return {
      language: parsed.language === 'en' ? 'en' : 'es',
      forceEnglishAll: Boolean(parsed.forceEnglishAll),
    };
  } catch {
    return { language: 'es', forceEnglishAll: false };
  }
}

export function saveDocumentLanguagePrefs(
  options: DocumentTranslationOptions
): void {
  try {
    localStorage.setItem(KEYS.DOC_LANGUAGE, JSON.stringify(options));
  } catch {
    // ignore
  }
}

export function normalizeProjectDirectoryList(names: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const raw of names) {
    const clean = String(raw ?? '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = clean
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, clean);
    }
  }
  return Array.from(byKey.values()).sort((a, b) =>
    a.localeCompare(b, 'es', { sensitivity: 'base' })
  );
}

export function loadSavedProjects(): string[] {
  try {
    const raw = localStorage.getItem(KEYS.PROJECTS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return normalizeProjectDirectoryList(
      parsed.filter((item): item is string => typeof item === 'string')
    );
  } catch {
    return [];
  }
}

export function saveSavedProjects(projects: string[]): string[] {
  const normalized = normalizeProjectDirectoryList(projects);
  try {
    localStorage.setItem(KEYS.PROJECTS, JSON.stringify(normalized));
  } catch {
    // ignore
  }
  return normalized;
}

export function registerSavedProject(name: string): string[] {
  const existing = loadSavedProjects();
  return saveSavedProjects([...existing, name]);
}

export function loadContractDraft(): ContractData | null {
  try {
    const raw = localStorage.getItem(KEYS.CONTRACT_DRAFT);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ContractData;
    if (!parsed || typeof parsed !== 'object' || !parsed.id) return null;
    return {
      ...parsed,
      empresaRazonSocial: parsed.empresaRazonSocial?.trim() || 'G FIVE CO SRL',
      empresaCedulaJuridica:
        parsed.empresaCedulaJuridica?.trim() || '3-102-911183',
      empresaNombreComercial: parsed.empresaNombreComercial?.trim() || 'OLMO',
      representanteNombre:
        parsed.representanteNombre?.trim() || 'Erick Javier Quesada Delgado',
      representanteCedula: parsed.representanteCedula?.trim() || '1-1373-0042',
      representanteDomicilio:
        parsed.representanteDomicilio?.trim() ||
        'Santa Ana, San José, Costa Rica',
      clausulaSegundaIntro: String(parsed.clausulaSegundaIntro ?? '').replace(
        /\bEL CONTRATISTA\b/g,
        'OLMO'
      ),
      clausulaCuartaInteresesMoratorios: String(
        parsed.clausulaCuartaInteresesMoratorios ?? ''
      ).replace(/\bEL CONTRATISTA\b/g, 'OLMO'),
    };
  } catch {
    return null;
  }
}

export function saveContractDraft(contract: ContractData): void {
  try {
    localStorage.setItem(KEYS.CONTRACT_DRAFT, JSON.stringify(contract));
  } catch {
    // ignore storage quota errors
  }
}

export function clearContractDraft(): void {
  try {
    localStorage.removeItem(KEYS.CONTRACT_DRAFT);
  } catch {
    // ignore
  }
}

export function loadContractsSyncConfig(): ContractsSyncConfig {
  try {
    const raw = localStorage.getItem(KEYS.CONTRACTS_SYNC_CONFIG);
    const parsed = raw ? (JSON.parse(raw) as Partial<ContractsSyncConfig>) : null;
    return {
      appsScriptUrl: CONTRATOS_WEBAPP_URL,
      lastSyncedAt:
        typeof parsed?.lastSyncedAt === 'string'
          ? parsed.lastSyncedAt
          : undefined,
    };
  } catch {
    return { appsScriptUrl: CONTRATOS_WEBAPP_URL };
  }
}

export function saveContractsSyncConfig(
  config: ContractsSyncConfig
): ContractsSyncConfig {
  const normalized: ContractsSyncConfig = {
    appsScriptUrl: CONTRATOS_WEBAPP_URL,
    lastSyncedAt: config.lastSyncedAt,
  };
  try {
    localStorage.setItem(KEYS.CONTRACTS_SYNC_CONFIG, JSON.stringify(normalized));
  } catch {
    // ignore
  }
  return normalized;
}

export function loadSavedContracts(): SavedContractRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.CONTRACTS_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (rec): rec is SavedContractRecord =>
        Boolean(rec && typeof rec === 'object' && rec.id && rec.data)
    );
  } catch {
    return [];
  }
}

export function saveContractToHistory(
  contract: ContractData
): SavedContractRecord[] {
  const existing = loadSavedContracts();
  const now = new Date().toISOString();
  const snapshot: ContractData = JSON.parse(
    JSON.stringify({
      ...contract,
      updatedAt: now,
    })
  );
  const record: SavedContractRecord = {
    id: snapshot.id,
    codigoContrato: snapshot.codigoContrato.trim() || 'CTO-001',
    clienteNombre: snapshot.clienteNombre.trim() || 'Sin cliente',
    proyectoNombre: snapshot.proyectoNombre.trim() || '',
    montoTotalUsd: Number(snapshot.montoTotalUsd) || 0,
    savedAt: now,
    data: snapshot,
  };

  const idx = existing.findIndex((r) => r.id === snapshot.id);
  const next =
    idx >= 0
      ? existing.map((r, i) => (i === idx ? record : r))
      : [record, ...existing];

  const sorted = [...next].sort((a, b) =>
    String(b.savedAt).localeCompare(String(a.savedAt))
  );

  try {
    localStorage.setItem(KEYS.CONTRACTS_HISTORY, JSON.stringify(sorted));
  } catch {
    // ignore storage quota errors
  }
  return sorted;
}

export function deleteContractFromHistory(id: string): SavedContractRecord[] {
  const existing = loadSavedContracts();
  const next = existing.filter((r) => r.id !== id);
  try {
    localStorage.setItem(KEYS.CONTRACTS_HISTORY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function replaceSavedContractsCache(
  records: SavedContractRecord[]
): SavedContractRecord[] {
  const sorted = [...records].sort((a, b) =>
    String(b.savedAt).localeCompare(String(a.savedAt))
  );
  try {
    localStorage.setItem(KEYS.CONTRACTS_HISTORY, JSON.stringify(sorted));
  } catch {
    // ignore storage errors
  }
  return sorted;
}

export function getNextContractCode(
  records: SavedContractRecord[] = loadSavedContracts()
): string {
  let highest = 0;
  for (const r of records) {
    const match = String(r.codigoContrato ?? '').match(/(\d+)/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (Number.isFinite(n) && n > highest) highest = n;
    }
  }
  return `CTO-${String(highest + 1).padStart(3, '0')}`;
}

export function loadProjectsSyncConfig(): ProjectsSyncConfig {
  try {
    const raw = localStorage.getItem(KEYS.PROJECTS_SYNC_CONFIG);
    const parsed = raw ? (JSON.parse(raw) as Partial<ProjectsSyncConfig>) : null;
    const savedUrl =
      typeof parsed?.appsScriptUrl === 'string' && parsed.appsScriptUrl.trim()
        ? parsed.appsScriptUrl.trim()
        : CONTROL_PROYECTOS_WEBAPP_URL;
    return {
      appsScriptUrl: savedUrl,
      lastSyncedAt:
        typeof parsed?.lastSyncedAt === 'string'
          ? parsed.lastSyncedAt
          : undefined,
    };
  } catch {
    return { appsScriptUrl: CONTROL_PROYECTOS_WEBAPP_URL };
  }
}

export function saveProjectsSyncConfig(
  config: ProjectsSyncConfig
): ProjectsSyncConfig {
  const normalized: ProjectsSyncConfig = {
    appsScriptUrl: config.appsScriptUrl.trim() || CONTROL_PROYECTOS_WEBAPP_URL,
    lastSyncedAt: config.lastSyncedAt,
  };
  try {
    localStorage.setItem(KEYS.PROJECTS_SYNC_CONFIG, JSON.stringify(normalized));
  } catch {
    // ignore
  }
  return normalized;
}

export function loadSavedProjectsCache(): ProjectRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.PROJECTS_CONTROL_CACHE);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ProjectRecord[]) : [];
  } catch {
    return [];
  }
}

export function replaceSavedProjectsCache(
  records: ProjectRecord[]
): ProjectRecord[] {
  const sorted = [...records].sort((a, b) =>
    String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? ''))
  );
  try {
    localStorage.setItem(KEYS.PROJECTS_CONTROL_CACHE, JSON.stringify(sorted));
  } catch {
    // ignore storage errors
  }
  return sorted;
}

