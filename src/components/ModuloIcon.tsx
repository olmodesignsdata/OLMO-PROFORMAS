import { ModuloIconId } from '../types/proforma';

export interface ModuloIconOption {
  id: ModuloIconId;
  label: string;
  shortLabel: string;
}

// Registry preparado para ampliar fácilmente con nuevos íconos de modulación
export const MODULO_ICON_OPTIONS: ModuloIconOption[] = [
  { id: 'bajo_1_puerta', label: 'Bajo 1 puerta', shortLabel: '1P' },
  { id: 'bajo_2_puertas', label: 'Bajo 2 puertas', shortLabel: '2P' },
  { id: 'bajo_2_gavetas', label: 'Bajo 2 gavetas', shortLabel: '2G' },
  { id: 'bajo_3_gavetas', label: 'Bajo 3 gavetas', shortLabel: '3G' },
  { id: 'filler', label: 'Filler (regleta vertical)', shortLabel: 'FIL' },
];

export function isValidModuloIconId(raw: unknown): raw is ModuloIconId {
  if (typeof raw !== 'string') return false;
  return MODULO_ICON_OPTIONS.some((opt) => opt.id === raw);
}

export function getModuloIconLabel(id?: ModuloIconId): string {
  if (!id) return '';
  return MODULO_ICON_OPTIONS.find((opt) => opt.id === id)?.label ?? '';
}

/**
 * Resolves the effective display icon following strict priority:
 * 1. Individual module icon (`iconoModulo`)
 * 2. Family inherited icon (`familiaIcono`, or peer fallback from map)
 * 3. `undefined` (caller falls back to category icon)
 */
export function resolveEffectiveModuloIcon(
  modulo: {
    iconoModulo?: ModuloIconId;
    familiaIcono?: ModuloIconId;
    familiaId?: string;
  },
  familyIconFallbackMap?: Map<string, ModuloIconId>
): ModuloIconId | undefined {
  if (isValidModuloIconId(modulo.iconoModulo)) return modulo.iconoModulo;
  if (isValidModuloIconId(modulo.familiaIcono)) return modulo.familiaIcono;
  const fid = modulo.familiaId?.trim();
  if (fid && familyIconFallbackMap) {
    const famIcon = familyIconFallbackMap.get(fid);
    if (isValidModuloIconId(famIcon)) return famIcon;
  }
  return undefined;
}

/**
 * Extracts numeric width (A) and height (H) in mm from a dimension string like "50x810x600".
 */
export function parseQuickWidthHeightMm(
  dimensiones?: string
): { widthMm?: number; heightMm?: number } {
  if (!dimensiones) return {};
  const match = dimensiones.match(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)/i);
  if (!match) return {};
  const w = Number(match[1].replace(',', '.'));
  const h = Number(match[2].replace(',', '.'));
  return {
    ...(Number.isFinite(w) && w > 0 ? { widthMm: w } : {}),
    ...(Number.isFinite(h) && h > 0 ? { heightMm: h } : {}),
  };
}

