import { Loader2 } from 'lucide-react';

interface BlockingLoadingOverlayProps {
  isVisible: boolean;
  message?: string;
}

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
      className="no-print fixed inset-0 z-[10500] flex items-center justify-center bg-zinc-950/60 p-4 backdrop-blur-[2px]"
    >
      <div className="flex w-full max-w-sm flex-col items-center gap-3 rounded-2xl border border-[#E5E4DF] bg-white px-8 py-7 text-center shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <Loader2
          className="h-12 w-12 animate-spin text-[#8C5A32] dark:text-[#D59B69]"
          aria-hidden="true"
        />
        <p className="font-display text-xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Cargando...
        </p>
        <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
          {message}
        </p>
      </div>
    </div>
  );
}
