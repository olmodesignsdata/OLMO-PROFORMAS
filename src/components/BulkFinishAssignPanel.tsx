import { Palette } from 'lucide-react';
import { useState } from 'react';
import {
  buildDriveThumbnailUrl,
  DriveFolderImageEntry,
} from '../utils/driveFolderImages';

export type BulkFinishScope = 'all' | 'has_finish_text' | 'selected';

interface BulkFinishAssignPanelProps {
  totalCount: number;
  selectedCount: number;
  withFinishTextCount: number;
  driveEntries?: DriveFolderImageEntry[];
  onApply: (params: {
    acabado: string;
    acabadoImagen: string;
    scope: BulkFinishScope;
  }) => void;
  title?: string;
}

export function BulkFinishAssignPanel({
  totalCount,
  selectedCount,
  withFinishTextCount,
  driveEntries = [],
  onApply,
  title = 'Asignar Acabado',
}: BulkFinishAssignPanelProps) {
  const [finishName, setFinishName] = useState('');
  const [finishImgInput, setFinishImgInput] = useState('');
  const [scope, setScope] = useState<BulkFinishScope>('has_finish_text');

  const resolvedPreviewUrl = buildDriveThumbnailUrl(finishImgInput, 400);

  const handleApply = () => {
    const cleanName = finishName.trim();
    const cleanImg = buildDriveThumbnailUrl(finishImgInput, 400);
    if (!cleanName && !cleanImg) return;
    onApply({
      acabado: cleanName,
      acabadoImagen: cleanImg,
      scope,
    });
  };

  const canApply =
    (Boolean(finishName.trim()) || Boolean(resolvedPreviewUrl)) &&
    (scope === 'all'
      ? totalCount > 0
      : scope === 'has_finish_text'
        ? withFinishTextCount > 0
        : selectedCount > 0);

  return (
    <div className="space-y-2.5 rounded-md border border-zinc-200 bg-zinc-50/80 px-3.5 py-2.5 text-xs dark:border-zinc-700 dark:bg-zinc-800/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-zinc-800 dark:text-zinc-200">
          <Palette className="h-3.5 w-3.5 text-[#3F4D36] dark:text-[#9AB089]" aria-hidden="true" />
          <span>{title}</span>
        </div>
        {resolvedPreviewUrl && (
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300">
            <img
              src={resolvedPreviewUrl}
              alt={finishName || 'Muestra acabado'}
              className="h-6 w-6 rounded border border-zinc-300 bg-white object-cover dark:border-zinc-600"
            />
            <span>Vista previa Drive</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-12">
        <input
          type="text"
          value={finishName}
          onChange={(e) => setFinishName(e.target.value)}
          placeholder="Nombre acabado (ej. Satin Nickel)"
          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#3F4D36] focus:outline-none lg:col-span-3 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        />

        <input
          type="text"
          value={finishImgInput}
          onChange={(e) => setFinishImgInput(e.target.value)}
          placeholder="Enlace o ID de imagen en Google Drive (opcional)"
          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#3F4D36] focus:outline-none lg:col-span-4 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        />

        <select
          value={scope}
          onChange={(e) => setScope(e.target.value as BulkFinishScope)}
          aria-label="Alcance de aplicación del acabado"
          className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs text-zinc-900 focus:border-[#3F4D36] focus:outline-none lg:col-span-3 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        >
          <option value="all">Aplicar a toda la tabla ({totalCount})</option>
          <option value="has_finish_text">
            Solo filas con texto de acabado — ignorar rough-ins ({withFinishTextCount})
          </option>
          <option value="selected">
            Aplicar a filas seleccionadas ({selectedCount})
          </option>
        </select>

        <button
          type="button"
          disabled={!canApply}
          onClick={handleApply}
          className="rounded-md bg-[#3F4D36] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#313c2a] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer lg:col-span-2 dark:bg-[#9AB089] dark:text-zinc-950"
        >
          Aplicar
        </button>
      </div>

      {driveEntries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Desde carpeta Drive:
          </span>
          <select
            defaultValue=""
            onChange={(e) => {
              const selectedUrl = e.target.value;
              if (!selectedUrl) return;
              const entry = driveEntries.find((en) => en.url === selectedUrl);
              if (entry) {
                setFinishImgInput(entry.url);
                if (!finishName.trim()) {
                  setFinishName(entry.name.replace(/\.[^/.]+$/, '').trim());
                }
              }
              e.target.value = '';
            }}
            aria-label="Seleccionar imagen de acabado desde la carpeta vinculada de Drive"
            className="max-w-xs rounded border border-zinc-300 bg-white px-2 py-1 text-[11px] text-zinc-800 focus:border-[#3F4D36] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            <option value="">Elegir archivo (ej. Satin Nickel.png)...</option>
            {driveEntries.map((entry) => (
              <option key={entry.fileId || entry.key} value={entry.url}>
                {entry.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
