import {
  AlertTriangle,
  ArrowLeft,
  BellOff,
  BellRing,
  CalendarRange,
  Check,
  Copy,
  Database,
  Edit3,
  FileText,
  FolderKanban,
  GanttChartSquare,
  Link2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CONTROL_PROYECTOS_SHEET_URL,
} from '../data/defaults';
import {
  ProformaFollowUpReminder,
  ProjectFocusTarget,
  ProjectFollowUpData,
  ProjectLinkedProformaRef,
  ProjectRecord,
  ProjectSaleStatus,
  ProjectsSyncConfig,
  ReminderNotifyFrequency,
  SavedProformaRecord,
} from '../types/proforma';
import { DriveCatalogTipo, DrivePdfCatalogResult } from '../utils/cloudSync';
import { formatDateSpanish } from '../utils/formatters';
import {
  DEFAULT_SCHEDULE_YEAR,
  deleteProyectoInGoogleSheet,
  duplicateProyectoInGoogleSheet,
  fetchProyectosFromGoogleSheet,
  generateProjectId,
  saveProyectoToGoogleSheet,
  updateProyectoBasicInGoogleSheet,
} from '../utils/projectsCloudSync';
import {
  loadProjectsSyncConfig,
  saveProjectsSyncConfig,
} from '../utils/storage';
import { BlockingLoadingOverlay } from './BlockingLoadingOverlay';
import { GoogleSheetShortcutButton } from './GoogleSheetShortcutButton';
import { ProjectDetailModal } from './ProjectDetailModal';
import { ProjectsAnnualTimelineView } from './ProjectsWeeklyViews';
import {
  getFollowUpReminderStatus,
  REMINDER_FREQUENCY_LABELS,
} from './SeguimientoTable';

export type ProjectsSubView = 'db' | 'timeline' | 'reminders';

