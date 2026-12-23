import { CONTROL_PROYECTOS_WEBAPP_URL } from '../data/defaults';
import {
  DrivePdfRef,
  OperationalDocSection,
  ProformaFollowUpAction,
  ProformaFollowUpNote,
  ProformaFollowUpReminder,
  ProformaPipelineStage,
  ProjectFollowUpData,
  ProjectLinkedProformaRef,
  ProjectRecord,
  ProjectSaleStatus,
  ProjectWeeklyBatch,
  ProjectWeeklyEntry,
  ProjectWeeklyStage,
  ProjectWeeklyStatus,
} from '../types/proforma';
import {
  formatAuthPermissionError,
  getActiveActorPayloadFields,
  hasServerBitacoraLogFlag,
} from './securityApi';

export { CONTROL_PROYECTOS_WEBAPP_URL };

export const PROJECT_PIPELINE_STAGES: ProformaPipelineStage[] = [
  'En proceso',
  'Cotizada',
  'Darle seguimiento',
  'Negociación',
  'Por ajustar',
  'Ganada',
  'Cerrada',
  'Version descartada',
];

export const PROJECTS_APPS_SCRIPT_TEMPLATE = `/**
 * Google Apps Script (Code.gs) independiente para la hoja "PROYECTOS".
 * Columnas:
 * ID_Proyecto | Nombre | Ubicación | Proformas_Vinculadas | Seguimiento_JSON | Actualizado | Estado_Kanban
 */
function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getProyectosSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("PROYECTOS");
  if (!sheet) {
    sheet = ss.insertSheet("PROYECTOS");
    sheet.appendRow(["ID_Proyecto", "Nombre", "Ubicación", "Proformas_Vinculadas", "Seguimiento_JSON", "Actualizado"]);
  }
  return sheet;
}

function findRowById_(sheet, idProyecto) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return -1;
  var target = String(idProyecto || "").trim().toLowerCase();
  var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || "").trim().toLowerCase() === target) return i + 2;
  }
  return -1;
}

function doGet() {
  try {
    var sheet = getProyectosSheet_();
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) return jsonOut({ ok: true, items: [] });
    var values = sheet.getRange(2, 1, lastRow - 1, Math.max(6, sheet.getLastColumn())).getValues();
    var items = [];
    for (var i = 0; i < values.length; i++) {
      var r = values[i];
      var id = String(r[0] || "").trim();
      if (!id) continue;
      items.push({
        ID_Proyecto: id,
        Nombre: String(r[1] || ""),
        "Ubicación": String(r[2] || ""),
        Proformas_Vinculadas: String(r[3] || "[]"),
        Seguimiento_JSON: String(r[4] || "{}"),
        Actualizado: String(r[5] || "")
      });
    }
    return jsonOut({ ok: true, items: items });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var action = String(body.action || "");
    var sheet = getProyectosSheet_();
    var nowIso = new Date().toISOString();

    if (action === "updateBasic") {
      var rowIdx = findRowById_(sheet, body.idProyecto || body.ID_Proyecto);
      if (rowIdx < 0) return jsonOut({ ok: false, error: "Proyecto no encontrado" });
      sheet.getRange(rowIdx, 2).setValue(String(body.nombre || body.Nombre || ""));
      sheet.getRange(rowIdx, 3).setValue(String(body.ubicacion || body.Ubicación || ""));
      sheet.getRange(rowIdx, 6).setValue(nowIso);
      return jsonOut({ ok: true, mode: "updatedBasic", idProyecto: body.idProyecto });
    }

    if (action === "duplicateProyecto") {
      var srcIdx = findRowById_(sheet, body.sourceIdProyecto || body.idProyecto || body.ID_Proyecto);
      if (srcIdx < 0) return jsonOut({ ok: false, error: "Proyecto origen no encontrado" });
      var srcVals = sheet.getRange(srcIdx, 1, 1, 3).getValues()[0];
      var newId = String(body.newIdProyecto || ("PRY-" + Date.now()));
      var newName = String(body.nombre || (String(srcVals[1] || "") + " (copia)"));
      var newLoc = String(body.ubicacion || srcVals[2] || "");
      sheet.appendRow([newId, newName, newLoc, "[]", JSON.stringify({ stage: "En proceso", weeklyEntries: {}, linkedProformas: [] }), nowIso]);
      return jsonOut({ ok: true, mode: "duplicated", idProyecto: newId, nombre: newName, ubicacion: newLoc });
    }

    if (action === "deleteProyecto") {
      var delIdx = findRowById_(sheet, body.idProyecto || body.ID_Proyecto);
      if (delIdx < 0) return jsonOut({ ok: false, error: "Proyecto no encontrado" });
      sheet.deleteRow(delIdx);
      return jsonOut({ ok: true, mode: "deleted", idProyecto: body.idProyecto || body.ID_Proyecto });
    }

    if (action === "saveProyecto" || action === "createProyecto") {
      var p = body.proyecto || body;
      var id = String(body.idProyecto || p.ID_Proyecto || p.idProyecto || ("PRY-" + Date.now())).trim();
      var linked = typeof p.Proformas_Vinculadas === "string" ? p.Proformas_Vinculadas : JSON.stringify(p.proformasVinculadas || []);
      var seg = typeof p.Seguimiento_JSON === "string" ? p.Seguimiento_JSON : JSON.stringify(p.seguimiento || {});
      var estadoKanban = String(body.Estado_Kanban || body.estadoVenta || p.Estado_Kanban || p.estadoVenta || "Sin asignar").trim();
      var rowData = [id, String(p.Nombre || p.nombre || ""), String(p["Ubicación"] || p.ubicacion || ""), linked, seg, nowIso, estadoKanban];
      var found = findRowById_(sheet, id);
      if (found > 0) {
        sheet.getRange(found, 1, 1, rowData.length).setValues([rowData]);
        return jsonOut({ ok: true, mode: "updated", idProyecto: id });
      }
      sheet.appendRow(rowData);
      return jsonOut({ ok: true, mode: "created", idProyecto: id });
    }

    return jsonOut({ ok: false, error: "Acción no reconocida" });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}`;

export interface IsoWeekInfo {
  weekNumber: number; // 1..52
  weekCode: string; // "S01".."S52"
  weekKey: string; // "2026-S01"
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  rangeLabel: string; // "29 dic – 4 ene"
}

const MONTH_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

function toIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDayMonth(d: Date): string {
  return `${d.getUTCDate()} ${MONTH_SHORT_ES[d.getUTCMonth()]}`;
}

export function getCurrentIsoWeekKey(now = new Date()): {
  year: number;
  weekNumber: number;
  weekKey: string;
} {
  const target = new Date(
    Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  );
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const firstDayNr = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNr + 3);
  const diff = target.getTime() - firstThursday.getTime();
  const weekNumber = Math.min(
    52,
    Math.max(1, 1 + Math.round(diff / (7 * 24 * 60 * 60 * 1000)))
  );
  const year = target.getUTCFullYear();
  return {
    year,
    weekNumber,
    weekKey: `${year}-S${String(weekNumber).padStart(2, '0')}`,
  };
}

/**
 * Calculates the ISO year & week number (clamped 1..52) for a YYYY-MM-DD date string
 * in UTC so timezone offsets never shift the week.
 */
export function getIsoWeekFromDate(dateIso: string): {
  year: number;
  weekNumber: number;
  weekKey: string;
} | null {
  const m = String(dateIso ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo, day));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return getCurrentIsoWeekKey(
    new Date(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate())
  );
}

export function buildIsoWeeksForYear(year: number): IsoWeekInfo[] {
  // ISO week 1 is the week containing January 4th
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = (jan4.getUTCDay() + 6) % 7; // Monday=0 .. Sunday=6
  const week1Monday = new Date(jan4.getTime());
  week1Monday.setUTCDate(jan4.getUTCDate() - jan4Day);

  const weeks: IsoWeekInfo[] = [];
  for (let w = 1; w <= 52; w++) {
    const start = new Date(week1Monday.getTime());
    start.setUTCDate(week1Monday.getUTCDate() + (w - 1) * 7);
    const end = new Date(start.getTime());
    end.setUTCDate(start.getUTCDate() + 6);
    const weekCode = `S${String(w).padStart(2, '0')}`;
    weeks.push({
      weekNumber: w,
      weekCode,
      weekKey: `${year}-${weekCode}`,
      startDate: toIsoDate(start),
      endDate: toIsoDate(end),
      rangeLabel: `${formatShortDayMonth(start)} – ${formatShortDayMonth(end)}`,
    });
  }
  return weeks;
}

export const DEFAULT_SCHEDULE_YEAR = 2027;

export const PROJECT_SALE_STATUSES: ProjectSaleStatus[] = [
  'Sin asignar',
  'Venta ganada',
  'Venta perdida',
];

export const PROJECT_SALE_STATUS_META: Record<
  ProjectSaleStatus,
  { label: ProjectSaleStatus; selectClass: string; badgeClass: string }
