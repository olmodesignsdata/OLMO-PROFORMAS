import {
  createInitialProforma,
  normalizeCompanyDefaults,
  resolveTerminosBlocks,
} from '../data/defaults';
import {
  AranSpecTemplate,
  CloudSyncConfig,
  ComputedTotals,
  DriveFolderNode,
  DrivePdfRef,
  FollowUpActionStatus,
  LogoAsset,
  OperationalDocSection,
  ProductLineItem,
  ProformaData,
  ProformaFollowUpAction,
  ProformaFollowUpData,
  ProformaFollowUpNote,
  ProformaFollowUpReminder,
  ProformaPipelineStage,
  ProformaType,
  ReminderNotifyFrequency,
  SavedProformaRecord,
  TerminoTemplate,
  VisualReferenceItem,
} from '../types/proforma';
import {
  clampFooterLogoHeightPx,
  clampFooterLogoWidthPx,
  computeProformaTotals,
  formatProformaNumberLabel,
  getProductItemImages,
  normalizeFooterLogoSizePreset,
  normalizeMergedWithPrev,
  normalizeVisualReferenceSize,
  resolveFooterLogosForData,
  sanitizeMergedItemsOrder,
  visualReferenceSizeToPreset,
} from './formatters';
import {
  formatAuthPermissionError,
  getActiveActorPayloadFields,
  hasServerBitacoraLogFlag,
} from './securityApi';
import { ClientImportRow } from './googleSheets';

/**
 * ============================================================================
 * INTEGRACIÓN CON GOOGLE SHEETS (GOOGLE APPS SCRIPT WEB APP) O WEBHOOK
 * ============================================================================
 *
 * Cómo conectar esta aplicación con un Google Sheet en 4 pasos:
 * 1. Abre tu Google Sheet (por ejemplo "Registro_Proformas_OLMO") y ve a:
 *    Extensiones > Apps Script.
 * 2. Pega el código de la constante GOOGLE_APPS_SCRIPT_TEMPLATE en Code.gs
 *    y guarda el proyecto.
 * 3. Haz clic en: Implementar > Nueva implementación > Tipo: "Aplicación web".
 *    - Ejecutar como: "Yo" (tu cuenta)
 *    - Quién tiene acceso: "Cualquier usuario" (Anyone)
 * 4. Copia la URL terminada en /exec y pégala en la pestaña "Integración"
 *    (y opcionalmente en "Clientes" para sincronizar la pestaña CLIENTES).
 */

export const GOOGLE_APPS_SCRIPT_TEMPLATE = `/**
 * Google Apps Script (Code.gs) para Registro_Proformas_OLMO.
 * - doPost: guarda/actualiza/elimina cotizaciones en la pestaña "PROFORMAS" (incluyendo Datos_JSON)
 *           y clientes en la pestaña "CLIENTES", evitando duplicados y filas vacías (huecos).
 * - doGet: devuelve registros de la pestaña solicitada ("PROFORMAS" por defecto).
 */
const SECRET_TOKEN = ""; // Opcional: debe coincidir con el token configurado en la app

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function removeBlankRows_(sheet, totalCols) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;
  var cols = Math.max(totalCols || sheet.getLastColumn() || 1, 1);
  var values = sheet.getRange(1, 1, lastRow, cols).getValues();
  for (var r = values.length - 1; r >= 1; r--) {
    var hasValue = false;
    for (var c = 0; c < values[r].length; c++) {
      if (String(values[r][c] || "").trim() !== "") {
        hasValue = true;
        break;
      }
    }
    if (!hasValue) {
      sheet.deleteRow(r + 1);
    }
  }
}

function rowJsonMatchesId_(jsonText, targetId) {
  if (!targetId || !jsonText) return false;
  var str = String(jsonText);
  if (str.indexOf('"' + targetId + '"') === -1) return false;
  try {
    var parsed = JSON.parse(str);
    if (parsed && typeof parsed === "object") {
      if (String(parsed.id || "").trim() === targetId) return true;
      if (parsed.proforma && String(parsed.proforma.id || "").trim() === targetId) return true;
    }
  } catch (ignore) {}
  return str.indexOf('"' + targetId + '"') !== -1;
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (SECRET_TOKEN && params.token !== SECRET_TOKEN) {
      return jsonResponse({ ok: false, error: "Token inválido" });
    }

    const sheetName = params.sheet || "PROFORMAS";
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      return jsonResponse({ ok: true, sheet: sheetName, rows: [] });
    }

    const values = sheet.getDataRange().getValues();
    if (!values || values.length < 2) {
      return jsonResponse({ ok: true, sheet: sheetName, rows: [] });
    }

    const headers = values[0].map(function(h) { return String(h || "").trim(); });
    const rows = [];
    for (var r = 1; r < values.length; r++) {
      var row = values[r];
      var hasValue = row.some(function(cell) { return String(cell || "").trim() !== ""; });
      if (!hasValue) continue;
      var obj = {};
      for (var c = 0; c < headers.length; c++) {
        if (headers[c]) obj[headers[c]] = row[c];
      }
      rows.push(obj);
    }

    return jsonResponse({
      ok: true,
      sheet: sheetName,
      spreadsheetUrl: ss.getUrl(),
      rows: rows
    });
  } catch (err) {
    return jsonResponse({ ok: false, error: err.toString() });
  }
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);

    if (SECRET_TOKEN && payload.token !== SECRET_TOKEN) {
      return jsonResponse({ ok: false, error: "Token inválido" });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const rawAction = String(payload.action || "").trim().toLowerCase();
    const rawLegacyAction = String(payload.legacyAction || "").trim().toLowerCase();
    const rawEvent = String(payload.event || "").trim().toLowerCase();

    const isClientReq =
      payload.entity === "client" ||
      rawAction === "upsert_client" ||
      rawAction === "delete_client" ||
      rawLegacyAction === "upsert_client" ||
      rawLegacyAction === "delete_client" ||
      rawEvent === "client_upsert" ||
      rawEvent === "client_delete" ||
      Boolean(payload.clienteData) ||
      (Boolean(payload.client) && !payload.proforma);

    if (isClientReq) {
      const sheetName = payload.sheetName || "CLIENTES";
      const clientObj = payload.clienteData || payload.client || {};
      const isClientDelete =
        rawAction === "delete" ||
        rawAction === "delete_client" ||
        rawLegacyAction === "delete_client" ||
        rawEvent === "client_delete";

      if (isClientDelete) {
        const sheet = ss.getSheetByName(sheetName);
        if (!sheet) {
          return jsonResponse({ ok: true, deleted: false, sheet: sheetName });
        }
        const targetName = String(clientObj.cliente || payload.cliente || "").trim().toLowerCase();
        const originalName = String(
          clientObj.previousCliente ||
          clientObj.originalCliente ||
          payload.previousCliente ||
          payload.originalCliente ||
          ""
        ).trim().toLowerCase();
        if (!targetName && !originalName) {
          return jsonResponse({ ok: false, error: "Nombre de cliente requerido para eliminar." });
        }
        const values = sheet.getDataRange().getValues();
        let deletedCount = 0;
        for (var dr = values.length - 1; dr >= 1; dr--) {
          var rowClientName = String(values[dr][0] || "").trim().toLowerCase();
          if (
            (targetName && rowClientName === targetName) ||
            (originalName && rowClientName === originalName)
          ) {
            sheet.deleteRow(dr + 1);
            deletedCount++;
          }
        }
        removeBlankRows_(sheet, 6);
        return jsonResponse({
          ok: true,
          deleted: deletedCount > 0,
          deletedCount: deletedCount,
          sheet: sheetName,
          cliente: targetName || originalName
        });
      }

      const c = clientObj;
      let sheet = ss.getSheetByName(sheetName);
      if (!sheet) {
        sheet = ss.insertSheet(sheetName);
        sheet.appendRow(["Cliente", "Contacto", "Telefono", "Correo", "Ubicacion", "Actualizado"]);
        sheet.getRange(1, 1, 1, 6).setFontWeight("bold");
      }

      removeBlankRows_(sheet, 6);
      const values = sheet.getDataRange().getValues();
      const targetName = String(c.cliente || payload.cliente || "").trim().toLowerCase();
      const originalName = String(
        c.previousCliente ||
        c.originalCliente ||
        payload.previousCliente ||
        payload.originalCliente ||
        ""
      ).trim().toLowerCase();
      const matchedRows = [];
      for (var r = 1; r < values.length; r++) {
        var rowClient = String(values[r][0] || "").trim().toLowerCase();
        if (
          (originalName && rowClient === originalName) ||
          (targetName && rowClient === targetName)
        ) {
          matchedRows.push(r + 1);
        }
      }

      const rowValues = [
        c.cliente || payload.cliente || "",
        c.contacto || "",
        c.telefono || "",
        c.correo || "",
        c.ubicacion || "",
        new Date()
      ];

      if (matchedRows.length > 0) {
        sheet.getRange(matchedRows[0], 1, 1, 6).setValues([rowValues]);
        for (var dupC = matchedRows.length - 1; dupC >= 1; dupC--) {
          sheet.deleteRow(matchedRows[dupC]);
        }
      } else {
        sheet.appendRow(rowValues);
      }
      removeBlankRows_(sheet, 6);

      return jsonResponse({ ok: true, sheet: sheetName, cliente: c.cliente || "" });
    }

    const isTerminoReq =
      payload.entity === "termino" ||
      rawAction === "create_termino" ||
      rawAction === "update_termino" ||
      rawLegacyAction === "create_termino" ||
      rawLegacyAction === "update_termino" ||
      Boolean(payload.terminoData);

    if (isTerminoReq) {
      const sheetName = payload.sheetName || "TERMINOS_Y_CONDICIONES";
      const t = payload.terminoData || payload;
      let sheet = ss.getSheetByName(sheetName);
      if (!sheet) {
        sheet = ss.insertSheet(sheetName);
        sheet.appendRow(["Tipo de Cotizacion", "Titulo", "Contenido"]);
        sheet.getRange(1, 1, 1, 3).setFontWeight("bold");
      }
      removeBlankRows_(sheet, 3);
      const values = sheet.getDataRange().getValues();
      const cleanTipo = String(t.tipoCotizacion || "").trim();
      const cleanTitulo = String(t.titulo || "").trim();
      const cleanContenido = String(t.contenido || "");
      const origTitulo = String(t.originalTitulo || t.previousTitulo || payload.originalTitulo || payload.previousTitulo || "").trim().toLowerCase();
      const origTipo = String(t.originalTipoCotizacion || payload.originalTipoCotizacion || "").trim().toLowerCase();
      const isCreateOnly = rawAction === "create" || rawAction === "create_termino" || rawLegacyAction === "create_termino";

      let matchedRow = -1;
      if (!isCreateOnly) {
        const searchTitulo = origTitulo || cleanTitulo.toLowerCase();
        for (var tr = 1; tr < values.length; tr++) {
          var rowTipo = String(values[tr][0] || "").trim().toLowerCase();
          var rowTitulo = String(values[tr][1] || "").trim().toLowerCase();
          if (searchTitulo && rowTitulo === searchTitulo && (!origTipo || rowTipo === origTipo)) {
            matchedRow = tr + 1;
            break;
          }
        }
        if (matchedRow === -1 && searchTitulo) {
          for (var tr2 = 1; tr2 < values.length; tr2++) {
            if (String(values[tr2][1] || "").trim().toLowerCase() === searchTitulo) {
              matchedRow = tr2 + 1;
              break;
            }
          }
        }
      }

      const rowValues = [cleanTipo, cleanTitulo, cleanContenido];
      if (matchedRow > 0) {
        sheet.getRange(matchedRow, 1, 1, 3).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
      removeBlankRows_(sheet, 3);
      return jsonResponse({ ok: true, sheet: sheetName, titulo: cleanTitulo });
    }

    const isSpecReq =
      payload.entity === "especificacion" ||
      rawAction === "create_especificacion" ||
      rawAction === "update_especificacion" ||
      rawLegacyAction === "create_especificacion" ||
      rawLegacyAction === "update_especificacion" ||
      Boolean(payload.especificacionData);

    if (isSpecReq) {
      const sheetName = payload.sheetName || "ESPECIFICACIONES";
      const sp = payload.especificacionData || payload;
      let sheet = ss.getSheetByName(sheetName);
      if (!sheet) {
        sheet = ss.insertSheet(sheetName);
        sheet.appendRow(["Titulo", "Subtitulo", "Especificaciones y acabados"]);
        sheet.getRange(1, 1, 1, 3).setFontWeight("bold");
      }
      removeBlankRows_(sheet, 3);
      const values = sheet.getDataRange().getValues();
      const cleanTitulo = String(sp.titulo || "").trim();
      const cleanSubtitulo = String(sp.subtitulo || "").trim();
      const cleanContenido = String(sp.contenido || "");
      const origTitulo = String(sp.originalTitulo || sp.previousTitulo || payload.originalTitulo || payload.previousTitulo || "").trim().toLowerCase();
      const isCreateOnly = rawAction === "create" || rawAction === "create_especificacion" || rawLegacyAction === "create_especificacion";

      let matchedRow = -1;
      if (!isCreateOnly) {
        const searchTitulo = origTitulo || cleanTitulo.toLowerCase();
        for (var sr = 1; sr < values.length; sr++) {
          if (searchTitulo && String(values[sr][0] || "").trim().toLowerCase() === searchTitulo) {
            matchedRow = sr + 1;
            break;
          }
        }
      }

      const rowValues = [cleanTitulo, cleanSubtitulo, cleanContenido];
      if (matchedRow > 0) {
        sheet.getRange(matchedRow, 1, 1, 3).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
      removeBlankRows_(sheet, 3);
      return jsonResponse({ ok: true, sheet: sheetName, titulo: cleanTitulo });
    }

    let sheet = ss.getSheetByName("PROFORMAS");
    if (!sheet) {
      sheet = ss.insertSheet("PROFORMAS");
      sheet.appendRow([
        "Fecha Registro",
        "Consecutivo",
        "Fecha Proforma",
        "Cliente",
        "Contacto",
        "Telefono",
        "Correo",
        "Ubicacion",
        "Proyecto",
        "Validez",
        "Moneda",
        "Unidades",
        "Subtotal",
        "Impuesto (%)",
        "Impuesto Monto",
        "Total",
        "Desglose Pagos",
        "Datos_JSON"
      ]);
      sheet.getRange(1, 1, 1, 18).setFontWeight("bold");
    }

    const isProformaDelete =
      rawAction === "delete" ||
      rawAction === "delete_proforma" ||
      rawLegacyAction === "delete_proforma" ||
      rawEvent === "proforma_delete";

    if (isProformaDelete) {
      const targetId = String(payload.draftId || payload.id || "").trim();
      const rawTargetNum = payload.consecutivo !== undefined ? String(payload.consecutivo).trim() : "";
      const rawTargetNumLower = rawTargetNum.toLowerCase();
      const targetDraftCode = String(payload.draftCode || "").trim().toLowerCase();
      const isDraftTarget =
        Boolean(payload.isDraft) ||
        rawTargetNumLower === "borrador" ||
        rawTargetNumLower.indexOf("borrador") === 0 ||
        Boolean(targetDraftCode);
      const isNumberedTarget = Boolean(!isDraftTarget && rawTargetNum && Number(rawTargetNum) > 0);
      const targetCliente = String(payload.cliente || "").trim().toLowerCase();
      const targetProyecto = String(payload.proyecto || "").trim().toLowerCase();
      const existingDel = sheet.getDataRange().getValues();
      let deletedCount = 0;
      for (var dIdx = existingDel.length - 1; dIdx >= 1; dIdx--) {
        var jsonCell = String(existingDel[dIdx][17] || "");
        var rowNumCell = String(existingDel[dIdx][1] || "").trim();
        var rowNumLower = rowNumCell.toLowerCase();
        var rowIsDraft = rowNumCell === "" || rowNumLower === "borrador" || rowNumLower.indexOf("borrador") === 0;
        var rowClienteCell = String(existingDel[dIdx][3] || "").trim().toLowerCase();
        var rowProyectoCell = String(existingDel[dIdx][8] || "").trim().toLowerCase();
        var matchesId = targetId && rowJsonMatchesId_(jsonCell, targetId);
        var matchesNum = isNumberedTarget && rowNumCell === rawTargetNum;
        var matchesSpecificDraftCode =
          isDraftTarget &&
          rowIsDraft &&
          ((rawTargetNumLower && rawTargetNumLower !== "borrador" && rowNumLower === rawTargetNumLower) ||
            (targetDraftCode && targetDraftCode !== "borrador" && rowNumLower === targetDraftCode));
        var matchesMetaFallback =
          !isNumberedTarget &&
          rowIsDraft &&
          Boolean(targetCliente || targetProyecto) &&
          (!targetCliente || rowClienteCell === targetCliente) &&
          (!targetProyecto || rowProyectoCell === targetProyecto);
        if (matchesId || matchesNum || matchesSpecificDraftCode || matchesMetaFallback) {
          sheet.deleteRow(dIdx + 1);
          deletedCount++;
        }
      }
      removeBlankRows_(sheet, 18);
      return jsonResponse({ ok: true, deleted: deletedCount > 0, deletedCount: deletedCount });
    }

    const p = payload.proforma;
    const t = payload.totales;
    const rawConsecutivoInput = String(payload.consecutivo !== undefined ? payload.consecutivo : (p.consecutivo || "")).trim();
    const rawConsecutivoInputLower = rawConsecutivoInput.toLowerCase();
    const inputIsDraftLabel =
      rawConsecutivoInputLower === "borrador" ||
      rawConsecutivoInputLower.indexOf("borrador") === 0;
    const isDraftDoc = Boolean(
      p.isDraft ||
      payload.isDraft ||
      inputIsDraftLabel ||
      Number(p.consecutivo || 0) <= 0
    );
    const targetConsecutivo = isDraftDoc
      ? (inputIsDraftLabel
          ? rawConsecutivoInput
          : (String(payload.draftCode || p.draftCode || "").trim() || "Borrador"))
      : (payload.consecutivo || p.consecutivo);
    const targetConsecutivoStr = String(targetConsecutivo).trim();
    const targetConsecutivoLower = targetConsecutivoStr.toLowerCase();
    const previousConsecutivoLower = String(
      payload.previousConsecutivo || p.previousConsecutivo || ""
    ).trim().toLowerCase();
    const targetDraftId = String(payload.draftId || payload.id || p.id || "").trim();
    const datosJson = payload.Datos_JSON || JSON.stringify(p);
    const rowData = [
      new Date(),
      targetConsecutivo,
      p.clientProject.fecha,
      payload.cliente || p.clientProject.cliente,
      p.clientProject.contacto,
      p.clientProject.telefono || "",
      p.clientProject.correo || "",
      p.clientProject.ubicacion,
      payload.proyecto || p.clientProject.proyecto || "",
      p.clientProject.validez,
      p.clientProject.moneda,
      t.unidadResumen,
      t.subtotal,
      p.taxRate,
      t.impuesto,
      t.total,
      t.paymentRows
        .filter(function(r) { return r.porcentaje > 0; })
        .map(function(r) { return r.concepto + " (" + r.porcentaje + "%)"; })
        .join(" | "),
      datosJson
    ];

    removeBlankRows_(sheet, 18);
    const existing = sheet.getDataRange().getValues();
    const matchedRows = [];
    const matchedNumberedRows = [];
    const oldDraftRowsToDelete = [];
    for (var j = 1; j < existing.length; j++) {
      var exNumStr = String(existing[j][1] || "").trim();
      var exNumLower = exNumStr.toLowerCase();
      var exIsDraft = exNumStr === "" || exNumLower === "borrador" || exNumLower.indexOf("borrador") === 0;
      var matchesDraftId = targetDraftId && rowJsonMatchesId_(existing[j][17], targetDraftId);
      var matchesExactConsec =
        (!isDraftDoc && !exIsDraft && exNumStr === targetConsecutivoStr) ||
        (isDraftDoc && exIsDraft && targetConsecutivoLower !== "borrador" && exNumLower === targetConsecutivoLower);
      var matchesPreviousDraft =
        !isDraftDoc &&
        exIsDraft &&
        ((previousConsecutivoLower && exNumLower === previousConsecutivoLower) || matchesDraftId);

      if (matchesPreviousDraft) {
        oldDraftRowsToDelete.push(j + 1);
      } else if (matchesDraftId || matchesExactConsec) {
        matchedRows.push(j + 1);
        if (!exIsDraft) {
          matchedNumberedRows.push(j + 1);
        }
      }
    }

    const allowOverwrite =
      rawAction === "overwrite" ||
      rawAction === "update" ||
      payload.overwrite === true ||
      payload.mode === "overwrite" ||
      payload.overwrite === undefined ||
      isDraftDoc;

    if (matchedNumberedRows.length > 0 && !allowOverwrite) {
      return jsonResponse({
        ok: false,
        duplicate: true,
        consecutivo: targetConsecutivo,
        error: "La proforma #" + targetConsecutivo + " ya existe en PROFORMAS. Confirma la sobrescritura para reemplazarla."
      });
    }

    if (!isDraftDoc && oldDraftRowsToDelete.length > 0) {
      for (var oldIdx = oldDraftRowsToDelete.length - 1; oldIdx >= 0; oldIdx--) {
        sheet.deleteRow(oldDraftRowsToDelete[oldIdx]);
      }
      removeBlankRows_(sheet, 18);
      // Recalcular filas existentes tras eliminar el borrador previo
      const refreshed = sheet.getDataRange().getValues();
      const refreshedMatched = [];
      for (var k = 1; k < refreshed.length; k++) {
        var rNumStr = String(refreshed[k][1] || "").trim();
        var rIsDraft = rNumStr === "" || rNumStr.toLowerCase().indexOf("borrador") === 0;
        var rMatchesId = targetDraftId && rowJsonMatchesId_(refreshed[k][17], targetDraftId);
        var rMatchesNum = !rIsDraft && rNumStr === targetConsecutivoStr;
        if (rMatchesId || rMatchesNum) {
          refreshedMatched.push(k + 1);
        }
      }
      if (refreshedMatched.length > 0) {
        sheet.getRange(refreshedMatched[0], 1, 1, 18).setValues([rowData]);
        for (var dupAfter = refreshedMatched.length - 1; dupAfter >= 1; dupAfter--) {
          sheet.deleteRow(refreshedMatched[dupAfter]);
        }
      } else {
        sheet.appendRow(rowData);
      }
      removeBlankRows_(sheet, 18);
      return jsonResponse({ ok: true, id: targetDraftId, consecutivo: targetConsecutivo, overwritten: true, deletedDraftCount: oldDraftRowsToDelete.length });
    }

    if (matchedRows.length > 0) {
      sheet.getRange(matchedRows[0], 1, 1, 18).setValues([rowData]);
      for (var dupP = matchedRows.length - 1; dupP >= 1; dupP--) {
        sheet.deleteRow(matchedRows[dupP]);
      }
      removeBlankRows_(sheet, 18);
      return jsonResponse({ ok: true, id: targetDraftId, consecutivo: targetConsecutivo, overwritten: true });
    } else {
      sheet.appendRow(rowData);
      removeBlankRows_(sheet, 18);
      return jsonResponse({ ok: true, id: targetDraftId, consecutivo: targetConsecutivo, overwritten: false });
    }
  } catch (err) {
    return jsonResponse({ ok: false, error: err.toString() });
  }
}`;

export interface CloudSyncPayload {
  entity: 'proforma';
  event: 'proforma_saved';
  action: 'overwrite';
  sentAt: string;
  token?: string;
  id: string;
  consecutivo: number | string;
  isDraft: boolean;
  draftId: string;
  draftCode?: string;
  previousConsecutivo?: string;
  overwrite: boolean;
  mode: 'overwrite' | 'create';
  cliente: string;
  proyecto: string;
  Datos_JSON: string;
  proforma: ProformaData;
  totales: ComputedTotals;
}

const MAX_SHEET_DATOS_JSON_CHARS = 46_000;

function isLightweightImageRef(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:') || lower.includes(';base64,')) return false;
  if (
    !(
      lower.startsWith('https://') ||
      lower.startsWith('http://') ||
      lower.startsWith('/assets/')
    )
  ) {
    return false;
  }
  return trimmed.length <= 400;
}

