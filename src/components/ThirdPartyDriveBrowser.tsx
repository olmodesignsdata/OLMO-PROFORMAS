import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  browseThirdPartyFolder,
  BrowseThirdPartyFolderResult,
  DriveFolderImageEntry,
  ThirdPartyDriveBreadcrumb,
} from '../utils/driveFolderImages';

interface ThirdPartyDriveBrowserProps {
  webhookUrl?: string;
  secretToken?: string;
  /** Si true, permite colapsar el explorador (ideal en EditorPanel). */
  collapsible?: boolean;
  /** Estado inicial colapsado cuando collapsible=true. */
  defaultCollapsed?: boolean;
  /** Se ejecuta al pulsar "Vincular imágenes de esta carpeta". */
  onLinkFolderImages: (payload: {
    imagesByKey: Record<string, string>;
    entries: DriveFolderImageEntry[];
    folderId: string;
    folderName: string;
  }) => void;
  /** Opcional: se ejecuta cada vez que carga una carpeta (para poblar acabados). */
  onFolderLoaded?: (entries: DriveFolderImageEntry[]) => void;
  /** Texto de botón principal. */
  linkButtonLabel?: string;
  /** Deshabilita temporalmente el botón de vincular si no hay filas. */
  disableLinkButton?: boolean;
}