> = {
  'Sin asignar': {
    label: 'Sin asignar',
    selectClass:
      'border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200',
    badgeClass:
      'text-zinc-500 dark:text-zinc-400',
  },
  'Venta ganada': {
    label: 'Venta ganada',
    selectClass:
      'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200',
    badgeClass:
      'text-emerald-700 dark:text-emerald-400',
  },
  'Venta perdida': {
    label: 'Venta perdida',
    selectClass:
      'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/70 dark:text-rose-200',
    badgeClass:
      'text-rose-700 dark:text-rose-400',
  },
};

export const PROJECT_WEEKLY_STAGES: ProjectWeeklyStage[] = [
  'Toma de medidas',
  'Producción de planos y contrato',
  'Revisión y firma por parte del cliente',
  'Producción órdenes Italia',
  'Revisión y/o aprobación de órdenes Italia',
  'Producción Italia',
  'Transporte',
  'Desalmacenaje',
  'Revisión producto',
  'Instalación',
];

export const DEFAULT_SCHEDULE_PLAN_TEMPLATES: Array<{
  etapa: ProjectWeeklyStage;
  defaultWeeks: number;
}> = [
  { etapa: 'Toma de medidas', defaultWeeks: 1 },
  { etapa: 'Producción de planos y contrato', defaultWeeks: 1 },
  { etapa: 'Revisión y firma por parte del cliente', defaultWeeks: 1 },
  { etapa: 'Producción órdenes Italia', defaultWeeks: 3 },
  { etapa: 'Revisión y/o aprobación de órdenes Italia', defaultWeeks: 1 },
  { etapa: 'Producción Italia', defaultWeeks: 12 },
  { etapa: 'Transporte', defaultWeeks: 4 },
  { etapa: 'Desalmacenaje', defaultWeeks: 1 },
  { etapa: 'Revisión producto', defaultWeeks: 1 },
  { etapa: 'Instalación', defaultWeeks: 4 },
];

export const DEFAULT_PLATFORM_COLOR_PALETTE = [
  { name: 'Azul fuerte', hex: '#0055D4', rgb: 'rgb(0, 85, 212)' },
  { name: 'Naranja vivo', hex: '#FF6B00', rgb: 'rgb(255, 107, 0)' },
  { name: 'Verde esmeralda', hex: '#009E73', rgb: 'rgb(0, 158, 115)' },
  { name: 'Rojo carmesí', hex: '#D52B1E', rgb: 'rgb(213, 43, 30)' },
  { name: 'Amarillo oro', hex: '#F0E442', rgb: 'rgb(240, 228, 66)' },
  { name: 'Morado intenso', hex: '#7A28CB', rgb: 'rgb(122, 40, 203)' },
  { name: 'Celeste / Cian', hex: '#56B4E9', rgb: 'rgb(86, 180, 233)' },
  { name: 'Magenta / Rosa', hex: '#CC79A7', rgb: 'rgb(204, 121, 167)' },
  { name: 'Verde lima', hex: '#76B900', rgb: 'rgb(118, 185, 0)' },
  { name: 'Marrón tierra', hex: '#8C564B', rgb: 'rgb(140, 86, 75)' },
  { name: 'Gris pizarra', hex: '#5C6670', rgb: 'rgb(92, 102, 112)' },
  { name: 'Negro carbón', hex: '#1A1A1A', rgb: 'rgb(26, 26, 26)' },
] as const;

export const PROJECT_WEEKLY_STAGE_META: Record<
  ProjectWeeklyStage,
  {
    label: ProjectWeeklyStage;
    short: string;
    order: number;
    hex: string;
    softBg: string;
    cellClass: string;
    badgeClass: string;
    dayClass: string;
  }
> = {
  'Toma de medidas': {
    label: 'Toma de medidas',
    short: 'TM',
    order: 1,
    hex: '#0055D4',
    softBg: '#E6EFFB',
    cellClass:
      'border-[#80AAE9] bg-[#E6EFFB] text-[#003380] hover:bg-[#D1E2F8] dark:border-[#2B6FD6] dark:bg-[#002864]/70 dark:text-[#BFD7FF]',
    badgeClass:
      'border-[#80AAE9] bg-[#E6EFFB] text-[#003380] dark:border-[#2B6FD6] dark:bg-[#002864]/70 dark:text-[#BFD7FF]',
    dayClass:
      'bg-[#DCE9FB] text-[#002B6B] dark:bg-[#003685]/65 dark:text-[#CFE2FF]',
  },
  'Producción de planos y contrato': {
    label: 'Producción de planos y contrato',
    short: 'PC',
    order: 2,
    hex: '#FF6B00',
    softBg: '#FFF0E6',
    cellClass:
      'border-[#FFB580] bg-[#FFF0E6] text-[#8A3900] hover:bg-[#FFE0CC] dark:border-[#CC5600] dark:bg-[#5C2600]/70 dark:text-[#FFD6B8]',
    badgeClass:
      'border-[#FFB580] bg-[#FFF0E6] text-[#8A3900] dark:border-[#CC5600] dark:bg-[#5C2600]/70 dark:text-[#FFD6B8]',
    dayClass:
      'bg-[#FFE8D6] text-[#7A3200] dark:bg-[#6E2E00]/65 dark:text-[#FFDCC2]',
  },
  'Revisión y firma por parte del cliente': {
    label: 'Revisión y firma por parte del cliente',
    short: 'RF',
    order: 3,
    hex: '#009E73',
    softBg: '#E5F5F0',
    cellClass:
      'border-[#75CFB6] bg-[#E5F5F0] text-[#004D38] hover:bg-[#CCEBE2] dark:border-[#00805D] dark:bg-[#004734]/70 dark:text-[#B8F0DF]',
    badgeClass:
      'border-[#75CFB6] bg-[#E5F5F0] text-[#004D38] dark:border-[#00805D] dark:bg-[#004734]/70 dark:text-[#B8F0DF]',
    dayClass:
      'bg-[#D9F1EA] text-[#004230] dark:bg-[#00523C]/65 dark:text-[#C5F5E7]',
  },
  'Producción órdenes Italia': {
    label: 'Producción órdenes Italia',
    short: 'OI',
    order: 4,
    hex: '#D52B1E',
    softBg: '#FCEAE8',
    cellClass:
      'border-[#EA958F] bg-[#FCEAE8] text-[#7A1811] hover:bg-[#F8D6D3] dark:border-[#B52318] dark:bg-[#57110C]/70 dark:text-[#FBCBC7]',
    badgeClass:
      'border-[#EA958F] bg-[#FCEAE8] text-[#7A1811] dark:border-[#B52318] dark:bg-[#57110C]/70 dark:text-[#FBCBC7]',
    dayClass:
      'bg-[#FADEDB] text-[#6B150E] dark:bg-[#69140E]/65 dark:text-[#FCD2CE]',
  },
  'Revisión y/o aprobación de órdenes Italia': {
    label: 'Revisión y/o aprobación de órdenes Italia',
    short: 'AO',
    order: 5,
    hex: '#7A28CB',
    softBg: '#F2E9FA',
    cellClass:
      'border-[#BC93E5] bg-[#F2E9FA] text-[#42136E] hover:bg-[#E5D4F5] dark:border-[#6A23B0] dark:bg-[#38105E]/70 dark:text-[#E2C8FA]',
    badgeClass:
      'border-[#BC93E5] bg-[#F2E9FA] text-[#42136E] dark:border-[#6A23B0] dark:bg-[#38105E]/70 dark:text-[#E2C8FA]',
    dayClass:
      'bg-[#EBDDF8] text-[#3A1161] dark:bg-[#441373]/65 dark:text-[#E6D0FC]',
  },
  'Producción Italia': {
    label: 'Producción Italia',
    short: 'PI',
    order: 6,
    hex: '#56B4E9',
    softBg: '#EAF6FC',
    cellClass:
      'border-[#9ED2F1] bg-[#EAF6FC] text-[#0E4A6E] hover:bg-[#D5ECFA] dark:border-[#3A8FC2] dark:bg-[#103D59]/70 dark:text-[#C8EAFA]',
    badgeClass:
      'border-[#9ED2F1] bg-[#EAF6FC] text-[#0E4A6E] dark:border-[#3A8FC2] dark:bg-[#103D59]/70 dark:text-[#C8EAFA]',
    dayClass:
      'bg-[#DFF2FC] text-[#0B4263] dark:bg-[#124B6E]/65 dark:text-[#D2EEFC]',
  },
  Transporte: {
    label: 'Transporte',
    short: 'TR',
    order: 7,
    hex: '#CC79A7',
    softBg: '#FAF0F5',
    cellClass:
      'border-[#E6BDD3] bg-[#FAF0F5] text-[#6B2D4E] hover:bg-[#F4E1EB] dark:border-[#AD5B89] dark:bg-[#4D1F38]/70 dark:text-[#F5D2E5]',
    badgeClass:
      'border-[#E6BDD3] bg-[#FAF0F5] text-[#6B2D4E] dark:border-[#AD5B89] dark:bg-[#4D1F38]/70 dark:text-[#F5D2E5]',
    dayClass:
      'bg-[#F7E6EF] text-[#5C2543] dark:bg-[#5E2644]/65 dark:text-[#F7DAEA]',
  },
  Desalmacenaje: {
    label: 'Desalmacenaje',
    short: 'DE',
    order: 8,
    hex: '#76B900',
    softBg: '#F1F8E5',
    cellClass:
      'border-[#B9DC7A] bg-[#F1F8E5] text-[#3B5C00] hover:bg-[#E4F2CC] dark:border-[#5D9100] dark:bg-[#2F4A00]/70 dark:text-[#DCF2B3]',
    badgeClass:
      'border-[#B9DC7A] bg-[#F1F8E5] text-[#3B5C00] dark:border-[#5D9100] dark:bg-[#2F4A00]/70 dark:text-[#DCF2B3]',
    dayClass:
      'bg-[#E9F5D6] text-[#335000] dark:bg-[#3A5C00]/65 dark:text-[#E2F5BF]',
  },
  'Revisión producto': {
    label: 'Revisión producto',
    short: 'RP',
    order: 9,
    hex: '#8C564B',
    softBg: '#F4EDEB',
    cellClass:
      'border-[#C6AAA4] bg-[#F4EDEB] text-[#4A2B24] hover:bg-[#E9DBD7] dark:border-[#70433A] dark:bg-[#42251F]/70 dark:text-[#EBD5D0]',
    badgeClass:
      'border-[#C6AAA4] bg-[#F4EDEB] text-[#4A2B24] dark:border-[#70433A] dark:bg-[#42251F]/70 dark:text-[#EBD5D0]',
    dayClass:
      'bg-[#ECE1DE] text-[#40241E] dark:bg-[#522E27]/65 dark:text-[#F0DDD8]',
  },
  Instalación: {
    label: 'Instalación',
    short: 'IN',
    order: 10,
    hex: '#5C6670',
    softBg: '#EEF0F2',
    cellClass:
      'border-[#ACB3BA] bg-[#EEF0F2] text-[#282E33] hover:bg-[#DEE2E6] dark:border-[#4D555E] dark:bg-[#2D3338]/70 dark:text-[#DEE2E6]',
    badgeClass:
      'border-[#ACB3BA] bg-[#EEF0F2] text-[#282E33] dark:border-[#4D555E] dark:bg-[#2D3338]/70 dark:text-[#DEE2E6]',
    dayClass:
      'bg-[#E5E8EB] text-[#23282D] dark:bg-[#373E45]/65 dark:text-[#E3E7EB]',
  },
};

