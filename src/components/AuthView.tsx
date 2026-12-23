import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { DEFAULT_OLMO_MAIN_LOGO } from '../data/defaults';
import {
  AppSection,
  AuthUserSession,
  LogoAsset,
} from '../types/proforma';
import {
  confirmPasswordResetApi,
  createRecoveryTokenApi,
  isSafeHttpUrl,
  loginWithSecurityApi,
  RecoveryTokenResult,
  registerWithSecurityApi,
} from '../utils/securityApi';

type AuthMode = 'login' | 'register' | 'recovery';

const REMEMBERED_EMAIL_KEY = 'olmo_app_last_email_v1';

function loadRememberedEmail(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_EMAIL_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

function saveRememberedEmail(email: string, remember: boolean): void {
  try {
    if (remember && email.trim()) {
      window.localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim().toLowerCase());
    } else {
      window.localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    }
  } catch {
    // Ignore storage issues
  }
}

interface AuthViewProps {
  mainLogo: LogoAsset | null;
  isAuthenticated: boolean;
  activeSession: AuthUserSession | null;
  onLoginSuccess: (session: AuthUserSession) => void;
  onLogoutLock: () => void;
  onNavigateSection: (section: AppSection) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  mainLogo,
  isAuthenticated,
  activeSession,
  onLoginSuccess,
  onLogoutLock,
  onNavigateSection,
}) => {
  const initialEmail = loadRememberedEmail();
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState(initialEmail);
  const [nombre, setNombre] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState(Boolean(initialEmail));
  const [showPassword, setShowPassword] = useState(false);

  // Recovery flow state
  const [recoveryTokenInput, setRecoveryTokenInput] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [issuedRecovery, setIssuedRecovery] = useState<RecoveryTokenResult | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const logoSrc = mainLogo?.dataUrl?.trim()
    ? mainLogo.dataUrl
    : DEFAULT_OLMO_MAIN_LOGO.dataUrl;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setSuccessMsg(null);
    setPassword('');
    setConfirmPassword('');
    setNewResetPassword('');
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      setErrorMsg('No se pudo copiar al portapapeles.');
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsSubmitting(true);
    try {
      const res = await loginWithSecurityApi(email, password);
      if (!res.ok || !res.data) {
        setErrorMsg(res.message);
        return;
      }
      saveRememberedEmail(res.data.email, rememberEmail);
      setPassword('');
      onLoginSuccess(res.data);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Las contraseñas no coinciden.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await registerWithSecurityApi({
        email,
        password,
        nombre,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      saveRememberedEmail(email, true);
      setPassword('');
      setConfirmPassword('');
      setSuccessMsg(
        res.message ||
          'Solicitud registrada. Tu cuenta queda en estado pendiente hasta que Josué o OLMO aprueben tu ingreso.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRequestToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setIssuedRecovery(null);
    setIsSubmitting(true);
    try {
      const res = await createRecoveryTokenApi({ email });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setIssuedRecovery(res.data ?? { email });
      if (res.data?.token) {
        setRecoveryTokenInput(res.data.token);
      }
      setSuccessMsg(res.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    if (newResetPassword.length < 6) {
      setErrorMsg('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await confirmPasswordResetApi({
        email,
        token: recoveryTokenInput,
        newPassword: newResetPassword,
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setNewResetPassword('');
      setRecoveryTokenInput('');
      setIssuedRecovery(null);
      setMode('login');
      setSuccessMsg(res.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-110px)] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-2xl border border-[var(--olmo-border)] bg-[var(--olmo-surface)] shadow-xl overflow-hidden">
        <div className="px-6 pt-7 pb-5 border-b border-[var(--olmo-border)] bg-[var(--olmo-surface-subtle)] flex flex-col items-center text-center">
          <div className="h-16 px-4 py-2 rounded-xl bg-white border border-stone-200 shadow-xs flex items-center justify-center mb-4">
            <img
              src={logoSrc}
              alt={mainLogo?.name || 'OLMO'}
              className="max-h-11 w-auto object-contain"
            />
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-stone-500">
            <ShieldCheck className="w-3.5 h-3.5 text-stone-700" />
            ACCESO AL SISTEMA
          </span>
          <h2 className="mt-1 text-lg font-bold text-[var(--olmo-text)]">
            {isAuthenticated
              ? 'Sesión Activa — OLMO APP'
              : mode === 'login'
                ? 'Iniciar Sesión'
                : mode === 'register'
                  ? 'Crear Usuario'
                  : 'Recuperar Contraseña'}
          </h2>
          <p className="mt-1 text-xs text-[var(--olmo-text-muted)] w-full max-w-xs leading-snug">
            {isAuthenticated
              ? 'Tu cuenta está verificada con el servicio de seguridad de OLMO.'
              : mode === 'login'
                ? 'Ingresa con tu correo autorizado y contraseña para acceder a OLMO APP.'
                : mode === 'register'
                  ? 'Registra un correo autorizado. Quedará pendiente hasta que Josué o OLMO aprueben tu ingreso.'
                  : 'Genera un token temporal y actualiza tu contraseña.'}
          </p>
        </div>

        {isAuthenticated ? (
          <div className="p-6 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 space-y-1">
                <p className="font-bold">
                  {activeSession?.nombre || 'Usuario'} (
                  {activeSession?.role === 'admin' ? 'Administrador' : 'Equipo'})
                </p>
                {activeSession?.email && (
                  <p className="font-mono text-[11px] text-emerald-800">
                    {activeSession.email}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateSection('editor')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 transition-colors cursor-pointer"
              >
                <span>Ir a PROFORMAS</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('tools')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-xs font-semibold hover:bg-stone-100 transition-colors cursor-pointer"
              >
                <span>Ir a INICIO</span>
              </button>
            </div>

            <div className="pt-2 border-t border-[var(--olmo-border)]">
              <button
                type="button"
                onClick={onLogoutLock}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-red-300 bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Cerrar sesión / Bloquear aplicación</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 space-y-4">
            {/* Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-stone-200 bg-stone-100 p-1">
              {(
                [
                  { id: 'login', label: 'Ingresar' },
                  { id: 'register', label: 'Crear usuario' },
                  { id: 'recovery', label: 'Recuperar' },
                ] as Array<{ id: AuthMode; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchMode(tab.id)}
                  className={`rounded-lg py-1.5 text-[11px] font-bold transition-colors cursor-pointer ${
                    mode === tab.id
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {errorMsg}
              </div>
            )}

            {successMsg && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {successMsg}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="olmo-auth-email"
                    className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1"
                  >
                    Correo electrónico
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="olmo-auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="nombre@olmodesigns.com"
                      autoComplete="email"
                      className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="olmo-auth-password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1"
                  >
                    Contraseña
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="olmo-auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errorMsg) setErrorMsg(null);
                      }}
                      placeholder="Ingresa tu contraseña"
                      autoComplete="current-password"
                      className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-stone-500 hover:text-stone-800 cursor-pointer"
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <label className="flex items-center gap-2 text-stone-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberEmail}
                      onChange={(e) => setRememberEmail(e.target.checked)}
                      className="rounded border-stone-400 text-stone-900 focus:ring-stone-800"
                    />
                    <span>Recordar correo</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('recovery')}
                    className="font-semibold text-[#8C5A32] hover:underline cursor-pointer"
                  >
                    ¿Olvidaste tu clave?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-bold uppercase tracking-wider hover:bg-stone-800 disabled:opacity-60 transition-colors shadow-xs cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" />
                  )}
                  <span>{isSubmitting ? 'Verificando...' : 'Iniciar sesión'}</span>
                </button>
              </form>
            )}

            {mode === 'register' && (
              <form onSubmit={(e) => void handleRegisterSubmit(e)} className="space-y-3.5">
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] leading-snug text-amber-900">
                  Los usuarios nuevos quedan en estado <strong>pendiente</strong> hasta que{' '}
                  <strong>Josué</strong> (josue.mora@olmodesigns.com) o{' '}
                  <strong>OLMO</strong> (olmo.designs@gmail.com) aprueben su ingreso.
                </div>

                <div>
                  <label
                    htmlFor="olmo-reg-name"
                    className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1"
                  >
                    Nombre
                  </label>
                  <input
                    id="olmo-reg-name"
                    type="text"
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                    placeholder="Ej: Ana"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label
                    htmlFor="olmo-reg-email"
                    className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1"
                  >
                    Correo autorizado
                  </label>
                  <input
                    id="olmo-reg-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="usuario@olmodesigns.com"
                    autoComplete="email"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label
                    htmlFor="olmo-reg-password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1"
                  >
                    Contraseña
                  </label>
                  <input
                    id="olmo-reg-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label
                    htmlFor="olmo-reg-password-confirm"
                    className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1"
                  >
                    Confirmar contraseña
                  </label>
                  <input
                    id="olmo-reg-password-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repite la contraseña"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-bold uppercase tracking-wider hover:bg-stone-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" />
                  )}
                  <span>{isSubmitting ? 'Registrando...' : 'Solicitar acceso'}</span>
                </button>
              </form>
            )}

            {mode === 'recovery' && (
              <div className="space-y-4">
                <form onSubmit={(e) => void handleRequestToken(e)} className="space-y-2.5">
                  <label
                    htmlFor="olmo-rec-email"
                    className="block text-[11px] font-bold uppercase tracking-wider text-stone-600"
                  >
                    1. Solicitar token temporal
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="olmo-rec-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="correo@olmodesigns.com"
                      className="min-w-0 flex-1 px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                    />
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-stone-800 bg-stone-900 px-3 py-2 text-[11px] font-bold text-white hover:bg-stone-800 disabled:opacity-60 cursor-pointer"
                    >
                      {isSubmitting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <KeyRound className="w-3.5 h-3.5" />
                      )}
                      <span>Generar</span>
                    </button>
                  </div>
                </form>

                {issuedRecovery && (issuedRecovery.token || issuedRecovery.recoveryUrl) && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 space-y-2 text-[11px] text-sky-950">
                    <p className="font-semibold">
                      Sin envío automático de correo activo aún. Usa este token/enlace temporal:
                    </p>
                    {issuedRecovery.token && (
                      <div className="flex items-center gap-2">
                        <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1 font-mono text-[11px] border border-sky-200">
                          {issuedRecovery.token}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopy('rec-tok', issuedRecovery.token!)}
                          className="rounded border border-sky-300 bg-white p-1.5 text-sky-800 hover:bg-sky-100 cursor-pointer"
                          aria-label="Copiar token"
                        >
                          {copiedKey === 'rec-tok' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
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
                            className="min-w-0 flex-1 truncate underline font-mono text-[10.5px] text-sky-800"
                          >
                            {issuedRecovery.recoveryUrl}
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy('rec-url', issuedRecovery.recoveryUrl!)
                            }
                            className="rounded border border-sky-300 bg-white p-1.5 text-sky-800 hover:bg-sky-100 cursor-pointer"
                            aria-label="Copiar enlace de recuperación"
                          >
                            {copiedKey === 'rec-url' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      )}
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleConfirmReset(e)}
                  className="space-y-2.5 border-t border-stone-200 pt-3"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wider text-stone-600">
                    2. Confirmar nueva contraseña
                  </p>
                  <input
                    type="text"
                    required
                    value={recoveryTokenInput}
                    onChange={(e) => setRecoveryTokenInput(e.target.value)}
                    placeholder="Pega aquí el token temporal"
                    className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newResetPassword}
                    onChange={(e) => setNewResetPassword(e.target.value)}
                    placeholder="Nueva contraseña (mín. 6 caracteres)"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                  />
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#8C5A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#734725] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {isSubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    <span>Actualizar contraseña</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
