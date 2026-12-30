import {
  BarChart3,
  Briefcase,
  Calculator,
  Database,
  FileSignature,
  FileText,
  Layers,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CompanyInfo,
  CostoModulacionSendProformaItem,
  DocumentTranslationOptions,
  LogoAsset,
  ProductLineItem,
  ProformaData,
  ProformaFollowUpData,
  ProjectFocusTarget,
  ProjectRecord,
  SavedProformaRecord,
  ThemeMode,
  ToolsNavigationTarget,
} from '../types/proforma';
import { DriveCatalogTipo, DrivePdfCatalogResult } from '../utils/cloudSync';
import { ContractsWorkspace } from './ContractsWorkspace';
import { CostoModulacionWorkspace } from './CostoModulacionWorkspace';
import { DashboardView } from './DashboardView';
import { mergeProformaHistoryRecords } from './HistoryView';
import { OtrosWorkspace } from './OtrosWorkspace';
import {
  ProjectsControlWorkspace,
  ProjectsSubView,
} from './ProjectsControlWorkspace';

export type ActiveToolModule =
  | 'hub'
  | 'contracts'
  | 'projects'
  | 'stats'
  | 'costo_modulacion'
  | 'otros';

export interface ToolsHubViewProps {
  proforma: ProformaData;
  isProformaConfirmed: boolean;
  history: SavedProformaRecord[];
  remoteHistory: SavedProformaRecord[];
  companyDefaults: CompanyInfo;
  mainLogo: LogoAsset;
  defaultFooterLogos: Array<LogoAsset | null>;
  themeMode: ThemeMode;
  translationOptions?: DocumentTranslationOptions;
  hasAppsScriptUrl: boolean;
  isSyncingSheet: boolean;
  savingFollowUpKey: string | null;
  onSyncFromSheet: () => void;
  onGoToIntegration: () => void;
  onUpdateFollowUp: (
    record: SavedProformaRecord,
    nextFollowUp: ProformaFollowUpData
  ) => Promise<void>;
  onUpdateFollowUpBatch?: (
    updates: Array<{
      record: SavedProformaRecord;
      nextFollowUp: ProformaFollowUpData;
    }>,
    toastMessage?: string
  ) => Promise<void>;
  onFetchDrivePdfs?: () => Promise<DrivePdfCatalogResult>;
  onGoToHistory: () => void;
  onGoToDatabase: () => void;
  onGoToDatabaseProjects?: () => void;
  onGoToDatabaseModulacion?: () => void;
  onGoToEditor: () => void;
  projects: ProjectRecord[];
  onProjectsChange: (next: ProjectRecord[]) => void;
  driveCatalog: DrivePdfCatalogResult | null;
  isLoadingDriveCatalog: boolean;
  driveCatalogError: string | null;
  onRefreshDriveCatalog: (forceRefresh?: boolean) => void;
  onLoadDriveSubfolder?: (
    folderId: string,
    tipo: DriveCatalogTipo,
    folderName?: string
  ) => Promise<void>;
  navigationTarget?: ToolsNavigationTarget | null;
  onConsumeNavigationTarget?: () => void;
  homeResetToken?: number;
  onActiveToolChange?: (tool: ActiveToolModule) => void;
  projectsSubViewRequest?: { token: number; view: ProjectsSubView } | null;
  onConsumeProjectsSubViewRequest?: () => void;
  onProjectsSubViewChange?: (view: ProjectsSubView) => void;
  initialStatsViewMode?: 'table' | 'kanban';
  onStatsViewModeChange?: (mode: 'table' | 'kanban') => void;
  onNotify: (text: string, isError?: boolean) => void;
  onNewProforma?: () => void;
  onOpenProformaRecord?: (record: SavedProformaRecord) => void;
  onSendCostoModulacionToProforma?: (
    items: CostoModulacionSendProformaItem[]
  ) => void;
  onSendExtractedItemsToProforma?: (
    items: ProductLineItem[],
    sourceLabel: string
  ) => void;
  driveImagesWebhookUrl?: string;
  driveImagesSecretToken?: string;
}