const WEEKDAY_NAMES_ES = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];

function parseUtcDate(dateIso: string): Date | null {
  const m = String(dateIso ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo, day));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

/**
 * Snaps a YYYY-MM-DD date to Monday: if it is already Monday it stays unchanged,
 * otherwise it advances to the following Monday so full ISO weeks are counted.
 */
export function getNextMondayIsoDate(dateIso: string): {
  adjustedDate: string;
  wasAdjusted: boolean;
  dayNameEs: string;
  startYear: number;
  startWeekNumber: number;
  startWeekCode: string;
} | null {
  const dt = parseUtcDate(dateIso);
  if (!dt) return null;
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offset = day === 1 ? 0 : day === 0 ? 1 : 8 - day;
  const monday = new Date(dt.getTime());
  monday.setUTCDate(dt.getUTCDate() + offset);
  const adjustedDate = toIsoDate(monday);
  const iso = getIsoWeekFromDate(adjustedDate);
  const startYear = iso?.year ?? monday.getUTCFullYear();
  const startWeekNumber = iso?.weekNumber ?? 1;
  return {
    adjustedDate,
    wasAdjusted: offset > 0,
    dayNameEs: WEEKDAY_NAMES_ES[day] ?? '',
    startYear,
    startWeekNumber,
    startWeekCode: `S${String(startWeekNumber).padStart(2, '0')}`,
  };
}

/**
 * Generates chained continuous weekly batches across the requested stages,
 * starting on the snapped Monday and splitting cleanly if a stage crosses
 * an ISO year boundary (so every batch satisfies semanaInicio <= semanaFin
 * within a single year).
 */
export function generateChainedScheduleBatches(
  startDateIso: string,
  stages: Array<{ etapa: ProjectWeeklyStage; weeks: number }>
): {
  batches: ProjectWeeklyBatch[];
  startMonday: string;
  wasAdjusted: boolean;
  endDate: string;
  startYear: number;
  startWeekCode: string;
  totalWeeks: number;
} | null {
  const snapped = getNextMondayIsoDate(startDateIso);
  if (!snapped) return null;
  const cursor = parseUtcDate(snapped.adjustedDate);
  if (!cursor) return null;

  const nowIso = new Date().toISOString();
  const batches: ProjectWeeklyBatch[] = [];
  let totalWeeks = 0;
  let lastEndDate = snapped.adjustedDate;

  stages.forEach(({ etapa, weeks }) => {
    const safeWeeks = Math.max(0, Math.min(52, Math.round(Number(weeks) || 0)));
    if (safeWeeks <= 0) return;

    let currentYear = -1;
    let chunkStartWeek = -1;
    let chunkEndWeek = -1;
    let chunkStartDate = '';
    let chunkEndDate = '';

    const flushChunk = () => {
      if (currentYear < 0 || chunkStartWeek < 0) return;
      batches.push({
        batchId: generateBatchId(),
        year: currentYear,
        etapa,
        semanaInicio: chunkStartWeek,
        semanaFin: Math.max(chunkStartWeek, chunkEndWeek),
        fechaInicio: chunkStartDate,
        fechaFin: chunkEndDate,
        updatedAt: nowIso,
      });
    };

    for (let i = 0; i < safeWeeks; i++) {
      const weekMonday = new Date(cursor.getTime());
      const weekSunday = new Date(cursor.getTime());
      weekSunday.setUTCDate(cursor.getUTCDate() + 6);
      const monIso = toIsoDate(weekMonday);
      const sunIso = toIsoDate(weekSunday);
      const isoInfo = getIsoWeekFromDate(monIso);
      const yr = isoInfo?.year ?? weekMonday.getUTCFullYear();
      const wk = isoInfo?.weekNumber ?? 1;

      if (yr === currentYear && wk >= chunkEndWeek) {
        chunkEndWeek = wk;
        chunkEndDate = sunIso;
      } else {
        flushChunk();
        currentYear = yr;
        chunkStartWeek = wk;
        chunkEndWeek = wk;
        chunkStartDate = monIso;
        chunkEndDate = sunIso;
      }

      lastEndDate = sunIso;
      totalWeeks += 1;
      cursor.setUTCDate(cursor.getUTCDate() + 7);
    }

    flushChunk();
  });

  return {
    batches,
    startMonday: snapped.adjustedDate,
    wasAdjusted: snapped.wasAdjusted,
    endDate: lastEndDate,
    startYear: batches[0]?.year ?? snapped.startYear,
    startWeekCode: snapped.startWeekCode,
    totalWeeks,
  };
}

