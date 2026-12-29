import {
  AlertTriangle,
  ArrowUpNarrowWide,
  CheckCircle2,
  FolderInput,
  Layers,
  Loader2,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  CostoModuloRecord,
  DEFAULT_CATEGORIA_MODULO,
  HierarchyNode,
} from '../types/proforma';
import {
  DEFAULT_LINEA_MODULACION,
  sanitizeLineaName,
} from '../utils/aranworldParser';
import {
  compareModulesByWidthAsc,
  CostoFamiliaOption,
  extractAnchoMm,
  ParsedDriveFolderResult,
  saveModuloToSheet,
} from '../utils/costoModulacionCloudSync';
import {
  getNivel1Options,
  getNivel2Options,
  getNivel3Options,
  inferCategoriaFromNivel1,
} from '../utils/modulacionHierarchy';
import { getInMemoryAuthSession, logSecurityBitacora } from '../utils/securityApi';
import {
  CostoFamiliaPickerSection,
  DriveFolderImageOption,
  FamiliaPickerValue,
  resolveFamiliaFromPicker,
} from './CostoFamiliaPickerSection';

interface CostoDriveBatchImportModalProps {
  isOpen: boolean;
  folderResult: ParsedDriveFolderResult | null;
  availableLineas: string[];
  existingFamilias: CostoFamiliaOption[];
  hierarchyNodes: HierarchyNode[];
  onClose: () => void;
  onSaved: (summary: {
    saved: number;
    failed: number;
    linea: string;
  }) => Promise<void>;
}

interface BatchRowState {
  key: string;
  modulo: CostoModuloRecord;
  sourceFileName?: string;
  folderPath?: string;
  included: boolean;
  codigo: string;
  descripcion: string;
  status: 'pending' | 'saving' | 'saved' | 'error';
  error?: string;
}

