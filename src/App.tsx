import { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Play, Search, SlidersHorizontal } from 'lucide-react';
import { AdminConsole } from './components/AdminConsole';
import { AdminLoginModal } from './components/AdminLoginModal';
import { GameCard } from './components/GameCard';
import { GamePlayerModal } from './components/GamePlayerModal';
import { PosterImage } from './components/PosterImage';
import {
  adminDeleteGame,
  fetchPublicCatalog,
  logoutAdmin,
  recordGamePlay,
} from './lib/gameApi';
import {
  DEFAULT_STOREFRONT_SETTINGS,
  GAME_GENRES,
  HERO_FALLBACK_POSTER,
  type GameGenre,
  type GameRecord,
  type StorefrontSettings,
} from './types/game';

type SortOption = 'featured' | 'newest' | 'popular' | 'alpha';

export default function App() {
  const [games, setGames] = useState<GameRecord[]>([]);
  const [settings, setSettings] = useState<StorefrontSettings>(DEFAULT_STOREFRONT_SETTINGS);
  const [loadingGames, setLoadingGames] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Admin session token kept strictly in React memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'storefront' | 'admin'>('storefront');
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [adminEditingGame, setAdminEditingGame] = useState<GameRecord | null>(null);

  // Storefront browsing state
  const [selectedGenre, setSelectedGenre] = useState<GameGenre | 'All'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');

  // Fullscreen Game Player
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
      const data = await fetchPublicCatalog();
      setGames(data.games);
      setSettings(data.settings);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to load games.');
    } finally {
      setLoadingGames(false);
    }
  }, []);

  const openAdminAccess = useCallback(
    (editTarget: GameRecord | null = null) => {
      setAdminEditingGame(editTarget);
      if (adminToken) {
        setViewMode('admin');
      } else {
        setLoginModalOpen(true);
      }
    },
    [adminToken]
  );

  useEffect(() => {
    void loadCatalog();
    if (window.location.hash === '#admin') {
      openAdminAccess(null);
    }
    const onFocus = () => {
      void loadCatalog();
    };
    const onHashChange = () => {
      if (window.location.hash === '#admin') {
        openAdminAccess(null);
      }
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [loadCatalog, openAdminAccess]);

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
    setLoginModalOpen(false);
    setViewMode('admin');
    showNotice('Admin Console unlocked.');
  };

  const handleAdminLogout = async () => {
    const tokenToRevoke = adminToken;
    setAdminToken(null);
    setAdminEditingGame(null);
    setViewMode('storefront');
    if (window.location.hash === '#admin') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    await logoutAdmin(tokenToRevoke);
    showNotice('Admin Console locked.');
  };

  const handleDeleteFromStorefront = async (game: GameRecord) => {
    if (!adminToken) return;
    await adminDeleteGame(adminToken, game.id);
    if (activeGame?.id === game.id) {
      setActiveGame(null);
    }
    showNotice(`Removed "${game.title}".`);
    await loadCatalog();
  };

  const handlePlayGame = (game: GameRecord) => {
    setActiveGame(game);
    if (game.status === 'published') {
      void recordGamePlay(game.id)
        .then((updated) => {
          if (!updated) return;
          setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
          setActiveGame((cur) => (cur && cur.id === updated.id ? updated : cur));
        })
        .catch(() => {});
    }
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
      if (selectedGenre !== 'All' && g.genre !== selectedGenre) return false;
      if (q) {
        const hay = `${g.title} ${g.genre} ${g.tags} ${g.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'popular') return b.playCount - a.playCount;
      if (sortBy === 'alpha') return a.title.localeCompare(b.title);
      if (sortBy === 'newest') return b.createdAt - a.createdAt;
      return b.sortOrder - a.sortOrder || b.createdAt - a.createdAt;
    });
  }, [games, selectedGenre, searchQuery, sortBy]);

  // Full-Page Single-Admin E-Commerce Data Management Console
  if (viewMode === 'admin' && adminToken) {
    return (
      <>
        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 px-4 py-3 text-xs font-medium text-white bg-[#141418] border border-[#2E2E36] rounded-xl shadow-lg"
          >
            {notice}
          </div>
        )}
        <AdminConsole
          adminToken={adminToken}
          initialEditingGame={adminEditingGame}
          onExitToStorefront={() => {
            setViewMode('storefront');
            setAdminEditingGame(null);
            if (window.location.hash === '#admin') {
              window.history.replaceState(
                null,
                '',
                window.location.pathname + window.location.search
              );
            }
          }}
          onLogout={handleAdminLogout}
          onPreviewPlay={handlePlayGame}
          onCatalogMutated={loadCatalog}
          onNotify={showNotice}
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
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#F4F4F5] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#050505]/95 backdrop-blur-sm border-b border-[#1A1A20]">
        <div className="max-w-[1240px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#showcase"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            DEI Gamezone
          </a>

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
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div className="space-y-6">
                <p className="text-xs font-mono text-[#A1A1AA] tracking-wide">
                  Official Game Arcade
                </p>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.06] tracking-tight text-white [text-wrap:balance]">
                  {settings.heroTitle || DEFAULT_STOREFRONT_SETTINGS.heroTitle}
                </h1>
                <p className="text-base text-[#A1A1AA] leading-relaxed max-w-[46ch]">
                  {settings.heroSubtitle || DEFAULT_STOREFRONT_SETTINGS.heroSubtitle}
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
                        onClick={() => openAdminAccess(null)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Admin Console
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Full-Width Metrics Strip */}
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
              <p className="text-xs text-[#A1A1AA] mt-1">Categories</p>
            </div>
            <div>
              <p className="font-mono text-2xl sm:text-3xl font-medium text-white tabular-nums">
                {metrics.totalPlays}
              </p>
              <p className="text-xs text-[#A1A1AA] mt-1">Total Launches</p>
            </div>
          </div>
        </section>

        {/* Public Game Storefront Section */}
        <section id="library" className="border-t border-[#1A1A20] py-14 lg:py-20">
          <div className="max-w-[1240px] mx-auto px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                  Game Library
                </h2>
                <p className="text-sm text-[#A1A1AA] mt-1.5">
                  Select any poster to launch in full screen—press Esc anytime to return.
                </p>
              </div>

              <div className="flex items-center gap-2.5 self-start md:self-auto">
                <button
                  type="button"
                  onClick={() => openAdminAccess(null)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    adminToken
                      ? 'text-white bg-[#E11D48] hover:bg-[#F43F5E]'
                      : 'text-[#A1A1AA] hover:text-white bg-[#0F0F12] hover:bg-[#18181D] border border-[#222228]'
                  }`}
                >
                  {adminToken ? (
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {adminToken ? 'Admin Console' : 'Admin Login'}
                </button>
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
                    placeholder="Search games or tags..."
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
                  <option value="featured" className="bg-[#0F0F12]">
                    Featured Order
                  </option>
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

            {/* Storefront Grid */}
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
                      onEdit={(g) => openAdminAccess(g)}
                      onDelete={handleDeleteFromStorefront}
                    />
                  ))}
                </div>
              ) : games.length === 0 ? (
                <div className="py-16 px-6 text-center bg-[#0A0A0D] border border-[#1E1E24] rounded-2xl max-w-2xl mx-auto space-y-5">
                  <h3 className="font-display text-2xl font-semibold text-white">
                    No published games yet
                  </h3>
                  <p className="text-sm text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
                    Open the DEI Gamezone Admin Console to add games, upload posters, and publish them live to every visitor.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => openAdminAccess(null)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Lock className="w-4 h-4" aria-hidden="true" />
                      Open Admin Console
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-16 px-6 text-center bg-[#0A0A0D] border border-[#1E1E24] rounded-2xl max-w-xl mx-auto space-y-4">
                  <h3 className="font-display text-xl font-semibold text-white">
                    No games match your filter
                  </h3>
                  <p className="text-sm text-[#A1A1AA]">
                    Try clearing your search or switching back to All Categories.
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
                Instant play for visitors, full catalog control for admin.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-12 pt-8 border-t border-[#1C1C22]">
              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-white">
                  01. Zero Login for Players
                </h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Visitors browse published game posters, read details, and play immediately in full screen with a single click.
                </p>
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-white">
                  02. Single-Admin Catalog CMS
                </h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Manage games like an e-commerce store—publish or draft titles, set display priority, run bulk updates, and export CSV backups.
                </p>
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-white">
                  03. Fullscreen &amp; Shareable Links
                </h3>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Every title launches full screen by default, closes on Esc, and has a direct shareable link for friends and players.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#1A1A20] py-8">
        <div className="max-w-[1240px] mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#71717A]">
          <span className="font-display text-sm font-semibold text-[#D4D4D8]">
            {settings.footerNote || DEFAULT_STOREFRONT_SETTINGS.footerNote}
          </span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => openAdminAccess(null)}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Admin Console
            </button>
            <a href="#showcase" className="hover:text-white transition-colors">
              Back to Top
            </a>
            <span>© {new Date().getFullYear()} {settings.footerNote || 'DEI Gamezone'}</span>
          </div>
        </div>
      </footer>

      <AdminLoginModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onAuthenticated={handleAdminAuthenticated}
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