export function sanitizeProformaForSheetDatosJson(
  proforma: ProformaData,
  maxChars = MAX_SHEET_DATOS_JSON_CHARS
): ProformaData {
  const buildBase = (keepShortRemoteImageRefs: boolean): ProformaData => {
    const cleanItems: ProductLineItem[] = (proforma.items ?? []).map(
      (item, idx) => {
        const remoteImgs = keepShortRemoteImageRefs
          ? getProductItemImages(item).filter((src) => isLightweightImageRef(src))
          : [];
        const cleanMerge =
          idx === 0 ? undefined : normalizeMergedWithPrev(item.mergedWithPrev);
        const cleanEspacio =
          typeof item.espacio === 'string' && item.espacio.trim()
            ? item.espacio.trim()
            : undefined;
        const cleanAcabado =
          typeof item.acabado === 'string' && item.acabado.trim()
            ? item.acabado.trim()
            : undefined;
        const cleanAcabadoImagen =
          keepShortRemoteImageRefs && isLightweightImageRef(item.acabadoImagen)
            ? item.acabadoImagen.trim()
            : undefined;
        return {
          id: item.id,
          producto: item.producto,
          descripcion: item.descripcion,
          cantidad: item.cantidad,
          unidad: item.unidad,
          valor: item.valor,
          ...(typeof item.valorUnitario === 'number' &&
          Number.isFinite(item.valorUnitario)
            ? { valorUnitario: item.valorUnitario }
            : {}),
          ...(item.cantidadUnlocked === true ? { cantidadUnlocked: true } : {}),
          ...(cleanEspacio ? { espacio: cleanEspacio } : {}),
          ...(cleanAcabado ? { acabado: cleanAcabado } : {}),
          ...(cleanAcabadoImagen ? { acabadoImagen: cleanAcabadoImagen } : {}),
          ...(remoteImgs[0] ? { imagen: remoteImgs[0] } : {}),
          ...(remoteImgs.length > 1 ? { imagenes: remoteImgs } : {}),
          ...(item.imagenLayout === 'vertical'
            ? { imagenLayout: 'vertical' as const }
            : {}),
          ...(cleanMerge ? { mergedWithPrev: cleanMerge } : {}),
        };
      }
    );

    const cleanRefs: VisualReferenceItem[] = Array.isArray(
      proforma.visualReferences
    )
      ? proforma.visualReferences.map((ref, idx) => {
          const normalizedSize = normalizeVisualReferenceSize(
            ref.size ?? ref.sizePreset
          );
          const sizePreset = visualReferenceSizeToPreset(normalizedSize);
          const trimmedSrc = (ref.imageDataUrl ?? '').trim();
          const keepUrl =
            keepShortRemoteImageRefs && isLightweightImageRef(trimmedSrc);
          const hasAnySourceOrPlaceholder = Boolean(
            trimmedSrc || ref.missingImage
          );

          return {
            id: ref.id,
            slotIndex: typeof ref.slotIndex === 'number' ? ref.slotIndex : idx,
            imageDataUrl: keepUrl ? trimmedSrc : '',
            ...(ref.name?.trim() ? { name: ref.name.trim().slice(0, 120) } : {}),
            caption: ref.caption ?? '',
            size: normalizedSize,
            sizePreset,
            ...(typeof ref.width === 'number' &&
            Number.isFinite(ref.width) &&
            ref.width > 0
              ? { width: Math.round(ref.width) }
              : {}),
            ...(typeof ref.height === 'number' &&
            Number.isFinite(ref.height) &&
            ref.height > 0
              ? { height: Math.round(ref.height) }
              : {}),
            ...(typeof ref.customWidthPct === 'number' &&
            Number.isFinite(ref.customWidthPct)
              ? { customWidthPct: ref.customWidthPct }
              : {}),
            ...(typeof ref.customHeightPx === 'number' &&
            Number.isFinite(ref.customHeightPx)
              ? { customHeightPx: ref.customHeightPx }
              : {}),
            ...(typeof ref.rotation === 'number' && ref.rotation !== 0
              ? { rotation: ref.rotation }
              : {}),
            ...(ref.fitMode && ref.fitMode !== 'contain'
              ? { fitMode: ref.fitMode }
              : {}),
            ...(typeof ref.cropZoom === 'number' && ref.cropZoom !== 1
              ? { cropZoom: ref.cropZoom }
              : {}),
            ...(typeof ref.cropX === 'number' && ref.cropX !== 50
              ? { cropX: ref.cropX }
              : {}),
            ...(typeof ref.cropY === 'number' && ref.cropY !== 50
              ? { cropY: ref.cropY }
              : {}),
            ...(!keepUrl && hasAnySourceOrPlaceholder
              ? { missingImage: true }
              : {}),
          };
        })
      : [];

    const cleanAdditionalLogos = keepShortRemoteImageRefs
      ? resolveFooterLogosForData(proforma)
          .filter((logo): logo is LogoAsset =>
            Boolean(logo && isLightweightImageRef(logo.dataUrl))
          )
          .map((logo) => ({
            id: logo.id,
            name: String(logo.name ?? '').trim().slice(0, 80),
            dataUrl: logo.dataUrl.trim(),
            ...(logo.presetId ? { presetId: logo.presetId } : {}),
            ...(logo.sizePreset
              ? { sizePreset: normalizeFooterLogoSizePreset(logo.sizePreset) }
              : {}),
            ...(typeof logo.customWidthPx === 'number' &&
            Number.isFinite(logo.customWidthPx)
              ? { customWidthPx: clampFooterLogoWidthPx(logo.customWidthPx) }
              : {}),
            ...(typeof logo.customHeightPx === 'number' &&
            Number.isFinite(logo.customHeightPx)
              ? { customHeightPx: clampFooterLogoHeightPx(logo.customHeightPx) }
              : {}),
            ...(typeof logo.width === 'number' &&
            Number.isFinite(logo.width) &&
            logo.width > 0
              ? { width: Math.round(logo.width) }
              : {}),
            ...(typeof logo.height === 'number' &&
            Number.isFinite(logo.height) &&
            logo.height > 0
              ? { height: Math.round(logo.height) }
              : {}),
          }))
      : undefined;

    const sanitizedSeguimiento = proforma.seguimiento
      ? sanitizeFollowUpForSheet(proforma.seguimiento)
      : undefined;

    return {
      ...proforma,
      ...(cleanAdditionalLogos && cleanAdditionalLogos.length > 0
        ? { additionalLogos: cleanAdditionalLogos }
        : { additionalLogos: undefined }),
      ...(sanitizedSeguimiento ? { seguimiento: sanitizedSeguimiento } : {}),
      items: cleanItems,
      visualReferences: cleanRefs,
    };
  };

  let candidate = buildBase(true);
  if (JSON.stringify(candidate).length <= maxChars) {
    return candidate;
  }

  // Nivel 1: eliminar incluso URLs remotas de imagen si el registro sigue pesado
  candidate = buildBase(false);
  if (JSON.stringify(candidate).length <= maxChars) {
    return candidate;
  }

  // Nivel 2: compactar historial antiguo de notas de seguimiento conservando siempre todas las líneas de productos
  if (candidate.seguimiento) {
    candidate = {
      ...candidate,
      seguimiento: {
        ...candidate.seguimiento,
        notes: (candidate.seguimiento.notes ?? []).slice(-10),
        reminders: (candidate.seguimiento.reminders ?? []).filter(
          (r) => !r.completed
        ),
      },
    };
    if (JSON.stringify(candidate).length <= maxChars) {
      return candidate;
    }
  }

  // Nivel 3: reducir espacios en términos/especificaciones si el texto supera 46,000 caracteres sin tocar items
  candidate = {
    ...candidate,
    terminosCondiciones: candidate.terminosCondiciones
      .replace(/[ \t]{2,}/g, ' ')
      .trim(),
    ...(Array.isArray(candidate.terminosBlocks)
      ? {
          terminosBlocks: candidate.terminosBlocks.map((b) => ({
            ...b,
            contenido: b.contenido.replace(/[ \t]{2,}/g, ' ').trim(),
          })),
        }
      : {}),
    specBlocks: (candidate.specBlocks ?? []).map((b) => ({
      ...b,
      contenido: b.contenido.replace(/[ \t]{2,}/g, ' ').trim(),
    })),
  };

  return candidate;
}

export interface ProformaLinesValidationResult {
  ok: boolean;
  error?: string;
  itemCount: number;
  datosJsonLength: number;
  containsBase64Image: boolean;
}

const SHEET_CELL_HARD_LIMIT = 49_500;

/**
 * Valida que el JSON serializado de líneas para Google Sheets sea íntegro,
 * no esté vacío/truncado y no incluya imágenes base64 pesadas (`data:image/...`).
 */
export function validateProformaLinesJson(
  datosJsonOrData: string | ProformaData,
  options?: { allowEmpty?: boolean; requireNonEmptyForOverwrite?: boolean }
): ProformaLinesValidationResult {
  let serialized: string;
  if (typeof datosJsonOrData === 'string') {
    serialized = datosJsonOrData;
  } else {
    try {
      serialized = JSON.stringify(datosJsonOrData);
    } catch {
      return {
        ok: false,
        error: 'No se pudo serializar la proforma antes de enviarla a Google Sheets.',
        itemCount: 0,
        datosJsonLength: 0,
        containsBase64Image: false,
      };
    }
  }

  const containsBase64Image =
    serialized.toLowerCase().includes('data:image/') ||
    serialized.toLowerCase().includes(';base64,');
  if (containsBase64Image) {
    return {
      ok: false,
      error:
        'Se detectaron imágenes base64 pesadas dentro del JSON de la proforma. Envío bloqueado para evitar que Google Sheets trunque las líneas.',
      itemCount: 0,
      datosJsonLength: serialized.length,
      containsBase64Image: true,
    };
  }

  if (!serialized.trim()) {
    return {
      ok: false,
      error: 'El JSON de líneas está vacío. No se puede sobrescribir la proforma en Google Sheets.',
      itemCount: 0,
      datosJsonLength: 0,
      containsBase64Image: false,
    };
  }

  if (serialized.length > SHEET_CELL_HARD_LIMIT) {
    return {
      ok: false,
      error: `El JSON de la proforma pesa ${serialized.length.toLocaleString('es-CR')} caracteres y supera el límite seguro de celda en Google Sheets (${SHEET_CELL_HARD_LIMIT.toLocaleString('es-CR')}). Reduce texto o imágenes incrustadas antes de guardar.`,
      itemCount: 0,
      datosJsonLength: serialized.length,
      containsBase64Image: false,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(serialized);
  } catch {
    return {
      ok: false,
      error:
        'El JSON de líneas está truncado o malformado. Operación cancelada para proteger la proforma existente en Google Sheets.',
      itemCount: 0,
      datosJsonLength: serialized.length,
      containsBase64Image: false,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'La estructura de Datos_JSON no es un objeto válido.',
      itemCount: 0,
      datosJsonLength: serialized.length,
      containsBase64Image: false,
    };
  }

  const obj = parsed as Record<string, unknown>;
  const root =
    obj.proforma && typeof obj.proforma === 'object' && !Array.isArray(obj.proforma)
      ? (obj.proforma as Record<string, unknown>)
      : obj;

  if (!Array.isArray(root.items)) {
    return {
      ok: false,
      error:
        'Falta la lista de líneas ("items") en el JSON de la proforma. No se sobrescribió el registro en Google Sheets.',
      itemCount: 0,
      datosJsonLength: serialized.length,
      containsBase64Image: false,
    };
  }

  const validItems = root.items.filter(
    (it): it is Record<string, unknown> =>
      Boolean(it && typeof it === 'object' && !Array.isArray(it))
  );

  if (
    validItems.length === 0 &&
    !options?.allowEmpty &&
    options?.requireNonEmptyForOverwrite
  ) {
    return {
      ok: false,
      error:
        'La proforma no contiene líneas válidas para sobrescribir. Se bloqueó el guardado para no borrar el registro existente en Google Sheets.',
      itemCount: 0,
      datosJsonLength: serialized.length,
      containsBase64Image: false,
    };
  }

  return {
    ok: true,
    itemCount: validItems.length,
    datosJsonLength: serialized.length,
    containsBase64Image: false,
  };
}

export function buildCloudPayload(
  proforma: ProformaData,
  totales: ComputedTotals,
  secretToken?: string,
  options?: { overwrite?: boolean }
): CloudSyncPayload {
  void options;
  const consecutivoNum = Math.max(1, Math.floor(Number(proforma.consecutivo) || 0));

  const cleanProforma: ProformaData = sanitizeProformaForSheetDatosJson({
    ...proforma,
    consecutivo: consecutivoNum,
    isDraft: false,
    draftCode: undefined,
    previousConsecutivo: undefined,
  });

  // Garantía estricta: ningún base64 pesado viaja en el payload principal hacia Sheets
  const safeDatosJson = JSON.stringify(cleanProforma);

  return {
    entity: 'proforma',
    event: 'proforma_saved',
    action: 'overwrite',
    sentAt: new Date().toISOString(),
    ...(secretToken ? { token: secretToken } : {}),
    ...getActiveActorPayloadFields(),
    id: proforma.id,
    consecutivo: consecutivoNum,
    isDraft: false,
    draftId: proforma.id,
    overwrite: true,
    mode: 'overwrite',
    cliente: (proforma.clientProject.cliente ?? '').trim(),
    proyecto: (proforma.clientProject.proyecto ?? '').trim(),
    Datos_JSON: safeDatosJson,
    proforma: cleanProforma,
    totales,
  };
}

function validateHttpUrl(rawUrl: string): URL | string {
  const url = rawUrl.trim();
  if (!url) {
    return 'Ingresa y guarda una URL válida de Google Apps Script (/exec) o Webhook.';
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'El formato de la URL no es válido. Debe comenzar con https:// o http://';
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return 'La URL debe comenzar con https:// o http://';
  }
  return parsed;
}

// Cola secuencial global para garantizar que las peticiones POST hacia Google Apps Script
// se ejecuten una tras otra en orden estricto, evitando pérdidas o colisiones al cambiar rápido de etapa/notas.
let postSyncQueue: Promise<unknown> = Promise.resolve();
let activeOrQueuedPostCount = 0;

export function hasPendingPostSync(): boolean {
  return activeOrQueuedPostCount > 0;
}

function enqueuePostSync<T>(task: () => Promise<T>): Promise<T> {
  activeOrQueuedPostCount += 1;
  const run = postSyncQueue.then(task, task).finally(() => {
    activeOrQueuedPostCount = Math.max(0, activeOrQueuedPostCount - 1);
  });
  postSyncQueue = run.catch(() => undefined);
  return run;
}

function isRemoteHttpUrl(val: unknown): val is string {
  return (
    typeof val === 'string' &&
    (val.trim().startsWith('https://') || val.trim().startsWith('http://'))
  );
}

const uploadedImageDriveRefCache = new Map<string, string>();

function getBase64CacheKey(dataUrl: string | undefined): string | null {
  const trimmed = typeof dataUrl === 'string' ? dataUrl.trim() : '';
  if (!trimmed.startsWith('data:image/')) return null;
  return `${trimmed.length}:${trimmed.slice(0, 80)}:${trimmed.slice(-40)}`;
}

function rememberDriveRefMapping(
  dataUrl: string | undefined,
  remoteUrl: string
): void {
  const key = getBase64CacheKey(dataUrl);
  if (!key || !isRemoteHttpUrl(remoteUrl)) return;
  if (uploadedImageDriveRefCache.size >= 250) {
    const firstKey = uploadedImageDriveRefCache.keys().next().value;
    if (firstKey) uploadedImageDriveRefCache.delete(firstKey);
  }
  uploadedImageDriveRefCache.set(key, remoteUrl.trim());
}

function applyCachedDriveRefs(proforma: ProformaData): ProformaData {
  let changed = false;
  const nextItems = proforma.items.map((item) => {
    const imgs = getProductItemImages(item);
    if (imgs.length === 0) return item;
    let itemChanged = false;
    const mapped = imgs.map((src) => {
      const key = getBase64CacheKey(src);
      const cachedUrl = key ? uploadedImageDriveRefCache.get(key) : undefined;
      if (cachedUrl) {
        itemChanged = true;
        return cachedUrl;
      }
      return src;
    });
    if (!itemChanged) return item;
    changed = true;
    return {
      ...item,
      imagen: mapped[0] ?? '',
      imagenes: mapped.length > 1 ? mapped : undefined,
    };
  });

  const nextRefs = (proforma.visualReferences ?? []).map((ref) => {
    const key = getBase64CacheKey(ref.imageDataUrl);
    const cachedUrl = key ? uploadedImageDriveRefCache.get(key) : undefined;
    if (cachedUrl) {
      changed = true;
      return { ...ref, imageDataUrl: cachedUrl, missingImage: undefined };
    }
    return ref;
  });

  return changed
    ? { ...proforma, items: nextItems, visualReferences: nextRefs }
    : proforma;
}

function buildDriveUrlFromId(rawId: unknown): string | undefined {
  if (typeof rawId !== 'string') return undefined;
  const cleanId = rawId.trim();
  if (!cleanId || cleanId.includes('/') || cleanId.includes(' ')) return undefined;
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(cleanId)) return undefined;
  return `https://lh3.googleusercontent.com/d/${cleanId}`;
}

function extractDriveRefFromObject(
  obj: Record<string, unknown> | null | undefined,
  urlKeys: string[]
): string | undefined {
  if (!obj) return undefined;
  for (const key of urlKeys) {
    const candidate = obj[key];
    if (isRemoteHttpUrl(candidate)) {
      return candidate.trim();
    }
  }
  const idKeys = ['driveFileId', 'fileId', 'driveId'];
  for (const idKey of idKeys) {
    const built = buildDriveUrlFromId(obj[idKey]);
    if (built) return built;
  }
  return undefined;
}

function skipJsonWhitespace(text: string, idx: number): number {
  let i = idx;
  while (i < text.length && /\s/.test(text[i])) i += 1;
  return i;
}

function scanJsonValueEnd(text: string, startIdx: number): number {
  const i = skipJsonWhitespace(text, startIdx);
  if (i >= text.length) return -1;
  const ch = text[i];

  if (ch === '"') {
    let escaped = false;
    for (let k = i + 1; k < text.length; k += 1) {
      const c = text[k];
      if (escaped) {
        escaped = false;
      } else if (c === '\\') {
        escaped = true;
      } else if (c === '"') {
        return k + 1;
      }
    }
    return -1;
  }

  if (ch === '{' || ch === '[') {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let k = i; k < text.length; k += 1) {
      const c = text[k];
      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (c === '\\') {
          escaped = true;
        } else if (c === '"') {
          inString = false;
        }
      } else if (c === '"') {
        inString = true;
      } else if (c === '{' || c === '[') {
        depth += 1;
      } else if (c === '}' || c === ']') {
        depth -= 1;
        if (depth === 0) return k + 1;
      }
    }
    return -1;
  }

  let k = i;
  while (k < text.length && !/[,}\]\s]/.test(text[k])) {
    k += 1;
  }
  return k > i ? k : -1;
}

function stripHeavyBase64Fields(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...obj };
  if (
    typeof out.imagen === 'string' &&
    (out.imagen.startsWith('data:') || out.imagen.includes(';base64,'))
  ) {
    delete out.imagen;
  }
  if (Array.isArray(out.imagenes)) {
    const cleanArr = out.imagenes.filter(
      (s): s is string =>
        typeof s === 'string' &&
        !s.startsWith('data:') &&
        !s.includes(';base64,') &&
        s.trim().length > 0
    );
    if (cleanArr.length > 1) {
      out.imagenes = cleanArr;
      if (!out.imagen) out.imagen = cleanArr[0];
    } else {
      delete out.imagenes;
      if (!out.imagen && cleanArr[0]) out.imagen = cleanArr[0];
    }
  }
  if (
    typeof out.imageDataUrl === 'string' &&
    (out.imageDataUrl.startsWith('data:') || out.imageDataUrl.includes(';base64,'))
  ) {
    out.imageDataUrl = '';
    out.missingImage = true;
  }
  return out;
}

function scanTopLevelObjectEntries(
  text: string,
  openBraceIdx: number
): {
  complete: Record<string, unknown>;
  truncatedKey?: string;
  truncatedValueStartIdx?: number;
} {
  const complete: Record<string, unknown> = {};
  let pos = skipJsonWhitespace(text, openBraceIdx + 1);

  while (pos < text.length) {
    if (text[pos] === '}') break;
    if (text[pos] === ',') {
      pos = skipJsonWhitespace(text, pos + 1);
      continue;
    }
    if (text[pos] !== '"') break;

    const keyEnd = scanJsonValueEnd(text, pos);
    if (keyEnd === -1) break;
    let key = '';
    try {
      key = String(JSON.parse(text.slice(pos, keyEnd)));
    } catch {
      break;
    }

    pos = skipJsonWhitespace(text, keyEnd);
    if (text[pos] !== ':') break;
    const valStart = skipJsonWhitespace(text, pos + 1);
    if (valStart >= text.length) break;

    const valEnd = scanJsonValueEnd(text, valStart);
    if (valEnd === -1) {
      return {
        complete,
        truncatedKey: key,
        truncatedValueStartIdx: valStart,
      };
    }

    try {
      const parsedVal = JSON.parse(text.slice(valStart, valEnd));
      complete[key] = parsedVal;
    } catch {
      // ignore unparseable value
    }

    pos = skipJsonWhitespace(text, valEnd);
  }

  return { complete };
}

function recoverTruncatedArrayElements(
  text: string,
  openBracketIdx: number,
  stripImageData: boolean
): Array<Record<string, unknown>> {
  const results: Array<Record<string, unknown>> = [];
  let pos = skipJsonWhitespace(text, openBracketIdx + 1);

  while (pos < text.length) {
    if (text[pos] === ']') break;
    if (text[pos] === ',') {
      pos = skipJsonWhitespace(text, pos + 1);
      continue;
    }
    if (text[pos] !== '{') break;

    const objEnd = scanJsonValueEnd(text, pos);
    if (objEnd === -1) {
      const partialScan = scanTopLevelObjectEntries(text, pos);
      const partialObj = stripImageData
        ? stripHeavyBase64Fields(partialScan.complete)
        : partialScan.complete;
      if (Object.keys(partialObj).length > 0) {
        results.push(partialObj);
      }
      break;
    }

    try {
      const parsed = JSON.parse(text.slice(pos, objEnd));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        results.push(
          stripImageData
            ? stripHeavyBase64Fields(parsed as Record<string, unknown>)
            : (parsed as Record<string, unknown>)
        );
      }
    } catch {
      // skip invalid element
    }

    pos = skipJsonWhitespace(text, objEnd);
  }

  return results;
}

/**
 * Recupera campos completos (incluyendo todas las líneas de productos y metadatos
 * de espacios visuales) cuando una celda Datos_JSON previa en Google Sheets fue
 * truncada a 50,000 caracteres debido a imágenes Base64 antiguas.
 */
function tryRecoverTruncatedProformaJson(
  rawText: string
): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('{')) return null;

  const { complete, truncatedKey, truncatedValueStartIdx } =
    scanTopLevelObjectEntries(trimmed, 0);

  if (
    truncatedKey === 'items' &&
    truncatedValueStartIdx !== undefined &&
    trimmed[truncatedValueStartIdx] === '['
  ) {
    const recoveredItems = recoverTruncatedArrayElements(
      trimmed,
      truncatedValueStartIdx,
      true
    );
    if (recoveredItems.length > 0) {
      complete.items = recoveredItems;
    }
  } else if (
    truncatedKey === 'visualReferences' &&
    truncatedValueStartIdx !== undefined &&
    trimmed[truncatedValueStartIdx] === '['
  ) {
    const recoveredRefs = recoverTruncatedArrayElements(
      trimmed,
      truncatedValueStartIdx,
      true
    );
    if (recoveredRefs.length > 0) {
      complete.visualReferences = recoveredRefs;
    }
  }

  if (Array.isArray(complete.items)) {
    complete.items = complete.items.map((it) =>
      it && typeof it === 'object' && !Array.isArray(it)
        ? stripHeavyBase64Fields(it as Record<string, unknown>)
        : it
    );
  }

  if (Array.isArray(complete.visualReferences)) {
    complete.visualReferences = complete.visualReferences.map((r) =>
      r && typeof r === 'object' && !Array.isArray(r)
        ? stripHeavyBase64Fields(r as Record<string, unknown>)
        : r
    );
  }

  const hasUsefulProformaData =
    typeof complete.consecutivo === 'number' ||
    Array.isArray(complete.items) ||
    Boolean(complete.clientProject && typeof complete.clientProject === 'object');

  return hasUsefulProformaData ? complete : null;
}

