import {
  AlertTriangle,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Tag,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { ChangeEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { COSTO_MODULACION_SHEET_URL } from '../data/defaults';
import {
  CategoriaModulo,
  CATEGORIA_MODULO_OPTIONS,
  CostoModulacionSendProformaItem,
  CostoModuloRecord,
  DEFAULT_CATEGORIA_MODULO,
} from '../types/proforma';
import {
  parseAranCucinePdfFile,
  ParsedAranCucinePdfResult,
} from '../utils/aranCucinePdfParser';
import {
  DEFAULT_FACTOR_MODULACION,
  DEFAULT_LINEA_MODULACION,
  getDefaultVigencia,
  parseAranworldFile,
  ParsedAranworldResult,
  sanitizeLineaName,
} from '../utils/aranworldParser';
import {
  CotizacionExportRow,
  deleteModuloFromSheet,
  exportCotizacionToExcel,
  extractExistingFamilias,
  fetchCostoModulacionCatalog,
  formatCotizacionRowsForClipboard,
  moveModuloLineInSheet,
  normalizeCategoriaModulo,
  saveModuloToSheet,
} from '../utils/costoModulacionCloudSync';
import { getInMemoryAuthSession, logSecurityBitacora } from '../utils/securityApi';
import {
  CostoFamiliaPickerSection,
  DriveFolderImageOption,
  FamiliaPickerValue,
  resolveFamiliaFromPicker,
} from './CostoFamiliaPickerSection';
import { CostoModulacionDriveBrowserModal } from './CostoModulacionDriveBrowserModal';
import { CostoModuloModal } from './CostoModuloModal';
import { GoogleSheetShortcutButton } from './GoogleSheetShortcutButton';
import { ResilientImage } from './ResilientImage';

interface CostoModulacionWorkspaceProps {
  onBackToHub: () => void;
  onNotify: (text: string, isError?: boolean) => void;
  onSendToProforma?: (items: CostoModulacionSendProformaItem[]) => void;
}

function fmtNum(n: number, decimals = 2): string {
  return (Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function rowKeyOf(m: CostoModuloRecord): string {
  return `${m.linea}::${m.idModulo}`;
}

function formatFechaCreacion(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Already DD/MM/YYYY (with optional time)
  const dmyMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmyMatch) {
    return `${dmyMatch[1].padStart(2, '0')}/${dmyMatch[2].padStart(2, '0')}/${dmyMatch[3]}`;
  }
  // ISO or YYYY-MM-DD (avoid UTC shift for date-only values)
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (ymdMatch) {
    return `${ymdMatch[3].padStart(2, '0')}/${ymdMatch[2].padStart(2, '0')}/${ymdMatch[1]}`;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    const dt = new Date(parsed);
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return '';
}

function formatDimensionesAHD(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw.trim().replace(/\s*mm$/i, '');
  if (!cleaned) return '';
  const parts = cleaned.split(/\s*[x×X*]\s*/).filter(Boolean);
  if (parts.length === 3 && parts.every((p) => /^\d+(?:[.,]\d+)?$/.test(p))) {
    const [a, h, d] = parts.map((p) => p.replace(',', '.'));
    return `A: ${a} · H: ${h} · D: ${d} mm`;
  }
  return cleaned;
}

function extractAnchoMm(dimensiones?: string, codigo?: string): string {
  if (dimensiones) {
    const cleaned = dimensiones.trim().replace(/\s*mm$/i, '');
    const parts = cleaned.split(/\s*[x×X*]\s*/).filter(Boolean);
    if (parts.length >= 2 && /^\d+(?:[.,]\d+)?$/.test(parts[0])) {
      const val = Number(parts[0].replace(',', '.'));
      if (Number.isFinite(val) && val > 0) {
        return `A: ${Number.isInteger(val) ? val : val}`;
      }
    }
    const explicitA = cleaned.match(/\bA\s*[:.]\s*(\d+(?:[.,]\d+)?)/i);
    if (explicitA) {
      const val = Number(explicitA[1].replace(',', '.'));
      if (Number.isFinite(val) && val > 0) {
        return `A: ${val < 180 ? Math.round(val * 10) : val}`;
      }
    }
  }
  if (codigo && !codigo.includes('.')) {
    const m = codigo.trim().toUpperCase().match(/^[A-Z]+(\d{2,3})[A-Z]*$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n >= 10) {
        return `A: ${n <= 180 ? n * 10 : n}`;
      }
    }
  }
  return '';
}

export function CostoModulacionWorkspace({
  onNotify,
  onSendToProforma,
}: CostoModulacionWorkspaceProps) {
  const [lineas, setLineas] = useState<string[]>([DEFAULT_LINEA_MODULACION]);
  const [modulos, setModulos] = useState<CostoModuloRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedLinea, setSelectedLinea] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [onlyWithQty, setOnlyWithQty] = useState(false);
  const [globalFactorInput, setGlobalFactorInput] = useState<string>(
    String(DEFAULT_FACTOR_MODULACION)
  );

  const [selectedRows, setSelectedRows] = useState<Record<string, boolean>>({});
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    codigo: string;
    descripcion: string;
    dimensiones?: string;
  } | null>(null);
  const [hoverPreview, setHoverPreview] = useState<{
    url: string;
    codigo: string;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!previewImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewImage]);

  const globalFactor = useMemo(() => {
    const parsed = Number(String(globalFactorInput).replace(',', '.'));
    return Number.isFinite(parsed) && parsed > 0
      ? parsed
      : DEFAULT_FACTOR_MODULACION;
  }, [globalFactorInput]);

  // Import state (supports files with 1 or multiple parsed modules)
  const [isParsingFile, setIsParsingFile] = useState(false);
  const [pendingImportQueue, setPendingImportQueue] = useState<{
    parsed: ParsedAranworldResult | ParsedAranCucinePdfResult;
    index: number;
  } | null>(null);
  const [pendingImportFolderImages, setPendingImportFolderImages] = useState<
    DriveFolderImageOption[]
  >([]);

  // 3-level hierarchy UI state (Línea -> Categoría -> Familia) + quick reassign modal
  const [collapsedLineas, setCollapsedLineas] = useState<
    Record<string, boolean>
  >({});
  const [collapsedCategorias, setCollapsedCategorias] = useState<
    Record<string, boolean>
  >({});
  const [collapsedFamilies, setCollapsedFamilies] = useState<
    Record<string, boolean>
  >({});
  const [familyTarget, setFamilyTarget] = useState<CostoModuloRecord | null>(
    null
  );
  const [familyModalCategoria, setFamilyModalCategoria] =
    useState<CategoriaModulo>(DEFAULT_CATEGORIA_MODULO);
  const [familyModalPicker, setFamilyModalPicker] = useState<FamiliaPickerValue>(
    {
      mode: 'none',
      selectedFamiliaId: '',
      newNombre: '',
      newImagenUrl: '',
    }
  );
  const [isSavingFamily, setIsSavingFamily] = useState(false);
  const [familyModalError, setFamilyModalError] = useState<string | null>(null);

  // Modal state
  const [modalState, setModalState] = useState<{
    mode: 'create' | 'edit' | 'import';
    modulo: CostoModuloRecord;
  } | null>(null);
  const [isSavingModal, setIsSavingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Move line modal
  const [moveTarget, setMoveTarget] = useState<CostoModuloRecord | null>(null);
  const [moveDestinoSelect, setMoveDestinoSelect] = useState('');
  const [moveUseCustom, setMoveUseCustom] = useState(false);
  const [moveCustomLinea, setMoveCustomLinea] = useState('');
  const [isMoving, setIsMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<CostoModuloRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Google Drive folder browser modal
  const [isDriveBrowserOpen, setIsDriveBrowserOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadCatalog = useCallback(async (silent = false) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const result = await fetchCostoModulacionCatalog();
      setLineas(result.lineas);
      setModulos(result.modulos);
      if (!silent) {
        onNotify(
          `${result.modulos.length} módulo(s) sincronizados en ${result.lineas.length} línea(s).`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo cargar COSTO_MODULACION.';
      setLoadError(msg);
      if (!silent) onNotify(msg, true);
    } finally {
      setIsLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadCatalog(true);
  }, [loadCatalog]);

  const existingFamilias = useMemo(
    () => extractExistingFamilias(modulos),
    [modulos]
  );

  const filteredModulos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return modulos.filter((m) => {
      const k = rowKeyOf(m);
      if (selectedLinea !== 'ALL' && m.linea !== selectedLinea) return false;
      if (onlyWithQty && (!selectedRows[k] || (quantities[k] ?? 0) <= 0)) {
        return false;
      }
      if (q) {
        const hay = `${m.codigo} ${m.dimensiones ?? ''} ${m.descripcion} ${m.linea} ${m.categoriaModulo ?? ''} ${m.familiaNombre ?? ''} ${(m.componentes ?? []).map((c) => `${c.codigo} ${c.descripcion}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [modulos, selectedLinea, onlyWithQty, searchTerm, quantities, selectedRows]);

  const quotedSummary = useMemo(() => {
    const exportRows: CotizacionExportRow[] = [];
    const proformaItems: CostoModulacionSendProformaItem[] = [];
    let totalModulos = 0;
    let totalUnidades = 0;
    let totalNeto = 0;
    let totalKg = 0;
    let totalM3 = 0;
    let totalBultos = 0;

    modulos.forEach((m) => {
      const k = rowKeyOf(m);
      if (!selectedRows[k]) return;
      const qty = Number(quantities[k] ?? 0);
      if (qty <= 0) return;
      const unitConFactor = globalFactor > 0 ? m.importeNeto / globalFactor : m.importeNeto;
      const netoTot = m.importeNeto * qty;
      const ventaTot = unitConFactor * qty;
      const kgTot = m.pesoTotalKg * qty;
      const m3Tot = m.volumenTotalM3 * qty;
      const bultosTot = m.bultosTotal * qty;
      const compResumen = (m.componentes ?? [])
        .map((c) => `${c.codigo}${c.cantidad > 1 ? ` x${c.cantidad}` : ''} (${c.descripcion})`)
        .join(' | ');

      totalModulos++;
      totalUnidades += qty;
      totalNeto += netoTot;
      totalKg += kgTot;
      totalM3 += m3Tot;
      totalBultos += bultosTot;

      exportRows.push({
        linea: m.linea,
        vigencia: m.vigencia,
        codigo: m.codigo,
        descripcion: m.descripcion,
        cantidad: qty,
        importeNetoUnit: m.importeNeto,
        factor: globalFactor,
        precioUnitFactor: unitConFactor,
        importeNetoTotal: netoTot,
        precioTotalFactor: ventaTot,
        pesoTotalKg: kgTot,
        volumenTotalM3: m3Tot,
        bultosTotal: bultosTot,
        componentesIncluidos: compResumen,
      });

      proformaItems.push({
        codigo: m.codigo,
        descripcion: m.descripcion,
        linea: m.linea,
        vigencia: m.vigencia,
        cantidad: qty,
        importeNetoUnit: m.importeNeto,
        factor: globalFactor,
        precioUnitario: Math.round(unitConFactor * 100) / 100,
        pesoTotalKg: Math.round(kgTot * 1000) / 1000,
        volumenTotalM3: Math.round(m3Tot * 10000) / 10000,
        bultosTotal: Math.round(bultosTot * 100) / 100,
        imagenUrl: m.imagenUrl,
        componentesResumen: compResumen,
      });
    });

    const totalVenta = globalFactor > 0 ? totalNeto / globalFactor : totalNeto;

    return {
      exportRows,
      proformaItems,
      totalModulos,
      totalUnidades,
      totalNeto,
      totalVenta,
      totalKg,
      totalM3,
      totalBultos,
    };
  }, [modulos, quantities, selectedRows, globalFactor]);

  const handleImportFile = async (file: File) => {
    setIsParsingFile(true);
    setActionError(null);
    try {
      const preferredLinea =
        selectedLinea !== 'ALL' ? selectedLinea : undefined;
      const isPdf =
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf');
      const parsed = isPdf
        ? await parseAranCucinePdfFile(file, preferredLinea)
        : await parseAranworldFile(file, preferredLinea);
      if (parsed.modulos.length === 0) {
        onNotify('No se encontraron módulos válidos en el archivo.', true);
        return;
      }
      setPendingImportQueue({ parsed, index: 0 });
      setModalError(null);
      setModalState({
        mode: 'import',
        modulo: parsed.modulos[0],
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? `No se pudo leer el archivo ARAN: ${err.message}`
          : 'No se pudo leer el archivo ARAN.';
      setActionError(msg);
      onNotify(msg, true);
    } finally {
      setIsParsingFile(false);
    }
  };

  const handleOpenCreateManual = () => {
    setModalError(null);
    setPendingImportQueue(null);
    setPendingImportFolderImages([]);
    const defaultLinea =
      selectedLinea !== 'ALL' ? selectedLinea : DEFAULT_LINEA_MODULACION;
    setModalState({
      mode: 'create',
      modulo: {
        idModulo: `MOD-${Date.now().toString(36).toUpperCase()}`,
        linea: defaultLinea,
        categoriaModulo: DEFAULT_CATEGORIA_MODULO,
        codigo: '',
        descripcion: '',
        vigencia: getDefaultVigencia(),
        factor: DEFAULT_FACTOR_MODULACION,
        importeNeto: 0,
        precioVenta: 0,
        pesoTotalKg: 0,
        volumenTotalM3: 0,
        bultosTotal: 0,
        componentes: [],
      },
    });
  };

  const handleOpenEdit = (m: CostoModuloRecord) => {
    setModalError(null);
    setPendingImportQueue(null);
    setPendingImportFolderImages([]);
    setModalState({ mode: 'edit', modulo: { ...m } });
  };

  const handleOpenFamilyModal = (m: CostoModuloRecord) => {
    setFamilyTarget(m);
    setFamilyModalError(null);
    setFamilyModalCategoria(normalizeCategoriaModulo(m.categoriaModulo));
    setFamilyModalPicker(
      m.familiaId
        ? {
            mode: 'existing',
            selectedFamiliaId: m.familiaId,
            newNombre: '',
            newImagenUrl: m.familiaImagenUrl ?? m.imagenUrl ?? '',
          }
        : {
            mode: existingFamilias.length > 0 ? 'existing' : 'new',
            selectedFamiliaId: existingFamilias[0]?.familiaId ?? '',
            newNombre: '',
            newImagenUrl: m.imagenUrl ?? '',
          }
    );
  };

  const handleConfirmFamilyChange = async (forceRemove = false) => {
    if (!familyTarget) return;
    setFamilyModalError(null);

    const resolved = forceRemove
      ? {
          ok: true as const,
          familiaId: undefined,
          familiaNombre: undefined,
          familiaImagenUrl: undefined,
        }
      : resolveFamiliaFromPicker(familyModalPicker, existingFamilias);

    if (!resolved.ok) {
      setFamilyModalError(resolved.error);
      return;
    }

    setIsSavingFamily(true);
    const actor = getInMemoryAuthSession();
    const updated: CostoModuloRecord = {
      ...familyTarget,
      categoriaModulo: familyModalCategoria,
      familiaId: resolved.familiaId,
      familiaNombre: resolved.familiaNombre,
      familiaImagenUrl: resolved.familiaImagenUrl,
    };
    const res = await saveModuloToSheet(updated, actor?.email);
    setIsSavingFamily(false);

    if (!res.ok) {
      setFamilyModalError(res.message);
      onNotify(res.message, true);
      return;
    }

    if (!res.bitacoraLogged) {
      void logSecurityBitacora({
        action: 'editar',
        targetType: 'costo_modulacion',
        targetId: updated.idModulo,
        targetLabel: `${updated.linea} / ${updated.codigo}`,
        detail: resolved.familiaNombre
          ? `Asignó ${updated.codigo} a ${familyModalCategoria} · familia "${resolved.familiaNombre}"`
          : `Actualizó ${updated.codigo} en ${familyModalCategoria} como módulo independiente`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      });
    }

    onNotify(
      resolved.familiaNombre
        ? `${updated.codigo} guardado en ${familyModalCategoria} → "${resolved.familiaNombre}".`
        : `${updated.codigo} guardado en ${familyModalCategoria} (independiente).`
    );
    setFamilyTarget(null);
    await loadCatalog(true);
  };

  const handleSaveModal = async (moduloToSave: CostoModuloRecord) => {
    setIsSavingModal(true);
    setModalError(null);
    const actor = getInMemoryAuthSession();
    const res = await saveModuloToSheet(moduloToSave, actor?.email);
    setIsSavingModal(false);

    if (!res.ok) {
      setModalError(res.message);
      onNotify(res.message, true);
      return;
    }

    if (!res.bitacoraLogged) {
      void logSecurityBitacora({
        action: modalState?.mode === 'edit' ? 'editar' : 'crear',
        targetType: 'costo_modulacion',
        targetId: res.idModulo || moduloToSave.idModulo,
        targetLabel: `${moduloToSave.linea} / ${moduloToSave.codigo}`,
        detail: `${modalState?.mode === 'edit' ? 'Actualizó' : 'Guardó'} módulo ${moduloToSave.codigo} (Neto ${fmtNum(moduloToSave.importeNeto)} EUR) en hoja ${moduloToSave.linea}${moduloToSave.familiaNombre ? ` · Familia: ${moduloToSave.familiaNombre}` : ''}`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      });
    }

    onNotify(res.message);
    await loadCatalog(true);

    // If importing a multi-module file, advance to next module automatically
    if (
      pendingImportQueue &&
      pendingImportQueue.index + 1 < pendingImportQueue.parsed.modulos.length
    ) {
      const nextIdx = pendingImportQueue.index + 1;
      setPendingImportQueue({ ...pendingImportQueue, index: nextIdx });
      setModalState({
        mode: 'import',
        modulo: pendingImportQueue.parsed.modulos[nextIdx],
      });
    } else {
      setPendingImportQueue(null);
      setPendingImportFolderImages([]);
      setModalState(null);
    }
  };

  const handleOpenMove = (m: CostoModuloRecord) => {
    setMoveTarget(m);
    const other = lineas.find((l) => l !== m.linea) ?? DEFAULT_LINEA_MODULACION;
    setMoveDestinoSelect(other);
    setMoveUseCustom(lineas.length <= 1);
    setMoveCustomLinea('');
    setMoveError(null);
  };

  const handleConfirmMove = async () => {
    if (!moveTarget) return;
    const destino = sanitizeLineaName(
      moveUseCustom ? moveCustomLinea : moveDestinoSelect
    );
    if (!destino || destino === moveTarget.linea) {
      setMoveError('Selecciona o escribe una línea destino distinta a la actual.');
      return;
    }
    setIsMoving(true);
    setMoveError(null);
    const actor = getInMemoryAuthSession();
    const res = await moveModuloLineInSheet({
      lineaOrigen: moveTarget.linea,
      linea: destino,
      idModulo: moveTarget.idModulo,
      codigo: moveTarget.codigo,
      actorEmail: actor?.email,
    });
    setIsMoving(false);

    if (!res.ok) {
      setMoveError(res.message);
      onNotify(res.message, true);
      return;
    }

    if (!res.bitacoraLogged) {
      void logSecurityBitacora({
        action: 'editar',
        targetType: 'costo_modulacion',
        targetId: moveTarget.idModulo,
        targetLabel: `${moveTarget.codigo}: ${moveTarget.linea} → ${destino}`,
        detail: `Trasladó módulo ${moveTarget.codigo} de la hoja ${moveTarget.linea} a ${destino}`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      });
    }

    onNotify(res.message);
    setMoveTarget(null);
    await loadCatalog(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setActionError(null);
    const actor = getInMemoryAuthSession();
    const res = await deleteModuloFromSheet({
      linea: deleteTarget.linea,
      idModulo: deleteTarget.idModulo,
      codigo: deleteTarget.codigo,
      actorEmail: actor?.email,
    });
    setIsDeleting(false);

    if (!res.ok) {
      setActionError(res.message);
      onNotify(res.message, true);
      setDeleteTarget(null);
      return;
    }

    if (!res.bitacoraLogged) {
      void logSecurityBitacora({
        action: 'eliminar',
        targetType: 'costo_modulacion',
        targetId: deleteTarget.idModulo,
        targetLabel: `${deleteTarget.linea} / ${deleteTarget.codigo}`,
        detail: `Eliminó módulo ${deleteTarget.codigo} de la hoja ${deleteTarget.linea}`,
        actorEmail: actor?.email,
        actorName: actor?.nombre,
      });
    }

    onNotify(res.message);
    const delKey = rowKeyOf(deleteTarget);
    setSelectedRows((prev) => {
      const next = { ...prev };
      delete next[delKey];
      return next;
    });
    setQuantities((prev) => {
      const next = { ...prev };
      delete next[delKey];
      return next;
    });
    setDeleteTarget(null);
    await loadCatalog(true);
  };

  const handleExport = (format: 'xlsx' | 'csv') => {
    const rowsToExport: CotizacionExportRow[] =
      quotedSummary.exportRows.length > 0
        ? quotedSummary.exportRows
        : filteredModulos.map((m) => {
            const unitConFactor =
              globalFactor > 0 ? m.importeNeto / globalFactor : m.importeNeto;
            return {
              linea: m.linea,
              vigencia: m.vigencia,
              codigo: m.codigo,
              descripcion: m.descripcion,
              cantidad: 1,
              importeNetoUnit: m.importeNeto,
              factor: globalFactor,
              precioUnitFactor: unitConFactor,
              importeNetoTotal: m.importeNeto,
              precioTotalFactor: unitConFactor,
              pesoTotalKg: m.pesoTotalKg,
              volumenTotalM3: m.volumenTotalM3,
              bultosTotal: m.bultosTotal,
              componentesIncluidos: (m.componentes ?? [])
                .map((c) => `${c.codigo}${c.cantidad > 1 ? ` x${c.cantidad}` : ''}`)
                .join(' | '),
            };
          });

    if (rowsToExport.length === 0) {
      onNotify('No hay módulos para exportar.', true);
      return;
    }

    exportCotizacionToExcel(rowsToExport, format);
    onNotify(
      quotedSummary.exportRows.length > 0
        ? `Archivo ${format.toUpperCase()} exportado (${rowsToExport.length} módulo(s) cotizados · COSTO Neto EUR acumulado).`
        : `Archivo ${format.toUpperCase()} exportado (${rowsToExport.length} módulo(s) visibles, cant. 1 · COSTO Neto EUR).`
    );
  };

  const handleCopyRowsForExcel = async () => {
    if (quotedSummary.exportRows.length === 0) {
      onNotify('Asigna cantidad mayor a 0 al menos a un módulo para copiar filas.', true);
      return;
    }
    const tsv = formatCotizacionRowsForClipboard(quotedSummary.exportRows);
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(tsv);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = tsv;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      onNotify(
        `${quotedSummary.exportRows.length} fila(s) copiadas (AREA · COSTO Neto EUR · ORDEN vacío · VOLUMEN M³ · PESO KG).`
      );
    } else {
      onNotify('No se pudo copiar al portapapeles; usa Exportar XLSX.', true);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header panel */}
      <section className="rounded-2xl border border-[#E3E1DA] bg-white p-5 shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
              <Package className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Herramientas</span>
            </div>
            <h1 className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Costo Modulación
            </h1>
            <p className="w-full max-w-none text-xs leading-snug text-zinc-600 dark:text-zinc-400">
              Importa desde <strong className="font-semibold text-zinc-800 dark:text-zinc-200">Google Drive</strong> o archivos locales (<span className="font-mono">.xlsx</span>, <span className="font-mono">.csv</span>, <span className="font-mono">.pdf</span>). Toma únicamente <strong className="font-semibold text-zinc-800 dark:text-zinc-200">Importe Neto</strong>, vincula la imagen desde Drive y cotiza con el <strong className="font-semibold text-zinc-800 dark:text-zinc-200">Factor de descuento global (÷)</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.pdf,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,application/pdf,text/csv,text/plain"
              className="hidden"
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleImportFile(file);
              }}
            />
            <button
              type="button"
              disabled={isParsingFile}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-[#8C5A32] disabled:opacity-50 dark:bg-[#C68B59] dark:text-zinc-950 dark:hover:bg-[#D59B69] cursor-pointer"
            >
              {isParsingFile ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              <span>Importar Excel / PDF</span>
            </button>

            <button
              type="button"
              onClick={() => setIsDriveBrowserOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9C7B5] bg-[#FDF7F0] px-3 py-2 text-xs font-semibold text-[#8C5A32] hover:bg-amber-100/70 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-300 dark:hover:bg-amber-950/60 cursor-pointer"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Importar desde Drive</span>
            </button>

            <button
              type="button"
              onClick={handleOpenCreateManual}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nuevo módulo</span>
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={() => void loadCatalog(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>

            <GoogleSheetShortcutButton
              sheetUrl={COSTO_MODULACION_SHEET_URL}
              label="Sheet COSTO_MODULACION"
            />
          </div>
        </div>

        {(loadError || actionError) && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-800/80 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{actionError || loadError}</span>
          </div>
        )}

        {/* Filters + Global Discount Factor */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-[#ECEAE3] pt-4 sm:grid-cols-2 lg:grid-cols-5 dark:border-zinc-800">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por código, descripción, pieza (ej. BB30S, 7900.04)..."
              className="w-full rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] py-1.5 pl-8 pr-3 text-xs text-zinc-900 focus:border-[#8C5A32] focus:bg-white focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
          <select
            value={selectedLinea}
            onChange={(e) => setSelectedLinea(e.target.value)}
            aria-label="Filtrar por línea"
            className="rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-zinc-800 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          >
            <option value="ALL">Todas las líneas ({lineas.length})</option>
            {lineas.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={onlyWithQty}
              onChange={(e) => setOnlyWithQty(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[#8C5A32]"
            />
            <span>Solo con cantidad</span>
          </label>
          <label className="flex items-center justify-between gap-2 rounded-lg border border-[#D9C7B5] bg-[#FDF7F0] px-2.5 py-1 text-xs dark:border-amber-800/70 dark:bg-amber-950/30">
            <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#8C5A32] dark:text-amber-300 whitespace-nowrap">
              Factor de descuento
            </span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              aria-label="Factor de descuento global (división)"
              title="Total Neto ÷ Factor"
              value={globalFactorInput}
              onChange={(e) => setGlobalFactorInput(e.target.value)}
              className="w-16 rounded border border-[#D9C7B5] bg-white px-1.5 py-0.5 text-right font-mono text-xs font-bold tabular-nums text-[#8C5A32] focus:border-[#8C5A32] focus:outline-none dark:border-amber-700 dark:bg-zinc-950 dark:text-amber-300"
            />
          </label>
        </div>
      </section>

      {/* Main Quick Quoter Table */}
      <section className="overflow-hidden rounded-2xl border border-[#E3E1DA] bg-white shadow-2xs dark:border-zinc-800 dark:bg-zinc-900">
        {isLoading && modulos.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-zinc-500">
            <Loader2 className="h-5 w-5 animate-spin text-[#8C5A32]" />
            <span>Cargando módulos desde COSTO_MODULACION...</span>
          </div>
        ) : filteredModulos.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                {modulos.length === 0
                  ? 'Aún no hay módulos guardados en COSTO_MODULACION'
                  : 'No hay módulos que coincidan con el filtro'}
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Importa un Excel (.xlsx), CSV o PDF desde tu equipo o directamente desde Google Drive para guardar el primer módulo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#8C5A32] cursor-pointer dark:bg-[#C68B59] dark:text-zinc-950"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Importar Excel / CSV / PDF</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            {(() => {
              const allVisibleSelected =
                filteredModulos.length > 0 &&
                filteredModulos.every((m) => Boolean(selectedRows[rowKeyOf(m)]));
              const someVisibleSelected = filteredModulos.some((m) =>
                Boolean(selectedRows[rowKeyOf(m)])
              );

              const handleToggleAllVisible = () => {
                if (allVisibleSelected) {
                  setSelectedRows((prev) => {
                    const next = { ...prev };
                    filteredModulos.forEach((m) => {
                      delete next[rowKeyOf(m)];
                    });
                    return next;
                  });
                  setQuantities((prev) => {
                    const next = { ...prev };
                    filteredModulos.forEach((m) => {
                      next[rowKeyOf(m)] = 0;
                    });
                    return next;
                  });
                } else {
                  setSelectedRows((prev) => {
                    const next = { ...prev };
                    filteredModulos.forEach((m) => {
                      next[rowKeyOf(m)] = true;
                    });
                    return next;
                  });
                  setQuantities((prev) => {
                    const next = { ...prev };
                    filteredModulos.forEach((m) => {
                      const k = rowKeyOf(m);
                      if (!next[k] || next[k] <= 0) next[k] = 1;
                    });
                    return next;
                  });
                }
              };

              return (
                <table className="w-full min-w-[860px] border-collapse text-left text-xs">
                  <thead className="border-b border-[#E5E4DF] bg-[#FAF9F6] text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-400">
                    <tr>
                      <th className="w-10 px-2.5 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          ref={(el) => {
                            if (el) {
                              el.indeterminate =
                                !allVisibleSelected && someVisibleSelected;
                            }
                          }}
                          onChange={handleToggleAllVisible}
                          aria-label="Seleccionar todos los módulos visibles"
                          title="Seleccionar / desmarcar todos los visibles"
                          className="h-4 w-4 rounded border-zinc-300 accent-cyan-700 cursor-pointer dark:border-zinc-600 dark:accent-cyan-400"
                        />
                      </th>
                      <th className="w-9 px-1 py-2.5" />
                      <th className="w-28 px-2.5 py-2.5">Foto</th>
                      <th className="px-3 py-2.5">Módulo / Línea</th>
                      <th className="px-3 py-2.5">Descripción</th>
                      <th className="px-3 py-2.5 text-right">Neto Unit. (€)</th>
                      <th className="w-24 px-2.5 py-2.5 text-center">Cantidad</th>
                      <th className="px-3 py-2.5 text-right">Subtotal Neto</th>
                      <th className="w-28 px-3 py-2.5 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEAE3] dark:divide-zinc-800">
                    {(() => {
                      const renderModuleRow = (
                        m: CostoModuloRecord,
                        insideFamily: boolean
                      ) => {
                        const key = rowKeyOf(m);
                        const isExpanded = Boolean(expandedRows[key]);
                        const isSelected = Boolean(selectedRows[key]);
                        const qty = isSelected ? quantities[key] ?? 0 : 0;
                        const unitConFactor =
                          globalFactor > 0
                            ? m.importeNeto / globalFactor
                            : m.importeNeto;
                        const subtotalNeto = m.importeNeto * qty;
                        const subtotalConFactor = unitConFactor * qty;
                        const comps = m.componentes ?? [];
                        const dimLabel = formatDimensionesAHD(m.dimensiones);

                        const handleToggleRow = (checked: boolean) => {
                          setSelectedRows((prev) => ({
                            ...prev,
                            [key]: checked,
                          }));
                          setQuantities((prev) => {
                            if (!checked) {
                              return { ...prev, [key]: 0 };
                            }
                            const curr = prev[key] ?? 0;
                            return { ...prev, [key]: curr > 0 ? curr : 1 };
                          });
                        };

                        return (
                          <Fragment key={key}>
                            <tr
                              className={`transition-colors ${
                                isSelected
                                  ? 'bg-cyan-50/45 dark:bg-cyan-950/15'
                                  : insideFamily
                                    ? 'bg-white hover:bg-cyan-50/20 dark:bg-zinc-900 dark:hover:bg-zinc-800/40'
                                    : 'bg-white hover:bg-[#FAF9F6] dark:bg-zinc-900 dark:hover:bg-zinc-800/40'
                              }`}
                            >
                              <td
                                className={`px-2.5 py-2.5 text-center ${
                                  insideFamily
                                    ? 'border-l-2 border-l-cyan-500/70'
                                    : ''
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={(e) =>
                                    handleToggleRow(e.target.checked)
                                  }
                                  aria-label={`Seleccionar módulo ${m.codigo}`}
                                  className="h-4 w-4 rounded border-zinc-300 accent-cyan-700 cursor-pointer dark:border-zinc-600 dark:accent-cyan-400"
                                />
                              </td>

                              <td className="px-1 py-2.5 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedRows((prev) => ({
                                      ...prev,
                                      [key]: !prev[key],
                                    }))
                                  }
                                  aria-expanded={isExpanded}
                                  title={
                                    comps.length > 0
                                      ? `Ver ${comps.length} pieza(s) incluida(s)`
                                      : 'Sin piezas desglosadas'
                                  }
                                  className="rounded p-1 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="h-4 w-4" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4" />
                                  )}
                                </button>
                              </td>

                              <td className="px-2.5 py-2.5">
                                {(() => {
                                  const anchoBadge = extractAnchoMm(
                                    m.dimensiones,
                                    m.codigo
                                  );
                                return (
                                  <div className="flex w-20 flex-col items-center gap-1 sm:w-24">
                                    {m.imagenUrl ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPreviewImage({
                                            url: m.imagenUrl!,
                                            codigo: m.codigo,
                                            descripcion: m.descripcion,
                                            dimensiones: dimLabel || undefined,
                                          })
                                        }
                                        onMouseEnter={(e) => {
                                          const rect =
                                            e.currentTarget.getBoundingClientRect();
                                          setHoverPreview({
                                            url: m.imagenUrl!,
                                            codigo: m.codigo,
                                            x: rect.right + 14,
                                            y: Math.max(
                                              16,
                                              Math.min(
                                                window.innerHeight - 300,
                                                rect.top - 40
                                              )
                                            ),
                                          });
                                        }}
                                        onMouseLeave={() => setHoverPreview(null)}
                                        title="Clic para ampliar imagen"
                                        className="group relative flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center overflow-hidden rounded-xl border border-[#E5E4DF] bg-white shadow-2xs transition-all hover:border-cyan-500/70 hover:shadow-md dark:border-zinc-700 dark:bg-zinc-950 cursor-zoom-in"
                                      >
                                        <ResilientImage
                                          src={m.imagenUrl}
                                          alt={m.codigo}
                                          className="h-full w-full object-contain p-1 transition-transform duration-200 group-hover:scale-105"
                                          fallback={
                                            <ImageIcon className="h-6 w-6 text-zinc-300" />
                                          }
                                        />
                                        <span className="pointer-events-none absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900/65 text-white opacity-0 transition-opacity group-hover:opacity-100">
                                          <ZoomIn className="h-3 w-3" />
                                        </span>
                                      </button>
                                    ) : (
                                      <div className="flex h-20 w-20 sm:h-24 sm:w-24 items-center justify-center rounded-xl border border-dashed border-[#DCDAD3] bg-[#FAF9F6] dark:border-zinc-700 dark:bg-zinc-950">
                                        <ImageIcon className="h-6 w-6 text-zinc-300 dark:text-zinc-600" />
                                      </div>
                                    )}
                                    {anchoBadge && (
                                      <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 whitespace-nowrap">
                                        {anchoBadge}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                              </td>

                              <td className="px-3 py-2.5 align-middle">
                                <div className="font-mono text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                                  {m.codigo}
                                </div>
                                {dimLabel && (
                                  <div className="mt-0.5 font-mono text-[11px] font-medium text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                                    {dimLabel}
                                  </div>
                                )}
                                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                                  <span className="rounded bg-cyan-50 px-1.5 py-0.5 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300">
                                    {m.linea}
                                  </span>
                                  {formatFechaCreacion(m.fechaCreacion) && (
                                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                                      {formatFechaCreacion(m.fechaCreacion)}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="px-3 py-2.5 align-middle max-w-[280px]">
                                <p className="font-medium leading-snug text-zinc-800 dark:text-zinc-200">
                                  {m.descripcion}
                                </p>
                                <p className="mt-1 text-[10.5px] text-zinc-500 dark:text-zinc-400">
                                  {comps.length} pieza(s) incluida(s)
                                </p>
                              </td>

                              <td className="px-3 py-2.5 text-right align-middle font-mono text-xs font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                                {fmtNum(m.importeNeto, 2)} €
                              </td>

                              <td className="px-2.5 py-2.5 text-center align-middle">
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  disabled={!isSelected}
                                  aria-label={`Cantidad para ${m.codigo}`}
                                  title={
                                    isSelected
                                      ? `Cantidad de ${m.codigo}`
                                      : 'Marca la casilla de la fila para habilitar la cantidad'
                                  }
                                  value={!isSelected || qty === 0 ? '' : qty}
                                  placeholder={isSelected ? '1' : '—'}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const nextVal =
                                      raw === ''
                                        ? 0
                                        : Math.max(0, Number(raw) || 0);
                                    setQuantities((prev) => ({
                                      ...prev,
                                      [key]: nextVal,
                                    }));
                                  }}
                                  className="w-20 rounded-lg border border-[#DCDAD3] bg-white px-2 py-1.5 text-center font-mono text-xs font-bold tabular-nums text-zinc-900 focus:border-cyan-700 focus:outline-none disabled:cursor-not-allowed disabled:bg-zinc-100 disabled:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:disabled:bg-zinc-800/70 dark:disabled:text-zinc-500"
                                />
                              </td>

                              <td className="px-3 py-2.5 text-right align-middle font-mono tabular-nums">
                                {isSelected && qty > 0 ? (
                                  <div className="leading-tight">
                                    <div className="font-bold text-zinc-900 dark:text-zinc-100">
                                      {fmtNum(subtotalNeto, 2)} €
                                    </div>
                                    <div className="text-[10.5px] font-semibold text-cyan-800 dark:text-cyan-300">
                                      {fmtNum(subtotalConFactor, 2)} € desc.
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-zinc-400">—</span>
                                )}
                              </td>

                              <td className="px-3 py-2.5 text-right align-middle">
                                <div className="inline-flex items-center justify-end gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenFamilyModal(m)}
                                    title={
                                      m.familiaId
                                        ? 'Cambiar o quitar de familia'
                                        : 'Agrupar en familia'
                                    }
                                    className="rounded-md p-1.5 text-zinc-500 hover:bg-cyan-50 hover:text-cyan-700 dark:hover:bg-cyan-950/50 dark:hover:text-cyan-300 cursor-pointer"
                                  >
                                    <Layers className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(m)}
                                    title="Editar módulo"
                                    className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenMove(m)}
                                    title="Trasladar a otra línea"
                                    className="rounded-md p-1.5 text-zinc-500 hover:bg-blue-50 hover:text-blue-700 dark:hover:bg-blue-950/50 dark:hover:text-blue-300 cursor-pointer"
                                  >
                                    <ArrowRightLeft className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(m)}
                                    title="Eliminar módulo"
                                    className="rounded-md p-1.5 text-zinc-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/50 dark:hover:text-red-300 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className="bg-[#FAF9F6]/80 dark:bg-zinc-950/40">
                                <td colSpan={9} className="px-6 py-3">
                                  <div className="rounded-lg border border-[#E5E4DF] bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
                                    <p className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                                      Referencia de piezas incluidas en {m.codigo} (unidad cotizable completa)
                                    </p>
                                    {comps.length === 0 ? (
                                      <p className="text-xs text-zinc-500">
                                        No hay piezas desglosadas registradas para este módulo.
                                      </p>
                                    ) : (
                                      <div className="overflow-x-auto">
                                        <table className="w-full text-left text-[11px]">
                                          <thead className="border-b border-[#ECEAE3] text-zinc-500 dark:border-zinc-800">
                                            <tr>
                                              <th className="py-1.5 pr-3">Código</th>
                                              <th className="py-1.5 pr-3">Dimensiones</th>
                                              <th className="py-1.5 pr-3">Descripción</th>
                                              <th className="py-1.5 pr-3 text-right">Cant.</th>
                                              <th className="py-1.5 pr-3 text-right">Peso (kg)</th>
                                              <th className="py-1.5 pr-3 text-right">Vol. (m³)</th>
                                              <th className="py-1.5 pr-3 text-right">Bultos</th>
                                              <th className="py-1.5 text-right">Neto ref.</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-[#F2F0EA] dark:divide-zinc-800/70">
                                            {comps.map((c) => (
                                              <tr key={c.id}>
                                                <td className="py-1.5 pr-3 font-mono font-semibold text-zinc-800 dark:text-zinc-200">
                                                  {c.codigo}
                                                </td>
                                                <td className="py-1.5 pr-3 font-mono text-zinc-500 dark:text-zinc-400">
                                                  {formatDimensionesAHD(c.dimensiones) || '—'}
                                                </td>
                                                <td className="py-1.5 pr-3 text-zinc-700 dark:text-zinc-300">
                                                  {c.descripcion}
                                                </td>
                                                <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                                                  {c.cantidad}
                                                </td>
                                                <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                                                  {fmtNum(c.pesoKg, 3)}
                                                </td>
                                                <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                                                  {fmtNum(c.volumenM3, 4)}
                                                </td>
                                                <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                                                  {fmtNum(c.bultos, 0)}
                                                </td>
                                                <td className="py-1.5 text-right font-mono tabular-nums">
                                                  {c.importeNeto ? fmtNum(c.importeNeto, 2) : '—'}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      };

                      const toggleItemsSelection = (
                        items: CostoModuloRecord[],
                        shouldSelect: boolean
                      ) => {
                        setSelectedRows((prev) => {
                          const next = { ...prev };
                          items.forEach((item) => {
                            const k = rowKeyOf(item);
                            if (shouldSelect) next[k] = true;
                            else delete next[k];
                          });
                          return next;
                        });
                        setQuantities((prev) => {
                          const next = { ...prev };
                          items.forEach((item) => {
                            const k = rowKeyOf(item);
                            if (!shouldSelect) next[k] = 0;
                            else if (!next[k] || next[k] <= 0) next[k] = 1;
                          });
                          return next;
                        });
                      };

                      // Build 3-level tree: Nivel 1 (Línea) -> Nivel 2 (Categoría) -> Nivel 3 (Familia) -> Módulos
                      const lineMap = new Map<
                        string,
                        Map<CategoriaModulo, CostoModuloRecord[]>
                      >();

                      filteredModulos.forEach((m) => {
                        const lineaKey = sanitizeLineaName(
                          m.linea || DEFAULT_LINEA_MODULACION
                        );
                        const catKey = normalizeCategoriaModulo(m.categoriaModulo);
                        let catMap = lineMap.get(lineaKey);
                        if (!catMap) {
                          catMap = new Map<CategoriaModulo, CostoModuloRecord[]>();
                          lineMap.set(lineaKey, catMap);
                        }
                        const list = catMap.get(catKey);
                        if (list) list.push(m);
                        else catMap.set(catKey, [m]);
                      });

                      const orderedLineas = Array.from(lineMap.keys()).sort(
                        (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' })
                      );

                      return (
                        <>
                          {orderedLineas.map((lineaKey) => {
                            const catMap = lineMap.get(lineaKey)!;
                            const lineItems: CostoModuloRecord[] = [];
                            catMap.forEach((arr) => lineItems.push(...arr));
                            const lineCollapsed = Boolean(
                              collapsedLineas[lineaKey]
                            );
                            const allLineSelected =
                              lineItems.length > 0 &&
                              lineItems.every((m) =>
                                Boolean(selectedRows[rowKeyOf(m)])
                              );
                            const someLineSelected = lineItems.some((m) =>
                              Boolean(selectedRows[rowKeyOf(m)])
                            );
                            const lineSelectedCount = lineItems.filter((m) =>
                              Boolean(selectedRows[rowKeyOf(m)])
                            ).length;

                            const orderedCats = CATEGORIA_MODULO_OPTIONS.filter(
                              (cat) => (catMap.get(cat)?.length ?? 0) > 0
                            );

                            return (
                              <Fragment key={`linea::${lineaKey}`}>
                                {/* Nivel 1: Línea */}
                                <tr className="bg-zinc-900/95 text-white dark:bg-zinc-800">
                                  <td className="px-2.5 py-2 text-center">
                                    <input
                                      type="checkbox"
                                      checked={allLineSelected}
                                      ref={(el) => {
                                        if (el) {
                                          el.indeterminate =
                                            !allLineSelected && someLineSelected;
                                        }
                                      }}
                                      onChange={() =>
                                        toggleItemsSelection(
                                          lineItems,
                                          !allLineSelected
                                        )
                                      }
                                      aria-label={`Seleccionar toda la línea ${lineaKey}`}
                                      title="Seleccionar / desmarcar todos los módulos de esta línea"
                                      className="h-4 w-4 rounded border-zinc-400 accent-cyan-500 cursor-pointer"
                                    />
                                  </td>
                                  <td className="px-1 py-2 text-center">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCollapsedLineas((prev) => ({
                                          ...prev,
                                          [lineaKey]: !prev[lineaKey],
                                        }))
                                      }
                                      aria-expanded={!lineCollapsed}
                                      title={
                                        lineCollapsed
                                          ? 'Expandir línea'
                                          : 'Contraer línea'
                                      }
                                      className="rounded p-1 text-zinc-200 hover:bg-white/15 cursor-pointer"
                                    >
                                      {lineCollapsed ? (
                                        <ChevronRight className="h-4 w-4" />
                                      ) : (
                                        <ChevronDown className="h-4 w-4" />
                                      )}
                                    </button>
                                  </td>
                                  <td colSpan={7} className="px-2.5 py-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCollapsedLineas((prev) => ({
                                          ...prev,
                                          [lineaKey]: !prev[lineaKey],
                                        }))
                                      }
                                      className="flex w-full flex-wrap items-center gap-2.5 text-left cursor-pointer"
                                    >
                                      <FolderOpen className="h-4 w-4 text-cyan-300 shrink-0" />
                                      <span className="font-mono text-xs font-bold tracking-wide text-white">
                                        {lineaKey}
                                      </span>
                                      <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-100">
                                        Línea · {lineItems.length}{' '}
                                        {lineItems.length === 1
                                          ? 'módulo'
                                          : 'módulos'}
                                      </span>
                                      {lineSelectedCount > 0 && (
                                        <span className="rounded bg-cyan-400 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950">
                                          {lineSelectedCount} selecc.
                                        </span>
                                      )}
                                    </button>
                                  </td>
                                </tr>

                                {!lineCollapsed &&
                                  orderedCats.map((cat) => {
                                    const catItems = catMap.get(cat) ?? [];
                                    const catCollapseKey = `${lineaKey}::${cat}`;
                                    const catCollapsed = Boolean(
                                      collapsedCategorias[catCollapseKey]
                                    );
                                    const allCatSelected =
                                      catItems.length > 0 &&
                                      catItems.every((m) =>
                                        Boolean(selectedRows[rowKeyOf(m)])
                                      );
                                    const someCatSelected = catItems.some((m) =>
                                      Boolean(selectedRows[rowKeyOf(m)])
                                    );
                                    const catSelectedCount = catItems.filter(
                                      (m) => Boolean(selectedRows[rowKeyOf(m)])
                                    ).length;

                                    // Nivel 3: Familias dentro de la categoría
                                    const famMap = new Map<
                                      string,
                                      {
                                        familiaId: string;
                                        familiaNombre: string;
                                        familiaImagenUrl?: string;
                                        items: CostoModuloRecord[];
                                      }
                                    >();
                                    const independents: CostoModuloRecord[] = [];

                                    catItems.forEach((m) => {
                                      const fid = m.familiaId?.trim();
                                      if (!fid) {
                                        independents.push(m);
                                        return;
                                      }
                                      const existing = famMap.get(fid);
                                      const nombre =
                                        m.familiaNombre?.trim() || fid;
                                      const img =
                                        m.familiaImagenUrl || m.imagenUrl;
                                      if (existing) {
                                        existing.items.push(m);
                                        if (!existing.familiaImagenUrl && img) {
                                          existing.familiaImagenUrl = img;
                                        }
                                      } else {
                                        famMap.set(fid, {
                                          familiaId: fid,
                                          familiaNombre: nombre,
                                          ...(img
                                            ? { familiaImagenUrl: img }
                                            : {}),
                                          items: [m],
                                        });
                                      }
                                    });

                                    const familyGroups = Array.from(
                                      famMap.values()
                                    ).sort((a, b) =>
                                      a.familiaNombre.localeCompare(
                                        b.familiaNombre,
                                        'es',
                                        { sensitivity: 'base' }
                                      )
                                    );

                                    return (
                                      <Fragment key={catCollapseKey}>
                                        {/* Nivel 2: Categoría */}
                                        <tr className="bg-[#EEF1F1] dark:bg-zinc-800/75">
                                          <td className="border-l-2 border-l-zinc-500 px-2.5 py-1.5 text-center">
                                            <input
                                              type="checkbox"
                                              checked={allCatSelected}
                                              ref={(el) => {
                                                if (el) {
                                                  el.indeterminate =
                                                    !allCatSelected &&
                                                    someCatSelected;
                                                }
                                              }}
                                              onChange={() =>
                                                toggleItemsSelection(
                                                  catItems,
                                                  !allCatSelected
                                                )
                                              }
                                              aria-label={`Seleccionar categoría ${cat} en ${lineaKey}`}
                                              title="Seleccionar / desmarcar esta categoría"
                                              className="h-4 w-4 rounded border-zinc-400 accent-cyan-700 cursor-pointer dark:border-zinc-500 dark:accent-cyan-400"
                                            />
                                          </td>
                                          <td className="px-1 py-1.5 text-center">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setCollapsedCategorias(
                                                  (prev) => ({
                                                    ...prev,
                                                    [catCollapseKey]:
                                                      !prev[catCollapseKey],
                                                  })
                                                )
                                              }
                                              aria-expanded={!catCollapsed}
                                              title={
                                                catCollapsed
                                                  ? 'Expandir categoría'
                                                  : 'Contraer categoría'
                                              }
                                              className="rounded p-1 text-zinc-700 hover:bg-zinc-200/80 dark:text-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                                            >
                                              {catCollapsed ? (
                                                <ChevronRight className="h-4 w-4" />
                                              ) : (
                                                <ChevronDown className="h-4 w-4" />
                                              )}
                                            </button>
                                          </td>
                                          <td
                                            colSpan={7}
                                            className="px-2.5 py-1.5 pl-4"
                                          >
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setCollapsedCategorias(
                                                  (prev) => ({
                                                    ...prev,
                                                    [catCollapseKey]:
                                                      !prev[catCollapseKey],
                                                  })
                                                )
                                              }
                                              className="flex w-full flex-wrap items-center gap-2 text-left cursor-pointer"
                                            >
                                              <Tag className="h-3.5 w-3.5 text-zinc-600 dark:text-zinc-300 shrink-0" />
                                              <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                                {cat}
                                              </span>
                                              <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-900/70 dark:text-zinc-300">
                                                {catItems.length}{' '}
                                                {catItems.length === 1
                                                  ? 'módulo'
                                                  : 'módulos'}
                                              </span>
                                              {catSelectedCount > 0 && (
                                                <span className="rounded bg-cyan-700 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-cyan-400 dark:text-zinc-950">
                                                  {catSelectedCount} selecc.
                                                </span>
                                              )}
                                            </button>
                                          </td>
                                        </tr>

                                        {!catCollapsed && (
                                          <>
                                            {/* Nivel 3: Familias */}
                                            {familyGroups.map((group) => {
                                              const famCollapseKey = `${catCollapseKey}::${group.familiaId}`;
                                              const isCollapsed = Boolean(
                                                collapsedFamilies[famCollapseKey]
                                              );
                                              const allFamSelected =
                                                group.items.length > 0 &&
                                                group.items.every((m) =>
                                                  Boolean(
                                                    selectedRows[rowKeyOf(m)]
                                                  )
                                                );
                                              const someFamSelected =
                                                group.items.some((m) =>
                                                  Boolean(
                                                    selectedRows[rowKeyOf(m)]
                                                  )
                                                );
                                              const selectedCount =
                                                group.items.filter((m) =>
                                                  Boolean(
                                                    selectedRows[rowKeyOf(m)]
                                                  )
                                                ).length;

                                              return (
                                                <Fragment key={famCollapseKey}>
                                                  <tr className="bg-[#F2FAFB] dark:bg-cyan-950/30">
                                                    <td className="border-l-2 border-l-cyan-600 px-2.5 py-2 text-center">
                                                      <input
                                                        type="checkbox"
                                                        checked={allFamSelected}
                                                        ref={(el) => {
                                                          if (el) {
                                                            el.indeterminate =
                                                              !allFamSelected &&
                                                              someFamSelected;
                                                          }
                                                        }}
                                                        onChange={() =>
                                                          toggleItemsSelection(
                                                            group.items,
                                                            !allFamSelected
                                                          )
                                                        }
                                                        aria-label={`Seleccionar toda la familia ${group.familiaNombre}`}
                                                        title="Seleccionar / desmarcar todos los módulos de esta familia"
                                                        className="h-4 w-4 rounded border-cyan-400 accent-cyan-700 cursor-pointer dark:border-cyan-600 dark:accent-cyan-400"
                                                      />
                                                    </td>
                                                    <td className="px-1 py-2 text-center">
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          setCollapsedFamilies(
                                                            (prev) => ({
                                                              ...prev,
                                                              [famCollapseKey]:
                                                                !prev[
                                                                  famCollapseKey
                                                                ],
                                                            })
                                                          )
                                                        }
                                                        aria-expanded={
                                                          !isCollapsed
                                                        }
                                                        title={
                                                          isCollapsed
                                                            ? 'Expandir familia'
                                                            : 'Contraer familia'
                                                        }
                                                        className="rounded p-1 text-cyan-800 hover:bg-cyan-100 dark:text-cyan-300 dark:hover:bg-cyan-900/50 cursor-pointer"
                                                      >
                                                        {isCollapsed ? (
                                                          <ChevronRight className="h-4 w-4" />
                                                        ) : (
                                                          <ChevronDown className="h-4 w-4" />
                                                        )}
                                                      </button>
                                                    </td>
                                                    <td
                                                      colSpan={7}
                                                      className="px-2.5 py-2 pl-6"
                                                    >
                                                      <div className="flex flex-wrap items-center gap-3">
                                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-cyan-200 bg-white dark:border-cyan-800 dark:bg-zinc-950">
                                                          {group.familiaImagenUrl ? (
                                                            <ResilientImage
                                                              src={
                                                                group.familiaImagenUrl
                                                              }
                                                              alt={
                                                                group.familiaNombre
                                                              }
                                                              className="h-full w-full object-contain p-0.5"
                                                              fallback={
                                                                <Layers className="h-4 w-4 text-cyan-600" />
                                                              }
                                                            />
                                                          ) : (
                                                            <Layers className="h-4 w-4 text-cyan-600" />
                                                          )}
                                                        </div>
                                                        <div className="min-w-0 flex-1">
                                                          <div className="flex flex-wrap items-center gap-2">
                                                            <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                                                              {
                                                                group.familiaNombre
                                                              }
                                                            </span>
                                                            <span className="rounded bg-cyan-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-cyan-900 dark:bg-cyan-900/70 dark:text-cyan-200">
                                                              Familia ·{' '}
                                                              {
                                                                group.items
                                                                  .length
                                                              }{' '}
                                                              {group.items
                                                                .length === 1
                                                                ? 'módulo'
                                                                : 'módulos'}
                                                            </span>
                                                            {selectedCount >
                                                              0 && (
                                                              <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-cyan-400 dark:text-zinc-950">
                                                                {selectedCount}{' '}
                                                                selecc.
                                                              </span>
                                                            )}
                                                          </div>
                                                        </div>
                                                      </div>
                                                    </td>
                                                  </tr>
                                                  {!isCollapsed &&
                                                    group.items.map((m) =>
                                                      renderModuleRow(m, true)
                                                    )}
                                                </Fragment>
                                              );
                                            })}

                                            {familyGroups.length > 0 &&
                                              independents.length > 0 && (
                                                <tr className="bg-[#FAF9F6] dark:bg-zinc-800/40">
                                                  <td
                                                    colSpan={9}
                                                    className="px-4 py-1.5 pl-8 text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400"
                                                  >
                                                    Módulos independientes (
                                                    {independents.length})
                                                  </td>
                                                </tr>
                                              )}

                                            {independents.map((m) =>
                                              renderModuleRow(m, false)
                                            )}
                                          </>
                                        )}
                                      </Fragment>
                                    );
                                  })}
                              </Fragment>
                            );
                          })}
                        </>
                      );
                    })()}
                  </tbody>
                </table>
              );
            })()}
          </div>
        )}
      </section>

      {/* Live Quick Quoter Summary Bar */}
      <section className="sticky bottom-3 z-20 rounded-2xl border border-[#DCDAD3] bg-white/95 p-4 shadow-lg backdrop-blur-md dark:border-zinc-700 dark:bg-zinc-900/95">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Cotizados
              </p>
              <p className="font-mono text-sm font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                {quotedSummary.totalUnidades} u. ({quotedSummary.totalModulos} mód.)
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Subtotal Neto
              </p>
              <p className="font-mono text-sm font-bold tabular-nums text-zinc-800 dark:text-zinc-200">
                {fmtNum(quotedSummary.totalNeto, 2)} EUR
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C5A32] dark:text-[#D59B69]">
                Total Neto ÷ {fmtNum(globalFactor, 2)}
              </p>
              <p className="font-mono text-sm font-bold tabular-nums text-[#8C5A32] dark:text-[#D59B69]">
                {fmtNum(quotedSummary.totalVenta, 2)} EUR
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                m³ Totales
              </p>
              <p className="font-mono text-sm font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                {fmtNum(quotedSummary.totalM3, 3)} m³
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                kg Totales
              </p>
              <p className="font-mono text-sm font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                {fmtNum(quotedSummary.totalKg, 2)} kg
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Bultos Totales
              </p>
              <p className="font-mono text-sm font-bold tabular-nums text-zinc-900 dark:text-zinc-100">
                {fmtNum(quotedSummary.totalBultos, 0)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {Object.values(selectedRows).some(Boolean) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedRows({});
                  setQuantities({});
                }}
                className="rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 cursor-pointer"
              >
                Limpiar
              </button>
            )}
            <button
              type="button"
              disabled={quotedSummary.exportRows.length === 0}
              onClick={() => void handleCopyRowsForExcel()}
              title="Copia AREA | COSTO (Neto EUR acumulado) | ORDEN (vacío) | VOLUMEN M³ | PESO KG"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9C7B5] bg-[#FDF7F0] px-3 py-2 text-xs font-semibold text-[#8C5A32] hover:bg-amber-100/70 disabled:opacity-40 disabled:cursor-not-allowed dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-300 cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copiar filas p/ Excel</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>CSV Excel</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Exportar XLSX</span>
            </button>
            {onSendToProforma && (
              <button
                type="button"
                disabled={quotedSummary.proformaItems.length === 0}
                onClick={() => onSendToProforma(quotedSummary.proformaItems)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#8C5A32] disabled:opacity-40 disabled:cursor-not-allowed dark:bg-[#C68B59] dark:text-zinc-950 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Enviar a Proformas</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Edit / Import Modal */}
      {modalState && (
        <CostoModuloModal
          isOpen
          mode={modalState.mode}
          initialModulo={modalState.modulo}
          availableLineas={lineas}
          existingFamilias={existingFamilias}
          driveFolderImages={pendingImportFolderImages}
          importMeta={
            modalState.mode === 'import' && pendingImportQueue
              ? {
                  sourceFileName: pendingImportQueue.parsed.sourceFileName,
                  detectedEncoding: pendingImportQueue.parsed.detectedEncoding,
                  ...('codClienteListino' in pendingImportQueue.parsed
                    ? {
                        codClienteListino:
                          pendingImportQueue.parsed.codClienteListino || undefined,
                        fechaDocumento:
                          pendingImportQueue.parsed.fechaDocumento || undefined,
                        operatoreEmail:
                          pendingImportQueue.parsed.operatoreEmail || undefined,
                        imagenExtraidaPdf:
                          pendingImportQueue.parsed.imagenExtraidaPdf,
                        dettaglioPageNum:
                          pendingImportQueue.parsed.dettaglioPageNum,
                        totalPages: pendingImportQueue.parsed.totalPages,
                      }
                    : {}),
                  reparaciones: pendingImportQueue.parsed.reparaciones,
                  ivaIgnorado: pendingImportQueue.parsed.ivaIgnorado,
                  lineasIgnoradas: pendingImportQueue.parsed.lineasIgnoradas,
                  warnings: pendingImportQueue.parsed.warnings,
                  batchIndex: pendingImportQueue.index,
                  batchTotal: pendingImportQueue.parsed.modulos.length,
                }
              : null
          }
          isSaving={isSavingModal}
          saveError={modalError}
          onClose={() => {
            if (isSavingModal) return;
            setModalState(null);
            setPendingImportQueue(null);
          }}
          onSave={handleSaveModal}
        />
      )}

      {/* Move Line Modal */}
      {moveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[130] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
                Trasladar módulo {moveTarget.codigo}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Hoja origen: <strong className="font-mono text-zinc-800 dark:text-zinc-200">{moveTarget.linea}</strong>
              </p>
            </div>

            {moveError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{moveError}</span>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Línea / Hoja destino
                </label>
                <button
                  type="button"
                  onClick={() => setMoveUseCustom((prev) => !prev)}
                  className="text-[11px] font-semibold text-[#8C5A32] hover:underline dark:text-[#D59B69] cursor-pointer"
                >
                  {moveUseCustom ? 'Elegir existente' : '+ Nueva línea'}
                </button>
              </div>
              {moveUseCustom ? (
                <input
                  type="text"
                  value={moveCustomLinea}
                  onChange={(e) => setMoveCustomLinea(e.target.value)}
                  placeholder="Ej. BIJOU_LPL"
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              ) : (
                <select
                  value={moveDestinoSelect}
                  onChange={(e) => setMoveDestinoSelect(e.target.value)}
                  className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {lineas
                    .filter((l) => l !== moveTarget.linea)
                    .map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                </select>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isMoving}
                onClick={() => setMoveTarget(null)}
                className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isMoving}
                onClick={() => void handleConfirmMove()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#8C5A32] disabled:opacity-50 dark:bg-[#C68B59] dark:text-zinc-950 cursor-pointer"
              >
                {isMoving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                )}
                <span>Trasladar</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[130] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <h2 className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100">
              Eliminar módulo {deleteTarget.codigo}
            </h2>
            <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              Se eliminará permanentemente de la hoja <strong className="font-mono text-zinc-800 dark:text-zinc-200">{deleteTarget.linea}</strong> en COSTO_MODULACION y se registrará en BITACORA.
            </p>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Eliminar</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Quick Family Reassign / Remove Modal */}
      {familyTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="costo-family-modal-title"
          className="fixed inset-0 z-[135] flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-[1px] dark:bg-black/70"
        >
          <div className="w-full max-w-xl space-y-4 rounded-2xl border border-[#DCDAD3] bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2
                  id="costo-family-modal-title"
                  className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100"
                >
                  Cambiar familia — {familyTarget.codigo}
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {familyTarget.familiaNombre
                    ? `Actualmente en: "${familyTarget.familiaNombre}"`
                    : 'Actualmente es un módulo independiente.'}
                </p>
              </div>
              <button
                type="button"
                disabled={isSavingFamily}
                onClick={() => setFamilyTarget(null)}
                aria-label="Cerrar modal de familia"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {familyModalError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{familyModalError}</span>
              </div>
            )}

            <div>
              <label
                htmlFor="costo-quick-categoria"
                className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400"
              >
                Categoría del módulo
              </label>
              <select
                id="costo-quick-categoria"
                value={familyModalCategoria}
                onChange={(e) =>
                  setFamilyModalCategoria(
                    normalizeCategoriaModulo(e.target.value)
                  )
                }
                className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs font-medium text-zinc-900 focus:border-cyan-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              >
                {CATEGORIA_MODULO_OPTIONS.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <CostoFamiliaPickerSection
              value={familyModalPicker}
              onChange={setFamilyModalPicker}
              existingFamilias={existingFamilias}
              currentModuleImageUrl={familyTarget.imagenUrl}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {familyTarget.familiaId ? (
                <button
                  type="button"
                  disabled={isSavingFamily}
                  onClick={() => void handleConfirmFamilyChange(true)}
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-300 cursor-pointer"
                >
                  Quitar de familia
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSavingFamily}
                  onClick={() => setFamilyTarget(null)}
                  className="rounded-lg border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSavingFamily}
                  onClick={() => void handleConfirmFamilyChange(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-800 disabled:opacity-50 dark:bg-cyan-500 dark:text-zinc-950 cursor-pointer"
                >
                  {isSavingFamily && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  <span>Guardar familia</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Google Drive Folder Browser Modal */}
      <CostoModulacionDriveBrowserModal
        isOpen={isDriveBrowserOpen}
        onClose={() => setIsDriveBrowserOpen(false)}
        onImported={({
          modulos: importedModulos,
          sourceFileName,
          folderImages,
        }) => {
          setIsDriveBrowserOpen(false);
          if (importedModulos.length === 0) return;
          setPendingImportFolderImages(folderImages);
          setPendingImportQueue({
            parsed: {
              modulos: importedModulos,
              catalogo: '',
              pedido: '',
              lineaDetectada: importedModulos[0].linea,
              detectedEncoding: 'xlsx',
              importeNetoRiepilogo: importedModulos[0].importeNeto,
              lineasIgnoradas: 0,
              ivaIgnorado: false,
              reparaciones: [],
              warnings: [],
              sourceFileName,
            },
            index: 0,
          });
          setModalError(null);
          setModalState({
            mode: 'import',
            modulo: importedModulos[0],
          });
        }}
      />

      {/* Desktop Hover Image Preview (non-clipped fixed overlay) */}
      {hoverPreview && !previewImage && (
        <div
          style={{ left: hoverPreview.x, top: hoverPreview.y }}
          className="pointer-events-none fixed z-[140] hidden w-64 overflow-hidden rounded-xl border border-[#DCDAD3] bg-white p-2 shadow-2xl lg:block dark:border-zinc-700 dark:bg-zinc-900"
        >
          <div className="flex h-56 w-full items-center justify-center rounded-lg bg-[#FAF9F6] dark:bg-zinc-950">
            <ResilientImage
              src={hoverPreview.url}
              alt={hoverPreview.codigo}
              className="h-full w-full object-contain p-1"
              fallback={<ImageIcon className="h-8 w-8 text-zinc-300" />}
            />
          </div>
          <p className="mt-1.5 text-center font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-200">
            {hoverPreview.codigo}
          </p>
        </div>
      )}

      {/* Click-to-zoom Image Lightbox Modal */}
      {previewImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Vista previa de ${previewImage.codigo}`}
          onClick={() => setPreviewImage(null)}
          className="fixed inset-0 z-[150] flex items-center justify-center bg-zinc-950/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-[#DCDAD3] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#ECEAE3] px-4 py-3 dark:border-zinc-800">
              <div className="min-w-0">
                <p className="font-mono text-sm font-bold text-zinc-900 dark:text-zinc-100">
                  {previewImage.codigo}
                </p>
                {previewImage.dimensiones && (
                  <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                    {previewImage.dimensiones}
                  </p>
                )}
                <p className="truncate text-xs text-zinc-600 dark:text-zinc-300">
                  {previewImage.descripcion}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Cerrar vista previa"
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex min-h-[280px] flex-1 items-center justify-center bg-[#FAF9F6] p-4 dark:bg-zinc-950">
              <ResilientImage
                src={previewImage.url}
                alt={previewImage.codigo}
                className="max-h-[68vh] w-full object-contain"
                fallback={<ImageIcon className="h-12 w-12 text-zinc-300" />}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
