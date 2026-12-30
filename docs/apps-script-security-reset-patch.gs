/**
 * Referencia para el Google Apps Script (/exec) de Seguridad / Usuarios.
 * Pega o integra estas funciones en tu proyecto externo de Apps Script de Seguridad
 * para garantizar:
 * 1) Búsqueda de usuarios por encabezado de columna (nunca índices fijos) y correo normalizado (.trim().toLowerCase()).
 * 2) Almacenamiento de token y expiración en UTC / epoch ms (sin desfase por zona horaria).
 * 3) Error explícito si falta alguna columna obligatoria o falla la escritura (nunca simular éxito).
 */

var RECOVERY_TOKEN_TTL_MS = 60 * 60 * 1000; // 60 minutos

function normalizeHeader_(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function normalizeEmail_(value) {
  return String(value || '').trim().toLowerCase();
}

function findColumnIndexByAliases_(headers, aliases) {
  var normalizedHeaders = headers.map(normalizeHeader_);
  for (var i = 0; i < aliases.length; i++) {
    var target = normalizeHeader_(aliases[i]);
    var idx = normalizedHeaders.indexOf(target);
    if (idx !== -1) return idx;
  }
  return -1;
}

function getUsersSheetContext_(ss) {
  var sheet = ss.getSheetByName('USUARIOS') || ss.getSheetByName('Usuarios');
  if (!sheet) {
    return { ok: false, error: 'Falta la pestaña USUARIOS en el archivo de Seguridad.' };
  }
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) {
    return { ok: false, error: 'La pestaña USUARIOS no tiene encabezados.' };
  }
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var emailCol = findColumnIndexByAliases_(headers, [
    'correo',
    'email',
    'correo electronico',
    'correoelectronico',
    'mail',
    'usuario email',
  ]);
  if (emailCol === -1) {
    return {
      ok: false,
      error: 'Falta la columna de correo (ej. "Correo" o "Email") en USUARIOS.',
    };
  }
  var tokenCol = findColumnIndexByAliases_(headers, [
    'recoveryToken',
    'token_reset',
    'tokenReset',
    'resetToken',
    'token_recuperacion',
    'tokenRecuperacion',
    'token',
  ]);
  var expiresCol = findColumnIndexByAliases_(headers, [
    'recoveryExpiresAtMs',
    'expiresAtMs',
    'expires_at_ms',
    'tokenExpiraMs',
    'expiraMs',
    'tokenExpira',
    'expiresAt',
    'expira',
    'expiration',
  ]);
  var passwordCol = findColumnIndexByAliases_(headers, [
    'passwordHash',
    'password_hash',
    'password',
    'clave',
    'contrasena',
    'contraseña',
    'hash',
  ]);
  return {
    ok: true,
    sheet: sheet,
    headers: headers,
    emailCol: emailCol,
    tokenCol: tokenCol,
    expiresCol: expiresCol,
    passwordCol: passwordCol,
  };
}

function findUserRowByNormalizedEmail_(sheet, emailCol, targetEmail) {
  var cleanTarget = normalizeEmail_(targetEmail);
  var lastRow = sheet.getLastRow();
  if (!cleanTarget || lastRow < 2) return -1;
  var values = sheet.getRange(2, emailCol + 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    if (normalizeEmail_(values[i][0]) === cleanTarget) {
      return i + 2; // fila 1-based en la hoja
    }
  }
  return -1;
}