function parseJsonCandidate(raw: unknown): unknown {
  if (raw === undefined || raw === null || raw === '') return null;
  let candidate: unknown = raw;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed) return null;
    try {
      candidate = JSON.parse(trimmed);
    } catch {
      const recovered = tryRecoverTruncatedProformaJson(trimmed);
      return recovered;
    }
  }
  if (typeof candidate === 'string') {
    const trimmedInner = candidate.trim();
    if (!trimmedInner) return null;
    try {
      candidate = JSON.parse(trimmedInner);
    } catch {
      return tryRecoverTruncatedProformaJson(trimmedInner);
    }
  }
  return candidate;
}

function parseJsonObjectSafe(raw: unknown): Record<string, unknown> | null {
  const candidate = parseJsonCandidate(raw);
  if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
    return candidate as Record<string, unknown>;
  }
  return null;
}

export function parseImagenesJsonMap(
  rawImagenesJson: unknown
): Record<string, unknown> {
  const obj = parseJsonObjectSafe(rawImagenesJson);
  return obj ?? {};
}

function resolveImageEntryFromImagenesMap(entry: unknown): string | undefined {
  if (typeof entry === 'string') {
    const trimmed = entry.trim();
    return trimmed || undefined;
  }
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const obj = entry as Record<string, unknown>;
    const urlKeys = [
      'dataUrl',
      'base64',
      'value',
      'data',
      'url',
      'driveUrl',
      'imageUrl',
      'src',
      'imagen',
      'imageDataUrl',
    ];
    for (const key of urlKeys) {
      const val = obj[key];
      if (typeof val === 'string' && val.trim()) {
        return val.trim();
      }
    }
    const idKeys = ['driveFileId', 'fileId', 'driveId', 'id'];
    for (const idKey of idKeys) {
      const built = buildDriveUrlFromId(obj[idKey]);
      if (built) return built;
    }
  }
  return undefined;
}

function lookupImageEntry(
  imagesMap: Record<string, unknown>,
  refId: string
): unknown {
  if (Object.prototype.hasOwnProperty.call(imagesMap, refId)) {
    return imagesMap[refId];
  }
  const lower = refId.toLowerCase();
  const matchedKey = Object.keys(imagesMap).find(
    (k) => k.trim().toLowerCase() === lower
  );
  return matchedKey !== undefined ? imagesMap[matchedKey] : undefined;
}

export function recombineImagenesRefsRecursive<T>(
  node: T,
  imagesMap: Record<string, unknown>
): T {
  if (node === null || node === undefined || typeof node !== 'object') {
    return node;
  }
  if (Array.isArray(node)) {
    let arrChanged = false;
    const mapped = node.map((item) => {
      const next = recombineImagenesRefsRecursive(item, imagesMap);
      if (next !== item) arrChanged = true;
      return next;
    });
    return (arrChanged ? mapped : node) as unknown as T;
  }

  const obj = node as Record<string, unknown>;
  if (
    Object.prototype.hasOwnProperty.call(obj, '__imgRefId') &&
    (typeof obj.__imgRefId === 'string' || typeof obj.__imgRefId === 'number')
  ) {
    const refId = String(obj.__imgRefId).trim();
    if (refId) {
      const mapEntry = lookupImageEntry(imagesMap, refId);
      const resolvedUrl =
        resolveImageEntryFromImagenesMap(mapEntry) ??
        resolveImageEntryFromImagenesMap(obj);
      return (resolvedUrl ?? '') as unknown as T;
    }
    return '' as unknown as T;
  }

  let objChanged = false;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const nextVal = recombineImagenesRefsRecursive(v, imagesMap);
    if (nextVal !== v) objChanged = true;
    out[k] = nextVal;
  }
  return (objChanged ? out : node) as unknown as T;
}

function mergeServerReturnedProforma(
  rawResponse: unknown,
  fallback: ProformaData,
  originalPreCompression?: ProformaData
): ProformaData | undefined {
  const rootObj = parseJsonObjectSafe(rawResponse);
  if (!rootObj) return undefined;

  const rootImagesMap = parseImagenesJsonMap(
    rootObj.Imagenes_JSON ?? rootObj.imagenesJson ?? rootObj.imagenes_json
  );

  const rawNested =
    parseJsonObjectSafe(
      rootObj.Datos_Completos_JSON ?? rootObj.datosCompletosJson
    ) ??
    parseJsonObjectSafe(rootObj.proforma) ??
    parseJsonObjectSafe(rootObj.Datos_JSON) ??
    (rootObj.data &&
    typeof rootObj.data === 'object' &&
    !Array.isArray(rootObj.data)
      ? (rootObj.data as Record<string, unknown>)
      : null);

  const nestedProforma = rawNested
    ? recombineImagenesRefsRecursive(rawNested, rootImagesMap)
    : null;

  const srv = nestedProforma ?? recombineImagenesRefsRecursive(rootObj, rootImagesMap);
  const srvItems = Array.isArray(srv.items)
    ? (srv.items as Array<Record<string, unknown>>)
    : Array.isArray(rootObj.items)
      ? (recombineImagenesRefsRecursive(
          rootObj.items,
          rootImagesMap
        ) as Array<Record<string, unknown>>)
      : null;
  const srvRefs = Array.isArray(srv.visualReferences)
    ? (srv.visualReferences as Array<Record<string, unknown>>)
    : Array.isArray(rootObj.visualReferences)
      ? (recombineImagenesRefsRecursive(
          rootObj.visualReferences,
          rootImagesMap
        ) as Array<Record<string, unknown>>)
      : null;

  const rawUploadedList = Array.isArray(rootObj.uploadedImages)
    ? rootObj.uploadedImages
    : Array.isArray(rootObj.files)
      ? rootObj.files
      : Array.isArray(rootObj.driveUrls)
        ? rootObj.driveUrls
        : null;

  const uploadedEntries: Array<Record<string, unknown>> | null = rawUploadedList
    ? rawUploadedList.filter(
        (entry): entry is Record<string, unknown> =>
          Boolean(entry) && typeof entry === 'object' && !Array.isArray(entry)
      )
    : null;

  const singleTopLevelDriveUrl = extractDriveRefFromObject(rootObj, [
    'driveUrl',
    'url',
    'imageUrl',
  ]);

  const inlineImageSlotsCount =
    fallback.items.reduce(
      (acc, it) =>
        acc +
        getProductItemImages(it).filter((src) => src.startsWith('data:image/'))
          .length,
      0
    ) +
    (fallback.visualReferences ?? []).filter(
      (ref) =>
        typeof ref.imageDataUrl === 'string' &&
        ref.imageDataUrl.startsWith('data:image/')
    ).length;

  let changed = false;

  const nextItems = fallback.items.map((item, idx) => {
    let resolvedUrl: string | undefined;
    let resolvedArr: string[] | undefined;

    if (srvItems) {
      const match =
        srvItems.find(
          (s) => s && typeof s.id === 'string' && s.id === item.id
        ) ?? srvItems[idx];
      resolvedUrl = extractDriveRefFromObject(match, [
        'imagen',
        'driveUrl',
        'imageUrl',
        'url',
      ]);
      if (match && Array.isArray(match.imagenes)) {
        const validUrls = match.imagenes
          .map((u) => (isRemoteHttpUrl(u) ? u.trim() : ''))
          .filter(Boolean);
        if (validUrls.length > 0) {
          resolvedArr = validUrls;
          if (!resolvedUrl) resolvedUrl = validUrls[0];
        }
      }
    }

    if (!resolvedUrl && uploadedEntries) {
      const entryMatch = uploadedEntries.find(
        (entry) =>
          (typeof entry.id === 'string' && entry.id === item.id) ||
          (typeof entry.itemId === 'string' && entry.itemId === item.id)
      );
      resolvedUrl = extractDriveRefFromObject(entryMatch, [
        'driveUrl',
        'imagen',
        'imageUrl',
        'url',
      ]);
    }

    if (
      !resolvedUrl &&
      singleTopLevelDriveUrl &&
      inlineImageSlotsCount === 1 &&
      (item.imagen ?? '').trim().startsWith('data:image/')
    ) {
      resolvedUrl = singleTopLevelDriveUrl;
    }

    const origItem = originalPreCompression?.items.find(
      (orig) => orig.id === item.id
    );
    const currentImgs = getProductItemImages(item);

    if (resolvedArr && resolvedArr.length > 0) {
      const mergedArr = currentImgs.map((curSrc, imgIdx) => {
        const srvSrc = resolvedArr![imgIdx];
        if (srvSrc && srvSrc !== curSrc) {
          rememberDriveRefMapping(curSrc, srvSrc);
          const origImgs = getProductItemImages(origItem);
          if (origImgs[imgIdx]) {
            rememberDriveRefMapping(origImgs[imgIdx], srvSrc);
          }
          return srvSrc;
        }
        return curSrc;
      });
      const finalArr =
        mergedArr.length >= resolvedArr.length ? mergedArr : resolvedArr;
      if (
        finalArr[0] !== (item.imagen ?? '').trim() ||
        finalArr.length !== (item.imagenes?.length ?? (item.imagen ? 1 : 0))
      ) {
        changed = true;
        return {
          ...item,
          imagen: finalArr[0] ?? '',
          imagenes: finalArr.length > 1 ? finalArr : undefined,
        };
      }
    }

    if (
      resolvedUrl &&
      resolvedUrl !== (item.imagen ?? '').trim()
    ) {
      changed = true;
      rememberDriveRefMapping(item.imagen, resolvedUrl);
      if (origItem) {
        rememberDriveRefMapping(origItem.imagen, resolvedUrl);
      }
      const nextImagenes =
        Array.isArray(item.imagenes) && item.imagenes.length > 1
          ? item.imagenes.map((s, imgIdx) => (imgIdx === 0 ? resolvedUrl! : s))
          : undefined;
      return {
        ...item,
        imagen: resolvedUrl,
        ...(nextImagenes ? { imagenes: nextImagenes } : {}),
      };
    }
    return item;
  });

  const nextRefs = (fallback.visualReferences ?? []).map((ref, idx) => {
    let resolvedUrl: string | undefined;

    if (srvRefs) {
      const match =
        srvRefs.find(
          (s) => s && typeof s.id === 'string' && s.id === ref.id
        ) ?? srvRefs[idx];
      resolvedUrl = extractDriveRefFromObject(match, [
        'imageDataUrl',
        'driveUrl',
        'imageUrl',
        'url',
        'imagen',
      ]);
    }

    if (!resolvedUrl && uploadedEntries) {
      const entryMatch = uploadedEntries.find(
        (entry) =>
          (typeof entry.id === 'string' && entry.id === ref.id) ||
          (typeof entry.refId === 'string' && entry.refId === ref.id)
      );
      resolvedUrl = extractDriveRefFromObject(entryMatch, [
        'driveUrl',
        'imageDataUrl',
        'imageUrl',
        'url',
      ]);
    }

    if (
      !resolvedUrl &&
      singleTopLevelDriveUrl &&
      inlineImageSlotsCount === 1 &&
      (ref.imageDataUrl ?? '').trim().startsWith('data:image/')
    ) {
      resolvedUrl = singleTopLevelDriveUrl;
    }

    if (
      resolvedUrl &&
      resolvedUrl !== (ref.imageDataUrl ?? '').trim()
    ) {
      changed = true;
      rememberDriveRefMapping(ref.imageDataUrl, resolvedUrl);
      const origRef = originalPreCompression?.visualReferences?.find(
        (orig) => orig.id === ref.id
      );
      if (origRef) {
        rememberDriveRefMapping(origRef.imageDataUrl, resolvedUrl);
      }
      return { ...ref, imageDataUrl: resolvedUrl, missingImage: undefined };
    }
    return ref;
  });

  if (!changed) {
    return undefined;
  }

  return {
    ...fallback,
    items: nextItems,
    visualReferences: nextRefs,
  };
}

class RequestTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RequestTimeoutError';
  }
}

function isRequestTimeoutError(err: unknown): err is RequestTimeoutError {
  return err instanceof RequestTimeoutError;
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number,
  timeoutMessage: string
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const timerId = globalThis.setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (
      controller.signal.aborted ||
      (err instanceof Error && err.name === 'AbortError')
    ) {
      throw new RequestTimeoutError(timeoutMessage);
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timerId);
  }
}

export async function sendProformaToWebhook(
  config: CloudSyncConfig,
  proforma: ProformaData,
  totales: ComputedTotals,
  options?: { overwrite?: boolean }
): Promise<{
  ok: boolean;
  message: string;
  opaque?: boolean;
  bitacoraLogged?: boolean;
  sentProforma?: ProformaData;
  sentDatosJson?: string;
  serverProforma?: ProformaData;
}> {
  if (!config.webhookUrl.trim()) {
    return {
      ok: false,
      message:
        'Falta configurar la URL de Google Apps Script (/exec) en la pestaña Integración.',
    };
  }

  const validated = validateHttpUrl(config.webhookUrl);
  if (typeof validated === 'string') {
    return {
      ok: false,
      message: validated,
    };
  }
  const url = validated.toString();

  return enqueuePostSync(async () => {
    const withCachedDriveRefs = applyCachedDriveRefs(proforma);
    const isOverwrite = Boolean(options?.overwrite);
    const payload = buildCloudPayload(
      withCachedDriveRefs,
      totales,
      config.secretToken.trim(),
      { overwrite: isOverwrite }
    );

    const validation = validateProformaLinesJson(payload.Datos_JSON, {
      requireNonEmptyForOverwrite: isOverwrite,
    });
    if (!validation.ok) {
      return {
        ok: false,
        message:
          validation.error ||
          'El JSON de líneas no es válido. No se envió la proforma al Sheet.',
      };
    }

    const serializedPayload = JSON.stringify(payload);

    // Si la cola ya reemplazó Base64 por URLs cacheadas de Drive, propagarlas como serverProforma
    const cacheAppliedServerProforma =
      withCachedDriveRefs !== proforma ? withCachedDriveRefs : undefined;

    // 1. Intento estándar CORS (permite leer JSON de respuesta si el servidor/GAS lo permite)
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          mode: 'cors',
          redirect: 'follow',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body: serializedPayload,
        },
        22000,
        'Tiempo de espera agotado al guardar la proforma en Google Sheets.'
      );

      const numLabel = formatProformaNumberLabel(proforma);
      if (response.type === 'opaque') {
        return {
          ok: true,
          opaque: true,
          sentProforma: payload.proforma,
          sentDatosJson: payload.Datos_JSON,
          ...(cacheAppliedServerProforma
            ? { serverProforma: cacheAppliedServerProforma }
            : {}),
          message: isOverwrite
            ? `Proforma ${numLabel} sobrescrita y enviada al Sheet PROFORMAS.`
            : `Proforma ${numLabel} enviada a la URL configurada (modo compatible con Google Apps Script). Verifica el registro en tu hoja de cálculo.`,
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          message: `El servidor respondió con estado HTTP ${response.status}. Verifica que la Web App esté publicada con acceso "Cualquier usuario".`,
        };
      }

      let serverProforma: ProformaData | undefined = cacheAppliedServerProforma;
      let bitacoraLogged = false;
      const text = await response.text();
      try {
        const parsed = JSON.parse(text);
        if (parsed && parsed.ok === false) {
          return {
            ok: false,
            message: formatAuthPermissionError(
              parsed.error || parsed.message,
              'El webhook rechazó el registro.'
            ),
          };
        }
        if (parsed && typeof parsed === 'object') {
          bitacoraLogged = hasServerBitacoraLogFlag(parsed as Record<string, unknown>);
          const mergedFromResp = mergeServerReturnedProforma(
            parsed,
            payload.proforma,
            proforma
          );
          if (mergedFromResp) {
            serverProforma = mergedFromResp;
          }
        }
      } catch {
        // Algunos webhooks responden texto plano o vacío con HTTP 200
      }

      const finalProforma = serverProforma ?? payload.proforma;
      return {
        ok: true,
        bitacoraLogged,
        sentProforma: finalProforma,
        sentDatosJson: serverProforma
          ? JSON.stringify(serverProforma)
          : payload.Datos_JSON,
        ...(serverProforma ? { serverProforma } : {}),
        message: isOverwrite
          ? `Proforma ${numLabel} sobrescrita y actualizada en el Sheet PROFORMAS.`
          : `Proforma ${numLabel} enviada y confirmada correctamente.`,
      };
    } catch (corsErr) {
      if (isRequestTimeoutError(corsErr)) {
        return {
          ok: false,
          message: corsErr.message,
        };
      }
      // 2. Respaldo compatible con Google Apps Script Web Apps (/exec) cuando
      //    la redirección 302 a script.googleusercontent.com bloquea lectura CORS.
      try {
        await fetchWithTimeout(
          url,
          {
            method: 'POST',
            mode: 'no-cors',
            redirect: 'follow',
            headers: {
              'Content-Type': 'text/plain;charset=utf-8',
            },
            body: serializedPayload,
          },
          18000,
          'Tiempo de espera agotado al enviar la proforma a Google Apps Script.'
        );

        const numLabel = formatProformaNumberLabel(proforma);
        return {
          ok: true,
          opaque: true,
          sentProforma: payload.proforma,
          sentDatosJson: payload.Datos_JSON,
          ...(cacheAppliedServerProforma
            ? { serverProforma: cacheAppliedServerProforma }
            : {}),
          message: isOverwrite
            ? `Proforma ${numLabel} sobrescrita en Google Apps Script (modo no-cors).`
            : `Proforma ${numLabel} enviada a Google Apps Script / Webhook (envío en modo no-cors). Revisa tu hoja de cálculo para confirmar la nueva fila.`,
        };
      } catch (fallbackErr) {
        return {
          ok: false,
          message:
            fallbackErr instanceof Error
              ? `No se pudo enviar la proforma a la URL configurada (${fallbackErr.message}). Verifica tu conexión y que la URL sea correcta.`
              : 'Error de conexión al enviar la proforma a la URL configurada.',
        };
      }
    }
  });
}

export const syncProformaToSheets = sendProformaToWebhook;

export async function deleteProformaFromSheet(
  config: CloudSyncConfig,
  record: {
    id?: string;
    consecutivo?: number;
    isDraft?: boolean;
    draftCode?: string;
    cliente?: string;
    proyecto?: string;
    data?: ProformaData;
  }
): Promise<{ ok: boolean; message: string; opaque?: boolean; bitacoraLogged?: boolean }> {
  if (!config.webhookUrl.trim()) {
    return {
      ok: false,
      message:
        'Falta configurar la URL de Google Apps Script (/exec) en la pestaña Integración.',
    };
  }
  const validated = validateHttpUrl(config.webhookUrl);
  if (typeof validated === 'string') {
    return { ok: false, message: validated };
  }
  const url = validated.toString();
  const isDraftDoc = Boolean(
    record.isDraft ||
      record.data?.isDraft ||
      !record.consecutivo ||
      record.consecutivo <= 0
  );
  const resolvedId = record.id ?? record.data?.id ?? '';
  const resolvedDraftCode = (
    record.draftCode ??
    record.data?.draftCode ??
    ''
  ).trim();
  const resolvedCliente = (
    record.cliente ??
    record.data?.clientProject?.cliente ??
    ''
  ).trim();
  const resolvedProyecto = (
    record.proyecto ??
    record.data?.clientProject?.proyecto ??
    ''
  ).trim();
  const payload = {
    entity: 'proforma',
    event: 'proforma_delete',
    action: 'delete',
    legacyAction: 'delete_proforma',
    sentAt: new Date().toISOString(),
    ...(config.secretToken.trim() ? { token: config.secretToken.trim() } : {}),
    ...getActiveActorPayloadFields(),
    draftId: resolvedId,
    id: resolvedId,
    isDraft: isDraftDoc,
    consecutivo: isDraftDoc ? resolvedDraftCode || 'Borrador' : record.consecutivo,
    ...(isDraftDoc ? { draftCode: resolvedDraftCode || 'Borrador' } : {}),
    cliente: resolvedCliente,
    proyecto: resolvedProyecto,
  };
  const serialized = JSON.stringify(payload);
  const label = formatProformaNumberLabel({
    consecutivo: record.consecutivo,
    isDraft: isDraftDoc,
    draftCode: resolvedDraftCode,
    data: record.data,
  });

  return enqueuePostSync(async () => {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          mode: 'cors',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: serialized,
        },
        18000,
        'Tiempo de espera agotado al eliminar la proforma en Google Sheets.'
      );
      if (response.type === 'opaque') {
        return {
          ok: true,
          opaque: true,
          message: `Proforma ${label} eliminada del Sheet PROFORMAS.`,
        };
      }
      if (!response.ok) {
        return {
          ok: false,
          message: `El Apps Script respondió HTTP ${response.status} al eliminar la proforma.`,
        };
      }
      const text = await response.text();
      let bitacoraLogged = false;
      try {
        const parsed = JSON.parse(text);
        if (parsed && parsed.ok === false) {
          return {
            ok: false,
            message: formatAuthPermissionError(
              parsed.error || parsed.message,
              'El Apps Script rechazó la eliminación.'
            ),
          };
        }
        bitacoraLogged = hasServerBitacoraLogFlag(parsed as Record<string, unknown>);
      } catch {
        // ignore non-JSON response
      }
      return {
        ok: true,
        bitacoraLogged,
        message: `Proforma ${label} eliminada del Sheet PROFORMAS.`,
      };
    } catch (corsErr) {
      if (isRequestTimeoutError(corsErr)) {
        return { ok: false, message: corsErr.message };
      }
      try {
        await fetchWithTimeout(
          url,
          {
            method: 'POST',
            mode: 'no-cors',
            redirect: 'follow',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: serialized,
          },
          15000,
          'Tiempo de espera agotado al eliminar la proforma en Google Sheets.'
        );
        return {
          ok: true,
          opaque: true,
          message: `Proforma ${label} eliminada del Sheet PROFORMAS.`,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? `No se pudo eliminar la proforma del Sheet (${err.message}).`
              : 'Error de conexión al eliminar la proforma del Sheet.',
        };
      }
    }
  });
}

export async function sendClientToGoogleSheet(
  appsScriptUrl: string,
  client: ClientImportRow,
  sheetName = 'CLIENTES',
  originalCliente?: string,
  clientId?: string
): Promise<{ ok: boolean; message: string; opaque?: boolean }> {
  const validated = validateHttpUrl(appsScriptUrl);
  if (typeof validated === 'string') {
    return {
      ok: false,
      message:
        'Configura una URL válida de Google Apps Script (/exec) para Clientes antes de enviar a Google Sheets.',
    };
  }

  if (!client.cliente.trim()) {
    return {
      ok: false,
      message: 'El nombre del cliente es obligatorio para enviarlo al Sheet.',
    };
  }

  const url = validated.toString();
  const cleanCliente = client.cliente.trim();
  const cleanPrevCliente = originalCliente?.trim() || '';
  const clientPayloadObj = {
    id: clientId?.trim() || '',
    cliente: cleanCliente,
    previousCliente: cleanPrevCliente,
    originalCliente: cleanPrevCliente,
    contacto: client.contacto.trim(),
    telefono: client.telefono.trim(),
    correo: client.correo.trim(),
    ubicacion: client.ubicacion.trim(),
  };
  const payload = {
    entity: 'client',
    event: 'client_upsert',
    action: 'update',
    legacyAction: 'upsert_client',
    ...getActiveActorPayloadFields(),
    id: clientId?.trim() || '',
    sheetName: sheetName.trim() || 'CLIENTES',
    sentAt: new Date().toISOString(),
    cliente: cleanCliente,
    previousCliente: cleanPrevCliente,
    originalCliente: cleanPrevCliente,
    clienteData: clientPayloadObj,
    client: clientPayloadObj,
  };
  const serialized = JSON.stringify(payload);

  return enqueuePostSync(async () => {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          mode: 'cors',
          redirect: 'follow',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body: serialized,
        },
        18000,
        'Tiempo de espera agotado al guardar el cliente en Google Sheets.'
      );

      if (response.type === 'opaque') {
        return {
          ok: true,
          opaque: true,
          message: `Cliente "${client.cliente}" enviado a la pestaña "${payload.sheetName}" en Google Sheets.`,
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          message: `Google Apps Script respondió con estado HTTP ${response.status}. Verifica que la Web App tenga acceso "Cualquier usuario".`,
        };
      }

      const text = await response.text();
      try {
        const parsed = JSON.parse(text);
        if (parsed && parsed.ok === false) {
          return {
            ok: false,
            message: formatAuthPermissionError(
              parsed.error || parsed.message,
              'El Apps Script rechazó el guardado del cliente.'
            ),
          };
        }
      } catch {
        // Respuesta no JSON con HTTP 200
      }

      return {
        ok: true,
        message: `Cliente "${client.cliente}" guardado correctamente en la pestaña "${payload.sheetName}" de Google Sheets.`,
      };
    } catch (corsErr) {
      if (isRequestTimeoutError(corsErr)) {
        return { ok: false, message: corsErr.message };
      }
      try {
        await fetchWithTimeout(
          url,
          {
            method: 'POST',
            mode: 'no-cors',
            redirect: 'follow',
            headers: {
              'Content-Type': 'text/plain;charset=utf-8',
            },
            body: serialized,
          },
          15000,
          'Tiempo de espera agotado al guardar el cliente en Google Sheets.'
        );

        return {
          ok: true,
          opaque: true,
          message: `Cliente "${client.cliente}" enviado a Google Apps Script (modo no-cors) para la pestaña "${payload.sheetName}".`,
        };
      } catch (fallbackErr) {
        return {
          ok: false,
          message:
            fallbackErr instanceof Error
              ? `No se pudo enviar el cliente a Google Sheets (${fallbackErr.message}).`
              : 'Error de conexión al enviar el cliente a Google Sheets.',
        };
      }
    }
  });
}

