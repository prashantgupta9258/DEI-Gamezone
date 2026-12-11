import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Maximize2, Minimize2, RotateCw, X } from 'lucide-react';
import type { GameRecord } from '../types/game';
import { BuiltInGameCanvas } from './BuiltInGameCanvas';

interface GamePlayerModalProps {
  game: GameRecord | null;
  onClose: () => void;
}

export function GamePlayerModal({ game, onClose }: GamePlayerModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const wasNativeFullscreenRef = useRef(false);
  const closingRef = useRef(false);

  const [reloadKey, setReloadKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);

  const handleClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!game) return;
    closingRef.current = false;
    wasNativeFullscreenRef.current = false;
    setIsNativeFullscreen(Boolean(document.fullscreenElement));

    // Lock body scroll while game is full screen
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Enter browser native fullscreen by default when opening Play Now
    const el = containerRef.current;
    if (el && !document.fullscreenElement && typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => {
        // Fallback: edge-to-edge full-viewport mode is already active
      });
    }

    const onFullscreenChange = () => {
      const active = document.fullscreenElement === containerRef.current;
      setIsNativeFullscreen(active);
      if (active) {
        wasNativeFullscreenRef.current = true;
      } else if (wasNativeFullscreenRef.current && !closingRef.current) {
        // User pressed ESC to exit native fullscreen -> close game immediately
        handleClose();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [game, handleClose]);

  if (!game) return null;

  const isBuiltIn = game.playUrl.startsWith('builtin://');
  const builtInSlug = isBuiltIn ? game.playUrl.replace('builtin://', '') : '';

  const handleToggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      wasNativeFullscreenRef.current = false;
      void document.exitFullscreen().catch(() => {});
    } else if (typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => {});
    }
  };

  const handleCopyLink = async () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?game=${encodeURIComponent(game.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${game.title}`}
      className="fixed inset-0 z-50 w-screen h-screen bg-[#050505] flex flex-col overflow-hidden"
    >
      {/* Compact Full-Screen Control Strip */}
      <div className="h-12 px-4 bg-[#09090C] border-b border-[#1F1F25] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="font-display text-sm sm:text-base font-semibold text-white truncate">
            {game.title}
          </h2>
          <span className="hidden sm:inline text-xs text-[#A1A1AA] truncate">
            {game.genre} · <span className="font-mono tabular-nums">{game.playCount}</span> plays
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#D4D4D8] hover:text-white bg-[#141418] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            title="Reload game"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Reload</span>
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#D4D4D8] hover:text-white bg-[#141418] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span className="hidden md:inline">{copied ? 'Copied' : 'Copy Link'}</span>
          </button>

          {!isBuiltIn && (
            <a
              href={game.playUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#E4E4E7] hover:text-white bg-[#141418] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open Direct</span>
            </a>
          )}

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="inline-flex items-center justify-center w-8 h-8 text-[#D4D4D8] hover:text-white bg-[#141418] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg transition-colors duration-150 cursor-pointer shrink-0"
            aria-label={isNativeFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
            title={isNativeFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          >
            {isNativeFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Close game (ESC)"
            title="Close game (ESC)"
          >
            <X className="w-3.5 h-3.5" />
            <span>ESC</span>
          </button>
        </div>
      </div>

      {/* Edge-to-Edge Full-Screen Game Viewport */}
      <div className="relative flex-1 w-full min-h-0 bg-black overflow-hidden">
        {isBuiltIn ? (
          <BuiltInGameCanvas key={reloadKey} gameSlug={builtInSlug} title={game.title} />
        ) : (
          <iframe
            key={reloadKey}
            src={game.playUrl}
            title={game.title}
            className="w-full h-full border-0 bg-black"
            allow="fullscreen; gamepad; autoplay; clipboard-read; clipboard-write"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-pointer-lock"
          />
        )}
      </div>
    </div>
  );
}
