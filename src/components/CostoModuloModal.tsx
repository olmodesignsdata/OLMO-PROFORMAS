import {
  AlertTriangle,
  Calculator,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CategoriaModulo,
  CostoModuloRecord,
  HierarchyNode,
  ModuloComponente,
  ModuloIconId,
} from '../types/proforma';
import {
  DEFAULT_HIERARCHY_NODES,
  getNivel1Options,
  getNivel2Options,
  getNivel3Options,
  inferCategoriaFromNivel1,
  resolveModuleHierarchyPath,
} from '../utils/modulacionHierarchy';
import {
  DEFAULT_FACTOR_MODULACION,
  DEFAULT_LINEA_MODULACION,
  getDefaultVigencia,
  repairAranworldText,
  sanitizeLineaName,
  sumComponentesTotals,
} from '../utils/aranworldParser';
import {
  CostoFamiliaOption,
  findModuloImageInDrive,
  normalizeCategoriaModulo,
  normalizeDriveImageUrl,
} from '../utils/costoModulacionCloudSync';
import { compressImageDataUrl, processProductImageFile } from '../utils/logoUtils';
import { isSafeHttpUrl } from '../utils/securityApi';
import {
  CostoFamiliaPickerSection,
  DriveFolderImageOption,
  FamiliaPickerValue,
  resolveFamiliaFromPicker,
} from './CostoFamiliaPickerSection';
import { MODULO_ICON_OPTIONS, ModuloIconSvg } from './ModuloIcon';
import { ResilientImage } from './ResilientImage';

interface CostoModuloModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit' | 'import';
  initialModulo: CostoModuloRecord;
  availableLineas: string[];
  existingFamilias: CostoFamiliaOption[];
  hierarchyNodes?: HierarchyNode[];
  driveFolderImages?: DriveFolderImageOption[];
  importMeta?: {
    sourceFileName: string;
    detectedEncoding?: string;
    codClienteListino?: string;
    fechaDocumento?: string;
    operatoreEmail?: string;
    imagenExtraidaPdf?: boolean;
    dettaglioPageNum?: number | null;
    totalPages?: number;
    reparaciones: string[];
    ivaIgnorado: boolean;
    lineasIgnoradas: number;
    warnings: string[];
    batchIndex?: number;
    batchTotal?: number;
  } | null;
  isSaving: boolean;
  saveError: string | null;
  onClose: () => void;
  onSave: (modulo: CostoModuloRecord) => Promise<void>;
}

function roundTo(val: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(((Number(val) || 0) + Number.EPSILON) * f) / f;
}

