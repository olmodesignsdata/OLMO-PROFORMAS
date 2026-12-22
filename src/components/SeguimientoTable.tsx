import {
  BellOff,
  BellRing,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Edit3,
  Eye,
  Filter,
  FolderKanban,
  Kanban,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Table2,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PROFORMA_TYPE_OPTIONS } from '../data/defaults';
import {
  DocumentTranslationOptions,
  DrivePdfRef,
  LogoAsset,
  OperationalDocSection,
  ProformaFollowUpAction,
  ProformaFollowUpData,
  ProformaFollowUpNote,
  ProformaFollowUpReminder,
  ProformaPipelineStage,
  ProformaType,
  ReminderNotifyFrequency,
  SavedProformaRecord,
  SeguimientoFocusTarget,
} from '../types/proforma';
import { DrivePdfCatalogResult } from '../utils/cloudSync';
import { getConnectionButtonClasses } from '../utils/connectionStyles';
import {
  computeProformaTotals,
  formatDateSpanish,
  formatMoney,
  formatProformaNumberLabel,
} from '../utils/formatters';
import {
  mergeOperationalSectionsAcrossRecords,
  mergeUniquePdfs,
  SeguimientoDetailModal,
} from './SeguimientoDetailModal';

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
    actions: Array.isArray(seg?.actions) ? seg.actions : [],
    groupId: typeof seg?.groupId === 'string' && seg.groupId.trim() ? seg.groupId.trim() : undefined,
    groupName:
      typeof seg?.groupName === 'string' && seg.groupName.trim()
        ? seg.groupName.trim()
        : undefined,
    proformaPdfs: Array.isArray(seg?.proformaPdfs) ? seg.proformaPdfs : [],
    operationalSections: Array.isArray(seg?.operationalSections)
      ? seg.operationalSections
      : [],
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

export function getSeguimientoRecordKey(rec: SavedProformaRecord): string {
  return rec.consecutivo > 0 ? `num:${rec.consecutivo}` : `id:${rec.id}`;
}

function dedupeById<T extends { id: string }>(lists: T[][]): T[] {
  const map = new Map<string, T>();
  lists.forEach((list) => {
    list.forEach((item) => {
      if (item?.id && !map.has(item.id)) map.set(item.id, item);
    });
  });
  return Array.from(map.values());
}

interface SeguimientoTableProps {
  remoteRecords: SavedProformaRecord[];
  localRecords: SavedProformaRecord[];
  mainLogo?: LogoAsset;
  translationOptions?: DocumentTranslationOptions;
  hasAppsScriptUrl: boolean;
  isSyncingSheet: boolean;
  savingRecordKey: string | null;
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
  driveCatalog?: DrivePdfCatalogResult | null;
  isLoadingDriveCatalog?: boolean;
  driveCatalogError?: string | null;
  onRefreshDriveCatalog?: (forceRefresh?: boolean) => void;
  onLoadDriveSubfolder?: (
    folderId: string,
    tipo: 'proformas' | 'operativos',
    folderName?: string
  ) => Promise<void>;
  focusTarget?: SeguimientoFocusTarget | null;
  onConsumeFocusTarget?: () => void;
}