export function ModuloIconSvg({
  id,
  className = 'h-5 w-5',
  widthMm,
  heightMm,
}: {
  id: ModuloIconId;
  className?: string;
  widthMm?: number;
  heightMm?: number;
}) {
  if (id === 'filler') {
    // Proportional narrow vertical strip respecting A/H ratio with a legible minimum width
    const ratio =
      widthMm && heightMm && widthMm > 0 && heightMm > 0
        ? widthMm / heightMm
        : 0.22;
    const stripW = Math.min(12, Math.max(5.5, ratio * 20));
    const stripX = 12 - stripW / 2;
    const stripY = 2.5;
    const stripH = 19;
    const hatchYs = [6, 9.5, 13, 16.5, 19.5];

    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        {/* Subtle vertical strip fill */}
        <rect
          x={stripX}
          y={stripY}
          width={stripW}
          height={stripH}
          rx={1}
          fill="currentColor"
          fillOpacity={0.12}
        />
        {/* Crisp outer frame */}
        <rect x={stripX} y={stripY} width={stripW} height={stripH} rx={1} />
        {/* Soft diagonal hatching marks inside the filler */}
        {hatchYs.map((hy) => (
          <line
            key={hy}
            x1={stripX + 0.8}
            y1={hy}
            x2={stripX + stripW - 0.8}
            y2={Math.max(stripY + 0.8, hy - Math.min(2.6, stripW * 0.45))}
            strokeWidth={0.9}
            opacity={0.45}
          />
        ))}
        {/* Subtle vertical dimension ticks at top/bottom */}
        <line
          x1={stripX - 1.5}
          y1={stripY}
          x2={stripX + stripW + 1.5}
          y2={stripY}
          strokeWidth={1}
          opacity={0.4}
        />
        <line
          x1={stripX - 1.5}
          y1={stripY + stripH}
          x2={stripX + stripW + 1.5}
          y2={stripY + stripH}
          strokeWidth={1}
          opacity={0.4}
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Outer cabinet frame */}
      <rect x="3" y="3" width="18" height="17" rx="1.5" />
      {/* Plinth / zócalo */}
      <line x1="3" y1="18" x2="21" y2="18" />
      {id === 'bajo_1_puerta' && (
        <line x1="16.5" y1="8.5" x2="16.5" y2="11.5" />
      )}
      {id === 'bajo_2_puertas' && (
        <>
          <line x1="12" y1="3" x2="12" y2="18" />
          <line x1="9.5" y1="8.5" x2="9.5" y2="11.5" />
          <line x1="14.5" y1="8.5" x2="14.5" y2="11.5" />
        </>
      )}
      {id === 'bajo_2_gavetas' && (
        <>
          <line x1="3" y1="10.5" x2="21" y2="10.5" />
          <line x1="9.5" y1="6.75" x2="14.5" y2="6.75" />
          <line x1="9.5" y1="14.25" x2="14.5" y2="14.25" />
        </>
      )}
      {id === 'bajo_3_gavetas' && (
        <>
          <line x1="3" y1="8" x2="21" y2="8" />
          <line x1="3" y1="13" x2="21" y2="13" />
          <line x1="9.5" y1="5.5" x2="14.5" y2="5.5" />
          <line x1="9.5" y1="10.5" x2="14.5" y2="10.5" />
          <line x1="9.5" y1="15.5" x2="14.5" y2="15.5" />
        </>
      )}
    </svg>
  );
}

/**
 * Computes diagonal hatching segments clipped cleanly inside the filler rectangle.
 */
function buildFillerHatchSegments(
  x: number,
  y: number,
  w: number,
  h: number
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const step = Math.max(48, Math.min(96, Math.max(w * 0.9, 54)));
  const segs: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
  for (let offset = -h; offset < w + h; offset += step) {
    // Line y_rel = -(x_rel - offset) => slope -1 inside [0, w] x [0, h]
    let x1 = offset;
    let y1 = 0;
    let x2 = offset - h;
    let y2 = h;
    // Clip to [0, w]
    if (x1 > w) {
      const dx = x1 - w;
      x1 = w;
      y1 = dx;
    }
    if (x2 < 0) {
      const dx = -x2;
      x2 = 0;
      y2 = h - dx;
    }
    if (x1 < 0 || x2 > w || y1 > h || y2 < 0) continue;
    segs.push({ x1: x + x1, y1: y + y1, x2: x + x2, y2: y + y2 });
  }
  return segs;
}

/**
 * Generates clean SVG lines representing the module's door/drawer/filler front in elevation views
 * (used in standalone SVG/CAD/bosquejo export).
 */
