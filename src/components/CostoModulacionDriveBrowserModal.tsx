import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CostoModuloRecord } from '../types/proforma';
import {
  browseCostoModulacionDrive,
  BrowseCostoDriveResult,
  CostoDriveFileItem,
  parseDriveCostoModulacionFile,
  parseDriveCostoModulacionFolder,
  ParsedDriveFolderResult,
} from '../utils/costoModulacionCloudSync';

import { ResilientImage } from './ResilientImage';

interface CostoModulacionDriveBrowserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (result: {
    modulos: CostoModuloRecord[];
    sourceFileName: string;
    folderImages: Array<{ id: string; name: string; url: string }>;
  }) => void;
  onImportedFolder?: (result: ParsedDriveFolderResult) => void;
}

function isDatabaseGoogleSheet(f: CostoDriveFileItem): boolean {
  return (
    f.mimeType.toLowerCase() === 'application/vnd.google-apps.spreadsheet' &&
    /^costo_modulacion$/i.test(f.name.trim())
  );
}

function isCsvFile(f: CostoDriveFileItem): boolean {
  const lower = f.name.toLowerCase();
  const mime = f.mimeType.toLowerCase();
  const kind = (f.kind ?? '').toLowerCase();
  return lower.endsWith('.csv') || mime.includes('csv') || kind === 'csv';
}

function isExcelFile(f: CostoDriveFileItem): boolean {
  const lower = f.name.toLowerCase();
  const mime = f.mimeType.toLowerCase();
  const kind = (f.kind ?? '').toLowerCase();
  return (
    !isDatabaseGoogleSheet(f) &&
    !isCsvFile(f) &&
    (lower.endsWith('.xlsx') ||
      lower.endsWith('.xls') ||
      kind === 'excel' ||
      mime.includes('spreadsheet') ||
      mime.includes('excel'))
  );
}

function isPdfFile(f: CostoDriveFileItem): boolean {
  const kind = (f.kind ?? '').toLowerCase();
  return (
    f.name.toLowerCase().endsWith('.pdf') ||
    f.mimeType.toLowerCase().includes('pdf') ||
    kind === 'pdf'
  );
}

function isImageFile(f: CostoDriveFileItem): boolean {
  const lower = f.name.toLowerCase();
  const kind = (f.kind ?? '').toLowerCase();
  return (
    kind === 'image' ||
    f.mimeType.toLowerCase().startsWith('image/') ||
    /\.(png|jpe?g|webp|gif)$/i.test(lower)
  );
}

