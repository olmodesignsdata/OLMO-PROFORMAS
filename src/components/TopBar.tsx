import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Lock,
  Menu,
  Plus,
  Redo2,
  Undo2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { AppNotification, AppSection } from '../types/proforma';
import { UiThemePreset } from '../utils/storage';

export interface SecondaryNavItem {
  id: string;
  label: string;
  count?: number;
  isActive: boolean;
  isLocked?: boolean;
  title?: string;
  onClick: () => void;
}

export interface NavReturnOrigin {
  label: string;
  onReturn: () => void;
}

interface TopBarProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  secondaryNavItems?: SecondaryNavItem[];
  secondaryNavAriaLabel?: string;
  returnOrigin?: NavReturnOrigin | null;
  toast?: { text: string; isError?: boolean } | null;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  isProformaConfirmed: boolean;
  notificationsEnabled: boolean;
  onToggleNotificationsEnabled: (enabled: boolean) => void;
  notifications: AppNotification[];
  onMarkNotificationRead: (id: string) => void;
  onDismissNotification: (id: string) => void;
  onActivateNotification?: (notif: AppNotification) => void;
  onAddReminder: (title: string, message: string) => void;
  isAuthenticated?: boolean;
  uiTheme?: UiThemePreset;
  onOpenCaudalSidebar?: () => void;
  caudalPageTitle?: string;
}

