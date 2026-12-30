import {
  AuthUserSession,
  BitacoraAuditEntry,
  ProformaAuditAction,
  TeamMember,
  TeamMemberRole,
  TeamMemberStatus,
} from '../types/proforma';

/**
 * Google Apps Script Web App URL for Security, Auth, Admin & Audit (BITACORA).
 * Kept completely separate from Proformas, Contratos and Proyectos Web Apps.
 */
export const SECURITY_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbw7Ll_3MThYiVoe-uCXXlv8TMBbvJPqIgRJZRaRnCdRFLDbPhDs5T-p8dpLICH9mRDn/exec';

export interface SecurityApiResult<T = Record<string, unknown>> {
  ok: boolean;
  message: string;
  data?: T;
  raw?: Record<string, unknown>;
}

export interface RecoveryTokenResult {
  token?: string;
  recoveryUrl?: string;
  expiresAt?: string;
  expiresAtMs?: number;
  email?: string;
  rawMessage?: string;
}

const KNOWN_DISPLAY_NAMES_BY_EMAIL: Record<string, string> = {
  'olmo.designs@gmail.com': 'OLMO',
  'josue.mora@olmodesigns.com': 'Josué',
  'ana.alvarado@olmodesigns.com': 'Ana',
  'geovanny.lopez@olmodesigns.com': 'Geovanny',
  'miguel.acuna@olmodesigns.com': 'Miguel',
  'engel.talavera@olmodesigns.com': 'Engel',
};

const INITIAL_ADMIN_EMAILS = new Set([
  'olmo.designs@gmail.com',
  'josue.mora@olmodesigns.com',
]);

/** Keep active session token strictly in JS memory (never persisted in browser storage). */
let inMemorySession: AuthUserSession | null = null;

export function setInMemoryAuthSession(session: AuthUserSession | null): void {
  inMemorySession = session ? { ...session } : null;
}

export function getInMemoryAuthSession(): AuthUserSession | null {
  return inMemorySession ? { ...inMemorySession } : null;
}

/**
 * Returns `actorEmail` and `actorNombre` from the active authenticated session
 * for outbound write POST requests (never touches client `correo`).
 */
export function getActiveActorPayloadFields(): {
  actorEmail?: string;
  actorNombre?: string;
} {
  if (!inMemorySession?.email) return {};
  const email = normalizeEmail(inMemorySession.email);
  return {
    actorEmail: email,
    actorNombre:
      inMemorySession.nombre?.trim() || deriveDisplayNameFromEmail(email),
  };
}

/**
 * Returns a clear message when a backend denies a write due to session/role/status.
 */
export function formatAuthPermissionError(
  rawMessage: unknown,
  fallback: string
): string {
  const msg = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  const lower = msg.toLowerCase();
  if (
    lower.includes('no autorizado') ||
    lower.includes('unauthorized') ||
    lower.includes('inactivo') ||
    lower.includes('pendiente') ||
    lower.includes('permiso') ||
    lower.includes('forbidden') ||
    lower.includes('desactivado') ||
    lower.includes('sesión') ||
    lower.includes('sesion')
  ) {
    return (
      msg ||
      'Acceso denegado: tu usuario o sesión no tiene permiso para guardar cambios.'
    );
  }
  return msg || fallback;
}

/**
 * Detects whether a module backend response indicates it already recorded the event in BITACORA.
 */
