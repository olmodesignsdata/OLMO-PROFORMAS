import {
  CalendarRange,
  Edit3,
  FolderKanban,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useMemo, useRef, useState } from 'react';
import { CONTROL_PROYECTOS_SHEET_URL } from '../data/defaults';
import { ProjectRecord } from '../types/proforma';
import {
  createEmptyProjectFollowUp,
  deleteProyectoInGoogleSheet,
  fetchProyectosFromGoogleSheet,
  generateProjectId,
  saveProyectoToGoogleSheet,
  updateProyectoBasicInGoogleSheet,
} from '../utils/projectsCloudSync';
import {
  loadProjectsSyncConfig,
  saveProjectsSyncConfig,
} from '../utils/storage';
import { logSecurityBitacora } from '../utils/securityApi';
import { BlockingLoadingOverlay } from './BlockingLoadingOverlay';
import { GoogleSheetShortcutButton } from './GoogleSheetShortcutButton';

function normalizeText(value: string): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export interface DatabaseProjectsPanelProps {
  projects: ProjectRecord[];
  onProjectsChange: (next: ProjectRecord[]) => void;
  onNotify: (text: string, isError?: boolean) => void;
  onOpenProjectInControl?: (projectId: string) => void;
}

export function DatabaseProjectsPanel({
  projects,
  onProjectsChange,
  onNotify,
  onOpenProjectInControl,
}: DatabaseProjectsPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [isMutating, setIsMutating] = useState(false);
  const [blockingMessage, setBlockingMessage] = useState<string | null>(null);
  const projectsRef = useRef<ProjectRecord[]>(projects);
  projectsRef.current = projects;

  // Create modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjLocation, setNewProjLocation] = useState('');

  // Edit basic (ONLY Nombre y Ubicación via updateBasic)
  const [editTarget, setEditTarget] = useState<ProjectRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);

  const filteredProjects = useMemo(() => {
    const q = normalizeText(searchQuery);
    if (!q) return projects;
    return projects.filter((p) => {
      const haystack = normalizeText(`${p.idProyecto} ${p.nombre} ${p.ubicacion}`);
      return haystack.includes(q);
    });
  }, [projects, searchQuery]);

  const setProjectsSafe = (next: ProjectRecord[]) => {
    projectsRef.current = next;
    onProjectsChange(next);
  };

  const handleSyncProjects = async (silent = false) => {
    const cfg = loadProjectsSyncConfig();
    if (!silent) {
      setBlockingMessage('Sincronizando proyectos desde la hoja PROYECTOS...');
    }
    try {
      const items = await fetchProyectosFromGoogleSheet(cfg.appsScriptUrl);
      setProjectsSafe(items);
      saveProjectsSyncConfig({
        ...cfg,
        lastSyncedAt: new Date().toISOString(),
      });
      if (!silent) {
        onNotify(
          `Proyectos sincronizados desde Google Sheets (${items.length}).`
        );
      }
    } catch (err) {
      if (!silent) {
        const message =
          err instanceof Error && err.message.trim()
            ? err.message
            : 'No se pudo sincronizar la hoja PROYECTOS.';
        onNotify(message, true);
      }
    } finally {
      if (!silent) setBlockingMessage(null);
    }
  };

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    const nombre = newProjName.trim();
    const ubicacion = newProjLocation.trim();
    if (!nombre) {
      onNotify('Ingresa el nombre del proyecto.', true);
      return;
    }
    const cfg = loadProjectsSyncConfig();
    const idProyecto = generateProjectId(projectsRef.current);
    const newRecord: ProjectRecord = {
      idProyecto,
      nombre,
      ubicacion,
      proformasVinculadas: [],
      seguimiento: createEmptyProjectFollowUp(),
      updatedAt: new Date().toISOString(),
    };

    setIsMutating(true);
    setBlockingMessage('Creando proyecto en Google Sheets (PROYECTOS)...');
    try {
      const res = await saveProyectoToGoogleSheet(cfg.appsScriptUrl, newRecord);
      if (!res.ok || !res.project) {
        onNotify(res.message, true);
        return;
      }
      const savedProject: ProjectRecord = {
        ...res.project,
        nombre,
        ubicacion,
      };
      setProjectsSafe([
        savedProject,
        ...projectsRef.current.filter(
          (p) =>
            p.idProyecto.toLowerCase() !== savedProject.idProyecto.toLowerCase()
        ),
      ]);
      setShowCreateModal(false);
      setNewProjName('');
      setNewProjLocation('');
      if (!res.bitacoraLogged) {
        void logSecurityBitacora({
          action: 'crear',
          targetType: 'proyecto',
          targetId: savedProject.idProyecto,
          targetLabel: `Proyecto ${savedProject.idProyecto}`,
          detail: nombre,
        });
      }
      onNotify(res.message);
    } finally {
      setIsMutating(false);
      setBlockingMessage(null);
    }
  };

  const openEditModal = (project: ProjectRecord) => {
    setEditTarget(project);
    setEditName(project.nombre);
    setEditLocation(project.ubicacion);
  };

  const handleSaveEditBasic = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const nombre = editName.trim();
    const ubicacion = editLocation.trim();
    if (!nombre) {
      onNotify('El nombre del proyecto es obligatorio.', true);
      return;
    }
    const cfg = loadProjectsSyncConfig();

    setIsMutating(true);
    setBlockingMessage('Actualizando Nombre y Ubicación en PROYECTOS...');
    try {
      const res = await updateProyectoBasicInGoogleSheet(cfg.appsScriptUrl, {
        idProyecto: editTarget.idProyecto,
        nombre,
        ubicacion,
      });
      if (!res.ok) {
        onNotify(res.message, true);
        return;
      }
      const nowIso = new Date().toISOString();
      setProjectsSafe(
        projectsRef.current.map((p) =>
          p.idProyecto === editTarget.idProyecto
            ? { ...p, nombre, ubicacion, updatedAt: nowIso }
            : p
        )
      );
      setEditTarget(null);
      if (!res.bitacoraLogged) {
        void logSecurityBitacora({
          action: 'editar',
          targetType: 'proyecto',
          targetId: editTarget.idProyecto,
          targetLabel: `Proyecto ${editTarget.idProyecto}`,
          detail: `Actualizado: ${nombre}`,
        });
      }
      onNotify(res.message);
    } finally {
      setIsMutating(false);
      setBlockingMessage(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const cfg = loadProjectsSyncConfig();
    const target = deleteTarget;

    setIsMutating(true);
    setBlockingMessage(`Eliminando "${target.nombre}" de PROYECTOS...`);
    try {
      const res = await deleteProyectoInGoogleSheet(cfg.appsScriptUrl, {
        idProyecto: target.idProyecto,
      });
      if (!res.ok) {
        onNotify(res.message, true);
        return;
      }
      setProjectsSafe(
        projectsRef.current.filter(
          (p) => p.idProyecto.toLowerCase() !== target.idProyecto.toLowerCase()
        )
      );
      setDeleteTarget(null);
      if (!res.bitacoraLogged) {
        void logSecurityBitacora({
          action: 'eliminar',
          targetType: 'proyecto',
          targetId: target.idProyecto,
          targetLabel: `Proyecto ${target.idProyecto}`,
          detail: target.nombre,
        });
      }
      onNotify(res.message);
    } finally {
      setIsMutating(false);
      setBlockingMessage(null);
    }
  };

  return (
    <div className="space-y-5">
      <BlockingLoadingOverlay
        isVisible={Boolean(blockingMessage)}
        message={blockingMessage || 'Procesando...'}
      />

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={isMutating}
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nuevo Proyecto</span>
          </button>

          <button
            type="button"
            disabled={isMutating}
            onClick={() => void handleSyncProjects(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Actualizar desde Sheet</span>
          </button>
        </div>

        <GoogleSheetShortcutButton
          label="Abrir Sheet Proyectos"
          sheetUrl={CONTROL_PROYECTOS_SHEET_URL}
          size="sm"
        />
      </div>

      {/* Info Note + Search */}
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
            placeholder="Buscar proyecto por ID, nombre o ubicación..."
            className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] py-2 pl-9 pr-3 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:bg-zinc-900"
          />
        </div>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Fuente única de proyectos para <strong>Proformas</strong> y{' '}
          <strong>Control de Proyectos</strong> (hoja <span className="font-mono">PROYECTOS</span>).
        </p>
      </div>

      {/* Projects Table */}
      <section className="overflow-hidden rounded-xl border border-[#E3E1DA] bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        {filteredProjects.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <FolderKanban className="h-10 w-10 text-zinc-300 dark:text-zinc-600" />
            <p className="mt-3 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              {projects.length === 0
                ? 'No hay proyectos registrados todavía'
                : 'Ningún proyecto coincide con tu búsqueda'}
            </p>
            <p className="mt-1 max-w-md text-xs text-zinc-500 dark:text-zinc-400">
              {projects.length === 0
                ? 'Crea aquí los proyectos para que aparezcan en el selector de Proformas y en Control de Proyectos.'
                : 'Prueba otro término de búsqueda o pulsa "Actualizar desde Sheet".'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E3E1DA] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Nombre del proyecto</th>
                  <th className="px-4 py-3">Ubicación</th>
                  <th className="px-4 py-3">Cronograma</th>
                  <th className="px-4 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEAE3] dark:divide-zinc-800">
                {filteredProjects.map((project) => {
                  const isInSchedule =
                    (project.seguimiento.estadoVenta ?? 'Sin asignar') ===
                    'Venta ganada';
                  return (
                    <tr
                      key={project.idProyecto}
                      className="transition-colors hover:bg-[#FAF9F6]/70 dark:hover:bg-zinc-800/40"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                        {project.idProyecto}
                      </td>
                      <td className="px-4 py-3 font-semibold text-zinc-900 dark:text-zinc-100">
                        {project.nombre}
                      </td>
                      <td className="px-4 py-3 text-zinc-600 dark:text-zinc-300">
                        <span className="inline-flex items-center gap-1">
                          <MapPin
                            className="h-3.5 w-3.5 shrink-0 text-zinc-400"
                            aria-hidden="true"
                          />
                          <span>{project.ubicacion || 'Sin definir'}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${
                            isInSchedule
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          <CalendarRange
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>{isInSchedule ? 'Activo' : 'Inactivo'}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {onOpenProjectInControl && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenProjectInControl(project.idProyecto)
                              }
                              className="rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:border-[#8C5A32] hover:text-[#8C5A32] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:border-[#D59B69] cursor-pointer"
                            >
                              Ver cronograma
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(project)}
                            title="Editar Nombre y Ubicación (Seguimiento intacto)"
                            className="rounded-md border border-[#DCDAD3] bg-white p-1.5 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(project)}
                            title="Eliminar proyecto de PROYECTOS"
                            className="rounded-md border border-[#DCDAD3] bg-white p-1.5 text-rose-600 hover:bg-rose-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-rose-400 dark:hover:bg-rose-950/50 cursor-pointer"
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

      {/* Create Project Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
        >
          <form
            onSubmit={(e) => void handleCreateProject(e)}
            className="w-full max-w-md space-y-4 rounded-xl border border-[#DCDAD3] bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                Nuevo Proyecto
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Nombre del proyecto *
              </label>
              <input
                type="text"
                required
                value={newProjName}
                onChange={(e) => setNewProjName(e.target.value)}
                placeholder="Ej. Residencia Valle del Sol"
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Ubicación
              </label>
              <input
                type="text"
                value={newProjLocation}
                onChange={(e) => setNewProjLocation(e.target.value)}
                placeholder="Ej. Santa Ana, San José"
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg border border-[#DCDAD3] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isMutating}
                className="rounded-lg bg-[#1A1A1A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
              >
                Crear proyecto
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Basic Modal (ONLY Nombre y Ubicación) */}
      {editTarget && (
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
                  {editTarget.idProyecto} · Solo actualiza Nombre y Ubicación (Seguimiento_JSON y proformas anteriores intactas).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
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
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Ubicación
              </label>
              <input
                type="text"
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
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
                  de la hoja <strong>PROYECTOS</strong>? Las proformas ya
                  guardadas conservan su copia de texto sin cambios.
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
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Eliminar definitivamente</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
