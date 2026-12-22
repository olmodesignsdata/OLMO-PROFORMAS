import {
  ChevronLeft,
  ChevronRight,
  Download,
} from 'lucide-react';
import { CSSProperties, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ProjectRecord,
  ProjectWeeklyBatch,
} from '../types/proforma';
import { formatDateSpanish } from '../utils/formatters';
import {
  buildIsoWeeksForYear,
  buildMonthCalendarDays,
  buildWeekCalendarDays,
  DEFAULT_SCHEDULE_YEAR,
  diffUtcDays,
  getCurrentIsoWeekKey,
  getIsoWeekFromDate,
  MONTH_NAMES_ES,
  packBatchesIntoLanes,
  parseIsoDateToUtc,
  PROJECT_WEEKLY_STAGE_META,
  PROJECT_WEEKLY_STAGES,
  resolveBatchDateBounds,
  TimelineDayColumn,
} from '../utils/projectsCloudSync';
import { exportGeneralSchedulePdf } from '../utils/schedulePdfExporter';

export type ScheduleScale =
  | 'semanal'
  | 'mensual'
  | 'trimestral'
  | 'cuatrimestral'
  | 'semestral'
  | 'anual';

interface PeriodSlice {
  id: string;
  label: string;
  startWeek: number;
  endWeek: number;
  monthIndex?: number;
  weekIdx?: number;
}

interface TimelineTooltipState {
  x: number;
  y: number;
  project: ProjectRecord;
  batch: ProjectWeeklyBatch;
  continuesFromPrev: boolean;
  continuesToNext: boolean;
}

const SCALE_OPTIONS: Array<{ id: ScheduleScale; label: string }> = [
  { id: 'semanal', label: 'Semanal' },
  { id: 'mensual', label: 'Mensual' },
  { id: 'trimestral', label: 'Trimestral' },
  { id: 'cuatrimestral', label: 'Cuatrimestral' },
  { id: 'semestral', label: 'Semestral' },
  { id: 'anual', label: 'Anual' },
];

export interface ProjectsAnnualTimelineViewProps {
  /** Only Venta ganada projects should be passed here */
  projects: ProjectRecord[];
  year: number;
  onChangeYear: (year: number) => void;
  isSaving?: boolean;
  onOpenProjectBatch: (project: ProjectRecord, batchId?: string) => void;
  onChangeProjectColor?: (project: ProjectRecord, color: string) => Promise<void>;
  onNotify: (text: string, isError?: boolean) => void;
}

/**
 * Modern Gantt-style "Cronograma" view showing ONLY Venta ganada projects.
 * Every bar uses exclusively its stage/action high-contrast color (no project
 * color badge, no text inside bars). Includes 6 view scales, ALL ISO week numbers
 * (01–52 without skipping), sticky project column, wide horizontal scrolling,
 * hover tooltips, and period-boundary continuity indicators.
 */
