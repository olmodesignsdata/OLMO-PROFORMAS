import {
  Check,
  Kanban,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Table2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { PROFORMA_TYPE_OPTIONS } from '../data/defaults';
import {
  ProformaFollowUpData,
  ProformaPipelineStage,
  ProformaType,
  SavedProformaRecord,
} from '../types/proforma';
import { getConnectionButtonClasses } from '../utils/connectionStyles';
import {
  computeProformaTotals,
  formatDateSpanish,
  formatMoney,
  formatProformaNumberLabel,
} from '../utils/formatters';
import {
  getProformaFollowUpData,
  getSeguimientoRecordKey,
  PIPELINE_STAGES,
} from './SeguimientoTable';

const STAGE_SELECT_CLASSES: Record<ProformaPipelineStage, string> = {
  'En proceso':
    'border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-700/80 dark:bg-violet-950/60 dark:text-violet-200',
  Cotizada:
    'border-zinc-300 bg-zinc-50 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100',
  'Darle seguimiento':
    'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/80 dark:bg-amber-950/60 dark:text-amber-200',
  Negociación:
    'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700/80 dark:bg-sky-950/60 dark:text-sky-200',
  'Por ajustar':
    'border-orange-300 bg-orange-50 text-orange-900 dark:border-orange-700/80 dark:bg-orange-950/60 dark:text-orange-200',
  Ganada:
    'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/80 dark:bg-emerald-950/60 dark:text-emerald-200',
  Cerrada:
    'border-stone-300 bg-stone-100 text-stone-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
  'Version descartada':
    'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-200',
};

function normalizeTextKey(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

interface StatsCommercialTableProps {
  remoteRecords: SavedProformaRecord[];
  localRecords: SavedProformaRecord[];
  hasAppsScriptUrl: boolean;
  isSyncingSheet: boolean;
  savingRecordKey: string | null;
  onSyncFromSheet: () => void;
  onGoToIntegration: () => void;
  onUpdateFollowUp: (
    record: SavedProformaRecord,
    nextFollowUp: ProformaFollowUpData
  ) => Promise<void>;
  initialViewMode?: 'table' | 'kanban';
  onViewModeChange?: (mode: 'table' | 'kanban') => void;
}

export function StatsCommercialTable({
  remoteRecords,
  localRecords,
  hasAppsScriptUrl,
  isSyncingSheet,
  savingRecordKey,
  onSyncFromSheet,
  onGoToIntegration,
  onUpdateFollowUp,
  initialViewMode = 'table',
  onViewModeChange,
}: StatsCommercialTableProps) {
  const [viewMode, setViewModeState] = useState<'table' | 'kanban'>(
    initialViewMode
  );
  const setViewMode = (next: 'table' | 'kanban') => {
    setViewModeState(next);
    onViewModeChange?.(next);
  };
  const [draggedKanbanKey, setDraggedKanbanKey] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] =
    useState<ProformaPipelineStage | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | ProformaPipelineStage>(
    'ALL'
  );
  const [typeFilter, setTypeFilter] = useState<'' | ProformaType>('');
  const [definitiveFilter, setDefinitiveFilter] = useState<
    'ALL' | 'DEF' | 'NON_DEF'
  >('ALL');

  const sheetRecords = useMemo(() => {
    const localByKey = new Map<string, SavedProformaRecord>();
    localRecords.forEach((loc) => {
      localByKey.set(getSeguimientoRecordKey(loc), loc);
    });

    return [...remoteRecords]
      .map((rem) => {
        const key = getSeguimientoRecordKey(rem);
        const loc = localByKey.get(key);
        const locFollowUpdated = loc?.data.seguimiento?.updatedAt ?? '';
        const remFollowUpdated = rem.data.seguimiento?.updatedAt ?? '';
        if (
          loc?.unsyncedLocal &&
          loc.data.seguimiento &&
          locFollowUpdated > remFollowUpdated
        ) {
          return {
            ...rem,
            data: {
              ...rem.data,
              seguimiento: loc.data.seguimiento,
            },
          };
        }
        return rem;
      })
      .sort((a, b) => {
        if (b.consecutivo !== a.consecutivo) return b.consecutivo - a.consecutivo;
        return String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? ''));
      });
  }, [remoteRecords, localRecords]);

  const stageCounts = useMemo(() => {
    const counts: Record<ProformaPipelineStage, number> = {
      'En proceso': 0,
      Cotizada: 0,
      'Darle seguimiento': 0,
      Negociación: 0,
      'Por ajustar': 0,
      Ganada: 0,
      Cerrada: 0,
      'Version descartada': 0,
    };
    sheetRecords.forEach((rec) => {
      counts[getProformaFollowUpData(rec).stage] += 1;
    });
    return counts;
  }, [sheetRecords]);

  const filteredRecords = useMemo(() => {
    const q = normalizeTextKey(searchQuery);
    return sheetRecords.filter((rec) => {
      const follow = getProformaFollowUpData(rec);
      const isDef = follow.isDefinitive !== false;
      if (stageFilter !== 'ALL' && follow.stage !== stageFilter) return false;
      if (typeFilter && (rec.data.proformaType ?? 'mobiliario') !== typeFilter) {
        return false;
      }
      if (definitiveFilter === 'DEF' && !isDef) return false;
      if (definitiveFilter === 'NON_DEF' && isDef) return false;
      if (q) {
        const haystack = normalizeTextKey(
          [
            formatProformaNumberLabel(rec),
            rec.data.clientProject.cliente,
            rec.data.clientProject.proyecto,
            follow.stage,
          ].join(' ')
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [sheetRecords, searchQuery, stageFilter, typeFilter, definitiveFilter]);

  const hasFilters = Boolean(
    stageFilter !== 'ALL' ||
      typeFilter ||
      definitiveFilter !== 'ALL' ||
      searchQuery.trim()
  );

  const handleClearFilters = () => {
    setStageFilter('ALL');
    setTypeFilter('');
    setDefinitiveFilter('ALL');
    setSearchQuery('');
  };

  const handleStageChange = async (
    rec: SavedProformaRecord,
    nextStage: ProformaPipelineStage
  ) => {
    const current = getProformaFollowUpData(rec);
    if (current.stage === nextStage) return;
    await onUpdateFollowUp(rec, {
      ...current,
      stage: nextStage,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleDefinitive = async (rec: SavedProformaRecord) => {
    const current = getProformaFollowUpData(rec);
    const isDef = current.isDefinitive !== false;
    await onUpdateFollowUp(rec, {
      ...current,
      isDefinitive: !isDef,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <section
      aria-label="Estatus comercial de proformas"
      className="overflow-hidden rounded-xl border border-[#E3E1DA] bg-white shadow-[0_1px_3px_rgba(24,24,27,0.04)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E4DF] bg-[#FAF9F6] px-5 py-4 dark:border-zinc-800 dark:bg-zinc-800/45">
        <div>
          <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Estatus Comercial de Proformas
          </h2>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            Control directo del estado comercial y marca de versión definitiva.
            {sheetRecords.length > 0 && (
              <>
                {' '}
                ·{' '}
                <span className="font-mono tabular-nums">
                  {sheetRecords.length} registro(s) en Sheet
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector Tabla / Kanban */}
          <div
            role="group"
            aria-label="Cambiar vista de proformas"
            className="inline-flex items-center rounded-md border border-[#DCDAD3] bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tabla</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              aria-pressed={viewMode === 'kanban'}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Kanban</span>
            </button>
          </div>
          {!hasAppsScriptUrl && (
            <button
              type="button"
              onClick={onGoToIntegration}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Configurar Integración</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSyncFromSheet}
            disabled={isSyncingSheet}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap ${getConnectionButtonClasses(hasAppsScriptUrl, 'outline')}`}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isSyncingSheet ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>
              {isSyncingSheet ? 'Actualizando...' : 'Actualizar desde Sheet'}
            </span>
          </button>
        </div>
      </div>

      {sheetRecords.length > 0 && (
        <div className="space-y-3 border-b border-[#E5E4DF] px-5 py-3.5 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStageFilter('ALL')}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  stageFilter === 'ALL'
                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                    : 'border-[#DCDAD3] bg-[#FAF9F6] text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                }`}
              >
                Todas ({sheetRecords.length})
              </button>
              {PIPELINE_STAGES.map((stage) => (
                <button
                  key={stage}
                  type="button"
                  onClick={() =>
                    setStageFilter((prev) => (prev === stage ? 'ALL' : stage))
                  }
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    stageFilter === stage
                      ? 'border-[#8C5A32] bg-[#8C5A32] text-white dark:border-[#C68B59] dark:bg-[#C68B59] dark:text-zinc-950'
                      : 'border-[#DCDAD3] bg-white text-zinc-700 hover:bg-[#FAF9F6] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
                  }`}
                >
                  {stage} ({stageCounts[stage]})
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#F0EFEA] pt-2.5 dark:border-zinc-800/80">
            <div className="relative w-64 max-w-full">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar Nº, cliente o proyecto..."
                className="w-full rounded-md border border-[#DCDAD3] bg-white py-1 pl-8 pr-7 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <select
              aria-label="Filtrar por tipo de cotización"
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as '' | ProformaType)
              }
              className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
            >
              <option value="">Tipo: Todos</option>
              {PROFORMA_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por versión definitiva"
              value={definitiveFilter}
              onChange={(e) =>
                setDefinitiveFilter(
                  e.target.value as 'ALL' | 'DEF' | 'NON_DEF'
                )
              }
              className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
            >
              <option value="ALL">Todas las versiones</option>
              <option value="DEF">Solo definitivas</option>
              <option value="NON_DEF">Solo no definitivas</option>
            </select>

            {hasFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>
        </div>
      )}

      {sheetRecords.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            No hay proformas cargadas desde el Sheet PROFORMAS todavía
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
            Sincroniza la hoja PROFORMAS para actualizar el estatus comercial y
            definir cuáles cotizaciones son definitivas.
          </p>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            No hay proformas que coincidan con el filtro actual.
          </p>
          <button
            type="button"
            onClick={handleClearFilters}
            className="mt-2.5 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            Mostrar todas
          </button>
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="overflow-x-auto p-4">
          <div className="grid min-w-[1680px] grid-cols-8 items-start gap-3">
            {PIPELINE_STAGES.map((stage) => {
              const stageRecords = filteredRecords.filter(
                (r) => getProformaFollowUpData(r).stage === stage
              );
              const isDropTarget = dragOverStage === stage;
              return (
                <div
                  key={stage}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverStage !== stage) {
                      setDragOverStage(stage);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverStage === stage) {
                      setDragOverStage(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const key =
                      draggedKanbanKey || e.dataTransfer.getData('text/plain');
                    setDraggedKanbanKey(null);
                    setDragOverStage(null);
                    if (!key) return;
                    const droppedRec = sheetRecords.find(
                      (r) => getSeguimientoRecordKey(r) === key
                    );
                    if (droppedRec) {
                      void handleStageChange(droppedRec, stage);
                    }
                  }}
                  className={`flex min-h-[340px] flex-col rounded-xl border p-2.5 transition-colors ${
                    isDropTarget
                      ? 'border-[#8C5A32] bg-[#FAF6F1] ring-2 ring-[#8C5A32]/25 dark:border-[#C68B59] dark:bg-zinc-800/80'
                      : 'border-[#E5E4DF] bg-[#FAF9F6] dark:border-zinc-800 dark:bg-zinc-950/50'
                  }`}
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#E5E4DF] pb-2 dark:border-zinc-800">
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${STAGE_SELECT_CLASSES[stage]}`}
                    >
                      {stage}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-zinc-500 tabular-nums dark:text-zinc-400">
                      {stageRecords.length}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col gap-2">
                    {stageRecords.length === 0 ? (
                      <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[#DCDAD3] px-2 py-6 text-center text-[11px] text-zinc-400 dark:border-zinc-800">
                        Arrastra una proforma aquí
                      </div>
                    ) : (
                      stageRecords.map((rec) => {
                        const key = getSeguimientoRecordKey(rec);
                        const follow = getProformaFollowUpData(rec);
                        const isDefinitive = follow.isDefinitive !== false;
                        const totals = computeProformaTotals(rec.data);
                        const displayTotal =
                          totals.total > 0 ? totals.total : rec.total;
                        const isSaving = savingRecordKey === key;
                        const isDragging = draggedKanbanKey === key;

                        return (
                          <div
                            key={key}
                            draggable={!isSaving}
                            onDragStart={(e) => {
                              setDraggedKanbanKey(key);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', key);
                            }}
                            onDragEnd={() => {
                              setDraggedKanbanKey(null);
                              setDragOverStage(null);
                            }}
                            className={`rounded-lg border p-3 text-xs shadow-2xs transition-all cursor-grab active:cursor-grabbing ${
                              !isDefinitive
                                ? 'border-zinc-200 bg-zinc-50/90 opacity-85 dark:border-zinc-800 dark:bg-zinc-900/60'
                                : 'border-[#E3E1DA] bg-white dark:border-zinc-800 dark:bg-zinc-900'
                            } ${isDragging ? 'opacity-45' : 'hover:border-[#8C5A32]'}`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-mono text-xs font-bold text-zinc-900 tabular-nums dark:text-zinc-100">
                                {formatProformaNumberLabel(rec)}
                              </span>
                              <span className="text-[10.5px] text-zinc-500 tabular-nums dark:text-zinc-400">
                                {formatDateSpanish(rec.data.clientProject.fecha)}
                              </span>
                            </div>

                            <p className="mt-1 truncate font-semibold text-zinc-900 dark:text-zinc-100">
                              {rec.data.clientProject.cliente.trim() ||
                                'Sin definir'}
                            </p>
                            {rec.data.clientProject.proyecto.trim() && (
                              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                {rec.data.clientProject.proyecto.trim()}
                              </p>
                            )}

                            <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#F0EFEA] pt-2 dark:border-zinc-800">
                              <span className="font-mono text-[11.5px] font-bold text-zinc-900 tabular-nums dark:text-zinc-100">
                                {formatMoney(
                                  displayTotal,
                                  rec.data.clientProject.moneda
                                )}
                              </span>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={isDefinitive}
                                disabled={isSaving}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleToggleDefinitive(rec);
                                }}
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                                  isDefinitive
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'border-zinc-300 bg-zinc-100 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                                }`}
                              >
                                {isDefinitive && <Check className="h-2.5 w-2.5" />}
                                <span>{isDefinitive ? 'Def.' : 'No def.'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/70 dark:text-zinc-300">
                <th className="px-4 py-3">Consecutivo</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Proyecto</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="w-[205px] px-4 py-3">Estatus comercial</th>
                <th className="w-[160px] px-4 py-3 text-center">Definitiva</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E4DF] dark:divide-zinc-800">
              {filteredRecords.map((rec) => {
                const key = getSeguimientoRecordKey(rec);
                const isSaving = savingRecordKey === key;
                const follow = getProformaFollowUpData(rec);
                const isDefinitive = follow.isDefinitive !== false;
                const totals = computeProformaTotals(rec.data);
                const displayTotal =
                  totals.total > 0 ? totals.total : rec.total;

                return (
                  <tr
                    key={key}
                    className={`transition-colors ${
                      !isDefinitive
                        ? 'bg-zinc-50/70 dark:bg-zinc-900/50'
                        : 'hover:bg-[#FAF6F1]/50 dark:hover:bg-zinc-800/40'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-mono text-xs font-semibold text-zinc-900 whitespace-nowrap tabular-nums dark:text-zinc-100">
                      {formatProformaNumberLabel(rec)}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-600 whitespace-nowrap tabular-nums dark:text-zinc-400">
                      {formatDateSpanish(rec.data.clientProject.fecha)}
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-2.5 font-medium text-zinc-900 dark:text-zinc-100">
                      {rec.data.clientProject.cliente.trim() || 'Sin definir'}
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-2.5 text-zinc-700 dark:text-zinc-300">
                      {rec.data.clientProject.proyecto.trim() || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-zinc-900 whitespace-nowrap tabular-nums dark:text-zinc-100">
                      {formatMoney(displayTotal, rec.data.clientProject.moneda)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label={`Estatus comercial de Proforma ${formatProformaNumberLabel(rec)}`}
                          value={follow.stage}
                          disabled={isSaving}
                          onChange={(e) =>
                            void handleStageChange(
                              rec,
                              e.target.value as ProformaPipelineStage
                            )
                          }
                          className={`w-full rounded-md border px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/25 disabled:opacity-60 cursor-pointer ${STAGE_SELECT_CLASSES[follow.stage]}`}
                        >
                          {PIPELINE_STAGES.map((stage) => (
                            <option key={stage} value={stage}>
                              {stage}
                            </option>
                          ))}
                        </select>
                        {isSaving && (
                          <Loader2
                            className="h-3.5 w-3.5 shrink-0 animate-spin text-[#8C5A32] dark:text-[#D59B69]"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isDefinitive}
                        aria-label={`Versión definitiva de Proforma ${formatProformaNumberLabel(rec)}`}
                        disabled={isSaving}
                        onClick={() => void handleToggleDefinitive(rec)}
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                          isDefinitive
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'border-zinc-300 bg-zinc-100 text-zinc-500 hover:bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                        }`}
                      >
                        <span
                          className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border ${
                            isDefinitive
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-zinc-400 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                          }`}
                        >
                          {isDefinitive && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span>{isDefinitive ? 'Definitiva' : 'No def.'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
