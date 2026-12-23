import {
  BitacoraAuditEntry,
  ProformaActivityEntry,
  ProformaAuditAction,
  ProformaData,
  ProformaTraceability,
  SavedProformaRecord,
  TeamMember,
  TeamMemberRole,
} from '../types/proforma';

const STORAGE_TEAM_MEMBERS_KEY = 'olmo_app_team_members_v1';
const STORAGE_ACTIVE_ACTOR_KEY = 'olmo_app_active_actor_v1';
const STORAGE_BITACORA_KEY = 'olmo_app_bitacora_v1';
const MAX_PROFORMA_HISTORY_ENTRIES = 12;
const MAX_BITACORA_ENTRIES = 200;

/**
 * Initial OLMO team directory (Phase 1 — no emails sent yet).
 * Only member names are surfaced in responsible selectors and action/reminder pickers.
 * Final authentication, roles, and password validation must be enforced server-side in Apps Script.
 */
export const INITIAL_TEAM_MEMBERS: TeamMember[] = [
  {
    id: 'usr-olmo',
    nombre: 'OLMO',
    correo: 'olmo.designs@gmail.com',
    role: 'admin',
    active: true,
    status: 'activo',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'usr-josue',
    nombre: 'Josué',
    correo: 'josue.mora@olmodesigns.com',
    role: 'admin',
    active: true,
    status: 'activo',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'usr-ana',
    nombre: 'Ana',
    correo: 'ana.alvarado@olmodesigns.com',
    role: 'member',
    active: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'usr-geovanny',
    nombre: 'Geovanny',
    correo: 'geovanny.lopez@olmodesigns.com',
    role: 'member',
    active: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'usr-miguel',
    nombre: 'Miguel',
    correo: 'miguel.acuna@olmodesigns.com',
    role: 'member',
    active: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'usr-engel',
    nombre: 'Engel',
    correo: 'engel.talavera@olmodesigns.com',
    role: 'member',
    active: true,
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export const PROFORMA_AUDIT_ACTION_LABEL: Record<ProformaAuditAction, string> = {
  crear: 'Creación',
  editar: 'Edición',
  duplicar: 'Duplicación',
  sobrescribir: 'Sobrescritura',
  eliminar: 'Eliminación',
  admin_usuario: 'Cambio de usuario',
  reset_password: 'Reset de contraseña',
};

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function loadTeamMembers(): TeamMember[] {
  if (!canUseStorage()) return INITIAL_TEAM_MEMBERS.map((m) => ({ ...m }));
  try {
    const raw = window.localStorage.getItem(STORAGE_TEAM_MEMBERS_KEY);
    if (!raw) return INITIAL_TEAM_MEMBERS.map((m) => ({ ...m }));
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return INITIAL_TEAM_MEMBERS.map((m) => ({ ...m }));
    }
    const sanitized: TeamMember[] = parsed
      .filter((item): item is Record<string, unknown> =>
        Boolean(item && typeof item === 'object' && !Array.isArray(item))
      )
      .map((obj, idx) => ({
        id:
          typeof obj.id === 'string' && obj.id.trim()
            ? obj.id.trim()
            : `usr-${idx + 1}`,
        nombre: typeof obj.nombre === 'string' ? obj.nombre.trim() : '',
        correo: typeof obj.correo === 'string' ? obj.correo.trim() : '',
        role: (obj.role === 'admin' ? 'admin' : 'member') as TeamMemberRole,
        active: obj.active !== false,
        ...(obj.passwordResetPending === true ? { passwordResetPending: true } : {}),
        ...(typeof obj.lastResetRequestedAt === 'string' && obj.lastResetRequestedAt
          ? { lastResetRequestedAt: obj.lastResetRequestedAt }
          : {}),
        updatedAt:
          typeof obj.updatedAt === 'string' && obj.updatedAt
            ? obj.updatedAt
            : new Date().toISOString(),
      }))
      .filter((m) => m.nombre.length > 0);
    return sanitized.length > 0
      ? sanitized
      : INITIAL_TEAM_MEMBERS.map((m) => ({ ...m }));
  } catch {
    return INITIAL_TEAM_MEMBERS.map((m) => ({ ...m }));
  }
}

export function saveTeamMembers(members: TeamMember[]): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_TEAM_MEMBERS_KEY, JSON.stringify(members));
  } catch {
    // Ignore storage quota errors
  }
}

/** Returns ONLY the names of active team members for responsible dropdowns/datalists */
export function getActiveTeamMemberNames(members?: TeamMember[]): string[] {
  const list = members ?? loadTeamMembers();
  return list.filter((m) => m.active).map((m) => m.nombre);
}

