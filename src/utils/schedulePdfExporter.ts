import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { ProjectRecord } from '../types/proforma';
import { formatDateSpanish } from './formatters';
import {
  buildIsoCalendarMonths,
  buildIsoWeeksForYear,
  MONTH_NAMES_ES,
  packBatchesIntoLanes,
  PROJECT_WEEKLY_STAGE_META,
  PROJECT_WEEKLY_STAGES,
} from './projectsCloudSync';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r || 140, g || 90, b || 50];
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isFinite(r) ? r : 140,
    Number.isFinite(g) ? g : 90,
    Number.isFinite(b) ? b : 50,
  ];
}

function safeFileSlug(text: string): string {
  return String(text || 'proyecto')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

/**
 * Generates and immediately downloads a real landscape PDF for the
 * multiproyecto Control Anual (Gantt) of Venta ganada projects.
 */
export function exportGeneralSchedulePdf(
  projects: ProjectRecord[],
  year: number
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'letter',
  });

  const pageW = doc.internal.pageSize.getWidth(); // 279.4
  const pageH = doc.internal.pageSize.getHeight(); // 215.9
  const marginX = 10;
  const labelColW = 54;
  const chartX = marginX + labelColW;
  const chartW = pageW - marginX - chartX;
  const weekW = chartW / 52;

  const isoWeeks = buildIsoWeeksForYear(year);
  const monthSpans: Array<{ label: string; startWeek: number; count: number }> = [];
  isoWeeks.forEach((w) => {
    const mIdx = Number(w.startDate.slice(5, 7)) - 1;
    const label = MONTH_NAMES_ES[Math.min(11, Math.max(0, mIdx))].slice(0, 3);
    const last = monthSpans[monthSpans.length - 1];
    if (last && last.label === label) {
      last.count += 1;
    } else {
      monthSpans.push({ label, startWeek: w.weekNumber, count: 1 });
    }
  });

  const drawHeader = () => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(24, 24, 27);
    doc.text(`OLMO — Control Anual de Proyectos (${year})`, marginX, 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 106);
    doc.text(
      `Proyectos con Venta ganada: ${projects.length}  ·  Generado el ${new Date().toLocaleDateString('es-CR')}`,
      marginX,
      16.5
    );

    // Stage legend (10 OLMO execution stages)
    let lx = marginX;
    let ly = 21.5;
    doc.setFontSize(6.5);
    PROJECT_WEEKLY_STAGES.forEach((st) => {
      const meta = PROJECT_WEEKLY_STAGE_META[st];
      const [r, g, b] = hexToRgb(meta.hex);
      const text = `${meta.short}: ${meta.label}`;
      const itemW = doc.getTextWidth(text) + 7.5;
      if (lx + itemW > pageW - marginX) {
        lx = marginX;
        ly += 4.5;
      }
      doc.setFillColor(r, g, b);
      doc.roundedRect(lx, ly - 2.6, 3.2, 3.2, 0.5, 0.5, 'F');
      doc.setTextColor(63, 63, 70);
      doc.text(text, lx + 4.2, ly);
      lx += itemW;
    });

    const headerTop = ly + 4;
    // Month header strip
    doc.setFillColor(248, 247, 244);
    doc.rect(marginX, headerTop, pageW - marginX * 2, 9.5, 'F');
    doc.setDrawColor(220, 218, 211);
    doc.setLineWidth(0.2);
    doc.line(marginX, headerTop + 9.5, pageW - marginX, headerTop + 9.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(63, 63, 70);
    doc.text('Proyecto', marginX + 2, headerTop + 6);

    monthSpans.forEach((ms) => {
      const mx = chartX + (ms.startWeek - 1) * weekW;
      const mw = ms.count * weekW;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(82, 82, 91);
      doc.text(ms.label.toUpperCase(), mx + mw / 2, headerTop + 3.8, {
        align: 'center',
      });
      doc.setDrawColor(228, 226, 220);
      doc.line(mx, headerTop, mx, headerTop + 9.5);
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.4);
    doc.setTextColor(110, 110, 118);
    for (let w = 1; w <= 52; w++) {
      const wx = chartX + (w - 1) * weekW + weekW / 2;
      doc.text(String(w).padStart(2, '0'), wx, headerTop + 8, {
        align: 'center',
      });
    }

    return headerTop + 9.5;
  };

  let curY = drawHeader();

  if (projects.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(113, 113, 122);
    doc.text(
      'No hay proyectos con estado "Venta ganada" para mostrar en este año.',
      marginX,
      curY + 12
    );
  } else {
    projects.forEach((project) => {
      const yearBatches = (project.seguimiento.lotesSemanales ?? []).filter(
        (b) => b.year === year
      );
      const packed = packBatchesIntoLanes(yearBatches);
      const laneCount =
        packed.length > 0 ? Math.max(...packed.map((b) => b.lane)) + 1 : 1;
      const laneH = 5.4;
      const rowH = Math.max(11, laneCount * laneH + 4.5);

      if (curY + rowH > pageH - 14) {
        doc.addPage();
        curY = drawHeader();
      }

      // Subtle month guide lines (clean minimalist Gantt)
      doc.setDrawColor(240, 238, 232);
      doc.setLineWidth(0.15);
      monthSpans.forEach((ms) => {
        const mx = chartX + (ms.startWeek - 1) * weekW;
        doc.line(mx, curY, mx, curY + rowH);
      });

      // Project name & ID/location (no color square)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(24, 24, 27);
      const shortName =
        project.nombre.length > 31
          ? `${project.nombre.slice(0, 29)}…`
          : project.nombre;
      doc.text(shortName, marginX + 2, curY + 5.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.8);
      doc.setTextColor(113, 113, 122);
      doc.text(
        `${project.idProyecto}${project.ubicacion ? ` · ${project.ubicacion.slice(0, 22)}` : ''}`,
        marginX + 2,
        curY + 8.3
      );

      // Continuous stage-colored bars (no text label inside)
      packed.forEach((batch) => {
        const bx = chartX + (batch.semanaInicio - 1) * weekW + 0.3;
        const bw = Math.max(
          weekW - 0.6,
          (batch.semanaFin - batch.semanaInicio + 1) * weekW - 0.6
        );
        const by = curY + 2.2 + batch.lane * laneH;
        const bh = 4.3;

        const stageMeta = PROJECT_WEEKLY_STAGE_META[batch.etapa];
        const [sr, sg, sb] = hexToRgb(stageMeta?.hex ?? '#0284C7');
        doc.setFillColor(sr, sg, sb);
        doc.roundedRect(bx, by, bw, bh, 0.8, 0.8, 'F');
      });

      // Soft bottom row separator
      doc.setDrawColor(232, 230, 224);
      doc.setLineWidth(0.2);
      doc.line(marginX, curY + rowH, pageW - marginX, curY + rowH);
      curY += rowH;
    });
  }

  // Detail table of all scheduled batches on a second page if any exist
  const tableRows: string[][] = [];
  projects.forEach((project) => {
    const yearBatches = (project.seguimiento.lotesSemanales ?? [])
      .filter((b) => b.year === year)
      .sort((a, b) => a.semanaInicio - b.semanaInicio);
    yearBatches.forEach((b) => {
      const dateLabel =
        b.fechaInicio && b.fechaFin
          ? `${formatDateSpanish(b.fechaInicio)} – ${formatDateSpanish(b.fechaFin)}`
          : b.fechaInicio
            ? formatDateSpanish(b.fechaInicio)
            : b.fechaExacta
              ? formatDateSpanish(b.fechaExacta)
              : '—';
      tableRows.push([
        project.idProyecto,
        project.nombre,
        b.etapa,
        `S${String(b.semanaInicio).padStart(2, '0')}–S${String(b.semanaFin).padStart(2, '0')}`,
        dateLabel,
        b.nota || '—',
      ]);
    });
  });

  if (tableRows.length > 0) {
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(24, 24, 27);
    doc.text(`Detalle de Lotes Programados (${year})`, marginX, 13);

    autoTable(doc, {
      startY: 17,
      margin: { left: marginX, right: marginX },
      head: [['ID', 'Proyecto', 'Etapa', 'Semanas', 'Fechas', 'Nota']],
      body: tableRows,
      styles: { fontSize: 7.5, cellPadding: 2, textColor: [39, 39, 42] },
      headStyles: { fillColor: [26, 26, 26], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [250, 249, 246] },
    });
  }

  doc.save(`OLMO_Cronograma_General_${year}.pdf`);
}

