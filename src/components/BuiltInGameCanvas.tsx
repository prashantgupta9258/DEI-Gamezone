import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

interface BuiltInGameCanvasProps {
  gameSlug: string;
  title: string;
}

export function BuiltInGameCanvas({ gameSlug, title }: BuiltInGameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [runId, setRunId] = useState(0);

  const isPuzzle = gameSlug === 'monolith';
  const [puzzleGrid, setPuzzleGrid] = useState<boolean[]>([
    true, false, true,
    false, true, false,
    true, false, true,
  ]);
  const [puzzleMoves, setPuzzleMoves] = useState(0);
  const [puzzleSolved, setPuzzleSolved] = useState(false);

  const resetPuzzle = () => {
    setPuzzleGrid([
      true, false, true,
      false, true, false,
      true, false, true,
    ]);
    setPuzzleMoves(0);
    setPuzzleSolved(false);
  };

  const togglePuzzleCell = (index: number) => {
    if (puzzleSolved) return;
    setPuzzleGrid((prev) => {
      const next = [...prev];
      const row = Math.floor(index / 3);
      const col = index % 3;
      const coords = [
        [row, col],
        [row - 1, col],
        [row + 1, col],
        [row, col - 1],
        [row, col + 1],
      ];
      coords.forEach(([r, c]) => {
        if (r >= 0 && r < 3 && c >= 0 && c < 3) {
          const i = r * 3 + c;
          next[i] = !next[i];
        }
      });
      if (next.every(Boolean)) {
        setPuzzleSolved(true);
      }
      return next;
    });
    setPuzzleMoves((m) => m + 1);
  };

  useEffect(() => {
    if (isPuzzle) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 800;
    const height = 460;
    canvas.width = width;
    canvas.height = height;

    let animId = 0;
    let alive = true;
    let currentScore = 0;
    let frame = 0;

    const player = { x: width / 2, y: height - 72, r: 16, vx: 0 };
    const keys = { left: false, right: false, up: false, down: false };
    const obstacles: Array<{ x: number; y: number; r: number; speed: number; kind: 'hazard' | 'orb' }> = [];

    const accent =
      gameSlug === 'apex-drift'
        ? '#F97316'
        : gameSlug === 'chronos-arena'
          ? '#EAB308'
          : gameSlug === 'bastion-pulse'
            ? '#38BDF8'
            : '#E11D48';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = true;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = false;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = false;
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * width;
      const relY = ((e.clientY - rect.top) / rect.height) * height;
      player.x = Math.max(24, Math.min(width - 24, relX));
      if (gameSlug !== 'apex-drift') {
        player.y = Math.max(height * 0.45, Math.min(height - 28, relY));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointermove', onPointerMove);

    setScore(0);
    setGameOver(false);

    const loop = () => {
      frame += 1;

      if (alive) {
        const moveSpeed = 6.2;
        if (keys.left) player.x -= moveSpeed;
        if (keys.right) player.x += moveSpeed;
        if (gameSlug !== 'apex-drift') {
          if (keys.up) player.y -= moveSpeed;
          if (keys.down) player.y += moveSpeed;
        }
        player.x = Math.max(26, Math.min(width - 26, player.x));
        player.y = Math.max(height * 0.45, Math.min(height - 28, player.y));

        if (frame % 26 === 0) {
          obstacles.push({
            x: 36 + Math.random() * (width - 72),
            y: -24,
            r: 13 + Math.random() * 14,
            speed: 3.1 + Math.min(4.5, currentScore * 0.04) + Math.random() * 1.4,
            kind: 'hazard',
          });
        }
        if (frame % 55 === 0) {
          obstacles.push({
            x: 40 + Math.random() * (width - 80),
            y: -18,
            r: 11,
            speed: 2.8 + Math.random() * 1.2,
            kind: 'orb',
          });
        }

        if (frame % 15 === 0) {
          currentScore += 1;
          setScore(currentScore);
        }
      }

      // Draw backdrop
      ctx.fillStyle = '#09090C';
      ctx.fillRect(0, 0, width, height);

      // Subtle architectural grid lines
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 1;
      const offset = (frame * 2.5) % 48;
      for (let x = 0; x < width; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = offset; y < height; y += 48) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Update & draw obstacles
      for (let i = obstacles.length - 1; i >= 0; i--) {
        const o = obstacles[i];
        if (alive) {
          o.y += o.speed;
        }

        if (o.kind === 'hazard') {
          ctx.fillStyle = '#27272A';
          ctx.strokeStyle = '#71717A';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = '#F59E0B';
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
          ctx.fill();
        }

        const dx = o.x - player.x;
        const dy = o.y - player.y;
        const dist = Math.hypot(dx, dy);

        if (alive && dist < o.r + player.r - 3) {
          if (o.kind === 'orb') {
            currentScore += 15;
            setScore(currentScore);
            obstacles.splice(i, 1);
            continue;
          } else {
            alive = false;
            setGameOver(true);
            setBest((prev) => Math.max(prev, currentScore));
          }
        }

        if (o.y > height + 40) {
          obstacles.splice(i, 1);
        }
      }

      // Draw player craft
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(15, 14);
      ctx.lineTo(0, 7);
      ctx.lineTo(-15, 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointermove', onPointerMove);
    };
  }, [gameSlug, isPuzzle, runId]);

  if (isPuzzle) {
    return (
      <div className="w-full h-full bg-[#09090C] flex flex-col items-center justify-center p-8 text-center">
        <p className="text-xs font-mono text-[#A1A1AA] mb-2">
          {title} · {puzzleMoves} moves
        </p>
        <p className="text-sm text-[#D4D4D8] mb-6 max-w-md">
          Tap any brass tile to invert it and its adjacent neighbors. Illuminate all nine tiles to complete the monolith.
        </p>
        <div className="grid grid-cols-3 gap-3 w-64 h-64">
          {puzzleGrid.map((lit, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => togglePuzzleCell(idx)}
              aria-label={`Tile ${idx + 1}, ${lit ? 'lit' : 'unlit'}`}
              className={`rounded-xl border transition-all duration-150 cursor-pointer ${
                lit
                  ? 'bg-[#EAB308] border-[#FDE047] shadow-md'
                  : 'bg-[#18181B] border-[#27272A] hover:border-[#52525B]'
              }`}
            />
          ))}
        </div>
        <div className="mt-6 flex items-center gap-4">
          {puzzleSolved && (
            <span className="text-sm font-medium text-[#FDE047]">
              Monolith aligned in {puzzleMoves} moves.
            </span>
          )}
          <button
            type="button"
            onClick={resetPuzzle}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Puzzle
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full bg-[#09090C] flex flex-col items-center justify-center">
      <div className="absolute top-4 left-5 right-5 flex items-center justify-between pointer-events-none z-10">
        <span className="text-xs font-mono text-[#A1A1AA] tabular-nums">
          Score {score} · Best {best}
        </span>
        <span className="text-xs text-[#71717A]">
          Move with mouse or arrow keys · Collect amber cores
        </span>
      </div>
      <canvas
        ref={canvasRef}
        className="w-full h-full max-w-full max-h-full object-contain touch-none"
      />
      {gameOver && (
        <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center p-6 text-center">
          <p className="text-xs font-mono text-[#E11D48] mb-2">Run Finished</p>
          <h3 className="text-2xl font-display font-semibold text-white mb-1 tabular-nums">
            Score {score}
          </h3>
          <p className="text-sm text-[#A1A1AA] mb-5 tabular-nums">
            Best score {best}
          </p>
          <button
            type="button"
            onClick={() => setRunId((r) => r + 1)}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Play Again
          </button>
        </div>
      )}
    </div>
  );
}
