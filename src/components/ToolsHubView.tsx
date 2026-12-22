import {
  ArrowRight,
  BarChart3,
  Database,
  FileSignature,
  FileText,
  FolderKanban,
  Home,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CompanyInfo,
  DocumentTranslationOptions,
  LogoAsset,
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
import { DashboardView } from './DashboardView';
import { mergeProformaHistoryRecords } from './HistoryView';
import {
  ProjectsControlWorkspace,
  ProjectsSubView,
} from './ProjectsControlWorkspace';

export type ActiveToolModule = 'hub' | 'contracts' | 'projects' | 'stats';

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
  onNotify: (text: string, isError?: boolean) => void;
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
      />
    );
  }

  const cards = [
    {
      id: 'database',
      title: 'Base de Datos',
      subtitle: 'Catálogos maestros',
      description: 'Clientes, Proyectos, Términos y Especificaciones.',
      meta: `${props.projects.length} proyecto${props.projects.length === 1 ? '' : 's'}`,
      onClick: props.onGoToDatabase,
      cardClass:
        'bg-[#E8F1FC] border-[#CFE0F7] hover:border-blue-400 dark:bg-blue-950/35 dark:border-blue-900/60 dark:hover:border-blue-500/70',
      iconColor: 'text-blue-700 dark:text-blue-300',
      accentText: 'text-blue-800 dark:text-blue-300',
      Icon: Database,
    },
    {
      id: 'proformas',
      title: 'Proformas',
      subtitle: 'Cotizaciones',
      description: 'Historial, creación, edición y exportación a PDF.',
      meta: `${allProformas.length} proforma${allProformas.length === 1 ? '' : 's'}`,
      onClick: props.onGoToHistory,
      cardClass:
        'bg-[#E7F6F0] border-[#C7E8DA] hover:border-emerald-400 dark:bg-emerald-950/35 dark:border-emerald-900/60 dark:hover:border-emerald-500/70',
      iconColor: 'text-emerald-700 dark:text-emerald-300',
      accentText: 'text-emerald-800 dark:text-emerald-300',
      Icon: FileText,
    },
    {
      id: 'contracts',
      title: 'Contratos',
      subtitle: 'Formalización legal',
      description: 'Contratos vinculados e importación desde proformas.',
      meta: 'Hoja CONTRATOS',
      onClick: () => setActiveTool('contracts'),
      cardClass:
        'bg-[#EFEBF9] border-[#DCD2F2] hover:border-violet-400 dark:bg-violet-950/35 dark:border-violet-900/60 dark:hover:border-violet-500/70',
      iconColor: 'text-violet-700 dark:text-violet-300',
      accentText: 'text-violet-800 dark:text-violet-300',
      Icon: FileSignature,
    },
    {
      id: 'projects',
      title: 'Control de Proyectos',
      subtitle: 'Ejecución anual',
      description: 'Cronograma, seguimiento operativo, PDFs y alertas.',
      meta: `${props.projects.filter((p) => (p.seguimiento.estadoVenta ?? 'Sin asignar') === 'Venta ganada').length} en cronograma`,
      onClick: () => setActiveTool('projects'),
      cardClass:
        'bg-[#FDEEE4] border-[#F5D6C1] hover:border-orange-400 dark:bg-orange-950/35 dark:border-orange-900/60 dark:hover:border-orange-500/70',
      iconColor: 'text-orange-700 dark:text-orange-300',
      accentText: 'text-orange-800 dark:text-orange-300',
      Icon: FolderKanban,
    },
    {
      id: 'stats',
      title: 'Estadísticas y Control de Proformas',
      subtitle: 'Análisis comercial',
      description: 'Indicadores, embudo Kanban y versiones definitivas.',
      meta: 'Tablero y métricas',
      onClick: () => setActiveTool('stats'),
      cardClass:
        'bg-[#F9ECF2] border-[#EED1DE] hover:border-rose-400 dark:bg-rose-950/35 dark:border-rose-900/60 dark:hover:border-rose-500/70',
      iconColor: 'text-rose-700 dark:text-rose-300',
      accentText: 'text-rose-800 dark:text-rose-300',
      Icon: BarChart3,
    },
  ];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[#E3E1DA] bg-white p-6 shadow-2xs sm:p-8 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-2 border-b border-[#ECEAE3] pb-5 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            <Home className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#D59B69]" aria-hidden="true" />
            <span>Inicio</span>
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            OLMO APP
          </h1>
          <p className="max-w-2xl text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
            Selecciona un módulo para continuar. Puedes volver aquí en cualquier momento desde el icono de Casa en la barra superior.
          </p>
        </div>

        <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {cards.map(
            ({
              id,
              title,
              subtitle,
              description,
              meta,
              onClick,
              cardClass,
              iconColor,
              accentText,
              Icon,
            }) => (
              <button
                key={id}
                type="button"
                onClick={onClick}
                className={`group relative flex min-h-[220px] flex-col justify-between overflow-hidden rounded-2xl border p-5 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:aspect-square cursor-pointer ${cardClass}`}
              >
                {/* Centered large semi-transparent background icon */}
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <Icon
                    aria-hidden="true"
                    strokeWidth={1.25}
                    className={`h-32 w-32 opacity-[0.14] transition-transform duration-300 group-hover:scale-110 group-hover:opacity-[0.20] dark:opacity-[0.16] dark:group-hover:opacity-[0.22] ${iconColor}`}
                  />
                </div>

                <div className="relative z-10 flex items-start justify-between gap-2">
                  <p className={`text-[10.5px] font-bold uppercase tracking-wider ${accentText}`}>
                    {subtitle}
                  </p>
                  <ArrowRight
                    aria-hidden="true"
                    className={`h-4 w-4 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 ${accentText}`}
                  />
                </div>

                <div className="relative z-10 space-y-1.5">
                  <h2 className="font-display text-lg font-bold leading-snug tracking-tight text-zinc-900 dark:text-zinc-100">
                    {title}
                  </h2>
                  <p className="text-[11.5px] leading-snug text-zinc-700/85 dark:text-zinc-300/85">
                    {description}
                  </p>
                </div>

                <div className="relative z-10 flex items-center justify-between border-t border-black/[0.06] pt-2.5 text-[11px] font-semibold dark:border-white/10">
                  <span className="text-zinc-600 dark:text-zinc-400 tabular-nums">
                    {meta}
                  </span>
                  <span className={accentText}>Abrir →</span>
                </div>
              </button>
            )
          )}
        </div>
      </section>
    </div>
  );
}
