import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  ArrowLeft,
  Download,
  FolderKanban,
  ImagePlus,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Package,
  Pencil,
  Play,
  Plus,
  Search,
  Settings,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  adminBulkAction,
  adminCreateGame,
  adminDeleteGame,
  adminQuickPatchGame,
  adminSeedStarterGames,
  adminUpdateGame,
  adminUpdateSettings,
  fetchAdminCatalog,
  normalizeUrlInput,
  validateGameInput,
  type BulkActionType,
} from '../lib/gameApi';
import { compressPosterFile } from '../lib/posterImage';
import {
  DEFAULT_STOREFRONT_SETTINGS,
  GAME_CONSTRAINTS,
  GAME_GENRES,
  POSTER_PRESETS,
  type GameFormInput,
  type GameGenre,
  type GameRecord,
  type GameStatus,
  type PosterMimeType,
  type StorefrontSettings,
} from '../types/game';
import { PosterImage } from './PosterImage';

interface AdminConsoleProps {
  adminToken: string;
  initialEditingGame: GameRecord | null;
  onExitToStorefront: () => void;
  onLogout: () => Promise<void>;
  onPreviewPlay: (game: GameRecord) => void;
  onCatalogMutated: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type AdminSection = 'overview' | 'catalog' | 'editor' | 'categories' | 'settings';
type PosterSourceTab = 'upload' | 'url' | 'preset';

function csvEscape(value: string | number | boolean): string {
  const s = String(value);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function AdminConsole({
  adminToken,
  initialEditingGame,
  onExitToStorefront,
  onLogout,
  onPreviewPlay,
  onCatalogMutated,
  onNotify,
}: AdminConsoleProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [section, setSection] = useState<AdminSection>(
    initialEditingGame ? 'editor' : 'overview'
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Admin catalog data
  const [games, setGames] = useState<GameRecord[]>([]);
  const [settings, setSettings] = useState<StorefrontSettings>(DEFAULT_STOREFRONT_SETTINGS);
  const [storageMode, setStorageMode] = useState<'cloud' | 'local'>('cloud');
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Catalog table state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<GameStatus | 'all'>('all');
  const [genreFilter, setGenreFilter] = useState<GameGenre | 'All'>('All');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [confirmRowDeleteId, setConfirmRowDeleteId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Editor state
  const [editingGame, setEditingGame] = useState<GameRecord | null>(initialEditingGame);
  const [title, setTitle] = useState('');
  const [playUrl, setPlayUrl] = useState('');
  const [genre, setGenre] = useState<GameGenre>('Arcade');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [status, setStatus] = useState<GameStatus>('published');
  const [sortOrder, setSortOrder] = useState(0);
  const [featured, setFeatured] = useState(false);

  const [posterTab, setPosterTab] = useState<PosterSourceTab>('upload');
  const [posterUrl, setPosterUrl] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [uploadedMimeType, setUploadedMimeType] = useState<PosterMimeType | null>(null);
  const [uploadInfo, setUploadInfo] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [savingGame, setSavingGame] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Settings form state
  const [heroTitleInput, setHeroTitleInput] = useState(DEFAULT_STOREFRONT_SETTINGS.heroTitle);
  const [heroSubtitleInput, setHeroSubtitleInput] = useState(
    DEFAULT_STOREFRONT_SETTINGS.heroSubtitle
  );
  const [footerNoteInput, setFooterNoteInput] = useState(DEFAULT_STOREFRONT_SETTINGS.footerNote);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const loadAdminData = useCallback(async () => {
    setLoadError(null);
    try {
      const data = await fetchAdminCatalog(adminToken);
      setGames(data.games);
      setSettings(data.settings);
      setHeroTitleInput(data.settings.heroTitle);
      setHeroSubtitleInput(data.settings.heroSubtitle);
      setFooterNoteInput(data.settings.footerNote);
      setStorageMode(data.storage);
      setStorageWarning(data.storageWarning);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load admin catalog.');
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const populateEditor = useCallback((game: GameRecord | null) => {
    setEditingGame(game);
    setFormError(null);
    setUploadInfo(null);
    setUploadedDataUrl(null);
    setUploadedMimeType(null);

    if (game) {
      setTitle(game.title);
      setPlayUrl(game.playUrl);
      setGenre(game.genre);
      setDescription(game.description);
      setTags(game.tags || '');
      setStatus(game.status);
      setSortOrder(game.sortOrder || 0);
      setFeatured(game.featured);

      if (game.hasUploadedPoster) {
        setPosterTab('upload');
        setPosterUrl(game.posterUrl);
      } else if (POSTER_PRESETS.some((p) => p.path === game.posterUrl)) {
        setPosterTab('preset');
        setPosterUrl(game.posterUrl);
      } else {
        setPosterTab('url');
        setPosterUrl(game.posterUrl);
      }
    } else {
      setTitle('');
      setPlayUrl('');
      setGenre('Arcade');
      setDescription('');
      setTags('');
      setStatus('published');
      setSortOrder(0);
      setFeatured(false);
      setPosterTab('upload');
      setPosterUrl('');
    }
  }, []);

  useEffect(() => {
    populateEditor(initialEditingGame);
  }, [initialEditingGame, populateEditor]);

  const openNewGameEditor = () => {
    populateEditor(null);
    setSection('editor');
    setMobileNavOpen(false);
  };

  const openEditGame = (game: GameRecord) => {
    populateEditor(game);
    setSection('editor');
    setMobileNavOpen(false);
  };

  const stats = useMemo(() => {
    const publishedCount = games.filter((g) => g.status === 'published').length;
    const draftCount = games.filter((g) => g.status === 'draft').length;
    const archivedCount = games.filter((g) => g.status === 'archived').length;
    const totalPlays = games.reduce((sum, g) => sum + g.playCount, 0);
    return {
      total: games.length,
      publishedCount,
      draftCount,
      archivedCount,
      totalPlays,
    };
  }, [games]);

  const categoryBreakdown = useMemo(() => {
    return GAME_GENRES.map((g) => {
      const items = games.filter((item) => item.genre === g);
      return {
        genre: g,
        total: items.length,
        published: items.filter((item) => item.status === 'published').length,
        drafts: items.filter((item) => item.status === 'draft').length,
        plays: items.reduce((sum, item) => sum + item.playCount, 0),
      };
    });
  }, [games]);

  const topPlayedGames = useMemo(() => {
    return [...games].sort((a, b) => b.playCount - a.playCount).slice(0, 6);
  }, [games]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games.filter((g) => {
      if (statusFilter !== 'all' && g.status !== statusFilter) return false;
      if (genreFilter !== 'All' && g.genre !== genreFilter) return false;
      if (q) {
        const hay = `${g.title} ${g.id} ${g.genre} ${g.tags} ${g.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [games, searchQuery, statusFilter, genreFilter]);

  const allFilteredSelected =
    filteredCatalog.length > 0 && filteredCatalog.every((g) => selectedIds.includes(g.id));

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredCatalog.map((g) => g.id));
    }
    setConfirmBulkDelete(false);
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setConfirmBulkDelete(false);
  };

  const handleBulkAction = async (action: BulkActionType) => {
    if (selectedIds.length === 0) return;
    if (action === 'delete' && !confirmBulkDelete) {
      setConfirmBulkDelete(true);
      return;
    }

    setBulkBusy(true);
    try {
      const res = await adminBulkAction(adminToken, selectedIds, action);
      setGames(res.games);
      setSelectedIds([]);
      setConfirmBulkDelete(false);
      await onCatalogMutated();
      onNotify(`Updated ${res.affected} game${res.affected === 1 ? '' : 's'}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk action failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleInlineStatusChange = async (game: GameRecord, nextStatus: GameStatus) => {
    try {
      const updated = await adminQuickPatchGame(adminToken, game.id, { status: nextStatus });
      setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      await onCatalogMutated();
      onNotify(`"${updated.title}" set to ${nextStatus}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  const handleToggleFeatured = async (game: GameRecord) => {
    try {
      const updated = await adminQuickPatchGame(adminToken, game.id, { featured: !game.featured });
      setGames((prev) =>
        prev.map((g) => {
          if (g.id === updated.id) return updated;
          if (updated.featured && g.featured) return { ...g, featured: false };
          return g;
        })
      );
      await onCatalogMutated();
      onNotify(
        updated.featured
          ? `"${updated.title}" pinned to Storefront Hero.`
          : `"${updated.title}" unpinned.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not update featured state.');
    }
  };

  const handleDeleteRow = async (game: GameRecord) => {
    try {
      await adminDeleteGame(adminToken, game.id);
      setGames((prev) => prev.filter((g) => g.id !== game.id));
      setSelectedIds((prev) => prev.filter((id) => id !== game.id));
      setConfirmRowDeleteId(null);
      await onCatalogMutated();
      onNotify(`Deleted "${game.title}".`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    try {
      const nextGames = await adminSeedStarterGames(adminToken);
      setGames(nextGames);
      await onCatalogMutated();
      onNotify('Loaded 5 starter games into catalog.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load starter games.');
    } finally {
      setSeeding(false);
    }
  };

  const handlePosterFile = async (file: File) => {
    setFormError(null);
    setCompressing(true);
    try {
      const result = await compressPosterFile(file);
      setUploadedDataUrl(result.dataUrl);
      setUploadedMimeType(result.mimeType);
      setUploadInfo(`${result.width}×${result.height} · ${result.sizeKb} KB ready`);
      setPosterTab('upload');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to process photo.');
    } finally {
      setCompressing(false);
    }
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handlePosterFile(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handlePosterFile(file);
  };

  const keepingExistingUpload = Boolean(
    posterTab === 'upload' && !uploadedDataUrl && editingGame?.hasUploadedPoster
  );
  const isUsingUploadedPoster =
    posterTab === 'upload' && Boolean(uploadedDataUrl || keepingExistingUpload);

  const livePreviewSrc =
    posterTab === 'upload'
      ? uploadedDataUrl || (editingGame?.hasUploadedPoster ? editingGame.posterUrl : null)
      : posterUrl.trim() || null;

  const handleSaveGame = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const payload: GameFormInput = {
      title: title.trim(),
      playUrl: normalizeUrlInput(playUrl),
      posterUrl: isUsingUploadedPoster ? '' : posterUrl.trim(),
      hasUploadedPoster: isUsingUploadedPoster,
      uploadedPosterData: posterTab === 'upload' ? uploadedDataUrl : null,
      uploadedPosterMimeType: posterTab === 'upload' ? uploadedMimeType : null,
      genre,
      description: description.trim(),
      tags: tags.trim(),
      status,
      sortOrder: Number.isFinite(sortOrder) ? Math.max(0, Math.min(9999, Math.round(sortOrder))) : 0,
      featured,
    };

    const validationError = validateGameInput(payload, Boolean(editingGame));
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSavingGame(true);
    try {
      if (editingGame) {
        const updated = await adminUpdateGame(adminToken, editingGame.id, payload);
        onNotify(`Saved changes to "${updated.title}".`);
      } else {
        const created = await adminCreateGame(adminToken, payload);
        onNotify(`Created "${created.title}" (${created.status}).`);
      }
      await loadAdminData();
      await onCatalogMutated();
      populateEditor(null);
      setSection('catalog');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save game.');
    } finally {
      setSavingGame(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSettingsError(null);
    setSavingSettings(true);
    try {
      const updated = await adminUpdateSettings(adminToken, {
        heroTitle: heroTitleInput.trim(),
        heroSubtitle: heroSubtitleInput.trim(),
        footerNote: footerNoteInput.trim(),
      });
      setSettings(updated);
      await onCatalogMutated();
      onNotify('Storefront settings saved.');
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'ID',
      'Title',
      'Category',
      'Status',
      'Featured',
      'Priority',
      'Plays',
      'Play URL',
      'Tags',
      'Description',
    ].join(',');
    const rows = games.map((g) =>
      [
        g.id,
        g.title,
        g.genre,
        g.status,
        g.featured,
        g.sortOrder,
        g.playCount,
        g.playUrl,
        g.tags,
        g.description,
      ]
        .map(csvEscape)
        .join(',')
    );
    downloadFile('dei-gamezone-catalog.csv', [header, ...rows].join('\n'), 'text/csv;charset=utf-8');
    onNotify('Exported catalog CSV.');
  };

  const handleExportJson = () => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), settings, games }, null, 2);
    downloadFile('dei-gamezone-backup.json', payload, 'application/json;charset=utf-8');
    onNotify('Downloaded JSON backup.');
  };

  const sectionLabel: Record<AdminSection, string> = {
    overview: 'Overview',
    catalog: 'Catalog',
    editor: editingGame ? `Edit / ${editingGame.title}` : 'Add Game',
    categories: 'Categories',
    settings: 'Storefront Settings',
  };

  const navItems: Array<{ id: AdminSection; label: string; icon: typeof LayoutDashboard; count?: number }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'catalog', label: 'Catalog', icon: Package, count: games.length },
    { id: 'editor', label: editingGame ? 'Edit Game' : 'Add Game', icon: Plus },
    { id: 'categories', label: 'Categories', icon: FolderKanban },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#09090C] border-r border-[#1C1C22]">
      <div className="h-16 px-5 border-b border-[#1C1C22] flex items-center justify-between">
        <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
          DEI Gamezone
        </span>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 text-[#A1A1AA] hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Admin sections">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (item.id === 'editor' && section !== 'editor') {
                  populateEditor(null);
                }
                setSection(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#18181E] text-white'
                  : 'text-[#A1A1AA] hover:text-white hover:bg-[#121216]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && (
                <span className="text-xs font-mono text-[#71717A] tabular-nums">{item.count}</span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#1C1C22] space-y-1.5">
        <button
          type="button"
          onClick={onExitToStorefront}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#D4D4D8] hover:text-white bg-[#121216] hover:bg-[#1A1A22] border border-[#22222A] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          View Storefront
        </button>
        <button
          type="button"
          onClick={() => void onLogout()}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#A1A1AA] hover:text-white hover:bg-[#141418] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Lock &amp; Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#050505] text-[#F4F4F5] flex">
      {/* Desktop Sidebar (248px) */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-black/75 flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <div className="w-[260px] h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Breadcrumb Bar */}
        <header className="sticky top-0 z-20 h-16 px-4 sm:px-8 bg-[#050505]/95 backdrop-blur-sm border-b border-[#1C1C22] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden w-9 h-9 rounded-lg bg-[#121216] border border-[#222228] flex items-center justify-center text-[#D4D4D8] cursor-pointer shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#71717A] whitespace-nowrap">Admin</span>
              <span className="text-[#52525B]" aria-hidden="true">/</span>
              <h1 className="font-display font-semibold text-white truncate">
                {sectionLabel[section]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onExitToStorefront}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#D4D4D8] hover:text-white bg-[#111115] hover:bg-[#19191F] border border-[#24242C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Storefront
            </button>
            <button
              type="button"
              onClick={openNewGameEditor}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add Game
            </button>
          </div>
        </header>

        {/* Storage Warning Banner (only if Redis fallback occurred) */}
        {storageWarning && (
          <div className="px-4 sm:px-8 py-2.5 bg-[#4C0519]/40 border-b border-[#881337] text-xs text-[#FDA4AF]">
            {storageWarning}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-[1280px] w-full mx-auto">
          {loading ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-24 rounded-xl bg-[#0D0D11] border border-[#1C1C22]" />
                ))}
              </div>
              <div className="h-72 rounded-xl bg-[#0D0D11] border border-[#1C1C22]" />
            </div>
          ) : loadError ? (
            <div className="p-8 bg-[#0C0C10] border border-[#222228] rounded-xl text-center space-y-4">
              <p className="text-sm text-[#FDA4AF]">{loadError}</p>
              <button
                type="button"
                onClick={() => void loadAdminData()}
                className="px-4 py-2 text-xs font-medium text-white bg-[#E11D48] rounded-lg cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : section === 'overview' ? (
            /* ================= OVERVIEW ================= */
            <div className="space-y-8">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-white">
                    Catalog Overview
                  </h2>
                  <p className="text-sm text-[#A1A1AA] mt-1">
                    {storageMode === 'cloud'
                      ? 'Shared Cloud Database active · Published changes go live for all visitors immediately.'
                      : 'Local storage active · Connect Upstash Redis for permanent multi-device cloud sync.'}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  {games.length === 0 && (
                    <button
                      type="button"
                      disabled={seeding}
                      onClick={handleSeed}
                      className="px-3.5 py-2 text-xs font-medium text-[#E4E4E7] hover:text-white bg-[#121216] hover:bg-[#1B1B22] border border-[#24242C] rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      {seeding ? 'Loading...' : 'Load 5 Starter Games'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#D4D4D8] hover:text-white bg-[#121216] hover:bg-[#1B1B22] border border-[#24242C] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Export CSV
                  </button>
                </div>
              </div>

              {/* 4 KPI Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#1E1E24] rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-[#1E1E24] bg-[#0B0B0E] overflow-hidden">
                <div className="p-5">
                  <p className="text-xs text-[#A1A1AA]">Total Games</p>
                  <p className="font-mono text-2xl font-medium text-white mt-2 tabular-nums">
                    {stats.total}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-[#A1A1AA]">Published Live</p>
                  <p className="font-mono text-2xl font-medium text-[#4ADE80] mt-2 tabular-nums">
                    {stats.publishedCount}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-[#A1A1AA]">Drafts &amp; Archived</p>
                  <p className="font-mono text-2xl font-medium text-[#FBBF24] mt-2 tabular-nums">
                    {stats.draftCount + stats.archivedCount}
                  </p>
                </div>
                <div className="p-5">
                  <p className="text-xs text-[#A1A1AA]">Total Launches</p>
                  <p className="font-mono text-2xl font-medium text-white mt-2 tabular-nums">
                    {stats.totalPlays}
                  </p>
                </div>
              </div>

              {/* Two-column Analytics & Top Titles */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                {/* Top Played Games Table */}
                <div className="lg:col-span-7 bg-[#0B0B0E] border border-[#1E1E24] rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#1C1C22] flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-white">
                      Top Played Games
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection('catalog')}
                      className="text-xs text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                    >
                      Manage all
                    </button>
                  </div>

                  {topPlayedGames.length === 0 ? (
                    <div className="p-10 text-center space-y-3">
                      <p className="text-sm text-[#A1A1AA]">No games in your catalog yet.</p>
                      <button
                        type="button"
                        onClick={openNewGameEditor}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add First Game
                      </button>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#1C1C22] text-xs text-[#71717A]">
                            <th className="py-2.5 px-5 font-medium">Game</th>
                            <th className="py-2.5 px-3 font-medium">Status</th>
                            <th className="py-2.5 px-5 font-medium text-right">Plays</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#18181E] text-sm">
                          {topPlayedGames.map((g) => (
                            <tr key={g.id} className="hover:bg-[#111116] transition-colors">
                              <td className="py-2.5 px-5">
                                <button
                                  type="button"
                                  onClick={() => openEditGame(g)}
                                  className="text-left font-medium text-[#F4F4F5] hover:text-white cursor-pointer truncate max-w-[220px] block"
                                >
                                  {g.title}
                                </button>
                                <span className="text-xs text-[#71717A]">{g.genre}</span>
                              </td>
                              <td className="py-2.5 px-3 text-xs">
                                <span
                                  className={
                                    g.status === 'published'
                                      ? 'text-[#4ADE80]'
                                      : g.status === 'draft'
                                        ? 'text-[#FBBF24]'
                                        : 'text-[#71717A]'
                                  }
                                >
                                  {g.status === 'published'
                                    ? 'Published'
                                    : g.status === 'draft'
                                      ? 'Draft'
                                      : 'Archived'}
                                </span>
                              </td>
                              <td className="py-2.5 px-5 text-right font-mono text-xs text-[#D4D4D8] tabular-nums">
                                {g.playCount}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Category Distribution */}
                <div className="lg:col-span-5 bg-[#0B0B0E] border border-[#1E1E24] rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#1C1C22] flex items-center justify-between">
                    <h3 className="font-display text-base font-semibold text-white">
                      Games by Category
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection('categories')}
                      className="text-xs text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                    >
                      Details
                    </button>
                  </div>
                  <div className="p-5 space-y-4">
                    {categoryBreakdown.map((cat) => {
                      const pct =
                        stats.total > 0 ? Math.round((cat.total / stats.total) * 100) : 0;
                      return (
                        <div key={cat.genre} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[#D4D4D8]">{cat.genre}</span>
                            <span className="font-mono text-[#A1A1AA] tabular-nums">
                              {cat.total} · {cat.plays} plays
                            </span>
                          </div>
                          <svg
                            className="w-full h-1.5 rounded-full overflow-hidden block"
                            viewBox="0 0 100 6"
                            preserveAspectRatio="none"
                            aria-hidden="true"
                          >
                            <rect x="0" y="0" width="100" height="6" rx="3" fill="#18181F" />
                            <rect x="0" y="0" width={pct} height="6" rx="3" fill="#E11D48" />
                          </svg>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ) : section === 'catalog' ? (
            /* ================= CATALOG DATA TABLE ================= */
            <div className="space-y-6">
              {/* Filter Bar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="inline-flex items-center gap-1 p-1 bg-[#0C0C10] border border-[#1E1E24] rounded-lg self-start overflow-x-auto">
                  {(
                    [
                      { id: 'all', label: `All (${stats.total})` },
                      { id: 'published', label: `Published (${stats.publishedCount})` },
                      { id: 'draft', label: `Draft (${stats.draftCount})` },
                      { id: 'archived', label: `Archived (${stats.archivedCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setStatusFilter(tab.id);
                        setSelectedIds([]);
                      }}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        statusFilter === tab.id
                          ? 'bg-[#222228] text-white'
                          : 'text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                  <div className="relative flex-1 sm:w-64">
                    <Search
                      className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search title, ID, tags..."
                      aria-label="Search catalog"
                      className="w-full pl-9 pr-3 py-2 text-xs text-white placeholder-[#71717A] bg-[#0C0C10] border border-[#222228] focus:border-[#E11D48] focus:outline-none rounded-lg"
                    />
                  </div>

                  <select
                    value={genreFilter}
                    onChange={(e) => setGenreFilter(e.target.value as GameGenre | 'All')}
                    aria-label="Filter category"
                    className="px-3 py-2 text-xs text-[#E4E4E7] bg-[#0C0C10] border border-[#222228] focus:border-[#E11D48] focus:outline-none rounded-lg cursor-pointer"
                  >
                    <option value="All">All Categories</option>
                    {GAME_GENRES.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#D4D4D8] hover:text-white bg-[#0C0C10] border border-[#222228] rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    CSV
                  </button>
                </div>
              </div>

              {/* Bulk Action Toolbar */}
              {selectedIds.length > 0 && (
                <div className="px-4 py-3 bg-[#121218] border border-[#272730] rounded-xl flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-white font-mono tabular-nums">
                    {selectedIds.length} selected
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleBulkAction('publish')}
                      className="px-3 py-1.5 text-xs font-medium text-[#4ADE80] bg-[#09090C] hover:bg-[#18181F] border border-[#27272A] rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      Publish
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleBulkAction('draft')}
                      className="px-3 py-1.5 text-xs font-medium text-[#FBBF24] bg-[#09090C] hover:bg-[#18181F] border border-[#27272A] rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      Move to Draft
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleBulkAction('archive')}
                      className="px-3 py-1.5 text-xs font-medium text-[#A1A1AA] hover:text-white bg-[#09090C] hover:bg-[#18181F] border border-[#27272A] rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      Archive
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => void handleBulkAction('delete')}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                    >
                      {confirmBulkDelete ? 'Confirm Bulk Delete' : 'Delete Selected'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIds([]);
                        setConfirmBulkDelete(false);
                      }}
                      className="px-2.5 py-1.5 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>
              )}

              {/* Data Table */}
              <div className="bg-[#0B0B0E] border border-[#1E1E24] rounded-xl overflow-hidden">
                {filteredCatalog.length === 0 ? (
                  <div className="p-12 text-center space-y-4">
                    <p className="text-sm text-[#A1A1AA]">
                      {games.length === 0
                        ? 'Your game catalog is empty.'
                        : 'No games match the current search or filter.'}
                    </p>
                    <div className="flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={openNewGameEditor}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Game
                      </button>
                      {games.length === 0 && (
                        <button
                          type="button"
                          disabled={seeding}
                          onClick={handleSeed}
                          className="px-4 py-2 text-xs font-medium text-[#D4D4D8] bg-[#16161C] border border-[#27272A] rounded-lg cursor-pointer"
                        >
                          {seeding ? 'Loading...' : 'Load Starter Games'}
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[780px]">
                      <thead>
                        <tr className="border-b border-[#1E1E24] text-xs text-[#71717A] bg-[#09090C]">
                          <th className="py-3 pl-4 pr-2 w-10">
                            <input
                              type="checkbox"
                              checked={allFilteredSelected}
                              onChange={toggleSelectAll}
                              aria-label="Select all games"
                              className="w-4 h-4 accent-[#E11D48] cursor-pointer"
                            />
                          </th>
                          <th className="py-3 px-3 font-medium">Game</th>
                          <th className="py-3 px-3 font-medium">Category</th>
                          <th className="py-3 px-3 font-medium">Status</th>
                          <th className="py-3 px-3 font-medium text-right">Priority</th>
                          <th className="py-3 px-3 font-medium text-right">Plays</th>
                          <th className="py-3 px-3 font-medium text-center">Hero</th>
                          <th className="py-3 pl-3 pr-4 font-medium text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#18181E] text-sm">
                        {filteredCatalog.map((g) => {
                          const checked = selectedIds.includes(g.id);
                          return (
                            <tr
                              key={g.id}
                              className={`transition-colors ${
                                checked ? 'bg-[#15151C]' : 'hover:bg-[#101015]'
                              }`}
                            >
                              <td className="py-3 pl-4 pr-2">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleSelectRow(g.id)}
                                  aria-label={`Select ${g.title}`}
                                  className="w-4 h-4 accent-[#E11D48] cursor-pointer"
                                />
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-9 h-12 rounded-md overflow-hidden bg-[#18181D] border border-[#24242C] shrink-0">
                                    <PosterImage
                                      title={g.title}
                                      genre={g.genre}
                                      posterUrl={g.posterUrl}
                                    />
                                  </div>
                                  <div className="min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => openEditGame(g)}
                                      className="font-medium text-white hover:text-[#F43F5E] transition-colors truncate max-w-[240px] block text-left cursor-pointer"
                                    >
                                      {g.title}
                                    </button>
                                    <p className="text-xs text-[#71717A] truncate max-w-[240px]">
                                      <span className="font-mono">{g.id.slice(0, 10)}</span>
                                      {g.tags ? ` · ${g.tags}` : ''}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-xs text-[#D4D4D8] whitespace-nowrap">
                                {g.genre}
                              </td>
                              <td className="py-3 px-3">
                                <select
                                  value={g.status}
                                  onChange={(e) =>
                                    void handleInlineStatusChange(g, e.target.value as GameStatus)
                                  }
                                  aria-label={`Status for ${g.title}`}
                                  className={`px-2 py-1 text-xs font-medium bg-[#121216] border border-[#24242C] rounded-md cursor-pointer focus:outline-none focus:border-[#E11D48] ${
                                    g.status === 'published'
                                      ? 'text-[#4ADE80]'
                                      : g.status === 'draft'
                                        ? 'text-[#FBBF24]'
                                        : 'text-[#A1A1AA]'
                                  }`}
                                >
                                  <option value="published" className="text-white bg-[#121216]">
                                    Published
                                  </option>
                                  <option value="draft" className="text-white bg-[#121216]">
                                    Draft
                                  </option>
                                  <option value="archived" className="text-white bg-[#121216]">
                                    Archived
                                  </option>
                                </select>
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-xs text-[#A1A1AA] tabular-nums">
                                {g.sortOrder}
                              </td>
                              <td className="py-3 px-3 text-right font-mono text-xs text-[#D4D4D8] tabular-nums">
                                {g.playCount}
                              </td>
                              <td className="py-3 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleFeatured(g)}
                                  title={
                                    g.featured ? 'Featured on Storefront Hero' : 'Pin to Hero'
                                  }
                                  aria-label={`Toggle featured for ${g.title}`}
                                  className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                                    g.featured
                                      ? 'text-[#FBBF24] bg-[#FBBF24]/10'
                                      : 'text-[#52525B] hover:text-[#D4D4D8]'
                                  }`}
                                >
                                  <Star
                                    className={`w-4 h-4 ${g.featured ? 'fill-current' : ''}`}
                                  />
                                </button>
                              </td>
                              <td className="py-3 pl-3 pr-4">
                                <div className="flex items-center justify-end gap-1.5">
                                  {confirmRowDeleteId === g.id ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => void handleDeleteRow(g)}
                                        className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-md cursor-pointer whitespace-nowrap"
                                      >
                                        Delete
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRowDeleteId(null)}
                                        className="px-2 py-1.5 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => onPreviewPlay(g)}
                                        title="Play preview"
                                        aria-label={`Play ${g.title}`}
                                        className="w-8 h-8 rounded-md bg-[#14141A] hover:bg-[#1E1E26] border border-[#24242C] text-[#D4D4D8] hover:text-white flex items-center justify-center cursor-pointer"
                                      >
                                        <Play className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openEditGame(g)}
                                        title="Edit game"
                                        aria-label={`Edit ${g.title}`}
                                        className="w-8 h-8 rounded-md bg-[#14141A] hover:bg-[#1E1E26] border border-[#24242C] text-[#D4D4D8] hover:text-white flex items-center justify-center cursor-pointer"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRowDeleteId(g.id)}
                                        title="Delete game"
                                        aria-label={`Delete ${g.title}`}
                                        className="w-8 h-8 rounded-md bg-[#14141A] hover:bg-[#9F1239] border border-[#24242C] text-[#D4D4D8] hover:text-white flex items-center justify-center cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : section === 'editor' ? (
            /* ================= ADD / EDIT GAME FORM ================= */
            <form onSubmit={handleSaveGame} className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Main Column */}
              <div className="lg:col-span-8 space-y-6">
                {formError && (
                  <div
                    role="alert"
                    className="text-xs text-[#FDA4AF] bg-[#4C0519]/50 border border-[#881337] rounded-xl px-4 py-3"
                  >
                    {formError}
                  </div>
                )}

                {/* Core Info Section */}
                <div className="p-6 bg-[#0B0B0E] border border-[#1E1E24] rounded-xl space-y-5">
                  <h2 className="font-display text-base font-semibold text-white">
                    Game Information
                  </h2>

                  <div>
                    <label
                      htmlFor="cms-game-title"
                      className="block text-xs font-medium text-[#D4D4D8] mb-1.5"
                    >
                      Game Name
                    </label>
                    <input
                      id="cms-game-title"
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Solaris Drift"
                      maxLength={GAME_CONSTRAINTS.title.maxLength}
                      className="w-full px-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cms-play-url"
                      className="block text-xs font-medium text-[#D4D4D8] mb-1.5"
                    >
                      Gameplay Link
                    </label>
                    <div className="relative">
                      <Link2
                        className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="cms-play-url"
                        type="text"
                        required
                        value={playUrl}
                        onChange={(e) => setPlayUrl(e.target.value)}
                        placeholder="https://your-game-link.com"
                        maxLength={GAME_CONSTRAINTS.playUrl.maxLength}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="cms-description"
                        className="text-xs font-medium text-[#D4D4D8]"
                      >
                        Game Details / Description
                      </label>
                      <span className="text-xs font-mono text-[#71717A] tabular-nums">
                        {description.length}/{GAME_CONSTRAINTS.description.maxLength}
                      </span>
                    </div>
                    <textarea
                      id="cms-description"
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      maxLength={GAME_CONSTRAINTS.description.maxLength}
                      placeholder="Controls, rules, and highlights shown to players..."
                      className="w-full px-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg resize-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="cms-tags"
                      className="block text-xs font-medium text-[#D4D4D8] mb-1.5"
                    >
                      Search Tags{' '}
                      <span className="text-[#71717A] font-normal">(comma-separated)</span>
                    </label>
                    <input
                      id="cms-tags"
                      type="text"
                      value={tags}
                      onChange={(e) => setTags(e.target.value)}
                      maxLength={GAME_CONSTRAINTS.tags.maxLength}
                      placeholder="e.g. multiplayer, racing, 3d, keyboard"
                      className="w-full px-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg"
                    />
                  </div>
                </div>

                {/* Media / Poster Section */}
                <div className="p-6 bg-[#0B0B0E] border border-[#1E1E24] rounded-xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-base font-semibold text-white">
                      Game Poster / Photo
                    </h2>
                    <div className="inline-flex items-center gap-1 p-1 bg-[#121216] border border-[#222228] rounded-lg">
                      {(
                        [
                          { id: 'upload', label: 'Upload Photo' },
                          { id: 'url', label: 'Photo URL' },
                          { id: 'preset', label: 'Presets' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setPosterTab(t.id)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            posterTab === t.id
                              ? 'bg-[#27272A] text-white'
                              : 'text-[#A1A1AA] hover:text-white'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {posterTab === 'upload' && (
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragActive(true);
                      }}
                      onDragLeave={() => setDragActive(false)}
                      onDrop={onDrop}
                      className={`rounded-xl border border-dashed p-6 text-center transition-colors ${
                        dragActive
                          ? 'border-[#E11D48] bg-[#E11D48]/10'
                          : 'border-[#2E2E36] bg-[#101014] hover:border-[#52525B]'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={onFileChange}
                        className="hidden"
                      />
                      <ImagePlus className="w-6 h-6 text-[#A1A1AA] mx-auto mb-2" aria-hidden="true" />
                      <p className="text-xs text-[#D4D4D8]">
                        {compressing
                          ? 'Optimizing photo...'
                          : uploadInfo ||
                            (editingGame?.hasUploadedPoster
                              ? 'Current uploaded poster attached. Drop a new image to replace it.'
                              : 'Drag & drop poster photo (JPG, PNG, WebP) or click below')}
                      </p>
                      <button
                        type="button"
                        disabled={compressing}
                        onClick={() => fileInputRef.current?.click()}
                        className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#222228] hover:bg-[#2E2E36] rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Choose Photo
                      </button>
                    </div>
                  )}

                  {posterTab === 'url' && (
                    <input
                      type="url"
                      value={posterUrl}
                      onChange={(e) => setPosterUrl(e.target.value)}
                      placeholder="https://example.com/game-poster.jpg"
                      maxLength={GAME_CONSTRAINTS.posterUrl.maxLength}
                      className="w-full px-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg"
                    />
                  )}

                  {posterTab === 'preset' && (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                      {POSTER_PRESETS.map((preset) => {
                        const selected = posterUrl === preset.path;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => setPosterUrl(preset.path)}
                            className={`relative aspect-[3/4] rounded-lg overflow-hidden border transition-all cursor-pointer ${
                              selected
                                ? 'border-[#E11D48] ring-2 ring-[#E11D48]/50'
                                : 'border-[#27272A] hover:border-[#71717A]'
                            }`}
                            title={preset.label}
                          >
                            <img
                              src={preset.path}
                              alt={preset.label}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Publishing & Preview Sidebar */}
              <div className="lg:col-span-4 space-y-6">
                <div className="p-6 bg-[#0B0B0E] border border-[#1E1E24] rounded-xl space-y-4">
                  <h2 className="font-display text-base font-semibold text-white">Publishing</h2>

                  <div>
                    <label
                      htmlFor="cms-status"
                      className="block text-xs font-medium text-[#D4D4D8] mb-1.5"
                    >
                      Status
                    </label>
                    <select
                      id="cms-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as GameStatus)}
                      className="w-full px-3 py-2.5 text-sm text-white bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg cursor-pointer"
                    >
                      <option value="published">Published (Visible to all users)</option>
                      <option value="draft">Draft (Hidden from users)</option>
                      <option value="archived">Archived (Hidden)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="cms-genre"
                        className="block text-xs font-medium text-[#D4D4D8] mb-1.5"
                      >
                        Category
                      </label>
                      <select
                        id="cms-genre"
                        value={genre}
                        onChange={(e) => setGenre(e.target.value as GameGenre)}
                        className="w-full px-3 py-2.5 text-sm text-white bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg cursor-pointer"
                      >
                        {GAME_GENRES.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="cms-order"
                        className="block text-xs font-medium text-[#D4D4D8] mb-1.5"
                      >
                        Priority
                      </label>
                      <input
                        id="cms-order"
                        type="number"
                        min={0}
                        max={9999}
                        value={sortOrder}
                        onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                        className="w-full px-3 py-2.5 text-sm font-mono tabular-nums text-white bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2.5 text-xs text-[#D4D4D8] pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={featured}
                      onChange={(e) => setFeatured(e.target.checked)}
                      className="w-4 h-4 accent-[#E11D48]"
                    />
                    <span>Pin as Storefront Hero Game</span>
                  </label>

                  <div className="pt-3 border-t border-[#1C1C22] flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSection('catalog')}
                      className="flex-1 px-4 py-2.5 text-xs font-medium text-[#D4D4D8] bg-[#141418] hover:bg-[#1E1E24] border border-[#27272A] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingGame || compressing}
                      className="flex-1 px-4 py-2.5 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {savingGame
                        ? 'Saving...'
                        : editingGame
                          ? 'Save Changes'
                          : 'Save Game'}
                    </button>
                  </div>
                </div>

                {/* Live Card Preview */}
                <div className="p-6 bg-[#0B0B0E] border border-[#1E1E24] rounded-xl">
                  <p className="text-xs text-[#A1A1AA] mb-3">Storefront Card Preview</p>
                  <div className="max-w-[200px] mx-auto">
                    <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#121216] border border-[#24242C]">
                      <PosterImage
                        title={title || 'Game Name'}
                        genre={genre}
                        previewSrc={livePreviewSrc}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                      <div className="absolute inset-x-0 bottom-0 p-3">
                        <span className="inline-block px-2.5 py-1 text-xs font-medium text-white bg-[#E11D48] rounded-md">
                          Play Now
                        </span>
                      </div>
                    </div>
                    <p className="font-display text-sm font-semibold text-white truncate mt-2.5">
                      {title.trim() || 'Game Name'}
                    </p>
                    <p className="text-xs text-[#A1A1AA] truncate">
                      {genre} · {status}
                    </p>
                  </div>
                </div>
              </div>
            </form>
          ) : section === 'categories' ? (
            /* ================= CATEGORIES ================= */
            <div className="bg-[#0B0B0E] border border-[#1E1E24] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#1C1C22]">
                <h2 className="font-display text-base font-semibold text-white">
                  Game Categories
                </h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Organize your storefront catalog by genre.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1C1C22] text-xs text-[#71717A] bg-[#09090C]">
                      <th className="py-3 px-6 font-medium">Category</th>
                      <th className="py-3 px-4 font-medium text-right">Total</th>
                      <th className="py-3 px-4 font-medium text-right">Published</th>
                      <th className="py-3 px-4 font-medium text-right">Drafts</th>
                      <th className="py-3 px-4 font-medium text-right">Launches</th>
                      <th className="py-3 px-6 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#18181E] text-sm">
                    {categoryBreakdown.map((cat) => (
                      <tr key={cat.genre} className="hover:bg-[#101015]">
                        <td className="py-3.5 px-6 font-medium text-white">{cat.genre}</td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-[#D4D4D8] tabular-nums">
                          {cat.total}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-[#4ADE80] tabular-nums">
                          {cat.published}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-[#FBBF24] tabular-nums">
                          {cat.drafts}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs text-[#A1A1AA] tabular-nums">
                          {cat.plays}
                        </td>
                        <td className="py-3.5 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setGenreFilter(cat.genre);
                              setStatusFilter('all');
                              setSection('catalog');
                            }}
                            className="text-xs font-medium text-[#E4E4E7] hover:text-[#F43F5E] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            View in Catalog
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* ================= STOREFRONT SETTINGS ================= */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={handleSaveSettings}
                className="lg:col-span-7 p-6 bg-[#0B0B0E] border border-[#1E1E24] rounded-xl space-y-5"
              >
                <div>
                  <h2 className="font-display text-base font-semibold text-white">
                    Storefront Copy &amp; Branding
                  </h2>
                  <p className="text-xs text-[#A1A1AA] mt-0.5">
                    Changes update the public DEI Gamezone homepage immediately for all visitors.
                  </p>
                </div>

                {settingsError && (
                  <div
                    role="alert"
                    className="text-xs text-[#FDA4AF] bg-[#4C0519]/50 border border-[#881337] rounded-lg px-4 py-3"
                  >
                    {settingsError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="set-hero-title"
                    className="block text-xs font-medium text-[#D4D4D8] mb-1.5"
                  >
                    Hero Headline
                  </label>
                  <input
                    id="set-hero-title"
                    type="text"
                    required
                    maxLength={100}
                    value={heroTitleInput}
                    onChange={(e) => setHeroTitleInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm text-white bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg"
                  />
                </div>

                <div>
                  <label
                    htmlFor="set-hero-sub"
                    className="block text-xs font-medium text-[#D4D4D8] mb-1.5"
                  >
                    Hero Subtitle
                  </label>
                  <textarea
                    id="set-hero-sub"
                    rows={3}
                    maxLength={240}
                    value={heroSubtitleInput}
                    onChange={(e) => setHeroSubtitleInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm text-white bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg resize-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="set-footer"
                    className="block text-xs font-medium text-[#D4D4D8] mb-1.5"
                  >
                    Footer Brand Note
                  </label>
                  <input
                    id="set-footer"
                    type="text"
                    required
                    maxLength={120}
                    value={footerNoteInput}
                    onChange={(e) => setFooterNoteInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm text-white bg-[#121216] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg"
                  />
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="px-5 py-2.5 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {savingSettings ? 'Saving...' : 'Save Storefront Settings'}
                  </button>
                </div>
              </form>

              <div className="lg:col-span-5 space-y-6">
                <div className="p-6 bg-[#0B0B0E] border border-[#1E1E24] rounded-xl space-y-4">
                  <h2 className="font-display text-base font-semibold text-white">
                    Data Export &amp; Backup
                  </h2>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
                    Download your full catalog as a CSV spreadsheet or complete JSON backup at any time.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#16161C] hover:bg-[#22222A] border border-[#27272A] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download CSV
                    </button>
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#16161C] hover:bg-[#22222A] border border-[#27272A] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Backup JSON
                    </button>
                  </div>
                </div>

                <div className="p-6 bg-[#0B0B0E] border border-[#1E1E24] rounded-xl space-y-2">
                  <h2 className="font-display text-base font-semibold text-white">
                    Database Connection
                  </h2>
                  <p className="text-xs text-[#D4D4D8]">
                    {storageMode === 'cloud'
                      ? 'Upstash Redis Cloud Storage (Global Sync Active)'
                      : 'Local Fallback Storage'}
                  </p>
                  <p className="text-xs text-[#71717A] leading-relaxed">
                    Admin password is managed securely via the{' '}
                    <span className="font-mono text-[#A1A1AA]">ADMIN_DASHBOARD_PASSWORD</span>{' '}
                    environment variable.
                  </p>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
