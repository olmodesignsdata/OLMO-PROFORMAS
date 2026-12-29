import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BATCH_PAGES = 4;
const MAX_IMAGE_BASE64_LEN = 6_000_000;

interface IncomingPage {
  pageNum: number;
  mimeType: string;
  data: string;
}

interface ExtractedGeminiItem {
  paginaOrigen: number;
  ambiente: string;
  codigo: string;
  descripcion: string;
  acabado: string;
  cantidad: number;
  precioListaUsd: number;
  needsReview: boolean;
  reviewReason: string;
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isRetryableStatus(status?: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

function extractHttpStatus(err: unknown): number {
  if (err && typeof err === 'object') {
    const rec = err as { status?: unknown; statusCode?: unknown; code?: unknown };
    const candidates = [rec.status, rec.statusCode, rec.code];
    for (const c of candidates) {
      if (typeof c === 'number' && c >= 400 && c <= 599) return c;
    }
    const msg = err instanceof Error ? err.message : '';
    if (/\b403\b|PERMISSION_DENIED/i.test(msg)) return 403;
    if (/\b429\b|RESOURCE_EXHAUSTED/i.test(msg)) return 429;
    if (/\b400\b|API_KEY_INVALID|INVALID_ARGUMENT/i.test(msg)) return 400;
    if (/\b404\b|NOT_FOUND/i.test(msg)) return 404;
  }
  return 500;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeNumber(value: unknown, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(num) ? num : fallback;
}

function sanitizeText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          paginaOrigen: { type: 'integer' },
          ambiente: { type: 'string' },
          codigo: { type: 'string' },
          descripcion: { type: 'string' },
          acabado: { type: 'string' },
          cantidad: { type: 'number' },
          precioListaUsd: { type: 'number' },
          needsReview: { type: 'boolean' },
          reviewReason: { type: 'string' },
        },
        required: [
          'paginaOrigen',
          'ambiente',
          'codigo',
          'descripcion',
          'acabado',
          'cantidad',
          'precioListaUsd',
          'needsReview',
          'reviewReason',
        ],
      },
    },
  },
  required: ['items'],
};