export function hasServerBitacoraLogFlag(
  parsed: Record<string, unknown> | null | undefined
): boolean {
  if (!parsed) return false;
  return (
    parsed.bitacoraLogged === true ||
    parsed.auditLogged === true ||
    parsed.loggedToBitacora === true
  );
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function deriveDisplayNameFromEmail(email: string, providedName?: string): string {
  const cleanProvided = providedName?.trim();
  if (cleanProvided) return cleanProvided;
  const normalized = normalizeEmail(email);
  if (KNOWN_DISPLAY_NAMES_BY_EMAIL[normalized]) {
    return KNOWN_DISPLAY_NAMES_BY_EMAIL[normalized];
  }
  const local = normalized.split('@')[0] || 'Usuario';
  const firstPart = local.split(/[._-]/)[0] || local;
  return firstPart.charAt(0).toUpperCase() + firstPart.slice(1);
}

export function isSafeHttpUrl(url: string | undefined): url is string {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeStatus(rawStatus: unknown, activeFlag?: unknown): TeamMemberStatus {
  const s = typeof rawStatus === 'string' ? rawStatus.trim().toLowerCase() : '';
  if (
    s === 'pendiente' ||
    s === 'pending' ||
    s === 'espera' ||
    s === 'por aprobar'
  ) {
    return 'pendiente';
  }
  if (
    s === 'inactivo' ||
    s === 'inactive' ||
    s === 'desactivado' ||
    s === 'disabled' ||
    s === 'bloqueado'
  ) {
    return 'inactivo';
  }
  if (
    s === 'activo' ||
    s === 'active' ||
    s === 'aprobado' ||
    s === 'approved'
  ) {
    return 'activo';
  }
  if (activeFlag === false || activeFlag === 'false' || activeFlag === 0) {
    return 'inactivo';
  }
  return 'activo';
}

function normalizeRole(rawRole: unknown, email: string): TeamMemberRole {
  const r = typeof rawRole === 'string' ? rawRole.trim().toLowerCase() : '';
  if (r === 'admin' || r === 'administrador' || r === 'superadmin') {
    return 'admin';
  }
  if (r === 'member' || r === 'usuario' || r === 'user' || r === 'colaborador' || r === 'equipo') {
    return 'member';
  }
  return INITIAL_ADMIN_EMAILS.has(normalizeEmail(email)) ? 'admin' : 'member';
}

async function parseGasJsonResponse(
  res: Response
): Promise<Record<string, unknown> | null> {
  const text = await res.text();
  if (!text.trim()) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function extractMessage(
  raw: Record<string, unknown> | null,
  fallback: string
): string {
  if (!raw) return fallback;
  const msg = raw.message ?? raw.mensaje ?? raw.error ?? raw.detail;
  if (typeof msg === 'string' && msg.trim()) return msg.trim();
  return fallback;
}

function extractErrorMessage(
  raw: Record<string, unknown> | null,
  fallback: string
): string {
  if (!raw) return fallback;
  const msg = raw.error ?? raw.message ?? raw.mensaje ?? raw.detail;
  if (typeof msg === 'string' && msg.trim()) return msg.trim();
  return fallback;
}

export function normalizeUtcExpiry(
  raw: Record<string, unknown>
): { expiresAt?: string; expiresAtMs?: number } {
  const candidates = [
    raw.expiresAtMs,
    raw.expires_at_ms,
    raw.expiraMs,
    raw.expiraEpochMs,
    raw.expirationMs,
    raw.expiresAt,
    raw.expires_at,
    raw.expiraUtc,
    raw.expira,
    raw.expiration,
  ];
  for (const val of candidates) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      const ms = val < 10_000_000_000 ? Math.round(val * 1000) : Math.round(val);
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) {
        return { expiresAtMs: ms, expiresAt: d.toISOString() };
      }
    }
    if (typeof val === 'string' && val.trim()) {
      const trimmed = val.trim();
      if (/^\d{10,16}$/.test(trimmed)) {
        const num = Number(trimmed);
        const ms = num < 10_000_000_000 ? Math.round(num * 1000) : Math.round(num);
        const d = new Date(ms);
        if (!Number.isNaN(d.getTime())) {
          return { expiresAtMs: ms, expiresAt: d.toISOString() };
        }
      }
      const parsed = Date.parse(trimmed);
      if (!Number.isNaN(parsed)) {
        return { expiresAtMs: parsed, expiresAt: new Date(parsed).toISOString() };
      }
      return { expiresAt: trimmed };
    }
  }
  return {};
}

