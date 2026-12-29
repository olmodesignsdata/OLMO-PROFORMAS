import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Columns2,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FileText,
  FolderOpen,
  GripVertical,
  Import,
  Link2,
  PanelLeft,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  computeContractPaymentSummary,
  createContractAccessoryRows,
  createEmptyContractFurnitureBlock,
  createInitialContract,
  formatUsdAmount,
  mapProformaToContractData,
  normalizeLoadedContractData,
} from '../data/contractDefaults';
import {
  DEFAULT_CONTRACTS_SHEET_URL,
  PRESET_FOOTER_LOGOS,
} from '../data/defaults';
import {
  CompanyInfo,
  ContractData,
  ContractFurnitureBlock,
  ContractsSyncConfig,
  LogoAsset,
  ProformaData,
  SavedContractRecord,
  SavedProformaRecord,
  WorkspaceLayoutMode,
} from '../types/proforma';
import { generateContractPDF } from '../utils/contractPdf';
import {
  CONTRACTS_APPS_SCRIPT_TEMPLATE,
  CONTRATOS_WEBAPP_URL,
  deleteContratoFromGoogleSheet,
  fetchContratosFromGoogleSheet,
  saveContratoToGoogleSheet,
} from '../utils/contractsCloudSync';
import {
  computeProformaTotals,
  formatMoney,
  formatProformaNumberLabel,
} from '../utils/formatters';
import {
  clearContractDraft,
  deleteContractFromHistory,
  getNextContractCode,
  loadContractDraft,
  loadContractsSyncConfig,
  loadSavedContracts,
  replaceSavedContractsCache,
  saveContractDraft,
  saveContractToHistory,
  saveContractsSyncConfig,
} from '../utils/storage';
import { logSecurityBitacora } from '../utils/securityApi';
import { BlockingLoadingOverlay } from './BlockingLoadingOverlay';
import { ContractEditorSectionId, ContractPreview } from './ContractPreview';
import { GoogleSheetShortcutButton } from './GoogleSheetShortcutButton';
import { mergeProformaHistoryRecords } from './HistoryView';
import { PdfIcon } from './PdfIcon';

export interface ContractsWorkspaceProps {
  onBackToHub?: () => void;
  proforma: ProformaData;
  isProformaConfirmed: boolean;
  history: SavedProformaRecord[];
  remoteHistory: SavedProformaRecord[];
  companyDefaults: CompanyInfo;
  mainLogo: LogoAsset;
  defaultFooterLogos: Array<LogoAsset | null>;
  onNotify: (text: string, isError?: boolean) => void;
}

const SECTION_TABS: Array<{ id: ContractEditorSectionId; label: string }> = [
  { id: 'clausula1', label: '1. Comparecencia' },
  { id: 'clausula2', label: '2. Mobiliario' },
  { id: 'clausula3', label: '3. Diseño y Obra' },
  { id: 'clausula4', label: '4. Precio y Pagos' },
  { id: 'clausula5', label: '5. Plazos' },
  { id: 'clausula6', label: '6. Garantía' },
  { id: 'firmas', label: 'Cierre y Firmas' },
];

