import {
  AlertTriangle,
  BellOff,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Edit3,
  Filter,
  Kanban,
  Loader2,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { PROFORMA_TYPE_OPTIONS } from '../data/defaults';
import {
  ProformaFollowUpData,
  ProformaFollowUpNote,
  ProformaFollowUpReminder,
  ProformaPipelineStage,
  ProformaType,
  ReminderNotifyFrequency,
  SavedProformaRecord,
} from '../types/proforma';
import {
  computeProformaTotals,
  formatDateSpanish,
  formatMoney,
  formatProformaNumberLabel,
} from '../utils/formatters';
import { getConnectionButtonClasses } from '../utils/connectionStyles';

export const PIPELINE_STAGES: ProformaPipelineStage[] = [
  'En proceso',
  'Cotizada',
  'Darle seguimiento',
  'Negociación',
  'Por ajustar',
  'Ganada',
  'Cerrada',
  'Version descartada',
];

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

export const REMINDER_FREQUENCY_LABELS: Record<ReminderNotifyFrequency, string> = {
  day_before: 'Día antes',
  same_day: 'Mismo día',
  never: 'Nunca',
};

export type ReminderStatusKind = 'overdue' | 'today' | 'upcoming' | 'completed';
export type FollowUpBellKind = 'overdue' | 'today' | 'day_before' | null;

export function getFollowUpReminderStatus(
  rem: ProformaFollowUpReminder,
  nowMs = Date.now()
): ReminderStatusKind {
  if (rem.completed) return 'completed';
  const dueDate = String(rem.dueDate ?? '').trim();
  if (!dueDate) return 'upcoming';

  const now = new Date(nowMs);
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;

  if (dueDate < todayStr) {
    return 'overdue';
  }
  if (dueDate === todayStr) {
    const dueTime = String(rem.dueTime ?? '').trim();
    if (dueTime) {
      const hh = String(now.getHours()).padStart(2, '0');
      const min = String(now.getMinutes()).padStart(2, '0');
      const nowTime = `${hh}:${min}`;
      if (dueTime <= nowTime) {
        return 'overdue';
      }
    }
    return 'today';
  }
  return 'upcoming';
}

export function shouldTriggerFollowUpBell(
  rem: ProformaFollowUpReminder,
  nowMs = Date.now()
): FollowUpBellKind {
  if (rem.completed) return null;
  const freq: ReminderNotifyFrequency = rem.notifyFrequency ?? 'same_day';
  if (freq === 'never') return null;

  const status = getFollowUpReminderStatus(rem, nowMs);
  if (status === 'overdue') return 'overdue';
  if (status === 'today') return 'today';

  if (freq === 'day_before') {
    const tomorrow = new Date(nowMs);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const yyyy = tomorrow.getFullYear();
    const mm = String(tomorrow.getMonth() + 1).padStart(2, '0');
    const dd = String(tomorrow.getDate()).padStart(2, '0');
    const tomorrowStr = `${yyyy}-${mm}-${dd}`;
    if (String(rem.dueDate ?? '').trim() === tomorrowStr) {
      return 'day_before';
    }
  }

  return null;
}

export function getProformaFollowUpData(
  rec: SavedProformaRecord
): ProformaFollowUpData {
  const seg = rec.data.seguimiento;
  const stage: ProformaPipelineStage =
    seg?.stage && PIPELINE_STAGES.includes(seg.stage) ? seg.stage : 'En proceso';
  return {
    stage,
    notes: Array.isArray(seg?.notes) ? seg.notes : [],
    reminders: Array.isArray(seg?.reminders) ? seg.reminders : [],
    isDefinitive: seg?.isDefinitive !== false,
    updatedAt: seg?.updatedAt,
  };
}

function normalizeTextKey(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function formatDateTimeEs(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('es-CR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getSeguimientoRecordKey(rec: SavedProformaRecord): string {
  return rec.consecutivo > 0 ? `num:${rec.consecutivo}` : `id:${rec.id}`;
}

interface SeguimientoTableProps {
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
  onOpenRecord?: (record: SavedProformaRecord) => void;
}

export function SeguimientoTable({
  remoteRecords,
  localRecords,
  hasAppsScriptUrl,
  isSyncingSheet,
  savingRecordKey,
  onSyncFromSheet,
  onGoToIntegration,
  onUpdateFollowUp,
  onOpenRecord,
}: SeguimientoTableProps) {
  const cardSurface =
    'rounded-xl border border-[#E3E1DA] bg-white shadow-[0_1px_3px_rgba(24,24,27,0.04)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none';
  const isSheetSyncReady = hasAppsScriptUrl;

  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');
  const [showNotifSection, setShowNotifSection] = useState(true);
  const [draggedKanbanKey, setDraggedKanbanKey] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<ProformaPipelineStage | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | ProformaPipelineStage>(
    'ALL'
  );
  const [selectedClients, setSelectedClients] = useState<string[]>([]);
  const [isClientMenuOpen, setIsClientMenuOpen] = useState(false);
  const clientMenuRef = useRef<HTMLDivElement | null>(null);
  const [projectFilter, setProjectFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'' | ProformaType>('');
  const [onlyPendingReminders, setOnlyPendingReminders] = useState(false);
  const [activeModalKey, setActiveModalKey] = useState<string | null>(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [newReminderText, setNewReminderText] = useState('');
  const [newReminderDate, setNewReminderDate] = useState('');
  const [newReminderTime, setNewReminderTime] = useState('');
  const [newReminderFrequency, setNewReminderFrequency] =
    useState<ReminderNotifyFrequency>('same_day');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [editingReminderText, setEditingReminderText] = useState('');
  const [editingReminderDate, setEditingReminderDate] = useState('');
  const [editingReminderTime, setEditingReminderTime] = useState('');

  // Formulario rápido de creación de recordatorio dentro de Notificaciones y Recordatorios
  const [quickRemRecordKey, setQuickRemRecordKey] = useState('');
  const [quickRemText, setQuickRemText] = useState('');
  const [quickRemDate, setQuickRemDate] = useState('');
  const [quickRemTime, setQuickRemTime] = useState('');
  const [quickRemFreq, setQuickRemFreq] =
    useState<ReminderNotifyFrequency>('same_day');

  useEffect(() => {
    if (!isClientMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        clientMenuRef.current &&
        !clientMenuRef.current.contains(event.target as Node)
      ) {
        setIsClientMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isClientMenuOpen]);

  // Fuente conectada a las proformas cargadas desde el Sheet PROFORMAS,
  // superponiendo seguimiento local pendiente de sincronizar si fuera más reciente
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
      const follow = getProformaFollowUpData(rec);
      counts[follow.stage] += 1;
    });
    return counts;
  }, [sheetRecords]);

  const uniqueClients = useMemo<Array<{ value: string; label: string }>>(() => {
    const map = new Map<string, string>();
    sheetRecords.forEach((rec) => {
      const raw = rec.data.clientProject.cliente.trim();
      const key = normalizeTextKey(raw);
      if (key && raw && !map.has(key)) {
        map.set(key, raw);
      }
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  }, [sheetRecords]);

  const uniqueProjects = useMemo<Array<{ value: string; label: string }>>(() => {
    const map = new Map<string, string>();
    sheetRecords.forEach((rec) => {
      const raw = rec.data.clientProject.proyecto.trim();
      const key = normalizeTextKey(raw);
      if (key && raw && !map.has(key)) {
        map.set(key, raw);
      }
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  }, [sheetRecords]);

  const reminderSummaryTotals = useMemo(() => {
    let pending = 0;
    let overdue = 0;
    const nowMs = Date.now();
    sheetRecords.forEach((rec) => {
      const follow = getProformaFollowUpData(rec);
      follow.reminders.forEach((rem) => {
        const status = getFollowUpReminderStatus(rem, nowMs);
        if (status === 'overdue') {
          overdue += 1;
          pending += 1;
        } else if (status === 'today' || status === 'upcoming') {
          pending += 1;
        }
      });
    });
    return { pending, overdue };
  }, [sheetRecords]);

  const hasTableFilters = Boolean(
    stageFilter !== 'ALL' ||
      onlyPendingReminders ||
      selectedClients.length > 0 ||
      projectFilter ||
      typeFilter ||
      searchQuery.trim()
  );

  const clearTableFilters = () => {
    setStageFilter('ALL');
    setOnlyPendingReminders(false);
    setSelectedClients([]);
    setProjectFilter('');
    setTypeFilter('');
    setSearchQuery('');
  };

  const toggleClientSelection = (clientKey: string) => {
    setSelectedClients((prev) =>
      prev.includes(clientKey)
        ? prev.filter((item) => item !== clientKey)
        : [...prev, clientKey]
    );
  };

  const filteredRecords = useMemo(() => {
    const q = normalizeTextKey(searchQuery);
    const nowMs = Date.now();

    return sheetRecords.filter((rec) => {
      const follow = getProformaFollowUpData(rec);
      if (stageFilter !== 'ALL' && follow.stage !== stageFilter) {
        return false;
      }
      if (selectedClients.length > 0) {
        const cKey = normalizeTextKey(rec.data.clientProject.cliente);
        if (!selectedClients.includes(cKey)) {
          return false;
        }
      }
      if (projectFilter) {
        const pKey = normalizeTextKey(rec.data.clientProject.proyecto);
        if (pKey !== projectFilter) {
          return false;
        }
      }
      if (typeFilter) {
        const recType = rec.data.proformaType ?? 'mobiliario';
        if (recType !== typeFilter) {
          return false;
        }
      }
      if (onlyPendingReminders) {
        const hasActiveReminder = follow.reminders.some((rem) => {
          const st = getFollowUpReminderStatus(rem, nowMs);
          return st !== 'completed';
        });
        if (!hasActiveReminder) return false;
      }
      if (q) {
        const haystack = normalizeTextKey(
          [
            formatProformaNumberLabel(rec),
            rec.data.clientProject.cliente,
            rec.data.clientProject.proyecto,
            follow.stage,
            ...follow.notes.map((n) => n.text),
            ...follow.reminders.map((r) => r.text),
          ].join(' ')
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    sheetRecords,
    searchQuery,
    stageFilter,
    selectedClients,
    projectFilter,
    typeFilter,
    onlyPendingReminders,
  ]);

  const activeModalRecord = useMemo(() => {
    if (!activeModalKey) return null;
    return (
      sheetRecords.find((r) => getSeguimientoRecordKey(r) === activeModalKey) ??
      null
    );
  }, [sheetRecords, activeModalKey]);

  const allReminderItems = useMemo(() => {
    const items: Array<{
      rec: SavedProformaRecord;
      recKey: string;
      rem: ProformaFollowUpReminder;
      status: ReminderStatusKind;
      bellKind: FollowUpBellKind;
    }> = [];
    const nowMs = Date.now();
    sheetRecords.forEach((rec) => {
      const recKey = getSeguimientoRecordKey(rec);
      const follow = getProformaFollowUpData(rec);
      follow.reminders.forEach((rem) => {
        items.push({
          rec,
          recKey,
          rem,
          status: getFollowUpReminderStatus(rem, nowMs),
          bellKind: shouldTriggerFollowUpBell(rem, nowMs),
        });
      });
    });
    return items.sort((a, b) => {
      if (Boolean(a.rem.completed) !== Boolean(b.rem.completed)) {
        return a.rem.completed ? 1 : -1;
      }
      const ka = `${a.rem.dueDate} ${a.rem.dueTime ?? '99:99'}`;
      const kb = `${b.rem.dueDate} ${b.rem.dueTime ?? '99:99'}`;
      return ka.localeCompare(kb);
    });
  }, [sheetRecords]);

  const activeBellRemindersCount = useMemo(
    () => allReminderItems.filter((item) => item.bellKind !== null).length,
    [allReminderItems]
  );

  const handleOpenModalForRecord = (rec: SavedProformaRecord) => {
    setActiveModalKey(getSeguimientoRecordKey(rec));
    setNewNoteText('');
    setNewReminderText('');
    setNewReminderDate('');
    setNewReminderTime('');
    setNewReminderFrequency('same_day');
    setEditingNoteId(null);
    setEditingNoteText('');
    setEditingReminderId(null);
    setEditingReminderText('');
    setEditingReminderDate('');
    setEditingReminderTime('');
  };

  const handleStageChange = async (
    rec: SavedProformaRecord,
    nextStage: ProformaPipelineStage
  ) => {
    const currentFollow = getProformaFollowUpData(rec);
    if (currentFollow.stage === nextStage) return;
    await onUpdateFollowUp(rec, {
      ...currentFollow,
      stage: nextStage,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleDefinitive = async (rec: SavedProformaRecord) => {
    const currentFollow = getProformaFollowUpData(rec);
    const currentVal = currentFollow.isDefinitive !== false;
    await onUpdateFollowUp(rec, {
      ...currentFollow,
      isDefinitive: !currentVal,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeModalRecord) return;
    const text = newNoteText.trim();
    if (!text) return;
    const currentFollow = getProformaFollowUpData(activeModalRecord);
    const note: ProformaFollowUpNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      createdAt: new Date().toISOString(),
      stageAtCreation: currentFollow.stage,
    };
    setNewNoteText('');
    await onUpdateFollowUp(activeModalRecord, {
      ...currentFollow,
      notes: [note, ...currentFollow.notes],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleSaveEditedNote = async (
    rec: SavedProformaRecord,
    noteId: string
  ) => {
    const text = editingNoteText.trim();
    if (!text) return;
    const currentFollow = getProformaFollowUpData(rec);
    setEditingNoteId(null);
    setEditingNoteText('');
    await onUpdateFollowUp(rec, {
      ...currentFollow,
      notes: currentFollow.notes.map((n) =>
        n.id === noteId ? { ...n, text } : n
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteNote = async (
    rec: SavedProformaRecord,
    noteId: string
  ) => {
    const currentFollow = getProformaFollowUpData(rec);
    if (editingNoteId === noteId) {
      setEditingNoteId(null);
      setEditingNoteText('');
    }
    await onUpdateFollowUp(rec, {
      ...currentFollow,
      notes: currentFollow.notes.filter((n) => n.id !== noteId),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddReminder = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeModalRecord) return;
    const text = newReminderText.trim();
    const dueDate = newReminderDate.trim();
    if (!text || !dueDate) return;
    const currentFollow = getProformaFollowUpData(activeModalRecord);
    const reminder: ProformaFollowUpReminder = {
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      dueDate,
      dueTime: newReminderTime.trim() || undefined,
      createdAt: new Date().toISOString(),
      completed: false,
      notifyFrequency: newReminderFrequency,
    };
    setNewReminderText('');
    setNewReminderDate('');
    setNewReminderTime('');
    setNewReminderFrequency('same_day');
    await onUpdateFollowUp(activeModalRecord, {
      ...currentFollow,
      reminders: [reminder, ...currentFollow.reminders],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddQuickReminder = async (e: FormEvent) => {
    e.preventDefault();
    const targetRec =
      sheetRecords.find((r) => getSeguimientoRecordKey(r) === quickRemRecordKey) ??
      sheetRecords[0];
    if (!targetRec) return;
    const text = quickRemText.trim();
    const dueDate = quickRemDate.trim();
    if (!text || !dueDate) return;
    const currentFollow = getProformaFollowUpData(targetRec);
    const reminder: ProformaFollowUpReminder = {
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      dueDate,
      dueTime: quickRemTime.trim() || undefined,
      createdAt: new Date().toISOString(),
      completed: false,
      notifyFrequency: quickRemFreq,
    };
    setQuickRemText('');
    setQuickRemDate('');
    setQuickRemTime('');
    await onUpdateFollowUp(targetRec, {
      ...currentFollow,
      reminders: [reminder, ...currentFollow.reminders],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleChangeReminderFrequency = async (
    rec: SavedProformaRecord,
    reminderId: string,
    notifyFrequency: ReminderNotifyFrequency
  ) => {
    const currentFollow = getProformaFollowUpData(rec);
    await onUpdateFollowUp(rec, {
      ...currentFollow,
      reminders: currentFollow.reminders.map((rem) =>
        rem.id === reminderId ? { ...rem, notifyFrequency } : rem
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleReminderCompleted = async (
    rec: SavedProformaRecord,
    reminderId: string
  ) => {
    const currentFollow = getProformaFollowUpData(rec);
    const nowIso = new Date().toISOString();
    await onUpdateFollowUp(rec, {
      ...currentFollow,
      reminders: currentFollow.reminders.map((rem) =>
        rem.id === reminderId
          ? {
              ...rem,
              completed: !rem.completed,
              completedAt: !rem.completed ? nowIso : undefined,
            }
          : rem
      ),
      updatedAt: nowIso,
    });
  };

  const handleSaveEditedReminder = async (
    rec: SavedProformaRecord,
    reminderId: string
  ) => {
    const text = editingReminderText.trim();
    const dueDate = editingReminderDate.trim();
    if (!text || !dueDate) return;
    const currentFollow = getProformaFollowUpData(rec);
    setEditingReminderId(null);
    await onUpdateFollowUp(rec, {
      ...currentFollow,
      reminders: currentFollow.reminders.map((rem) =>
        rem.id === reminderId
          ? {
              ...rem,
              text,
              dueDate,
              dueTime: editingReminderTime.trim() || undefined,
            }
          : rem
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDeleteReminder = async (
    rec: SavedProformaRecord,
    reminderId: string
  ) => {
    const currentFollow = getProformaFollowUpData(rec);
    if (editingReminderId === reminderId) {
      setEditingReminderId(null);
    }
    await onUpdateFollowUp(rec, {
      ...currentFollow,
      reminders: currentFollow.reminders.filter((r) => r.id !== reminderId),
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <section
      aria-label="Tabla de seguimiento comercial de proformas"
      className={`overflow-hidden ${cardSurface}`}
    >
      {/* Encabezado de la tabla de seguimiento */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E4DF] bg-[#FAF9F6] px-5 py-4 dark:border-zinc-800 dark:bg-zinc-800/45">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ClipboardList
              className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]"
              aria-hidden="true"
            />
            <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Seguimiento Comercial de Proformas (PROFORMAS)
            </h2>
            <span className="rounded-md border border-[#DCDAD3] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-700 tabular-nums dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
              {sheetRecords.length} en Sheet
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
            Etapa comercial, notas libres con historial y recordatorios sincronizados en{' '}
            <span className="font-mono">Datos_JSON</span> del Sheet PROFORMAS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Selector Tabla / Tablero Kanban */}
          <div
            role="group"
            aria-label="Modo de visualización de Seguimiento"
            className="inline-flex items-center rounded-md border border-[#DCDAD3] bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100'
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
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tablero Kanban</span>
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
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${getConnectionButtonClasses(isSheetSyncReady, 'outline')}`}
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

      {/* Sección Notificaciones y Recordatorios vinculada a la campana superior */}
      {sheetRecords.length > 0 && (
        <div className="border-b border-[#E5E4DF] bg-[#FAF9F6]/60 px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowNotifSection((prev) => !prev)}
              className="inline-flex items-center gap-2 text-left cursor-pointer"
            >
              <BellRing
                className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]"
                aria-hidden="true"
              />
              <span className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Notificaciones y Recordatorios
              </span>
              <span className="rounded border border-[#DCDAD3] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-700 tabular-nums dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                {activeBellRemindersCount} activa
                {activeBellRemindersCount === 1 ? '' : 's'} en campana
              </span>
              {showNotifSection ? (
                <ChevronUp className="h-4 w-4 text-zinc-500" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-zinc-500" aria-hidden="true" />
              )}
            </button>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Configura la frecuencia de aviso en la campana superior: Día antes, Mismo día o Nunca
            </span>
          </div>

          {showNotifSection && (
            <div className="mt-3 space-y-3">
              {/* Alta rápida de recordatorio */}
              <form
                onSubmit={handleAddQuickReminder}
                className="grid grid-cols-1 gap-2 rounded-lg border border-[#E5E4DF] bg-white p-3 sm:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-950/60"
              >
                <div className="sm:col-span-3">
                  <select
                    aria-label="Proforma para recordatorio"
                    value={
                      quickRemRecordKey ||
                      (sheetRecords[0]
                        ? getSeguimientoRecordKey(sheetRecords[0])
                        : '')
                    }
                    onChange={(e) => setQuickRemRecordKey(e.target.value)}
                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    {sheetRecords.map((rec) => {
                      const k = getSeguimientoRecordKey(rec);
                      return (
                        <option key={k} value={k}>
                          {formatProformaNumberLabel(rec)} ·{' '}
                          {rec.data.clientProject.cliente.trim() || 'Sin cliente'}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    value={quickRemText}
                    onChange={(e) => setQuickRemText(e.target.value)}
                    placeholder="Recordatorio o nota comercial..."
                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <input
                    type="date"
                    required
                    value={quickRemDate}
                    onChange={(e) => setQuickRemDate(e.target.value)}
                    aria-label="Fecha del recordatorio"
                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div className="sm:col-span-1">
                  <input
                    type="time"
                    value={quickRemTime}
                    onChange={(e) => setQuickRemTime(e.target.value)}
                    aria-label="Hora del recordatorio"
                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-1.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <select
                    aria-label="Frecuencia de notificación en campana"
                    value={quickRemFreq}
                    onChange={(e) =>
                      setQuickRemFreq(e.target.value as ReminderNotifyFrequency)
                    }
                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs font-medium text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="day_before">Día antes</option>
                    <option value="same_day">Mismo día</option>
                    <option value="never">Nunca</option>
                  </select>
                </div>
                <div className="sm:col-span-1">
                  <button
                    type="submit"
                    disabled={!quickRemText.trim() || !quickRemDate.trim()}
                    className="w-full inline-flex items-center justify-center gap-1 rounded-md bg-[#8C5A32] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer dark:bg-[#C68B59] dark:text-zinc-950"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sm:hidden">Agregar</span>
                  </button>
                </div>
              </form>

              {allReminderItems.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#DCDAD3] bg-white px-3 py-3 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
                  No hay recordatorios programados aún. Crea uno arriba o desde el botón «Notas / Recordatorios» de cada proforma.
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {allReminderItems.map(({ rec, recKey, rem, status, bellKind }) => {
                    const freq: ReminderNotifyFrequency =
                      rem.notifyFrequency ?? 'same_day';
                    const isSaving = savingRecordKey === recKey;
                    return (
                      <div
                        key={`${recKey}-${rem.id}`}
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                          rem.completed
                            ? 'border-[#E5E4DF] bg-zinc-50 opacity-70 dark:border-zinc-800 dark:bg-zinc-900/40'
                            : bellKind
                              ? 'border-amber-300 bg-amber-50/70 dark:border-amber-800/70 dark:bg-amber-950/35'
                              : 'border-[#E5E4DF] bg-white dark:border-zinc-800 dark:bg-zinc-950/50'
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-2">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() =>
                              void handleToggleReminderCompleted(rec, rem.id)
                            }
                            title={
                              rem.completed
                                ? 'Marcar como pendiente'
                                : 'Marcar como completado'
                            }
                            className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border cursor-pointer ${
                              rem.completed
                                ? 'border-emerald-600 bg-emerald-600 text-white'
                                : 'border-zinc-400 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                            }`}
                          >
                            {rem.completed && <Check className="h-3 w-3" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenModalForRecord(rec)}
                                className="font-mono text-[11px] font-bold text-[#8C5A32] hover:underline dark:text-[#D59B69] cursor-pointer"
                              >
                                {formatProformaNumberLabel(rec)}
                              </button>
                              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                                · {rec.data.clientProject.cliente.trim() || 'Sin cliente'}
                              </span>
                              <span
                                className={`font-semibold ${
                                  rem.completed
                                    ? 'line-through text-zinc-500'
                                    : 'text-zinc-900 dark:text-zinc-100'
                                }`}
                              >
                                — {rem.text}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10.5px] text-zinc-500 dark:text-zinc-400">
                              <span className="tabular-nums">
                                {formatDateSpanish(rem.dueDate)}
                                {rem.dueTime ? ` · ${rem.dueTime}` : ''}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-semibold ${
                                  status === 'overdue'
                                    ? 'bg-red-100 text-red-800 dark:bg-red-900/70 dark:text-red-200'
                                    : status === 'today'
                                      ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200'
                                      : status === 'completed'
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200'
                                        : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                                }`}
                              >
                                {status === 'overdue'
                                  ? 'Vencido'
                                  : status === 'today'
                                    ? 'Para hoy'
                                    : status === 'completed'
                                      ? 'Completado'
                                      : 'Próximo'}
                              </span>
                              {freq === 'never' ? (
                                <span className="inline-flex items-center gap-1 text-zinc-400">
                                  <BellOff className="h-3 w-3" /> Silenciado
                                </span>
                              ) : bellKind ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
                                  <BellRing className="h-3 w-3" /> Activa en campana
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            aria-label={`Frecuencia de notificación para ${rem.text}`}
                            value={freq}
                            disabled={isSaving}
                            onChange={(e) =>
                              void handleChangeReminderFrequency(
                                rec,
                                rem.id,
                                e.target.value as ReminderNotifyFrequency
                              )
                            }
                            className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-800 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                          >
                            <option value="day_before">Día antes</option>
                            <option value="same_day">Mismo día</option>
                            <option value="never">Nunca</option>
                          </select>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleDeleteReminder(rec, rem.id)}
                            title="Eliminar recordatorio"
                            aria-label="Eliminar recordatorio"
                            className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Filtros combinables de etapa, cliente, proyecto, tipo, recordatorios y búsqueda */}
      {sheetRecords.length > 0 && (
        <div className="space-y-2.5 border-b border-[#E5E4DF] px-5 py-3.5 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStageFilter('ALL')}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  stageFilter === 'ALL'
                    ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900'
                    : 'border-[#DCDAD3] bg-[#FAF9F6] text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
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
                      : 'border-[#DCDAD3] bg-white text-zinc-700 hover:bg-[#FAF9F6] dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  {stage} ({stageCounts[stage]})
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyPendingReminders((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  onlyPendingReminders
                    ? 'border-amber-600 bg-amber-600 text-white dark:border-amber-500 dark:bg-amber-500 dark:text-zinc-950'
                    : reminderSummaryTotals.overdue > 0
                      ? 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100 dark:border-red-800/80 dark:bg-red-950/50 dark:text-red-300'
                      : 'border-[#DCDAD3] bg-[#FAF9F6] text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200'
                }`}
              >
                <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Recordatorios ({reminderSummaryTotals.pending}
                  {reminderSummaryTotals.overdue > 0
                    ? ` · ${reminderSummaryTotals.overdue} vencido${reminderSummaryTotals.overdue === 1 ? '' : 's'}`
                    : ''}
                  )
                </span>
              </button>

              <div className="relative w-60 max-w-full">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar Nº, cliente, proyecto o nota..."
                  className="w-full rounded-md border border-[#DCDAD3] bg-white py-1 pl-8 pr-7 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpiar búsqueda de seguimiento"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#F0EFEA] pt-2.5 dark:border-zinc-800/80">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
              <Filter className="h-3 w-3" aria-hidden="true" />
              Filtros:
            </span>

            {/* Filtro multi-cliente */}
            <div ref={clientMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsClientMenuOpen((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  selectedClients.length > 0
                    ? 'border-[#8C5A32] bg-[#FAF6F1] text-[#8C5A32] dark:border-[#C68B59] dark:bg-zinc-800 dark:text-[#D59B69]'
                    : 'border-[#DCDAD3] bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'
                }`}
              >
                <span>
                  {selectedClients.length === 0
                    ? `Clientes: Todos (${uniqueClients.length})`
                    : selectedClients.length === 1
                      ? `Cliente: ${
                          uniqueClients.find((c) => c.value === selectedClients[0])?.label ??
                          '1 seleccionado'
                        }`
                      : `Clientes (${selectedClients.length} seleccionados)`}
                </span>
                <ChevronDown className="h-3 w-3 opacity-70" aria-hidden="true" />
              </button>

              {isClientMenuOpen && (
                <div className="absolute left-0 top-full z-40 mt-1 w-64 rounded-lg border border-[#DCDAD3] bg-white p-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
                  <div className="mb-1.5 flex items-center justify-between border-b border-[#F0EFEA] pb-1.5 dark:border-zinc-800">
                    <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200">
                      Seleccionar uno o varios clientes
                    </span>
                    {selectedClients.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedClients([])}
                        className="text-[10.5px] font-semibold text-[#8C5A32] hover:underline dark:text-[#D59B69] cursor-pointer"
                      >
                        Todos
                      </button>
                    )}
                  </div>
                  <div className="max-h-52 overflow-y-auto space-y-0.5 pr-1">
                    {uniqueClients.length === 0 ? (
                      <p className="py-2 text-center text-[11px] text-zinc-400">
                        Sin clientes registrados
                      </p>
                    ) : (
                      uniqueClients.map((c) => {
                        const checked = selectedClients.includes(c.value);
                        return (
                          <label
                            key={c.value}
                            className="flex items-center gap-2 rounded px-2 py-1 text-xs text-zinc-800 hover:bg-[#FAF9F6] dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleClientSelection(c.value)}
                              className="h-3.5 w-3.5 rounded border-zinc-300 text-[#8C5A32] focus:ring-[#8C5A32]"
                            />
                            <span className="truncate">{c.label}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Filtro por proyecto */}
            <select
              aria-label="Filtrar seguimiento por proyecto"
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="max-w-[210px] rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
            >
              <option value="">Proyectos: Todos ({uniqueProjects.length})</option>
              {uniqueProjects.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>

            {/* Filtro por tipo de cotización */}
            <select
              aria-label="Filtrar seguimiento por tipo de cotización"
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

            {hasTableFilters && (
              <button
                type="button"
                onClick={clearTableFilters}
                className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Limpiar filtros</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Contenido de tabla o estado vacío */}
      {sheetRecords.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            No hay proformas cargadas desde el Sheet PROFORMAS todavía
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
            Sincroniza la hoja PROFORMAS para gestionar la etapa comercial, las
            notas libres y los recordatorios de seguimiento de cada cotización.
          </p>
        </div>
      ) : filteredRecords.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            No hay proformas que coincidan con el filtro de seguimiento actual.
          </p>
          <button
            type="button"
            onClick={clearTableFilters}
            className="mt-2.5 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            Mostrar todas
          </button>
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="overflow-x-auto p-4">
          <div className="grid min-w-[1680px] grid-cols-8 gap-3 items-start">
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
                        const totals = computeProformaTotals(rec.data);
                        const displayTotal =
                          totals.total > 0 ? totals.total : rec.total;
                        const activeRems = follow.reminders.filter(
                          (r) => !r.completed
                        );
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
                            className={`rounded-lg border border-[#E3E1DA] bg-white p-3 text-xs shadow-2xs transition-all cursor-grab active:cursor-grabbing dark:border-zinc-800 dark:bg-zinc-900 ${
                              isDragging ? 'opacity-45' : 'hover:border-[#8C5A32]'
                            }`}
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
                              {rec.data.clientProject.cliente.trim() || 'Sin definir'}
                            </p>
                            {rec.data.clientProject.proyecto.trim() && (
                              <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                                {rec.data.clientProject.proyecto.trim()}
                              </p>
                            )}

                            <div className="mt-2 flex items-center justify-between border-t border-[#F0EFEA] pt-2 dark:border-zinc-800">
                              <span className="font-mono text-[11.5px] font-bold text-zinc-900 tabular-nums dark:text-zinc-100">
                                {formatMoney(
                                  displayTotal,
                                  rec.data.clientProject.moneda
                                )}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isSaving}
                                  onClick={() => void handleToggleDefinitive(rec)}
                                  title={
                                    follow.isDefinitive !== false
                                      ? 'Versión definitiva activa (clic para descartar de totales)'
                                      : 'Versión no definitiva (clic para activar como definitiva)'
                                  }
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                    follow.isDefinitive !== false
                                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'border-zinc-300 bg-zinc-100 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                                  }`}
                                >
                                  {follow.isDefinitive !== false
                                    ? 'Definitiva'
                                    : 'No def.'}
                                </button>
                                {isSaving && (
                                  <Loader2 className="h-3 w-3 animate-spin text-[#8C5A32]" />
                                )}
                              </div>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenModalForRecord(rec)}
                                className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-[#FAF9F6] px-2 py-1 text-[10.5px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                              >
                                <MessageSquarePlus className="h-3 w-3 text-[#8C5A32] dark:text-[#D59B69]" />
                                <span>
                                  {follow.notes.length} · {activeRems.length} rec.
                                </span>
                              </button>
                              {onOpenRecord && (
                                <button
                                  type="button"
                                  onClick={() => onOpenRecord(rec)}
                                  className="inline-flex items-center gap-1 rounded border border-[#E5E4DF] bg-white px-2 py-1 text-[10.5px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                                >
                                  <Edit3 className="h-3 w-3" />
                                  <span>Editar</span>
                                </button>
                              )}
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
          <table className="w-full min-w-[1120px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/70 dark:text-zinc-300">
                <th className="px-4 py-3">Consecutivo</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Proyecto</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="w-[185px] px-4 py-3">Estado comercial</th>
                <th className="w-[140px] px-4 py-3 text-center">Versión definitiva</th>
                <th className="px-4 py-3">Notas</th>
                <th className="px-4 py-3">Recordatorios</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E4DF] dark:divide-zinc-800">
              {filteredRecords.map((rec) => {
                const key = getSeguimientoRecordKey(rec);
                const isSaving = savingRecordKey === key;
                const follow = getProformaFollowUpData(rec);
                const isDefinitive = follow.isDefinitive !== false;
                const totals = computeProformaTotals(rec.data);
                const displayTotal = totals.total > 0 ? totals.total : rec.total;
                const latestNote = follow.notes[0] ?? null;

                const nowMs = Date.now();
                const activeReminders = follow.reminders.filter(
                  (r) => !r.completed
                );
                const overdueCount = activeReminders.filter(
                  (r) => getFollowUpReminderStatus(r, nowMs) === 'overdue'
                ).length;
                const todayCount = activeReminders.filter(
                  (r) => getFollowUpReminderStatus(r, nowMs) === 'today'
                ).length;
                const nextReminder = [...activeReminders].sort((a, b) => {
                  const ka = `${a.dueDate} ${a.dueTime ?? '99:99'}`;
                  const kb = `${b.dueDate} ${b.dueTime ?? '99:99'}`;
                  return ka.localeCompare(kb);
                })[0];

                return (
                  <tr
                    key={key}
                    className={`transition-colors hover:bg-[#FAF9F6]/80 dark:hover:bg-zinc-800/50 ${
                      !isDefinitive ? 'bg-zinc-50/60 dark:bg-zinc-900/50' : ''
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-zinc-900 whitespace-nowrap tabular-nums dark:text-zinc-100">
                      {formatProformaNumberLabel(rec)}
                    </td>
                    <td className="px-4 py-3 text-zinc-600 whitespace-nowrap tabular-nums dark:text-zinc-400">
                      {formatDateSpanish(rec.data.clientProject.fecha)}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                      {rec.data.clientProject.cliente.trim() || 'Sin definir'}
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-zinc-700 dark:text-zinc-300">
                      {rec.data.clientProject.proyecto.trim() || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-zinc-900 whitespace-nowrap tabular-nums dark:text-zinc-100">
                      {formatMoney(displayTotal, rec.data.clientProject.moneda)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label={`Estado comercial de Proforma ${formatProformaNumberLabel(rec)}`}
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
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isDefinitive}
                        aria-label={`Versión definitiva de Proforma ${formatProformaNumberLabel(rec)}`}
                        disabled={isSaving}
                        onClick={() => void handleToggleDefinitive(rec)}
                        title={
                          isDefinitive
                            ? 'Versión definitiva incluida en totales (clic para marcar como no definitiva)'
                            : 'Versión descartada de totales (clic para activar como definitiva)'
                        }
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
                    <td className="max-w-[240px] px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleOpenModalForRecord(rec)}
                        className="group flex w-full flex-col items-start gap-0.5 text-left cursor-pointer"
                        title="Abrir historial de notas y agregar nuevas notas"
                      >
                        <span className="inline-flex items-center gap-1 font-semibold text-[#8C5A32] group-hover:underline dark:text-[#D59B69]">
                          <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {follow.notes.length > 0
                              ? `${follow.notes.length} nota${follow.notes.length === 1 ? '' : 's'}`
                              : 'Agregar nota'}
                          </span>
                        </span>
                        {latestNote && (
                          <span className="line-clamp-1 w-full text-[11px] text-zinc-500 dark:text-zinc-400">
                            {latestNote.text}
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleOpenModalForRecord(rec)}
                        className="flex flex-col items-start gap-0.5 text-left cursor-pointer"
                        title="Ver o programar recordatorios de seguimiento"
                      >
                        {activeReminders.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200">
                            <CalendarClock className="h-3.5 w-3.5" />
                            <span>Programar</span>
                          </span>
                        ) : (
                          <>
                            <span
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                                overdueCount > 0
                                  ? 'bg-red-100 text-red-800 dark:bg-red-950/80 dark:text-red-300'
                                  : todayCount > 0
                                    ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/80 dark:text-amber-300'
                                    : 'bg-[#FAF6F1] text-[#8C5A32] dark:bg-zinc-800 dark:text-[#D59B69]'
                              }`}
                            >
                              <BellRing className="h-3 w-3 shrink-0" />
                              <span>
                                {overdueCount > 0
                                  ? `${overdueCount} vencido${overdueCount === 1 ? '' : 's'}`
                                  : todayCount > 0
                                    ? `${todayCount} para hoy`
                                    : `${activeReminders.length} pendiente${activeReminders.length === 1 ? '' : 's'}`}
                              </span>
                            </span>
                            {nextReminder && (
                              <span className="text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                                {formatDateSpanish(nextReminder.dueDate)}
                                {nextReminder.dueTime
                                  ? ` · ${nextReminder.dueTime}`
                                  : ''}
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenModalForRecord(rec)}
                          className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                        >
                          <ClipboardList className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#D59B69]" />
                          <span>Notas / Recordatorios</span>
                        </button>
                        {onOpenRecord && (
                          <button
                            type="button"
                            onClick={() => onOpenRecord(rec)}
                            title="Abrir esta proforma en el Editor"
                            className="inline-flex items-center gap-1 rounded border border-[#E5E4DF] bg-white px-2 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Editar</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal de Notas y Recordatorios por Proforma */}
      {activeModalRecord && (() => {
        const modalKey = getSeguimientoRecordKey(activeModalRecord);
        const isSavingModal = savingRecordKey === modalKey;
        const follow = getProformaFollowUpData(activeModalRecord);
        const totals = computeProformaTotals(activeModalRecord.data);
        const displayTotal =
          totals.total > 0 ? totals.total : activeModalRecord.total;
        const nowMs = Date.now();
        const sortedReminders = [...follow.reminders].sort((a, b) => {
          if (Boolean(a.completed) !== Boolean(b.completed)) {
            return a.completed ? 1 : -1;
          }
          const ka = `${a.dueDate} ${a.dueTime ?? '99:99'}`;
          const kb = `${b.dueDate} ${b.dueTime ?? '99:99'}`;
          return ka.localeCompare(kb);
        });

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="seguimiento-modal-title"
            className="no-print fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/75"
          >
            <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-[#E5E4DF] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
              {/* Encabezado modal */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E4DF] bg-[#FAF9F6] px-5 py-4 dark:border-zinc-800 dark:bg-zinc-800/60">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      id="seguimiento-modal-title"
                      className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
                    >
                      Seguimiento · Proforma{' '}
                      {formatProformaNumberLabel(activeModalRecord)}
                    </h3>
                    {isSavingModal && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8C5A32] dark:text-[#D59B69]">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Guardando en Sheet...
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-400">
                    {activeModalRecord.data.clientProject.cliente.trim() ||
                      'Sin cliente'}{' '}
                    ·{' '}
                    {activeModalRecord.data.clientProject.proyecto.trim() ||
                      'Sin proyecto'}{' '}
                    ·{' '}
                    <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                      {formatMoney(
                        displayTotal,
                        activeModalRecord.data.clientProject.moneda
                      )}
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={follow.isDefinitive !== false}
                    disabled={isSavingModal}
                    onClick={() => void handleToggleDefinitive(activeModalRecord)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                      follow.isDefinitive !== false
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    <span
                      className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border ${
                        follow.isDefinitive !== false
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-zinc-400 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                      }`}
                    >
                      {follow.isDefinitive !== false && <Check className="h-2.5 w-2.5" />}
                    </span>
                    <span>
                      {follow.isDefinitive !== false
                        ? 'Versión definitiva'
                        : 'Versión no definitiva'}
                    </span>
                  </button>
                  <select
                    aria-label="Etapa comercial"
                    value={follow.stage}
                    disabled={isSavingModal}
                    onChange={(e) =>
                      void handleStageChange(
                        activeModalRecord,
                        e.target.value as ProformaPipelineStage
                      )
                    }
                    className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold focus:outline-none cursor-pointer ${STAGE_SELECT_CLASSES[follow.stage]}`}
                  >
                    {PIPELINE_STAGES.map((stage) => (
                      <option key={stage} value={stage}>
                        {stage}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setActiveModalKey(null)}
                    aria-label="Cerrar ventana de seguimiento"
                    className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Cuerpo desplazable: Notas + Recordatorios */}
              <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
                {/* Columna Notas libres */}
                <div className="flex flex-col space-y-3">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Notas de seguimiento ({follow.notes.length})
                    </h4>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Notas libres independientes de la etapa comercial, con
                      fecha de creación.
                    </p>
                  </div>

                  <form onSubmit={handleAddNote} className="space-y-2">
                    <textarea
                      rows={3}
                      value={newNoteText}
                      onChange={(e) => setNewNoteText(e.target.value)}
                      placeholder="Escribe una nota de seguimiento, acuerdo o comentario del cliente..."
                      className="w-full rounded-md border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!newNoteText.trim() || isSavingModal}
                        className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 cursor-pointer dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Agregar nota</span>
                      </button>
                    </div>
                  </form>

                  <div className="flex-1 space-y-2">
                    {follow.notes.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-3 py-5 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/40 dark:text-zinc-400">
                        Sin notas registradas para esta proforma.
                      </div>
                    ) : (
                      follow.notes.map((note) => {
                        const isEditing = editingNoteId === note.id;
                        return (
                          <div
                            key={note.id}
                            className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3 text-xs dark:border-zinc-800 dark:bg-zinc-800/50"
                          >
                            {isEditing ? (
                              <div className="space-y-2">
                                <textarea
                                  rows={2}
                                  value={editingNoteText}
                                  onChange={(e) => setEditingNoteText(e.target.value)}
                                  className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                />
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingNoteId(null);
                                      setEditingNoteText('');
                                    }}
                                    className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!editingNoteText.trim() || isSavingModal}
                                    onClick={() =>
                                      void handleSaveEditedNote(activeModalRecord, note.id)
                                    }
                                    className="rounded bg-[#8C5A32] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer"
                                  >
                                    Guardar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <div className="flex items-start justify-between gap-2">
                                  <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">
                                    {note.text}
                                  </p>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={isSavingModal}
                                      onClick={() => {
                                        setEditingNoteId(note.id);
                                        setEditingNoteText(note.text);
                                      }}
                                      title="Editar nota"
                                      aria-label="Editar nota"
                                      className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isSavingModal}
                                      onClick={() =>
                                        void handleDeleteNote(activeModalRecord, note.id)
                                      }
                                      title="Eliminar nota"
                                      aria-label="Eliminar nota"
                                      className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px] text-zinc-500 dark:text-zinc-400">
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Clock className="h-3 w-3" />
                                    {formatDateTimeEs(note.createdAt)}
                                  </span>
                                  {note.stageAtCreation && (
                                    <span className="rounded border border-[#DCDAD3] bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                                      {note.stageAtCreation}
                                    </span>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Columna Recordatorios */}
                <div className="flex flex-col space-y-3">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Acciones y Recordatorios ({follow.reminders.length})
                    </h4>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Vinculados a la campana superior para alertar pendientes o
                      vencidos.
                    </p>
                  </div>

                  <form
                    onSubmit={handleAddReminder}
                    className="space-y-2 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3 dark:border-zinc-800 dark:bg-zinc-800/40"
                  >
                    <input
                      type="text"
                      value={newReminderText}
                      onChange={(e) => setNewReminderText(e.target.value)}
                      placeholder="Ej: Llamar para confirmar aprobación o ajustes..."
                      className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="seg-rem-date"
                          className="mb-0.5 block text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Fecha *
                        </label>
                        <input
                          id="seg-rem-date"
                          type="date"
                          required
                          value={newReminderDate}
                          onChange={(e) => setNewReminderDate(e.target.value)}
                          className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="seg-rem-time"
                          className="mb-0.5 block text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Hora (opc.)
                        </label>
                        <input
                          id="seg-rem-time"
                          type="time"
                          value={newReminderTime}
                          onChange={(e) => setNewReminderTime(e.target.value)}
                          className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="seg-rem-freq"
                          className="mb-0.5 block text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Aviso campana
                        </label>
                        <select
                          id="seg-rem-freq"
                          value={newReminderFrequency}
                          onChange={(e) =>
                            setNewReminderFrequency(
                              e.target.value as ReminderNotifyFrequency
                            )
                          }
                          className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        >
                          <option value="day_before">Día antes</option>
                          <option value="same_day">Mismo día</option>
                          <option value="never">Nunca</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={
                          !newReminderText.trim() ||
                          !newReminderDate.trim() ||
                          isSavingModal
                        }
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#8C5A32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer dark:bg-[#C68B59] dark:text-zinc-950 dark:hover:bg-[#D59B69]"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        <span>Programar recordatorio</span>
                      </button>
                    </div>
                  </form>

                  <div className="flex-1 space-y-2">
                    {sortedReminders.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-3 py-5 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/40 dark:text-zinc-400">
                        Sin recordatorios programados para esta proforma.
                      </div>
                    ) : (
                      sortedReminders.map((rem) => {
                        const status = getFollowUpReminderStatus(rem, nowMs);
                        const isEditingRem = editingReminderId === rem.id;
                        return (
                          <div
                            key={rem.id}
                            className={`rounded-lg border p-3 text-xs ${
                              status === 'completed'
                                ? 'border-[#E5E4DF] bg-zinc-50 opacity-75 dark:border-zinc-800 dark:bg-zinc-800/30'
                                : status === 'overdue'
                                  ? 'border-red-200 bg-red-50/70 dark:border-red-900/70 dark:bg-red-950/35'
                                  : status === 'today'
                                    ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/70 dark:bg-amber-950/35'
                                    : 'border-[#E5E4DF] bg-white dark:border-zinc-800 dark:bg-zinc-800/60'
                            }`}
                          >
                            {isEditingRem ? (
                              <div className="space-y-2">
                                <input
                                  type="text"
                                  value={editingReminderText}
                                  onChange={(e) => setEditingReminderText(e.target.value)}
                                  className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="date"
                                    value={editingReminderDate}
                                    onChange={(e) => setEditingReminderDate(e.target.value)}
                                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                  <input
                                    type="time"
                                    value={editingReminderTime}
                                    onChange={(e) => setEditingReminderTime(e.target.value)}
                                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                </div>
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingReminderId(null)}
                                    className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      !editingReminderText.trim() ||
                                      !editingReminderDate.trim() ||
                                      isSavingModal
                                    }
                                    onClick={() =>
                                      void handleSaveEditedReminder(activeModalRecord, rem.id)
                                    }
                                    className="rounded bg-[#8C5A32] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer"
                                  >
                                    Guardar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                disabled={isSavingModal}
                                onClick={() =>
                                  void handleToggleReminderCompleted(
                                    activeModalRecord,
                                    rem.id
                                  )
                                }
                                className="flex flex-1 items-start gap-2 text-left cursor-pointer"
                                title={
                                  rem.completed
                                    ? 'Marcar como pendiente'
                                    : 'Marcar como completado'
                                }
                              >
                                <span
                                  className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                    rem.completed
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : 'border-zinc-400 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                                  }`}
                                >
                                  {rem.completed && <Check className="h-3 w-3" />}
                                </span>
                                <span
                                  className={`font-medium ${
                                    rem.completed
                                      ? 'line-through text-zinc-500 dark:text-zinc-400'
                                      : 'text-zinc-900 dark:text-zinc-100'
                                  }`}
                                >
                                  {rem.text}
                                </span>
                              </button>
                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={isSavingModal}
                                  onClick={() => {
                                    setEditingReminderId(rem.id);
                                    setEditingReminderText(rem.text);
                                    setEditingReminderDate(rem.dueDate);
                                    setEditingReminderTime(rem.dueTime ?? '');
                                  }}
                                  title="Editar recordatorio"
                                  aria-label="Editar recordatorio"
                                  className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingModal}
                                  onClick={() =>
                                    void handleDeleteReminder(
                                      activeModalRecord,
                                      rem.id
                                    )
                                  }
                                  title="Eliminar recordatorio"
                                  aria-label="Eliminar recordatorio"
                                  className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="mt-2 flex flex-wrap items-center gap-2 pl-6 text-[10.5px]">
                              <span
                                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold ${
                                  status === 'overdue'
                                    ? 'bg-red-100 text-red-800 dark:bg-red-900/70 dark:text-red-200'
                                    : status === 'today'
                                      ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200'
                                      : status === 'completed'
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200'
                                        : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200'
                                }`}
                              >
                                {status === 'overdue' ? (
                                  <AlertTriangle className="h-3 w-3" />
                                ) : status === 'completed' ? (
                                  <CheckCircle2 className="h-3 w-3" />
                                ) : (
                                  <CalendarClock className="h-3 w-3" />
                                )}
                                <span>
                                  {status === 'overdue'
                                    ? 'Vencido'
                                    : status === 'today'
                                      ? 'Para hoy'
                                      : status === 'completed'
                                        ? 'Completado'
                                        : 'Pendiente'}
                                </span>
                              </span>
                              <span className="text-zinc-600 tabular-nums dark:text-zinc-300">
                                {formatDateSpanish(rem.dueDate)}
                                {rem.dueTime ? ` · ${rem.dueTime}` : ''}
                              </span>
                              <select
                                aria-label="Frecuencia de notificación"
                                value={rem.notifyFrequency ?? 'same_day'}
                                disabled={isSavingModal}
                                onChange={(e) =>
                                  void handleChangeReminderFrequency(
                                    activeModalRecord,
                                    rem.id,
                                    e.target.value as ReminderNotifyFrequency
                                  )
                                }
                                className="rounded border border-[#DCDAD3] bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-zinc-700 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                              >
                                <option value="day_before">Día antes</option>
                                <option value="same_day">Mismo día</option>
                                <option value="never">Nunca</option>
                              </select>
                            </div>
                            </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end border-t border-[#E5E4DF] bg-[#FAF9F6] px-5 py-3 dark:border-zinc-800 dark:bg-zinc-800/60">
                <button
                  type="button"
                  onClick={() => setActiveModalKey(null)}
                  className="rounded-md border border-[#DCDAD3] bg-white px-4 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                >
                  Listo
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