export function ThirdPartyDriveBrowser({
  webhookUrl,
  secretToken,
  collapsible = false,
  defaultCollapsed = false,
  onLinkFolderImages,
  onFolderLoaded,
  linkButtonLabel = 'Vincular imágenes de esta carpeta',
  disableLinkButton = false,
}: ThirdPartyDriveBrowserProps) {
  const [isExpanded, setIsExpanded] = useState(!collapsible || !defaultCollapsed);
  const [folderData, setFolderData] =
    useState<BrowseThirdPartyFolderResult | null>(null);
  const [history, setHistory] = useState<ThirdPartyDriveBreadcrumb[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  const loadFolder = useCallback(
    async (
      folderId?: string,
      mode: 'root' | 'push' | 'pop' | 'jump' | 'refresh' = 'root'
    ) => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await browseThirdPartyFolder(
          webhookUrl || '',
          mode === 'root' ? undefined : folderId,
          secretToken
        );
        setHasLoadedOnce(true);
        if (!res.ok) {
          setError(
            res.error || 'No se pudo leer la carpeta BASE_DE_DATOS_TERCEROS.'
          );
          return;
        }
        setFolderData(res);
        onFolderLoaded?.(res.entries);

        if (res.breadcrumbs.length > 0) {
          setHistory(res.breadcrumbs);
        } else {
          setHistory((prev) => {
            const node = {
              id: res.currentFolderId,
              name: res.currentFolderName,
            };
            if (mode === 'root') return [node];
            if (mode === 'push') {
              const existingIdx = prev.findIndex((b) => b.id === node.id);
              if (existingIdx >= 0) return prev.slice(0, existingIdx + 1);
              return [...prev, node];
            }
            if (mode === 'pop') {
              if (prev.length > 1) return prev.slice(0, -1);
              return [node];
            }
            if (mode === 'jump') {
              const idx = prev.findIndex((b) => b.id === node.id);
              if (idx >= 0) return prev.slice(0, idx + 1);
              return [...prev, node];
            }
            return prev.length > 0 ? prev : [node];
          });
        }
      } finally {
        setIsLoading(false);
      }
    },
    [webhookUrl, secretToken, onFolderLoaded]
  );

  // Carga automática inicial en la raíz BASE_DE_DATOS_TERCEROS (sin pasar folderId)
  useEffect(() => {
    if (!isExpanded || hasLoadedOnce) return;
    void loadFolder(undefined, 'root');
  }, [isExpanded, hasLoadedOnce, loadFolder]);

  const canGoBack = Boolean(folderData?.parentFolderId) || history.length > 1;
  const imageCount = folderData?.entries.length ?? 0;

  const handleGoBack = () => {
    if (isLoading) return;
    if (folderData?.parentFolderId) {
      void loadFolder(folderData.parentFolderId, 'pop');
      return;
    }
    if (history.length > 1) {
      const target = history[history.length - 2];
      void loadFolder(target.id || undefined, 'pop');
    }
  };

  const handleLink = () => {
    if (!folderData || imageCount === 0) return;
    onLinkFolderImages({
      imagesByKey: folderData.images,
      entries: folderData.entries,
      folderId: folderData.currentFolderId,
      folderName: folderData.currentFolderName,
    });
  };

  return (
    <div className="overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#F3F4F6] text-xs dark:border-zinc-700 dark:bg-zinc-900/80">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-white px-3.5 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex min-w-0 items-center gap-2">
          <FolderOpen
            className="h-4 w-4 shrink-0 text-[#3F4D36] dark:text-[#9AB089]"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
              BASE_DE_DATOS_TERCEROS
            </span>
            {folderData && (
              <span className="ml-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                {folderData.folders.length} carpeta(s) · {imageCount} imagen(es)
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isExpanded && (
            <>
              <button
                type="button"
                disabled={isLoading || !canGoBack}
                onClick={handleGoBack}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                <span>Volver</span>
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() =>
                  void loadFolder(
                    folderData?.currentFolderId || undefined,
                    folderData?.currentFolderId ? 'refresh' : 'root'
                  )
                }
                title="Recargar carpeta actual"
                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                <RefreshCw
                  className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                disabled={isLoading || imageCount === 0 || disableLinkButton}
                onClick={handleLink}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#3F4D36] px-3 py-1 text-[11px] font-medium text-white hover:bg-[#313c2a] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer dark:bg-[#9AB089] dark:text-zinc-950"
              >
                <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{linkButtonLabel}</span>
              </button>
            </>
          )}
          {collapsible && (
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
            >
              <span>{isExpanded ? 'Ocultar' : 'Explorar Drive'}</span>
              {isExpanded ? (
                <ChevronUp className="h-3 w-3" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3 w-3" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {isExpanded && (
        <div className="space-y-2.5 px-3.5 py-2.5">
          {/* Breadcrumb */}
          <div className="flex flex-wrap items-center gap-1 text-[11px] text-zinc-600 dark:text-zinc-400">
            {history.length === 0 ? (
              <span className="font-medium text-zinc-700 dark:text-zinc-200">
                BASE_DE_DATOS_TERCEROS
              </span>
            ) : (
              history.map((crumb, idx) => {
                const isLast = idx === history.length - 1;
                return (
                  <span key={`${crumb.id || crumb.name}-${idx}`} className="inline-flex items-center gap-1">
                    {idx > 0 && (
                      <ChevronRight
                        className="h-3 w-3 text-zinc-400"
                        aria-hidden="true"
                      />
                    )}
                    <button
                      type="button"
                      disabled={isLast || isLoading}
                      onClick={() => {
                        if (idx === 0) {
                          void loadFolder(undefined, 'root');
                        } else {
                          void loadFolder(crumb.id, 'jump');
                        }
                      }}
                      className={`rounded px-1 py-0.5 transition-colors ${
                        isLast
                          ? 'font-semibold text-zinc-900 dark:text-zinc-100'
                          : 'cursor-pointer hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </span>
                );
              })
            )}
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-800 dark:border-red-800/70 dark:bg-red-950/40 dark:text-red-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <div className="flex-1 space-y-1">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => void loadFolder(undefined, 'root')}
                  className="font-semibold underline cursor-pointer"
                >
                  Reintentar desde la raíz
                </button>
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-zinc-500 dark:text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Consultando carpetas en Google Drive...</span>
            </div>
          ) : folderData ? (
            <div className="space-y-2.5">
              {/* Subfolders */}
              {folderData.folders.length > 0 && (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {folderData.folders.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => void loadFolder(sub.id, 'push')}
                      className="flex items-center gap-2 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-2 text-left text-xs font-medium text-zinc-800 hover:border-[#3F4D36] hover:bg-[#F2F4EF]/70 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-100 dark:hover:border-[#9AB089] dark:hover:bg-[#1E241A]"
                    >
                      <Folder
                        className="h-4 w-4 shrink-0 text-[#3F4D36] dark:text-[#9AB089]"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">{sub.name}</span>
                      <ChevronRight
                        className="h-3.5 w-3.5 shrink-0 text-zinc-400"
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              )}

              {/* Preview thumbnails of images in current folder */}
              {imageCount > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-dashed border-[#E5E7EB] bg-white/80 px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-950/50">
                  {folderData.entries.slice(0, 8).map((entry) => (
                    <div
                      key={entry.fileId || entry.key}
                      title={entry.name}
                      className="flex items-center gap-1.5 rounded border border-zinc-200 bg-white px-1.5 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                    >
                      <img
                        src={entry.url}
                        alt={entry.name}
                        className="h-6 w-6 rounded-xs object-contain bg-white"
                      />
                      <span className="max-w-[90px] truncate text-[10px] text-zinc-600 dark:text-zinc-300">
                        {entry.name}
                      </span>
                    </div>
                  ))}
                  {imageCount > 8 && (
                    <span className="px-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                      +{imageCount - 8} más
                    </span>
                  )}
                </div>
              ) : (
                folderData.folders.length === 0 && (
                  <p className="py-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    Esta carpeta no contiene subcarpetas ni imágenes.
                  </p>
                )
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
