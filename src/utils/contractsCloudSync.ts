import {
  normalizeLoadedContractData,
} from '../data/contractDefaults';
import { CONTRATOS_WEBAPP_URL } from '../data/defaults';
import {
  CompanyInfo,
  ContractData,
  SavedContractRecord,
} from '../types/proforma';
import {
  formatAuthPermissionError,
  getActiveActorPayloadFields,
  hasServerBitacoraLogFlag,
} from './securityApi';

export { CONTRATOS_WEBAPP_URL };

export const CONTRACTS_APPS_SCRIPT_TEMPLATE = `/**
 * Google Apps Script (Code.gs) independiente para la hoja "CONTRATOS".
 * Columnas:
 * Consecutivo_Contrato | Cliente | Proyecto | Total_USD | Estado | Contrato_JSON | Actualizado
 */
function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getContratosSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("CONTRATOS");
  if (!sheet) {
    sheet = ss.insertSheet("CONTRATOS");
    sheet.appendRow(["Consecutivo_Contrato", "Cliente", "Proyecto", "Total_USD", "Estado", "Contrato_JSON", "Actualizado"]);
  }
  return sheet;
}

function handleSaveContrato_(body) {
  var sheet = getContratosSheet_();
  var c = body.contrato || {};
  var consecutivo = String(body.consecutivo || c.Consecutivo_Contrato || c.consecutivo || c.codigoContrato || "").trim();
  if (!consecutivo) return jsonOut({ ok: false, error: "Falta consecutivo" });

  var jsonText = typeof c.Contrato_JSON === "string" && c.Contrato_JSON
    ? c.Contrato_JSON
    : JSON.stringify(c);
  var nowIso = new Date().toISOString();
  var rowData = [
    consecutivo,
    String(c.Cliente || c.clienteNombre || c.cliente || ""),
    String(c.Proyecto || c.proyectoNombre || c.proyecto || ""),
    Number(c.Total_USD || c.montoTotalUsd || c.total || 0),
    String(c.Estado || "Activo"),
    jsonText,
    nowIso
  ];

  var lastRow = sheet.getLastRow();
  var foundRow = -1;
  if (lastRow > 1) {
    var codes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < codes.length; i++) {
      if (String(codes[i][0] || "").trim().toLowerCase() === consecutivo.toLowerCase()) {
        foundRow = i + 2;
        break;
      }
    }
  }
  if (foundRow > 0) {
    sheet.getRange(foundRow, 1, 1, rowData.length).setValues([rowData]);
    return jsonOut({ ok: true, mode: "updated", consecutivo: consecutivo });
  } else {
    sheet.appendRow(rowData);
    return jsonOut({ ok: true, mode: "created", consecutivo: consecutivo });
  }
}

function handleDeleteContrato_(body) {
  var sheet = getContratosSheet_();
  var target = String(body.consecutivo || "").trim().toLowerCase();
  if (!target) return jsonOut({ ok: false, error: "Falta consecutivo" });
  var lastRow = sheet.getLastRow();
  var deleted = false;
  if (lastRow > 1) {
    var codes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var r = codes.length - 1; r >= 0; r--) {
      if (String(codes[r][0] || "").trim().toLowerCase() === target) {
        sheet.deleteRow(r + 2);
        deleted = true;
      }
    }
  }
  return jsonOut({ ok: true, deleted: deleted, consecutivo: target });
}

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    if (params.payload) {
      var payloadBody = JSON.parse(params.payload);
      var action = String(payloadBody.action || "");
      if (action === "saveContrato") return handleSaveContrato_(payloadBody);
      if (action === "deleteContrato") return handleDeleteContrato_(payloadBody);
      return jsonOut({ ok: false, error: "Acción no reconocida" });
    }

    var sheet = getContratosSheet_();
    var lastRow = sheet.getLastRow();
    if (lastRow <= 1) return jsonOut({ ok: true, items: [] });

    var values = sheet.getRange(2, 1, lastRow - 1, Math.max(7, sheet.getLastColumn())).getValues();
    var items = [];
    for (var i = 0; i < values.length; i++) {
      var row = values[i];
      var consecutivo = String(row[0] || "").trim();
      if (!consecutivo) continue;
      items.push({
        Consecutivo_Contrato: consecutivo,
        Cliente: String(row[1] || ""),
        Proyecto: String(row[2] || ""),
        Total_USD: Number(row[3] || 0),
        Estado: String(row[4] || "Activo"),
        Contrato_JSON: String(row[5] || ""),
        Actualizado: String(row[6] || "")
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
    if (action === "saveContrato") return handleSaveContrato_(body);
    if (action === "deleteContrato") return handleDeleteContrato_(body);
    return jsonOut({ ok: false, error: "Acción no reconocida" });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}`;