export function getModuloElevationFrontLinesMarkup(
  id: ModuloIconId | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  stroke: string,
  flipped: boolean
): string {
  if (id === 'filler') {
    const hatch = buildFillerHatchSegments(x, y, w, h);
    const cx = x + w / 2;
    const sw = Math.max(4, Math.min(8, w * 0.1));
    const lines = [
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${stroke}" fill-opacity="0.08" stroke="none"/>`,
      `<line x1="${cx}" y1="${y + 24}" x2="${cx}" y2="${y + h - 24}" stroke="${stroke}" stroke-width="${sw}" stroke-dasharray="36 28" opacity="0.32"/>`,
      ...hatch.map(
        (s) =>
          `<line x1="${s.x1.toFixed(1)}" y1="${s.y1.toFixed(1)}" x2="${s.x2.toFixed(1)}" y2="${s.y2.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" opacity="0.28"/>`
      ),
    ];
    return lines.join('');
  }

  const inset = Math.max(12, Math.min(28, w * 0.04));
  const ix = x + inset;
  const iy = y + inset;
  const iw = Math.max(10, w - inset * 2);
  const ih = Math.max(10, h - inset * 2);
  const sw = 10;

  if (!id || id === 'bajo_1_puerta') {
    const handleX = flipped ? ix + iw * 0.14 : ix + iw * 0.86;
    const midY = iy + ih * 0.35;
    return [
      `<line x1="${handleX}" y1="${midY - ih * 0.1}" x2="${handleX}" y2="${midY + ih * 0.1}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65" stroke-linecap="round"/>`,
      `<line x1="${flipped ? ix + iw : ix}" y1="${iy}" x2="${handleX}" y2="${iy + ih * 0.5}" stroke="${stroke}" stroke-width="${Math.max(4, sw * 0.55)}" stroke-dasharray="28 24" opacity="0.28"/>`,
      `<line x1="${flipped ? ix + iw : ix}" y1="${iy + ih}" x2="${handleX}" y2="${iy + ih * 0.5}" stroke="${stroke}" stroke-width="${Math.max(4, sw * 0.55)}" stroke-dasharray="28 24" opacity="0.28"/>`,
    ].join('');
  }
  if (id === 'bajo_2_puertas') {
    const cx = x + w / 2;
    const handleOff = Math.max(24, iw * 0.08);
    const midY = iy + ih * 0.35;
    return [
      `<line x1="${cx}" y1="${iy}" x2="${cx}" y2="${iy + ih}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65"/>`,
      `<line x1="${cx - handleOff}" y1="${midY - ih * 0.1}" x2="${cx - handleOff}" y2="${midY + ih * 0.1}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65" stroke-linecap="round"/>`,
      `<line x1="${cx + handleOff}" y1="${midY - ih * 0.1}" x2="${cx + handleOff}" y2="${midY + ih * 0.1}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65" stroke-linecap="round"/>`,
    ].join('');
  }
  if (id === 'bajo_2_gavetas') {
    const midY = iy + ih / 2;
    const hLen = Math.min(180, iw * 0.36);
    const cx = x + w / 2;
    return [
      `<line x1="${ix}" y1="${midY}" x2="${ix + iw}" y2="${midY}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65"/>`,
      `<line x1="${cx - hLen / 2}" y1="${iy + ih * 0.25}" x2="${cx + hLen / 2}" y2="${iy + ih * 0.25}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65" stroke-linecap="round"/>`,
      `<line x1="${cx - hLen / 2}" y1="${iy + ih * 0.75}" x2="${cx + hLen / 2}" y2="${iy + ih * 0.75}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65" stroke-linecap="round"/>`,
    ].join('');
  }
  // bajo_3_gavetas
  const y1 = iy + ih / 3;
  const y2 = iy + (ih * 2) / 3;
  const hLen = Math.min(180, iw * 0.36);
  const cx = x + w / 2;
  return [
    `<line x1="${ix}" y1="${y1}" x2="${ix + iw}" y2="${y1}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65"/>`,
    `<line x1="${ix}" y1="${y2}" x2="${ix + iw}" y2="${y2}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65"/>`,
    `<line x1="${cx - hLen / 2}" y1="${iy + ih / 6}" x2="${cx + hLen / 2}" y2="${iy + ih / 6}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65" stroke-linecap="round"/>`,
    `<line x1="${cx - hLen / 2}" y1="${iy + ih / 2}" x2="${cx + hLen / 2}" y2="${iy + ih / 2}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65" stroke-linecap="round"/>`,
    `<line x1="${cx - hLen / 2}" y1="${iy + (ih * 5) / 6}" x2="${cx + hLen / 2}" y2="${iy + (ih * 5) / 6}" stroke="${stroke}" stroke-width="${sw}" opacity="0.65" stroke-linecap="round"/>`,
  ].join('');
}