export function CostoModuloModal({
  isOpen,
  mode,
  initialModulo,
  availableLineas,
  existingFamilias,
  hierarchyNodes = DEFAULT_HIERARCHY_NODES,
  driveFolderImages = [],
  importMeta,
  isSaving,
  saveError,
  onClose,
  onSave,
}: CostoModuloModalProps) {
  const [codigo, setCodigo] = useState(initialModulo.codigo);
  const [dimensiones, setDimensiones] = useState(initialModulo.dimensiones ?? '');
  const [descripcion, setDescripcion] = useState(initialModulo.descripcion);
  const [lineaSelect, setLineaSelect] = useState(
    initialModulo.linea || DEFAULT_LINEA_MODULACION
  );
  const initialPath = useMemo(
    () => resolveModuleHierarchyPath(initialModulo, hierarchyNodes),
    [initialModulo, hierarchyNodes]
  );
  const [categoriaModulo, setCategoriaModulo] = useState<CategoriaModulo>(
    initialPath.categoriaBase
  );
  const [nivel1, setNivel1] = useState<string>(initialPath.nivel1);
  const [nivel2, setNivel2] = useState<string>(initialPath.nivel2 ?? '');
  const [nivel3, setNivel3] = useState<string>(initialPath.nivel3 ?? '');
  const [isCustomLinea, setIsCustomLinea] = useState(false);
  const [customLineaInput, setCustomLineaInput] = useState('');
  const [importeNeto, setImporteNeto] = useState(
    String(initialModulo.importeNeto ?? 0)
  );
  const [pesoTotalKg, setPesoTotalKg] = useState(
    String(initialModulo.pesoTotalKg ?? 0)
  );
  const [volumenTotalM3, setVolumenTotalM3] = useState(
    String(initialModulo.volumenTotalM3 ?? 0)
  );
  const [bultosTotal, setBultosTotal] = useState(
    String(initialModulo.bultosTotal ?? 0)
  );
  const [imagenUrl, setImagenUrl] = useState(initialModulo.imagenUrl ?? '');
  const [usarImagenPropia, setUsarImagenPropia] = useState(
    Boolean(initialModulo.usarImagenPropia)
  );
  const [iconoModulo, setIconoModulo] = useState<ModuloIconId | ''>(
    initialModulo.iconoModulo ?? ''
  );
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [imageFeedback, setImageFeedback] = useState<string | null>(null);
  const [isProcessingImg, setIsProcessingImg] = useState(false);
  const [isSearchingDriveImg, setIsSearchingDriveImg] = useState(false);
  const [driveImageFoundName, setDriveImageFoundName] = useState<string | null>(null);
  const [componentes, setComponentes] = useState<ModuloComponente[]>(
    initialModulo.componentes ?? []
  );
  const [familiaPicker, setFamiliaPicker] = useState<FamiliaPickerValue>(() => ({
    mode: initialModulo.familiaId ? 'existing' : 'none',
    selectedFamiliaId: initialModulo.familiaId ?? '',
    newNombre: '',
    newImagenUrl: initialModulo.familiaImagenUrl ?? initialModulo.imagenUrl ?? '',
  }));
  const [localError, setLocalError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const manualImageOverrideRef = useRef(false);
  const skipInitialDriveLookupRef = useRef(false);
  const driveLookupSeqRef = useRef(0);

  const mergedLineas = useMemo(() => {
    const set = new Set<string>([DEFAULT_LINEA_MODULACION, ...availableLineas]);
    if (initialModulo.linea) set.add(sanitizeLineaName(initialModulo.linea));
    return Array.from(set);
  }, [availableLineas, initialModulo.linea]);

  useEffect(() => {
    if (!isOpen) return;
    const preloadedImg = normalizeDriveImageUrl(initialModulo.imagenUrl) ?? '';
    manualImageOverrideRef.current = false;
    skipInitialDriveLookupRef.current = Boolean(preloadedImg);
    setCodigo(initialModulo.codigo);
    setDimensiones(initialModulo.dimensiones ?? '');
    setDescripcion(initialModulo.descripcion);
    const initLinea = sanitizeLineaName(
      initialModulo.linea || DEFAULT_LINEA_MODULACION
    );
    setLineaSelect(initLinea);
    const resolvedPath = resolveModuleHierarchyPath(initialModulo, hierarchyNodes);
    setNivel1(resolvedPath.nivel1);
    setNivel2(resolvedPath.nivel2 ?? '');
    setNivel3(resolvedPath.nivel3 ?? '');
    setCategoriaModulo(resolvedPath.categoriaBase);
    setIsCustomLinea(false);
    setCustomLineaInput('');
    setImporteNeto(String(initialModulo.importeNeto ?? 0));
    setPesoTotalKg(String(initialModulo.pesoTotalKg ?? 0));
    setVolumenTotalM3(String(initialModulo.volumenTotalM3 ?? 0));
    setBultosTotal(String(initialModulo.bultosTotal ?? 0));
    setImagenUrl(preloadedImg);
    setUsarImagenPropia(Boolean(initialModulo.usarImagenPropia));
    setIconoModulo(initialModulo.iconoModulo ?? '');
    setImageUrlInput('');
    setImageFeedback(
      preloadedImg && /drive\.google\.com\/thumbnail/i.test(preloadedImg)
        ? 'Imagen de Google Drive detectada automáticamente.'
        : null
    );
    setDriveImageFoundName(null);
    setIsSearchingDriveImg(false);
    setComponentes(
      (initialModulo.componentes ?? []).map((c) => ({ ...c }))
    );
    setFamiliaPicker(
      initialModulo.familiaId
        ? {
            mode: 'existing',
            selectedFamiliaId: initialModulo.familiaId,
            newNombre: '',
            newImagenUrl: initialModulo.familiaImagenUrl ?? preloadedImg,
          }
        : {
            mode: 'none',
            selectedFamiliaId: '',
            newNombre: '',
            newImagenUrl: preloadedImg,
          }
    );
    setLocalError(null);
  }, [isOpen, initialModulo, hierarchyNodes]);

  // Automatically look up <CODIGO>.jpg / .png in Drive whenever modal loads without an image or CODIGO changes
  useEffect(() => {
    if (!isOpen) return;
    if (skipInitialDriveLookupRef.current) {
      skipInitialDriveLookupRef.current = false;
      return;
    }
    const cleanCode = codigo.trim().toUpperCase();
    if (cleanCode.length < 2) {
      setIsSearchingDriveImg(false);
      return;
    }
    if (manualImageOverrideRef.current) return;

    const seq = ++driveLookupSeqRef.current;
    const timer = window.setTimeout(() => {
      setIsSearchingDriveImg(true);
      void findModuloImageInDrive(cleanCode).then((res) => {
        if (seq !== driveLookupSeqRef.current) return;
        setIsSearchingDriveImg(false);
        if (manualImageOverrideRef.current) return;
        if (res.found && res.url) {
          setImagenUrl(res.url);
          setDriveImageFoundName(res.fileName || `${cleanCode}`);
          setImageFeedback(
            res.fileName
              ? `Imagen encontrada en Drive: ${res.fileName}`
              : `Imagen vinculada desde Drive para ${cleanCode}.`
          );
        } else {
          setDriveImageFoundName(null);
        }
      });
    }, 320);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, codigo]);

  const handleImageFile = async (file: File) => {
    setIsProcessingImg(true);
    setImageFeedback(null);
    try {
      const processed = await processProductImageFile(file);
      // Keep cell payload compact for Google Sheets (safe under 50k chars)
      let compactUrl = processed.dataUrl;
      if (compactUrl.startsWith('data:image/') && compactUrl.length > 32_000) {
        compactUrl = await compressImageDataUrl(compactUrl, 480, 0.58);
      }
      if (compactUrl.startsWith('data:image/') && compactUrl.length > 36_000) {
        compactUrl = await compressImageDataUrl(compactUrl, 340, 0.48);
      }
      manualImageOverrideRef.current = true;
      setDriveImageFoundName(null);
      setImagenUrl(compactUrl);
      setImageFeedback(
        compactUrl.length > 42_000
          ? 'Imagen cargada (pesada; si el Sheet la recorta, considera usar una URL externa o Google Drive).'
          : 'Imagen adjuntada correctamente.'
      );
    } catch (err) {
      setImageFeedback(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen.'
      );
    } finally {
      setIsProcessingImg(false);
    }
  };

  // Support direct Ctrl+V image paste while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleImageFile(
              new File([blob], `pegado-${Date.now()}.png`, { type: blob.type })
            );
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen]);

  if (!isOpen) return null;

  const numNeto = Number(importeNeto) || 0;
  const resolvedLinea = sanitizeLineaName(
    isCustomLinea ? customLineaInput : lineaSelect
  );

  const handleApplyImageUrl = () => {
    const clean = imageUrlInput.trim();
    if (!clean) return;
    if (!isSafeHttpUrl(clean)) {
      setImageFeedback('Ingresa un enlace válido que comience con https:// o http://.');
      return;
    }
    manualImageOverrideRef.current = true;
    setDriveImageFoundName(null);
    const normalizedUrl = normalizeDriveImageUrl(clean) ?? clean;
    setImagenUrl(normalizedUrl);
    setImageUrlInput('');
    setImageFeedback(
      normalizedUrl !== clean
        ? 'Enlace de Google Drive convertido y aplicado.'
        : 'URL de imagen aplicada.'
    );
  };

  const handleManualDriveLookup = () => {
    const cleanCode = codigo.trim().toUpperCase();
    if (cleanCode.length < 2) {
      setImageFeedback('Escribe el código del módulo para buscar en Drive.');
      return;
    }
    manualImageOverrideRef.current = false;
    const seq = ++driveLookupSeqRef.current;
    setIsSearchingDriveImg(true);
    setImageFeedback(null);
    void findModuloImageInDrive(cleanCode).then((res) => {
      if (seq !== driveLookupSeqRef.current) return;
      setIsSearchingDriveImg(false);
      if (res.found && res.url) {
        setImagenUrl(res.url);
        setDriveImageFoundName(res.fileName || cleanCode);
        setImageFeedback(
          res.fileName
            ? `Imagen encontrada en Drive: ${res.fileName}`
            : `Imagen vinculada desde Drive para ${cleanCode}.`
        );
      } else {
        setDriveImageFoundName(null);
        setImageFeedback(`No se encontró imagen ${cleanCode}.jpg/.png en Drive.`);
      }
    });
  };

  const handleRecalcFromComponents = () => {
    const sums = sumComponentesTotals(componentes);
    setPesoTotalKg(String(sums.pesoTotalKg));
    setVolumenTotalM3(String(sums.volumenTotalM3));
    setBultosTotal(String(sums.bultosTotal));
    if (sums.importeNetoComponentes > 0 && numNeto <= 0) {
      setImporteNeto(String(sums.importeNetoComponentes));
    }
  };

  const handleAddComponent = () => {
    setComponentes((prev) => [
      ...prev,
      {
        id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        codigo: '',
        descripcion: '',
        cantidad: 1,
        pesoKg: 0,
        volumenM3: 0,
        bultos: 0,
        importeNeto: 0,
      },
    ]);
  };

  const handleUpdateComponent = (
    idx: number,
    patch: Partial<ModuloComponente>
  ) => {
    setComponentes((prev) =>
      prev.map((c, i) => (i === idx ? { ...c, ...patch } : c))
    );
  };

  const handleRemoveComponent = (idx: number) => {
    setComponentes((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async () => {
    setLocalError(null);
    const cleanCodigo = codigo.trim().toUpperCase();
    const cleanDesc = repairAranworldText(descripcion);
    if (!cleanCodigo) {
      setLocalError('El código del módulo es obligatorio.');
      return;
    }
    if (isCustomLinea && !customLineaInput.trim()) {
      setLocalError('Escribe el nombre de la nueva línea (pestaña destino).');
      return;
    }

    const cleanComponentes = componentes
      .filter((c) => c.codigo.trim() || c.descripcion.trim())
      .map((c) => ({
        ...c,
        codigo: repairAranworldText(c.codigo).toUpperCase(),
        descripcion: repairAranworldText(c.descripcion),
        ...(c.dimensiones?.trim() ? { dimensiones: c.dimensiones.trim() } : {}),
        cantidad: Number(c.cantidad) > 0 ? Number(c.cantidad) : 1,
        pesoKg: Math.max(0, Number(c.pesoKg) || 0),
        volumenM3: Math.max(0, Number(c.volumenM3) || 0),
        bultos: Math.max(0, Number(c.bultos) || 0),
        importeNeto: Math.max(0, Number(c.importeNeto) || 0),
      }));

    const familiaResolved = resolveFamiliaFromPicker(
      familiaPicker,
      existingFamilias
    );
    if (!familiaResolved.ok) {
      setLocalError(familiaResolved.error);
      return;
    }

    const safeFactor =
      initialModulo.factor > 0 ? initialModulo.factor : DEFAULT_FACTOR_MODULACION;
    const cleanNeto = roundTo(Math.max(0, numNeto), 2);
    const fechaCreacion =
      initialModulo.fechaCreacion?.trim() || new Date().toISOString();

    const inferredCategoria = inferCategoriaFromNivel1(
      nivel1,
      normalizeCategoriaModulo(categoriaModulo)
    );

    await onSave({
      ...initialModulo,
      idModulo:
        initialModulo.idModulo ||
        `MOD-${cleanCodigo.replace(/[^A-Z0-9_-]/gi, '')}-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      linea: resolvedLinea,
      categoriaModulo: inferredCategoria,
      nivel1: nivel1.trim() || undefined,
      nivel2: nivel2.trim() || undefined,
      nivel3: nivel3.trim() || undefined,
      codigo: cleanCodigo,
      dimensiones: dimensiones.trim() || undefined,
      descripcion: cleanDesc || cleanCodigo,
      catalogo: undefined,
      pedido: undefined,
      vigencia: initialModulo.vigencia || getDefaultVigencia(),
      factor: safeFactor,
      importeNeto: cleanNeto,
      precioVenta: roundTo(cleanNeto / safeFactor, 2),
      pesoTotalKg: roundTo(Math.max(0, Number(pesoTotalKg) || 0), 3),
      volumenTotalM3: roundTo(Math.max(0, Number(volumenTotalM3) || 0), 4),
      bultosTotal: roundTo(Math.max(0, Number(bultosTotal) || 0), 2),
      imagenUrl: imagenUrl.trim() || undefined,
      usarImagenPropia: usarImagenPropia ? true : undefined,
      iconoModulo: iconoModulo || undefined,
      familiaId: familiaResolved.familiaId,
      familiaNombre: familiaResolved.familiaNombre,
      familiaImagenUrl: familiaResolved.familiaImagenUrl,
      familiaIcono: familiaResolved.familiaIcono,
      componentes: cleanComponentes,
      fechaCreacion,
    });
  };

  const title =
    mode === 'import'
      ? importMeta?.batchTotal && importMeta.batchTotal > 1
        ? `Revisar módulo importado (${(importMeta.batchIndex ?? 0) + 1} de ${importMeta.batchTotal})`
        : 'Revisar y guardar módulo importado'
      : mode === 'edit'
        ? `Editar módulo ${initialModulo.codigo}`
        : 'Nuevo módulo';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="costo-modulo-modal-title"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-zinc-900/50 p-3 backdrop-blur-[1px] sm:p-5 dark:bg-black/70"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#DCDAD3] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E4DF] bg-[#FAF9F6] px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900/80">
          <div className="min-w-0">
            <h2
              id="costo-modulo-modal-title"
              className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100"
            >
              {title}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {importMeta
                ? `Archivo: ${importMeta.sourceFileName} · Se guarda únicamente el Importe Neto y la fecha de creación automática.`
                : 'Se guarda con Importe Neto real y fecha de creación automática en la pestaña de la línea seleccionada.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Cerrar modal"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">

          {(localError || saveError) && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-800/80 dark:bg-red-950/40 dark:text-red-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{localError || saveError}</span>
            </div>
          )}

          {/* Top Grid: Core fields + Image preview */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                    Código del módulo *
                  </label>
                  <input
                    type="text"
                    value={codigo}
                    onChange={(e) => {
                      manualImageOverrideRef.current = false;
                      setCodigo(e.target.value.toUpperCase());
                    }}
                    placeholder="Ej. BB30S"
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 font-mono text-xs font-semibold text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                    Dimensiones
                  </label>
                  <input
                    type="text"
                    value={dimensiones}
                    onChange={(e) => setDimensiones(e.target.value)}
                    placeholder="Ej. 300x810x615"
                    className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                  Descripción
                </label>
                <input
                  type="text"
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                  placeholder="Descripción del módulo (se repara automáticamente Uero/Zcalo)"
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              {/* Jerarquía en cascada: Línea + Nivel 1 -> Nivel 2 -> Nivel 3 */}
              <div className="space-y-3 rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3 dark:border-zinc-800 dark:bg-zinc-800/40">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                        Línea *
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCustomLinea((prev) => !prev);
                          setCustomLineaInput('');
                        }}
                        className="text-[11px] font-semibold text-[#8C5A32] hover:underline dark:text-[#D59B69] cursor-pointer"
                      >
                        {isCustomLinea ? 'Usar existente' : '+ Nueva línea'}
                      </button>
                    </div>
                    {isCustomLinea ? (
                      <div className="mt-1.5 space-y-1">
                        <input
                          type="text"
                          value={customLineaInput}
                          onChange={(e) => setCustomLineaInput(e.target.value)}
                          placeholder="Ej. LAB13_LACA"
                          className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        />
                        <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                          Pestaña:{' '}
                          <strong className="font-mono">{resolvedLinea}</strong>
                        </p>
                      </div>
                    ) : (
                      <select
                        value={lineaSelect}
                        onChange={(e) => setLineaSelect(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-medium text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                      >
                        {mergedLineas.map((l) => (
                          <option key={l} value={l}>
                            {l}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="costo-modulo-nivel1"
                      className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                    >
                      Grupo principal *
                    </label>
                    <select
                      id="costo-modulo-nivel1"
                      value={nivel1}
                      onChange={(e) => {
                        const nextN1 = e.target.value;
                        setNivel1(nextN1);
                        setNivel2('');
                        setNivel3('');
                        const match = getNivel1Options(hierarchyNodes).find(
                          (n) => n.label === nextN1
                        );
                        setCategoriaModulo(
                          match?.categoriaBase ?? inferCategoriaFromNivel1(nextN1)
                        );
                      }}
                      className="mt-1.5 w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    >
                      {getNivel1Options(hierarchyNodes).map((n) => (
                        <option key={n.id} value={n.label}>
                          {n.label}
                        </option>
                      ))}
                      {nivel1 &&
                        !getNivel1Options(hierarchyNodes).some(
                          (n) => n.label === nivel1
                        ) && (
                          <option value={nivel1}>{nivel1}</option>
                        )}
                    </select>
                  </div>
                </div>

                {(() => {
                  const n2Options = getNivel2Options(hierarchyNodes, nivel1);
                  const n3Options = getNivel3Options(hierarchyNodes, nivel1, nivel2);
                  return (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="costo-modulo-nivel2"
                          className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                        >
                          Subgrupo
                        </label>
                        <select
                          id="costo-modulo-nivel2"
                          value={nivel2}
                          onChange={(e) => {
                            setNivel2(e.target.value);
                            setNivel3('');
                          }}
                          className="mt-1.5 w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                        >
                          <option value="">— Sin subgrupo —</option>
                          {n2Options.map((n) => (
                            <option key={n.id} value={n.label}>
                              {n.label}
                            </option>
                          ))}
                          {nivel2 &&
                            !n2Options.some((n) => n.label === nivel2) && (
                              <option value={nivel2}>{nivel2}</option>
                            )}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="costo-modulo-nivel3"
                          className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
                        >
                          Subnivel
                        </label>
                        <select
                          id="costo-modulo-nivel3"
                          value={nivel3}
                          disabled={!nivel2}
                          onChange={(e) => setNivel3(e.target.value)}
                          className="mt-1.5 w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-medium text-zinc-900 focus:border-emerald-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:disabled:bg-zinc-800/70"
                        >
                          <option value="">— Sin subnivel —</option>
                          {n3Options.map((n) => (
                            <option key={n.id} value={n.label}>
                              {n.label}
                            </option>
                          ))}
                          {nivel3 &&
                            !n3Options.some((n) => n.label === nivel3) && (
                              <option value={nivel3}>{nivel3}</option>
                            )}
                        </select>
                      </div>
                    </div>
                  );
                })()}
              </div>

            </div>

            {/* Image uploader / paste / URL preview + Drive auto-lookup */}
            <div className="flex flex-col rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3 dark:border-zinc-800 dark:bg-zinc-800/40">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                  Imagen del módulo
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSearchingDriveImg || codigo.trim().length < 2}
                    onClick={handleManualDriveLookup}
                    className="text-[10.5px] font-medium text-[#8C5A32] hover:underline disabled:opacity-40 dark:text-[#D59B69] cursor-pointer"
                  >
                    {isSearchingDriveImg ? 'Buscando...' : 'Buscar Drive'}
                  </button>
                  {imagenUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        manualImageOverrideRef.current = true;
                        setDriveImageFoundName(null);
                        setImagenUrl('');
                        setImageFeedback(null);
                      }}
                      className="text-[11px] font-medium text-red-600 hover:underline dark:text-red-400 cursor-pointer"
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </div>

              <div className="relative flex aspect-square max-h-44 w-full items-center justify-center overflow-hidden rounded-lg border border-dashed border-[#D6D3CB] bg-white dark:border-zinc-700 dark:bg-zinc-950">
                {imagenUrl ? (
                  <ResilientImage
                    src={imagenUrl}
                    alt={`Vista previa ${codigo || 'módulo'}`}
                    className="h-full w-full object-contain p-1.5"
                    fallback={
                      <span className="px-3 text-center text-[11px] text-zinc-400">
                        No se pudo cargar la vista previa
                      </span>
                    }
                  />
                ) : isSearchingDriveImg ? (
                  <div className="flex flex-col items-center gap-2 px-3 text-center text-zinc-500 dark:text-zinc-400">
                    <Loader2 className="h-5 w-5 animate-spin text-[#8C5A32]" />
                    <span className="text-[11px] leading-snug">
                      Buscando <strong className="font-mono">{codigo || 'CODIGO'}</strong> en Drive...
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1.5 px-3 text-center text-zinc-500 dark:text-zinc-400">
                    <ImagePlus className="h-7 w-7 stroke-[1.5] text-zinc-400 dark:text-zinc-500" />
                    <span className="text-[11px] font-medium leading-snug">
                      Sin imagen aún para {codigo || 'este módulo'}.
                    </span>
                    <span className="text-[10.5px] leading-snug text-zinc-400 dark:text-zinc-500">
                      Se busca automáticamente en Drive; también puedes subirla o pegarla con <strong className="font-mono">Ctrl+V</strong>.
                    </span>
                  </div>
                )}
              </div>
              {driveImageFoundName && imagenUrl ? (
                <p className="mt-1.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400">
                  Vinculada desde Drive ({driveImageFoundName}).
                </p>
              ) : (
                importMeta?.imagenExtraidaPdf &&
                imagenUrl && (
                  <p className="mt-1.5 text-[10.5px] font-medium text-emerald-700 dark:text-emerald-400">
                    Extraída del PDF · puedes reemplazarla abajo si deseas.
                  </p>
                )
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void handleImageFile(f);
                }}
              />

              <button
                type="button"
                disabled={isProcessingImg}
                onClick={() => fileInputRef.current?.click()}
                className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                {isProcessingImg ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>Subir imagen</span>
              </button>

              <div className="mt-2 flex gap-1.5">
                <input
                  type="url"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  placeholder="https://... o Drive"
                  className="min-w-0 flex-1 rounded-lg border border-[#DCDAD3] bg-white px-2 py-1 text-[11px] text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleApplyImageUrl}
                  title="Aplicar URL de imagen"
                  className="inline-flex items-center justify-center rounded-lg border border-[#DCDAD3] bg-white px-2 py-1 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                >
                  <Link2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {imageFeedback && (
                <p className="mt-1.5 text-[10.5px] leading-snug text-zinc-600 dark:text-zinc-400">
                  {imageFeedback}
                </p>
              )}
              <label className="mt-2.5 flex cursor-pointer items-start gap-2 text-[12px] text-zinc-700 dark:text-zinc-300">
                <input
                  type="checkbox"
                  checked={usarImagenPropia}
                  onChange={(e) => setUsarImagenPropia(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded accent-[#3F4D36] cursor-pointer dark:accent-[#9AB089]"
                />
                <span>Usar imagen propia (no heredar la de la familia)</span>
              </label>
            </div>
          </div>

          {/* Visual Module Icon Selector (persisted in Modulo_JSON) */}
          <div className="space-y-2 rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3.5 dark:border-zinc-800 dark:bg-zinc-800/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                  Ícono visual del módulo
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Se guarda en <span className="font-mono">Modulo_JSON</span> y permite anular el ícono heredado de la familia. Si eliges &ldquo;Sin ícono&rdquo;, usará el de la familia.
                </p>
              </div>
              {iconoModulo && (
                <button
                  type="button"
                  onClick={() => setIconoModulo('')}
                  className="text-[11px] font-semibold text-zinc-600 hover:underline dark:text-zinc-300 cursor-pointer"
                >
                  Usar ícono de familia
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
              <button
                type="button"
                onClick={() => setIconoModulo('')}
                className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  iconoModulo === ''
                    ? 'border-emerald-600 bg-white text-emerald-900 ring-1 ring-emerald-600/30 dark:border-emerald-400 dark:bg-zinc-900 dark:text-emerald-200'
                    : 'border-[#DCDAD3] bg-white/80 text-zinc-500 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900/60 dark:text-zinc-400'
                }`}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded border border-dashed border-zinc-300 text-[10px] dark:border-zinc-600">
                  —
                </span>
                <span className="text-center leading-tight">Sin ícono</span>
              </button>
              {MODULO_ICON_OPTIONS.map((opt) => {
                const active = iconoModulo === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setIconoModulo(opt.id)}
                    className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950 ring-1 ring-emerald-600/30 dark:border-emerald-400 dark:bg-emerald-950/35 dark:text-emerald-100'
                        : 'border-[#DCDAD3] bg-white text-zinc-700 hover:border-emerald-400/70 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200'
                    }`}
                  >
                    <ModuloIconSvg
                      id={opt.id}
                      className={`h-6 w-6 ${active ? 'text-emerald-700 dark:text-emerald-300' : 'text-zinc-600 dark:text-zinc-300'}`}
                    />
                    <span className="text-center leading-tight">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Persistent Family Grouping Question */}
          <CostoFamiliaPickerSection
            value={familiaPicker}
            onChange={setFamiliaPicker}
            existingFamilias={existingFamilias}
            currentModuleImageUrl={imagenUrl.trim() || undefined}
            driveFolderImages={driveFolderImages}
            highlight={mode === 'import'}
          />

          {/* Pricing (Importe Neto only) & Physical Totals */}
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3.5 sm:grid-cols-4 dark:border-zinc-800 dark:bg-zinc-800/40">
            <div>
              <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-[#8C5A32] dark:text-[#D59B69]">
                Importe Neto (EUR)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={importeNeto}
                onChange={(e) => setImporteNeto(e.target.value)}
                className="w-full rounded-lg border border-[#D9C7B5] bg-[#FDF7F0] px-2.5 py-1.5 font-mono text-xs font-bold tabular-nums text-[#8C5A32] focus:border-[#8C5A32] focus:outline-none dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-300"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                Peso total (kg)
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={pesoTotalKg}
                onChange={(e) => setPesoTotalKg(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                Volumen (m³)
              </label>
              <input
                type="number"
                step="0.0001"
                min="0"
                value={volumenTotalM3}
                onChange={(e) => setVolumenTotalM3(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                Bultos
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={bultosTotal}
                onChange={(e) => setBultosTotal(e.target.value)}
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 font-mono text-xs tabular-nums text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
            </div>
          </div>

          {/* Components Breakdown */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-700 dark:text-zinc-300">
                Desglose de componentes incluidos ({componentes.length})
              </h3>
              <div className="flex items-center gap-2">
                {componentes.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRecalcFromComponents}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                  >
                    <Calculator className="h-3 w-3" />
                    <span>Sumar físicos</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddComponent}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  <span>Agregar pieza</span>
                </button>
              </div>
            </div>

            {componentes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#DCDAD3] px-3 py-4 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
                Sin componentes adicionales desglosados. Puedes agregar piezas (ej. zócalo 7900.04, uñero 7980A).
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#E5E4DF] dark:border-zinc-800">
                <table className="w-full min-w-[700px] border-collapse text-left text-xs">
                  <thead className="bg-[#FAF9F6] text-[10.5px] font-semibold uppercase tracking-wide text-zinc-500 dark:bg-zinc-800/70 dark:text-zinc-400">
                    <tr>
                      <th className="px-2.5 py-2 w-24">Código</th>
                      <th className="px-2.5 py-2 w-28">Dimensiones</th>
                      <th className="px-2.5 py-2">Descripción</th>
                      <th className="px-2 py-2 w-16 text-right">Cant.</th>
                      <th className="px-2 py-2 w-20 text-right">kg</th>
                      <th className="px-2 py-2 w-20 text-right">m³</th>
                      <th className="px-2 py-2 w-16 text-right">Bultos</th>
                      <th className="px-2 py-2 w-24 text-right">Neto</th>
                      <th className="px-2 py-2 w-9" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEAE3] dark:divide-zinc-800">
                    {componentes.map((cmp, idx) => (
                      <tr key={cmp.id} className="bg-white dark:bg-zinc-900">
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={cmp.codigo}
                            onChange={(e) =>
                              handleUpdateComponent(idx, {
                                codigo: e.target.value.toUpperCase(),
                              })
                            }
                            placeholder="7900.04"
                            className="w-full rounded border border-[#E5E4DF] bg-white px-1.5 py-1 font-mono text-[11px] focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={cmp.dimensiones ?? ''}
                            onChange={(e) =>
                              handleUpdateComponent(idx, {
                                dimensiones: e.target.value,
                              })
                            }
                            placeholder="300x810x615"
                            className="w-full rounded border border-[#E5E4DF] bg-white px-1.5 py-1 font-mono text-[11px] focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={cmp.descripcion}
                            onChange={(e) =>
                              handleUpdateComponent(idx, {
                                descripcion: e.target.value,
                              })
                            }
                            placeholder="Zócalo / Uñero / Accesorio"
                            className="w-full rounded border border-[#E5E4DF] bg-white px-1.5 py-1 text-[11px] focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={cmp.cantidad}
                            onChange={(e) =>
                              handleUpdateComponent(idx, {
                                cantidad: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded border border-[#E5E4DF] bg-white px-1.5 py-1 text-right font-mono text-[11px] tabular-nums focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            step="0.001"
                            min="0"
                            value={cmp.pesoKg}
                            onChange={(e) =>
                              handleUpdateComponent(idx, {
                                pesoKg: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded border border-[#E5E4DF] bg-white px-1.5 py-1 text-right font-mono text-[11px] tabular-nums focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            step="0.0001"
                            min="0"
                            value={cmp.volumenM3}
                            onChange={(e) =>
                              handleUpdateComponent(idx, {
                                volumenM3: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded border border-[#E5E4DF] bg-white px-1.5 py-1 text-right font-mono text-[11px] tabular-nums focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            step="1"
                            min="0"
                            value={cmp.bultos}
                            onChange={(e) =>
                              handleUpdateComponent(idx, {
                                bultos: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded border border-[#E5E4DF] bg-white px-1.5 py-1 text-right font-mono text-[11px] tabular-nums focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={cmp.importeNeto ?? 0}
                            onChange={(e) =>
                              handleUpdateComponent(idx, {
                                importeNeto: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded border border-[#E5E4DF] bg-white px-1.5 py-1 text-right font-mono text-[11px] tabular-nums focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRemoveComponent(idx)}
                            title="Quitar pieza"
                            className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5E4DF] bg-[#FAF9F6] px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-900/80">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSubmit()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#8C5A32] disabled:opacity-50 dark:bg-[#C68B59] dark:text-zinc-950 dark:hover:bg-[#D59B69] cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>
              {isSaving ? 'Guardando en Sheet...' : `Guardar en ${resolvedLinea}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