export function SeguimientoTable({
  remoteRecords,
  localRecords,
  mainLogo,
  translationOptions,
  hasAppsScriptUrl,
  isSyncingSheet,
  savingRecordKey,
  onSyncFromSheet,
  onGoToIntegration,
  onUpdateFollowUp,
  onUpdateFollowUpBatch,
  onFetchDrivePdfs,
  driveCatalog: sharedDriveCatalog,
  isLoadingDriveCatalog: sharedIsLoadingDriveCatalog,
  driveCatalogError: sharedDriveCatalogError,
  onRefreshDriveCatalog: sharedOnRefreshDriveCatalog,
  onLoadDriveSubfolder,
  focusTarget,
  onConsumeFocusTarget,
}: SeguimientoTableProps) {
  const cardSurface =
    'rounded-xl border border-[#E3E1DA] bg-white shadow-[0_1px_3px_rgba(24,24,27,0.04)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none';
  const isSheetSyncReady = hasAppsScriptUrl;

  const [viewMode, setViewMode] = useState<'table' | 'kanban'>('table');
  const [showNotifSection, setShowNotifSection] = useState(true);
  const [draggedKanbanKey, setDraggedKanbanKey] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] =
    useState<ProformaPipelineStage | null>(null);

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
  const [onlyUnified, setOnlyUnified] = useState(false);

  // Selección manual para unificación en expedientes
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [unifyTargetGroupId, setUnifyTargetGroupId] = useState<string>('NEW');
  const [unifyGroupNameInput, setUnifyGroupNameInput] = useState('');
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [renamingGroupName, setRenamingGroupName] = useState('');

  // Panel de detalle (consulta solo lectura + gestión)
  const [activeDetailKey, setActiveDetailKey] = useState<string | null>(null);
  const [detailGroupMode, setDetailGroupMode] = useState(false);
  const [detailFocusTarget, setDetailFocusTarget] =
    useState<SeguimientoFocusTarget | null>(null);

  // Catálogo de PDFs de Google Drive (?action=listDrivePdfs)
  const [localDriveCatalog, setLocalDriveCatalog] =
    useState<DrivePdfCatalogResult | null>(null);
  const [localIsLoadingDriveCatalog, setLocalIsLoadingDriveCatalog] =
    useState(false);
  const [localDriveCatalogError, setLocalDriveCatalogError] = useState<
    string | null
  >(null);

  const driveCatalog =
    sharedDriveCatalog !== undefined ? sharedDriveCatalog : localDriveCatalog;
  const isLoadingDriveCatalog =
    sharedIsLoadingDriveCatalog !== undefined
      ? sharedIsLoadingDriveCatalog
      : localIsLoadingDriveCatalog;
  const driveCatalogError =
    sharedDriveCatalogError !== undefined
      ? sharedDriveCatalogError
      : localDriveCatalogError;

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

  const handleRefreshDriveCatalog = useCallback(
    async (forceRefresh = false) => {
      if (sharedOnRefreshDriveCatalog) {
        sharedOnRefreshDriveCatalog(forceRefresh);
        return;
      }
      if (!onFetchDrivePdfs || !hasAppsScriptUrl) return;
      setLocalIsLoadingDriveCatalog(true);
      setLocalDriveCatalogError(null);
      try {
        const res = await onFetchDrivePdfs();
        setLocalDriveCatalog(res);
      } catch (err) {
        setLocalDriveCatalogError(
          err instanceof Error
            ? err.message
            : 'No se pudieron consultar los PDFs de Google Drive.'
        );
      } finally {
        setLocalIsLoadingDriveCatalog(false);
      }
    },
    [sharedOnRefreshDriveCatalog, onFetchDrivePdfs, hasAppsScriptUrl]
  );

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

  // Grupos unificados existentes
  const unifiedGroupsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        groupId: string;
        groupName: string;
        records: SavedProformaRecord[];
        combinedTotal: number;
      }
    >();
    sheetRecords.forEach((rec) => {
      const follow = getProformaFollowUpData(rec);
      if (!follow.groupId) return;
      const existing = map.get(follow.groupId);
      const totals = computeProformaTotals(rec.data);
      const val = totals.total > 0 ? totals.total : rec.total;
      const addVal = follow.isDefinitive !== false ? val : 0;
      if (existing) {
        existing.records.push(rec);
        existing.combinedTotal += addVal;
        if (!existing.groupName && follow.groupName) {
          existing.groupName = follow.groupName;
        }
      } else {
        map.set(follow.groupId, {
          groupId: follow.groupId,
          groupName: follow.groupName || 'Expediente unificado',
          records: [rec],
          combinedTotal: addVal,
        });
      }
    });
    return map;
  }, [sheetRecords]);

  const existingUnifiedGroups = useMemo(
    () =>
      Array.from(unifiedGroupsMap.values()).filter((g) => g.records.length > 0),
    [unifiedGroupsMap]
  );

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
      onlyUnified ||
      selectedClients.length > 0 ||
      projectFilter ||
      typeFilter ||
      searchQuery.trim()
  );

  const clearTableFilters = () => {
    setStageFilter('ALL');
    setOnlyPendingReminders(false);
    setOnlyUnified(false);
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
      if (onlyUnified && !follow.groupId) {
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
            follow.groupName ?? '',
            ...follow.notes.map((n) => n.text),
            ...follow.reminders.map((r) => r.text),
            ...(follow.actions ?? []).map((a) => a.title),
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
    onlyUnified,
    selectedClients,
    projectFilter,
    typeFilter,
    onlyPendingReminders,
  ]);

  // Agrupar filas unificadas juntas en la tabla manteniendo orden cronológico por su elemento más reciente
  const tableDisplayBlocks = useMemo(() => {
    const seenGroups = new Set<string>();
    const blocks: Array<
      | { kind: 'single'; record: SavedProformaRecord }
      | {
          kind: 'group';
          groupId: string;
          groupName: string;
          records: SavedProformaRecord[];
          combinedTotal: number;
          moneda: string;
        }
    > = [];

    const filteredByGroup = new Map<string, SavedProformaRecord[]>();
    filteredRecords.forEach((rec) => {
      const gId = getProformaFollowUpData(rec).groupId;
      if (!gId) return;
      const arr = filteredByGroup.get(gId) ?? [];
      arr.push(rec);
      filteredByGroup.set(gId, arr);
    });

    filteredRecords.forEach((rec) => {
      const follow = getProformaFollowUpData(rec);
      const gId = follow.groupId;
      if (!gId) {
        blocks.push({ kind: 'single', record: rec });
        return;
      }
      const groupMembers = filteredByGroup.get(gId) ?? [rec];
      const fullGroup = unifiedGroupsMap.get(gId);
      if ((fullGroup?.records.length ?? groupMembers.length) < 2) {
        blocks.push({ kind: 'single', record: rec });
        return;
      }
      if (seenGroups.has(gId)) return;
      seenGroups.add(gId);
      const combinedTotal = groupMembers.reduce((sum, r) => {
        const f = getProformaFollowUpData(r);
        if (f.isDefinitive === false) return sum;
        const t = computeProformaTotals(r.data);
        return sum + (t.total > 0 ? t.total : r.total);
      }, 0);
      blocks.push({
        kind: 'group',
        groupId: gId,
        groupName: follow.groupName || fullGroup?.groupName || 'Expediente',
        records: groupMembers,
        combinedTotal,
        moneda: rec.data.clientProject.moneda,
      });
    });

    return blocks;
  }, [filteredRecords, unifiedGroupsMap]);

  const activeDetailRecord = useMemo(() => {
    if (!activeDetailKey) return null;
    return (
      sheetRecords.find((r) => getSeguimientoRecordKey(r) === activeDetailKey) ??
      localRecords.find((r) => getSeguimientoRecordKey(r) === activeDetailKey) ??
      null
    );
  }, [sheetRecords, localRecords, activeDetailKey]);

  useEffect(() => {
    if (!focusTarget) return;
    const match =
      sheetRecords.find(
        (r) => getSeguimientoRecordKey(r) === focusTarget.recordKey
      ) ??
      localRecords.find(
        (r) => getSeguimientoRecordKey(r) === focusTarget.recordKey
      );
    if (match) {
      setActiveDetailKey(getSeguimientoRecordKey(match));
      setDetailGroupMode(false);
      setDetailFocusTarget(focusTarget);
    }
    onConsumeFocusTarget?.();
  }, [focusTarget, sheetRecords, localRecords, onConsumeFocusTarget]);

  const activeDetailGroupRecords = useMemo(() => {
    if (!activeDetailRecord) return [];
    const gId = getProformaFollowUpData(activeDetailRecord).groupId;
    if (!gId) return [activeDetailRecord];
    return unifiedGroupsMap.get(gId)?.records ?? [activeDetailRecord];
  }, [activeDetailRecord, unifiedGroupsMap]);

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

  const selectedRecords = useMemo(() => {
    const keySet = new Set(selectedKeys);
    return sheetRecords.filter((r) => keySet.has(getSeguimientoRecordKey(r)));
  }, [sheetRecords, selectedKeys]);

  const selectedCombinedTotal = useMemo(() => {
    return selectedRecords.reduce((sum, rec) => {
      const f = getProformaFollowUpData(rec);
      if (f.isDefinitive === false) return sum;
      const t = computeProformaTotals(rec.data);
      return sum + (t.total > 0 ? t.total : rec.total);
    }, 0);
  }, [selectedRecords]);

  const runBatchFollowUpUpdates = useCallback(
    async (
      updates: Array<{
        record: SavedProformaRecord;
        nextFollowUp: ProformaFollowUpData;
      }>,
      toastMessage?: string
    ) => {
      if (updates.length === 0) return;
      if (onUpdateFollowUpBatch) {
        await onUpdateFollowUpBatch(updates, toastMessage);
      } else {
        for (const u of updates) {
          await onUpdateFollowUp(u.record, u.nextFollowUp);
        }
      }
    },
    [onUpdateFollowUpBatch, onUpdateFollowUp]
  );

  const handleSaveGroupFollowUp = useCallback(
    async (
      records: SavedProformaRecord[],
      mutateFollowUp: (prev: ProformaFollowUpData) => ProformaFollowUpData,
      toastMessage?: string
    ) => {
      const nowIso = new Date().toISOString();
      const firstFollow = getProformaFollowUpData(records[0]);
      // Construir colecciones unificadas actuales antes de aplicar la mutación
      const allFollows = records.map((r) => getProformaFollowUpData(r));
      const baseShared: ProformaFollowUpData = {
        ...firstFollow,
        notes: dedupeById<ProformaFollowUpNote>(
          allFollows.map((f) => f.notes)
        ),
        reminders: dedupeById<ProformaFollowUpReminder>(
          allFollows.map((f) => f.reminders)
        ),
        actions: dedupeById<ProformaFollowUpAction>(
          allFollows.map((f) => f.actions ?? [])
        ),
        proformaPdfs: dedupeById<DrivePdfRef>(
          allFollows.map((f) => f.proformaPdfs ?? [])
        ),
        operationalSections: mergeOperationalSectionsAcrossRecords(
          allFollows.map((f) => f.operationalSections ?? [])
        ),
      };
      const mutated = mutateFollowUp(baseShared);

      const updates = records.map((rec) => {
        const current = getProformaFollowUpData(rec);
        return {
          record: rec,
          nextFollowUp: {
            ...current,
            notes: mutated.notes,
            reminders: mutated.reminders,
            actions: mutated.actions,
            proformaPdfs: mutated.proformaPdfs,
            operationalSections: mutated.operationalSections,
            groupId: current.groupId ?? mutated.groupId,
            groupName: current.groupName ?? mutated.groupName,
            updatedAt: nowIso,
          },
        };
      });

      await runBatchFollowUpUpdates(updates, toastMessage);
    },
    [runBatchFollowUpUpdates]
  );

  const handleToggleRowSelection = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleUnifySelectedRecords = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedRecords.length === 0) return;
    if (unifyTargetGroupId === 'NEW' && selectedRecords.length < 2) return;

    const existingGroup =
      unifyTargetGroupId !== 'NEW'
        ? unifiedGroupsMap.get(unifyTargetGroupId)
        : undefined;

    const targetGroupId =
      existingGroup?.groupId ??
      `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const defaultClientName =
      selectedRecords[0]?.data.clientProject.cliente.trim() ||
      selectedRecords[0]?.data.clientProject.proyecto.trim() ||
      'General';

    const targetGroupName = existingGroup
      ? existingGroup.groupName
      : unifyGroupNameInput.trim() || `Expediente · ${defaultClientName}`;

    // Combinar miembros existentes del grupo destino + proformas recién seleccionadas
    const allMemberMap = new Map<string, SavedProformaRecord>();
    (existingGroup?.records ?? []).forEach((r) =>
      allMemberMap.set(getSeguimientoRecordKey(r), r)
    );
    selectedRecords.forEach((r) =>
      allMemberMap.set(getSeguimientoRecordKey(r), r)
    );
    const allMembers = Array.from(allMemberMap.values());
    const allFollows = allMembers.map((r) => getProformaFollowUpData(r));

    const mergedNotes = dedupeById<ProformaFollowUpNote>(
      allFollows.map((f) => f.notes)
    );
    const mergedReminders = dedupeById<ProformaFollowUpReminder>(
      allFollows.map((f) => f.reminders)
    );
    const mergedActions = dedupeById<ProformaFollowUpAction>(
      allFollows.map((f) => f.actions ?? [])
    );
    const mergedProformaPdfs = mergeUniquePdfs(
      allFollows.map((f) => f.proformaPdfs ?? [])
    );
    const mergedOpSections: OperationalDocSection[] =
      mergeOperationalSectionsAcrossRecords(
        allFollows.map((f) => f.operationalSections ?? [])
      );

    const nowIso = new Date().toISOString();
    const updates = allMembers.map((rec) => {
      const curr = getProformaFollowUpData(rec);
      return {
        record: rec,
        nextFollowUp: {
          ...curr,
          groupId: targetGroupId,
          groupName: targetGroupName,
          notes: mergedNotes,
          reminders: mergedReminders,
          actions: mergedActions,
          proformaPdfs: mergedProformaPdfs,
          operationalSections: mergedOpSections,
          updatedAt: nowIso,
        },
      };
    });

    setSelectedKeys([]);
    setUnifyGroupNameInput('');
    setUnifyTargetGroupId('NEW');
    await runBatchFollowUpUpdates(
      updates,
      `${allMembers.length} proformas unificadas en "${targetGroupName}".`
    );
  };

  const handleRenameGroup = async (
    groupRecords: SavedProformaRecord[],
    nextName: string
  ) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    setRenamingGroupId(null);
    setRenamingGroupName('');
    const updates = groupRecords.map((rec) => ({
      record: rec,
      nextFollowUp: {
        ...getProformaFollowUpData(rec),
        groupName: trimmed,
        updatedAt: nowIso,
      },
    }));
    await runBatchFollowUpUpdates(
      updates,
      `Expediente renombrado a "${trimmed}".`
    );
  };

  const handleUnmergeSingleRecord = async (rec: SavedProformaRecord) => {
    const follow = getProformaFollowUpData(rec);
    const gId = follow.groupId;
    if (!gId) return;
    const nowIso = new Date().toISOString();
    const groupMembers = unifiedGroupsMap.get(gId)?.records ?? [rec];
    const remaining = groupMembers.filter(
      (r) => getSeguimientoRecordKey(r) !== getSeguimientoRecordKey(rec)
    );

    const updates: Array<{
      record: SavedProformaRecord;
      nextFollowUp: ProformaFollowUpData;
    }> = [
      {
        record: rec,
        nextFollowUp: {
          ...follow,
          groupId: undefined,
          groupName: undefined,
          updatedAt: nowIso,
        },
      },
    ];

    // Si solo queda 1 proforma en el grupo, disolver automáticamente el grupo
    if (remaining.length === 1) {
      const lastFollow = getProformaFollowUpData(remaining[0]);
      updates.push({
        record: remaining[0],
        nextFollowUp: {
          ...lastFollow,
          groupId: undefined,
          groupName: undefined,
          updatedAt: nowIso,
        },
      });
    }

    setDetailGroupMode(false);
    await runBatchFollowUpUpdates(
      updates,
      `Proforma ${formatProformaNumberLabel(rec)} desunida del expediente.`
    );
  };

  const handleUnmergeAllGroup = async (groupRecords: SavedProformaRecord[]) => {
    const nowIso = new Date().toISOString();
    const updates = groupRecords.map((rec) => ({
      record: rec,
      nextFollowUp: {
        ...getProformaFollowUpData(rec),
        groupId: undefined,
        groupName: undefined,
        updatedAt: nowIso,
      },
    }));
    setDetailGroupMode(false);
    await runBatchFollowUpUpdates(
      updates,
      `Expediente desunido (${groupRecords.length} proformas separadas).`
    );
  };

  const handleOpenDetailForRecord = (
    rec: SavedProformaRecord,
    openInGroupMode = false
  ) => {
    setDetailFocusTarget(null);
    setActiveDetailKey(getSeguimientoRecordKey(rec));
    setDetailGroupMode(openInGroupMode);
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

  const handleDeleteReminder = async (
    rec: SavedProformaRecord,
    reminderId: string
  ) => {
    const currentFollow = getProformaFollowUpData(rec);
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
            Toca cualquier proforma para ver su vista previa en solo lectura y
            gestionar notas, acciones, recordatorios, expedientes y documentos.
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
                <ChevronDown
                  className="h-4 w-4 text-zinc-500"
                  aria-hidden="true"
                />
              )}
            </button>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Configura la frecuencia de aviso en la campana superior: Día
              antes, Mismo día o Nunca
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
                  No hay recordatorios programados aún. Crea uno arriba o toca
                  cualquier proforma para gestionar sus recordatorios.
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                  {allReminderItems.map(({ rec, recKey, rem, status, bellKind }) => {
                    const freq: ReminderNotifyFrequency =
                      rem.notifyFrequency ?? 'same_day';
                    const isSaving = savingRecordKey === recKey;
                    const recFollow = getProformaFollowUpData(rec);
                    const linkedAction = (recFollow.actions ?? []).find(
                      (a) =>
                        (rem.actionId && a.id === rem.actionId) ||
                        a.reminderId === rem.id
                    );
                    const handleJumpToReminderTarget = () => {
                      setActiveDetailKey(recKey);
                      setDetailGroupMode(false);
                      setDetailFocusTarget({
                        token: Date.now() + Math.random(),
                        recordKey: recKey,
                        tab: linkedAction ? 'acciones' : 'recordatorios',
                        ...(linkedAction ? { actionId: linkedAction.id } : {}),
                        reminderId: rem.id,
                      });
                    };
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
                                onClick={handleJumpToReminderTarget}
                                className="font-mono text-[11px] font-bold text-[#8C5A32] hover:underline dark:text-[#D59B69] cursor-pointer"
                              >
                                {formatProformaNumberLabel(rec)}
                              </button>
                              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                                · {rec.data.clientProject.cliente.trim() || 'Sin cliente'}
                              </span>
                              <button
                                type="button"
                                onClick={handleJumpToReminderTarget}
                                className={`text-left font-semibold hover:underline cursor-pointer ${
                                  rem.completed
                                    ? 'line-through text-zinc-500'
                                    : 'text-zinc-900 dark:text-zinc-100'
                                }`}
                              >
                                — {rem.text}
                              </button>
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
                              {linkedAction && (
                                <span className="rounded bg-[#FAF6F1] px-1.5 py-0.5 font-medium text-[#8C5A32] dark:bg-zinc-800 dark:text-[#D59B69]">
                                  Acción: {linkedAction.title}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={handleJumpToReminderTarget}
                            className="rounded border border-[#8C5A32]/35 bg-[#FAF6F1] px-2 py-1 text-[10.5px] font-semibold text-[#8C5A32] hover:bg-[#F3EBE1] dark:border-[#C68B59]/40 dark:bg-zinc-900 dark:text-[#D59B69] cursor-pointer"
                          >
                            {linkedAction ? 'Ir a acción →' : 'Dar seguimiento →'}
                          </button>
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
              {existingUnifiedGroups.length > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyUnified((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    onlyUnified
                      ? 'border-[#8C5A32] bg-[#8C5A32] text-white dark:border-[#C68B59] dark:bg-[#C68B59] dark:text-zinc-950'
                      : 'border-[#DCDAD3] bg-[#FAF6F1] text-[#8C5A32] hover:bg-[#F3EBE1] dark:border-zinc-700 dark:bg-zinc-800 dark:text-[#D59B69]'
                  }`}
                >
                  <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Expedientes ({existingUnifiedGroups.length})</span>
                </button>
              )}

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
                  placeholder="Buscar Nº, cliente, proyecto o expediente..."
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
                <div className="absolute left-0 top-full z-[85] mt-1 w-64 rounded-lg border border-[#DCDAD3] bg-white p-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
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

      {/* Barra de unificación manual cuando se seleccionan proformas */}
      {selectedKeys.length > 0 && (
        <form
          onSubmit={handleUnifySelectedRecords}
          className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200 bg-[#FAF6F1] px-5 py-3 text-xs dark:border-amber-900/60 dark:bg-amber-950/30"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Link2 className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              {selectedKeys.length} proforma
              {selectedKeys.length === 1 ? '' : 's'} seleccionada
              {selectedKeys.length === 1 ? '' : 's'}
            </span>
            <span className="font-mono text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
              (Total:{' '}
              {formatMoney(
                selectedCombinedTotal,
                selectedRecords[0]?.data.clientProject.moneda
              )}
              )
            </span>
            {selectedKeys.length === 1 && existingUnifiedGroups.length === 0 && (
              <span className="text-[11px] text-amber-800 dark:text-amber-300">
                Selecciona al menos 1 proforma más para crear un expediente
                unificado.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {existingUnifiedGroups.length > 0 && (
              <select
                aria-label="Destino de unificación"
                value={unifyTargetGroupId}
                onChange={(e) => setUnifyTargetGroupId(e.target.value)}
                className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                <option value="NEW">Crear nuevo expediente...</option>
                {existingUnifiedGroups.map((g) => (
                  <option key={g.groupId} value={g.groupId}>
                    Sumar a: {g.groupName} ({g.records.length})
                  </option>
                ))}
              </select>
            )}

            {unifyTargetGroupId === 'NEW' && (
              <input
                type="text"
                value={unifyGroupNameInput}
                onChange={(e) => setUnifyGroupNameInput(e.target.value)}
                placeholder={`Nombre del expediente (ej: ${
                  selectedRecords[0]?.data.clientProject.cliente.trim() ||
                  'Proyecto integral'
                })`}
                className="w-60 max-w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            )}

            <button
              type="submit"
              disabled={
                Boolean(savingRecordKey) ||
                (unifyTargetGroupId === 'NEW' && selectedKeys.length < 2)
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-[#8C5A32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer dark:bg-[#C68B59] dark:text-zinc-950"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>Unificar en expediente</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedKeys([])}
              className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              Limpiar
            </button>
          </div>
        </form>
      )}

      {/* Contenido de tabla o estado vacío */}
      {sheetRecords.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
            No hay proformas cargadas desde el Sheet PROFORMAS todavía
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
            Sincroniza la hoja PROFORMAS para gestionar la etapa comercial, las
            notas libres, acciones, recordatorios y documentos.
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
                        const isSaving = savingRecordKey === key;
                        const isDragging = draggedKanbanKey === key;

                        return (
                          <div
                            key={key}
                            draggable={!isSaving}
                            onClick={() => handleOpenDetailForRecord(rec)}
                            onDragStart={(e) => {
                              setDraggedKanbanKey(key);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', key);
                            }}
                            onDragEnd={() => {
                              setDraggedKanbanKey(null);
                              setDragOverStage(null);
                            }}
                            className={`rounded-lg border border-[#E3E1DA] bg-white p-3 text-xs shadow-2xs transition-all cursor-pointer dark:border-zinc-800 dark:bg-zinc-900 ${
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

                            {follow.groupId && (
                              <div className="mt-1 inline-flex max-w-full items-center gap-1 rounded bg-[#FAF6F1] px-1.5 py-0.5 text-[10px] font-semibold text-[#8C5A32] dark:bg-zinc-800 dark:text-[#D59B69]">
                                <Link2 className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate">
                                  {follow.groupName || 'Expediente'}
                                </span>
                              </div>
                            )}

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
                              <div
                                className="flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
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

                            <div className="mt-2 flex items-center justify-between gap-1 text-[10.5px] text-zinc-500 dark:text-zinc-400">
                              <span className="inline-flex items-center gap-1 font-medium text-[#8C5A32] dark:text-[#D59B69]">
                                <Eye className="h-3 w-3" />
                                <span>Ver detalle y seguimiento</span>
                              </span>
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
          <table className="w-full min-w-[920px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/70 dark:text-zinc-300">
                <th className="px-4 py-3">Consecutivo</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Proyecto</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="w-[195px] px-4 py-3">Estado comercial</th>
                <th className="w-[150px] px-4 py-3 text-center">
                  Versión definitiva
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E4DF] dark:divide-zinc-800">
              {tableDisplayBlocks.map((block) => {
                const renderRow = (
                  rec: SavedProformaRecord,
                  inGroup = false
                ) => {
                  const key = getSeguimientoRecordKey(rec);
                  const isSaving = savingRecordKey === key;
                  const follow = getProformaFollowUpData(rec);
                  const isDefinitive = follow.isDefinitive !== false;
                  const totals = computeProformaTotals(rec.data);
                  const displayTotal =
                    totals.total > 0 ? totals.total : rec.total;
                  const isSelected = selectedKeys.includes(key);

                  return (
                    <tr
                      key={key}
                      onClick={() => handleOpenDetailForRecord(rec)}
                      title="Clic para abrir vista de detalle (solo lectura) y gestión de seguimiento"
                      className={`transition-colors hover:bg-[#FAF6F1]/75 dark:hover:bg-zinc-800/60 cursor-pointer ${
                        isSelected
                          ? 'bg-amber-50/70 dark:bg-amber-950/25'
                          : !isDefinitive
                            ? 'bg-zinc-50/60 dark:bg-zinc-900/50'
                            : ''
                      } ${inGroup ? 'border-l-4 border-l-[#8C5A32]/70 dark:border-l-[#C68B59]/70' : ''}`}
                    >
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-zinc-900 whitespace-nowrap tabular-nums dark:text-zinc-100">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => handleToggleRowSelection(key)}
                            aria-label={`Seleccionar Proforma ${formatProformaNumberLabel(rec)} para unificar`}
                            className="h-3.5 w-3.5 rounded border-zinc-300 text-[#8C5A32] accent-[#8C5A32] focus:ring-[#8C5A32] cursor-pointer dark:border-zinc-600"
                          />
                          <span>{formatProformaNumberLabel(rec)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-zinc-600 whitespace-nowrap tabular-nums dark:text-zinc-400">
                        {formatDateSpanish(rec.data.clientProject.fecha)}
                      </td>
                      <td className="max-w-[220px] truncate px-4 py-3 font-medium text-zinc-900 dark:text-zinc-100">
                        {rec.data.clientProject.cliente.trim() || 'Sin definir'}
                      </td>
                      <td className="max-w-[220px] truncate px-4 py-3 text-zinc-700 dark:text-zinc-300">
                        {rec.data.clientProject.proyecto.trim() || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-zinc-900 whitespace-nowrap tabular-nums dark:text-zinc-100">
                        {formatMoney(displayTotal, rec.data.clientProject.moneda)}
                      </td>
                      <td
                        className="px-4 py-3"
                        onClick={(e) => e.stopPropagation()}
                      >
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
                      <td
                        className="px-4 py-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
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
                    </tr>
                  );
                };

                if (block.kind === 'single') {
                  return renderRow(block.record, false);
                }

                const isRenamingThis = renamingGroupId === block.groupId;

                return (
                  <Fragment key={`group-${block.groupId}`}>
                    <tr className="bg-[#FAF6F1] dark:bg-zinc-800/75">
                      <td colSpan={7} className="px-4 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <FolderKanban className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
                            {isRenamingThis ? (
                              <div
                                className="flex items-center gap-1.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="text"
                                  value={renamingGroupName}
                                  onChange={(e) =>
                                    setRenamingGroupName(e.target.value)
                                  }
                                  className="rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                                />
                                <button
                                  type="button"
                                  disabled={!renamingGroupName.trim()}
                                  onClick={() =>
                                    void handleRenameGroup(
                                      block.records,
                                      renamingGroupName
                                    )
                                  }
                                  className="rounded bg-[#8C5A32] px-2 py-0.5 text-[11px] font-semibold text-white cursor-pointer"
                                >
                                  Guardar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingGroupId(null)}
                                  className="rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[11px] text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <>
                                <span className="font-display text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                  Expediente: {block.groupName}
                                </span>
                                <span className="rounded border border-[#DCDAD3] bg-white px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                                  {block.records.length} proformas
                                </span>
                                <span className="font-mono text-[11px] font-semibold text-[#8C5A32] dark:text-[#D59B69]">
                                  Total conjunto:{' '}
                                  {formatMoney(block.combinedTotal, block.moneda)}
                                </span>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenDetailForRecord(block.records[0], true)
                              }
                              className="inline-flex items-center gap-1 rounded border border-[#8C5A32]/40 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#8C5A32] hover:bg-[#FAF9F6] dark:border-[#C68B59]/40 dark:bg-zinc-900 dark:text-[#D59B69] cursor-pointer"
                            >
                              <ClipboardList className="h-3 w-3" />
                              <span>Gestionar expediente conjunto</span>
                            </button>
                            {!isRenamingThis && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingGroupId(block.groupId);
                                  setRenamingGroupName(block.groupName);
                                }}
                                title="Renombrar expediente"
                                className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                              >
                                <Edit3 className="h-3 w-3" />
                                <span>Renombrar</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={Boolean(savingRecordKey)}
                              onClick={() =>
                                void handleUnmergeAllGroup(block.records)
                              }
                              className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:bg-zinc-900 dark:text-red-300 cursor-pointer"
                            >
                              <Unlink className="h-3 w-3" />
                              <span>Desunir</span>
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                    {block.records.map((member) => renderRow(member, true))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Panel de detalle al tocar una proforma o expediente */}
      {activeDetailRecord && (
        <SeguimientoDetailModal
          primaryRecord={activeDetailRecord}
          groupRecords={activeDetailGroupRecords}
          isGroupMode={detailGroupMode}
          onSwitchGroupMode={setDetailGroupMode}
          mainLogo={mainLogo}
          translationOptions={translationOptions}
          pipelineStages={PIPELINE_STAGES}
          stageSelectClasses={STAGE_SELECT_CLASSES}
          getFollowUpData={getProformaFollowUpData}
          getRecordKey={getSeguimientoRecordKey}
          getReminderStatus={getFollowUpReminderStatus}
          isSaving={Boolean(savingRecordKey)}
          hasAppsScriptUrl={hasAppsScriptUrl}
          driveCatalog={driveCatalog}
          isLoadingDriveCatalog={isLoadingDriveCatalog}
          driveCatalogError={driveCatalogError}
          onRefreshDriveCatalog={(forceRefresh) =>
            void handleRefreshDriveCatalog(forceRefresh)
          }
          onLoadDriveSubfolder={onLoadDriveSubfolder}
          initialFocusTarget={detailFocusTarget}
          onSaveFollowUp={onUpdateFollowUp}
          onSaveGroupFollowUp={handleSaveGroupFollowUp}
          onUnmergeSingle={handleUnmergeSingleRecord}
          onUnmergeAllGroup={handleUnmergeAllGroup}
          onClose={() => {
            setActiveDetailKey(null);
            setDetailGroupMode(false);
            setDetailFocusTarget(null);
          }}
        />
      )}
    </section>
  );
}