export function loadActiveTeamActorName(members?: TeamMember[]): string {
  const list = members ?? loadTeamMembers();
  const activeNames = list.filter((m) => m.active).map((m) => m.nombre);
  const fallback = activeNames[0] ?? INITIAL_TEAM_MEMBERS[0].nombre;
  if (!canUseStorage()) return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_ACTIVE_ACTOR_KEY)?.trim();
    if (raw && list.some((m) => m.nombre === raw)) {
      return raw;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function saveActiveTeamActorName(name: string): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(STORAGE_ACTIVE_ACTOR_KEY, name.trim());
  } catch {
    // Ignore
  }
}

export function loadBitacoraEntries(): BitacoraAuditEntry[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_BITACORA_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is BitacoraAuditEntry =>
        Boolean(item && typeof item === 'object' && 'id' in item && 'action' in item)
      )
      .slice(0, MAX_BITACORA_ENTRIES);
  } catch {
    return [];
  }
}

export function appendBitacoraEntry(
  entry: Omit<BitacoraAuditEntry, 'id' | 'timestamp'>
): BitacoraAuditEntry[] {
  const nextEntry: BitacoraAuditEntry = {
    id: `bit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  const current = loadBitacoraEntries();
  const updated = [nextEntry, ...current].slice(0, MAX_BITACORA_ENTRIES);
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(STORAGE_BITACORA_KEY, JSON.stringify(updated));
    } catch {
      // Ignore
    }
  }
  return updated;
}

/**
 * Updates the compact optional `trazabilidad` block inside ProformaData (Datos_JSON)
 * without altering any existing required fields so legacy records remain 100% compatible.
 */
export function applyProformaTraceability(
  data: ProformaData,
  actorName: string,
  action: ProformaActivityEntry['action'],
  detail?: string,
  actorEmail?: string
): ProformaData {
  const cleanActor = actorName.trim() || INITIAL_TEAM_MEMBERS[0].nombre;
  const cleanEmail = actorEmail?.trim().toLowerCase() || '';
  const nowIso = new Date().toISOString();
  const prev: ProformaTraceability = data.trazabilidad ?? {};
  const existingParticipants = Array.isArray(prev.participantes)
    ? prev.participantes.filter((n) => typeof n === 'string' && n.trim())
    : [];
  const participantes = existingParticipants.includes(cleanActor)
    ? existingParticipants
    : [...existingParticipants, cleanActor];

  const newEvent: ProformaActivityEntry = {
    actor: cleanActor,
    action,
    at: nowIso,
    ...(detail?.trim() ? { detail: detail.trim().slice(0, 120) } : {}),
  };
  const prevHistory = Array.isArray(prev.historial) ? prev.historial : [];
  const historial = [newEvent, ...prevHistory].slice(0, MAX_PROFORMA_HISTORY_ENTRIES);

  return {
    ...data,
    ultimoEditor: cleanActor,
    ...(cleanEmail ? { ultimoEditorCorreo: cleanEmail } : {}),
    ultimaEdicion: nowIso,
    trazabilidad: {
      creadoPor:
        prev.creadoPor ||
        (action === 'crear' || action === 'duplicar' ? cleanActor : undefined) ||
        cleanActor,
      trabajadoPor: cleanActor,
      actualizadoEn: nowIso,
      participantes,
      historial,
    },
  };
}

function pickFirstNonEmptyString(
  obj: Record<string, unknown> | null | undefined,
  keys: string[]
): string {
  if (!obj) return '';
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return '';
}

/**
 * Safely extracts `ultimoEditor`, `ultimoEditorCorreo`, and `ultimaEdicion` from:
 * `item.ultimoEditor`, `data`, `Datos_Completos_JSON`, or `Datos_JSON`
 * with tolerant fallbacks (`ultimo_editor`, `editadoPor`, `responsableActual`, `trazabilidad.trabajadoPor`).
 * Returns null if the legacy record has none of those fields.
 */
export function getProformaLastEditorInfo(
  record: Pick<
    SavedProformaRecord,
    | 'data'
    | 'rawDatosJson'
    | 'rawDatosCompletosJson'
    | 'ultimoEditor'
    | 'ultimoEditorCorreo'
    | 'ultimaEdicion'
  >
): { editor: string; email?: string; editedAt?: string } | null {
  const recObj = record as unknown as Record<string, unknown>;
  const dataObj =
    record.data && typeof record.data === 'object'
      ? (record.data as unknown as Record<string, unknown>)
      : null;

  let editor =
    pickFirstNonEmptyString(recObj, [
      'ultimoEditor',
      'ultimo_editor',
      'editadoPor',
      'responsableActual',
    ]) ||
    pickFirstNonEmptyString(dataObj, [
      'ultimoEditor',
      'ultimo_editor',
      'editadoPor',
      'responsableActual',
    ]);
  let email =
    pickFirstNonEmptyString(recObj, [
      'ultimoEditorCorreo',
      'ultimo_editor_correo',
    ]) ||
    pickFirstNonEmptyString(dataObj, [
      'ultimoEditorCorreo',
      'ultimo_editor_correo',
    ]);
  let editedAt =
    pickFirstNonEmptyString(recObj, ['ultimaEdicion', 'ultima_edicion']) ||
    pickFirstNonEmptyString(dataObj, ['ultimaEdicion', 'ultima_edicion']);

  if (!editor && typeof record.data?.trazabilidad?.trabajadoPor === 'string') {
    editor = record.data.trazabilidad.trabajadoPor.trim();
  }
  if (!editedAt && typeof record.data?.trazabilidad?.actualizadoEn === 'string') {
    editedAt = record.data.trazabilidad.actualizadoEn.trim();
  }

  const rawJsonCandidates = [
    record.rawDatosCompletosJson,
    record.rawDatosJson,
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

  for (const rawJson of rawJsonCandidates) {
    if (editor && editedAt && email) break;
    try {
      const root = JSON.parse(rawJson) as Record<string, unknown>;
      const nested =
        root.proforma &&
        typeof root.proforma === 'object' &&
        !Array.isArray(root.proforma)
          ? (root.proforma as Record<string, unknown>)
          : null;
      const sources = nested ? [root, nested] : [root];
      for (const src of sources) {
        if (!editor) {
          editor = pickFirstNonEmptyString(src, [
            'ultimoEditor',
            'ultimo_editor',
            'editadoPor',
            'responsableActual',
          ]);
        }
        if (!email) {
          email = pickFirstNonEmptyString(src, [
            'ultimoEditorCorreo',
            'ultimo_editor_correo',
          ]);
        }
        if (!editedAt) {
          editedAt = pickFirstNonEmptyString(src, [
            'ultimaEdicion',
            'ultima_edicion',
          ]);
        }
        const traz = src.trazabilidad;
        if (traz && typeof traz === 'object' && !Array.isArray(traz)) {
          const trazObj = traz as Record<string, unknown>;
          if (!editor) {
            editor = pickFirstNonEmptyString(trazObj, ['trabajadoPor']);
          }
          if (!editedAt) {
            editedAt = pickFirstNonEmptyString(trazObj, ['actualizadoEn']);
          }
        }
      }
    } catch {
      // Legacy malformed JSON: fail cleanly and leave blank
    }
  }

  if (!editor) return null;
  return {
    editor,
    ...(email ? { email } : {}),
    ...(editedAt ? { editedAt } : {}),
  };
}

/** Prepared Apps Script payload for Admin user activation/deactivation (Phase 1 — UI/payload prep) */
export function buildAdminUpdateUserPayload(
  actor: string,
  target: TeamMember,
  nextActive: boolean
) {
  return {
    sheetName: 'USUARIOS',
    action: 'adminUpdateUserStatus',
    actor,
    targetUserId: target.id,
    targetEmail: target.correo,
    targetName: target.nombre,
    active: nextActive,
    requestedAt: new Date().toISOString(),
    // Note: Final role/session authorization must be verified server-side in Apps Script.
    requiresServerValidation: true,
  };
}

/** Prepared Apps Script payload for Admin password reset request (Phase 1 — no emails sent yet) */
export function buildAdminResetPasswordPayload(
  actor: string,
  target: TeamMember
) {
  return {
    sheetName: 'USUARIOS',
    action: 'adminRequestPasswordReset',
    actor,
    targetUserId: target.id,
    targetEmail: target.correo,
    targetName: target.nombre,
    sendEmail: false, // Phase 1: email sending disabled
    requestedAt: new Date().toISOString(),
    requiresServerValidation: true,
  };
}

/** Prepared Apps Script payload for recording audit entries in BITACORA */
export function buildBitacoraLogPayload(entries: BitacoraAuditEntry[]) {
  return {
    sheetName: 'BITACORA',
    action: 'appendBitacora',
    entries: entries.map((e) => ({
      ID: e.id,
      Fecha_Hora: e.timestamp,
      Usuario: e.actor,
      Accion: e.action,
      Tipo: e.targetType,
      Referencia_ID: e.targetId,
      Detalle: e.detail ? `${e.targetLabel} — ${e.detail}` : e.targetLabel,
    })),
    requiresServerValidation: true,
  };
}