function formatFetchCatchError(err: unknown): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message?: unknown }).message ?? '').trim();
    if (msg) return msg;
  }
  return 'Failed to fetch';
}

function tryParseJsonObj(value: unknown): Record<string, unknown> | null {
  if (!value) return null;
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function sanitizeContractForPayload(contract: ContractData): ContractData {
  const copy = JSON.parse(JSON.stringify(contract)) as Record<string, unknown>;
  delete copy.datosJson;
  delete copy.Datos_JSON;
  delete copy.Contrato_JSON;
  delete copy.contrato_json;
  delete copy.Consecutivo_Contrato;
  delete copy.Total_USD;
  delete copy.Estado;
  return copy as unknown as ContractData;
}

function mapRawItemToSavedContractRecord(
  rawItem: unknown,
  idx: number,
  companyDefaults?: CompanyInfo
): SavedContractRecord | null {
  const rowObj = tryParseJsonObj(rawItem);
  if (!rowObj) return null;

  const nestedContrato =
    tryParseJsonObj(rowObj.Contrato_JSON) ??
    tryParseJsonObj(rowObj.contrato_json) ??
    tryParseJsonObj(rowObj.contrato) ??
    tryParseJsonObj(rowObj.datosJson) ??
    tryParseJsonObj(rowObj.Datos_JSON) ??
    tryParseJsonObj(rowObj.data) ??
    tryParseJsonObj(rowObj.json) ??
    {};

  const rowConsecutivo = String(
    rowObj.Consecutivo_Contrato ??
      rowObj.consecutivo_contrato ??
      rowObj.consecutivo ??
      rowObj.Consecutivo ??
      rowObj.codigoContrato ??
      rowObj.codigo ??
      nestedContrato.codigoContrato ??
      nestedContrato.consecutivo ??
      ''
  ).trim();

  const rowFecha = String(
    rowObj.fecha ??
      rowObj.Fecha ??
      rowObj.fechaEmision ??
      nestedContrato.fechaEmision ??
      ''
  ).trim();

  const rowCliente = String(
    rowObj.Cliente ??
      rowObj.cliente ??
      rowObj.clienteNombre ??
      nestedContrato.clienteNombre ??
      ''
  ).trim();

  const rowProyecto = String(
    rowObj.Proyecto ??
      rowObj.proyecto ??
      rowObj.proyectoNombre ??
      nestedContrato.proyectoNombre ??
      ''
  ).trim();

  const rawTotal =
    rowObj.Total_USD ??
    rowObj.total_usd ??
    rowObj.total ??
    rowObj.Total ??
    rowObj.montoTotalUsd ??
    nestedContrato.montoTotalUsd;
  const parsedTotal = Number(rawTotal);

  const rowEstado = String(
    rowObj.Estado ?? rowObj.estado ?? nestedContrato.estado ?? ''
  ).trim();

  const mergedPartial: Partial<ContractData> = {
    ...(rowObj as Partial<ContractData>),
    ...(nestedContrato as Partial<ContractData>),
  };

  if (rowConsecutivo) {
    mergedPartial.codigoContrato = rowConsecutivo;
  }
  if (rowFecha) {
    mergedPartial.fechaEmision = rowFecha;
  }
  if (rowCliente) {
    mergedPartial.clienteNombre = rowCliente;
  }
  if (rowProyecto) {
    mergedPartial.proyectoNombre = rowProyecto;
  }
  if (Number.isFinite(parsedTotal)) {
    mergedPartial.montoTotalUsd = parsedTotal;
  }

  const recordAny = mergedPartial as Record<string, unknown>;
  delete recordAny.Contrato_JSON;
  delete recordAny.contrato_json;
  delete recordAny.Consecutivo_Contrato;
  delete recordAny.Total_USD;
  delete recordAny.Estado;
  delete recordAny.estado;
  delete recordAny.Cliente;
  delete recordAny.Proyecto;
  delete recordAny.datosJson;
  delete recordAny.Datos_JSON;
  delete recordAny.contrato;
  delete recordAny.consecutivo;
  delete recordAny.fecha;
  delete recordAny.cliente;
  delete recordAny.proyecto;
  delete recordAny.total;

  const normalizedData = normalizeLoadedContractData(
    mergedPartial,
    companyDefaults
  );
  if (!normalizedData.id) {
    normalizedData.id = `cto-${normalizedData.codigoContrato || idx + 1}`;
  }

  const savedAt = String(
    rowObj.updatedAt ??
      rowObj.Actualizado ??
      rowObj.savedAt ??
      normalizedData.updatedAt ??
      new Date().toISOString()
  ).trim();

  return {
    id: normalizedData.id,
    codigoContrato: normalizedData.codigoContrato,
    clienteNombre: normalizedData.clienteNombre.trim() || 'Sin cliente',
    proyectoNombre: normalizedData.proyectoNombre.trim() || '',
    montoTotalUsd: Number(normalizedData.montoTotalUsd) || 0,
    estado: rowEstado || undefined,
    savedAt,
    data: normalizedData,
  };
}

export async function fetchContratosFromGoogleSheet(
  companyDefaults?: CompanyInfo
): Promise<SavedContractRecord[]> {
  let response: Response;
  try {
    response = await fetch(CONTRATOS_WEBAPP_URL, {
      method: 'GET',
      redirect: 'follow',
    });
  } catch (err) {
    throw new Error(
      `No se pudo conectar con el Web App de Contratos (${formatFetchCatchError(err)}). Revisa si el navegador/preview bloquea peticiones externas o prueba en otra pestaña.`
    );
  }

  if (!response.ok) {
    throw new Error(
      `El Web App de Contratos respondió con HTTP ${response.status}. Verifica que esté publicado con acceso "Cualquier usuario".`
    );
  }

  let resJson: unknown;
  try {
    resJson = await response.json();
  } catch {
    throw new Error(
      'La respuesta del Web App de Contratos no tiene formato JSON válido. Verifica que doGet devuelva JSON y esté publicado como "Cualquier usuario".'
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
        : 'El Web App de Contratos devolvió un error al listar CONTRATOS.'
    );
  }

  const rawList: unknown[] = Array.isArray(resJson)
    ? resJson
    : Array.isArray(parsedObj?.items)
      ? (parsedObj.items as unknown[])
      : Array.isArray(parsedObj?.contratos)
        ? (parsedObj.contratos as unknown[])
        : Array.isArray(parsedObj?.rows)
          ? (parsedObj.rows as unknown[])
          : Array.isArray(parsedObj?.data)
            ? (parsedObj.data as unknown[])
            : [];

  const deduped = new Map<string, SavedContractRecord>();
  rawList.forEach((item, idx) => {
    const rec = mapRawItemToSavedContractRecord(item, idx, companyDefaults);
    if (!rec) return;
    const key = rec.codigoContrato.trim().toLowerCase() || rec.id;
    const prev = deduped.get(key);
    if (!prev || String(rec.savedAt) >= String(prev.savedAt)) {
      deduped.set(key, rec);
    }
  });

  return Array.from(deduped.values()).sort((a, b) =>
    String(b.savedAt).localeCompare(String(a.savedAt))
  );
}

async function parseContractMutationResponse(
  response: Response,
  actionLabel: string
): Promise<
  | { ok: true; resJson: Record<string, unknown> }
  | { ok: false; message: string }
> {
  if (!response.ok) {
    return {
      ok: false,
      message: `Error HTTP ${response.status} al ${actionLabel} en CONTRATOS.`,
    };
  }

  let resJson: Record<string, unknown>;
  try {
    resJson = (await response.json()) as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      message: `El Web App de Contratos no devolvió una respuesta JSON válida al ${actionLabel}.`,
    };
  }

  if (!resJson || resJson.ok !== true) {
    const serverErr = formatAuthPermissionError(
      resJson?.error ?? resJson?.message,
      `El Web App de Contratos rechazó la operación (${actionLabel}) en CONTRATOS.`
    );
    return {
      ok: false,
      message: serverErr,
    };
  }

  return { ok: true, resJson };
}

