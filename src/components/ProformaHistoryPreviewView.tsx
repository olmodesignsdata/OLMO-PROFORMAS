import {
  AlertTriangle,
  CopyPlus,
  Edit3,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_OLMO_MAIN_LOGO } from '../data/defaults';
import { LogoAsset, ProformaData, SavedProformaRecord } from '../types/proforma';
import {
  detectProformaLinesIntegrity,
  parseProformaFromJsonInput,
} from '../utils/cloudSync';
import {
  computeProformaTotals,
  formatMoney,
  formatProformaNumberLabel,
  resolveFooterLogosForData,
} from '../utils/formatters';
import {
  clampPreviewZoom,
  COMPARE_PREVIEW_ZOOM_STEP,
  CtrlWheelZoomBox,
  PreviewZoomControls,
} from './PreviewZoomControls';
import { ProformaPreview } from './ProformaPreview';

const FULLSCREEN_PREVIEW_DEFAULT_ZOOM = 0.78;

interface ProformaHistoryPreviewViewProps {
  initialRecord: SavedProformaRecord;
  records: SavedProformaRecord[];
  mainLogo?: LogoAsset;
  footerLogos?: Array<LogoAsset | null>;
  isLoading: boolean;
  hasWebhookUrl: boolean;
  onBack: () => void;
  onEditRecord: (record: SavedProformaRecord) => void;
  onDuplicateRecord: (record: SavedProformaRecord) => void;
  onDeleteRecord: (id: string) => void;
  onRefreshList: () => void;
  onRetrySyncBypassCache?: () => void;
}

