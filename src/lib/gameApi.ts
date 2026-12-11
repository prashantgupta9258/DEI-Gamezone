import {
  DEFAULT_STOREFRONT_SETTINGS,
  GAME_CONSTRAINTS,
  GAME_GENRES,
  GAME_STATUSES,
  type GameFormInput,
  type GameRecord,
  type GameStatus,
  type StorefrontSettings,
} from '../types/game';

export interface AdminStatus {
  configured: boolean;
  mode: 'env' | 'claimed' | 'setup';
  authenticated: boolean;
  storage?: 'cloud' | 'local';
  storageWarning?: string | null;
}

export interface AdminSession {
  token: string;
  expiresAt: number;
}

export interface PublicCatalogResponse {
  games: GameRecord[];
  settings: StorefrontSettings;
}

export interface AdminCatalogResponse {
  games: GameRecord[];
  settings: StorefrontSettings;
  storage: 'cloud' | 'local';
  storageWarning: string | null;
}

export type BulkActionType = 'publish' | 'draft' | 'archive' | 'delete';

export function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|builtin:\/\/)/i.test(trimmed)) {
    return trimmed;
  }
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function validateGameInput(input: GameFormInput, isEditing: boolean): string | null {
  const title = input.title.trim();
  if (
    title.length < GAME_CONSTRAINTS.title.minLength ||
    title.length > GAME_CONSTRAINTS.title.maxLength
  ) {
    return `Game name must be between 1 and ${GAME_CONSTRAINTS.title.maxLength} characters.`;
  }

  const playUrl = normalizeUrlInput(input.playUrl);
  if (
    playUrl.length < GAME_CONSTRAINTS.playUrl.minLength ||
    playUrl.length > GAME_CONSTRAINTS.playUrl.maxLength ||
    !GAME_CONSTRAINTS.playUrl.pattern.test(playUrl)
  ) {
    return 'Enter a valid gameplay link starting with https:// or http:// (no spaces).';
  }

  if (input.hasUploadedPoster) {
    if (input.uploadedPosterData) {
      if (
        input.uploadedPosterData.length < GAME_CONSTRAINTS.posterData.minLength ||
        input.uploadedPosterData.length > GAME_CONSTRAINTS.posterData.maxLength ||
        !GAME_CONSTRAINTS.posterData.pattern.test(input.uploadedPosterData)
      ) {
        return 'Uploaded poster photo is invalid or too large. Please try another file.';
      }
    } else if (!isEditing) {
      return 'Choose a poster photo to upload.';
    }
  } else {
    const posterUrl = input.posterUrl.trim();
    if (!posterUrl) {
      return 'Upload a poster photo, paste a photo URL, or choose a preset.';
    }
    if (
      posterUrl.length > GAME_CONSTRAINTS.posterUrl.maxLength ||
      !GAME_CONSTRAINTS.posterUrl.pattern.test(posterUrl)
    ) {
      return 'Photo URL must start with https:// or http:// (no spaces).';
    }
  }

  if (!GAME_GENRES.includes(input.genre)) {
    return 'Select a valid category.';
  }

  if (!GAME_STATUSES.includes(input.status)) {
    return 'Select a valid publication status.';
  }

  if (input.description.trim().length > GAME_CONSTRAINTS.description.maxLength) {
    return `Game details must be ${GAME_CONSTRAINTS.description.maxLength} characters or fewer.`;
  }

  if (input.tags.trim().length > GAME_CONSTRAINTS.tags.maxLength) {
    return `Tags must be ${GAME_CONSTRAINTS.tags.maxLength} characters or fewer.`;
  }

  return null;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status}).`);
  }
  return data;
}

function authHeaders(token: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchPublicCatalog(): Promise<PublicCatalogResponse> {
  const res = await fetch('/api/games', { cache: 'no-store' });
  const data = await parseJson<Partial<PublicCatalogResponse>>(res);
  return {
    games: data.games ?? [],
    settings: data.settings ?? DEFAULT_STOREFRONT_SETTINGS,
  };
}

export async function recordGamePlay(gameId: string): Promise<GameRecord | null> {
  const res = await fetch(`/api/games/${encodeURIComponent(gameId)}/play`, {
    method: 'POST',
  });
  const data = await parseJson<{ game: GameRecord | null }>(res);
  return data.game;
}

export async function getAdminStatus(token: string | null): Promise<AdminStatus> {
  const res = await fetch('/api/admin/status', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: 'no-store',
  });
  return parseJson<AdminStatus>(res);
}

export async function setupAdminPassword(password: string): Promise<AdminSession> {
  const res = await fetch('/api/admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJson<AdminSession>(res);
}

export async function loginAdmin(password: string): Promise<AdminSession> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return parseJson<AdminSession>(res);
}

export async function logoutAdmin(token: string | null): Promise<void> {
  if (!token) return;
  await fetch('/api/admin/logout', {
    method: 'POST',
    headers: authHeaders(token),
  }).catch(() => {});
}

export async function fetchAdminCatalog(token: string): Promise<AdminCatalogResponse> {
  const res = await fetch('/api/admin/games', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await parseJson<AdminCatalogResponse>(res);
  return {
    games: data.games ?? [],
    settings: data.settings ?? DEFAULT_STOREFRONT_SETTINGS,
    storage: data.storage ?? 'local',
    storageWarning: data.storageWarning ?? null,
  };
}

export async function adminCreateGame(
  token: string,
  input: GameFormInput
): Promise<GameRecord> {
  const res = await fetch('/api/admin/games', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ game: GameRecord }>(res);
  return data.game;
}

export async function adminUpdateGame(
  token: string,
  id: string,
  input: GameFormInput
): Promise<GameRecord> {
  const res = await fetch(`/api/admin/games/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(input),
  });
  const data = await parseJson<{ game: GameRecord }>(res);
  return data.game;
}

export async function adminQuickPatchGame(
  token: string,
  id: string,
  patch: { status?: GameStatus; featured?: boolean }
): Promise<GameRecord> {
  const res = await fetch(`/api/admin/games/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: authHeaders(token),
    body: JSON.stringify(patch),
  });
  const data = await parseJson<{ game: GameRecord }>(res);
  return data.game;
}

export async function adminBulkAction(
  token: string,
  ids: string[],
  action: BulkActionType
): Promise<{ affected: number; games: GameRecord[] }> {
  const res = await fetch('/api/admin/games/bulk', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ ids, action }),
  });
  return parseJson<{ affected: number; games: GameRecord[] }>(res);
}

export async function adminDeleteGame(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/admin/games/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await parseJson<{ ok: boolean }>(res);
}

export async function adminUpdateSettings(
  token: string,
  settings: StorefrontSettings
): Promise<StorefrontSettings> {
  const res = await fetch('/api/admin/settings', {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify(settings),
  });
  const data = await parseJson<{ settings: StorefrontSettings }>(res);
  return data.settings;
}

export async function adminSeedStarterGames(token: string): Promise<GameRecord[]> {
  const res = await fetch('/api/admin/seed', {
    method: 'POST',
    headers: authHeaders(token),
  });
  const data = await parseJson<{ games: GameRecord[] }>(res);
  return data.games;
}
