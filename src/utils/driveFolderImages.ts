export interface DriveFolderImageEntry {
  key: string;
  name: string;
  fileId: string;
  url: string;
  mimeType?: string;
}

export interface DriveFolderImagesResult {
  ok: boolean;
  folderId: string;
  imagesByKey: Record<string, string>;
  entries: DriveFolderImageEntry[];
  error?: string;
}

/**
 * Extrae el ID de una carpeta de Google Drive desde cualquier URL o ID directo.
 */
export function extractDriveFolderId(rawUrlOrId: string): string | null {
  const input = String(rawUrlOrId ?? '').trim();
  if (!input) return null;

  const foldersMatch = input.match(/\/folders\/([A-Za-z0-9_-]{10,})/);
  if (foldersMatch?.[1]) return foldersMatch[1];

  const queryMatch = input.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (queryMatch?.[1]) return queryMatch[1];

  if (/^[A-Za-z0-9_-]{10,120}$/.test(input) && !input.includes('/')) {
    return input;
  }
  return null;
}

/**
 * Extrae el ID de un archivo de Google Drive y devuelve la URL thumbnail w400.
 * Si ya es una URL http/https externa o data:image/, la respeta.
 */
export function buildDriveThumbnailUrl(rawUrlOrId: string, size = 400): string {
  const input = String(rawUrlOrId ?? '').trim();
  if (!input) return '';
  if (input.startsWith('data:image/')) return input;

  const thumbMatch = input.match(/drive\.google\.com\/thumbnail\?[^#]*id=([A-Za-z0-9_-]{10,})/i);
  if (thumbMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${thumbMatch[1]}&sz=w${size}`;
  }

  const fileMatch = input.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,})/i);
  if (fileMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${fileMatch[1]}&sz=w${size}`;
  }

  const openIdMatch = input.match(/drive\.google\.com\/(?:open|uc)\?[^#]*id=([A-Za-z0-9_-]{10,})/i);
  if (openIdMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${openIdMatch[1]}&sz=w${size}`;
  }

  if (/^[A-Za-z0-9_-]{15,120}$/.test(input) && !input.includes('/') && !input.includes('.')) {
    return `https://drive.google.com/thumbnail?id=${input}&sz=w${size}`;
  }

  if (/^https?:\/\/\S+/i.test(input)) {
    return input;
  }

  return '';
}

/** Normaliza un nombre de archivo sin extensión, recortado y en minúsculas. */
export function normalizeDriveBaseNameKey(fileName: string): string {
  return String(fileName ?? '')
    .replace(/\.[^/.]+$/, '')
    .trim()
    .toLowerCase();
}

/** Normaliza un código para cruce agnóstico de espacios/mayúsculas. */
export function normalizeDriveCodeLookupKey(code: string): string {
  return String(code ?? '')
    .replace(/\.[^/.]+$/, '')
    .replace(/\s+/g, '')
    .trim()
    .toLowerCase();
}

/**
 * Consulta la acción `listFolderImages` en Google Apps Script (/exec)
 * y devuelve un diccionario indexado por nombre sin extensión en minúsculas.
 */
export async function fetchDriveFolderImages(
  webhookUrl: string,
  folderUrlOrId: string,
  secretToken?: string
): Promise<DriveFolderImagesResult> {
  const cleanWebhook = String(webhookUrl ?? '').trim();
  if (!cleanWebhook) {
    return {
      ok: false,
      folderId: '',
      imagesByKey: {},
      entries: [],
      error:
        'Configura primero la URL de Google Apps Script (/exec) en la pestaña Integración.',
    };
  }

  let parsedWebhook: URL;
  try {
    parsedWebhook = new URL(cleanWebhook);
    if (parsedWebhook.protocol !== 'https:' && parsedWebhook.protocol !== 'http:') {
      throw new Error('protocol');
    }
  } catch {
    return {
      ok: false,
      folderId: '',
      imagesByKey: {},
      entries: [],
      error: 'La URL de Google Apps Script (/exec) no es válida.',
    };
  }

  const folderId = extractDriveFolderId(folderUrlOrId);
  if (!folderId) {
    return {
      ok: false,
      folderId: '',
      imagesByKey: {},
      entries: [],
      error:
        'Enlace o ID de carpeta de Google Drive inválido. Pega un enlace tipo https://drive.google.com/drive/folders/...',
    };
  }

  parsedWebhook.searchParams.set('action', 'listFolderImages');
  parsedWebhook.searchParams.set('folderId', folderId);
  parsedWebhook.searchParams.set('folderUrl', folderUrlOrId.trim());
  if (secretToken?.trim()) {
    parsedWebhook.searchParams.set('token', secretToken.trim());
  }
  parsedWebhook.searchParams.set('_ts', String(Date.now()));

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 25_000);

  try {
    const response = await fetch(parsedWebhook.toString(), {
      method: 'GET',
      mode: 'cors',
      redirect: 'follow',
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        folderId,
        imagesByKey: {},
        entries: [],
        error: `El Apps Script respondió con error HTTP ${response.status}.`,
      };
    }

    const text = await response.text();
    const lowerText = text.trim().toLowerCase();
    if (lowerText.startsWith('<!doctype html') || lowerText.startsWith('<html')) {
      return {
        ok: false,
        folderId,
        imagesByKey: {},
        entries: [],
        error:
          'El Apps Script devolvió HTML en lugar de JSON. Verifica que la acción "listFolderImages" esté desplegada con acceso "Cualquier usuario".',
      };
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return {
        ok: false,
        folderId,
        imagesByKey: {},
        entries: [],
        error: 'La respuesta del servidor no es un JSON válido.',
      };
    }

    if (parsed.ok === false || parsed.success === false) {
      return {
        ok: false,
        folderId,
        imagesByKey: {},
        entries: [],
        error: String(
          parsed.error ?? parsed.message ?? 'No se pudo listar la carpeta de Drive.'
        ),
      };
    }

    const imagesByKey: Record<string, string> = {};
    const entries: DriveFolderImageEntry[] = [];
    const seenKeys = new Set<string>();

    const pushEntry = (rawName: string, rawVal: unknown, fileIdHint?: string, mimeType?: string) => {
      const baseKey = normalizeDriveBaseNameKey(rawName);
      if (!baseKey) return;
      let url = '';
      let resolvedId = fileIdHint || '';
      if (typeof rawVal === 'string') {
        url = buildDriveThumbnailUrl(rawVal, 400);
        if (!resolvedId) {
          const m = url.match(/id=([A-Za-z0-9_-]{10,})/);
          if (m?.[1]) resolvedId = m[1];
        }
      } else if (rawVal && typeof rawVal === 'object') {
        const obj = rawVal as Record<string, unknown>;
        const fid = String(obj.fileId ?? obj.id ?? '').trim();
        const rawUrl = String(obj.url ?? obj.thumbnailUrl ?? obj.thumbnail ?? '').trim();
        resolvedId = fid || resolvedId;
        url = rawUrl
          ? buildDriveThumbnailUrl(rawUrl, 400)
          : fid
            ? `https://drive.google.com/thumbnail?id=${fid}&sz=w400`
            : '';
        if (!mimeType && typeof obj.mimeType === 'string') {
          mimeType = obj.mimeType;
        }
      }
      if (!url) return;

      imagesByKey[baseKey] = url;
      const compactKey = normalizeDriveCodeLookupKey(baseKey);
      if (compactKey && !imagesByKey[compactKey]) {
        imagesByKey[compactKey] = url;
      }

      if (!seenKeys.has(baseKey)) {
        seenKeys.add(baseKey);
        entries.push({
          key: baseKey,
          name: rawName,
          fileId: resolvedId,
          url,
          ...(mimeType ? { mimeType } : {}),
        });
      }
    };

    const rawImagesObj =
      parsed.images ?? parsed.dictionary ?? parsed.map ?? parsed.imagenes;
    if (rawImagesObj && typeof rawImagesObj === 'object' && !Array.isArray(rawImagesObj)) {
      for (const [k, v] of Object.entries(rawImagesObj as Record<string, unknown>)) {
        pushEntry(k, v);
      }
    }

    const rawFilesArr = parsed.files ?? parsed.items ?? parsed.archivos;
    if (Array.isArray(rawFilesArr)) {
      for (const item of rawFilesArr) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const name = String(obj.name ?? obj.nombre ?? obj.key ?? '').trim();
        const fid = String(obj.fileId ?? obj.id ?? '').trim();
        const mimeType = typeof obj.mimeType === 'string' ? obj.mimeType : undefined;
        if (!name) continue;
        pushEntry(name, obj, fid, mimeType);
      }
    }

    if (entries.length === 0 && Object.keys(imagesByKey).length === 0) {
      return {
        ok: false,
        folderId,
        imagesByKey: {},
        entries: [],
        error:
          'No se encontraron imágenes en la carpeta o tu despliegue /exec aún no incluye la acción "listFolderImages".',
      };
    }

    return {
      ok: true,
      folderId,
      imagesByKey,
      entries: entries.sort((a, b) => a.name.localeCompare(b.name)),
    };
  } catch (err) {
    return {
      ok: false,
      folderId,
      imagesByKey: {},
      entries: [],
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Tiempo de espera agotado al consultar la carpeta de Google Drive.'
          : err instanceof Error
            ? `Error al consultar Google Drive: ${err.message}`
            : 'Error de conexión al consultar Google Drive.',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export interface DriveRowMatchReport<T> {
  updatedRows: T[];
  matchedCount: number;
  missingCodes: string[];
}

/**
 * Cruza filas por Código (normalizado en minúsculas y sin espacios) contra
 * el diccionario devuelto por `listFolderImages` (agnóstico a extensión).
 * Nunca detiene la carga si faltan códigos: reporta los faltantes exactos.
 */
export function matchDriveImagesToRecords<T>(
  rows: T[],
  imagesByKey: Record<string, string>,
  getCode: (row: T) => string,
  applyMatch: (row: T, url: string) => T
): DriveRowMatchReport<T> {
  // Índice normalizado sin espacios en minúsculas
  const compactIndex = new Map<string, string>();
  for (const [k, url] of Object.entries(imagesByKey)) {
    const cleanUrl = String(url ?? '').trim();
    if (!cleanUrl) continue;
    const baseKey = normalizeDriveBaseNameKey(k);
    const compactKey = normalizeDriveCodeLookupKey(k);
    if (baseKey && !compactIndex.has(baseKey)) compactIndex.set(baseKey, cleanUrl);
    if (compactKey && !compactIndex.has(compactKey)) compactIndex.set(compactKey, cleanUrl);
  }

  let matchedCount = 0;
  const missingCodes: string[] = [];
  const seenMissing = new Set<string>();

  const updatedRows = rows.map((row) => {
    const rawCode = String(getCode(row) ?? '').trim();
    if (!rawCode) return row;

    const baseKey = normalizeDriveBaseNameKey(rawCode);
    const compactKey = normalizeDriveCodeLookupKey(rawCode);
    const matchedUrl = compactIndex.get(compactKey) ?? compactIndex.get(baseKey);

    if (matchedUrl) {
      matchedCount += 1;
      return applyMatch(row, matchedUrl);
    }

    if (!seenMissing.has(rawCode.toUpperCase())) {
      seenMissing.add(rawCode.toUpperCase());
      missingCodes.push(rawCode);
    }
    return row;
  });

  return { updatedRows, matchedCount, missingCodes };
}

export interface ThirdPartyDriveFolderItem {
  id: string;
  name: string;
  url?: string;
}

export interface ThirdPartyDriveBreadcrumb {
  id: string;
  name: string;
}

export interface BrowseThirdPartyFolderResult {
  ok: boolean;
  currentFolderId: string;
  currentFolderName: string;
  parentFolderId: string | null;
  breadcrumbs: ThirdPartyDriveBreadcrumb[];
  folders: ThirdPartyDriveFolderItem[];
  images: Record<string, string>;
  entries: DriveFolderImageEntry[];
  error?: string;
}

/**
 * Navega la carpeta raíz `BASE_DE_DATOS_TERCEROS` (o una subcarpeta por `folderId`)
 * mediante `/exec?action=browseThirdPartyFolder`.
 * En la carga inicial NO se envía `folderId` para iniciar en la raíz.
 */
export async function browseThirdPartyFolder(
  webhookUrl: string,
  folderId?: string | null,
  secretToken?: string
): Promise<BrowseThirdPartyFolderResult> {
  const emptyFail = (error: string): BrowseThirdPartyFolderResult => ({
    ok: false,
    currentFolderId: '',
    currentFolderName: 'BASE_DE_DATOS_TERCEROS',
    parentFolderId: null,
    breadcrumbs: [],
    folders: [],
    images: {},
    entries: [],
    error,
  });

  const cleanWebhook = String(webhookUrl ?? '').trim();
  if (!cleanWebhook) {
    return emptyFail(
      'Configura primero la URL de Google Apps Script (/exec) en la pestaña Integración.'
    );
  }

  let parsedWebhook: URL;
  try {
    parsedWebhook = new URL(cleanWebhook);
    if (parsedWebhook.protocol !== 'https:' && parsedWebhook.protocol !== 'http:') {
      throw new Error('protocol');
    }
  } catch {
    return emptyFail('La URL de Google Apps Script (/exec) no es válida.');
  }

  parsedWebhook.searchParams.set('action', 'browseThirdPartyFolder');
  const cleanFolderId = String(folderId ?? '').trim();
  if (cleanFolderId) {
    parsedWebhook.searchParams.set('folderId', cleanFolderId);
  }
  if (secretToken?.trim()) {
    parsedWebhook.searchParams.set('token', secretToken.trim());
  }
  parsedWebhook.searchParams.set('_ts', String(Date.now()));

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 25_000);

  try {
    const response = await fetch(parsedWebhook.toString(), {
      method: 'GET',
      mode: 'cors',
      redirect: 'follow',
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!response.ok) {
      return emptyFail(`El Apps Script respondió con error HTTP ${response.status}.`);
    }

    const text = await response.text();
    const lowerText = text.trim().toLowerCase();
    if (lowerText.startsWith('<!doctype html') || lowerText.startsWith('<html')) {
      return emptyFail(
        'El Apps Script devolvió HTML en lugar de JSON. Verifica que la acción "browseThirdPartyFolder" esté desplegada con acceso "Cualquier usuario".'
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return emptyFail('La respuesta del servidor no es un JSON válido.');
    }

    if (parsed.ok === false || parsed.success === false) {
      return emptyFail(
        String(
          parsed.error ??
            parsed.message ??
            'No se pudo abrir la carpeta BASE_DE_DATOS_TERCEROS.'
        )
      );
    }

    const container =
      parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
        ? (parsed.data as Record<string, unknown>)
        : parsed;

    const currentFolderObj =
      container.currentFolder && typeof container.currentFolder === 'object'
        ? (container.currentFolder as Record<string, unknown>)
        : null;

    const currentFolderId = String(
      container.currentFolderId ??
        container.folderId ??
        currentFolderObj?.id ??
        parsed.folderId ??
        cleanFolderId
    ).trim();

    const currentFolderName = String(
      container.currentFolderName ??
        container.folderName ??
        currentFolderObj?.name ??
        parsed.folderName ??
        'BASE_DE_DATOS_TERCEROS'
    ).trim();

    const rawParent =
      container.parentFolderId ??
      currentFolderObj?.parentFolderId ??
      parsed.parentFolderId;
    const isRoot =
      Boolean(container.isRoot ?? parsed.isRoot) ||
      rawParent === null ||
      rawParent === undefined ||
      String(rawParent).trim() === '';
    const parentFolderId = isRoot ? null : String(rawParent).trim();

    const rawBreadcrumbs =
      container.breadcrumbs ?? container.breadcrumb ?? container.path;
    const breadcrumbs: ThirdPartyDriveBreadcrumb[] = [];
    if (Array.isArray(rawBreadcrumbs)) {
      for (const item of rawBreadcrumbs) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const bid = String(obj.id ?? obj.folderId ?? '').trim();
        const bname = String(obj.name ?? obj.folderName ?? '').trim();
        if (bname) breadcrumbs.push({ id: bid, name: bname });
      }
    }

    const rawFolders = container.folders ?? container.subfolders ?? parsed.folders;
    const folders: ThirdPartyDriveFolderItem[] = [];
    if (Array.isArray(rawFolders)) {
      for (const item of rawFolders) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const fid = String(obj.id ?? obj.folderId ?? '').trim();
        const fname = String(obj.name ?? obj.folderName ?? '').trim();
        const furl = typeof obj.url === 'string' ? obj.url.trim() : undefined;
        if (fid && fname) {
          folders.push({ id: fid, name: fname, ...(furl ? { url: furl } : {}) });
        }
      }
    }
    folders.sort((a, b) => a.name.localeCompare(b.name));

    const images: Record<string, string> = {};
    const entries: DriveFolderImageEntry[] = [];
    const seenKeys = new Set<string>();

    const pushImage = (
      rawName: string,
      rawVal: unknown,
      fileIdHint?: string,
      mimeType?: string
    ) => {
      const baseKey = normalizeDriveBaseNameKey(rawName);
      if (!baseKey) return;
      let url = '';
      let resolvedId = fileIdHint || '';
      if (typeof rawVal === 'string') {
        url = buildDriveThumbnailUrl(rawVal, 400);
        if (!resolvedId) {
          const m = url.match(/id=([A-Za-z0-9_-]{10,})/);
          if (m?.[1]) resolvedId = m[1];
        }
      } else if (rawVal && typeof rawVal === 'object') {
        const obj = rawVal as Record<string, unknown>;
        const fid = String(obj.fileId ?? obj.id ?? '').trim();
        const rawUrl = String(
          obj.url ?? obj.thumbnailUrl ?? obj.thumbnail ?? ''
        ).trim();
        resolvedId = fid || resolvedId;
        url = rawUrl
          ? buildDriveThumbnailUrl(rawUrl, 400)
          : fid
            ? `https://drive.google.com/thumbnail?id=${fid}&sz=w400`
            : '';
        if (!mimeType && typeof obj.mimeType === 'string') {
          mimeType = obj.mimeType;
        }
      }
      if (!url) return;

      images[baseKey] = url;
      const compactKey = normalizeDriveCodeLookupKey(baseKey);
      if (compactKey && !images[compactKey]) {
        images[compactKey] = url;
      }

      if (!seenKeys.has(baseKey)) {
        seenKeys.add(baseKey);
        entries.push({
          key: baseKey,
          name: rawName,
          fileId: resolvedId,
          url,
          ...(mimeType ? { mimeType } : {}),
        });
      }
    };

    const rawImagesObj =
      container.images ?? container.imagenes ?? parsed.images;
    if (
      rawImagesObj &&
      typeof rawImagesObj === 'object' &&
      !Array.isArray(rawImagesObj)
    ) {
      for (const [k, v] of Object.entries(
        rawImagesObj as Record<string, unknown>
      )) {
        pushImage(k, v);
      }
    }

    const rawFilesArr = container.files ?? container.archivos ?? parsed.files;
    if (Array.isArray(rawFilesArr)) {
      for (const item of rawFilesArr) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const name = String(obj.name ?? obj.nombre ?? obj.key ?? '').trim();
        const fid = String(obj.fileId ?? obj.id ?? '').trim();
        const mimeType =
          typeof obj.mimeType === 'string' ? obj.mimeType : undefined;
        if (!name) continue;
        const isImg =
          /\.(png|jpe?g|webp|gif|bmp)$/i.test(name) ||
          (mimeType?.toLowerCase().startsWith('image/') ?? false) ||
          !name.includes('.');
        if (!isImg) continue;
        pushImage(name, obj, fid, mimeType);
      }
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    return {
      ok: true,
      currentFolderId,
      currentFolderName,
      parentFolderId,
      breadcrumbs,
      folders,
      images,
      entries,
    };
  } catch (err) {
    return emptyFail(
      err instanceof Error && err.name === 'AbortError'
        ? 'Tiempo de espera agotado al navegar BASE_DE_DATOS_TERCEROS en Drive.'
        : err instanceof Error
          ? `Error al navegar Google Drive: ${err.message}`
          : 'Error de conexión al navegar Google Drive.'
    );
  } finally {
    globalThis.clearTimeout(timer);
  }
}