export function ContractsWorkspace({
  proforma,
  isProformaConfirmed,
  history,
  remoteHistory,
  companyDefaults,
  mainLogo,
  defaultFooterLogos,
  onNotify,
}: ContractsWorkspaceProps) {
  const [savedContracts, setSavedContracts] = useState<SavedContractRecord[]>(
    () => loadSavedContracts()
  );

  const [contract, setContract] = useState<ContractData>(() => {
    const existingDraft = loadContractDraft();
    if (existingDraft) return existingDraft;
    const saved = loadSavedContracts();
    return createInitialContract(companyDefaults, getNextContractCode(saved));
  });

  const [activeSectionTab, setActiveSectionTab] =
    useState<ContractEditorSectionId>('clausula1');
  const [layoutMode, setLayoutMode] = useState<WorkspaceLayoutMode>('split');
  const [splitPct, setSplitPct] = useState<number>(48);
  const [isDraggingSplit, setIsDraggingSplit] = useState<boolean>(false);
  const [isXlViewport, setIsXlViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [importSearch, setImportSearch] = useState<string>('');
  const [showHistoryModal, setShowHistoryModal] = useState<boolean>(false);
  const [historySearch, setHistorySearch] = useState<string>('');
  const [isExportingPdf, setIsExportingPdf] = useState<boolean>(false);
  const [showMoreMenu, setShowMoreMenu] = useState<boolean>(false);

  const [contractsSyncConfig, setContractsSyncConfig] =
    useState<ContractsSyncConfig>(() => loadContractsSyncConfig());
  const [showConnectionModal, setShowConnectionModal] =
    useState<boolean>(false);
  const [blockingLoadingMessage, setBlockingLoadingMessage] =
    useState<string>('');
  const [remoteSyncError, setRemoteSyncError] = useState<string>('');
  const [saveErrorBanner, setSaveErrorBanner] = useState<string>('');
  const [pendingDeleteRecord, setPendingDeleteRecord] =
    useState<SavedContractRecord | null>(null);

  const hasContractsScriptUrl = Boolean(CONTRATOS_WEBAPP_URL);

  // Persistencia independiente en localStorage (nunca toca Datos_JSON de proformas)
  useEffect(() => {
    saveContractDraft(contract);
  }, [contract]);

  useEffect(() => {
    const onResize = () => setIsXlViewport(window.innerWidth >= 1280);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!isDraggingSplit) return;
    const handleMove = (clientX: number) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.min(72, Math.max(28, Math.round(pct * 10) / 10)));
    };
    const onPointerMove = (e: PointerEvent) => handleMove(e.clientX);
    const onMouseMove = (e: MouseEvent) => handleMove(e.clientX);
    const onUp = () => setIsDraggingSplit(false);

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDraggingSplit]);

  const paymentSummary = useMemo(
    () => computeContractPaymentSummary(contract),
    [contract]
  );

  // Lista combinada de proformas disponibles para importar (solo lectura)
  const importableProformas = useMemo(() => {
    const merged = mergeProformaHistoryRecords(history, remoteHistory);
    const list: Array<{
      key: string;
      label: string;
      cliente: string;
      proyecto: string;
      moneda: string;
      total: number;
      itemsCount: number;
      isCurrentActive?: boolean;
      data: ProformaData;
    }> = [];

    if (isProformaConfirmed) {
      const activeTotals = computeProformaTotals(proforma);
      list.push({
        key: `active-${proforma.id}`,
        label: formatProformaNumberLabel(proforma),
        cliente: proforma.clientProject.cliente || 'Sin cliente',
        proyecto: proforma.clientProject.proyecto || 'Sin proyecto',
        moneda: proforma.clientProject.moneda || 'USD ($)',
        total: activeTotals.total,
        itemsCount: proforma.items.length,
        isCurrentActive: true,
        data: proforma,
      });
    }

    for (const rec of merged) {
      if (isProformaConfirmed && rec.data.id === proforma.id) continue;
      const t = computeProformaTotals(rec.data);
      list.push({
        key: `${rec.id}-${rec.consecutivo}`,
        label: formatProformaNumberLabel(rec.data),
        cliente: rec.data.clientProject.cliente || 'Sin cliente',
        proyecto: rec.data.clientProject.proyecto || 'Sin proyecto',
        moneda: rec.data.clientProject.moneda || 'USD ($)',
        total: t.total || rec.total || 0,
        itemsCount: rec.data.items.length,
        data: rec.data,
      });
    }

    const q = importSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.cliente.toLowerCase().includes(q) ||
        item.proyecto.toLowerCase().includes(q)
    );
  }, [history, remoteHistory, isProformaConfirmed, proforma, importSearch]);

  const filteredSavedContracts = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return savedContracts;
    return savedContracts.filter(
      (r) =>
        r.codigoContrato.toLowerCase().includes(q) ||
        r.clienteNombre.toLowerCase().includes(q) ||
        r.proyectoNombre.toLowerCase().includes(q)
    );
  }, [savedContracts, historySearch]);

  const updateField = <K extends keyof ContractData>(
    key: K,
    value: ContractData[K]
  ) => {
    setContract((prev) => ({
      ...prev,
      [key]: value,
      updatedAt: new Date().toISOString(),
    }));
  };

  const refreshRemoteContracts = async () => {
    setRemoteSyncError('');
    setBlockingLoadingMessage(
      'Consultando contratos guardados en Google Sheets (CONTRATOS)...'
    );
    try {
      const items = await fetchContratosFromGoogleSheet(companyDefaults);
      setSavedContracts(replaceSavedContractsCache(items));
      const updatedCfg = saveContractsSyncConfig({
        appsScriptUrl: CONTRATOS_WEBAPP_URL,
        lastSyncedAt: new Date().toISOString(),
      });
      setContractsSyncConfig(updatedCfg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar los contratos desde CONTRATOS.';
      setRemoteSyncError(msg);
      onNotify(msg, true);
    } finally {
      setBlockingLoadingMessage('');
    }
  };

  const handleOpenMisContratos = () => {
    setShowHistoryModal(true);
    void refreshRemoteContracts();
  };

  const handleSaveContract = async () => {
    setSaveErrorBanner('');
    setBlockingLoadingMessage(
      `Guardando contrato ${contract.codigoContrato || 'CTO-001'} en Google Sheets (CONTRATOS)...`
    );
    try {
      const res = await saveContratoToGoogleSheet(contract);
      if (!res.ok) {
        setSaveErrorBanner(res.message);
        onNotify(res.message, true);
        return;
      }

      const nextList = saveContractToHistory(contract);
      if (res.record) {
        const merged = [
          res.record,
          ...savedContracts.filter(
            (r) =>
              r.codigoContrato.trim().toLowerCase() !==
              res.record!.codigoContrato.trim().toLowerCase()
          ),
        ];
        setSavedContracts(merged);
      } else {
        setSavedContracts(nextList);
      }

      const updatedCfg = saveContractsSyncConfig({
        appsScriptUrl: CONTRATOS_WEBAPP_URL,
        lastSyncedAt: new Date().toISOString(),
      });
      setContractsSyncConfig(updatedCfg);
      const isExisting = savedContracts.some(
        (r) =>
          r.codigoContrato.trim().toLowerCase() ===
          (contract.codigoContrato || '').trim().toLowerCase()
      );
      if (!res.bitacoraLogged) {
        void logSecurityBitacora({
          action: isExisting ? 'sobrescribir' : 'crear',
          targetType: 'contrato',
          targetId: contract.codigoContrato || contract.id,
          targetLabel: `Contrato ${contract.codigoContrato || contract.id}`,
          detail: contract.clienteNombre || contract.proyectoNombre || undefined,
        });
      }
      onNotify(res.message);
    } finally {
      setBlockingLoadingMessage('');
    }
  };

  const handleCloseAndNewContract = () => {
    const nextCode = getNextContractCode(savedContracts);
    clearContractDraft();
    const fresh = createInitialContract(companyDefaults, nextCode);
    setContract(fresh);
    setActiveSectionTab('clausula1');
    setShowHistoryModal(false);
    onNotify(`Contrato cerrado. Nuevo contrato ${nextCode} iniciado desde cero.`);
  };

  const handleLoadSavedContract = (rec: SavedContractRecord) => {
    const normalized = normalizeLoadedContractData(rec.data, companyDefaults);
    setContract(normalized);
    setShowHistoryModal(false);
    onNotify(`Contrato ${normalized.codigoContrato} cargado en el editor.`);
  };

  const handleDuplicateSavedContract = (rec: SavedContractRecord) => {
    const nextCode = getNextContractCode(savedContracts);
    const normalizedSource = normalizeLoadedContractData(
      rec.data,
      companyDefaults
    );
    const cloned: ContractData = {
      ...normalizedSource,
      id: `cto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      codigoContrato: nextCode,
      updatedAt: new Date().toISOString(),
    };
    const nextList = saveContractToHistory(cloned);
    setSavedContracts(nextList);
    setContract(cloned);
    setShowHistoryModal(false);
    void logSecurityBitacora({
      action: 'duplicar',
      targetType: 'contrato',
      targetId: nextCode,
      targetLabel: `Contrato ${nextCode}`,
      detail: `Duplicado desde ${rec.codigoContrato}`,
    });
    onNotify(
      `Contrato duplicado localmente como ${nextCode}. Pulsa "Guardar contrato" para subirlo a CONTRATOS.`
    );
  };

  const handleDeleteSavedContract = async (rec: SavedContractRecord) => {
    setBlockingLoadingMessage(
      `Eliminando contrato ${rec.codigoContrato} de Google Sheets (CONTRATOS)...`
    );
    try {
      const res = await deleteContratoFromGoogleSheet(rec.codigoContrato);
      if (!res.ok) {
        setRemoteSyncError(res.message);
        setPendingDeleteRecord(null);
        onNotify(res.message, true);
        return;
      }

      setRemoteSyncError('');

      deleteContractFromHistory(rec.id);
      setSavedContracts((prev) =>
        prev.filter(
          (item) =>
            item.codigoContrato.trim().toLowerCase() !==
              rec.codigoContrato.trim().toLowerCase() && item.id !== rec.id
        )
      );
      setPendingDeleteRecord(null);
      if (!res.bitacoraLogged) {
        void logSecurityBitacora({
          action: 'eliminar',
          targetType: 'contrato',
          targetId: rec.codigoContrato || rec.id,
          targetLabel: `Contrato ${rec.codigoContrato || rec.id}`,
          detail: rec.clienteNombre || rec.proyectoNombre || undefined,
        });
      }
      onNotify(res.message);
    } finally {
      setBlockingLoadingMessage('');
    }
  };

  const handleImportProforma = (source: ProformaData) => {
    setContract((prev) => mapProformaToContractData(source, prev));
    setShowImportModal(false);
    onNotify(
      `Datos importados desde ${formatProformaNumberLabel(source)} (sin modificar la proforma original).`
    );
  };

  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const result = await generateContractPDF(
        contract,
        mainLogo,
        defaultFooterLogos
      );
      if (result.canceled) {
        onNotify('Exportación de contrato cancelada.');
      } else {
        onNotify(`PDF generado: ${result.fileName}`);
      }
    } catch (err) {
      console.error(err);
      onNotify('No se pudo generar el PDF del contrato.', true);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Helpers Cláusula 2 (Mobiliario)
  const updateFurnitureBlock = (
    blockId: string,
    updater: (prev: ContractFurnitureBlock) => ContractFurnitureBlock
  ) => {
    setContract((prev) => ({
      ...prev,
      muebles: prev.muebles.map((b) => (b.id === blockId ? updater(b) : b)),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleMoveBlock = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= contract.muebles.length) return;
    setContract((prev) => {
      const next = [...prev.muebles];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return { ...prev, muebles: next, updatedAt: new Date().toISOString() };
    });
  };

  const handleDuplicateBlock = (block: ContractFurnitureBlock) => {
    const clone: ContractFurnitureBlock = {
      id: `mueble-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      titulo: `${block.titulo || 'Mobiliario'} (Copia)`,
      descripcion: block.descripcion,
      incluirAccesorios: block.incluirAccesorios !== false,
      accesorios: block.accesorios.map((a, idx) => ({
        ...a,
        id: `acc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      })),
    };
    setContract((prev) => ({
      ...prev,
      muebles: [...prev.muebles, clone],
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleDeleteBlock = (blockId: string) => {
    setContract((prev) => ({
      ...prev,
      muebles: prev.muebles.filter((b) => b.id !== blockId),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleResetUnifiedAccessories = (blockId: string) => {
    updateFurnitureBlock(blockId, (b) => ({
      ...b,
      accesorios: createContractAccessoryRows(),
    }));
    onNotify('Lista base de accesorios restablecida.');
  };

  const handleToggleFooterPreset = (preset: {
    id: string;
    name: string;
    dataUrl: string;
  }) => {
    setContract((prev) => {
      const current = prev.additionalLogos ?? [];
      const exists = current.some(
        (l) => l.presetId === preset.id || l.id === preset.id
      );
      const next: LogoAsset[] = exists
        ? current.filter((l) => l.presetId !== preset.id && l.id !== preset.id)
        : [
            ...current,
            {
              id: preset.id,
              presetId: preset.id,
              name: preset.name,
              dataUrl: preset.dataUrl,
            },
          ];
      return {
        ...prev,
        additionalLogos: next,
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const inputClass =
    'w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100';
  const labelClass =
    'mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300';

  return (
    <div className="space-y-4">
      {/* Barra superior contextual de Contratos */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3E1DA] bg-white px-4 py-3 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <FileText
              className="h-4 w-4 shrink-0 text-[#8C5A32] dark:text-[#D59B69]"
              aria-hidden="true"
            />
            <h1 className="caudal-workspace-title font-display truncate text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Contratos
            </h1>
            <span className="caudal-workspace-title text-zinc-300 dark:text-zinc-700">·</span>
            <span className="caudal-kpi-num text-xs font-semibold text-[#8C5A32] dark:text-[#D59B69]">
              {contract.codigoContrato || 'CTO-001'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSaveContract()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-[#3F4D36] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#313c2a] cursor-pointer dark:bg-[#9AB089] dark:text-zinc-950"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Guardar</span>
          </button>

          <button
            type="button"
            disabled={isExportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 disabled:opacity-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <PdfIcon className="h-3.5 w-3.5" />
            <span>{isExportingPdf ? 'Generando...' : 'Exportar PDF'}</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowMoreMenu((prev) => !prev)}
              aria-expanded={showMoreMenu}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <span>Más</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {showMoreMenu && (
              <div
                role="menu"
                className="absolute right-0 top-full z-50 mt-1 w-60 space-y-1 rounded-md border border-zinc-200 bg-white p-1.5 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowImportModal(true);
                  }}
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Import className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                  <span>Importar desde Proforma</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handleOpenMisContratos();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                  <span>Mis Contratos</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handleCloseAndNewContract();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                  <span>Cerrar / Nuevo</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handlePrint();
                  }}
                  className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowConnectionModal(true);
                  }}
                  className={`flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer ${
                    hasContractsScriptUrl
                      ? 'text-zinc-700 dark:text-zinc-200'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Conexión</span>
                </button>
                <div className="px-1 py-1">
                  <GoogleSheetShortcutButton
                    label="Abrir Sheet Contratos"
                    sheetUrl={DEFAULT_CONTRACTS_SHEET_URL}
                    size="sm"
                  />
                </div>
                <div className="border-t border-zinc-200 pt-1.5 dark:border-zinc-800">
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'split', label: 'Dividida', icon: Columns2 },
                        { id: 'editor', label: 'Editor', icon: PanelLeft },
                        { id: 'preview', label: 'Previa', icon: Eye },
                      ] as const
                    ).map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setLayoutMode(id);
                          setShowMoreMenu(false);
                        }}
                        aria-pressed={layoutMode === id}
                        className={`inline-flex items-center justify-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium cursor-pointer ${
                          layoutMode === id
                            ? 'bg-[#F2F4EF] text-[#2F3B27] dark:bg-[#232B1E] dark:text-[#C9D8BC]'
                            : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <Icon className="h-3 w-3" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {saveErrorBanner && (
        <div
          role="alert"
          className="no-print flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
        >
          <span>{saveErrorBanner}</span>
          <button
            type="button"
            onClick={() => setSaveErrorBanner('')}
            aria-label="Cerrar alerta"
            className="rounded p-1 text-red-600 hover:bg-red-100 cursor-pointer dark:text-red-300 dark:hover:bg-red-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Área dividida: Editor (izquierda) + Vista Previa (derecha) */}
      <div
        ref={splitContainerRef}
        className={
          layoutMode === 'split'
            ? 'flex flex-col gap-6 xl:flex-row xl:items-start xl:gap-0'
            : 'mx-auto max-w-[1160px]'
        }
      >
        {layoutMode !== 'preview' && (
          <section
            aria-label="Editor del contrato"
            style={
              layoutMode === 'split' && isXlViewport
                ? { width: `calc(${splitPct}% - 10px)` }
                : undefined
            }
            className={`no-print olmo-editor-scroll w-full rounded-xl border border-[#E3E1DA] bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900 ${
              layoutMode === 'split'
                ? 'xl:shrink-0 xl:sticky xl:top-[calc(var(--olmo-workspace-top,155px)+12px)] xl:max-h-[calc(100vh-var(--olmo-workspace-top,155px)-24px)] xl:overflow-y-auto'
                : ''
            }`}
          >
            {/* Sub-navegación de cláusulas del editor */}
            <div className="sticky top-0 z-10 border-b border-[#E5E4DF] bg-[#FAF9F6] px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-wrap gap-1">
                {SECTION_TABS.map((tab) => {
                  const isActive = activeSectionTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveSectionTab(tab.id)}
                      className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#8C5A32] text-white dark:bg-[#C68B59] dark:text-zinc-950'
                          : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 space-y-4">
              {/* SECCIÓN 1: COMPARECENCIA */}
              {activeSectionTab === 'clausula1' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className={labelClass}>Código de Contrato</label>
                      <input
                        type="text"
                        value={contract.codigoContrato}
                        onChange={(e) =>
                          updateField('codigoContrato', e.target.value)
                        }
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Fecha de Emisión</label>
                      <input
                        type="date"
                        value={contract.fechaEmision}
                        onChange={(e) =>
                          updateField('fechaEmision', e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Nombre del Proyecto</label>
                      <input
                        type="text"
                        value={contract.proyectoNombre}
                        onChange={(e) =>
                          updateField('proyectoNombre', e.target.value)
                        }
                        placeholder="Ej: Casa Residencial Escazú"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="border-t border-[#ECEAE3] pt-3 dark:border-zinc-800">
                    <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                      Datos de la Empresa (OLMO)
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className={labelClass}>Razón Social</label>
                        <input
                          type="text"
                          value={contract.empresaRazonSocial}
                          onChange={(e) =>
                            updateField('empresaRazonSocial', e.target.value)
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Cédula Jurídica</label>
                        <input
                          type="text"
                          value={contract.empresaCedulaJuridica}
                          onChange={(e) =>
                            updateField('empresaCedulaJuridica', e.target.value)
                          }
                          className={`${inputClass} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Nombre Comercial</label>
                        <input
                          type="text"
                          value={contract.empresaNombreComercial}
                          onChange={(e) =>
                            updateField(
                              'empresaNombreComercial',
                              e.target.value
                            )
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Teléfono</label>
                        <input
                          type="text"
                          value={contract.empresaTelefono}
                          onChange={(e) =>
                            updateField('empresaTelefono', e.target.value)
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Correo</label>
                        <input
                          type="text"
                          value={contract.empresaCorreo}
                          onChange={(e) =>
                            updateField('empresaCorreo', e.target.value)
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Dirección Estudio</label>
                        <input
                          type="text"
                          value={contract.empresaDireccion}
                          onChange={(e) =>
                            updateField('empresaDireccion', e.target.value)
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-[#ECEAE3] pt-3 dark:border-zinc-800">
                    <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                      Representante Legal
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className={labelClass}>Nombre Completo</label>
                        <input
                          type="text"
                          value={contract.representanteNombre}
                          onChange={(e) =>
                            updateField('representanteNombre', e.target.value)
                          }
                          placeholder="Nombre del representante legal"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Cédula</label>
                        <input
                          type="text"
                          value={contract.representanteCedula}
                          onChange={(e) =>
                            updateField('representanteCedula', e.target.value)
                          }
                          placeholder="Ej: 1-0000-0000"
                          className={`${inputClass} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Domicilio</label>
                        <input
                          type="text"
                          value={contract.representanteDomicilio}
                          onChange={(e) =>
                            updateField(
                              'representanteDomicilio',
                              e.target.value
                            )
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-[#ECEAE3] pt-3 dark:border-zinc-800">
                    <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                      Datos del Cliente (EL CLIENTE)
                    </h3>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className={labelClass}>
                          Nombre completo / Razón social del Cliente
                        </label>
                        <input
                          type="text"
                          value={contract.clienteNombre}
                          onChange={(e) =>
                            updateField('clienteNombre', e.target.value)
                          }
                          placeholder="Nombre completo del cliente"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>
                          Identificación (Cédula / Pasaporte)
                        </label>
                        <input
                          type="text"
                          value={contract.clienteIdentificacion}
                          onChange={(e) =>
                            updateField('clienteIdentificacion', e.target.value)
                          }
                          placeholder="Número de cédula o pasaporte"
                          className={`${inputClass} font-mono`}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelClass}>
                          Dirección exacta del Cliente
                        </label>
                        <input
                          type="text"
                          value={contract.clienteDireccion}
                          onChange={(e) =>
                            updateField('clienteDireccion', e.target.value)
                          }
                          placeholder="Cantón, distrito, residencial o dirección completa"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-[#ECEAE3] pt-3 dark:border-zinc-800">
                    <label className={labelClass}>
                      Objeto Contractual (Cláusula Primera)
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaPrimeraObjeto}
                      onChange={(e) =>
                        updateField('clausulaPrimeraObjeto', e.target.value)
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              {/* SECCIÓN 2: MOBILIARIO Y ACCESORIOS */}
              {activeSectionTab === 'clausula2' && (
                <div className="space-y-4">
                  <div>
                    <label className={labelClass}>
                      Texto introductorio de Cláusula Segunda
                    </label>
                    <textarea
                      rows={2}
                      value={contract.clausulaSegundaIntro}
                      onChange={(e) =>
                        updateField('clausulaSegundaIntro', e.target.value)
                      }
                      className={inputClass}
                    />
                  </div>

                  <div className="flex items-center justify-between border-t border-[#ECEAE3] pt-3 dark:border-zinc-800">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                      Bloques de Mobiliario ({contract.muebles.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setContract((prev) => ({
                            ...prev,
                            muebles: [
                              ...prev.muebles,
                              createEmptyContractFurnitureBlock(
                                `Producto ${prev.muebles.length + 1}`
                              ),
                            ],
                            updatedAt: new Date().toISOString(),
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-[#8C5A32] bg-[#FAF6F1] px-2.5 py-1 text-[11px] font-semibold text-[#8C5A32] hover:bg-[#f2e8dc] cursor-pointer dark:border-[#C68B59] dark:bg-zinc-800 dark:text-[#D59B69]"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Agregar producto</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-4">
                    {contract.muebles.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-4 py-6 text-center dark:border-zinc-700 dark:bg-zinc-800/40">
                        <p className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                          Este contrato no tiene productos cargados todavía.
                        </p>
                        <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                          Agrega productos manualmente o importa los ítems desde una proforma existente.
                        </p>
                        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setContract((prev) => ({
                                ...prev,
                                muebles: [
                                  createEmptyContractFurnitureBlock('Producto 1'),
                                ],
                                updatedAt: new Date().toISOString(),
                              }))
                            }
                            className="inline-flex items-center gap-1 rounded-md bg-[#8C5A32] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#774c2a] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Agregar producto</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowImportModal(true)}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                          >
                            <Import className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Importar desde Proforma</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      contract.muebles.map((block, bIdx) => {
                      const includeAcc = block.incluirAccesorios !== false;
                      return (
                      <div
                        key={block.id}
                        className="rounded-lg border border-[#DCDAD3] bg-[#FAF9F6]/60 p-3 dark:border-zinc-700 dark:bg-zinc-800/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
                          <span className="font-mono text-xs font-bold text-[#8C5A32] tabular-nums dark:text-[#D59B69]">
                            2.{bIdx + 1} · Bloque #{bIdx + 1}
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            {includeAcc && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleResetUnifiedAccessories(block.id)
                                }
                                title="Restablecer la lista base unificada de accesorios"
                                className="rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-700"
                              >
                                Lista base
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={bIdx === 0}
                              onClick={() => handleMoveBlock(bIdx, -1)}
                              title="Subir bloque"
                              className="rounded p-1 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30 cursor-pointer dark:hover:bg-zinc-700"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={bIdx === contract.muebles.length - 1}
                              onClick={() => handleMoveBlock(bIdx, 1)}
                              title="Bajar bloque"
                              className="rounded p-1 text-zinc-500 hover:bg-zinc-200 disabled:opacity-30 cursor-pointer dark:hover:bg-zinc-700"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateBlock(block)}
                              title="Duplicar bloque"
                              className="rounded p-1 text-zinc-600 hover:bg-zinc-200 cursor-pointer dark:text-zinc-300 dark:hover:bg-zinc-700"
                            >
                              <Copy className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBlock(block.id)}
                              title="Eliminar bloque"
                              className="rounded p-1 text-red-600 hover:bg-red-50 cursor-pointer dark:text-red-400 dark:hover:bg-red-950/40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2.5">
                          <div>
                            <label className={labelClass}>
                              Nombre del Mueble / Área (2.{bIdx + 1})
                            </label>
                            <input
                              type="text"
                              value={block.titulo}
                              onChange={(e) =>
                                updateFurnitureBlock(block.id, (b) => ({
                                  ...b,
                                  titulo: e.target.value,
                                }))
                              }
                              placeholder="Ej: Cocina, Closet, Baño, Mueble TV, Lavandería..."
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>
                              Descripción / Especificación del mobiliario
                            </label>
                            <textarea
                              rows={3}
                              value={block.descripcion}
                              onChange={(e) =>
                                updateFurnitureBlock(block.id, (b) => ({
                                  ...b,
                                  descripcion: e.target.value,
                                }))
                              }
                              placeholder="Detalles de materiales, acabados, frentes, dimensiones o alcance..."
                              className={inputClass}
                            />
                          </div>

                          {/* Interruptor opcional: Incluir tabla de accesorios */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEAE3] pt-2.5 dark:border-zinc-700/70">
                            <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-zinc-800 cursor-pointer select-none dark:text-zinc-200">
                              <input
                                type="checkbox"
                                checked={includeAcc}
                                onChange={(e) =>
                                  updateFurnitureBlock(block.id, (b) => ({
                                    ...b,
                                    incluirAccesorios: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded border-zinc-300 text-[#8C5A32] accent-[#8C5A32] cursor-pointer dark:border-zinc-600"
                              />
                              <span>Incluir tabla de accesorios</span>
                            </label>

                            {includeAcc && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateFurnitureBlock(block.id, (b) => ({
                                    ...b,
                                    accesorios: [
                                      ...b.accesorios,
                                      {
                                        id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                        articulo: '',
                                        incluye: 'Sí',
                                        cantidadReferencia: '',
                                        visible: true,
                                      },
                                    ],
                                  }))
                                }
                                className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                              >
                                <Plus className="h-3 w-3" aria-hidden="true" />
                                <span>Fila</span>
                              </button>
                            )}
                          </div>

                          {/* Tabla editable de accesorios (solo si está activada) */}
                          {!includeAcc ? (
                            <p className="text-[11px] italic text-zinc-500 dark:text-zinc-400">
                              Tabla de accesorios desactivada para este producto. En el documento solo se mostrará el título 2.{bIdx + 1} y su descripción.
                            </p>
                          ) : (
                            <div>
                              <div className="overflow-x-auto rounded border border-[#DCDAD3] bg-white dark:border-zinc-700 dark:bg-zinc-950">
                                <table className="w-full min-w-[480px] border-collapse text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-[10px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
                                      <th
                                        className="px-2 py-1.5 w-[8%] text-center"
                                        title="Mostrar u ocultar este accesorio en el contrato"
                                      >
                                        Ver
                                      </th>
                                      <th className="px-2 py-1.5 w-[40%]">
                                        Artículo / Accesorio
                                      </th>
                                      <th className="px-2 py-1.5 w-[16%]">
                                        Incluye
                                      </th>
                                      <th className="px-2 py-1.5 w-[28%]">
                                        Cantidad / Referencia
                                      </th>
                                      <th className="px-2 py-1.5 w-[8%] text-right" />
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {block.accesorios.map((acc) => {
                                      const isVisible = acc.visible !== false;
                                      return (
                                      <tr
                                        key={acc.id}
                                        className={`border-t border-[#F0EEE8] dark:border-zinc-800 ${
                                          !isVisible ? 'opacity-50' : ''
                                        }`}
                                      >
                                        <td className="p-1.5 text-center">
                                          <input
                                            type="checkbox"
                                            checked={isVisible}
                                            onChange={(e) =>
                                              updateFurnitureBlock(
                                                block.id,
                                                (b) => ({
                                                  ...b,
                                                  accesorios: b.accesorios.map(
                                                    (row) =>
                                                      row.id === acc.id
                                                        ? {
                                                            ...row,
                                                            visible:
                                                              e.target.checked,
                                                          }
                                                        : row
                                                  ),
                                                })
                                              )
                                            }
                                            aria-label={`Mostrar ${acc.articulo || 'accesorio'} en el contrato`}
                                            title={
                                              isVisible
                                                ? 'Visible en el contrato (clic para ocultar)'
                                                : 'Oculto en el contrato (clic para mostrar)'
                                            }
                                            className="h-3.5 w-3.5 rounded border-zinc-300 text-[#8C5A32] accent-[#8C5A32] cursor-pointer dark:border-zinc-600"
                                          />
                                        </td>
                                        <td className="p-1.5">
                                          <input
                                            type="text"
                                            value={acc.articulo}
                                            onChange={(e) =>
                                              updateFurnitureBlock(
                                                block.id,
                                                (b) => ({
                                                  ...b,
                                                  accesorios: b.accesorios.map(
                                                    (row) =>
                                                      row.id === acc.id
                                                        ? {
                                                            ...row,
                                                            articulo:
                                                              e.target.value,
                                                          }
                                                        : row
                                                  ),
                                                })
                                              )
                                            }
                                            className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:bg-white focus:outline-none dark:text-zinc-100 dark:focus:bg-zinc-900"
                                          />
                                        </td>
                                        <td className="p-1.5">
                                          <select
                                            value={acc.incluye}
                                            onChange={(e) =>
                                              updateFurnitureBlock(
                                                block.id,
                                                (b) => ({
                                                  ...b,
                                                  accesorios: b.accesorios.map(
                                                    (row) =>
                                                      row.id === acc.id
                                                        ? {
                                                            ...row,
                                                            incluye:
                                                              e.target.value ===
                                                              'No'
                                                                ? 'No'
                                                                : 'Sí',
                                                          }
                                                        : row
                                                  ),
                                                })
                                              )
                                            }
                                            className="w-full rounded border border-[#DCDAD3] bg-white px-1.5 py-1 text-xs font-semibold text-zinc-800 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                                          >
                                            <option value="Sí">Sí</option>
                                            <option value="No">No</option>
                                          </select>
                                        </td>
                                        <td className="p-1.5">
                                          <input
                                            type="text"
                                            value={acc.cantidadReferencia}
                                            onChange={(e) =>
                                              updateFurnitureBlock(
                                                block.id,
                                                (b) => ({
                                                  ...b,
                                                  accesorios: b.accesorios.map(
                                                    (row) =>
                                                      row.id === acc.id
                                                        ? {
                                                            ...row,
                                                            cantidadReferencia:
                                                              e.target.value,
                                                          }
                                                        : row
                                                  ),
                                                })
                                              )
                                            }
                                            placeholder="Ej: 4 und / Blum"
                                            className="w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-zinc-700 focus:border-[#8C5A32] focus:bg-white focus:outline-none dark:text-zinc-300 dark:focus:bg-zinc-900"
                                          />
                                        </td>
                                        <td className="p-1.5 text-right">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              updateFurnitureBlock(
                                                block.id,
                                                (b) => ({
                                                  ...b,
                                                  accesorios:
                                                    b.accesorios.filter(
                                                      (row) => row.id !== acc.id
                                                    ),
                                                })
                                              )
                                            }
                                            title="Quitar fila"
                                            className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:hover:bg-red-950/40"
                                          >
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </td>
                                      </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                      );
                    })
                    )}
                  </div>
                </div>
              )}

              {/* SECCIÓN 3: DISEÑO Y CONDICIONES DE OBRA */}
              {activeSectionTab === 'clausula3' && (
                <div className="space-y-3">
                  <div>
                    <label className={labelClass}>1. Diseño</label>
                    <textarea
                      rows={3}
                      value={contract.clausulaTerceraDiseno}
                      onChange={(e) =>
                        updateField('clausulaTerceraDiseno', e.target.value)
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>2. Detalles de la obra</label>
                    <textarea
                      rows={3}
                      value={contract.clausulaTerceraDetallesObra}
                      onChange={(e) =>
                        updateField(
                          'clausulaTerceraDetallesObra',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>
                      3. Visitas al inmueble
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaTerceraVisitasInmueble}
                      onChange={(e) =>
                        updateField(
                          'clausulaTerceraVisitasInmueble',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>
                      4. Aceptación de diseño
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaTerceraAceptacionDiseno}
                      onChange={(e) =>
                        updateField(
                          'clausulaTerceraAceptacionDiseno',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>
                      5. Modificaciones posteriores
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaTerceraModificaciones}
                      onChange={(e) =>
                        updateField(
                          'clausulaTerceraModificaciones',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>
                      6. Disponibilidad de materiales
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaTerceraDisponibilidadMateriales}
                      onChange={(e) =>
                        updateField(
                          'clausulaTerceraDisponibilidadMateriales',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              {/* SECCIÓN 4: PRECIO, MONEDA Y FORMA DE PAGO */}
              {activeSectionTab === 'clausula4' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>
                        Monto Total del Contrato (USD $)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={contract.montoTotalUsd}
                        onChange={(e) =>
                          updateField(
                            'montoTotalUsd',
                            Math.max(0, parseFloat(e.target.value) || 0)
                          )
                        }
                        className={`${inputClass} font-mono font-semibold tabular-nums`}
                      />
                    </div>
                    <div className="flex flex-col justify-end rounded-md border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-2 dark:border-zinc-800 dark:bg-zinc-800/50">
                      <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400">
                        Total calculado de tractos ({paymentSummary.totalPorcentaje}%)
                      </span>
                      <span className="font-mono text-sm font-bold tabular-nums text-[#8C5A32] dark:text-[#D59B69]">
                        {formatUsdAmount(paymentSummary.totalUsd)}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        Tractos de Pago
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateField('tractosPago', [
                            ...contract.tractosPago,
                            {
                              id: `tracto-${Date.now()}`,
                              concepto: `Tracto ${contract.tractosPago.length + 1}`,
                              porcentaje: 0,
                              condicion: '',
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Agregar tracto</span>
                      </button>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-[#DCDAD3] dark:border-zinc-700">
                      <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-[10px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800 dark:text-zinc-400">
                            <th className="px-2 py-1.5 w-[24%]">Tracto</th>
                            <th className="px-2 py-1.5 w-[14%]">%</th>
                            <th className="px-2 py-1.5 w-[36%]">Condición</th>
                            <th className="px-2 py-1.5 w-[18%] text-right">
                              USD
                            </th>
                            <th className="px-2 py-1.5 w-[8%]" />
                          </tr>
                        </thead>
                        <tbody>
                          {paymentSummary.rows.map((row) => (
                            <tr
                              key={row.id}
                              className="border-t border-[#F0EEE8] dark:border-zinc-800"
                            >
                              <td className="p-1.5">
                                <input
                                  type="text"
                                  value={row.concepto}
                                  onChange={(e) =>
                                    updateField(
                                      'tractosPago',
                                      contract.tractosPago.map((t) =>
                                        t.id === row.id
                                          ? { ...t, concepto: e.target.value }
                                          : t
                                      )
                                    )
                                  }
                                  className={inputClass}
                                />
                              </td>
                              <td className="p-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.5"
                                  value={row.porcentaje}
                                  onChange={(e) =>
                                    updateField(
                                      'tractosPago',
                                      contract.tractosPago.map((t) =>
                                        t.id === row.id
                                          ? {
                                              ...t,
                                              porcentaje: Math.max(
                                                0,
                                                parseFloat(e.target.value) || 0
                                              ),
                                            }
                                          : t
                                      )
                                    )
                                  }
                                  className={`${inputClass} text-right font-mono tabular-nums`}
                                />
                              </td>
                              <td className="p-1.5">
                                <input
                                  type="text"
                                  value={row.condicion}
                                  onChange={(e) =>
                                    updateField(
                                      'tractosPago',
                                      contract.tractosPago.map((t) =>
                                        t.id === row.id
                                          ? { ...t, condicion: e.target.value }
                                          : t
                                      )
                                    )
                                  }
                                  className={inputClass}
                                />
                              </td>
                              <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                                {formatUsdAmount(row.montoUsd)}
                              </td>
                              <td className="p-1.5 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateField(
                                      'tractosPago',
                                      contract.tractosPago.filter(
                                        (t) => t.id !== row.id
                                      )
                                    )
                                  }
                                  title="Eliminar tracto"
                                  className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {Math.abs(paymentSummary.totalPorcentaje - 100) > 0.01 && (
                      <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        Aviso: los porcentajes actuales suman{' '}
                        {paymentSummary.totalPorcentaje}% (se recomienda sumar 100%).
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
                      Moneda y tipo de cambio de referencia (BCCR)
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaCuartaMonedaTipoCambio}
                      onChange={(e) =>
                        updateField(
                          'clausulaCuartaMonedaTipoCambio',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>
                        Interés moratorio mensual (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        value={contract.interesMoratorioPorcentaje}
                        onChange={(e) =>
                          updateField(
                            'interesMoratorioPorcentaje',
                            Math.max(0, parseFloat(e.target.value) || 0)
                          )
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Plazo de gracia antes de mora (horas hábiles)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={contract.horasGraciaMora}
                        onChange={(e) =>
                          updateField(
                            'horasGraciaMora',
                            Math.max(0, parseInt(e.target.value, 10) || 0)
                          )
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>
                      Texto de Intereses Moratorios
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaCuartaInteresesMoratorios}
                      onChange={(e) =>
                        updateField(
                          'clausulaCuartaInteresesMoratorios',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>
                      Política de no reembolso
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaCuartaPoliticaNoReembolso}
                      onChange={(e) =>
                        updateField(
                          'clausulaCuartaPoliticaNoReembolso',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              {/* SECCIÓN 5: PLAZOS, TRANSPORTE Y ENTREGA */}
              {activeSectionTab === 'clausula5' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>
                        Plazo estimado de fabricación
                      </label>
                      <input
                        type="text"
                        value={contract.plazoFabricacion}
                        onChange={(e) =>
                          updateField('plazoFabricacion', e.target.value)
                        }
                        placeholder="Ej: 12 a 16 semanas"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Días hábiles de antelación para coordinar entrega
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={contract.diasAntelacionAviso}
                        onChange={(e) =>
                          updateField(
                            'diasAntelacionAviso',
                            Math.max(0, parseInt(e.target.value, 10) || 0)
                          )
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className={labelClass}>
                        Ubicación de entrega e instalación
                      </label>
                      <input
                        type="text"
                        value={contract.ubicacionEntrega}
                        onChange={(e) =>
                          updateField('ubicacionEntrega', e.target.value)
                        }
                        placeholder="Dirección exacta del proyecto"
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>
                      Fuerza mayor y eximentes
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaQuintaFuerzaMayor}
                      onChange={(e) =>
                        updateField('clausulaQuintaFuerzaMayor', e.target.value)
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Transporte y acceso</label>
                    <textarea
                      rows={3}
                      value={contract.clausulaQuintaTransporteAcceso}
                      onChange={(e) =>
                        updateField(
                          'clausulaQuintaTransporteAcceso',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>
                      Condiciones del sitio y clima
                    </label>
                    <textarea
                      rows={3}
                      value={contract.clausulaQuintaCondicionesSitioClima}
                      onChange={(e) =>
                        updateField(
                          'clausulaQuintaCondicionesSitioClima',
                          e.target.value
                        )
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              {/* SECCIÓN 6: INSTALACIÓN, RECEPCIÓN Y GARANTÍA */}
              {activeSectionTab === 'clausula6' && (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <div>
                      <label className={labelClass}>
                        Alteración de muebles
                      </label>
                      <textarea
                        rows={2}
                        value={contract.clausulaSextaAlteracionMuebles}
                        onChange={(e) =>
                          updateField(
                            'clausulaSextaAlteracionMuebles',
                            e.target.value
                          )
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Duración de instalación
                      </label>
                      <textarea
                        rows={2}
                        value={contract.clausulaSextaDuracionInstalacion}
                        onChange={(e) =>
                          updateField(
                            'clausulaSextaDuracionInstalacion',
                            e.target.value
                          )
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Accesorios y exclusiones
                      </label>
                      <textarea
                        rows={2}
                        value={contract.clausulaSextaAccesoriosExclusiones}
                        onChange={(e) =>
                          updateField(
                            'clausulaSextaAccesoriosExclusiones',
                            e.target.value
                          )
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>
                        Revisión final y recepción
                      </label>
                      <textarea
                        rows={2}
                        value={contract.clausulaSextaRevisionFinal}
                        onChange={(e) =>
                          updateField(
                            'clausulaSextaRevisionFinal',
                            e.target.value
                          )
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>

                  <div className="border-t border-[#ECEAE3] pt-3 dark:border-zinc-800">
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                        Tabla de Garantías (Editable)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateField('garantias', [
                            ...contract.garantias,
                            {
                              id: `garantia-${Date.now()}`,
                              elemento: '',
                              periodo: '1 año',
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Agregar garantía</span>
                      </button>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-[#DCDAD3] dark:border-zinc-700">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-[10px] font-semibold uppercase text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800 dark:text-zinc-400">
                            <th className="px-2 py-1.5 w-[55%]">
                              Elemento Cubierto
                            </th>
                            <th className="px-2 py-1.5 w-[35%]">Período</th>
                            <th className="px-2 py-1.5 w-[10%]" />
                          </tr>
                        </thead>
                        <tbody>
                          {contract.garantias.map((g) => (
                            <tr
                              key={g.id}
                              className="border-t border-[#F0EEE8] dark:border-zinc-800"
                            >
                              <td className="p-1.5">
                                <input
                                  type="text"
                                  value={g.elemento}
                                  onChange={(e) =>
                                    updateField(
                                      'garantias',
                                      contract.garantias.map((row) =>
                                        row.id === g.id
                                          ? { ...row, elemento: e.target.value }
                                          : row
                                      )
                                    )
                                  }
                                  className={inputClass}
                                />
                              </td>
                              <td className="p-1.5">
                                <input
                                  type="text"
                                  value={g.periodo}
                                  onChange={(e) =>
                                    updateField(
                                      'garantias',
                                      contract.garantias.map((row) =>
                                        row.id === g.id
                                          ? { ...row, periodo: e.target.value }
                                          : row
                                      )
                                    )
                                  }
                                  className={inputClass}
                                />
                              </td>
                              <td className="p-1.5 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateField(
                                      'garantias',
                                      contract.garantias.filter(
                                        (row) => row.id !== g.id
                                      )
                                    )
                                  }
                                  title="Quitar fila"
                                  className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:hover:bg-red-950/40"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* SECCIÓN 7: CIERRE, FIRMAS Y LOGOS DE PIE */}
              {activeSectionTab === 'firmas' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className={labelClass}>Lugar de Firma</label>
                      <input
                        type="text"
                        value={contract.lugarFirma}
                        onChange={(e) =>
                          updateField('lugarFirma', e.target.value)
                        }
                        placeholder="Ej: Santa Ana, San José, Costa Rica"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Día</label>
                      <input
                        type="text"
                        value={contract.diaFirma}
                        onChange={(e) =>
                          updateField('diaFirma', e.target.value)
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Mes</label>
                      <input
                        type="text"
                        value={contract.mesFirma}
                        onChange={(e) =>
                          updateField('mesFirma', e.target.value)
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Año</label>
                      <input
                        type="text"
                        value={contract.anioFirma}
                        onChange={(e) =>
                          updateField('anioFirma', e.target.value)
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                  </div>

                  <div className="border-t border-[#ECEAE3] pt-3 dark:border-zinc-800">
                    <p className="mb-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Logos institucionales adicionales en pie de página
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {PRESET_FOOTER_LOGOS.map((preset) => {
                        const selected = (contract.additionalLogos ?? []).some(
                          (l) =>
                            l.presetId === preset.id || l.id === preset.id
                        );
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleToggleFooterPreset(preset)}
                            className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                              selected
                                ? 'border-[#8C5A32] bg-[#FAF6F1] text-[#8C5A32] dark:border-[#C68B59] dark:bg-zinc-800 dark:text-[#D59B69]'
                                : 'border-[#DCDAD3] bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                            }`}
                          >
                            {preset.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {layoutMode === 'split' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Divisor ajustable entre Editor y Vista Previa del contrato"
            onPointerDown={(e) => {
              e.preventDefault();
              setIsDraggingSplit(true);
            }}
            onMouseDown={(e) => {
              e.preventDefault();
              setIsDraggingSplit(true);
            }}
            onDoubleClick={() => setSplitPct(48)}
            className="no-print group hidden xl:flex xl:w-5 xl:shrink-0 xl:sticky xl:top-[calc(var(--olmo-workspace-top,155px)+12px)] xl:h-[calc(100vh-var(--olmo-workspace-top,155px)-36px)] cursor-col-resize select-none items-center justify-center"
          >
            <div
              className={`h-full w-0.5 rounded-full transition-colors ${
                isDraggingSplit
                  ? 'bg-[#8C5A32] dark:bg-amber-400'
                  : 'bg-[#E5E4DF] group-hover:bg-[#8C5A32]/70 dark:bg-zinc-800'
              }`}
            />
            <div className="absolute flex h-10 w-3.5 items-center justify-center rounded-full border border-[#DCDAD3] bg-white text-zinc-400 shadow-xs group-hover:border-[#8C5A32] group-hover:text-[#8C5A32] dark:border-zinc-700 dark:bg-zinc-900">
              <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
          </div>
        )}

        {layoutMode !== 'editor' && (
          <section
            aria-label="Vista previa del contrato"
            className="w-full min-w-0 xl:flex-1"
          >
            <ContractPreview
              contract={contract}
              mainLogo={mainLogo}
              footerLogos={defaultFooterLogos}
              onFocusClause={(sec) => {
                setActiveSectionTab(sec);
                if (layoutMode === 'preview') setLayoutMode('split');
              }}
            />
          </section>
        )}
      </div>

      {/* Modal: Importar desde Proforma existente */}
      {showImportModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-proforma-contract-title"
          className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/75"
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-[#DCDAD3] bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-[#E5E4DF] px-5 py-3.5 dark:border-zinc-800">
              <div>
                <h2
                  id="import-proforma-contract-title"
                  className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100"
                >
                  Importar datos desde Proforma
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Carga cliente, ubicación, muebles y monto total sin alterar la
                  proforma original.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                aria-label="Cerrar"
                className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-[#ECEAE3] px-5 py-3 dark:border-zinc-800">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={importSearch}
                  onChange={(e) => setImportSearch(e.target.value)}
                  placeholder="Buscar por consecutivo, cliente o proyecto..."
                  className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] py-1.5 pl-8 pr-3 text-xs text-zinc-900 focus:border-[#8C5A32] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {importableProformas.length === 0 ? (
                <p className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  No se encontraron proformas guardadas o coincidentes con la
                  búsqueda.
                </p>
              ) : (
                importableProformas.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleImportProforma(item.data)}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#E3E1DA] bg-white px-3.5 py-2.5 text-left transition-colors hover:border-[#8C5A32] hover:bg-[#FAF6F1] cursor-pointer dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-[#C68B59] dark:hover:bg-zinc-800"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        <span className="font-mono tabular-nums text-[#8C5A32] dark:text-[#D59B69]">
                          {item.label}
                        </span>
                        {item.isCurrentActive && (
                          <span className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                            · Activa en Editor
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-700 dark:text-zinc-300">
                        {item.cliente} · {item.proyecto}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-xs font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                        {formatMoney(item.total, item.moneda)}
                      </div>
                      <div className="text-[10.5px] text-zinc-500 tabular-nums">
                        {item.itemsCount} ítem(s)
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Mis Contratos (hoja CONTRATOS en Google Sheets) */}
      {showHistoryModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="contracts-history-title"
          className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/75"
        >
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-[#DCDAD3] bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E4DF] px-5 py-3.5 dark:border-zinc-800">
              <div>
                <h2
                  id="contracts-history-title"
                  className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100"
                >
                  Mis Contratos
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {hasContractsScriptUrl
                    ? 'Conectado a la hoja independiente CONTRATOS en Google Sheets.'
                    : 'Sin URL de Contratos configurada. Configura la conexión para leer y guardar en CONTRATOS.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {hasContractsScriptUrl && (
                  <button
                    type="button"
                    onClick={() => void refreshRemoteContracts()}
                    className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Actualizar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowConnectionModal(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Conexión</span>
                </button>
                <button
                  type="button"
                  onClick={handleCloseAndNewContract}
                  className="inline-flex items-center gap-1 rounded-md bg-[#8C5A32] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#774c2a] cursor-pointer"
                >
                  <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cerrar / Nuevo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowHistoryModal(false)}
                  aria-label="Cerrar"
                  className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer dark:hover:bg-zinc-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {remoteSyncError && (
              <div className="border-b border-red-200 bg-red-50/80 px-5 py-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                {remoteSyncError}
              </div>
            )}

            <div className="border-b border-[#ECEAE3] px-5 py-3 dark:border-zinc-800">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Buscar contrato por consecutivo, cliente o proyecto..."
                  className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] py-1.5 pl-8 pr-3 text-xs text-zinc-900 focus:border-[#8C5A32] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {filteredSavedContracts.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    No hay contratos registrados todavía. Usa “Guardar contrato”
                    para enviarlo a la hoja CONTRATOS.
                  </p>
                </div>
              ) : (
                filteredSavedContracts.map((rec) => {
                  const isCurrent =
                    rec.codigoContrato.trim().toLowerCase() ===
                    contract.codigoContrato.trim().toLowerCase();
                  return (
                    <div
                      key={`${rec.codigoContrato}-${rec.id}`}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 ${
                        isCurrent
                          ? 'border-[#8C5A32] bg-[#FAF6F1] dark:border-[#C68B59] dark:bg-zinc-800'
                          : 'border-[#E3E1DA] bg-white dark:border-zinc-800 dark:bg-zinc-950'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                          <span className="font-mono tabular-nums text-[#8C5A32] dark:text-[#D59B69]">
                            {rec.codigoContrato}
                          </span>
                          <span className="text-zinc-300 dark:text-zinc-700">
                            ·
                          </span>
                          <span className="truncate">{rec.clienteNombre}</span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                          <span className="font-mono font-semibold tabular-nums">
                            USD {formatUsdAmount(rec.montoTotalUsd)}
                          </span>
                          {rec.estado && (
                            <>
                              {' '}
                              ·{' '}
                              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                                {rec.estado}
                              </span>
                            </>
                          )}
                          {rec.proyectoNombre && <> · {rec.proyectoNombre}</>}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLoadSavedContract(rec)}
                          className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-700"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          <span>Abrir</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateSavedContract(rec)}
                          title="Duplicar contrato con nuevo consecutivo"
                          className="rounded border border-[#DCDAD3] bg-white p-1.5 text-zinc-600 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteRecord(rec)}
                          title="Eliminar contrato de CONTRATOS"
                          className="rounded border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100 cursor-pointer dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Configuración independiente de URL de Google Apps Script para Contratos */}
      {showConnectionModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="contracts-connection-title"
          className="no-print fixed inset-0 z-[200] flex items-center justify-center bg-zinc-900/55 p-4 backdrop-blur-[1px] dark:bg-black/75"
        >
          <div className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-xl border border-[#DCDAD3] bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-[#E5E4DF] px-5 py-3.5 dark:border-zinc-800">
              <div>
                <h2
                  id="contracts-connection-title"
                  className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100"
                >
                  Conexión Independiente de Contratos (Google Apps Script)
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Endpoint exclusivo para la hoja CONTRATOS. No modifica la URL
                  de Proformas ni su Datos_JSON.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConnectionModal(false)}
                aria-label="Cerrar"
                className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 cursor-pointer dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <div>
                <label
                  htmlFor="contracts-apps-script-url"
                  className="mb-1.5 block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  URL fija del Web App de Contratos (/exec)
                </label>
                <input
                  id="contracts-apps-script-url"
                  type="url"
                  readOnly
                  value={CONTRATOS_WEBAPP_URL}
                  className="w-full rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 font-mono text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                {contractsSyncConfig.lastSyncedAt && (
                  <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Última sincronización:{' '}
                    <span className="font-medium text-zinc-700 dark:text-zinc-200">
                      {new Date(
                        contractsSyncConfig.lastSyncedAt
                      ).toLocaleString('es-CR')}
                    </span>
                  </p>
                )}
              </div>

              <details className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950">
                <summary className="cursor-pointer font-semibold text-zinc-800 dark:text-zinc-200">
                  Ver estructura compatible de Google Apps Script (hoja CONTRATOS)
                </summary>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-400">
                  El módulo envía POST con{' '}
                  <code className="font-mono">
                    {`{ action: "saveContrato", consecutivo, contrato }`}
                  </code>{' '}
                  y{' '}
                  <code className="font-mono">
                    {`{ action: "deleteContrato", consecutivo }`}
                  </code>
                  , y consulta GET esperando{' '}
                  <code className="font-mono">{`{ items: [...] }`}</code>.
                </p>
                <pre className="mt-2 max-h-48 overflow-auto rounded border border-[#E5E4DF] bg-white p-2.5 font-mono text-[10px] leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                  {CONTRACTS_APPS_SCRIPT_TEMPLATE}
                </pre>
              </details>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5E4DF] px-5 py-3.5 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setShowConnectionModal(false)}
                className="rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConnectionModal(false);
                  setShowHistoryModal(true);
                  void refreshRemoteContracts();
                }}
                className="rounded-md bg-[#8C5A32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#774c2a] cursor-pointer"
              >
                Cargar Mis Contratos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación de eliminación en CONTRATOS */}
      {pendingDeleteRecord && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-contract-dialog-title"
          className="no-print fixed inset-0 z-[220] flex items-center justify-center bg-zinc-900/60 p-4 backdrop-blur-[1px] dark:bg-black/75"
        >
          <div className="w-full max-w-md rounded-xl border border-[#DCDAD3] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <h2
              id="delete-contract-dialog-title"
              className="font-display text-sm font-bold text-zinc-900 dark:text-zinc-100"
            >
              ¿Eliminar contrato {pendingDeleteRecord.codigoContrato}?
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
              Se eliminará el contrato de{' '}
              <strong className="text-zinc-900 dark:text-zinc-100">
                {pendingDeleteRecord.clienteNombre}
              </strong>{' '}
              de la hoja <strong className="text-zinc-900 dark:text-zinc-100">CONTRATOS</strong>.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteRecord(null)}
                className="rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteSavedContract(pendingDeleteRecord)}
                className="inline-flex items-center gap-1 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sí, eliminar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <BlockingLoadingOverlay
        isVisible={Boolean(blockingLoadingMessage)}
        message={blockingLoadingMessage}
      />
    </div>
  );
}