export function isSecurityResponseOk(
  httpOk: boolean,
  raw: Record<string, unknown> | null | undefined
): boolean {
  if (!httpOk || !raw) return false;
  if (raw.ok === false || raw.success === false) return false;
  if (typeof raw.status === 'string' && raw.status.trim().toLowerCase() === 'error') {
    return false;
  }
  if (typeof raw.error === 'string' && raw.error.trim().length > 0) {
    return false;
  }
  // Exigir confirmación explícita del servidor: nunca asumir éxito ante respuestas ambiguas o vacías.
  if (raw.ok === true || raw.success === true) return true;
  if (typeof raw.status === 'string') {
    const s = raw.status.trim().toLowerCase();
    if (s === 'ok' || s === 'success') return true;
  }
  return false;
}

function isResponseOk(
  res: Response,
  raw: Record<string, unknown> | null
): boolean {
  return isSecurityResponseOk(res.ok, raw);
}

async function postSecurityAction(
  payload: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  const response = await fetch(SECURITY_WEBAPP_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    redirect: 'follow',
    cache: 'no-store',
    body: JSON.stringify(payload),
  });
  return parseGasJsonResponse(response).then((json) => {
    if (!json) {
      // Nunca simular éxito si el servidor devolvió respuesta vacía o HTML/no-JSON.
      return {
        ok: false,
        _httpOk: response.ok,
        _httpStatus: response.status,
        error: response.ok
          ? 'El servidor de seguridad devolvió una respuesta vacía o inválida (no JSON). Verifica el despliegue de Apps Script (/exec).'
          : `Error HTTP ${response.status} del servicio de seguridad.`,
      };
    }
    return { ...json, _httpOk: response.ok, _httpStatus: response.status };
  });
}

async function getSecurityAction(
  action: string,
  params?: Record<string, string>
): Promise<{ httpOk: boolean; httpStatus: number; json: Record<string, unknown> | null }> {
  const url = new URL(SECURITY_WEBAPP_URL);
  url.searchParams.set('action', action);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v) url.searchParams.set(k, v);
    });
  }
  url.searchParams.set('_ts', String(Date.now()));
  const response = await fetch(url.toString(), {
    method: 'GET',
    redirect: 'follow',
    cache: 'no-store',
  });
  const json = await parseGasJsonResponse(response);
  return { httpOk: response.ok, httpStatus: response.status, json };
}

function buildUserSessionFromResponse(
  raw: Record<string, unknown>,
  fallbackEmail: string
): AuthUserSession {
  const userObj =
    raw.user && typeof raw.user === 'object' && !Array.isArray(raw.user)
      ? (raw.user as Record<string, unknown>)
      : raw.usuario && typeof raw.usuario === 'object' && !Array.isArray(raw.usuario)
        ? (raw.usuario as Record<string, unknown>)
        : raw;

  const email = normalizeEmail(
    String(userObj.email ?? userObj.correo ?? userObj.Correo ?? fallbackEmail)
  );
  const nombreRaw =
    userObj.nombre ?? userObj.name ?? userObj.Nombre ?? raw.nombre ?? raw.name;
  const nombre = deriveDisplayNameFromEmail(
    email,
    typeof nombreRaw === 'string' ? nombreRaw : undefined
  );
  const role = normalizeRole(
    userObj.role ?? userObj.rol ?? userObj.Rol ?? raw.role ?? raw.rol,
    email
  );
  const status = normalizeStatus(
    userObj.status ?? userObj.estado ?? userObj.Estado ?? raw.estado,
    userObj.active ?? userObj.activo
  );
  const rawToken = raw.token ?? raw.sessionToken ?? userObj.token;
  const token =
    typeof rawToken === 'string' && rawToken.trim() ? rawToken.trim() : undefined;

  return {
    email,
    nombre,
    role,
    status,
    ...(token ? { token } : {}),
  };
}

