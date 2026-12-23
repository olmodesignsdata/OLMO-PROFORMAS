import {
  AlertTriangle,
  ArrowLeft,
  BellOff,
  BellRing,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Link2,
  ListChecks,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  DrivePdfRef,
  FollowUpActionStatus,
  OperationalDocSection,
  ProformaFollowUpAction,
  ProformaFollowUpNote,
  ProformaFollowUpReminder,
  ProjectDetailTab,
  ProjectFocusTarget,
  ProjectFollowUpData,
  ProjectLinkedProformaRef,
  ProjectRecord,
  ProjectSaleStatus,
  ProjectWeeklyBatch,
  ReminderNotifyFrequency,
  SavedProformaRecord,
} from '../types/proforma';
import {
  buildDriveFolderUrl,
  buildDrivePdfDownloadUrl,
  DRIVE_OPERATIONAL_PDF_FOLDER_ID,
  DRIVE_PROFORMAS_PDF_FOLDER_ID,
  DriveCatalogTipo,
  DrivePdfCatalogResult,
  findDriveFolderNodeById,
  flattenDriveTreeFilesWithPaths,
} from '../utils/cloudSync';
import {
  computeProformaTotals,
  formatDateSpanish,
  formatMoney,
  formatProformaNumberLabel,
} from '../utils/formatters';
import {
  DEFAULT_SCHEDULE_YEAR,
  rebuildWeeklyEntriesFromBatches,
} from '../utils/projectsCloudSync';
import { getActiveTeamMemberNames } from '../utils/teamAccess';
import { ProjectAnnualCalendar } from './ProjectAnnualCalendar';
import {
  compactOperationalSectionsForStorage,
  DEFAULT_OPERATIONAL_SECTIONS,
  resolveOperationalSections,
} from './SeguimientoDetailModal';
import {
  getFollowUpReminderStatus,
  getSeguimientoRecordKey,
} from './SeguimientoTable';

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

