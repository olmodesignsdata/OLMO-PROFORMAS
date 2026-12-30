import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileUp,
  Image as ImageIcon,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ProductLineItem } from '../types/proforma';
import {
  DriveFolderImageEntry,
  matchDriveImagesToRecords,
} from '../utils/driveFolderImages';
import {
  computeRowSaleTotalUsd,
  convertExtractedRowsToProformaItems,
  exportExtractedRowsToXlsx,
  ExtractedProformaRow,
  extractPagesWithGemini,
  extractThirdPartyProformaLines,
  LoadedPdfContext,
  loadPdfForExtraction,
  matchImagesFromPdfByCode,
  PageExtractionDiagnostic,
  PdfExtractionProgress,
  reimportAdjustedXlsx,
  renderPdfPageThumbnail,
  validatePageRange,
} from '../utils/thirdPartyProformaExtractor';
import { matchUploadedImagesToItems } from '../utils/imageCodeMatcher';
import {
  BulkFinishAssignPanel,
  BulkFinishScope,
} from './BulkFinishAssignPanel';
import { ThirdPartyDriveBrowser } from './ThirdPartyDriveBrowser';

interface OtrosWorkspaceProps {
  onBackToHub: () => void;
  onNotify: (text: string, isError?: boolean) => void;
  onSendItemsToProforma?: (items: ProductLineItem[], sourceLabel: string) => void;
  webhookUrl?: string;
  secretToken?: string;
}

function readFileAsCompactDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagen no válida.'));
      img.onload = () => {
        const maxDim = 720;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function formatUsd(val: number): string {
  const num = Number.isFinite(val) ? val : 0;
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function OtrosWorkspace({
  onBackToHub,
  onNotify,
  onSendItemsToProforma,
  webhookUrl,
  secretToken,
}: OtrosWorkspaceProps) {
  const [activeTool, setActiveTool] = useState<'hub' | 'extractor'>('hub');
  const [pdfCtx, setPdfCtx] = useState<LoadedPdfContext | null>(null);
  const [fromPageInput, setFromPageInput] = useState<string>('1');
  const [toPageInput, setToPageInput] = useState<string>('1');
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isRunningGemini, setIsRunningGemini] = useState(false);
  const [isMatchingImages, setIsMatchingImages] = useState(false);
  const [progress, setProgress] = useState<PdfExtractionProgress | null>(null);
  const [rows, setRows] = useState<ExtractedProformaRow[]>([]);
  const [diagnostics, setDiagnostics] = useState<PageExtractionDiagnostic[]>([]);
  const [showDiagnostics, setShowDiagnostics] = useState(true);
  const [hasExtractedOnce, setHasExtractedOnce] = useState(false);
  const [globalMarginInput, setGlobalMarginInput] = useState<string>('0');
  const [driveEntries, setDriveEntries] = useState<DriveFolderImageEntry[]>([]);
  const [driveMissingCodes, setDriveMissingCodes] = useState<string[]>([]);
  const [driveLinkMessage, setDriveLinkMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [reimportedItems, setReimportedItems] = useState<{
    items: ProductLineItem[];
    ignoredCount: number;
    sheetName?: string;
    fileName: string;
    embeddedImagesCount: number;
    skuFallbackMatchedCount: number;
    warnings: string[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [geminiAlert, setGeminiAlert] = useState<string | null>(null);
  const [previewThumb, setPreviewThumb] = useState<{
    url: string;
    title: string;
  } | null>(null);

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const xlsxInputRef = useRef<HTMLInputElement | null>(null);
  const rowImageInputRef = useRef<HTMLInputElement | null>(null);
  const reimportRowImgInputRef = useRef<HTMLInputElement | null>(null);
  const reimportTargetItemIdRef = useRef<string | null>(null);
  const reimportBatchImgInputRef = useRef<HTMLInputElement | null>(null);
  const reimportFolderImgInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImageRowIdRef = useRef<string | null>(null);

  const rangeValidation = useMemo(() => {
    if (!pdfCtx) return null;
    return validatePageRange(fromPageInput, toPageInput, pdfCtx.totalPages);
  }, [pdfCtx, fromPageInput, toPageInput]);

  const activeRange = rangeValidation?.ok ? rangeValidation : null;

  useEffect(() => {
    if (!pdfCtx) return;
    let cancelled = false;
    const total = pdfCtx.totalPages;
    const maxThumbs = Math.min(total, 24);
    const pagesToLoad: number[] = [];
    for (let p = 1; p <= maxThumbs; p++) {
      if (!thumbnails[p]) pagesToLoad.push(p);
    }
    if (pagesToLoad.length === 0) return;

    void (async () => {
      for (const p of pagesToLoad) {
        if (cancelled) break;
        try {
          const url = await renderPdfPageThumbnail(pdfCtx.pdfDoc, p, 160, 0.65);
          if (!cancelled && url) {
            setThumbnails((prev) => (prev[p] ? prev : { ...prev, [p]: url }));
          }
        } catch {
          // ignore thumbnail failures for individual pages
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfCtx, thumbnails]);

  const handlePdfUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setGeminiAlert(null);
    setIsLoadingPdf(true);
    setRows([]);
    setDiagnostics([]);
    setHasExtractedOnce(false);
    setThumbnails({});
    setReimportedItems(null);
    try {
      const ctx = await loadPdfForExtraction(file);
      setPdfCtx(ctx);
      setFromPageInput('1');
      setToPageInput(String(ctx.totalPages));
      onNotify(`PDF cargado: ${ctx.fileName} (${ctx.totalPages} páginas).`);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo leer el archivo PDF.';
      setErrorMsg(msg);
      onNotify(msg, true);
    } finally {
      setIsLoadingPdf(false);
    }
  };

  const handleExtract = async () => {
    if (!pdfCtx) return;
    const validation = validatePageRange(fromPageInput, toPageInput, pdfCtx.totalPages);
    if (!validation.ok) {
      setErrorMsg(validation.error);
      onNotify(validation.error, true);
      return;
    }

    const { from: start, to: end } = validation;
    setFromPageInput(String(start));
    setToPageInput(String(end));
    setErrorMsg(null);
    setGeminiAlert(null);
    setIsExtracting(true);
    setShowDiagnostics(true);
    setHasExtractedOnce(true);
    setProgress({
      current: 0,
      total: end - start + 1,
      message: `Iniciando lectura (pág. ${start} a ${end})...`,
    });

    try {
      const result = await extractThirdPartyProformaLines(
        pdfCtx.pdfDoc,
        start,
        end,
        (p) => setProgress(p),
        { autoGeminiFallback: true }
      );
      setRows(result.rows);
      setDiagnostics(result.diagnostics);

      if (result.geminiError) {
        setGeminiAlert(result.geminiError);
      }

      if (result.rows.length === 0) {
        setErrorMsg(
'No se detectaron partidas en el rango seleccionado. Revisa el diagnóstico por página, usa el respaldo con Gemini o agrega filas manualmente.'
        );
      } else {
        const reviewCount = result.rows.filter((r) => r.needsReview).length;
        const gemNote =
          result.geminiPagesUsed.length > 0
            ? ` (${result.geminiPagesUsed.length} pág. con respaldo Gemini)`
            : '';
        const revNote =
          reviewCount > 0 ? ` · ${reviewCount} fila(s) marcadas para revisión` : '';
        onNotify(`Se extrajeron ${result.rows.length} línea(s)${gemNote}${revNote}.`);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error al procesar el PDF.';
      setErrorMsg(msg);
      onNotify(msg, true);
    } finally {
      setIsExtracting(false);
      setProgress(null);
    }
  };

  const handleRunGeminiOnPages = async (targetPages: number[]) => {
    if (!pdfCtx || targetPages.length === 0) return;
    setIsRunningGemini(true);
    setGeminiAlert(null);
    setErrorMsg(null);
    setProgress({
      current: 0,
      total: Math.ceil(targetPages.length / 2),
      message: `Preparando ${targetPages.length} página(s) para respaldo Gemini...`,
    });

    try {
      const defaultAmbiente = rows[rows.length - 1]?.ambiente || 'General';
      const gemRes = await extractPagesWithGemini(
        pdfCtx.pdfDoc,
        targetPages,
        defaultAmbiente,
        (p) => setProgress(p)
      );

      if (gemRes.error) {
        setGeminiAlert(gemRes.error);
      }

      const successPages = new Set<number>();
      gemRes.perPageCount.forEach((cnt, p) => {
        if (cnt > 0) successPages.add(p);
      });

      if (gemRes.rows.length > 0) {
        setRows((prev) =>
          [...prev.filter((r) => !successPages.has(r.paginaOrigen)), ...gemRes.rows].sort(
            (a, b) => a.paginaOrigen - b.paginaOrigen
          )
        );
      }

      setDiagnostics((prev) =>
        prev.map((d) => {
          if (!gemRes.perPageCount.has(d.pageNum)) return d;
          const cnt = gemRes.perPageCount.get(d.pageNum) ?? 0;
          if (cnt > 0) {
            return {
              ...d,
              candidateCount: cnt,
              source: 'gemini',
              status: 'gemini_ok',
              note: `Extraído con respaldo Gemini (${cnt} ítem${cnt === 1 ? '' : 's'})`,
            };
          }
          if (gemRes.error) {
            return {
              ...d,
              status: 'gemini_error',
              note: 'Error al ejecutar respaldo Gemini',
            };
          }
          return {
            ...d,
            note: 'Revisada con Gemini (0 ítems cotizados)',
          };
        })
      );

      if (gemRes.rows.length > 0) {
        onNotify(
`Respaldo Gemini completado: ${gemRes.rows.length} línea(s) en ${successPages.size} página(s).`
        );
      } else if (!gemRes.error) {
        onNotify('Gemini revisó las páginas seleccionadas y no encontró partidas cotizadas.');
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error al ejecutar respaldo Gemini.';
      setGeminiAlert(msg);
      onNotify(msg, true);
    } finally {
      setIsRunningGemini(false);
      setProgress(null);
    }
  };

  const handleMatchImages = async () => {
    if (!pdfCtx || rows.length === 0) return;
    setIsMatchingImages(true);
    setErrorMsg(null);
    setProgress({
      current: 0,
      total: 1,
      message: 'Buscando códigos en el resto del PDF...',
    });
    const exFrom = activeRange?.from ?? 1;
    const exTo = activeRange?.to ?? pdfCtx.totalPages;
    try {
      const res = await matchImagesFromPdfByCode(
        pdfCtx.pdfDoc,
        rows,
        exFrom,
        exTo,
        (p) => setProgress(p)
      );
      setRows(res.updatedRows);
      onNotify(
        res.matchedCount > 0
          ? `Se emparejaron ${res.matchedCount} imagen(es) en ${res.scannedPages} página(s).`
          : `No se encontraron coincidencias nuevas en las ${res.scannedPages} páginas revisadas.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Error al emparejar imágenes.';
      setErrorMsg(msg);
      onNotify(msg, true);
    } finally {
      setIsMatchingImages(false);
      setProgress(null);
    }
  };

  const handleRowImageFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const rowId = pendingImageRowIdRef.current;
    pendingImageRowIdRef.current = null;
    if (!file || !rowId) return;
    try {
      const dataUrl = await readFileAsCompactDataUrl(file);
      setRows((prev) =>
        prev.map((r) =>
          r.id === rowId ? { ...r, imagenUrl: dataUrl, imagenRef: file.name } : r
        )
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo cargar la imagen.',
        true
      );
    }
  };

  const updateRow = (id: string, patch: Partial<ExtractedProformaRow>) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next: ExtractedProformaRow = { ...r, ...patch };
        if (
          r.needsReview &&
          (patch.precioListaUsd !== undefined || patch.cantidad !== undefined) &&
          next.precioListaUsd > 0 &&
          next.cantidad > 0 &&
          /precio|cantidad/i.test(r.reviewReason || '') &&
          !/m[uú]ltiples|solo total|c[oó]digo/i.test(r.reviewReason || '')
        ) {
          next.needsReview = false;
          next.reviewReason = undefined;
        }
        return next;
      })
    );
  };

  const markRowReviewed = (id: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, needsReview: false, reviewReason: undefined } : r
      )
    );
  };

  const addEmptyRow = () => {
    const defaultPage = activeRange?.from ?? 1;
    setRows((prev) => [
      ...prev,
      {
        id: `ext-manual-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        ambiente: prev[prev.length - 1]?.ambiente || 'General',
        codigo: '',
        descripcion: '',
        acabado: '',
        cantidad: 1,
        precioListaUsd: 0,
        paginaOrigen: defaultPage,
        margenPct: Number(globalMarginInput) || 0,
        fleteUsd: 0,
        otrosUsd: 0,
        needsReview: false,
        source: 'manual',
      },
    ]);
  };

  const applyGlobalMargin = () => {
    const margin = Number(globalMarginInput);
    if (!Number.isFinite(margin)) return;
    setRows((prev) => prev.map((r) => ({ ...r, margenPct: margin })));
    onNotify(`Margen global de ${margin}% aplicado a todas las filas.`);
  };

  const handleExportXlsx = () => {
    if (rows.length === 0) {
      onNotify('No hay filas para exportar.', true);
      return;
    }
    try {
      exportExtractedRowsToXlsx(rows, pdfCtx?.fileName);
      onNotify('Archivo Excel (.xlsx) descargado con fórmulas editables.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al exportar Excel.',
        true
      );
    }
  };

  const handleReimportXlsx = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const result = await reimportAdjustedXlsx(file);
      const withImg = result.items.filter((it) => Boolean(it.imagen?.trim())).length;
      setReimportedItems({
        items: result.items,
        ignoredCount: result.ignoredCount,
        sheetName: result.sheetNameUsed,
        fileName: file.name,
        embeddedImagesCount: result.embeddedImagesCount,
        skuFallbackMatchedCount: result.skuFallbackMatchedCount,
        warnings: result.warnings,
      });
      onNotify(
`Excel leído: ${result.items.length} línea(s), ${withImg} con imagen.`
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo leer el archivo Excel.';
      setErrorMsg(msg);
      onNotify(msg, true);
    }
  };

  const handleReimportRowImageChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetId = reimportTargetItemIdRef.current;
    reimportTargetItemIdRef.current = null;
    if (!file || !targetId) return;
    try {
      const dataUrl = await readFileAsCompactDataUrl(file);
      setReimportedItems((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((it) =>
                it.id === targetId ? { ...it, imagen: dataUrl } : it
              ),
            }
          : prev
      );
      onNotify('Imagen actualizada en la fila.');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo leer la imagen.',
        true
      );
    }
  };

  const handleReimportBatchImagesMatch = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    e.target.value = '';
    if (!files || files.length === 0 || !reimportedItems) return;
    try {
      const res = await matchUploadedImagesToItems(files, reimportedItems.items, {
        overwriteExisting: true,
      });
      setReimportedItems((prev) =>
        prev ? { ...prev, items: res.updatedItems } : prev
      );
      onNotify(
`Emparejado listo: ${res.matchedProductCount} imagen(es) de producto y ${res.matchedFinishCount} de acabado asignadas.`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudieron emparejar las imágenes.',
        true
      );
    }
  };

  const handleLinkDriveFolderImages = (payload: {
    imagesByKey: Record<string, string>;
    entries: DriveFolderImageEntry[];
    folderId: string;
    folderName: string;
  }) => {
    setDriveEntries(payload.entries);
    setDriveMissingCodes([]);

    if (rows.length > 0) {
      const report = matchDriveImagesToRecords(
        rows,
        payload.imagesByKey,
        (r) => r.codigo,
        (r, url) => ({ ...r, imagenUrl: url, imagenRef: url })
      );
      setRows(report.updatedRows);
      setDriveMissingCodes(report.missingCodes);
      const summaryText =
        report.missingCodes.length > 0
          ? `${report.matchedCount} imagen(es) vinculada(s) desde "${payload.folderName}" (${payload.entries.length} archivo(s)). Faltaron ${report.missingCodes.length} código(s).`
          : `Todas las partidas coincidieron: ${report.matchedCount} imagen(es) vinculada(s) desde "${payload.folderName}".`;
      setDriveLinkMessage({ ok: true, text: summaryText });
      onNotify(summaryText);
    } else {
      const summaryText = `Carpeta "${payload.folderName}" lista (${payload.entries.length} imagen(es)).`;
      setDriveLinkMessage({ ok: true, text: summaryText });
      onNotify(summaryText);
    }
  };

  const handleApplyBulkFinish = (params: {
    acabado: string;
    acabadoImagen: string;
    scope: BulkFinishScope;
  }) => {
    let affected = 0;
    setRows((prev) =>
      prev.map((row) => {
        const matches =
          params.scope === 'all'
            ? true
            : params.scope === 'has_finish_text'
              ? Boolean(row.acabado.trim())
              : selectedRowIds.has(row.id);
        if (!matches) return row;
        affected += 1;
        return {
          ...row,
          ...(params.acabado ? { acabado: params.acabado } : {}),
          ...(params.acabadoImagen ? { acabadoImagen: params.acabadoImagen } : {}),
        };
      })
    );
    if (affected > 0) {
      onNotify(`Acabado aplicado a ${affected} fila(s).`);
    } else {
      onNotify('Ninguna fila cumplió el alcance seleccionado.', true);
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allRowsSelected =
    rows.length > 0 && rows.every((r) => selectedRowIds.has(r.id));

  const toggleSelectAllRows = () => {
    if (allRowsSelected) {
      setSelectedRowIds(new Set());
    } else {
      setSelectedRowIds(new Set(rows.map((r) => r.id)));
    }
  };

  const selectedVisibleCount = useMemo(
    () => rows.filter((r) => selectedRowIds.has(r.id)).length,
    [rows, selectedRowIds]
  );

  const withFinishTextCount = useMemo(
    () => rows.filter((r) => Boolean(r.acabado.trim())).length,
    [rows]
  );

  const totals = useMemo(() => {
    let totalQty = 0;
    let totalProveedor = 0;
    let totalVenta = 0;
    let reviewCount = 0;
    for (const r of rows) {
      const qty = Math.max(0, Number(r.cantidad) || 0);
      totalQty += qty;
      totalProveedor += qty * Math.max(0, Number(r.precioListaUsd) || 0);
      totalVenta += computeRowSaleTotalUsd(r);
      if (r.needsReview) reviewCount += 1;
    }
    return { totalQty, totalProveedor, totalVenta, reviewCount };
  }, [rows]);

  const diagSummary = useMemo(() => {
    const zeroPages = diagnostics
      .filter((d) => d.candidateCount === 0 || d.status === 'gemini_error')
      .map((d) => d.pageNum);
    const lowTextCount = diagnostics.filter((d) => d.lowText).length;
    const geminiOkCount = diagnostics.filter((d) => d.status === 'gemini_ok').length;
    const totalChars = diagnostics.reduce((s, d) => s + d.charCount, 0);
    return { zeroPages, lowTextCount, geminiOkCount, totalChars };
  }, [diagnostics]);

  const busy =
    isLoadingPdf ||
    isExtracting ||
    isRunningGemini ||
    isMatchingImages;

  if (activeTool === 'hub') {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4 dark:border-zinc-800">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToHub}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F3F4F6] cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Inicio</span>
            </button>
            <h1 className="font-display text-xl font-semibold text-[#171717] dark:text-zinc-100">
              Otros
            </h1>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <button
            type="button"
            onClick={() => setActiveTool('extractor')}
            className="group flex h-full flex-col justify-between rounded-lg border border-[#E5E7EB] bg-white p-5 text-left transition-colors hover:border-[#3F4D36] hover:bg-[#F3F4F6]/60 cursor-pointer dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-[#9AB089]"
          >
            <div className="space-y-3">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#E5E7EB] bg-[#F3F4F6] text-[#3F4D36] dark:border-zinc-700 dark:bg-zinc-800 dark:text-[#9AB089]">
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-[#171717] dark:text-zinc-100">
                  Extractor de proformas de terceros
                </h2>
                <p className="text-xs leading-relaxed text-[#5F6368] dark:text-zinc-400">
                  Procesa PDFs por rango, vincula imágenes desde Drive o Excel y envía las partidas a Proformas.
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-between border-t border-[#E5E7EB] pt-3 text-xs font-medium text-[#3F4D36] dark:border-zinc-800 dark:text-[#9AB089]">
              <span>Abrir herramienta</span>
              <span aria-hidden="true">→</span>
            </div>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 py-2">
      {/* Hidden inputs */}
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => void handlePdfUpload(e)}
        className="hidden"
      />
      <input
        ref={xlsxInputRef}
        type="file"
        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
        onChange={(e) => void handleReimportXlsx(e)}
        className="hidden"
      />
      <input
        ref={rowImageInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleRowImageFileChange(e)}
        className="hidden"
      />
      <input
        ref={reimportRowImgInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleReimportRowImageChange(e)}
        className="hidden"
      />
      <input
        ref={reimportBatchImgInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => void handleReimportBatchImagesMatch(e)}
        className="hidden"
      />
      <input
        ref={reimportFolderImgInputRef}
        type="file"
        accept="image/*"
        multiple
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => void handleReimportBatchImagesMatch(e)}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-3 dark:border-zinc-800">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setActiveTool('hub')}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F3F4F6] cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Otros</span>
          </button>
          <h1 className="font-display text-lg font-semibold text-[#171717] dark:text-zinc-100">
            Extractor de proformas de terceros
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addEmptyRow}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Agregar fila manual</span>
          </button>

          <button
            type="button"
            onClick={() => xlsxInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
            <span>Reimportar Excel ajustado</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-600 hover:text-red-900 dark:text-red-300 cursor-pointer"
            aria-label="Cerrar alerta"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {geminiAlert && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-[#E5E7EB] bg-[#F3F4F6] px-4 py-2.5 text-xs text-[#171717] dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-gray-200"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{geminiAlert}</span>
          </div>
          <button
            type="button"
            onClick={() => setGeminiAlert(null)}
            className="text-[#5F6368] hover:text-[#171717] dark:text-gray-300 cursor-pointer"
            aria-label="Cerrar aviso"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Reimported Excel ready banner & preview table */}
      {reimportedItems && (() => {
        const withImgCount = reimportedItems.items.filter((it) =>
          Boolean(it.imagen?.trim())
        ).length;
        return (
          <div className="space-y-3 rounded-lg border border-[#3F4D36]/40 bg-[#F2F4EF] px-4 py-3 text-xs text-zinc-900 dark:border-[#9AB089]/50 dark:bg-[#1E241A] dark:text-zinc-100">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Excel reimportado: {reimportedItems.fileName} ({reimportedItems.items.length} línea(s) · {withImgCount} con imagen)
                </p>
                <p className="text-zinc-600 dark:text-zinc-300">
                  Hoja: {reimportedItems.sheetName || '—'}
                  {reimportedItems.embeddedImagesCount > 0
                    ? ` · ${reimportedItems.embeddedImagesCount} anclada(s)`
                    : ''}
                  {reimportedItems.skuFallbackMatchedCount > 0
                    ? ` · ${reimportedItems.skuFallbackMatchedCount} por respaldo SKU`
                    : ''}
                  {reimportedItems.ignoredCount > 0
                    ? ` · ${reimportedItems.ignoredCount} fila(s) omitidas`
                    : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => reimportBatchImgInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Emparejar imágenes</span>
                </button>
                <button
                  type="button"
                  onClick={() => reimportFolderImgInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Carpeta por código</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReimportedItems(null)}
                  className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  Descartar
                </button>
                {onSendItemsToProforma && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendItemsToProforma(
                        reimportedItems.items,
`Excel ajustado (${reimportedItems.fileName})`
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#3F4D36] px-3.5 py-1.5 font-medium text-white hover:bg-[#313c2a] cursor-pointer dark:bg-[#9AB089] dark:text-zinc-950"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Exportar a Proformas</span>
                  </button>
                )}
              </div>
            </div>

            {reimportedItems.warnings.length > 0 && (
              <p className="rounded border border-[#E5E7EB] bg-[#F3F4F6] px-2.5 py-1.5 text-[11px] text-[#171717] dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-gray-200">
                {reimportedItems.warnings.join(' ')}
              </p>
            )}

            <div className="max-h-72 overflow-auto rounded-md border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
              <table className="w-full text-left text-[11px] tabular-nums">
                <thead className="sticky top-0 bg-zinc-50 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  <tr>
                    <th className="px-2 py-1.5 font-semibold">#</th>
                    <th className="px-2 py-1.5 font-semibold">Imagen</th>
                    <th className="px-2 py-1.5 font-semibold">Espacio</th>
                    <th className="px-2 py-1.5 font-semibold">Código</th>
                    <th className="px-2 py-1.5 font-semibold">Acabado</th>
                    <th className="px-2 py-1.5 font-semibold">Descripción</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Cant.</th>
                    <th className="px-2 py-1.5 text-right font-semibold">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {reimportedItems.items.map((it, idx) => (
                    <tr key={it.id}>
                      <td className="px-2 py-1.5 text-zinc-500">{idx + 1}</td>
                      <td className="px-2 py-1.5">
                        <div className="flex items-center gap-1.5">
                          {it.imagen ? (
                            <img
                              src={it.imagen}
                              alt={it.producto}
                              className="h-9 w-9 rounded border border-zinc-200 bg-white object-contain dark:border-zinc-700"
                            />
                          ) : (
                            <span className="inline-flex h-9 w-9 items-center justify-center rounded border border-dashed border-zinc-300 text-[9px] text-zinc-400 dark:border-zinc-700">
                              Sin
                            </span>
                          )}
                          <div className="flex flex-col gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                reimportTargetItemIdRef.current = it.id;
                                reimportRowImgInputRef.current?.click();
                              }}
                              className="text-[10px] font-medium text-[#3F4D36] hover:underline cursor-pointer dark:text-[#9AB089]"
                            >
                              {it.imagen ? 'Cambiar' : 'Subir'}
                            </button>
                            {it.imagen && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReimportedItems((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          items: prev.items.map((r) =>
                                            r.id === it.id
                                              ? { ...r, imagen: undefined }
                                              : r
                                          ),
                                        }
                                      : prev
                                  )
                                }
                                className="text-[10px] text-red-600 hover:underline cursor-pointer dark:text-red-400"
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-zinc-600 dark:text-zinc-300">
                        {it.espacio || '—'}
                      </td>
                      <td className="px-2 py-1.5 font-medium text-zinc-900 dark:text-zinc-100">
                        {it.producto}
                      </td>
                      <td className="px-2 py-1.5 text-zinc-600 dark:text-zinc-300">
                        <div className="flex items-center gap-1">
                          {it.acabadoImagen && (
                            <img
                              src={it.acabadoImagen}
                              alt={it.acabado || 'Acabado'}
                              className="h-4 w-4 rounded-xs border border-zinc-200 object-cover"
                            />
                          )}
                          <span>{it.acabado || '—'}</span>
                        </div>
                      </td>
                      <td className="max-w-xs truncate px-2 py-1.5 text-zinc-600 dark:text-zinc-300">
                        {it.descripcion || '—'}
                      </td>
                      <td className="px-2 py-1.5 text-right">{it.cantidad}</td>
                      <td className="px-2 py-1.5 text-right font-medium">
                        {formatUsd(it.valor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Step 1: PDF upload, page range & quick thumbnail preview */}
      <section className="space-y-4 rounded-lg border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => pdfInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              {isLoadingPdf ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileUp className="h-4 w-4 text-zinc-500" aria-hidden="true" />
              )}
              <span>{pdfCtx ? 'Cambiar PDF' : 'Subir PDF'}</span>
            </button>

            {pdfCtx && (
              <div className="text-xs text-zinc-700 dark:text-zinc-300">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {pdfCtx.fileName}
                </span>{' '}
                <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                  ({pdfCtx.totalPages} {pdfCtx.totalPages === 1 ? 'página' : 'páginas'})
                </span>
              </div>
            )}
          </div>

          {pdfCtx && (
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                <span>Desde:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Página inicial"
                  placeholder="02"
                  value={fromPageInput}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^\d]/g, '').slice(0, 4);
                    setFromPageInput(cleaned);
                  }}
                  onBlur={() => {
                    const parsed = Number.parseInt(fromPageInput, 10);
                    if (Number.isFinite(parsed) && parsed >= 1) {
                      setFromPageInput(String(Math.min(parsed, pdfCtx.totalPages)));
                    }
                  }}
                  className={`w-16 rounded-md border bg-white px-2 py-1 text-center text-xs font-medium tabular-nums text-zinc-900 focus:outline-none dark:bg-zinc-800 dark:text-zinc-100 ${
                    rangeValidation && !rangeValidation.ok
                      ? 'border-red-400 focus:border-red-500 dark:border-red-700'
                      : 'border-zinc-300 focus:border-[#3F4D36] dark:border-zinc-700 dark:focus:border-[#9AB089]'
                  }`}
                />
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                <span>Hasta:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Página final"
                  placeholder={String(pdfCtx.totalPages)}
                  value={toPageInput}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/[^\d]/g, '').slice(0, 4);
                    setToPageInput(cleaned);
                  }}
                  onBlur={() => {
                    const parsed = Number.parseInt(toPageInput, 10);
                    if (Number.isFinite(parsed) && parsed >= 1) {
                      setToPageInput(String(Math.min(parsed, pdfCtx.totalPages)));
                    }
                  }}
                  className={`w-16 rounded-md border bg-white px-2 py-1 text-center text-xs font-medium tabular-nums text-zinc-900 focus:outline-none dark:bg-zinc-800 dark:text-zinc-100 ${
                    rangeValidation && !rangeValidation.ok
                      ? 'border-red-400 focus:border-red-500 dark:border-red-700'
                      : 'border-zinc-300 focus:border-[#3F4D36] dark:border-zinc-700 dark:focus:border-[#9AB089]'
                  }`}
                />
              </label>

              <button
                type="button"
                disabled={busy || Boolean(rangeValidation && !rangeValidation.ok)}
                onClick={() => void handleExtract()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#3F4D36] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#313c2a] disabled:opacity-50 cursor-pointer dark:bg-[#9AB089] dark:text-zinc-950"
              >
                {isExtracting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{isExtracting ? 'Extrayendo...' : 'Extraer líneas'}</span>
              </button>
            </div>
          )}
        </div>

        {pdfCtx && rangeValidation && !rangeValidation.ok && (
          <p className="text-xs font-medium text-red-600 dark:text-red-400">
            {rangeValidation.error}
          </p>
        )}

        {progress && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
              <span>{progress.message}</span>
              <span className="tabular-nums">
                {progress.current} / {progress.total}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-[#3F4D36] transition-all dark:bg-[#9AB089]"
                style={{
                  width: `${Math.min(100, Math.round((progress.current / Math.max(1, progress.total)) * 100))}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Quick page thumbnail preview strip */}
        {pdfCtx && (
          <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
              <span>
                Vista previa rápida de páginas (clic para fijar rango: en verde las páginas incluidas; acepta &ldquo;2&rdquo; o &ldquo;02&rdquo;)
              </span>
              {pdfCtx.totalPages > 24 && (
                <span>Mostrando primeras 24 de {pdfCtx.totalPages}</span>
              )}
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-2">
              {Array.from({ length: Math.min(pdfCtx.totalPages, 24) }, (_, idx) => {
                const pageNum = idx + 1;
                const inRange = activeRange
                  ? pageNum >= activeRange.from && pageNum <= activeRange.to
                  : false;
                const thumb = thumbnails[pageNum];
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => {
                      const curFrom = activeRange?.from ?? 1;
                      const curTo = activeRange?.to ?? pdfCtx.totalPages;
                      if (pageNum < curFrom) {
                        setFromPageInput(String(pageNum));
                      } else if (pageNum > curTo) {
                        setToPageInput(String(pageNum));
                      } else if (pageNum === curFrom && pageNum < curTo) {
                        setFromPageInput(String(Math.min(curTo, pageNum + 1)));
                      } else if (pageNum === curTo && pageNum > curFrom) {
                        setToPageInput(String(Math.max(curFrom, pageNum - 1)));
                      }
                    }}
                    className={`group flex w-24 shrink-0 flex-col overflow-hidden rounded-md border-2 bg-zinc-50 text-left transition-colors cursor-pointer dark:bg-zinc-950 ${
                      inRange
                        ? 'border-[#3F4D36] dark:border-[#9AB089]'
                        : 'border-zinc-200 opacity-60 hover:opacity-100 dark:border-zinc-700'
                    }`}
                  >
                    <div className="flex h-28 items-center justify-center overflow-hidden bg-white p-1">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={`Página ${pageNum}`}
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
                      )}
                    </div>
                    <div
                      className={`px-1.5 py-0.5 text-center text-[11px] font-medium tabular-nums ${
                        inRange
                          ? 'bg-[#3F4D36] text-white dark:bg-[#9AB089] dark:text-zinc-950'
                          : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                      }`}
                    >
                      Pág. {pageNum}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Per-page diagnostic panel */}
      {diagnostics.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <button
              type="button"
              onClick={() => setShowDiagnostics((prev) => !prev)}
              className="flex flex-wrap items-center gap-3 text-left text-xs cursor-pointer"
            >
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                Diagnóstico por página ({diagnostics.length})
              </span>
              <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                {diagSummary.totalChars.toLocaleString('en-US')} caract. extraídos con pdf.js
              </span>
              {diagSummary.lowTextCount > 0 && (
                <span className="text-[#5F6368] dark:text-[#9AB089]">
                  {diagSummary.lowTextCount} con poco texto
                </span>
              )}
              {diagSummary.geminiOkCount > 0 && (
                <span className="text-[#3F4D36] dark:text-[#9AB089]">
                  {diagSummary.geminiOkCount} resuelta(s) con Gemini
                </span>
              )}
              {showDiagnostics ? (
                <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </button>

            {pdfCtx && diagSummary.zeroPages.length > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRunGeminiOnPages(diagSummary.zeroPages)}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                {isRunningGemini ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3 w-3 text-[#3F4D36] dark:text-[#9AB089]" aria-hidden="true" />
                )}
                <span>
                  Reintentar con Gemini ({diagSummary.zeroPages.length} pág. sin ítems)
                </span>
              </button>
            )}
          </div>

          {showDiagnostics && (
            <div className="max-h-56 overflow-auto border-t border-zinc-200 dark:border-zinc-800">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-zinc-50 text-[11px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                  <tr>
                    <th className="w-20 px-4 py-1.5">Pág.</th>
                    <th className="w-28 px-3 py-1.5 text-right">Caracteres</th>
                    <th className="w-28 px-3 py-1.5 text-right">Candidatos</th>
                    <th className="w-24 px-3 py-1.5">Origen</th>
                    <th className="px-3 py-1.5">Estado / Nota</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {diagnostics.map((d) => {
                    const rowTone =
                      d.status === 'gemini_error'
                        ? 'bg-red-50/60 dark:bg-red-950/20'
                        : d.status === 'low_text'
                          ? 'bg-[#F3F4F6] dark:bg-zinc-800/80'
                          : '';
                    return (
                      <tr key={d.pageNum} className={rowTone}>
                        <td className="px-4 py-1.5 font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
                          {d.pageNum}
                        </td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                          {d.charCount}
                        </td>
                        <td className="px-3 py-1.5 text-right font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
                          {d.candidateCount}
                        </td>
                        <td className="px-3 py-1.5 text-zinc-600 dark:text-zinc-400">
                          {d.source === 'gemini'
                            ? 'Gemini'
                            : d.source === 'pdfjs'
                              ? 'pdf.js'
                              : '—'}
                        </td>
                        <td className="px-3 py-1.5 text-zinc-600 dark:text-zinc-300">
                          {d.status === 'ok' && (
                            <span className="text-[#3F4D36] dark:text-[#9AB089]">OK</span>
                          )}
                          {d.status === 'gemini_ok' && (
                            <span className="font-medium text-[#3F4D36] dark:text-[#9AB089]">
                              {d.note}
                            </span>
                          )}
                          {d.status === 'low_text' && (
                            <span className="text-[#171717] dark:text-gray-300">
                              {d.note || 'Poco texto útil'}
                            </span>
                          )}
                          {d.status === 'gemini_error' && (
                            <span className="text-red-700 dark:text-red-400">
                              {d.note || 'Error en respaldo Gemini'}
                            </span>
                          )}
                          {d.status === 'empty' && (
                            <span className="text-zinc-500 dark:text-zinc-400">
                              {d.note || 'Sin candidatos'}
                            </span>
                          )}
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

      {/* Empty state when extraction ran with 0 rows (always keeps manual row + Gemini retry accessible) */}
      {rows.length === 0 && hasExtractedOnce && !busy && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-zinc-300 bg-white px-5 py-6 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
          <div className="space-y-1">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              El rango procesado no arrojó partidas automáticas.
            </p>
            <p>
              Puedes ajustar el rango, ejecutar el respaldo visual con Gemini o agregar filas manualmente para armar tu Excel.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pdfCtx && activeRange && (
              <button
                type="button"
                onClick={() => {
                  const pages: number[] = [];
                  for (let p = activeRange.from; p <= activeRange.to; p++) pages.push(p);
                  void handleRunGeminiOnPages(pages);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3.5 py-2 font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#3F4D36] dark:text-[#9AB089]" aria-hidden="true" />
                <span>Extraer rango con Gemini</span>
              </button>
            )}
            <button
              type="button"
              onClick={addEmptyRow}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#3F4D36] px-3.5 py-2 font-medium text-white hover:bg-[#313c2a] cursor-pointer dark:bg-[#9AB089] dark:text-zinc-950"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Agregar fila manual</span>
            </button>
          </div>
        </section>
      )}

      {/* Steps 2-4: Verification table, image matching & XLSX export */}
      {rows.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || !pdfCtx}
                onClick={() => void handleMatchImages()}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                {isMatchingImages ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <ImageIcon className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                )}
                <span>Buscar imágenes por código</span>
              </button>

              <button
                type="button"
                onClick={addEmptyRow}
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Agregar fila manual</span>
              </button>

              <div className="flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 dark:border-zinc-700 dark:bg-zinc-800/70">
                <span className="text-xs text-zinc-600 dark:text-zinc-400">
                  Margen %:
                </span>
                <input
                  type="number"
                  step="1"
                  value={globalMarginInput}
                  onChange={(e) => setGlobalMarginInput(e.target.value)}
                  className="w-14 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-right text-xs tabular-nums text-zinc-900 focus:border-[#3F4D36] focus:outline-none dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={applyGlobalMargin}
                  className="rounded px-2 py-0.5 text-xs font-medium text-[#3F4D36] hover:bg-zinc-200/70 cursor-pointer dark:text-[#9AB089] dark:hover:bg-zinc-700"
                >
                  Aplicar
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportXlsx}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#3F4D36] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#313c2a] cursor-pointer dark:bg-[#9AB089] dark:text-zinc-950"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exportar Excel (.xlsx)</span>
              </button>

              {onSendItemsToProforma && (
                <button
                  type="button"
                  onClick={() => {
                    const items = convertExtractedRowsToProformaItems(rows);
                    onSendItemsToProforma(
                      items,
`Extractor PDF (${pdfCtx?.fileName || 'terceros'})`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Exportar a Proformas</span>
                </button>
              )}
            </div>
          </div>

          {/* Google Drive folder browser (BASE_DE_DATOS_TERCEROS) + bulk finish assignment */}
          <div className="space-y-2.5 border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <ThirdPartyDriveBrowser
              webhookUrl={webhookUrl}
              secretToken={secretToken}
              onFolderLoaded={setDriveEntries}
              onLinkFolderImages={handleLinkDriveFolderImages}
              disableLinkButton={rows.length === 0}
            />

            {driveLinkMessage && (
              <p
                className={`rounded-md border px-3 py-1.5 text-xs ${
                  driveLinkMessage.ok
                    ? 'border-[#3F4D36]/30 bg-[#F2F4EF] text-[#2c3625] dark:border-[#9AB089]/40 dark:bg-[#1E241A] dark:text-[#dbe5d3]'
                    : 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200'
                }`}
              >
                {driveLinkMessage.text}
              </p>
            )}

            {driveMissingCodes.length > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-[#E5E7EB] bg-[#F3F4F6] px-3 py-2 text-xs text-[#171717] dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-gray-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="font-semibold">
                    Códigos sin imagen en la carpeta de Drive ({driveMissingCodes.length}):
                  </p>
                  <p className="break-words text-[11px] leading-relaxed">
                    {driveMissingCodes.join(', ')}
                  </p>
                </div>
              </div>
            )}

            <BulkFinishAssignPanel
              totalCount={rows.length}
              selectedCount={selectedVisibleCount}
              withFinishTextCount={withFinishTextCount}
              driveEntries={driveEntries}
              onApply={handleApplyBulkFinish}
            />
          </div>

          {/* Summary bar */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-300">
            <span>
              Filas: <strong className="tabular-nums text-zinc-900 dark:text-zinc-100">{rows.length}</strong>
            </span>
            <span>
              Unidades: <strong className="tabular-nums text-zinc-900 dark:text-zinc-100">{totals.totalQty}</strong>
            </span>
            <span>
              Lista proveedor: <strong className="tabular-nums text-zinc-900 dark:text-zinc-100">${formatUsd(totals.totalProveedor)}</strong>
            </span>
            <span>
              Venta proyectada: <strong className="tabular-nums text-[#3F4D36] dark:text-[#9AB089]">${formatUsd(totals.totalVenta)}</strong>
            </span>
            {totals.reviewCount > 0 && (
              <span className="inline-flex items-center gap-1 font-medium text-[#171717] dark:text-gray-300">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{totals.reviewCount} por revisar</span>
              </span>
            )}
          </div>

          {/* Editable verification table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1200px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-[11px] font-semibold text-zinc-600 dark:border-zinc-800 dark:bg-zinc-800/40 dark:text-zinc-400">
                  <th className="w-8 px-2 py-2 text-center">
                    <input
                      type="checkbox"
                      checked={allRowsSelected}
                      onChange={toggleSelectAllRows}
                      aria-label="Seleccionar todas las filas"
                      className="h-3.5 w-3.5 rounded border-zinc-300 accent-[#3F4D36] cursor-pointer"
                    />
                  </th>
                  <th className="w-20 px-2.5 py-2">Imagen</th>
                  <th className="w-28 px-2 py-2">Ambiente</th>
                  <th className="w-36 px-2 py-2">Código</th>
                  <th className="min-w-[210px] px-2 py-2">Descripción</th>
                  <th className="w-40 px-2 py-2">Acabado</th>
                  <th className="w-16 px-2 py-2 text-right">Cant.</th>
                  <th className="w-28 px-2 py-2 text-right">Lista USD</th>
                  <th className="w-20 px-2 py-2 text-right">Margen %</th>
                  <th className="w-20 px-2 py-2 text-right">Flete</th>
                  <th className="w-20 px-2 py-2 text-right">Otros</th>
                  <th className="w-28 px-2 py-2 text-right">Venta USD</th>
                  <th className="w-14 px-2 py-2 text-center">Pág.</th>
                  <th className="w-16 px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {rows.map((row) => {
                  const saleTotal = computeRowSaleTotalUsd(row);
                  const isReview = Boolean(row.needsReview);
                  const isRowSelected = selectedRowIds.has(row.id);
                  const inputBase =
'w-full rounded border border-transparent bg-transparent px-1.5 py-1 text-xs text-zinc-900 hover:border-zinc-200 focus:border-[#3F4D36] focus:bg-white focus:outline-none dark:text-zinc-100 dark:hover:border-zinc-700 dark:focus:border-[#9AB089] dark:focus:bg-zinc-900';
                  return (
                    <tr
                      key={row.id}
                      className={`align-top ${
                        isReview
                          ? 'bg-[#F3F4F6] hover:bg-[#F3F4F6] dark:bg-zinc-800/80 dark:hover:bg-amber-950/45'
                          : isRowSelected
                            ? 'bg-[#F2F4EF]/70 dark:bg-[#1E241A]/50'
                            : 'hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30'
                      }`}
                    >
                      <td className="px-2 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isRowSelected}
                          onChange={() => toggleSelectRow(row.id)}
                          aria-label={`Seleccionar fila ${row.codigo || row.id}`}
                          className="h-3.5 w-3.5 rounded border-zinc-300 accent-[#3F4D36] cursor-pointer"
                        />
                      </td>
                      <td className="px-2.5 py-2">
                        <div className="flex flex-col items-center gap-1">
                          {row.imagenUrl ? (
                            <div className="relative group h-12 w-14 overflow-hidden rounded border border-zinc-200 bg-white dark:border-zinc-700">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewThumb({
                                    url: row.imagenUrl!,
                                    title: `${row.codigo} · ${row.imagenRef || ''}`,
                                  })
                                }
                                className="h-full w-full cursor-zoom-in"
                              >
                                <img
                                  src={row.imagenUrl}
                                  alt={row.codigo}
                                  className="h-full w-full object-contain"
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(row.id, {
                                    imagenUrl: undefined,
                                    imagenRef: undefined,
                                  })
                                }
                                aria-label={`Quitar imagen de ${row.codigo}`}
                                className="absolute right-0.5 top-0.5 hidden rounded bg-white/90 p-0.5 text-red-600 group-hover:block cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                pendingImageRowIdRef.current = row.id;
                                rowImageInputRef.current?.click();
                              }}
                              title="Asignar imagen"
                              className="flex h-12 w-14 items-center justify-center rounded border border-dashed border-zinc-300 text-zinc-400 hover:border-[#3F4D36] hover:text-[#3F4D36] cursor-pointer dark:border-zinc-700 dark:hover:border-[#9AB089]"
                            >
                              <Upload className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {row.imagenUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                pendingImageRowIdRef.current = row.id;
                                rowImageInputRef.current?.click();
                              }}
                              className="text-[10px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200 cursor-pointer"
                            >
                              Cambiar
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="text"
                          value={row.ambiente}
                          onChange={(e) =>
                            updateRow(row.id, { ambiente: e.target.value })
                          }
                          className={inputBase}
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="text"
                          value={row.codigo}
                          onChange={(e) =>
                            updateRow(row.id, { codigo: e.target.value })
                          }
                          className={`${inputBase} font-medium tabular-nums`}
                        />
                        {isReview && (
                          <p className="mt-0.5 flex items-start gap-1 px-1.5 text-[10px] leading-tight text-[#171717] dark:text-gray-300">
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{row.reviewReason || 'Revisar precio o cantidad'}</span>
                          </p>
                        )}
                        {!isReview && row.source === 'gemini' && (
                          <p className="mt-0.5 px-1.5 text-[10px] text-[#3F4D36] dark:text-[#9AB089]">
                            Gemini
                          </p>
                        )}
                      </td>
                      <td className="px-1.5 py-2">
                        <textarea
                          rows={2}
                          value={row.descripcion}
                          onChange={(e) =>
                            updateRow(row.id, { descripcion: e.target.value })
                          }
                          className={`${inputBase} resize-y`}
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <div className="flex items-center gap-1.5">
                          {row.acabadoImagen && (
                            <div className="relative group h-6 w-6 shrink-0 overflow-hidden rounded border border-zinc-200 bg-white dark:border-zinc-700">
                              <img
                                src={row.acabadoImagen}
                                alt={row.acabado || 'Acabado'}
                                className="h-full w-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(row.id, { acabadoImagen: undefined })
                                }
                                title="Quitar imagen de acabado"
                                aria-label="Quitar imagen de acabado"
                                className="absolute inset-0 hidden items-center justify-center bg-black/50 text-white group-hover:flex cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                          <input
                            type="text"
                            value={row.acabado}
                            onChange={(e) =>
                              updateRow(row.id, { acabado: e.target.value })
                            }
                            placeholder="—"
                            className={inputBase}
                          />
                        </div>
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={row.cantidad}
                          onChange={(e) =>
                            updateRow(row.id, {
                              cantidad: Number(e.target.value) || 0,
                            })
                          }
                          className={`${inputBase} text-right tabular-nums`}
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.precioListaUsd}
                          onChange={(e) =>
                            updateRow(row.id, {
                              precioListaUsd: Number(e.target.value) || 0,
                            })
                          }
                          className={`${inputBase} text-right tabular-nums ${
                            row.precioListaUsd <= 0
                              ? 'border-amber-400 bg-white/80 dark:border-amber-600'
                              : ''
                          }`}
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="number"
                          step="0.5"
                          value={row.margenPct}
                          onChange={(e) =>
                            updateRow(row.id, {
                              margenPct: Number(e.target.value) || 0,
                            })
                          }
                          className={`${inputBase} text-right tabular-nums`}
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.fleteUsd}
                          onChange={(e) =>
                            updateRow(row.id, {
                              fleteUsd: Number(e.target.value) || 0,
                            })
                          }
                          className={`${inputBase} text-right tabular-nums`}
                        />
                      </td>
                      <td className="px-1.5 py-2">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={row.otrosUsd}
                          onChange={(e) =>
                            updateRow(row.id, {
                              otrosUsd: Number(e.target.value) || 0,
                            })
                          }
                          className={`${inputBase} text-right tabular-nums`}
                        />
                      </td>
                      <td className="px-2.5 py-3 text-right font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                        ${formatUsd(saleTotal)}
                      </td>
                      <td className="px-2 py-3 text-center tabular-nums text-zinc-500 dark:text-zinc-400">
                        {row.paginaOrigen}
                      </td>
                      <td className="px-1.5 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-0.5">
                          {isReview && (
                            <button
                              type="button"
                              onClick={() => markRowReviewed(row.id)}
                              title="Marcar fila como revisada"
                              aria-label={`Marcar fila ${row.codigo} como revisada`}
                              className="rounded p-1 text-[#5F6368] hover:bg-amber-200/70 hover:text-[#171717] cursor-pointer dark:text-gray-300 dark:hover:bg-amber-900/50"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setRows((prev) => prev.filter((r) => r.id !== row.id))
                            }
                            aria-label={`Eliminar fila ${row.codigo}`}
                            className="rounded p-1 text-zinc-400 hover:bg-red-50 hover:text-red-600 cursor-pointer dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Zoom modal for matched image */}
      {previewThumb && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewThumb(null)}
          className="no-print fixed inset-0 z-[130] flex items-center justify-center bg-zinc-900/60 p-4 backdrop-blur-[1px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] max-w-4xl flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-2.5 dark:border-zinc-800">
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {previewThumb.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewThumb(null)}
                className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 cursor-pointer dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                aria-label="Cerrar vista ampliada"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-auto p-4">
              <img
                src={previewThumb.url}
                alt={previewThumb.title}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
