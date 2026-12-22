interface BlockingLoadingOverlayProps {
  isVisible: boolean;
  message?: string;
}

/**
 * Full-screen translucent loading overlay without a white box card.
 * Features a clean looping modular kitchen architectural silhouette SVG
 * (left tall column cabinet, central range hood, upper right wall cabinet,
 * central lower oven/range with 3 knobs, and lower right base cabinet).
 */
export function BlockingLoadingOverlay({
  isVisible,
  message = 'Sincronizando información con Google Sheets y Drive...',
}: BlockingLoadingOverlayProps) {
  if (!isVisible) return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      aria-busy="true"
      onClick={(e) => e.stopPropagation()}
      className="no-print fixed inset-0 z-[10500] flex flex-col items-center justify-center bg-white/70 p-6 backdrop-blur-md dark:bg-zinc-950/75"
    >
      <style>{`
        @keyframes olmoKitchenDraw {
          0% {
            stroke-dashoffset: 1;
            opacity: 0.25;
          }
          28% {
            stroke-dashoffset: 0;
            opacity: 1;
          }
          72% {
            stroke-dashoffset: 0;
            opacity: 1;
          }
          100% {
            stroke-dashoffset: -1;
            opacity: 0.25;
          }
        }
        @keyframes olmoKitchenFill {
          0%, 14% {
            opacity: 0;
          }
          34%, 68% {
            opacity: 1;
          }
          90%, 100% {
            opacity: 0;
          }
        }
        @keyframes olmoKitchenFloat {
          0%, 100% {
            transform: translateY(0px);
          }
          50% {
            transform: translateY(-2.5px);
          }
        }
        .olmo-k-stroke {
          stroke-dasharray: 1;
          animation: olmoKitchenDraw 2.8s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
        }
        .olmo-k-d1 { animation-delay: 0s; }
        .olmo-k-d2 { animation-delay: 0.14s; }
        .olmo-k-d3 { animation-delay: 0.26s; }
        .olmo-k-d4 { animation-delay: 0.36s; }
        .olmo-k-d5 { animation-delay: 0.48s; }
        .olmo-k-fill {
          animation: olmoKitchenFill 2.8s ease-in-out infinite;
        }
        .olmo-k-wrap {
          animation: olmoKitchenFloat 2.8s ease-in-out infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .olmo-k-stroke,
          .olmo-k-fill,
          .olmo-k-wrap {
            animation: none;
            stroke-dashoffset: 0;
            opacity: 1;
          }
        }
      `}</style>

      <div className="flex max-w-sm flex-col items-center gap-4 text-center">
        <div className="olmo-k-wrap">
          <svg
            viewBox="0 0 220 150"
            className="h-32 w-44 text-[#2C2A27] dark:text-zinc-100"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {/* Subtle base floor line */}
            <line
              x1="12"
              y1="136"
              x2="208"
              y2="136"
              strokeWidth="1.5"
              className="text-[#8C5A32]/60 dark:text-[#D59B69]/60 olmo-k-stroke olmo-k-d1"
              pathLength="1"
            />

            {/* Soft architectural fill tint behind modules */}
            <g className="olmo-k-fill fill-[#8C5A32]/[0.07] dark:fill-[#D59B69]/[0.12]" stroke="none">
              <rect x="20" y="20" width="46" height="114" rx="2" />
              <path d="M84 20 H126 V39 L142 56 H68 L84 39 Z" />
              <rect x="144" y="20" width="56" height="44" rx="2" />
              <rect x="68" y="88" width="74" height="46" rx="2" />
              <rect x="144" y="88" width="56" height="46" rx="2" />
            </g>

            {/* 1. Tall column cabinet on left + vertical handle */}
            <g className="olmo-k-stroke olmo-k-d1">
              <rect x="20" y="20" width="46" height="114" rx="2" strokeWidth="2.4" pathLength="1" />
              <line x1="20" y1="126" x2="66" y2="126" strokeWidth="1.2" pathLength="1" />
              <line x1="57" y1="62" x2="57" y2="86" strokeWidth="2.4" className="text-[#8C5A32] dark:text-[#D59B69]" pathLength="1" />
            </g>

            {/* 2. Central range hood above */}
            <g className="olmo-k-stroke olmo-k-d2">
              <path
                d="M94 20 V38 L76 58 H134 L116 38 V20 Z"
                strokeWidth="2.4"
                pathLength="1"
              />
              <line x1="76" y1="53" x2="134" y2="53" strokeWidth="1.3" pathLength="1" />
            </g>

            {/* 3. Upper right wall cabinet + vertical handle */}
            <g className="olmo-k-stroke olmo-k-d3">
              <rect x="144" y="20" width="56" height="44" rx="2" strokeWidth="2.4" pathLength="1" />
              <line x1="172" y1="20" x2="172" y2="64" strokeWidth="1.3" pathLength="1" />
              <line x1="166" y1="36" x2="166" y2="54" strokeWidth="2.2" className="text-[#8C5A32] dark:text-[#D59B69]" pathLength="1" />
            </g>

            {/* Countertop line spanning lower modules */}
            <line
              x1="66"
              y1="88"
              x2="202"
              y2="88"
              strokeWidth="3"
              className="olmo-k-stroke olmo-k-d4"
              pathLength="1"
            />

            {/* 4. Central lower oven/range module with 3 knobs */}
            <g className="olmo-k-stroke olmo-k-d4">
              <rect x="68" y="88" width="74" height="46" rx="1.5" strokeWidth="2.4" pathLength="1" />
              <line x1="68" y1="100" x2="142" y2="100" strokeWidth="1.3" pathLength="1" />
              {/* Oven window */}
              <rect x="78" y="108" width="54" height="19" rx="1.5" strokeWidth="1.7" pathLength="1" />
              {/* Oven handle */}
              <line x1="86" y1="104.5" x2="124" y2="104.5" strokeWidth="1.8" className="text-[#8C5A32] dark:text-[#D59B69]" pathLength="1" />
              {/* 3 control knobs */}
              <circle cx="92" cy="94" r="2.2" fill="currentColor" stroke="none" />
              <circle cx="105" cy="94" r="2.2" fill="currentColor" stroke="none" />
              <circle cx="118" cy="94" r="2.2" fill="currentColor" stroke="none" />
            </g>

            {/* 5. Lower right base cabinet + vertical handle */}
            <g className="olmo-k-stroke olmo-k-d5">
              <rect x="144" y="88" width="56" height="46" rx="1.5" strokeWidth="2.4" pathLength="1" />
              <line x1="172" y1="88" x2="172" y2="134" strokeWidth="1.3" pathLength="1" />
              <line x1="166" y1="98" x2="166" y2="114" strokeWidth="2.2" className="text-[#8C5A32] dark:text-[#D59B69]" pathLength="1" />
              <line x1="68" y1="126" x2="200" y2="126" strokeWidth="1.2" pathLength="1" />
            </g>
          </svg>
        </div>

        <div className="space-y-1.5">
          <p className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Cargando...
          </p>
          <p className="text-xs font-medium leading-relaxed text-zinc-700 dark:text-zinc-300">
            {message}
          </p>
        </div>
      </div>
    </div>
  );
}