export function ProformaHistoryPreviewView({
  initialRecord,
  records,
  mainLogo,
  footerLogos = [],
  isLoading,
  hasWebhookUrl,
  onBack,
  onEditRecord,
  onDuplicateRecord,
  onDeleteRecord,
  onRefreshList,
  onRetrySyncBypassCache,
}: ProformaHistoryPreviewViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialRecord.id);
  const [previewZoom, setPreviewZoom] = useState<number>(
    FULLSCREEN_PREVIEW_DEFAULT_ZOOM
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const effectiveMainLogo = mainLogo?.dataUrl
    ? mainLogo
    : DEFAULT_OLMO_MAIN_LOGO;

  useEffect(() => {
    setSelectedId(initialRecord.id);
  }, [initialRecord]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter((rec) => {
      const numStr = formatProformaNumberLabel(rec).toLowerCase();
      const cli = (rec.data.clientProject.cliente ?? '').toLowerCase();
      const proj = (rec.data.clientProject.proyecto ?? '').toLowerCase();
      const contacto = (rec.data.clientProject.contacto ?? '').toLowerCase();
      return (
        numStr.includes(q) ||
        cli.includes(q) ||
        proj.includes(q) ||
        contacto.includes(q)
      );
    });
  }, [records, searchQuery]);

  useEffect(() => {
    if (filteredRecords.length === 0) {
      setSelectedId('');
      return;
    }
    const stillExists = filteredRecords.some((r) => r.id === selectedId);
    if (!stillExists) {
      const byConsec = filteredRecords.find(
        (r) =>
          initialRecord.consecutivo > 0 &&
          r.consecutivo === initialRecord.consecutivo
      );
      setSelectedId(byConsec?.id ?? filteredRecords[0].id);
    }
  }, [filteredRecords, selectedId, initialRecord.consecutivo]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (menuOpen) {
        setMenuOpen(false);
        return;
      }
      onBack();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, onBack]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [menuOpen]);

  const selectedRecord = useMemo(
    () =>
      filteredRecords.find((r) => r.id === selectedId) ??
      filteredRecords.find(
        (r) =>
          initialRecord.consecutivo > 0 &&
          r.consecutivo === initialRecord.consecutivo
      ) ??
      filteredRecords[0] ??
      null,
    [filteredRecords, selectedId, initialRecord.consecutivo]
  );

  const previewData = useMemo<ProformaData | null>(() => {
    if (!selectedRecord) return null;
    if (selectedRecord.rawDatosJson) {
      const parsed = parseProformaFromJsonInput(
        selectedRecord.rawDatosJson,
        selectedRecord.consecutivo
      );
      if (parsed) return parsed;
    }
    return selectedRecord.data;
  }, [selectedRecord]);

  const previewTotals = useMemo(
    () => (previewData ? computeProformaTotals(previewData) : null),
    [previewData]
  );

  const selectedIntegrity = useMemo(
    () =>
      selectedRecord
        ? detectProformaLinesIntegrity(selectedRecord)
        : { linesMissing: false, rawJsonTruncated: false },
    [selectedRecord]
  );

  const selectedHeaderTitle = selectedRecord
    ? `${formatProformaNumberLabel(selectedRecord)} · ${
        selectedRecord.data.clientProject.cliente || 'Sin cliente'
      }`
    : 'Vista Previa de Proforma';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={selectedHeaderTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onBack();
      }}
      className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/45 p-3 sm:p-5 backdrop-blur-[1px] dark:bg-black/70"
    >
      <section className="flex h-[88vh] max-h-[920px] w-full max-w-[1440px] flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        {/* Barra superior */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-[0.8125rem] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cerrar</span>
            </button>

            <h2 className="truncate text-[0.9375rem] font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
              {selectedHeaderTitle}
            </h2>
          </div>

        <div className="flex shrink-0 items-center gap-2">
          <PreviewZoomControls
            zoom={previewZoom}
            defaultZoom={FULLSCREEN_PREVIEW_DEFAULT_ZOOM}
            contextLabel={
              previewData
                ? `Proforma ${formatProformaNumberLabel(previewData)}`
                : 'Vista previa'
            }
            onChangeZoom={setPreviewZoom}
          />

          <button
            type="button"
            disabled={!selectedRecord}
            onClick={() => {
              if (selectedRecord) onDuplicateRecord(selectedRecord);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-[0.8125rem] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Duplicar</span>
          </button>

          <button
            type="button"
            disabled={!selectedRecord}
            onClick={() => {
              if (selectedRecord) onEditRecord(selectedRecord);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#3F4D36] px-3.5 py-1.5 text-[0.8125rem] font-medium text-white transition-colors hover:bg-[#313c2a] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:bg-[#9AB089] dark:text-zinc-950 dark:hover:bg-[#a9be99]"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Editar</span>
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-label="Más acciones"
              aria-expanded={menuOpen}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-30 mt-1.5 w-48 overflow-hidden rounded-md border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
              >
                {hasWebhookUrl && (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={isLoading}
                    onClick={() => {
                      setMenuOpen(false);
                      onRefreshList();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[0.8125rem] text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Actualizar lista</span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  disabled={!selectedRecord}
                  onClick={() => {
                    setMenuOpen(false);
                    if (selectedRecord) onDeleteRecord(selectedRecord.id);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-[0.8125rem] text-red-600 hover:bg-red-50 disabled:opacity-45 cursor-pointer dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Eliminar</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Contenido dividido: lista angosta en filas | hoja real a pantalla completa */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Lista izquierda en filas (sin tarjetas) */}
        <aside className="flex max-h-56 w-full shrink-0 flex-col border-b border-zinc-200 bg-white md:max-h-none md:w-[18.5rem] md:border-b-0 md:border-r lg:w-[20rem] dark:border-zinc-800 dark:bg-zinc-900">
          <div className="border-b border-zinc-200 p-2.5 dark:border-zinc-800">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar número o cliente..."
                className="w-full rounded-md border border-zinc-200 bg-zinc-50/70 py-1.5 pl-8 pr-2.5 text-[0.8125rem] text-zinc-900 placeholder:text-zinc-400 focus:border-[#3F4D36] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-100 dark:focus:border-[#9AB089] dark:focus:bg-zinc-900"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {filteredRecords.length === 0 ? (
              <p className="px-4 py-8 text-center text-[0.8125rem] text-zinc-500 dark:text-zinc-400">
                Sin coincidencias.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {filteredRecords.map((rec) => {
                  const isActive = selectedRecord?.id === rec.id;
                  const numLabel = formatProformaNumberLabel(rec);
                  const clientName =
                    rec.data.clientProject.cliente ||
                    rec.data.clientProject.contacto ||
                    'Sin cliente';
                  const recTotals = computeProformaTotals(rec.data);
                  const totalDisplay = formatMoney(
                    Number.isFinite(recTotals.total) && recTotals.total > 0
                      ? recTotals.total
                      : rec.total,
                    rec.data.clientProject.moneda
                  );
                  return (
                    <li key={`${rec.source ?? 'local'}-${rec.id}`}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(rec.id)}
                        className={`flex w-full items-center justify-between gap-2.5 px-3 py-2.5 text-left transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-zinc-100 text-zinc-950 shadow-[inset_3px_0_0_#3F4D36] dark:bg-zinc-800 dark:text-white dark:shadow-[inset_3px_0_0_#9AB089]'
                            : 'text-zinc-800 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-zinc-800/50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[0.8125rem] font-semibold tabular-nums">
                            {numLabel}
                          </div>
                          <div className="truncate text-[0.75rem] text-zinc-600 dark:text-zinc-400">
                            {clientName}
                          </div>
                        </div>
                        <span className="shrink-0 text-[0.75rem] font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                          {totalDisplay}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>

        {/* Hoja real de la proforma */}
        <CtrlWheelZoomBox
          onZoomStep={(dir) =>
            setPreviewZoom((prev) =>
              clampPreviewZoom(prev + dir * COMPARE_PREVIEW_ZOOM_STEP)
            )
          }
          className="flex-1 overflow-auto bg-zinc-100 p-4 sm:p-6 dark:bg-zinc-950"
        >
          {selectedIntegrity.linesMissing && (
            <div className="mx-auto mb-4 flex w-[816px] max-w-full flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-700/80 dark:bg-amber-950/70 dark:text-amber-100">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                <span>
                  {selectedIntegrity.warning ||
                    'Faltan líneas de producto en este registro de Google Sheets.'}
                </span>
              </div>
              {hasWebhookUrl && (
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => (onRetrySyncBypassCache ?? onRefreshList)()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer dark:border-amber-600 dark:bg-amber-900/50 dark:text-amber-100"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>Reintentar sincronización desde Sheet</span>
                </button>
              )}
            </div>
          )}
          {previewData && previewTotals ? (
            <div
              className="mx-auto w-[816px]"
              style={{ zoom: previewZoom }}
            >
              <ProformaPreview
                data={previewData}
                totals={previewTotals}
                mainLogo={effectiveMainLogo}
                footerLogos={resolveFooterLogosForData(previewData, footerLogos)}
                compactReadOnly
                idPrefix="history-fullscreen-preview-"
              />
            </div>
          ) : (
            <div className="flex h-full min-h-[20rem] items-center justify-center text-[0.875rem] text-zinc-500 dark:text-zinc-400">
              Selecciona una proforma de la lista.
            </div>
          )}
        </CtrlWheelZoomBox>
      </div>
      </section>
    </div>
  );
}
