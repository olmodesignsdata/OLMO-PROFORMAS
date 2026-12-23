import {
  CalendarPlus2,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ProjectRecord,
  ProjectWeeklyBatch,
  ProjectWeeklyStage,
  ProjectWeeklyStatus,
} from '../types/proforma';
import { formatDateSpanish } from '../utils/formatters';
import {
  applyBatchUpdateWithCascade,
  buildIsoCalendarMonths,
  buildIsoWeeksForYear,
  DEFAULT_SCHEDULE_PLAN_TEMPLATES,
  DEFAULT_SCHEDULE_YEAR,
  diffUtcDays,
  generateBatchId,
  generateChainedScheduleBatches,
  getCurrentIsoWeekKey,
  getIsoWeekFromDate,
  getNextMondayIsoDate,
  getSubsequentBatchesForCascade,
  PROJECT_WEEKLY_STAGE_META,
  PROJECT_WEEKLY_STAGES,
  resolveBatchDateBounds,
  resolveProjectColor,
} from '../utils/projectsCloudSync';
import { exportProjectSchedulePdf } from '../utils/schedulePdfExporter';

export const WEEKLY_STATUS_META: Record<
  ProjectWeeklyStatus,
  {
    label: string;
    short: string;
    hex: string;
    dayClass: string;
    cellClass: string;
    badgeClass: string;
  }
> = {
  planned: {
    label: 'Planificada',
    short: 'PL',
    hex: '#0284C7',
    dayClass: 'bg-sky-100/90 text-sky-950 dark:bg-sky-900/55 dark:text-sky-100',
    cellClass:
      'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200',
    badgeClass:
      'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200',
  },
  in_progress: {
    label: 'En curso',
    short: 'EC',
    hex: '#D97706',
    dayClass:
      'bg-amber-100/90 text-amber-950 dark:bg-amber-900/55 dark:text-amber-100',
    cellClass:
      'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
    badgeClass:
      'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
  },
  done: {
    label: 'Completada',
    short: 'OK',
    hex: '#059669',
    dayClass:
      'bg-emerald-100/90 text-emerald-950 dark:bg-emerald-900/55 dark:text-emerald-100',
    cellClass:
      'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
    badgeClass:
      'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
  },
  delayed: {
    label: 'Con retraso',
    short: 'RT',
    hex: '#E11D48',
    dayClass:
      'bg-rose-100/90 text-rose-950 dark:bg-rose-900/55 dark:text-rose-100',
    cellClass:
      'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200',
    badgeClass:
      'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200',
  },
};

const DAY_HEADERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export interface ProjectAnnualCalendarProps {
  project: ProjectRecord;
  selectedYear: number;
  onChangeYear: (year: number) => void;
  isSaving: boolean;
  initialBatchId?: string | null;
  onSaveBatch: (batch: ProjectWeeklyBatch) => Promise<boolean>;
  onDeleteBatch: (batchId: string) => Promise<boolean>;
  onReplaceBatches: (batches: ProjectWeeklyBatch[]) => Promise<boolean>;
  onClearSchedule?: () => Promise<boolean>;
  onNotify?: (text: string, isError?: boolean) => void;
}

