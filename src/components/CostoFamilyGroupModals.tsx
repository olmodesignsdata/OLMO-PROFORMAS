import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  Layers,
  Loader2,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { CostoModuloRecord, ModuloIconId } from '../types/proforma';
import {
  deleteModuloFromSheet,
  normalizeDriveImageUrl,
  saveModuloToSheet,
} from '../utils/costoModulacionCloudSync';
import { getInMemoryAuthSession, logSecurityBitacora } from '../utils/securityApi';
import {
  getModuloIconLabel,
  MODULO_ICON_OPTIONS,
  ModuloIconSvg,
} from './ModuloIcon';
import { ResilientImage } from './ResilientImage';

export interface FamilyGroupActionTarget {
  familiaId: string;
  familiaNombre: string;
  familiaImagenUrl?: string;
  familiaIcono?: ModuloIconId;
  linea: string;
  items: CostoModuloRecord[];
}

interface EditFamilyModalProps {
  target: FamilyGroupActionTarget | null;
  onClose: () => void;
  onCompleted: (message: string, isError?: boolean) => Promise<void>;
}

async function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : '';
      if (!src) {
        reject(new Error('Imagen vacía.'));
        return;
      }
      const img = new window.Image();
      img.onerror = () => reject(new Error('Formato de imagen no válido.'));
      img.onload = () => {
        const maxSide = 360;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height, 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        if (dataUrl.length > 46000) {
          resolve(canvas.toDataURL('image/jpeg', 0.55));
          return;
        }
        resolve(dataUrl);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function EditFamilyGroupModal({
  target,
  onClose,
  onCompleted,
}: EditFamilyModalProps) {
  const [nombre, setNombre] = useState('');
  const [imagenInput, setImagenInput] = useState('');
  const [familiaIcono, setFamiliaIcono] = useState<ModuloIconId | ''>('');
  const [applyIconToAll, setApplyIconToAll] = useState(true);
  const [overwriteIndividualIcons, setOverwriteIndividualIcons] = useState(true);
  const [respectOwnImages, setRespectOwnImages] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isProcessingImg, setIsProcessingImg] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    codigo: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!target) return;
    setNombre(target.familiaNombre);
    setImagenInput(target.familiaImagenUrl ?? '');
    const initialIcon =
      target.familiaIcono ??
      target.items.find((i) => i.familiaIcono)?.familiaIcono ??
      '';
    setFamiliaIcono(initialIcon);
    setApplyIconToAll(true);
    setOverwriteIndividualIcons(true);
    setRespectOwnImages(true);
    setIsSaving(false);
    setIsProcessingImg(false);
    setError(null);
    setProgress(null);
  }, [target]);

  useEffect(() => {
    if (!target || isSaving) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, isSaving, onClose]);

  if (!target) return null;

  const previewUrl =
    imagenInput.trim().startsWith('data:image/')
      ? imagenInput.trim()
      : normalizeDriveImageUrl(imagenInput.trim()) || '';

  const handleUploadLocal = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setIsProcessingImg(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      if (dataUrl.length > 48000) {
        setError(
          'La imagen sigue siendo muy pesada para guardarla en Google Sheets. Usa un enlace de Google Drive.'
        );
        return;
      }
      setImagenInput(dataUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen.'
      );
    } finally {
      setIsProcessingImg(false);
    }
  };

  const individualIconsCount = target.items.filter((m) =>
    Boolean(m.iconoModulo)
  ).length;

  const handleSave = async () => {
    if (isSaving) return;
    const cleanName = nombre.trim();
    if (!cleanName) {
      setError('Escribe un nombre para la familia.');
      return;
    }
    const cleanImage = previewUrl || '';
    const nextFamilyIcon: ModuloIconId | undefined = familiaIcono || undefined;

    setIsSaving(true);
    setError(null);
    const actor = getInMemoryAuthSession();
    let okCount = 0;
    const failures: string[] = [];

    for (let i = 0; i < target.items.length; i++) {
      const m = target.items[i];
      setProgress({
        current: i + 1,
        total: target.items.length,
        codigo: m.codigo,
      });
      const nextModuleIcon: ModuloIconId | undefined = applyIconToAll
        ? overwriteIndividualIcons
          ? nextFamilyIcon
          : m.iconoModulo || nextFamilyIcon
        : m.iconoModulo;
      const updated: CostoModuloRecord = {
        ...m,
        familiaId: target.familiaId,
        familiaNombre: cleanName,
        familiaImagenUrl: cleanImage || undefined,
        familiaIcono: nextFamilyIcon,
        iconoModulo: nextModuleIcon,
        ...(respectOwnImages ? {} : { usarImagenPropia: false }),
      };
      try {
        const res = await saveModuloToSheet(updated, actor?.email);
        if (res.ok) {
          okCount += 1;
        } else {
          failures.push(`${m.codigo}: ${res.message}`);
        }
      } catch (err) {
        failures.push(
          `${m.codigo}: ${err instanceof Error ? err.message : 'Error de red'}`
        );
      }
    }

    setIsSaving(false);
    setProgress(null);

    if (okCount > 0) {
      const iconDetail = nextFamilyIcon
        ? ` · ícono familia "${getModuloIconLabel(nextFamilyIcon)}"${
            applyIconToAll
              ? overwriteIndividualIcons
                ? ' aplicado a todos (sobrescribiendo individuales)'
                : ' aplicado solo a módulos sin ícono individual'
              : ' (sin sobrescribir módulos)'
          }`
        : applyIconToAll && overwriteIndividualIcons
          ? ' · ícono limpiado en todos los módulos'
          : '';
      void logSecurityBitacora({
        action: 'editar',
        targetType: 'costo_modulacion',
        targetId: target.familiaId,
        targetLabel: `${target.linea} / ${cleanName}`,
        detail: `Actualizó familia "${target.familiaNombre}" → "${cleanName}" en ${okCount} de ${target.items.length} módulo(s)${iconDetail}.`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      }).catch(() => undefined);
    }

    if (failures.length > 0) {
      setError(
        `Se actualizaron ${okCount} módulo(s), pero fallaron ${failures.length}: ${failures[0]}`
      );
      if (okCount > 0) {
        await onCompleted(
          `Familia actualizada parcialmente (${okCount}/${target.items.length}).`,
          true
        );
      }
      return;
    }

    await onCompleted(
      `Familia "${cleanName}" actualizada en ${okCount} módulo(s).`
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-family-group-title"
      className="fixed inset-0 z-[135] flex items-center justify-center bg-zinc-900/55 p-4 backdrop-blur-[1px] dark:bg-black/75"
    >
      <div className="max-h-[92vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="edit-family-group-title"
              className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-zinc-100"
            >
              <Layers className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <span>Editar familia</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              Se actualizarán en lote los{' '}
              <strong className="font-semibold text-slate-800 dark:text-zinc-200">
                {target.items.length} módulo(s)
              </strong>{' '}
              de <span className="font-mono">{target.linea}</span>.
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Cerrar edición de familia"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label
              htmlFor="edit-family-name-input"
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400"
            >
              Nombre de la familia *
            </label>
            <input
              id="edit-family-name-input"
              type="text"
              disabled={isSaving}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Ej. Mueble bajo - A.75 H.78 - 1 puerta"
              className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="edit-family-img-input"
                className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-zinc-400"
              >
                Imagen de la familia (Drive / URL o subida)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => void handleUploadLocal(e)}
              />
              <button
                type="button"
                disabled={isSaving || isProcessingImg}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-[#F8FAFC] px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                {isProcessingImg ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                <span>Subir imagen</span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] dark:border-zinc-700 dark:bg-zinc-950">
                {previewUrl ? (
                  <ResilientImage
                    src={previewUrl}
                    alt={nombre || target.familiaNombre}
                    className="h-full w-full object-contain p-1"
                    fallback={<ImageIcon className="h-6 w-6 text-slate-300" />}
                  />
                ) : (
                  <ImageIcon className="h-6 w-6 text-slate-300 dark:text-zinc-600" />
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <input
                  id="edit-family-img-input"
                  type="text"
                  disabled={isSaving}
                  value={imagenInput}
                  onChange={(e) => setImagenInput(e.target.value)}
                  placeholder="https://drive.google.com/file/d/... o enlace directo"
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                {imagenInput && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setImagenInput('')}
                    className="text-[11px] font-semibold text-red-600 hover:underline dark:text-red-400 cursor-pointer"
                  >
                    Quitar imagen
                  </button>
                )}
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 pt-1 text-[12px] text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={respectOwnImages}
                disabled={isSaving}
                onChange={(e) => setRespectOwnImages(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[#3F4D36] cursor-pointer dark:accent-[#9AB089]"
              />
              <span>Conservar imagen propia en los módulos que la tengan activa</span>
            </label>
          </div>

          {/* Family icon inheritance & bulk propagation */}
          <div className="space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3 dark:border-zinc-700 dark:bg-zinc-950/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-700 dark:text-zinc-300">
                  Ícono de la familia
                </p>
                <p className="text-[10.5px] text-slate-500 dark:text-zinc-400">
                  Se guarda en <span className="font-mono">familiaIcono</span> y se hereda en árbol, resumen y visualizador.
                </p>
              </div>
              {familiaIcono && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setFamiliaIcono('')}
                  className="text-[11px] font-semibold text-slate-600 hover:underline disabled:opacity-40 dark:text-zinc-300 cursor-pointer"
                >
                  Quitar ícono
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => setFamiliaIcono('')}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                  familiaIcono === ''
                    ? 'border-emerald-600 bg-white text-emerald-900 ring-1 ring-emerald-600/30 dark:border-emerald-400 dark:bg-zinc-900 dark:text-emerald-200'
                    : 'border-[#DCDAD3] bg-white/80 text-slate-500 hover:border-slate-400 dark:border-zinc-700 dark:bg-zinc-900/60 dark:text-zinc-400'
                }`}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-dashed border-slate-300 text-[10px] dark:border-zinc-600">
                  —
                </span>
                <span className="truncate">Sin ícono</span>
              </button>
              {MODULO_ICON_OPTIONS.map((opt) => {
                const active = familiaIcono === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isSaving}
                    onClick={() => setFamiliaIcono(opt.id)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors disabled:opacity-40 cursor-pointer ${
                      active
                        ? 'border-emerald-600 bg-emerald-50/80 text-emerald-950 ring-1 ring-emerald-600/30 dark:border-emerald-400 dark:bg-emerald-950/35 dark:text-emerald-100'
                        : 'border-[#DCDAD3] bg-white text-slate-700 hover:border-emerald-400/70 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'
                    }`}
                  >
                    <ModuloIconSvg
                      id={opt.id}
                      className={`h-5 w-5 shrink-0 ${active ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-600 dark:text-zinc-300'}`}
                    />
                    <span className="truncate text-left leading-tight">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5 border-t border-[#E5E7EB] pt-2 dark:border-zinc-700/80">
              <label className="flex cursor-pointer items-start gap-2 text-xs font-medium text-slate-800 dark:text-zinc-200">
                <input
                  type="checkbox"
                  checked={applyIconToAll}
                  disabled={isSaving}
                  onChange={(e) => setApplyIconToAll(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-emerald-700 cursor-pointer dark:accent-emerald-400"
                />
                <span>
                  Aplicar este ícono a todos los módulos de esta familia ({target.items.length})
                </span>
              </label>
              <label
                className={`ml-6 flex items-start gap-2 text-[11px] ${
                  applyIconToAll
                    ? 'cursor-pointer text-slate-600 dark:text-zinc-400'
                    : 'cursor-not-allowed text-slate-400 dark:text-zinc-600'
                }`}
              >
                <input
                  type="checkbox"
                  checked={overwriteIndividualIcons}
                  disabled={isSaving || !applyIconToAll}
                  onChange={(e) => setOverwriteIndividualIcons(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded accent-emerald-700 cursor-pointer disabled:cursor-not-allowed dark:accent-emerald-400"
                />
                <span>
                  Sobrescribir íconos individuales ya asignados
                  {individualIconsCount > 0
                    ? ` (${individualIconsCount} módulo${individualIconsCount === 1 ? '' : 's'} con ícono propio)`
                    : ''}
                </span>
              </label>
            </div>
          </div>
        </div>

        {isSaving && progress && (
          <div className="space-y-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-200">
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>
                  Actualizando {progress.current} de {progress.total}:{' '}
                  <strong className="font-mono">{progress.codigo}</strong>
                </span>
              </span>
              <span className="tabular-nums">
                {Math.round((progress.current / progress.total) * 100)}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-200/70 dark:bg-emerald-900/60">
              <div
                className="h-full rounded-full bg-emerald-700 transition-all duration-150 dark:bg-emerald-400"
                style={{
                  width: `${Math.round((progress.current / progress.total) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isSaving || isProcessingImg}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-emerald-950 cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span>Guardar cambios ({target.items.length})</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface DeleteFamilyModalProps {
  target: FamilyGroupActionTarget | null;
  onClose: () => void;
  onCompleted: (message: string, isError?: boolean) => Promise<void>;
}

export function DeleteFamilyGroupModal({
  target,
  onClose,
  onCompleted,
}: DeleteFamilyModalProps) {
  const [mode, setMode] = useState<'unlink' | 'delete'>('unlink');
  const [confirmedDelete, setConfirmedDelete] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    codigo: string;
  } | null>(null);

  useEffect(() => {
    if (!target) return;
    setMode('unlink');
    setConfirmedDelete(false);
    setIsRunning(false);
    setError(null);
    setProgress(null);
  }, [target]);

  useEffect(() => {
    if (!target || isRunning) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, isRunning, onClose]);

  if (!target) return null;

  const handleConfirm = async () => {
    if (isRunning) return;
    if (mode === 'delete' && !confirmedDelete) {
      setError('Marca la casilla de confirmación para eliminar los módulos.');
      return;
    }

    setIsRunning(true);
    setError(null);
    const actor = getInMemoryAuthSession();
    let okCount = 0;
    const failures: string[] = [];

    for (let i = 0; i < target.items.length; i++) {
      const m = target.items[i];
      setProgress({
        current: i + 1,
        total: target.items.length,
        codigo: m.codigo,
      });
      try {
        const res =
          mode === 'unlink'
            ? await saveModuloToSheet(
                {
                  ...m,
                  familiaId: undefined,
                  familiaNombre: undefined,
                  familiaImagenUrl: undefined,
                  familiaIcono: undefined,
                },
                actor?.email
              )
            : await deleteModuloFromSheet({
                linea: m.linea,
                idModulo: m.idModulo,
                codigo: m.codigo,
                actorEmail: actor?.email,
              });
        if (res.ok) {
          okCount += 1;
        } else {
          failures.push(`${m.codigo}: ${res.message}`);
        }
      } catch (err) {
        failures.push(
          `${m.codigo}: ${err instanceof Error ? err.message : 'Error de red'}`
        );
      }
    }

    setIsRunning(false);
    setProgress(null);

    if (okCount > 0) {
      void logSecurityBitacora({
        action: mode === 'delete' ? 'eliminar' : 'editar',
        targetType: 'costo_modulacion',
        targetId: target.familiaId,
        targetLabel: `${target.linea} / ${target.familiaNombre}`,
        detail:
          mode === 'delete'
            ? `Eliminó familia "${target.familiaNombre}" y ${okCount} módulo(s).`
            : `Desvinculó ${okCount} módulo(s) de la familia "${target.familiaNombre}" (pasaron a Sin familia).`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      }).catch(() => undefined);
    }

    if (failures.length > 0) {
      setError(
        `Operación parcial: ${okCount} procesado(s), ${failures.length} error(es). Primer error: ${failures[0]}`
      );
      if (okCount > 0) {
        await onCompleted(
          `Familia procesada parcialmente (${okCount}/${target.items.length}).`,
          true
        );
      }
      return;
    }

    await onCompleted(
      mode === 'delete'
        ? `Familia "${target.familiaNombre}" eliminada (${okCount} módulo(s)).`
        : `${okCount} módulo(s) desvinculados de "${target.familiaNombre}" (ahora Sin familia).`
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-family-group-title"
      className="fixed inset-0 z-[135] flex items-center justify-center bg-zinc-900/55 p-4 backdrop-blur-[1px] dark:bg-black/75"
    >
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="delete-family-group-title"
              className="flex items-center gap-2 font-display text-base font-bold text-slate-900 dark:text-zinc-100"
            >
              <Trash2 className="h-4 w-4 text-red-600 dark:text-red-400" />
              <span>Eliminar familia</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
              <strong className="text-slate-900 dark:text-zinc-100">
                {target.familiaNombre}
              </strong>{' '}
              ({target.items.length} módulo{target.items.length === 1 ? '' : 's'}) ·{' '}
              <span className="font-mono">{target.linea}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            aria-label="Cerrar confirmación"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-2">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => setMode('unlink')}
            className={`flex w-full items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
              mode === 'unlink'
                ? 'border-emerald-600 bg-emerald-50/60 dark:border-emerald-500 dark:bg-emerald-950/30'
                : 'border-[#E5E7EB] bg-white hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900'
            }`}
          >
            <Unlink className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                Desvincular módulos (pasar a Sin familia)
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600 dark:text-zinc-400">
                Conserva todos los módulos, costos y componentes, dejándolos como independientes.
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => setMode('delete')}
            className={`flex w-full items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
              mode === 'delete'
                ? 'border-red-600 bg-red-50/70 dark:border-red-500 dark:bg-red-950/35'
                : 'border-[#E5E7EB] bg-white hover:bg-red-50/40 dark:border-zinc-700 dark:bg-zinc-900'
            }`}
          >
            <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-red-900 dark:text-red-200">
                Eliminar familia y sus {target.items.length} módulo(s)
              </p>
              <p className="mt-0.5 text-[11px] text-red-800/80 dark:text-red-300/80">
                Elimina permanentemente cada módulo de la hoja <span className="font-mono">{target.linea}</span> en COSTO_MODULACION.
              </p>
            </div>
          </button>
        </div>

        {mode === 'delete' && (
          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-red-200 bg-red-50/50 p-2.5 text-xs text-red-900 dark:border-red-900/70 dark:bg-red-950/30 dark:text-red-200">
            <input
              type="checkbox"
              checked={confirmedDelete}
              disabled={isRunning}
              onChange={(e) => setConfirmedDelete(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded accent-red-600 cursor-pointer"
            />
            <span>
              Confirmo que deseo eliminar permanentemente los{' '}
              <strong>{target.items.length} módulo(s)</strong> de esta familia.
            </span>
          </label>
        )}

        {isRunning && progress && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>
                  {mode === 'delete' ? 'Eliminando' : 'Desvinculando'}{' '}
                  {progress.current} de {progress.total}:{' '}
                  <strong className="font-mono">{progress.codigo}</strong>
                </span>
              </span>
              <span className="tabular-nums">
                {Math.round((progress.current / progress.total) * 100)}%
              </span>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isRunning || (mode === 'delete' && !confirmedDelete)}
            onClick={() => void handleConfirm()}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer ${
              mode === 'delete'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-[#1A1A1A] hover:bg-emerald-800 dark:bg-emerald-500 dark:text-emerald-950'
            }`}
          >
            {isRunning && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>
              {mode === 'delete'
                ? `Eliminar ${target.items.length} módulo(s)`
                : 'Desvincular familia'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
