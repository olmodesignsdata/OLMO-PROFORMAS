export interface ImageMatchTarget {
  producto?: string;
  codigo?: string;
  acabado?: string;
  imagen?: string;
  imagenUrl?: string;
  acabadoImagen?: string;
}

export interface ImageMatchResult<T extends ImageMatchTarget> {
  updatedItems: T[];
  matchedProductCount: number;
  matchedFinishCount: number;
  totalFilesScanned: number;
  unmatchedFileNames: string[];
}

/**
 * Normaliza un nombre de archivo (sin extensión), código o acabado para
 * emparejamiento exacto insensible a mayúsculas, tildes y espacios extras.
 */
export function normalizeImageLookupKey(raw: string): string {
  const withoutExt = String(raw ?? '')
    .trim()
    .replace(/\.[a-zA-Z0-9]{2,5}$/, '');
  return withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function extractFileStemKey(fileName: string): string {
  const base = String(fileName ?? '').split(/[\\/]/).pop() ?? fileName;
  return normalizeImageLookupKey(base);
}

/**
 * Resuelve emparejamiento puro por código de producto y nombre de acabado a
 * partir de un diccionario `claveNormalizada -> dataUrl/url`.
 */
export function matchImageMapToItems<T extends ImageMatchTarget>(
  items: T[],
  imageMap: Map<string, string>,
  options: { overwriteExisting?: boolean } = {}
): {
  updatedItems: T[];
  matchedProductCount: number;
  matchedFinishCount: number;
  usedKeys: Set<string>;
} {
  const overwrite = options.overwriteExisting === true;
  let matchedProductCount = 0;
  let matchedFinishCount = 0;
  const usedKeys = new Set<string>();

  const updatedItems = items.map((item) => {
    const codeKey = normalizeImageLookupKey(item.codigo || item.producto || '');
    const finishKey = normalizeImageLookupKey(item.acabado || '');
    let next = item;
    let changed = false;

    if (codeKey && imageMap.has(codeKey)) {
      const existingProductImg = (item.imagen || item.imagenUrl || '').trim();
      if (overwrite || !existingProductImg) {
        const matchedSrc = imageMap.get(codeKey)!;
        next = {
          ...next,
          ...(item.imagen !== undefined || !('imagenUrl' in item)
            ? { imagen: matchedSrc }
            : {}),
          ...(item.imagenUrl !== undefined || 'imagenUrl' in item
            ? { imagenUrl: matchedSrc }
            : {}),
        };
        matchedProductCount += 1;
        usedKeys.add(codeKey);
        changed = true;
      }
    }

    if (finishKey && imageMap.has(finishKey)) {
      const existingFinishImg = (item.acabadoImagen || '').trim();
      if (overwrite || !existingFinishImg) {
        const matchedSrc = imageMap.get(finishKey)!;
        next = { ...next, acabadoImagen: matchedSrc };
        matchedFinishCount += 1;
        usedKeys.add(finishKey);
        changed = true;
      }
    }

    return changed ? next : item;
  });

  return { updatedItems, matchedProductCount, matchedFinishCount, usedKeys };
}

function readFileAsCompressedDataUrl(file: File, maxDim = 900): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}.`));
    reader.onload = () => {
      const raw = String(reader.result || '');
      if (file.type === 'image/svg+xml') {
        resolve(raw);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(raw);
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        if (file.type === 'image/png' || file.type === 'image/webp') {
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const png = canvas.toDataURL('image/png');
          if (png.length <= 42_000) {
            resolve(png);
            return;
          }
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Carga múltiples archivos de imagen (o una carpeta completa mediante
 * `webkitdirectory`) y los asigna automáticamente por nombre exacto de código
 * de producto (`imagen` / `imagenUrl`) y acabado (`acabadoImagen`).
 */
export async function matchUploadedImagesToItems<T extends ImageMatchTarget>(
  files: FileList | File[],
  items: T[],
  options: { overwriteExisting?: boolean } = {}
): Promise<ImageMatchResult<T>> {
  const imageFiles = Array.from(files).filter(
    (f) =>
      f.type.startsWith('image/') ||
      /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(f.name)
  );

  const imageMap = new Map<string, string>();
  const keyToName = new Map<string, string>();

  for (const file of imageFiles) {
    const key = extractFileStemKey(file.name);
    if (!key) continue;
    try {
      const dataUrl = await readFileAsCompressedDataUrl(file);
      imageMap.set(key, dataUrl);
      keyToName.set(key, file.name);
    } catch {
      // Skip unreadable file without aborting batch
    }
  }

  const { updatedItems, matchedProductCount, matchedFinishCount, usedKeys } =
    matchImageMapToItems(items, imageMap, options);

  const unmatchedFileNames: string[] = [];
  keyToName.forEach((name, key) => {
    if (!usedKeys.has(key)) unmatchedFileNames.push(name);
  });

  return {
    updatedItems,
    matchedProductCount,
    matchedFinishCount,
    totalFilesScanned: imageFiles.length,
    unmatchedFileNames,
  };
}