/**
 * Generates and immediately downloads a real landscape PDF for a single
 * project's 12-month ISO calendar and continuous execution batches.
 */
export function exportProjectSchedulePdf(
  project: ProjectRecord,
  year: number
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'letter',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const marginX = 10;
  const [pr, pg, pb] = hexToRgb('#1A1A1A');
  const months = buildIsoCalendarMonths(year);
  const weekEntries = project.seguimiento.weeklyEntries ?? {};

  // Header
  doc.setFillColor(pr, pg, pb);
  doc.roundedRect(marginX, 9, 2.5, 10, 0.5, 0.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(24, 24, 27);
  doc.text(`Cronograma — ${project.nombre}`, marginX + 5, 13.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 100, 106);
  doc.text(
    `ID: ${project.idProyecto}  ·  Ubicación: ${project.ubicacion || 'Sin definir'}  ·  Estado: ${project.seguimiento.estadoVenta || 'Sin asignar'}  ·  Año ${year}`,
    marginX + 5,
    18
  );

  // Legend (10 OLMO stages, wraps cleanly across lines)
  let lx = marginX;
  let ly = 23;
  doc.setFontSize(6.2);
  PROJECT_WEEKLY_STAGES.forEach((st) => {
    const meta = PROJECT_WEEKLY_STAGE_META[st];
    const [r, g, b] = hexToRgb(meta.hex);
    const label = `${meta.short}: ${meta.label}`;
    const itemW = doc.getTextWidth(label) + 6.5;
    if (lx + itemW > pageW - marginX) {
      lx = marginX;
      ly += 4;
    }
    doc.setFillColor(r, g, b);
    doc.roundedRect(lx, ly - 2.4, 2.8, 2.8, 0.4, 0.4, 'F');
    doc.setTextColor(63, 63, 70);
    doc.text(label, lx + 3.6, ly);
    lx += itemW;
  });

  // 12-month grid (4 cols x 3 rows)
  const cols = 4;
  const gapX = 3.5;
  const gapY = 3.5;
  const cardW = (pageW - marginX * 2 - gapX * (cols - 1)) / cols;
  const cardH = 38;
  const gridTop = ly + 3.5;
  const dayHeaders = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

  months.forEach((month, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = marginX + col * (cardW + gapX);
    const y = gridTop + row * (cardH + gapY);

    doc.setDrawColor(220, 218, 211);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, cardW, cardH, 1, 1, 'S');

    // Month title
    doc.setFillColor(248, 247, 244);
    doc.rect(x + 0.1, y + 0.1, cardW - 0.2, 5.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(24, 24, 27);
    doc.text(`${month.name} ${month.year}`, x + 2, y + 3.9);

    const sColW = 6.5;
    const dColW = (cardW - sColW) / 7;
    const headY = y + 9;
    doc.setFontSize(5.5);
    doc.setTextColor(140, 90, 50);
    doc.text('S', x + sColW / 2, headY, { align: 'center' });
    doc.setTextColor(120, 120, 128);
    dayHeaders.forEach((dh, dIdx) => {
      doc.text(dh, x + sColW + dIdx * dColW + dColW / 2, headY, {
        align: 'center',
      });
    });

    const rowCount = month.weeks.length;
    const rowH = Math.min(4.6, (cardH - 10.5) / Math.max(1, rowCount));
    month.weeks.forEach((weekRow, wIdx) => {
      const ry = y + 10.2 + wIdx * rowH;
      const entry = weekEntries[weekRow.weekKey];
      const stageMeta = entry?.stage
        ? PROJECT_WEEKLY_STAGE_META[entry.stage]
        : null;

      if (stageMeta) {
        const [sr, sg, sb] = hexToRgb(stageMeta.softBg);
        doc.setFillColor(sr, sg, sb);
        doc.rect(x + sColW, ry, cardW - sColW - 0.2, rowH - 0.3, 'F');

        const [hr, hg, hb] = hexToRgb(stageMeta.hex);
        doc.setFillColor(hr, hg, hb);
        doc.rect(x + 0.2, ry, sColW - 0.3, rowH - 0.3, 'F');
        doc.setTextColor(255, 255, 255);
      } else {
        doc.setFillColor(244, 244, 245);
        doc.rect(x + 0.2, ry, sColW - 0.3, rowH - 0.3, 'F');
        doc.setTextColor(82, 82, 91);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.2);
      doc.text(
        String(weekRow.weekNumber).padStart(2, '0'),
        x + sColW / 2,
        ry + rowH * 0.65,
        { align: 'center' }
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.4);
      weekRow.days.forEach((d, dIdx) => {
        if (d.inMonth) {
          doc.setTextColor(24, 24, 27);
        } else {
          doc.setTextColor(180, 180, 186);
        }
        doc.text(
          String(d.day),
          x + sColW + dIdx * dColW + dColW / 2,
          ry + rowH * 0.65,
          { align: 'center' }
        );
      });
    });
  });

  // Batches summary table below the 12-month grid
  const yearBatches = (project.seguimiento.lotesSemanales ?? [])
    .filter((b) => b.year === year)
    .sort((a, b) => a.semanaInicio - b.semanaInicio);

  if (yearBatches.length > 0) {
    autoTable(doc, {
      startY: gridTop + 3 * (cardH + gapY) + 2,
      margin: { left: marginX, right: marginX },
      head: [['Etapa', 'Semanas', 'Fechas', 'Nota']],
      body: yearBatches.map((b) => {
        const dateLabel =
          b.fechaInicio && b.fechaFin
            ? `${formatDateSpanish(b.fechaInicio)} – ${formatDateSpanish(b.fechaFin)}`
            : b.fechaInicio
              ? formatDateSpanish(b.fechaInicio)
              : b.fechaExacta
                ? formatDateSpanish(b.fechaExacta)
                : '—';
        return [
          b.etapa,
          `S${String(b.semanaInicio).padStart(2, '0')}–S${String(b.semanaFin).padStart(2, '0')}`,
          dateLabel,
          b.nota || '—',
        ];
      }),
      styles: { fontSize: 7.5, cellPadding: 1.8, textColor: [39, 39, 42] },
      headStyles: { fillColor: [pr, pg, pb], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [250, 249, 246] },
    });
  }

  doc.save(`OLMO_Cronograma_${safeFileSlug(project.nombre)}_${year}.pdf`);
}
