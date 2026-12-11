import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  computeContractPaymentSummary,
  formatUsdAmount,
} from '../data/contractDefaults';
import { DEFAULT_OLMO_MAIN_LOGO } from '../data/defaults';
import { ContractData, LogoAsset } from '../types/proforma';
import { savePdfBlobLocally } from './exporters';
import {
  getFooterLogoDimensionsMm,
  normalizeSpreadsheetParagraphs,
} from './formatters';
import { rasterizeLogoForPdf, RasterizedPdfLogo } from './logoUtils';

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: {
    finalY: number;
  };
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

function buildContractPdfFileName(contract: ContractData): string {
  const cleanCode = (contract.codigoContrato || 'CTO-001')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-');
  const cleanClient = (contract.clienteNombre || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s_-]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 40);
  return cleanClient
    ? `Contrato_${cleanCode}_${cleanClient}.pdf`
    : `Contrato_${cleanCode}.pdf`;
}

function formatIsoDateEs(isoDate: string): string {
  const clean = String(isoDate ?? '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return clean || '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export interface ContractPdfResult {
  fileName: string;
  canceled?: boolean;
}

export async function generateContractPDF(
  contract: ContractData,
  mainLogo: LogoAsset | null = DEFAULT_OLMO_MAIN_LOGO,
  footerLogos: Array<LogoAsset | null> = []
): Promise<ContractPdfResult> {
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
  const darkGrayDivider: [number, number, number] = [55, 65, 81]; // #374151

  const effectiveMainLogo = mainLogo?.dataUrl ? mainLogo : DEFAULT_OLMO_MAIN_LOGO;
  const customMainRaster = await rasterizeLogoForPdf(effectiveMainLogo);
  const isDefaultMainLogo =
    effectiveMainLogo.dataUrl === DEFAULT_OLMO_MAIN_LOGO.dataUrl;
  const rasterMainLogo =
    customMainRaster ??
    (isDefaultMainLogo ? null : await rasterizeLogoForPdf(DEFAULT_OLMO_MAIN_LOGO));

  const activeFooterAssets = [
    ...(contract.additionalLogos ?? []),
    ...footerLogos,
  ].filter(
    (logo, idx, arr): logo is LogoAsset =>
      Boolean(logo && logo.dataUrl) &&
      arr.findIndex((other) => other?.id === logo?.id) === idx
  );

  const rasterFooterEntries = (
    await Promise.all(
      activeFooterAssets.map(async (asset) => {
        const raster = await rasterizeLogoForPdf(asset);
        return raster ? { asset, raster } : null;
      })
    )
  ).filter(
    (item): item is { asset: LogoAsset; raster: RasterizedPdfLogo } =>
      item !== null
  );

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

  const contractCodeLabel = (contract.codigoContrato || 'CTO-001').trim();
  const maxContentY = pageHeight - bottomReservedMm;

  const drawContinuationHeader = (subtitle: string) => {
    let textStartX = margin;
    if (rasterMainLogo) {
      const fitted = fitLogoInBox(
        rasterMainLogo.width,
        rasterMainLogo.height,
        38,
        10.5
      );
      doc.addImage(
        rasterMainLogo.dataUrl,
        'PNG',
        margin,
        10.5,
        fitted.w,
        fitted.h,
        undefined,
        'FAST'
      );
      textStartX = margin + fitted.w + 5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...charcoal);
    doc.text(`CONTRATO ${contractCodeLabel}`, textStartX, 15.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...mutedText);
    doc.text(subtitle, pageWidth - margin, 15.5, { align: 'right' });

    doc.setDrawColor(...headerSlate);
    doc.setLineWidth(0.5);
    doc.line(margin, 23, pageWidth - margin, 23);
  };

  let y = 14;

  const ensureSpace = (neededMm: number, subtitle = 'Contrato de Mobiliario') => {
    if (y + neededMm > maxContentY) {
      doc.addPage();
      drawContinuationHeader(subtitle);
      y = 30;
    }
  };

  const drawClauseHeading = (title: string) => {
    ensureSpace(18, title);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.6);
    doc.setTextColor(...charcoal);
    doc.text(title, margin, y);
    y += 2.2;
    doc.setDrawColor(...darkGrayDivider);
    doc.setLineWidth(0.55);
    doc.line(margin, y, margin + 52, y);
    y += 5;
  };

  const drawParagraph = (
    text: string,
    options?: {
      fontSize?: number;
      lineHeight?: number;
      boldPrefix?: string;
      bottomGap?: number;
      subtitle?: string;
    }
  ) => {
    const clean = normalizeSpreadsheetParagraphs(text || '');
    if (!clean && !options?.boldPrefix) return;
    const fontSize = options?.fontSize ?? 8.7;
    const lineHeight = options?.lineHeight ?? 4.3;
    const bottomGap = options?.bottomGap ?? 3.2;
    const fullText = options?.boldPrefix ? `${options.boldPrefix} ${clean}` : clean;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(fullText, contentWidth);

    for (let i = 0; i < lines.length; i++) {
      ensureSpace(lineHeight + 2, options?.subtitle || 'Contrato');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(fontSize);
      doc.setTextColor(...charcoal);
      doc.text(lines[i], margin, y);
      y += lineHeight;
    }
    y += bottomGap;
  };

  // Encabezado Página 1
  let infoStartY = 14;
  if (rasterMainLogo) {
    const fitted = fitLogoInBox(
      rasterMainLogo.width,
      rasterMainLogo.height,
      54,
      15
    );
    doc.addImage(
      rasterMainLogo.dataUrl,
      'PNG',
      margin,
      13,
      fitted.w,
      fitted.h,
      undefined,
      'FAST'
    );
    infoStartY = 13 + fitted.h + 4;
  }

  const companyLines = [
    contract.empresaRazonSocial.trim(),
    contract.empresaCedulaJuridica.trim()
      ? `Céd. Jurídica: ${contract.empresaCedulaJuridica.trim()}`
      : '',
    contract.empresaDireccion.trim(),
    [
      contract.empresaTelefono.trim() ? `Tel. ${contract.empresaTelefono.trim()}` : '',
      contract.empresaCorreo.trim(),
    ]
      .filter(Boolean)
      .join(' · '),
  ].filter(Boolean);

  let cy = infoStartY;
  companyLines.forEach((line, idx) => {
    doc.setFont('helvetica', idx === 0 ? 'bold' : 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(...(idx === 0 ? charcoal : mutedText));
    const wrapped = doc.splitTextToSize(line, contentWidth - 62);
    doc.text(wrapped, margin, cy);
    cy += wrapped.length * 3.8;
  });

  // Caja derecha del Contrato
  const boxW = 56;
  const boxX = pageWidth - margin - boxW;
  const boxY = 13;
  doc.setFillColor(...subtleBg);
  doc.setDrawColor(...lightBorder);
  doc.roundedRect(boxX, boxY, boxW, 25, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...mutedText);
  doc.text('CONTRATO DE MOBILIARIO', boxX + boxW / 2, boxY + 5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...charcoal);
  doc.text(contractCodeLabel, boxX + boxW / 2, boxY + 12, {
    align: 'center',
  });

  doc.setDrawColor(...lightBorder);
  doc.line(boxX + 4, boxY + 14.8, boxX + boxW - 4, boxY + 14.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...mutedText);
  doc.text('Emisión:', boxX + 4, boxY + 19.2);
  doc.text('Moneda:', boxX + 4, boxY + 23);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...charcoal);
  doc.text(formatIsoDateEs(contract.fechaEmision), boxX + boxW - 4, boxY + 19.2, {
    align: 'right',
  });
  doc.text('USD ($)', boxX + boxW - 4, boxY + 23, {
    align: 'right',
  });

  y = Math.max(cy + 3, boxY + 28);
  doc.setDrawColor(...headerSlate);
  doc.setLineWidth(0.7);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  // Título Principal del Contrato
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...charcoal);
  doc.text(
    'CONTRATO DE DISEÑO, FABRICACIÓN E INSTALACIÓN',
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 5;
  if (contract.proyectoNombre.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...darkGrayDivider);
    doc.text(
      `Proyecto: ${contract.proyectoNombre.trim()}`,
      pageWidth / 2,
      y,
      { align: 'center' }
    );
    y += 5.5;
  } else {
    y += 2.5;
  }

  // 1. CLÁUSULA PRIMERA
  drawClauseHeading('1. CLÁUSULA PRIMERA: COMPARECENCIA Y OBJETO');
  const comparecenciaText = `Entre nosotros: ${
    contract.empresaRazonSocial.trim() || 'G FIVE CO SRL'
  }, cédula jurídica número ${
    contract.empresaCedulaJuridica.trim() || '3-102-911183'
  }, operando comercialmente bajo el nombre "${
    contract.empresaNombreComercial.trim() || 'OLMO'
  }", representada en este acto por ${
    contract.representanteNombre.trim() || '[Representante Legal]'
  }, cédula de identidad número ${
    contract.representanteCedula.trim() || '[Cédula Representante]'
  }, con domicilio en ${
    contract.representanteDomicilio.trim() || '[Domicilio Representante]'
  }, en adelante denominada "${
    contract.empresaNombreComercial.trim() || 'OLMO'
  }"; y por otra parte, ${
    contract.clienteNombre.trim() || '[Nombre del Cliente]'
  }, identificación número ${
    contract.clienteIdentificacion.trim() || '[Cédula / Pasaporte]'
  }, vecino(a) de ${
    contract.clienteDireccion.trim() || '[Dirección del Cliente]'
  }, en adelante denominado(a) "EL CLIENTE", convenimos celebrar el presente contrato.`;

  drawParagraph(comparecenciaText, {
    subtitle: '1. Cláusula Primera: Comparecencia',
  });
  drawParagraph(contract.clausulaPrimeraObjeto, {
    bottomGap: 5,
    subtitle: '1. Cláusula Primera: Comparecencia',
  });

  // 2. CLÁUSULA SEGUNDA
  drawClauseHeading(
    '2. CLÁUSULA SEGUNDA: ESPECIFICACIONES TÉCNICAS DEL MOBILIARIO'
  );
  drawParagraph(contract.clausulaSegundaIntro, {
    subtitle: '2. Cláusula Segunda: Mobiliario',
  });

  const blocks = contract.muebles ?? [];
  blocks.forEach((block, bIdx) => {
    const visibleAccs = (block.accesorios ?? []).filter(
      (acc) => acc.visible !== false
    );
    const includeAcc =
      block.incluirAccesorios !== false && visibleAccs.length > 0;
    const titleText = `2.${bIdx + 1} ${block.titulo.trim() || `Mobiliario ${bIdx + 1}`}`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    const wrappedTitle = doc.splitTextToSize(titleText, contentWidth);
    const titleNeededMm = wrappedTitle.length * 4.4 + (block.descripcion.trim() ? 10 : 5);
    ensureSpace(titleNeededMm, '2. Cláusula Segunda: Mobiliario');

    // Tipografía limpia sin recuadro gris/beige
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(...charcoal);
    doc.text(wrappedTitle, margin, y);
    y += wrappedTitle.length * 4.5 + 1.5;

    if (block.descripcion.trim()) {
      drawParagraph(block.descripcion, {
        fontSize: 8.5,
        lineHeight: 4.2,
        bottomGap: includeAcc ? 2.5 : 4.5,
        subtitle: '2. Cláusula Segunda: Mobiliario',
      });
    } else {
      y += includeAcc ? 1.5 : 3;
    }

    if (includeAcc) {
      const accRows = visibleAccs.map((acc) => [
        acc.articulo || '—',
        acc.incluye,
        acc.cantidadReferencia?.trim() || '—',
      ]);

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin, bottom: bottomReservedMm },
        theme: 'grid',
        headStyles: {
          fillColor: headerSlate,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 7.8,
          cellPadding: 2.2,
        },
        styles: {
          font: 'helvetica',
          fontSize: 8,
          cellPadding: 2.2,
          lineColor: lightBorder,
          lineWidth: 0.25,
          textColor: charcoal,
        },
        columnStyles: {
          0: { cellWidth: contentWidth * 0.48 },
          1: {
            cellWidth: contentWidth * 0.18,
            halign: 'center',
            fontStyle: 'bold',
          },
          2: { cellWidth: contentWidth * 0.34 },
        },
        head: [['ARTÍCULOS / ACCESORIOS', 'INCLUYE', 'CANTIDAD / REFERENCIA']],
        body: accRows,
        didDrawPage: (hookData) => {
          if (
            hookData.pageNumber > 1 &&
            hookData.cursor?.y &&
            hookData.cursor.y < 32
          ) {
            drawContinuationHeader('2. Cláusula Segunda: Mobiliario');
          }
        },
      });
      y = (doc.lastAutoTable?.finalY ?? y + 20) + 5.5;
    }
  });

  // 3. CLÁUSULA TERCERA
  drawClauseHeading(
    '3. CLÁUSULA TERCERA: DISEÑO, APROBACIÓN Y CONDICIONES DE OBRA'
  );
  const clause3Sections: Array<[string, string]> = [
    ['3.1 Diseño:', contract.clausulaTerceraDiseno],
    ['3.2 Detalles de la obra:', contract.clausulaTerceraDetallesObra],
    ['3.3 Visitas al inmueble:', contract.clausulaTerceraVisitasInmueble],
    ['3.4 Aceptación de diseño:', contract.clausulaTerceraAceptacionDiseno],
    ['3.5 Modificaciones posteriores:', contract.clausulaTerceraModificaciones],
    [
      '3.6 Disponibilidad de materiales:',
      contract.clausulaTerceraDisponibilidadMateriales,
    ],
  ];
  clause3Sections.forEach(([prefix, content]) => {
    if (!content.trim()) return;
    drawParagraph(content, {
      boldPrefix: prefix,
      bottomGap: 3,
      subtitle: '3. Cláusula Tercera: Diseño y Obra',
    });
  });
  y += 2;

  // 4. CLÁUSULA CUARTA
  drawClauseHeading('4. CLÁUSULA CUARTA: PRECIO, MONEDA Y FORMA DE PAGO');
  const paymentSummary = computeContractPaymentSummary(contract);

  // 4.1 Precio total — tipografía limpia sin recuadro gris/beige
  ensureSpace(14, '4. Cláusula Cuarta: Precio y Pagos');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...charcoal);
  doc.text('4.1 Precio total:', margin, y);
  doc.setFontSize(9.6);
  doc.text(
    `USD ${formatUsdAmount(contract.montoTotalUsd)}`,
    pageWidth - margin,
    y,
    { align: 'right' }
  );
  y += 5.5;

  // 4.2 Cronograma de pagos + tabla
  drawParagraph(
    'El monto total pactado se cancelará conforme al siguiente desglose de tractos:',
    {
      boldPrefix: '4.2 Cronograma de pagos:',
      bottomGap: 2.5,
      subtitle: '4. Cláusula Cuarta: Precio y Pagos',
    }
  );

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: bottomReservedMm },
    theme: 'grid',
    headStyles: {
      fillColor: headerSlate,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      cellPadding: 2.4,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8.1,
      cellPadding: 2.4,
      lineColor: lightBorder,
      lineWidth: 0.25,
      textColor: charcoal,
    },
    columnStyles: {
      0: { cellWidth: 36, fontStyle: 'bold' },
      1: { cellWidth: 22, halign: 'right' },
      2: { cellWidth: contentWidth - 94 },
      3: { cellWidth: 36, halign: 'right', fontStyle: 'bold' },
    },
    head: [['TRACTO', '%', 'CONDICIÓN DE PAGO', 'MONTO (USD)']],
    body: [
      ...paymentSummary.rows.map((r) => [
        r.concepto || 'Tracto',
        `${r.porcentaje}%`,
        r.condicion || '—',
        formatUsdAmount(r.montoUsd),
      ]),
      [
        {
          content: 'TOTAL',
          styles: { fillColor: subtleBg, fontStyle: 'bold' },
        },
        {
          content: `${paymentSummary.totalPorcentaje}%`,
          styles: { fillColor: subtleBg, fontStyle: 'bold', halign: 'right' },
        },
        {
          content: 'Total contractual pactado',
          styles: { fillColor: subtleBg, textColor: mutedText },
        },
        {
          content: formatUsdAmount(paymentSummary.totalUsd),
          styles: { fillColor: subtleBg, fontStyle: 'bold', halign: 'right' },
        },
      ],
    ],
  });

  y = (doc.lastAutoTable?.finalY ?? y + 26) + 5.5;

  drawParagraph(contract.clausulaCuartaMonedaTipoCambio, {
    boldPrefix: '4.3 Moneda y tipo de cambio (BCCR):',
    subtitle: '4. Cláusula Cuarta: Precio y Pagos',
  });
  drawParagraph(contract.clausulaCuartaInteresesMoratorios, {
    boldPrefix: `4.4 Intereses moratorios (${contract.interesMoratorioPorcentaje}% / ${contract.horasGraciaMora}h):`,
    subtitle: '4. Cláusula Cuarta: Precio y Pagos',
  });
  drawParagraph(contract.clausulaCuartaPoliticaNoReembolso, {
    boldPrefix: '4.5 Política de no reembolso:',
    bottomGap: 4.5,
    subtitle: '4. Cláusula Cuarta: Precio y Pagos',
  });

  // 5. CLÁUSULA QUINTA
  drawClauseHeading(
    '5. CLÁUSULA QUINTA: PLAZOS DE FABRICACIÓN, TRANSPORTE Y ENTREGA'
  );
  const plazoSummary = `El plazo estimado de fabricación e instalación es de ${
    contract.plazoFabricacion.trim() || '12 a 16 semanas'
  } contadas a partir de la confirmación del primer tracto de pago, rectificación final de medidas y aprobación escrita de planos. La entrega e instalación se realizará en: ${
    contract.ubicacionEntrega.trim() ||
    contract.clienteDireccion.trim() ||
    '[Ubicación de entrega]'
  }, coordinando previamente con al menos ${
    Number.isFinite(contract.diasAntelacionAviso)
      ? contract.diasAntelacionAviso
      : 2
  } días hábiles de antelación.`;

  drawParagraph(plazoSummary, {
    boldPrefix: '5.1 Plazo de fabricación y entrega:',
    subtitle: '5. Cláusula Quinta: Plazos y Entrega',
  });
  drawParagraph(contract.clausulaQuintaFuerzaMayor, {
    boldPrefix: '5.2 Fuerza mayor y eximentes:',
    subtitle: '5. Cláusula Quinta: Plazos y Entrega',
  });
  drawParagraph(contract.clausulaQuintaTransporteAcceso, {
    boldPrefix: '5.3 Transporte y acceso:',
    subtitle: '5. Cláusula Quinta: Plazos y Entrega',
  });
  drawParagraph(contract.clausulaQuintaCondicionesSitioClima, {
    boldPrefix: '5.4 Condiciones del sitio y clima:',
    bottomGap: 4.5,
    subtitle: '5. Cláusula Quinta: Plazos y Entrega',
  });

  // 6. CLÁUSULA SEXTA
  drawClauseHeading('6. CLÁUSULA SEXTA: INSTALACIÓN, RECEPCIÓN Y GARANTÍA');
  drawParagraph(contract.clausulaSextaAlteracionMuebles, {
    boldPrefix: '6.1 Alteración de muebles:',
    subtitle: '6. Cláusula Sexta: Instalación y Garantía',
  });
  drawParagraph(contract.clausulaSextaDuracionInstalacion, {
    boldPrefix: '6.2 Duración de instalación:',
    subtitle: '6. Cláusula Sexta: Instalación y Garantía',
  });
  drawParagraph(contract.clausulaSextaAccesoriosExclusiones, {
    boldPrefix: '6.3 Accesorios y exclusiones:',
    subtitle: '6. Cláusula Sexta: Instalación y Garantía',
  });
  drawParagraph(contract.clausulaSextaRevisionFinal, {
    boldPrefix: '6.4 Revisión final y recepción:',
    bottomGap: 3.5,
    subtitle: '6. Cláusula Sexta: Instalación y Garantía',
  });

  drawParagraph(
    'OLMO otorga la siguiente cobertura de garantía limitada por defectos de fabricación e instalación bajo uso residencial normal:',
    {
      boldPrefix: '6.5 Términos de la garantía:',
      bottomGap: 2.5,
      subtitle: '6. Cláusula Sexta: Instalación y Garantía',
    }
  );

  const warrantyRows = (contract.garantias ?? []).map((g) => [
    g.elemento || '—',
    g.periodo || '—',
  ]);
  if (warrantyRows.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin, bottom: bottomReservedMm },
      theme: 'grid',
      headStyles: {
        fillColor: headerSlate,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.8,
        cellPadding: 2.3,
      },
      styles: {
        font: 'helvetica',
        fontSize: 8.1,
        cellPadding: 2.3,
        lineColor: lightBorder,
        lineWidth: 0.25,
        textColor: charcoal,
      },
      columnStyles: {
        0: { cellWidth: contentWidth * 0.65, fontStyle: 'bold' },
        1: { cellWidth: contentWidth * 0.35 },
      },
      head: [['ELEMENTO CUBIERTO', 'PERÍODO DE GARANTÍA']],
      body: warrantyRows,
    });
    y = (doc.lastAutoTable?.finalY ?? y + 20) + 6;
  }

  // CIERRE Y FIRMAS
  const closingSentence = `En fe de lo anterior y conformes con el alcance, términos y condiciones de este documento, suscribimos el presente contrato en ${
    contract.lugarFirma.trim() || 'San José, Costa Rica'
  }, a los ${contract.diaFirma.trim() || '__'} días del mes de ${
    contract.mesFirma.trim() || '________'
  } del año ${contract.anioFirma.trim() || '____'}.`;

  ensureSpace(46, 'Cierre y Firmas');
  drawParagraph(closingSentence, {
    bottomGap: 10,
    subtitle: 'Cierre y Firmas',
  });

  ensureSpace(34, 'Cierre y Firmas');
  const sigWidth = (contentWidth - 18) / 2;
  const leftSigX = margin;
  const rightSigX = margin + sigWidth + 18;

  // Firma OLMO
  doc.setDrawColor(...headerSlate);
  doc.setLineWidth(0.45);
  doc.line(leftSigX, y + 10, leftSigX + sigWidth, y + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...charcoal);
  doc.text(
    `POR OLMO / ${contract.empresaRazonSocial.trim() || 'G FIVE CO SRL'}`,
    leftSigX + sigWidth / 2,
    y + 15,
    { align: 'center' }
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedText);
  doc.text(
    contract.representanteNombre.trim() || 'Representante Legal',
    leftSigX + sigWidth / 2,
    y + 19.5,
    { align: 'center' }
  );
  doc.text(
    `Céd. Jurídica: ${contract.empresaCedulaJuridica.trim() || '3-102-911183'}`,
    leftSigX + sigWidth / 2,
    y + 24,
    { align: 'center' }
  );

  // Firma Cliente
  doc.setDrawColor(...headerSlate);
  doc.line(rightSigX, y + 10, rightSigX + sigWidth, y + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...charcoal);
  doc.text('POR EL CLIENTE', rightSigX + sigWidth / 2, y + 15, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...mutedText);
  doc.text(
    contract.clienteNombre.trim() || 'Nombre completo del cliente',
    rightSigX + sigWidth / 2,
    y + 19.5,
    { align: 'center' }
  );
  doc.text(
    `Identificación: ${contract.clienteIdentificacion.trim() || '________________'}`,
    rightSigX + sigWidth / 2,
    y + 24,
    { align: 'center' }
  );

  // Pie de página global
  const totalPages = doc.getNumberOfPages();
  const footerCompanyLabel = `${
    contract.empresaRazonSocial.trim() || 'G FIVE CO SRL'
  } · ${contract.empresaCedulaJuridica.trim() || '3-102-911183'} · ${
    contract.empresaNombreComercial.trim() || 'OLMO'
  }`;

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
      doc.text(footerCompanyLabel, margin, footerY);
      doc.text(
        `Contrato ${contractCodeLabel}  ·  Página ${i} de ${totalPages}`,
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
      doc.text(footerCompanyLabel, margin, footerY);
      doc.text(
        `Contrato ${contractCodeLabel}  ·  Página ${i} de ${totalPages}`,
        pageWidth - margin,
        footerY,
        { align: 'right' }
      );
    }
  }

  const fileName = buildContractPdfFileName(contract);
  const pdfBlob = doc.output('blob');
  const saveRes = await savePdfBlobLocally(pdfBlob, fileName);
  if (saveRes.canceled) {
    return { fileName, canceled: true };
  }
  return { fileName };
}
