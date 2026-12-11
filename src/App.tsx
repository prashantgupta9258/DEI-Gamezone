import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Play, Plus, Search } from 'lucide-react';
import { AdminDashboardModal } from './components/AdminDashboardModal';
import { GameCard } from './components/GameCard';
import { GamePlayerModal } from './components/GamePlayerModal';
import { PosterImage } from './components/PosterImage';
import {
  adminCreateGame,
  adminDeleteGame,
  adminSeedStarterGames,
  adminUpdateGame,
  fetchGames,
  logoutAdmin,
  recordGamePlay,
} from './lib/gameApi';
import {
  GAME_GENRES,
  HERO_FALLBACK_POSTER,
  type GameFormInput,
  type GameGenre,
  type GameRecord,
} from './types/game';

type SortOption = 'newest' | 'popular' | 'alpha';

export default function App() {
  const [games, setGames] = useState<GameRecord[]>([]);
  const [loadingGames, setLoadingGames] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin session token kept strictly in React memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);

  // Public browsing controls
  const [selectedGenre, setSelectedGenre] = useState<GameGenre | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  // Modals
  const [adminOpen, setAdminOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<GameRecord | null>(null);
  const [activeGame, setActiveGame] = useState<GameRecord | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((current) => (current === msg ? null : current));
    }, 3500);
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoadError(null);
    try {
      const list = await fetchGames();
      setGames(list);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load games.');
    } finally {
      setLoadingGames(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
    if (window.location.hash === '#admin') {
      setAdminOpen(true);
    }
    const onFocus = () => {
      void loadCatalog();
    };
    const onHashChange = () => {
      if (window.location.hash === '#admin') {
        setAdminOpen(true);
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [loadCatalog]);

  // Open shared game link (?game=<id>) automatically once games load
  useEffect(() => {
    if (loadingGames || games.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const sharedId = params.get('game');
    if (sharedId) {
      const found = games.find((g) => g.id === sharedId);
      if (found) {
        setActiveGame(found);
      }
    }
  }, [loadingGames, games]);

  const handleAdminAuthenticated = (token: string) => {
    setAdminToken(token);
    showNotice('Admin dashboard unlocked.');
  };

  const handleAdminLogout = async () => {
    const tokenToRevoke = adminToken;
    setAdminToken(null);
    setEditingGame(null);
    setAdminOpen(false);
    await logoutAdmin(tokenToRevoke);
    showNotice('Admin dashboard locked.');
  };

  const handleSubmitGame = async (input: GameFormInput, existing: GameRecord | null) => {
    if (!adminToken) {
      throw new Error('Admin login required.');
    }
    if (existing) {
      const updated = await adminUpdateGame(adminToken, existing.id, input);
      showNotice(`Updated "${updated.title}".`);
    } else {
      const created = await adminCreateGame(adminToken, input);
      showNotice(`Published "${created.title}" for all players.`);
    }
    await loadCatalog();
  };

  const handleDeleteGame = async (game: GameRecord) => {
    if (!adminToken) return;
    await adminDeleteGame(adminToken, game.id);
    if (activeGame?.id === game.id) {
      setActiveGame(null);
    }
    showNotice(`Removed "${game.title}".`);
    await loadCatalog();
  };

  const handleSeedStarter = async () => {
    if (!adminToken) return;
    const updatedList = await adminSeedStarterGames(adminToken);
    setGames(updatedList);
    showNotice('Loaded 5 playable starter games.');
  };

  const handlePlayGame = (game: GameRecord) => {
    setActiveGame(game);
    void recordGamePlay(game.id)
      .then((updated) => {
        if (!updated) return;
        setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
        setActiveGame((cur) => (cur && cur.id === updated.id ? updated : cur));
      })
      .catch(() => {
        // Non-blocking play counter
      });
  };

  const openAdminForEdit = (game: GameRecord) => {
    setEditingGame(game);
    setAdminOpen(true);
  };

  const featuredGame = useMemo(() => {
    return games.find((g) => g.featured) ?? games[0] ?? null;
  }, [games]);

  const metrics = useMemo(() => {
    const genreSet = new Set(games.map((g) => g.genre));
    const totalPlays = games.reduce((sum, g) => sum + g.playCount, 0);
    return {
      totalGames: games.length,
      activeGenres: genreSet.size,
      totalPlays,
    };
  }, [games]);

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = games.filter((g) => {
      if (selectedGenre !== 'All' && g.genre !== selectedGenre) {
        return false;
      }
      if (q) {
        const hay = `${g.title} ${g.genre} ${g.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'popular') return b.playCount - a.playCount;
      if (sortBy === 'alpha') return a.title.localeCompare(b.title);
      return b.createdAt - a.createdAt;
    });
  }, [games, selectedGenre, searchQuery, sortBy]);

  return (
    <div className="min-h-screen bg-[#050505] text-[#F4F4F5] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#050505]/95 backdrop-blur-sm border-b border-[#1A1A20]">
        <div className="max-w-[1240px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#showcase"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            DEI Gamezone
          </a>

          {/* Zone 2: 4 Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A1A1AA]"
          >
            <a
              href="#showcase"
              className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Showcase
            </a>
            <a
              href="#library"
              className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Games
            </a>
            <a
              href="#library"
              onClick={() => setSortBy('popular')}
              className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              Most Played
            </a>
            <a
              href="#about"
              className="hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              About
            </a>
          </nav>

          {/* Zone 3: Single Primary Action (Player-First) */}
          <div className="flex items-center shrink-0">
            {featuredGame ? (
              <button
                type="button"
                onClick={() => handlePlayGame(featuredGame)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-white"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                Play Now
              </button>
            ) : (
              <a
                href="#library"
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-white"
              >
                Explore Games
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Non-blocking Toast */}
        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-40 px-4 py-3 text-xs font-medium text-white bg-[#141418] border border-[#2E2E36] rounded-xl shadow-lg"
          >
            {notice}
          </div>
        )}

        {/* Split-Screen Editorial Hero */}
        <section id="showcase" className="max-w-[1240px] mx-auto px-6 pt-12 pb-12 lg:pt-16 lg:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            {/* Left Typographic Column */}
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div className="space-y-6">
                <p className="text-xs font-mono text-[#A1A1AA] tracking-wide">
                  Official Game Arcade
                </p>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.06] tracking-tight text-white [text-wrap:balance]">
                  Play every title on DEI Gamezone.
                </h1>
                <p className="text-base text-[#A1A1AA] leading-relaxed max-w-[46ch]">
                  Browse our curated game posters, check game details, and launch straight into play with zero sign-up required.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-8">
                {featuredGame ? (
                  <button
                    type="button"
                    onClick={() => handlePlayGame(featuredGame)}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    Play Featured
                  </button>
                ) : (
                  <a
                    href="#library"
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0"
                  >
                    Explore Games
                  </a>
                )}
                <a
                  href="#library"
                  className="inline-flex items-center px-5 py-3 text-sm font-medium text-[#E4E4E7] hover:text-white bg-[#111115] hover:bg-[#19191F] border border-[#24242C] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0"
                >
                  Browse All Games
                </a>
              </div>
            </div>

            {/* Right Featured Showcase Frame */}
            <div className="lg:col-span-6">
              <div className="relative w-full min-h-[340px] lg:h-full rounded-2xl overflow-hidden bg-[#101014] border border-[#222228]">
                {featuredGame ? (
                  <>
                    <PosterImage
                      title={featuredGame.title}
                      genre={featuredGame.genre}
                      posterUrl={featuredGame.posterUrl}
                      className="lg:h-full"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-xs text-[#D4D4D8] mb-1">
                          Featured Game · {featuredGame.genre} ·{' '}
                          <span className="font-mono tabular-nums">
                            {featuredGame.playCount} plays
                          </span>
                        </p>
                        <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white truncate">
                          {featuredGame.title}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => handlePlayGame(featuredGame)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                        Play Now
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <img
                      src={HERO_FALLBACK_POSTER}
                      alt="DEI Gamezone featured showcase key art"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover min-h-[340px]"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-6 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                      <div>
                        <p className="text-xs text-[#D4D4D8] mb-1">DEI Gamezone · Ready to Launch</p>
                        <h2 className="font-display text-2xl font-semibold text-white">
                          Games published by Admin appear here
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGame(null);
                          setAdminOpen(true);
                        }}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Open Admin
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Full-Width Metrics Strip Below Hero Split */}
          <div className="mt-10 pt-8 border-t border-[#1C1C22] grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-medium text-white tabular-nums">
                {metrics.totalGames}
              </p>
              <p className="text-xs text-[#A1A1AA] mt-1">Available Games</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-medium text-white tabular-nums">
                {metrics.activeGenres}
              </p>
              <p className="text-xs text-[#A1A1AA] mt-1">Genres</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-medium text-white tabular-nums">
                {metrics.totalPlays}
              </p>
              <p className="text-xs text-[#A1A1AA] mt-1">Total Launches</p>
            </div>
          </div>
        </section>

        {/* Public Game Library Section */}
        <section id="library" className="border-t border-[#1A1A20] py-14 lg:py-20">
          <div className="max-w-[1240px] mx-auto px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                  Game Library
                </h2>
                <p className="text-sm text-[#A1A1AA] mt-1.5">
                  Select any poster to play right away—no account needed.
                </p>
              </div>

              <div className="flex items-center gap-2.5 self-start md:self-auto">
                {adminToken ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingGame(null);
                      setAdminOpen(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Upload New Game
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingGame(null);
                      setAdminOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#A1A1AA] hover:text-white bg-[#0F0F12] hover:bg-[#18181D] border border-[#222228] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    Admin Login
                  </button>
                )}
              </div>
            </div>

            {/* Filter & Search Controls */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-8 border-b border-[#1A1A20]">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
                {(['All', ...GAME_GENRES] as const).map((g) => {
                  const active = selectedGenre === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setSelectedGenre(g)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#F4F4F5] text-[#050505]'
                          : 'bg-[#0F0F12] text-[#A1A1AA] hover:text-white border border-[#1E1E24]'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 shrink-0">
                <div className="relative flex-1 sm:w-64">
                  <Search
                    className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search games or details..."
                    aria-label="Search games"
                    className="w-full pl-10 pr-3.5 py-2 text-sm text-white placeholder-[#71717A] bg-[#0F0F12] border border-[#222228] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors"
                  />
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  aria-label="Sort games"
                  className="px-3.5 py-2 text-sm text-[#E4E4E7] bg-[#0F0F12] border border-[#222228] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  <option value="newest" className="bg-[#0F0F12]">
                    Newest
                  </option>
                  <option value="popular" className="bg-[#0F0F12]">
                    Most Played
                  </option>
                  <option value="alpha" className="bg-[#0F0F12]">
                    Title A–Z
                  </option>
                </select>
              </div>
            </div>

            {/* Library Grid / States */}
            <div className="pt-10">
              {loadingGames ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-7">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div key={i} className="space-y-3">
                      <div className="aspect-[3/4] w-full rounded-xl bg-[#101014] border border-[#1E1E24]" />
                      <div className="h-4 w-2/3 rounded bg-[#141418]" />
                      <div className="h-3 w-1/2 rounded bg-[#101014]" />
                    </div>
                  ))}
                </div>
              ) : loadError ? (
                <div className="py-14 px-6 text-center bg-[#0A0A0D] border border-[#1E1E24] rounded-2xl max-w-xl mx-auto space-y-4">
                  <p className="text-sm text-[#FDA4AF]">{loadError}</p>
                  <button
                    type="button"
                    onClick={() => void loadCatalog()}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : filteredGames.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-7 gap-y-10">
                  {filteredGames.map((game) => (
                    <GameCard
                      key={game.id}
                      game={game}
                      isAdmin={Boolean(adminToken)}
                      onPlay={handlePlayGame}
                      onEdit={openAdminForEdit}
                      onDelete={handleDeleteGame}
                    />
                  ))}
                </div>
              ) : games.length === 0 ? (
                <div className="py-16 px-6 text-center bg-[#0A0A0D] border border-[#1E1E24] rounded-2xl max-w-2xl mx-auto space-y-5">
                  <h3 className="font-display text-2xl font-semibold text-white">
                    No games published yet
                  </h3>
                  <p className="text-sm text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
                    Games uploaded by the DEI Gamezone administrator will appear here immediately for all players to enjoy.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGame(null);
                        setAdminOpen(true);
                      }}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Lock className="w-4 h-4" aria-hidden="true" />
                      Open Admin Dashboard
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-16 px-6 text-center bg-[#0A0A0D] border border-[#1E1E24] rounded-2xl max-w-xl mx-auto space-y-4">
                  <h3 className="font-display text-xl font-semibold text-white">
                    No games match your filter
                  </h3>
                  <p className="text-sm text-[#A1A1AA]">
                    Try clearing your search or switching back to All Genres.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGenre('All');
                      setSearchQuery('');
                    }}
                    className="px-5 py-2.5 text-sm font-medium text-white bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Reset Filters
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Clean About Section */}
        <section id="about" className="border-t border-[#1A1A20] py-16 lg:py-20">
          <div className="max-w-[1240px] mx-auto px-6">
            <div className="max-w-xl mb-12">
              <p className="text-xs font-mono text-[#A1A1AA] mb-2">About DEI Gamezone</p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
                Instant play for visitors, centralized control for admins.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-12 pt-8 border-t border-[#1C1C22]">
              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-white">
                  01. Zero Login for Players
                </h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Visitors can browse every game poster, read details, and launch games immediately with a single click.
                </p>
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-white">
                  02. Admin-Only Publishing
                </h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Only verified administrators with the dashboard password can upload game names, photos, gameplay links, and details.
                </p>
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-white">
                  03. Fullscreen &amp; Direct Play
                </h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Launch builds directly inside the embedded arcade viewport or open external links in a dedicated tab.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#1A1A20] py-8">
        <div className="max-w-[1240px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#71717A]">
          <span className="font-display text-sm font-semibold text-[#D4D4D8]">DEI Gamezone</span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => {
                setEditingGame(null);
                setAdminOpen(true);
              }}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Admin Panel
            </button>
            <a href="#showcase" className="hover:text-white transition-colors">
              Back to Top
            </a>
            <span>© {new Date().getFullYear()} DEI Gamezone</span>
          </div>
        </div>
      </footer>

      {/* Modals */}
      <AdminDashboardModal
        open={adminOpen}
        adminToken={adminToken}
        games={games}
        editingGame={editingGame}
        onClose={() => {
          setAdminOpen(false);
          setEditingGame(null);
        }}
        onAuthenticated={handleAdminAuthenticated}
        onLogout={handleAdminLogout}
        onSelectEdit={setEditingGame}
        onSubmitGame={handleSubmitGame}
        onDeleteGame={handleDeleteGame}
        onSeedStarter={handleSeedStarter}
      />

      <GamePlayerModal
        game={activeGame}
        onClose={() => {
          setActiveGame(null);
          if (window.location.search.includes('game=')) {
            window.history.replaceState(null, '', window.location.pathname + window.location.hash);
          }
        }}
      />
    </div>
  );
}