function handleCreateRecoveryToken_(ss, body) {
  var ctx = getUsersSheetContext_(ss);
  if (!ctx.ok) return ctx;
  if (ctx.tokenCol === -1) {
    return {
      ok: false,
      error: 'Falta la columna para guardar el token de recuperación en USUARIOS (ej. "RecoveryToken").',
    };
  }
  if (ctx.expiresCol === -1) {
    return {
      ok: false,
      error: 'Falta la columna para guardar la expiración UTC en USUARIOS (ej. "RecoveryExpiresAtMs").',
    };
  }

  var targetEmail = normalizeEmail_(body.email || body.correo || body.targetEmail);
  if (!targetEmail) {
    return { ok: false, error: 'Correo inválido o vacío.' };
  }

  var rowNumber = findUserRowByNormalizedEmail_(ctx.sheet, ctx.emailCol, targetEmail);
  if (rowNumber === -1) {
    return { ok: false, error: 'No existe un usuario con ese correo: ' + targetEmail };
  }

  var token = Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase();
  var nowMs = Date.now();
  var ttlMs = Number(body.ttlMs) > 0 ? Math.min(Number(body.ttlMs), 24 * 60 * 60 * 1000) : RECOVERY_TOKEN_TTL_MS;
  var expiresAtMs = nowMs + ttlMs;
  var expiresAtUtc = new Date(expiresAtMs).toISOString();

  try {
    ctx.sheet.getRange(rowNumber, ctx.tokenCol + 1).setValue(token);
    ctx.sheet.getRange(rowNumber, ctx.expiresCol + 1).setValue(expiresAtMs);
    SpreadsheetApp.flush();

    var persistedToken = String(ctx.sheet.getRange(rowNumber, ctx.tokenCol + 1).getValue() || '').trim();
    var persistedExpiry = Number(ctx.sheet.getRange(rowNumber, ctx.expiresCol + 1).getValue());
    if (persistedToken !== token || !isFinite(persistedExpiry) || persistedExpiry !== expiresAtMs) {
      return {
        ok: false,
        error: 'No se pudo verificar la escritura del token y su expiración UTC en USUARIOS.',
      };
    }

    return {
      ok: true,
      email: targetEmail,
      token: token,
      expiresAtMs: expiresAtMs,
      expiresAt: expiresAtUtc,
      message: 'Token temporal generado y guardado correctamente (expira UTC: ' + expiresAtUtc + ').',
    };
  } catch (err) {
    return { ok: false, error: 'Error al escribir el token en USUARIOS: ' + String(err) };
  }
}

function handleConfirmPasswordReset_(ss, body, hashPasswordFn) {
  var ctx = getUsersSheetContext_(ss);
  if (!ctx.ok) return ctx;
  if (ctx.tokenCol === -1 || ctx.expiresCol === -1 || ctx.passwordCol === -1) {
    return {
      ok: false,
      error: 'Faltan columnas requeridas en USUARIOS (RecoveryToken, RecoveryExpiresAtMs o Password).',
    };
  }

  var targetEmail = normalizeEmail_(body.email || body.correo || body.targetEmail);
  var inputToken = String(body.token || '').trim();
  var newPassword = String(body.newPassword || body.password || '');
  if (!targetEmail || !inputToken || newPassword.length < 6) {
    return { ok: false, error: 'Correo, token o nueva contraseña inválidos.' };
  }

  var rowNumber = findUserRowByNormalizedEmail_(ctx.sheet, ctx.emailCol, targetEmail);
  if (rowNumber === -1) {
    return { ok: false, error: 'No existe un usuario con ese correo: ' + targetEmail };
  }

  var savedToken = String(ctx.sheet.getRange(rowNumber, ctx.tokenCol + 1).getValue() || '').trim();
  var savedExpiryRaw = ctx.sheet.getRange(rowNumber, ctx.expiresCol + 1).getValue();
  var savedExpiryMs = typeof savedExpiryRaw === 'number'
    ? savedExpiryRaw
    : savedExpiryRaw instanceof Date
      ? savedExpiryRaw.getTime()
      : /^\d{10,16}$/.test(String(savedExpiryRaw).trim())
        ? Number(String(savedExpiryRaw).trim())
        : Date.parse(String(savedExpiryRaw));

  if (!savedToken || savedToken !== inputToken) {
    return { ok: false, error: 'El token temporal no coincide.' };
  }
  if (!isFinite(savedExpiryMs) || Date.now() > savedExpiryMs) {
    return { ok: false, error: 'El token temporal ha expirado (UTC). Solicita uno nuevo.' };
  }

  try {
    var nextValue = typeof hashPasswordFn === 'function' ? hashPasswordFn(newPassword) : newPassword;
    ctx.sheet.getRange(rowNumber, ctx.passwordCol + 1).setValue(nextValue);
    ctx.sheet.getRange(rowNumber, ctx.tokenCol + 1).setValue('');
    ctx.sheet.getRange(rowNumber, ctx.expiresCol + 1).setValue('');
    SpreadsheetApp.flush();
    return { ok: true, message: 'Contraseña actualizada correctamente.' };
  } catch (err) {
    return { ok: false, error: 'Error al guardar la nueva contraseña en USUARIOS: ' + String(err) };
  }
}