export function ProjectsAnnualTimelineView({
  projects,
  year,
  onChangeYear,
  onOpenProjectBatch,
  onNotify,
}: ProjectsAnnualTimelineViewProps) {
  const currentIso = useMemo(() => getCurrentIsoWeekKey(), []);
  const isoWeeks = useMemo(() => buildIsoWeeksForYear(year), [year]);
  const [scale, setScale] = useState<ScheduleScale>('anual');
  const [periodIndex, setPeriodIndex] = useState<number>(0);
  const [tooltip, setTooltip] = useState<TimelineTooltipState | null>(null);

  const monthSpans = useMemo(() => {
    const groups: Array<{
      monthIdx: number;
      label: string;
      fullLabel: string;
      startWeek: number;
      endWeek: number;
      count: number;
    }> = [];
    isoWeeks.forEach((w) => {
      const mIdx = Math.min(11, Math.max(0, Number(w.startDate.slice(5, 7)) - 1));
      const fullLabel = MONTH_NAMES_ES[mIdx];
      const label = fullLabel.slice(0, 3);
      const last = groups[groups.length - 1];
      if (last && last.monthIdx === mIdx) {
        last.endWeek = w.weekNumber;
        last.count += 1;
      } else {
        groups.push({
          monthIdx: mIdx,
          label,
          fullLabel,
          startWeek: w.weekNumber,
          endWeek: w.weekNumber,
          count: 1,
        });
      }
    });
    return groups;
  }, [isoWeeks]);

  const periodSlices = useMemo<PeriodSlice[]>(() => {
    switch (scale) {
      case 'semanal':
        return isoWeeks.map((w, idx) => ({
          id: w.weekKey,
          label: `${w.weekCode} (${w.rangeLabel})`,
          startWeek: w.weekNumber,
          endWeek: w.weekNumber,
          weekIdx: idx,
        }));
      case 'mensual':
        return MONTH_NAMES_ES.map((fullLabel, mIdx) => {
          const matchedSpan = monthSpans.find((ms) => ms.monthIdx === mIdx);
          return {
            id: `${year}-m-${mIdx}`,
            label: `${fullLabel} ${year}`,
            startWeek: matchedSpan?.startWeek ?? 1,
            endWeek: matchedSpan?.endWeek ?? 52,
            monthIndex: mIdx,
          };
        });
      case 'trimestral':
        return [
          { id: 'q1', label: 'T1 · Ene–Mar (S01–S13)', startWeek: 1, endWeek: 13 },
          { id: 'q2', label: 'T2 · Abr–Jun (S14–S26)', startWeek: 14, endWeek: 26 },
          { id: 'q3', label: 'T3 · Jul–Sep (S27–S39)', startWeek: 27, endWeek: 39 },
          { id: 'q4', label: 'T4 · Oct–Dic (S40–S52)', startWeek: 40, endWeek: 52 },
        ];
      case 'cuatrimestral':
        return [
          { id: 'c1', label: 'C1 (S01–S17)', startWeek: 1, endWeek: 17 },
          { id: 'c2', label: 'C2 (S18–S34)', startWeek: 18, endWeek: 34 },
          { id: 'c3', label: 'C3 (S35–S52)', startWeek: 35, endWeek: 52 },
        ];
      case 'semestral':
        return [
          { id: 's1', label: 'Semestre 1 (S01–S26)', startWeek: 1, endWeek: 26 },
          { id: 's2', label: 'Semestre 2 (S27–S52)', startWeek: 27, endWeek: 52 },
        ];
      case 'anual':
      default:
        return [
          { id: 'full', label: `Año completo ${year} (S01–S52)`, startWeek: 1, endWeek: 52 },
        ];
    }
  }, [scale, isoWeeks, monthSpans, year]);

  const safePeriodIdx = Math.min(Math.max(0, periodIndex), periodSlices.length - 1);
  const activePeriod = periodSlices[safePeriodIdx] ?? {
    id: 'full',
    label: `Año completo ${year} (S01–S52)`,
    startWeek: 1,
    endWeek: 52,
  };

  const visibleWeeks = useMemo(
    () =>
      isoWeeks.filter(
        (w) =>
          w.weekNumber >= activePeriod.startWeek &&
          w.weekNumber <= activePeriod.endWeek
      ),
    [isoWeeks, activePeriod.startWeek, activePeriod.endWeek]
  );

  const visibleWeekCount = Math.max(1, visibleWeeks.length);

  const visibleMonthSpans = useMemo(() => {
    const groups: Array<{
      label: string;
      startCol: number;
      count: number;
    }> = [];
    visibleWeeks.forEach((w, idx) => {
      const mIdx = Math.min(11, Math.max(0, Number(w.startDate.slice(5, 7)) - 1));
      const label = MONTH_NAMES_ES[mIdx].slice(0, 3);
      const last = groups[groups.length - 1];
      if (last && last.label === label) {
        last.count += 1;
      } else {
        groups.push({ label, startCol: idx + 1, count: 1 });
      }
    });
    return groups;
  }, [visibleWeeks]);

  const isDayMode = scale === 'semanal' || scale === 'mensual';

  const visibleDays = useMemo<TimelineDayColumn[]>(() => {
    if (scale === 'semanal') {
      const w =
        isoWeeks[activePeriod.weekIdx ?? Math.max(0, activePeriod.startWeek - 1)] ??
        isoWeeks[0];
      return w ? buildWeekCalendarDays(w) : [];
    }
    if (scale === 'mensual') {
      const mIdx = activePeriod.monthIndex ?? 0;
      return buildMonthCalendarDays(year, mIdx);
    }
    return [];
  }, [scale, isoWeeks, activePeriod.weekIdx, activePeriod.startWeek, activePeriod.monthIndex, year]);

  const periodStartDate = useMemo(
    () => (visibleDays[0] ? parseIsoDateToUtc(visibleDays[0].dateIso) : null),
    [visibleDays]
  );
  const periodEndDate = useMemo(
    () =>
      visibleDays.length > 0
        ? parseIsoDateToUtc(visibleDays[visibleDays.length - 1].dateIso)
        : null,
    [visibleDays]
  );
  const visibleDayCount = Math.max(1, visibleDays.length);

  // Group consecutive days in mensual view by ISO week (Monday–Sunday blocks)
  const visibleIsoWeekSpans = useMemo(() => {
    if (scale !== 'mensual' || visibleDays.length === 0) return [];
    const groups: Array<{
      weekKey: string;
      weekCode: string;
      weekNumber: number;
      startCol: number;
      count: number;
      isCurrent: boolean;
    }> = [];
    visibleDays.forEach((d, idx) => {
      const iso = getIsoWeekFromDate(d.dateIso);
      const key = iso?.weekKey ?? `day-${d.dateIso}`;
      const wkNum = iso?.weekNumber ?? 0;
      const weekCode = wkNum > 0 ? `S${String(wkNum).padStart(2, '0')}` : '—';
      const last = groups[groups.length - 1];
      if (last && last.weekKey === key) {
        last.count += 1;
      } else {
        groups.push({
          weekKey: key,
          weekCode,
          weekNumber: wkNum,
          startCol: idx + 1,
          count: 1,
          isCurrent: Boolean(
            iso &&
              iso.year === currentIso.year &&
              iso.weekNumber === currentIso.weekNumber
          ),
        });
      }
    });
    return groups;
  }, [scale, visibleDays, currentIso.year, currentIso.weekNumber]);

  const handleScaleChange = (nextScale: ScheduleScale) => {
    setScale(nextScale);
    if (nextScale === 'anual') {
      setPeriodIndex(0);
      return;
    }
    // Jump to period containing current date/week if viewing current year, else first period
    if (currentIso.year === year) {
      const wk = currentIso.weekNumber;
      if (nextScale === 'semanal') setPeriodIndex(Math.max(0, wk - 1));
      else if (nextScale === 'mensual') {
        const nowMonth = new Date().getMonth();
        setPeriodIndex(nowMonth >= 0 && nowMonth <= 11 ? nowMonth : 0);
      } else if (nextScale === 'trimestral') setPeriodIndex(Math.min(3, Math.floor((wk - 1) / 13)));
      else if (nextScale === 'cuatrimestral')
        setPeriodIndex(wk <= 17 ? 0 : wk <= 34 ? 1 : 2);
      else if (nextScale === 'semestral') setPeriodIndex(wk <= 26 ? 0 : 1);
      return;
    }
    setPeriodIndex(0);
  };

  // Generous minimum width per day (semanal/mensual) or week (trimestral..anual)
  const minWeekPx =
    scale === 'trimestral'
      ? 70
      : scale === 'cuatrimestral'
        ? 56
        : scale === 'semestral'
          ? 42
          : 30;
  const minDayPx = scale === 'semanal' ? 112 : 46;
  const trackMinWidth = isDayMode
    ? Math.max(760, visibleDayCount * minDayPx)
    : Math.max(760, visibleWeekCount * minWeekPx);

  const handleExportPdf = () => {
    try {
      exportGeneralSchedulePdf(projects, year);
      onNotify(`PDF descargado: Cronograma OLMO ${year}.`);
    } catch (err) {
      onNotify(
        `No se pudo generar el PDF (${err instanceof Error ? err.message : 'Error desconocido'}).`,
        true
      );
    }
  };

  const yearOptions = Array.from(
    new Set([2026, DEFAULT_SCHEDULE_YEAR, 2028, 2029, currentIso.year])
  ).sort((a, b) => a - b);

  const currentWeekNumberInYear =
    currentIso.year === year ? currentIso.weekNumber : null;

  return (
    <section className="space-y-4 rounded-2xl border border-[#EAE8E1] bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Cronograma de Proyectos — {year}
          </h2>
          <p className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
            Proyectos activos en <strong className="text-emerald-700 dark:text-emerald-400">Cronograma</strong>. Cada barra usa el color exclusivo de su etapa; pasa el cursor para ver el detalle o haz clic para editar el lote.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="timeline-year-select"
              className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              Año:
            </label>
            <select
              id="timeline-year-select"
              value={year}
              onChange={(e) => {
                onChangeYear(Number(e.target.value));
                setPeriodIndex(0);
              }}
              className="rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
            >
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Imprimir / Descargar PDF</span>
          </button>
        </div>
      </div>

      {/* Scale selector + Period navigator */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ECEAE3] bg-[#FAF9F6] px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/60">
        <div className="inline-flex flex-wrap items-center gap-1">
          {SCALE_OPTIONS.map((opt) => {
            const active = scale === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleScaleChange(opt.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-zinc-900 text-white shadow-2xs dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:bg-white hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {periodSlices.length > 1 ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePeriodIdx <= 0}
              onClick={() => setPeriodIndex((prev) => Math.max(0, prev - 1))}
              aria-label="Período anterior"
              className="rounded-md border border-[#DCDAD3] bg-white p-1 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <select
              aria-label="Seleccionar período"
              value={safePeriodIdx}
              onChange={(e) => setPeriodIndex(Number(e.target.value))}
              className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {periodSlices.map((p, idx) => (
                <option key={p.id} value={idx}>
                  {p.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={safePeriodIdx >= periodSlices.length - 1}
              onClick={() =>
                setPeriodIndex((prev) =>
                  Math.min(periodSlices.length - 1, prev + 1)
                )
              }
              aria-label="Período siguiente"
              className="rounded-md border border-[#DCDAD3] bg-white p-1 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <span className="font-mono text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
            S01–S52 ({year})
          </span>
        )}
      </div>

      {/* High-contrast 10-Stage Legend */}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-b border-[#F1EFE9] pb-3 text-[11px] text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
        {PROJECT_WEEKLY_STAGES.map((st, idx) => {
          const meta = PROJECT_WEEKLY_STAGE_META[st];
          return (
            <span key={st} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-4 rounded-sm"
                style={{ backgroundColor: meta.hex }}
              />
              <span>
                <span className="font-mono text-[10px] font-semibold text-zinc-400">
                  {idx + 1}.
                </span>{' '}
                {meta.label}
              </span>
            </span>
          );
        })}
        <span className="ml-auto text-[11px] text-zinc-500 dark:text-zinc-400">
          {projects.length} proyecto{projects.length === 1 ? '' : 's'} en Cronograma
        </span>
      </div>

      {projects.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            No hay proyectos activos en el Cronograma
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Ve a la pestaña <strong>Base de Datos</strong> y activa el interruptor <strong>Cronograma</strong> en los proyectos que deseas planificar.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto pb-3">
          <div style={{ minWidth: 240 + trackMinWidth }}>
            {/* Header Row: sticky project title + Days (semanal/mensual) OR Months + ALL week numbers */}
            <div className="flex items-end border-b border-[#E5E3DC] pb-2 dark:border-zinc-800">
              <div className="sticky left-0 z-20 w-60 shrink-0 bg-white pr-4 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:bg-zinc-900 dark:text-zinc-500">
                Proyecto
              </div>
              <div className="relative flex-1" style={{ minWidth: trackMinWidth }}>
                {isDayMode ? (
                  <>
                    <div className="text-center text-[11px] font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
                      {activePeriod.label}
                    </div>
                    {scale === 'mensual' && visibleIsoWeekSpans.length > 0 && (
                      <div
                        className="mt-1 grid text-center font-mono text-[9.5px] font-semibold"
                        style={{
                          gridTemplateColumns: `repeat(${visibleDayCount}, minmax(0, 1fr))`,
                        }}
                      >
                        {visibleIsoWeekSpans.map((ws) => (
                          <div
                            key={`${ws.weekKey}-${ws.startCol}`}
                            style={{
                              gridColumn: `${ws.startCol} / span ${ws.count}`,
                            }}
                            title={`Semana ISO ${ws.weekCode}`}
                            className={`border-l border-[#ECEAE3] py-0.5 tabular-nums first:border-l-0 dark:border-zinc-800 ${
                              ws.isCurrent
                                ? 'bg-zinc-900/10 text-zinc-900 dark:bg-zinc-100/15 dark:text-zinc-100'
                                : 'bg-[#FAF9F6] text-zinc-500 dark:bg-zinc-800/50 dark:text-zinc-400'
                            }`}
                          >
                            {ws.weekCode}
                          </div>
                        ))}
                      </div>
                    )}
                    <div
                      className="mt-1 grid text-center font-mono text-[10px] font-semibold"
                      style={{
                        gridTemplateColumns: `repeat(${visibleDayCount}, minmax(0, 1fr))`,
                      }}
                    >
                      {visibleDays.map((d) => (
                        <div
                          key={d.dateIso}
                          title={d.dateIso}
                          className={`truncate px-0.5 py-0.5 tabular-nums ${
                            d.isToday
                              ? 'rounded-xs bg-zinc-900 font-bold text-white dark:bg-zinc-100 dark:text-zinc-900'
                              : d.isWeekend
                                ? 'text-zinc-400 dark:text-zinc-500'
                                : 'text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {d.label}
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div
                      className="grid text-center"
                      style={{
                        gridTemplateColumns: `repeat(${visibleWeekCount}, minmax(0, 1fr))`,
                      }}
                    >
                      {visibleMonthSpans.map((ms) => (
                        <div
                          key={`${ms.label}-${ms.startCol}`}
                          style={{
                            gridColumn: `${ms.startCol} / span ${ms.count}`,
                          }}
                          className="border-l border-[#ECEAE3] text-[10.5px] font-bold uppercase tracking-wider text-zinc-600 first:border-l-0 dark:border-zinc-800 dark:text-zinc-300"
                        >
                          {ms.label}
                        </div>
                      ))}
                    </div>
                    <div
                      className="mt-1 grid text-center font-mono text-[9.5px] text-zinc-500 dark:text-zinc-400"
                      style={{
                        gridTemplateColumns: `repeat(${visibleWeekCount}, minmax(0, 1fr))`,
                      }}
                    >
                      {visibleWeeks.map((w) => {
                        const isCur = w.weekNumber === currentWeekNumberInYear;
                        return (
                          <div
                            key={w.weekKey}
                            title={`${w.weekCode}: ${w.rangeLabel}`}
                            className={`tabular-nums ${
                              isCur
                                ? 'rounded-xs bg-zinc-900 font-bold text-white dark:bg-zinc-100 dark:text-zinc-900'
                                : ''
                            }`}
                          >
                            {String(w.weekNumber).padStart(2, '0')}
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Project Rows (no color badge next to name; solid stage-colored bars with no inner label) */}
            <div className="divide-y divide-[#F1EFEA] dark:divide-zinc-800/70">
              {projects.map((project) => {
                const allProjBatches = project.seguimiento.lotesSemanales ?? [];
                const yearBatches = allProjBatches.filter((b) => b.year === year);
                const prevYearBatches = allProjBatches.filter(
                  (b) => b.year === year - 1
                );
                const nextYearBatches = allProjBatches.filter(
                  (b) => b.year === year + 1
                );

                // Clip batches strictly to activePeriod (exact UTC dates in day mode, ISO weeks otherwise)
                const visibleClipped =
                  isDayMode && periodStartDate && periodEndDate
                    ? allProjBatches
                        .filter(
                          (b) =>
                            b.year >= year - 1 && b.year <= year + 1
                        )
                        .map((b) => {
                          const bounds = resolveBatchDateBounds(b);
                          if (
                            bounds.endDate.getTime() <
                              periodStartDate.getTime() ||
                            bounds.startDate.getTime() > periodEndDate.getTime()
                          ) {
                            return null;
                          }
                          const clippedStartDt =
                            bounds.startDate.getTime() <
                            periodStartDate.getTime()
                              ? periodStartDate
                              : bounds.startDate;
                          const clippedEndDt =
                            bounds.endDate.getTime() > periodEndDate.getTime()
                              ? periodEndDate
                              : bounds.endDate;
                          const offsetDays = Math.max(
                            0,
                            diffUtcDays(periodStartDate, clippedStartDt)
                          );
                          const spanDays = Math.max(
                            1,
                            diffUtcDays(clippedStartDt, clippedEndDt) + 1
                          );
                          return {
                            ...b,
                            originalStart: b.semanaInicio,
                            originalEnd: b.semanaFin,
                            // Use day indices so packBatchesIntoLanes stacks overlapping bars accurately
                            semanaInicio: offsetDays + 1,
                            semanaFin: offsetDays + spanDays,
                            offsetDays,
                            spanDays,
                            continuesFromPrev:
                              bounds.startDate.getTime() <
                              periodStartDate.getTime(),
                            continuesToNext:
                              bounds.endDate.getTime() >
                              periodEndDate.getTime(),
                          };
                        })
                        .filter(
                          (item): item is NonNullable<typeof item> =>
                            item !== null
                        )
                    : yearBatches
                        .filter(
                          (b) =>
                            b.semanaFin >= activePeriod.startWeek &&
                            b.semanaInicio <= activePeriod.endWeek
                        )
                        .map((b) => {
                          const clippedStart = Math.max(
                            b.semanaInicio,
                            activePeriod.startWeek
                          );
                          const clippedEnd = Math.min(
                            b.semanaFin,
                            activePeriod.endWeek
                          );
                          const continuesFromPrevYear =
                            b.semanaInicio === 1 &&
                            prevYearBatches.some(
                              (pb) => pb.etapa === b.etapa && pb.semanaFin >= 52
                            );
                          const continuesToNextYear =
                            b.semanaFin === 52 &&
                            nextYearBatches.some(
                              (nb) => nb.etapa === b.etapa && nb.semanaInicio <= 1
                            );
                          return {
                            ...b,
                            originalStart: b.semanaInicio,
                            originalEnd: b.semanaFin,
                            semanaInicio: clippedStart,
                            semanaFin: clippedEnd,
                            offsetDays: 0,
                            spanDays: 0,
                            continuesFromPrev:
                              b.semanaInicio < activePeriod.startWeek ||
                              (activePeriod.startWeek === 1 &&
                                continuesFromPrevYear),
                            continuesToNext:
                              b.semanaFin > activePeriod.endWeek ||
                              (activePeriod.endWeek === 52 &&
                                continuesToNextYear),
                          };
                        });

                const packed = packBatchesIntoLanes(visibleClipped);
                const laneCount =
                  packed.length > 0
                    ? Math.max(...packed.map((b) => b.lane)) + 1
                    : 1;
                const laneHeight = 26;
                const trackHeight = Math.max(46, laneCount * laneHeight + 14);

                return (
                  <div
                    key={project.idProyecto}
                    className="group flex items-stretch py-1.5 transition-colors hover:bg-[#FAF9F6]/80 dark:hover:bg-zinc-800/25"
                  >
                    {/* Left sticky project label — clean text only (no color square/badge) */}
                    <div className="sticky left-0 z-10 flex w-60 shrink-0 items-center bg-white pr-4 transition-colors group-hover:bg-[#FAF9F6] dark:bg-zinc-900 dark:group-hover:bg-zinc-800/40">
                      <button
                        type="button"
                        onClick={() => onOpenProjectBatch(project)}
                        className="min-w-0 flex-1 text-left hover:opacity-80 cursor-pointer"
                      >
                        <div className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {project.nombre}
                        </div>
                        <div className="truncate text-[10.5px] text-zinc-500 dark:text-zinc-400">
                          <span className="font-mono font-medium">
                            {project.idProyecto}
                          </span>
                          {project.ubicacion ? ` · ${project.ubicacion}` : ''}
                        </div>
                      </button>
                    </div>

                    {/* Right continuous Gantt timeline track */}
                    <div
                      className="relative flex-1"
                      style={{ height: trackHeight, minWidth: trackMinWidth }}
                    >
                      {/* Subtle gridlines: days for semanal/mensual, week ticks + month lines for wider scales */}
                      {isDayMode ? (
                        visibleDays.map((d, dIdx) => (
                          <div
                            key={d.dateIso}
                            style={{
                              left: `${(dIdx / visibleDayCount) * 100}%`,
                              width: `${(1 / visibleDayCount) * 100}%`,
                            }}
                            className={`pointer-events-none absolute inset-y-0 border-l border-[#F0EEE8] first:border-l-0 dark:border-zinc-800/60 ${
                              d.isToday
                                ? 'bg-zinc-900/[0.06] dark:bg-zinc-100/[0.08]'
                                : d.isWeekend
                                  ? 'bg-zinc-100/55 dark:bg-zinc-800/25'
                                  : ''
                            }`}
                          />
                        ))
                      ) : (
                        <>
                          {visibleWeeks.map((w, idx) => (
                            <div
                              key={w.weekKey}
                              style={{
                                left: `${(idx / visibleWeekCount) * 100}%`,
                              }}
                              className="pointer-events-none absolute inset-y-0 border-l border-[#F6F4EE] first:border-l-0 dark:border-zinc-800/35"
                            />
                          ))}
                          {visibleMonthSpans.map((ms) => (
                            <div
                              key={`mdiv-${ms.startCol}`}
                              style={{
                                left: `${((ms.startCol - 1) / visibleWeekCount) * 100}%`,
                              }}
                              className="pointer-events-none absolute inset-y-0 border-l border-[#E6E3DA] first:border-l-0 dark:border-zinc-800/80"
                            />
                          ))}
                          {/* Soft current week vertical highlight */}
                          {currentWeekNumberInYear &&
                            currentWeekNumberInYear >= activePeriod.startWeek &&
                            currentWeekNumberInYear <= activePeriod.endWeek && (
                              <div
                                style={{
                                  left: `${((currentWeekNumberInYear - activePeriod.startWeek) / visibleWeekCount) * 100}%`,
                                  width: `${(1 / visibleWeekCount) * 100}%`,
                                }}
                                className="pointer-events-none absolute inset-y-0 bg-zinc-900/[0.05] dark:bg-zinc-100/[0.07]"
                              />
                            )}
                        </>
                      )}

                      {/* Continuous stage-colored bars (NO text label inside; continuity arrows when clipped) */}
                      {packed.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => onOpenProjectBatch(project)}
                          className="absolute inset-y-2 left-2 flex items-center text-[11px] text-zinc-400 hover:text-[#8C5A32] dark:text-zinc-600 dark:hover:text-[#D59B69] cursor-pointer"
                        >
                          Sin lotes en este período · clic para planificar
                        </button>
                      ) : (
                        packed.map((batch) => {
                          const leftPct = isDayMode
                            ? (batch.offsetDays / visibleDayCount) * 100
                            : ((batch.semanaInicio - activePeriod.startWeek) /
                                visibleWeekCount) *
                              100;
                          const widthPct = isDayMode
                            ? (batch.spanDays / visibleDayCount) * 100
                            : ((batch.semanaFin - batch.semanaInicio + 1) /
                                visibleWeekCount) *
                              100;
                          const stageMeta =
                            PROJECT_WEEKLY_STAGE_META[batch.etapa];
                          const stageHex = stageMeta?.hex ?? '#0284C7';
                          const topPx = 7 + batch.lane * laneHeight;
                          const origBatch: ProjectWeeklyBatch = {
                            ...batch,
                            semanaInicio: batch.originalStart,
                            semanaFin: batch.originalEnd,
                          };
                          const showContinuesText = isDayMode
                            ? batch.spanDays >= 3
                            : batch.semanaFin - batch.semanaInicio + 1 >= 3;

                          const radiusClass =
                            batch.continuesFromPrev && batch.continuesToNext
                              ? 'rounded-none'
                              : batch.continuesFromPrev
                                ? 'rounded-l-none rounded-r-md'
                                : batch.continuesToNext
                                  ? 'rounded-l-md rounded-r-none'
                                  : 'rounded-md';

                          const edgeStyle: CSSProperties = {
                            left: batch.continuesFromPrev
                              ? `${leftPct}%`
                              : `calc(${leftPct}% + 2px)`,
                            width:
                              batch.continuesFromPrev && batch.continuesToNext
                                ? `${widthPct}%`
                                : batch.continuesFromPrev ||
                                    batch.continuesToNext
                                  ? `calc(${widthPct}% - 2px)`
                                  : `calc(${widthPct}% - 4px)`,
                            top: topPx,
                            height: 20,
                            backgroundColor: stageHex,
                            borderLeft: batch.continuesFromPrev
                              ? '2px dashed rgba(255,255,255,0.9)'
                              : undefined,
                            borderRight: batch.continuesToNext
                              ? '2px dashed rgba(255,255,255,0.9)'
                              : undefined,
                          };

                          return (
                            <button
                              key={`${batch.batchId}-${batch.year}`}
                              type="button"
                              aria-label={`${project.nombre} — ${batch.etapa} (S${String(batch.originalStart).padStart(2, '0')}–S${String(batch.originalEnd).padStart(2, '0')})`}
                              onClick={() =>
                                onOpenProjectBatch(project, batch.batchId)
                              }
                              onMouseMove={(e) =>
                                setTooltip({
                                  x: e.clientX,
                                  y: e.clientY,
                                  project,
                                  batch: origBatch,
                                  continuesFromPrev: batch.continuesFromPrev,
                                  continuesToNext: batch.continuesToNext,
                                })
                              }
                              onMouseLeave={() => setTooltip(null)}
                              style={edgeStyle}
                              className={`absolute flex items-center justify-between overflow-hidden px-1 text-white shadow-2xs transition-all hover:brightness-110 hover:shadow-sm cursor-pointer ${radiusClass}`}
                            >
                              {batch.continuesFromPrev ? (
                                <span
                                  aria-hidden="true"
                                  className="inline-flex items-center gap-0.5 rounded-xs bg-black/20 px-1 text-[9px] font-bold leading-none text-white"
                                >
                                  <span>→</span>
                                  {showContinuesText && <span>continúa</span>}
                                </span>
                              ) : (
                                <span />
                              )}
                              {batch.continuesToNext && (
                                <span
                                  aria-hidden="true"
                                  className="inline-flex items-center gap-0.5 rounded-xs bg-black/20 px-1 text-[9px] font-bold leading-none text-white"
                                >
                                  {showContinuesText && <span>continúa</span>}
                                  <span>→</span>
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Hover Tooltip */}
      {tooltip &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              left: Math.min(window.innerWidth - 290, tooltip.x + 14),
              top: Math.max(12, tooltip.y - 12),
            }}
            className="pointer-events-none fixed z-[10100] w-68 rounded-xl border border-[#DCDAD3] bg-white p-3 text-left text-[11px] shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="min-w-0">
              <p className="truncate font-bold text-zinc-900 dark:text-zinc-100">
                {tooltip.project.nombre}
              </p>
              <p className="truncate font-mono text-[10px] text-zinc-400">
                {tooltip.project.idProyecto}
                {tooltip.project.ubicacion
                  ? ` · ${tooltip.project.ubicacion}`
                  : ''}
              </p>
            </div>
            <div className="mt-2 space-y-1 border-t border-[#ECEAE3] pt-2 text-[10.5px] dark:border-zinc-800">
              <p className="flex items-center gap-1.5 text-zinc-900 dark:text-zinc-100">
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs"
                  style={{
                    backgroundColor:
                      PROJECT_WEEKLY_STAGE_META[tooltip.batch.etapa]?.hex,
                  }}
                />
                <strong>{tooltip.batch.etapa}</strong>
              </p>
              <p className="text-zinc-600 dark:text-zinc-400">
                <strong>Semanas:</strong> S
                {String(tooltip.batch.semanaInicio).padStart(2, '0')}–S
                {String(tooltip.batch.semanaFin).padStart(2, '0')} (
                {tooltip.batch.year})
              </p>
              {tooltip.batch.fechaInicio && tooltip.batch.fechaFin ? (
                <p className="text-zinc-600 dark:text-zinc-400">
                  <strong>Fechas:</strong>{' '}
                  {formatDateSpanish(tooltip.batch.fechaInicio)} –{' '}
                  {formatDateSpanish(tooltip.batch.fechaFin)}
                </p>
              ) : tooltip.batch.fechaExacta ? (
                <p className="text-zinc-600 dark:text-zinc-400">
                  <strong>Fecha exacta:</strong>{' '}
                  {formatDateSpanish(tooltip.batch.fechaExacta)}
                </p>
              ) : null}
              {tooltip.batch.nota && (
                <p className="text-zinc-600 dark:text-zinc-400">
                  <strong>Nota:</strong> {tooltip.batch.nota}
                </p>
              )}
              {(tooltip.continuesFromPrev || tooltip.continuesToNext) && (
                <p className="pt-0.5 text-[10px] font-semibold text-[#8C5A32] dark:text-[#D59B69]">
                  {tooltip.continuesFromPrev && tooltip.continuesToNext
                    ? '→ Continúa desde período anterior y en el siguiente →'
                    : tooltip.continuesFromPrev
                      ? '→ Continúa desde período anterior'
                      : 'Continúa en el siguiente período →'}
                </p>
              )}
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