function formatEur(val: number): string {
  return val.toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatNum(val: number, decimals = 2): string {
  return val.toLocaleString('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function sortRowsByWidthAsc(rows: BatchRowState[]): BatchRowState[] {
  return rows.slice().sort((a, b) =>
    compareModulesByWidthAsc(
      { ...a.modulo, codigo: a.codigo, descripcion: a.descripcion },
      { ...b.modulo, codigo: b.codigo, descripcion: b.descripcion }
    )
  );
}

export function CostoDriveBatchImportModal({
  isOpen,
  folderResult,
  availableLineas,
  existingFamilias,
  hierarchyNodes,
  onClose,
  onSaved,
}: CostoDriveBatchImportModalProps) {
  const [rows, setRows] = useState<BatchRowState[]>([]);
  const [selectedLinea, setSelectedLinea] = useState<string>(
    DEFAULT_LINEA_MODULACION
  );
  const [useCustomLinea, setUseCustomLinea] = useState(false);
  const [customLinea, setCustomLinea] = useState('');

  const [nivel1, setNivel1] = useState<string>(DEFAULT_CATEGORIA_MODULO);
  const [nivel2, setNivel2] = useState<string>('');
  const [nivel3, setNivel3] = useState<string>('');

  const [familiaPicker, setFamiliaPicker] = useState<FamiliaPickerValue>({
    mode: 'new',
    selectedFamiliaId: '',
    newNombre: '',
    newImagenUrl: '',
  });

  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
    codigo: string;
  } | null>(null);
  const [hasAttemptedSave, setHasAttemptedSave] = useState(false);

  const nivel1Options = useMemo(
    () => getNivel1Options(hierarchyNodes),
    [hierarchyNodes]
  );
  const nivel2Options = useMemo(
    () => getNivel2Options(hierarchyNodes, nivel1),
    [hierarchyNodes, nivel1]
  );
  const nivel3Options = useMemo(
    () => getNivel3Options(hierarchyNodes, nivel1, nivel2),
    [hierarchyNodes, nivel1, nivel2]
  );

  const driveFolderImages = useMemo<DriveFolderImageOption[]>(() => {
    if (!folderResult) return [];
    const seen = new Set<string>();
    const list: DriveFolderImageOption[] = [];
    folderResult.folderImages.forEach((img) => {
      const clean = img.url.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({ id: img.id, name: img.name, url: clean });
    });
    folderResult.items.forEach((item, idx) => {
      const clean = item.modulo.imagenUrl?.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({
        id: `mod-${idx}`,
        name: item.sourceFileName || item.modulo.codigo,
        url: clean,
      });
    });
    return list;
  }, [folderResult]);

  useEffect(() => {
    if (!isOpen || !folderResult) return;

    const seededRows: BatchRowState[] = folderResult.items.map((item, idx) => ({
      key: `${item.modulo.idModulo}-${idx}`,
      modulo: item.modulo,
      sourceFileName: item.sourceFileName,
      folderPath: item.folderPath,
      included: true,
      codigo: item.modulo.codigo,
      descripcion: item.modulo.descripcion,
      status: 'pending',
    }));
    setRows(sortRowsByWidthAsc(seededRows));

    const detectedRaw =
      folderResult.items[0]?.modulo.linea?.trim() ||
      availableLineas[0] ||
      DEFAULT_LINEA_MODULACION;
    const sanitizedDetected = sanitizeLineaName(detectedRaw);
    const matchingExisting = availableLineas.find(
      (l) => l.toUpperCase() === sanitizedDetected.toUpperCase()
    );
    if (matchingExisting) {
      setSelectedLinea(matchingExisting);
      setUseCustomLinea(false);
      setCustomLinea('');
    } else if (sanitizedDetected) {
      setSelectedLinea(availableLineas[0] || DEFAULT_LINEA_MODULACION);
      setUseCustomLinea(true);
      setCustomLinea(sanitizedDetected);
    } else {
      setSelectedLinea(availableLineas[0] || DEFAULT_LINEA_MODULACION);
      setUseCustomLinea(false);
      setCustomLinea('');
    }

    const defaultN1 =
      getNivel1Options(hierarchyNodes)[0]?.label || DEFAULT_CATEGORIA_MODULO;
    setNivel1(defaultN1);
    setNivel2('');
    setNivel3('');

    const defaultImg =
      folderResult.folderImages[0]?.url ||
      folderResult.items.find((it) => it.modulo.imagenUrl)?.modulo.imagenUrl ||
      '';
    setFamiliaPicker({
      mode: 'new',
      selectedFamiliaId: existingFamilias[0]?.familiaId || '',
      newNombre: folderResult.folderName || '',
      newImagenUrl: defaultImg,
    });

    setFormError(null);
    setIsSaving(false);
    setProgress(null);
    setHasAttemptedSave(false);
  }, [isOpen, folderResult, availableLineas, existingFamilias, hierarchyNodes]);

  useEffect(() => {
    if (!isOpen || isSaving) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen || !folderResult) return null;

  const resolvedLineaPreview = sanitizeLineaName(
    useCustomLinea ? customLinea : selectedLinea
  );
  const includedRows = rows.filter((r) => r.included);
  const savedRows = rows.filter((r) => r.status === 'saved');
  const failedIncludedRows = rows.filter((r) => r.included && r.status === 'error');
  const pendingIncludedRows = rows.filter(
    (r) => r.included && r.status !== 'saved'
  );
  const allIncluded = rows.length > 0 && includedRows.length === rows.length;

  const toggleAllRows = () => {
    if (isSaving) return;
    const nextVal = !allIncluded;
    setRows((prev) =>
      prev.map((r) => (r.status === 'saved' ? r : { ...r, included: nextVal }))
    );
  };

  const handleSortAsc = () => {
    if (isSaving) return;
    setRows((prev) => sortRowsByWidthAsc(prev));
  };

  const updateRow = (
    key: string,
    patch: Partial<Pick<BatchRowState, 'included' | 'codigo' | 'descripcion'>>
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch } : r))
    );
  };

  const handleSaveBatch = async () => {
    if (isSaving) return;
    setFormError(null);

    const rawLinea = useCustomLinea ? customLinea.trim() : selectedLinea.trim();
    if (!rawLinea) {
      setFormError('Indica la línea de destino antes de guardar el lote.');
      return;
    }
    const resolvedLinea = sanitizeLineaName(rawLinea);
    if (!resolvedLinea) {
      setFormError('El nombre de la línea no es válido.');
      return;
    }

    const familiaRes = resolveFamiliaFromPicker(
      familiaPicker,
      existingFamilias
    );
    if (familiaRes.ok === false) {
      setFormError(familiaRes.error);
      return;
    }

    const targets = rows.filter((r) => r.included && r.status !== 'saved');
    if (targets.length === 0) {
      if (savedRows.length > 0) {
        await onSaved({
          saved: savedRows.length,
          failed: 0,
          linea: resolvedLinea,
        });
        return;
      }
      setFormError('Selecciona al menos un módulo para guardar.');
      return;
    }

    const invalidCode = targets.find((r) => !r.codigo.trim());
    if (invalidCode) {
      setFormError(
        `El archivo "${invalidCode.sourceFileName || invalidCode.modulo.codigo}" no tiene código. Complétalo antes de guardar.`
      );
      return;
    }

    setIsSaving(true);
    setHasAttemptedSave(true);
    const actor = getInMemoryAuthSession();
    const selectedN1Node = hierarchyNodes.find(
      (n) =>
        n.level === 1 &&
        n.label.trim().toLowerCase() === nivel1.trim().toLowerCase()
    );
    const categoriaModulo =
      selectedN1Node?.categoriaBase ?? inferCategoriaFromNivel1(nivel1);
    const cleanNivel2 = nivel2.trim() || undefined;
    const cleanNivel3 = cleanNivel2 ? nivel3.trim() || undefined : undefined;

    let newlySaved = 0;
    let failedCount = 0;

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const cleanCodigo = target.codigo.trim().toUpperCase();
      const cleanDesc = target.descripcion.trim() || target.modulo.descripcion;

      setProgress({
        current: i + 1,
        total: targets.length,
        codigo: cleanCodigo,
      });
      setRows((prev) =>
        prev.map((r) =>
          r.key === target.key
            ? { ...r, status: 'saving', error: undefined }
            : r
        )
      );

      const moduloToSave: CostoModuloRecord = {
        ...target.modulo,
        codigo: cleanCodigo,
        descripcion: cleanDesc,
        linea: resolvedLinea,
        categoriaModulo,
        nivel1: nivel1.trim(),
        nivel2: cleanNivel2,
        nivel3: cleanNivel3,
        familiaId: familiaRes.familiaId,
        familiaNombre: familiaRes.familiaNombre,
        familiaImagenUrl:
          familiaRes.familiaImagenUrl ||
          (familiaRes.familiaId ? target.modulo.familiaImagenUrl : undefined),
      };

      try {
        const res = await saveModuloToSheet(moduloToSave, actor?.email);
        if (res.ok) {
          newlySaved += 1;
          setRows((prev) =>
            prev.map((r) =>
              r.key === target.key
                ? {
                    ...r,
                    codigo: cleanCodigo,
                    descripcion: cleanDesc,
                    status: 'saved',
                    error: undefined,
                  }
                : r
            )
          );
        } else {
          failedCount += 1;
          setRows((prev) =>
            prev.map((r) =>
              r.key === target.key
                ? {
                    ...r,
                    status: 'error',
                    error: res.message || 'No se pudo guardar en la hoja.',
                  }
                : r
            )
          );
        }
      } catch (err) {
        failedCount += 1;
        setRows((prev) =>
          prev.map((r) =>
            r.key === target.key
              ? {
                  ...r,
                  status: 'error',
                  error:
                    err instanceof Error
                      ? err.message
                      : 'Error de red al guardar.',
                }
              : r
          )
        );
      }
    }

    const totalSavedNow = savedRows.length + newlySaved;
    setIsSaving(false);
    setProgress(null);

    if (newlySaved > 0) {
      void logSecurityBitacora({
        action: 'crear',
        targetType: 'costo_modulacion',
        targetId: folderResult.folderId,
        targetLabel: `${resolvedLinea} / ${familiaRes.familiaNombre || folderResult.folderName}`,
        detail: `Lote de Drive: ${newlySaved} guardado(s), ${failedCount} con error.`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      }).catch(() => undefined);
    }

    if (failedCount === 0) {
      await onSaved({
        saved: totalSavedNow,
        failed: 0,
        linea: resolvedLinea,
      });
    } else {
      setFormError(
        `Se guardaron ${newlySaved} módulo(s), pero ${failedCount} fallaron. Puedes corregirlos y pulsar "Reintentar fallidos".`
      );
    }
  };

  const handleCloseAfterPartial = async () => {
    if (isSaving) return;
    if (savedRows.length > 0) {
      await onSaved({
        saved: savedRows.length,
        failed: failedIncludedRows.length,
        linea: resolvedLineaPreview || DEFAULT_LINEA_MODULACION,
      });
      return;
    }
    onClose();
  };

  const primaryButtonLabel = isSaving
    ? progress
      ? `Guardando ${progress.current}/${progress.total}...`
      : 'Guardando lote...'
    : failedIncludedRows.length > 0 && pendingIncludedRows.length === failedIncludedRows.length
      ? `Reintentar fallidos (${failedIncludedRows.length})`
      : `Guardar lote en ${resolvedLineaPreview || 'línea'}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-batch-modal-title"
      className="fixed inset-0 z-[135] flex items-center justify-center bg-zinc-900/55 p-2.5 backdrop-blur-[1px] sm:p-5 dark:bg-black/75"
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-[#DCDAD3] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E4DF] bg-[#FAF9F6] px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900/80">
          <div className="min-w-0">
            <h2
              id="drive-batch-modal-title"
              className="flex flex-wrap items-center gap-2 font-display text-base font-bold text-zinc-900 dark:text-zinc-100"
            >
              <FolderInput className="h-4.5 w-4.5 text-cyan-700 dark:text-cyan-300" />
              <span>Importación en lote / Crear familia</span>
              <span className="rounded-md border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-cyan-900 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200">
                {folderResult.folderName}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Define la línea, jerarquía y familia una sola vez para todos los módulos detectados ({rows.length}). Cada archivo conserva su costo, peso, volumen, bultos y componentes.
            </p>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleCloseAfterPartial()}
            aria-label="Cerrar importación en lote"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-800 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {formError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-800/80 dark:bg-red-950/40 dark:text-red-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {folderResult.warnings.length > 0 && (
            <div className="rounded-xl border border-amber-300/90 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200">
              <p className="flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Advertencias al escanear la carpeta ({folderResult.warnings.length})
                </span>
              </p>
              <ul className="mt-1 max-h-20 space-y-0.5 overflow-y-auto pl-5 text-[11px] list-disc">
                {folderResult.warnings.map((w, idx) => (
                  <li key={`${idx}-${w.slice(0, 12)}`}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Top shared config panel */}
          <div className="space-y-3 rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-4 dark:border-zinc-800 dark:bg-zinc-800/40">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-cyan-700 dark:text-cyan-300" />
              <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                Configuración compartida para todo el lote
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              {/* Línea */}
              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label
                    htmlFor="batch-linea-select"
                    className="text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                  >
                    Línea *
                  </label>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setUseCustomLinea((v) => !v)}
                    className="text-[10.5px] font-semibold text-cyan-700 hover:underline disabled:opacity-40 dark:text-cyan-300 cursor-pointer"
                  >
                    {useCustomLinea ? 'Elegir existente' : '+ Nueva línea'}
                  </button>
                </div>
                {useCustomLinea ? (
                  <input
                    id="batch-linea-select"
                    type="text"
                    disabled={isSaving}
                    value={customLinea}
                    onChange={(e) => setCustomLinea(e.target.value)}
                    placeholder="Ej. ERIKA_LPL"
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-mono font-medium text-zinc-900 focus:border-cyan-700 focus:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                ) : (
                  <select
                    id="batch-linea-select"
                    disabled={isSaving}
                    value={selectedLinea}
                    onChange={(e) => setSelectedLinea(e.target.value)}
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-mono font-medium text-zinc-900 focus:border-cyan-700 focus:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  >
                    {availableLineas.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Grupo principal (Nivel 1) */}
              <div>
                <label
                  htmlFor="batch-nivel1"
                  className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                >
                  Grupo principal
                </label>
                <select
                  id="batch-nivel1"
                  disabled={isSaving}
                  value={nivel1}
                  onChange={(e) => {
                    setNivel1(e.target.value);
                    setNivel2('');
                    setNivel3('');
                  }}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-900 focus:border-cyan-700 focus:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {nivel1Options.map((n) => (
                    <option key={n.id} value={n.label}>
                      {n.label}
                    </option>
                  ))}
                  {nivel1 && !nivel1Options.some((n) => n.label === nivel1) && (
                    <option value={nivel1}>{nivel1}</option>
                  )}
                </select>
              </div>

              {/* Subgrupo (Nivel 2) */}
              <div>
                <label
                  htmlFor="batch-nivel2"
                  className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                >
                  Subgrupo
                </label>
                <select
                  id="batch-nivel2"
                  disabled={isSaving}
                  value={nivel2}
                  onChange={(e) => {
                    setNivel2(e.target.value);
                    setNivel3('');
                  }}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-900 focus:border-cyan-700 focus:outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="">— Ninguno —</option>
                  {nivel2Options.map((n) => (
                    <option key={n.id} value={n.label}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Subnivel (Nivel 3) */}
              <div>
                <label
                  htmlFor="batch-nivel3"
                  className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                >
                  Subnivel
                </label>
                <select
                  id="batch-nivel3"
                  disabled={isSaving || !nivel2}
                  value={nivel3}
                  onChange={(e) => setNivel3(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-900 focus:border-cyan-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:disabled:bg-zinc-800/70"
                >
                  <option value="">— Ninguno —</option>
                  {nivel3Options.map((n) => (
                    <option key={n.id} value={n.label}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <CostoFamiliaPickerSection
              value={familiaPicker}
              onChange={(next) => {
                if (isSaving) return;
                setFamiliaPicker(next);
              }}
              existingFamilias={existingFamilias}
              currentModuleImageUrl={driveFolderImages[0]?.url}
              driveFolderImages={driveFolderImages}
              highlight
            />
          </div>

          {/* Live progress bar */}
          {isSaving && progress && (
            <div className="space-y-1.5 rounded-xl border border-cyan-200 bg-cyan-50/70 px-4 py-3 dark:border-cyan-800/70 dark:bg-cyan-950/30">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-cyan-950 dark:text-cyan-100">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-700 dark:text-cyan-300" />
                  <span>
                    Guardando {progress.current} de {progress.total}:{' '}
                    <strong className="font-mono">{progress.codigo}</strong>
                  </span>
                </span>
                <span className="tabular-nums">
                  {Math.round((progress.current / progress.total) * 100)}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-cyan-200/70 dark:bg-cyan-900/60">
                <div
                  className="h-full rounded-full bg-cyan-700 transition-all duration-200 dark:bg-cyan-400"
                  style={{
                    width: `${Math.round((progress.current / progress.total) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Bottom preview table */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-zinc-900 dark:text-zinc-100">
                  Módulos detectados
                </span>
                <span className="rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 tabular-nums dark:bg-zinc-800 dark:text-zinc-300">
                  {includedRows.length} de {rows.length} incluidos
                </span>
                {savedRows.length > 0 && (
                  <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 tabular-nums dark:bg-emerald-950/60 dark:text-emerald-300">
                    {savedRows.length} guardado(s)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleSortAsc}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  <ArrowUpNarrowWide className="h-3.5 w-3.5" />
                  <span>Ordenar por ancho ↑</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={toggleAllRows}
                  className="rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  {allIncluded ? 'Quitar selección' : 'Seleccionar todo'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#E5E4DF] dark:border-zinc-700">
              <table className="min-w-full divide-y divide-[#ECEAE3] text-xs dark:divide-zinc-800">
                <thead className="bg-[#FAF9F6] text-[10.5px] font-bold uppercase tracking-wide text-zinc-600 dark:bg-zinc-800/80 dark:text-zinc-400">
                  <tr>
                    <th className="w-10 px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={allIncluded}
                        disabled={isSaving}
                        onChange={toggleAllRows}
                        aria-label="Incluir todos los módulos"
                        className="h-4 w-4 rounded border-zinc-300 text-cyan-700 focus:ring-cyan-600 cursor-pointer"
                      />
                    </th>
                    <th className="min-w-[165px] px-2.5 py-2.5 text-left">
                      Código / Archivo
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-center">
                      Ancho
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-left">
                      Dimensiones
                    </th>
                    <th className="min-w-[230px] px-2.5 py-2.5 text-left">
                      Descripción
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-right">
                      Neto EUR
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-right">
                      Peso (kg)
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-right">
                      Vol. (m³)
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-center">
                      Bultos
                    </th>
                    <th className="whitespace-nowrap px-2.5 py-2.5 text-center">
                      Piezas
                    </th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-center">
                      Estado
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAE3] bg-white dark:divide-zinc-800 dark:bg-zinc-900">
                  {rows.map((row) => {
                    const widthLabel = extractAnchoMm(
                      row.modulo.dimensiones,
                      row.codigo,
                      row.descripcion
                    );
                    const isRowLocked = isSaving || row.status === 'saved';
                    return (
                      <tr
                        key={row.key}
                        className={`transition-colors ${
                          row.status === 'saved'
                            ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                            : row.status === 'error'
                              ? 'bg-red-50/45 dark:bg-red-950/20'
                              : !row.included
                                ? 'bg-zinc-50/70 opacity-55 dark:bg-zinc-900/40'
                                : 'hover:bg-zinc-50/60 dark:hover:bg-zinc-800/35'
                        }`}
                      >
                        <td className="px-3 py-2 text-center align-middle">
                          <input
                            type="checkbox"
                            checked={row.included}
                            disabled={isRowLocked}
                            onChange={(e) =>
                              updateRow(row.key, { included: e.target.checked })
                            }
                            aria-label={`Incluir ${row.codigo}`}
                            className="h-4 w-4 rounded border-zinc-300 text-cyan-700 focus:ring-cyan-600 cursor-pointer disabled:opacity-50"
                          />
                        </td>
                        <td className="px-2.5 py-2 align-middle">
                          <input
                            type="text"
                            value={row.codigo}
                            disabled={isRowLocked || !row.included}
                            onChange={(e) =>
                              updateRow(row.key, { codigo: e.target.value })
                            }
                            aria-label={`Código para ${row.sourceFileName || row.modulo.codigo}`}
                            className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 font-mono text-xs font-bold text-zinc-900 focus:border-cyan-700 focus:outline-none disabled:bg-zinc-100 disabled:text-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:disabled:bg-zinc-800"
                          />
                          {(row.sourceFileName || row.folderPath) && (
                            <p
                              className="mt-0.5 max-w-[200px] truncate text-[10px] text-zinc-500 dark:text-zinc-400"
                              title={[row.folderPath, row.sourceFileName]
                                .filter(Boolean)
                                .join(' / ')}
                            >
                              {row.folderPath ? `${row.folderPath} · ` : ''}
                              {row.sourceFileName}
                            </p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-center align-middle">
                          {widthLabel ? (
                            <span className="inline-block rounded-md border border-cyan-200 bg-cyan-50 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-cyan-900 tabular-nums dark:border-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200">
                              {widthLabel}
                            </span>
                          ) : (
                            <span className="text-zinc-400">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 font-mono text-[11px] text-zinc-700 tabular-nums align-middle dark:text-zinc-300">
                          {row.modulo.dimensiones || '—'}
                        </td>
                        <td className="px-2.5 py-2 align-middle">
                          <input
                            type="text"
                            value={row.descripcion}
                            disabled={isRowLocked || !row.included}
                            onChange={(e) =>
                              updateRow(row.key, {
                                descripcion: e.target.value,
                              })
                            }
                            aria-label={`Descripción para ${row.codigo}`}
                            className="w-full rounded-md border border-[#DCDAD3] bg-white px-2 py-1 text-xs text-zinc-800 focus:border-cyan-700 focus:outline-none disabled:bg-zinc-100 disabled:text-zinc-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:disabled:bg-zinc-800"
                          />
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right font-semibold text-zinc-900 tabular-nums align-middle dark:text-zinc-100">
                          {formatEur(row.modulo.importeNeto)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right text-zinc-700 tabular-nums align-middle dark:text-zinc-300">
                          {formatNum(row.modulo.pesoTotalKg, 2)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-right text-zinc-700 tabular-nums align-middle dark:text-zinc-300">
                          {formatNum(row.modulo.volumenTotalM3, 3)}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-center text-zinc-700 tabular-nums align-middle dark:text-zinc-300">
                          {row.modulo.bultosTotal}
                        </td>
                        <td className="whitespace-nowrap px-2.5 py-2 text-center text-zinc-700 tabular-nums align-middle dark:text-zinc-300">
                          {row.modulo.componentes?.length ?? 0}
                        </td>
                        <td className="px-3 py-2 text-center align-middle">
                          {row.status === 'saved' ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Guardado</span>
                            </span>
                          ) : row.status === 'saving' ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-cyan-100 px-2 py-0.5 text-[10.5px] font-semibold text-cyan-900 dark:bg-cyan-950/70 dark:text-cyan-200">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              <span>Guardando</span>
                            </span>
                          ) : row.status === 'error' ? (
                            <div className="flex flex-col items-center gap-0.5">
                              <span
                                title={row.error}
                                className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 text-[10.5px] font-semibold text-red-800 dark:bg-red-950/70 dark:text-red-300"
                              >
                                <XCircle className="h-3 w-3" />
                                <span>Error</span>
                              </span>
                              {row.error && (
                                <span className="max-w-[140px] truncate text-[9.5px] text-red-700 dark:text-red-300">
                                  {row.error}
                                </span>
                              )}
                            </div>
                          ) : !row.included ? (
                            <span className="text-[10.5px] text-zinc-400">
                              Excluido
                            </span>
                          ) : (
                            <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                              Pendiente
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E4DF] bg-[#FAF9F6] px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900/80">
          <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
            {hasAttemptedSave && savedRows.length > 0 ? (
              <span>
                {savedRows.length} módulo(s) ya guardados en{' '}
                <strong className="font-mono text-zinc-800 dark:text-zinc-200">
                  {resolvedLineaPreview}
                </strong>
                .
              </span>
            ) : (
              <span>
                Ordenado automáticamente de menor a mayor ancho (A).
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleCloseAfterPartial()}
              className="rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              {savedRows.length > 0 ? 'Cerrar y actualizar' : 'Cancelar'}
            </button>
            <button
              type="button"
              disabled={isSaving || (includedRows.length === 0 && savedRows.length === 0)}
              onClick={() => void handleSaveBatch()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50 dark:bg-cyan-500 dark:text-zinc-950 cursor-pointer"
            >
              {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{primaryButtonLabel}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