async function handleExtractProformaPages(req: Request, res: Response): Promise<void> {
  const ai = createGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'El respaldo con Gemini no está disponible en este entorno porque falta configurar GEMINI_API_KEY en Settings > Secrets.',
    });
    return;
  }

  const body = req.body as { pages?: unknown; defaultAmbiente?: unknown } | undefined;
  const rawPages = Array.isArray(body?.pages) ? body.pages : null;
  if (!rawPages || rawPages.length === 0 || rawPages.length > MAX_BATCH_PAGES) {
    res.status(400).json({
      error: `El lote debe contener entre 1 y ${MAX_BATCH_PAGES} páginas.`,
    });
    return;
  }

  const pages: IncomingPage[] = [];
  const validPageNums = new Set<number>();

  for (const entry of rawPages) {
    if (!entry || typeof entry !== 'object') {
      res.status(400).json({ error: 'Formato de página inválido.' });
      return;
    }
    const rec = entry as { pageNum?: unknown; mimeType?: unknown; data?: unknown };
    const pageNum = Number(rec.pageNum);
    const mimeType = String(rec.mimeType ?? '').trim().toLowerCase();
    const rawData = String(rec.data ?? '').trim();

    if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > 2000) {
      res.status(400).json({ error: 'Número de página fuera de rango.' });
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
      res.status(400).json({ error: 'Tipo de imagen no permitido.' });
      return;
    }
    if (!rawData || rawData.length > MAX_IMAGE_BASE64_LEN) {
      res.status(400).json({ error: `Imagen de la página ${pageNum} vacía o demasiado grande.` });
      return;
    }
    if (!/^[A-Za-z0-9+/=\s]+$/.test(rawData)) {
      res.status(400).json({ error: `Imagen de la página ${pageNum} en formato base64 inválido.` });
      return;
    }

    pages.push({ pageNum, mimeType, data: rawData.replace(/\s+/g, '') });
    validPageNums.add(pageNum);
  }

  const defaultAmbiente = sanitizeText(body?.defaultAmbiente, 80) || 'General';

  const contentBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [
    {
      type: 'text',
      text: [
        'Extrae TODAS las partidas/ítems de mobiliario, accesorios o equipamiento cotizados en las siguientes páginas de una proforma de terceros.',
        `Usa "${defaultAmbiente}" como ambiente por defecto si no aparece un encabezado de ambiente antes del ítem.`,
        'Reglas estrictas:',
        '- Agrupa líneas que pertenezcan al mismo SKU/código (ej. 8MGNRLSNSN, 1JR100, 9DPU13SNSN) aunque el precio (USD $...), la cantidad (Qty ...) o el acabado estén en líneas distintas.',
        '- Detecta el ambiente activo (ej. KITCHEN, POWDER, BATHROOM 1, MASTER 1, LAUNDRY, CLOSET, VANITY, etc.) y asígnalo a cada ítem.',
        '- Usa el precio UNITARIO en USD (precioListaUsd). Si solo hay un precio total de línea y Qty > 1, divide para obtener el unitario o marca needsReview: true con reviewReason explicando la duda.',
        '- No inventes precios ni códigos. No incluyas subtotales, totales generales, impuestos, fletes, descuentos, términos ni encabezados de tabla.',
        '- Si un ítem es legible pero el precio o la cantidad es faltante o dudosa, inclúyelo igualmente con needsReview: true y un reviewReason breve en español.',
        '- Devuelve siempre el número exacto de página en paginaOrigen según la etiqueta "--- PÁGINA N ---".',
        '- Si una página no contiene partidas cotizadas (por ejemplo portada, planos sin precios, especificaciones o términos), devuelve items vacío para esa página.',
      ].join('\n'),
    },
  ];

  for (const p of pages) {
    contentBlocks.push({
      type: 'text',
      text: `--- PÁGINA ${p.pageNum} ---`,
    });
    contentBlocks.push({
      type: 'image',
      mime_type: p.mimeType,
      data: p.data,
    });
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: contentBlocks,
        system_instruction:
          'Eres un extractor estructurado de partidas de cotizaciones/proformas de mobiliario y diseño arquitectónico. Responde únicamente en JSON válido que cumpla exactamente el esquema solicitado.',
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EXTRACTION_SCHEMA,
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim() || '{"items":[]}';
      const parsed = JSON.parse(rawJson) as { items?: unknown };
      const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];

      const items: ExtractedGeminiItem[] = rawItems
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object'))
        .map((it, idx) => {
          const rawPage = Math.round(sanitizeNumber(it.paginaOrigen, pages[0].pageNum));
          const paginaOrigen = validPageNums.has(rawPage) ? rawPage : pages[0].pageNum;
          const codigo = sanitizeText(it.codigo, 40).toUpperCase() || `ITEM-${idx + 1}`;
          const descripcion = sanitizeText(it.descripcion, 600) || codigo;
          const ambiente = sanitizeText(it.ambiente, 80) || defaultAmbiente;
          const acabado = sanitizeText(it.acabado, 180);
          const cantidad = Math.max(0, sanitizeNumber(it.cantidad, 1));
          const precioListaUsd = Math.max(0, sanitizeNumber(it.precioListaUsd, 0));

          const autoReasons: string[] = [];
          if (precioListaUsd <= 0) autoReasons.push('Precio faltante o en 0');
          if (cantidad <= 0) autoReasons.push('Cantidad faltante o en 0');
          if (/^ITEM-\d+$/i.test(codigo)) autoReasons.push('Código no detectado');
          const modelReason = sanitizeText(it.reviewReason, 160);
          const needsReview = Boolean(it.needsReview) || autoReasons.length > 0;
          const reviewReason = needsReview
            ? [modelReason, ...autoReasons].filter(Boolean).join(' · ')
            : '';

          return {
            paginaOrigen,
            ambiente,
            codigo,
            descripcion,
            acabado,
            cantidad: cantidad > 0 ? cantidad : 1,
            precioListaUsd: Math.round((precioListaUsd + Number.EPSILON) * 100) / 100,
            needsReview,
            reviewReason,
          };
        });

      res.json({ items });
      return;
    } catch (err) {
      lastError = err;
      const status = extractHttpStatus(err);
      if (attempt < 2 && isRetryableStatus(status)) {
        await sleep(600 * Math.pow(2, attempt));
        continue;
      }
      break;
    }
  }

  const status = extractHttpStatus(lastError);
  let message =
    lastError instanceof Error ? lastError.message : 'Error al procesar páginas con Gemini.';
  if (status === 403 || status === 400) {
    message = `No se pudo autenticar con Gemini (${status}). Verifica la clave en Settings > Secrets.`;
  } else if (status === 429) {
    message =
      'Se alcanzó el límite de solicitudes de Gemini (429). Intenta nuevamente en unos segundos o revisa la cuota en Settings > Secrets.';
  } else if (status === 404) {
    message = 'El modelo configurado para extracción con Gemini no respondió (404).';
  }
  res.status(status).json({ error: message });
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.post('/api/gemini/extract-proforma-pages', (req, res) => {
    void handleExtractProformaPages(req, res);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OLMO server listening on http://localhost:${PORT}`);
  });
}

void startServer();