export async function saveContratoToGoogleSheet(
  contract: ContractData
): Promise<{
  ok: boolean;
  message: string;
  record?: SavedContractRecord;
  bitacoraLogged?: boolean;
}> {
  const consecutivo = (contract.codigoContrato || 'CTO-001').trim() || 'CTO-001';
  const nowIso = new Date().toISOString();
  const cleanContract = sanitizeContractForPayload({
    ...contract,
    codigoContrato: consecutivo,
    updatedAt: nowIso,
  });
  const contratoJson = JSON.stringify(cleanContract);

  const contrato = {
    ...cleanContract,
    consecutivo,
    Consecutivo_Contrato: consecutivo,
    codigoContrato: consecutivo,
    fecha: cleanContract.fechaEmision,
    cliente: cleanContract.clienteNombre.trim(),
    Cliente: cleanContract.clienteNombre.trim(),
    proyecto: cleanContract.proyectoNombre.trim(),
    Proyecto: cleanContract.proyectoNombre.trim(),
    total: Number(cleanContract.montoTotalUsd) || 0,
    Total_USD: Number(cleanContract.montoTotalUsd) || 0,
    Estado: 'Activo',
    Contrato_JSON: contratoJson,
  };

  const savedRecord: SavedContractRecord = {
    id: cleanContract.id,
    codigoContrato: consecutivo,
    clienteNombre: cleanContract.clienteNombre.trim() || 'Sin cliente',
    proyectoNombre: cleanContract.proyectoNombre.trim() || '',
    montoTotalUsd: Number(cleanContract.montoTotalUsd) || 0,
    estado: 'Activo',
    savedAt: nowIso,
    data: cleanContract,
  };

  let response: Response;
  try {
    response = await fetch(CONTRATOS_WEBAPP_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'saveContrato',
        consecutivo: contrato.consecutivo,
        contrato,
        ...getActiveActorPayloadFields(),
      }),
    });
  } catch (err) {
    return {
      ok: false,
      message: `No se pudo guardar el contrato en CONTRATOS (${formatFetchCatchError(err)}). Revisa si el navegador/preview bloquea peticiones externas o prueba en otra pestaña.`,
    };
  }

  const parsed = await parseContractMutationResponse(
    response,
    'guardar el contrato'
  );
  if (!parsed.ok) {
    return parsed;
  }

  const { resJson } = parsed;
  const modeRaw = String(
    resJson.mode ?? resJson.action ?? resJson.status ?? ''
  )
    .trim()
    .toLowerCase();
  const isUpdated = resJson.updated === true || modeRaw === 'updated';
  const isCreated = resJson.created === true || modeRaw === 'created';

  const successMsg = isUpdated
    ? `Contrato ${consecutivo} actualizado en la hoja CONTRATOS.`
    : isCreated
      ? `Contrato ${consecutivo} creado en la hoja CONTRATOS.`
      : typeof resJson.message === 'string' && resJson.message.trim()
        ? resJson.message.trim()
        : `Contrato ${consecutivo} guardado correctamente en la hoja CONTRATOS.`;

  return {
    ok: true,
    record: savedRecord,
    bitacoraLogged: hasServerBitacoraLogFlag(resJson),
    message: successMsg,
  };
}

export async function deleteContratoFromGoogleSheet(
  consecutivo: string
): Promise<{ ok: boolean; message: string; bitacoraLogged?: boolean }> {
  const cleanCode = consecutivo.trim();
  if (!cleanCode) {
    return {
      ok: false,
      message: 'Falta el consecutivo del contrato a eliminar.',
    };
  }

  let response: Response;
  try {
    response = await fetch(CONTRATOS_WEBAPP_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'deleteContrato',
        consecutivo: cleanCode,
        ...getActiveActorPayloadFields(),
      }),
    });
  } catch (err) {
    return {
      ok: false,
      message: `No se pudo eliminar ${cleanCode} en CONTRATOS (${formatFetchCatchError(err)}). Revisa si el navegador/preview bloquea peticiones externas o prueba en otra pestaña.`,
    };
  }

  const parsed = await parseContractMutationResponse(
    response,
    `eliminar ${cleanCode}`
  );
  if (!parsed.ok) {
    return parsed;
  }

  return {
    ok: true,
    bitacoraLogged: hasServerBitacoraLogFlag(parsed.resJson),
    message: `Contrato ${cleanCode} eliminado de la hoja CONTRATOS.`,
  };
}
