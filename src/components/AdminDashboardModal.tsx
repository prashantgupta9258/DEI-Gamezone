import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  Eye,
  EyeOff,
  ImagePlus,
  Link2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  getAdminStatus,
  loginAdmin,
  normalizeUrlInput,
  setupAdminPassword,
  validateGameInput,
  type AdminStatus,
} from '../lib/gameApi';
import { compressPosterFile } from '../lib/posterImage';
import {
  GAME_CONSTRAINTS,
  GAME_GENRES,
  POSTER_PRESETS,
  type GameFormInput,
  type GameGenre,
  type GameRecord,
  type PosterMimeType,
} from '../types/game';
import { PosterImage } from './PosterImage';

interface AdminDashboardModalProps {
  open: boolean;
  adminToken: string | null;
  games: GameRecord[];
  editingGame: GameRecord | null;
  onClose: () => void;
  onAuthenticated: (token: string) => void;
  onLogout: () => Promise<void>;
  onSelectEdit: (game: GameRecord | null) => void;
  onSubmitGame: (input: GameFormInput, editingGame: GameRecord | null) => Promise<void>;
  onDeleteGame: (game: GameRecord) => Promise<void>;
  onSeedStarter: () => Promise<void>;
}

type PosterSourceTab = 'upload' | 'url' | 'preset';
type AdminViewTab = 'editor' | 'manage';

