import {
  CloudUpload,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  LayoutGrid,
  Loader2,
  Lock,
  LogOut,
  Users,
} from 'lucide-react';
import { ChangeEvent, useRef } from 'react';
import { AutoRefreshMinutes, ThemeMode } from '../types/proforma';
import {
  UI_FONT_SCALE_OPTIONS,
  UiFontScale,
  UiThemePreset,
} from '../utils/storage';
import { PdfIcon } from './PdfIcon';

interface SettingsViewProps {
  isProformaConfirmed: boolean;
  isSendingToSheet: boolean;
  isSheetWebhookConnected: boolean;
  showIntegrationTab: boolean;
  onToggleIntegrationTab: () => void;
  onDownloadPDF: () => void;
  onSendToSheet: () => void;
  onImportDraftFile: (file: File) => void;
  onOpenImportFromSheet: () => void;
  onOpenKitchenVisualizer?: () => void;
  kitchenVisualizerHref?: string;
  uiTheme: UiThemePreset;
  onChangeUiTheme: (preset: UiThemePreset) => void;
  themeMode: ThemeMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  fontScale: UiFontScale;
  onChangeFontScale: (scale: UiFontScale) => void;
  autoRefreshMinutes: AutoRefreshMinutes;
  onChangeAutoRefreshMinutes: (minutes: AutoRefreshMinutes) => void;
  activeActorName?: string;
  onOpenTeamAdmin?: () => void;
  onLogoutLock?: () => void;
}

