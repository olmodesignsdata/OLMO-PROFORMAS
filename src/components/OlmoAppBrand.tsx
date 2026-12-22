import { useState } from 'react';

const OLMO_LOGO_PRIMARY_URL =
  'https://lh3.googleusercontent.com/d/1PlUDro7TJHTMOK5aUf031-8KxUNlrsbM';
const OLMO_LOGO_FALLBACK_URL =
  'https://drive.google.com/uc?export=view&id=1PlUDro7TJHTMOK5aUf031-8KxUNlrsbM';

interface OlmoAppBrandProps {
  size?: 'sm' | 'lg';
}

export function OlmoAppBrand({ size = 'sm' }: OlmoAppBrandProps) {
  const [srcStage, setSrcStage] = useState<'primary' | 'fallback' | 'text'>(
    'primary'
  );

  const imgClass =
    size === 'lg'
      ? 'h-8 sm:h-9 w-auto object-contain shrink-0 dark:brightness-0 dark:invert'
      : 'h-7 w-auto object-contain shrink-0 dark:brightness-0 dark:invert';

  const appClass =
    size === 'lg'
      ? 'font-display text-lg sm:text-xl font-semibold italic tracking-tight text-zinc-700 dark:text-zinc-300'
      : 'font-display text-sm sm:text-[15px] font-semibold italic tracking-tight text-zinc-700 dark:text-zinc-300';

  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap shrink-0">
      {srcStage !== 'text' ? (
        <img
          src={
            srcStage === 'primary'
              ? OLMO_LOGO_PRIMARY_URL
              : OLMO_LOGO_FALLBACK_URL
          }
          alt="OLMO"
          className={imgClass}
          onError={() =>
            setSrcStage((prev) =>
              prev === 'primary' ? 'fallback' : 'text'
            )
          }
        />
      ) : (
        <span
          className={`font-display font-bold tracking-tight text-zinc-900 dark:text-zinc-100 ${
            size === 'lg' ? 'text-2xl' : 'text-base sm:text-[18px]'
          }`}
        >
          OLMO
        </span>
      )}
      <span className={appClass}>APP</span>
    </span>
  );
}