export function generateBatchId(): string {
  return `lot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

const MS_PER_UTC_DAY = 24 * 60 * 60 * 1000;
const WEEKDAY_SHORT_ES_UTC = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function parseIsoDateToUtc(iso?: string): Date | null {
  const m = String(iso ?? '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo, day));
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function diffUtcDays(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / MS_PER_UTC_DAY);
}

export function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_UTC_DAY);
}

export interface TimelineDayColumn {
  dateIso: string;
  day: number;
  weekdayShort: string;
  label: string; // e.g. "Lun 4"
  isWeekend: boolean;
  isToday: boolean;
}

export function buildWeekCalendarDays(week: IsoWeekInfo): TimelineDayColumn[] {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const start = parseIsoDateToUtc(week.startDate);
  if (!start) return [];
  const days: TimelineDayColumn[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = addUtcDays(start, i);
    const dateIso = toIsoDate(dt);
    const dow = dt.getUTCDay();
    const weekdayShort = WEEKDAY_SHORT_ES_UTC[dow];
    const day = dt.getUTCDate();
    days.push({
      dateIso,
      day,
      weekdayShort,
      label: `${weekdayShort} ${day}`,
      isWeekend: dow === 0 || dow === 6,
      isToday: dateIso === todayIso,
    });
  }
  return days;
}

export function buildMonthCalendarDays(
  year: number,
  monthIndex: number
): TimelineDayColumn[] {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const totalDays = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const days: TimelineDayColumn[] = [];
  for (let d = 1; d <= totalDays; d++) {
    const dt = new Date(Date.UTC(year, monthIndex, d));
    const dateIso = toIsoDate(dt);
    const dow = dt.getUTCDay();
    const weekdayShort = WEEKDAY_SHORT_ES_UTC[dow];
    days.push({
      dateIso,
      day: d,
      weekdayShort,
      label: `${weekdayShort} ${d}`,
      isWeekend: dow === 0 || dow === 6,
      isToday: dateIso === todayIso,
    });
  }
  return days;
}

export interface BatchDateBounds {
  startDate: Date;
  endDate: Date;
  startIso: string;
  endIso: string;
  durationDays: number; // inclusive calendar days (>= 1)
}

export function resolveBatchDateBounds(
  batch: ProjectWeeklyBatch
): BatchDateBounds {
  const parsedStart = parseIsoDateToUtc(batch.fechaInicio);
  const parsedEnd = parseIsoDateToUtc(batch.fechaFin);
  if (parsedStart && parsedEnd && parsedEnd.getTime() >= parsedStart.getTime()) {
    return {
      startDate: parsedStart,
      endDate: parsedEnd,
      startIso: toIsoDate(parsedStart),
      endIso: toIsoDate(parsedEnd),
      durationDays: diffUtcDays(parsedStart, parsedEnd) + 1,
    };
  }
  const isoWeeks = buildIsoWeeksForYear(batch.year);
  const wStart =
    isoWeeks[Math.max(0, Math.min(51, batch.semanaInicio - 1))] ?? isoWeeks[0];
  const wEnd =
    isoWeeks[Math.max(0, Math.min(51, batch.semanaFin - 1))] ?? wStart;
  const startDate = parseIsoDateToUtc(wStart.startDate) ?? new Date(Date.UTC(batch.year, 0, 1));
  const endDate = parseIsoDateToUtc(wEnd.endDate) ?? addUtcDays(startDate, 6);
  return {
    startDate,
    endDate,
    startIso: toIsoDate(startDate),
    endIso: toIsoDate(endDate),
    durationDays: Math.max(1, diffUtcDays(startDate, endDate) + 1),
  };
}

function splitDateRangeIntoYearBatches(
  source: ProjectWeeklyBatch,
  startDate: Date,
  endDate: Date,
  nowIso: string
): ProjectWeeklyBatch[] {
  const safeEnd =
    endDate.getTime() >= startDate.getTime() ? endDate : startDate;
  const groups = new Map<
    number,
    { year: number; minWeek: number; maxWeek: number; minDate: Date; maxDate: Date }
  >();
  let cursor = new Date(startDate.getTime());
  while (cursor.getTime() <= safeEnd.getTime()) {
    const isoInfo = getIsoWeekForUtcDate(cursor);
    const clampedWeek = Math.min(52, Math.max(1, isoInfo.weekNumber));
    const existing = groups.get(isoInfo.isoYear);
    if (!existing) {
      groups.set(isoInfo.isoYear, {
        year: isoInfo.isoYear,
        minWeek: clampedWeek,
        maxWeek: clampedWeek,
        minDate: new Date(cursor.getTime()),
        maxDate: new Date(cursor.getTime()),
      });
    } else {
      existing.minWeek = Math.min(existing.minWeek, clampedWeek);
      existing.maxWeek = Math.max(existing.maxWeek, clampedWeek);
      if (cursor.getTime() < existing.minDate.getTime()) {
        existing.minDate = new Date(cursor.getTime());
      }
      if (cursor.getTime() > existing.maxDate.getTime()) {
        existing.maxDate = new Date(cursor.getTime());
      }
    }
    cursor = addUtcDays(cursor, 1);
  }

  const ordered = Array.from(groups.values()).sort((a, b) => a.year - b.year);
  return ordered.map((g, idx) => ({
    batchId: idx === 0 ? source.batchId : generateBatchId(),
    year: g.year,
    etapa: source.etapa,
    semanaInicio: g.minWeek,
    semanaFin: g.maxWeek,
    fechaInicio: toIsoDate(g.minDate),
    fechaFin: toIsoDate(g.maxDate),
    ...(source.fechaExacta ? { fechaExacta: source.fechaExacta } : {}),
    ...(source.nota ? { nota: source.nota } : {}),
    updatedAt: nowIso,
  }));
}

export interface BatchCascadeResult {
  nextBatches: ProjectWeeklyBatch[];
  deltaDays: number;
  shiftedCount: number;
  subsequentCount: number;
}

export function sortBatchesChronologically(
  batches: ProjectWeeklyBatch[]
): ProjectWeeklyBatch[] {
  return [...batches].sort((a, b) => {
    const ba = resolveBatchDateBounds(a);
    const bb = resolveBatchDateBounds(b);
    if (ba.startDate.getTime() !== bb.startDate.getTime()) {
      return ba.startDate.getTime() - bb.startDate.getTime();
    }
    if (a.year !== b.year) return a.year - b.year;
    if (a.semanaInicio !== b.semanaInicio) return a.semanaInicio - b.semanaInicio;
    return (
      (PROJECT_WEEKLY_STAGE_META[a.etapa]?.order ?? 99) -
      (PROJECT_WEEKLY_STAGE_META[b.etapa]?.order ?? 99)
    );
  });
}

export function getSubsequentBatchesForCascade(
  existingBatches: ProjectWeeklyBatch[],
  originalBatch: ProjectWeeklyBatch
): ProjectWeeklyBatch[] {
  const origBounds = resolveBatchDateBounds(originalBatch);
  const origOrder = PROJECT_WEEKLY_STAGE_META[originalBatch.etapa]?.order ?? 99;
  return sortBatchesChronologically(existingBatches).filter((b) => {
    if (b.batchId === originalBatch.batchId) return false;
    const bBounds = resolveBatchDateBounds(b);
    if (bBounds.startDate.getTime() > origBounds.endDate.getTime()) return true;
    // Also treat tightly chained batches starting right on origEndDate (with later stage) as subsequent
    if (
      bBounds.startDate.getTime() === origBounds.endDate.getTime() &&
      bBounds.startDate.getTime() > origBounds.startDate.getTime()
    ) {
      return true;
    }
    if (
      bBounds.startDate.getTime() === origBounds.endDate.getTime() &&
      (PROJECT_WEEKLY_STAGE_META[b.etapa]?.order ?? 99) > origOrder
    ) {
      return true;
    }
    return false;
  });
}

export function applyBatchUpdateWithCascade(
  existingBatches: ProjectWeeklyBatch[],
  updatedBatch: ProjectWeeklyBatch,
  mode: 'auto_push' | 'pull_back' | 'only_this'
): BatchCascadeResult {
  const nowIso = new Date().toISOString();
  const original = existingBatches.find((b) => b.batchId === updatedBatch.batchId);
  if (!original) {
    return {
      nextBatches: sortBatchesChronologically([
        ...existingBatches,
        { ...updatedBatch, updatedAt: nowIso },
      ]),
      deltaDays: 0,
      shiftedCount: 0,
      subsequentCount: 0,
    };
  }

  const origBounds = resolveBatchDateBounds(original);
  const newBounds = resolveBatchDateBounds(updatedBatch);
  const deltaDays = diffUtcDays(origBounds.endDate, newBounds.endDate);
  const subsequent = getSubsequentBatchesForCascade(existingBatches, original);
  const subsequentIds = new Set(subsequent.map((b) => b.batchId));

  const shouldShift =
    subsequent.length > 0 &&
    ((deltaDays > 0 && mode === 'auto_push') ||
      (deltaDays < 0 && mode === 'pull_back'));

  const result: ProjectWeeklyBatch[] = [];
  let shiftedCount = 0;

  existingBatches.forEach((b) => {
    if (b.batchId === original.batchId) {
      const normalizedUpdated: ProjectWeeklyBatch = {
        ...updatedBatch,
        fechaInicio: newBounds.startIso,
        fechaFin: newBounds.endIso,
        updatedAt: nowIso,
      };
      result.push(
        ...splitDateRangeIntoYearBatches(
          normalizedUpdated,
          newBounds.startDate,
          newBounds.endDate,
          nowIso
        )
      );
      return;
    }

    if (shouldShift && subsequentIds.has(b.batchId)) {
      const bBounds = resolveBatchDateBounds(b);
      const nextStart = addUtcDays(bBounds.startDate, deltaDays);
      const nextEnd = addUtcDays(nextStart, Math.max(0, bBounds.durationDays - 1));
      const shiftedExact = b.fechaExacta
        ? (() => {
            const dt = parseIsoDateToUtc(b.fechaExacta);
            return dt ? toIsoDate(addUtcDays(dt, deltaDays)) : b.fechaExacta;
          })()
        : undefined;
      result.push(
        ...splitDateRangeIntoYearBatches(
          {
            ...b,
            ...(shiftedExact ? { fechaExacta: shiftedExact } : {}),
          },
          nextStart,
          nextEnd,
          nowIso
        )
      );
      shiftedCount += 1;
      return;
    }

    result.push(b);
  });

  return {
    nextBatches: sortBatchesChronologically(result),
    deltaDays,
    shiftedCount,
    subsequentCount: subsequent.length,
  };
}

/**
 * Packs overlapping continuous batches into stacked horizontal lanes (0, 1, 2...)
 * so parallel executions never visually collide.
 */
export function packBatchesIntoLanes<T extends ProjectWeeklyBatch>(
  batches: T[]
): Array<T & { lane: number }> {
  const sorted = [...batches].sort((a, b) => {
    if (a.semanaInicio !== b.semanaInicio) return a.semanaInicio - b.semanaInicio;
    const lenA = a.semanaFin - a.semanaInicio;
    const lenB = b.semanaFin - b.semanaInicio;
    if (lenB !== lenA) return lenB - lenA;
    return (
      (PROJECT_WEEKLY_STAGE_META[a.etapa]?.order ?? 99) -
      (PROJECT_WEEKLY_STAGE_META[b.etapa]?.order ?? 99)
    );
  });

  const laneEnds: number[] = [];
  return sorted.map((batch) => {
    let assigned = -1;
    for (let i = 0; i < laneEnds.length; i++) {
      if (batch.semanaInicio > laneEnds[i]) {
        assigned = i;
        break;
      }
    }
    if (assigned === -1) {
      assigned = laneEnds.length;
      laneEnds.push(batch.semanaFin);
    } else {
      laneEnds[assigned] = batch.semanaFin;
    }
    return { ...batch, lane: assigned };
  });
}

export function rebuildWeeklyEntriesFromBatches(
  batches: ProjectWeeklyBatch[]
): Record<string, ProjectWeeklyEntry> {
  const out: Record<string, ProjectWeeklyEntry> = {};
  const sorted = [...batches].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.semanaInicio !== b.semanaInicio) return a.semanaInicio - b.semanaInicio;
    return (
      (PROJECT_WEEKLY_STAGE_META[a.etapa]?.order ?? 99) -
      (PROJECT_WEEKLY_STAGE_META[b.etapa]?.order ?? 99)
    );
  });
  sorted.forEach((b) => {
    const start = Math.max(1, Math.min(52, b.semanaInicio));
    const end = Math.max(start, Math.min(52, b.semanaFin));
    for (let w = start; w <= end; w++) {
      const weekKey = `${b.year}-S${String(w).padStart(2, '0')}`;
      out[weekKey] = {
        weekKey,
        year: b.year,
        weekNumber: w,
        status: 'planned',
        stage: b.etapa,
        batchId: b.batchId,
        ...(b.fechaExacta ? { fechaExacta: b.fechaExacta } : {}),
        ...(b.nota ? { note: b.nota } : {}),
        ...(b.updatedAt ? { updatedAt: b.updatedAt } : {}),
      };
    }
  });
  return out;
}

export const PROJECT_COLOR_PALETTE: string[] =
  DEFAULT_PLATFORM_COLOR_PALETTE.map((c) => c.hex);

export function resolveProjectColor(
  project: Pick<ProjectRecord, 'idProyecto' | 'seguimiento'>,
  fallbackIndex = 0
): string {
  const custom = project.seguimiento?.color?.trim();
  if (custom && /^#[0-9a-fA-F]{3,8}$/.test(custom)) return custom;
  const idStr = String(project.idProyecto || '');
  let hash = 0;
  for (let i = 0; i < idStr.length; i++) {
    hash = (hash * 31 + idStr.charCodeAt(i)) >>> 0;
  }
  const idx = idStr
    ? hash % PROJECT_COLOR_PALETTE.length
    : fallbackIndex % PROJECT_COLOR_PALETTE.length;
  return PROJECT_COLOR_PALETTE[idx];
}

export const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export interface IsoCalendarDay {
  dateIso: string; // YYYY-MM-DD
  day: number;
  inMonth: boolean;
  isToday: boolean;
}

export interface IsoCalendarWeekRow {
  isoYear: number;
  weekNumber: number; // 1..53
  clampedWeekNumber: number; // 1..52 for canonical mapping
  weekCode: string; // "S01".."S52"
  weekKey: string; // e.g. "2026-S01"
  days: IsoCalendarDay[]; // always 7 (Mon..Sun)
}

export interface IsoCalendarMonth {
  monthIndex: number; // 0..11
  name: string;
  year: number;
  weeks: IsoCalendarWeekRow[];
}

function getIsoWeekForUtcDate(utcDate: Date): {
  isoYear: number;
  weekNumber: number;
} {
  const target = new Date(
    Date.UTC(
      utcDate.getUTCFullYear(),
      utcDate.getUTCMonth(),
      utcDate.getUTCDate()
    )
  );
  const dayNr = (target.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const firstDayNr = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNr + 3);
  const diff = target.getTime() - firstThursday.getTime();
  const weekNumber = Math.max(
    1,
    1 + Math.round(diff / (7 * 24 * 60 * 60 * 1000))
  );
  return {
    isoYear: target.getUTCFullYear(),
    weekNumber,
  };
}

export function buildIsoCalendarMonths(year: number): IsoCalendarMonth[] {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getDate()).padStart(2, '0')}`;

  const months: IsoCalendarMonth[] = [];
  for (let m = 0; m < 12; m++) {
    const firstOfMonth = new Date(Date.UTC(year, m, 1));
    const lastOfMonth = new Date(Date.UTC(year, m + 1, 0));
    const startOffset = (firstOfMonth.getUTCDay() + 6) % 7; // Mon=0..Sun=6
    const cursor = new Date(firstOfMonth.getTime());
    cursor.setUTCDate(firstOfMonth.getUTCDate() - startOffset);

    const endOffset = 6 - ((lastOfMonth.getUTCDay() + 6) % 7);
    const gridEnd = new Date(lastOfMonth.getTime());
    gridEnd.setUTCDate(lastOfMonth.getUTCDate() + endOffset);

    const weeks: IsoCalendarWeekRow[] = [];
    while (cursor.getTime() <= gridEnd.getTime()) {
      const thursday = new Date(cursor.getTime());
      thursday.setUTCDate(cursor.getUTCDate() + 3);
      const { isoYear, weekNumber } = getIsoWeekForUtcDate(thursday);
      const clampedWeekNumber = Math.min(52, Math.max(1, weekNumber));
      const weekCode = `S${String(weekNumber).padStart(2, '0')}`;
      const weekKey = `${isoYear}-S${String(clampedWeekNumber).padStart(2, '0')}`;

      const days: IsoCalendarDay[] = [];
      for (let d = 0; d < 7; d++) {
        const dateIso = toIsoDate(cursor);
        days.push({
          dateIso,
          day: cursor.getUTCDate(),
          inMonth: cursor.getUTCMonth() === m,
          isToday: dateIso === todayIso,
        });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
      }

      weeks.push({
        isoYear,
        weekNumber,
        clampedWeekNumber,
        weekCode,
        weekKey,
        days,
      });
    }

    months.push({
      monthIndex: m,
      name: MONTH_NAMES_ES[m],
      year,
      weeks,
    });
  }
  return months;
}