export async function deleteClientFromGoogleSheet(
  appsScriptUrl: string,
  clienteName: string,
  sheetName = 'CLIENTES',
  clientId?: string,
  clientDetails?: Partial<ClientImportRow>
): Promise<{ ok: boolean; message: string; opaque?: boolean }> {
  const validated = validateHttpUrl(appsScriptUrl);
  if (typeof validated === 'string') {
    return {
      ok: false,
      message:
        'Configura una URL válida de Google Apps Script (/exec) para Clientes.',
    };
  }

  const cleanName = clienteName.trim();
  if (!cleanName) {
    return {
      ok: false,
      message: 'Nombre de cliente requerido para eliminar del Sheet.',
    };
  }

  const url = validated.toString();
  const targetSheet = sheetName.trim() || 'CLIENTES';
  const clientDeleteObj = {
    id: clientId?.trim() || '',
    cliente: cleanName,
    previousCliente: cleanName,
    originalCliente: cleanName,
    contacto: clientDetails?.contacto?.trim() || '',
    telefono: clientDetails?.telefono?.trim() || '',
    correo: clientDetails?.correo?.trim() || '',
    ubicacion: clientDetails?.ubicacion?.trim() || '',
  };
  const payload = {
    entity: 'client',
    event: 'client_delete',
    action: 'delete',
    legacyAction: 'delete_client',
    ...getActiveActorPayloadFields(),
    id: clientId?.trim() || '',
    sheetName: targetSheet,
    sentAt: new Date().toISOString(),
    cliente: cleanName,
    previousCliente: cleanName,
    originalCliente: cleanName,
    clienteData: clientDeleteObj,
    client: clientDeleteObj,
  };
  const serialized = JSON.stringify(payload);

  return enqueuePostSync(async () => {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          mode: 'cors',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: serialized,
        },
        18000,
        'Tiempo de espera agotado al eliminar el cliente en Google Sheets.'
      );
      if (response.type === 'opaque') {
        return {
          ok: true,
          opaque: true,
          message: `Cliente "${cleanName}" eliminado de la pestaña "${targetSheet}".`,
        };
      }
      if (!response.ok) {
        return {
          ok: false,
          message: `Google Apps Script respondió HTTP ${response.status} al eliminar "${cleanName}".`,
        };
      }
      const text = await response.text();
      try {
        const parsed = JSON.parse(text);
        if (parsed && parsed.ok === false) {
          return {
            ok: false,
            message: formatAuthPermissionError(
              parsed.error || parsed.message,
              'El Apps Script rechazó la eliminación del cliente.'
            ),
          };
        }
      } catch {
        // ignore non-JSON
      }
      return {
        ok: true,
        message: `Cliente "${cleanName}" eliminado correctamente de "${targetSheet}".`,
      };
    } catch (corsErr) {
      if (isRequestTimeoutError(corsErr)) {
        return { ok: false, message: corsErr.message };
      }
      try {
        await fetchWithTimeout(
          url,
          {
            method: 'POST',
            mode: 'no-cors',
            redirect: 'follow',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: serialized,
          },
          15000,
          'Tiempo de espera agotado al eliminar el cliente en Google Sheets.'
        );
        return {
          ok: true,
          opaque: true,
          message: `Cliente "${cleanName}" eliminado de la pestaña "${targetSheet}".`,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? `No se pudo eliminar el cliente del Sheet (${err.message}).`
              : 'Error de conexión al eliminar el cliente del Sheet.',
        };
      }
    }
  });
}

function normalizeRowKey(key: string): string {
  return String(key ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function buildNormalizedRowLookup(row: Record<string, unknown>): Map<string, unknown> {
  const map = new Map<string, unknown>();
  Object.entries(row).forEach(([k, v]) => {
    const norm = normalizeRowKey(k);
    if (norm && !map.has(norm)) {
      map.set(norm, v);
    }
  });
  return map;
}

function pickRowValue(
  lookup: Map<string, unknown>,
  aliases: string[]
): unknown {
  for (const alias of aliases) {
    const val = lookup.get(normalizeRowKey(alias));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val;
    }
  }
  return undefined;
}

function extractRowsArrayFromGetResponse(raw: unknown): Record<string, unknown>[] {
  let candidateList: unknown[] | null = null;

  if (Array.isArray(raw)) {
    candidateList = raw;
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (obj.ok === false) {
      throw new Error(
        typeof obj.error === 'string' && obj.error.trim()
          ? obj.error
          : 'Google Apps Script devolvió un error al consultar la hoja.'
      );
    }
    const keys = [
      'rows',
      'proformas',
      'records',
      'data',
      'items',
      'clients',
      'values',
      'aran',
      'bloques',
      'blocks',
      'specs',
      'templates',
    ];
    for (const k of keys) {
      if (Array.isArray(obj[k])) {
        candidateList = obj[k] as unknown[];
        break;
      }
    }
  }

  if (!candidateList) {
    return [];
  }

  if (candidateList.length === 0) return [];

  // Si vino como matriz 2D [[headers], [row1], ...]
  if (Array.isArray(candidateList[0])) {
    const matrix = candidateList as unknown[][];
    if (matrix.length < 2) return [];
    const headers = (matrix[0] ?? []).map((h) => String(h ?? '').trim());
    const out: Record<string, unknown>[] = [];
    for (let r = 1; r < matrix.length; r++) {
      const cells = matrix[r] ?? [];
      if (cells.every((c) => !String(c ?? '').trim())) continue;
      const rec: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        if (h) rec[h] = cells[idx];
      });
      out.push(rec);
    }
    return out;
  }

  return candidateList.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item)
  );
}

function parseLooseNumber(raw: unknown, fallback = 0): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : fallback;
  }
  const str = String(raw ?? '')
    .replace(/[$₡€£\s]/g, '')
    .replace(/USD|CRC|EUR/gi, '')
    .trim();
  if (!str) return fallback;

  const hasComma = str.includes(',');
  const hasDot = str.includes('.');
  let normalized = str;
  if (hasComma && hasDot) {
    normalized =
      str.lastIndexOf(',') > str.lastIndexOf('.')
        ? str.replace(/\./g, '').replace(',', '.')
        : str.replace(/,/g, '');
  } else if (hasComma) {
    const parts = str.split(',');
    normalized =
      parts.length === 2 && parts[1].length <= 2
        ? str.replace(',', '.')
        : str.replace(/,/g, '');
  }
  const num = Number(normalized);
  return Number.isFinite(num) ? num : fallback;
}

function parseIsoDateString(raw: unknown, fallback: string): string {
  if (!raw) return fallback;
  const str = String(raw).trim();
  if (!str) return fallback;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year =
      dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  const dt = new Date(str);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toISOString().slice(0, 10);
  }
  return fallback;
}

function parseProformaTypeValue(raw: unknown): ProformaType {
  const norm = normalizeRowKey(String(raw ?? ''));
  if (norm.includes('puerta')) return 'puertas';
  if (norm.includes('grif') || norm.includes('sanit')) return 'griferia';
  if (norm.includes('cielo') || norm.includes('piso')) return 'cielos_pisos';
  if (norm.includes('accesorio') || norm.includes('otro')) return 'accesorios_otros';
  return 'mobiliario';
}

const VALID_PIPELINE_STAGES: ProformaPipelineStage[] = [
  'En proceso',
  'Cotizada',
  'Darle seguimiento',
  'Negociación',
  'Por ajustar',
  'Ganada',
  'Cerrada',
  'Version descartada',
];

function extractDriveFileIdFromString(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const pathMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]{10,})/);
  if (pathMatch) return pathMatch[1];
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch) return queryMatch[1];
  if (/^[a-zA-Z0-9_-]{18,}$/.test(trimmed) && !trimmed.includes('http')) {
    return trimmed;
  }
  return '';
}

export function normalizeDrivePdfPreviewUrl(rawUrl: unknown, rawId?: unknown): string {
  const idFromParam = typeof rawId === 'string' ? rawId.trim() : '';
  const strUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const extractedId =
    idFromParam || (strUrl ? extractDriveFileIdFromString(strUrl) : '');

  if (strUrl) {
    try {
      const parsed = new URL(strUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        if (parsed.hostname.includes('drive.google.com') && extractedId) {
          return `https://drive.google.com/file/d/${extractedId}/preview`;
        }
        return parsed.toString();
      }
    } catch {
      // fallback below
    }
  }

  if (extractedId) {
    return `https://drive.google.com/file/d/${extractedId}/preview`;
  }
  return '';
}

export function buildDrivePdfDownloadUrl(pdf: {
  id?: string;
  previewUrl?: string;
}): string {
  const driveId =
    extractDriveFileIdFromString(String(pdf.id ?? '').trim()) ||
    extractDriveFileIdFromString(String(pdf.previewUrl ?? '').trim());
  if (driveId) {
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(
      driveId
    )}`;
  }
  return String(pdf.previewUrl ?? '').trim();
}

export function normalizeDrivePdfViewUrl(rawUrl: unknown, rawId?: unknown): string {
  const idFromParam = typeof rawId === 'string' ? rawId.trim() : '';
  const strUrl = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const extractedId =
    idFromParam || (strUrl ? extractDriveFileIdFromString(strUrl) : '');

  if (strUrl) {
    try {
      const parsed = new URL(strUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        if (
          parsed.hostname.includes('drive.google.com') &&
          extractedId &&
          parsed.pathname.endsWith('/preview')
        ) {
          return `https://drive.google.com/file/d/${extractedId}/view`;
        }
        return parsed.toString();
      }
    } catch {
      // fallback below
    }
  }

  if (extractedId) {
    return `https://drive.google.com/file/d/${extractedId}/view`;
  }
  return '';
}

function normalizeDrivePdfRef(raw: unknown): DrivePdfRef | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const rawPreview =
    obj.previewUrl ?? obj.embedUrl ?? obj.url ?? obj.webViewLink ?? obj.link ?? '';
  const rawView =
    obj.viewUrl ?? obj.webViewLink ?? obj.alternateLink ?? obj.url ?? obj.link ?? '';
  const rawId = obj.id ?? obj.fileId ?? obj.driveId ?? '';
  const idStr =
    typeof rawId === 'string' && rawId.trim()
      ? rawId.trim()
      : extractDriveFileIdFromString(String(rawPreview || rawView || ''));
  const previewUrl = normalizeDrivePdfPreviewUrl(rawPreview || rawView, idStr);
  const viewUrl = normalizeDrivePdfViewUrl(rawView || rawPreview, idStr);
  const name = String(
    obj.name ?? obj.title ?? obj.fileName ?? obj.nombre ?? ''
  ).trim();
  const rawNote = obj.note ?? obj.nota ?? obj.shortNote ?? '';
  const note =
    typeof rawNote === 'string' ? rawNote.trim().slice(0, 160) : '';
  if (!idStr || !previewUrl) return null;
  return {
    id: idStr.slice(0, 140),
    name: (name || `Documento_${idStr.slice(0, 8)}.pdf`).slice(0, 180),
    previewUrl: previewUrl.slice(0, 400),
    ...(viewUrl ? { viewUrl: viewUrl.slice(0, 400) } : {}),
    ...(note ? { note } : {}),
  };
}

function normalizeDrivePdfRefList(raw: unknown): DrivePdfRef[] {
  if (!Array.isArray(raw)) return [];
  const indexById = new Map<string, number>();
  const out: DrivePdfRef[] = [];
  raw.forEach((entry) => {
    const normalized = normalizeDrivePdfRef(entry);
    if (!normalized) return;
    const existingIdx = indexById.get(normalized.id);
    if (existingIdx !== undefined) {
      const prev = out[existingIdx];
      if ((!prev.note && normalized.note) || (!prev.viewUrl && normalized.viewUrl)) {
        out[existingIdx] = {
          ...prev,
          ...(prev.viewUrl ? {} : normalized.viewUrl ? { viewUrl: normalized.viewUrl } : {}),
          ...(prev.note ? {} : normalized.note ? { note: normalized.note } : {}),
        };
      }
      return;
    }
    indexById.set(normalized.id, out.length);
    out.push(normalized);
  });
  return out;
}

function normalizeOperationalDocSections(raw: unknown): OperationalDocSection[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const out: OperationalDocSection[] = [];
  raw.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
    const obj = entry as Record<string, unknown>;
    const title = String(obj.title ?? obj.name ?? '').trim().slice(0, 100);
    const rawId = String(obj.id ?? '').trim();
    const id = (rawId || `sec-${idx}-${Date.now()}`).slice(0, 80);
    if (!title || seenIds.has(id)) return;
    seenIds.add(id);
    out.push({
      id,
      title,
      pdfs: normalizeDrivePdfRefList(obj.pdfs ?? obj.files ?? obj.items),
    });
  });
  return out;
}

function sanitizeFollowUpForSheet(
  seg: ProformaFollowUpData
): ProformaFollowUpData {
  const cleanActions: ProformaFollowUpAction[] = (seg.actions ?? [])
    .filter((a) => Boolean(a && a.title && a.title.trim()))
    .map((a) => ({
      id: a.id,
      title: a.title.trim().slice(0, 240),
      status: a.status,
      ...(a.dueDate?.trim() ? { dueDate: a.dueDate.trim() } : {}),
      ...(a.responsible?.trim()
        ? { responsible: a.responsible.trim().slice(0, 80) }
        : {}),
      ...(a.reminderId?.trim()
        ? { reminderId: a.reminderId.trim().slice(0, 80) }
        : {}),
      ...(a.reminderDate?.trim()
        ? { reminderDate: a.reminderDate.trim().slice(0, 24) }
        : {}),
      ...(a.reminderTime?.trim()
        ? { reminderTime: a.reminderTime.trim().slice(0, 16) }
        : {}),
      ...(a.documentId?.trim()
        ? { documentId: a.documentId.trim().slice(0, 120) }
        : {}),
      ...(a.documentName?.trim()
        ? { documentName: a.documentName.trim().slice(0, 160) }
        : {}),
      ...(a.documentSource?.trim()
        ? { documentSource: a.documentSource.trim().slice(0, 80) }
        : {}),
      createdAt: a.createdAt,
      ...(a.completedAt ? { completedAt: a.completedAt } : {}),
    }));

  const cleanProformaPdfs = normalizeDrivePdfRefList(seg.proformaPdfs);
  const cleanSections = (seg.operationalSections ?? [])
    .map((sec) => ({
      id: String(sec.id ?? '').trim().slice(0, 80),
      title: String(sec.title ?? '').trim().slice(0, 100),
      pdfs: normalizeDrivePdfRefList(sec.pdfs),
    }))
    .filter((sec) => Boolean(sec.id && sec.title));

  return {
    stage: seg.stage,
    notes: Array.isArray(seg.notes) ? seg.notes : [],
    reminders: Array.isArray(seg.reminders) ? seg.reminders : [],
    ...(cleanActions.length > 0 ? { actions: cleanActions } : {}),
    ...(seg.groupId?.trim() ? { groupId: seg.groupId.trim().slice(0, 80) } : {}),
    ...(seg.groupName?.trim()
      ? { groupName: seg.groupName.trim().slice(0, 120) }
      : {}),
    ...(cleanProformaPdfs.length > 0
      ? { proformaPdfs: cleanProformaPdfs }
      : {}),
    ...(cleanSections.length > 0 ? { operationalSections: cleanSections } : {}),
    isDefinitive: seg.isDefinitive !== false,
    ...(seg.updatedAt ? { updatedAt: seg.updatedAt } : {}),
  };
}

function normalizeFollowUpData(raw: unknown): ProformaFollowUpData | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const rawStage = typeof obj.stage === 'string' ? obj.stage.trim() : '';
  const stage: ProformaPipelineStage = VALID_PIPELINE_STAGES.includes(
    rawStage as ProformaPipelineStage
  )
    ? (rawStage as ProformaPipelineStage)
    : 'En proceso';

  const notes: ProformaFollowUpNote[] = Array.isArray(obj.notes)
    ? obj.notes
        .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === 'object'))
        .map((n, idx) => ({
          id:
            typeof n.id === 'string' && n.id.trim()
              ? n.id.trim()
              : `note-${idx}-${Date.now()}`,
          text: String(n.text ?? '').trim(),
          createdAt:
            typeof n.createdAt === 'string' && n.createdAt.trim()
              ? n.createdAt.trim()
              : new Date().toISOString(),
          stageAtCreation: VALID_PIPELINE_STAGES.includes(
            String(n.stageAtCreation ?? '') as ProformaPipelineStage
          )
            ? (String(n.stageAtCreation) as ProformaPipelineStage)
            : undefined,
        }))
        .filter((n) => n.text.length > 0)
    : [];

  const reminders: ProformaFollowUpReminder[] = Array.isArray(obj.reminders)
    ? obj.reminders
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r, idx) => {
          const rawFreq =
            typeof r.notifyFrequency === 'string'
              ? r.notifyFrequency.trim()
              : '';
          const notifyFrequency: ReminderNotifyFrequency =
            rawFreq === 'day_before' ||
            rawFreq === 'same_day' ||
            rawFreq === 'never'
              ? rawFreq
              : 'same_day';
          return {
            id:
              typeof r.id === 'string' && r.id.trim()
                ? r.id.trim()
                : `rem-${idx}-${Date.now()}`,
            text: String(r.text ?? '').trim(),
            dueDate: String(r.dueDate ?? '').trim(),
            dueTime:
              typeof r.dueTime === 'string' && r.dueTime.trim()
                ? r.dueTime.trim()
                : undefined,
            createdAt:
              typeof r.createdAt === 'string' && r.createdAt.trim()
                ? r.createdAt.trim()
                : new Date().toISOString(),
            completed: Boolean(r.completed),
            completedAt:
              typeof r.completedAt === 'string' && r.completedAt.trim()
                ? r.completedAt.trim()
                : undefined,
            notifyFrequency,
            ...(typeof r.actionId === 'string' && r.actionId.trim()
              ? { actionId: r.actionId.trim() }
              : {}),
          };
        })
        .filter((r) => r.text.length > 0 && r.dueDate.length > 0)
    : [];

  const actions: ProformaFollowUpAction[] = Array.isArray(obj.actions)
    ? obj.actions
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
        .map((a, idx) => {
          const rawStatus = String(a.status ?? '').trim();
          const status: FollowUpActionStatus =
            rawStatus === 'done' ||
            rawStatus === 'in_progress' ||
            rawStatus === 'pending'
              ? rawStatus
              : a.completed
                ? 'done'
                : 'pending';
          return {
            id:
              typeof a.id === 'string' && a.id.trim()
                ? a.id.trim()
                : `act-${idx}-${Date.now()}`,
            title: String(a.title ?? a.text ?? '').trim(),
            status,
            dueDate:
              typeof a.dueDate === 'string' && a.dueDate.trim()
                ? a.dueDate.trim()
                : undefined,
            responsible:
              typeof a.responsible === 'string' && a.responsible.trim()
                ? a.responsible.trim()
                : undefined,
            ...(typeof a.reminderId === 'string' && a.reminderId.trim()
              ? { reminderId: a.reminderId.trim() }
              : {}),
            ...(typeof a.reminderDate === 'string' && a.reminderDate.trim()
              ? { reminderDate: a.reminderDate.trim() }
              : {}),
            ...(typeof a.reminderTime === 'string' && a.reminderTime.trim()
              ? { reminderTime: a.reminderTime.trim() }
              : {}),
            ...(typeof a.documentId === 'string' && a.documentId.trim()
              ? { documentId: a.documentId.trim() }
              : {}),
            ...(typeof a.documentName === 'string' && a.documentName.trim()
              ? { documentName: a.documentName.trim() }
              : {}),
            ...(typeof a.documentSource === 'string' && a.documentSource.trim()
              ? { documentSource: a.documentSource.trim() }
              : {}),
            createdAt:
              typeof a.createdAt === 'string' && a.createdAt.trim()
                ? a.createdAt.trim()
                : new Date().toISOString(),
            completedAt:
              typeof a.completedAt === 'string' && a.completedAt.trim()
                ? a.completedAt.trim()
                : undefined,
          };
        })
        .filter((a) => a.title.length > 0)
    : [];

  const groupId =
    typeof obj.groupId === 'string' && obj.groupId.trim()
      ? obj.groupId.trim()
      : undefined;
  const groupName =
    typeof obj.groupName === 'string' && obj.groupName.trim()
      ? obj.groupName.trim()
      : undefined;
  const proformaPdfs = normalizeDrivePdfRefList(obj.proformaPdfs);
  const operationalSections = normalizeOperationalDocSections(
    obj.operationalSections
  );

  return {
    stage,
    notes,
    reminders,
    ...(actions.length > 0 ? { actions } : {}),
    ...(groupId ? { groupId } : {}),
    ...(groupName ? { groupName } : {}),
    ...(proformaPdfs.length > 0 ? { proformaPdfs } : {}),
    ...(operationalSections.length > 0 ? { operationalSections } : {}),
    isDefinitive: typeof obj.isDefinitive === 'boolean' ? obj.isDefinitive : true,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.trim()
        : undefined,
  };
}

