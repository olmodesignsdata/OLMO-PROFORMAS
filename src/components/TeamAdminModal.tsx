import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AuthUserSession,
  BitacoraAuditEntry,
  TeamMember,
  TeamMemberRole,
  TeamMemberStatus,
} from '../types/proforma';
import {
  adminCreateUserApi,
  adminSetUserStatusApi,
  createRecoveryTokenApi,
  fetchSecurityBitacoraApi,
  fetchSecurityUsersApi,
  hasServerBitacoraLogFlag,
  isSafeHttpUrl,
  logSecurityBitacora,
  RecoveryTokenResult,
} from '../utils/securityApi';
import { PROFORMA_AUDIT_ACTION_LABEL } from '../utils/teamAccess';

interface TeamAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeSession: AuthUserSession | null;
  teamMembers: TeamMember[];
  localBitacora: BitacoraAuditEntry[];
  onUsersLoaded: (users: TeamMember[]) => void;
  onNotify: (text: string, isError?: boolean) => void;
}

type ModalTab = 'session' | 'users' | 'bitacora';

function formatShortDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('es-CR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getEffectiveStatus(member: TeamMember): TeamMemberStatus {
  if (member.status) return member.status;
  return member.active ? 'activo' : 'inactivo';
}

export function TeamAdminModal({
  isOpen,
  onClose,
  activeSession,
  teamMembers,
  localBitacora,
  onUsersLoaded,
  onNotify,
}: TeamAdminModalProps) {
  const isAdmin = activeSession?.role === 'admin';
  const [tab, setTab] = useState<ModalTab>('session');
  const [actionFilter, setActionFilter] = useState<string>('ALL');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isLoadingBitacora, setIsLoadingBitacora] = useState(false);
  const [remoteBitacora, setRemoteBitacora] = useState<BitacoraAuditEntry[] | null>(
    null
  );
  const [usersError, setUsersError] = useState<string | null>(null);
  const [bitacoraError, setBitacoraError] = useState<string | null>(null);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);

  // Admin create/authorize email form
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<TeamMemberRole>('member');
  const [isCreatingUser, setIsCreatingUser] = useState(false);

  // Last generated recovery token
  const [issuedRecovery, setIssuedRecovery] = useState<RecoveryTokenResult | null>(
    null
  );

  const loadRemoteUsers = useCallback(async () => {
    if (!isAdmin || !activeSession?.email) return;
    setIsLoadingUsers(true);
    setUsersError(null);
    try {
      const res = await fetchSecurityUsersApi(activeSession.email);
      if (!res.ok || !res.data) {
        setUsersError(res.message);
        return;
      }
      onUsersLoaded(res.data);
    } finally {
      setIsLoadingUsers(false);
    }
  }, [isAdmin, activeSession?.email, onUsersLoaded]);

  const loadRemoteBitacora = useCallback(async () => {
    if (!isAdmin || !activeSession?.email) return;
    setIsLoadingBitacora(true);
    setBitacoraError(null);
    try {
      const res = await fetchSecurityBitacoraApi(activeSession.email, 120);
      if (!res.ok || !res.data) {
        setBitacoraError(res.message);
        return;
      }
      setRemoteBitacora(res.data);
    } finally {
      setIsLoadingBitacora(false);
    }
  }, [isAdmin, activeSession?.email]);

  useEffect(() => {
    if (!isOpen) return;
    if (!isAdmin && tab !== 'session') {
      setTab('session');
    }
  }, [isOpen, isAdmin, tab]);

  useEffect(() => {
    if (!isOpen || !isAdmin) return;
    void loadRemoteUsers();
    void loadRemoteBitacora();
  }, [isOpen, isAdmin, loadRemoteUsers, loadRemoteBitacora]);

  if (!isOpen) return null;

  const displayBitacora = remoteBitacora !== null ? remoteBitacora : localBitacora;
  const filteredBitacora =
    actionFilter === 'ALL'
      ? displayBitacora
      : displayBitacora.filter((e) => e.action === actionFilter);

  const handleCopy = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
      onNotify(`${label} copiado al portapapeles.`);
    } catch {
      onNotify('No se pudo copiar al portapapeles.', true);
    }
  };

  const handleSetStatus = async (
    member: TeamMember,
    nextStatus: TeamMemberStatus
  ) => {
    if (!activeSession?.email) {
      const msg = 'No hay sesión de administrador activa.';
      setUsersError(msg);
      onNotify(msg, true);
      return;
    }
    const cleanAdminEmail = activeSession.email.trim().toLowerCase();
    const cleanTargetEmail = member.correo.trim().toLowerCase();
    setUsersError(null);
    setBusyEmail(member.correo);
    try {
      const res = await adminSetUserStatusApi({
        actorEmail: cleanAdminEmail,
        targetEmail: cleanTargetEmail,
        status: nextStatus,
      });
      if (!res.ok) {
        setUsersError(res.message);
        onNotify(res.message, true);
        return;
      }
      onNotify(res.message);
      if (!hasServerBitacoraLogFlag(res.raw)) {
        void logSecurityBitacora({
          action: 'admin_usuario',
          targetType: 'usuario',
          targetId: cleanTargetEmail,
          targetLabel: member.nombre,
          detail: `Estado actualizado a ${nextStatus}`,
          actorEmail: cleanAdminEmail,
          actorName: activeSession.nombre,
        });
      }
      await loadRemoteUsers();
    } finally {
      setBusyEmail(null);
    }
  };

  const handleCreateAuthorizedUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSession?.email) return;
    const cleanEmail = newUserEmail.trim().toLowerCase();
    if (!cleanEmail) return;
    setIsCreatingUser(true);
    try {
      const res = await adminCreateUserApi({
        actorEmail: activeSession.email,
        email: cleanEmail,
        nombre: newUserName.trim(),
        role: newUserRole,
        status: 'pendiente',
      });
      if (!res.ok) {
        onNotify(res.message, true);
        return;
      }
      setNewUserEmail('');
      setNewUserName('');
      setNewUserRole('member');
      onNotify(res.message);
      void logSecurityBitacora({
        action: 'admin_usuario',
        targetType: 'usuario',
        targetId: cleanEmail,
        targetLabel: cleanEmail,
        detail: `Correo habilitado (rol: ${newUserRole})`,
        actorEmail: activeSession.email,
        actorName: activeSession.nombre,
      });
      await loadRemoteUsers();
    } finally {
      setIsCreatingUser(false);
    }
  };

  const handleGenerateResetToken = async (member: TeamMember) => {
    if (!activeSession?.email) return;
    const cleanTargetEmail = member.correo.trim().toLowerCase();
    const cleanActorEmail = activeSession.email.trim().toLowerCase();
    if (!cleanTargetEmail) {
      onNotify('Este usuario no tiene un correo válido registrado.', true);
      return;
    }
    setBusyEmail(member.correo);
    setIssuedRecovery(null);
    try {
      const res = await createRecoveryTokenApi({
        email: cleanTargetEmail,
        actorEmail: cleanActorEmail,
      });
      if (!res.ok) {
        onNotify(res.message, true);
        return;
      }
      setIssuedRecovery(res.data ?? { email: cleanTargetEmail });
      onNotify(`Token temporal generado para ${member.nombre}.`);
      void logSecurityBitacora({
        action: 'reset_password',
        targetType: 'usuario',
        targetId: cleanTargetEmail,
        targetLabel: member.nombre,
        detail: 'Token temporal de recuperación generado',
        actorEmail: cleanActorEmail,
        actorName: activeSession.nombre,
      });
    } finally {
      setBusyEmail(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-admin-modal-title"
      className="no-print fixed inset-0 z-[10400] flex items-center justify-center bg-zinc-950/55 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E3E1DA] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#ECEAE3] px-5 py-4 dark:border-zinc-800">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              {isAdmin ? (
                <Shield
                  className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]"
                  aria-hidden="true"
                />
              ) : (
                <Users
                  className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]"
                  aria-hidden="true"
                />
              )}
              <h2
                id="team-admin-modal-title"
                className="font-display text-base font-bold text-zinc-900 dark:text-zinc-100"
              >
                {isAdmin ? 'Panel de Administrador y Auditoría' : 'Mi Sesión'}
              </h2>
            </div>
            <p className="text-[11.5px] leading-snug text-zinc-500 dark:text-zinc-400">
              {isAdmin
                ? 'Conectado al servicio de Seguridad y BITACORA de OLMO.'
                : 'Información de tu sesión autenticada en OLMO APP.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs (Admin tabs strictly visible for role === 'admin') */}
        <div className="flex items-center gap-1 border-b border-[#ECEAE3] bg-[#FAF9F6] px-5 py-2 dark:border-zinc-800 dark:bg-zinc-950/60">
          <button
            type="button"
            onClick={() => setTab('session')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              tab === 'session'
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
            }`}
          >
            Mi sesión
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setTab('users')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  tab === 'users'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                Usuarios ({teamMembers.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('bitacora')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  tab === 'bitacora'
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                BITACORA ({displayBitacora.length})
              </button>
            </>
          )}
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {tab === 'session' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-4 dark:border-zinc-800 dark:bg-zinc-950/50 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                    {activeSession?.nombre || 'Usuario'}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                      isAdmin
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200'
                        : 'bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                    }`}
                  >
                    {isAdmin ? 'Administrador' : 'Equipo'}
                  </span>
                </div>
                {activeSession?.email && (
                  <p className="font-mono text-xs text-zinc-600 dark:text-zinc-400">
                    {activeSession.email}
                  </p>
                )}
                <p className="text-[11.5px] leading-snug text-zinc-500 dark:text-zinc-400">
                  Tu nombre y correo se registran automáticamente en la trazabilidad de cotizaciones y en los eventos de <span className="font-mono">BITACORA</span>.
                </p>
              </div>
            </div>
          )}

          {isAdmin && tab === 'users' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Aprobación, activación y lista de correos autorizados
                </p>
                <button
                  type="button"
                  disabled={isLoadingUsers}
                  onClick={() => void loadRemoteUsers()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoadingUsers ? 'animate-spin' : ''}`}
                  />
                  <span>Actualizar lista</span>
                </button>
              </div>

              {usersError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  {usersError}
                </div>
              )}

              {/* Enable authorized email */}
              <form
                onSubmit={(e) => void handleCreateAuthorizedUser(e)}
                className="rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3.5 dark:border-zinc-800 dark:bg-zinc-950/50 space-y-2.5"
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                  Habilitar nuevo correo autorizado
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Nombre"
                    className="sm:col-span-3 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    placeholder="correo@olmodesigns.com"
                    className="sm:col-span-4 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  />
                  <select
                    value={newUserRole}
                    onChange={(e) =>
                      setNewUserRole(e.target.value as TeamMemberRole)
                    }
                    className="sm:col-span-2 rounded-lg border border-[#DCDAD3] bg-white px-2 py-1.5 text-xs text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <option value="member">Equipo</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button
                    type="submit"
                    disabled={isCreatingUser}
                    className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 cursor-pointer"
                  >
                    {isCreatingUser ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="h-3.5 w-3.5" />
                    )}
                    <span>Habilitar</span>
                  </button>
                </div>
              </form>

              {/* Issued recovery token box */}
              {issuedRecovery && (issuedRecovery.token || issuedRecovery.recoveryUrl) && (
                <div className="rounded-xl border border-sky-200 bg-sky-50 p-3.5 space-y-2 text-xs text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">
                      Token temporal de recuperación ({issuedRecovery.email})
                    </span>
                    <button
                      type="button"
                      onClick={() => setIssuedRecovery(null)}
                      className="text-sky-700 hover:text-sky-950 cursor-pointer"
                      aria-label="Cerrar token"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {issuedRecovery.token && (
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded border border-sky-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-zinc-900">
                        {issuedRecovery.token}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy('adm-tok', issuedRecovery.token!, 'Token')
                        }
                        className="rounded-md border border-sky-300 bg-white p-1.5 text-sky-800 hover:bg-sky-100 cursor-pointer"
                        aria-label="Copiar token"
                      >
                        {copiedKey === 'adm-tok' ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                  {issuedRecovery.recoveryUrl &&
                    isSafeHttpUrl(issuedRecovery.recoveryUrl) && (
                      <div className="flex items-center gap-2">
                        <a
                          href={issuedRecovery.recoveryUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-w-0 flex-1 truncate font-mono text-[11px] underline text-sky-800 dark:text-sky-300"
                        >
                          {issuedRecovery.recoveryUrl}
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopy(
                              'adm-url',
                              issuedRecovery.recoveryUrl!,
                              'Enlace'
                            )
                          }
                          className="rounded-md border border-sky-300 bg-white p-1.5 text-sky-800 hover:bg-sky-100 cursor-pointer"
                          aria-label="Copiar enlace"
                        >
                          {copiedKey === 'adm-url' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                </div>
              )}

              {/* Users List */}
              <div className="divide-y divide-[#ECEAE3] overflow-hidden rounded-xl border border-[#E5E4DF] dark:divide-zinc-800 dark:border-zinc-800">
                {teamMembers.map((member) => {
                  const status = getEffectiveStatus(member);
                  const isBusy = busyEmail === member.correo;
                  return (
                    <div
                      key={member.id || member.correo}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs ${
                        status === 'activo'
                          ? 'bg-white dark:bg-zinc-900'
                          : 'bg-zinc-50 dark:bg-zinc-950/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-zinc-900 dark:text-zinc-100">
                            {member.nombre}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                              member.role === 'admin'
                                ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200'
                                : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                            }`}
                          >
                            {member.role === 'admin' ? 'Admin' : 'Equipo'}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              status === 'activo'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : status === 'pendiente'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                  : 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300'
                            }`}
                          >
                            {status === 'activo'
                              ? 'Activo'
                              : status === 'pendiente'
                                ? 'Pendiente'
                                : 'Inactivo'}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                          {member.correo}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {status !== 'activo' ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSetStatus(member, 'activo')}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <UserCheck className="h-3 w-3" />
                            )}
                            <span>{status === 'pendiente' ? 'Aprobar' : 'Activar'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSetStatus(member, 'inactivo')}
                            className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <UserX className="h-3 w-3" />
                            )}
                            <span>Desactivar</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleGenerateResetToken(member)}
                          className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                        >
                          <KeyRound className="h-3 w-3" />
                          <span>Token reset</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {isAdmin && tab === 'bitacora' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  aria-label="Filtrar eventos de bitácora"
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  className="rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-xs text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <option value="ALL">
                    Todas las acciones ({displayBitacora.length})
                  </option>
                  <option value="crear">Crear</option>
                  <option value="editar">Editar / Guardar</option>
                  <option value="duplicar">Duplicar</option>
                  <option value="sobrescribir">Sobrescribir</option>
                  <option value="eliminar">Eliminar</option>
                  <option value="admin_usuario">Cambios de usuario</option>
                  <option value="reset_password">Reset de contraseña</option>
                </select>
                <button
                  type="button"
                  disabled={isLoadingBitacora}
                  onClick={() => void loadRemoteBitacora()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoadingBitacora ? 'animate-spin' : ''}`}
                  />
                  <span>Consultar BITACORA</span>
                </button>
              </div>

              {bitacoraError && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  {bitacoraError} (mostrando eventos locales de esta sesión si existen)
                </div>
              )}

              {filteredBitacora.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#DCDAD3] py-10 text-center text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                  No hay eventos registrados para este filtro.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#E5E4DF] dark:border-zinc-800">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#ECEAE3] bg-[#FAF9F6] text-[10.5px] uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950/60 dark:text-zinc-400">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Fecha</th>
                        <th className="px-3 py-2 font-semibold">Usuario</th>
                        <th className="px-3 py-2 font-semibold">Acción</th>
                        <th className="px-3 py-2 font-semibold">Detalle</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEAE3] dark:divide-zinc-800">
                      {filteredBitacora.map((entry) => (
                        <tr key={entry.id} className="bg-white dark:bg-zinc-900">
                          <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                            {formatShortDateTime(entry.timestamp)}
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {entry.actor}
                            </div>
                            {entry.actorEmail && (
                              <div className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                                {entry.actorEmail}
                              </div>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                              {PROFORMA_AUDIT_ACTION_LABEL[entry.action]}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-zinc-600 dark:text-zinc-300">
                            <span className="font-medium text-zinc-800 dark:text-zinc-200">
                              {entry.targetLabel}
                            </span>
                            {entry.detail ? ` · ${entry.detail}` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