export function createEmptyProjectFollowUp(): ProjectFollowUpData {
  return {
    stage: 'En proceso',
    estadoVenta: 'Sin asignar',
    notes: [],
    reminders: [],
    actions: [],
    proformaPdfs: [],
    operationalSections: [],
    lotesSemanales: [],
    weeklyEntries: {},
    linkedProformas: [],
    updatedAt: new Date().toISOString(),
  };
}

export function generateProjectId(existing: ProjectRecord[] = []): string {
  let maxNum = 0;
  existing.forEach((p) => {
    const m = String(p.idProyecto ?? '').match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum && n < 100000) {
        maxNum = n;
      }
    }
  });
  const next = maxNum > 0 ? maxNum + 1 : 1;
  return `PRY-${String(next).padStart(3, '0')}`;
}

function tryParseJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

const VALID_WEEKLY_STATUSES: ProjectWeeklyStatus[] = [
  'planned',
  'in_progress',
  'done',
  'delayed',
];

const LEGACY_STAGE_MAP: Record<string, ProjectWeeklyStage> = {
  Diseño: 'Producción de planos y contrato',
  'Producción planos': 'Producción de planos y contrato',
  Rectificación: 'Toma de medidas',
  'Confirmación de órdenes Italia': 'Producción órdenes Italia',
  Producción: 'Producción Italia',
  'Fabricación Italia': 'Producción Italia',
  'Tiempo importación': 'Transporte',
  Instalación: 'Instalación',
  Entrega: 'Instalación',
};

function coerceWeeklyStage(raw: unknown): ProjectWeeklyStage | undefined {
  const s = String(raw ?? '').trim();
  if (!s) return undefined;
  if (PROJECT_WEEKLY_STAGES.includes(s as ProjectWeeklyStage)) {
    return s as ProjectWeeklyStage;
  }
  return LEGACY_STAGE_MAP[s];
}