function hydrateProformaFromPartial(
  partial: Partial<ProformaData>,
  fallbackConsecutivo: number,
  forceDraft = false
): ProformaData {
  const isDraftDoc = Boolean(
    forceDraft ||
      partial.isDraft ||
      (!(typeof partial.consecutivo === 'number' && partial.consecutivo > 0) &&
        fallbackConsecutivo <= 0)
  );
  const consecutivo = isDraftDoc
    ? 0
    : typeof partial.consecutivo === 'number' && partial.consecutivo > 0
      ? partial.consecutivo
      : fallbackConsecutivo;
  const base = createInitialProforma(consecutivo, true);

  const mergedCp = {
    ...base.clientProject,
    ...(partial.clientProject ?? {}),
  };

  if (!mergedCp.telefono && !mergedCp.correo && mergedCp.telefonoCorreo) {
    const legacy = mergedCp.telefonoCorreo.trim();
    const parts = legacy.split('/').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      mergedCp.correo = parts.find((p) => p.includes('@')) ?? '';
      mergedCp.telefono = parts.find((p) => !p.includes('@')) ?? '';
    } else if (legacy.includes('@')) {
      mergedCp.correo = legacy;
    } else {
      mergedCp.telefono = legacy;
    }
  }

  const rawPartialItems = Array.isArray(partial.items)
    ? partial.items.filter((it): it is ProductLineItem =>
        Boolean(it && typeof it === 'object')
      )
    : [];

  const items: ProductLineItem[] =
    rawPartialItems.length > 0
      ? sanitizeMergedItemsOrder(
          rawPartialItems.map((it, idx) => {
            const rawImagenes = Array.isArray(it.imagenes)
              ? it.imagenes
                  .map((s) => (typeof s === 'string' ? s.trim() : ''))
                  .filter(Boolean)
              : [];
            const rawSingle =
              typeof it.imagen === 'string' ? it.imagen.trim() : '';
            const mergedImgs =
              rawImagenes.length > 0
                ? rawImagenes
                : rawSingle
                  ? [rawSingle]
                  : [];
            const cleanMerge =
              idx === 0 ? undefined : normalizeMergedWithPrev(it.mergedWithPrev);
            return {
              id:
                it.id ||
                `item-sheet-${isDraftDoc ? 'draft' : consecutivo}-${idx}`,
              producto: String(it.producto ?? ''),
              descripcion: String(it.descripcion ?? ''),
              cantidad:
                typeof it.cantidad === 'number' && Number.isFinite(it.cantidad)
                  ? it.cantidad
                  : 1,
              unidad: String(it.unidad ?? 'und(s)'),
              valor:
                typeof it.valor === 'number' && Number.isFinite(it.valor)
                  ? it.valor
                  : 0,
              valorUnitario:
                typeof it.valorUnitario === 'number' &&
                Number.isFinite(it.valorUnitario)
                  ? it.valorUnitario
                  : undefined,
              imagen: mergedImgs[0] ?? (typeof it.imagen === 'string' ? it.imagen : undefined),
              ...(mergedImgs.length > 1 ? { imagenes: mergedImgs } : {}),
              ...(it.imagenLayout === 'vertical'
                ? { imagenLayout: 'vertical' as const }
                : {}),
              ...(typeof it.espacio === 'string' && it.espacio.trim()
                ? { espacio: it.espacio.trim() }
                : {}),
              ...(typeof it.acabado === 'string' && it.acabado.trim()
                ? { acabado: it.acabado.trim() }
                : {}),
              ...(typeof it.acabadoImagen === 'string' && it.acabadoImagen.trim()
                ? { acabadoImagen: it.acabadoImagen.trim() }
                : {}),
              ...(it.cantidadUnlocked === true
                ? { cantidadUnlocked: true }
                : {}),
              ...(cleanMerge ? { mergedWithPrev: cleanMerge } : {}),
            };
          })
        )
      : base.items;

  const resolvedDraftCode = isDraftDoc
    ? (typeof partial.draftCode === 'string' && partial.draftCode.trim()
        ? partial.draftCode.trim()
        : undefined)
    : undefined;

  const normalizedAdditionalLogos: LogoAsset[] = Array.isArray(
    partial.additionalLogos
  )
    ? resolveFooterLogosForData(partial)
    : [];

  return {
    ...base,
    ...partial,
    id:
      typeof partial.id === 'string' && partial.id.trim()
        ? partial.id
        : isDraftDoc
          ? `sheet-draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : `sheet-prof-${consecutivo}`,
    consecutivo,
    isDraft: isDraftDoc,
    draftCode: resolvedDraftCode,
    previousConsecutivo: isDraftDoc ? resolvedDraftCode : undefined,
    proformaType: partial.proformaType ?? base.proformaType,
    showProductImageColumn:
      typeof partial.showProductImageColumn === 'boolean'
        ? partial.showProductImageColumn
        : (partial.proformaType ?? base.proformaType) === 'griferia' ||
          (partial.proformaType ?? base.proformaType) === 'cielos_pisos',
    tableColumnWidthsByType:
      partial.tableColumnWidthsByType &&
      typeof partial.tableColumnWidthsByType === 'object' &&
      !Array.isArray(partial.tableColumnWidthsByType)
        ? partial.tableColumnWidthsByType
        : base.tableColumnWidthsByType,
    company: normalizeCompanyDefaults({
      ...base.company,
      ...(partial.company ?? {}),
    }),
    additionalLogos: normalizedAdditionalLogos,
    clientProject: mergedCp,
    items,
    visualReferences: Array.isArray(partial.visualReferences)
      ? partial.visualReferences
          .filter((r): r is VisualReferenceItem => Boolean(r && typeof r === 'object'))
          .map((r, idx) => {
            const rawRecord = r as unknown as Record<string, unknown>;
            const rawSrcCandidate =
              typeof r.imageDataUrl === 'string'
                ? r.imageDataUrl
                : typeof rawRecord.imageSrc === 'string'
                  ? rawRecord.imageSrc
                  : typeof rawRecord.imageData === 'string'
                    ? rawRecord.imageData
                    : typeof rawRecord.url === 'string'
                      ? rawRecord.url
                      : '';
            const trimmedRawSrc = String(rawSrcCandidate ?? '').trim();
            const isBrokenDataUrl =
              trimmedRawSrc.toLowerCase().startsWith('data:image/') &&
              (!trimmedRawSrc.includes(',') || trimmedRawSrc.length < 32);
            const cleanSrc = isBrokenDataUrl ? '' : trimmedRawSrc;
            const caption = String(r.caption ?? '');
            const name = typeof r.name === 'string' ? r.name : undefined;
            const width =
              typeof r.width === 'number' &&
              Number.isFinite(r.width) &&
              r.width > 0
                ? Math.round(r.width)
                : undefined;
            const height =
              typeof r.height === 'number' &&
              Number.isFinite(r.height) &&
              r.height > 0
                ? Math.round(r.height)
                : undefined;
            const customWidthPct =
              typeof r.customWidthPct === 'number' &&
              Number.isFinite(r.customWidthPct)
                ? r.customWidthPct
                : undefined;
            const customHeightPx =
              typeof r.customHeightPx === 'number' &&
              Number.isFinite(r.customHeightPx)
                ? r.customHeightPx
                : undefined;
            const rawSize =
              typeof r.size === 'string' && r.size.trim()
                ? r.size
                : typeof r.sizePreset === 'string' && r.sizePreset.trim()
                  ? r.sizePreset
                  : typeof rawRecord.sizePreset === 'string' &&
                      rawRecord.sizePreset.trim()
                    ? rawRecord.sizePreset
                    : typeof rawRecord.tamano === 'string' &&
                        rawRecord.tamano.trim()
                      ? rawRecord.tamano
                      : typeof rawRecord.containerSize === 'string' &&
                          rawRecord.containerSize.trim()
                        ? rawRecord.containerSize
                        : typeof rawRecord.cardSize === 'string' &&
                            rawRecord.cardSize.trim()
                          ? rawRecord.cardSize
                          : undefined;
            const resolvedSize = rawSize
              ? normalizeVisualReferenceSize(rawSize)
              : customWidthPct !== undefined
                ? customWidthPct <= 38
                  ? 'small'
                  : customWidthPct >= 65
                    ? 'large'
                    : 'medium'
                : undefined;
            const missingImage = Boolean(r.missingImage) || !cleanSrc;

            return {
              id: r.id || `vref-sheet-${consecutivo}-${idx}`,
              slotIndex: typeof r.slotIndex === 'number' ? r.slotIndex : idx,
              imageDataUrl: cleanSrc,
              name,
              caption,
              size: resolvedSize,
              sizePreset: resolvedSize
                ? visualReferenceSizeToPreset(resolvedSize)
                : undefined,
              width,
              height,
              missingImage: missingImage ? true : undefined,
              rotation:
                r.rotation === 0 ||
                r.rotation === 90 ||
                r.rotation === 180 ||
                r.rotation === 270
                  ? r.rotation
                  : undefined,
              customWidthPct,
              customHeightPx,
              fitMode:
                r.fitMode === 'contain' || r.fitMode === 'cover'
                  ? r.fitMode
                  : undefined,
              cropZoom:
                typeof r.cropZoom === 'number' && Number.isFinite(r.cropZoom)
                  ? r.cropZoom
                  : undefined,
              cropX:
                typeof r.cropX === 'number' && Number.isFinite(r.cropX)
                  ? r.cropX
                  : undefined,
              cropY:
                typeof r.cropY === 'number' && Number.isFinite(r.cropY)
                  ? r.cropY
                  : undefined,
            };
          })
      : [],
    taxRate:
      typeof partial.taxRate === 'number' && Number.isFinite(partial.taxRate)
        ? partial.taxRate
        : base.taxRate,
    terminosCondiciones:
      typeof partial.terminosCondiciones === 'string'
        ? partial.terminosCondiciones
        : base.terminosCondiciones,
    terminosBlocks: Array.isArray(partial.terminosBlocks)
      ? partial.terminosBlocks
          .filter((b): b is NonNullable<typeof b> =>
            Boolean(b && typeof b === 'object')
          )
          .map((b, idx) => ({
            id: typeof b.id === 'string' && b.id.trim() ? b.id : `term-${idx}`,
            titulo: String(b.titulo ?? ''),
            subtitulo: String(b.subtitulo ?? ''),
            contenido: String(b.contenido ?? ''),
            ...(typeof b.tipoCotizacion === 'string' && b.tipoCotizacion.trim()
              ? { tipoCotizacion: b.tipoCotizacion.trim() }
              : {}),
          }))
      : typeof partial.terminosCondiciones === 'string'
        ? resolveTerminosBlocks({
            terminosCondiciones: partial.terminosCondiciones,
          })
        : base.terminosBlocks,
    specBlocks:
      Array.isArray(partial.specBlocks) && partial.specBlocks.length > 0
        ? partial.specBlocks
            .filter((b): b is NonNullable<typeof b> => Boolean(b && typeof b === 'object'))
            .map((b, idx) => ({
              id: typeof b.id === 'string' && b.id.trim() ? b.id : `spec-${idx}`,
              titulo: String(b.titulo ?? ''),
              subtitulo: String(b.subtitulo ?? ''),
              contenido: String(b.contenido ?? ''),
            }))
        : base.specBlocks,
    bankAccount: {
      ...base.bankAccount,
      ...(partial.bankAccount ?? {}),
    },
    paymentSchedule:
      Array.isArray(partial.paymentSchedule) &&
      partial.paymentSchedule.length > 0
        ? partial.paymentSchedule
            .filter((p): p is NonNullable<typeof p> => Boolean(p && typeof p === 'object'))
            .map((p, idx) => ({
              id: typeof p.id === 'string' && p.id.trim() ? p.id : `pago-${idx + 1}`,
              concepto: String(p.concepto ?? ''),
              porcentaje:
                typeof p.porcentaje === 'number' && Number.isFinite(p.porcentaje)
                  ? p.porcentaje
                  : 0,
            }))
        : base.paymentSchedule,
    signatures: {
      ...base.signatures,
      ...(partial.signatures ?? {}),
    },
    notasFinales:
      typeof partial.notasFinales === 'string'
        ? partial.notasFinales
        : base.notasFinales,
    seguimiento: normalizeFollowUpData(partial.seguimiento),
    ...(partial.trazabilidad && typeof partial.trazabilidad === 'object'
      ? { trazabilidad: partial.trazabilidad }
      : {}),
    ...(() => {
      const pRec = partial as Record<string, unknown>;
      const editorVal = [
        pRec.ultimoEditor,
        pRec.ultimo_editor,
        pRec.editadoPor,
        pRec.responsableActual,
      ].find((v): v is string => typeof v === 'string' && v.trim().length > 0);
      const emailVal = [
        pRec.ultimoEditorCorreo,
        pRec.ultimo_editor_correo,
      ].find((v): v is string => typeof v === 'string' && v.trim().length > 0);
      const editedAtVal = [
        pRec.ultimaEdicion,
        pRec.ultima_edicion,
      ].find((v): v is string => typeof v === 'string' && v.trim().length > 0);
      return {
        ...(editorVal ? { ultimoEditor: editorVal.trim() } : {}),
        ...(emailVal ? { ultimoEditorCorreo: emailVal.trim() } : {}),
        ...(editedAtVal ? { ultimaEdicion: editedAtVal.trim() } : {}),
      };
    })(),
    updatedAt:
      typeof partial.updatedAt === 'string' && partial.updatedAt
        ? partial.updatedAt
        : new Date().toISOString(),
  };
}

/**
 * Lee y valida un objeto o cadena JSON (Datos_Completos_JSON, Datos_JSON + Imagenes_JSON
 * de Google Sheets o borrador .json exportado) reconstruyendo una ProformaData completa y editable.
 */
export function parseProformaFromJsonInput(
  raw: unknown,
  fallbackConsecutivo = 2800,
  rawImagenes?: unknown
): ProformaData | null {
  if (!raw) return null;
  try {
    const rootParsed = parseJsonCandidate(raw);
    if (!rootParsed || typeof rootParsed !== 'object' || Array.isArray(rootParsed)) {
      return null;
    }

    const rawObj = rootParsed as Record<string, unknown>;
    const rowImagesMap = parseImagenesJsonMap(
      rawImagenes ??
        rawObj.Imagenes_JSON ??
        rawObj.imagenesJson ??
        rawObj.imagenes_json
    );

    let candidateObj: Record<string, unknown> = rawObj;
    const completosObj = parseJsonObjectSafe(
      rawObj.Datos_Completos_JSON ?? rawObj.datosCompletosJson
    );
    if (completosObj) {
      candidateObj = completosObj;
    } else {
      const datosObj = parseJsonObjectSafe(rawObj.Datos_JSON ?? rawObj.datosJson);
      candidateObj = recombineImagenesRefsRecursive(
        datosObj ?? rawObj,
        rowImagesMap
      );
    }

    const partial =
      candidateObj.proforma &&
      typeof candidateObj.proforma === 'object' &&
      !Array.isArray(candidateObj.proforma)
        ? (candidateObj.proforma as Partial<ProformaData>)
        : (candidateObj as Partial<ProformaData>);

    const looksLikeProforma =
      typeof partial.consecutivo === 'number' ||
      Boolean(partial.clientProject && typeof partial.clientProject === 'object') ||
      Array.isArray(partial.items) ||
      Boolean(partial.proformaType) ||
      Boolean(partial.company && typeof partial.company === 'object');

    if (!looksLikeProforma) {
      return null;
    }

    const partialIsDraft = Boolean(
      partial.isDraft ||
        (typeof partial.consecutivo === 'number' && partial.consecutivo <= 0) ||
        fallbackConsecutivo <= 0
    );
    const consecutivo = partialIsDraft
      ? 0
      : typeof partial.consecutivo === 'number' && partial.consecutivo > 0
        ? partial.consecutivo
        : fallbackConsecutivo;

    return hydrateProformaFromPartial(partial, consecutivo, partialIsDraft);
  } catch {
    return null;
  }
}

function rowToSavedProformaRecord(
  row: Record<string, unknown>,
  rowIndex: number
): SavedProformaRecord | null {
  const lookup = buildNormalizedRowLookup(row);

  const rawConsecutivo = pickRowValue(lookup, [
    'Consecutivo',
    'Numero',
    'No',
    'Proforma',
    'Num',
  ]);
  const rawConsecutivoOriginal = String(rawConsecutivo ?? '').trim();
  const rawConsecutivoStr = rawConsecutivoOriginal.toLowerCase();
  const isDraftCell = rawConsecutivoStr === 'borrador' || rawConsecutivoStr.includes('borrador');
  const draftCodeFromCell = isDraftCell ? rawConsecutivoOriginal : undefined;
  const consecutivoNum = isDraftCell ? 0 : Math.floor(parseLooseNumber(rawConsecutivo, 0));

  const rawDatosCompletosJson = pickRowValue(lookup, [
    'Datos_Completos_JSON',
    'DatosCompletosJSON',
    'Datos Completos JSON',
    'Datos_Completos',
    'DatosCompletos',
    'Complete_JSON',
  ]);

  const rawDatosJson = pickRowValue(lookup, [
    'Datos_JSON',
    'DatosJSON',
    'Datos Json',
    'Data_JSON',
    'Proforma_JSON',
    'JSON',
    'Payload',
  ]);

  const rawImagenesJson = pickRowValue(lookup, [
    'Imagenes_JSON',
    'ImagenesJSON',
    'Imagenes Json',
    'Imágenes_JSON',
    'Images_JSON',
    'ImagesJSON',
    'Imagenes',
    'Imágenes',
  ]);

  const imagesMap = parseImagenesJsonMap(rawImagenesJson);

  let parsedJsonObj: Partial<ProformaData> | null = null;
  let normalizedRawDatosJson: string | undefined;
  let rawJsonTruncated = false;

  const hasNonEmptyRawCompletos =
    typeof rawDatosCompletosJson === 'string'
      ? rawDatosCompletosJson.trim().length > 0
      : Boolean(rawDatosCompletosJson && typeof rawDatosCompletosJson === 'object');
  const hasNonEmptyRawDatos =
    typeof rawDatosJson === 'string'
      ? rawDatosJson.trim().length > 0
      : Boolean(rawDatosJson && typeof rawDatosJson === 'object');

  // a) Si el registro incluye Datos_Completos_JSON, usarlo directamente
  if (rawDatosCompletosJson) {
    const completeCandidate = parseJsonCandidate(rawDatosCompletosJson);
    if (
      completeCandidate &&
      typeof completeCandidate === 'object' &&
      !Array.isArray(completeCandidate)
    ) {
      const recombinedComplete =
        Object.keys(imagesMap).length > 0
          ? recombineImagenesRefsRecursive(
              completeCandidate as Record<string, unknown>,
              imagesMap
            )
          : (completeCandidate as Record<string, unknown>);
      if (
        recombinedComplete.proforma &&
        typeof recombinedComplete.proforma === 'object' &&
        !Array.isArray(recombinedComplete.proforma)
      ) {
        parsedJsonObj = recombinedComplete.proforma as Partial<ProformaData>;
      } else {
        parsedJsonObj = recombinedComplete as Partial<ProformaData>;
      }
      normalizedRawDatosJson =
        recombinedComplete === completeCandidate &&
        typeof rawDatosCompletosJson === 'string'
          ? rawDatosCompletosJson
          : JSON.stringify(recombinedComplete);
    } else if (hasNonEmptyRawCompletos) {
      rawJsonTruncated = true;
    }
  }

  // b) De lo contrario, parsear Datos_JSON e Imagenes_JSON y recombinar recursivamente { "__imgRefId": id }
  if (!parsedJsonObj && rawDatosJson) {
    try {
      const candidate = parseJsonCandidate(rawDatosJson);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        const recombinedCandidate = recombineImagenesRefsRecursive(
          candidate as Record<string, unknown>,
          imagesMap
        );
        if (
          recombinedCandidate.proforma &&
          typeof recombinedCandidate.proforma === 'object' &&
          !Array.isArray(recombinedCandidate.proforma)
        ) {
          parsedJsonObj = recombinedCandidate.proforma as Partial<ProformaData>;
        } else {
          parsedJsonObj = recombinedCandidate as Partial<ProformaData>;
        }
        normalizedRawDatosJson = JSON.stringify(recombinedCandidate);
      } else if (hasNonEmptyRawDatos) {
        rawJsonTruncated = true;
      }
    } catch {
      parsedJsonObj = null;
      if (hasNonEmptyRawDatos) {
        rawJsonTruncated = true;
      }
    }
  }

  const effectiveIsDraft = Boolean(
    isDraftCell ||
      parsedJsonObj?.isDraft ||
      (consecutivoNum <= 0 && (!parsedJsonObj?.consecutivo || parsedJsonObj.consecutivo <= 0))
  );

  const effectiveConsecutivo = effectiveIsDraft
    ? 0
    : (parsedJsonObj?.consecutivo && parsedJsonObj.consecutivo > 0
        ? parsedJsonObj.consecutivo
        : consecutivoNum) || 0;

  const effectiveDraftCode = effectiveIsDraft
    ? (draftCodeFromCell && draftCodeFromCell.toLowerCase() !== 'borrador'
        ? draftCodeFromCell
        : typeof parsedJsonObj?.draftCode === 'string' && parsedJsonObj.draftCode.trim()
          ? parsedJsonObj.draftCode.trim()
          : draftCodeFromCell || 'Borrador')
    : undefined;

  const clienteCol = String(
    pickRowValue(lookup, ['Cliente', 'Nombre Cliente', 'Empresa']) ?? ''
  ).trim();

  if (!parsedJsonObj && !effectiveIsDraft && effectiveConsecutivo <= 0 && !clienteCol) {
    return null;
  }

  const safeConsecutivo = effectiveIsDraft ? 0 : effectiveConsecutivo;

  if (parsedJsonObj) {
    const hydrated = hydrateProformaFromPartial(
      {
        ...parsedJsonObj,
        ...(effectiveDraftCode ? { draftCode: effectiveDraftCode } : {}),
        id:
          parsedJsonObj.id ||
          (effectiveIsDraft
            ? `sheet-draft-${rowIndex}-${normalizeRowKey(effectiveDraftCode || clienteCol || 'sin') || rowIndex}`
            : undefined),
      },
      safeConsecutivo,
      effectiveIsDraft
    );
    if (effectiveDraftCode) {
      hydrated.draftCode = effectiveDraftCode;
      hydrated.previousConsecutivo = effectiveDraftCode;
    }
    if (!hydrated.clientProject.cliente && clienteCol) {
      hydrated.clientProject.cliente = clienteCol;
    }
    const proyectoCol = String(
      pickRowValue(lookup, ['Proyecto', 'Obra']) ?? ''
    ).trim();
    if (!hydrated.clientProject.proyecto && proyectoCol) {
      hydrated.clientProject.proyecto = proyectoCol;
    }
    const totals = computeProformaTotals(hydrated);
    const colTotal = parseLooseNumber(
      pickRowValue(lookup, ['Total', 'Monto Total']),
      totals.total
    );
    const fechaReg = pickRowValue(lookup, [
      'Fecha Registro',
      'SavedAt',
      'UpdatedAt',
      'Fecha',
    ]);
    const savedAt =
      fechaReg && !Number.isNaN(new Date(String(fechaReg)).getTime())
        ? new Date(String(fechaReg)).toISOString()
        : hydrated.updatedAt;

    const topUltimoEditor = String(
      pickRowValue(lookup, [
        'ultimoEditor',
        'ultimo_editor',
        'Ultimo_Editor',
        'Último en editar',
        'Ultimo en editar',
        'editadoPor',
        'responsableActual',
      ]) ?? ''
    ).trim();
    const topUltimoEditorCorreo = String(
      pickRowValue(lookup, [
        'ultimoEditorCorreo',
        'ultimo_editor_correo',
      ]) ?? ''
    ).trim();
    const topUltimaEdicion = String(
      pickRowValue(lookup, ['ultimaEdicion', 'ultima_edicion']) ?? ''
    ).trim();
    if (!hydrated.ultimoEditor && topUltimoEditor) {
      hydrated.ultimoEditor = topUltimoEditor;
    }
    if (!hydrated.ultimoEditorCorreo && topUltimoEditorCorreo) {
      hydrated.ultimoEditorCorreo = topUltimoEditorCorreo;
    }
    if (!hydrated.ultimaEdicion && topUltimaEdicion) {
      hydrated.ultimaEdicion = topUltimaEdicion;
    }

    const rawDatosCompletosStr =
      typeof rawDatosCompletosJson === 'string'
        ? rawDatosCompletosJson
        : rawDatosCompletosJson && typeof rawDatosCompletosJson === 'object'
          ? JSON.stringify(rawDatosCompletosJson)
          : undefined;

    const rawItemsInJson = Array.isArray(parsedJsonObj.items)
      ? parsedJsonObj.items.filter((it) => Boolean(it && typeof it === 'object'))
      : [];
    const expectedTotal = Math.max(totals.total, colTotal);
    const missingLinesInJson =
      rawItemsInJson.length === 0 &&
      (rawJsonTruncated || expectedTotal > 0 || !Array.isArray(parsedJsonObj.items));
    const linesWarning = rawJsonTruncated
      ? 'El JSON completo de esta proforma llegó truncado o dañado desde Google Sheets. Faltan líneas de producto: pulsa "Reintentar sincronización desde Sheet" o revisa la fila en el Sheet antes de sobrescribir.'
      : missingLinesInJson
        ? 'Esta proforma llegó desde Google Sheets sin sus líneas de producto. Evita sobrescribirla hasta confirmar la sincronización.'
        : undefined;

    return {
      id: hydrated.id,
      consecutivo: hydrated.consecutivo,
      isDraft: Boolean(hydrated.isDraft || hydrated.consecutivo <= 0),
      ...(effectiveDraftCode ? { draftCode: effectiveDraftCode } : {}),
      savedAt,
      data: hydrated,
      total: totals.total > 0 ? totals.total : colTotal,
      source: 'sheet',
      rawDatosJson: normalizedRawDatosJson,
      ...(rawDatosCompletosStr ? { rawDatosCompletosJson: rawDatosCompletosStr } : {}),
      ...(hydrated.ultimoEditor ? { ultimoEditor: hydrated.ultimoEditor } : {}),
      ...(hydrated.ultimoEditorCorreo
        ? { ultimoEditorCorreo: hydrated.ultimoEditorCorreo }
        : {}),
      ...(hydrated.ultimaEdicion ? { ultimaEdicion: hydrated.ultimaEdicion } : {}),
      ...(missingLinesInJson ? { linesMissing: true } : {}),
      ...(rawJsonTruncated ? { rawJsonTruncated: true } : {}),
      ...(linesWarning ? { linesWarning } : {}),
    };
  }

  // Reconstrucción limpia a partir de columnas resumidas cuando Datos_JSON no existe
  const base = createInitialProforma(safeConsecutivo, true);
  const fechaProforma = parseIsoDateString(
    pickRowValue(lookup, ['Fecha Proforma', 'Fecha']),
    base.clientProject.fecha
  );
  const contacto = String(
    pickRowValue(lookup, ['Contacto', 'Atencion']) ?? ''
  ).trim();
  let telefono = String(
    pickRowValue(lookup, ['Telefono', 'Teléfono', 'Tel', 'Celular']) ?? ''
  ).trim();
  let correo = String(
    pickRowValue(lookup, ['Correo', 'Correo electronico', 'Email']) ?? ''
  ).trim();
  const combinedContact = String(
    pickRowValue(lookup, ['Telefono / Correo', 'TelefonoCorreo']) ?? ''
  ).trim();
  if (combinedContact && !telefono && !correo) {
    const parts = combinedContact.split('/').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      correo = parts.find((p) => p.includes('@')) ?? '';
      telefono = parts.find((p) => !p.includes('@')) ?? '';
    } else if (combinedContact.includes('@')) {
      correo = combinedContact;
    } else {
      telefono = combinedContact;
    }
  }

  const ubicacion = String(
    pickRowValue(lookup, ['Ubicacion', 'Ubicación', 'Direccion']) ?? ''
  ).trim();
  const proyecto = String(
    pickRowValue(lookup, ['Proyecto', 'Obra']) ?? ''
  ).trim();
  const validez = String(
    pickRowValue(lookup, ['Validez']) ?? base.clientProject.validez
  ).trim();
  const moneda = String(
    pickRowValue(lookup, ['Moneda']) ?? base.clientProject.moneda
  ).trim();
  const tipoRaw = pickRowValue(lookup, ['Tipo Proforma', 'Tipo']);
  const taxRate = parseLooseNumber(
    pickRowValue(lookup, ['Impuesto (%)', 'Impuesto', 'IVA (%)']),
    base.taxRate
  );
  const subtotal = parseLooseNumber(
    pickRowValue(lookup, ['Subtotal', 'Valor Producto']),
    0
  );
  const totalCol = parseLooseNumber(
    pickRowValue(lookup, ['Total', 'Monto Total']),
    0
  );

  let items: ProductLineItem[] = base.items;
  const rawItemsJson = pickRowValue(lookup, [
    'Lineas de Producto (JSON)',
    'Items_JSON',
    'Items',
    'Productos',
  ]);
  if (rawItemsJson) {
    try {
      const parsedItems =
        typeof rawItemsJson === 'string'
          ? JSON.parse(rawItemsJson)
          : rawItemsJson;
      if (Array.isArray(parsedItems) && parsedItems.length > 0) {
        items = parsedItems as ProductLineItem[];
      }
    } catch {
      // mantener reconstrucción por monto
    }
  }

  if (
    items.length === 1 &&
    !items[0].producto.trim() &&
    items[0].valor === 0 &&
    (subtotal > 0 || totalCol > 0)
  ) {
    const computedSubtotal =
      subtotal > 0
        ? subtotal
        : Number((totalCol / (1 + Math.max(0, taxRate) / 100)).toFixed(2));
    items = [
      {
        id: `item-sheet-summary-${effectiveIsDraft ? `draft-${rowIndex}` : safeConsecutivo}`,
        producto:
          proyecto ||
          (effectiveIsDraft
            ? 'Cotización Borrador'
            : `Cotización Nº ${safeConsecutivo}`),
        descripcion: 'Resumen cargado desde la pestaña PROFORMAS en Google Sheets.',
        cantidad: 1,
        unidad: String(pickRowValue(lookup, ['Unidades']) ?? 'und(s)').trim() || 'und(s)',
        valor: computedSubtotal,
        valorUnitario: computedSubtotal,
      },
    ];
  }

  const reconstructed = hydrateProformaFromPartial(
    {
      id: effectiveIsDraft
        ? `sheet-draft-${rowIndex}-${normalizeRowKey(effectiveDraftCode || clienteCol || proyecto || 'sin') || rowIndex}`
        : `sheet-prof-${safeConsecutivo}`,
      consecutivo: safeConsecutivo,
      isDraft: effectiveIsDraft,
      ...(effectiveDraftCode ? { draftCode: effectiveDraftCode } : {}),
      proformaType: tipoRaw ? parseProformaTypeValue(tipoRaw) : 'mobiliario',
      clientProject: {
        cliente: clienteCol,
        contacto,
        telefono,
        correo,
        ubicacion,
        proyecto,
        fecha: fechaProforma,
        validez: validez || '15 Días',
        moneda: moneda || 'USD ($)',
      },
      items,
      taxRate,
      updatedAt: new Date().toISOString(),
    },
    safeConsecutivo,
    effectiveIsDraft
  );

  const computedTotals = computeProformaTotals(reconstructed);
  const fechaReg = pickRowValue(lookup, ['Fecha Registro', 'SavedAt']);
  const savedAt =
    fechaReg && !Number.isNaN(new Date(String(fechaReg)).getTime())
      ? new Date(String(fechaReg)).toISOString()
      : reconstructed.updatedAt;

  const linesMissingFromFallback =
    rawJsonTruncated ||
    !hasNonEmptyRawItemsArray(items, subtotal, totalCol);

  const linesWarningFromFallback = rawJsonTruncated
    ? 'El JSON guardado en Google Sheets llegó truncado o corrupto. No se pudieron recuperar las líneas originales; no sobrescribas esta proforma hasta revisar el Sheet.'
    : linesMissingFromFallback
      ? 'Esta fila de Google Sheets no contiene el detalle completo de líneas (solo columnas de resumen). Se muestra un aviso en lugar de reemplazar con una línea en blanco.'
      : undefined;

  return {
    id: reconstructed.id,
    consecutivo: reconstructed.consecutivo,
    isDraft: effectiveIsDraft,
    ...(effectiveDraftCode ? { draftCode: effectiveDraftCode } : {}),
    savedAt,
    data: reconstructed,
    total: computedTotals.total > 0 ? computedTotals.total : totalCol,
    source: 'sheet',
    ...(linesMissingFromFallback ? { linesMissing: true } : {}),
    ...(rawJsonTruncated ? { rawJsonTruncated: true } : {}),
    ...(linesWarningFromFallback ? { linesWarning: linesWarningFromFallback } : {}),
  };
}

function hasNonEmptyRawItemsArray(
  items: ProductLineItem[],
  subtotal: number,
  totalCol: number
): boolean {
  if (!Array.isArray(items) || items.length === 0) return false;
  // Detecta el caso donde solo se generó una fila sintética de resumen o en blanco
  if (
    items.length === 1 &&
    (String(items[0].id ?? '').startsWith('item-sheet-summary-') ||
      (!String(items[0].producto ?? '').trim() &&
        !String(items[0].descripcion ?? '').trim() &&
        Number(items[0].valor ?? 0) === 0 &&
        (subtotal > 0 || totalCol > 0)))
  ) {
    return false;
  }
  return true;
}

export function detectProformaLinesIntegrity(record: SavedProformaRecord): {
  linesMissing: boolean;
  rawJsonTruncated: boolean;
  warning?: string;
} {
  if (record.linesMissing || record.rawJsonTruncated) {
    return {
      linesMissing: Boolean(record.linesMissing || record.rawJsonTruncated),
      rawJsonTruncated: Boolean(record.rawJsonTruncated),
      warning:
        record.linesWarning ||
        'Faltan líneas de producto en el registro descargado de Google Sheets. Pulsa "Reintentar sincronización desde Sheet" antes de editar o sobrescribir.',
    };
  }
  const hasRaw =
    typeof record.rawDatosJson === 'string' && record.rawDatosJson.trim().length > 0;
  if (hasRaw) {
    try {
      const parsed = JSON.parse(record.rawDatosJson as string) as Record<string, unknown>;
      const root =
        parsed.proforma && typeof parsed.proforma === 'object'
          ? (parsed.proforma as Record<string, unknown>)
          : parsed;
      const items = Array.isArray(root.items) ? root.items : [];
      if (items.length === 0 && Number(record.total ?? 0) > 0) {
        return {
          linesMissing: true,
          rawJsonTruncated: false,
          warning:
            'El registro de Google Sheets tiene un total mayor a 0 pero no trae líneas de producto. Reintenta la sincronización desde Sheet.',
        };
      }
    } catch {
      return {
        linesMissing: true,
        rawJsonTruncated: true,
        warning:
          'El JSON de líneas de esta proforma está truncado o corrupto. Reintenta la sincronización desde Sheet antes de sobrescribir.',
      };
    }
  }
  if (
    record.source === 'sheet' &&
    (!Array.isArray(record.data?.items) || record.data.items.length === 0) &&
    Number(record.total ?? 0) > 0
  ) {
    return {
      linesMissing: true,
      rawJsonTruncated: false,
      warning:
        'Esta proforma de Google Sheets no contiene líneas de producto. Reintenta la sincronización desde Sheet.',
    };
  }
  return { linesMissing: false, rawJsonTruncated: false };
}

export async function fetchRemoteProformasFromAppsScript(
  config: CloudSyncConfig,
  options?: { forceRefresh?: boolean }
): Promise<SavedProformaRecord[]> {
  const validated = validateHttpUrl(config.webhookUrl);
  if (typeof validated === 'string') {
    throw new Error(
      'Configura primero la URL de Google Apps Script (/exec) en la pestaña Integración.'
    );
  }

  const getUrl = new URL(validated.toString());
  if (!getUrl.searchParams.has('sheet')) {
    getUrl.searchParams.set('sheet', 'PROFORMAS');
  }
  if (!getUrl.searchParams.has('spreadsheet')) {
    getUrl.searchParams.set('spreadsheet', 'Registro_Proformas_OLMO');
  }
  if (!getUrl.searchParams.has('action')) {
    getUrl.searchParams.set('action', 'list');
  }
  if (config.secretToken.trim() && !getUrl.searchParams.has('token')) {
    getUrl.searchParams.set('token', config.secretToken.trim());
  }
  getUrl.searchParams.set('_ts', String(Date.now()));
  if (options?.forceRefresh) {
    getUrl.searchParams.set('_nc', String(Math.floor(Math.random() * 1e9)));
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      getUrl.toString(),
      {
        method: 'GET',
        mode: 'cors',
        redirect: 'follow',
        cache: 'no-store',
      },
      20000,
      'Tiempo de espera agotado (20s) al leer la pestaña PROFORMAS en Google Sheets.'
    );
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `No se pudo consultar la pestaña PROFORMAS (${err.message}). Asegúrate de que tu Google Apps Script tenga implementada la función doGet(e) con acceso "Cualquier usuario".`
        : 'No se pudo conectar con Google Apps Script para leer el historial.'
    );
  }

  if (!response.ok) {
    throw new Error(
      `El Apps Script respondió con estado HTTP ${response.status} al leer la pestaña PROFORMAS.`
    );
  }

  const text = await response.text();
  const trimmedLower = text.trim().toLowerCase();
  if (
    trimmedLower.startsWith('<!doctype html') ||
    trimmedLower.startsWith('<html')
  ) {
    throw new Error(
      'El Apps Script devolvió una página HTML en lugar de JSON. Verifica que la función doGet(e) devuelva ContentService JSON y esté publicada con acceso "Cualquier usuario".'
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      'La respuesta del Google Apps Script no es un JSON válido.'
    );
  }

  const rows = extractRowsArrayFromGetResponse(parsed);
  const mapped: SavedProformaRecord[] = [];

  rows.forEach((row, idx) => {
    const rec = rowToSavedProformaRecord(row, idx);
    if (!rec) return;
    const isRecDraft = rec.isDraft || rec.consecutivo <= 0;
    const recDraftCode = (rec.draftCode ?? rec.data?.draftCode ?? '')
      .trim()
      .toLowerCase();
    const matchingIndexes: number[] = [];
    mapped.forEach((m, mIdx) => {
      const mIsDraft = m.isDraft || m.consecutivo <= 0;
      const mDraftCode = (m.draftCode ?? m.data?.draftCode ?? '')
        .trim()
        .toLowerCase();
      const sameId = Boolean(rec.id && m.id === rec.id);
      const sameConsecutivo =
        !isRecDraft && !mIsDraft && m.consecutivo === rec.consecutivo;
      const sameDraftCode =
        isRecDraft &&
        mIsDraft &&
        Boolean(recDraftCode) &&
        recDraftCode !== 'borrador' &&
        recDraftCode === mDraftCode;
      if (sameId || sameConsecutivo || sameDraftCode) {
        matchingIndexes.push(mIdx);
      }
    });

    if (matchingIndexes.length > 0) {
      let winner = rec;
      matchingIndexes.forEach((mIdx) => {
        const existing = mapped[mIdx];
        const existingIsDraft = existing.isDraft || existing.consecutivo <= 0;
        const winnerIsDraft = winner.isDraft || winner.consecutivo <= 0;
        if (!existingIsDraft && winnerIsDraft) {
          winner = existing;
        } else if (existingIsDraft === winnerIsDraft) {
          const existingTime = String(existing.savedAt ?? '');
          const winnerTime = String(winner.savedAt ?? '');
          if (existingTime > winnerTime) {
            winner = existing;
          }
        }
      });
      mapped[matchingIndexes[0]] = winner;
      for (let d = matchingIndexes.length - 1; d >= 1; d--) {
        mapped.splice(matchingIndexes[d], 1);
      }
      return;
    }

    mapped.push(rec);
  });

  mapped.sort((a, b) => {
    if (b.consecutivo !== a.consecutivo) return b.consecutivo - a.consecutivo;
    return String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? ''));
  });
  return mapped;
}

export async function fetchClientsFromAppsScript(
  appsScriptUrl: string,
  sheetName = 'CLIENTES'
): Promise<ClientImportRow[]> {
  const validated = validateHttpUrl(appsScriptUrl);
  if (typeof validated === 'string') {
    throw new Error(validated);
  }

  const getUrl = new URL(validated.toString());
  getUrl.searchParams.set('sheet', sheetName.trim() || 'CLIENTES');
  getUrl.searchParams.set('action', 'clients');
  getUrl.searchParams.set('_ts', String(Date.now()));

  const response = await fetchWithTimeout(
    getUrl.toString(),
    {
      method: 'GET',
      mode: 'cors',
      redirect: 'follow',
    },
    18000,
    'Tiempo de espera agotado (18s) al consultar CLIENTES en Google Sheets.'
  );

  if (!response.ok) {
    throw new Error(
      `Google Apps Script respondió con HTTP ${response.status} al consultar CLIENTES.`
    );
  }

  const text = await response.text();
  const parsed = JSON.parse(text);
  const rows = extractRowsArrayFromGetResponse(parsed);
  const dedupedClients = new Map<string, ClientImportRow>();

  rows.forEach((row) => {
    const lookup = buildNormalizedRowLookup(row);
    const cliente = String(
      pickRowValue(lookup, [
        'Cliente',
        'Nombre Cliente',
        'Empresa',
        'Nombre',
      ]) ?? ''
    ).trim();
    if (!cliente) return;

    const key = cliente.toLowerCase();
    const prev = dedupedClients.get(key);
    dedupedClients.set(key, {
      cliente,
      contacto:
        String(
          pickRowValue(lookup, ['Contacto', 'Atencion']) ?? ''
        ).trim() ||
        prev?.contacto ||
        '',
      telefono:
        String(
          pickRowValue(lookup, ['Telefono', 'Teléfono', 'Tel', 'Celular']) ?? ''
        ).trim() ||
        prev?.telefono ||
        '',
      correo:
        String(
          pickRowValue(lookup, ['Correo', 'Correo electronico', 'Email']) ?? ''
        ).trim() ||
        prev?.correo ||
        '',
      ubicacion:
        String(
          pickRowValue(lookup, ['Ubicacion', 'Ubicación', 'Direccion']) ?? ''
        ).trim() ||
        prev?.ubicacion ||
        '',
    });
  });

  return Array.from(dedupedClients.values());
}

function extractCandidateArrayToObjects(
  candidateList: unknown
): Record<string, unknown>[] {
  if (!Array.isArray(candidateList) || candidateList.length === 0) return [];
  if (Array.isArray(candidateList[0])) {
    const matrix = candidateList as unknown[][];
    if (matrix.length < 2) return [];
    const headers = (matrix[0] ?? []).map((h) => String(h ?? '').trim());
    const out: Record<string, unknown>[] = [];
    for (let r = 1; r < matrix.length; r++) {
      const cells = matrix[r] ?? [];
      if (cells.every((c) => !String(c ?? '').trim())) continue;
      const rec: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        if (h) rec[h] = cells[idx];
      });
      out.push(rec);
    }
    return out;
  }
  return candidateList.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item)
  );
}

function parseTerminosRows(rawTerminos: unknown): TerminoTemplate[] {
  const rows = extractCandidateArrayToObjects(rawTerminos);
  const terminos: TerminoTemplate[] = [];

  rows.forEach((row, idx) => {
    const lookup = buildNormalizedRowLookup(row);
    const tipoCotizacion = String(
      pickRowValue(lookup, [
        'tipoCotizacion',
        'tipo_cotizacion',
        'Tipo de Cotizacion',
        'Tipo de Cotización',
        'Tipo Cotizacion',
        'Tipo',
        'Categoria',
        'Categoría',
        'ProformaType',
      ]) ?? ''
    ).trim();
    const titulo = String(
      pickRowValue(lookup, [
        'titulo',
        'Título',
        'Nombre',
        'Title',
        'Concepto',
      ]) ?? ''
    ).trim();
    const contenido = String(
      pickRowValue(lookup, [
        'contenido',
        'Contenido',
        'Terminos',
        'Términos',
        'Terminos y Condiciones',
        'Términos y Condiciones',
        'Texto',
        'Descripcion',
        'Descripción',
        'Content',
      ]) ?? ''
    ).trim();

    if (!tipoCotizacion && !titulo && !contenido) return;

    const safeTitulo =
      titulo || tipoCotizacion || `Términos ${idx + 1}`;
    terminos.push({
      id: `term-${idx}-${normalizeRowKey(tipoCotizacion || safeTitulo).slice(0, 24) || idx}`,
      tipoCotizacion,
      titulo: safeTitulo,
      contenido,
    });
  });

  return terminos;
}

export function terminosMatchesProformaType(
  rawTipoCotizacion: string,
  targetType: ProformaType
): boolean {
  const norm = normalizeRowKey(rawTipoCotizacion);
  if (!norm) return false;
  if (targetType === 'mobiliario') {
    return (
      norm === 'mobiliario' ||
      norm.includes('mobiliario') ||
      norm.includes('mueble')
    );
  }
  if (targetType === 'puertas') {
    return norm === 'puertas' || norm.includes('puerta');
  }
  if (targetType === 'griferia') {
    return (
      norm === 'griferia' ||
      norm.includes('grif') ||
      norm.includes('sanit') ||
      norm.includes('losa')
    );
  }
  if (targetType === 'cielos_pisos') {
    return (
      norm === 'cielospisos' ||
      norm.includes('cielo') ||
      norm.includes('piso')
    );
  }
  if (targetType === 'accesorios_otros') {
    return (
      norm === 'accesoriosotros' ||
      norm.includes('accesorio') ||
      norm.includes('otro')
    );
  }
  return false;
}

export function findBestTerminoForProformaType(
  terminos: TerminoTemplate[],
  targetType: ProformaType
): TerminoTemplate | undefined {
  if (!terminos.length) return undefined;
  const exact = terminos.find((t) =>
    terminosMatchesProformaType(t.tipoCotizacion, targetType)
  );
  if (exact) return exact;
  return terminos.find((t) => {
    const norm = normalizeRowKey(t.tipoCotizacion);
    return !norm || norm === 'general' || norm === 'todos';
  });
}

function extractSpreadsheetUrlFromGetResponse(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const candidates = [
    obj.spreadsheetUrl,
    obj.sheetUrl,
    obj.spreadsheet_url,
    obj.url,
  ];
  for (const cand of candidates) {
    if (
      typeof cand === 'string' &&
      cand.trim().startsWith('https://docs.google.com/spreadsheets/')
    ) {
      return cand.trim();
    }
  }
  return undefined;
}

export interface SpecsAndTerminosSyncResult {
  specs: AranSpecTemplate[];
  terminos: TerminoTemplate[];
  spreadsheetUrl?: string;
}

export async function fetchEspecificacionesYTerminosFromAppsScript(
  specsScriptUrl: string,
  secretToken?: string
): Promise<SpecsAndTerminosSyncResult> {
  const validated = validateHttpUrl(specsScriptUrl);
  if (typeof validated === 'string') {
    throw new Error(
      'Configura primero una URL válida de Google Apps Script (/exec) para la hoja "ESPECIFICACIONES" en Integración.'
    );
  }

  const getUrl = new URL(validated.toString());
  if (!getUrl.searchParams.has('sheet')) {
    getUrl.searchParams.set('sheet', 'ESPECIFICACIONES');
  }
  if (secretToken?.trim() && !getUrl.searchParams.has('token')) {
    getUrl.searchParams.set('token', secretToken.trim());
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      getUrl.toString(),
      {
        method: 'GET',
        mode: 'cors',
        redirect: 'follow',
      },
      18000,
      'Tiempo de espera agotado (18s) al leer la hoja "ESPECIFICACIONES".'
    );
  } catch (err) {
    throw new Error(
      err instanceof Error
        ? `No se pudo consultar la hoja "ESPECIFICACIONES" (${err.message}). Verifica que el script esté publicado con acceso "Cualquier usuario".`
        : 'No se pudo conectar con Google Apps Script para leer la hoja "ESPECIFICACIONES".'
    );
  }

  if (!response.ok) {
    throw new Error(
      `El Apps Script de "ESPECIFICACIONES" respondió con estado HTTP ${response.status}.`
    );
  }

  const text = await response.text();
  const trimmedLower = text.trim().toLowerCase();
  if (
    trimmedLower.startsWith('<!doctype html') ||
    trimmedLower.startsWith('<html')
  ) {
    throw new Error(
      'El script de "ESPECIFICACIONES" devolvió una página HTML en lugar de JSON. Verifica que doGet(e) devuelva ContentService JSON con acceso "Cualquier usuario".'
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(
      'La respuesta del Google Apps Script de "ESPECIFICACIONES" no es un JSON válido.'
    );
  }

  const rows = extractRowsArrayFromGetResponse(parsed);
  const templates: AranSpecTemplate[] = [];

  rows.forEach((row, idx) => {
    const lookup = buildNormalizedRowLookup(row);
    const titulo = String(
      pickRowValue(lookup, [
        'Titulo',
        'Título',
        'Titulo del bloque',
        'Título del bloque',
        'Nombre',
        'Bloque',
        'Seccion',
        'Sección',
        'Title',
        'Concepto',
      ]) ?? ''
    ).trim();
    const subtitulo = String(
      pickRowValue(lookup, [
        'Subtitulo',
        'Subtítulo',
        'Sub titulo',
        'Sub título',
        'Subtitle',
        'Sub',
        'Detalle corto',
        'Resumen',
      ]) ?? ''
    ).trim();
    const contenido = String(
      pickRowValue(lookup, [
        'Especificaciones y acabados',
        'Especificaciones',
        'Acabados',
        'Contenido',
        'Descripcion',
        'Descripción',
        'Detalle',
        'Detalles',
        'Texto',
        'Specs',
        'Content',
        'Especificacion',
      ]) ?? ''
    ).trim();

    if (!titulo && !subtitulo && !contenido) {
      return;
    }

    const safeTitulo = titulo || subtitulo || `Especificación ${idx + 1}`;
    templates.push({
      id: `spec-sheet-${idx}-${normalizeRowKey(safeTitulo).slice(0, 24) || idx}`,
      titulo: safeTitulo,
      subtitulo,
      contenido,
    });
  });

  let terminos: TerminoTemplate[] = [];
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    const rawTerminos =
      obj.terminos ??
      obj.terminosCondiciones ??
      obj.terms ??
      obj.TERMINOS_Y_CONDICIONES;
    if (rawTerminos !== undefined) {
      terminos = parseTerminosRows(rawTerminos);
    } else {
      // Respaldo opcional si el script requiere ?sheet=TERMINOS_Y_CONDICIONES por separado
      try {
        const termsUrl = new URL(validated.toString());
        termsUrl.searchParams.set('sheet', 'TERMINOS_Y_CONDICIONES');
        if (secretToken?.trim()) {
          termsUrl.searchParams.set('token', secretToken.trim());
        }
        const termsRes = await fetchWithTimeout(
          termsUrl.toString(),
          {
            method: 'GET',
            mode: 'cors',
            redirect: 'follow',
          },
          15000,
          'Tiempo de espera agotado al leer TERMINOS_Y_CONDICIONES.'
        );
        if (termsRes.ok) {
          const termsText = await termsRes.text();
          const termsJson = JSON.parse(termsText);
          const termsRows = extractRowsArrayFromGetResponse(termsJson);
          terminos = parseTerminosRows(termsRows);
        }
      } catch {
        // Silencioso si el endpoint no soporta consulta separada
      }
    }
  }

  return {
    specs: templates,
    terminos,
    spreadsheetUrl: extractSpreadsheetUrlFromGetResponse(parsed),
  };
}

export async function fetchAranSpecTemplatesFromAppsScript(
  aranScriptUrl: string,
  secretToken?: string
): Promise<AranSpecTemplate[]> {
  const result = await fetchEspecificacionesYTerminosFromAppsScript(
    aranScriptUrl,
    secretToken
  );
  return result.specs;
}

export interface TerminoSheetPayload {
  id?: string;
  tipoCotizacion: string;
  titulo: string;
  contenido: string;
  originalTitulo?: string;
  originalTipoCotizacion?: string;
}

export interface SpecSheetPayload {
  id?: string;
  titulo: string;
  subtitulo: string;
  contenido: string;
  originalTitulo?: string;
}

export async function saveTerminoTemplateToGoogleSheet(
  appsScriptUrl: string,
  termino: TerminoSheetPayload,
  mode: 'update' | 'create',
  secretToken?: string
): Promise<{ ok: boolean; message: string; opaque?: boolean }> {
  const validated = validateHttpUrl(appsScriptUrl);
  if (typeof validated === 'string') {
    return {
      ok: false,
      message:
        'Configura una URL válida de Google Apps Script (/exec) para Términos y Especificaciones antes de guardar en Sheet.',
    };
  }

  const cleanTitulo = termino.titulo.trim();
  const cleanTipo = termino.tipoCotizacion.trim();
  const cleanContenido = termino.contenido.trim();
  if (!cleanTitulo && !cleanContenido) {
    return {
      ok: false,
      message:
        'Ingresa al menos un título o contenido para guardar el registro en TERMINOS_Y_CONDICIONES.',
    };
  }

  const url = validated.toString();
  const origTitulo = termino.originalTitulo?.trim() || '';
  const origTipo = termino.originalTipoCotizacion?.trim() || '';
  const terminoData = {
    id: termino.id?.trim() || '',
    tipoCotizacion: cleanTipo,
    titulo: cleanTitulo,
    contenido: termino.contenido,
    originalTitulo: origTitulo,
    previousTitulo: origTitulo,
    originalTipoCotizacion: origTipo,
  };

  const payload = {
    ...(secretToken?.trim() ? { token: secretToken.trim() } : {}),
    ...getActiveActorPayloadFields(),
    entity: 'termino',
    sheetName: 'TERMINOS_Y_CONDICIONES',
    action: mode === 'update' ? 'update' : 'create',
    legacyAction: mode === 'update' ? 'update_termino' : 'create_termino',
    event: mode === 'update' ? 'termino_update' : 'termino_create',
    id: terminoData.id,
    tipoCotizacion: cleanTipo,
    titulo: cleanTitulo,
    contenido: termino.contenido,
    originalTitulo: origTitulo,
    previousTitulo: origTitulo,
    originalTipoCotizacion: origTipo,
    sentAt: new Date().toISOString(),
    terminoData,
  };

  const serialized = JSON.stringify(payload);
  const label = cleanTitulo || cleanTipo || 'Términos y Condiciones';

  return enqueuePostSync(async () => {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          mode: 'cors',
          redirect: 'follow',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body: serialized,
        },
        18000,
        'Tiempo de espera agotado al guardar en TERMINOS_Y_CONDICIONES.'
      );

      if (response.type === 'opaque') {
        return {
          ok: true,
          opaque: true,
          message: `"${label}" enviado a la pestaña "TERMINOS_Y_CONDICIONES" en Google Sheets.`,
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          message: `Google Apps Script respondió con estado HTTP ${response.status} al guardar en TERMINOS_Y_CONDICIONES.`,
        };
      }

      const text = await response.text();
      const trimmedLower = text.trim().toLowerCase();
      if (
        trimmedLower.startsWith('<!doctype html') ||
        trimmedLower.startsWith('<html')
      ) {
        return {
          ok: false,
          message:
            'El Apps Script devolvió HTML en lugar de JSON al guardar en TERMINOS_Y_CONDICIONES. Verifica los permisos de la Web App.',
        };
      }

      try {
        const parsed = JSON.parse(text);
        if (parsed && parsed.ok === false) {
          return {
            ok: false,
            message: formatAuthPermissionError(
              parsed.error || parsed.message,
              'El Apps Script rechazó el guardado en TERMINOS_Y_CONDICIONES.'
            ),
          };
        }
      } catch {
        // Respuesta HTTP 200 no JSON
      }

      return {
        ok: true,
        opaque: false,
        message:
          mode === 'update'
            ? `"${label}" actualizado en la pestaña "TERMINOS_Y_CONDICIONES".`
            : `Nuevo registro "${label}" guardado en la pestaña "TERMINOS_Y_CONDICIONES".`,
      };
    } catch (corsErr) {
      if (isRequestTimeoutError(corsErr)) {
        return { ok: false, message: corsErr.message };
      }
      try {
        await fetchWithTimeout(
          url,
          {
            method: 'POST',
            mode: 'no-cors',
            redirect: 'follow',
            headers: {
              'Content-Type': 'text/plain;charset=utf-8',
            },
            body: serialized,
          },
          15000,
          'Tiempo de espera agotado al guardar en TERMINOS_Y_CONDICIONES.'
        );

        return {
          ok: true,
          opaque: true,
          message: `"${label}" enviado a Google Apps Script (modo no-cors) para "TERMINOS_Y_CONDICIONES".`,
        };
      } catch (fallbackErr) {
        return {
          ok: false,
          message:
            fallbackErr instanceof Error
              ? `No se pudo enviar "${label}" a Google Sheets (${fallbackErr.message}).`
              : 'Error de conexión al guardar en TERMINOS_Y_CONDICIONES.',
        };
      }
    }
  });
}

export async function saveSpecTemplateToGoogleSheet(
  appsScriptUrl: string,
  spec: SpecSheetPayload,
  mode: 'update' | 'create',
  secretToken?: string
): Promise<{ ok: boolean; message: string; opaque?: boolean }> {
  const validated = validateHttpUrl(appsScriptUrl);
  if (typeof validated === 'string') {
    return {
      ok: false,
      message:
        'Configura una URL válida de Google Apps Script (/exec) para Especificaciones antes de guardar en Sheet.',
    };
  }

  const cleanTitulo = spec.titulo.trim();
  const cleanSubtitulo = spec.subtitulo.trim();
  const cleanContenido = spec.contenido.trim();
  if (!cleanTitulo && !cleanSubtitulo && !cleanContenido) {
    return {
      ok: false,
      message:
        'Ingresa al menos un título o especificación para guardar el registro en ESPECIFICACIONES.',
    };
  }

  const url = validated.toString();
  const origTitulo = spec.originalTitulo?.trim() || '';
  const especificacionData = {
    id: spec.id?.trim() || '',
    titulo: cleanTitulo,
    subtitulo: cleanSubtitulo,
    contenido: spec.contenido,
    originalTitulo: origTitulo,
    previousTitulo: origTitulo,
  };

  const payload = {
    ...(secretToken?.trim() ? { token: secretToken.trim() } : {}),
    ...getActiveActorPayloadFields(),
    entity: 'especificacion',
    sheetName: 'ESPECIFICACIONES',
    action: mode === 'update' ? 'update' : 'create',
    legacyAction:
      mode === 'update' ? 'update_especificacion' : 'create_especificacion',
    event:
      mode === 'update' ? 'especificacion_update' : 'especificacion_create',
    id: especificacionData.id,
    titulo: cleanTitulo,
    subtitulo: cleanSubtitulo,
    contenido: spec.contenido,
    originalTitulo: origTitulo,
    previousTitulo: origTitulo,
    sentAt: new Date().toISOString(),
    especificacionData,
  };

  const serialized = JSON.stringify(payload);
  const label = cleanTitulo || cleanSubtitulo || 'Especificación Técnica';

  return enqueuePostSync(async () => {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          mode: 'cors',
          redirect: 'follow',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body: serialized,
        },
        18000,
        'Tiempo de espera agotado al guardar en ESPECIFICACIONES.'
      );

      if (response.type === 'opaque') {
        return {
          ok: true,
          opaque: true,
          message: `"${label}" enviado a la pestaña "ESPECIFICACIONES" en Google Sheets.`,
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          message: `Google Apps Script respondió con estado HTTP ${response.status} al guardar en ESPECIFICACIONES.`,
        };
      }

      const text = await response.text();
      const trimmedLower = text.trim().toLowerCase();
      if (
        trimmedLower.startsWith('<!doctype html') ||
        trimmedLower.startsWith('<html')
      ) {
        return {
          ok: false,
          message:
            'El Apps Script devolvió HTML en lugar de JSON al guardar en ESPECIFICACIONES. Verifica los permisos de la Web App.',
        };
      }

      try {
        const parsed = JSON.parse(text);
        if (parsed && parsed.ok === false) {
          return {
            ok: false,
            message: formatAuthPermissionError(
              parsed.error || parsed.message,
              'El Apps Script rechazó el guardado en ESPECIFICACIONES.'
            ),
          };
        }
      } catch {
        // Respuesta HTTP 200 no JSON
      }

      return {
        ok: true,
        opaque: false,
        message:
          mode === 'update'
            ? `"${label}" actualizado en la pestaña "ESPECIFICACIONES".`
            : `Nuevo registro "${label}" guardado en la pestaña "ESPECIFICACIONES".`,
      };
    } catch (corsErr) {
      if (isRequestTimeoutError(corsErr)) {
        return { ok: false, message: corsErr.message };
      }
      try {
        await fetchWithTimeout(
          url,
          {
            method: 'POST',
            mode: 'no-cors',
            redirect: 'follow',
            headers: {
              'Content-Type': 'text/plain;charset=utf-8',
            },
            body: serialized,
          },
          15000,
          'Tiempo de espera agotado al guardar en ESPECIFICACIONES.'
        );

        return {
          ok: true,
          opaque: true,
          message: `"${label}" enviado a Google Apps Script (modo no-cors) para "ESPECIFICACIONES".`,
        };
      } catch (fallbackErr) {
        return {
          ok: false,
          message:
            fallbackErr instanceof Error
              ? `No se pudo enviar "${label}" a Google Sheets (${fallbackErr.message}).`
              : 'Error de conexión al guardar en ESPECIFICACIONES.',
        };
      }
    }
  });
}

export const DRIVE_PROFORMAS_PDF_FOLDER_ID =
  '1TxhCJ1R6_roVP4y8uhOID9cALmHlZ3QO';
export const DRIVE_OPERATIONAL_PDF_FOLDER_ID =
  '1hOqiq5kFa1k-344oDRGkgVn_GRpD9VwE';

export function buildDriveFolderUrl(
  folderId?: string,
  fallbackId = DRIVE_PROFORMAS_PDF_FOLDER_ID
): string {
  const raw = (folderId ?? '').trim();
  const safeId =
    raw && !raw.includes('-sub-') ? raw : fallbackId;
  return `https://drive.google.com/drive/folders/${encodeURIComponent(safeId)}`;
}