export async function loginWithSecurityApi(
  email: string,
  password: string
): Promise<SecurityApiResult<AuthUserSession>> {
  const cleanEmail = normalizeEmail(email);
  if (!cleanEmail || !password) {
    return { ok: false, message: 'Ingresa correo y contraseña.' };
  }
  try {
    const raw = await postSecurityAction({
      action: 'login',
      email: cleanEmail,
      password,
    });
    const httpOk = Boolean(raw?._httpOk);
    if (!raw || !isResponseOk({ ok: httpOk } as Response, raw)) {
      return {
        ok: false,
        message: extractMessage(
          raw,
          'No se pudo iniciar sesión. Verifica tus credenciales o si tu cuenta está aprobada.'
        ),
        raw: raw ?? undefined,
      };
    }
    const session = buildUserSessionFromResponse(raw, cleanEmail);
    if (session.status === 'pendiente') {
      return {
        ok: false,
        message:
          'Tu cuenta está en estado pendiente. Espera a que Josué o OLMO aprueben tu ingreso.',
        raw,
      };
    }
    if (session.status === 'inactivo') {
      return {
        ok: false,
        message:
          'Tu usuario está desactivado. Contacta a un administrador (Josué o OLMO).',
        raw,
      };
    }
    return {
      ok: true,
      message: extractMessage(raw, `Bienvenido, ${session.nombre}.`),
      data: session,
      raw,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Error de conexión con el servidor de seguridad: ${err.message}`
          : 'Error de conexión con el servidor de seguridad.',
    };
  }
}

export async function registerWithSecurityApi(params: {
  email: string;
  password: string;
  nombre?: string;
}): Promise<SecurityApiResult<{ status?: string }>> {
  const cleanEmail = normalizeEmail(params.email);
  const cleanName = params.nombre?.trim() || deriveDisplayNameFromEmail(cleanEmail);
  if (!cleanEmail || !params.password) {
    return { ok: false, message: 'Ingresa correo y contraseña.' };
  }
  try {
    const raw = await postSecurityAction({
      action: 'register',
      email: cleanEmail,
      password: params.password,
      nombre: cleanName,
      name: cleanName,
    });
    const httpOk = Boolean(raw?._httpOk);
    if (!raw || !isResponseOk({ ok: httpOk } as Response, raw)) {
      return {
        ok: false,
        message: extractMessage(
          raw,
          'No se pudo crear el usuario. Verifica que el correo esté en la lista autorizada.'
        ),
        raw: raw ?? undefined,
      };
    }
    const status =
      typeof raw.status === 'string'
        ? raw.status
        : typeof raw.estado === 'string'
          ? raw.estado
          : 'pendiente';
    return {
      ok: true,
      message: extractMessage(
        raw,
        'Usuario creado en estado pendiente. Josué (josue.mora@olmodesigns.com) o OLMO (olmo.designs@gmail.com) deben aprobar tu ingreso.'
      ),
      data: { status },
      raw,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Error de conexión al registrar usuario: ${err.message}`
          : 'Error de conexión al registrar usuario.',
    };
  }
}