function normalizeWeeklyBatches(raw: unknown): ProjectWeeklyBatch[] {
  const parsed = tryParseJson(raw);
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const out: ProjectWeeklyBatch[] = [];
  parsed.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const year = Number(obj.year) || DEFAULT_SCHEDULE_YEAR;
    const startRaw = Number(obj.semanaInicio ?? obj.startWeek ?? obj.inicio ?? 0);
    const endRaw = Number(obj.semanaFin ?? obj.endWeek ?? obj.fin ?? startRaw);
    if (!Number.isFinite(startRaw) || startRaw < 1) return;
    const semanaInicio = Math.max(1, Math.min(52, Math.round(startRaw)));
    const semanaFin = Math.max(
      semanaInicio,
      Math.min(52, Math.round(Number.isFinite(endRaw) ? endRaw : semanaInicio))
    );
    const etapa = coerceWeeklyStage(obj.etapa ?? obj.stage) ?? 'Toma de medidas';
    const rawId = String(obj.batchId ?? obj.id ?? '').trim();
    const batchId =
      rawId && !seen.has(rawId)
        ? rawId
        : `lot-${year}-${semanaInicio}-${semanaFin}-${idx}`;
    seen.add(batchId);
    const fechaInicio =
      typeof obj.fechaInicio === 'string' && obj.fechaInicio.trim()
        ? obj.fechaInicio.trim().slice(0, 10)
        : undefined;
    const fechaFin =
      typeof obj.fechaFin === 'string' && obj.fechaFin.trim()
        ? obj.fechaFin.trim().slice(0, 10)
        : undefined;
    const fechaExacta =
      typeof obj.fechaExacta === 'string' && obj.fechaExacta.trim()
        ? obj.fechaExacta.trim().slice(0, 10)
        : undefined;
    const nota =
      typeof (obj.nota ?? obj.note) === 'string'
        ? String(obj.nota ?? obj.note).trim()
        : '';
    out.push({
      batchId,
      year,
      etapa,
      semanaInicio,
      semanaFin,
      ...(fechaInicio ? { fechaInicio } : {}),
      ...(fechaFin ? { fechaFin } : {}),
      ...(fechaExacta ? { fechaExacta } : {}),
      ...(nota ? { nota } : {}),
      ...(typeof obj.updatedAt === 'string' && obj.updatedAt
        ? { updatedAt: obj.updatedAt }
        : {}),
    });
  });
  return out;
}

function migrateLegacyEntriesToBatches(
  entries: Record<string, ProjectWeeklyEntry>
): ProjectWeeklyBatch[] {
  const list = Object.values(entries).sort((a, b) =>
    a.year !== b.year ? a.year - b.year : a.weekNumber - b.weekNumber
  );
  const batches: ProjectWeeklyBatch[] = [];
  list.forEach((entry) => {
    const etapa = entry.stage ?? 'Toma de medidas';
    const prev = batches[batches.length - 1];
    if (
      prev &&
      prev.year === entry.year &&
      prev.etapa === etapa &&
      prev.semanaFin + 1 === entry.weekNumber &&
      (prev.nota ?? '') === (entry.note ?? '')
    ) {
      prev.semanaFin = entry.weekNumber;
      if (!prev.fechaExacta && entry.fechaExacta) {
        prev.fechaExacta = entry.fechaExacta;
      }
    } else {
      batches.push({
        batchId: entry.batchId || generateBatchId(),
        year: entry.year,
        etapa,
        semanaInicio: entry.weekNumber,
        semanaFin: entry.weekNumber,
        ...(entry.fechaExacta ? { fechaExacta: entry.fechaExacta } : {}),
        ...(entry.note ? { nota: entry.note } : {}),
        ...(entry.updatedAt ? { updatedAt: entry.updatedAt } : {}),
      });
    }
  });
  return batches;
}

function normalizeWeeklyEntries(
  raw: unknown
): Record<string, ProjectWeeklyEntry> {
  const out: Record<string, ProjectWeeklyEntry> = {};
  if (!raw) return out;
  const entriesList: unknown[] = Array.isArray(raw)
    ? raw
    : typeof raw === 'object'
      ? Object.values(raw as Record<string, unknown>)
      : [];

  entriesList.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const weekKey = String(obj.weekKey ?? obj.key ?? obj.week ?? '').trim();
    const match = weekKey.match(/^(\d{4})-S(\d{1,2})$/i);
    const year = Number(obj.year) || (match ? Number(match[1]) : 0);
    const weekNumber =
      Number(obj.weekNumber) || (match ? Number(match[2]) : 0);
    if (!year || !weekNumber || weekNumber < 1 || weekNumber > 52) return;
    const canonicalKey = `${year}-S${String(weekNumber).padStart(2, '0')}`;
    const statusRaw = String(obj.status ?? 'planned') as ProjectWeeklyStatus;
    const status: ProjectWeeklyStatus = VALID_WEEKLY_STATUSES.includes(
      statusRaw
    )
      ? statusRaw
      : 'planned';
    const stage = coerceWeeklyStage(obj.stage ?? obj.etapa);
    const note = typeof (obj.note ?? obj.nota) === 'string'
      ? String(obj.note ?? obj.nota).trim()
      : '';
    const batchId =
      typeof obj.batchId === 'string' && obj.batchId.trim()
        ? obj.batchId.trim()
        : undefined;
    const fechaExacta =
      typeof obj.fechaExacta === 'string' && obj.fechaExacta.trim()
        ? obj.fechaExacta.trim().slice(0, 10)
        : undefined;
    const progressPct =
      obj.progressPct !== undefined &&
      obj.progressPct !== null &&
      Number.isFinite(Number(obj.progressPct))
        ? Math.min(100, Math.max(0, Math.round(Number(obj.progressPct))))
        : undefined;

    out[canonicalKey] = {
      weekKey: canonicalKey,
      year,
      weekNumber,
      status,
      ...(stage ? { stage } : {}),
      ...(batchId ? { batchId } : {}),
      ...(fechaExacta ? { fechaExacta } : {}),
      ...(progressPct !== undefined ? { progressPct } : {}),
      ...(note ? { note } : {}),
      ...(typeof obj.updatedAt === 'string' && obj.updatedAt
        ? { updatedAt: obj.updatedAt }
        : {}),
    };
  });

  return out;
}

function normalizeLinkedProformas(raw: unknown): ProjectLinkedProformaRef[] {
  const parsed = tryParseJson(raw);
  if (!Array.isArray(parsed)) return [];
  const byKey = new Map<string, ProjectLinkedProformaRef>();
  parsed.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const key = String(
      obj.key ??
        (Number(obj.consecutivo) > 0
          ? `num:${Number(obj.consecutivo)}`
          : obj.id
            ? `id:${String(obj.id)}`
            : '')
    ).trim();
    if (!key) return;
    const consecutivo = Number(obj.consecutivo) || 0;
    const id = String(obj.id ?? key).trim();
    byKey.set(key, {
      key,
      id,
      consecutivo,
      label:
        String(obj.label ?? '').trim() ||
        (consecutivo > 0 ? `#${consecutivo}` : id),
      cliente: String(obj.cliente ?? '').trim(),
      proyecto: String(obj.proyecto ?? '').trim(),
      moneda: String(obj.moneda ?? 'USD').trim() || 'USD',
      total: Number(obj.total) || 0,
      fecha: String(obj.fecha ?? '').trim(),
      ...(typeof obj.proformaType === 'string' && obj.proformaType
        ? {
            proformaType: obj.proformaType as ProjectLinkedProformaRef['proformaType'],
          }
        : {}),
    });
  });
  return Array.from(byKey.values());
}

export function normalizeProjectFollowUp(raw: unknown): ProjectFollowUpData {
  const parsed = tryParseJson(raw);
  const obj =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  const stageRaw = String(obj.stage ?? 'En proceso') as ProformaPipelineStage;
  const stage: ProformaPipelineStage = PROJECT_PIPELINE_STAGES.includes(
    stageRaw
  )
    ? stageRaw
    : 'En proceso';

  const estadoVentaRaw = String(obj.estadoVenta ?? '').trim();
  const estadoVenta: ProjectSaleStatus = PROJECT_SALE_STATUSES.includes(
    estadoVentaRaw as ProjectSaleStatus
  )
    ? (estadoVentaRaw as ProjectSaleStatus)
    : stage === 'Ganada'
      ? 'Venta ganada'
      : 'Sin asignar';

  const color =
    typeof obj.color === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(obj.color.trim())
      ? obj.color.trim()
      : undefined;

  const rawBatches = normalizeWeeklyBatches(
    obj.lotesSemanales ?? obj.planSemanal ?? obj.batches
  );
  const rawEntries = normalizeWeeklyEntries(obj.weeklyEntries);

  const lotesSemanales =
    rawBatches.length > 0
      ? rawBatches
      : Object.keys(rawEntries).length > 0
        ? migrateLegacyEntriesToBatches(rawEntries)
        : [];

  const weeklyEntries =
    lotesSemanales.length > 0
      ? rebuildWeeklyEntriesFromBatches(lotesSemanales)
      : rawEntries;

  const rawOpSections = Array.isArray(obj.operationalSections)
    ? (obj.operationalSections as OperationalDocSection[])
    : Array.isArray(obj.documentos)
      ? (obj.documentos as OperationalDocSection[])
      : [];

  const rawProformaPdfs = Array.isArray(obj.proformaPdfs)
    ? (obj.proformaPdfs as DrivePdfRef[])
    : [];

  const rawLinkedSource = Array.isArray(obj.linkedProformas)
    ? obj.linkedProformas
    : Array.isArray(obj.proformasVinculadas)
      ? obj.proformasVinculadas
      : [];

  return {
    stage,
    estadoVenta,
    ...(color ? { color } : {}),
    notes: Array.isArray(obj.notes)
      ? (obj.notes as ProformaFollowUpNote[])
      : [],
    reminders: Array.isArray(obj.reminders)
      ? (obj.reminders as ProformaFollowUpReminder[])
      : [],
    actions: Array.isArray(obj.actions)
      ? (obj.actions as ProformaFollowUpAction[])
      : [],
    proformaPdfs: rawProformaPdfs,
    operationalSections: rawOpSections,
    lotesSemanales,
    weeklyEntries,
    linkedProformas: normalizeLinkedProformas(rawLinkedSource),
    ...(typeof obj.updatedAt === 'string' && obj.updatedAt
      ? { updatedAt: obj.updatedAt }
      : {}),
  };
}

