import {
  AlertTriangle,
  BellOff,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Link2,
  ListChecks,
  Loader2,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { DEFAULT_OLMO_MAIN_LOGO } from '../data/defaults';
import {
  DocumentTranslationOptions,
  DrivePdfRef,
  FollowUpActionStatus,
  LogoAsset,
  OperationalDocSection,
  ProformaFollowUpAction,
  ProformaFollowUpData,
  ProformaFollowUpNote,
  ProformaFollowUpReminder,
  ProformaPipelineStage,
  ReminderNotifyFrequency,
  SavedProformaRecord,
} from '../types/proforma';
import {
  buildDrivePdfDownloadUrl,
  DRIVE_OPERATIONAL_PDF_FOLDER_ID,
  DRIVE_PROFORMAS_PDF_FOLDER_ID,
  DrivePdfCatalogResult,
} from '../utils/cloudSync';
import {
  computeProformaTotals,
  formatDateSpanish,
  formatMoney,
  formatProformaNumberLabel,
  resolveFooterLogosForData,
} from '../utils/formatters';
import {
  clampPreviewZoom,
  COMPARE_PREVIEW_ZOOM_STEP,
  CtrlWheelZoomBox,
  DEFAULT_COMPARE_PREVIEW_ZOOM,
  PreviewZoomControls,
} from './PreviewZoomControls';
import { ProformaPreview } from './ProformaPreview';

export const DEFAULT_OPERATIONAL_SECTIONS: Array<{
  id: string;
  title: string;
}> = [
  { id: 'pagos_cliente', title: 'Pagos de cliente' },
  { id: 'pago_proveedores', title: 'Pago a proveedores' },
  { id: 'aduanas_impuestos', title: 'Aduanas e impuestos' },
  { id: 'tracking_logistica', title: 'Tracking / Logística' },
];

export type DetailRightTab = 'notas' | 'acciones' | 'recordatorios' | 'pdfs';

const ACTION_STATUS_META: Record<
  FollowUpActionStatus,
  { label: string; badgeClass: string }
> = {
  pending: {
    label: 'Pendiente',
    badgeClass:
      'border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  },
  in_progress: {
    label: 'En curso',
    badgeClass:
      'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200',
  },
  done: {
    label: 'Completado',
    badgeClass:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
};

function normalizeSectionTitleKey(title: string): string {
  return String(title ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function resolveOperationalSections(
  savedSections?: OperationalDocSection[]
): OperationalDocSection[] {
  const byId = new Map<string, OperationalDocSection>();
  const usedIds = new Set<string>();

  (savedSections ?? []).forEach((sec) => {
    if (!sec || !sec.id) return;
    byId.set(sec.id, sec);
  });

  const resolved: OperationalDocSection[] = DEFAULT_OPERATIONAL_SECTIONS.map(
    (def) => {
      const byExactId = byId.get(def.id);
      const byTitle = (savedSections ?? []).find(
        (s) =>
          normalizeSectionTitleKey(s.title) ===
          normalizeSectionTitleKey(def.title)
      );
      const match = byExactId ?? byTitle;
      if (match) usedIds.add(match.id);
      return {
        id: def.id,
        title: def.title,
        pdfs: match?.pdfs ?? [],
      };
    }
  );

  (savedSections ?? []).forEach((sec) => {
    if (!sec || !sec.id || usedIds.has(sec.id)) return;
    usedIds.add(sec.id);
    resolved.push({
      id: sec.id,
      title: sec.title,
      pdfs: sec.pdfs ?? [],
    });
  });

  return resolved;
}

export function compactOperationalSectionsForStorage(
  sections: OperationalDocSection[]
): OperationalDocSection[] {
  const defaultIds = new Set(DEFAULT_OPERATIONAL_SECTIONS.map((d) => d.id));
  return sections.filter(
    (sec) => sec.pdfs.length > 0 || !defaultIds.has(sec.id)
  );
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

function mergeUniqueNotes(lists: ProformaFollowUpNote[][]): ProformaFollowUpNote[] {
  const map = new Map<string, ProformaFollowUpNote>();
  lists.forEach((list) => {
    list.forEach((item) => {
      if (item?.id && !map.has(item.id)) map.set(item.id, item);
    });
  });
  return Array.from(map.values()).sort((a, b) =>
    String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))
  );
}

function mergeUniqueReminders(
  lists: ProformaFollowUpReminder[][]
): ProformaFollowUpReminder[] {
  const map = new Map<string, ProformaFollowUpReminder>();
  lists.forEach((list) => {
    list.forEach((item) => {
      if (item?.id && !map.has(item.id)) map.set(item.id, item);
    });
  });
  return Array.from(map.values());
}

function mergeUniqueActions(
  lists: ProformaFollowUpAction[][]
): ProformaFollowUpAction[] {
  const map = new Map<string, ProformaFollowUpAction>();
  lists.forEach((list) => {
    list.forEach((item) => {
      if (item?.id && !map.has(item.id)) map.set(item.id, item);
    });
  });
  return Array.from(map.values()).sort((a, b) =>
    String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))
  );
}

export function mergeUniquePdfs(lists: DrivePdfRef[][]): DrivePdfRef[] {
  const map = new Map<string, DrivePdfRef>();
  lists.forEach((list) => {
    list.forEach((item) => {
      if (!item?.id) return;
      const existing = map.get(item.id);
      if (!existing) {
        map.set(item.id, item);
      } else if (!existing.note && item.note) {
        map.set(item.id, { ...existing, note: item.note });
      }
    });
  });
  return Array.from(map.values());
}

export function mergeOperationalSectionsAcrossRecords(
  lists: OperationalDocSection[][]
): OperationalDocSection[] {
  const mergedMap = new Map<string, OperationalDocSection>();
  DEFAULT_OPERATIONAL_SECTIONS.forEach((def) => {
    mergedMap.set(def.id, { id: def.id, title: def.title, pdfs: [] });
  });
  lists.forEach((sections) => {
    resolveOperationalSections(sections).forEach((sec) => {
      const existing = mergedMap.get(sec.id);
      if (existing) {
        existing.pdfs = mergeUniquePdfs([existing.pdfs, sec.pdfs]);
      } else {
        mergedMap.set(sec.id, {
          id: sec.id,
          title: sec.title,
          pdfs: mergeUniquePdfs([sec.pdfs]),
        });
      }
    });
  });
  return compactOperationalSectionsForStorage(Array.from(mergedMap.values()));
}

interface SeguimientoDetailModalProps {
  primaryRecord: SavedProformaRecord;
  groupRecords: SavedProformaRecord[];
  isGroupMode: boolean;
  onSwitchGroupMode: (groupMode: boolean) => void;
  mainLogo?: LogoAsset;
  translationOptions?: DocumentTranslationOptions;
  pipelineStages: ProformaPipelineStage[];
  stageSelectClasses: Record<ProformaPipelineStage, string>;
  getFollowUpData: (rec: SavedProformaRecord) => ProformaFollowUpData;
  getRecordKey: (rec: SavedProformaRecord) => string;
  getReminderStatus: (
    rem: ProformaFollowUpReminder,
    nowMs?: number
  ) => 'overdue' | 'today' | 'upcoming' | 'completed';
  isSaving: boolean;
  hasAppsScriptUrl: boolean;
  driveCatalog: DrivePdfCatalogResult | null;
  isLoadingDriveCatalog: boolean;
  driveCatalogError: string | null;
  onRefreshDriveCatalog: () => void;
  onSaveFollowUp: (
    rec: SavedProformaRecord,
    nextFollowUp: ProformaFollowUpData
  ) => Promise<void>;
  onSaveGroupFollowUp: (
    records: SavedProformaRecord[],
    mutateFollowUp: (prev: ProformaFollowUpData) => ProformaFollowUpData,
    toastMessage?: string
  ) => Promise<void>;
  onUnmergeSingle: (rec: SavedProformaRecord) => Promise<void>;
  onUnmergeAllGroup: (records: SavedProformaRecord[]) => Promise<void>;
  onClose: () => void;
}

export function SeguimientoDetailModal({
  primaryRecord,
  groupRecords,
  isGroupMode,
  onSwitchGroupMode,
  mainLogo,
  translationOptions,
  pipelineStages,
  stageSelectClasses,
  getFollowUpData,
  getRecordKey,
  getReminderStatus,
  isSaving,
  hasAppsScriptUrl,
  driveCatalog,
  isLoadingDriveCatalog,
  driveCatalogError,
  onRefreshDriveCatalog,
  onSaveFollowUp,
  onSaveGroupFollowUp,
  onUnmergeSingle,
  onUnmergeAllGroup,
  onClose,
}: SeguimientoDetailModalProps) {
  const effectiveMainLogo = mainLogo?.dataUrl ? mainLogo : DEFAULT_OLMO_MAIN_LOGO;
  const effectiveTranslationOptions: DocumentTranslationOptions =
    translationOptions ?? { language: 'es', forceEnglishAll: false };

  const primaryFollow = getFollowUpData(primaryRecord);
  const hasGroup = Boolean(primaryFollow.groupId && groupRecords.length > 1);
  const effectiveGroupMode = isGroupMode && hasGroup;
  const targetRecords = effectiveGroupMode ? groupRecords : [primaryRecord];

  // Which proforma is displayed in the read-only ProformaPreview pane
  const [previewRecordKey, setPreviewRecordKey] = useState<string>(() =>
    getRecordKey(primaryRecord)
  );
  const [previewZoom, setPreviewZoom] = useState<number>(
    DEFAULT_COMPARE_PREVIEW_ZOOM
  );
  const [mobilePane, setMobilePane] = useState<'manage' | 'preview'>('manage');
  const [rightTab, setRightTab] = useState<DetailRightTab>('notas');

  // Notes state
  const [newNoteText, setNewNoteText] = useState('');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState('');

  // Actions / Hitos state
  const [newActionTitle, setNewActionTitle] = useState('');
  const [newActionDate, setNewActionDate] = useState('');
  const [newActionResponsible, setNewActionResponsible] = useState('');
  const [newActionStatus, setNewActionStatus] =
    useState<FollowUpActionStatus>('pending');
  const [editingActionId, setEditingActionId] = useState<string | null>(null);
  const [editingActionTitle, setEditingActionTitle] = useState('');
  const [editingActionDate, setEditingActionDate] = useState('');
  const [editingActionResponsible, setEditingActionResponsible] = useState('');

  // Reminders state
  const [newReminderText, setNewReminderText] = useState('');
  const [newReminderDate, setNewReminderDate] = useState('');
  const [newReminderTime, setNewReminderTime] = useState('');
  const [newReminderFrequency, setNewReminderFrequency] =
    useState<ReminderNotifyFrequency>('same_day');
  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);
  const [editingReminderText, setEditingReminderText] = useState('');
  const [editingReminderDate, setEditingReminderDate] = useState('');
  const [editingReminderTime, setEditingReminderTime] = useState('');

  // Drive PDFs & Sections state
  const [proformaPdfSearch, setProformaPdfSearch] = useState('');
  const [showProformaPdfPicker, setShowProformaPdfPicker] = useState(false);
  const [expandedSectionIds, setExpandedSectionIds] = useState<string[]>(() =>
    DEFAULT_OPERATIONAL_SECTIONS.map((s) => s.id)
  );
  const [activePickerSectionId, setActivePickerSectionId] = useState<
    string | null
  >(null);
  const [operationalPdfSearch, setOperationalPdfSearch] = useState('');
  const [showAddSectionForm, setShowAddSectionForm] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [editingPdfNoteKey, setEditingPdfNoteKey] = useState<string | null>(null);
  const [editingPdfNoteText, setEditingPdfNoteText] = useState('');

  // Floating PDF iframe viewer
  const [viewerPdf, setViewerPdf] = useState<{
    pdf: DrivePdfRef;
    sourceLabel: string;
  } | null>(null);

  useEffect(() => {
    setPreviewRecordKey(getRecordKey(primaryRecord));
  }, [primaryRecord, getRecordKey]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isSaving || isLoadingDriveCatalog) return;
      if (viewerPdf) {
        setViewerPdf(null);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [viewerPdf, onClose, isSaving, isLoadingDriveCatalog]);

  useEffect(() => {
    if (
      rightTab === 'pdfs' &&
      hasAppsScriptUrl &&
      !driveCatalog &&
      !isLoadingDriveCatalog &&
      !driveCatalogError
    ) {
      onRefreshDriveCatalog();
    }
  }, [
    rightTab,
    hasAppsScriptUrl,
    driveCatalog,
    isLoadingDriveCatalog,
    driveCatalogError,
    onRefreshDriveCatalog,
  ]);

  const previewRecord = useMemo(() => {
    const found = targetRecords.find(
      (r) => getRecordKey(r) === previewRecordKey
    );
    return found ?? primaryRecord;
  }, [targetRecords, previewRecordKey, getRecordKey, primaryRecord]);

  const previewTotals = useMemo(
    () => computeProformaTotals(previewRecord.data),
    [previewRecord.data]
  );

  const previewFooterLogos = useMemo(
    () => resolveFooterLogosForData(previewRecord.data),
    [previewRecord.data]
  );

  // Aggregate follow-up items cleanly (single proforma or unified group)
  const effectiveFollowUp = useMemo(() => {
    if (!effectiveGroupMode) {
      return {
        notes: primaryFollow.notes,
        reminders: primaryFollow.reminders,
        actions: primaryFollow.actions ?? [],
        proformaPdfs: primaryFollow.proformaPdfs ?? [],
        operationalSections: resolveOperationalSections(
          primaryFollow.operationalSections
        ),
      };
    }
    const allFollows = targetRecords.map((r) => getFollowUpData(r));
    return {
      notes: mergeUniqueNotes(allFollows.map((f) => f.notes)),
      reminders: mergeUniqueReminders(allFollows.map((f) => f.reminders)),
      actions: mergeUniqueActions(allFollows.map((f) => f.actions ?? [])),
      proformaPdfs: mergeUniquePdfs(
        allFollows.map((f) => f.proformaPdfs ?? [])
      ),
      operationalSections: resolveOperationalSections(
        mergeOperationalSectionsAcrossRecords(
          allFollows.map((f) => f.operationalSections ?? [])
        )
      ),
    };
  }, [effectiveGroupMode, primaryFollow, targetRecords, getFollowUpData]);

  const groupCombinedTotal = useMemo(() => {
    return groupRecords.reduce((acc, rec) => {
      const f = getFollowUpData(rec);
      if (f.isDefinitive === false) return acc;
      const t = computeProformaTotals(rec.data);
      return acc + (t.total > 0 ? t.total : rec.total);
    }, 0);
  }, [groupRecords, getFollowUpData]);

  const nowMs = Date.now();
  const sortedReminders = useMemo(() => {
    return [...effectiveFollowUp.reminders].sort((a, b) => {
      if (Boolean(a.completed) !== Boolean(b.completed)) {
        return a.completed ? 1 : -1;
      }
      const ka = `${a.dueDate} ${a.dueTime ?? '99:99'}`;
      const kb = `${b.dueDate} ${b.dueTime ?? '99:99'}`;
      return ka.localeCompare(kb);
    });
  }, [effectiveFollowUp.reminders]);

  const activeRemindersCount = useMemo(
    () => effectiveFollowUp.reminders.filter((r) => !r.completed).length,
    [effectiveFollowUp.reminders]
  );

  const pendingActionsCount = useMemo(
    () =>
      effectiveFollowUp.actions.filter((a) => a.status !== 'done').length,
    [effectiveFollowUp.actions]
  );

  const linkedPdfsCount = useMemo(() => {
    const opsCount = effectiveFollowUp.operationalSections.reduce(
      (sum, sec) => sum + sec.pdfs.length,
      0
    );
    return effectiveFollowUp.proformaPdfs.length + opsCount;
  }, [effectiveFollowUp]);

  const applySharedMutation = async (
    mutator: (current: ProformaFollowUpData) => ProformaFollowUpData,
    toastMsg?: string
  ) => {
    if (effectiveGroupMode) {
      await onSaveGroupFollowUp(targetRecords, mutator, toastMsg);
    } else {
      await onSaveFollowUp(primaryRecord, {
        ...mutator(primaryFollow),
        updatedAt: new Date().toISOString(),
      });
    }
  };

  // --- Notes handlers ---
  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    const text = newNoteText.trim();
    if (!text) return;
    const note: ProformaFollowUpNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      createdAt: new Date().toISOString(),
      stageAtCreation: primaryFollow.stage,
    };
    setNewNoteText('');
    await applySharedMutation((curr) => ({
      ...curr,
      notes: [note, ...(curr.notes ?? [])],
    }));
  };

  const handleSaveEditedNote = async (noteId: string) => {
    const text = editingNoteText.trim();
    if (!text) return;
    setEditingNoteId(null);
    setEditingNoteText('');
    await applySharedMutation((curr) => ({
      ...curr,
      notes: (curr.notes ?? []).map((n) =>
        n.id === noteId ? { ...n, text } : n
      ),
    }));
  };

  const handleDeleteNote = async (noteId: string) => {
    if (editingNoteId === noteId) {
      setEditingNoteId(null);
      setEditingNoteText('');
    }
    await applySharedMutation((curr) => ({
      ...curr,
      notes: (curr.notes ?? []).filter((n) => n.id !== noteId),
    }));
  };

  // --- Actions / Hitos handlers ---
  const handleAddAction = async (e: FormEvent) => {
    e.preventDefault();
    const title = newActionTitle.trim();
    if (!title) return;
    const nowIso = new Date().toISOString();
    const action: ProformaFollowUpAction = {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      status: newActionStatus,
      dueDate: newActionDate.trim() || undefined,
      responsible: newActionResponsible.trim() || undefined,
      createdAt: nowIso,
      completedAt: newActionStatus === 'done' ? nowIso : undefined,
    };
    setNewActionTitle('');
    setNewActionDate('');
    setNewActionResponsible('');
    setNewActionStatus('pending');
    await applySharedMutation((curr) => ({
      ...curr,
      actions: [action, ...(curr.actions ?? [])],
    }));
  };

  const handleChangeActionStatus = async (
    actionId: string,
    status: FollowUpActionStatus
  ) => {
    const nowIso = new Date().toISOString();
    await applySharedMutation((curr) => ({
      ...curr,
      actions: (curr.actions ?? []).map((a) =>
        a.id === actionId
          ? {
              ...a,
              status,
              completedAt: status === 'done' ? nowIso : undefined,
            }
          : a
      ),
    }));
  };

  const handleSaveEditedAction = async (actionId: string) => {
    const title = editingActionTitle.trim();
    if (!title) return;
    setEditingActionId(null);
    await applySharedMutation((curr) => ({
      ...curr,
      actions: (curr.actions ?? []).map((a) =>
        a.id === actionId
          ? {
              ...a,
              title,
              dueDate: editingActionDate.trim() || undefined,
              responsible: editingActionResponsible.trim() || undefined,
            }
          : a
      ),
    }));
  };

  const handleDeleteAction = async (actionId: string) => {
    if (editingActionId === actionId) {
      setEditingActionId(null);
    }
    await applySharedMutation((curr) => ({
      ...curr,
      actions: (curr.actions ?? []).filter((a) => a.id !== actionId),
    }));
  };

  // --- Reminders handlers ---
  const handleAddReminder = async (e: FormEvent) => {
    e.preventDefault();
    const text = newReminderText.trim();
    const dueDate = newReminderDate.trim();
    if (!text || !dueDate) return;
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
    await applySharedMutation((curr) => ({
      ...curr,
      reminders: [reminder, ...(curr.reminders ?? [])],
    }));
  };

  const handleToggleReminderCompleted = async (reminderId: string) => {
    const nowIso = new Date().toISOString();
    await applySharedMutation((curr) => ({
      ...curr,
      reminders: (curr.reminders ?? []).map((rem) =>
        rem.id === reminderId
          ? {
              ...rem,
              completed: !rem.completed,
              completedAt: !rem.completed ? nowIso : undefined,
            }
          : rem
      ),
    }));
  };

  const handleChangeReminderFrequency = async (
    reminderId: string,
    notifyFrequency: ReminderNotifyFrequency
  ) => {
    await applySharedMutation((curr) => ({
      ...curr,
      reminders: (curr.reminders ?? []).map((rem) =>
        rem.id === reminderId ? { ...rem, notifyFrequency } : rem
      ),
    }));
  };

  const handleSaveEditedReminder = async (reminderId: string) => {
    const text = editingReminderText.trim();
    const dueDate = editingReminderDate.trim();
    if (!text || !dueDate) return;
    setEditingReminderId(null);
    await applySharedMutation((curr) => ({
      ...curr,
      reminders: (curr.reminders ?? []).map((rem) =>
        rem.id === reminderId
          ? {
              ...rem,
              text,
              dueDate,
              dueTime: editingReminderTime.trim() || undefined,
            }
          : rem
      ),
    }));
  };

  const handleDeleteReminder = async (reminderId: string) => {
    if (editingReminderId === reminderId) {
      setEditingReminderId(null);
    }
    await applySharedMutation((curr) => ({
      ...curr,
      reminders: (curr.reminders ?? []).filter((r) => r.id !== reminderId),
    }));
  };

  // --- Drive PDFs handlers ---
  const handleLinkProformaPdf = async (pdf: DrivePdfRef) => {
    const cleanNote = pdf.note?.trim().slice(0, 160);
    const lightPdf: DrivePdfRef = {
      id: pdf.id,
      name: pdf.name,
      previewUrl: pdf.previewUrl,
      ...(cleanNote ? { note: cleanNote } : {}),
    };
    setShowProformaPdfPicker(false);
    await applySharedMutation((curr) => {
      const existing = curr.proformaPdfs ?? [];
      if (existing.some((p) => p.id === lightPdf.id)) return curr;
      return {
        ...curr,
        proformaPdfs: [lightPdf, ...existing],
      };
    });
  };

  const handleSaveProformaPdfNote = async (pdfId: string) => {
    const cleanNote = editingPdfNoteText.trim().slice(0, 160);
    setEditingPdfNoteKey(null);
    setEditingPdfNoteText('');
    setViewerPdf((prev) =>
      prev && prev.pdf.id === pdfId
        ? {
            ...prev,
            pdf: {
              ...prev.pdf,
              ...(cleanNote ? { note: cleanNote } : { note: undefined }),
            },
          }
        : prev
    );
    await applySharedMutation((curr) => ({
      ...curr,
      proformaPdfs: (curr.proformaPdfs ?? []).map((p) => {
        if (p.id !== pdfId) return p;
        const { note: _removed, ...rest } = p;
        return cleanNote ? { ...rest, note: cleanNote } : rest;
      }),
    }));
  };

  const handleUnlinkProformaPdf = async (pdfId: string) => {
    if (editingPdfNoteKey === `proforma:${pdfId}`) {
      setEditingPdfNoteKey(null);
      setEditingPdfNoteText('');
    }
    await applySharedMutation((curr) => ({
      ...curr,
      proformaPdfs: (curr.proformaPdfs ?? []).filter((p) => p.id !== pdfId),
    }));
  };

  const handleToggleSectionExpanded = (secId: string) => {
    setExpandedSectionIds((prev) =>
      prev.includes(secId) ? prev.filter((id) => id !== secId) : [...prev, secId]
    );
  };

  const handleAddOperationalSection = async (e: FormEvent) => {
    e.preventDefault();
    const title = newSectionTitle.trim();
    if (!title) return;
    const newId = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setNewSectionTitle('');
    setShowAddSectionForm(false);
    setExpandedSectionIds((prev) => [...prev, newId]);
    await applySharedMutation((curr) => {
      const resolved = resolveOperationalSections(curr.operationalSections);
      if (
        resolved.some(
          (s) =>
            normalizeSectionTitleKey(s.title) === normalizeSectionTitleKey(title)
        )
      ) {
        return curr;
      }
      const next = [...resolved, { id: newId, title, pdfs: [] }];
      return {
        ...curr,
        operationalSections: compactOperationalSectionsForStorage(next),
      };
    });
  };

  const handleDeleteCustomSection = async (sectionId: string) => {
    await applySharedMutation((curr) => {
      const resolved = resolveOperationalSections(curr.operationalSections);
      const next = resolved.filter((s) => s.id !== sectionId);
      return {
        ...curr,
        operationalSections: compactOperationalSectionsForStorage(next),
      };
    });
  };

  const handleLinkOperationalPdf = async (
    sectionId: string,
    sectionTitle: string,
    pdf: DrivePdfRef
  ) => {
    const cleanNote = pdf.note?.trim().slice(0, 160);
    const lightPdf: DrivePdfRef = {
      id: pdf.id,
      name: pdf.name,
      previewUrl: pdf.previewUrl,
      ...(cleanNote ? { note: cleanNote } : {}),
    };
    setActivePickerSectionId(null);
    await applySharedMutation((curr) => {
      const resolved = resolveOperationalSections(curr.operationalSections);
      const hasSection = resolved.some((s) => s.id === sectionId);
      const nextSections = hasSection
        ? resolved.map((sec) => {
            if (sec.id !== sectionId) return sec;
            if (sec.pdfs.some((p) => p.id === lightPdf.id)) return sec;
            return { ...sec, pdfs: [...sec.pdfs, lightPdf] };
          })
        : [...resolved, { id: sectionId, title: sectionTitle, pdfs: [lightPdf] }];
      return {
        ...curr,
        operationalSections: compactOperationalSectionsForStorage(nextSections),
      };
    });
  };

  const handleSaveOperationalPdfNote = async (
    sectionId: string,
    pdfId: string
  ) => {
    const cleanNote = editingPdfNoteText.trim().slice(0, 160);
    setEditingPdfNoteKey(null);
    setEditingPdfNoteText('');
    setViewerPdf((prev) =>
      prev && prev.pdf.id === pdfId
        ? {
            ...prev,
            pdf: {
              ...prev.pdf,
              ...(cleanNote ? { note: cleanNote } : { note: undefined }),
            },
          }
        : prev
    );
    await applySharedMutation((curr) => {
      const resolved = resolveOperationalSections(curr.operationalSections);
      const nextSections = resolved.map((sec) =>
        sec.id === sectionId
          ? {
              ...sec,
              pdfs: sec.pdfs.map((p) => {
                if (p.id !== pdfId) return p;
                const { note: _removed, ...rest } = p;
                return cleanNote ? { ...rest, note: cleanNote } : rest;
              }),
            }
          : sec
      );
      return {
        ...curr,
        operationalSections: compactOperationalSectionsForStorage(nextSections),
      };
    });
  };

  const handleUnlinkOperationalPdf = async (
    sectionId: string,
    pdfId: string
  ) => {
    if (editingPdfNoteKey === `op:${sectionId}:${pdfId}`) {
      setEditingPdfNoteKey(null);
      setEditingPdfNoteText('');
    }
    await applySharedMutation((curr) => {
      const resolved = resolveOperationalSections(curr.operationalSections);
      const nextSections = resolved.map((sec) =>
        sec.id === sectionId
          ? { ...sec, pdfs: sec.pdfs.filter((p) => p.id !== pdfId) }
          : sec
      );
      return {
        ...curr,
        operationalSections: compactOperationalSectionsForStorage(nextSections),
      };
    });
  };

  const filteredDriveProformaPdfs = useMemo(() => {
    const list = driveCatalog?.proformasPdfs ?? [];
    const q = normalizeSectionTitleKey(proformaPdfSearch);
    if (!q) return list;
    return list.filter((p) => normalizeSectionTitleKey(p.name).includes(q));
  }, [driveCatalog, proformaPdfSearch]);

  const filteredDriveOperationalPdfs = useMemo(() => {
    const list = driveCatalog?.operationalPdfs ?? [];
    const q = normalizeSectionTitleKey(operationalPdfSearch);
    if (!q) return list;
    return list.filter((p) => normalizeSectionTitleKey(p.name).includes(q));
  }, [driveCatalog, operationalPdfSearch]);

  const primaryTotals = computeProformaTotals(primaryRecord.data);
  const primaryTotalVal =
    primaryTotals.total > 0 ? primaryTotals.total : primaryRecord.total;
  const defaultSectionIdsSet = new Set(
    DEFAULT_OPERATIONAL_SECTIONS.map((s) => s.id)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="seguimiento-detail-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/55 p-2 sm:p-4 backdrop-blur-[1px] dark:bg-black/80"
    >
      <div className="flex h-[94vh] w-full max-w-[1440px] flex-col overflow-hidden rounded-xl border border-[#E5E4DF] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        {/* Encabezado principal del panel de detalle */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E4DF] bg-[#FAF9F6] px-4 py-3 sm:px-5 dark:border-zinc-800 dark:bg-zinc-800/70">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="seguimiento-detail-title"
                className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
              >
                {effectiveGroupMode
                  ? `Expediente unificado · ${primaryFollow.groupName || 'Sin nombre'}`
                  : `Seguimiento · Proforma ${formatProformaNumberLabel(primaryRecord)}`}
              </h3>
              <span className="rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                Solo consulta + seguimiento
              </span>
              {isSaving && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8C5A32] dark:text-[#D59B69]">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Sincronizando en PROFORMAS...
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-zinc-600 dark:text-zinc-400">
              {effectiveGroupMode ? (
                <>
                  {groupRecords.length} proformas unificadas:{' '}
                  {groupRecords
                    .map((r) => formatProformaNumberLabel(r))
                    .join(', ')}{' '}
                  · Total definitivo conjunto:{' '}
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {formatMoney(
                      groupCombinedTotal,
                      primaryRecord.data.clientProject.moneda
                    )}
                  </span>
                </>
              ) : (
                <>
                  {primaryRecord.data.clientProject.cliente.trim() ||
                    'Sin cliente'}{' '}
                  ·{' '}
                  {primaryRecord.data.clientProject.proyecto.trim() ||
                    'Sin proyecto'}{' '}
                  ·{' '}
                  <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                    {formatMoney(
                      primaryTotalVal,
                      primaryRecord.data.clientProject.moneda
                    )}
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!effectiveGroupMode && (
              <>
                <button
                  type="button"
                  role="switch"
                  aria-checked={primaryFollow.isDefinitive !== false}
                  disabled={isSaving}
                  onClick={() =>
                    void onSaveFollowUp(primaryRecord, {
                      ...primaryFollow,
                      isDefinitive: !(primaryFollow.isDefinitive !== false),
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                    primaryFollow.isDefinitive !== false
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-zinc-300 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  <span
                    className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border ${
                      primaryFollow.isDefinitive !== false
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-zinc-400 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                    }`}
                  >
                    {primaryFollow.isDefinitive !== false && (
                      <Check className="h-2.5 w-2.5" />
                    )}
                  </span>
                  <span>
                    {primaryFollow.isDefinitive !== false
                      ? 'Versión definitiva'
                      : 'Versión no definitiva'}
                  </span>
                </button>
                <select
                  aria-label="Estado comercial"
                  value={primaryFollow.stage}
                  disabled={isSaving}
                  onChange={(e) =>
                    void onSaveFollowUp(primaryRecord, {
                      ...primaryFollow,
                      stage: e.target.value as ProformaPipelineStage,
                      updatedAt: new Date().toISOString(),
                    })
                  }
                  className={`rounded-md border px-2.5 py-1.5 text-xs font-semibold focus:outline-none cursor-pointer ${stageSelectClasses[primaryFollow.stage]}`}
                >
                  {pipelineStages.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel de detalle"
              className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Franja contextual si pertenece a un expediente unificado */}
        {hasGroup && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/70 px-4 py-2 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
            <div className="flex flex-wrap items-center gap-2 text-amber-950 dark:text-amber-200">
              <Link2 className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#D59B69]" />
              <span className="font-semibold">
                Expediente: {primaryFollow.groupName || 'Grupo unificado'}
              </span>
              <span className="text-[11px] opacity-80">
                ({groupRecords.length} proformas vinculadas)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSwitchGroupMode(!effectiveGroupMode)}
                className="rounded border border-[#8C5A32]/40 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#8C5A32] hover:bg-[#FAF6F1] dark:border-[#C68B59]/50 dark:bg-zinc-900 dark:text-[#D59B69] cursor-pointer"
              >
                {effectiveGroupMode
                  ? `Ver solo ${formatProformaNumberLabel(primaryRecord)}`
                  : 'Gestionar expediente en conjunto'}
              </button>
              {!effectiveGroupMode ? (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void onUnmergeSingle(primaryRecord)}
                  className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:bg-zinc-900 dark:text-red-300 cursor-pointer"
                >
                  <Unlink className="h-3 w-3" />
                  <span>Desunir esta proforma</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void onUnmergeAllGroup(groupRecords)}
                  className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-800 dark:bg-zinc-900 dark:text-red-300 cursor-pointer"
                >
                  <Unlink className="h-3 w-3" />
                  <span>Desunir expediente</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Selector rápido de panel en pantallas móviles / medianas */}
        <div className="flex items-center gap-1 border-b border-[#E5E4DF] bg-white px-4 py-2 lg:hidden dark:border-zinc-800 dark:bg-zinc-900">
          <button
            type="button"
            onClick={() => setMobilePane('manage')}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              mobilePane === 'manage'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'bg-[#FAF9F6] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            Seguimiento y Documentos
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('preview')}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
              mobilePane === 'preview'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'bg-[#FAF9F6] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
            }`}
          >
            Proforma (Solo lectura)
          </button>
        </div>

        {/* Cuerpo dividido: Izquierda Proforma solo lectura | Derecha Seguimiento + Hitos + Recordatorios + PDFs Drive */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
          {/* Columna izquierda: Vista previa de proforma en modo solo lectura */}
          <div
            className={`min-h-0 flex-col border-b border-[#E5E4DF] bg-[#F5F4EF] lg:col-span-6 lg:border-b-0 lg:border-r dark:border-zinc-800 dark:bg-zinc-950 ${
              mobilePane === 'preview' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                  <Eye className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#D59B69]" />
                  <span>Vista previa (Solo lectura)</span>
                </span>
                {effectiveGroupMode && (
                  <div className="flex flex-wrap items-center gap-1">
                    {groupRecords.map((rec) => {
                      const k = getRecordKey(rec);
                      const isCurr = k === getRecordKey(previewRecord);
                      return (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setPreviewRecordKey(k)}
                          className={`rounded px-2 py-0.5 font-mono text-[10.5px] font-semibold cursor-pointer ${
                            isCurr
                              ? 'bg-[#8C5A32] text-white dark:bg-[#C68B59] dark:text-zinc-950'
                              : 'border border-[#DCDAD3] bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                          }`}
                        >
                          {formatProformaNumberLabel(rec)}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <PreviewZoomControls
                zoom={previewZoom}
                defaultZoom={DEFAULT_COMPARE_PREVIEW_ZOOM}
                contextLabel={`Proforma ${formatProformaNumberLabel(previewRecord)}`}
                onChangeZoom={setPreviewZoom}
              />
            </div>

            <CtrlWheelZoomBox
              onZoomStep={(dir) =>
                setPreviewZoom((prev) =>
                  clampPreviewZoom(prev + dir * COMPARE_PREVIEW_ZOOM_STEP)
                )
              }
              className="min-h-0 flex-1 overflow-auto p-3 sm:p-4"
            >
              <div
                className="mx-auto w-[816px]"
                style={{ zoom: previewZoom }}
              >
                <ProformaPreview
                  data={previewRecord.data}
                  totals={previewTotals}
                  mainLogo={effectiveMainLogo}
                  footerLogos={previewFooterLogos}
                  translationOptions={effectiveTranslationOptions}
                  compactReadOnly
                  idPrefix="seg-detail-preview-"
                />
              </div>
            </CtrlWheelZoomBox>
          </div>

          {/* Columna derecha: Notas, Acciones/Hitos, Recordatorios, PDFs Drive */}
          <div
            className={`min-h-0 flex-col bg-white lg:col-span-6 dark:bg-zinc-900 ${
              mobilePane === 'manage' ? 'flex' : 'hidden lg:flex'
            }`}
          >
            {/* Pestañas internas */}
            <div
              role="tablist"
              aria-label="Secciones de gestión de seguimiento"
              className="flex flex-wrap items-center gap-1 border-b border-[#E5E4DF] bg-[#FAF9F6] px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'notas'}
                onClick={() => setRightTab('notas')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  rightTab === 'notas'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                <span>Notas ({effectiveFollowUp.notes.length})</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'acciones'}
                onClick={() => setRightTab('acciones')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  rightTab === 'acciones'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" />
                <span>
                  Acciones / Hitos (
                  {pendingActionsCount > 0
                    ? `${pendingActionsCount} pend.`
                    : effectiveFollowUp.actions.length}
                  )
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'recordatorios'}
                onClick={() => setRightTab('recordatorios')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  rightTab === 'recordatorios'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                <BellRing className="h-3.5 w-3.5" />
                <span>
                  Recordatorios (
                  {activeRemindersCount > 0
                    ? `${activeRemindersCount} act.`
                    : effectiveFollowUp.reminders.length}
                  )
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={rightTab === 'pdfs'}
                onClick={() => setRightTab('pdfs')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  rightTab === 'pdfs'
                    ? 'bg-[#8C5A32] text-white dark:bg-[#C68B59] dark:text-zinc-950'
                    : 'text-zinc-600 hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:bg-zinc-800'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>PDFs Drive ({linkedPdfsCount})</span>
              </button>
            </div>

            {/* Contenido desplazable de la pestaña derecha */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              {/* TAB: NOTAS */}
              {rightTab === 'notas' && (
                <div className="space-y-4">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Notas de seguimiento ({effectiveFollowUp.notes.length})
                    </h4>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {effectiveGroupMode
                        ? 'Las notas creadas o editadas aquí se comparten con todas las proformas del expediente.'
                        : 'Notas libres con fecha de creación sincronizadas en Datos_JSON.'}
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
                        disabled={!newNoteText.trim() || isSaving}
                        className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-45 cursor-pointer dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Agregar nota</span>
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {effectiveFollowUp.notes.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-3 py-6 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/40 dark:text-zinc-400">
                        Sin notas registradas todavía.
                      </div>
                    ) : (
                      effectiveFollowUp.notes.map((note) => {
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
                                  onChange={(e) =>
                                    setEditingNoteText(e.target.value)
                                  }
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
                                    disabled={
                                      !editingNoteText.trim() || isSaving
                                    }
                                    onClick={() =>
                                      void handleSaveEditedNote(note.id)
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
                                      disabled={isSaving}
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
                                      disabled={isSaving}
                                      onClick={() =>
                                        void handleDeleteNote(note.id)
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
              )}

              {/* TAB: ACCIONES / HITOS */}
              {rightTab === 'acciones' && (
                <div className="space-y-4">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Acciones / Hitos ({effectiveFollowUp.actions.length})
                    </h4>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      Registra entregables, hitos operativos, aprobaciones y
                      avances comerciales clave.
                    </p>
                  </div>

                  <form
                    onSubmit={handleAddAction}
                    className="space-y-2.5 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3 dark:border-zinc-800 dark:bg-zinc-800/40"
                  >
                    <input
                      type="text"
                      value={newActionTitle}
                      onChange={(e) => setNewActionTitle(e.target.value)}
                      placeholder="Ej: Aprobación de planos, toma de medidas, envío de muestras..."
                      className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="seg-action-date"
                          className="mb-0.5 block text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Fecha hito (opc.)
                        </label>
                        <input
                          id="seg-action-date"
                          type="date"
                          value={newActionDate}
                          onChange={(e) => setNewActionDate(e.target.value)}
                          className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="seg-action-owner"
                          className="mb-0.5 block text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Responsable (opc.)
                        </label>
                        <input
                          id="seg-action-owner"
                          type="text"
                          value={newActionResponsible}
                          onChange={(e) =>
                            setNewActionResponsible(e.target.value)
                          }
                          placeholder="Nombre..."
                          className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="seg-action-status"
                          className="mb-0.5 block text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Estado
                        </label>
                        <select
                          id="seg-action-status"
                          value={newActionStatus}
                          onChange={(e) =>
                            setNewActionStatus(
                              e.target.value as FollowUpActionStatus
                            )
                          }
                          className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        >
                          <option value="pending">Pendiente</option>
                          <option value="in_progress">En curso</option>
                          <option value="done">Completado</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!newActionTitle.trim() || isSaving}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#8C5A32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer dark:bg-[#C68B59] dark:text-zinc-950"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Agregar acción / hito</span>
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {effectiveFollowUp.actions.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-3 py-6 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/40 dark:text-zinc-400">
                        Sin acciones o hitos registrados todavía.
                      </div>
                    ) : (
                      effectiveFollowUp.actions.map((action) => {
                        const isEditing = editingActionId === action.id;
                        const statusMeta = ACTION_STATUS_META[action.status];
                        return (
                          <div
                            key={action.id}
                            className={`rounded-lg border p-3 text-xs ${
                              action.status === 'done'
                                ? 'border-[#E5E4DF] bg-zinc-50/80 opacity-80 dark:border-zinc-800 dark:bg-zinc-800/30'
                                : 'border-[#E5E4DF] bg-white dark:border-zinc-800 dark:bg-zinc-800/60'
                            }`}
                          >
                            {isEditing ? (
                              <div className="space-y-2">
                                <input
                                  type="text"
                                  value={editingActionTitle}
                                  onChange={(e) =>
                                    setEditingActionTitle(e.target.value)
                                  }
                                  className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="date"
                                    value={editingActionDate}
                                    onChange={(e) =>
                                      setEditingActionDate(e.target.value)
                                    }
                                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                  <input
                                    type="text"
                                    value={editingActionResponsible}
                                    onChange={(e) =>
                                      setEditingActionResponsible(e.target.value)
                                    }
                                    placeholder="Responsable..."
                                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                </div>
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingActionId(null)}
                                    className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    disabled={
                                      !editingActionTitle.trim() || isSaving
                                    }
                                    onClick={() =>
                                      void handleSaveEditedAction(action.id)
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
                                  <div className="flex min-w-0 flex-1 items-start gap-2">
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() =>
                                        void handleChangeActionStatus(
                                          action.id,
                                          action.status === 'done'
                                            ? 'pending'
                                            : 'done'
                                        )
                                      }
                                      className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border cursor-pointer ${
                                        action.status === 'done'
                                          ? 'border-emerald-600 bg-emerald-600 text-white'
                                          : 'border-zinc-400 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                                      }`}
                                      title={
                                        action.status === 'done'
                                          ? 'Marcar como pendiente'
                                          : 'Marcar como completado'
                                      }
                                    >
                                      {action.status === 'done' && (
                                        <Check className="h-3 w-3" />
                                      )}
                                    </button>
                                    <div className="min-w-0 flex-1">
                                      <p
                                        className={`font-medium ${
                                          action.status === 'done'
                                            ? 'line-through text-zinc-500 dark:text-zinc-400'
                                            : 'text-zinc-900 dark:text-zinc-100'
                                        }`}
                                      >
                                        {action.title}
                                      </p>
                                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px] text-zinc-500 dark:text-zinc-400">
                                        <select
                                          aria-label={`Estado de ${action.title}`}
                                          value={action.status}
                                          disabled={isSaving}
                                          onChange={(e) =>
                                            void handleChangeActionStatus(
                                              action.id,
                                              e.target
                                                .value as FollowUpActionStatus
                                            )
                                          }
                                          className={`rounded border px-1.5 py-0.5 text-[10.5px] font-semibold focus:outline-none cursor-pointer ${statusMeta.badgeClass}`}
                                        >
                                          <option value="pending">
                                            Pendiente
                                          </option>
                                          <option value="in_progress">
                                            En curso
                                          </option>
                                          <option value="done">
                                            Completado
                                          </option>
                                        </select>
                                        {action.dueDate && (
                                          <span className="tabular-nums">
                                            {formatDateSpanish(action.dueDate)}
                                          </span>
                                        )}
                                        {action.responsible && (
                                          <span className="rounded bg-[#FAF6F1] px-1.5 py-0.5 font-medium text-[#8C5A32] dark:bg-zinc-900 dark:text-[#D59B69]">
                                            {action.responsible}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => {
                                        setEditingActionId(action.id);
                                        setEditingActionTitle(action.title);
                                        setEditingActionDate(
                                          action.dueDate ?? ''
                                        );
                                        setEditingActionResponsible(
                                          action.responsible ?? ''
                                        );
                                      }}
                                      title="Editar acción / hito"
                                      aria-label="Editar acción / hito"
                                      className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() =>
                                        void handleDeleteAction(action.id)
                                      }
                                      title="Eliminar acción / hito"
                                      aria-label="Eliminar acción / hito"
                                      className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* TAB: RECORDATORIOS */}
              {rightTab === 'recordatorios' && (
                <div className="space-y-4">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Recordatorios ({effectiveFollowUp.reminders.length})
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
                          htmlFor="seg-detail-rem-date"
                          className="mb-0.5 block text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Fecha *
                        </label>
                        <input
                          id="seg-detail-rem-date"
                          type="date"
                          required
                          value={newReminderDate}
                          onChange={(e) => setNewReminderDate(e.target.value)}
                          className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="seg-detail-rem-time"
                          className="mb-0.5 block text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Hora (opc.)
                        </label>
                        <input
                          id="seg-detail-rem-time"
                          type="time"
                          value={newReminderTime}
                          onChange={(e) => setNewReminderTime(e.target.value)}
                          className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="seg-detail-rem-freq"
                          className="mb-0.5 block text-[10.5px] font-semibold text-zinc-600 dark:text-zinc-400"
                        >
                          Aviso campana
                        </label>
                        <select
                          id="seg-detail-rem-freq"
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
                          isSaving
                        }
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#8C5A32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer dark:bg-[#C68B59] dark:text-zinc-950"
                      >
                        <BellRing className="h-3.5 w-3.5" />
                        <span>Programar recordatorio</span>
                      </button>
                    </div>
                  </form>

                  <div className="space-y-2">
                    {sortedReminders.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-3 py-6 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/40 dark:text-zinc-400">
                        Sin recordatorios programados todavía.
                      </div>
                    ) : (
                      sortedReminders.map((rem) => {
                        const status = getReminderStatus(rem, nowMs);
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
                                  onChange={(e) =>
                                    setEditingReminderText(e.target.value)
                                  }
                                  className="w-full rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="date"
                                    value={editingReminderDate}
                                    onChange={(e) =>
                                      setEditingReminderDate(e.target.value)
                                    }
                                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                  <input
                                    type="time"
                                    value={editingReminderTime}
                                    onChange={(e) =>
                                      setEditingReminderTime(e.target.value)
                                    }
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
                                      isSaving
                                    }
                                    onClick={() =>
                                      void handleSaveEditedReminder(rem.id)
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
                                    disabled={isSaving}
                                    onClick={() =>
                                      void handleToggleReminderCompleted(rem.id)
                                    }
                                    className="flex flex-1 items-start gap-2 text-left cursor-pointer"
                                  >
                                    <span
                                      className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                        rem.completed
                                          ? 'border-emerald-600 bg-emerald-600 text-white'
                                          : 'border-zinc-400 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                                      }`}
                                    >
                                      {rem.completed && (
                                        <Check className="h-3 w-3" />
                                      )}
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
                                      disabled={isSaving}
                                      onClick={() => {
                                        setEditingReminderId(rem.id);
                                        setEditingReminderText(rem.text);
                                        setEditingReminderDate(rem.dueDate);
                                        setEditingReminderTime(
                                          rem.dueTime ?? ''
                                        );
                                      }}
                                      title="Editar recordatorio"
                                      aria-label="Editar recordatorio"
                                      className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() =>
                                        void handleDeleteReminder(rem.id)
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
                                    disabled={isSaving}
                                    onChange={(e) =>
                                      void handleChangeReminderFrequency(
                                        rem.id,
                                        e.target
                                          .value as ReminderNotifyFrequency
                                      )
                                    }
                                    className="rounded border border-[#DCDAD3] bg-white px-1.5 py-0.5 text-[10.5px] font-medium text-zinc-700 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                                  >
                                    <option value="day_before">Día antes</option>
                                    <option value="same_day">Mismo día</option>
                                    <option value="never">Nunca</option>
                                  </select>
                                  {rem.notifyFrequency === 'never' && (
                                    <span className="inline-flex items-center gap-1 text-zinc-400">
                                      <BellOff className="h-3 w-3" /> Silenciado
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
              )}

              {/* TAB: PDFs DE GOOGLE DRIVE */}
              {rightTab === 'pdfs' && (
                <div className="space-y-5">
                  {/* Barra de conexión / recarga de Drive vía Apps Script (?action=listDrivePdfs) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-800/50">
                    <div>
                      <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        Archivos PDF en Google Drive
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Solo se guardan referencias ligeras (id, name,
                        previewUrl, nota corta) en{' '}
                        <span className="font-mono">Datos_JSON</span>.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!hasAppsScriptUrl || isLoadingDriveCatalog}
                      onClick={onRefreshDriveCatalog}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          isLoadingDriveCatalog ? 'animate-spin' : ''
                        }`}
                      />
                      <span>
                        {isLoadingDriveCatalog
                          ? 'Cargando Drive...'
                          : 'Actualizar lista Drive'}
                      </span>
                    </button>
                  </div>

                  {!hasAppsScriptUrl && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                      Configura primero la URL de Google Apps Script en Integración
                      para listar PDFs de Drive.
                    </div>
                  )}

                  {driveCatalogError && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{driveCatalogError}</span>
                    </div>
                  )}

                  {/* ORIGEN 1: Proformas PDF (1TxhCJ1R6_roVP4y8uhOID9cALmHlZ3QO) */}
                  <section className="rounded-xl border border-[#E5E4DF] bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950/50">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <FileText className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
                          <h4 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            Proformas PDF (Cotización final emitida)
                          </h4>
                        </div>
                        <p className="mt-0.5 font-mono text-[10.5px] text-zinc-400">
                          Carpeta Drive: {DRIVE_PROFORMAS_PDF_FOLDER_ID}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowProformaPdfPicker((prev) => !prev);
                          if (!driveCatalog && hasAppsScriptUrl && !isLoadingDriveCatalog) {
                            onRefreshDriveCatalog();
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[#8C5A32]/40 bg-[#FAF6F1] px-2.5 py-1 text-xs font-semibold text-[#8C5A32] hover:bg-[#F3EBE1] dark:border-[#C68B59]/40 dark:bg-zinc-800 dark:text-[#D59B69] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>
                          {showProformaPdfPicker
                            ? 'Cerrar selector'
                            : 'Vincular Proforma PDF'}
                        </span>
                      </button>
                    </div>

                    {/* PDFs vinculados de Proformas PDF */}
                    <div className="mt-3 space-y-2">
                      {effectiveFollowUp.proformaPdfs.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-[#DCDAD3] bg-[#FAF9F6] px-3 py-3 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/40 dark:text-zinc-400">
                          Sin cotización PDF final vinculada todavía.
                        </p>
                      ) : (
                        effectiveFollowUp.proformaPdfs.map((pdf) => {
                          const noteKey = `proforma:${pdf.id}`;
                          const isEditingNote = editingPdfNoteKey === noteKey;
                          return (
                            <div
                              key={pdf.id}
                              className="space-y-2 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <FileText className="h-4 w-4 shrink-0 text-[#8C5A32] dark:text-[#D59B69]" />
                                    <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                                      {pdf.name}
                                    </span>
                                  </div>
                                  {pdf.note && !isEditingNote && (
                                    <p className="mt-1 pl-6 text-[11px] text-zinc-600 dark:text-zinc-300">
                                      <span className="font-semibold text-[#8C5A32] dark:text-[#D59B69]">
                                        Nota:
                                      </span>{' '}
                                      {pdf.note}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() => {
                                      setEditingPdfNoteKey(noteKey);
                                      setEditingPdfNoteText(pdf.note ?? '');
                                    }}
                                    title={
                                      pdf.note
                                        ? 'Editar nota corta'
                                        : 'Agregar nota corta'
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                                  >
                                    <Edit3 className="h-3 w-3" />
                                    <span>
                                      {pdf.note ? 'Editar nota' : 'Nota corta'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setViewerPdf({
                                        pdf,
                                        sourceLabel: 'Proformas PDF',
                                      })
                                    }
                                    className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                                  >
                                    <Eye className="h-3 w-3" />
                                    <span>Ver PDF</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() =>
                                      void handleUnlinkProformaPdf(pdf.id)
                                    }
                                    title="Desvincular PDF"
                                    aria-label={`Desvincular ${pdf.name}`}
                                    className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>

                              {isEditingNote && (
                                <div className="flex flex-wrap items-center gap-1.5 pl-6">
                                  <input
                                    type="text"
                                    maxLength={160}
                                    value={editingPdfNoteText}
                                    onChange={(e) =>
                                      setEditingPdfNoteText(e.target.value)
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleSaveProformaPdfNote(pdf.id);
                                      } else if (e.key === 'Escape') {
                                        e.stopPropagation();
                                        setEditingPdfNoteKey(null);
                                        setEditingPdfNoteText('');
                                      }
                                    }}
                                    placeholder="Nota corta (ej. monto, versión, referencia)..."
                                    aria-label={`Nota corta para ${pdf.name}`}
                                    className="min-w-[180px] flex-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                  />
                                  <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                                    {editingPdfNoteText.length}/160
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() =>
                                      void handleSaveProformaPdfNote(pdf.id)
                                    }
                                    className="rounded bg-[#8C5A32] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#734827] disabled:opacity-50 cursor-pointer"
                                  >
                                    Guardar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPdfNoteKey(null);
                                      setEditingPdfNoteText('');
                                    }}
                                    className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Selector buscable de Drive para Proformas PDF */}
                    {showProformaPdfPicker && (
                      <div className="mt-3 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-3 dark:border-zinc-700 dark:bg-zinc-900">
                        <div className="relative mb-2">
                          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                          <input
                            type="text"
                            value={proformaPdfSearch}
                            onChange={(e) => setProformaPdfSearch(e.target.value)}
                            placeholder="Buscar archivo PDF en carpeta Proformas..."
                            className="w-full rounded-md border border-[#DCDAD3] bg-white py-1.5 pl-8 pr-3 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                          />
                        </div>
                        <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                          {isLoadingDriveCatalog ? (
                            <p className="py-4 text-center text-xs text-zinc-500">
                              Consultando archivos en Google Drive...
                            </p>
                          ) : filteredDriveProformaPdfs.length === 0 ? (
                            <p className="py-4 text-center text-xs text-zinc-500">
                              No se encontraron PDFs en esta carpeta.
                            </p>
                          ) : (
                            filteredDriveProformaPdfs.map((pdf) => {
                              const alreadyLinked =
                                effectiveFollowUp.proformaPdfs.some(
                                  (p) => p.id === pdf.id
                                );
                              return (
                                <div
                                  key={pdf.id}
                                  className="flex items-center justify-between gap-2 rounded border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                                >
                                  <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                                    {pdf.name}
                                  </span>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewerPdf({
                                          pdf,
                                          sourceLabel: 'Proformas PDF',
                                        })
                                      }
                                      className="rounded border border-[#DCDAD3] px-1.5 py-0.5 text-[10.5px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 cursor-pointer"
                                    >
                                      Vista
                                    </button>
                                    <button
                                      type="button"
                                      disabled={alreadyLinked || isSaving}
                                      onClick={() =>
                                        void handleLinkProformaPdf(pdf)
                                      }
                                      className={`rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                                        alreadyLinked
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                          : 'bg-[#8C5A32] text-white hover:bg-[#734827] dark:bg-[#C68B59] dark:text-zinc-950'
                                      }`}
                                    >
                                      {alreadyLinked ? 'Vinculado' : 'Vincular'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* ORIGEN 2: Documentos Operativos y Comprobantes (1hOqiq5kFa1k-344oDRGkgVn_GRpD9VwE) */}
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <FolderOpen className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
                          <h4 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                            Documentos Operativos y Comprobantes
                          </h4>
                        </div>
                        <p className="mt-0.5 font-mono text-[10.5px] text-zinc-400">
                          Carpeta Drive: {DRIVE_OPERATIONAL_PDF_FOLDER_ID}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowAddSectionForm((prev) => !prev)}
                        className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#D59B69]" />
                        <span>+ Agregar sección</span>
                      </button>
                    </div>

                    {showAddSectionForm && (
                      <form
                        onSubmit={handleAddOperationalSection}
                        className="flex flex-wrap items-center gap-2 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-2.5 dark:border-zinc-700 dark:bg-zinc-800/60"
                      >
                        <input
                          type="text"
                          value={newSectionTitle}
                          onChange={(e) => setNewSectionTitle(e.target.value)}
                          placeholder="Nombre de la nueva categoría (ej: Garantías, Planos firmados)..."
                          className="min-w-[200px] flex-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                        <button
                          type="submit"
                          disabled={!newSectionTitle.trim() || isSaving}
                          className="rounded-md bg-[#8C5A32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer"
                        >
                          Crear sección
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddSectionForm(false);
                            setNewSectionTitle('');
                          }}
                          className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </form>
                    )}

                    <div className="space-y-2.5">
                      {effectiveFollowUp.operationalSections.map((sec) => {
                        const isExpanded = expandedSectionIds.includes(sec.id);
                        const isPickerOpen = activePickerSectionId === sec.id;
                        const isCustom = !defaultSectionIdsSet.has(sec.id);

                        return (
                          <div
                            key={sec.id}
                            className="overflow-hidden rounded-xl border border-[#E5E4DF] bg-white dark:border-zinc-800 dark:bg-zinc-950/50"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF9F6] px-3.5 py-2.5 dark:bg-zinc-800/60">
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleSectionExpanded(sec.id)
                                }
                                className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4 shrink-0 text-zinc-500" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
                                )}
                                <span className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                                  {sec.title}
                                </span>
                                <span className="rounded border border-[#DCDAD3] bg-white px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-zinc-600 tabular-nums dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                                  {sec.pdfs.length}
                                </span>
                              </button>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!isExpanded) {
                                      handleToggleSectionExpanded(sec.id);
                                    }
                                    setActivePickerSectionId(
                                      isPickerOpen ? null : sec.id
                                    );
                                    if (
                                      !driveCatalog &&
                                      hasAppsScriptUrl &&
                                      !isLoadingDriveCatalog
                                    ) {
                                      onRefreshDriveCatalog();
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-[#8C5A32]/35 bg-white px-2 py-1 text-[11px] font-semibold text-[#8C5A32] hover:bg-[#FAF6F1] dark:border-[#C68B59]/40 dark:bg-zinc-900 dark:text-[#D59B69] cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                  <span>
                                    {isPickerOpen ? 'Cerrar' : 'Vincular PDF'}
                                  </span>
                                </button>
                                {isCustom && (
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={() =>
                                      void handleDeleteCustomSection(sec.id)
                                    }
                                    title="Eliminar sección personalizada"
                                    aria-label={`Eliminar sección ${sec.title}`}
                                    className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            {isExpanded && (
                              <div className="space-y-2 border-t border-[#E5E4DF] p-3 dark:border-zinc-800">
                                {sec.pdfs.length === 0 ? (
                                  <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                                    Sin PDFs vinculados en {sec.title}.
                                  </p>
                                ) : (
                                  sec.pdfs.map((pdf) => {
                                    const noteKey = `op:${sec.id}:${pdf.id}`;
                                    const isEditingNote =
                                      editingPdfNoteKey === noteKey;
                                    return (
                                      <div
                                        key={pdf.id}
                                        className="space-y-1.5 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-2.5 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900"
                                      >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2">
                                              <FileText className="h-3.5 w-3.5 shrink-0 text-[#8C5A32] dark:text-[#D59B69]" />
                                              <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                                                {pdf.name}
                                              </span>
                                            </div>
                                            {pdf.note && !isEditingNote && (
                                              <p className="mt-1 pl-5.5 text-[11px] text-zinc-600 dark:text-zinc-300">
                                                <span className="font-semibold text-[#8C5A32] dark:text-[#D59B69]">
                                                  Nota:
                                                </span>{' '}
                                                {pdf.note}
                                              </p>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              disabled={isSaving}
                                              onClick={() => {
                                                setEditingPdfNoteKey(noteKey);
                                                setEditingPdfNoteText(
                                                  pdf.note ?? ''
                                                );
                                              }}
                                              title={
                                                pdf.note
                                                  ? 'Editar nota corta'
                                                  : 'Agregar nota corta'
                                              }
                                              className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                                            >
                                              <Edit3 className="h-3 w-3" />
                                              <span>
                                                {pdf.note
                                                  ? 'Editar nota'
                                                  : 'Nota corta'}
                                              </span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setViewerPdf({
                                                  pdf,
                                                  sourceLabel: sec.title,
                                                })
                                              }
                                              className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                                            >
                                              <Eye className="h-3 w-3" />
                                              <span>Ver PDF</span>
                                            </button>
                                            <button
                                              type="button"
                                              disabled={isSaving}
                                              onClick={() =>
                                                void handleUnlinkOperationalPdf(
                                                  sec.id,
                                                  pdf.id
                                                )
                                              }
                                              title="Desvincular PDF"
                                              aria-label={`Desvincular ${pdf.name}`}
                                              className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 cursor-pointer"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        </div>

                                        {isEditingNote && (
                                          <div className="flex flex-wrap items-center gap-1.5 pl-5.5">
                                            <input
                                              type="text"
                                              maxLength={160}
                                              value={editingPdfNoteText}
                                              onChange={(e) =>
                                                setEditingPdfNoteText(
                                                  e.target.value
                                                )
                                              }
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                  e.preventDefault();
                                                  void handleSaveOperationalPdfNote(
                                                    sec.id,
                                                    pdf.id
                                                  );
                                                } else if (e.key === 'Escape') {
                                                  e.stopPropagation();
                                                  setEditingPdfNoteKey(null);
                                                  setEditingPdfNoteText('');
                                                }
                                              }}
                                              placeholder="Nota corta (ej. monto, comprobante, detalle)..."
                                              aria-label={`Nota corta para ${pdf.name}`}
                                              className="min-w-[180px] flex-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                            />
                                            <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                                              {editingPdfNoteText.length}/160
                                            </span>
                                            <button
                                              type="button"
                                              disabled={isSaving}
                                              onClick={() =>
                                                void handleSaveOperationalPdfNote(
                                                  sec.id,
                                                  pdf.id
                                                )
                                              }
                                              className="rounded bg-[#8C5A32] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#734827] disabled:opacity-50 cursor-pointer"
                                            >
                                              Guardar
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setEditingPdfNoteKey(null);
                                                setEditingPdfNoteText('');
                                              }}
                                              className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
                                            >
                                              Cancelar
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })
                                )}

                                {isPickerOpen && (
                                  <div className="rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-2.5 dark:border-zinc-700 dark:bg-zinc-900">
                                    <div className="relative mb-2">
                                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                                      <input
                                        type="text"
                                        value={operationalPdfSearch}
                                        onChange={(e) =>
                                          setOperationalPdfSearch(
                                            e.target.value
                                          )
                                        }
                                        placeholder="Buscar comprobante o documento PDF en Drive..."
                                        className="w-full rounded-md border border-[#DCDAD3] bg-white py-1 pl-8 pr-3 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                                      />
                                    </div>
                                    <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                                      {isLoadingDriveCatalog ? (
                                        <p className="py-3 text-center text-xs text-zinc-500">
                                          Consultando documentos en Drive...
                                        </p>
                                      ) : filteredDriveOperationalPdfs.length ===
                                        0 ? (
                                        <p className="py-3 text-center text-xs text-zinc-500">
                                          No se encontraron PDFs disponibles en la
                                          carpeta operativa.
                                        </p>
                                      ) : (
                                        filteredDriveOperationalPdfs.map(
                                          (pdf) => {
                                            const alreadyLinked =
                                              sec.pdfs.some(
                                                (p) => p.id === pdf.id
                                              );
                                            return (
                                              <div
                                                key={pdf.id}
                                                className="flex items-center justify-between gap-2 rounded border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                                              >
                                                <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">
                                                  {pdf.name}
                                                </span>
                                                <div className="flex items-center gap-1 shrink-0">
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setViewerPdf({
                                                        pdf,
                                                        sourceLabel: sec.title,
                                                      })
                                                    }
                                                    className="rounded border border-[#DCDAD3] px-1.5 py-0.5 text-[10.5px] font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 cursor-pointer"
                                                  >
                                                    Vista
                                                  </button>
                                                  <button
                                                    type="button"
                                                    disabled={
                                                      alreadyLinked || isSaving
                                                    }
                                                    onClick={() =>
                                                      void handleLinkOperationalPdf(
                                                        sec.id,
                                                        sec.title,
                                                        pdf
                                                      )
                                                    }
                                                    className={`rounded px-2 py-0.5 text-[10.5px] font-semibold cursor-pointer ${
                                                      alreadyLinked
                                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                                        : 'bg-[#8C5A32] text-white hover:bg-[#734827] dark:bg-[#C68B59] dark:text-zinc-950'
                                                    }`}
                                                  >
                                                    {alreadyLinked
                                                      ? 'Vinculado'
                                                      : 'Vincular'}
                                                  </button>
                                                </div>
                                              </div>
                                            );
                                          }
                                        )
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-[#E5E4DF] bg-[#FAF9F6] px-5 py-2.5 dark:border-zinc-800 dark:bg-zinc-800/60">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[#DCDAD3] bg-white px-4 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>

      {/* Visor flotante de PDF (iframe con previewUrl) */}
      {viewerPdf && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="drive-pdf-viewer-title"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-[2px]"
        >
          <div className="flex h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-zinc-700 bg-white shadow-2xl dark:bg-zinc-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E4DF] bg-[#FAF9F6] px-4 py-3 dark:border-zinc-800 dark:bg-zinc-800">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-[#8C5A32] dark:text-[#D59B69]" />
                  <h4
                    id="drive-pdf-viewer-title"
                    className="truncate font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100"
                  >
                    {viewerPdf.pdf.name}
                  </h4>
                  <span className="rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[10px] font-semibold text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
                    {viewerPdf.sourceLabel}
                  </span>
                </div>
                {viewerPdf.pdf.note && (
                  <p className="mt-0.5 truncate pl-6 text-[11px] text-zinc-600 dark:text-zinc-300">
                    <span className="font-semibold text-[#8C5A32] dark:text-[#D59B69]">
                      Nota:
                    </span>{' '}
                    {viewerPdf.pdf.note}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={buildDrivePdfDownloadUrl(viewerPdf.pdf)}
                  download={viewerPdf.pdf.name}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#8C5A32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] dark:bg-[#C68B59] dark:text-zinc-950"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Descargar PDF</span>
                </a>
                <a
                  href={viewerPdf.pdf.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Abrir en pestaña</span>
                </a>
                <button
                  type="button"
                  onClick={() => setViewerPdf(null)}
                  aria-label="Cerrar visor PDF"
                  className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 bg-zinc-100 dark:bg-zinc-950">
              <iframe
                src={viewerPdf.pdf.previewUrl}
                title={viewerPdf.pdf.name}
                className="h-full w-full border-0 bg-white"
                allow="autoplay"
              />
            </div>
          </div>
        </div>
      )}

      {/* Indicador grande y centrado de bloqueo mientras consulta Drive o actualiza vínculos/notas */}
      {(isLoadingDriveCatalog || isSaving) && (
        <div
          role="status"
          aria-live="assertive"
          aria-busy="true"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
        >
          <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-[#E5E4DF] bg-white px-8 py-7 text-center shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <Loader2 className="h-11 w-11 animate-spin text-[#8C5A32] dark:text-[#D59B69]" />
            <p className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Cargando
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-300">
              {isLoadingDriveCatalog
                ? 'Consultando archivos PDF en carpetas de Google Drive...'
                : 'Actualizando documentos y sincronizando cambios...'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