function normalizeSearch(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface ProjectDetailModalProps {
  project: ProjectRecord;
  allProformas: SavedProformaRecord[];
  driveCatalog: DrivePdfCatalogResult | null;
  isLoadingDriveCatalog: boolean;
  driveCatalogError: string | null;
  isSaving: boolean;
  initialFocusTarget?: ProjectFocusTarget | null;
  onRefreshDriveCatalog: (forceRefresh?: boolean) => void;
  onLoadDriveSubfolder?: (
    folderId: string,
    tipo: DriveCatalogTipo,
    folderName?: string
  ) => Promise<void>;
  onSaveProjectFollowUp: (
    project: ProjectRecord,
    nextFollowUp: ProjectFollowUpData,
    nextLinkedProformas?: ProjectLinkedProformaRef[],
    options?: { explicitClear?: boolean; clearSchedule?: boolean }
  ) => Promise<boolean>;
  onEditBasicInfo: (project: ProjectRecord) => void;
  onNotify?: (text: string, isError?: boolean) => void;
  onClose: () => void;
}

export function ProjectDetailModal({
  project,
  allProformas,
  driveCatalog,
  isLoadingDriveCatalog,
  driveCatalogError,
  isSaving,
  initialFocusTarget,
  onRefreshDriveCatalog,
  onLoadDriveSubfolder,
  onSaveProjectFollowUp,
  onEditBasicInfo,
  onNotify,
  onClose,
}: ProjectDetailModalProps) {
  const seg = project.seguimiento;

  const [activeTab, setActiveTab] = useState<ProjectDetailTab>(
    () => initialFocusTarget?.tab ?? 'semanas'
  );
  const [selectedPreviewPdfId, setSelectedPreviewPdfId] = useState<string>('');
  const [highlightedActionId, setHighlightedActionId] = useState<string | null>(
    null
  );
  const [highlightedReminderId, setHighlightedReminderId] = useState<
    string | null
  >(null);
  const actionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const reminderRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Annual batch schedule control (default 2027)
  const [selectedYear, setSelectedYear] = useState<number>(DEFAULT_SCHEDULE_YEAR);

  // Actions
  const [newActionTitle, setNewActionTitle] = useState('');
  const [newActionDate, setNewActionDate] = useState('');
  const [newActionResponsible, setNewActionResponsible] = useState('');
  const [newActionStatus, setNewActionStatus] =
    useState<FollowUpActionStatus>('pending');
  const [newActionDocId, setNewActionDocId] = useState('');
  const [newActionRemDate, setNewActionRemDate] = useState('');
  const [newActionRemTime, setNewActionRemTime] = useState('');
  const [newActionRemFreq, setNewActionRemFreq] =
    useState<ReminderNotifyFrequency>('same_day');
  const [editingActionId, setEditingActionId] = useState<string | null>(null);
  const [editingActionTitle, setEditingActionTitle] = useState('');
  const [editingActionDate, setEditingActionDate] = useState('');
  const [editingActionResp, setEditingActionResp] = useState('');
  const [editingActionDocId, setEditingActionDocId] = useState('');

  // Reminders
  const [newRemText, setNewRemText] = useState('');
  const [newRemDate, setNewRemDate] = useState('');
  const [newRemTime, setNewRemTime] = useState('');
  const [newRemFreq, setNewRemFreq] =
    useState<ReminderNotifyFrequency>('same_day');

  // Notes
  const [newNoteText, setNewNoteText] = useState('');

  // Double confirmation modal for Cronograma toggle
  const [pendingCronogramaToggle, setPendingCronogramaToggle] = useState<
    boolean | null
  >(null);

  // Link Proformas
  const [proformaSearch, setProformaSearch] = useState('');

  // Drive PDFs picker
  const [showProformaPdfPicker, setShowProformaPdfPicker] = useState(false);
  const [proformaPdfSearch, setProformaPdfSearch] = useState('');
  const [proformaFolderPath, setProformaFolderPath] = useState<
    Array<{ id: string; name: string }>
  >([
    {
      id: driveCatalog?.proformasTree?.id || DRIVE_PROFORMAS_PDF_FOLDER_ID,
      name: driveCatalog?.proformasTree?.name || 'Carpeta Drive',
    },
  ]);
  const [expandedSectionIds, setExpandedSectionIds] = useState<string[]>(() =>
    DEFAULT_OPERATIONAL_SECTIONS.map((s) => s.id)
  );
  const [activePickerSectionId, setActivePickerSectionId] = useState<
    string | null
  >(null);
  const [operationalPdfSearch, setOperationalPdfSearch] = useState('');
  const [operationalFolderPath, setOperationalFolderPath] = useState<
    Array<{ id: string; name: string }>
  >([
    {
      id: driveCatalog?.operativosTree?.id || DRIVE_OPERATIONAL_PDF_FOLDER_ID,
      name: driveCatalog?.operativosTree?.name || 'Carpeta Drive',
    },
  ]);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [showAddSectionForm, setShowAddSectionForm] = useState(false);

  // Sync focus target
  useEffect(() => {
    if (!initialFocusTarget) return;
    setActiveTab(initialFocusTarget.tab);
    if (initialFocusTarget.tab === 'acciones' && initialFocusTarget.actionId) {
      setHighlightedActionId(initialFocusTarget.actionId);
      setHighlightedReminderId(null);
    } else if (
      initialFocusTarget.tab === 'recordatorios' &&
      initialFocusTarget.reminderId
    ) {
      setHighlightedReminderId(initialFocusTarget.reminderId);
      setHighlightedActionId(null);
    }
  }, [initialFocusTarget]);

  useEffect(() => {
    if (activeTab === 'acciones' && highlightedActionId) {
      const t = window.setTimeout(() => {
        actionRefs.current[highlightedActionId]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 100);
      const c = window.setTimeout(() => setHighlightedActionId(null), 4500);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(c);
      };
    }
    if (activeTab === 'recordatorios' && highlightedReminderId) {
      const t = window.setTimeout(() => {
        reminderRefs.current[highlightedReminderId]?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }, 100);
      const c = window.setTimeout(() => setHighlightedReminderId(null), 4500);
      return () => {
        window.clearTimeout(t);
        window.clearTimeout(c);
      };
    }
    return undefined;
  }, [activeTab, highlightedActionId, highlightedReminderId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving && !isLoadingDriveCatalog) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, isSaving, isLoadingDriveCatalog]);

  // Yearly calendar & batch editing handled inside ProjectAnnualCalendar

  const resolvedSections = useMemo(
    () => resolveOperationalSections(seg.operationalSections),
    [seg.operationalSections]
  );

  const allLinkedDocuments = useMemo(() => {
    const map = new Map<string, { pdf: DrivePdfRef; sourceLabel: string }>();
    (seg.proformaPdfs ?? []).forEach((pdf) => {
      if (pdf.id && !map.has(pdf.id)) {
        map.set(pdf.id, { pdf, sourceLabel: 'Documento principal' });
      }
    });
    resolvedSections.forEach((sec) => {
      sec.pdfs.forEach((pdf) => {
        if (pdf.id && !map.has(pdf.id)) {
          map.set(pdf.id, { pdf, sourceLabel: sec.title });
        }
      });
    });
    return Array.from(map.values());
  }, [seg.proformaPdfs, resolvedSections]);

  const activePreviewDoc = useMemo(() => {
    if (allLinkedDocuments.length === 0) return null;
    return (
      allLinkedDocuments.find((d) => d.pdf.id === selectedPreviewPdfId) ??
      allLinkedDocuments[0]
    );
  }, [allLinkedDocuments, selectedPreviewPdfId]);

  const activeYearBatchesCount = useMemo(
    () =>
      (seg.lotesSemanales ?? []).filter((b) => b.year === selectedYear).length,
    [selectedYear, seg.lotesSemanales]
  );

  const activeRemindersCount = useMemo(
    () => (seg.reminders ?? []).filter((r) => !r.completed).length,
    [seg.reminders]
  );

  const pendingActionsCount = useMemo(
    () => (seg.actions ?? []).filter((a) => a.status !== 'done').length,
    [seg.actions]
  );

  const linkedProformas = project.proformasVinculadas ?? [];
  const linkedKeysSet = useMemo(
    () => new Set(linkedProformas.map((r) => r.key)),
    [linkedProformas]
  );

  const linkedTotalsByCurrency = useMemo(() => {
    const totals = new Map<string, number>();
    linkedProformas.forEach((ref) => {
      const cur = (ref.moneda || 'USD').toUpperCase().includes('CRC') ||
        ref.moneda?.includes('₡')
        ? 'CRC'
        : 'USD';
      totals.set(cur, (totals.get(cur) ?? 0) + (Number(ref.total) || 0));
    });
    return Array.from(totals.entries());
  }, [linkedProformas]);

  const filteredProformasToLink = useMemo(() => {
    const q = normalizeSearch(proformaSearch);
    const list = [...allProformas].sort((a, b) => {
      if (b.consecutivo !== a.consecutivo) return b.consecutivo - a.consecutivo;
      return String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? ''));
    });
    if (!q) return list;
    return list.filter((rec) =>
      normalizeSearch(
        [
          formatProformaNumberLabel(rec),
          rec.data.clientProject.cliente,
          rec.data.clientProject.proyecto,
        ].join(' ')
      ).includes(q)
    );
  }, [allProformas, proformaSearch]);

  const updateFollowUp = async (
    mutator: (curr: ProjectFollowUpData) => ProjectFollowUpData,
    nextLinked?: ProjectLinkedProformaRef[],
    options?: { explicitClear?: boolean; clearSchedule?: boolean }
  ): Promise<boolean> => {
    const next = mutator(seg);
    return onSaveProjectFollowUp(
      project,
      next,
      nextLinked ?? linkedProformas,
      options
    );
  };

  // --- Sale Status ---
  const handleSaleStatusChange = async (estadoVenta: ProjectSaleStatus) => {
    if ((seg.estadoVenta ?? 'Sin asignar') === estadoVenta) return;
    await updateFollowUp((curr) => ({ ...curr, estadoVenta }));
  };

  // --- Annual Schedule Batches (continuous grouped edits & deletion) ---
  const handleSaveBatch = async (
    batch: ProjectWeeklyBatch
  ): Promise<boolean> => {
    const nowIso = new Date().toISOString();
    const cleanBatch: ProjectWeeklyBatch = {
      ...batch,
      updatedAt: nowIso,
    };
    return updateFollowUp((curr) => {
      const existing = curr.lotesSemanales ?? [];
      const idx = existing.findIndex((b) => b.batchId === cleanBatch.batchId);
      const nextBatches =
        idx >= 0
          ? existing.map((b, i) => (i === idx ? cleanBatch : b))
          : [...existing, cleanBatch];
      return {
        ...curr,
        lotesSemanales: nextBatches,
        weeklyEntries: rebuildWeeklyEntriesFromBatches(nextBatches),
      };
    });
  };

  const handleDeleteBatch = async (batchId: string): Promise<boolean> => {
    return updateFollowUp((curr) => {
      const nextBatches = (curr.lotesSemanales ?? []).filter(
        (b) => b.batchId !== batchId
      );
      return {
        ...curr,
        lotesSemanales: nextBatches,
        weeklyEntries: rebuildWeeklyEntriesFromBatches(nextBatches),
      };
    });
  };

  const handleReplaceBatches = async (
    batches: ProjectWeeklyBatch[]
  ): Promise<boolean> => {
    const nowIso = new Date().toISOString();
    const cleanBatches = batches.map((b) => ({
      ...b,
      updatedAt: nowIso,
    }));
    const cleared = cleanBatches.length === 0;
    return updateFollowUp(
      (curr) => ({
        ...curr,
        lotesSemanales: cleanBatches,
        weeklyEntries: cleared ? {} : rebuildWeeklyEntriesFromBatches(cleanBatches),
      }),
      undefined,
      cleared ? { explicitClear: true, clearSchedule: true } : undefined
    );
  };

  const handleClearSchedule = async (): Promise<boolean> => {
    return updateFollowUp(
      (curr) => ({
        ...curr,
        lotesSemanales: [],
        weeklyEntries: {},
      }),
      undefined,
      { explicitClear: true, clearSchedule: true }
    );
  };

  const teamMemberNames = getActiveTeamMemberNames();

  // --- Actions ---
  const handleAddAction = async (e: FormEvent) => {
    e.preventDefault();
    const title = newActionTitle.trim();
    if (!title) return;
    const nowIso = new Date().toISOString();
    const actionId = `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const selectedDoc = newActionDocId
      ? allLinkedDocuments.find((d) => d.pdf.id === newActionDocId)
      : undefined;

    let createdReminder: ProformaFollowUpReminder | undefined;
    if (newActionRemDate.trim()) {
      createdReminder = {
        id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        text: title,
        dueDate: newActionRemDate.trim(),
        dueTime: newActionRemTime.trim() || undefined,
        createdAt: nowIso,
        completed: false,
        notifyFrequency: newActionRemFreq,
        actionId,
      };
    }

    const action: ProformaFollowUpAction = {
      id: actionId,
      title,
      status: newActionStatus,
      dueDate: newActionDate.trim() || undefined,
      responsible: newActionResponsible.trim() || undefined,
      ...(createdReminder
        ? {
            reminderId: createdReminder.id,
            reminderDate: createdReminder.dueDate,
            reminderTime: createdReminder.dueTime,
          }
        : {}),
      ...(selectedDoc
        ? {
            documentId: selectedDoc.pdf.id,
            documentName: selectedDoc.pdf.name,
            documentSource: selectedDoc.sourceLabel,
          }
        : {}),
      createdAt: nowIso,
      completedAt: newActionStatus === 'done' ? nowIso : undefined,
    };

    setNewActionTitle('');
    setNewActionDate('');
    setNewActionResponsible('');
    setNewActionStatus('pending');
    setNewActionDocId('');
    setNewActionRemDate('');
    setNewActionRemTime('');

    await updateFollowUp((curr) => ({
      ...curr,
      actions: [action, ...(curr.actions ?? [])],
      ...(createdReminder
        ? { reminders: [createdReminder, ...(curr.reminders ?? [])] }
        : {}),
    }));
  };

  const handleActionStatus = async (
    actionId: string,
    status: FollowUpActionStatus
  ) => {
    const nowIso = new Date().toISOString();
    await updateFollowUp((curr) => ({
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
    const selectedDoc = editingActionDocId
      ? allLinkedDocuments.find((d) => d.pdf.id === editingActionDocId)
      : undefined;
    setEditingActionId(null);
    await updateFollowUp((curr) => ({
      ...curr,
      actions: (curr.actions ?? []).map((a) => {
        if (a.id !== actionId) return a;
        const next: ProformaFollowUpAction = {
          ...a,
          title,
          dueDate: editingActionDate.trim() || undefined,
          responsible: editingActionResp.trim() || undefined,
        };
        if (selectedDoc) {
          next.documentId = selectedDoc.pdf.id;
          next.documentName = selectedDoc.pdf.name;
          next.documentSource = selectedDoc.sourceLabel;
        } else {
          delete next.documentId;
          delete next.documentName;
          delete next.documentSource;
        }
        return next;
      }),
    }));
  };

  const handleDuplicateAction = async (source: ProformaFollowUpAction) => {
    const cloned: ProformaFollowUpAction = {
      ...source,
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${source.title} (copia)`,
      status: 'pending',
      createdAt: new Date().toISOString(),
      reminderId: undefined,
      reminderDate: undefined,
      reminderTime: undefined,
      completedAt: undefined,
    };
    await updateFollowUp((curr) => ({
      ...curr,
      actions: [cloned, ...(curr.actions ?? [])],
    }));
  };

  const handleDeleteAction = async (actionId: string) => {
    await updateFollowUp((curr) => ({
      ...curr,
      actions: (curr.actions ?? []).filter((a) => a.id !== actionId),
      reminders: (curr.reminders ?? []).filter((r) => r.actionId !== actionId),
    }));
  };

  // --- Reminders ---
  const handleAddReminder = async (e: FormEvent) => {
    e.preventDefault();
    const text = newRemText.trim();
    const dueDate = newRemDate.trim();
    if (!text || !dueDate) return;
    const rem: ProformaFollowUpReminder = {
      id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      dueDate,
      dueTime: newRemTime.trim() || undefined,
      createdAt: new Date().toISOString(),
      completed: false,
      notifyFrequency: newRemFreq,
    };
    setNewRemText('');
    setNewRemDate('');
    setNewRemTime('');
    await updateFollowUp((curr) => ({
      ...curr,
      reminders: [rem, ...(curr.reminders ?? [])],
    }));
  };

  const handleToggleReminder = async (remId: string) => {
    const nowIso = new Date().toISOString();
    await updateFollowUp((curr) => ({
      ...curr,
      reminders: (curr.reminders ?? []).map((r) =>
        r.id === remId
          ? {
              ...r,
              completed: !r.completed,
              completedAt: !r.completed ? nowIso : undefined,
            }
          : r
      ),
    }));
  };

  const handleChangeRemFreq = async (
    remId: string,
    notifyFrequency: ReminderNotifyFrequency
  ) => {
    await updateFollowUp((curr) => ({
      ...curr,
      reminders: (curr.reminders ?? []).map((r) =>
        r.id === remId ? { ...r, notifyFrequency } : r
      ),
    }));
  };

  const handleDeleteReminder = async (remId: string) => {
    await updateFollowUp((curr) => ({
      ...curr,
      reminders: (curr.reminders ?? []).filter((r) => r.id !== remId),
      actions: (curr.actions ?? []).map((a) =>
        a.reminderId === remId
          ? {
              ...a,
              reminderId: undefined,
              reminderDate: undefined,
              reminderTime: undefined,
            }
          : a
      ),
    }));
  };

  // --- Link / unlink proformas ---
  const handleToggleLinkProforma = async (rec: SavedProformaRecord) => {
    const key = getSeguimientoRecordKey(rec);
    if (linkedKeysSet.has(key)) {
      const next = linkedProformas.filter((r) => r.key !== key);
      await updateFollowUp(
        (curr) => ({ ...curr, linkedProformas: next }),
        next,
        { explicitClear: true }
      );
      return;
    }
    const totals = computeProformaTotals(rec.data);
    const ref: ProjectLinkedProformaRef = {
      key,
      id: rec.id,
      consecutivo: rec.consecutivo,
      label: formatProformaNumberLabel(rec),
      cliente: rec.data.clientProject.cliente.trim(),
      proyecto: rec.data.clientProject.proyecto.trim(),
      moneda: rec.data.clientProject.moneda || 'USD',
      total: totals.total > 0 ? totals.total : rec.total,
      fecha: rec.data.clientProject.fecha,
      proformaType: rec.data.proformaType,
    };
    const next = [...linkedProformas, ref];
    await updateFollowUp((curr) => ({ ...curr, linkedProformas: next }), next);
  };

  // --- Drive PDFs linking ---
  const handleLinkProformaPdf = async (pdf: DrivePdfRef) => {
    const exists = (seg.proformaPdfs ?? []).some((p) => p.id === pdf.id);
    if (exists) return;
    setSelectedPreviewPdfId(pdf.id);
    await updateFollowUp((curr) => ({
      ...curr,
      proformaPdfs: [...(curr.proformaPdfs ?? []), pdf],
    }));
  };

  const handleUnlinkProformaPdf = async (pdfId: string) => {
    await updateFollowUp(
      (curr) => ({
        ...curr,
        proformaPdfs: (curr.proformaPdfs ?? []).filter((p) => p.id !== pdfId),
      }),
      undefined,
      { explicitClear: true }
    );
  };

  const handleLinkOperationalPdf = async (
    sectionId: string,
    pdf: DrivePdfRef
  ) => {
    const nextSections = resolvedSections.map((sec) => {
      if (sec.id !== sectionId) return sec;
      if (sec.pdfs.some((p) => p.id === pdf.id)) return sec;
      return { ...sec, pdfs: [...sec.pdfs, pdf] };
    });
    setSelectedPreviewPdfId(pdf.id);
    await updateFollowUp((curr) => ({
      ...curr,
      operationalSections: compactOperationalSectionsForStorage(nextSections),
    }));
  };

  const handleUnlinkOperationalPdf = async (
    sectionId: string,
    pdfId: string
  ) => {
    const nextSections = resolvedSections.map((sec) =>
      sec.id === sectionId
        ? { ...sec, pdfs: sec.pdfs.filter((p) => p.id !== pdfId) }
        : sec
    );
    await updateFollowUp(
      (curr) => ({
        ...curr,
        operationalSections: compactOperationalSectionsForStorage(nextSections),
      }),
      undefined,
      { explicitClear: true }
    );
  };

  const handleAddOperationalSection = async (e: FormEvent) => {
    e.preventDefault();
    const title = newSectionTitle.trim();
    if (!title) return;
    const id = `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nextSections: OperationalDocSection[] = [
      ...resolvedSections,
      { id, title, pdfs: [] },
    ];
    setNewSectionTitle('');
    setShowAddSectionForm(false);
    setExpandedSectionIds((prev) => [...prev, id]);
    await updateFollowUp((curr) => ({
      ...curr,
      operationalSections: nextSections,
    }));
  };

  // --- Notes ---
  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    const text = newNoteText.trim();
    if (!text) return;
    const note: ProformaFollowUpNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      createdAt: new Date().toISOString(),
      stageAtCreation: seg.stage,
    };
    setNewNoteText('');
    await updateFollowUp((curr) => ({
      ...curr,
      notes: [note, ...(curr.notes ?? [])],
    }));
  };

  const handleDeleteNote = async (noteId: string) => {
    await updateFollowUp((curr) => ({
      ...curr,
      notes: (curr.notes ?? []).filter((n) => n.id !== noteId),
    }));
  };

  // Drive navigation helpers
  const renderDrivePicker = (
    tipo: DriveCatalogTipo,
    linkedIds: Set<string>,
    onPick: (pdf: DrivePdfRef) => void
  ) => {
    const isProforma = tipo === 'proformas';
    const rootTree = isProforma
      ? driveCatalog?.proformasTree
      : driveCatalog?.operativosTree;
    const rootId = isProforma
      ? DRIVE_PROFORMAS_PDF_FOLDER_ID
      : DRIVE_OPERATIONAL_PDF_FOLDER_ID;
    const path = isProforma ? proformaFolderPath : operationalFolderPath;
    const setPath = isProforma
      ? setProformaFolderPath
      : setOperationalFolderPath;
    const search = isProforma ? proformaPdfSearch : operationalPdfSearch;
    const setSearch = isProforma
      ? setProformaPdfSearch
      : setOperationalPdfSearch;

    const currentEntry = path[path.length - 1] ?? {
      id: rootTree?.id || rootId,
      name: rootTree?.name || 'Carpeta Drive',
    };
    const currentNode = rootTree
      ? findDriveFolderNodeById(rootTree, currentEntry.id) ?? rootTree
      : null;

    const q = normalizeSearch(search);
    const flatFiles =
      q && rootTree
        ? flattenDriveTreeFilesWithPaths(rootTree).filter((entry) =>
            normalizeSearch(`${entry.pdf.name} ${entry.folderPath}`).includes(q)
          )
        : [];

    const enterFolder = async (folderId: string, folderName: string) => {
      setPath((prev) => [...prev, { id: folderId, name: folderName }]);
      if (onLoadDriveSubfolder) {
        await onLoadDriveSubfolder(folderId, tipo, folderName);
      }
    };

    const goBackToIndex = (idx: number) => {
      setPath((prev) => prev.slice(0, idx + 1));
    };

    const folderUrl = buildDriveFolderUrl(currentNode?.id || currentEntry.id, rootId);

    return (
      <div className="mt-2 space-y-2 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-3 text-xs dark:border-zinc-700 dark:bg-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            {path.length > 1 && (
              <button
                type="button"
                onClick={() => goBackToIndex(path.length - 2)}
                className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-1.5 py-0.5 font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                <ArrowLeft className="h-3 w-3" />
                <span>Volver</span>
              </button>
            )}
            {path.map((segItem, idx) => (
              <span key={segItem.id} className="inline-flex items-center gap-1">
                {idx > 0 && <ChevronRight className="h-3 w-3 text-zinc-400" />}
                <button
                  type="button"
                  onClick={() => goBackToIndex(idx)}
                  className={`hover:underline cursor-pointer ${
                    idx === path.length - 1
                      ? 'font-semibold text-zinc-900 dark:text-zinc-100'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {idx === 0 && rootTree?.name ? rootTree.name : segItem.name}
                </button>
              </span>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <a
              href={folderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-900 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Abrir carpeta en Drive</span>
            </a>
            <button
              type="button"
              disabled={isLoadingDriveCatalog}
              onClick={() => onRefreshDriveCatalog(true)}
              className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            >
              <RefreshCw
                className={`h-3 w-3 ${isLoadingDriveCatalog ? 'animate-spin' : ''}`}
              />
              <span>Recargar</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar PDF por nombre en Drive..."
            className="w-full rounded border border-[#DCDAD3] bg-white py-1 pl-8 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
        </div>

        {driveCatalogError && (
          <p className="text-[11px] text-rose-600 dark:text-rose-400">
            {driveCatalogError}
          </p>
        )}

        {!rootTree && !isLoadingDriveCatalog ? (
          <div className="py-3 text-center">
            <button
              type="button"
              onClick={() => onRefreshDriveCatalog(false)}
              className="rounded bg-[#8C5A32] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#734827] cursor-pointer"
            >
              Cargar documentos de Google Drive
            </button>
          </div>
        ) : (
          <div className="max-h-52 space-y-1 overflow-y-auto pr-1">
            {q ? (
              flatFiles.length === 0 ? (
                <p className="py-3 text-center text-[11px] text-zinc-500">
                  Sin archivos coincidentes.
                </p>
              ) : (
                flatFiles.map(({ pdf, folderPath }) => {
                  const already = linkedIds.has(pdf.id);
                  return (
                    <div
                      key={pdf.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#E5E4DF] bg-white px-2.5 py-1.5 dark:border-zinc-800 dark:bg-zinc-900"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-zinc-900 dark:text-zinc-100">
                          {pdf.name}
                        </p>
                        <p className="truncate text-[10px] text-zinc-500">
                          {folderPath}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={already || isSaving}
                        onClick={() => onPick(pdf)}
                        className="shrink-0 rounded border border-[#8C5A32]/40 bg-[#FAF6F1] px-2 py-1 text-[10.5px] font-semibold text-[#8C5A32] hover:bg-[#F3EBE1] disabled:opacity-45 cursor-pointer dark:border-[#C68B59]/40 dark:bg-zinc-800 dark:text-[#D59B69]"
                      >
                        {already ? 'Vinculado' : 'Vincular'}
                      </button>
                    </div>
                  );
                })
              )
            ) : (
              <>
                {(currentNode?.folders ?? []).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => void enterFolder(sub.id, sub.name)}
                    className="flex w-full items-center justify-between gap-2 rounded border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-left hover:bg-zinc-50 cursor-pointer dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200">
                      <Folder className="h-3.5 w-3.5 shrink-0 text-[#8C5A32] dark:text-[#D59B69]" />
                      <span className="truncate">{sub.name}</span>
                    </span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  </button>
                ))}
                {(currentNode?.files ?? []).map((pdf) => {
                  const already = linkedIds.has(pdf.id);
                  return (
                    <div
                      key={pdf.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#E5E4DF] bg-white px-2.5 py-1.5 dark:border-zinc-800 dark:bg-zinc-900"
                    >
                      <span className="inline-flex min-w-0 flex-1 items-center gap-2 text-zinc-800 dark:text-zinc-200">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        <span className="truncate">{pdf.name}</span>
                      </span>
                      <button
                        type="button"
                        disabled={already || isSaving}
                        onClick={() => onPick(pdf)}
                        className="shrink-0 rounded border border-[#8C5A32]/40 bg-[#FAF6F1] px-2 py-1 text-[10.5px] font-semibold text-[#8C5A32] hover:bg-[#F3EBE1] disabled:opacity-45 cursor-pointer dark:border-[#C68B59]/40 dark:bg-zinc-800 dark:text-[#D59B69]"
                      >
                        {already ? 'Vinculado' : 'Vincular'}
                      </button>
                    </div>
                  );
                })}
                {(currentNode?.folders ?? []).length === 0 &&
                  (currentNode?.files ?? []).length === 0 && (
                    <p className="py-3 text-center text-[11px] text-zinc-500">
                      Esta carpeta no contiene elementos cargados.
                    </p>
                  )}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  const sortedReminders = useMemo(() => {
    return [...(seg.reminders ?? [])].sort((a, b) => {
      if (Boolean(a.completed) !== Boolean(b.completed)) {
        return a.completed ? 1 : -1;
      }
      return `${a.dueDate} ${a.dueTime ?? '99:99'}`.localeCompare(
        `${b.dueDate} ${b.dueTime ?? '99:99'}`
      );
    });
  }, [seg.reminders]);

  const nowMs = Date.now();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-detail-title"
      className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-950/60 p-2 sm:p-4 backdrop-blur-[1px]"
    >
      <div className="flex h-[94vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-xl border border-[#DCDAD3] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E4DF] bg-[#FAF9F6] px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-800/60">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="font-mono font-semibold text-[#8C5A32] dark:text-[#D59B69]">
                {project.idProyecto}
              </span>
              {project.ubicacion && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{project.ubicacion}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {linkedProformas.length} proforma(s) vinculada(s)
              </span>
            </div>
            <h2
              id="project-detail-title"
              className="truncate font-display text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100"
            >
              {project.nombre}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const isInSchedule =
                (seg.estadoVenta ?? 'Sin asignar') === 'Venta ganada';
              return (
                <button
                  type="button"
                  role="switch"
                  aria-checked={isInSchedule}
                  aria-label={`${isInSchedule ? 'Quitar' : 'Incluir'} proyecto en Cronograma`}
                  disabled={isSaving}
                  onClick={() => setPendingCronogramaToggle(!isInSchedule)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                    isInSchedule
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                      : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                  }`}
                >
                  <span
                    className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${
                      isInSchedule
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : 'bg-zinc-300 dark:bg-zinc-600'
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-block h-3 w-3 transform rounded-full bg-white shadow-2xs transition-transform ${
                        isInSchedule ? 'translate-x-3.5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                  <span>
                    {isInSchedule ? 'En Cronograma' : 'Fuera de Cronograma'}
                  </span>
                </button>
              );
            })()}

            <button
              type="button"
              onClick={() => onEditBasicInfo(project)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Editar datos básicos</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar proyecto"
              className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 cursor-pointer dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body Split */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
          {/* Left: PDF Preview */}
          <div className="hidden min-h-0 flex-col border-r border-[#E5E4DF] bg-[#F5F4F0] lg:col-span-5 lg:flex dark:border-zinc-800 dark:bg-zinc-950">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E4DF] bg-white px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Vista Previa de Documento PDF
                </p>
                {allLinkedDocuments.length > 1 && (
                  <select
                    aria-label="Seleccionar documento para vista previa"
                    value={activePreviewDoc?.pdf.id ?? ''}
                    onChange={(e) => setSelectedPreviewPdfId(e.target.value)}
                    className="mt-1 w-full rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-zinc-800 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                  >
                    {allLinkedDocuments.map(({ pdf, sourceLabel }) => (
                      <option key={pdf.id} value={pdf.id}>
                        {pdf.name} ({sourceLabel})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {activePreviewDoc && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <a
                    href={buildDrivePdfDownloadUrl(activePreviewDoc.pdf)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                  >
                    <Download className="h-3 w-3" />
                    <span>Descargar</span>
                  </a>
                  {activePreviewDoc.pdf.viewUrl && (
                    <a
                      href={activePreviewDoc.pdf.viewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                      title="Abrir en Google Drive"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="min-h-0 flex-1 p-3">
              {activePreviewDoc ? (
                <iframe
                  key={activePreviewDoc.pdf.previewUrl}
                  src={activePreviewDoc.pdf.previewUrl}
                  title={activePreviewDoc.pdf.name}
                  className="h-full w-full rounded-lg border border-[#DCDAD3] bg-white dark:border-zinc-800"
                  allow="autoplay"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-[#DCDAD3] bg-white/70 p-6 text-center dark:border-zinc-800 dark:bg-zinc-900/50">
                  <FileText className="h-8 w-8 text-zinc-400" />
                  <p className="mt-2.5 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    Sin PDF vinculado todavía
                  </p>
                  <p className="mt-1 max-w-xs text-[11px] text-zinc-500 dark:text-zinc-400">
                    Vincula un archivo desde la pestaña Documentos PDF para
                    previsualizarlo aquí mismo.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('pdfs');
                      setShowProformaPdfPicker(true);
                      if (!driveCatalog) onRefreshDriveCatalog(false);
                    }}
                    className="mt-3 rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                  >
                    Vincular PDF de Drive
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right: Deep Follow-up Tabs */}
          <div className="flex min-h-0 flex-col lg:col-span-7">
            <div
              role="tablist"
              aria-label="Secciones de seguimiento del proyecto"
              className="flex flex-nowrap gap-1 overflow-x-auto border-b border-[#E5E4DF] bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-900"
            >
              {(
                [
                  {
                    id: 'semanas',
                    label: `Planificación (${activeYearBatchesCount})`,
                  },
                  { id: 'acciones', label: `Acciones (${pendingActionsCount})` },
                  {
                    id: 'recordatorios',
                    label: `Recordatorios (${activeRemindersCount})`,
                  },
                  {
                    id: 'proformas',
                    label: `Proformas (${linkedProformas.length})`,
                  },
                  {
                    id: 'pdfs',
                    label: `Documentos PDF (${allLinkedDocuments.length})`,
                  },
                  { id: 'notas', label: `Notas (${(seg.notes ?? []).length})` },
                ] as Array<{ id: ProjectDetailTab; label: string }>
              ).map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                        : 'text-zinc-600 hover:bg-[#F5F3EE] hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-5">
              {/* TAB 1: Calendario Anual por Lotes Continuos */}
              {activeTab === 'semanas' && (
                <ProjectAnnualCalendar
                  project={project}
                  selectedYear={selectedYear}
                  onChangeYear={setSelectedYear}
                  isSaving={isSaving}
                  initialBatchId={initialFocusTarget?.batchId ?? null}
                  onSaveBatch={handleSaveBatch}
                  onDeleteBatch={handleDeleteBatch}
                  onReplaceBatches={handleReplaceBatches}
                  onClearSchedule={handleClearSchedule}
                  onNotify={onNotify}
                />
              )}

              {/* TAB 2: Acciones */}
              {activeTab === 'acciones' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleAddAction}
                    className="space-y-2.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/70"
                  >
                    <p className="flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                      <ListChecks className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
                      <span>Nueva acción del proyecto</span>
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        required
                        value={newActionTitle}
                        onChange={(e) => setNewActionTitle(e.target.value)}
                        placeholder="Descripción de la acción..."
                        className="sm:col-span-2 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <input
                        type="date"
                        value={newActionDate}
                        onChange={(e) => setNewActionDate(e.target.value)}
                        aria-label="Fecha límite"
                        className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <input
                        type="text"
                        list="olmo-team-names-project"
                        value={newActionResponsible}
                        onChange={(e) => setNewActionResponsible(e.target.value)}
                        placeholder="Responsable (opcional)"
                        className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <datalist id="olmo-team-names-project">
                        {teamMemberNames.map((name) => (
                          <option key={name} value={name} />
                        ))}
                      </datalist>
                      <select
                        value={newActionStatus}
                        onChange={(e) =>
                          setNewActionStatus(
                            e.target.value as FollowUpActionStatus
                          )
                        }
                        className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      >
                        <option value="pending">Pendiente</option>
                        <option value="in_progress">En curso</option>
                        <option value="done">Completado</option>
                      </select>
                      <select
                        value={newActionDocId}
                        onChange={(e) => setNewActionDocId(e.target.value)}
                        className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      >
                        <option value="">Sin documento vinculado</option>
                        {allLinkedDocuments.map(({ pdf, sourceLabel }) => (
                          <option key={pdf.id} value={pdf.id}>
                            {pdf.name} ({sourceLabel})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 gap-2 border-t border-[#E5E4DF] pt-2 sm:grid-cols-3 dark:border-zinc-800">
                      <input
                        type="date"
                        value={newActionRemDate}
                        onChange={(e) => setNewActionRemDate(e.target.value)}
                        aria-label="Fecha de recordatorio opcional"
                        title="Recordatorio en campana (opcional)"
                        className="rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <input
                        type="time"
                        value={newActionRemTime}
                        onChange={(e) => setNewActionRemTime(e.target.value)}
                        aria-label="Hora de recordatorio"
                        className="rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      />
                      <select
                        value={newActionRemFreq}
                        onChange={(e) =>
                          setNewActionRemFreq(
                            e.target.value as ReminderNotifyFrequency
                          )
                        }
                        className="rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      >
                        <option value="day_before">Recordar: Día antes</option>
                        <option value="same_day">Recordar: Mismo día</option>
                        <option value="never">Recordar: Nunca</option>
                      </select>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!newActionTitle.trim() || isSaving}
                        className="inline-flex items-center gap-1 rounded-md bg-[#8C5A32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer dark:bg-[#C68B59] dark:text-zinc-950"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Agregar acción</span>
                      </button>
                    </div>
                  </form>

                  {(seg.actions ?? []).length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-500">
                      No hay acciones registradas en este proyecto.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(seg.actions ?? []).map((act) => {
                        const isHighlighted = highlightedActionId === act.id;
                        const isEditing = editingActionId === act.id;
                        return (
                          <div
                            key={act.id}
                            ref={(el) => {
                              actionRefs.current[act.id] = el;
                            }}
                            className={`rounded-lg border p-3 text-xs transition-all ${
                              isHighlighted
                                ? 'border-[#8C5A32] bg-[#FAF6F1] ring-2 ring-[#8C5A32]/30 dark:border-[#C68B59] dark:bg-amber-950/30'
                                : 'border-[#E5E4DF] bg-white dark:border-zinc-800 dark:bg-zinc-900'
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
                                  className="w-full rounded border border-[#DCDAD3] bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                                />
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                  <input
                                    type="date"
                                    value={editingActionDate}
                                    onChange={(e) =>
                                      setEditingActionDate(e.target.value)
                                    }
                                    className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                                  />
                                  <input
                                    type="text"
                                    list="olmo-team-names-project"
                                    value={editingActionResp}
                                    onChange={(e) =>
                                      setEditingActionResp(e.target.value)
                                    }
                                    placeholder="Responsable"
                                    className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                                  />
                                  <select
                                    value={editingActionDocId}
                                    onChange={(e) =>
                                      setEditingActionDocId(e.target.value)
                                    }
                                    className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                                  >
                                    <option value="">Sin documento</option>
                                    {allLinkedDocuments.map(({ pdf }) => (
                                      <option key={pdf.id} value={pdf.id}>
                                        {pdf.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div className="flex justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingActionId(null)}
                                    className="rounded border border-[#DCDAD3] px-2 py-1 text-[11px] cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSaveEditedAction(act.id)
                                    }
                                    className="rounded bg-[#8C5A32] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                                  >
                                    Guardar
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 flex-1 space-y-1">
                                  <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                                    {act.title}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                                    <span>{ACTION_STATUS_META[act.status].label}</span>
                                    {act.dueDate && (
                                      <span>· Fecha: {formatDateSpanish(act.dueDate)}</span>
                                    )}
                                    {act.responsible && (
                                      <span>· {act.responsible}</span>
                                    )}
                                    {act.reminderDate && (
                                      <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                                        · <BellRing className="h-3 w-3" />{' '}
                                        {formatDateSpanish(act.reminderDate)}
                                      </span>
                                    )}
                                    {act.documentName && act.documentId && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedPreviewPdfId(act.documentId!)
                                        }
                                        className="inline-flex items-center gap-1 font-medium text-[#8C5A32] hover:underline cursor-pointer dark:text-[#D59B69]"
                                      >
                                        · <Eye className="h-3 w-3" /> {act.documentName}
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <select
                                    value={act.status}
                                    disabled={isSaving}
                                    onChange={(e) =>
                                      void handleActionStatus(
                                        act.id,
                                        e.target.value as FollowUpActionStatus
                                      )
                                    }
                                    className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] font-medium dark:border-zinc-700 dark:bg-zinc-950"
                                  >
                                    <option value="pending">Pendiente</option>
                                    <option value="in_progress">En curso</option>
                                    <option value="done">Completado</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingActionId(act.id);
                                      setEditingActionTitle(act.title);
                                      setEditingActionDate(act.dueDate ?? '');
                                      setEditingActionResp(act.responsible ?? '');
                                      setEditingActionDocId(act.documentId ?? '');
                                    }}
                                    title="Editar acción"
                                    className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800 cursor-pointer dark:hover:bg-zinc-800"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDuplicateAction(act)}
                                    title="Duplicar acción"
                                    className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800 cursor-pointer dark:hover:bg-zinc-800"
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteAction(act.id)}
                                    title="Eliminar acción"
                                    className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer dark:hover:bg-rose-950/50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Recordatorios */}
              {activeTab === 'recordatorios' && (
                <div className="space-y-4">
                  <form
                    onSubmit={handleAddReminder}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-3.5 text-xs sm:grid-cols-12 dark:border-zinc-800 dark:bg-zinc-950/70"
                  >
                    <input
                      type="text"
                      required
                      value={newRemText}
                      onChange={(e) => setNewRemText(e.target.value)}
                      placeholder="Nuevo recordatorio..."
                      className="sm:col-span-5 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <input
                      type="date"
                      required
                      value={newRemDate}
                      onChange={(e) => setNewRemDate(e.target.value)}
                      className="sm:col-span-2 rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <input
                      type="time"
                      value={newRemTime}
                      onChange={(e) => setNewRemTime(e.target.value)}
                      className="sm:col-span-2 rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    />
                    <select
                      value={newRemFreq}
                      onChange={(e) =>
                        setNewRemFreq(e.target.value as ReminderNotifyFrequency)
                      }
                      className="sm:col-span-2 rounded-md border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <option value="day_before">Día antes</option>
                      <option value="same_day">Mismo día</option>
                      <option value="never">Nunca</option>
                    </select>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="sm:col-span-1 inline-flex items-center justify-center rounded-md bg-[#8C5A32] px-2 py-1.5 text-white hover:bg-[#734827] disabled:opacity-50 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </form>

                  {sortedReminders.length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-500">
                      No hay recordatorios en este proyecto.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {sortedReminders.map((rem) => {
                        const status = getFollowUpReminderStatus(rem, nowMs);
                        const isHighlighted = highlightedReminderId === rem.id;
                        return (
                          <div
                            key={rem.id}
                            ref={(el) => {
                              reminderRefs.current[rem.id] = el;
                            }}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs ${
                              isHighlighted
                                ? 'border-[#8C5A32] bg-[#FAF6F1] ring-2 ring-[#8C5A32]/30 dark:border-[#C68B59] dark:bg-amber-950/30'
                                : rem.completed
                                  ? 'border-[#E5E4DF] bg-zinc-50 opacity-70 dark:border-zinc-800 dark:bg-zinc-900/40'
                                  : 'border-[#E5E4DF] bg-white dark:border-zinc-800 dark:bg-zinc-900'
                            }`}
                          >
                            <div className="flex min-w-0 flex-1 items-start gap-2.5">
                              <button
                                type="button"
                                onClick={() => void handleToggleReminder(rem.id)}
                                className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border cursor-pointer ${
                                  rem.completed
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-zinc-400 bg-white dark:border-zinc-600 dark:bg-zinc-900'
                                }`}
                              >
                                {rem.completed && <Check className="h-3 w-3" />}
                              </button>
                              <div className="min-w-0 flex-1">
                                <p
                                  className={`font-semibold ${
                                    rem.completed
                                      ? 'line-through text-zinc-500'
                                      : 'text-zinc-900 dark:text-zinc-100'
                                  }`}
                                >
                                  {rem.text}
                                </p>
                                <p className="mt-0.5 text-[11px] text-zinc-500 tabular-nums">
                                  {formatDateSpanish(rem.dueDate)}
                                  {rem.dueTime ? ` · ${rem.dueTime}` : ''} ·{' '}
                                  {status === 'overdue'
                                    ? 'Vencido'
                                    : status === 'today'
                                      ? 'Para hoy'
                                      : status === 'completed'
                                        ? 'Completado'
                                        : 'Próximo'}
                                  {(rem.notifyFrequency ?? 'same_day') ===
                                    'never' && (
                                    <span className="ml-1.5 inline-flex items-center gap-0.5">
                                      <BellOff className="h-3 w-3" /> Silenciado
                                    </span>
                                  )}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <select
                                value={rem.notifyFrequency ?? 'same_day'}
                                onChange={(e) =>
                                  void handleChangeRemFreq(
                                    rem.id,
                                    e.target.value as ReminderNotifyFrequency
                                  )
                                }
                                className="rounded border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] dark:border-zinc-700 dark:bg-zinc-950"
                              >
                                <option value="day_before">Día antes</option>
                                <option value="same_day">Mismo día</option>
                                <option value="never">Nunca</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => void handleDeleteReminder(rem.id)}
                                className="rounded p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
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

              {/* TAB 4: Proformas Vinculadas */}
              {activeTab === 'proformas' && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                          Proformas ligadas a este proyecto ({linkedProformas.length})
                        </h3>
                        <p className="text-[11px] text-zinc-500">
                          Solo se guardan referencias ligeras en{' '}
                          <span className="font-mono">Proformas_Vinculadas</span>{' '}
                          y <span className="font-mono">Seguimiento_JSON</span>{' '}
                          sin alterar el <span className="font-mono">Datos_JSON</span>{' '}
                          de ninguna proforma.
                        </p>
                      </div>
                      {linkedTotalsByCurrency.length > 0 && (
                        <div className="flex flex-wrap items-center gap-3 font-mono text-xs font-bold text-[#8C5A32] tabular-nums dark:text-[#D59B69]">
                          {linkedTotalsByCurrency.map(([cur, amt]) => (
                            <span key={cur}>{formatMoney(amt, cur)}</span>
                          ))}
                        </div>
                      )}
                    </div>

                    {linkedProformas.length === 0 ? (
                      <p className="mt-3 text-xs text-zinc-500">
                        Aún no hay proformas ligadas. Selecciona abajo las que
                        correspondan a este proyecto.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-1.5">
                        {linkedProformas.map((ref) => (
                          <div
                            key={ref.key}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#DCDAD3] bg-white px-3 py-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
                                {ref.label}
                              </span>{' '}
                              <span className="text-zinc-600 dark:text-zinc-300">
                                · {ref.cliente || 'Sin cliente'}
                                {ref.proyecto ? ` · ${ref.proyecto}` : ''}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono font-semibold text-zinc-900 tabular-nums dark:text-zinc-100">
                                {formatMoney(ref.total, ref.moneda)}
                              </span>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => {
                                  const next = linkedProformas.filter(
                                    (r) => r.key !== ref.key
                                  );
                                  void updateFollowUp(
                                    (curr) => ({ ...curr, linkedProformas: next }),
                                    next,
                                    { explicitClear: true }
                                  );
                                }}
                                title="Desvincular proforma"
                                className="inline-flex items-center gap-1 rounded border border-rose-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer dark:border-rose-800 dark:bg-zinc-900 dark:text-rose-300"
                              >
                                <Unlink className="h-3 w-3" />
                                <span>Quitar</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                      <input
                        type="text"
                        value={proformaSearch}
                        onChange={(e) => setProformaSearch(e.target.value)}
                        placeholder="Buscar proformas por número, cliente o proyecto para ligar..."
                        className="w-full rounded-md border border-[#DCDAD3] bg-white py-1.5 pl-8 pr-3 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      />
                    </div>

                    <div className="max-h-72 divide-y divide-[#ECEAE3] overflow-y-auto rounded-lg border border-[#E5E4DF] bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                      {filteredProformasToLink.length === 0 ? (
                        <p className="py-6 text-center text-xs text-zinc-500">
                          Sin proformas disponibles que coincidan.
                        </p>
                      ) : (
                        filteredProformasToLink.map((rec) => {
                          const key = getSeguimientoRecordKey(rec);
                          const isLinked = linkedKeysSet.has(key);
                          const totals = computeProformaTotals(rec.data);
                          const amount =
                            totals.total > 0 ? totals.total : rec.total;
                          return (
                            <div
                              key={key}
                              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[#FAF9F6] dark:hover:bg-zinc-800/50"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-mono font-bold text-zinc-900 dark:text-zinc-100">
                                  {formatProformaNumberLabel(rec)}
                                </span>{' '}
                                <span className="text-zinc-600 dark:text-zinc-300">
                                  ·{' '}
                                  {rec.data.clientProject.cliente.trim() ||
                                    'Sin cliente'}
                                </span>
                                {rec.data.clientProject.proyecto.trim() && (
                                  <p className="truncate text-[11px] text-zinc-500">
                                    {rec.data.clientProject.proyecto.trim()} ·{' '}
                                    {formatMoney(
                                      amount,
                                      rec.data.clientProject.moneda
                                    )}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => void handleToggleLinkProforma(rec)}
                                className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                  isLinked
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'border-[#8C5A32]/40 bg-[#FAF6F1] text-[#8C5A32] hover:bg-[#F3EBE1] dark:border-[#C68B59]/40 dark:bg-zinc-800 dark:text-[#D59B69]'
                                }`}
                              >
                                <Link2 className="h-3 w-3" />
                                <span>{isLinked ? 'Vinculada' : 'Ligar'}</span>
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: Documentos PDF */}
              {activeTab === 'pdfs' && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-[#E5E4DF] bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        <FolderOpen className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
                        <span>
                          {driveCatalog?.proformasTree?.name || 'Documentos de Proforma'}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowProformaPdfPicker((prev) => !prev);
                          if (!driveCatalog) onRefreshDriveCatalog(false);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                      >
                        <Plus className="h-3 w-3" />
                        <span>
                          {showProformaPdfPicker
                            ? 'Ocultar selector'
                            : 'Vincular PDF'}
                        </span>
                      </button>
                    </div>

                    {showProformaPdfPicker &&
                      renderDrivePicker(
                        'proformas',
                        new Set((seg.proformaPdfs ?? []).map((p) => p.id)),
                        (pdf) => void handleLinkProformaPdf(pdf)
                      )}

                    <div className="mt-2.5 space-y-1.5">
                      {(seg.proformaPdfs ?? []).length === 0 ? (
                        <p className="text-[11px] text-zinc-500">
                          Sin PDFs principales vinculados.
                        </p>
                      ) : (
                        (seg.proformaPdfs ?? []).map((pdf) => (
                          <div
                            key={pdf.id}
                            className="flex items-center justify-between gap-2 rounded border border-[#E5E4DF] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedPreviewPdfId(pdf.id)}
                              className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium text-zinc-900 hover:text-[#8C5A32] cursor-pointer dark:text-zinc-100"
                            >
                              <Eye className="h-3.5 w-3.5 shrink-0 text-[#8C5A32]" />
                              <span className="truncate">{pdf.name}</span>
                            </button>
                            <div className="flex items-center gap-1 shrink-0">
                              <a
                                href={buildDrivePdfDownloadUrl(pdf)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                                title="Descargar PDF"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => void handleUnlinkProformaPdf(pdf.id)}
                                className="rounded p-1 text-zinc-400 hover:text-rose-600 cursor-pointer"
                                title="Desvincular"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Operational sections */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                        Documentos Operativos por Sección
                      </h3>
                      <button
                        type="button"
                        onClick={() => setShowAddSectionForm((prev) => !prev)}
                        className="text-[11px] font-semibold text-[#8C5A32] hover:underline cursor-pointer dark:text-[#D59B69]"
                      >
                        + Nueva sección
                      </button>
                    </div>

                    {showAddSectionForm && (
                      <form
                        onSubmit={handleAddOperationalSection}
                        className="flex gap-2"
                      >
                        <input
                          type="text"
                          value={newSectionTitle}
                          onChange={(e) => setNewSectionTitle(e.target.value)}
                          placeholder="Ej: Planos aprobados..."
                          className="flex-1 rounded border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                        />
                        <button
                          type="submit"
                          className="rounded bg-[#8C5A32] px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                        >
                          Agregar
                        </button>
                      </form>
                    )}

                    {resolvedSections.map((sec) => {
                      const isExpanded = expandedSectionIds.includes(sec.id);
                      const isPicking = activePickerSectionId === sec.id;
                      return (
                        <div
                          key={sec.id}
                          className="rounded-lg border border-[#E5E4DF] bg-white dark:border-zinc-800 dark:bg-zinc-900"
                        >
                          <div className="flex items-center justify-between gap-2 px-3 py-2">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSectionIds((prev) =>
                                  prev.includes(sec.id)
                                    ? prev.filter((id) => id !== sec.id)
                                    : [...prev, sec.id]
                                )
                              }
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900 cursor-pointer dark:text-zinc-100"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
                              )}
                              <span>{sec.title}</span>
                              <span className="font-mono text-[11px] font-normal text-zinc-500">
                                ({sec.pdfs.length})
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActivePickerSectionId(
                                  isPicking ? null : sec.id
                                );
                                if (!isExpanded) {
                                  setExpandedSectionIds((prev) => [
                                    ...prev,
                                    sec.id,
                                  ]);
                                }
                                if (!driveCatalog) onRefreshDriveCatalog(false);
                              }}
                              className="text-[11px] font-semibold text-[#8C5A32] hover:underline cursor-pointer dark:text-[#D59B69]"
                            >
                              {isPicking ? 'Cerrar selector' : '+ Vincular'}
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="border-t border-[#ECEAE3] px-3 py-2.5 dark:border-zinc-800">
                              {isPicking &&
                                renderDrivePicker(
                                  'operativos',
                                  new Set(sec.pdfs.map((p) => p.id)),
                                  (pdf) =>
                                    void handleLinkOperationalPdf(sec.id, pdf)
                                )}

                              {sec.pdfs.length === 0 ? (
                                <p className="text-[11px] text-zinc-500">
                                  Sin archivos en esta sección.
                                </p>
                              ) : (
                                <div className="mt-2 space-y-1.5">
                                  {sec.pdfs.map((pdf) => (
                                    <div
                                      key={pdf.id}
                                      className="flex items-center justify-between gap-2 rounded border border-[#E5E4DF] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedPreviewPdfId(pdf.id)
                                        }
                                        className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-left font-medium text-zinc-800 hover:text-[#8C5A32] cursor-pointer dark:text-zinc-200"
                                      >
                                        <Eye className="h-3.5 w-3.5 shrink-0 text-[#8C5A32]" />
                                        <span className="truncate">
                                          {pdf.name}
                                        </span>
                                      </button>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <a
                                          href={buildDrivePdfDownloadUrl(pdf)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="rounded p-1 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                                        >
                                          <Download className="h-3.5 w-3.5" />
                                        </a>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleUnlinkOperationalPdf(
                                              sec.id,
                                              pdf.id
                                            )
                                          }
                                          className="rounded p-1 text-zinc-400 hover:text-rose-600 cursor-pointer"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 6: Notas */}
              {activeTab === 'notas' && (
                <div className="space-y-4">
                  <form onSubmit={handleAddNote} className="space-y-2">
                    <textarea
                      rows={3}
                      value={newNoteText}
                      onChange={(e) => setNewNoteText(e.target.value)}
                      placeholder="Escribe una nota corta del proyecto..."
                      className="w-full rounded-lg border border-[#DCDAD3] bg-white p-3 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={!newNoteText.trim() || isSaving}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#8C5A32] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#734827] disabled:opacity-45 cursor-pointer"
                      >
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        <span>Guardar nota</span>
                      </button>
                    </div>
                  </form>

                  {(seg.notes ?? []).length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-500">
                      Sin notas registradas todavía.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {(seg.notes ?? []).map((note) => (
                        <div
                          key={note.id}
                          className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">
                              {note.text}
                            </p>
                            <button
                              type="button"
                              onClick={() => void handleDeleteNote(note.id)}
                              className="shrink-0 rounded p-1 text-zinc-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <p className="mt-1.5 text-[10.5px] text-zinc-500">
                            {formatDateTimeEs(note.createdAt)}
                            {note.stageAtCreation
                              ? ` · ${note.stageAtCreation}`
                              : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Double Confirmation Modal for Cronograma Toggle */}
      {pendingCronogramaToggle !== null && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[220] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                  pendingCronogramaToggle
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {pendingCronogramaToggle ? (
                  <CalendarRange className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  {pendingCronogramaToggle
                    ? '¿Activar proyecto en el Cronograma?'
                    : '¿Desactivar proyecto del Cronograma?'}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {pendingCronogramaToggle ? (
                    <>
                      Confirma que deseas incluir{' '}
                      <strong className="text-zinc-900 dark:text-zinc-100">
                        {project.nombre}
                      </strong>{' '}
                      en el <strong>Cronograma Anual</strong> para planificar y
                      visualizar sus etapas de ejecución.
                    </>
                  ) : (
                    <>
                      Atención: si desactivas{' '}
                      <strong className="text-zinc-900 dark:text-zinc-100">
                        {project.nombre}
                      </strong>
                      , dejará de mostrarse en el{' '}
                      <strong>Cronograma Anual</strong>. Sus lotes y seguimiento
                      seguirán guardados por seguridad, pero confirma que no fue
                      un clic accidental.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingCronogramaToggle(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingCronogramaToggle(null)}
                className="rounded-lg border border-[#DCDAD3] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => {
                  const nextOn = pendingCronogramaToggle;
                  setPendingCronogramaToggle(null);
                  void handleSaleStatusChange(
                    nextOn ? 'Venta ganada' : 'Sin asignar'
                  );
                }}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer ${
                  pendingCronogramaToggle
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {pendingCronogramaToggle
                  ? 'Sí, activar en Cronograma'
                  : 'Sí, quitar del Cronograma'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
