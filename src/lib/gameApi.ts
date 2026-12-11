import {
  GAME_CONSTRAINTS,
  GAME_GENRES,
  type GameFormInput,
  type GameRecord,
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
    return 'Select a valid game genre.';
  }

  if (input.description.trim().length > GAME_CONSTRAINTS.description.maxLength) {
    return `Game details must be ${GAME_CONSTRAINTS.description.maxLength} characters or fewer.`;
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

export async function fetchGames(): Promise<GameRecord[]> {
  const res = await fetch('/api/games', { cache: 'no-store' });
  const data = await parseJson<{ games: GameRecord[] }>(res);
  return data.games;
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

export async function adminDeleteGame(token: string, id: string): Promise<void> {
  const res = await fetch(`/api/admin/games/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(token),
  });
  await parseJson<{ ok: boolean }>(res);
}

export async function adminSeedStarterGames(token: string): Promise<GameRecord[]> {
  const res = await fetch('/api/admin/seed', {
    method: 'POST',
    headers: authHeaders(token),
  });
  const data = await parseJson<{ games: GameRecord[] }>(res);
  return data.games;
}