export function ProjectAnnualCalendar({
  project,
  selectedYear,
  onChangeYear,
  isSaving,
  initialBatchId,
  onSaveBatch,
  onDeleteBatch,
  onReplaceBatches,
  onClearSchedule,
  onNotify,
}: ProjectAnnualCalendarProps) {
  const currentIso = useMemo(() => getCurrentIsoWeekKey(), []);
  const isoWeeks = useMemo(
    () => buildIsoWeeksForYear(selectedYear),
    [selectedYear]
  );
  const calendarMonths = useMemo(
    () => buildIsoCalendarMonths(selectedYear),
    [selectedYear]
  );

  const yearBatches = useMemo(
    () =>
      (project.seguimiento.lotesSemanales ?? [])
        .filter((b) => b.year === selectedYear)
        .sort((a, b) =>
          a.semanaInicio !== b.semanaInicio
            ? a.semanaInicio - b.semanaInicio
            : (PROJECT_WEEKLY_STAGE_META[a.etapa]?.order ?? 99) -
              (PROJECT_WEEKLY_STAGE_META[b.etapa]?.order ?? 99)
        ),
    [project.seguimiento.lotesSemanales, selectedYear]
  );

  const projectColor = resolveProjectColor(project, 0);

  // Selected batch (for whole-group edit/delete) OR range for creating new batch
  const [editingBatchId, setEditingBatchId] = useState<string | null>(
    initialBatchId ?? null
  );
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [rangeStart, setRangeStart] = useState<number>(1);
  const [rangeEnd, setRangeEnd] = useState<number>(1);
  const [etapaDraft, setEtapaDraft] =
    useState<ProjectWeeklyStage>('Toma de medidas');
  const [fechaInicioDraft, setFechaInicioDraft] = useState<string>(
    () => isoWeeks[0]?.startDate ?? ''
  );
  const [fechaFinDraft, setFechaFinDraft] = useState<string>(
    () => isoWeeks[0]?.endDate ?? ''
  );
  const [fechaExactaDraft, setFechaExactaDraft] = useState<string>('');
  const [notaDraft, setNotaDraft] = useState<string>('');
  const [pendingShortenCascade, setPendingShortenCascade] = useState<{
    updatedBatch: ProjectWeeklyBatch;
    deltaDays: number;
    subsequentCount: number;
  } | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<number | null>(null);
  const anchorWeekRef = useRef<number>(1);

  // Automatic schedule generator state
  const isWon = (project.seguimiento.estadoVenta ?? 'Sin asignar') === 'Venta ganada';
  const totalExistingBatches = (project.seguimiento.lotesSemanales ?? []).length;
  const [showAutoGenerator, setShowAutoGenerator] = useState<boolean>(
    () => totalExistingBatches === 0 || isWon
  );
  const [planStartDate, setPlanStartDate] = useState<string>(() => {
    const firstExisting = [...(project.seguimiento.lotesSemanales ?? [])].sort(
      (a, b) => (a.year !== b.year ? a.year - b.year : a.semanaInicio - b.semanaInicio)
    )[0];
    if (firstExisting?.fechaInicio) return firstExisting.fechaInicio;
    const defaultWeeks = buildIsoWeeksForYear(selectedYear);
    return defaultWeeks[0]?.startDate ?? `${selectedYear}-01-04`;
  });
  const [planStageWeeks, setPlanStageWeeks] = useState<
    Record<ProjectWeeklyStage, number>
  >(() => {
    const map = {} as Record<ProjectWeeklyStage, number>;
    DEFAULT_SCHEDULE_PLAN_TEMPLATES.forEach((tpl) => {
      map[tpl.etapa] = tpl.defaultWeeks;
    });
    return map;
  });
  const [confirmOverwritePlan, setConfirmOverwritePlan] = useState(false);

  const snappedStart = useMemo(
    () => getNextMondayIsoDate(planStartDate),
    [planStartDate]
  );

  const planPreview = useMemo(() => {
    const ordered = DEFAULT_SCHEDULE_PLAN_TEMPLATES.map((tpl) => ({
      etapa: tpl.etapa,
      weeks: Math.max(0, Math.min(52, Math.round(Number(planStageWeeks[tpl.etapa]) || 0))),
    }));
    return generateChainedScheduleBatches(planStartDate, ordered);
  }, [planStartDate, planStageWeeks]);

  const handleResetPlanDefaults = () => {
    const map = {} as Record<ProjectWeeklyStage, number>;
    DEFAULT_SCHEDULE_PLAN_TEMPLATES.forEach((tpl) => {
      map[tpl.etapa] = tpl.defaultWeeks;
    });
    setPlanStageWeeks(map);
    setConfirmOverwritePlan(false);
  };

  const handleGenerateSchedule = async () => {
    if (!planPreview || planPreview.batches.length === 0) {
      onNotify?.(
        'Ingresa una fecha de planificación válida y al menos 1 semana en alguna etapa.',
        true
      );
      return;
    }
    if (totalExistingBatches > 0 && !confirmOverwritePlan) {
      setConfirmOverwritePlan(true);
      return;
    }
    setConfirmOverwritePlan(false);
    const ok = await onReplaceBatches(planPreview.batches);
    if (ok) {
      if (planPreview.startYear !== selectedYear) {
        onChangeYear(planPreview.startYear);
      }
      setEditingBatchId(null);
      setShowAutoGenerator(false);
      onNotify?.(
        `Cronograma creado (${planPreview.totalWeeks} semanas desde el lunes ${formatDateSpanish(planPreview.startMonday)}, ${planPreview.batches.length} lotes) y guardado en Seguimiento_JSON.`
      );
    }
  };

  const syncDatesFromWeeks = (
    startWk: number,
    endWk: number,
    weeksList = isoWeeks
  ) => {
    const startObj = weeksList.find((w) => w.weekNumber === startWk);
    const endObj = weeksList.find((w) => w.weekNumber === endWk);
    if (startObj) setFechaInicioDraft(startObj.startDate);
    if (endObj) setFechaFinDraft(endObj.endDate);
  };

  const selectBatchForEdit = (batch: ProjectWeeklyBatch) => {
    setEditingBatchId(batch.batchId);
    setRangeStart(batch.semanaInicio);
    setRangeEnd(batch.semanaFin);
    setEtapaDraft(batch.etapa);
    const targetWeeks =
      batch.year === selectedYear ? isoWeeks : buildIsoWeeksForYear(batch.year);
    const startFallback =
      targetWeeks.find((w) => w.weekNumber === batch.semanaInicio)?.startDate ??
      '';
    const endFallback =
      targetWeeks.find((w) => w.weekNumber === batch.semanaFin)?.endDate ?? '';
    setFechaInicioDraft(batch.fechaInicio ?? startFallback);
    setFechaFinDraft(batch.fechaFin ?? endFallback);
    setFechaExactaDraft(batch.fechaExacta ?? '');
    setNotaDraft(batch.nota ?? '');
  };

  const resetToNewBatch = (start = 1, end = start) => {
    const lo = Math.max(1, Math.min(start, end));
    const hi = Math.min(52, Math.max(start, end));
    setEditingBatchId(null);
    setRangeStart(lo);
    setRangeEnd(hi);
    syncDatesFromWeeks(lo, hi);
    setFechaExactaDraft('');
    setNotaDraft('');
  };

  const handleFechaInicioChange = (nextDate: string) => {
    setFechaInicioDraft(nextDate);
    const iso = getIsoWeekFromDate(nextDate);
    if (!iso) return;
    if (iso.year !== selectedYear) {
      onChangeYear(iso.year);
    }
    const startWk = iso.weekNumber;
    setRangeStart(startWk);
    if (fechaFinDraft) {
      const endIso = getIsoWeekFromDate(fechaFinDraft);
      if (endIso && endIso.year === iso.year && endIso.weekNumber >= startWk) {
        setRangeEnd(endIso.weekNumber);
        return;
      }
    }
    setRangeEnd(startWk);
    const endIsoObj = buildIsoWeeksForYear(iso.year).find(
      (w) => w.weekNumber === startWk
    );
    if (endIsoObj && (!fechaFinDraft || fechaFinDraft < nextDate)) {
      setFechaFinDraft(endIsoObj.endDate);
    }
  };

  const handleFechaFinChange = (nextDate: string) => {
    setFechaFinDraft(nextDate);
    const iso = getIsoWeekFromDate(nextDate);
    if (!iso) return;
    if (iso.year === selectedYear) {
      const endWk = iso.weekNumber;
      if (endWk < rangeStart) {
        setRangeStart(endWk);
        setRangeEnd(rangeStart);
      } else {
        setRangeEnd(endWk);
      }
    } else if (!fechaInicioDraft) {
      onChangeYear(iso.year);
      setRangeStart(iso.weekNumber);
      setRangeEnd(iso.weekNumber);
    } else {
      const startIso = getIsoWeekFromDate(fechaInicioDraft);
      if (startIso && startIso.year === selectedYear && iso.year > selectedYear) {
        setRangeEnd(52);
      }
    }
  };

  useEffect(() => {
    if (!initialBatchId) return;
    const found = (project.seguimiento.lotesSemanales ?? []).find(
      (b) => b.batchId === initialBatchId
    );
    if (found) {
      if (found.year !== selectedYear) {
        onChangeYear(found.year);
      }
      selectBatchForEdit(found);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialBatchId, project.idProyecto]);

  useEffect(() => {
    if (!isDragging) return;
    const stopDrag = () => {
      setIsDragging(false);
      dragStartRef.current = null;
    };
    window.addEventListener('mouseup', stopDrag);
    return () => window.removeEventListener('mouseup', stopDrag);
  }, [isDragging]);

  // Map each week number -> batch(es) covering that week
  const weekBatchMap = useMemo(() => {
    const map = new Map<number, ProjectWeeklyBatch[]>();
    yearBatches.forEach((b) => {
      for (let w = b.semanaInicio; w <= b.semanaFin; w++) {
        const list = map.get(w) ?? [];
        list.push(b);
        map.set(w, list);
      }
    });
    return map;
  }, [yearBatches]);

  const handleWeekMouseDown = (weekNumber: number, isShift: boolean) => {
    const clamped = Math.min(52, Math.max(1, weekNumber));
    const covering = weekBatchMap.get(clamped) ?? [];

    // Clicking a week inside an existing batch (without Shift) opens the ENTIRE batch for editing
    if (!isShift && covering.length > 0 && !dragStartRef.current) {
      selectBatchForEdit(covering[0]);
      anchorWeekRef.current = covering[0].semanaInicio;
      return;
    }

    if (isShift) {
      setEditingBatchId(null);
      const lo = Math.max(1, Math.min(anchorWeekRef.current, clamped));
      const hi = Math.min(52, Math.max(anchorWeekRef.current, clamped));
      setRangeStart(lo);
      setRangeEnd(hi);
      syncDatesFromWeeks(lo, hi);
      return;
    }

    setEditingBatchId(null);
    dragStartRef.current = clamped;
    anchorWeekRef.current = clamped;
    setIsDragging(true);
    setRangeStart(clamped);
    setRangeEnd(clamped);
    syncDatesFromWeeks(clamped, clamped);
  };

  const handleWeekMouseEnter = (weekNumber: number) => {
    if (!isDragging || dragStartRef.current === null) return;
    const clamped = Math.min(52, Math.max(1, weekNumber));
    const lo = Math.max(1, Math.min(dragStartRef.current, clamped));
    const hi = Math.min(52, Math.max(dragStartRef.current, clamped));
    setEditingBatchId(null);
    setRangeStart(lo);
    setRangeEnd(hi);
    syncDatesFromWeeks(lo, hi);
  };

  const handleSubmitBatch = async (e: FormEvent) => {
    e.preventDefault();
    const lo = Math.max(1, Math.min(rangeStart, rangeEnd));
    const hi = Math.min(52, Math.max(rangeStart, rangeEnd));
    const batch: ProjectWeeklyBatch = {
      batchId: editingBatchId || generateBatchId(),
      year: selectedYear,
      etapa: etapaDraft,
      semanaInicio: lo,
      semanaFin: hi,
      ...(fechaInicioDraft.trim()
        ? { fechaInicio: fechaInicioDraft.trim().slice(0, 10) }
        : {}),
      ...(fechaFinDraft.trim()
        ? { fechaFin: fechaFinDraft.trim().slice(0, 10) }
        : {}),
      ...(fechaExactaDraft.trim()
        ? { fechaExacta: fechaExactaDraft.trim().slice(0, 10) }
        : {}),
      ...(notaDraft.trim() ? { nota: notaDraft.trim() } : {}),
      updatedAt: new Date().toISOString(),
    };

    const allBatches = project.seguimiento.lotesSemanales ?? [];
    const originalBatch = editingBatchId
      ? allBatches.find((b) => b.batchId === editingBatchId)
      : undefined;

    if (originalBatch) {
      const origBounds = resolveBatchDateBounds(originalBatch);
      const newBounds = resolveBatchDateBounds(batch);
      const deltaDays = diffUtcDays(origBounds.endDate, newBounds.endDate);
      const subsequent = getSubsequentBatchesForCascade(
        allBatches,
        originalBatch
      );

      if (deltaDays > 0 && subsequent.length > 0) {
        const cascade = applyBatchUpdateWithCascade(
          allBatches,
          batch,
          'auto_push'
        );
        const ok = await onReplaceBatches(cascade.nextBatches);
        if (ok) {
          onNotify?.(
            `Lote extendido (+${deltaDays} ${deltaDays === 1 ? 'día' : 'días'}). ${cascade.shiftedCount} ${cascade.shiftedCount === 1 ? 'lote posterior se recorrió' : 'lotes posteriores se recorrieron'} automáticamente hacia adelante.`
          );
        }
        return;
      }

      if (deltaDays < 0 && subsequent.length > 0) {
        setPendingShortenCascade({
          updatedBatch: batch,
          deltaDays,
          subsequentCount: subsequent.length,
        });
        return;
      }
    }

    const ok = await onSaveBatch(batch);
    if (ok && !editingBatchId) {
      setEditingBatchId(batch.batchId);
    }
  };

  const handleConfirmShortenCascade = async (pullBack: boolean) => {
    if (!pendingShortenCascade) return;
    const { updatedBatch, deltaDays } = pendingShortenCascade;
    setPendingShortenCascade(null);
    const allBatches = project.seguimiento.lotesSemanales ?? [];
    const cascade = applyBatchUpdateWithCascade(
      allBatches,
      updatedBatch,
      pullBack ? 'pull_back' : 'only_this'
    );
    const ok = await onReplaceBatches(cascade.nextBatches);
    if (ok) {
      const absDays = Math.abs(deltaDays);
      if (pullBack) {
        onNotify?.(
          `Lote acortado (-${absDays} ${absDays === 1 ? 'día' : 'días'}). ${cascade.shiftedCount} ${cascade.shiftedCount === 1 ? 'lote posterior se trajo' : 'lotes posteriores se trajeron'} hacia atrás para cerrar el hueco.`
        );
      } else {
        onNotify?.(
          `Lote acortado (-${absDays} ${absDays === 1 ? 'día' : 'días'}). Los lotes posteriores conservaron sus fechas.`
        );
      }
    }
  };

  const handleDeleteCurrentBatch = async () => {
    if (!editingBatchId) return;
    const ok = await onDeleteBatch(editingBatchId);
    if (ok) resetToNewBatch(rangeStart, rangeEnd);
  };

  const handleDownloadPdf = () => {
    try {
      exportProjectSchedulePdf(project, selectedYear);
      onNotify?.(`PDF descargado: cronograma de "${project.nombre}" (${selectedYear}).`);
    } catch (err) {
      onNotify?.(
        `No se pudo generar el PDF (${err instanceof Error ? err.message : 'Error desconocido'}).`,
        true
      );
    }
  };

  const yearOptions = Array.from(
    new Set([2026, DEFAULT_SCHEDULE_YEAR, 2028, 2029, currentIso.year])
  ).sort((a, b) => a - b);

  const rangeLabel =
    rangeStart === rangeEnd
      ? `S${String(rangeStart).padStart(2, '0')}`
      : `S${String(rangeStart).padStart(2, '0')}–S${String(rangeEnd).padStart(2, '0')}`;

  return (
    <div className="space-y-4 select-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-1.5 font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            <CalendarRange className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
            <span>Planificación por Lotes — {selectedYear}</span>
          </h3>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Arrastra semanas vacías para crear un lote continuo, o haz clic sobre una semana pintada para editar o eliminar todo su lote en grupo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="project-cal-year"
              className="text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              Año:
            </label>
            <select
              id="project-cal-year"
              value={selectedYear}
              onChange={(e) => onChangeYear(Number(e.target.value))}
              className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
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
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1A1A1A] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Descargar PDF del proyecto</span>
          </button>
        </div>
      </div>

      {/* Stage Legend (10 OLMO execution stages) */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-[#FAF9F6] px-3 py-2 text-[10.5px] text-zinc-600 dark:bg-zinc-950/60 dark:text-zinc-400">
        {PROJECT_WEEKLY_STAGES.map((st) => {
          const meta = PROJECT_WEEKLY_STAGE_META[st];
          return (
            <span key={st} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-xs"
                style={{ backgroundColor: meta.hex }}
              />
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                {meta.label}
              </span>
            </span>
          );
        })}
      </div>

      {/* Automatic 10-Stage Schedule Generator */}
      <section className="select-text overflow-hidden rounded-xl border border-[#D8CBB8] bg-[#FCF9F4] dark:border-zinc-700 dark:bg-zinc-950/70">
        <button
          type="button"
          onClick={() => {
            setShowAutoGenerator((prev) => !prev);
            setConfirmOverwritePlan(false);
          }}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[#F5EFE5]/80 dark:hover:bg-zinc-900/60 cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#8C5A32]/12 text-[#8C5A32] dark:bg-[#C68B59]/20 dark:text-[#D59B69]">
              <CalendarPlus2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="font-display text-xs font-bold text-zinc-900 dark:text-zinc-100">
                Generador automático de cronograma (10 etapas)
              </p>
              <p className="text-[10.5px] text-zinc-600 dark:text-zinc-400">
                Elige la fecha de planificación/inicio; si no es lunes se ajusta al lunes siguiente para encadenar semanas ISO completas.
              </p>
            </div>
          </div>
          {showAutoGenerator ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-zinc-500" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />
          )}
        </button>

        {showAutoGenerator && (
          <div className="space-y-3 border-t border-[#E6DACA] px-4 py-3.5 dark:border-zinc-800">
            {!isWon && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                Este proyecto aún está como <strong>{project.seguimiento.estadoVenta ?? 'Sin asignar'}</strong>. Puedes generar y guardar su cronograma aquí mismo, pero recuerda marcarlo como <strong>Venta ganada</strong> para verlo en el Cronograma Anual general.
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
              <div className="sm:col-span-5">
                <label
                  htmlFor="auto-plan-start-date"
                  className="mb-1 block text-[11px] font-semibold text-zinc-800 dark:text-zinc-200"
                >
                  Fecha de planificación / inicio
                </label>
                <input
                  id="auto-plan-start-date"
                  type="date"
                  value={planStartDate}
                  onChange={(e) => {
                    setPlanStartDate(e.target.value);
                    setConfirmOverwritePlan(false);
                  }}
                  className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div className="sm:col-span-7">
                {snappedStart ? (
                  <div className="rounded-md border border-[#E6DACA] bg-white px-3 py-1.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-900">
                    {snappedStart.wasAdjusted ? (
                      <span className="text-zinc-700 dark:text-zinc-300">
                        Elegiste <strong className="capitalize">{snappedStart.dayNameEs}</strong> — se ajustará al lunes siguiente:{' '}
                        <strong className="font-mono text-[#8C5A32] dark:text-[#D59B69]">
                          {formatDateSpanish(snappedStart.adjustedDate)} ({snappedStart.startWeekCode} · {snappedStart.startYear})
                        </strong>
                      </span>
                    ) : (
                      <span className="text-zinc-700 dark:text-zinc-300">
                        Inicio en lunes:{' '}
                        <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                          {formatDateSpanish(snappedStart.adjustedDate)} ({snappedStart.startWeekCode} · {snappedStart.startYear})
                        </strong>
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400">
                    Selecciona una fecha válida para calcular las semanas.
                  </p>
                )}
              </div>
            </div>

            {/* Editable 10-stage duration list */}
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {DEFAULT_SCHEDULE_PLAN_TEMPLATES.map((tpl, idx) => {
                const meta = PROJECT_WEEKLY_STAGE_META[tpl.etapa];
                return (
                  <div
                    key={tpl.etapa}
                    className="flex items-center justify-between gap-2 rounded-md border border-[#EAE4D9] bg-white px-2.5 py-1.5 text-[11px] dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-xs"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                        {idx + 1}. {tpl.etapa}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={52}
                        aria-label={`Semanas para ${tpl.etapa}`}
                        value={planStageWeeks[tpl.etapa] ?? tpl.defaultWeeks}
                        onChange={(e) => {
                          const raw = Math.max(
                            0,
                            Math.min(52, Math.round(Number(e.target.value) || 0))
                          );
                          setPlanStageWeeks((prev) => ({
                            ...prev,
                            [tpl.etapa]: raw,
                          }));
                          setConfirmOverwritePlan(false);
                        }}
                        className="w-12 rounded border border-[#DCDAD3] bg-[#FAF9F6] px-1.5 py-0.5 text-center font-mono text-[11px] font-bold text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                      <span className="text-[10px] text-zinc-500">sem</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Summary & CTA */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                <span>
                  Total:{' '}
                  <strong className="font-mono text-zinc-900 dark:text-zinc-100">
                    {planPreview?.totalWeeks ?? 0} semanas
                  </strong>
                </span>
                {planPreview && planPreview.totalWeeks > 0 && (
                  <span>
                    Fin estimado:{' '}
                    <strong className="font-mono text-zinc-900 dark:text-zinc-100">
                      {formatDateSpanish(planPreview.endDate)}
                    </strong>
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleResetPlanDefaults}
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restaurar valores OLMO</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {confirmOverwritePlan && (
                  <button
                    type="button"
                    onClick={() => setConfirmOverwritePlan(false)}
                    className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                  >
                    Cancelar
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSaving || !planPreview || planPreview.batches.length === 0}
                  onClick={() => void handleGenerateSchedule()}
                  className={`inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer ${
                    confirmOverwritePlan
                      ? 'bg-rose-700 hover:bg-rose-800'
                      : 'bg-[#1A1A1A] hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white'
                  }`}
                >
                  <CalendarPlus2 className="h-3.5 w-3.5" />
                  <span>
                    {confirmOverwritePlan
                      ? `Confirmar (reemplazar ${totalExistingBatches} lotes)`
                      : 'Crear cronograma'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Batch Editor Form (create new batch OR edit/delete entire existing batch) */}
      <form
        onSubmit={(e) => void handleSubmitBatch(e)}
        className={`select-text space-y-3 rounded-xl border p-4 transition-colors ${
          editingBatchId
            ? 'border-[#8C5A32]/50 bg-[#FAF6F1] dark:border-[#D59B69]/40 dark:bg-zinc-950/80'
            : 'border-[#E3E1DA] bg-[#FAF9F6] dark:border-zinc-800 dark:bg-zinc-950/60'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {editingBatchId ? (
              <Edit3 className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
            ) : (
              <Plus className="h-4 w-4 text-zinc-500" />
            )}
            <div>
              <p className="font-display text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {editingBatchId
                  ? `Editando lote continuo (${rangeLabel})`
                  : `Nuevo lote continuo (${rangeLabel})`}
              </p>
              <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                {editingBatchId
                  ? 'Los cambios se aplican a todo el bloque de semanas a la vez.'
                  : 'Elige Fecha de inicio y Fecha de fin (o arrastra en el calendario) para calcular las semanas ISO automáticamente.'}
              </p>
            </div>
          </div>

          {editingBatchId && (
            <button
              type="button"
              onClick={() => resetToNewBatch(rangeStart, rangeEnd)}
              className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
            >
              + Nuevo lote
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <label
              htmlFor="batch-etapa-select"
              className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Etapa de ejecución
            </label>
            <select
              id="batch-etapa-select"
              value={etapaDraft}
              onChange={(e) =>
                setEtapaDraft(e.target.value as ProjectWeeklyStage)
              }
              className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {PROJECT_WEEKLY_STAGES.map((st, idx) => (
                <option key={st} value={st}>
                  {idx + 1}. {st}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="batch-start-date"
              className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Fecha de inicio
            </label>
            <input
              id="batch-start-date"
              type="date"
              value={fechaInicioDraft}
              onChange={(e) => handleFechaInicioChange(e.target.value)}
              className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="batch-end-date"
              className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Fecha de fin
            </label>
            <input
              id="batch-end-date"
              type="date"
              value={fechaFinDraft}
              onChange={(e) => handleFechaFinChange(e.target.value)}
              className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-3">
            <label
              htmlFor="batch-from-select"
              className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Semana ISO inicio
            </label>
            <select
              id="batch-from-select"
              value={rangeStart}
              onChange={(e) => {
                const nextFrom = Number(e.target.value);
                const nextTo = nextFrom > rangeEnd ? nextFrom : rangeEnd;
                setRangeStart(nextFrom);
                setRangeEnd(nextTo);
                syncDatesFromWeeks(nextFrom, nextTo);
              }}
              className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 font-mono text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {isoWeeks.map((w) => (
                <option key={w.weekNumber} value={w.weekNumber}>
                  {w.weekCode} ({w.rangeLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="batch-to-select"
              className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Semana ISO fin
            </label>
            <select
              id="batch-to-select"
              value={rangeEnd}
              onChange={(e) => {
                const nextTo = Number(e.target.value);
                const nextFrom = nextTo < rangeStart ? nextTo : rangeStart;
                setRangeStart(nextFrom);
                setRangeEnd(nextTo);
                syncDatesFromWeeks(nextFrom, nextTo);
              }}
              className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 font-mono text-xs font-semibold text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {isoWeeks.map((w) => (
                <option key={w.weekNumber} value={w.weekNumber}>
                  {w.weekCode} ({w.rangeLabel})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="batch-exact-date"
              className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
            >
              Fecha exacta (ref. opcional)
            </label>
            <input
              id="batch-exact-date"
              type="date"
              value={fechaExactaDraft}
              onChange={(e) => setFechaExactaDraft(e.target.value)}
              className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div className="sm:col-span-3">
            <div className="rounded-md border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-[11px] dark:border-zinc-700 dark:bg-zinc-900">
              <span className="text-zinc-500 dark:text-zinc-400">Detectado: </span>
              <span className="font-mono font-bold text-[#8C5A32] dark:text-[#D59B69]">
                {rangeLabel} ({selectedYear})
              </span>
            </div>
          </div>
        </div>

        <div>
          <label
            htmlFor="batch-note-input"
            className="mb-1 block text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
          >
            Nota del lote
          </label>
          <input
            id="batch-note-input"
            type="text"
            value={notaDraft}
            onChange={(e) => setNotaDraft(e.target.value)}
            placeholder="Ej: Confirmación final de herrajes y despacho desde fábrica Italia..."
            className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {editingBatchId ? (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleDeleteCurrentBatch()}
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer dark:border-rose-800 dark:bg-zinc-900 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Eliminar todo el lote</span>
            </button>
          ) : (
            <span className="text-[11px] text-zinc-400">
              Se guarda como una barra continua en <span className="font-mono">Seguimiento_JSON</span>
            </span>
          )}
          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#8C5A32] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] disabled:opacity-50 cursor-pointer dark:bg-[#C68B59] dark:text-zinc-950"
          >
            <Check className="h-3.5 w-3.5" />
            <span>
              {editingBatchId
                ? `Actualizar lote (${rangeLabel})`
                : `Guardar lote (${rangeLabel})`}
            </span>
          </button>
        </div>
      </form>

      {/* Active Batches List (click any to edit/delete as a whole group) */}
      {yearBatches.length > 0 && (
        <div className="select-text space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
              Lotes programados en {selectedYear} ({yearBatches.length})
            </p>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setShowClearConfirm(true)}
              title="Vaciar únicamente los lotes y semanas del cronograma de este proyecto"
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70 cursor-pointer"
            >
              <Trash2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Limpiar cronograma</span>
            </button>
          </div>
          <div className="divide-y divide-[#EFECE5] rounded-xl border border-[#E5E4DF] bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {yearBatches.map((batch) => {
              const meta = PROJECT_WEEKLY_STAGE_META[batch.etapa];
              const isSelected = editingBatchId === batch.batchId;
              const label =
                batch.semanaInicio === batch.semanaFin
                  ? `S${String(batch.semanaInicio).padStart(2, '0')}`
                  : `S${String(batch.semanaInicio).padStart(2, '0')}–S${String(batch.semanaFin).padStart(2, '0')}`;
              return (
                <div
                  key={batch.batchId}
                  onClick={() => selectBatchForEdit(batch)}
                  className={`flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-xs transition-colors ${
                    isSelected
                      ? 'bg-[#FAF3EC] dark:bg-zinc-800/80'
                      : 'hover:bg-[#FAF9F6] dark:hover:bg-zinc-800/40'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span
                      className="inline-block h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: meta?.hex ?? projectColor }}
                    />
                    <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
                      {label}
                    </span>
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                      {batch.etapa}
                    </span>
                    {batch.fechaInicio && batch.fechaFin ? (
                      <span className="text-[11px] text-[#8C5A32] dark:text-[#D59B69] tabular-nums">
                        {formatDateSpanish(batch.fechaInicio)} –{' '}
                        {formatDateSpanish(batch.fechaFin)}
                      </span>
                    ) : batch.fechaExacta ? (
                      <span className="text-[11px] text-[#8C5A32] dark:text-[#D59B69] tabular-nums">
                        {formatDateSpanish(batch.fechaExacta)}
                      </span>
                    ) : null}
                    {batch.nota && (
                      <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        — {batch.nota}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void onDeleteBatch(batch.batchId);
                    }}
                    title="Eliminar todo este lote"
                    className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showClearConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-schedule-dialog-title"
          className="fixed inset-0 z-[10600] flex items-center justify-center bg-zinc-950/55 p-4 backdrop-blur-[2px]"
          onClick={() => {
            if (!isSaving) setShowClearConfirm(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E3E1DA] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="clear-schedule-dialog-title"
              className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100"
            >
              ¿Limpiar cronograma de este proyecto?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
              Se vaciarán únicamente todos los lotes y semanas programadas de{' '}
              <strong className="text-zinc-900 dark:text-zinc-100">
                {project.nombre}
              </strong>{' '}
              en <span className="font-mono">CONTROL_PROYECTOS</span>. El proyecto, sus proformas vinculadas, documentos PDF, acciones y notas se conservarán intactos.
            </p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setShowClearConfirm(false)}
                className="rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  void (async () => {
                    const ok = onClearSchedule
                      ? await onClearSchedule()
                      : await onReplaceBatches([]);
                    if (ok) {
                      setEditingBatchId(null);
                      setShowClearConfirm(false);
                      onNotify?.('Cronograma del proyecto vaciado correctamente.');
                    }
                  })();
                }}
                className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                Sí, limpiar cronograma
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 12-Month ISO Calendar Grid (clean borderless rows) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {calendarMonths.map((month) => (
          <div
            key={month.monthIndex}
            className="overflow-hidden rounded-xl border border-[#ECEAE3] bg-white dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between px-3 py-1.5 bg-[#FAF9F6] dark:bg-zinc-950/60">
              <span className="font-display text-xs font-bold text-zinc-900 dark:text-zinc-100">
                {month.name}
              </span>
              <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                {month.year}
              </span>
            </div>

            <table className="w-full table-fixed border-collapse text-center text-[10px]">
              <thead>
                <tr className="text-[9px] font-semibold uppercase text-zinc-400 dark:text-zinc-500">
                  <th className="w-8 py-1 font-mono text-[#8C5A32] dark:text-[#D59B69]">
                    S
                  </th>
                  {DAY_HEADERS.map((d, idx) => (
                    <th key={idx} className="py-1 font-medium">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {month.weeks.map((weekRow, wIdx) => {
                  const isSameYear = weekRow.isoYear === selectedYear;
                  const covering = isSameYear
                    ? weekBatchMap.get(weekRow.clampedWeekNumber) ?? []
                    : [];
                  const primaryBatch = covering[0];
                  const stageMeta = primaryBatch
                    ? PROJECT_WEEKLY_STAGE_META[primaryBatch.etapa]
                    : null;
                  const isCurrentWeek = weekRow.weekKey === currentIso.weekKey;
                  const isInDraftRange =
                    isSameYear &&
                    weekRow.clampedWeekNumber >= Math.min(rangeStart, rangeEnd) &&
                    weekRow.clampedWeekNumber <= Math.max(rangeStart, rangeEnd);

                  const tooltip = primaryBatch
                    ? `${weekRow.weekCode} · ${primaryBatch.etapa} (S${String(primaryBatch.semanaInicio).padStart(2, '0')}–S${String(primaryBatch.semanaFin).padStart(2, '0')})${
                        primaryBatch.fechaExacta
                          ? ` · ${formatDateSpanish(primaryBatch.fechaExacta)}`
                          : ''
                      }${primaryBatch.nota ? ` — ${primaryBatch.nota}` : ''}${
                        covering.length > 1
                          ? ` (+${covering.length - 1} lote(s) en paralelo)`
                          : ''
                      }`
                    : `${weekRow.weekCode} (${weekRow.isoYear}) · Clic o arrastra para crear lote`;

                  return (
                    <tr
                      key={`${month.monthIndex}-${wIdx}-${weekRow.weekKey}`}
                      onMouseDown={(e) => {
                        if (!isSameYear) return;
                        e.preventDefault();
                        handleWeekMouseDown(
                          weekRow.clampedWeekNumber,
                          e.shiftKey
                        );
                      }}
                      onMouseEnter={() => {
                        if (!isSameYear) return;
                        handleWeekMouseEnter(weekRow.clampedWeekNumber);
                      }}
                      title={tooltip}
                      className={`transition-colors ${
                        isSameYear ? 'cursor-pointer' : 'opacity-40'
                      } ${
                        isInDraftRange
                          ? 'relative z-10 ring-2 ring-inset ring-[#8C5A32] dark:ring-[#D59B69]'
                          : isCurrentWeek
                            ? 'ring-2 ring-inset ring-zinc-900 dark:ring-zinc-100'
                            : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                      }`}
                    >
                      <td
                        className={`py-1 font-mono text-[9.5px] font-bold tabular-nums ${
                          stageMeta
                            ? ''
                            : isCurrentWeek
                              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                              : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                        style={
                          stageMeta
                            ? {
                                backgroundColor: stageMeta.hex,
                                color: '#FFFFFF',
                              }
                            : undefined
                        }
                      >
                        {String(weekRow.weekNumber).padStart(2, '0')}
                      </td>
                      {weekRow.days.map((d) => (
                        <td
                          key={d.dateIso}
                          className={`py-1 tabular-nums ${
                            stageMeta && d.inMonth
                              ? stageMeta.dayClass
                              : stageMeta
                                ? `${stageMeta.dayClass} opacity-45`
                                : d.inMonth
                                  ? 'text-zinc-800 dark:text-zinc-200'
                                  : 'text-zinc-300 dark:text-zinc-600'
                          }`}
                        >
                          <span
                            className={
                              d.isToday
                                ? 'inline-flex h-4 w-4 items-center justify-center rounded-full bg-zinc-900 text-[9px] font-bold text-white dark:bg-zinc-100 dark:text-zinc-900'
                                : ''
                            }
                          >
                            {d.day}
                          </span>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {/* In-app Confirmation Modal when Shortening a Batch */}
      {pendingShortenCascade && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[220] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="space-y-1.5">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                ¿Traer hacia atrás los eventos posteriores?
              </h3>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                Acortaste este lote en{' '}
                <strong>
                  {Math.abs(pendingShortenCascade.deltaDays)}{' '}
                  {Math.abs(pendingShortenCascade.deltaDays) === 1
                    ? 'día'
                    : 'días'}
                </strong>
                . Hay{' '}
                <strong>
                  {pendingShortenCascade.subsequentCount}{' '}
                  {pendingShortenCascade.subsequentCount === 1
                    ? 'lote posterior'
                    : 'lotes posteriores'}
                </strong>{' '}
                en este proyecto. ¿Deseas recorrerlos hacia atrás conservando sus
                duraciones para cerrar el espacio?
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingShortenCascade(null)}
                className="rounded-lg border border-[#DCDAD3] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleConfirmShortenCascade(false)}
                className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 cursor-pointer"
              >
                Solo acortar este lote
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleConfirmShortenCascade(true)}
                className="rounded-lg bg-[#1A1A1A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
              >
                Sí, traer posteriores hacia atrás
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