export async function createRecoveryTokenApi(params: {
  email: string;
  actorEmail?: string;
}): Promise<SecurityApiResult<RecoveryTokenResult>> {
  const cleanEmail = normalizeEmail(params.email);
  if (!cleanEmail) {
    return { ok: false, message: 'Ingresa el correo electrónico.' };
  }
  try {
    const active = getInMemoryAuthSession();
    const cleanActorEmail = params.actorEmail
      ? normalizeEmail(params.actorEmail)
      : '';
    const requestedAtEpochMs = Date.now();
    const requestedAtUtc = new Date(requestedAtEpochMs).toISOString();
    const raw = await postSecurityAction({
      action: 'createRecoveryToken',
      email: cleanEmail,
      correo: cleanEmail,
      targetEmail: cleanEmail,
      requestedAtEpochMs,
      requestedAtUtc,
      ttlMs: 60 * 60 * 1000,
      ...(cleanActorEmail ? { actorEmail: cleanActorEmail } : {}),
      ...(active?.token ? { sessionToken: active.token } : {}),
    });
    const httpOk = Boolean(raw?._httpOk);
    if (!raw || !isResponseOk({ ok: httpOk } as Response, raw)) {
      return {
        ok: false,
        message: extractErrorMessage(
          raw,
          'No se pudo generar el token de recuperación para este correo.'
        ),
        raw: raw ?? undefined,
      };
    }
    const tokenVal =
      raw.token ?? raw.recoveryToken ?? raw.resetToken ?? raw.codigo;
    const cleanToken =
      typeof tokenVal === 'string' && tokenVal.trim()
        ? tokenVal.trim()
        : undefined;
    const urlVal =
      raw.recoveryUrl ?? raw.resetUrl ?? raw.link ?? raw.enlace ?? raw.url;
    const cleanRecoveryUrl =
      typeof urlVal === 'string' && isSafeHttpUrl(urlVal)
        ? urlVal.trim()
        : undefined;

    // Nunca simular éxito si el backend no devolvió un token ni enlace válido confirmado.
    if (!cleanToken && !cleanRecoveryUrl) {
      return {
        ok: false,
        message:
          'El servidor no devolvió ni confirmó la escritura de un token temporal. Verifica que existan las columnas de correo, token y expiración UTC en USUARIOS.',
        raw,
      };
    }

    const { expiresAt, expiresAtMs } = normalizeUtcExpiry(raw);
    return {
      ok: true,
      message: extractMessage(
        raw,
        expiresAt
          ? `Token temporal de recuperación generado (expira UTC: ${expiresAt}).`
          : 'Token temporal de recuperación generado correctamente.'
      ),
      data: {
        email: cleanEmail,
        ...(cleanToken ? { token: cleanToken } : {}),
        ...(cleanRecoveryUrl ? { recoveryUrl: cleanRecoveryUrl } : {}),
        ...(expiresAt ? { expiresAt } : {}),
        ...(typeof expiresAtMs === 'number' ? { expiresAtMs } : {}),
      },
      raw,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Error de conexión al generar token: ${err.message}`
          : 'Error de conexión al generar token.',
    };
  }
}

export async function confirmPasswordResetApi(params: {
  email: string;
  token: string;
  newPassword: string;
}): Promise<SecurityApiResult> {
  const cleanEmail = normalizeEmail(params.email);
  const cleanToken = params.token.trim();
  if (!cleanEmail || !cleanToken || !params.newPassword) {
    return {
      ok: false,
      message: 'Completa correo, token temporal y nueva contraseña.',
    };
  }
  try {
    const submittedAtEpochMs = Date.now();
    const raw = await postSecurityAction({
      action: 'confirmReset',
      email: cleanEmail,
      correo: cleanEmail,
      targetEmail: cleanEmail,
      token: cleanToken,
      newPassword: params.newPassword,
      password: params.newPassword,
      submittedAtEpochMs,
      submittedAtUtc: new Date(submittedAtEpochMs).toISOString(),
    });
    const httpOk = Boolean(raw?._httpOk);
    if (!raw || !isResponseOk({ ok: httpOk } as Response, raw)) {
      return {
        ok: false,
        message: extractErrorMessage(
          raw,
          'No se pudo actualizar la contraseña. Verifica el token temporal y su expiración.'
        ),
        raw: raw ?? undefined,
      };
    }
    return {
      ok: true,
      message: extractMessage(
        raw,
        'Contraseña actualizada correctamente. Ya puedes iniciar sesión.'
      ),
      raw,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Error de conexión al cambiar contraseña: ${err.message}`
          : 'Error de conexión al cambiar contraseña.',
    };
  }
}