export function SettingsView({
  isProformaConfirmed,
  isSendingToSheet,
  isSheetWebhookConnected,
  showIntegrationTab,
  onToggleIntegrationTab,
  onDownloadPDF,
  onSendToSheet,
  onImportDraftFile,
  onOpenImportFromSheet,
  onOpenKitchenVisualizer,
  kitchenVisualizerHref,
  uiTheme,
  onChangeUiTheme,
  themeMode,
  onChangeThemeMode,
  fontScale,
  onChangeFontScale,
  autoRefreshMinutes,
  onChangeAutoRefreshMinutes,
  activeActorName,
  onOpenTeamAdmin,
  onLogoutLock,
}: SettingsViewProps) {
  const jsonImportInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="mx-auto max-w-4xl space-y-6 py-2">
      <div className="border-b border-zinc-200 pb-3 dark:border-zinc-800">
        <h1 className="font-display text-xl font-semibold text-zinc-900 dark:text-zinc-100">
          Configuración
        </h1>
      </div>

      {/* Tamaño de letra y apariencia */}
      <section className="space-y-5 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Pantalla y lectura
        </h2>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Tamaño de letra
            </p>
            <div
              role="group"
              aria-label="Seleccionar tamaño de letra"
              className="grid grid-cols-5 gap-1 rounded-md border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-700 dark:bg-zinc-800"
            >
              {UI_FONT_SCALE_OPTIONS.map((opt) => {
                const selected = fontScale === opt.scale;
                return (
                  <button
                    key={opt.percent}
                    type="button"
                    onClick={() => onChangeFontScale(opt.scale)}
                    aria-pressed={selected}
                    className={`rounded px-1.5 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#3F4D36] text-white dark:bg-[#9AB089] dark:text-zinc-950'
                        : 'text-zinc-600 hover:bg-white hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Apariencia
            </p>
            <div
              role="group"
              aria-label="Seleccionar apariencia"
              className="grid grid-cols-3 gap-1 rounded-md border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-700 dark:bg-zinc-800"
            >
              {(
                [
                  { id: 'light', label: 'Claro' },
                  { id: 'dark', label: 'Oscuro' },
                  { id: 'grayscale', label: 'Grises' },
                ] as Array<{ id: ThemeMode; label: string }>
              ).map((opt) => {
                const selected = themeMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeThemeMode(opt.id)}
                    aria-pressed={selected}
                    className={`rounded px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#3F4D36] text-white dark:bg-[#9AB089] dark:text-zinc-950'
                        : 'text-zinc-600 hover:bg-white hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Estilo de interfaz
            </p>
            <div
              role="group"
              aria-label="Seleccionar estilo de interfaz"
              className="grid grid-cols-2 gap-1 rounded-md border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-700 dark:bg-zinc-800"
            >
              {(
                [
                  { id: 'original', label: 'Clásico / Original' },
                  { id: 'caudal', label: 'Caudal' },
                ] as Array<{ id: UiThemePreset; label: string }>
              ).map((opt) => {
                const selected = uiTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeUiTheme(opt.id)}
                    aria-pressed={selected}
                    className={`rounded px-2 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#3F4D36] text-white dark:bg-[#9AB089] dark:text-zinc-950'
                        : 'text-zinc-600 hover:bg-white hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Auto-refresco (Proformas y Clientes)
            </p>
            <div
              role="group"
              aria-label="Frecuencia de auto-refresco"
              className="grid grid-cols-3 gap-1 rounded-md border border-zinc-200 bg-zinc-50 p-1 dark:border-zinc-700 dark:bg-zinc-800"
            >
              {([5, 10, 30] as AutoRefreshMinutes[]).map((mins) => {
                const selected = autoRefreshMinutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => onChangeAutoRefreshMinutes(mins)}
                    aria-pressed={selected}
                    className={`rounded px-2 py-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#3F4D36] text-white dark:bg-[#9AB089] dark:text-zinc-950'
                        : 'text-zinc-600 hover:bg-white hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-700'
                    }`}
                  >
                    {mins} min
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Archivo: Exportar e Importar */}
      <section className="space-y-4 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Exportar e importar
        </h2>

        <input
          ref={jsonImportInputRef}
          type="file"
          accept=".json,application/json"
          onChange={(e: ChangeEvent<HTMLInputElement>) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onImportDraftFile(file);
          }}
          className="hidden"
          aria-label="Importar archivo JSON de proforma"
        />

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Exportar proforma activa
            </p>
            <div className="space-y-2">
              <button
                type="button"
                disabled={!isProformaConfirmed}
                onClick={onDownloadPDF}
                className="flex w-full items-center gap-2 rounded-md bg-[#3F4D36] px-3 py-2 text-left text-xs font-medium text-white transition-colors hover:bg-[#313c2a] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:bg-[#9AB089] dark:text-zinc-950"
              >
                <PdfIcon className="h-4 w-4 shrink-0 text-current" />
                <span>Guardar / Descargar PDF</span>
              </button>

              <button
                type="button"
                disabled={!isProformaConfirmed || isSendingToSheet}
                onClick={onSendToSheet}
                className={`flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer ${
                  isSheetWebhookConnected
                    ? 'border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800'
                    : 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
                }`}
              >
                {isSendingToSheet ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                ) : (
                  <CloudUpload className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {isSendingToSheet ? 'Enviando al Sheet...' : 'Enviar al Google Sheet'}
                </span>
              </button>

              <button
                type="button"
                disabled
                aria-disabled="true"
                className="flex w-full items-center justify-between gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-left text-xs text-zinc-400 cursor-not-allowed dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-500"
              >
                <span className="inline-flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Exportar CSV</span>
                </span>
                <span>No disponible</span>
              </button>

              <button
                type="button"
                disabled
                aria-disabled="true"
                className="flex w-full items-center justify-between gap-2 rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-left text-xs text-zinc-400 cursor-not-allowed dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-500"
              >
                <span className="inline-flex items-center gap-2">
                  <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Exportar Excel</span>
                </span>
                <span>No disponible</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              Importar proforma
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => jsonImportInputRef.current?.click()}
                className="flex w-full items-center gap-2 rounded-md border border-zinc-300 bg-white px-3 py-2 text-left text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                <FileJson className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
                <span>Importar .JSON</span>
              </button>

              <button
                type="button"
                onClick={onOpenImportFromSheet}
                className="flex w-full items-center gap-2 rounded-md border border-zinc-300 bg-white px-3 py-2 text-left text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
                <span>Importar desde Sheet (PROFORMAS)</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Otros y herramientas */}
      <section className="space-y-4 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Sistema y herramientas
        </h2>

        <div className="space-y-3">
          <button
            type="button"
            role="switch"
            aria-checked={showIntegrationTab}
            onClick={onToggleIntegrationTab}
            className="flex w-full items-center justify-between gap-3 rounded-md border border-zinc-200 px-3.5 py-2.5 text-left text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <span>Habilitar pestaña de Integración</span>
            <span
              className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                showIntegrationTab
                  ? 'bg-[#3F4D36] dark:bg-[#9AB089]'
                  : 'bg-zinc-300 dark:bg-zinc-600'
              }`}
            >
              <span
                className={`h-4 w-4 rounded-full bg-white transition-transform ${
                  showIntegrationTab ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          {(onOpenKitchenVisualizer || kitchenVisualizerHref) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200 px-3.5 py-2.5 dark:border-zinc-700">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-800 dark:text-zinc-200">
                <LayoutGrid className="h-4 w-4 text-zinc-500" aria-hidden="true" />
                <span>Visualizador de cocina (Beta)</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onOpenKitchenVisualizer && (
                  <button
                    type="button"
                    onClick={onOpenKitchenVisualizer}
                    className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                  >
                    Abrir vista aislada
                  </button>
                )}
                {kitchenVisualizerHref && (
                  <a
                    href={kitchenVisualizerHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Abrir en pestaña aparte</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Cuenta y sesión */}
      {(onOpenTeamAdmin || onLogoutLock) && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
            <Users className="h-4 w-4 text-zinc-500" aria-hidden="true" />
            <span>{activeActorName || 'Sesión activa'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenTeamAdmin && (
              <button
                type="button"
                onClick={onOpenTeamAdmin}
                className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                Equipo y cuenta
              </button>
            )}
            {onLogoutLock && (
              <button
                type="button"
                onClick={onLogoutLock}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer dark:border-red-900 dark:bg-zinc-900 dark:text-red-300 dark:hover:bg-red-950/50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cerrar sesión</span>
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
