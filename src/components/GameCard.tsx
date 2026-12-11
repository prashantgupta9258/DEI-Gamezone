import { useState } from 'react';
import { Pencil, Play, Trash2 } from 'lucide-react';
import type { GameRecord } from '../types/game';
import { PosterImage } from './PosterImage';

interface GameCardProps {
  game: GameRecord;
  isAdmin: boolean;
  onPlay: (game: GameRecord) => void;
  onEdit: (game: GameRecord) => void;
  onDelete: (game: GameRecord) => Promise<void>;
}

export function GameCard({ game, isAdmin, onPlay, onEdit, onDelete }: GameCardProps) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(game);
    } finally {
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  return (
    <article className="group flex flex-col">
      {/* 3:4 Poster Frame */}
      <div className="relative aspect-[3/4] w-full rounded-xl overflow-hidden bg-[#101014] border border-[#222228]">
        <button
          type="button"
          onClick={() => onPlay(game)}
          className="block w-full h-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E11D48] focus-visible:outline-offset-2"
          aria-label={`Play ${game.title}`}
        >
          <PosterImage
            title={game.title}
            genre={game.genre}
            posterUrl={game.posterUrl}
            className="transition-transform duration-200 ease-out group-hover:scale-[1.03]"
          />

          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent opacity-80 group-hover:opacity-100 transition-opacity duration-200" />

          <div className="absolute inset-x-0 bottom-0 p-4 flex items-end justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#E11D48] group-hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0">
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              Play Now
            </span>
          </div>
        </button>

        {/* Admin-only Edit / Delete Controls */}
        {isAdmin && !confirmingDelete && (
          <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
            <button
              type="button"
              onClick={() => onEdit(game)}
              aria-label={`Edit ${game.title}`}
              title="Edit game"
              className="w-9 h-9 rounded-lg bg-black/75 hover:bg-black text-[#E4E4E7] hover:text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              aria-label={`Delete ${game.title}`}
              title="Delete game"
              className="w-9 h-9 rounded-lg bg-black/75 hover:bg-[#9F1239] text-[#E4E4E7] hover:text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Inline delete confirmation overlay */}
        {isAdmin && confirmingDelete && (
          <div className="absolute inset-0 bg-black/90 p-5 flex flex-col items-center justify-center text-center gap-3">
            <p className="text-sm font-medium text-white">Remove {game.title}?</p>
            <p className="text-xs text-[#A1A1AA]">
              This removes the game and poster from DEI Gamezone.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {deleting ? 'Removing...' : 'Delete'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
                className="px-3.5 py-2 text-xs font-medium text-[#D4D4D8] hover:text-white bg-[#18181B] border border-[#27272A] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Clean Unboxed Metadata & Details Below Poster */}
      <div className="pt-3.5 flex flex-col gap-1">
        <button
          type="button"
          onClick={() => onPlay(game)}
          className="text-left font-display text-base font-semibold text-[#F4F4F5] group-hover:text-white truncate cursor-pointer focus-visible:outline-2 focus-visible:outline-[#E11D48] rounded"
        >
          {game.title}
        </button>
        <div className="flex items-center gap-1.5 text-xs text-[#A1A1AA] truncate">
          <span>{game.genre}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{game.playCount} plays</span>
        </div>
        {game.description && (
          <p className="text-xs text-[#71717A] line-clamp-2 leading-relaxed mt-0.5">
            {game.description}
          </p>
        )}
      </div>
    </article>
  );
}