export function AdminDashboardModal({
  open,
  adminToken,
  games,
  editingGame,
  onClose,
  onAuthenticated,
  onLogout,
  onSelectEdit,
  onSubmitGame,
  onDeleteGame,
  onSeedStarter,
}: AdminDashboardModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auth state
  const [adminStatus, setAdminStatus] = useState<AdminStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Dashboard tabs
  const [viewTab, setViewTab] = useState<AdminViewTab>('editor');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  // Form state
  const [title, setTitle] = useState('');
  const [playUrl, setPlayUrl] = useState('');
  const [genre, setGenre] = useState<GameGenre>('Arcade');
  const [description, setDescription] = useState('');
  const [featured, setFeatured] = useState(false);

  const [posterTab, setPosterTab] = useState<PosterSourceTab>('upload');
  const [posterUrl, setPosterUrl] = useState('');
  const [uploadedDataUrl, setUploadedDataUrl] = useState<string | null>(null);
  const [uploadedMimeType, setUploadedMimeType] = useState<PosterMimeType | null>(null);
  const [uploadInfo, setUploadInfo] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAuthError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);

    setLoadingStatus(!adminToken);
    getAdminStatus(adminToken)
      .then((status) => setAdminStatus(status))
      .catch(() => {
        if (!adminToken) setAuthError('Could not reach admin server.');
      })
      .finally(() => setLoadingStatus(false));
  }, [open, adminToken]);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setUploadInfo(null);
    setUploadedDataUrl(null);
    setUploadedMimeType(null);
    setConfirmDeleteId(null);

    if (editingGame) {
      setViewTab('editor');
      setTitle(editingGame.title);
      setPlayUrl(editingGame.playUrl);
      setGenre(editingGame.genre);
      setDescription(editingGame.description);
      setFeatured(editingGame.featured);

      if (editingGame.hasUploadedPoster) {
        setPosterTab('upload');
        setPosterUrl(editingGame.posterUrl);
      } else if (POSTER_PRESETS.some((p) => p.path === editingGame.posterUrl)) {
        setPosterTab('preset');
        setPosterUrl(editingGame.posterUrl);
      } else {
        setPosterTab('url');
        setPosterUrl(editingGame.posterUrl);
      }
    } else {
      setTitle('');
      setPlayUrl('');
      setGenre('Arcade');
      setDescription('');
      setFeatured(false);
      setPosterTab('upload');
      setPosterUrl('');
    }
  }, [open, editingGame]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (adminStatus?.mode === 'setup') {
      if (password.trim().length < 6) {
        setAuthError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
      setAuthSubmitting(true);
      try {
        const session = await setupAdminPassword(password.trim());
        setPassword('');
        setConfirmPassword('');
        onAuthenticated(session.token);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Setup failed.');
      } finally {
        setAuthSubmitting(false);
      }
      return;
    }

    if (!password.trim()) {
      setAuthError('Enter the admin dashboard password.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const session = await loginAdmin(password.trim());
      setPassword('');
      onAuthenticated(session.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Incorrect password.');
    } finally {
      setAuthSubmitting(false);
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
    if (file) {
      void handlePosterFile(file);
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handlePosterFile(file);
    }
  };

  const keepingExistingUpload = Boolean(
    posterTab === 'upload' && !uploadedDataUrl && editingGame?.hasUploadedPoster
  );
  const isUsingUploadedPoster = posterTab === 'upload' && Boolean(uploadedDataUrl || keepingExistingUpload);

  const livePreviewSrc =
    posterTab === 'upload'
      ? uploadedDataUrl || (editingGame?.hasUploadedPoster ? editingGame.posterUrl : null)
      : posterUrl.trim() || null;

  const handleGameSubmit = async (e: FormEvent) => {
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
      featured,
    };

    const validationError = validateGameInput(payload, Boolean(editingGame));
    if (validationError) {
      setFormError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmitGame(payload, editingGame);
      onSelectEdit(null);
      setTitle('');
      setPlayUrl('');
      setDescription('');
      setUploadedDataUrl(null);
      setUploadedMimeType(null);
      setUploadInfo(null);
      setPosterUrl('');
      setViewTab('manage');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save game.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSeedClick = async () => {
    setSeeding(true);
    setFormError(null);
    try {
      await onSeedStarter();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not load starter games.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="DEI Gamezone Admin Dashboard"
      className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 md:p-6 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${
          adminToken ? 'max-w-4xl' : 'max-w-md'
        } bg-[#0D0D10] border border-[#27272A] rounded-2xl overflow-hidden my-auto`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-[#1F1F25]">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-white truncate">
              {adminToken ? 'DEI Gamezone Admin Dashboard' : 'Admin Access'}
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5 truncate">
              {adminToken
                ? 'Only admins can upload, edit, or remove games.'
                : adminStatus?.mode === 'setup'
                  ? 'Set your admin dashboard password to unlock uploads.'
                  : 'Enter your admin dashboard password to manage games.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {adminToken && (
              <button
                type="button"
                onClick={() => void onLogout()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#D4D4D8] hover:text-white bg-[#16161B] hover:bg-[#222228] border border-[#27272A] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                Lock
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin panel"
              className="w-9 h-9 rounded-lg bg-[#16161B] hover:bg-[#222228] border border-[#27272A] text-[#D4D4D8] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Password Setup or Login Gate */}
        {!adminToken ? (
          <div className="p-6">
            {loadingStatus ? (
              <div className="py-10 flex flex-col items-center justify-center gap-3">
                <div className="w-7 h-7 rounded-full border-2 border-[#27272A] border-t-[#E11D48] animate-spin" />
                <p className="text-xs text-[#A1A1AA]">Checking admin status...</p>
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {authError && (
                  <div
                    role="alert"
                    className="text-xs text-[#FDA4AF] bg-[#4C0519]/50 border border-[#881337] rounded-lg px-4 py-3"
                  >
                    {authError}
                  </div>
                )}

                {adminStatus?.mode === 'setup' && (
                  <p className="text-xs text-[#A1A1AA] leading-relaxed bg-[#141418] border border-[#222228] rounded-lg p-3.5">
                    First-time setup: enter your chosen admin dashboard password below. It will be securely hashed on the server and locked immediately. You can also set{' '}
                    <span className="font-mono text-[#E4E4E7]">ADMIN_DASHBOARD_PASSWORD</span> in Secrets.
                  </p>
                )}

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-sm font-medium text-[#E4E4E7] mb-1.5"
                  >
                    {adminStatus?.mode === 'setup' ? 'Create Admin Password' : 'Admin Password'}
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoFocus
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter admin password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#141418] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#71717A] hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {adminStatus?.mode === 'setup' && (
                  <div>
                    <label
                      htmlFor="admin-password-confirm"
                      className="block text-sm font-medium text-[#E4E4E7] mb-1.5"
                    >
                      Confirm Admin Password
                    </label>
                    <input
                      id="admin-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter admin password"
                      className="w-full px-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#141418] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors duration-150 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {authSubmitting
                    ? 'Verifying...'
                    : adminStatus?.mode === 'setup'
                      ? 'Save Password & Unlock'
                      : 'Unlock Admin Dashboard'}
                </button>
              </form>
            )}
          </div>
        ) : (
          <div>
            {/* Shared Cloud Storage Notice */}
            {adminStatus?.storageWarning ? (
              <div className="px-6 py-2.5 bg-[#4C0519]/40 border-b border-[#881337] text-xs text-[#FDA4AF]">
                {adminStatus.storageWarning}
              </div>
            ) : adminStatus?.storage === 'cloud' ? (
              <div className="px-6 py-2.5 bg-[#09090C] border-b border-[#1F1F25] text-xs text-[#A1A1AA]">
                Shared cloud library connected · Every game you publish here is instantly visible to all visitors.
              </div>
            ) : null}

            {/* Dashboard Tabs */}
            <div className="px-6 py-3 bg-[#09090C] border-b border-[#1F1F25] flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-[#141418] border border-[#222228] rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    onSelectEdit(null);
                    setViewTab('editor');
                  }}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    viewTab === 'editor'
                      ? 'bg-[#27272A] text-white'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  {editingGame ? `Editing: ${editingGame.title}` : 'Upload Game'}
                </button>
                <button
                  type="button"
                  onClick={() => setViewTab('manage')}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    viewTab === 'manage'
                      ? 'bg-[#27272A] text-white'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  Manage Games ({games.length})
                </button>
              </div>

              {games.length === 0 && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedClick}
                  className="px-3.5 py-1.5 text-xs font-medium text-[#E4E4E7] hover:text-white bg-[#16161B] hover:bg-[#222228] border border-[#27272A] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {seeding ? 'Adding...' : 'Load 5 Starter Games'}
                </button>
              )}
            </div>

            {viewTab === 'manage' ? (
              <div className="p-6 max-h-[70vh] overflow-y-auto space-y-4">
                {formError && (
                  <div
                    role="alert"
                    className="text-xs text-[#FDA4AF] bg-[#4C0519]/50 border border-[#881337] rounded-lg px-4 py-3"
                  >
                    {formError}
                  </div>
                )}

                {games.length === 0 ? (
                  <div className="py-12 text-center space-y-4">
                    <p className="text-sm text-[#A1A1AA]">
                      No games uploaded yet. Add your first game or load starter games.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectEdit(null);
                        setViewTab('editor');
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Upload First Game
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-[#1C1C22] border border-[#1F1F25] rounded-xl overflow-hidden">
                    {games.map((game) => (
                      <div
                        key={game.id}
                        className="p-4 bg-[#101014] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <div className="w-12 h-16 rounded-lg overflow-hidden bg-[#18181D] border border-[#27272A] shrink-0">
                            <PosterImage
                              title={game.title}
                              genre={game.genre}
                              posterUrl={game.posterUrl}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-display text-sm font-semibold text-white truncate">
                              {game.title}
                            </p>
                            <p className="text-xs text-[#A1A1AA] mt-0.5 truncate">
                              {game.genre} ·{' '}
                              <span className="font-mono tabular-nums">{game.playCount} plays</span>
                              {game.featured ? ' · Featured' : ''}
                            </p>
                            {game.description && (
                              <p className="text-xs text-[#71717A] truncate mt-0.5 max-w-md">
                                {game.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {confirmDeleteId === game.id ? (
                            <>
                              <button
                                type="button"
                                onClick={async () => {
                                  await onDeleteGame(game);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-3 py-2 text-xs font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-3 py-2 text-xs font-medium text-[#D4D4D8] bg-[#18181B] border border-[#27272A] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectEdit(game);
                                  setViewTab('editor');
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#E4E4E7] hover:text-white bg-[#18181D] hover:bg-[#222228] border border-[#27272A] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(game.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#FDA4AF] hover:text-white bg-[#18181D] hover:bg-[#9F1239] border border-[#27272A] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleGameSubmit} className="grid grid-cols-1 lg:grid-cols-12">
                {/* Left Form Column */}
                <div className="lg:col-span-7 p-6 space-y-5 border-b lg:border-b-0 lg:border-r border-[#1F1F25]">
                  {formError && (
                    <div
                      role="alert"
                      className="text-xs text-[#FDA4AF] bg-[#4C0519]/50 border border-[#881337] rounded-lg px-4 py-3"
                    >
                      {formError}
                    </div>
                  )}

                  {/* 1. Game Name & Genre */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="game-title"
                        className="block text-sm font-medium text-[#E4E4E7] mb-1.5"
                      >
                        Game Name
                      </label>
                      <input
                        id="game-title"
                        type="text"
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Solaris Drift"
                        maxLength={GAME_CONSTRAINTS.title.maxLength}
                        className="w-full px-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#141418] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="game-genre"
                        className="block text-sm font-medium text-[#E4E4E7] mb-1.5"
                      >
                        Genre
                      </label>
                      <select
                        id="game-genre"
                        value={genre}
                        onChange={(e) => setGenre(e.target.value as GameGenre)}
                        className="w-full px-3 py-2.5 text-sm text-white bg-[#141418] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors cursor-pointer"
                      >
                        {GAME_GENRES.map((g) => (
                          <option key={g} value={g} className="bg-[#141418]">
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* 2. Gameplay Link */}
                  <div>
                    <label
                      htmlFor="game-play-url"
                      className="block text-sm font-medium text-[#E4E4E7] mb-1.5"
                    >
                      Gameplay Link
                    </label>
                    <div className="relative">
                      <Link2
                        className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="game-play-url"
                        type="text"
                        required
                        value={playUrl}
                        onChange={(e) => setPlayUrl(e.target.value)}
                        placeholder="https://your-game-link.com"
                        maxLength={GAME_CONSTRAINTS.playUrl.maxLength}
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#141418] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors"
                      />
                    </div>
                  </div>

                  {/* 3. Game Photo / Poster */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <span className="text-sm font-medium text-[#E4E4E7]">Game Photo / Poster</span>
                      <div className="inline-flex items-center gap-1 p-1 bg-[#141418] border border-[#222228] rounded-lg">
                        <button
                          type="button"
                          onClick={() => setPosterTab('upload')}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            posterTab === 'upload'
                              ? 'bg-[#27272A] text-white'
                              : 'text-[#A1A1AA] hover:text-white'
                          }`}
                        >
                          Upload Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => setPosterTab('url')}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            posterTab === 'url'
                              ? 'bg-[#27272A] text-white'
                              : 'text-[#A1A1AA] hover:text-white'
                          }`}
                        >
                          Photo URL
                        </button>
                        <button
                          type="button"
                          onClick={() => setPosterTab('preset')}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                            posterTab === 'preset'
                              ? 'bg-[#27272A] text-white'
                              : 'text-[#A1A1AA] hover:text-white'
                          }`}
                        >
                          Presets
                        </button>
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
                        className={`rounded-xl border border-dashed p-5 text-center transition-colors ${
                          dragActive
                            ? 'border-[#E11D48] bg-[#E11D48]/10'
                            : 'border-[#2E2E36] bg-[#121216] hover:border-[#52525B]'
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
                                ? 'Current uploaded photo attached. Drop a new image to replace.'
                                : 'Drag & drop game photo (JPG, PNG, WebP) or browse')}
                        </p>
                        <button
                          type="button"
                          disabled={compressing}
                          onClick={() => fileInputRef.current?.click()}
                          className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#222228] hover:bg-[#2E2E36] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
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
                        className="w-full px-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#141418] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors"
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

                  {/* 4. Game Details */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="game-description"
                        className="text-sm font-medium text-[#E4E4E7]"
                      >
                        Game Details
                      </label>
                      <span className="text-xs font-mono text-[#71717A] tabular-nums">
                        {description.length}/{GAME_CONSTRAINTS.description.maxLength}
                      </span>
                    </div>
                    <textarea
                      id="game-description"
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      maxLength={GAME_CONSTRAINTS.description.maxLength}
                      placeholder="Describe gameplay, controls, or features for players..."
                      className="w-full px-3.5 py-2.5 text-sm text-white placeholder-[#71717A] bg-[#141418] border border-[#27272A] focus:border-[#E11D48] focus:outline-none rounded-lg transition-colors resize-none"
                    />
                  </div>

                  {/* 5. Pin Featured */}
                  <label className="inline-flex items-center gap-2 text-xs text-[#D4D4D8] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={featured}
                      onChange={(e) => setFeatured(e.target.checked)}
                      className="w-4 h-4 rounded border-[#3F3F46] bg-[#141418] accent-[#E11D48]"
                    />
                    <span>Feature this game in the top Showcase banner</span>
                  </label>
                </div>

                {/* Right Live Preview Column */}
                <div className="lg:col-span-5 p-6 bg-[#09090C] flex flex-col justify-between gap-6">
                  <div>
                    <p className="text-xs text-[#A1A1AA] mb-3">Player Card Preview</p>
                    <div className="max-w-[230px] mx-auto">
                      <div className="relative aspect-[3/4] rounded-xl overflow-hidden bg-[#121216] border border-[#27272A]">
                        <PosterImage
                          title={title || 'Game Name'}
                          genre={genre}
                          previewSrc={livePreviewSrc}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
                        <div className="absolute inset-x-0 bottom-0 p-3.5">
                          <span className="inline-block px-3 py-1.5 text-xs font-medium text-white bg-[#E11D48] rounded-md">
                            Play Now
                          </span>
                        </div>
                      </div>
                      <div className="pt-3">
                        <p className="font-display text-base font-semibold text-white truncate">
                          {title.trim() || 'Game Name'}
                        </p>
                        <p className="text-xs text-[#A1A1AA] mt-0.5 truncate">{genre}</p>
                        {description.trim() && (
                          <p className="text-xs text-[#71717A] line-clamp-2 mt-1">
                            {description.trim()}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#1F1F25]">
                    {editingGame && (
                      <button
                        type="button"
                        onClick={() => onSelectEdit(null)}
                        className="px-4 py-2.5 text-sm font-medium text-[#D4D4D8] hover:text-white bg-[#16161B] hover:bg-[#222228] border border-[#27272A] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        New Game
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={submitting || compressing}
                      className="px-5 py-2.5 text-sm font-medium text-white bg-[#E11D48] hover:bg-[#F43F5E] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      {submitting
                        ? 'Publishing...'
                        : editingGame
                          ? 'Save Changes'
                          : 'Publish Game'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
