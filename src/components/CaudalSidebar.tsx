import {
  BarChart3,
  Calculator,
  Database,
  FileSignature,
  FileText,
  FolderKanban,
  Home,
  Layers,
  LogOut,
  Plug,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { AppSection } from '../types/proforma';
import { OlmoAppBrand } from './OlmoAppBrand';
import { ActiveToolModule } from './ToolsHubView';

interface CaudalSidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  activeSection: AppSection;
  activeToolModule: ActiveToolModule;
  showIntegrationTab: boolean;
  activeActorName?: string;
  onOpenTeamAdmin?: () => void;
  onLogoutLock?: () => void;
  onNavigateHome: () => void;
  onNavigateDatabase: () => void;
  onNavigateProformas: () => void;
  onNavigateTool: (tool: ActiveToolModule) => void;
  onNavigateIntegration: () => void;
  onNavigateSettings: () => void;
}

export function CaudalSidebar({
  isOpenMobile,
  onCloseMobile,
  activeSection,
  activeToolModule,
  showIntegrationTab,
  activeActorName,
  onOpenTeamAdmin,
  onLogoutLock,
  onNavigateHome,
  onNavigateDatabase,
  onNavigateProformas,
  onNavigateTool,
  onNavigateIntegration,
  onNavigateSettings,
}: CaudalSidebarProps) {
  const isToolsSection =
    activeSection === 'tools' || activeSection === 'dashboard';

  const navItems: Array<{
    id: string;
    label: string;
    active: boolean;
    Icon: typeof Home;
    onClick: () => void;
  }> = [
    {
      id: 'home',
      label: 'Inicio',
      active: isToolsSection && activeToolModule === 'hub',
      Icon: Home,
      onClick: onNavigateHome,
    },
    {
      id: 'database',
      label: 'Base de Datos',
      active: activeSection === 'clients',
      Icon: Database,
      onClick: onNavigateDatabase,
    },
    {
      id: 'proformas',
      label: 'Proformas',
      active:
        activeSection === 'history' ||
        activeSection === 'editor' ||
        activeSection === 'preview',
      Icon: FileText,
      onClick: onNavigateProformas,
    },
    {
      id: 'contracts',
      label: 'Contratos',
      active: isToolsSection && activeToolModule === 'contracts',
      Icon: FileSignature,
      onClick: () => onNavigateTool('contracts'),
    },
    {
      id: 'projects',
      label: 'Control de Proyectos',
      active: isToolsSection && activeToolModule === 'projects',
      Icon: FolderKanban,
      onClick: () => onNavigateTool('projects'),
    },
    {
      id: 'stats',
      label: 'Estadísticas',
      active: isToolsSection && activeToolModule === 'stats',
      Icon: BarChart3,
      onClick: () => onNavigateTool('stats'),
    },
    {
      id: 'costo_modulacion',
      label: 'Costo Modulación',
      active: isToolsSection && activeToolModule === 'costo_modulacion',
      Icon: Calculator,
      onClick: () => onNavigateTool('costo_modulacion'),
    },
    {
      id: 'otros',
      label: 'Otros',
      active: isToolsSection && activeToolModule === 'otros',
      Icon: Layers,
      onClick: () => onNavigateTool('otros'),
    },
  ];

  if (showIntegrationTab) {
    navItems.push({
      id: 'integration',
      label: 'Integración',
      active: activeSection === 'integration',
      Icon: Plug,
      onClick: onNavigateIntegration,
    });
  }

  const handleSelect = (fn: () => void) => {
    fn();
    onCloseMobile();
  };

  return (
    <>
      {isOpenMobile && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className="no-print fixed inset-0 z-[45] bg-slate-950/40 backdrop-blur-[1px] lg:hidden"
        />
      )}

      <aside
        id="caudal-sidebar"
        aria-label="Navegación lateral Caudal"
        className={`no-print fixed inset-y-0 left-0 z-[50] flex w-[252px] flex-col border-r transition-transform duration-200 ease-out lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Header / Brand */}
        <div
          className="flex h-14 shrink-0 items-center justify-between border-b px-4"
          style={{ borderColor: 'var(--caudal-border)' }}
        >
          <button
            type="button"
            onClick={() => handleSelect(onNavigateHome)}
            aria-label="OLMO APP Inicio"
            className="inline-flex items-center rounded-md py-0.5 cursor-pointer"
          >
            <OlmoAppBrand size="sm" />
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Cerrar menú lateral"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200/60 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="space-y-0.5">
            {navItems.map(({ id, label, active, Icon, onClick }) => (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => handleSelect(onClick)}
                  aria-current={active ? 'page' : undefined}
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--caudal-accent-soft)',
                          color: 'var(--caudal-accent-soft-text)',
                        }
                      : undefined
                  }
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'font-semibold'
                      : 'font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-white'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? '' : 'text-slate-500 dark:text-zinc-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>

        {/* Footer: Configuración y Sesión */}
        <div
          className="shrink-0 space-y-2 border-t p-3"
          style={{ borderColor: 'var(--caudal-border)' }}
        >
          <button
            type="button"
            onClick={() => handleSelect(onNavigateSettings)}
            aria-current={activeSection === 'settings' ? 'page' : undefined}
            style={
              activeSection === 'settings'
                ? {
                    backgroundColor: 'var(--caudal-accent-soft)',
                    color: 'var(--caudal-accent-soft-text)',
                  }
                : undefined
            }
            className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs whitespace-nowrap transition-colors duration-150 cursor-pointer ${
              activeSection === 'settings'
                ? 'font-semibold'
                : 'font-medium text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800/80 dark:hover:text-white'
            }`}
          >
            <Settings
              className={`h-4 w-4 shrink-0 ${
                activeSection === 'settings' ? '' : 'text-zinc-500 dark:text-zinc-400'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">Configuración</span>
          </button>

          {/* Sesión activa */}
          <div
            className="flex items-center gap-2 rounded-lg border p-2"
            style={{
              borderColor: 'var(--caudal-border)',
              backgroundColor: 'var(--caudal-surface)',
            }}
          >
            {onOpenTeamAdmin ? (
              <button
                type="button"
                onClick={() => handleSelect(onOpenTeamAdmin)}
                title="Equipo, trazabilidad y administración"
                className="flex min-w-0 flex-1 items-center gap-2 text-left hover:opacity-85 cursor-pointer"
              >
                <span
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md"
                  style={{
                    backgroundColor: 'var(--caudal-accent-soft)',
                    color: 'var(--caudal-accent-soft-text)',
                  }}
                >
                  <Users className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className="block truncate text-xs font-semibold"
                    style={{ color: 'var(--caudal-text)' }}
                  >
                    {activeActorName || 'Sesión activa'}
                  </span>
                  <span
                    className="block truncate text-[11px]"
                    style={{ color: 'var(--caudal-text-muted)' }}
                  >
                    Equipo y cuenta
                  </span>
                </span>
              </button>
            ) : (
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate text-xs font-semibold">
                  {activeActorName || 'Sesión activa'}
                </span>
              </div>
            )}

            {onLogoutLock && (
              <button
                type="button"
                onClick={onLogoutLock}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900/70 dark:text-red-300 dark:hover:bg-red-950/60 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