export function TopBar({
  onSelectSection,
  secondaryNavItems = [],
  secondaryNavAriaLabel = 'Navegación de módulo',
  returnOrigin = null,
  toast = null,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  isProformaConfirmed,
  notificationsEnabled,
  onToggleNotificationsEnabled,
  notifications,
  onMarkNotificationRead,
  onDismissNotification,
  onActivateNotification,
  onAddReminder,
  isAuthenticated = true,
  uiTheme = 'caudal',
  onOpenCaudalSidebar,
  caudalPageTitle,
}: TopBarProps) {
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [showReminderForm, setShowReminderForm] = useState(false);
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderMessage, setReminderMessage] = useState('');
  const notifPanelRef = useRef<HTMLDivElement | null>(null);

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
      if (e.key === 'Escape') setShowNotifPanel(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showNotifPanel]);

  useEffect(() => {
    if (!isAuthenticated) {
      setShowNotifPanel(false);
    }
  }, [isAuthenticated]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleSubmitReminder = (e: FormEvent) => {
    e.preventDefault();
    const title = reminderTitle.trim();
    const msg = reminderMessage.trim();
    if (!title && !msg) return;
    onAddReminder(
      title || 'Recordatorio pendiente',
      msg || title || 'Revisar tarea pendiente.'
    );
    setReminderTitle('');
    setReminderMessage('');
    setShowReminderForm(false);
  };

  return (
    <>
      <header
        id="app-topbar-header"
        className="no-print sticky top-0 z-30 border-b border-zinc-200 bg-white transition-colors duration-150 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div
          className={`mx-auto flex h-14 items-center justify-between gap-4 px-4 sm:px-6 ${
            uiTheme === 'caudal' ? 'max-w-none' : 'max-w-[1440px]'
          }`}
        >
          {/* Izquierda: botón menú móvil + título de página (sin logo OLMO ni Archivo) */}
          <div className="flex min-w-0 items-center gap-2.5">
            {isAuthenticated && onOpenCaudalSidebar && (
              <button
                type="button"
                onClick={onOpenCaudalSidebar}
                aria-label="Abrir menú lateral"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 lg:hidden cursor-pointer"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <p className="truncate font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {caudalPageTitle || 'Inicio'}
            </p>
          </div>

          {/* Derecha: retorno opcional + Deshacer/Rehacer (solo flechas sin borde) + Campana */}
          {isAuthenticated && (
            <div className="flex items-center gap-1.5 shrink-0">
              {returnOrigin && (
                <button
                  type="button"
                  onClick={returnOrigin.onReturn}
                  title={`Regresar a ${returnOrigin.label}`}
                  className="mr-2 inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#3F4D36] hover:bg-zinc-100 dark:text-[#9AB089] dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Volver a {returnOrigin.label}</span>
                </button>
              )}

              {/* Deshacer / Rehacer: solo flechas sin borde ni texto */}
              <button
                type="button"
                onClick={onUndo}
                disabled={!isAuthenticated || !isProformaConfirmed || !canUndo}
                aria-label="Deshacer"
                title={
                  !isProformaConfirmed
                    ? 'Selecciona o crea una proforma primero'
                    : canUndo
                      ? `Deshacer (${undoCount} paso${undoCount === 1 ? '' : 's'}) · Ctrl+Z`
                      : 'Deshacer (sin cambios)'
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <Undo2 className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onRedo}
                disabled={!isAuthenticated || !isProformaConfirmed || !canRedo}
                aria-label="Rehacer"
                title={
                  !isProformaConfirmed
                    ? 'Selecciona o crea una proforma primero'
                    : canRedo
                      ? `Rehacer (${redoCount} paso${redoCount === 1 ? '' : 's'}) · Ctrl+Y`
                      : 'Rehacer (sin cambios)'
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
              >
                <Redo2 className="h-4 w-4" aria-hidden="true" />
              </button>

              {/* Campana de notificaciones (incluye avisos de datos clave incompletos) */}
              <div ref={notifPanelRef} className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifPanel((prev) => !prev)}
                  aria-expanded={showNotifPanel}
                  aria-label={
                    notificationsEnabled
                      ? `Notificaciones (${unreadCount} sin leer)`
                      : 'Notificaciones desactivadas'
                  }
                  title={
                    notificationsEnabled
                      ? `Notificaciones (${notifications.length})`
                      : 'Notificaciones desactivadas'
                  }
                  className={`relative inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer ${
                    notificationsEnabled
                      ? unreadCount > 0
                        ? 'text-[#3F4D36] hover:bg-zinc-100 dark:text-[#9AB089] dark:hover:bg-zinc-800'
                        : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800'
                      : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-800'
                  }`}
                >
                  {notificationsEnabled ? (
                    <Bell className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <BellOff className="h-4 w-4" aria-hidden="true" />
                  )}
                  {notificationsEnabled && unreadCount > 0 && (
                    <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-[#3F4D36] px-1 text-[10px] font-semibold text-white tabular-nums dark:bg-[#9AB089] dark:text-zinc-950">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {showNotifPanel && (
                  <div className="absolute right-0 top-full z-[90] mt-2 w-96 max-w-[calc(100vw-2rem)] rounded-lg border border-zinc-200 bg-white p-3.5 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
                    <div className="flex items-center justify-between gap-2 border-b border-zinc-200 pb-2.5 dark:border-zinc-800">
                      <h2 className="font-display text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Notificaciones
                      </h2>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={notificationsEnabled}
                        onClick={() =>
                          onToggleNotificationsEnabled(!notificationsEnabled)
                        }
                        className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                          notificationsEnabled
                            ? 'bg-[#F2F4EF] text-[#3F4D36] dark:bg-[#232B1E] dark:text-[#9AB089]'
                            : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                        }`}
                      >
                        {notificationsEnabled ? 'Activas' : 'Desactivadas'}
                      </button>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {notifications.length} aviso(s) · {unreadCount} sin leer
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowReminderForm((prev) => !prev)}
                        className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" aria-hidden="true" />
                        <span>Recordatorio</span>
                      </button>
                    </div>

                    {showReminderForm && (
                      <form
                        onSubmit={handleSubmitReminder}
                        className="mt-2.5 space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-800/60"
                      >
                        <input
                          type="text"
                          value={reminderTitle}
                          onChange={(e) => setReminderTitle(e.target.value)}
                          placeholder="Título del recordatorio"
                          className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#3F4D36] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                        <input
                          type="text"
                          value={reminderMessage}
                          onChange={(e) => setReminderMessage(e.target.value)}
                          placeholder="Detalle opcional"
                          className="w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#3F4D36] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setShowReminderForm(false)}
                            className="rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            className="rounded bg-[#3F4D36] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#313c2a] dark:bg-[#9AB089] dark:text-zinc-950 cursor-pointer"
                          >
                            Guardar
                          </button>
                        </div>
                      </form>
                    )}

                    {!notificationsEnabled ? (
                      <p className="mt-3 rounded-md bg-zinc-50 px-3 py-4 text-center text-xs text-zinc-500 dark:bg-zinc-800/50 dark:text-zinc-400">
                        Notificaciones desactivadas.
                      </p>
                    ) : notifications.length === 0 ? (
                      <p className="mt-3 rounded-md bg-zinc-50 px-3 py-4 text-center text-xs text-zinc-500 dark:bg-zinc-800/50 dark:text-zinc-400">
                        Sin avisos pendientes.
                      </p>
                    ) : (
                      <div className="mt-2.5 max-h-80 space-y-2 overflow-y-auto pr-0.5">
                        {notifications.map((notif) => (
                          <div
                            key={notif.id}
                            className={`rounded-md border p-2.5 text-xs ${
                              notif.read
                                ? 'border-zinc-200 bg-zinc-50/70 opacity-75 dark:border-zinc-800 dark:bg-zinc-800/40'
                                : notif.kind === 'error'
                                  ? 'border-red-200 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/40'
                                  : 'border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-800/80'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              {(notif.targetRecordKey || notif.targetProjectId) &&
                              onActivateNotification ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onActivateNotification(notif);
                                    setShowNotifPanel(false);
                                  }}
                                  className="min-w-0 flex-1 text-left hover:opacity-85 cursor-pointer"
                                >
                                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                                    {notif.title}
                                  </p>
                                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-600 dark:text-zinc-300">
                                    {notif.message}
                                  </p>
                                </button>
                              ) : (
                                <div className="min-w-0 flex-1">
                                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                                    {notif.title}
                                  </p>
                                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-600 dark:text-zinc-300">
                                    {notif.message}
                                  </p>
                                </div>
                              )}
                              <div className="flex items-center gap-1 shrink-0">
                                {!notif.read && (
                                  <button
                                    type="button"
                                    onClick={() => onMarkNotificationRead(notif.id)}
                                    title="Marcar como leída"
                                    aria-label="Marcar como leída"
                                    className="rounded p-1 text-[#3F4D36] hover:bg-zinc-100 dark:text-[#9AB089] dark:hover:bg-zinc-700 cursor-pointer"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onDismissNotification(notif.id)}
                                  title="Descartar aviso"
                                  aria-label="Descartar aviso"
                                  className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:text-zinc-500 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                            {notif.actionSection && notif.actionLabel && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (onActivateNotification) {
                                    onActivateNotification(notif);
                                  } else {
                                    onSelectSection(notif.actionSection!);
                                  }
                                  setShowNotifPanel(false);
                                }}
                                className="mt-1.5 text-[11px] font-medium text-[#3F4D36] hover:underline dark:text-[#9AB089] cursor-pointer"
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
            </div>
          )}
        </div>

        {/* Sub-barra contextual */}
        {isAuthenticated && secondaryNavItems.length > 0 && (
          <div className="caudal-topbar-subbar border-t border-zinc-200 bg-zinc-50 transition-colors duration-150 dark:border-zinc-800 dark:bg-zinc-950/75">
            <nav
              aria-label={secondaryNavAriaLabel}
              className={`mx-auto flex flex-nowrap items-center gap-1 overflow-x-auto overflow-y-hidden px-4 py-1.5 sm:px-6 ${
                uiTheme === 'caudal' ? 'max-w-none' : 'max-w-[1440px]'
              }`}
            >
              {secondaryNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  aria-current={item.isActive ? 'page' : undefined}
                  aria-disabled={item.isLocked ? true : undefined}
                  title={item.title ?? item.label}
                  className={`relative inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs leading-tight whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    item.isActive
                      ? 'caudal-subnav-active bg-[#F2F4EF] font-semibold text-[#2F3B27] dark:bg-[#232B1E] dark:text-[#C9D8BC]'
                      : item.isLocked
                        ? 'font-medium text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:text-zinc-500 dark:hover:bg-zinc-800/50'
                        : 'font-medium text-zinc-600 hover:bg-white hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100'
                  }`}
                >
                  {item.isLocked && (
                    <Lock className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                  )}
                  <span>{item.label}</span>
                  {typeof item.count === 'number' && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium tabular-nums leading-none ${
                        item.isActive
                          ? 'bg-white/80 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
                          : 'bg-zinc-200/70 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                  {item.isActive && (
                    <span
                      aria-hidden="true"
                      className="caudal-subnav-indicator pointer-events-none absolute inset-x-1.5 bottom-0 h-[2px] rounded-full bg-[#3F4D36] dark:bg-[#9AB089]"
                    />
                  )}
                </button>
              ))}
            </nav>
          </div>
        )}
      </header>

      {/* Toast discreto (las alertas persistentes viven únicamente en la campana) */}
      {toast && (
        <div className="no-print pointer-events-none fixed bottom-4 right-4 z-[11000]">
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-auto flex max-w-sm items-center gap-2 rounded-md border px-3.5 py-2 text-xs font-medium shadow-md ${
              toast.isError
                ? 'border-red-200 bg-white text-red-700 dark:border-red-900 dark:bg-zinc-900 dark:text-red-300'
                : 'border-zinc-200 bg-white text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100'
            }`}
          >
            <CheckCircle2
              className={`h-3.5 w-3.5 shrink-0 ${
                toast.isError
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#3F4D36] dark:text-[#9AB089]'
              }`}
              aria-hidden="true"
            />
            <span>{toast.text}</span>
          </div>
        </div>
      )}
    </>
  );
}