export function ToolsHubView(props: ToolsHubViewProps) {
  const [activeTool, setActiveTool] = useState<ActiveToolModule>('hub');
  const [pendingProjectFocus, setPendingProjectFocus] =
    useState<ProjectFocusTarget | null>(null);

  useEffect(() => {
    props.onActiveToolChange?.(activeTool);
  }, [activeTool, props.onActiveToolChange]);

  useEffect(() => {
    if (!props.homeResetToken) return;
    setActiveTool('hub');
    setPendingProjectFocus(null);
  }, [props.homeResetToken]);

  useEffect(() => {
    if (!props.navigationTarget) return;
    setActiveTool(props.navigationTarget.tool);
    if (
      props.navigationTarget.tool === 'projects' &&
      props.navigationTarget.projectFocus
    ) {
      setPendingProjectFocus(props.navigationTarget.projectFocus);
    }
    props.onConsumeNavigationTarget?.();
  }, [props.navigationTarget, props.onConsumeNavigationTarget]);

  const allProformas = mergeProformaHistoryRecords(
    props.history,
    props.remoteHistory
  );

  if (activeTool === 'contracts') {
    return (
      <ContractsWorkspace
        onBackToHub={() => setActiveTool('hub')}
        proforma={props.proforma}
        isProformaConfirmed={props.isProformaConfirmed}
        history={props.history}
        remoteHistory={props.remoteHistory}
        companyDefaults={props.companyDefaults}
        mainLogo={props.mainLogo}
        defaultFooterLogos={props.defaultFooterLogos}
        onNotify={props.onNotify}
      />
    );
  }

  if (activeTool === 'projects') {
    return (
      <ProjectsControlWorkspace
        onBackToHub={() => setActiveTool('hub')}
        onGoToDatabaseProjects={props.onGoToDatabaseProjects}
        projects={props.projects}
        onProjectsChange={props.onProjectsChange}
        allProformas={allProformas}
        driveCatalog={props.driveCatalog}
        isLoadingDriveCatalog={props.isLoadingDriveCatalog}
        driveCatalogError={props.driveCatalogError}
        onRefreshDriveCatalog={props.onRefreshDriveCatalog}
        onLoadDriveSubfolder={props.onLoadDriveSubfolder}
        focusTarget={pendingProjectFocus}
        onConsumeFocusTarget={() => setPendingProjectFocus(null)}
        subViewRequest={props.projectsSubViewRequest}
        onConsumeSubViewRequest={props.onConsumeProjectsSubViewRequest}
        onSubViewChange={props.onProjectsSubViewChange}
        onNotify={props.onNotify}
      />
    );
  }

  if (activeTool === 'stats') {
    return (
      <DashboardView
        records={props.history}
        remoteRecords={props.remoteHistory}
        themeMode={props.themeMode}
        mainLogo={props.mainLogo}
        translationOptions={props.translationOptions}
        hasAppsScriptUrl={props.hasAppsScriptUrl}
        isSyncingSheet={props.isSyncingSheet}
        savingFollowUpKey={props.savingFollowUpKey}
        onSyncFromSheet={props.onSyncFromSheet}
        onGoToIntegration={props.onGoToIntegration}
        onUpdateFollowUp={props.onUpdateFollowUp}
        onUpdateFollowUpBatch={props.onUpdateFollowUpBatch}
        onFetchDrivePdfs={props.onFetchDrivePdfs}
        onGoToHistory={props.onGoToHistory}
        hasActiveProforma={props.isProformaConfirmed}
        onGoToEditor={props.onGoToEditor}
        onBackToHub={() => setActiveTool('hub')}
        initialStatsViewMode={props.initialStatsViewMode}
        onStatsViewModeChange={props.onStatsViewModeChange}
      />
    );
  }

  if (activeTool === 'costo_modulacion') {
    return (
      <CostoModulacionWorkspace
        mode="quoter"
        onBackToHub={() => setActiveTool('hub')}
        onGoToCatalogManager={props.onGoToDatabaseModulacion}
        onNotify={props.onNotify}
        onSendToProforma={props.onSendCostoModulacionToProforma}
      />
    );
  }

  if (activeTool === 'otros') {
    return (
      <OtrosWorkspace
        onBackToHub={() => setActiveTool('hub')}
        onNotify={props.onNotify}
        onSendItemsToProforma={props.onSendExtractedItemsToProforma}
        webhookUrl={props.driveImagesWebhookUrl}
        secretToken={props.driveImagesSecretToken}
      />
    );
  }

  const cards = [
    {
      id: 'database',
      title: 'Base de Datos',
      datum: `${props.projects.length} ${props.projects.length === 1 ? 'proyecto' : 'proyectos'}`,
      icon: Database,
      borderClass:
        'border-slate-500/75 hover:border-slate-600 dark:border-slate-400/75 dark:hover:border-slate-300',
      watermarkHover:
        'group-hover:text-slate-600/[0.11] dark:group-hover:text-slate-300/[0.12]',
      onClick: props.onGoToDatabase,
    },
    {
      id: 'history',
      title: 'Proformas',
      datum: `${allProformas.length} ${allProformas.length === 1 ? 'registrada' : 'registradas'}`,
      icon: FileText,
      borderClass:
        'border-[#3F4D36]/80 hover:border-[#3F4D36] dark:border-[#9AB089]/75 dark:hover:border-[#9AB089]',
      watermarkHover:
        'group-hover:text-[#3F4D36]/[0.11] dark:group-hover:text-[#9AB089]/[0.12]',
      onClick: props.onGoToHistory,
    },
    {
      id: 'contracts',
      title: 'Contratos',
      datum: 'Plantillas y emisión',
      icon: FileSignature,
      borderClass:
        'border-amber-700/70 hover:border-amber-700 dark:border-amber-500/75 dark:hover:border-amber-400',
      watermarkHover:
        'group-hover:text-amber-700/[0.11] dark:group-hover:text-amber-400/[0.12]',
      onClick: () => setActiveTool('contracts'),
    },
    {
      id: 'projects',
      title: 'Control de Proyectos',
      datum: `${props.projects.length} ${props.projects.length === 1 ? 'activo' : 'activos'}`,
      icon: Briefcase,
      borderClass:
        'border-indigo-600/70 hover:border-indigo-600 dark:border-indigo-400/75 dark:hover:border-indigo-300',
      watermarkHover:
        'group-hover:text-indigo-600/[0.11] dark:group-hover:text-indigo-300/[0.12]',
      onClick: () => setActiveTool('projects'),
    },
    {
      id: 'stats',
      title: 'Estadísticas',
      datum: `${allProformas.length} ${allProformas.length === 1 ? 'cotización' : 'cotizaciones'}`,
      icon: BarChart3,
      borderClass:
        'border-teal-600/70 hover:border-teal-600 dark:border-teal-400/75 dark:hover:border-teal-300',
      watermarkHover:
        'group-hover:text-teal-600/[0.11] dark:group-hover:text-teal-300/[0.12]',
      onClick: () => setActiveTool('stats'),
    },
    {
      id: 'costo_modulacion',
      title: 'Costo Modulación',
      datum: 'Cotizador modular',
      icon: Calculator,
      borderClass:
        'border-emerald-900/75 hover:border-emerald-900 dark:border-emerald-500/75 dark:hover:border-emerald-400',
      watermarkHover:
        'group-hover:text-emerald-900/[0.11] dark:group-hover:text-emerald-400/[0.12]',
      onClick: () => setActiveTool('costo_modulacion'),
    },
    {
      id: 'otros',
      title: 'Otros',
      datum: 'Extractor de proformas PDF',
      icon: Layers,
      borderClass:
        'border-violet-700/70 hover:border-violet-700 dark:border-violet-400/75 dark:hover:border-violet-300',
      watermarkHover:
        'group-hover:text-violet-700/[0.11] dark:group-hover:text-violet-300/[0.12]',
      onClick: () => setActiveTool('otros'),
    },
  ];

  return (
    <div className="olmo-paper-texture min-h-[calc(100vh-5rem)] w-full rounded-xl p-5 sm:p-8">
      <div className="mx-auto w-full max-w-7xl">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className={`group relative flex min-h-[8.75rem] flex-col items-start justify-center overflow-hidden rounded-xl border-2 bg-white/95 p-6 pr-20 text-left shadow-[0_1px_2px_rgba(24,24,27,0.03)] transition-colors hover:bg-white cursor-pointer dark:bg-zinc-900/95 dark:hover:bg-zinc-900 ${card.borderClass}`}
              >
                <Icon
                  aria-hidden="true"
                  className={`pointer-events-none absolute -bottom-3 -right-3 h-24 w-24 text-zinc-900/[0.045] transition-colors dark:text-white/[0.055] ${card.watermarkHover}`}
                  strokeWidth={1.3}
                />
                <div className="relative z-10 space-y-1.5">
                  <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                    {card.title}
                  </h2>
                  <p className="text-sm tabular-nums text-zinc-500 dark:text-zinc-400">
                    {card.datum}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