export async function fetchSecurityUsersApi(
  actorEmail: string
): Promise<SecurityApiResult<TeamMember[]>> {
  try {
    const active = getInMemoryAuthSession();
    const { httpOk, json } = await getSecurityAction('users', {
      adminEmail: normalizeEmail(actorEmail),
      actorEmail: normalizeEmail(actorEmail),
      ...(active?.token ? { token: active.token } : {}),
    });
    if (!json || !isResponseOk({ ok: httpOk } as Response, json)) {
      return {
        ok: false,
        message: extractMessage(
          json,
          'No se pudo obtener la lista de usuarios desde Seguridad.'
        ),
      };
    }
    const rawList =
      json.users ?? json.usuarios ?? json.data ?? json.rows ?? json.items;
    if (!Array.isArray(rawList)) {
      return {
        ok: false,
        message: 'La respuesta de usuarios no tiene formato de lista.',
      };
    }
    const users: TeamMember[] = rawList
      .filter((item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && !Array.isArray(item))
      )
      .map((obj, idx) => {
        const email = normalizeEmail(
          String(obj.email ?? obj.correo ?? obj.Correo ?? obj.Email ?? '')
        );
        const nombreRaw = obj.nombre ?? obj.name ?? obj.Nombre ?? obj.Name;
        const nombre = deriveDisplayNameFromEmail(
          email,
          typeof nombreRaw === 'string' ? nombreRaw : undefined
        );
        const status = normalizeStatus(
          obj.status ?? obj.estado ?? obj.Estado ?? obj.Status,
          obj.active ?? obj.activo
        );
        const role = normalizeRole(
          obj.role ?? obj.rol ?? obj.Rol ?? obj.Role,
          email
        );
        const idRaw = obj.id ?? obj.ID ?? obj.userId;
        const updatedRaw =
          obj.updatedAt ?? obj.actualizadoEn ?? obj.Fecha_Actualizacion ?? obj.createdAt;
        const resetRaw =
          obj.lastResetRequestedAt ?? obj.ultimoReset ?? obj.resetRequestedAt;
        return {
          id:
            typeof idRaw === 'string' && idRaw.trim()
              ? idRaw.trim()
              : email || `usr-${idx + 1}`,
          nombre,
          correo: email,
          role,
          active: status === 'activo',
          status,
          ...(obj.passwordResetPending === true || obj.resetPending === true
            ? { passwordResetPending: true }
            : {}),
          ...(typeof resetRaw === 'string' && resetRaw.trim()
            ? { lastResetRequestedAt: resetRaw.trim() }
            : {}),
          updatedAt:
            typeof updatedRaw === 'string' && updatedRaw.trim()
              ? updatedRaw.trim()
              : new Date().toISOString(),
        };
      })
      .filter((u) => u.correo.length > 0 || u.nombre.length > 0);

    return {
      ok: true,
      message: `${users.length} usuario(s) cargados desde Seguridad.`,
      data: users,
      raw: json,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Error al leer usuarios: ${err.message}`
          : 'Error al leer usuarios.',
    };
  }
}

export async function adminSetUserStatusApi(params: {
  actorEmail: string;
  targetEmail: string;
  status: TeamMemberStatus;
}): Promise<SecurityApiResult> {
  try {
    const active = getInMemoryAuthSession();
    const cleanAdmin = normalizeEmail(params.actorEmail);
    const cleanTarget = normalizeEmail(params.targetEmail);
    const estado: 'activo' | 'inactivo' =
      params.status === 'activo' ? 'activo' : 'inactivo';
    const raw = await postSecurityAction({
      action: 'adminSetStatus',
      adminEmail: cleanAdmin,
      targetEmail: cleanTarget,
      estado,
      ...(active?.token ? { sessionToken: active.token } : {}),
    });
    const httpOk = Boolean(raw?._httpOk);
    if (!raw || !isResponseOk({ ok: httpOk } as Response, raw) || raw.ok === false) {
      return {
        ok: false,
        message: extractErrorMessage(
          raw,
          'No se pudo actualizar el estado del usuario en Seguridad.'
        ),
        raw: raw ?? undefined,
      };
    }
    return {
      ok: true,
      message: extractMessage(
        raw,
        `Estado de ${cleanTarget} actualizado a "${estado}".`
      ),
      raw,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Error al actualizar estado: ${err.message}`
          : 'Error al actualizar estado.',
    };
  }
}

