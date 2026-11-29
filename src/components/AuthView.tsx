import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { DEFAULT_OLMO_MAIN_LOGO } from '../data/defaults';
import { AppSection, LogoAsset } from '../types/proforma';

interface AuthViewProps {
  mainLogo: LogoAsset | null;
  isAuthenticated: boolean;
  rememberOnDevice: boolean;
  onLoginSuccess: (rememberOnDevice: boolean) => void;
  onLogoutLock: () => void;
  onNavigateSection: (section: AppSection) => void;
}

const FIXED_USERNAME = 'OLMO';
const VALID_PASSWORD = 'olmo1234';

export const AuthView: React.FC<AuthViewProps> = ({
  mainLogo,
  isAuthenticated,
  rememberOnDevice,
  onLoginSuccess,
  onLogoutLock,
  onNavigateSection,
}) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(rememberOnDevice);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const logoSrc = mainLogo?.dataUrl?.trim()
    ? mainLogo.dataUrl
    : DEFAULT_OLMO_MAIN_LOGO.dataUrl;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== VALID_PASSWORD) {
      setErrorMsg('Contraseña incorrecta. Verifica tus credenciales e intenta de nuevo.');
      return;
    }
    setErrorMsg(null);
    setPassword('');
    onLoginSuccess(keepSignedIn);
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
              ? 'Sesión Activa — OLMO Proformas'
              : 'Inicio de Sesión Requerido'}
          </h2>
          <p className="mt-1 text-xs text-[var(--olmo-text-muted)] max-w-xs">
            {isAuthenticated
              ? 'El acceso está desbloqueado. Puedes trabajar en las proformas o bloquear el sistema cuando lo necesites.'
              : 'Ingresa la contraseña de acceso autorizada para habilitar Proformas, Clientes, Historial y Seguimiento.'}
          </p>
        </div>

        {isAuthenticated ? (
          <div className="p-6 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 space-y-1">
                <p className="font-bold">Usuario autenticado: {FIXED_USERNAME}</p>
                <p className="text-emerald-800">
                  {rememberOnDevice
                    ? 'Sesión persistente activa siempre en este equipo (permanece iniciada tras reiniciar el navegador o equipo hasta cerrar sesión).'
                    : 'Sesión temporal activa únicamente durante esta sesión del navegador.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateSection('editor')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 transition-colors"
              >
                <span>Ir a PROFORMAS</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('dashboard')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-stone-300 bg-white text-stone-800 text-xs font-semibold hover:bg-stone-100 transition-colors"
              >
                <span>Ir a SEGUIMIENTO</span>
              </button>
            </div>

            <div className="pt-2 border-t border-[var(--olmo-border)]">
              <button
                type="button"
                onClick={onLogoutLock}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-red-300 bg-red-50 text-red-700 text-xs font-bold hover:bg-red-100 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Cerrar sesión / Bloquear aplicación</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <div>
              <label
                htmlFor="olmo-auth-user"
                className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1.5"
              >
                Usuario
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="olmo-auth-user"
                  type="text"
                  value={FIXED_USERNAME}
                  readOnly
                  tabIndex={-1}
                  className="w-full pl-9 pr-20 py-2.5 text-sm font-bold tracking-wider rounded-lg border border-stone-300 bg-stone-100 text-stone-700 cursor-not-allowed select-none"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-stone-200 text-stone-600">
                  Fijo
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="olmo-auth-password"
                className="block text-[11px] font-bold uppercase tracking-wider text-stone-600 mb-1.5"
              >
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="olmo-auth-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Ingresa la contraseña"
                  autoFocus
                  autoComplete="current-password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-stone-300 bg-white text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-800"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-stone-500 hover:text-stone-800"
                  title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2.5 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={keepSignedIn}
                onChange={(e) => setKeepSignedIn(e.target.checked)}
                className="mt-0.5 rounded border-stone-400 text-stone-900 focus:ring-stone-800"
              />
              <span className="text-xs text-stone-700 leading-snug">
                <strong className="font-semibold text-stone-900">
                  Mantener sesión activa siempre en este equipo
                </strong>
                <span className="block text-[11px] text-stone-500 mt-0.5">
                  Si marcas esta opción, la sesión seguirá abierta aunque cierres o reinicies el navegador o el equipo.
                </span>
              </span>
            </label>

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white text-xs font-bold uppercase tracking-wider hover:bg-stone-800 transition-colors shadow-xs"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Iniciar sesión</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
