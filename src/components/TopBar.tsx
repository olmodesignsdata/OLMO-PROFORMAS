import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  CloudUpload,
  Contrast,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderOpen,
  Info,
  Loader2,
  Lock,
  LogOut,
  Moon,
  Palette,
  Plus,
  Redo2,
  Save,
  SlidersHorizontal,
  Sun,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import {
  AppNotification,
  AppSection,
  AutoRefreshMinutes,
  CustomThemePreset,
  ThemeMode,
} from '../types/proforma';
import { getConnectionButtonClasses } from '../utils/connectionStyles';
import { PdfIcon } from './PdfIcon';

const ELEGANT_PALETTE_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: 'Azul Marino', hex: '#1E3A5F' },
  { name: 'Azul Pizarra', hex: '#355C7D' },
  { name: 'Verde Bosque', hex: '#264D3B' },
  { name: 'Verde Salvia', hex: '#496A58' },
  { name: 'Madera Nogal', hex: '#543829' },
  { name: 'Madera Roble', hex: '#7B563B' },
  { name: 'Terracota OLMO', hex: '#8C5A32' },
  { name: 'Terracota Arcilla', hex: '#A8583B' },
  { name: 'Grafito Medio', hex: '#4A4E57' },
  { name: 'Grafito Oscuro', hex: '#343840' },
  { name: 'Carbón', hex: '#22252A' },
  { name: 'Carbón Profundo', hex: '#141619' },
];

interface TopBarProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  onDownloadPDF: () => void;
  onSendToSheet: () => void;
  onImportDraftFile: (file: File) => void;
  onOpenImportFromSheet: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  autoRefreshMinutes: AutoRefreshMinutes;
  onChangeAutoRefreshMinutes: (minutes: AutoRefreshMinutes) => void;
  showIntegrationTab: boolean;
  onToggleIntegrationTab: () => void;
  isProformaConfirmed: boolean;
  autosaveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  lastLocalSavedAt?: string | null;
  isSendingToSheet?: boolean;
  isSheetWebhookConnected?: boolean;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  customThemes: CustomThemePreset[];
  activeCustomThemeId: string;
  onSelectCustomTheme: (themeId: string) => void;
  onSaveCustomTheme: (preset: CustomThemePreset) => void;
  onCreateCustomTheme: (preset: Omit<CustomThemePreset, 'id' | 'updatedAt'>) => void;
  onDeleteCustomTheme: (themeId: string) => void;
  notificationsEnabled: boolean;
  onToggleNotificationsEnabled: (enabled: boolean) => void;
  notifications: AppNotification[];
  onMarkNotificationRead: (id: string) => void;
  onDismissNotification: (id: string) => void;
  onAddReminder: (title: string, message: string) => void;
  isAuthenticated?: boolean;
  onLogoutLock?: () => void;
}