export async function adminCreateUserApi(params: {
  actorEmail: string;
  email: string;
  nombre: string;
  role: TeamMemberRole;
  status?: TeamMemberStatus;
}): Promise<SecurityApiResult> {
  const cleanEmail = normalizeEmail(params.email);
  if (!cleanEmail) {
    return { ok: false, message: 'Ingresa un correo electrónico válido.' };
  }
  try {
    const active = getInMemoryAuthSession();
    const raw = await postSecurityAction({
      action: 'adminCreateUser',
      actorEmail: normalizeEmail(params.actorEmail),
      email: cleanEmail,
      nombre: params.nombre.trim() || deriveDisplayNameFromEmail(cleanEmail),
      name: params.nombre.trim() || deriveDisplayNameFromEmail(cleanEmail),
      role: params.role,
      status: params.status ?? 'pendiente',
      ...(active?.token ? { sessionToken: active.token } : {}),
    });
    const httpOk = Boolean(raw?._httpOk);
    if (!raw || !isResponseOk({ ok: httpOk } as Response, raw)) {
      return {
        ok: false,
        message: extractMessage(
          raw,
          'No se pudo habilitar el correo en la lista autorizada.'
        ),
        raw: raw ?? undefined,
      };
    }
    return {
      ok: true,
      message: extractMessage(
        raw,
        `Correo ${cleanEmail} habilitado correctamente.`
      ),
      raw,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Error al habilitar usuario: ${err.message}`
          : 'Error al habilitar usuario.',
    };
  }
}

function normalizeAuditAction(raw: unknown): ProformaAuditAction {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s.includes('duplic')) return 'duplicar';
  if (s.includes('sobrescr') || s.includes('overwrit')) return 'sobrescribir';
  if (s.includes('elimin') || s.includes('delet') || s.includes('borr')) return 'eliminar';
  if (s.includes('crear') || s.includes('creat')) return 'crear';
  if (s.includes('reset') || s.includes('password') || s.includes('clave')) return 'reset_password';
  if (s.includes('usuario') || s.includes('status') || s.includes('admin')) return 'admin_usuario';
  return 'editar';
}

function normalizeTargetType(
  raw: unknown
): BitacoraAuditEntry['targetType'] {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s.includes('contrat') || s.includes('contract')) return 'contrato';
  if (s.includes('proyect') || s.includes('project')) return 'proyecto';
  if (s.includes('modul') || s.includes('costo')) return 'costo_modulacion';
  if (s.includes('usuari') || s.includes('user') || s.includes('admin')) return 'usuario';
  return 'proforma';
}

export async function fetchSecurityBitacoraApi(
  actorEmail: string,
  limit = 100
): Promise<SecurityApiResult<BitacoraAuditEntry[]>> {
  try {
    const active = getInMemoryAuthSession();
    const { httpOk, json } = await getSecurityAction('bitacora', {
      actorEmail: normalizeEmail(actorEmail),
      limit: String(limit),
      ...(active?.token ? { token: active.token } : {}),
    });
    if (!json || !isResponseOk({ ok: httpOk } as Response, json)) {
      return {
        ok: false,
        message: extractMessage(
          json,
          'No se pudo consultar la BITACORA desde Seguridad.'
        ),
      };
    }
    const rawList =
      json.bitacora ?? json.entries ?? json.logs ?? json.events ?? json.data ?? json.rows;
    if (!Array.isArray(rawList)) {
      return {
        ok: false,
        message: 'La respuesta de BITACORA no tiene formato de lista.',
      };
    }
    const entries: BitacoraAuditEntry[] = rawList
      .filter((item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && !Array.isArray(item))
      )
      .map((obj, idx) => {
        const actorEmailVal =
          typeof (obj.actorEmail ?? obj.correo ?? obj.email ?? obj.Email) === 'string'
            ? String(obj.actorEmail ?? obj.correo ?? obj.email ?? obj.Email).trim()
            : '';
        const actorNameVal =
          typeof (obj.actor ?? obj.usuario ?? obj.Usuario ?? obj.user) === 'string'
            ? String(obj.actor ?? obj.usuario ?? obj.Usuario ?? obj.user).trim()
            : '';
        const tsVal =
          obj.timestamp ?? obj.fecha ?? obj.Fecha_Hora ?? obj.fechaHora ?? obj.createdAt ?? obj.Fecha;
        const targetIdVal =
          obj.targetId ?? obj.referenciaId ?? obj.Referencia_ID ?? obj.refId ?? '';
        const targetLabelVal =
          obj.targetLabel ?? obj.referencia ?? obj.entidad ?? obj.Modulo ?? obj.modulo ?? targetIdVal;
        const detailVal =
          obj.detail ?? obj.detalle ?? obj.Detalle ?? obj.descripcion ?? '';
        return {
          id:
            typeof (obj.id ?? obj.ID) === 'string' && String(obj.id ?? obj.ID).trim()
              ? String(obj.id ?? obj.ID).trim()
              : `rem-bit-${idx + 1}`,
          action: normalizeAuditAction(
            obj.action ?? obj.accion ?? obj.Accion ?? obj.operacion ?? obj.eventAction
          ),
          actor:
            actorNameVal ||
            (actorEmailVal ? deriveDisplayNameFromEmail(actorEmailVal) : 'Sistema'),
          ...(actorEmailVal ? { actorEmail: actorEmailVal } : {}),
          targetType: normalizeTargetType(
            obj.targetType ?? obj.tipo ?? obj.Tipo ?? obj.modulo ?? obj.Modulo
          ),
          targetId: String(targetIdVal ?? ''),
          targetLabel: String(targetLabelVal || 'Registro'),
          timestamp:
            typeof tsVal === 'string' && tsVal.trim()
              ? tsVal.trim()
              : new Date().toISOString(),
          ...(typeof detailVal === 'string' && detailVal.trim()
            ? { detail: detailVal.trim() }
            : {}),
          syncedToBackend: true,
        };
      });

    return {
      ok: true,
      message: `${entries.length} evento(s) cargados desde BITACORA.`,
      data: entries,
      raw: json,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Error al consultar BITACORA: ${err.message}`
          : 'Error al consultar BITACORA.',
    };
  }
}

