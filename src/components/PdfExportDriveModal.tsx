import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  Lock,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { DriveFolderNode, DrivePdfRef } from '../types/proforma';
import {
  buildDrivePdfDownloadUrl,
  DRIVE_PROFORMAS_PDF_FOLDER_ID,
  findDriveFolderNodeById,
} from '../utils/cloudSync';
import { PdfIcon } from './PdfIcon';

interface PdfExportDriveModalProps {
  isOpen: boolean;
  fileName: string;
  pdfBlob: Blob | null;
  targetLabel: string;
  clientName: string;
  hasAppsScriptUrl: boolean;
  proformasTree: DriveFolderNode | null;
  isLoadingDrive: boolean;
  driveError: string | null;
  isUploadingToDrive: boolean;
  isClosingAndSaving: boolean;
  isDriveUploadLocked?: boolean;
  uploadedPdf: DrivePdfRef | null;
  isActiveTarget: boolean;
  onRefreshDriveCatalog: () => void;
  onLoadSubfolder: (
    folderId: string,
    tipo: 'proformas',
    folderName: string
  ) => Promise<void>;
  onDownloadLocal: (customFileName: string) => Promise<void>;
  onUploadToDrive: (params: {
    fileName: string;
    folderId: string;
    folderName: string;
    note: string;
  }) => Promise<void>;
  onContinueWorking: () => void;
  onSaveAndClose?: () => void;
}