export function ModuloElevationFrontLines({
  id,
  x,
  y,
  w,
  h,
  stroke,
  flipped,
}: {
  id?: ModuloIconId;
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  flipped: boolean;
}) {
  if (id === 'filler') {
    const hatch = buildFillerHatchSegments(x, y, w, h);
    const cx = x + w / 2;
    const sw = Math.max(4, Math.min(8, w * 0.1));
    return (
      <g>
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          fill={stroke}
          fillOpacity={0.08}
          stroke="none"
        />
        <line
          x1={cx}
          y1={y + 24}
          x2={cx}
          y2={y + h - 24}
          stroke={stroke}
          strokeWidth={sw}
          strokeDasharray="36 28"
          opacity={0.32}
        />
        {hatch.map((s, idx) => (
          <line
            key={idx}
            x1={s.x1}
            y1={s.y1}
            x2={s.x2}
            y2={s.y2}
            stroke={stroke}
            strokeWidth={sw}
            opacity={0.28}
          />
        ))}
      </g>
    );
  }

  const inset = Math.max(12, Math.min(28, w * 0.04));
  const ix = x + inset;
  const iy = y + inset;
  const iw = Math.max(10, w - inset * 2);
  const ih = Math.max(10, h - inset * 2);
  const sw = 10;

  if (!id || id === 'bajo_1_puerta') {
    const handleX = flipped ? ix + iw * 0.14 : ix + iw * 0.86;
    const midY = iy + ih * 0.35;
    return (
      <g>
        <line
          x1={handleX}
          y1={midY - ih * 0.1}
          x2={handleX}
          y2={midY + ih * 0.1}
          stroke={stroke}
          strokeWidth={sw}
          opacity={0.65}
          strokeLinecap="round"
        />
        <line
          x1={flipped ? ix + iw : ix}
          y1={iy}
          x2={handleX}
          y2={iy + ih * 0.5}
          stroke={stroke}
          strokeWidth={Math.max(4, sw * 0.55)}
          strokeDasharray="28 24"
          opacity={0.28}
        />
        <line
          x1={flipped ? ix + iw : ix}
          y1={iy + ih}
          x2={handleX}
          y2={iy + ih * 0.5}
          stroke={stroke}
          strokeWidth={Math.max(4, sw * 0.55)}
          strokeDasharray="28 24"
          opacity={0.28}
        />
      </g>
    );
  }
  if (id === 'bajo_2_puertas') {
    const cx = x + w / 2;
    const handleOff = Math.max(24, iw * 0.08);
    const midY = iy + ih * 0.35;
    return (
      <g>
        <line x1={cx} y1={iy} x2={cx} y2={iy + ih} stroke={stroke} strokeWidth={sw} opacity={0.65} />
        <line
          x1={cx - handleOff}
          y1={midY - ih * 0.1}
          x2={cx - handleOff}
          y2={midY + ih * 0.1}
          stroke={stroke}
          strokeWidth={sw}
          opacity={0.65}
          strokeLinecap="round"
        />
        <line
          x1={cx + handleOff}
          y1={midY - ih * 0.1}
          x2={cx + handleOff}
          y2={midY + ih * 0.1}
          stroke={stroke}
          strokeWidth={sw}
          opacity={0.65}
          strokeLinecap="round"
        />
      </g>
    );
  }
  if (id === 'bajo_2_gavetas') {
    const midY = iy + ih / 2;
    const hLen = Math.min(180, iw * 0.36);
    const cx = x + w / 2;
    return (
      <g>
        <line x1={ix} y1={midY} x2={ix + iw} y2={midY} stroke={stroke} strokeWidth={sw} opacity={0.65} />
        <line
          x1={cx - hLen / 2}
          y1={iy + ih * 0.25}
          x2={cx + hLen / 2}
          y2={iy + ih * 0.25}
          stroke={stroke}
          strokeWidth={sw}
          opacity={0.65}
          strokeLinecap="round"
        />
        <line
          x1={cx - hLen / 2}
          y1={iy + ih * 0.75}
          x2={cx + hLen / 2}
          y2={iy + ih * 0.75}
          stroke={stroke}
          strokeWidth={sw}
          opacity={0.65}
          strokeLinecap="round"
        />
      </g>
    );
  }
  const y1 = iy + ih / 3;
  const y2 = iy + (ih * 2) / 3;
  const hLen = Math.min(180, iw * 0.36);
  const cx = x + w / 2;
  return (
    <g>
      <line x1={ix} y1={y1} x2={ix + iw} y2={y1} stroke={stroke} strokeWidth={sw} opacity={0.65} />
      <line x1={ix} y1={y2} x2={ix + iw} y2={y2} stroke={stroke} strokeWidth={sw} opacity={0.65} />
      <line
        x1={cx - hLen / 2}
        y1={iy + ih / 6}
        x2={cx + hLen / 2}
        y2={iy + ih / 6}
        stroke={stroke}
        strokeWidth={sw}
        opacity={0.65}
        strokeLinecap="round"
      />
      <line
        x1={cx - hLen / 2}
        y1={iy + ih / 2}
        x2={cx + hLen / 2}
        y2={iy + ih / 2}
        stroke={stroke}
        strokeWidth={sw}
        opacity={0.65}
        strokeLinecap="round"
      />
      <line
        x1={cx - hLen / 2}
        y1={iy + (ih * 5) / 6}
        x2={cx + hLen / 2}
        y2={iy + (ih * 5) / 6}
        stroke={stroke}
        strokeWidth={sw}
        opacity={0.65}
        strokeLinecap="round"
      />
    </g>
  );
}