export type DriveCatalogTipo = 'proformas' | 'operativos';

export interface DrivePdfCatalogResult {
  proformasPdfs: DrivePdfRef[];
  operationalPdfs: DrivePdfRef[];
  proformasTree: DriveFolderNode;
  operativosTree: DriveFolderNode;
}

export function buildEmptyDriveFolderNode(
  id: string,
  name: string,
  hasLoadedChildren = false
): DriveFolderNode {
  return {
    id,
    name,
    folders: [],
    files: [],
    hasLoadedChildren,
  };
}

export function mergeUniqueDrivePdfs(lists: DrivePdfRef[][]): DrivePdfRef[] {
  const indexById = new Map<string, number>();
  const out: DrivePdfRef[] = [];
  lists.forEach((list) => {
    list.forEach((item) => {
      if (!item.id) return;
      const existingIdx = indexById.get(item.id);
      if (existingIdx !== undefined) {
        const prev = out[existingIdx];
        if ((!prev.viewUrl && item.viewUrl) || (!prev.note && item.note)) {
          out[existingIdx] = {
            ...prev,
            ...(prev.viewUrl ? {} : item.viewUrl ? { viewUrl: item.viewUrl } : {}),
            ...(prev.note ? {} : item.note ? { note: item.note } : {}),
          };
        }
        return;
      }
      indexById.set(item.id, out.length);
      out.push(item);
    });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function flattenDriveTreeFiles(node: DriveFolderNode): DrivePdfRef[] {
  const lists: DrivePdfRef[][] = [node.files];
  node.folders.forEach((sub) => {
    lists.push(flattenDriveTreeFiles(sub));
  });
  return mergeUniqueDrivePdfs(lists);
}

export function flattenDriveTreeFilesWithPaths(
  node: DriveFolderNode,
  prefixPath = ''
): Array<{ pdf: DrivePdfRef; folderPath: string }> {
  const currentPath = prefixPath ? `${prefixPath} / ${node.name}` : node.name;
  const out: Array<{ pdf: DrivePdfRef; folderPath: string }> = node.files.map(
    (pdf) => ({
      pdf,
      folderPath: currentPath,
    })
  );
  node.folders.forEach((sub) => {
    out.push(...flattenDriveTreeFilesWithPaths(sub, currentPath));
  });
  return out;
}

export function findDriveFolderNodeById(
  node: DriveFolderNode,
  folderId: string
): DriveFolderNode | null {
  if (node.id === folderId) return node;
  for (const sub of node.folders) {
    const found = findDriveFolderNodeById(sub, folderId);
    if (found) return found;
  }
  return null;
}

export function mergeDriveSubtreeNode(
  root: DriveFolderNode,
  targetFolderId: string,
  loadedNode: DriveFolderNode
): DriveFolderNode {
  if (root.id === targetFolderId) {
    const loadedName = loadedNode.name?.trim();
    const isGenericFallback =
      !loadedName ||
      loadedName === 'Subcarpeta' ||
      loadedName === 'Carpeta' ||
      loadedName === 'Carpeta Drive' ||
      loadedName === 'Proformas PDF' ||
      loadedName === 'Documentos Operativos';
    return {
      ...loadedNode,
      name:
        isGenericFallback && root.name
          ? root.name
          : loadedName || root.name,
      hasLoadedChildren: true,
    };
  }
  if (root.folders.length === 0) return root;
  let changed = false;
  const nextFolders = root.folders.map((sub) => {
    const merged = mergeDriveSubtreeNode(sub, targetFolderId, loadedNode);
    if (merged !== sub) changed = true;
    return merged;
  });
  return changed ? { ...root, folders: nextFolders } : root;
}

function isFolderLikeRecord(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (obj.isFolder === true || obj.folder === true) return true;
  const kind = String(obj.type ?? obj.kind ?? obj.mimeType ?? '')
    .trim()
    .toLowerCase();
  if (
    kind === 'folder' ||
    kind === 'carpeta' ||
    kind === 'directory' ||
    kind === 'application/vnd.google-apps.folder'
  ) {
    return true;
  }
  if (
    Array.isArray(obj.folders) ||
    Array.isArray(obj.subfolders) ||
    Array.isArray(obj.subcarpetas) ||
    Array.isArray(obj.carpetas) ||
    Array.isArray(obj.children) ||
    Array.isArray(obj.files) ||
    Array.isArray(obj.pdfs)
  ) {
    return true;
  }
  return false;
}

function normalizeDriveFolderNode(
  raw: unknown,
  fallbackId: string,
  fallbackName: string,
  depth = 0
): DriveFolderNode | null {
  if (!raw || depth > 12) return null;

  if (Array.isArray(raw)) {
    const folders: DriveFolderNode[] = [];
    const files: DrivePdfRef[] = [];
    raw.forEach((entry, idx) => {
      if (isFolderLikeRecord(entry)) {
        const sub = normalizeDriveFolderNode(
          entry,
          `${fallbackId}-sub-${idx}`,
          `Subcarpeta ${idx + 1}`,
          depth + 1
        );
        if (sub) folders.push(sub);
      } else {
        const pdf = normalizeDrivePdfRef(entry);
        if (pdf) files.push(pdf);
      }
    });
    return {
      id: fallbackId,
      name: fallbackName,
      folders: folders.sort((a, b) => a.name.localeCompare(b.name, 'es')),
      files: mergeUniqueDrivePdfs([files]),
      hasLoadedChildren: true,
    };
  }

  if (typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const currentFolderObj =
    obj.currentFolder &&
    typeof obj.currentFolder === 'object' &&
    !Array.isArray(obj.currentFolder)
      ? (obj.currentFolder as Record<string, unknown>)
      : null;
  const currentFolderStr =
    typeof obj.currentFolder === 'string' ? obj.currentFolder.trim() : '';
  const rawId = String(
    obj.id ??
      obj.folderId ??
      obj.driveId ??
      currentFolderObj?.id ??
      currentFolderObj?.folderId ??
      currentFolderObj?.driveId ??
      fallbackId
  ).trim();
  const id = rawId || fallbackId;
  const rawName = String(
    obj.name ??
      obj.title ??
      obj.folderName ??
      obj.nombre ??
      currentFolderObj?.name ??
      currentFolderObj?.title ??
      currentFolderObj?.folderName ??
      currentFolderObj?.nombre ??
      currentFolderStr ??
      fallbackName
  ).trim();
  const name = rawName || fallbackName;

  const explicitFolderArrays = [
    obj.folders,
    obj.subfolders,
    obj.subcarpetas,
    obj.carpetas,
  ].filter(Array.isArray) as unknown[][];

  const explicitFileArrays = [
    obj.files,
    obj.pdfs,
    obj.archivos,
    obj.documents,
  ].filter(Array.isArray) as unknown[][];

  const mixedArrays = [obj.children, obj.items, obj.entries].filter(
    Array.isArray
  ) as unknown[][];

  const hasChildrenPayload =
    explicitFolderArrays.length > 0 ||
    explicitFileArrays.length > 0 ||
    mixedArrays.length > 0 ||
    obj.hasLoadedChildren === true;

  const folderMap = new Map<string, DriveFolderNode>();
  const collectedFiles: DrivePdfRef[] = [];

  explicitFolderArrays.forEach((arr) => {
    arr.forEach((entry, idx) => {
      const parsed = normalizeDriveFolderNode(
        entry,
        `${id}-sub-${idx}`,
        `Subcarpeta ${idx + 1}`,
        depth + 1
      );
      if (parsed && !folderMap.has(parsed.id)) {
        folderMap.set(parsed.id, parsed);
      }
    });
  });

  explicitFileArrays.forEach((arr) => {
    arr.forEach((entry) => {
      const pdf = normalizeDrivePdfRef(entry);
      if (pdf) collectedFiles.push(pdf);
    });
  });

  mixedArrays.forEach((arr) => {
    arr.forEach((entry, idx) => {
      if (isFolderLikeRecord(entry)) {
        const parsed = normalizeDriveFolderNode(
          entry,
          `${id}-sub-${idx}`,
          `Subcarpeta ${idx + 1}`,
          depth + 1
        );
        if (parsed && !folderMap.has(parsed.id)) {
          folderMap.set(parsed.id, parsed);
        }
      } else {
        const pdf = normalizeDrivePdfRef(entry);
        if (pdf) collectedFiles.push(pdf);
      }
    });
  });

  return {
    id,
    name,
    folders: Array.from(folderMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, 'es')
    ),
    files: mergeUniqueDrivePdfs([collectedFiles]),
    hasLoadedChildren: hasChildrenPayload,
  };
}

function extractDrivePdfBucketsFromResponse(
  parsed: unknown,
  requestedFolderId?: string,
  requestedTipo?: DriveCatalogTipo
): {
  proformas: DrivePdfRef[];
  operational: DrivePdfRef[];
  proformasTree: DriveFolderNode | null;
  operativosTree: DriveFolderNode | null;
  singleFolderTree: DriveFolderNode | null;
  hasExplicitBuckets: boolean;
} {
  if (!parsed) {
    return {
      proformas: [],
      operational: [],
      proformasTree: null,
      operativosTree: null,
      singleFolderTree: null,
      hasExplicitBuckets: false,
    };
  }

  if (Array.isArray(parsed)) {
    const wrappedTree = normalizeDriveFolderNode(
      parsed,
      requestedFolderId ||
        (requestedTipo === 'operativos'
          ? DRIVE_OPERATIONAL_PDF_FOLDER_ID
          : DRIVE_PROFORMAS_PDF_FOLDER_ID),
      requestedTipo === 'operativos' ? 'Documentos Operativos' : 'Proformas PDF'
    );
    const list = wrappedTree ? flattenDriveTreeFiles(wrappedTree) : [];
    if (
      requestedTipo === 'operativos' ||
      requestedFolderId === DRIVE_OPERATIONAL_PDF_FOLDER_ID
    ) {
      return {
        proformas: [],
        operational: list,
        proformasTree: null,
        operativosTree: wrappedTree,
        singleFolderTree: wrappedTree,
        hasExplicitBuckets: false,
      };
    }
    return {
      proformas: list,
      operational: [],
      proformasTree: wrappedTree,
      operativosTree: null,
      singleFolderTree: wrappedTree,
      hasExplicitBuckets: false,
    };
  }

  if (typeof parsed !== 'object') {
    return {
      proformas: [],
      operational: [],
      proformasTree: null,
      operativosTree: null,
      singleFolderTree: null,
      hasExplicitBuckets: false,
    };
  }

  const root = parsed as Record<string, unknown>;
  const dataObj =
    root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : root;

  const rawProformasTree =
    root.proformasTree ??
    root.proformaTree ??
    root.proformasFolder ??
    dataObj.proformasTree ??
    dataObj.proformaTree ??
    dataObj.proformasFolder ??
    (root.proformas && typeof root.proformas === 'object' && !Array.isArray(root.proformas)
      ? root.proformas
      : undefined) ??
    (dataObj.proformas &&
    typeof dataObj.proformas === 'object' &&
    !Array.isArray(dataObj.proformas)
      ? dataObj.proformas
      : undefined);
  const rawOperativosTree =
    root.operativosTree ??
    root.operationalTree ??
    root.operativosFolderTree ??
    root.operativosFolder ??
    dataObj.operativosTree ??
    dataObj.operationalTree ??
    dataObj.operativosFolder ??
    (root.operativos && typeof root.operativos === 'object' && !Array.isArray(root.operativos)
      ? root.operativos
      : undefined) ??
    (dataObj.operativos &&
    typeof dataObj.operativos === 'object' &&
    !Array.isArray(dataObj.operativos)
      ? dataObj.operativos
      : undefined);

  const proformasTree = rawProformasTree
    ? normalizeDriveFolderNode(
        rawProformasTree,
        DRIVE_PROFORMAS_PDF_FOLDER_ID,
        'Proformas PDF'
      )
    : null;
  const operativosTree = rawOperativosTree
    ? normalizeDriveFolderNode(
        rawOperativosTree,
        DRIVE_OPERATIONAL_PDF_FOLDER_ID,
        'Documentos Operativos'
      )
    : null;

  const rootCurrentFolderObj =
    root.currentFolder &&
    typeof root.currentFolder === 'object' &&
    !Array.isArray(root.currentFolder)
      ? (root.currentFolder as Record<string, unknown>)
      : dataObj.currentFolder &&
          typeof dataObj.currentFolder === 'object' &&
          !Array.isArray(dataObj.currentFolder)
        ? (dataObj.currentFolder as Record<string, unknown>)
        : null;
  const rootCurrentFolderName =
    (typeof root.currentFolder === 'string' && root.currentFolder.trim()) ||
    (typeof dataObj.currentFolder === 'string' &&
      dataObj.currentFolder.trim()) ||
    rootCurrentFolderObj?.name ||
    rootCurrentFolderObj?.title ||
    rootCurrentFolderObj?.folderName ||
    rootCurrentFolderObj?.nombre;

  const rawSingleTree =
    root.tree ?? root.folder ?? dataObj.tree ?? dataObj.folder;
  const singleFolderTree = rawSingleTree
    ? normalizeDriveFolderNode(
        rawSingleTree,
        requestedFolderId ||
          (requestedTipo === 'operativos'
            ? DRIVE_OPERATIONAL_PDF_FOLDER_ID
            : DRIVE_PROFORMAS_PDF_FOLDER_ID),
        (typeof rootCurrentFolderName === 'string' &&
          rootCurrentFolderName.trim()) ||
          (requestedTipo === 'operativos'
            ? 'Documentos Operativos'
            : 'Proformas PDF')
      )
    : rootCurrentFolderObj ||
        Array.isArray(root.folders) ||
        Array.isArray(root.subfolders) ||
        Array.isArray(dataObj.folders) ||
        Array.isArray(dataObj.subfolders) ||
        Array.isArray(root.files) ||
        Array.isArray(dataObj.files)
      ? normalizeDriveFolderNode(
          {
            id:
              rootCurrentFolderObj?.id ??
              root.folderId ??
              dataObj.folderId ??
              requestedFolderId ??
              (requestedTipo === 'operativos'
                ? DRIVE_OPERATIONAL_PDF_FOLDER_ID
                : DRIVE_PROFORMAS_PDF_FOLDER_ID),
            name:
              rootCurrentFolderName ??
              root.folderName ??
              dataObj.folderName ??
              (requestedTipo === 'operativos'
                ? 'Documentos Operativos'
                : 'Proformas PDF'),
            folders:
              rootCurrentFolderObj?.folders ??
              root.subfolders ??
              dataObj.subfolders ??
              (Array.isArray(root.folders) ? root.folders : undefined) ??
              (Array.isArray(dataObj.folders) ? dataObj.folders : undefined),
            files:
              rootCurrentFolderObj?.files ??
              root.files ??
              root.pdfs ??
              dataObj.files ??
              dataObj.pdfs ??
              (requestedTipo === 'operativos'
                ? root.operationalPdfs ?? root.operativosPdfs ?? dataObj.operationalPdfs
                : root.proformasPdfs ?? root.proformaPdfs ?? dataObj.proformasPdfs),
          },
          requestedFolderId ||
            (requestedTipo === 'operativos'
              ? DRIVE_OPERATIONAL_PDF_FOLDER_ID
              : DRIVE_PROFORMAS_PDF_FOLDER_ID),
          (typeof rootCurrentFolderName === 'string' &&
            rootCurrentFolderName.trim()) ||
            (requestedTipo === 'operativos'
              ? 'Documentos Operativos'
              : 'Proformas PDF')
        )
      : null;

  const foldersMap =
    (root.folders && typeof root.folders === 'object' && !Array.isArray(root.folders)
      ? (root.folders as Record<string, unknown>)
      : null) ??
    (dataObj.folders &&
    typeof dataObj.folders === 'object' &&
    !Array.isArray(dataObj.folders)
      ? (dataObj.folders as Record<string, unknown>)
      : null);

  const proformaCandidates = [
    root.proformasPdfs,
    root.proformaPdfs,
    root.proformas,
    root.cotizaciones,
    root.proformasFiles,
    dataObj.proformasPdfs,
    dataObj.proformaPdfs,
    dataObj.proformas,
    dataObj.cotizaciones,
    foldersMap?.[DRIVE_PROFORMAS_PDF_FOLDER_ID],
    foldersMap?.proformas,
    foldersMap?.proformasPdfs,
  ];

  const operationalCandidates = [
    root.operationalPdfs,
    root.operativosPdfs,
    root.operativos,
    root.operational,
    root.documentosOperativos,
    root.comprobantes,
    root.documents,
    root.operationalFiles,
    dataObj.operationalPdfs,
    dataObj.operativosPdfs,
    dataObj.operativos,
    dataObj.operational,
    dataObj.documentosOperativos,
    dataObj.comprobantes,
    foldersMap?.[DRIVE_OPERATIONAL_PDF_FOLDER_ID],
    foldersMap?.operativos,
    foldersMap?.operational,
    foldersMap?.documentosOperativos,
    foldersMap?.comprobantes,
  ];

  const proformas = mergeUniqueDrivePdfs([
    ...(proformasTree ? [flattenDriveTreeFiles(proformasTree)] : []),
    ...proformaCandidates.map((c) => normalizeDrivePdfRefList(c)),
  ]);
  const operational = mergeUniqueDrivePdfs([
    ...(operativosTree ? [flattenDriveTreeFiles(operativosTree)] : []),
    ...operationalCandidates.map((c) => normalizeDrivePdfRefList(c)),
  ]);

  const hasExplicitBuckets =
    Boolean(proformasTree) ||
    Boolean(operativosTree) ||
    proformaCandidates.some((c) => Array.isArray(c)) ||
    operationalCandidates.some((c) => Array.isArray(c));

  if (hasExplicitBuckets) {
    return {
      proformas,
      operational,
      proformasTree:
        proformasTree ??
        (proformas.length > 0
          ? {
              id: DRIVE_PROFORMAS_PDF_FOLDER_ID,
              name: 'Proformas PDF',
              folders: [],
              files: proformas,
              hasLoadedChildren: true,
            }
          : null),
      operativosTree:
        operativosTree ??
        (operational.length > 0
          ? {
              id: DRIVE_OPERATIONAL_PDF_FOLDER_ID,
              name: 'Documentos Operativos',
              folders: [],
              files: operational,
              hasLoadedChildren: true,
            }
          : null),
      singleFolderTree,
      hasExplicitBuckets: true,
    };
  }

  const flatCandidates = [
    root.files,
    root.pdfs,
    root.items,
    root.rows,
    root.results,
    dataObj.files,
    dataObj.pdfs,
    dataObj.items,
    dataObj.rows,
    Array.isArray(root.data) ? root.data : undefined,
  ];

  const flatProformas: DrivePdfRef[] = [];
  const flatOperational: DrivePdfRef[] = [];

  for (const candidate of flatCandidates) {
    if (!Array.isArray(candidate)) continue;
    candidate.forEach((rawItem) => {
      const pdf = normalizeDrivePdfRef(rawItem);
      if (!pdf) return;
      const obj =
        rawItem && typeof rawItem === 'object'
          ? (rawItem as Record<string, unknown>)
          : {};
      const folderTag = String(
        obj.folderId ?? obj.parentId ?? obj.folder ?? obj.origin ?? obj.source ?? obj.tipo ?? ''
      ).trim();

      if (
        folderTag === DRIVE_OPERATIONAL_PDF_FOLDER_ID ||
        folderTag.toLowerCase().includes('operativ') ||
        folderTag.toLowerCase().includes('comprob') ||
        folderTag.toLowerCase().includes('operational')
      ) {
        flatOperational.push(pdf);
      } else if (
        folderTag === DRIVE_PROFORMAS_PDF_FOLDER_ID ||
        folderTag.toLowerCase().includes('proforma')
      ) {
        flatProformas.push(pdf);
      } else if (
        requestedTipo === 'operativos' ||
        requestedFolderId === DRIVE_OPERATIONAL_PDF_FOLDER_ID
      ) {
        flatOperational.push(pdf);
      } else {
        flatProformas.push(pdf);
      }
    });
  }

  return {
    proformas: mergeUniqueDrivePdfs([flatProformas]),
    operational: mergeUniqueDrivePdfs([flatOperational]),
    proformasTree:
      requestedTipo === 'proformas' ||
      requestedFolderId === DRIVE_PROFORMAS_PDF_FOLDER_ID
        ? singleFolderTree ?? {
            id: DRIVE_PROFORMAS_PDF_FOLDER_ID,
            name: 'Proformas PDF',
            folders: [],
            files: mergeUniqueDrivePdfs([flatProformas]),
            hasLoadedChildren: true,
          }
        : null,
    operativosTree:
      requestedTipo === 'operativos' ||
      requestedFolderId === DRIVE_OPERATIONAL_PDF_FOLDER_ID
        ? singleFolderTree ?? {
            id: DRIVE_OPERATIONAL_PDF_FOLDER_ID,
            name: 'Documentos Operativos',
            folders: [],
            files: mergeUniqueDrivePdfs([flatOperational]),
            hasLoadedChildren: true,
          }
        : null,
    singleFolderTree,
    hasExplicitBuckets: false,
  };
}

const DRIVE_FOLDER_CACHE_TTL_MS = 60_000;
const DRIVE_REQUEST_TIMEOUT_MS = 15_000;

interface DriveFolderResponseCacheEntry {
  parsed: unknown;
  cachedAt: number;
}

const driveFolderResponseCache = new Map<string, DriveFolderResponseCacheEntry>();
const inFlightDriveFolderRequests = new Map<
  string,
  Promise<{ parsed: unknown; ok: boolean }>
>();

export function invalidateDriveCatalogCache(): void {
  driveFolderResponseCache.clear();
}

function buildDriveCacheKey(
  baseUrl: URL,
  folderId?: string,
  tipo?: DriveCatalogTipo
): string {
  return `${baseUrl.origin}${baseUrl.pathname}::${tipo ?? 'all'}::${folderId ?? 'root'}`;
}

async function queryListDrivePdfsEndpoint(
  baseUrl: URL,
  secretToken: string,
  folderId?: string,
  tipo?: DriveCatalogTipo,
  options?: { forceRefresh?: boolean; timeoutMs?: number }
): Promise<{
  parsed: unknown;
  ok: boolean;
}> {
  const cacheKey = buildDriveCacheKey(baseUrl, folderId, tipo);
  const now = Date.now();
  if (!options?.forceRefresh) {
    const cached = driveFolderResponseCache.get(cacheKey);
    if (cached && now - cached.cachedAt < DRIVE_FOLDER_CACHE_TTL_MS) {
      return { parsed: cached.parsed, ok: true };
    }
  } else {
    driveFolderResponseCache.delete(cacheKey);
  }

  const existingInFlight = inFlightDriveFolderRequests.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const timeoutMs = options?.timeoutMs ?? DRIVE_REQUEST_TIMEOUT_MS;
  const runRequest = (async () => {
    const getUrl = new URL(baseUrl.toString());
    getUrl.searchParams.set('action', 'listDrivePdfs');
    if (folderId) {
      getUrl.searchParams.set('folderId', folderId);
    }
    if (tipo) {
      getUrl.searchParams.set('tipo', tipo);
    }
    if (secretToken.trim() && !getUrl.searchParams.has('token')) {
      getUrl.searchParams.set('token', secretToken.trim());
    }
    getUrl.searchParams.set('_ts', String(Date.now()));

    const response = await fetchWithTimeout(
      getUrl.toString(),
      {
        method: 'GET',
        mode: 'cors',
        redirect: 'follow',
      },
      timeoutMs,
      'Tiempo de espera agotado al consultar carpetas y PDFs en Google Drive. Intenta nuevamente.'
    );

    if (!response.ok) {
      throw new Error(
        `El Apps Script respondió con estado HTTP ${response.status} al listar los PDFs de Drive.`
      );
    }

    const text = await response.text();
    const trimmedLower = text.trim().toLowerCase();
    if (
      trimmedLower.startsWith('<!doctype html') ||
      trimmedLower.startsWith('<html')
    ) {
      throw new Error(
        'El Apps Script devolvió una página HTML en lugar de JSON al consultar listDrivePdfs.'
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(
        'La respuesta de listDrivePdfs en Google Apps Script no es un JSON válido.'
      );
    }

    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      (parsed as Record<string, unknown>).ok === false
    ) {
      const errMsg = String(
        (parsed as Record<string, unknown>).error ??
          'Error en Apps Script al listar PDFs de Drive.'
      );
      throw new Error(errMsg);
    }

    driveFolderResponseCache.set(cacheKey, {
      parsed,
      cachedAt: Date.now(),
    });
    return { parsed, ok: true };
  })();

  inFlightDriveFolderRequests.set(cacheKey, runRequest);
  try {
    return await runRequest;
  } finally {
    if (inFlightDriveFolderRequests.get(cacheKey) === runRequest) {
      inFlightDriveFolderRequests.delete(cacheKey);
    }
  }
}

export async function fetchDrivePdfsFromAppsScript(
  config: CloudSyncConfig,
  options?: { forceRefresh?: boolean }
): Promise<DrivePdfCatalogResult> {
  const validated = validateHttpUrl(config.webhookUrl);
  if (typeof validated === 'string') {
    throw new Error(
      'Configura primero la URL de Google Apps Script (/exec) en la pestaña Integración.'
    );
  }

  if (options?.forceRefresh) {
    invalidateDriveCatalogCache();
  }

  const [proformaRes, operationalRes] = await Promise.allSettled([
    queryListDrivePdfsEndpoint(
      validated,
      config.secretToken,
      DRIVE_PROFORMAS_PDF_FOLDER_ID,
      'proformas',
      { forceRefresh: options?.forceRefresh }
    ),
    queryListDrivePdfsEndpoint(
      validated,
      config.secretToken,
      DRIVE_OPERATIONAL_PDF_FOLDER_ID,
      'operativos',
      { forceRefresh: options?.forceRefresh }
    ),
  ]);

  const proformaLists: DrivePdfRef[][] = [];
  const operationalLists: DrivePdfRef[][] = [];
  let proformasTree: DriveFolderNode | null = null;
  let operativosTree: DriveFolderNode | null = null;

  if (proformaRes.status === 'fulfilled') {
    const b = extractDrivePdfBucketsFromResponse(
      proformaRes.value.parsed,
      DRIVE_PROFORMAS_PDF_FOLDER_ID,
      'proformas'
    );
    proformaLists.push(b.proformas);
    if (b.proformasTree) proformasTree = b.proformasTree;
    else if (b.singleFolderTree) proformasTree = b.singleFolderTree;
    if (b.operational.length > 0) operationalLists.push(b.operational);
    if (b.operativosTree && !operativosTree) operativosTree = b.operativosTree;
  }

  if (operationalRes.status === 'fulfilled') {
    const b = extractDrivePdfBucketsFromResponse(
      operationalRes.value.parsed,
      DRIVE_OPERATIONAL_PDF_FOLDER_ID,
      'operativos'
    );
    operationalLists.push(b.operational);
    if (b.operativosTree) operativosTree = b.operativosTree;
    else if (b.singleFolderTree) operativosTree = b.singleFolderTree;
    if (b.proformas.length > 0) proformaLists.push(b.proformas);
    if (b.proformasTree && !proformasTree) proformasTree = b.proformasTree;
  }

  if (proformaRes.status === 'rejected' && operationalRes.status === 'rejected') {
    throw proformaRes.reason instanceof Error
      ? proformaRes.reason
      : new Error('No se pudieron listar los PDFs de Google Drive desde Apps Script.');
  }

  const finalProformas = mergeUniqueDrivePdfs(proformaLists);
  const finalOperational = mergeUniqueDrivePdfs(operationalLists);

  const resolvedProformasTree = proformasTree ?? {
    id: DRIVE_PROFORMAS_PDF_FOLDER_ID,
    name: 'Carpeta Drive',
    folders: [],
    files: finalProformas,
    hasLoadedChildren: proformaRes.status === 'fulfilled',
  };
  const resolvedOperativosTree = operativosTree ?? {
    id: DRIVE_OPERATIONAL_PDF_FOLDER_ID,
    name: 'Carpeta Drive',
    folders: [],
    files: finalOperational,
    hasLoadedChildren: operationalRes.status === 'fulfilled',
  };

  return {
    proformasPdfs: mergeUniqueDrivePdfs([
      finalProformas,
      flattenDriveTreeFiles(resolvedProformasTree),
    ]),
    operationalPdfs: mergeUniqueDrivePdfs([
      finalOperational,
      flattenDriveTreeFiles(resolvedOperativosTree),
    ]),
    proformasTree: resolvedProformasTree,
    operativosTree: resolvedOperativosTree,
  };
}

export async function fetchDriveSubfolderFromAppsScript(
  config: CloudSyncConfig,
  folderId: string,
  tipo: DriveCatalogTipo,
  fallbackName = 'Subcarpeta',
  options?: { forceRefresh?: boolean }
): Promise<DriveFolderNode> {
  const validated = validateHttpUrl(config.webhookUrl);
  if (typeof validated === 'string') {
    throw new Error(
      'Configura primero la URL de Google Apps Script (/exec) en la pestaña Integración.'
    );
  }
  const cleanFolderId = folderId.trim();
  const res = await queryListDrivePdfsEndpoint(
    validated,
    config.secretToken,
    cleanFolderId,
    tipo,
    { forceRefresh: options?.forceRefresh }
  );
  const extracted = extractDrivePdfBucketsFromResponse(
    res.parsed,
    cleanFolderId,
    tipo
  );

  const fromTree =
    extracted.singleFolderTree ??
    (tipo === 'proformas'
      ? extracted.proformasTree
        ? findDriveFolderNodeById(extracted.proformasTree, cleanFolderId) ??
          extracted.proformasTree
        : null
      : extracted.operativosTree
        ? findDriveFolderNodeById(extracted.operativosTree, cleanFolderId) ??
          extracted.operativosTree
        : null);

  if (fromTree) {
    return {
      ...fromTree,
      id: cleanFolderId,
      name: fromTree.name || fallbackName,
      hasLoadedChildren: true,
    };
  }

  return {
    id: cleanFolderId,
    name: fallbackName,
    folders: [],
    files: tipo === 'proformas' ? extracted.proformas : extracted.operational,
    hasLoadedChildren: true,
  };
}

function blobToRawBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx < 0) {
        reject(new Error('No se pudo codificar el PDF en Base64.'));
        return;
      }
      resolve(dataUrl.slice(commaIdx + 1));
    };
    reader.onerror = () => {
      reject(new Error('Error leyendo el archivo PDF generado.'));
    };
    reader.readAsDataURL(blob);
  });
}