export function PdfExportDriveModal({
  isOpen,
  fileName,
  pdfBlob,
  targetLabel,
  clientName,
  hasAppsScriptUrl,
  proformasTree,
  isLoadingDrive,
  driveError,
  isUploadingToDrive,
  isClosingAndSaving,
  isDriveUploadLocked = true,
  uploadedPdf,
  isActiveTarget,
  onRefreshDriveCatalog,
  onLoadSubfolder,
  onDownloadLocal,
  onUploadToDrive,
  onContinueWorking,
  onSaveAndClose,
}: PdfExportDriveModalProps) {
  const [editedFileName, setEditedFileName] = useState(fileName);
  const [shortNote, setShortNote] = useState('');
  const [folderPath, setFolderPath] = useState<
    Array<{ id: string; name: string }>
  >([
    {
      id: proformasTree?.id || DRIVE_PROFORMAS_PDF_FOLDER_ID,
      name: proformasTree?.name || 'Carpeta Drive',
    },
  ]);

  useEffect(() => {
    if (!isOpen) return;
    setEditedFileName(fileName);
    setShortNote('');
    setFolderPath([
      {
        id: proformasTree?.id || DRIVE_PROFORMAS_PDF_FOLDER_ID,
        name: proformasTree?.name || 'Carpeta Drive',
      },
    ]);
  }, [isOpen, fileName, proformasTree?.id, proformasTree?.name]);

  const rootNode = useMemo<DriveFolderNode>(
    () =>
      proformasTree ?? {
        id: DRIVE_PROFORMAS_PDF_FOLDER_ID,
        name: 'Carpeta Drive',
        folders: [],
        files: [],
        hasLoadedChildren: false,
      },
    [proformasTree]
  );

  const currentCrumb =
    folderPath[folderPath.length - 1] ?? {
      id: rootNode.id,
      name: rootNode.name,
    };

  const currentFolderNode = useMemo(() => {
    const found = findDriveFolderNodeById(rootNode, currentCrumb.id);
    return found ?? rootNode;
  }, [rootNode, currentCrumb.id]);

  if (!isOpen) return null;

  const isBusy = isUploadingToDrive || isClosingAndSaving;

  const handleEnterSubfolder = async (sub: DriveFolderNode) => {
    setFolderPath((prev) => [...prev, { id: sub.id, name: sub.name }]);
    if (!sub.hasLoadedChildren) {
      await onLoadSubfolder(sub.id, 'proformas', sub.name);
    }
  };

  const handleGoBack = () => {
    setFolderPath((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const handleJumpBreadcrumb = (idx: number) => {
    setFolderPath((prev) => prev.slice(0, idx + 1));
  };

  const normalizedName = editedFileName.trim() || fileName;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-export-drive-modal-title"
      className="no-print fixed inset-0 z-[120] flex items-center justify-center bg-zinc-900/55 p-3 sm:p-4 backdrop-blur-[1px] dark:bg-black/75"
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E5E4DF] bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5E4DF] bg-[#FAF9F6] px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-800/70">
          <div className="flex items-start gap-3">
            <div className="rounded-md bg-emerald-50 p-2 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
              <PdfIcon className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="pdf-export-drive-modal-title"
                className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100"
              >
                PDF generado · {targetLabel}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300">
                {clientName ? `${clientName} · ` : ''}
                {isDriveUploadLocked
                  ? 'Descarga el PDF en tu equipo o guarda la proforma en el Google Sheet.'
                  : 'Descarga el PDF en tu equipo o guárdalo directamente en Google Drive.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onContinueWorking}
            aria-label="Cerrar ventana"
            className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 disabled:opacity-45 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {/* Nombre del archivo + descarga local */}
          <div className="rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-3.5 dark:border-zinc-800 dark:bg-zinc-800/40">
            <label
              htmlFor="pdf-export-filename"
              className="mb-1 block text-xs font-semibold text-zinc-800 dark:text-zinc-200"
            >
              Nombre del archivo PDF
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="pdf-export-filename"
                type="text"
                value={editedFileName}
                onChange={(e) => setEditedFileName(e.target.value)}
                disabled={isBusy}
                className="min-w-[220px] flex-1 rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 focus:border-[#8C5A32] focus:outline-none focus:ring-2 focus:ring-[#8C5A32]/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <button
                type="button"
                disabled={!pdfBlob || isBusy}
                onClick={() => void onDownloadLocal(normalizedName)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 disabled:opacity-45 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#D59B69]" />
                <span>Descargar en dispositivo</span>
              </button>
            </div>
          </div>

          {/* Destino en Google Drive */}
          <div
            className={`rounded-xl border p-4 ${
              isDriveUploadLocked
                ? 'border-[#E5E4DF] bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900/50'
                : 'border-[#E5E4DF] bg-white dark:border-zinc-800 dark:bg-zinc-950/50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {isDriveUploadLocked ? (
                  <Lock className="h-4 w-4 text-zinc-400" />
                ) : (
                  <FolderOpen className="h-4 w-4 text-[#8C5A32] dark:text-[#D59B69]" />
                )}
                <div>
                  <h3 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Guardar directamente en Google Drive
                    {proformasTree?.name ? ` (${proformasTree.name})` : ''}
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {isDriveUploadLocked
                      ? 'Esta función está bloqueada temporalmente y se habilitará más adelante.'
                      : 'Al subirlo se vinculará automáticamente en Seguimiento y en Datos_JSON.'}
                  </p>
                </div>
              </div>

              {hasAppsScriptUrl && (
                <button
                  type="button"
                  disabled={isDriveUploadLocked || isLoadingDrive || isBusy}
                  aria-disabled={isDriveUploadLocked}
                  title={
                    isDriveUploadLocked
                      ? 'Guardado en Drive bloqueado temporalmente'
                      : undefined
                  }
                  onClick={onRefreshDriveCatalog}
                  className="inline-flex items-center gap-1 rounded-md border border-[#DCDAD3] bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-45 disabled:cursor-not-allowed dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 cursor-pointer"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isLoadingDrive ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {proformasTree ? 'Actualizar carpetas' : 'Cargar carpetas'}
                  </span>
                </button>
              )}
            </div>

            {isDriveUploadLocked && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-100/90 px-3 py-2.5 text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
                <span>
                  <strong className="font-semibold text-zinc-800 dark:text-zinc-200">
                    En pausa por ahora:
                  </strong>{' '}
                  el guardado y subida de PDFs hacia Google Drive está bloqueado
                  temporalmente. Usa <strong>Descargar en dispositivo</strong>{' '}
                  arriba para guardar tu archivo.
                </span>
              </div>
            )}

            {!hasAppsScriptUrl ? (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/75 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                Configura primero la URL de Google Apps Script en la pestaña
                Integración para guardar el PDF en Drive.
              </div>
            ) : (
              <div
                className={`mt-3 space-y-3 ${
                  isDriveUploadLocked ? 'opacity-60 select-none' : ''
                }`}
              >
                {driveError && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50/80 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{driveError}</span>
                  </div>
                )}

                {/* Breadcrumb y botón Volver */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex flex-wrap items-center gap-1 min-w-0">
                    {folderPath.length > 1 && (
                      <button
                        type="button"
                        disabled={isDriveUploadLocked || isLoadingDrive || isBusy}
                        onClick={handleGoBack}
                        className="mr-1 inline-flex items-center gap-1 rounded border border-[#DCDAD3] bg-white px-2 py-0.5 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 disabled:cursor-not-allowed dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 cursor-pointer"
                      >
                        <ArrowLeft className="h-3 w-3" />
                        <span>Volver</span>
                      </button>
                    )}
                    {folderPath.map((crumb, idx) => {
                      const isLast = idx === folderPath.length - 1;
                      const liveName =
                        findDriveFolderNodeById(rootNode, crumb.id)?.name ||
                        crumb.name;
                      return (
                        <Fragment key={`${crumb.id}-${idx}`}>
                          {idx > 0 && (
                            <span className="text-zinc-400">/</span>
                          )}
                          <button
                            type="button"
                            disabled={
                              isDriveUploadLocked ||
                              isLast ||
                              isLoadingDrive ||
                              isBusy
                            }
                            onClick={() => handleJumpBreadcrumb(idx)}
                            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                              isLast
                                ? 'bg-[#8C5A32]/10 text-[#8C5A32] dark:bg-[#C68B59]/20 dark:text-[#D59B69]'
                                : 'text-zinc-600 hover:bg-zinc-200/70 disabled:cursor-not-allowed dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer'
                            }`}
                          >
                            {liveName}
                          </button>
                        </Fragment>
                      );
                    })}
                  </div>
                  <span className="font-mono text-[10px] text-zinc-400">
                    Carpeta destino
                  </span>
                </div>

                {/* Lista de subcarpetas navegables */}
                <div className="max-h-40 overflow-y-auto space-y-1 rounded-lg border border-[#E5E4DF] bg-[#FAF9F6] p-2 dark:border-zinc-800 dark:bg-zinc-900">
                  {isLoadingDrive ? (
                    <p className="py-3 text-center text-xs text-zinc-500">
                      Consultando subcarpetas en {rootNode.name}...
                    </p>
                  ) : currentFolderNode.folders.length === 0 ? (
                    <p className="py-2 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
                      {isDriveUploadLocked
                        ? 'Subida directa a Drive en pausa temporal.'
                        : proformasTree
                          ? `El PDF se guardará dentro de "${currentFolderNode.name}". (Sin subcarpetas aquí)`
                          : 'Presiona "Cargar carpetas" si deseas elegir una subcarpeta.'}
                    </p>
                  ) : (
                    currentFolderNode.folders.map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        disabled={isDriveUploadLocked || isLoadingDrive || isBusy}
                        onClick={() => void handleEnterSubfolder(sub)}
                        className="flex w-full items-center justify-between gap-2 rounded border border-[#E5E4DF] bg-white px-2.5 py-1.5 text-left text-xs hover:border-[#8C5A32]/50 hover:bg-[#FAF6F1] disabled:cursor-not-allowed dark:border-zinc-800 dark:bg-zinc-950 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200">
                          <Folder className="h-3.5 w-3.5 text-[#8C5A32] dark:text-[#D59B69]" />
                          <span className="truncate">{sub.name}</span>
                        </span>
                        <span className="text-[10.5px] font-medium text-[#8C5A32] dark:text-[#D59B69]">
                          Abrir carpeta →
                        </span>
                      </button>
                    ))
                  )}
                </div>

                {/* Nota corta opcional */}
                <div>
                  <label
                    htmlFor="pdf-export-drive-note"
                    className="mb-1 flex items-center justify-between text-[11px] font-semibold text-zinc-700 dark:text-zinc-300"
                  >
                    <span>Nota corta del PDF vinculado (opcional)</span>
                    <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
                      {shortNote.length}/160
                    </span>
                  </label>
                  <input
                    id="pdf-export-drive-note"
                    type="text"
                    maxLength={160}
                    value={shortNote}
                    onChange={(e) => setShortNote(e.target.value)}
                    disabled={isDriveUploadLocked || isBusy}
                    placeholder="Ej: Versión enviada al cliente, incluye descuento o detalle..."
                    className="w-full rounded-md border border-[#DCDAD3] bg-white px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#8C5A32] focus:outline-none disabled:cursor-not-allowed disabled:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:disabled:bg-zinc-900"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Destino:{' '}
                    <strong className="text-zinc-800 dark:text-zinc-200">
                      {folderPath
                        .map(
                          (c) =>
                            findDriveFolderNodeById(rootNode, c.id)?.name ||
                            c.name
                        )
                        .join(' / ')}
                    </strong>
                  </span>
                  <button
                    type="button"
                    disabled={isDriveUploadLocked || !pdfBlob || isBusy}
                    aria-disabled={isDriveUploadLocked}
                    title={
                      isDriveUploadLocked
                        ? 'Guardado de PDFs en Drive bloqueado temporalmente'
                        : undefined
                    }
                    onClick={() => {
                      if (isDriveUploadLocked) return;
                      void onUploadToDrive({
                        fileName: normalizedName,
                        folderId: currentCrumb.id,
                        folderName: currentFolderNode.name,
                        note: shortNote.trim(),
                      });
                    }}
                    className={
                      isDriveUploadLocked
                        ? 'inline-flex items-center gap-1.5 rounded-md border border-[#DCDAD3] bg-zinc-200 px-3.5 py-2 text-xs font-semibold text-zinc-500 opacity-70 cursor-not-allowed dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                        : 'inline-flex items-center gap-1.5 rounded-md bg-[#8C5A32] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#734827] disabled:opacity-45 dark:bg-[#C68B59] dark:text-zinc-950 dark:hover:bg-[#b57c4b] cursor-pointer'
                    }
                  >
                    {isDriveUploadLocked ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : isUploadingToDrive ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CloudUpload className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isDriveUploadLocked
                        ? 'Guardar PDF en Drive (bloqueado por ahora)'
                        : isUploadingToDrive
                          ? 'Subiendo a Drive...'
                          : uploadedPdf
                            ? 'Volver a guardar en Drive'
                            : 'Guardar PDF en Google Drive'}
                    </span>
                  </button>
                </div>

                {uploadedPdf && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                    <div className="flex min-w-0 items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <div className="min-w-0">
                        <p className="truncate font-semibold">
                          <FileText className="mr-1 inline h-3.5 w-3.5" />
                          {uploadedPdf.name} guardado y vinculado en Seguimiento
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={buildDrivePdfDownloadUrl(uploadedPdf)}
                        download={uploadedPdf.name}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-zinc-900 dark:text-emerald-300"
                      >
                        <Download className="h-3 w-3" />
                        <span>Descargar</span>
                      </a>
                      <a
                        href={uploadedPdf.viewUrl || uploadedPdf.previewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:bg-zinc-900 dark:text-emerald-300"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Abrir</span>
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E5E4DF] bg-[#FAF9F6] px-5 py-3 dark:border-zinc-800 dark:bg-zinc-800/60">
          <button
            type="button"
            disabled={isBusy}
            onClick={onContinueWorking}
            className="rounded-md border border-[#DCDAD3] bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-45 cursor-pointer dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            {isActiveTarget ? 'Seguir trabajando en la cotización' : 'Cerrar'}
          </button>
          {isActiveTarget && onSaveAndClose && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onSaveAndClose}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-45 cursor-pointer dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {isClosingAndSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {isClosingAndSaving
                  ? 'Guardando y enviando...'
                  : 'Guardar en Sheet y cerrar la cotización'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