export function TopBar({
  activeSection,
  onSelectSection,
  onDownloadPDF,
  onSendToSheet,
  onImportDraftFile,
  onOpenImportFromSheet,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  autoRefreshMinutes,
  onChangeAutoRefreshMinutes,
  showIntegrationTab,
  onToggleIntegrationTab,
  isProformaConfirmed,
  autosaveStatus: _autosaveStatus = 'idle',
  lastLocalSavedAt: _lastLocalSavedAt = null,
  isSendingToSheet = false,
  isSheetWebhookConnected = false,
  themeMode,
  onChangeThemeMode,
  customThemes,
  activeCustomThemeId,
  onSelectCustomTheme,
  onSaveCustomTheme,
  onCreateCustomTheme,
  onDeleteCustomTheme,
  notificationsEnabled,
  onToggleNotificationsEnabled,
  notifications,
  onMarkNotificationRead,
  onDismissNotification,
  onAddReminder,
  isAuthenticated = true,
  onLogoutLock,
}: TopBarProps) {
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [showReminderForm, setShowReminderForm] = useState(false);
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderMessage, setReminderMessage] = useState('');
  const [showFileMenu, setShowFileMenu] = useState(false);
  const [showExportSubmenu, setShowExportSubmenu] = useState(false);
  const [showImportSubmenu, setShowImportSubmenu] = useState(false);
  const [showOthersSubmenu, setShowOthersSubmenu] = useState(false);
  const activeCustomPreset =
    customThemes.find((t) => t.id === activeCustomThemeId) ?? customThemes[0];
  const [draftThemeName, setDraftThemeName] = useState(
    activeCustomPreset?.name ?? 'Tema personalizado'
  );
  const [draftPrimaryColor, setDraftPrimaryColor] = useState(
    activeCustomPreset?.primaryColor ?? '#8C5A32'
  );
  const [draftSecondaryColor, setDraftSecondaryColor] = useState(
    activeCustomPreset?.secondaryColor ?? '#FFFFFF'
  );
  const [draftBackgroundColor, setDraftBackgroundColor] = useState(
    activeCustomPreset?.backgroundColor ?? '#F3F2EE'
  );
  const [activeColorSlot, setActiveColorSlot] = useState<
    'primary' | 'secondary' | 'background'
  >('primary');
  const notifPanelRef = useRef<HTMLDivElement | null>(null);
  const fileMenuRef = useRef<HTMLDivElement | null>(null);
  const jsonImportInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!activeCustomPreset) return;
    setDraftThemeName(activeCustomPreset.name);
    setDraftPrimaryColor(activeCustomPreset.primaryColor);
    setDraftSecondaryColor(activeCustomPreset.secondaryColor);
    setDraftBackgroundColor(activeCustomPreset.backgroundColor);
  }, [
    activeCustomPreset?.id,
    activeCustomPreset?.name,
    activeCustomPreset?.primaryColor,
    activeCustomPreset?.secondaryColor,
    activeCustomPreset?.backgroundColor,
  ]);

  useEffect(() => {
    if (!showNotifPanel) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        notifPanelRef.current &&
        !notifPanelRef.current.contains(e.target as Node)
      ) {
        setShowNotifPanel(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowNotifPanel(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showNotifPanel]);

  useEffect(() => {
    if (!showFileMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        fileMenuRef.current &&
        !fileMenuRef.current.contains(e.target as Node)
      ) {
        setShowFileMenu(false);
        setShowExportSubmenu(false);
        setShowImportSubmenu(false);
        setShowOthersSubmenu(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowFileMenu(false);
        setShowExportSubmenu(false);
        setShowImportSubmenu(false);
        setShowOthersSubmenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showFileMenu]);

  useEffect(() => {
    setShowFileMenu(false);
    setShowExportSubmenu(false);
    setShowImportSubmenu(false);
    setShowOthersSubmenu(false);
  }, [activeSection]);

  useEffect(() => {
    if (!isAuthenticated) {
      setShowFileMenu(false);
      setShowNotifPanel(false);
      setShowExportSubmenu(false);
      setShowImportSubmenu(false);
      setShowOthersSubmenu(false);
    }
  }, [isAuthenticated]);

  const navItems: Array<{ id: AppSection; label: string }> = [
    { id: 'history', label: 'PROFORMAS' },
    { id: 'clients', label: 'CLIENTES' },
    ...(isProformaConfirmed
      ? [
          { id: 'editor' as const, label: 'EDITOR' },
          { id: 'preview' as const, label: 'VISTA PREVIA' },
        ]
      : []),
    { id: 'dashboard', label: 'SEGUIMIENTO' },
    ...(showIntegrationTab
      ? [{ id: 'integration' as const, label: 'INTEGRACIÓN' }]
      : []),
  ];

  const unreadNotifications = notifications.filter((n) => !n.read);
  const unreadCount = unreadNotifications.length;
  const featuredNotification =
    unreadNotifications[0] ?? notifications[0] ?? null;

  const handleSubmitReminder = (e: FormEvent) => {
    e.preventDefault();
    const title = reminderTitle.trim();
    const msg = reminderMessage.trim();
    if (!title && !msg) return;
    onAddReminder(
      title || 'Recordatorio pendiente',
      msg || title || 'Revisar tarea pendiente en OLMO Proformas.'
    );
    setReminderTitle('');
    setReminderMessage('');
    setShowReminderForm(false);
  };

  return (
    <header
      id="app-topbar-header"
      className="no-print sticky top-0 z-30 border-b border-[#E3E1DA] bg-white/95 shadow-[0_1px_2px_rgba(24,24,27,0.03)] backdrop-blur-md transition-colors duration-150 dark:border-zinc-800 dark:bg-zinc-900/95 dark:shadow-none"
    >
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-2 sm:px-6">
        {/* Zona 1: Wordmark único en una línea */}
        <button
          type="button"
          disabled={!isAuthenticated}
          onClick={() => {
            if (isAuthenticated) onSelectSection('history');
          }}
          className={`font-display text-base sm:text-[17px] font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C5A32] dark:text-zinc-100 ${
            isAuthenticated ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          OLMO Proformas
        </button>

        {/* Zona 2: Enlaces de navegación limpios en una sola línea (ocultos antes de iniciar sesión) */}
        {isAuthenticated && (
          <nav
            aria-label="Navegación principal"
            className="flex flex-nowrap items-center gap-1 overflow-x-auto overflow-y-hidden sm:gap-1.5"
          >
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs sm:text-[13px] leading-tight whitespace-nowrap shrink-0 transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C5A32] cursor-pointer ${
                    isActive
                      ? 'bg-[#FAF6F1] font-semibold text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                      : 'font-medium text-zinc-500 hover:bg-[#F5F3EE] hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-1 bottom-0 h-[2px] rounded-full bg-[#8C5A32] dark:bg-[#C68B59]"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Zona 3: Campana de notificaciones + Deshacer/Rehacer + Menú Archivo + Bloquear (solo autenticado) */}
        {isAuthenticated && (
        <div className="flex items-center gap-2 shrink-0">
          {/* Campana de notificaciones persistentes */}
          <div ref={notifPanelRef} className="relative">
            <button
              type="button"
              disabled={!isAuthenticated}
              onClick={() => {
                if (!isAuthenticated) return;
                setShowNotifPanel((prev) => !prev);
              }}
              aria-expanded={showNotifPanel}
              aria-label={
                notificationsEnabled
                  ? `Notificaciones activas (${unreadCount} sin leer)`
                  : 'Notificaciones desactivadas'
              }
              title={
                notificationsEnabled
                  ? `Notificaciones activas (${notifications.length} aviso${notifications.length === 1 ? '' : 's'})`
                  : 'Notificaciones desactivadas (clic para configurar)'
              }
              className={`relative inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                notificationsEnabled
                  ? unreadCount > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-700/80 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60'
                    : 'border-[#DCDAD3] bg-[#FAF9F6] text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700'
                  : 'border-[#DCDAD3] bg-zinc-100 text-zinc-400 hover:text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-500 dark:hover:text-zinc-300'
              }`}
            >
              {notificationsEnabled ? (
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {notificationsEnabled && unreadCount > 0 && (
                <span className="font-mono text-[11px] font-bold tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {showNotifPanel && (
              <div className="absolute right-0 top-full z-50 mt-2 w-96 max-w-[calc(100vw-2rem)] rounded-xl border border-[#DCDAD3] bg-white p-3.5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
                <div className="flex items-center justify-between gap-2 border-b border-[#E5E4DF] pb-2.5 dark:border-zinc-800">
                  <div>
                    <h2 className="font-display text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      Centro de Notificaciones
                    </h2>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Alertas de estado y recordatorios persistentes
                    </p>
                  </div>

                  {/* Interruptor Activar / Desactivar */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notificationsEnabled}
                    onClick={() =>
                      onToggleNotificationsEnabled(!notificationsEnabled)
                    }
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                      notificationsEnabled
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                    }`}
                  >
                    <span>{notificationsEnabled ? 'Activas' : 'Desactivadas'}</span>
                  </button>
                </div>

                {/* Crear recordatorio manual */}
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {notifications.length} aviso(s) · {unreadCount} sin leer
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowReminderForm((prev) => !prev)}
                    className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-[#FAF9F6] px-2 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Nuevo recordatorio</span>
                  </button>
                </div>

                {showReminderForm && (
                  <form
                    onSubmit={handleSubmitReminder}
                    className="mt-2.5 space-y-2 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-2.5 dark:border-zinc-800 dark:bg-zinc-800/60"
                  >
                    <input
                      type="text"
                      value={reminderTitle}
                      onChange={(e) => setReminderTitle(e.target.value)}
                      placeholder="Título del recordatorio (ej: Enviar proforma)"
                      className="w-full rounded border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <input
                      type="text"
                      value={reminderMessage}
                      onChange={(e) => setReminderMessage(e.target.value)}
                      placeholder="Detalle opcional..."
                      className="w-full rounded border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowReminderForm(false)}
                        className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="rounded bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
                      >
                        Guardar
                      </button>
                    </div>
                  </form>
                )}

                {!notificationsEnabled ? (
                  <p className="mt-3 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-400">
                    Las notificaciones de la barra superior están desactivadas. Actívalas arriba cuando desees ver alertas persistentes.
                  </p>
                ) : notifications.length === 0 ? (
                  <p className="mt-3 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-4 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-400">
                    Sin notificaciones o tareas pendientes.
                  </p>
                ) : (
                  <div className="mt-2.5 max-h-72 space-y-2 overflow-y-auto pr-0.5">
                    {notifications.map((notif) => (
                      <div
                        key={notif.id}
                        className={`rounded-lg border p-2.5 text-xs ${
                          notif.read
                            ? 'border-[#E5E4DF] bg-[#FAF9F6]/60 opacity-75 dark:border-zinc-800 dark:bg-zinc-800/40'
                            : notif.kind === 'error'
                              ? 'border-red-200 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/40'
                              : notif.kind === 'warning'
                                ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/70 dark:bg-amber-950/40'
                                : 'border-[#E5E4DF] bg-white dark:border-zinc-700 dark:bg-zinc-800/80'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {notif.title}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-snug text-zinc-600 dark:text-zinc-300">
                              {notif.message}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {!notif.read && (
                              <button
                                type="button"
                                onClick={() => onMarkNotificationRead(notif.id)}
                                title="Marcar como leída"
                                aria-label="Marcar como leída"
                                className="rounded p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-400 dark:hover:bg-emerald-950 cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDismissNotification(notif.id)}
                              title="Descartar aviso"
                              aria-label="Descartar aviso"
                              className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        {notif.actionSection && notif.actionLabel && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectSection(notif.actionSection!);
                              setShowNotifPanel(false);
                            }}
                            className="mt-1.5 text-[11px] font-semibold text-[#8C5A32] hover:underline dark:text-[#D59B69] cursor-pointer"
                          >
                            {notif.actionLabel} →
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Deshacer / Rehacer inmediatamente a la izquierda de Archivo */}
          <div
            role="group"
            aria-label="Historial de cambios"
            className="inline-flex items-center rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] shadow-2xs dark:border-zinc-700 dark:bg-zinc-800"
          >
            <button
              type="button"
              onClick={onUndo}
              disabled={!isAuthenticated || !isProformaConfirmed || !canUndo}
              title={
                !isAuthenticated
                  ? 'Inicia sesión primero'
                  : !isProformaConfirmed
                  ? 'Selecciona o crea una proforma primero'
                  : canUndo
                    ? `Deshacer (${undoCount} paso${undoCount === 1 ? '' : 's'}) · Ctrl+Z`
                    : 'No hay cambios anteriores para deshacer'
              }
              className="inline-flex items-center gap-1 rounded-l-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer dark:text-zinc-200 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Deshacer</span>
            </button>
            <span
              className="h-4 w-px bg-[#DCDAD3] dark:bg-zinc-700"
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={onRedo}
              disabled={!isAuthenticated || !isProformaConfirmed || !canRedo}
              title={
                !isAuthenticated
                  ? 'Inicia sesión primero'
                  : !isProformaConfirmed
                  ? 'Selecciona o crea una proforma primero'
                  : canRedo
                    ? `Rehacer (${redoCount} paso${redoCount === 1 ? '' : 's'}) · Ctrl+Y / Ctrl+Shift+Z`
                    : 'No hay cambios posteriores para rehacer'
              }
              className="inline-flex items-center gap-1 rounded-r-lg px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer dark:text-zinc-200 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Rehacer</span>
            </button>
          </div>

          <div ref={fileMenuRef} className="relative">
            <input
              ref={jsonImportInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) {
                  onImportDraftFile(file);
                }
              }}
              className="hidden"
              aria-label="Importar archivo JSON de proforma"
            />
            <button
              type="button"
              disabled={!isAuthenticated}
              onClick={() => {
                if (!isAuthenticated) return;
                setShowFileMenu((prev) => {
                  const next = !prev;
                  if (!next) {
                    setShowExportSubmenu(false);
                    setShowImportSubmenu(false);
                    setShowOthersSubmenu(false);
                  }
                  return next;
                });
              }}
              aria-expanded={showFileMenu}
              aria-haspopup="menu"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-zinc-900 shadow-xs transition-colors duration-150 hover:bg-zinc-100 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C5A32] focus-visible:ring-offset-2 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              <FolderOpen
                className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                aria-hidden="true"
              />
              <span>Archivo</span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-zinc-500 transition-transform ${
                  showFileMenu ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {showFileMenu && (
              <div
                role="menu"
                aria-label="Menú Archivo"
                className="absolute right-0 top-full z-50 mt-2 w-80 max-h-[82vh] overflow-y-auto rounded-xl border border-[#DCDAD3] bg-white p-1.5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
              >
                {activeSection === 'dashboard' ? (
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={showIntegrationTab}
                    onClick={onToggleIntegrationTab}
                    className="flex w-full items-center justify-between gap-3 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-left text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <span>Habilitar pestaña de Integración</span>
                    <span
                      className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        showIntegrationTab
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-zinc-300 dark:bg-zinc-600'
                      }`}
                    >
                      <span
                        className={`h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                          showIntegrationTab ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>
                ) : (
                  <>
                    <div
                      className="relative"
                      onMouseEnter={() => {
                        setShowExportSubmenu(true);
                        setShowImportSubmenu(false);
                        setShowOthersSubmenu(false);
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        aria-haspopup="menu"
                        aria-expanded={showExportSubmenu}
                        onClick={() => {
                          setShowExportSubmenu((prev) => !prev);
                          setShowImportSubmenu(false);
                          setShowOthersSubmenu(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                          showExportSubmenu
                            ? 'bg-[#FAF6F1] text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                            : 'text-zinc-800 hover:bg-[#FAF9F6] dark:text-zinc-200 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Upload
                            className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                            aria-hidden="true"
                          />
                          <span>Exportar</span>
                        </span>
                        <ChevronRight
                          className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
                            showExportSubmenu ? 'rotate-90 sm:rotate-0' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {showExportSubmenu && (
                        <div
                          role="menu"
                          aria-label="Opciones de Exportar"
                          className="mt-1 space-y-1.5 pl-2 sm:absolute sm:right-full sm:top-0 sm:mt-0 sm:mr-1.5 sm:w-64 sm:rounded-xl sm:border sm:border-[#DCDAD3] sm:bg-white sm:p-2 sm:pl-2 sm:shadow-xl sm:dark:border-zinc-700 sm:dark:bg-zinc-900"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            disabled={!isProformaConfirmed}
                            title={
                              isProformaConfirmed
                                ? 'Guardar o descargar proforma en PDF'
                                : 'Selecciona, crea o importa una proforma antes de exportar'
                            }
                            onClick={() => {
                              if (!isProformaConfirmed) return;
                              setShowFileMenu(false);
                              setShowExportSubmenu(false);
                              onDownloadPDF();
                            }}
                            className="flex w-full items-center gap-2 rounded-md border border-black bg-black px-3 py-2 text-left text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:border-zinc-700"
                          >
                            <PdfIcon className="h-4 w-4 shrink-0 text-white" />
                            <span>Guardar / Descargar PDF</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            disabled
                            aria-disabled="true"
                            title="Exportar CSV (no disponible por ahora)"
                            className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-zinc-100 px-3 py-2 text-left text-xs font-medium text-zinc-400 opacity-75 cursor-not-allowed dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-500"
                          >
                            <span className="inline-flex items-center gap-2">
                              <Lock
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Exportar CSV</span>
                            </span>
                            <span className="text-[10px] font-semibold">
                              No disponible
                            </span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            disabled
                            aria-disabled="true"
                            title="Exportar Excel (no disponible por ahora)"
                            className="flex w-full items-center justify-between gap-2 rounded-md border border-[#E5E4DF] bg-zinc-100 px-3 py-2 text-left text-xs font-medium text-zinc-400 opacity-75 cursor-not-allowed dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-500"
                          >
                            <span className="inline-flex items-center gap-2">
                              <Lock
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>Exportar Excel</span>
                            </span>
                            <span className="text-[10px] font-semibold">
                              No disponible
                            </span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            disabled={!isProformaConfirmed || isSendingToSheet}
                            onClick={() => {
                              if (!isProformaConfirmed) return;
                              setShowFileMenu(false);
                              setShowExportSubmenu(false);
                              onSendToSheet();
                            }}
                            title={
                              !isProformaConfirmed
                                ? 'Selecciona, crea o importa una proforma antes de enviar al Google Sheet'
                                : isSheetWebhookConnected
                                  ? 'Conectado: enviar los datos de la proforma al Google Sheet configurado'
                                  : 'Sin URL o último envío con error: revisa Integración antes de enviar'
                            }
                            className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer ${getConnectionButtonClasses(isSheetWebhookConnected, 'outline')}`}
                          >
                            {isSendingToSheet ? (
                              <Loader2
                                className="h-3.5 w-3.5 shrink-0 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <CloudUpload
                                className="h-3.5 w-3.5 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                            <span>
                              {isSendingToSheet
                                ? 'Enviando al Sheet...'
                                : 'Enviar al Google Sheet'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div
                      className="relative mt-1 border-t border-[#E5E4DF] pt-1 dark:border-zinc-800"
                      onMouseEnter={() => {
                        setShowImportSubmenu(true);
                        setShowExportSubmenu(false);
                        setShowOthersSubmenu(false);
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        aria-haspopup="menu"
                        aria-expanded={showImportSubmenu}
                        onClick={() => {
                          setShowImportSubmenu((prev) => !prev);
                          setShowExportSubmenu(false);
                          setShowOthersSubmenu(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                          showImportSubmenu
                            ? 'bg-[#FAF6F1] text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                            : 'text-zinc-800 hover:bg-[#FAF9F6] dark:text-zinc-200 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Download
                            className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                            aria-hidden="true"
                          />
                          <span>Importar</span>
                        </span>
                        <ChevronRight
                          className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
                            showImportSubmenu ? 'rotate-90 sm:rotate-0' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {showImportSubmenu && (
                        <div
                          role="menu"
                          aria-label="Opciones de Importar"
                          className="mt-1 space-y-1.5 pl-2 sm:absolute sm:right-full sm:top-0 sm:mt-0 sm:mr-1.5 sm:w-64 sm:rounded-xl sm:border sm:border-[#DCDAD3] sm:bg-white sm:p-2 sm:pl-2 sm:shadow-xl sm:dark:border-zinc-700 sm:dark:bg-zinc-900"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setShowFileMenu(false);
                              setShowImportSubmenu(false);
                              jsonImportInputRef.current?.click();
                            }}
                            title="Importar un archivo (.json) y asignarle el siguiente consecutivo disponible"
                            className="flex w-full items-center gap-2 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-left text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                          >
                            <FileJson
                              className="h-3.5 w-3.5 shrink-0 text-[#8C5A32] dark:text-[#C68B59]"
                              aria-hidden="true"
                            />
                            <span>Importar .JSON</span>
                          </button>

                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setShowFileMenu(false);
                              setShowImportSubmenu(false);
                              onOpenImportFromSheet();
                            }}
                            title="Leer y previsualizar proformas registradas en el Sheet PROFORMAS antes de importarlas al editor"
                            className="flex w-full items-center gap-2 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-left text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                          >
                            <FileSpreadsheet
                              className="h-3.5 w-3.5 shrink-0 text-[#8C5A32] dark:text-[#C68B59]"
                              aria-hidden="true"
                            />
                            <span>Importar desde Sheet (PROFORMAS)</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div
                      className="relative mt-1 border-t border-[#E5E4DF] pt-1 dark:border-zinc-800"
                      onMouseEnter={() => {
                        setShowOthersSubmenu(true);
                        setShowExportSubmenu(false);
                        setShowImportSubmenu(false);
                      }}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        aria-haspopup="menu"
                        aria-expanded={showOthersSubmenu}
                        onClick={() => {
                          setShowOthersSubmenu((prev) => !prev);
                          setShowExportSubmenu(false);
                          setShowImportSubmenu(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors cursor-pointer ${
                          showOthersSubmenu
                            ? 'bg-[#FAF6F1] text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                            : 'text-zinc-800 hover:bg-[#FAF9F6] dark:text-zinc-200 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <SlidersHorizontal
                            className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                            aria-hidden="true"
                          />
                          <span>Otros</span>
                        </span>
                        <ChevronRight
                          className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
                            showOthersSubmenu ? 'rotate-90 sm:rotate-0' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {showOthersSubmenu && (
                        <div
                          role="menu"
                          aria-label="Opciones de Otros"
                          className="mt-1 space-y-1.5 pl-2 sm:absolute sm:right-full sm:top-0 sm:mt-0 sm:mr-1.5 sm:w-72 sm:rounded-xl sm:border sm:border-[#DCDAD3] sm:bg-white sm:p-2 sm:pl-2 sm:shadow-xl sm:dark:border-zinc-700 sm:dark:bg-zinc-900"
                        >
                          <button
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={showIntegrationTab}
                            onClick={onToggleIntegrationTab}
                            className="flex w-full items-center justify-between gap-3 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-left text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                          >
                            <span>Habilitar pestaña de Integración</span>
                            <span
                              className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                                showIntegrationTab
                                  ? 'bg-emerald-600 dark:bg-emerald-500'
                                  : 'bg-zinc-300 dark:bg-zinc-600'
                              }`}
                            >
                              <span
                                className={`h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                                  showIntegrationTab ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* Alternancia de Tema (Claro / Oscuro / Escala de grises / Personalizable) dentro de Archivo */}
                <div className="mt-1.5 border-t border-[#E5E4DF] px-2 pt-2 pb-1 dark:border-zinc-800">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                    <span className="inline-flex items-center gap-1.5">
                      {themeMode === 'dark' ? (
                        <Moon
                          className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                          aria-hidden="true"
                        />
                      ) : themeMode === 'grayscale' ? (
                        <Contrast
                          className="h-3.5 w-3.5 text-zinc-700 dark:text-zinc-300"
                          aria-hidden="true"
                        />
                      ) : themeMode === 'custom' ? (
                        <Palette
                          className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Sun
                          className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                          aria-hidden="true"
                        />
                      )}
                      <span>Apariencia</span>
                    </span>
                    <span className="text-[10px] font-normal text-zinc-500 dark:text-zinc-400">
                      Tema visual
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="Seleccionar tema de la interfaz"
                    className="mt-1.5 grid grid-cols-2 gap-1 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-0.5 dark:border-zinc-700 dark:bg-zinc-800"
                  >
                    <button
                      type="button"
                      onClick={() => onChangeThemeMode('light')}
                      aria-pressed={themeMode === 'light'}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                        themeMode === 'light'
                          ? 'bg-white text-zinc-900 shadow-xs'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      <Sun
                        className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                        aria-hidden="true"
                      />
                      <span>Modo Claro</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeThemeMode('dark')}
                      aria-pressed={themeMode === 'dark'}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                        themeMode === 'dark'
                          ? 'bg-zinc-950 text-zinc-100 shadow-xs'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      <Moon
                        className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                        aria-hidden="true"
                      />
                      <span>Modo Oscuro</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeThemeMode('grayscale')}
                      aria-pressed={themeMode === 'grayscale'}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                        themeMode === 'grayscale'
                          ? 'bg-zinc-800 text-white shadow-xs'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Escala grises</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeThemeMode('custom')}
                      aria-pressed={themeMode === 'custom'}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer ${
                        themeMode === 'custom'
                          ? 'bg-[#8C5A32] text-white shadow-xs'
                          : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                      }`}
                    >
                      <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Personalizable</span>
                    </button>
                  </div>

                  {themeMode === 'custom' && (
                    <div className="mt-2 space-y-2 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-2.5 dark:border-zinc-700 dark:bg-zinc-800/70">
                      <div className="flex items-center justify-between text-[10.5px] font-semibold text-zinc-700 dark:text-zinc-200">
                        <span>Temas locales guardados</span>
                        <span className="font-mono text-[10px] text-zinc-500 tabular-nums dark:text-zinc-400">
                          {customThemes.length}/3
                        </span>
                      </div>

                      <div className="space-y-1">
                        {customThemes.map((preset) => {
                          const isSelected = preset.id === activeCustomPreset?.id;
                          return (
                            <div
                              key={preset.id}
                              className={`flex items-center justify-between gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                                isSelected
                                  ? 'border-[#8C5A32] bg-white font-semibold text-zinc-900 dark:border-[#C68B59] dark:bg-zinc-900 dark:text-zinc-100'
                                  : 'border-[#DCDAD3] bg-white/70 text-zinc-700 hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/50 dark:text-zinc-300'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => onSelectCustomTheme(preset.id)}
                                className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                              >
                                <span className="inline-flex shrink-0 items-center -space-x-1">
                                  <span
                                    className="h-3 w-3 rounded-full border border-black/15"
                                    style={{ backgroundColor: preset.primaryColor }}
                                  />
                                  <span
                                    className="h-3 w-3 rounded-full border border-black/15"
                                    style={{ backgroundColor: preset.secondaryColor }}
                                  />
                                  <span
                                    className="h-3 w-3 rounded-full border border-black/15"
                                    style={{ backgroundColor: preset.backgroundColor }}
                                  />
                                </span>
                                <span className="truncate">{preset.name}</span>
                              </button>
                              {customThemes.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteCustomTheme(preset.id)}
                                  title="Eliminar tema guardado"
                                  aria-label={`Eliminar tema ${preset.name}`}
                                  className="rounded p-0.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:hover:bg-red-950/60"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="space-y-1.5 border-t border-[#E5E4DF] pt-2 dark:border-zinc-700">
                        <input
                          type="text"
                          value={draftThemeName}
                          maxLength={28}
                          onChange={(e) => setDraftThemeName(e.target.value)}
                          placeholder="Nombre del tema"
                          aria-label="Nombre del tema personalizado"
                          className="w-full rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                        />

                        <div className="space-y-1.5 rounded-md border border-[#DCDAD3] bg-white p-1.5 dark:border-zinc-700 dark:bg-zinc-900">
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="font-semibold text-zinc-600 dark:text-zinc-300">
                              Paleta rápida:
                            </span>
                            <div className="inline-flex items-center gap-0.5 rounded bg-[#FAF9F6] p-0.5 dark:bg-zinc-800">
                              {(
                                [
                                  { id: 'primary', label: 'Primario' },
                                  { id: 'secondary', label: 'Tarjetas' },
                                  { id: 'background', label: 'Fondo' },
                                ] as const
                              ).map((slot) => (
                                <button
                                  key={slot.id}
                                  type="button"
                                  onClick={() => setActiveColorSlot(slot.id)}
                                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors cursor-pointer ${
                                    activeColorSlot === slot.id
                                      ? 'bg-zinc-900 text-white dark:bg-[#C68B59] dark:text-zinc-950'
                                      : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                                  }`}
                                >
                                  {slot.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div
                            role="group"
                            aria-label="Paleta de 12 colores predefinidos"
                            className="grid grid-cols-6 gap-1.5"
                          >
                            {ELEGANT_PALETTE_SWATCHES.map((swatch) => {
                              const currentSlotColor =
                                activeColorSlot === 'primary'
                                  ? draftPrimaryColor
                                  : activeColorSlot === 'secondary'
                                    ? draftSecondaryColor
                                    : draftBackgroundColor;
                              const isSelected =
                                currentSlotColor.toUpperCase() ===
                                swatch.hex.toUpperCase();
                              return (
                                <button
                                  key={swatch.hex}
                                  type="button"
                                  title={`${swatch.name} (${swatch.hex})`}
                                  aria-label={`Seleccionar ${swatch.name}`}
                                  aria-pressed={isSelected}
                                  onClick={() => {
                                    const nextPrimary =
                                      activeColorSlot === 'primary'
                                        ? swatch.hex
                                        : draftPrimaryColor;
                                    const nextSecondary =
                                      activeColorSlot === 'secondary'
                                        ? swatch.hex
                                        : draftSecondaryColor;
                                    const nextBg =
                                      activeColorSlot === 'background'
                                        ? swatch.hex
                                        : draftBackgroundColor;
                                    if (activeColorSlot === 'primary') {
                                      setDraftPrimaryColor(swatch.hex);
                                    } else if (activeColorSlot === 'secondary') {
                                      setDraftSecondaryColor(swatch.hex);
                                    } else {
                                      setDraftBackgroundColor(swatch.hex);
                                    }
                                    if (activeCustomPreset) {
                                      onSaveCustomTheme({
                                        ...activeCustomPreset,
                                        name:
                                          draftThemeName.trim() ||
                                          activeCustomPreset.name,
                                        primaryColor: nextPrimary,
                                        secondaryColor: nextSecondary,
                                        backgroundColor: nextBg,
                                      });
                                    }
                                  }}
                                  style={{ backgroundColor: swatch.hex }}
                                  className={`relative flex h-6 w-full items-center justify-center rounded border transition-transform hover:scale-105 cursor-pointer ${
                                    isSelected
                                      ? 'border-zinc-900 ring-2 ring-[#8C5A32] ring-offset-1 dark:border-white dark:ring-[#C68B59]'
                                      : 'border-black/20 dark:border-white/15'
                                  }`}
                                >
                                  {isSelected && (
                                    <Check
                                      className="h-3 w-3 text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)]"
                                      aria-hidden="true"
                                    />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 text-[10px] text-zinc-600 dark:text-zinc-300">
                          <label
                            onClick={() => setActiveColorSlot('primary')}
                            className={`flex flex-col items-center gap-1 rounded border bg-white p-1 cursor-pointer dark:bg-zinc-900 ${
                              activeColorSlot === 'primary'
                                ? 'border-[#8C5A32] dark:border-[#C68B59]'
                                : 'border-[#DCDAD3] dark:border-zinc-700'
                            }`}
                          >
                            <span className="font-semibold">Primario</span>
                            <input
                              type="color"
                              value={draftPrimaryColor}
                              onFocus={() => setActiveColorSlot('primary')}
                              onChange={(e) => {
                                const nextColor = e.target.value;
                                setDraftPrimaryColor(nextColor);
                                if (activeCustomPreset) {
                                  onSaveCustomTheme({
                                    ...activeCustomPreset,
                                    name: draftThemeName.trim() || activeCustomPreset.name,
                                    primaryColor: nextColor,
                                    secondaryColor: draftSecondaryColor,
                                    backgroundColor: draftBackgroundColor,
                                  });
                                }
                              }}
                              className="h-5 w-full cursor-pointer rounded border-0 bg-transparent p-0"
                            />
                          </label>
                          <label
                            onClick={() => setActiveColorSlot('secondary')}
                            className={`flex flex-col items-center gap-1 rounded border bg-white p-1 cursor-pointer dark:bg-zinc-900 ${
                              activeColorSlot === 'secondary'
                                ? 'border-[#8C5A32] dark:border-[#C68B59]'
                                : 'border-[#DCDAD3] dark:border-zinc-700'
                            }`}
                          >
                            <span className="font-semibold">Tarjetas</span>
                            <input
                              type="color"
                              value={draftSecondaryColor}
                              onFocus={() => setActiveColorSlot('secondary')}
                              onChange={(e) => {
                                const nextColor = e.target.value;
                                setDraftSecondaryColor(nextColor);
                                if (activeCustomPreset) {
                                  onSaveCustomTheme({
                                    ...activeCustomPreset,
                                    name: draftThemeName.trim() || activeCustomPreset.name,
                                    primaryColor: draftPrimaryColor,
                                    secondaryColor: nextColor,
                                    backgroundColor: draftBackgroundColor,
                                  });
                                }
                              }}
                              className="h-5 w-full cursor-pointer rounded border-0 bg-transparent p-0"
                            />
                          </label>
                          <label
                            onClick={() => setActiveColorSlot('background')}
                            className={`flex flex-col items-center gap-1 rounded border bg-white p-1 cursor-pointer dark:bg-zinc-900 ${
                              activeColorSlot === 'background'
                                ? 'border-[#8C5A32] dark:border-[#C68B59]'
                                : 'border-[#DCDAD3] dark:border-zinc-700'
                            }`}
                          >
                            <span className="font-semibold">Fondo</span>
                            <input
                              type="color"
                              value={draftBackgroundColor}
                              onFocus={() => setActiveColorSlot('background')}
                              onChange={(e) => {
                                const nextColor = e.target.value;
                                setDraftBackgroundColor(nextColor);
                                if (activeCustomPreset) {
                                  onSaveCustomTheme({
                                    ...activeCustomPreset,
                                    name: draftThemeName.trim() || activeCustomPreset.name,
                                    primaryColor: draftPrimaryColor,
                                    secondaryColor: draftSecondaryColor,
                                    backgroundColor: nextColor,
                                  });
                                }
                              }}
                              className="h-5 w-full cursor-pointer rounded border-0 bg-transparent p-0"
                            />
                          </label>
                        </div>

                        <div className="flex items-center gap-1.5 pt-0.5">
                          {activeCustomPreset && (
                            <button
                              type="button"
                              onClick={() =>
                                onSaveCustomTheme({
                                  ...activeCustomPreset,
                                  name:
                                    draftThemeName.trim() ||
                                    activeCustomPreset.name,
                                  primaryColor: draftPrimaryColor,
                                  secondaryColor: draftSecondaryColor,
                                  backgroundColor: draftBackgroundColor,
                                })
                              }
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[10.5px] font-semibold text-zinc-800 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-700"
                            >
                              <Save className="h-3 w-3" />
                              <span>Actualizar</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={customThemes.length >= 3}
                            onClick={() =>
                              onCreateCustomTheme({
                                name:
                                  draftThemeName.trim() ||
                                  `Tema ${customThemes.length + 1}`,
                                primaryColor: draftPrimaryColor,
                                secondaryColor: draftSecondaryColor,
                                backgroundColor: draftBackgroundColor,
                              })
                            }
                            title={
                              customThemes.length >= 3
                                ? 'Máximo 3 temas locales guardados'
                                : 'Guardar como un nuevo tema local'
                            }
                            className="inline-flex flex-1 items-center justify-center gap-1 rounded bg-zinc-900 px-2 py-1 text-[10.5px] font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer dark:bg-zinc-100 dark:text-zinc-900"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Nuevo ({customThemes.length}/3)</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Selector compartido de frecuencia de auto-refresco (visible en todas las pestañas con Archivo) */}
                <div className="mt-1.5 border-t border-[#E5E4DF] px-2 pt-2 pb-1.5 dark:border-zinc-800">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock
                        className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#C68B59]"
                        aria-hidden="true"
                      />
                      <span>Auto-refresco</span>
                    </span>
                    <span className="text-[10px] font-normal text-zinc-500 dark:text-zinc-400">
                      Proformas y Clientes
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="Frecuencia de auto-refresco de Proformas y Clientes"
                    className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-0.5 dark:border-zinc-700 dark:bg-zinc-800"
                  >
                    {([5, 10, 30] as AutoRefreshMinutes[]).map((mins) => {
                      const isSelected = autoRefreshMinutes === mins;
                      return (
                        <button
                          key={mins}
                          type="button"
                          onClick={() => onChangeAutoRefreshMinutes(mins)}
                          aria-pressed={isSelected}
                          className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-zinc-900 text-white shadow-2xs dark:bg-[#C68B59] dark:text-zinc-950'
                              : 'text-zinc-600 hover:bg-white hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-zinc-100'
                          }`}
                        >
                          {mins} min
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {onLogoutLock && (
            <button
              type="button"
              onClick={onLogoutLock}
              title="Cerrar sesión / Bloquear aplicación"
              aria-label="Cerrar sesión / Bloquear aplicación"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50/80 text-red-700 transition-colors hover:bg-red-100 shrink-0 cursor-pointer dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-900/60"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>
        )}
      </div>

      {/* Barra superior persistente de notificaciones activas */}
      {isAuthenticated && notificationsEnabled && featuredNotification && (
        <div
          role="region"
          aria-label="Notificación persistente"
          className={`border-t px-4 py-1.5 text-xs sm:px-6 ${
            featuredNotification.kind === 'error'
              ? 'border-red-200 bg-red-50/90 text-red-900 dark:border-red-900/70 dark:bg-red-950/60 dark:text-red-200'
              : featuredNotification.kind === 'warning'
                ? 'border-amber-200 bg-amber-50/90 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/60 dark:text-amber-200'
                : 'border-[#E5E4DF] bg-[#FAF6F1] text-zinc-800 dark:border-zinc-800 dark:bg-zinc-800/80 dark:text-zinc-200'
          }`}
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              {featuredNotification.kind === 'info' ||
              featuredNotification.kind === 'reminder' ? (
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                <strong className="font-semibold">
                  {featuredNotification.title}:
                </strong>{' '}
                {featuredNotification.message}
              </span>
              {featuredNotification.actionSection &&
                featuredNotification.actionLabel && (
                  <button
                    type="button"
                    onClick={() =>
                      onSelectSection(featuredNotification.actionSection!)
                    }
                    className="shrink-0 font-semibold underline hover:opacity-80 cursor-pointer"
                  >
                    {featuredNotification.actionLabel}
                  </button>
                )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {notifications.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowNotifPanel(true)}
                  className="rounded px-2 py-0.5 text-[11px] font-semibold underline hover:opacity-80 cursor-pointer tabular-nums"
                >
                  Ver todos ({notifications.length})
                </button>
              )}
              {!featuredNotification.read && (
                <button
                  type="button"
                  onClick={() =>
                    onMarkNotificationRead(featuredNotification.id)
                  }
                  className="inline-flex items-center gap-1 rounded border border-current/25 bg-white/60 px-2 py-0.5 text-[11px] font-medium hover:bg-white dark:bg-zinc-900/50 dark:hover:bg-zinc-900 cursor-pointer"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>Leída</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismissNotification(featuredNotification.id)}
                title="Descartar aviso"
                aria-label="Descartar notificación actual"
                className="inline-flex items-center gap-1 rounded border border-current/25 bg-white/60 px-2 py-0.5 text-[11px] font-medium hover:bg-white dark:bg-zinc-900/50 dark:hover:bg-zinc-900 cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                <span>Descartar</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
