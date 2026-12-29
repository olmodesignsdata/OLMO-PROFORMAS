import { Check, Image as ImageIcon, Layers, PlusCircle, Unlink } from 'lucide-react';
import { ModuloIconId } from '../types/proforma';
import {
  CostoFamiliaOption,
  generateFamiliaId,
} from '../utils/costoModulacionCloudSync';
import { ResilientImage } from './ResilientImage';

export type FamiliaPickerMode = 'none' | 'existing' | 'new';

export interface FamiliaPickerValue {
  mode: FamiliaPickerMode;
  selectedFamiliaId: string;
  newNombre: string;
  newImagenUrl: string;
}

export interface DriveFolderImageOption {
  id: string;
  name: string;
  url: string;
}

export function resolveFamiliaFromPicker(
  value: FamiliaPickerValue,
  existingFamilias: CostoFamiliaOption[]
):
  | {
      ok: true;
      familiaId?: string;
      familiaNombre?: string;
      familiaImagenUrl?: string;
      familiaIcono?: ModuloIconId;
    }
  | { ok: false; error: string } {
  if (value.mode === 'none') {
    return {
      ok: true,
      familiaId: undefined,
      familiaNombre: undefined,
      familiaImagenUrl: undefined,
      familiaIcono: undefined,
    };
  }
  if (value.mode === 'existing') {
    const found = existingFamilias.find(
      (f) => f.familiaId === value.selectedFamiliaId
    );
    if (!found) {
      return {
        ok: false,
        error: 'Selecciona una familia existente o elige crear una nueva.',
      };
    }
    return {
      ok: true,
      familiaId: found.familiaId,
      familiaNombre: found.familiaNombre,
      familiaImagenUrl: found.familiaImagenUrl,
      familiaIcono: found.familiaIcono,
    };
  }
  const cleanName = value.newNombre.trim();
  if (!cleanName) {
    return {
      ok: false,
      error: 'Escribe el nombre exacto de la nueva familia.',
    };
  }
  // If user typed a name matching an existing family (case-insensitive), reuse its ID cleanly
  const matchedExisting = existingFamilias.find(
    (f) => f.familiaNombre.trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (matchedExisting) {
    return {
      ok: true,
      familiaId: matchedExisting.familiaId,
      familiaNombre: matchedExisting.familiaNombre,
      familiaImagenUrl:
        value.newImagenUrl.trim() || matchedExisting.familiaImagenUrl,
      familiaIcono: matchedExisting.familiaIcono,
    };
  }
  return {
    ok: true,
    familiaId: generateFamiliaId(cleanName),
    familiaNombre: cleanName,
    familiaImagenUrl: value.newImagenUrl.trim() || undefined,
    familiaIcono: undefined,
  };
}

interface CostoFamiliaPickerSectionProps {
  value: FamiliaPickerValue;
  onChange: (next: FamiliaPickerValue) => void;
  existingFamilias: CostoFamiliaOption[];
  currentModuleImageUrl?: string;
  driveFolderImages?: DriveFolderImageOption[];
  highlight?: boolean;
}

export function CostoFamiliaPickerSection({
  value,
  onChange,
  existingFamilias,
  currentModuleImageUrl,
  driveFolderImages = [],
  highlight = false,
}: CostoFamiliaPickerSectionProps) {
  const imageOptions: Array<{ key: string; label: string; url: string }> = [];
  const seenUrls = new Set<string>();

  if (currentModuleImageUrl?.trim()) {
    const clean = currentModuleImageUrl.trim();
    seenUrls.add(clean);
    imageOptions.push({
      key: 'module-current',
      label: 'Imagen del módulo',
      url: clean,
    });
  }
  driveFolderImages.forEach((img) => {
    const clean = img.url.trim();
    if (!clean || seenUrls.has(clean)) return;
    seenUrls.add(clean);
    imageOptions.push({
      key: `drive-${img.id}`,
      label: img.name,
      url: clean,
    });
  });

  const handleModeChange = (mode: FamiliaPickerMode) => {
    if (mode === 'existing') {
      onChange({
        ...value,
        mode,
        selectedFamiliaId:
          value.selectedFamiliaId || existingFamilias[0]?.familiaId || '',
      });
      return;
    }
    if (mode === 'new') {
      onChange({
        ...value,
        mode,
        newImagenUrl: value.newImagenUrl || currentModuleImageUrl || imageOptions[0]?.url || '',
      });
      return;
    }
    onChange({ ...value, mode });
  };

  return (
    <div
      className={`rounded-xl border p-3.5 space-y-3 ${
        highlight
          ? 'border-cyan-300/90 bg-cyan-50/45 dark:border-cyan-800/70 dark:bg-cyan-950/20'
          : 'border-[#E5E4DF] bg-[#FAF9F6] dark:border-zinc-800 dark:bg-zinc-800/40'
      }`}
    >
      <div className="flex items-start gap-2">
        <Layers className="mt-0.5 h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" />
        <div>
          <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
            ¿Quieres agrupar este módulo en una familia?
          </p>
          <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
            La agrupación se guarda en <span className="font-mono">Modulo_JSON</span> y se sincroniza igual en cualquier computadora.
          </p>
        </div>
      </div>

      {/* 3 explicit options */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => handleModeChange('existing')}
          disabled={existingFamilias.length === 0}
          className={`flex items-start gap-2 rounded-lg border p-2.5 text-left text-xs transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            value.mode === 'existing'
              ? 'border-cyan-600 bg-white ring-1 ring-cyan-600/30 dark:border-cyan-400 dark:bg-zinc-900'
              : 'border-[#DCDAD3] bg-white/80 hover:border-cyan-400/70 dark:border-zinc-700 dark:bg-zinc-900/60'
          }`}
        >
          <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-300" />
          <div className="min-w-0">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              Sí — Familia existente
            </p>
            <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              {existingFamilias.length > 0
                ? `${existingFamilias.length} disponible(s)`
                : 'Aún no hay familias'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleModeChange('new')}
          className={`flex items-start gap-2 rounded-lg border p-2.5 text-left text-xs transition-colors cursor-pointer ${
            value.mode === 'new'
              ? 'border-cyan-600 bg-white ring-1 ring-cyan-600/30 dark:border-cyan-400 dark:bg-zinc-900'
              : 'border-[#DCDAD3] bg-white/80 hover:border-cyan-400/70 dark:border-zinc-700 dark:bg-zinc-900/60'
          }`}
        >
          <PlusCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-700 dark:text-cyan-300" />
          <div className="min-w-0">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              Sí — Crear nueva familia
            </p>
            <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Asigna nombre e imagen
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleModeChange('none')}
          className={`flex items-start gap-2 rounded-lg border p-2.5 text-left text-xs transition-colors cursor-pointer ${
            value.mode === 'none'
              ? 'border-cyan-600 bg-white ring-1 ring-cyan-600/30 dark:border-cyan-400 dark:bg-zinc-900'
              : 'border-[#DCDAD3] bg-white/80 hover:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900/60'
          }`}
        >
          <Unlink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
          <div className="min-w-0">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              No — Independiente
            </p>
            <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Sin agrupar en familia
            </p>
          </div>
        </button>
      </div>

      {/* Existing family selector */}
      {value.mode === 'existing' && existingFamilias.length > 0 && (
        <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-lg border border-[#E5E4DF] bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900">
          {existingFamilias.map((fam) => {
            const active = value.selectedFamiliaId === fam.familiaId;
            return (
              <button
                key={fam.familiaId}
                type="button"
                onClick={() =>
                  onChange({ ...value, selectedFamiliaId: fam.familiaId })
                }
                className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-cyan-600 bg-cyan-50/60 dark:border-cyan-400 dark:bg-cyan-950/30'
                    : 'border-transparent hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#E5E4DF] bg-[#FAF9F6] dark:border-zinc-700 dark:bg-zinc-950">
                  {fam.familiaImagenUrl ? (
                    <ResilientImage
                      src={fam.familiaImagenUrl}
                      alt={fam.familiaNombre}
                      className="h-full w-full object-contain"
                      fallback={<ImageIcon className="h-4 w-4 text-zinc-300" />}
                    />
                  ) : (
                    <Layers className="h-4 w-4 text-cyan-600/70" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                    {fam.familiaNombre}
                  </p>
                  <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                    {fam.count} módulo{fam.count === 1 ? '' : 's'}
                  </p>
                </div>
                {active && (
                  <Check className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* New family creator */}
      {value.mode === 'new' && (
        <div className="space-y-2.5 rounded-lg border border-[#E5E4DF] bg-white p-3 dark:border-zinc-700 dark:bg-zinc-900">
          <div>
            <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
              Nombre exacto de la familia *
            </label>
            <input
              type="text"
              value={value.newNombre}
              onChange={(e) =>
                onChange({ ...value, newNombre: e.target.value })
              }
              placeholder="Ej. Mueble bajo - A.75 H.78 - 1 puerta"
              className="w-full rounded-lg border border-[#DCDAD3] bg-white px-3 py-2 text-xs text-zinc-900 focus:border-cyan-700 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          {imageOptions.length > 0 && (
            <div>
              <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
                Imagen de la familia
              </p>
              <div className="flex flex-wrap gap-2">
                {imageOptions.map((opt) => {
                  const active = value.newImagenUrl === opt.url;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() =>
                        onChange({ ...value, newImagenUrl: opt.url })
                      }
                      className={`flex items-center gap-2 rounded-lg border p-1.5 pr-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-cyan-600 bg-cyan-50/70 dark:border-cyan-400 dark:bg-cyan-950/30'
                          : 'border-[#DCDAD3] bg-white hover:border-cyan-400/70 dark:border-zinc-700 dark:bg-zinc-950'
                      }`}
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded bg-[#FAF9F6] dark:bg-zinc-900">
                        <ResilientImage
                          src={opt.url}
                          alt={opt.label}
                          className="h-full w-full object-contain"
                          fallback={
                            <ImageIcon className="h-4 w-4 text-zinc-300" />
                          }
                        />
                      </div>
                      <span className="max-w-[130px] truncate text-[10.5px] font-medium text-zinc-700 dark:text-zinc-200">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onChange({ ...value, newImagenUrl: '' })}
                  className={`rounded-lg border px-2.5 py-2 text-[10.5px] font-medium cursor-pointer ${
                    !value.newImagenUrl
                      ? 'border-cyan-600 bg-cyan-50/70 text-cyan-800 dark:border-cyan-400 dark:bg-cyan-950/30 dark:text-cyan-200'
                      : 'border-[#DCDAD3] bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300'
                  }`}
                >
                  Sin imagen
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
