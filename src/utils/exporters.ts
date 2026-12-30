import jsPDF from 'jspdf';
import autoTable, { CellInput } from 'jspdf-autotable';
import {
  DEFAULT_OLMO_MAIN_LOGO,
  getProformaTypeMeta,
  resolveShowProductImageColumn,
  resolveTerminosBlocks,
} from '../data/defaults';
import {
  ComputedTotals,
  DocumentTranslationOptions,
  LogoAsset,
  ProformaData,
  VisualReferenceItem,
} from '../types/proforma';
import {
  formatDateForDocument,
  getPreviewDocLabels,
  getTranslatedProformaForDocument,
} from './documentTranslator';
import {
  buildPdfFileName,
  computeProductCellMergeMap,
  computeSpaceSubtotals,
  formatCurrencyInlineLabel,
  formatMoney,
  formatProformaNumberLabel,
  getCompanyHeaderLines,
  getConsecutiveSpaceRuns,
  getFooterLogoDimensionsMm,
  getProductItemImageLayout,
  getProductItemImages,
  getVisualReferenceBoxHeightPx,
  getVisualReferenceWidthPct,
  hasAnyItemSpace,
  isProformaDraft,
  isVisualReferenceActive,
  normalizeSpreadsheetParagraphs,
  normalizeVisualReferenceFitMode,
  packVisualReferenceRows,
  resolveFooterLogosForData,
  resolveShowAcabadoColumn,
  resolveShowSpaceSubtotals,
  resolveTableColumnWidths,
} from './formatters';
import {
  rasterizeImageSrcForPdf,
  rasterizeLogoForPdf,
  rasterizeVisualRefForPdf,
  RasterizedPdfLogo,
} from './logoUtils';

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: {
    finalY: number;
  };
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportProformaToJSON(data: ProformaData, totals: ComputedTotals): void {
  const payload = {
    exportadoEn: new Date().toISOString(),
    proforma: data,
    resumenTotales: totals,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(
    blob,
    buildPdfFileName(
      data.consecutivo,
      data.clientProject.proyecto,
      'json',
      data.clientProject.cliente,
      isProformaDraft(data),
      data.draftCode,
      data.proformaType
    )
  );
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportProformaToCSV(data: ProformaData, totals: ComputedTotals): void {
  const proformaType = data.proformaType ?? 'mobiliario';
  const typeMeta = getProformaTypeMeta(proformaType);
  const showImageColumn = resolveShowProductImageColumn(data);
  const showAcabadoColumn = resolveShowAcabadoColumn(data);
  const hasSpaces = hasAnyItemSpace(data.items);
  const showSpaceSubtotals = resolveShowSpaceSubtotals(data);
  const spaceRuns = hasSpaces ? getConsecutiveSpaceRuns(data.items) : [];

  const firstHeader =
    proformaType === 'griferia'
      ? 'CÓDIGO PRODUCTO'
      : proformaType === 'cielos_pisos'
        ? 'ESPACIO'
        : 'PRODUCTO';
  const descHeader =
    proformaType === 'cielos_pisos' ? 'ACABADO' : 'DESCRIPCIÓN';

  const itemHeaders: string[] = ['ÍTEM', firstHeader];
  if (showImageColumn) itemHeaders.push('IMAGEN');
  if (showAcabadoColumn) itemHeaders.push('ACABADO');
  itemHeaders.push(descHeader, 'CANTIDAD', 'UNIDAD', 'VALOR');

  const rows: Array<Array<string | number>> = [
    ['PROFORMA Nº', formatProformaNumberLabel(data, '')],
    ['TIPO DE PROFORMA', typeMeta.label],
    ['EMPRESA', data.company.razonSocial],
    ['CLIENTE', data.clientProject.cliente],
    ['CONTACTO', data.clientProject.contacto],
    ['TELÉFONO', data.clientProject.telefono],
    ['CORREO', data.clientProject.correo],
    ['UBICACIÓN', data.clientProject.ubicacion],
    ['PROYECTO', data.clientProject.proyecto],
    ['FECHA', data.clientProject.fecha],
    ['VALIDEZ', data.clientProject.validez],
    ['MONEDA', data.clientProject.moneda],
    [],
    itemHeaders,
  ];

  const csvMergeMap = computeProductCellMergeMap(data.items);
  data.items.forEach((item, idx) => {
    const startRun = spaceRuns.find((r) => r.startIndex === idx);
    if (startRun) {
      rows.push([`ESPACIO: ${startRun.label}`]);
    }
    const rowM = csvMergeMap[idx];
    const unitLabel =
      item.unidad?.trim() ||
      (proformaType === 'cielos_pisos' ? 'm²' : 'und(s)');
    const prodText = rowM?.producto.isMergedChild ? '' : item.producto;
    const descText = rowM?.descripcion.isMergedChild ? '' : item.descripcion;
    const qtyCell = rowM?.cantidad.isMergedChild ? '' : item.cantidad;
    const unitCell = rowM?.cantidad.isMergedChild ? '' : unitLabel;
    const valCell = rowM?.valor.isMergedChild ? '' : item.valor.toFixed(2);
    const imgText = rowM?.imagen.isMergedChild
      ? ''
      : getProductItemImages(item)
          .map((src) => (src.startsWith('data:') ? 'Imagen cargada' : src))
          .join(' | ');
    const acabadoText = rowM?.acabado.isMergedChild
      ? ''
      : (item.acabado?.trim() || (item.acabadoImagen ? 'Muestra cargada' : ''));
    const csvRow: Array<string | number> = [idx + 1, prodText];
    if (showImageColumn) csvRow.push(imgText);
    if (showAcabadoColumn) csvRow.push(acabadoText);
    csvRow.push(descText, qtyCell, unitCell, valCell);
    rows.push(csvRow);

    const endRun = spaceRuns.find((r) => r.endIndex === idx);
    if (endRun && showSpaceSubtotals) {
      const padCount = Math.max(0, itemHeaders.length - 2);
      rows.push([
        `Subtotal ${endRun.label}`,
        ...Array<string>(padCount).fill(''),
        endRun.subtotal.toFixed(2),
      ]);
    }
  });

  rows.push([]);
  rows.push([
    proformaType === 'cielos_pisos' ? 'TOTAL m²' : 'TOTAL UNIDADES',
    totals.unidadResumen,
  ]);
  rows.push(['VALOR DE PRODUCTO (SUBTOTAL)', totals.subtotal.toFixed(2)]);
  rows.push([`IMPUESTO DE VENTA (${data.taxRate}%)`, totals.impuesto.toFixed(2)]);
  rows.push([
    `TOTAL (${formatCurrencyInlineLabel(data.clientProject.moneda)})`,
    totals.total.toFixed(2),
  ]);

  rows.push([]);
  rows.push(['DESGLOSE DE PAGOS', 'PORCENTAJE (%)', 'MONTO']);
  totals.paymentRows
    .filter((p) => p.porcentaje > 0)
    .forEach((p) => {
      rows.push([p.concepto, `${p.porcentaje}%`, p.monto.toFixed(2)]);
    });

  const csvContent = rows
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n');

  // UTF-8 BOM para compatibilidad directa con Microsoft Excel en español
  const blob = new Blob(['\uFEFF' + csvContent], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(
    blob,
    buildPdfFileName(
      data.consecutivo,
      data.clientProject.proyecto,
      'csv',
      data.clientProject.cliente,
      isProformaDraft(data),
      data.draftCode,
      data.proformaType
    )
  );
}

function fitLogoInBox(
  naturalW: number,
  naturalH: number,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  const safeW = Math.max(1, naturalW);
  const safeH = Math.max(1, naturalH);
  const scale = Math.min(maxW / safeW, maxH / safeH);
  return {
    w: safeW * scale,
    h: safeH * scale,
  };
}

export interface PdfGenerationResult {
  skippedExternalImages: number;
  fileName: string;
  canceled?: boolean;
  pdfBlob?: Blob;
}

export async function savePdfBlobLocally(
  pdfBlob: Blob,
  fileName: string
): Promise<{ canceled?: boolean }> {
  const cleanName = fileName.trim().toLowerCase().endsWith('.pdf')
    ? fileName.trim()
    : `${fileName.trim() || 'Proforma'}.pdf`;

  const pickerWindow = window as Window & {
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
      types?: Array<{
        description?: string;
        accept: Record<string, string[]>;
      }>;
    }) => Promise<{
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }>;
  };

  if (typeof pickerWindow.showSaveFilePicker === 'function') {
    try {
      const fileHandle = await pickerWindow.showSaveFilePicker({
        suggestedName: cleanName,
        types: [
          {
            description: 'Documento PDF',
            accept: { 'application/pdf': ['.pdf'] },
          },
        ],
      });
      const writable = await fileHandle.createWritable();
      await writable.write(pdfBlob);
      await writable.close();
      return { canceled: false };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { canceled: true };
      }
      triggerDownload(pdfBlob, cleanName);
      return { canceled: false };
    }
  }

  triggerDownload(pdfBlob, cleanName);
  return { canceled: false };
}