export function compactProjectSeguimientoForStorage(
  seg: ProjectFollowUpData,
  linkedProformas?: ProjectLinkedProformaRef[]
): ProjectFollowUpData {
  const cleanBatches: ProjectWeeklyBatch[] = (seg.lotesSemanales ?? [])
    .filter(
      (b) =>
        b &&
        b.year >= 2000 &&
        b.semanaInicio >= 1 &&
        b.semanaInicio <= 52 &&
        PROJECT_WEEKLY_STAGES.includes(b.etapa)
    )
    .map((b) => {
      const start = Math.max(1, Math.min(52, Math.round(b.semanaInicio)));
      const end = Math.max(start, Math.min(52, Math.round(b.semanaFin)));
      const nota = typeof b.nota === 'string' ? b.nota.trim() : '';
      const fechaInicio =
        typeof b.fechaInicio === 'string' && b.fechaInicio.trim()
          ? b.fechaInicio.trim().slice(0, 10)
          : undefined;
      const fechaFin =
        typeof b.fechaFin === 'string' && b.fechaFin.trim()
          ? b.fechaFin.trim().slice(0, 10)
          : undefined;
      const fechaExacta =
        typeof b.fechaExacta === 'string' && b.fechaExacta.trim()
          ? b.fechaExacta.trim().slice(0, 10)
          : undefined;
      return {
        batchId: b.batchId || generateBatchId(),
        year: b.year,
        etapa: b.etapa,
        semanaInicio: start,
        semanaFin: end,
        ...(fechaInicio ? { fechaInicio } : {}),
        ...(fechaFin ? { fechaFin } : {}),
        ...(fechaExacta ? { fechaExacta } : {}),
        ...(nota ? { nota } : {}),
        ...(b.updatedAt ? { updatedAt: b.updatedAt } : {}),
      };
    });

  const derivedWeeks = rebuildWeeklyEntriesFromBatches(cleanBatches);

  const compactOpSections = (seg.operationalSections ?? []).filter(
    (s) => Array.isArray(s.pdfs) && s.pdfs.length > 0
  );

  const refs = linkedProformas ?? seg.linkedProformas ?? [];

  return {
    stage: seg.stage,
    estadoVenta: seg.estadoVenta ?? 'Sin asignar',
    ...(seg.color ? { color: seg.color } : {}),
    notes: seg.notes ?? [],
    reminders: seg.reminders ?? [],
    actions: seg.actions ?? [],
    proformaPdfs: seg.proformaPdfs ?? [],
    operationalSections: compactOpSections,
    lotesSemanales: cleanBatches,
    weeklyEntries: derivedWeeks,
    linkedProformas: refs,
    updatedAt: seg.updatedAt || new Date().toISOString(),
  };
}

function formatFetchCatchError(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message ?? '').trim();
    if (msg) return msg;
  }
  return 'Failed to fetch';
}

function resolveProjectUrl(appsScriptUrl?: string): string {
  const trimmed = (appsScriptUrl ?? '').trim();
  return trimmed || CONTROL_PROYECTOS_WEBAPP_URL;
}

function mapRawRowToProjectRecord(
  raw: unknown,
  idx: number
): ProjectRecord | null {
  const parsed = tryParseJson(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  const idProyecto = String(
    obj.ID_Proyecto ??
      obj.idProyecto ??
      obj.id_proyecto ??
      obj.id ??
      `PRY-${String(idx + 1).padStart(3, '0')}`
  ).trim();
  if (!idProyecto) return null;

  const nombre = String(
    obj.Nombre ??
      obj.nombre ??
      obj.Nombre_Proyecto ??
      obj.Proyecto ??
      obj.nombreProyecto ??
      obj.name ??
      ''
  ).trim();
  const ubicacion = String(
    obj['Ubicación'] ??
      obj.Ubicacion ??
      obj.ubicacion ??
      obj.location ??
      ''
  ).trim();

  const rawSegParsed = tryParseJson(
    obj.Seguimiento_JSON ?? obj.seguimiento_json ?? obj.seguimiento
  );
  const rawSegObj =
    rawSegParsed &&
    typeof rawSegParsed === 'object' &&
    !Array.isArray(rawSegParsed)
      ? (rawSegParsed as Record<string, unknown>)
      : null;

  const seguimiento = normalizeProjectFollowUp(
    obj.Seguimiento_JSON ?? obj.seguimiento_json ?? obj.seguimiento
  );
  // Also honor column G (Estado_Kanban) / estadoVenta returned by doGet
  const colSaleStatusRaw = String(
    obj.Estado_Kanban ??
      obj.estado_kanban ??
      obj.estadoKanban ??
      obj.estadoVenta ??
      obj.Estado_Venta ??
      ''
  ).trim();
  if (PROJECT_SALE_STATUSES.includes(colSaleStatusRaw as ProjectSaleStatus)) {
    seguimiento.estadoVenta = colSaleStatusRaw as ProjectSaleStatus;
  }
  const colLinked = normalizeLinkedProformas(
    obj.Proformas_Vinculadas ??
      obj.proformas_vinculadas ??
      obj.proformasVinculadas
  );
  const segDefinesLinked = Boolean(
    rawSegObj &&
      (Array.isArray(rawSegObj.linkedProformas) ||
        Array.isArray(rawSegObj.proformasVinculadas) ||
        rawSegObj.explicitClear === true)
  );
  // Trust Seguimiento_JSON as authoritative when present so unlinked items are NOT resurrected
  const proformasVinculadas = segDefinesLinked
    ? seguimiento.linkedProformas
    : colLinked;
  seguimiento.linkedProformas = proformasVinculadas;

  const updatedAt = String(
    obj.Actualizado ??
      obj.actualizado ??
      obj.updatedAt ??
      seguimiento.updatedAt ??
      new Date().toISOString()
  ).trim();

  return {
    idProyecto,
    nombre: nombre || 'Proyecto sin nombre',
    ubicacion,
    proformasVinculadas,
    seguimiento,
    updatedAt,
  };
}

export async function fetchProyectosFromGoogleSheet(
  appsScriptUrl?: string
): Promise<ProjectRecord[]> {
  const targetUrl = resolveProjectUrl(appsScriptUrl);
  let response: Response;
  try {
    response = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
    });
  } catch (err) {
    throw new Error(
      `No se pudo conectar con Control de Proyectos (${formatFetchCatchError(err)}). Revisa si el navegador/preview bloquea peticiones externas o prueba en otra pestaña.`
    );
  }

  if (!response.ok) {
    throw new Error(
      `El Web App de Control de Proyectos respondió con HTTP ${response.status}. Verifica que esté publicado con acceso "Cualquier usuario".`
    );
  }

  let resJson: unknown;
  try {
    resJson = await response.json();
  } catch {
    throw new Error(
      'La respuesta del Web App de Control de Proyectos no es un JSON válido.'
    );
  }

  const parsedObj =
    resJson && typeof resJson === 'object' && !Array.isArray(resJson)
      ? (resJson as Record<string, unknown>)
      : null;

  if (parsedObj && parsedObj.ok === false) {
    throw new Error(
      typeof parsedObj.error === 'string' && parsedObj.error.trim()
        ? parsedObj.error
        : 'El Web App de Control de Proyectos devolvió un error al listar PROYECTOS.'
    );
  }

  const rawList: unknown[] = Array.isArray(resJson)
    ? resJson
    : Array.isArray(parsedObj?.items)
      ? (parsedObj.items as unknown[])
      : Array.isArray(parsedObj?.proyectos)
        ? (parsedObj.proyectos as unknown[])
        : Array.isArray(parsedObj?.rows)
          ? (parsedObj.rows as unknown[])
          : Array.isArray(parsedObj?.data)
            ? (parsedObj.data as unknown[])
            : [];

  const deduped = new Map<string, ProjectRecord>();
  rawList.forEach((item, idx) => {
    const rec = mapRawRowToProjectRecord(item, idx);
    if (!rec) return;
    deduped.set(rec.idProyecto.toLowerCase(), rec);
  });

  return Array.from(deduped.values()).sort((a, b) =>
    String(b.updatedAt).localeCompare(String(a.updatedAt))
  );
}

async function postProyectoMutation(
  appsScriptUrl: string | undefined,
  body: Record<string, unknown>,
  actionLabel: string
): Promise<
  | { ok: true; resJson: Record<string, unknown> }
  | { ok: false; message: string }
