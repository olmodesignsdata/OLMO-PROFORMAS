import React, { useRef, useState } from 'react';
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
const LOGIN_HERO_IMAGE_KEY = 'olmo_login_hero_image_v1';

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

function loadHeroImage(): string | null {
  try {
    const val = window.localStorage.getItem(LOGIN_HERO_IMAGE_KEY);
    return val && val.startsWith('data:image/') ? val : null;
  } catch {
    return null;
  }
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Archivo de imagen no válido.'));
      img.onload = () => {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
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

  const [heroImage, setHeroImage] = useState<string | null>(() => loadHeroImage());
  const heroInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleUploadHeroImage = async (file: File) => {
    try {
      const dataUrl = await compressImageToDataUrl(file);
      try {
        window.localStorage.setItem(LOGIN_HERO_IMAGE_KEY, dataUrl);
      } catch {
        setErrorMsg('La imagen es demasiado grande para guardarla localmente.');
        return;
      }
      setHeroImage(dataUrl);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cargar la foto.');
    }
  };

  const handleRemoveHeroImage = () => {
    try {
      window.localStorage.removeItem(LOGIN_HERO_IMAGE_KEY);
    } catch {
      // ignore
    }
    setHeroImage(null);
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
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const res = await loginWithSecurityApi(normalizedEmail, password);
      if (!res.ok || !res.data) {
        setErrorMsg(res.message);
        return;
      }
      saveRememberedEmail(res.data.email.trim().toLowerCase(), rememberEmail);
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
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const res = await registerWithSecurityApi({
        email: normalizedEmail,
        password,
        nombre: nombre.trim(),
      });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      saveRememberedEmail(normalizedEmail, true);
      setPassword('');
      setConfirmPassword('');
      setSuccessMsg(
        res.message ||
          'Solicitud registrada. Tu cuenta queda pendiente de aprobación.'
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
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const res = await createRecoveryTokenApi({ email: normalizedEmail });
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setIssuedRecovery(res.data ?? { email: normalizedEmail });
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
    const normalizedEmail = email.trim().toLowerCase();
    try {
      const res = await confirmPasswordResetApi({
        email: normalizedEmail,
        token: recoveryTokenInput.trim(),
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

  const inputClass =
    'w-full rounded-md border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#3F4D36] focus:outline-none focus:ring-1 focus:ring-[#3F4D36]';

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-white text-zinc-900">
      {/* Mitad izquierda: textura gris clara mate por defecto o fotografía de cocina OLMO */}
      <div className="olmo-login-gray-texture relative hidden lg:flex min-h-screen overflow-hidden items-end justify-start border-r border-zinc-200/80">
        {heroImage && (
          <img
            src={heroImage}
            alt="Cocina OLMO"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}

        <input
          ref={heroInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void handleUploadHeroImage(file);
          }}
        />

        <div className="relative z-20 m-6 flex items-center gap-2">
          <button
            type="button"
            onClick={() => heroInputRef.current?.click()}
            className="rounded-md border border-zinc-300/90 bg-white/95 px-3 py-1.5 text-xs font-medium text-zinc-800 shadow-xs backdrop-blur-xs hover:bg-white cursor-pointer"
          >
            {heroImage ? 'Cambiar foto' : 'Subir foto de cocina'}
          </button>
          {heroImage && (
            <button
              type="button"
              onClick={handleRemoveHeroImage}
              className="rounded-md border border-red-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-red-700 shadow-xs backdrop-blur-xs hover:bg-white cursor-pointer"
            >
              Quitar
            </button>
          )}
        </div>
      </div>

      {/* Mitad derecha: logo y formulario directamente sobre fondo blanco */}
      <div className="flex min-h-screen items-center justify-center bg-white px-6 py-12 sm:px-12">
        <div className="w-full max-w-sm space-y-7">
          <div>
            <img
              src={logoSrc}
              alt={mainLogo?.name || 'OLMO'}
              className="h-11 w-auto object-contain"
            />
          </div>

          {isAuthenticated ? (
            <div className="space-y-5">
              <div className="text-sm text-zinc-800 space-y-0.5">
                <p className="font-semibold">
                  {activeSession?.nombre || 'Usuario'}
                </p>
                {activeSession?.email && (
                  <p className="text-xs text-zinc-500">{activeSession.email}</p>
                )}
              </div>

              <div className="flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigateSection('history')}
                  className="w-full rounded-md bg-[#3F4D36] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#313c2a] transition-colors cursor-pointer"
                >
                  Ir a Proformas
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSection('tools')}
                  className="w-full rounded-md border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 hover:bg-zinc-50 transition-colors cursor-pointer"
                >
                  Ir a Inicio
                </button>
                <button
                  type="button"
                  onClick={onLogoutLock}
                  className="w-full rounded-md border border-red-300 bg-white px-4 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                >
                  Cerrar sesión
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {errorMsg && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {errorMsg}
                </div>
              )}

              {successMsg && (
                <div className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-800">
                  {successMsg}
                </div>
              )}

              {mode === 'login' && (
                <form
                  onSubmit={(e) => void handleLoginSubmit(e)}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="olmo-auth-email"
                      className="block text-sm font-medium text-zinc-800"
                    >
                      Correo electrónico
                    </label>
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
                      className={inputClass}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="olmo-auth-password"
                        className="block text-sm font-medium text-zinc-800"
                      >
                        Contraseña
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="text-xs text-zinc-500 hover:text-zinc-900 cursor-pointer"
                      >
                        {showPassword ? 'Ocultar' : 'Mostrar'}
                      </button>
                    </div>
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
                      className={inputClass}
                    />
                  </div>

                  <label className="flex items-center gap-2 text-xs text-zinc-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberEmail}
                      onChange={(e) => setRememberEmail(e.target.checked)}
                      className="rounded border-zinc-400 text-[#3F4D36] focus:ring-[#3F4D36]"
                    />
                    <span>Recordar correo</span>
                  </label>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full rounded-md bg-[#3F4D36] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#313c2a] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {isSubmitting ? 'Entrando...' : 'Entrar'}
                  </button>

                  <div className="flex items-center justify-between pt-2 text-xs text-zinc-500">
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="hover:text-zinc-900 hover:underline cursor-pointer"
                    >
                      Crear usuario
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('recovery')}
                      className="hover:text-zinc-900 hover:underline cursor-pointer"
                    >
                      Olvidé mi contraseña
                    </button>
                  </div>
                </form>
              )}

              {mode === 'register' && (
                <form
                  onSubmit={(e) => void handleRegisterSubmit(e)}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="olmo-reg-name"
                      className="block text-sm font-medium text-zinc-800"
                    >
                      Nombre
                    </label>
                    <input
                      id="olmo-reg-name"
                      type="text"
                      value={nombre}
                      onChange={(e) => setNombre(e.target.value)}
                      placeholder="Nombre completo"
                      className={inputClass}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="olmo-reg-email"
                      className="block text-sm font-medium text-zinc-800"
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
                      className={inputClass}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="olmo-reg-password"
                      className="block text-sm font-medium text-zinc-800"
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
                      className={inputClass}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="olmo-reg-password-confirm"
                      className="block text-sm font-medium text-zinc-800"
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
                      className={inputClass}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full rounded-md bg-[#3F4D36] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#313c2a] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {isSubmitting ? 'Registrando...' : 'Solicitar acceso'}
                  </button>

                  <div className="pt-2 text-xs text-zinc-500">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="hover:text-zinc-900 hover:underline cursor-pointer"
                    >
                      Volver a iniciar sesión
                    </button>
                  </div>
                </form>
              )}

              {mode === 'recovery' && (
                <div className="space-y-5">
                  <form
                    onSubmit={(e) => void handleRequestToken(e)}
                    className="space-y-2.5"
                  >
                    <label
                      htmlFor="olmo-rec-email"
                      className="block text-sm font-medium text-zinc-800"
                    >
                      Correo electrónico
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="olmo-rec-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="correo@olmodesigns.com"
                        className={`min-w-0 flex-1 ${inputClass}`}
                      />
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="shrink-0 rounded-md bg-[#3F4D36] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#313c2a] disabled:opacity-60 cursor-pointer"
                      >
                        {isSubmitting ? '...' : 'Generar'}
                      </button>
                    </div>
                  </form>

                  {issuedRecovery && (issuedRecovery.token || issuedRecovery.recoveryUrl) && (
                    <div className="space-y-2 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-800">
                      {issuedRecovery.token && (
                        <div className="flex items-center gap-2">
                          <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1 text-xs border border-zinc-200">
                            {issuedRecovery.token}
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopy('rec-tok', issuedRecovery.token!)}
                            className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs hover:bg-zinc-100 cursor-pointer"
                          >
                            {copiedKey === 'rec-tok' ? 'Copiado' : 'Copiar'}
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
                              className="min-w-0 flex-1 truncate underline text-[#3F4D36]"
                            >
                              {issuedRecovery.recoveryUrl}
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopy('rec-url', issuedRecovery.recoveryUrl!)
                              }
                              className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs hover:bg-zinc-100 cursor-pointer"
                            >
                              {copiedKey === 'rec-url' ? 'Copiado' : 'Copiar'}
                            </button>
                          </div>
                        )}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleConfirmReset(e)}
                    className="space-y-3 border-t border-zinc-200 pt-4"
                  >
                    <input
                      type="text"
                      required
                      value={recoveryTokenInput}
                      onChange={(e) => setRecoveryTokenInput(e.target.value)}
                      placeholder="Token temporal"
                      className={inputClass}
                    />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                      placeholder="Nueva contraseña (mín. 6 caracteres)"
                      autoComplete="new-password"
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full rounded-md bg-[#3F4D36] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#313c2a] disabled:opacity-60 transition-colors cursor-pointer"
                    >
                      {isSubmitting ? 'Guardando...' : 'Actualizar contraseña'}
                    </button>
                  </form>

                  <div className="pt-1 text-xs text-zinc-500">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="hover:text-zinc-900 hover:underline cursor-pointer"
                    >
                      Volver a iniciar sesión
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