export interface LogBitacoraParams {
  action: ProformaAuditAction;
  targetType: BitacoraAuditEntry['targetType'];
  targetId: string;
  targetLabel: string;
  detail?: string;
  actorEmail?: string;
  actorName?: string;
}

/**
 * Sends a real audit event (`action: "logBitacora"`) to the Security Web App.
 * Fails silently so audit network hiccups never block Proforma/Contrato/Proyecto operations.
 */
export async function logSecurityBitacora(
  params: LogBitacoraParams
): Promise<boolean> {
  const session = getInMemoryAuthSession();
  const actorEmail = normalizeEmail(params.actorEmail || session?.email || '');
  const actorName =
    params.actorName?.trim() ||
    session?.nombre ||
    (actorEmail ? deriveDisplayNameFromEmail(actorEmail) : 'Sistema');

  if (!actorEmail) return false;

  const moduloMap: Record<BitacoraAuditEntry['targetType'], string> = {
    proforma: 'PROFORMAS',
    contrato: 'CONTRATOS',
    proyecto: 'PROYECTOS',
    usuario: 'USUARIOS',
    costo_modulacion: 'COSTO_MODULACION',
  };

  try {
    const raw = await postSecurityAction({
      action: 'logBitacora',
      actorEmail,
      actor: actorName,
      modulo: moduloMap[params.targetType],
      tipo: params.targetType,
      accion: params.action,
      operacion: params.action,
      targetId: params.targetId,
      targetLabel: params.targetLabel,
      detalle: params.detail
        ? `${params.targetLabel} — ${params.detail}`
        : params.targetLabel,
      detail: params.detail || '',
      timestamp: new Date().toISOString(),
      ...(session?.token ? { sessionToken: session.token } : {}),
    });
    const httpOk = Boolean(raw?._httpOk);
    return isResponseOk({ ok: httpOk } as Response, raw);
  } catch {
    return false;
  }
}