function normalizeText(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface ProjectsControlWorkspaceProps {
  onBackToHub: () => void;
  onGoToDatabaseProjects?: () => void;
  projects: ProjectRecord[];
  onProjectsChange: (next: ProjectRecord[]) => void;
  allProformas: SavedProformaRecord[];
  driveCatalog: DrivePdfCatalogResult | null;
  isLoadingDriveCatalog: boolean;
  driveCatalogError: string | null;
  onRefreshDriveCatalog: (forceRefresh?: boolean) => void;
  onLoadDriveSubfolder?: (
    folderId: string,
    tipo: DriveCatalogTipo,
    folderName?: string
  ) => Promise<void>;
  focusTarget?: ProjectFocusTarget | null;
  onConsumeFocusTarget?: () => void;
  subViewRequest?: { token: number; view: ProjectsSubView } | null;
  onConsumeSubViewRequest?: () => void;
  onSubViewChange?: (view: ProjectsSubView) => void;
  onNotify: (text: string, isError?: boolean) => void;
}

export function ProjectsControlWorkspace({
  onBackToHub,
  onGoToDatabaseProjects,
  projects,
  onProjectsChange,
  allProformas,
  driveCatalog,
  isLoadingDriveCatalog,
  driveCatalogError,
  onRefreshDriveCatalog,
  onLoadDriveSubfolder,
  focusTarget,
  onConsumeFocusTarget,
  subViewRequest,
  onConsumeSubViewRequest,
  onSubViewChange,
  onNotify,
}: ProjectsControlWorkspaceProps) {
  const [syncConfig, setSyncConfig] = useState<ProjectsSyncConfig>(() =>
    loadProjectsSyncConfig()
  );
  const [subView, setSubView] = useState<ProjectsSubView>('db');

  useEffect(() => {
    onSubViewChange?.(subView);
  }, [subView, onSubViewChange]);
  const [scheduleYear, setScheduleYear] = useState<number>(DEFAULT_SCHEDULE_YEAR);
  const [searchQuery, setSearchQuery] = useState('');
  const [scheduleFilter, setScheduleFilter] = useState<'ALL' | 'ON' | 'OFF'>(
    'ALL'
  );
  const [blockingMessage, setBlockingMessage] = useState<string | null>(null);
  const [isMutating, setIsMutating] = useState(false);
  const projectsRef = useRef<ProjectRecord[]>(projects);
  projectsRef.current = projects;
  const isMutatingRef = useRef(false);
  const inFlightSaveRef = useRef<Promise<unknown> | null>(null);

  const setProjectsSafe = (next: ProjectRecord[]) => {
    projectsRef.current = next;
    onProjectsChange(next);
  };

  const mergeRehydratedProjects = (
    remoteItems: ProjectRecord[],
    localSnapshot: ProjectRecord[],
    protectedProject?: ProjectRecord
  ): ProjectRecord[] => {
    if (remoteItems.length === 0 && (localSnapshot.length > 0 || protectedProject)) {
      if (protectedProject) {
        const exists = localSnapshot.some(
          (p) =>
            p.idProyecto.toLowerCase() ===
            protectedProject.idProyecto.toLowerCase()
        );
        return exists
          ? localSnapshot.map((p) =>
              p.idProyecto.toLowerCase() ===
              protectedProject.idProyecto.toLowerCase()
                ? protectedProject
                : p
            )
          : [protectedProject, ...localSnapshot];
      }
      return localSnapshot;
    }

    const localById = new Map<string, ProjectRecord>();
    localSnapshot.forEach((p) => localById.set(p.idProyecto.toLowerCase(), p));
    if (protectedProject) {
      localById.set(protectedProject.idProyecto.toLowerCase(), protectedProject);
    }

    const mergedIds = new Set<string>();
    const merged: ProjectRecord[] = remoteItems.map((rem) => {
      const idKey = rem.idProyecto.toLowerCase();
      mergedIds.add(idKey);
      const local = localById.get(idKey);
      if (!local) return rem;

      const remoteNameBlank =
        !rem.nombre ||
        rem.nombre.trim() === '' ||
        rem.nombre.trim() === 'Proyecto sin nombre';
      const localHasRealName =
        Boolean(local.nombre?.trim()) &&
        local.nombre.trim() !== 'Proyecto sin nombre';

      const nombre =
        remoteNameBlank && localHasRealName ? local.nombre.trim() : rem.nombre;
      const ubicacion =
        !rem.ubicacion.trim() && local.ubicacion.trim()
          ? local.ubicacion.trim()
          : rem.ubicacion;

      const isProtected =
        protectedProject &&
        protectedProject.idProyecto.toLowerCase() === idKey;
      const remSegTime = Date.parse(rem.seguimiento?.updatedAt ?? rem.updatedAt ?? '') || 0;
      const protSegTime =
        Date.parse(
          protectedProject?.seguimiento?.updatedAt ??
            protectedProject?.updatedAt ??
            ''
        ) || 0;

      // If Apps Script briefly serves an older row right after our POST, keep the saved seguimiento
      const useProtectedSeg = Boolean(
        isProtected && protectedProject && remSegTime < protSegTime - 1000
      );

      const seguimiento = useProtectedSeg && protectedProject
        ? protectedProject.seguimiento
        : rem.seguimiento;
      const proformasVinculadas =
        useProtectedSeg && protectedProject
          ? protectedProject.proformasVinculadas
          : rem.proformasVinculadas;

      return {
        ...rem,
        nombre,
        ubicacion,
        proformasVinculadas,
        seguimiento,
      };
    });

    if (
      protectedProject &&
      !mergedIds.has(protectedProject.idProyecto.toLowerCase())
    ) {
      merged.unshift(protectedProject);
    }

    return merged;
  };

  // Modals
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [modalFocusTarget, setModalFocusTarget] =
    useState<ProjectFocusTarget | null>(null);
  const [cronogramaToggleTarget, setCronogramaToggleTarget] = useState<{
    project: ProjectRecord;
    nextEnabled: boolean;
  } | null>(null);

  // Edit basic (only Nombre y Ubicación)
  const [editBasicTarget, setEditBasicTarget] = useState<ProjectRecord | null>(
    null
  );
  const [editBasicName, setEditBasicName] = useState('');
  const [editBasicLocation, setEditBasicLocation] = useState('');

  // Duplicate (only Nombre y Ubicación, clean seguimiento)
  const [duplicateTarget, setDuplicateTarget] = useState<ProjectRecord | null>(
    null
  );
  const [dupName, setDupName] = useState('');
  const [dupLocation, setDupLocation] = useState('');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);

  // Reminders view quick-add
  const [remFilter, setRemFilter] = useState<'pending' | 'overdue' | 'all'>(
    'pending'
  );
  const [remProjectId, setRemProjectId] = useState('');
  const [remText, setRemText] = useState('');
  const [remDate, setRemDate] = useState('');
  const [remTime, setRemTime] = useState('');
  const [remFreq, setRemFreq] = useState<ReminderNotifyFrequency>('same_day');

  // Auto-load projects on first mount and re-sync from doGet (always waiting for in-flight POST first)
  const handleFetchProjects = async (
    silentOnEmpty = false,
    silentOverlay = false,
    protectedProject?: ProjectRecord
  ) => {
    if (inFlightSaveRef.current) {
      try {
        await inFlightSaveRef.current;
      } catch {
        // Ignore; proceed with reading latest server state
      }
    }
    if (!silentOverlay) {
      setBlockingMessage('Cargando proyectos desde Google Sheets (PROYECTOS)...');
    }
    try {
      const items = await fetchProyectosFromGoogleSheet(
        syncConfig.appsScriptUrl
      );
      const merged = mergeRehydratedProjects(
        items,
        projectsRef.current,
        protectedProject
      );
      setProjectsSafe(merged);
      const updatedCfg = saveProjectsSyncConfig({
        appsScriptUrl: syncConfig.appsScriptUrl,
        lastSyncedAt: new Date().toISOString(),
      });
      setSyncConfig(updatedCfg);
      if (!silentOverlay && (!silentOnEmpty || merged.length > 0)) {
        onNotify(
          `${merged.length} proyecto${merged.length === 1 ? '' : 's'} sincronizado${merged.length === 1 ? '' : 's'} desde PROYECTOS.`
        );
      }
    } catch (err) {
      if (!silentOverlay) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Error al consultar la hoja PROYECTOS.';
        onNotify(msg, true);
      }
    } finally {
      if (!silentOverlay) {
        setBlockingMessage(null);
      }
    }
  };

  useEffect(() => {
    void handleFetchProjects(true, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void (async () => {
          if (inFlightSaveRef.current) {
            try {
              await inFlightSaveRef.current;
            } catch {
              // ignore
            }
          }
          if (!isMutatingRef.current) {
            await handleFetchProjects(true, true);
          }
        })();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncConfig.appsScriptUrl]);

  // Handle incoming focus target (e.g. from top notification bell)
  useEffect(() => {
    if (!focusTarget) return;
    setActiveProjectId(focusTarget.projectId);
    setModalFocusTarget(focusTarget);
    onConsumeFocusTarget?.();
  }, [focusTarget, onConsumeFocusTarget]);

  // Handle sub-view navigation requests from TopBar Fila 2
  useEffect(() => {
    if (!subViewRequest) return;
    setSubView(subViewRequest.view);
    if (subViewRequest.view === 'db' || subViewRequest.view === 'timeline') {
      void handleFetchProjects(true, true);
    }
    onConsumeSubViewRequest?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subViewRequest, onConsumeSubViewRequest]);

  const activeProject = useMemo(
    () =>
      activeProjectId
        ? projects.find((p) => p.idProyecto === activeProjectId) ?? null
        : null,
    [activeProjectId, projects]
  );

  const filteredProjects = useMemo(() => {
    const q = normalizeText(searchQuery);
    return projects.filter((proj) => {
      const isInSchedule =
        (proj.seguimiento.estadoVenta ?? 'Sin asignar') === 'Venta ganada';
      if (subView === 'db' && scheduleFilter !== 'ALL') {
        if (scheduleFilter === 'ON' && !isInSchedule) return false;
        if (scheduleFilter === 'OFF' && isInSchedule) return false;
      }
      if (!q) return true;
      const haystack = normalizeText(
        [
          proj.idProyecto,
          proj.nombre,
          proj.ubicacion,
          isInSchedule ? 'cronograma activo venta ganada' : 'fuera cronograma',
          ...proj.proformasVinculadas.map(
            (r) => `${r.label} ${r.cliente} ${r.proyecto}`
          ),
        ].join(' ')
      );
      return haystack.includes(q);
    });
  }, [projects, searchQuery, scheduleFilter, subView]);

  const wonProjects = useMemo(
    () =>
      filteredProjects.filter(
        (p) => (p.seguimiento.estadoVenta ?? 'Sin asignar') === 'Venta ganada'
      ),
    [filteredProjects]
  );

  const totalWonCount = useMemo(
    () =>
      projects.filter(
        (p) => (p.seguimiento.estadoVenta ?? 'Sin asignar') === 'Venta ganada'
      ).length,
    [projects]
  );

  const allReminders = useMemo(() => {
    const list: Array<{
      project: ProjectRecord;
      reminder: ProformaFollowUpReminder;
      status: ReturnType<typeof getFollowUpReminderStatus>;
      hasLinkedAction: boolean;
    }> = [];
    projects.forEach((project) => {
      const actions = project.seguimiento.actions ?? [];
      (project.seguimiento.reminders ?? []).forEach((reminder) => {
        const status = getFollowUpReminderStatus(reminder);
        const hasLinkedAction = actions.some(
          (a) =>
            (reminder.actionId && a.id === reminder.actionId) ||
            a.reminderId === reminder.id
        );
        list.push({ project, reminder, status, hasLinkedAction });
      });
    });

    const filtered = list.filter((item) => {
      if (remFilter === 'pending') return !item.reminder.completed;
      if (remFilter === 'overdue') return item.status === 'overdue';
      return true;
    });

    const rank: Record<string, number> = {
      overdue: 0,
      today: 1,
      upcoming: 2,
      completed: 3,
    };
    return filtered.sort((a, b) => {
      const diff = (rank[a.status] ?? 9) - (rank[b.status] ?? 9);
      if (diff !== 0) return diff;
      return String(a.reminder.dueDate || '9999-12-31').localeCompare(
        String(b.reminder.dueDate || '9999-12-31')
      );
    });
  }, [projects, remFilter]);

  const pendingRemindersCount = useMemo(
    () =>
      projects.reduce(
        (acc, p) =>
          acc +
          (p.seguimiento.reminders ?? []).filter((r) => !r.completed).length,
        0
      ),
    [projects]
  );

  const overdueRemindersCount = useMemo(
    () =>
      projects.reduce(
        (acc, p) =>
          acc +
          (p.seguimiento.reminders ?? []).filter(
            (r) => getFollowUpReminderStatus(r) === 'overdue'
          ).length,
        0
      ),
    [projects]
  );

  const handleConfirmCronogramaToggle = async () => {
    if (!cronogramaToggleTarget) return;
    const { project, nextEnabled } = cronogramaToggleTarget;
    const nextStatus: ProjectSaleStatus = nextEnabled
      ? 'Venta ganada'
      : 'Sin asignar';
    setCronogramaToggleTarget(null);
    await handleSaveProjectSaleStatus(project, nextStatus);
  };

  const openEditBasic = (project: ProjectRecord) => {
    setEditBasicTarget(project);
    setEditBasicName(project.nombre);
    setEditBasicLocation(project.ubicacion);
  };

  const handleSaveEditBasic = async (e: FormEvent) => {
    e.preventDefault();
    if (!editBasicTarget) return;
    const nombre = editBasicName.trim();
    const ubicacion = editBasicLocation.trim();
    if (!nombre) {
      onNotify('El nombre del proyecto es obligatorio.', true);
      return;
    }

    isMutatingRef.current = true;
    setIsMutating(true);
    setBlockingMessage('Actualizando Nombre y Ubicación en PROYECTOS...');
    const latest =
      projectsRef.current.find(
        (p) => p.idProyecto === editBasicTarget.idProyecto
      ) ?? editBasicTarget;
    const postPromise = updateProyectoBasicInGoogleSheet(
      syncConfig.appsScriptUrl,
      {
        idProyecto: latest.idProyecto,
        nombre,
        ubicacion,
      }
    );
    inFlightSaveRef.current = postPromise;
    try {
      const res = await postPromise;
      if (!res.ok) {
        onNotify(res.message, true);
        return;
      }
      const nowIso = new Date().toISOString();
      const updatedProject: ProjectRecord = {
        ...latest,
        nombre,
        ubicacion,
        updatedAt: nowIso,
      };
      setProjectsSafe(
        projectsRef.current.map((p) =>
          p.idProyecto === updatedProject.idProyecto ? updatedProject : p
        )
      );
      setEditBasicTarget(null);
      onNotify(res.message);
      inFlightSaveRef.current = null;
      await handleFetchProjects(true, true, updatedProject);
    } finally {
      inFlightSaveRef.current = null;
      isMutatingRef.current = false;
      setIsMutating(false);
      setBlockingMessage(null);
    }
  };

  const openDuplicateModal = (project: ProjectRecord) => {
    setDuplicateTarget(project);
    setDupName(`${project.nombre} (copia)`);
    setDupLocation(project.ubicacion);
  };

  const handleConfirmDuplicate = async (e: FormEvent) => {
    e.preventDefault();
    if (!duplicateTarget) return;
    const nombre = dupName.trim();
    const ubicacion = dupLocation.trim();
    if (!nombre) {
      onNotify('El nombre de la copia es obligatorio.', true);
      return;
    }
    const newIdProyecto = generateProjectId(projectsRef.current);

    isMutatingRef.current = true;
    setIsMutating(true);
    setBlockingMessage('Duplicando proyecto en Google Sheets (PROYECTOS)...');
    const postPromise = duplicateProyectoInGoogleSheet(
      syncConfig.appsScriptUrl,
      {
        sourceProject: duplicateTarget,
        newIdProyecto,
        nombre,
        ubicacion,
      }
    );
    inFlightSaveRef.current = postPromise;
    try {
      const res = await postPromise;
      if (!res.ok || !res.project) {
        onNotify(res.message, true);
        return;
      }
      const savedCopy: ProjectRecord = {
        ...res.project,
        nombre,
        ubicacion,
      };
      setProjectsSafe([savedCopy, ...projectsRef.current]);
      setDuplicateTarget(null);
      onNotify(res.message);
      inFlightSaveRef.current = null;
      await handleFetchProjects(true, true, savedCopy);
    } finally {
      inFlightSaveRef.current = null;
      isMutatingRef.current = false;
      setIsMutating(false);
      setBlockingMessage(null);
    }
  };

  const handleSaveProjectFollowUp = async (
    project: ProjectRecord,
    nextFollowUp: ProjectFollowUpData,
    nextLinkedProformas?: ProjectLinkedProformaRef[]
  ): Promise<boolean> => {
    const latest =
      projectsRef.current.find((p) => p.idProyecto === project.idProyecto) ??
      project;
    const nowIso = new Date().toISOString();
    const updatedCandidate: ProjectRecord = {
      ...latest,
      nombre: latest.nombre.trim(),
      ubicacion: latest.ubicacion.trim(),
      proformasVinculadas:
        nextLinkedProformas ?? latest.proformasVinculadas ?? [],
      seguimiento: {
        ...nextFollowUp,
        updatedAt: nowIso,
      },
      updatedAt: nowIso,
    };

    isMutatingRef.current = true;
    setIsMutating(true);
    setBlockingMessage('Guardando seguimiento en Google Sheets (PROYECTOS)...');
    const postPromise = saveProyectoToGoogleSheet(
      syncConfig.appsScriptUrl,
      updatedCandidate
    );
    inFlightSaveRef.current = postPromise;
    try {
      const res = await postPromise;
      if (!res.ok || !res.project) {
        onNotify(res.message, true);
        return false;
      }
      const savedProject: ProjectRecord = {
        ...res.project,
        nombre: updatedCandidate.nombre,
        ubicacion: updatedCandidate.ubicacion,
      };
      setProjectsSafe(
        projectsRef.current.map((p) =>
          p.idProyecto === project.idProyecto ? savedProject : p
        )
      );
      onNotify('Seguimiento actualizado en PROYECTOS.');
      inFlightSaveRef.current = null;
      await handleFetchProjects(true, true, savedProject);
      return true;
    } finally {
      inFlightSaveRef.current = null;
      isMutatingRef.current = false;
      setIsMutating(false);
      setBlockingMessage(null);
    }
  };

  const handleConfirmDeleteProject = async () => {
    if (!deleteTarget) return;
    isMutatingRef.current = true;
    setIsMutating(true);
    setBlockingMessage('Eliminando proyecto de Google Sheets (PROYECTOS)...');
    const targetId = deleteTarget.idProyecto;
    const postPromise = deleteProyectoInGoogleSheet(syncConfig.appsScriptUrl, {
      idProyecto: targetId,
      nombre: deleteTarget.nombre,
    });
    inFlightSaveRef.current = postPromise;
    try {
      const res = await postPromise;
      if (!res.ok) {
        onNotify(res.message, true);
        return;
      }
      setProjectsSafe(
        projectsRef.current.filter((p) => p.idProyecto !== targetId)
      );
      if (activeProjectId === targetId) {
        setActiveProjectId(null);
        setModalFocusTarget(null);
      }
      setDeleteTarget(null);
      onNotify(res.message);
      inFlightSaveRef.current = null;
      await handleFetchProjects(true, true);
    } finally {
      inFlightSaveRef.current = null;
      isMutatingRef.current = false;
      setIsMutating(false);
      setBlockingMessage(null);
    }
  };

  const handleSaveProjectSaleStatus = async (
    project: ProjectRecord,
    nextStatus: ProjectSaleStatus
  ) => {
    if ((project.seguimiento.estadoVenta ?? 'Sin asignar') === nextStatus) return;
    await handleSaveProjectFollowUp(project, {
      ...project.seguimiento,
      estadoVenta: nextStatus,
    });
  };

  const handleChangeProjectColor = async (
    project: ProjectRecord,
    color: string
  ): Promise<void> => {
    if (project.seguimiento.color === color) return;
    await handleSaveProjectFollowUp(project, {
      ...project.seguimiento,
      color,
    });
  };

  const handleQuickAddReminder = async (e: FormEvent) => {
    e.preventDefault();
    const target = projects.find((p) => p.idProyecto === remProjectId);
    const text = remText.trim();
    if (!target) {
      onNotify('Selecciona un proyecto para el recordatorio.', true);
      return;
    }
    if (!text) {
      onNotify('Describe el recordatorio.', true);
      return;
    }
    const newRem: ProformaFollowUpReminder = {
      id: `prem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      dueDate: remDate,
      ...(remTime ? { dueTime: remTime } : {}),
      notifyFrequency: remFreq,
      completed: false,
      createdAt: new Date().toISOString(),
    };
    const ok = await handleSaveProjectFollowUp(target, {
      ...target.seguimiento,
      reminders: [newRem, ...(target.seguimiento.reminders ?? [])],
    });
    if (ok) {
      setRemText('');
      setRemDate('');
      setRemTime('');
    }
  };

  const handleToggleReminderDone = async (
    project: ProjectRecord,
    reminderId: string
  ) => {
    const nextReminders = (project.seguimiento.reminders ?? []).map((r) =>
      r.id === reminderId ? { ...r, completed: !r.completed } : r
    );
    await handleSaveProjectFollowUp(project, {
      ...project.seguimiento,
      reminders: nextReminders,
    });
  };

  const handleDeleteReminder = async (
    project: ProjectRecord,
    reminderId: string
  ) => {
    const nextReminders = (project.seguimiento.reminders ?? []).filter(
      (r) => r.id !== reminderId
    );
    await handleSaveProjectFollowUp(project, {
      ...project.seguimiento,
      reminders: nextReminders,
    });
  };

  const isOverlayVisible = Boolean(blockingMessage || isLoadingDriveCatalog);
  const overlayText =
    blockingMessage ||
    (isLoadingDriveCatalog
      ? 'Consultando carpetas y archivos PDF en Google Drive...'
      : 'Cargando...');

  return (
    <div className="space-y-5">
      <BlockingLoadingOverlay isVisible={isOverlayVisible} message={overlayText} />

      {/* Header & Toolbar */}
      <section className="rounded-xl border border-[#E3E1DA] bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onBackToHub}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Inicio</span>
              </button>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8C5A32] dark:text-[#D59B69]">
                <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Control de Proyectos</span>
              </span>
            </div>
            <h1 className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Control Operativo de Proyectos
            </h1>
            <p className="max-w-2xl text-xs text-zinc-600 dark:text-zinc-400">
              Asigna cronograma y seguimiento a los proyectos creados desde <strong>Base de Datos &gt; Proyectos</strong> ({totalWonCount} activos en Cronograma).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onGoToDatabaseProjects && (
              <button
                type="button"
                onClick={onGoToDatabaseProjects}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
              >
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Gestionar en Base de Datos</span>
              </button>
            )}
            <GoogleSheetShortcutButton
              label="Abrir Sheet Proyectos"
              sheetUrl={CONTROL_PROYECTOS_SHEET_URL}
              size="sm"
            />
            <button
              type="button"
              onClick={() => void handleFetchProjects(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {/* Sub-view navigation + quick metrics */}
        <div className="mt-4 flex flex-col gap-3 border-t border-[#ECEAE3] pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
          <div className="inline-flex flex-wrap gap-0.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-1 dark:border-zinc-700 dark:bg-zinc-800">
            <button
              type="button"
              onClick={() => {
                setSubView('db');
                void handleFetchProjects(true, true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                subView === 'db'
                  ? 'bg-white text-zinc-900 shadow-2xs dark:bg-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Base de Datos</span>
              <span className="ml-0.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                {projects.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubView('timeline');
                void handleFetchProjects(true, true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                subView === 'timeline'
                  ? 'bg-white text-zinc-900 shadow-2xs dark:bg-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <GanttChartSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cronograma Anual (52 Semanas)</span>
              {totalWonCount > 0 && (
                <span className="ml-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  {totalWonCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubView('reminders')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                subView === 'reminders'
                  ? 'bg-white text-zinc-900 shadow-2xs dark:bg-zinc-900 dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
              }`}
            >
              <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Recordatorios</span>
              {pendingRemindersCount > 0 && (
                <span
                  className={`ml-0.5 text-[11px] font-semibold ${
                    overdueRemindersCount > 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-[#8C5A32] dark:text-[#D59B69]'
                  }`}
                >
                  {pendingRemindersCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-500 dark:text-zinc-400">
            <span>
              Activos: <strong className="text-zinc-900 dark:text-zinc-100">{projects.length}</strong>
            </span>
            <span>
              Recordatorios pendientes:{' '}
              <strong
                className={
                  overdueRemindersCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-zinc-900 dark:text-zinc-100'
                }
              >
                {pendingRemindersCount}
              </strong>
            </span>
            {syncConfig.lastSyncedAt && (
              <span>
                Última sincronización:{' '}
                <strong className="text-zinc-700 dark:text-zinc-300">
                  {new Date(syncConfig.lastSyncedAt).toLocaleTimeString('es-CR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </strong>
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Search & Filter bar for DB & Cronograma Anual */}
      {subView !== 'reminders' && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#E3E1DA] bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por ID, nombre, ubicación o proforma vinculada..."
              className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] py-2 pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:border-[#D59B69] dark:focus:bg-zinc-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subView === 'db' && (
              <select
                value={scheduleFilter}
                onChange={(e) =>
                  setScheduleFilter(e.target.value as 'ALL' | 'ON' | 'OFF')
                }
                aria-label="Filtrar por estado en Cronograma"
                className="rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-zinc-800 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                <option value="ALL">Todos los proyectos</option>
                <option value="ON">En Cronograma (activos)</option>
                <option value="OFF">Fuera de Cronograma</option>
              </select>
            )}
            {(searchQuery ||
              (subView === 'db' && scheduleFilter !== 'ALL')) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setScheduleFilter('ALL');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#DCDAD3] px-2.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Limpiar</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* DB VIEW */}
      {subView === 'db' && (
        <section className="overflow-hidden rounded-xl border border-[#E3E1DA] bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
          {filteredProjects.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <FolderKanban className="h-10 w-10 text-zinc-300 dark:text-zinc-600" />
              <p className="mt-3 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                {projects.length === 0
                  ? 'No hay proyectos registrados todavía'
                  : 'Ningún proyecto coincide con tu búsqueda'}
              </p>
              <p className="mt-1 max-w-sm text-xs text-zinc-500 dark:text-zinc-400">
                {projects.length === 0
                  ? 'Crea tus proyectos en Base de Datos > Proyectos para asignarles cronograma y seguimiento aquí.'
                  : 'Ajusta el filtro o el texto de búsqueda.'}
              </p>
              {projects.length === 0 && onGoToDatabaseProjects && (
                <button
                  type="button"
                  onClick={onGoToDatabaseProjects}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
                >
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ir a Base de Datos &gt; Proyectos</span>
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E3E1DA] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
                    <th className="px-4 py-3">ID</th>
                    <th className="px-4 py-3">Proyecto y ubicación</th>
                    <th className="px-4 py-3">Cronograma</th>
                    <th className="px-4 py-3">Proformas</th>
                    <th className="px-4 py-3">Alertas</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE3] dark:divide-zinc-800">
                  {filteredProjects.map((project) => {
                    const isInSchedule =
                      (project.seguimiento.estadoVenta ?? 'Sin asignar') ===
                      'Venta ganada';
                    const linkedCount = project.proformasVinculadas.length;
                    const pdfCount =
                      (project.seguimiento.proformaPdfs?.length ?? 0) +
                      (project.seguimiento.operationalSections ?? []).reduce(
                        (s, sec) => s + (sec.pdfs?.length ?? 0),
                        0
                      );
                    const pendingRem = (
                      project.seguimiento.reminders ?? []
                    ).filter((r) => !r.completed);
                    const overdueRem = pendingRem.filter(
                      (r) => getFollowUpReminderStatus(r) === 'overdue'
                    );

                    return (
                      <tr
                        key={project.idProyecto}
                        className="transition-colors hover:bg-[#FAF9F6]/70 dark:hover:bg-zinc-800/40"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                          {project.idProyecto}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              setModalFocusTarget(null);
                              setActiveProjectId(project.idProyecto);
                            }}
                            className="text-left hover:opacity-80 cursor-pointer"
                          >
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {project.nombre}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>{project.ubicacion || 'Ubicación sin definir'}</span>
                            </div>
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isInSchedule}
                            aria-label={`${isInSchedule ? 'Quitar' : 'Incluir'} ${project.nombre} en Cronograma`}
                            disabled={isMutating}
                            onClick={() =>
                              setCronogramaToggleTarget({
                                project,
                                nextEnabled: !isInSchedule,
                              })
                            }
                            className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                              isInSchedule
                                ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200'
                                : 'border-zinc-300 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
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
                                className={`inline-block h-3 w-3 transform rounded-full bg-white shadow-2xs transition-transform mt-0.5 ${
                                  isInSchedule
                                    ? 'translate-x-3.5'
                                    : 'translate-x-0.5'
                                }`}
                              />
                            </span>
                            <span>{isInSchedule ? 'Cronograma' : 'Inactivo'}</span>
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-zinc-600 dark:text-zinc-300">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1">
                              <Link2 className="h-3.5 w-3.5 text-zinc-400" />
                              {linkedCount}
                            </span>
                            <span className="inline-flex items-center gap-1 text-zinc-400">
                              <FileText className="h-3.5 w-3.5" />
                              {pdfCount}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {overdueRem.length > 0 ? (
                            <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                              {overdueRem.length} vencida{overdueRem.length === 1 ? '' : 's'}
                            </span>
                          ) : pendingRem.length > 0 ? (
                            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                              {pendingRem.length} pendiente{pendingRem.length === 1 ? '' : 's'}
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-400">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setModalFocusTarget(null);
                                setActiveProjectId(project.idProyecto);
                              }}
                              className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-800 hover:border-[#8C5A32] hover:text-[#8C5A32] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-[#D59B69] dark:hover:text-[#D59B69] cursor-pointer"
                            >
                              Seguimiento
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditBasic(project)}
                              title="Editar solo Nombre y Ubicación"
                              className="rounded-md border border-[#DCDAD3] bg-white p-1.5 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openDuplicateModal(project)}
                              title="Duplicar solo Nombre y Ubicación (seguimiento limpio)"
                              className="rounded-md border border-[#DCDAD3] bg-white p-1.5 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
                            >
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isMutating}
                              onClick={() => setDeleteTarget(project)}
                              title="Eliminar proyecto de PROYECTOS"
                              className="rounded-md border border-[#DCDAD3] bg-white p-1.5 text-zinc-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:border-rose-800 dark:hover:bg-rose-950/60 dark:hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* CONTROL ANUAL MULTIPROYECTO (SOLO VENTA GANADA) */}
      {subView === 'timeline' && (
        <ProjectsAnnualTimelineView
          projects={wonProjects}
          year={scheduleYear}
          onChangeYear={setScheduleYear}
          isSaving={isMutating}
          onOpenProjectBatch={(proj, batchId) => {
            setModalFocusTarget({
              token: Date.now() + Math.random(),
              projectId: proj.idProyecto,
              tab: 'semanas',
              ...(batchId ? { batchId } : {}),
            });
            setActiveProjectId(proj.idProyecto);
          }}
          onChangeProjectColor={handleChangeProjectColor}
          onNotify={onNotify}
        />
      )}

      {/* REMINDERS VIEW */}
      {subView === 'reminders' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <form
            onSubmit={(e) => void handleQuickAddReminder(e)}
            className="space-y-3 rounded-xl border border-[#E3E1DA] bg-white p-4 shadow-2xs lg:col-span-1 dark:border-zinc-800 dark:bg-zinc-900"
          >
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              Nuevo recordatorio de proyecto
            </h2>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                Proyecto
              </label>
              <select
                value={remProjectId}
                onChange={(e) => setRemProjectId(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              >
                <option value="">Seleccionar proyecto...</option>
                {projects.map((p) => (
                  <option key={p.idProyecto} value={p.idProyecto}>
                    {p.idProyecto} — {p.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                Recordatorio
              </label>
              <textarea
                rows={2}
                value={remText}
                onChange={(e) => setRemText(e.target.value)}
                placeholder="Ej. Confirmar medidas en obra con arquitecto..."
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Fecha
                </label>
                <input
                  type="date"
                  value={remDate}
                  onChange={(e) => setRemDate(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                  Hora
                </label>
                <input
                  type="time"
                  value={remTime}
                  onChange={(e) => setRemTime(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                Aviso en campana superior
              </label>
              <select
                value={remFreq}
                onChange={(e) =>
                  setRemFreq(e.target.value as ReminderNotifyFrequency)
                }
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              >
                <option value="day_before">Día antes</option>
                <option value="same_day">Mismo día</option>
                <option value="never">Nunca</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={isMutating}
              className="w-full rounded-lg bg-[#1A1A1A] px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white cursor-pointer"
            >
              Guardar recordatorio
            </button>
          </form>

          <section className="rounded-xl border border-[#E3E1DA] bg-white p-4 shadow-2xs lg:col-span-2 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEAE3] pb-3 dark:border-zinc-800">
              <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Recordatorios de todos los proyectos
              </h2>
              <div className="inline-flex rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] p-0.5 text-[11px] font-semibold dark:border-zinc-700 dark:bg-zinc-800">
                {(
                  [
                    ['pending', 'Pendientes'],
                    ['overdue', 'Vencidos'],
                    ['all', 'Todos'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setRemFilter(key)}
                    className={`rounded-md px-2.5 py-1 cursor-pointer ${
                      remFilter === key
                        ? 'bg-white text-zinc-900 shadow-2xs dark:bg-zinc-900 dark:text-zinc-100'
                        : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {allReminders.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Sin recordatorios en esta vista.
              </div>
            ) : (
              <div className="space-y-2">
                {allReminders.map(
                  ({ project, reminder, status, hasLinkedAction }) => (
                    <div
                      key={`${project.idProyecto}-${reminder.id}`}
                      className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-start sm:justify-between ${
                        status === 'overdue'
                          ? 'border-rose-200 bg-rose-50/60 dark:border-rose-900/70 dark:bg-rose-950/30'
                          : status === 'today'
                            ? 'border-amber-200 bg-amber-50/60 dark:border-amber-900/70 dark:bg-amber-950/30'
                            : 'border-[#E3E1DA] bg-[#FAF9F6]/60 dark:border-zinc-800 dark:bg-zinc-950/40'
                      } ${reminder.completed ? 'opacity-65' : ''}`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono font-semibold text-zinc-500 dark:text-zinc-400">
                            {project.idProyecto}
                          </span>
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {project.nombre}
                          </span>
                          {status === 'overdue' && (
                            <span className="font-semibold text-rose-600 dark:text-rose-400">
                              Vencido
                            </span>
                          )}
                          {status === 'today' && (
                            <span className="font-semibold text-amber-700 dark:text-amber-400">
                              Hoy
                            </span>
                          )}
                        </div>
                        <p
                          className={`text-xs text-zinc-800 dark:text-zinc-200 ${
                            reminder.completed ? 'line-through' : ''
                          }`}
                        >
                          {reminder.text}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                          {reminder.dueDate && (
                            <span>
                              {formatDateSpanish(reminder.dueDate)}
                              {reminder.dueTime ? ` · ${reminder.dueTime}` : ''}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            {reminder.notifyFrequency === 'never' ? (
                              <BellOff className="h-3 w-3" />
                            ) : (
                              <BellRing className="h-3 w-3" />
                            )}
                            {
                              REMINDER_FREQUENCY_LABELS[
                                reminder.notifyFrequency ?? 'same_day'
                              ]
                            }
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const linkedAction = (
                              project.seguimiento.actions ?? []
                            ).find(
                              (a) =>
                                (reminder.actionId &&
                                  a.id === reminder.actionId) ||
                                a.reminderId === reminder.id
                            );
                            setModalFocusTarget({
                              token: Date.now() + Math.random(),
                              projectId: project.idProyecto,
                              tab: hasLinkedAction
                                ? 'acciones'
                                : 'recordatorios',
                              reminderId: reminder.id,
                              ...(linkedAction
                                ? { actionId: linkedAction.id }
                                : {}),
                            });
                            setActiveProjectId(project.idProyecto);
                          }}
                          className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#8C5A32] hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-[#D59B69] cursor-pointer"
                        >
                          Ir al proyecto →
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleToggleReminderDone(project, reminder.id)
                          }
                          title={
                            reminder.completed
                              ? 'Marcar como pendiente'
                              : 'Marcar como completado'
                          }
                          className="rounded-md border border-[#DCDAD3] bg-white p-1.5 text-emerald-700 hover:bg-emerald-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-emerald-400 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteReminder(project, reminder.id)
                          }
                          title="Eliminar recordatorio"
                          className="rounded-md border border-[#DCDAD3] bg-white p-1.5 text-rose-600 hover:bg-rose-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Project Deep Follow-Up Modal */}
      {activeProject && (
        <ProjectDetailModal
          project={activeProject}
          allProformas={allProformas}
          driveCatalog={driveCatalog}
          isLoadingDriveCatalog={isLoadingDriveCatalog}
          driveCatalogError={driveCatalogError}
          isSaving={isMutating}
          initialFocusTarget={modalFocusTarget}
          onRefreshDriveCatalog={onRefreshDriveCatalog}
          onLoadDriveSubfolder={onLoadDriveSubfolder}
          onSaveProjectFollowUp={handleSaveProjectFollowUp}
          onEditBasicInfo={(proj) => openEditBasic(proj)}
          onNotify={onNotify}
          onClose={() => {
            setActiveProjectId(null);
            setModalFocusTarget(null);
          }}
        />
      )}

      {/* Edit Basic Modal (ONLY Nombre y Ubicación) */}
      {editBasicTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={(e) => void handleSaveEditBasic(e)}
            className="w-full max-w-md space-y-4 rounded-xl border border-[#DCDAD3] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  Editar Nombre y Ubicación
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {editBasicTarget.idProyecto} · El seguimiento semanal, PDFs y alertas se conservan intactos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditBasicTarget(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Nombre *
              </label>
              <input
                type="text"
                required
                value={editBasicName}
                onChange={(e) => setEditBasicName(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Ubicación
              </label>
              <input
                type="text"
                value={editBasicLocation}
                onChange={(e) => setEditBasicLocation(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditBasicTarget(null)}
                className="rounded-lg border border-[#DCDAD3] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isMutating}
                className="rounded-lg bg-[#1A1A1A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
              >
                Guardar cambios
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Duplicate Modal (ONLY Nombre y Ubicación, clean seguimiento) */}
      {duplicateTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={(e) => void handleConfirmDuplicate(e)}
            className="w-full max-w-md space-y-4 rounded-xl border border-[#DCDAD3] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  Duplicar Proyecto
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Clona solo Nombre y Ubicación desde {duplicateTarget.idProyecto} con seguimiento limpio y nuevo ID.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDuplicateTarget(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Nuevo Nombre *
              </label>
              <input
                type="text"
                required
                value={dupName}
                onChange={(e) => setDupName(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Ubicación
              </label>
              <input
                type="text"
                value={dupLocation}
                onChange={(e) => setDupLocation(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDuplicateTarget(null)}
                className="rounded-lg border border-[#DCDAD3] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isMutating}
                className="rounded-lg bg-[#1A1A1A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
              >
                Duplicar proyecto
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Project Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[220] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-[#DCDAD3] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                  Eliminar Proyecto
                </h2>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  ¿Seguro que deseas eliminar{' '}
                  <strong className="text-zinc-900 dark:text-zinc-100">
                    {deleteTarget.nombre}
                  </strong>{' '}
                  (<span className="font-mono">{deleteTarget.idProyecto}</span>)
                  de la hoja <strong>PROYECTOS</strong>? Esta acción no altera
                  las proformas originales.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[#DCDAD3] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void handleConfirmDeleteProject()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Eliminar definitivamente</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Double Confirmation Modal for Cronograma Toggle */}
      {cronogramaToggleTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[220] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                  cronogramaToggleTarget.nextEnabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                {cronogramaToggleTarget.nextEnabled ? (
                  <CalendarRange className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  {cronogramaToggleTarget.nextEnabled
                    ? '¿Activar proyecto en el Cronograma?'
                    : '¿Desactivar proyecto del Cronograma?'}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {cronogramaToggleTarget.nextEnabled ? (
                    <>
                      Confirma que deseas incluir{' '}
                      <strong className="text-zinc-900 dark:text-zinc-100">
                        {cronogramaToggleTarget.project.nombre}
                      </strong>{' '}
                      en el <strong>Cronograma Anual</strong> para planificar y
                      visualizar sus etapas de ejecución.
                    </>
                  ) : (
                    <>
                      Atención: si desactivas{' '}
                      <strong className="text-zinc-900 dark:text-zinc-100">
                        {cronogramaToggleTarget.project.nombre}
                      </strong>
                      , dejará de mostrarse en el <strong>Cronograma Anual</strong>.
                      Sus lotes y seguimiento seguirán guardados por seguridad, pero
                      confirma que no fue un clic accidental.
                    </>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCronogramaToggleTarget(null)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCronogramaToggleTarget(null)}
                className="rounded-lg border border-[#DCDAD3] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => void handleConfirmCronogramaToggle()}
                className={`rounded-lg px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer ${
                  cronogramaToggleTarget.nextEnabled
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-amber-600 hover:bg-amber-700'
                }`}
              >
                {cronogramaToggleTarget.nextEnabled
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
