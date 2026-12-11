import { useEffect, useState } from 'react';
import { Gamepad2 } from 'lucide-react';

interface PosterImageProps {
  title: string;
  genre: string;
  posterUrl?: string;
  previewSrc?: string | null;
  className?: string;
}

export function PosterImage({
  title,
  genre,
  posterUrl,
  previewSrc = null,
  className = '',
}: PosterImageProps) {
  const [loadError, setLoadError] = useState(false);

  const resolvedSrc = previewSrc || posterUrl || null;

  useEffect(() => {
    setLoadError(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || loadError) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br from-[#18181D] via-[#101014] to-[#0A0A0D] flex flex-col items-center justify-center p-6 text-center ${className}`}
      >
        <Gamepad2 className="w-8 h-8 text-[#52525B] mb-3" aria-hidden="true" />
        <p className="font-display text-base font-semibold text-[#E4E4E7] line-clamp-2 max-w-[18ch]">
          {title || 'Untitled Game'}
        </p>
        <p className="mt-1 text-xs text-[#71717A]">{genre}</p>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={`${title || 'Game'} poster artwork`}
      referrerPolicy="no-referrer"
      onError={() => setLoadError(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}