export async function generateProformaPDF(
  rawData: ProformaData,
  rawTotals: ComputedTotals,
  mainLogo: LogoAsset | null = DEFAULT_OLMO_MAIN_LOGO,
  footerLogos: Array<LogoAsset | null> = [],
  translationOptions?: DocumentTranslationOptions,
  options?: { skipLocalDownload?: boolean }
): Promise<PdfGenerationResult> {
  const { data, totals, isEnglish } = getTranslatedProformaForDocument(
    rawData,
    rawTotals,
    translationOptions
  );
  const proformaType = data.proformaType ?? 'mobiliario';
  const showImageColumn = resolveShowProductImageColumn(data);
  const showAcabadoColumn = resolveShowAcabadoColumn(data);
  const hasSpaces = hasAnyItemSpace(data.items);
  const showSpaceSubtotals = resolveShowSpaceSubtotals(data);
  const spaceRuns = hasSpaces ? getConsecutiveSpaceRuns(data.items) : [];
  const spaceSubtotals = hasSpaces ? computeSpaceSubtotals(data.items) : [];
  const docLabels = getPreviewDocLabels(
    proformaType,
    translationOptions,
    showImageColumn,
    showAcabadoColumn
  );

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  }) as JsPdfWithAutoTable;

  const pageWidth = doc.internal.pageSize.getWidth(); // 215.9mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 279.4mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const charcoal: [number, number, number] = [24, 24, 27];
  const headerSlate: [number, number, number] = [39, 39, 42];
  const mutedText: [number, number, number] = [82, 82, 91];
  const lightBorder: [number, number, number] = [228, 228, 231];
  const subtleBg: [number, number, number] = [247, 246, 243];
  const accentBronze: [number, number, number] = [140, 90, 50];

  let skippedExternalImages = 0;

  const effectiveMainLogo = mainLogo?.dataUrl ? mainLogo : DEFAULT_OLMO_MAIN_LOGO;
  const customMainRaster = await rasterizeLogoForPdf(effectiveMainLogo);
  if (!customMainRaster && !effectiveMainLogo.dataUrl.startsWith('data:')) {
    skippedExternalImages++;
  }
  const isDefaultMainLogo =
    effectiveMainLogo.dataUrl === DEFAULT_OLMO_MAIN_LOGO.dataUrl;
  const rasterMainLogo =
    customMainRaster ??
    (isDefaultMainLogo ? null : await rasterizeLogoForPdf(DEFAULT_OLMO_MAIN_LOGO));

  const loadedFooterAssets = resolveFooterLogosForData(data, footerLogos);
  const rasterFooterEntries = (
    await Promise.all(
      loadedFooterAssets.map(async (asset) => {
        const raster = await rasterizeLogoForPdf(asset);
        if (!raster && !asset.dataUrl.startsWith('data:')) {
          skippedExternalImages++;
        }
        return raster ? { asset, raster } : null;
      })
    )
  ).filter(
    (item): item is { asset: LogoAsset; raster: RasterizedPdfLogo } =>
      item !== null
  );

  const itemMergeMap = computeProductCellMergeMap(data.items);

  const rasterItemImagesList: Array<RasterizedPdfLogo[]> = showImageColumn
    ? await Promise.all(
        data.items.map(async (item, idx) => {
          if (itemMergeMap[idx]?.imagen.isMergedChild) return [];
          const imgSources = getProductItemImages(item);
          if (imgSources.length === 0) return [];
          const loaded = await Promise.all(
            imgSources.map(async (imgSrc) => {
              const raster = await rasterizeImageSrcForPdf(imgSrc);
              if (!raster && !imgSrc.startsWith('data:')) {
                skippedExternalImages++;
              }
              return raster;
            })
          );
          return loaded.filter((r): r is RasterizedPdfLogo => r !== null);
        })
      )
    : [];

  const rasterizeCircularFinishForPdf = async (
    src: string
  ): Promise<RasterizedPdfLogo | null> => {
    const base = await rasterizeImageSrcForPdf(src);
    if (!base) return null;
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('finish img'));
        el.src = base.dataUrl;
      });
      const size = 140;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return base;

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      // object-fit: cover centered crop
      const natW = img.naturalWidth || base.width || size;
      const natH = img.naturalHeight || base.height || size;
      const scale = Math.max(size / natW, size / natH);
      const drawW = natW * scale;
      const drawH = natH * scale;
      const dx = (size - drawW) / 2;
      const dy = (size - drawH) / 2;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, dx, dy, drawW, drawH);
      ctx.restore();

      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#E4E4E7';
      ctx.lineWidth = 3;
      ctx.stroke();

      return {
        dataUrl: canvas.toDataURL('image/png'),
        width: size,
        height: size,
      };
    } catch {
      return base;
    }
  };

  const rasterFinishImagesList: Array<RasterizedPdfLogo | null> = showAcabadoColumn
    ? await Promise.all(
        data.items.map(async (item, idx) => {
          if (itemMergeMap[idx]?.acabado.isMergedChild) return null;
          const finishSrc = item.acabadoImagen?.trim() ?? '';
          if (!finishSrc) return null;
          return rasterizeCircularFinishForPdf(finishSrc);
        })
      )
    : [];

  const gridGapMm = 5;
  const imgPadMm = 3;
  const loadedVisualRefs = [...(data.visualReferences ?? [])]
    .filter((ref) => isVisualReferenceActive(ref))
    .sort((a, b) => a.slotIndex - b.slotIndex);
  const packedVisualSourceRows = packVisualReferenceRows(loadedVisualRefs);

  interface PreparedPdfVisualRef {
    item: VisualReferenceItem;
    raster: RasterizedPdfLogo | null;
    fallbackLabel: string;
    caption: string;
    cardW: number;
    imgBoxH: number;
  }

  const preparedVisualRows: PreparedPdfVisualRef[][] = [];
  for (const row of packedVisualSourceRows) {
    const totalRowPct = row.reduce(
      (acc, r) => acc + getVisualReferenceWidthPct(r),
      0
    );
    const usableW = contentWidth - gridGapMm * Math.max(0, row.length - 1);
    const preparedRow = await Promise.all(
      row.map(async (ref) => {
        const rawPct = getVisualReferenceWidthPct(ref);
        const effectivePct =
          totalRowPct > 100 ? (rawPct / totalRowPct) * 100 : rawPct;
        const cardW = Math.max(30, (usableW * effectivePct) / 100);
        const imgBoxH = Math.max(
          24,
          Math.min(
            105,
            Math.round(getVisualReferenceBoxHeightPx(ref) * (50 / 204) * 10) /
              10
          )
        );
        const targetAspectRatio = Math.max(
          0.3,
          (cardW - imgPadMm * 2) / imgBoxH
        );
        const rawSrc = ref.imageDataUrl?.trim() ?? '';
        const raster =
          rawSrc && !ref.missingImage
            ? await rasterizeVisualRefForPdf({
                src: rawSrc,
                rotation: ref.rotation,
                fitMode: normalizeVisualReferenceFitMode(ref.fitMode),
                cropZoom: ref.cropZoom,
                cropX: ref.cropX,
                cropY: ref.cropY,
                targetAspectRatio,
              })
            : null;
        if (!raster && rawSrc && !rawSrc.startsWith('data:')) {
          skippedExternalImages++;
        }
        return {
          item: ref,
          raster,
          fallbackLabel: (ref.caption.trim() || ref.name?.trim() || '').trim(),
          caption: ref.caption.trim(),
          cardW,
          imgBoxH,
        };
      })
    );

    if (preparedRow.length > 0) {
      preparedVisualRows.push(preparedRow);
    }
  }

  const footerGapX = 4.5;
  const footerGapY = 2.2;
  const footerRows: Array<{
    items: Array<{ dataUrl: string; w: number; h: number }>;
    rowH: number;
  }> = [];
  let currentFooterRow: Array<{ dataUrl: string; w: number; h: number }> = [];
  let currentFooterRowW = 0;
  let currentFooterRowH = 0;

  rasterFooterEntries.forEach(({ asset, raster }) => {
    const dims = getFooterLogoDimensionsMm(asset);
    const fitted = fitLogoInBox(
      raster.width,
      raster.height,
      Math.min(contentWidth, dims.maxW),
      dims.maxH
    );
    const neededW =
      currentFooterRow.length > 0 ? fitted.w + footerGapX : fitted.w;
    if (
      currentFooterRow.length > 0 &&
      currentFooterRowW + neededW > contentWidth
    ) {
      footerRows.push({ items: currentFooterRow, rowH: currentFooterRowH });
      currentFooterRow = [{ dataUrl: raster.dataUrl, w: fitted.w, h: fitted.h }];
      currentFooterRowW = fitted.w;
      currentFooterRowH = fitted.h;
    } else {
      currentFooterRow.push({
        dataUrl: raster.dataUrl,
        w: fitted.w,
        h: fitted.h,
      });
      currentFooterRowW += neededW;
      currentFooterRowH = Math.max(currentFooterRowH, fitted.h);
    }
  });
  if (currentFooterRow.length > 0) {
    footerRows.push({ items: currentFooterRow, rowH: currentFooterRowH });
  }

  const hasFooterLogos = footerRows.length > 0;
  const footerLogosBlockH = hasFooterLogos
    ? footerRows.reduce((sum, r) => sum + r.rowH, 0) +
      footerGapY * Math.max(0, footerRows.length - 1)
    : 0;
  const footerBandTopPadding = 1.8;
  const pageNumBandH = 10.5;
  const footerTotalHeightMm = hasFooterLogos
    ? footerBandTopPadding + footerLogosBlockH + pageNumBandH
    : 13.5;
  const bottomReservedMm = hasFooterLogos
    ? Math.max(26, Math.ceil(footerTotalHeightMm + 4.5))
    : 20;

  const isDraftDoc = isProformaDraft(data);
  const draftDisplayLabel = formatProformaNumberLabel(data);
  const pdfNumberBadge = isDraftDoc
    ? draftDisplayLabel.toUpperCase()
    : `${docLabels.numberPrefix} ${data.consecutivo}`;
  const pdfProformaLabel = isDraftDoc
    ? `PROFORMA ${draftDisplayLabel.toUpperCase()}`
    : `PROFORMA ${docLabels.numberPrefix} ${data.consecutivo}`;
  const pdfFooterProformaLabel = isDraftDoc
    ? `Proforma ${draftDisplayLabel}`
    : `Proforma ${docLabels.numberPrefix} ${data.consecutivo}`;

  const drawContinuationHeader = (subtitle: string) => {
    let textStartX = margin;
    if (rasterMainLogo) {
      const fitted = fitLogoInBox(
        rasterMainLogo.width,
        rasterMainLogo.height,
        22,
        5.5
      );
      doc.addImage(
        rasterMainLogo.dataUrl,
        'PNG',
        margin,
        14 - fitted.h + 1,
        fitted.w,
        fitted.h,
        undefined,
        'FAST'
      );
      textStartX = margin + fitted.w + 4;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...mutedText);
    doc.text(subtitle, textStartX, 14);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...charcoal);
    doc.text(pdfProformaLabel, pageWidth - margin, 14, {
      align: 'right',
    });

    doc.setDrawColor(...lightBorder);
    doc.setLineWidth(0.35);
    doc.line(margin, 17, pageWidth - margin, 17);
  };

  // ============================================================================
  // PÁGINA 1: ENCABEZADO, CLIENTE/PROYECTO, TABLA DE PRODUCTOS Y TOTALES
  // ============================================================================
  const headerTopY = 14;
  const boxW = 60;
  const boxX = pageWidth - margin - boxW;

  // Logo principal OLMO B.N. fijo arriba a la izquierda
  const mainSlotMaxH = 15;
  const mainSlotMaxW = 48;

  if (rasterMainLogo) {
    const fittedMain = fitLogoInBox(
      rasterMainLogo.width,
      rasterMainLogo.height,
      mainSlotMaxW,
      mainSlotMaxH
    );
    const drawY = headerTopY + (mainSlotMaxH - fittedMain.h) / 2;
    doc.addImage(
      rasterMainLogo.dataUrl,
      'PNG',
      margin,
      drawY,
      fittedMain.w,
      fittedMain.h,
      undefined,
      'FAST'
    );
  }

  const logosBottomY = headerTopY + mainSlotMaxH;

  // Datos de empresa debajo del logo principal
  const companyStartY = logosBottomY + 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...mutedText);
  const companyLines = getCompanyHeaderLines(data.company);
  const companyMaxW = Math.max(60, boxX - margin - 6);

  let companyCursorY = companyStartY;
  companyLines.forEach((line) => {
    const wrapped: string[] = doc.splitTextToSize(line, companyMaxW);
    wrapped.forEach((wLine) => {
      doc.text(wLine, margin, companyCursorY);
      companyCursorY += 3.8;
    });
  });

  const leftBottomY =
    companyCursorY > companyStartY ? companyCursorY - 3.8 : companyStartY;

  // Caja Proforma derecha
  const boxTopY = headerTopY;
  doc.setFillColor(...subtleBg);
  doc.setDrawColor(...lightBorder);
  doc.setLineWidth(0.35);
  doc.roundedRect(boxX, boxTopY, boxW, 29, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...mutedText);
  doc.text(
    isEnglish ? 'PROFORMA QUOTATION' : 'PROFORMA DE COTIZACIÓN',
    boxX + boxW / 2,
    boxTopY + 5.5,
    {
      align: 'center',
    }
  );

  doc.setFont('courier', 'bold');
  doc.setFontSize(isDraftDoc ? 15 : 17);
  doc.setTextColor(...charcoal);
  doc.text(pdfNumberBadge, boxX + boxW / 2, boxTopY + 13, {
    align: 'center',
  });

  doc.setDrawColor(...lightBorder);
  doc.line(boxX + 4, boxTopY + 16, boxX + boxW - 4, boxTopY + 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedText);
  doc.text(
    `${isEnglish ? 'Date' : 'Fecha'}: ${formatDateForDocument(data.clientProject.fecha, translationOptions)}`,
    boxX + 4,
    boxTopY + 20.8
  );
  doc.text(
    `${isEnglish ? 'Validity' : 'Validez'}: ${data.clientProject.validez || (isEnglish ? '15 Days' : '15 Días')}`,
    boxX + 4,
    boxTopY + 24.4
  );
  doc.text(
    `${isEnglish ? 'Currency' : 'Moneda'}: ${data.clientProject.moneda}`,
    boxX + 4,
    boxTopY + 27.8
  );

  const rightBottomY = boxTopY + 29;
  let y = Math.max(leftBottomY + 3.5, rightBottomY + 4);
  doc.setDrawColor(...headerSlate);
  doc.setLineWidth(0.6);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // Datos del Cliente y Proyecto
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...charcoal);
  doc.text(docLabels.clientSectionTitle, margin, y);
  y += 2.5;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: 2.3,
      lineColor: lightBorder,
      lineWidth: 0.25,
      textColor: charcoal,
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 28, fontStyle: 'bold', fillColor: subtleBg, textColor: mutedText },
      1: { cellWidth: 66 },
      2: { cellWidth: 28, fontStyle: 'bold', fillColor: subtleBg, textColor: mutedText },
      3: { cellWidth: contentWidth - 122 },
    },
    body: [
      [
        docLabels.clientLabel,
        data.clientProject.cliente || '—',
        docLabels.projectLabel,
        data.clientProject.proyecto || '—',
      ],
      [
        docLabels.contactLabel,
        data.clientProject.contacto || '—',
        docLabels.locationLabel,
        data.clientProject.ubicacion || '—',
      ],
      [
        isEnglish ? 'Phone' : 'Teléfono',
        data.clientProject.telefono || '—',
        isEnglish ? 'Date' : 'Fecha',
        formatDateForDocument(data.clientProject.fecha, translationOptions),
      ],
      [
        isEnglish ? 'Email' : 'Correo',
        data.clientProject.correo || '—',
        isEnglish ? 'Validity' : 'Validez',
        data.clientProject.validez || (isEnglish ? '15 Days' : '15 Días'),
      ],
    ],
  });

  y = (doc.lastAutoTable?.finalY ?? y + 24) + 6;

  // Tabla de Productos según Tipo de Proforma
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...charcoal);
  doc.text(docLabels.detailHeading, margin, y);
  y += 2.5;

  const colWidths = resolveTableColumnWidths(
    proformaType,
    data.tableColumnWidthsByType,
    showImageColumn,
    showAcabadoColumn
  );
  const colW = (pct: number) => Math.max(6, (contentWidth * pct) / 100);

  const headRow: string[] = ['#', ...docLabels.columnHeaders];
  const totalCols = headRow.length;
  const imgColIndex = showImageColumn ? 2 : -1;
  const acabadoColIndex = showAcabadoColumn ? (showImageColumn ? 3 : 2) : -1;

  const columnStyles: Record<number, Record<string, unknown>> = {};
  let cIdx = 0;
  columnStyles[cIdx++] = {
    cellWidth: colW(colWidths.indexPct),
    halign: 'center',
    textColor: mutedText,
  };
  columnStyles[cIdx++] = {
    cellWidth: colW(colWidths.productoPct),
    fontStyle: 'bold',
  };
  if (showImageColumn) {
    columnStyles[cIdx++] = {
      cellWidth: colW(colWidths.imagenPct),
      halign: 'center',
      valign: 'middle',
    };
  }
  if (showAcabadoColumn) {
    columnStyles[cIdx++] = {
      cellWidth: colW(colWidths.acabadoPct),
      halign: 'center',
      valign: 'middle',
    };
  }
  columnStyles[cIdx++] = { cellWidth: colW(colWidths.descripcionPct) };
  columnStyles[cIdx++] = {
    cellWidth: colW(colWidths.cantidadPct),
    halign: 'right',
  };
  columnStyles[cIdx++] = {
    cellWidth: colW(colWidths.valorPct),
    halign: 'right',
    fontStyle: 'bold',
  };

  const makeSpanCell = (
    content: string,
    rowSpan: number,
    extraStyles?: { halign?: 'left' | 'center' | 'right'; fontStyle?: 'normal' | 'bold' }
  ): CellInput => {
    if (rowSpan > 1) {
      return {
        content,
        rowSpan,
        styles: {
          valign: 'middle',
          ...(extraStyles ?? {}),
        },
      };
    }
    return content;
  };

  const pdfBodyRows: CellInput[][] = [];
  const pdfRowMeta: Array<{ kind: 'header' | 'item' | 'subtotal'; itemIndex?: number }> = [];

  data.items.forEach((item, idx) => {
    const startRun = spaceRuns.find((r) => r.startIndex === idx);
    if (startRun) {
      pdfBodyRows.push([
        {
          content: startRun.label.toUpperCase(),
          colSpan: totalCols,
          styles: {
            fillColor: [242, 244, 240],
            textColor: [63, 77, 54],
            fontStyle: 'bold',
            fontSize: 7.4,
            cellPadding: { top: 1.8, bottom: 1.8, left: 2.5, right: 2.5 },
          },
        },
      ]);
      pdfRowMeta.push({ kind: 'header' });
    }

    const rowM = itemMergeMap[idx];
    const rowCells: CellInput[] = [String(idx + 1).padStart(2, '0')];
    if (!rowM?.producto.isMergedChild) {
      rowCells.push(
        makeSpanCell(item.producto || '—', rowM?.producto.rowSpan ?? 1, {
          fontStyle: 'bold',
        })
      );
    }
    if (showImageColumn && !rowM?.imagen.isMergedChild) {
      rowCells.push(
        makeSpanCell('', rowM?.imagen.rowSpan ?? 1, { halign: 'center' })
      );
    }
    if (showAcabadoColumn && !rowM?.acabado.isMergedChild) {
      rowCells.push(
        makeSpanCell(item.acabado?.trim() || '', rowM?.acabado.rowSpan ?? 1, {
          halign: 'center',
        })
      );
    }
    if (!rowM?.descripcion.isMergedChild) {
      rowCells.push(
        makeSpanCell(item.descripcion || '—', rowM?.descripcion.rowSpan ?? 1)
      );
    }
    if (!rowM?.cantidad.isMergedChild) {
      rowCells.push(
        makeSpanCell(
          `${item.cantidad} ${
            item.unidad?.trim()
              ? item.unidad.trim()
              : proformaType === 'cielos_pisos'
                ? 'm²'
                : isEnglish
                  ? 'unit(s)'
                  : 'und(s)'
          }`,
          rowM?.cantidad.rowSpan ?? 1,
          { halign: 'right' }
        )
      );
    }
    if (!rowM?.valor.isMergedChild) {
      rowCells.push(
        makeSpanCell(
          formatMoney(item.valor, data.clientProject.moneda),
          rowM?.valor.rowSpan ?? 1,
          { halign: 'right', fontStyle: 'bold' }
        )
      );
    }
    pdfBodyRows.push(rowCells);
    pdfRowMeta.push({ kind: 'item', itemIndex: idx });

    const endRun = spaceRuns.find((r) => r.endIndex === idx);
    if (endRun && showSpaceSubtotals) {
      pdfBodyRows.push([
        {
          content: `Subtotal ${endRun.label}`,
          colSpan: totalCols - 1,
          styles: {
            fillColor: [250, 250, 249],
            textColor: mutedText,
            halign: 'right',
            fontStyle: 'bold',
            fontSize: 7.6,
            cellPadding: { top: 1.6, bottom: 1.6, left: 2.5, right: 2.5 },
          },
        },
        {
          content: formatMoney(endRun.subtotal, data.clientProject.moneda),
          styles: {
            fillColor: [250, 250, 249],
            textColor: charcoal,
            halign: 'right',
            fontStyle: 'bold',
            fontSize: 7.6,
            cellPadding: { top: 1.6, bottom: 1.6, left: 2.5, right: 2.5 },
          },
        },
      ]);
      pdfRowMeta.push({ kind: 'subtotal' });
    }
  });

  if (
    showSpaceSubtotals &&
    spaceSubtotals.length > 1 &&
    spaceSubtotals.some((s) => spaceRuns.filter((r) => r.key === s.key).length > 1)
  ) {
    spaceSubtotals.forEach((sp) => {
      pdfBodyRows.push([
        {
          content: `${isEnglish ? 'Space total' : 'Total espacio'} ${sp.label}`,
          colSpan: totalCols - 1,
          styles: {
            fillColor: [244, 244, 245],
            textColor: charcoal,
            halign: 'right',
            fontStyle: 'bold',
            fontSize: 7.5,
            cellPadding: { top: 1.4, bottom: 1.4, left: 2.5, right: 2.5 },
          },
        },
        {
          content: formatMoney(sp.subtotal, data.clientProject.moneda),
          styles: {
            fillColor: [244, 244, 245],
            textColor: charcoal,
            halign: 'right',
            fontStyle: 'bold',
            fontSize: 7.5,
            cellPadding: { top: 1.4, bottom: 1.4, left: 2.5, right: 2.5 },
          },
        },
      ]);
      pdfRowMeta.push({ kind: 'subtotal' });
    });
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: bottomReservedMm },
    showHead: 'everyPage',
    rowPageBreak: 'avoid',
    theme: 'grid',
    headStyles: {
      fillColor: headerSlate,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: showImageColumn || showAcabadoColumn ? 7.6 : 8,
      cellPadding: showImageColumn || showAcabadoColumn ? 2.4 : 2.8,
    },
    styles: {
      font: 'helvetica',
      fontSize: showImageColumn || showAcabadoColumn ? 7.8 : 8.2,
      cellPadding: showImageColumn || showAcabadoColumn ? 2.3 : 2.8,
      lineColor: lightBorder,
      lineWidth: 0.25,
      textColor: charcoal,
      valign: 'top',
      overflow: 'linebreak',
    },
    columnStyles: columnStyles as Record<number, object>,
    head: [headRow],
    body: pdfBodyRows,
    didParseCell: (hookData) => {
      if (hookData.section === 'head' && showAcabadoColumn && hookData.column.index === acabadoColIndex) {
        hookData.cell.styles.halign = 'center';
        hookData.cell.styles.cellPadding = { top: 2.4, bottom: 2.4, left: 1.0, right: 1.0 };
        hookData.cell.styles.fontSize = 7.2;
        hookData.cell.styles.overflow = 'visible';
        return;
      }

      if (hookData.section !== 'body') return;
      const meta = pdfRowMeta[hookData.row.index];
      if (!meta || meta.kind !== 'item' || meta.itemIndex === undefined) return;
      const itemIdx = meta.itemIndex;

      if (showImageColumn && hookData.column.index === imgColIndex) {
        const imgs = rasterItemImagesList[itemIdx] ?? [];
        if (imgs.length > 0) {
          const layout = getProductItemImageLayout(data.items[itemIdx]);
          const span = Math.max(1, itemMergeMap[itemIdx]?.imagen.rowSpan ?? 1);
          const neededH =
            layout === 'vertical' && imgs.length > 1
              ? Math.max(16, imgs.length * 13 + 3)
              : 16;
          hookData.cell.styles.minCellHeight = Math.max(10, neededH / span);
        }
      }

      if (showAcabadoColumn && hookData.column.index === acabadoColIndex) {
        const finishImg = rasterFinishImagesList[itemIdx];
        const finishText = data.items[itemIdx]?.acabado?.trim() ?? '';
        if (finishImg) {
          const circleMm = Math.min(7.4, Math.max(5.5, colW(colWidths.acabadoPct) - 3));
          const padTopMm = 2.0;
          const gapMm = 1.6;
          const padBottomMm = 2.0;
          if (finishText) {
            const innerW = Math.max(8, colW(colWidths.acabadoPct) - 4);
            doc.setFontSize(7.2);
            const wrapped = doc.splitTextToSize(finishText, innerW) as string[];
            const lineH = 7.2 * 0.3528 * 1.2;
            const textH = Math.max(lineH, wrapped.length * lineH);
            const neededH = padTopMm + circleMm + gapMm + textH + padBottomMm;
            hookData.cell.styles.fontSize = 7.2;
            hookData.cell.styles.minCellHeight = Math.max(
              hookData.cell.styles.minCellHeight ?? 0,
              neededH
            );
            hookData.cell.styles.valign = 'bottom';
            hookData.cell.styles.cellPadding = {
              top: padTopMm + circleMm + gapMm,
              bottom: padBottomMm,
              left: 1.5,
              right: 1.5,
            };
          } else {
            hookData.cell.styles.minCellHeight = Math.max(
              hookData.cell.styles.minCellHeight ?? 0,
              circleMm + 3.6
            );
            hookData.cell.styles.valign = 'middle';
          }
        }
      }
    },
    didDrawCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const meta = pdfRowMeta[hookData.row.index];
      if (!meta || meta.kind !== 'item' || meta.itemIndex === undefined) return;
      const itemIdx = meta.itemIndex;

      if (showImageColumn && hookData.column.index === imgColIndex) {
        const imgs = rasterItemImagesList[itemIdx] ?? [];
        if (imgs.length > 0) {
          const pad = 1.5;
          const innerW = Math.max(4, hookData.cell.width - pad * 2);
          const innerH = Math.max(4, hookData.cell.height - pad * 2);

          if (imgs.length === 1) {
            const img = imgs[0];
            const fitted = fitLogoInBox(img.width, img.height, innerW, innerH);
            const drawX =
              hookData.cell.x + (hookData.cell.width - fitted.w) / 2;
            const drawY =
              hookData.cell.y + (hookData.cell.height - fitted.h) / 2;
            doc.addImage(
              img.dataUrl,
              'PNG',
              drawX,
              drawY,
              fitted.w,
              fitted.h,
              undefined,
              'FAST'
            );
          } else {
            const layout = getProductItemImageLayout(data.items[itemIdx]);
            const gap = 1.2;
            if (layout === 'vertical') {
              const slotH = Math.max(3, (innerH - gap * (imgs.length - 1)) / imgs.length);
              imgs.forEach((img, imgIdx) => {
                const slotY = hookData.cell.y + pad + imgIdx * (slotH + gap);
                const fitted = fitLogoInBox(img.width, img.height, innerW, slotH);
                const drawX = hookData.cell.x + pad + (innerW - fitted.w) / 2;
                const drawY = slotY + (slotH - fitted.h) / 2;
                doc.addImage(
                  img.dataUrl,
                  'PNG',
                  drawX,
                  drawY,
                  fitted.w,
                  fitted.h,
                  undefined,
                  'FAST'
                );
              });
            } else {
              const slotW = Math.max(3, (innerW - gap * (imgs.length - 1)) / imgs.length);
              imgs.forEach((img, imgIdx) => {
                const slotX = hookData.cell.x + pad + imgIdx * (slotW + gap);
                const fitted = fitLogoInBox(img.width, img.height, slotW, innerH);
                const drawX = slotX + (slotW - fitted.w) / 2;
                const drawY = hookData.cell.y + pad + (innerH - fitted.h) / 2;
                doc.addImage(
                  img.dataUrl,
                  'PNG',
                  drawX,
                  drawY,
                  fitted.w,
                  fitted.h,
                  undefined,
                  'FAST'
                );
              });
            }
          }
        }
      }

      if (showAcabadoColumn && hookData.column.index === acabadoColIndex) {
        const finishImg = rasterFinishImagesList[itemIdx];
        if (finishImg) {
          const finishText = data.items[itemIdx]?.acabado?.trim() ?? '';
          const circleMm = Math.min(7.4, Math.max(5.5, hookData.cell.width - 3));
          const drawX = hookData.cell.x + (hookData.cell.width - circleMm) / 2;
          let drawY: number;
          if (finishText) {
            const innerW = Math.max(8, hookData.cell.width - 3);
            doc.setFontSize(7.2);
            const wrapped = doc.splitTextToSize(finishText, innerW) as string[];
            const lineH = 7.2 * 0.3528 * 1.2;
            const textH = Math.max(lineH, wrapped.length * lineH);
            const gapMm = 1.6;
            const padBottomMm = 2.0;
            const textTopY = hookData.cell.y + hookData.cell.height - padBottomMm - textH;
            drawY = Math.max(hookData.cell.y + 1.6, textTopY - gapMm - circleMm);
          } else {
            drawY = hookData.cell.y + (hookData.cell.height - circleMm) / 2;
          }
          doc.addImage(
            finishImg.dataUrl,
            'PNG',
            drawX,
            drawY,
            circleMm,
            circleMm,
            undefined,
            'FAST'
          );
        }
      }
    },
  });

  y = (doc.lastAutoTable?.finalY ?? y + 40) + 6;

  // Si no hay suficiente espacio para el bloque de totales (~36mm), pasar a nueva página
  if (y + 38 > pageHeight - bottomReservedMm) {
    doc.addPage();
    drawContinuationHeader(isEnglish ? 'Economic Summary' : 'Resumen Económico');
    y = 24;
  }

  // Bloque de Totales y Unidades
  const leftSummaryW = contentWidth * 0.48;
  const rightSummaryW = contentWidth * 0.48;
  const rightSummaryX = pageWidth - margin - rightSummaryW;

  doc.setFillColor(...subtleBg);
  doc.setDrawColor(...lightBorder);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, leftSummaryW, 23, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...mutedText);
  doc.text(
    isEnglish ? 'QUANTITY & CURRENCY SUMMARY' : 'RESUMEN DE CANTIDADES Y MONEDA',
    margin + 4,
    y + 6
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...charcoal);
  doc.text(
    proformaType === 'cielos_pisos'
      ? isEnglish
        ? 'Total quoted area (m²):'
        : 'Total de m² cotizados:'
      : isEnglish
        ? 'Total quoted units:'
        : 'Total de unidades cotizadas:',
    margin + 4,
    y + 12.5
  );
  doc.setFont('helvetica', 'bold');
  doc.text(totals.unidadResumen, margin + leftSummaryW - 4, y + 12.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...mutedText);
  doc.text(
    `${isEnglish ? 'Quotation currency' : 'Moneda de cotización'}: ${data.clientProject.moneda}`,
    margin + 4,
    y + 18.5
  );

  autoTable(doc, {
    startY: y,
    margin: { left: rightSummaryX, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.3,
      lineColor: lightBorder,
      lineWidth: 0.25,
      textColor: charcoal,
    },
    columnStyles: {
      0: { cellWidth: rightSummaryW * 0.56, textColor: mutedText },
      1: { cellWidth: rightSummaryW * 0.44, halign: 'right', fontStyle: 'bold' },
    },
    body: [
      [
        isEnglish ? 'Product Subtotal' : 'Valor de Producto',
        formatMoney(totals.subtotal, data.clientProject.moneda),
      ],
      [
        isEnglish
          ? `Sales Tax / VAT (${data.taxRate}%)`
          : `Impuesto de Venta (${data.taxRate}%)`,
        formatMoney(totals.impuesto, data.clientProject.moneda),
      ],
      [
        {
          content: `TOTAL (${formatCurrencyInlineLabel(data.clientProject.moneda)})`,
          styles: {
            fillColor: headerSlate,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 9,
          },
        },
        {
          content: formatMoney(totals.total, data.clientProject.moneda),
          styles: {
            fillColor: headerSlate,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 9,
            halign: 'right',
          },
        },
      ],
    ],
  });

  // ============================================================================
  // PÁGINAS OPCIONALES: REFERENCIAS VISUALES (SOLO IMÁGENES CARGADAS)
  // ============================================================================
  if (preparedVisualRows.length > 0) {
    doc.addPage();
    drawContinuationHeader(isEnglish ? 'Visual References' : 'Referencias Visuales');
    y = 24;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...charcoal);
    doc.text(isEnglish ? 'VISUAL REFERENCES' : 'REFERENCIAS VISUALES', margin, y);
    y += 2;
    doc.setDrawColor(...accentBronze);
    doc.setLineWidth(0.5);
    doc.line(margin, y, margin + 46, y);
    y += 5.5;

    for (const row of preparedVisualRows) {
      const rowCards = row.map((entry) => {
        const imgAreaH = entry.imgBoxH + imgPadMm * 2;
        if (!entry.caption) {
          return {
            entry,
            imgAreaH,
            captionLines: [] as string[],
            cardH: imgAreaH,
          };
        }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        const captionLines: string[] = doc.splitTextToSize(
          entry.caption,
          entry.cardW - 6
        );
        const captionH = captionLines.length * 3.8 + 4.5;
        return {
          entry,
          imgAreaH,
          captionLines,
          cardH: imgAreaH + captionH,
        };
      });

      const rowH = Math.max(...rowCards.map((c) => c.cardH));

      if (y + rowH > pageHeight - bottomReservedMm) {
        doc.addPage();
        drawContinuationHeader(
          isEnglish ? 'Visual References (cont.)' : 'Referencias Visuales (cont.)'
        );
        y = 24;
      }

      let cursorX = margin;
      for (const card of rowCards) {
        const { cardW, imgBoxH } = card.entry;
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(...lightBorder);
        doc.setLineWidth(0.3);
        doc.rect(cursorX, y, cardW, card.cardH, 'FD');

        if (card.entry.raster) {
          doc.setFillColor(255, 255, 255);
          doc.rect(
            cursorX + 0.15,
            y + 0.15,
            cardW - 0.3,
            card.imgAreaH - 0.15,
            'F'
          );

          const fitted = fitLogoInBox(
            card.entry.raster.width,
            card.entry.raster.height,
            cardW - imgPadMm * 2,
            imgBoxH
          );
          const drawX = cursorX + (cardW - fitted.w) / 2;
          const drawY = y + (card.imgAreaH - fitted.h) / 2;
          doc.addImage(
            card.entry.raster.dataUrl,
            'PNG',
            drawX,
            drawY,
            fitted.w,
            fitted.h,
            undefined,
            'FAST'
          );
        } else {
          // Neutral gray placeholder (#e5e7eb) preserving exact card dimensions and text
          doc.setFillColor(229, 231, 235);
          doc.setDrawColor(156, 163, 175);
          doc.setLineWidth(0.25);
          doc.rect(
            cursorX + 1.5,
            y + 1.5,
            cardW - 3,
            card.imgAreaH - 3,
            'FD'
          );

          const centerX = cursorX + cardW / 2;
          let textY = y + card.imgAreaH / 2 - 2;
          if (card.entry.fallbackLabel) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8);
            doc.setTextColor(55, 65, 81);
            const labelLines = doc
              .splitTextToSize(card.entry.fallbackLabel, cardW - 8)
              .slice(0, 2);
            doc.text(labelLines, centerX, textY - (labelLines.length - 1) * 1.8, {
              align: 'center',
            });
            textY += labelLines.length * 3.5 + 1.5;
          }

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.4);
          doc.setTextColor(107, 114, 128);
          const noticeText = isEnglish
            ? 'Image not available on this device'
            : 'Imagen no disponible en este equipo';
          const noticeLines = doc.splitTextToSize(noticeText, cardW - 8);
          doc.text(noticeLines, centerX, textY, { align: 'center' });

          const w = card.entry.item.width;
          const h = card.entry.item.height;
          if (typeof w === 'number' && w > 0 && typeof h === 'number' && h > 0) {
            doc.setFontSize(6.6);
            doc.text(
              `${w} x ${h} px`,
              centerX,
              textY + noticeLines.length * 3.2 + 1.5,
              { align: 'center' }
            );
          }
        }

        if (card.captionLines.length > 0) {
          doc.setDrawColor(...lightBorder);
          doc.setLineWidth(0.25);
          doc.line(
            cursorX,
            y + card.imgAreaH,
            cursorX + cardW,
            y + card.imgAreaH
          );

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.2);
          doc.setTextColor(...charcoal);
          doc.text(card.captionLines, cursorX + 3, y + card.imgAreaH + 4.5);
        }

        cursorX += cardW + gridGapMm;
      }

      y += rowH + 5;
    }
  }

  // ============================================================================
  // PÁGINA TÉRMINOS Y CONDICIONES + ESPECIFICACIONES TÉCNICAS
  // ============================================================================
  doc.addPage();
  drawContinuationHeader(
    isEnglish
      ? 'Terms, Conditions & Technical Specifications'
      : 'Términos, Condiciones y Especificaciones Técnicas'
  );
  y = 24;

  const ensureSpace = (neededMm: number, headerTitle: string) => {
    if (y + neededMm > pageHeight - bottomReservedMm) {
      doc.addPage();
      drawContinuationHeader(headerTitle);
      y = 24;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...charcoal);
  doc.text(docLabels.termsSectionTitle, margin, y);
  y += 2;
  doc.setDrawColor(...accentBronze);
  doc.setLineWidth(0.5);
  doc.line(margin, y, margin + 45, y);
  y += 4.5;

  const terminosBlocks = resolveTerminosBlocks(data).filter(
    (b) => b.titulo.trim() || b.subtitulo.trim() || b.contenido.trim()
  );

  terminosBlocks.forEach((block, blockIdx) => {
    const hasHeader = Boolean(block.titulo.trim() || block.subtitulo.trim());
    const normalizedTerminos = normalizeSpreadsheetParagraphs(
      block.contenido || ''
    );
    const termParagraphs = normalizedTerminos
      .split(/\n\s*\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (hasHeader) {
      ensureSpace(
        18,
        isEnglish ? 'Terms & Conditions (cont.)' : 'Términos y Condiciones (cont.)'
      );
      doc.setFillColor(...subtleBg);
      doc.setDrawColor(...lightBorder);
      doc.setLineWidth(0.25);
      const headerHeight = block.subtitulo.trim() ? 9.5 : 6.5;
      doc.rect(margin, y, contentWidth, headerHeight, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...charcoal);
      doc.text(
        block.titulo.trim() ||
          (isEnglish ? 'Terms & Conditions' : 'Términos y Condiciones'),
        margin + 3,
        y + 4.2
      );

      if (block.subtitulo.trim()) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(...mutedText);
        doc.text(block.subtitulo.trim(), margin + 3, y + 7.8);
      }
      y += headerHeight + 3;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...charcoal);

    const textX = hasHeader ? margin + 2 : margin;
    const textWidth = hasHeader ? contentWidth - 4 : contentWidth;

    termParagraphs.forEach((para) => {
      const subLines = para.split('\n').map((l) => l.trim()).filter(Boolean);
      subLines.forEach((subLine, sIdx) => {
        const wrapped = doc.splitTextToSize(subLine, textWidth);
        const lineSpacing = sIdx === subLines.length - 1 ? 2.5 : 0.8;
        const needed = wrapped.length * 3.8 + lineSpacing;
        ensureSpace(
          needed,
          isEnglish ? 'Terms & Conditions (cont.)' : 'Términos y Condiciones (cont.)'
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(...charcoal);
        doc.text(wrapped, textX, y);
        y += needed;
      });
    });

    if (blockIdx < terminosBlocks.length - 1) {
      y += 2.5;
    }
  });

  y += 4;
  ensureSpace(
    26,
    isEnglish ? 'Technical Specifications' : 'Especificaciones Técnicas'
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...charcoal);
  doc.text(
    isEnglish
      ? 'GENERAL TECHNICAL SPECIFICATIONS & PRODUCT FINISHES'
      : 'ESPECIFICACIONES TECNICAS GENERALES Y ACABADOS DE PRODUCTOS',
    margin,
    y
  );
  y += 2;
  doc.setDrawColor(...accentBronze);
  doc.setLineWidth(0.5);
  doc.line(margin, y, margin + 72, y);
  y += 5;

  data.specBlocks.forEach((block) => {
    const normalizedSpecBody = normalizeSpreadsheetParagraphs(
      block.contenido || ''
    );
    const specParagraphs = normalizedSpecBody
      .split(/\n\s*\n+/)
      .map((p) => p.trim())
      .filter(Boolean);

    // Set exact body font BEFORE splitTextToSize so line wrapping uses 100% of contentWidth
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);

    const renderedSpecRows: Array<{ text: string; extraGapAfter: number }> = [];
    specParagraphs.forEach((para, pIdx) => {
      const subLines = para.split('\n').map((l) => l.trim()).filter(Boolean);
      subLines.forEach((subLine, sIdx) => {
        const wrapped: string[] = doc.splitTextToSize(subLine, contentWidth - 2);
        wrapped.forEach((wLine, wIdx) => {
          const isLastOfLine = wIdx === wrapped.length - 1;
          const isLastOfPara = sIdx === subLines.length - 1 && isLastOfLine;
          const isLastOfBlock = pIdx === specParagraphs.length - 1 && isLastOfPara;
          renderedSpecRows.push({
            text: wLine,
            extraGapAfter: isLastOfBlock ? 0 : isLastOfPara ? 1.8 : 0,
          });
        });
      });
    });

    const blockHeight = 11 + renderedSpecRows.length * 3.7 + 3;

    // Si cabe completo en la página actual, o si no cabe, saltar de página para no cortar el título
    ensureSpace(
      Math.min(blockHeight, 48),
      isEnglish ? 'Technical Specifications (cont.)' : 'Especificaciones Técnicas (cont.)'
    );

    doc.setFillColor(...subtleBg);
    doc.setDrawColor(...lightBorder);
    doc.setLineWidth(0.25);
    doc.rect(margin, y, contentWidth, 9.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...charcoal);
    doc.text(
      block.titulo || (isEnglish ? 'Technical Specification' : 'Especificación Técnica'),
      margin + 3,
      y + 4.2
    );

    if (block.subtitulo) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...mutedText);
      doc.text(block.subtitulo, margin + 3, y + 7.8);
    }

    y += 12.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...charcoal);

    renderedSpecRows.forEach((row) => {
      ensureSpace(
        5,
        isEnglish ? 'Technical Specifications (cont.)' : 'Especificaciones Técnicas (cont.)'
      );
      doc.text(row.text, margin + 1, y);
      y += 3.7 + row.extraGapAfter;
    });

    y += 3.5;
  });

  // ============================================================================
  // PÁGINA 3: CUENTA BANCARIA, DESGLOSE DE PAGOS Y FIRMAS
  // ============================================================================
  doc.addPage();
  drawContinuationHeader(
    isEnglish
      ? 'Bank Details, Payment Schedule & Signatures'
      : 'Información Bancaria, Desglose de Pagos y Firmas'
  );
  y = 24;

  // Cuenta Bancaria
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...charcoal);
  doc.text(
    isEnglish
      ? 'BANK ACCOUNT FOR DEPOSITS & WIRE TRANSFERS'
      : 'CUENTA BANCARIA PARA DEPÓSITOS Y TRANSFERENCIAS',
    margin,
    y
  );
  y += 2;
  doc.setDrawColor(...accentBronze);
  doc.setLineWidth(0.5);
  doc.line(margin, y, margin + 62, y);
  y += 4;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.8,
      lineColor: lightBorder,
      lineWidth: 0.25,
      textColor: charcoal,
    },
    columnStyles: {
      0: { cellWidth: 48, fontStyle: 'bold', fillColor: subtleBg, textColor: mutedText },
      1: { cellWidth: contentWidth - 48 },
    },
    body: [
      [docLabels.bankEntityLabel, data.bankAccount.entidadBancaria || '—'],
      [docLabels.bankHolderLabel, data.bankAccount.nombre || '—'],
      [docLabels.bankIdLabel, data.bankAccount.cedulaJuridica || '—'],
      [
        isEnglish ? 'Account Currency' : 'Moneda de la Cuenta',
        data.bankAccount.moneda || '—',
      ],
      [
        isEnglish ? 'Account Number' : 'Número de Cuenta',
        data.bankAccount.cuenta || '—',
      ],
      [
        docLabels.bankIbanLabel,
        {
          content: data.bankAccount.cuentaIban || '—',
          styles: { font: 'courier', fontStyle: 'bold' },
        },
      ],
    ],
  });

  y = (doc.lastAutoTable?.finalY ?? y + 40) + 10;

  // Desglose de Pagos
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...charcoal);
  doc.text(docLabels.paymentSectionTitle, margin, y);
  y += 2;
  doc.setDrawColor(...accentBronze);
  doc.setLineWidth(0.5);
  doc.line(margin, y, margin + 40, y);
  y += 4;

  const activePayments = totals.paymentRows.filter((p) => p.porcentaje > 0);
  const paymentTableRows = (activePayments.length > 0 ? activePayments : totals.paymentRows).map(
    (p) => [
      p.concepto,
      `${p.porcentaje}%`,
      formatMoney(p.monto, data.clientProject.moneda),
    ]
  );

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: {
      fillColor: headerSlate,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.2,
      cellPadding: 2.8,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.8,
      lineColor: lightBorder,
      lineWidth: 0.25,
      textColor: charcoal,
    },
    columnStyles: {
      0: { cellWidth: contentWidth - 62 },
      1: { cellWidth: 26, halign: 'right' },
      2: { cellWidth: 36, halign: 'right', fontStyle: 'bold' },
    },
    head: [
      isEnglish
        ? ['CONCEPT / PAYMENT MILESTONE', 'PERCENTAGE', 'AMOUNT']
        : ['CONCEPTO / HITO DE PAGO', 'PORCENTAJE', 'MONTO'],
    ],
    body: [
      ...paymentTableRows,
      [
        {
          content: docLabels.paymentTotalRow,
          styles: { fillColor: subtleBg, fontStyle: 'bold' },
        },
        {
          content: `${totals.totalPorcentajePagos}%`,
          styles: { fillColor: subtleBg, fontStyle: 'bold', halign: 'right' },
        },
        {
          content: formatMoney(
            totals.paymentRows.reduce((acc, r) => acc + r.monto, 0),
            data.clientProject.moneda
          ),
          styles: { fillColor: subtleBg, fontStyle: 'bold', halign: 'right' },
        },
      ],
    ],
  });

  y = (doc.lastAutoTable?.finalY ?? y + 36) + 8;

  if (data.notasFinales.trim()) {
    const normalizedNote = normalizeSpreadsheetParagraphs(data.notasFinales);
    doc.setFillColor(...subtleBg);
    doc.setDrawColor(...lightBorder);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    const wrappedNote = doc.splitTextToSize(normalizedNote, contentWidth - 8);
    const noteH = wrappedNote.length * 4 + 7;
    ensureSpace(
      noteH + 40,
      isEnglish ? 'Acceptance & Signatures' : 'Aceptación y Firmas'
    );
    doc.roundedRect(margin, y, contentWidth, noteH, 1.5, 1.5, 'FD');
    doc.setTextColor(...mutedText);
    doc.text(wrappedNote, margin + 4, y + 5.5);
    y += noteH + 10;
  }

  // Firmas al pie de página 3
  const signatureBlockY = Math.max(
    y + 12,
    pageHeight - (hasFooterLogos ? footerTotalHeightMm + 38.5 : 54)
  );
  if (
    signatureBlockY + 34 >
    pageHeight - (hasFooterLogos ? footerTotalHeightMm + 2.5 : 16)
  ) {
    doc.addPage();
    drawContinuationHeader(
      isEnglish ? 'Acceptance & Signatures' : 'Aceptación y Firmas'
    );
    y = 36;
  } else {
    y = signatureBlockY;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...charcoal);
  doc.text(
    isEnglish
      ? 'PROFORMA ACCEPTANCE & AUTHORIZED SIGNATURES'
      : 'ACEPTACIÓN DE PROFORMA Y FIRMAS DE CONFORMIDAD',
    pageWidth / 2,
    y,
    { align: 'center' }
  );

  const sigWidth = (contentWidth - 18) / 2;
  const leftSigX = margin;
  const rightSigX = margin + sigWidth + 18;

  // Firma Representante OLMO
  doc.setDrawColor(...headerSlate);
  doc.setLineWidth(0.45);
  doc.line(leftSigX, y + 10, leftSigX + sigWidth, y + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...charcoal);
  doc.text(
    data.signatures.representanteTitulo || docLabels.repSignatureFallback,
    leftSigX + sigWidth / 2,
    y + 15,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedText);
  const resolvedRepSigner =
    data.signatures.representanteNombre.trim() ||
    data.company.razonSocial.trim();
  if (resolvedRepSigner) {
    doc.text(resolvedRepSigner, leftSigX + sigWidth / 2, y + 19.5, {
      align: 'center',
    });
  }
  doc.text(
    `${isEnglish ? 'Date' : 'Fecha'}: _____ / _____ / ________`,
    leftSigX + sigWidth / 2,
    y + 24.5,
    {
      align: 'center',
    }
  );

  // Firma Cliente
  doc.setDrawColor(...headerSlate);
  doc.line(rightSigX, y + 10, rightSigX + sigWidth, y + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...charcoal);
  doc.text(
    data.signatures.clienteTitulo || docLabels.clientSignatureFallback,
    rightSigX + sigWidth / 2,
    y + 15,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedText);
  const resolvedClientSigner =
    data.signatures.clienteNombre.trim() || data.clientProject.cliente.trim();
  if (resolvedClientSigner) {
    doc.text(resolvedClientSigner, rightSigX + sigWidth / 2, y + 19.5, {
      align: 'center',
    });
  }
  doc.text(
    `${isEnglish ? 'Date' : 'Fecha'}: _____ / _____ / ________`,
    rightSigX + sigWidth / 2,
    y + 24.5,
    {
      align: 'center',
    }
  );

  // Pie de página global con logos cargados (solo si hay al menos 1) y numeración
  const totalPages = doc.getNumberOfPages();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (hasFooterLogos) {
      const dividerY = pageHeight - footerTotalHeightMm;
      doc.setDrawColor(...lightBorder);
      doc.setLineWidth(0.25);
      doc.line(margin, dividerY, pageWidth - margin, dividerY);

      let rowTopY = dividerY + footerBandTopPadding;
      footerRows.forEach((row) => {
        let logoCursorX = margin;
        row.items.forEach((fLogo) => {
          const drawY = rowTopY + (row.rowH - fLogo.h) / 2;
          doc.addImage(
            fLogo.dataUrl,
            'PNG',
            logoCursorX,
            drawY,
            fLogo.w,
            fLogo.h,
            undefined,
            'FAST'
          );
          logoCursorX += fLogo.w + footerGapX;
        });
        rowTopY += row.rowH + footerGapY;
      });

      const footerY = pageHeight - 7.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...mutedText);
      doc.text(
        `${pdfFooterProformaLabel}  ·  ${docLabels.pageLabel} ${i} ${docLabels.ofLabel} ${totalPages}`,
        pageWidth - margin,
        footerY,
        { align: 'right' }
      );
    } else {
      const footerY = pageHeight - 10;
      doc.setDrawColor(...lightBorder);
      doc.setLineWidth(0.25);
      doc.line(margin, footerY - 3.5, pageWidth - margin, footerY - 3.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...mutedText);
      doc.text(
        `${pdfFooterProformaLabel}  ·  ${docLabels.pageLabel} ${i} ${docLabels.ofLabel} ${totalPages}`,
        pageWidth - margin,
        footerY,
        { align: 'right' }
      );
    }
  }

  const fileName = buildPdfFileName(
    data.consecutivo,
    data.clientProject.proyecto,
    'pdf',
    data.clientProject.cliente,
    isDraftDoc,
    data.draftCode,
    proformaType
  );
  const pdfBlob = doc.output('blob');

  if (options?.skipLocalDownload) {
    return { skippedExternalImages, fileName, pdfBlob };
  }

  const saveRes = await savePdfBlobLocally(pdfBlob, fileName);
  if (saveRes.canceled) {
    return { skippedExternalImages, fileName, canceled: true, pdfBlob };
  }

  return { skippedExternalImages, fileName, pdfBlob };
}