function normalizeUploadedPdfName(rawName: string): string {
  const trimmed = rawName.trim().replace(/[\\/:*?"<>|]+/g, '-');
  if (!trimmed) return `Proforma_${Date.now()}.pdf`;
  return trimmed.toLowerCase().endsWith('.pdf') ? trimmed : `${trimmed}.pdf`;
}

export async function uploadPdfToDriveViaAppsScript(
  config: CloudSyncConfig,
  options: {
    pdfBlob: Blob;
    fileName: string;
    folderId?: string;
    tipo?: DriveCatalogTipo;
    consecutivo?: number;
    proformaId?: string;
    note?: string;
  }
): Promise<{
  ok: boolean;
  file?: DrivePdfRef;
  message: string;
  opaque?: boolean;
}> {
  const validated = validateHttpUrl(config.webhookUrl);
  if (typeof validated === 'string') {
    return {
      ok: false,
      message: validated,
    };
  }
  const url = validated.toString();
  const targetFolderId =
    (options.folderId ?? '').trim() || DRIVE_PROFORMAS_PDF_FOLDER_ID;
  const targetTipo: DriveCatalogTipo = options.tipo ?? 'proformas';
  const cleanFileName = normalizeUploadedPdfName(options.fileName);
  const cleanNote = (options.note ?? '').trim().slice(0, 160);
  const rawBase64 = await blobToRawBase64(options.pdfBlob);

  const payload = {
    action: 'uploadPdfToDrive',
    ...(config.secretToken.trim() ? { token: config.secretToken.trim() } : {}),
    ...getActiveActorPayloadFields(),
    folderId: targetFolderId,
    tipo: targetTipo,
    fileName: cleanFileName,
    name: cleanFileName,
    mimeType: 'application/pdf',
    base64: rawBase64,
    ...(rawBase64.length < 3_500_000 ? { pdfBase64: rawBase64 } : {}),
    ...(options.consecutivo !== undefined
      ? { consecutivo: options.consecutivo }
      : {}),
    ...(options.proformaId ? { proformaId: options.proformaId } : {}),
  };
  const serialized = JSON.stringify(payload);

  const lookupUploadedAfterOpaque = async (): Promise<DrivePdfRef | undefined> => {
    try {
      const folderNode = await fetchDriveSubfolderFromAppsScript(
        config,
        targetFolderId,
        targetTipo
      );
      const targetLower = cleanFileName.toLowerCase();
      const matched =
        folderNode.files.find((f) => f.name.trim().toLowerCase() === targetLower) ??
        folderNode.files.find((f) =>
          f.name.trim().toLowerCase().includes(targetLower.replace(/\.pdf$/, ''))
        );
      if (matched) {
        return cleanNote ? { ...matched, note: cleanNote } : matched;
      }
    } catch {
      // ignore lookup fallback failure
    }
    return undefined;
  };

  return enqueuePostSync(async () => {
    try {
      const response = await fetchWithTimeout(
        url,
        {
          method: 'POST',
          mode: 'cors',
          redirect: 'follow',
          headers: {
            'Content-Type': 'text/plain;charset=utf-8',
          },
          body: serialized,
        },
        35000,
        'Tiempo de espera agotado al subir el PDF a Google Drive.'
      );

      if (response.type === 'opaque') {
        const matched = await lookupUploadedAfterOpaque();
        return {
          ok: true,
          opaque: true,
          ...(matched ? { file: matched } : {}),
          message: matched
            ? `PDF "${matched.name}" guardado en Google Drive y vinculado a la proforma.`
            : `PDF "${cleanFileName}" enviado a Google Drive (carpeta destino).`,
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          message: `Google Apps Script respondió con HTTP ${response.status} al subir el PDF a Drive.`,
        };
      }

      const text = await response.text();
      let parsed: Record<string, unknown> | null = null;
      try {
        const json = JSON.parse(text);
        if (json && typeof json === 'object' && !Array.isArray(json)) {
          parsed = json as Record<string, unknown>;
        }
      } catch {
        parsed = null;
      }

      if (parsed && parsed.ok === false) {
        return {
          ok: false,
          message: formatAuthPermissionError(
            parsed.error ?? parsed.message,
            'Google Apps Script rechazó la subida del PDF.'
          ),
        };
      }

      const rawCandidate =
        parsed?.file ?? parsed?.pdf ?? parsed?.data ?? parsed ?? null;
      let uploadedRef: DrivePdfRef | null | undefined =
        normalizeDrivePdfRef(rawCandidate);
      if (uploadedRef && cleanNote) {
        uploadedRef = { ...uploadedRef, note: cleanNote };
      }
      if (!uploadedRef) {
        uploadedRef = await lookupUploadedAfterOpaque();
      }

      return {
        ok: true,
        ...(uploadedRef ? { file: uploadedRef } : {}),
        message: uploadedRef
          ? `PDF "${uploadedRef.name}" guardado en Google Drive y vinculado a la proforma.`
          : `PDF "${cleanFileName}" guardado en Google Drive.`,
      };
    } catch (corsErr) {
      if (isRequestTimeoutError(corsErr)) {
        return { ok: false, message: corsErr.message };
      }
      try {
        await fetchWithTimeout(
          url,
          {
            method: 'POST',
            mode: 'no-cors',
            redirect: 'follow',
            headers: {
              'Content-Type': 'text/plain;charset=utf-8',
            },
            body: serialized,
          },
          25000,
          'Tiempo de espera agotado al subir el PDF a Google Drive.'
        );
        const matched = await lookupUploadedAfterOpaque();
        return {
          ok: true,
          opaque: true,
          ...(matched ? { file: matched } : {}),
          message: matched
            ? `PDF "${matched.name}" guardado en Google Drive y vinculado a la proforma.`
            : `PDF "${cleanFileName}" enviado a Google Drive.`,
        };
      } catch (fallbackErr) {
        return {
          ok: false,
          message:
            fallbackErr instanceof Error
              ? `No se pudo subir el PDF a Google Drive (${fallbackErr.message}).`
              : 'Error de conexión al subir el PDF a Google Drive.',
        };
      }
    }
  });
}