function pickSiblingImageUrl(
  targetFile: CostoDriveFileItem,
  files: CostoDriveFileItem[]
): string | undefined {
  const images = files.filter(isImageFile);
  if (images.length === 0) return undefined;
  const baseName = targetFile.name.replace(/\.[^.]+$/, '').trim().toLowerCase();
  const matched =
    images.find(
      (img) =>
        img.name.replace(/\.[^.]+$/, '').trim().toLowerCase() === baseName
    ) ??
    images.find((img) =>
      baseName ? img.name.toLowerCase().includes(baseName) : false
    ) ??
    images[0];
  return (
    matched.thumbnailUrl ||
    `https://drive.google.com/thumbnail?id=${matched.id}&sz=w800`
  );
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CostoModulacionDriveBrowserModal({
  isOpen,
  onClose,
  onImported,
  onImportedFolder,
}: CostoModulacionDriveBrowserModalProps) {
  const [folderData, setFolderData] = useState<BrowseCostoDriveResult | null>(
    null
  );
  const [history, setHistory] = useState<Array<{ id: string; name: string }>>(
    []
  );
  const [isLoadingFolder, setIsLoadingFolder] = useState(false);
  const [parsingFileId, setParsingFileId] = useState<string | null>(null);
  const [parsingFolderId, setParsingFolderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFolder = useCallback(
    async (folderId?: string, mode: 'root' | 'push' | 'pop' | 'refresh' = 'root') => {
      setIsLoadingFolder(true);
      setError(null);
      try {
        const res = await browseCostoModulacionDrive(folderId);
        setFolderData(res);
        setHistory((prev) => {
          if (mode === 'root') {
            return [{ id: res.folderId, name: res.folderName }];
          }
          if (mode === 'push') {
            const existsIdx = prev.findIndex((item) => item.id === res.folderId);
            if (existsIdx >= 0) return prev.slice(0, existsIdx + 1);
            return [...prev, { id: res.folderId, name: res.folderName }];
          }
          if (mode === 'pop') {
            if (prev.length > 1) return prev.slice(0, -1);
            return [{ id: res.folderId, name: res.folderName }];
          }
          return prev;
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la carpeta de Google Drive.'
        );
      } finally {
        setIsLoadingFolder(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    setFolderData(null);
    setHistory([]);
    setParsingFileId(null);
    setParsingFolderId(null);
    setError(null);
    void loadFolder(undefined, 'root');
  }, [isOpen, loadFolder]);

  if (!isOpen) return null;

  const isBusy = Boolean(parsingFileId || parsingFolderId);
  const canGoBack =
    Boolean(folderData?.parentFolderId) || history.length > 1;

  const inferFallbackLinea = () => {
    const isRootName = (n?: string) =>
      !n || /^(costo_)?modulacion$/i.test(n.trim());
    return history.length >= 2 && !isRootName(history[1]?.name)
      ? history[1].name
      : !isRootName(folderData?.folderName)
        ? folderData?.folderName
        : undefined;
  };

  const handleGoBack = () => {
    if (isLoadingFolder || isBusy) return;
    if (folderData?.parentFolderId) {
      void loadFolder(folderData.parentFolderId, 'pop');
      return;
    }
    if (history.length > 1) {
      const target = history[history.length - 2];
      void loadFolder(target.id || undefined, 'pop');
    }
  };

  const handleImportFolder = async (folderId: string, folderName: string) => {
    if (isBusy || isLoadingFolder || !onImportedFolder) return;
    setParsingFolderId(folderId);
    setError(null);
    try {
      const parsed = await parseDriveCostoModulacionFolder({
        folderId,
        folderName,
        fallbackLinea: inferFallbackLinea(),
      });
      onImportedFolder(parsed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo escanear la carpeta seleccionada en Drive.'
      );
    } finally {
      setParsingFolderId(null);
    }
  };

  const handlePickFile = async (file: CostoDriveFileItem) => {
    if (isBusy || isLoadingFolder) return;
    if (!isExcelFile(file) && !isCsvFile(file) && !isPdfFile(file)) {
      setError('Selecciona un archivo Excel (.xlsx / .xls), CSV o PDF para importar.');
      return;
    }
    setParsingFileId(file.id);
    setError(null);
    try {
      const lineaCandidate = inferFallbackLinea();
      const siblingImg = pickSiblingImageUrl(file, folderData?.files ?? []);
      const folderImages = (folderData?.files ?? [])
        .filter(isImageFile)
        .map((img) => ({
          id: img.id,
          name: img.name,
          url:
            img.thumbnailUrl ||
            `https://drive.google.com/thumbnail?id=${img.id}&sz=w800`,
        }));
      const parsed = await parseDriveCostoModulacionFile({
        fileId: file.id,
        fileName: file.name,
        fallbackLinea: lineaCandidate,
        fallbackImageUrl: siblingImg,
      });
      onImported({ ...parsed, folderImages });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo leer el archivo seleccionado en Drive.'
      );
    } finally {
      setParsingFileId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="drive-browser-modal-title"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-zinc-900/50 p-3 backdrop-blur-[1px] sm:p-5 dark:bg-black/70"
    >
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#DCDAD3] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E4DF] bg-[#FAF9F6] px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900/80">
          <div className="min-w-0">
            <h2
              id="drive-browser-modal-title"
              className="flex items-center gap-2 font-display text-base font-bold text-zinc-900 dark:text-zinc-100"
            >
              <FolderOpen className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
              <span>Importar desde Google Drive</span>
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Navega <span className="font-mono">MODULACION</span> → líneas → subcarpetas para importar un archivo individual o toda una carpeta como familia en lote.
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Cerrar explorador de Drive"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-800 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEAE3] bg-white px-5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              disabled={!canGoBack || isLoadingFolder || isBusy}
              onClick={handleGoBack}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DCDAD3] bg-[#FAF9F6] px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Atrás</span>
            </button>
            <div className="flex min-w-0 items-center gap-1 overflow-x-auto text-xs font-medium text-zinc-600 dark:text-zinc-300">
              {history.length > 0 ? (
                history.map((crumb, idx) => (
                  <span key={`${crumb.id}-${idx}`} className="flex items-center gap-1 shrink-0">
                    {idx > 0 && <ChevronRight className="h-3 w-3 text-zinc-400" />}
                    <button
                      type="button"
                      disabled={isLoadingFolder || isBusy}
                      onClick={() => {
                        if (idx === history.length - 1) return;
                        void loadFolder(crumb.id || undefined, 'push');
                      }}
                      className={
                        idx === history.length - 1
                          ? 'font-mono font-bold text-zinc-900 dark:text-zinc-100'
                          : 'font-mono text-zinc-500 hover:text-[#8C5A32] hover:underline cursor-pointer'
                      }
                    >
                      {crumb.name}
                    </button>
                  </span>
                ))
              ) : (
                <span className="font-mono text-zinc-500">
                  {folderData?.folderName || 'Drive'}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {canGoBack && folderData?.folderId && onImportedFolder && (
              <button
                type="button"
                disabled={isLoadingFolder || isBusy}
                onClick={() =>
                  void handleImportFolder(
                    folderData.folderId,
                    folderData.folderName
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-600/40 bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-cyan-900 hover:bg-cyan-100 disabled:opacity-40 dark:border-cyan-500/40 dark:bg-cyan-950/60 dark:text-cyan-200 dark:hover:bg-cyan-900/60 cursor-pointer"
              >
                {parsingFolderId === folderData.folderId ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderPlus className="h-3.5 w-3.5" />
                )}
                <span>
                  {parsingFolderId === folderData.folderId
                    ? 'Escaneando...'
                    : 'Importar esta carpeta como familia'}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={isLoadingFolder || isBusy}
              onClick={() => void loadFolder(folderData?.folderId || undefined, 'refresh')}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingFolder ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-800/80 dark:bg-red-950/40 dark:text-red-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {isLoadingFolder ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-zinc-500">
              <Loader2 className="h-5 w-5 animate-spin text-[#8C5A32]" />
              <span>Leyendo carpeta en Google Drive...</span>
            </div>
          ) : !folderData || (folderData.folders.length === 0 && folderData.files.length === 0) ? (
            <div className="rounded-xl border border-dashed border-[#DCDAD3] px-4 py-12 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
              No se encontraron subcarpetas ni archivos en esta ubicación.
            </div>
          ) : (
            <div className="space-y-4">
              {folderData.folders.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                    Subcarpetas ({folderData.folders.length})
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {folderData.folders.map((folder) => {
                      const isScanningThis = parsingFolderId === folder.id;
                      return (
                        <div
                          key={folder.id}
                          className="flex flex-col gap-2.5 rounded-xl border border-[#E5E4DF] bg-[#FAF9F6] p-3 transition-colors hover:border-cyan-600/40 dark:border-zinc-800 dark:bg-zinc-800/50"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Folder className="h-4 w-4 shrink-0 text-[#8C5A32] dark:text-[#D59B69]" />
                            <span
                              className="truncate font-mono text-xs font-semibold text-zinc-800 dark:text-zinc-100"
                              title={folder.name}
                            >
                              {folder.name}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void loadFolder(folder.id, 'push')}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#DCDAD3] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
                            >
                              <span>Abrir carpeta</span>
                              <ChevronRight className="h-3 w-3 text-zinc-400" />
                            </button>
                            {onImportedFolder && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleImportFolder(folder.id, folder.name)
                                }
                                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-800 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-cyan-700 disabled:opacity-50 dark:bg-cyan-600 dark:text-zinc-950 dark:hover:bg-cyan-500 cursor-pointer"
                              >
                                {isScanningThis ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <FolderPlus className="h-3 w-3" />
                                )}
                                <span className="truncate">
                                  {isScanningThis
                                    ? 'Escaneando...'
                                    : 'Importar carpeta / Crear familia'}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {folderData.files.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-zinc-500">
                    Archivos ({folderData.files.length})
                  </p>
                  <div className="divide-y divide-[#ECEAE3] overflow-hidden rounded-xl border border-[#E5E4DF] dark:divide-zinc-800 dark:border-zinc-800">
                    {folderData.files.map((file) => {
                      const dbSheet = isDatabaseGoogleSheet(file);
                      const csv = isCsvFile(file);
                      const excel = isExcelFile(file);
                      const pdf = isPdfFile(file);
                      const img = isImageFile(file);
                      const importable = excel || csv || pdf;
                      const isParsing = parsingFileId === file.id;

                      return (
                        <div
                          key={file.id}
                          className="flex items-center justify-between gap-3 bg-white px-3.5 py-2.5 dark:bg-zinc-900"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            {img && file.thumbnailUrl ? (
                              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#E5E4DF] bg-[#FAF9F6] dark:border-zinc-700 dark:bg-zinc-950">
                                <ResilientImage
                                  src={file.thumbnailUrl}
                                  alt={file.name}
                                  className="h-full w-full object-contain"
                                  fallback={
                                    <ImageIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                                  }
                                />
                              </div>
                            ) : excel || csv ? (
                              <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                            ) : pdf ? (
                              <FileText className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                            ) : img ? (
                              <ImageIcon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                            ) : (
                              <FileText className="h-4 w-4 shrink-0 text-zinc-400" />
                            )}
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-zinc-800 dark:text-zinc-200">
                                {file.name}
                              </p>
                              <p className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                                {dbSheet
                                  ? 'Google Sheet de base de datos'
                                  : excel
                                    ? 'Excel'
                                    : csv
                                      ? 'CSV'
                                      : pdf
                                        ? 'PDF'
                                        : img
                                          ? 'Imagen del módulo (se vincula automáticamente)'
                                          : 'Archivo'}
                                {file.size ? ` · ${formatBytes(file.size)}` : ''}
                              </p>
                            </div>
                          </div>

                          {importable && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handlePickFile(file)}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1A1A1A] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#8C5A32] disabled:opacity-50 dark:bg-[#C68B59] dark:text-zinc-950 cursor-pointer"
                            >
                              {isParsing && (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              )}
                              <span>{isParsing ? 'Leyendo...' : 'Importar'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-[#E5E4DF] bg-[#FAF9F6] px-5 py-3 dark:border-zinc-800 dark:bg-zinc-900/80">
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="rounded-lg border border-[#DCDAD3] bg-white px-3.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