> {
  const targetUrl = resolveProjectUrl(appsScriptUrl);
  const bodyWithActor = {
    ...body,
    ...getActiveActorPayloadFields(),
  };
  let response: Response;
  try {
    response = await fetch(targetUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(bodyWithActor),
    });
  } catch (err) {
    return {
      ok: false,
      message: `No se pudo ${actionLabel} en PROYECTOS (${formatFetchCatchError(err)}). Revisa si el navegador/preview bloquea peticiones externas o prueba en otra pestaña.`,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      message: `Error HTTP ${response.status} al ${actionLabel} en PROYECTOS.`,
    };
  }

  let resJson: Record<string, unknown>;
  try {
    resJson = (await response.json()) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      message: `El Web App de Control de Proyectos no devolvió una respuesta JSON válida al ${actionLabel}.`,
    };
  }

  if (!resJson || resJson.ok !== true) {
    const errMsg = formatAuthPermissionError(
      resJson?.error ?? resJson?.message,
      `El Web App de Control de Proyectos rechazó la operación (${actionLabel}).`
    );
    return { ok: false, message: errMsg };
  }

  return { ok: true, resJson };
}

export async function saveProyectoToGoogleSheet(
  appsScriptUrl: string | undefined,
  project: ProjectRecord,
  options?: { explicitClear?: boolean; clearSchedule?: boolean }
): Promise<{ ok: boolean; message: string; project?: ProjectRecord; bitacoraLogged?: boolean }> {
  const nowIso = new Date().toISOString();
  const compactSeg = compactProjectSeguimientoForStorage(
    { ...project.seguimiento, updatedAt: nowIso },
    project.proformasVinculadas
  );
  const cleanProject: ProjectRecord = {
    ...project,
    nombre: project.nombre.trim(),
    ubicacion: project.ubicacion.trim(),
    proformasVinculadas: compactSeg.linkedProformas,
    seguimiento: compactSeg,
    updatedAt: nowIso,
  };

  const estadoVenta: ProjectSaleStatus =
    compactSeg.estadoVenta ?? 'Sin asignar';

  const isScheduleCleared = Boolean(
    options?.clearSchedule || compactSeg.lotesSemanales.length === 0
  );
  const hasEmptyManagedList =
    isScheduleCleared ||
    cleanProject.proformasVinculadas.length === 0 ||
    (compactSeg.proformaPdfs?.length ?? 0) === 0 ||
    (compactSeg.operationalSections?.length ?? 0) === 0;
  const shouldExplicitClear = Boolean(
    options?.explicitClear || options?.clearSchedule || hasEmptyManagedList
  );

  const seguimientoForSheet = {
    ...compactSeg,
    ...(isScheduleCleared
      ? {
          lotesSemanales: [],
          planSemanal: {},
          weeklyEntries: {},
        }
      : {}),
    proformasVinculadas: cleanProject.proformasVinculadas,
    linkedProformas: cleanProject.proformasVinculadas,
    proformaPdfs: compactSeg.proformaPdfs ?? [],
    documentos: compactSeg.operationalSections ?? [],
    ...(shouldExplicitClear ? { explicitClear: true } : {}),
  };

  const payload = {
    action: 'saveProyecto',
    ...(shouldExplicitClear ? { explicitClear: true } : {}),
    proyecto: {
      ID_Proyecto: cleanProject.idProyecto,
      Nombre: cleanProject.nombre,
      'Ubicación': cleanProject.ubicacion,
      Proformas_Vinculadas: JSON.stringify(cleanProject.proformasVinculadas),
      Seguimiento_JSON: JSON.stringify(seguimientoForSheet),
      Actualizado: nowIso,
      Estado_Kanban: estadoVenta,
      estadoVenta,
      ...(shouldExplicitClear ? { explicitClear: true } : {}),
    },
  };

  const res = await postProyectoMutation(
    appsScriptUrl,
    payload,
    'guardar el proyecto'
  );
  if (!res.ok) return res;

  const returnedId =
    typeof res.resJson.idProyecto === 'string' && res.resJson.idProyecto.trim()
      ? res.resJson.idProyecto.trim()
      : cleanProject.idProyecto;

  const finalProject: ProjectRecord = {
    ...cleanProject,
    idProyecto: returnedId,
  };

  return {
    ok: true,
    project: finalProject,
    bitacoraLogged: hasServerBitacoraLogFlag(res.resJson),
    message:
      typeof res.resJson.message === 'string' && res.resJson.message.trim()
        ? res.resJson.message.trim()
        : `Proyecto "${finalProject.nombre}" guardado correctamente en PROYECTOS.`,
  };
}

export async function updateProyectoBasicInGoogleSheet(
  appsScriptUrl: string | undefined,
  params: { idProyecto: string; nombre: string; ubicacion: string }
): Promise<{ ok: boolean; message: string; bitacoraLogged?: boolean }> {
  const idProyecto = params.idProyecto.trim();
  const nombre = params.nombre.trim();
  const ubicacion = params.ubicacion.trim();
  if (!idProyecto || !nombre) {
    return {
      ok: false,
      message: 'El ID y el nombre del proyecto son obligatorios.',
    };
  }

  const res = await postProyectoMutation(
    appsScriptUrl,
    {
      action: 'updateBasic',
      idProyecto,
      ID_Proyecto: idProyecto,
      nombre,
      Nombre: nombre,
      Nombre_Proyecto: nombre,
      ubicacion,
      Ubicacion: ubicacion,
      'Ubicación': ubicacion,
    },
    'actualizar Nombre y Ubicación'
  );
  if (!res.ok) return res;

  return {
    ok: true,
    bitacoraLogged: hasServerBitacoraLogFlag(res.resJson),
    message:
      typeof res.resJson.message === 'string' && res.resJson.message.trim()
        ? res.resJson.message.trim()
        : `Datos básicos de "${nombre}" actualizados (Seguimiento_JSON intacto).`,
  };
}

export async function duplicateProyectoInGoogleSheet(
  appsScriptUrl: string | undefined,
  params: {
    sourceProject: ProjectRecord;
    newIdProyecto: string;
    nombre: string;
    ubicacion: string;
  }
): Promise<{ ok: boolean; message: string; project?: ProjectRecord; bitacoraLogged?: boolean }> {
  const { sourceProject, newIdProyecto, nombre, ubicacion } = params;
  const res = await postProyectoMutation(
    appsScriptUrl,
    {
      action: 'duplicateProyecto',
      sourceIdProyecto: sourceProject.idProyecto,
      idProyecto: sourceProject.idProyecto,
      ID_Proyecto: sourceProject.idProyecto,
      newIdProyecto,
      nombre: nombre.trim(),
      Nombre: nombre.trim(),
      ubicacion: ubicacion.trim(),
      'Ubicación': ubicacion.trim(),
    },
    'duplicar el proyecto'
  );
  if (!res.ok) return res;

  const returnedId =
    typeof res.resJson.idProyecto === 'string' && res.resJson.idProyecto.trim()
      ? res.resJson.idProyecto.trim()
      : newIdProyecto;
  const returnedName =
    typeof res.resJson.nombre === 'string' && res.resJson.nombre.trim()
      ? res.resJson.nombre.trim()
      : nombre.trim();
  const returnedLoc =
    typeof res.resJson.ubicacion === 'string'
      ? res.resJson.ubicacion.trim()
      : ubicacion.trim();

  const cloned: ProjectRecord = {
    idProyecto: returnedId,
    nombre: returnedName,
    ubicacion: returnedLoc,
    proformasVinculadas: [],
    seguimiento: createEmptyProjectFollowUp(),
    updatedAt: new Date().toISOString(),
  };

  return {
    ok: true,
    project: cloned,
    bitacoraLogged: hasServerBitacoraLogFlag(res.resJson),
    message:
      typeof res.resJson.message === 'string' && res.resJson.message.trim()
        ? res.resJson.message.trim()
        : `Proyecto duplicado como "${cloned.nombre}" (${cloned.idProyecto}) con seguimiento limpio.`,
  };
}

export async function deleteProyectoInGoogleSheet(
  appsScriptUrl: string | undefined,
  params: { idProyecto: string; nombre?: string }
): Promise<{ ok: boolean; message: string; bitacoraLogged?: boolean }> {
  const idProyecto = params.idProyecto.trim();
  if (!idProyecto) {
    return {
      ok: false,
      message: 'El ID del proyecto es obligatorio para eliminarlo.',
    };
  }

  const res = await postProyectoMutation(
    appsScriptUrl,
    {
      action: 'deleteProyecto',
      idProyecto,
      ID_Proyecto: idProyecto,
    },
    'eliminar el proyecto'
  );
  if (!res.ok) return res;

  return {
    ok: true,
    bitacoraLogged: hasServerBitacoraLogFlag(res.resJson),
    message:
      typeof res.resJson.message === 'string' && res.resJson.message.trim()
        ? res.resJson.message.trim()
        : `Proyecto "${params.nombre?.trim() || idProyecto}" eliminado de PROYECTOS.`,
  };
}
