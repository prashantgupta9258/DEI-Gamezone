import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

dotenv.config();

const IS_VERCEL = Boolean(process.env.VERCEL);
const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

const VALID_GENRES = new Set([
  'Action',
  'Arcade',
  'Puzzle',
  'Racing',
  'Strategy',
  'RPG',
  'Other',
]);
const VALID_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SAFE_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const PLAY_URL_REGEX = /^(https?:\/\/|builtin:\/\/)[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/;
const POSTER_URL_REGEX =
  /^(|https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+|\/src\/assets\/images\/[A-Za-z0-9_\-./]+|\/api\/posters\/[a-zA-Z0-9_\-]+(\?v=\d+)?)$/;
const DATA_URL_REGEX = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

// --- Data Models ---
interface StoredGame {
  id: string;
  title: string;
  playUrl: string;
  posterUrl: string;
  hasUploadedPoster: boolean;
  genre: string;
  description: string;
  featured: boolean;
  playCount: number;
  createdAt: number;
  updatedAt: number;
}

interface StoredPoster {
  mime: string;
  base64: string;
}

interface AdminAuthRecord {
  salt: string;
  passwordHash: string;
  createdAt: number;
}

interface GameStore {
  readonly backendName: 'redis' | 'sqlite' | 'file';
  getAdminAuth(): Promise<AdminAuthRecord | null>;
  claimAdminAuth(record: AdminAuthRecord): Promise<boolean>;
  getOrCreateSessionSecret(): Promise<string>;
  listGames(): Promise<StoredGame[]>;
  getGame(id: string): Promise<StoredGame | null>;
  getPoster(id: string): Promise<StoredPoster | null>;
  createGame(game: StoredGame, poster: StoredPoster | null): Promise<void>;
  updateGame(
    game: StoredGame,
    posterAction: 'keep' | 'replace' | 'clear',
    poster: StoredPoster | null
  ): Promise<boolean>;
  deleteGame(id: string): Promise<boolean>;
  incrementPlay(id: string, now: number): Promise<StoredGame | null>;
  clearFeatured(): Promise<void>;
}

function cleanEnvSecret(raw: string | undefined, stripAnyKeyPrefix: boolean, specificPrefixes: string[] = []): string {
  if (typeof raw !== 'string') return '';
  let value = raw.trim();

  // Strip optional leading "export "
  if (/^export\s+/i.test(value)) {
    value = value.replace(/^export\s+/i, '').trim();
  }

  if (stripAnyKeyPrefix) {
    // Strip copied ".env" prefix like KV_REST_API_URL= or UPSTASH_REDIS_REST_TOKEN=
    value = value.replace(/^[A-Z][A-Z0-9_]*\s*=\s*/, '').trim();
  } else {
    for (const prefix of specificPrefixes) {
      const eqPrefix = `${prefix}=`;
      if (value.startsWith(eqPrefix)) {
        value = value.slice(eqPrefix.length).trim();
        break;
      }
    }
  }

  // Strip matching outer single or double quotes (including accidental escaped quotes)
  value = value.replace(/^\\?"(.*)\\?"$/, '$1').replace(/^'(.*)'$/, '$1').trim();
  return value;
}

function getRedisCredentials(): { url: string; token: string } | null {
  const rawUrl = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const rawToken =
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    process.env.KV_REST_API_READ_ONLY_TOKEN;

  const url = cleanEnvSecret(rawUrl, true).replace(/\/+$/, '');
  const token = cleanEnvSecret(rawToken, true).replace(/^Bearer\s+/i, '').trim();

  if (!url || !token) return null;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return { url: parsed.origin + parsed.pathname.replace(/\/+$/, ''), token };
  } catch {
    console.error('Invalid Upstash/KV REST URL format in environment variables.');
    return null;
  }
}

// --- Backend 1: Upstash Redis / Vercel KV REST (Permanent Serverless Persistence) ---
function createRedisStore(url: string, token: string): GameStore {
  const KEY_ADMIN = 'dei:admin_auth';
  const KEY_SECRET = 'dei:session_secret';
  const KEY_GAMES = 'dei:games';
  const posterKey = (id: string) => `dei:poster:${id}`;

  async function redisCommand<T = unknown>(command: Array<string | number>): Promise<T> {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
    });
    if (!res.ok) {
      throw new Error(`Storage request failed (${res.status}).`);
    }
    const data = (await res.json()) as { result?: T; error?: string };
    if (data.error) {
      throw new Error(data.error);
    }
    return data.result as T;
  }

  return {
    backendName: 'redis',

    async getAdminAuth() {
      const raw = await redisCommand<string | null>(['GET', KEY_ADMIN]);
      if (!raw) return null;
      return JSON.parse(raw) as AdminAuthRecord;
    },

    async claimAdminAuth(record) {
      const res = await redisCommand<string | null>([
        'SET',
        KEY_ADMIN,
        JSON.stringify(record),
        'NX',
      ]);
      return res === 'OK';
    },

    async getOrCreateSessionSecret() {
      const existing = await redisCommand<string | null>(['GET', KEY_SECRET]);
      if (existing) return existing;
      const generated = crypto.randomBytes(32).toString('hex');
      await redisCommand(['SET', KEY_SECRET, generated, 'NX']);
      const confirmed = await redisCommand<string | null>(['GET', KEY_SECRET]);
      return confirmed || generated;
    },

    async listGames() {
      const rawMap = await redisCommand<string[] | Record<string, string> | null>([
        'HGETALL',
        KEY_GAMES,
      ]);
      if (!rawMap) return [];
      const games: StoredGame[] = [];
      if (Array.isArray(rawMap)) {
        for (let i = 1; i < rawMap.length; i += 2) {
          try {
            games.push(JSON.parse(rawMap[i]) as StoredGame);
          } catch {
            // Skip malformed entry
          }
        }
      } else {
        for (const val of Object.values(rawMap)) {
          try {
            games.push(JSON.parse(val) as StoredGame);
          } catch {
            // Skip malformed entry
          }
        }
      }
      return games.sort((a, b) => b.createdAt - a.createdAt).slice(0, 200);
    },

    async getGame(id) {
      const raw = await redisCommand<string | null>(['HGET', KEY_GAMES, id]);
      return raw ? (JSON.parse(raw) as StoredGame) : null;
    },

    async getPoster(id) {
      const raw = await redisCommand<string | null>(['GET', posterKey(id)]);
      return raw ? (JSON.parse(raw) as StoredPoster) : null;
    },

    async createGame(game, poster) {
      await redisCommand(['HSET', KEY_GAMES, game.id, JSON.stringify(game)]);
      if (poster) {
        await redisCommand(['SET', posterKey(game.id), JSON.stringify(poster)]);
      }
    },

    async updateGame(game, posterAction, poster) {
      const exists = await redisCommand<number>(['HEXISTS', KEY_GAMES, game.id]);
      if (!exists) return false;
      await redisCommand(['HSET', KEY_GAMES, game.id, JSON.stringify(game)]);
      if (posterAction === 'replace' && poster) {
        await redisCommand(['SET', posterKey(game.id), JSON.stringify(poster)]);
      } else if (posterAction === 'clear') {
        await redisCommand(['DEL', posterKey(game.id)]);
      }
      return true;
    },

    async deleteGame(id) {
      const removed = await redisCommand<number>(['HDEL', KEY_GAMES, id]);
      await redisCommand(['DEL', posterKey(id)]);
      return removed > 0;
    },

    async incrementPlay(id, now) {
      const existing = await this.getGame(id);
      if (!existing) return null;
      const updated: StoredGame = {
        ...existing,
        playCount: existing.playCount + 1,
        updatedAt: now,
      };
      await redisCommand(['HSET', KEY_GAMES, id, JSON.stringify(updated)]);
      return updated;
    },

    async clearFeatured() {
      const games = await this.listGames();
      for (const g of games) {
        if (g.featured) {
          await redisCommand([
            'HSET',
            KEY_GAMES,
            g.id,
            JSON.stringify({ ...g, featured: false }),
          ]);
        }
      }
    },
  };
}

// --- Backend 2: Local / Writable Directory SQLite (Node 22+) ---
function getWritableDataDir(): string {
  const dir = IS_VERCEL ? path.join('/tmp', 'dei-gamezone-data') : path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

async function tryCreateSqliteStore(): Promise<GameStore | null> {
  try {
    const sqliteModule = await import('node:sqlite');
    const dataDir = getWritableDataDir();
    const dbPath = path.join(dataDir, 'dei-gamezone.db');
    const db = new sqliteModule.DatabaseSync(dbPath);

    db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS admin_auth (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        play_url TEXT NOT NULL,
        poster_url TEXT NOT NULL DEFAULT '',
        has_uploaded_poster INTEGER NOT NULL DEFAULT 0,
        poster_mime TEXT,
        poster_blob BLOB,
        genre TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        featured INTEGER NOT NULL DEFAULT 0,
        play_count INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    interface SqlGameRow {
      id: string;
      title: string;
      play_url: string;
      poster_url: string;
      has_uploaded_poster: number;
      genre: string;
      description: string;
      featured: number;
      play_count: number;
      created_at: number;
      updated_at: number;
    }

    const stmtGetAdmin = db.prepare(
      'SELECT salt, password_hash, created_at FROM admin_auth WHERE id = 1'
    );
    const stmtInsertAdmin = db.prepare(
      'INSERT OR IGNORE INTO admin_auth (id, salt, password_hash, created_at) VALUES (1, ?, ?, ?)'
    );
    const stmtGetMeta = db.prepare('SELECT value FROM app_meta WHERE key = ?');
    const stmtInsertMeta = db.prepare('INSERT OR IGNORE INTO app_meta (key, value) VALUES (?, ?)');
    const stmtListGames = db.prepare(`
      SELECT id, title, play_url, poster_url, has_uploaded_poster, genre, description, featured, play_count, created_at, updated_at
      FROM games
      ORDER BY created_at DESC
      LIMIT 200
    `);
    const stmtGetGame = db.prepare(`
      SELECT id, title, play_url, poster_url, has_uploaded_poster, genre, description, featured, play_count, created_at, updated_at
      FROM games
      WHERE id = ?
    `);
    const stmtGetPoster = db.prepare('SELECT poster_mime, poster_blob FROM games WHERE id = ?');
    const stmtInsertGame = db.prepare(`
      INSERT INTO games (
        id, title, play_url, poster_url, has_uploaded_poster, poster_mime, poster_blob,
        genre, description, featured, play_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `);
    const stmtUpdateKeepPoster = db.prepare(`
      UPDATE games
      SET title = ?, play_url = ?, genre = ?, description = ?, featured = ?, updated_at = ?
      WHERE id = ?
    `);
    const stmtUpdateWithPoster = db.prepare(`
      UPDATE games
      SET title = ?, play_url = ?, poster_url = ?, has_uploaded_poster = ?, poster_mime = ?, poster_blob = ?,
          genre = ?, description = ?, featured = ?, updated_at = ?
      WHERE id = ?
    `);
    const stmtDeleteGame = db.prepare('DELETE FROM games WHERE id = ?');
    const stmtIncPlay = db.prepare(
      'UPDATE games SET play_count = play_count + 1, updated_at = ? WHERE id = ?'
    );
    const stmtClearFeatured = db.prepare('UPDATE games SET featured = 0 WHERE featured = 1');

    const mapRow = (row: SqlGameRow): StoredGame => ({
      id: row.id,
      title: row.title,
      playUrl: row.play_url,
      posterUrl: row.poster_url,
      hasUploadedPoster: Boolean(row.has_uploaded_poster),
      genre: row.genre,
      description: row.description,
      featured: Boolean(row.featured),
      playCount: row.play_count,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });

    return {
      backendName: 'sqlite',

      async getAdminAuth() {
        const row = stmtGetAdmin.get() as unknown as
          | { salt: string; password_hash: string; created_at: number }
          | undefined;
        if (!row) return null;
        return { salt: row.salt, passwordHash: row.password_hash, createdAt: row.created_at };
      },

      async claimAdminAuth(record) {
        const result = stmtInsertAdmin.run(record.salt, record.passwordHash, record.createdAt);
        return Number(result.changes) > 0;
      },

      async getOrCreateSessionSecret() {
        const row = stmtGetMeta.get('session_secret') as unknown as { value: string } | undefined;
        if (row?.value) return row.value;
        const generated = crypto.randomBytes(32).toString('hex');
        stmtInsertMeta.run('session_secret', generated);
        const confirmed = stmtGetMeta.get('session_secret') as unknown as
          | { value: string }
          | undefined;
        return confirmed?.value || generated;
      },

      async listGames() {
        const rows = stmtListGames.all() as unknown as SqlGameRow[];
        return rows.map(mapRow);
      },

      async getGame(id) {
        const row = stmtGetGame.get(id) as unknown as SqlGameRow | undefined;
        return row ? mapRow(row) : null;
      },

      async getPoster(id) {
        const row = stmtGetPoster.get(id) as unknown as
          | { poster_mime: string | null; poster_blob: Uint8Array | null }
          | undefined;
        if (!row || !row.poster_mime || !row.poster_blob) return null;
        return {
          mime: row.poster_mime,
          base64: Buffer.from(row.poster_blob).toString('base64'),
        };
      },

      async createGame(game, poster) {
        stmtInsertGame.run(
          game.id,
          game.title,
          game.playUrl,
          game.posterUrl,
          game.hasUploadedPoster ? 1 : 0,
          poster ? poster.mime : null,
          poster ? Buffer.from(poster.base64, 'base64') : null,
          game.genre,
          game.description,
          game.featured ? 1 : 0,
          game.createdAt,
          game.updatedAt
        );
      },

      async updateGame(game, posterAction, poster) {
        if (posterAction === 'keep') {
          const res = stmtUpdateKeepPoster.run(
            game.title,
            game.playUrl,
            game.genre,
            game.description,
            game.featured ? 1 : 0,
            game.updatedAt,
            game.id
          );
          return Number(res.changes) > 0;
        }
        const res = stmtUpdateWithPoster.run(
          game.title,
          game.playUrl,
          game.posterUrl,
          game.hasUploadedPoster ? 1 : 0,
          poster ? poster.mime : null,
          poster ? Buffer.from(poster.base64, 'base64') : null,
          game.genre,
          game.description,
          game.featured ? 1 : 0,
          game.updatedAt,
          game.id
        );
        return Number(res.changes) > 0;
      },

      async deleteGame(id) {
        const res = stmtDeleteGame.run(id);
        return Number(res.changes) > 0;
      },

      async incrementPlay(id, now) {
        const res = stmtIncPlay.run(now, id);
        if (Number(res.changes) === 0) return null;
        const row = stmtGetGame.get(id) as unknown as SqlGameRow | undefined;
        return row ? mapRow(row) : null;
      },

      async clearFeatured() {
        stmtClearFeatured.run();
      },
    };
  } catch {
    return null;
  }
}

// --- Backend 3: Safe JSON File Store Fallback (if node:sqlite is unavailable) ---
function createJsonFileStore(): GameStore {
  const dataDir = getWritableDataDir();
  const filePath = path.join(dataDir, 'dei-gamezone.json');

  interface FileState {
    adminAuth: AdminAuthRecord | null;
    sessionSecret: string | null;
    games: Record<string, StoredGame>;
    posters: Record<string, StoredPoster>;
  }

  function readState(): FileState {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<FileState>;
        return {
          adminAuth: parsed.adminAuth ?? null,
          sessionSecret: parsed.sessionSecret ?? null,
          games: parsed.games ?? {},
          posters: parsed.posters ?? {},
        };
      }
    } catch {
      // Fresh state on unreadable file
    }
    return { adminAuth: null, sessionSecret: null, games: {}, posters: {} };
  }

  function writeState(state: FileState) {
    const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state), 'utf8');
    fs.renameSync(tmpPath, filePath);
  }

  return {
    backendName: 'file',

    async getAdminAuth() {
      return readState().adminAuth;
    },

    async claimAdminAuth(record) {
      const state = readState();
      if (state.adminAuth) return false;
      state.adminAuth = record;
      writeState(state);
      return true;
    },

    async getOrCreateSessionSecret() {
      const state = readState();
      if (state.sessionSecret) return state.sessionSecret;
      state.sessionSecret = crypto.randomBytes(32).toString('hex');
      writeState(state);
      return state.sessionSecret;
    },

    async listGames() {
      const state = readState();
      return Object.values(state.games)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 200);
    },

    async getGame(id) {
      return readState().games[id] ?? null;
    },

    async getPoster(id) {
      return readState().posters[id] ?? null;
    },

    async createGame(game, poster) {
      const state = readState();
      state.games[game.id] = game;
      if (poster) {
        state.posters[game.id] = poster;
      }
      writeState(state);
    },

    async updateGame(game, posterAction, poster) {
      const state = readState();
      if (!state.games[game.id]) return false;
      state.games[game.id] = game;
      if (posterAction === 'replace' && poster) {
        state.posters[game.id] = poster;
      } else if (posterAction === 'clear') {
        delete state.posters[game.id];
      }
      writeState(state);
      return true;
    },

    async deleteGame(id) {
      const state = readState();
      if (!state.games[id]) return false;
      delete state.games[id];
      delete state.posters[id];
      writeState(state);
      return true;
    },

    async incrementPlay(id, now) {
      const state = readState();
      const existing = state.games[id];
      if (!existing) return null;
      const updated: StoredGame = {
        ...existing,
        playCount: existing.playCount + 1,
        updatedAt: now,
      };
      state.games[id] = updated;
      writeState(state);
      return updated;
    },

    async clearFeatured() {
      const state = readState();
      let changed = false;
      for (const g of Object.values(state.games)) {
        if (g.featured) {
          g.featured = false;
          changed = true;
        }
      }
      if (changed) writeState(state);
    },
  };
}

let storePromise: Promise<GameStore> | null = null;
let storageWarning: string | null = null;

async function testRedisConnection(url: string, token: string): Promise<{ ok: boolean; status?: number }> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['PING']),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false };
  }
}

function getStore(): Promise<GameStore> {
  if (!storePromise) {
    storePromise = (async () => {
      storageWarning = null;
      const redis = getRedisCredentials();
      if (redis) {
        const ping = await testRedisConnection(redis.url, redis.token);
        if (ping.ok) {
          return createRedisStore(redis.url, redis.token);
        }
        storageWarning =
          ping.status === 401
            ? 'Cloud Redis token rejected (401). Paste only the raw UPSTASH_REDIS_REST_TOKEN value in Secrets/Environment Variables.'
            : 'Could not reach Cloud Redis. Using local fallback storage.';
        console.error(storageWarning);
      }
      const sqlite = await tryCreateSqliteStore();
      if (sqlite) return sqlite;
      return createJsonFileStore();
    })();
  }
  return storePromise;
}

// --- Security Helpers ---
const ephemeralFallbackSecret = crypto.randomBytes(32).toString('hex');
const revokedTokens = new Map<string, number>();
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function getEnvAdminPassword(): string | null {
  const cleaned = cleanEnvSecret(process.env.ADMIN_DASHBOARD_PASSWORD, false, [
    'ADMIN_DASHBOARD_PASSWORD',
  ]);
  return cleaned.length > 0 ? cleaned : null;
}

async function getSessionSigningKey(): Promise<string> {
  const explicitSecret = process.env.ADMIN_SESSION_SECRET;
  if (typeof explicitSecret === 'string' && explicitSecret.trim().length >= 16) {
    return explicitSecret.trim();
  }
  const envPass = getEnvAdminPassword();
  if (envPass) {
    // Deterministic across Vercel serverless lambdas without hardcoding any secret
    return crypto
      .createHmac('sha256', envPass)
      .update('dei-gamezone:session-signing-key:v1')
      .digest('hex');
  }
  try {
    const store = await getStore();
    return await store.getOrCreateSessionSecret();
  } catch {
    return ephemeralFallbackSecret;
  }
}

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateLimitBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPasswordScrypt(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64);
  return { salt, hash: derived.toString('hex') };
}

function verifyPasswordScrypt(password: string, salt: string, storedHashHex: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(storedHashHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

async function issueAdminToken(): Promise<{ token: string; expiresAt: number }> {
  const signingKey = await getSessionSigningKey();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payloadObj = {
    role: 'admin',
    jti: crypto.randomBytes(12).toString('hex'),
    exp: expiresAt,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', signingKey).update(payloadB64).digest('base64url');
  return { token: `${payloadB64}.${sig}`, expiresAt };
}

async function verifyAdminToken(
  authHeader: string | undefined
): Promise<{ valid: boolean; jti?: string; exp?: number }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false };
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };

  const [payloadB64, providedSig] = parts;
  const signingKey = await getSessionSigningKey();
  const expectedSig = crypto.createHmac('sha256', signingKey).update(payloadB64).digest('base64url');

  if (!timingSafeCompareStrings(providedSig, expectedSig)) {
    return { valid: false };
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      role?: string;
      jti?: string;
      exp?: number;
    };
    if (
      decoded.role !== 'admin' ||
      typeof decoded.jti !== 'string' ||
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Date.now()
    ) {
      return { valid: false };
    }
    if (revokedTokens.has(decoded.jti)) {
      return { valid: false };
    }
    return { valid: true, jti: decoded.jti, exp: decoded.exp };
  } catch {
    return { valid: false };
  }
}

async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const result = await verifyAdminToken(req.headers.authorization);
  if (!result.valid) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  next();
}

function serializeGame(game: StoredGame) {
  return {
    id: game.id,
    title: game.title,
    playUrl: game.playUrl,
    posterUrl: game.hasUploadedPoster
      ? `/api/posters/${game.id}?v=${game.updatedAt}`
      : game.posterUrl,
    hasUploadedPoster: game.hasUploadedPoster,
    genre: game.genre,
    description: game.description,
    featured: game.featured,
    playCount: game.playCount,
    createdAt: game.createdAt,
    updatedAt: game.updatedAt,
  };
}

function parseUploadedPoster(dataUrl: unknown): StoredPoster | null {
  if (typeof dataUrl !== 'string' || dataUrl.length === 0) return null;
  if (dataUrl.length > 350000) {
    throw new Error('Poster image exceeds size limit.');
  }
  const match = DATA_URL_REGEX.exec(dataUrl);
  if (!match) {
    throw new Error('Poster must be a valid JPG, PNG, or WebP image.');
  }
  const mime = match[1];
  const base64 = match[2];
  if (!VALID_MIMES.has(mime)) {
    throw new Error('Unsupported poster MIME type.');
  }
  const byteLength = Buffer.from(base64, 'base64').length;
  if (byteLength < 16 || byteLength > 260000) {
    throw new Error('Poster image size is out of bounds.');
  }
  return { mime, base64 };
}

function validateGameBody(
  body: Record<string, unknown>,
  isEdit: boolean,
  existingHasPoster: boolean
) {
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (title.length < 1 || title.length > 80) {
    throw new Error('Game name must be between 1 and 80 characters.');
  }

  let playUrl = typeof body.playUrl === 'string' ? body.playUrl.trim() : '';
  if (
    playUrl &&
    !/^(https?:\/\/|builtin:\/\/)/i.test(playUrl) &&
    /^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(playUrl)
  ) {
    playUrl = `https://${playUrl}`;
  }
  if (playUrl.length < 4 || playUrl.length > 500 || !PLAY_URL_REGEX.test(playUrl)) {
    throw new Error('Enter a valid gameplay link starting with https:// or http://.');
  }

  const genre = typeof body.genre === 'string' ? body.genre.trim() : '';
  if (!VALID_GENRES.has(genre)) {
    throw new Error('Choose a valid game genre.');
  }

  const description = typeof body.description === 'string' ? body.description.trim() : '';
  if (description.length > 280) {
    throw new Error('Game details must be 280 characters or fewer.');
  }

  const featured = Boolean(body.featured);
  const hasUploadedPosterFlag = Boolean(body.hasUploadedPoster);
  const uploadedPoster = parseUploadedPoster(body.uploadedPosterData);
  const posterUrl = typeof body.posterUrl === 'string' ? body.posterUrl.trim() : '';

  if (uploadedPoster) {
    return {
      title,
      playUrl,
      genre,
      description,
      featured,
      posterMode: 'new-upload' as const,
      posterUrl: '',
      uploadedPoster,
    };
  }

  if (isEdit && hasUploadedPosterFlag && existingHasPoster) {
    return {
      title,
      playUrl,
      genre,
      description,
      featured,
      posterMode: 'keep-upload' as const,
      posterUrl: '',
      uploadedPoster: null,
    };
  }

  if (!posterUrl || posterUrl.length > 500 || !POSTER_URL_REGEX.test(posterUrl)) {
    throw new Error('Upload a poster photo, paste a valid image URL, or choose a preset.');
  }

  return {
    title,
    playUrl,
    genre,
    description,
    featured,
    posterMode: 'url' as const,
    posterUrl,
    uploadedPoster: null,
  };
}

const STARTER_GAMES = [
  {
    title: 'Starfall Vector',
    playUrl: 'builtin://starfall',
    posterUrl: '/src/assets/images/poster_starfall_arcade_1796958370539.jpg',
    genre: 'Arcade',
    description:
      'Pilot a crimson interceptor through golden asteroid fields. Move with arrow keys or mouse and collect amber cores.',
    featured: true,
  },
  {
    title: 'Apex Hairpin 23',
    playUrl: 'builtin://apex-drift',
    posterUrl: '/src/assets/images/poster_apex_circuit_1796958369692.jpg',
    genre: 'Racing',
    description:
      'Hold the racing line through a rain-slicked alpine pass at dusk while dodging rival endurance cars.',
    featured: false,
  },
  {
    title: 'Monolith Steps',
    playUrl: 'builtin://monolith',
    posterUrl: '/src/assets/images/poster_monolith_puzzle_1796958369933.jpg',
    genre: 'Puzzle',
    description:
      'Align every geometric brass tile to illuminate the entire temple grid in as few moves as possible.',
    featured: false,
  },
  {
    title: 'Chronos Citadel',
    playUrl: 'builtin://chronos-arena',
    posterUrl: '/src/assets/images/poster_chronos_blade_1796958368304.jpg',
    genre: 'RPG',
    description:
      'Dash across sunken stone courtyards, intercept golden embers, and outlast incoming sentinel waves.',
    featured: false,
  },
  {
    title: 'Iron Bastion',
    playUrl: 'builtin://bastion-pulse',
    posterUrl: '/src/assets/images/poster_iron_bastion_1796958370983.jpg',
    genre: 'Strategy',
    description:
      'Defend the mountain fortress from approaching siege columns and keep the beacon lit.',
    featured: false,
  },
];

// --- Express App (Exported as Default for Vercel Serverless Functions) ---
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Admin Auth Routes
app.get('/api/admin/status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const store = await getStore();
    const envPass = getEnvAdminPassword();
    const claimed = await store.getAdminAuth();
    const tokenState = await verifyAdminToken(req.headers.authorization);
    const mode = envPass ? 'env' : claimed ? 'claimed' : 'setup';

    res.json({
      configured: mode !== 'setup',
      mode,
      authenticated: tokenState.valid,
      storage: store.backendName === 'redis' ? 'cloud' : 'local',
      storageWarning: tokenState.valid ? storageWarning : null,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Status check failed.' });
  }
});

app.post('/api/admin/setup', async (req, res) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`setup:${ip}`, 10, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many attempts. Please try again later.' });
    return;
  }

  if (getEnvAdminPassword()) {
    res.status(409).json({ error: 'Admin password is already configured on the server.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Admin password must be between 6 and 128 characters.' });
    return;
  }

  try {
    const store = await getStore();
    const { salt, hash } = hashPasswordScrypt(password);
    const claimed = await store.claimAdminAuth({
      salt,
      passwordHash: hash,
      createdAt: Date.now(),
    });
    if (!claimed) {
      res.status(409).json({ error: 'Admin dashboard password is already claimed.' });
      return;
    }
    const session = await issueAdminToken();
    res.status(201).json(session);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Setup failed.' });
  }
});

app.post('/api/admin/login', async (req, res) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`login:${ip}`, 12, 15 * 60 * 1000)) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a few minutes.' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!password) {
    res.status(400).json({ error: 'Enter the admin dashboard password.' });
    return;
  }

  try {
    const envPass = getEnvAdminPassword();
    let ok = false;

    if (envPass) {
      ok = timingSafeCompareStrings(password, envPass);
    } else {
      const store = await getStore();
      const claimed = await store.getAdminAuth();
      if (!claimed) {
        res
          .status(409)
          .json({ error: 'Admin password is not configured yet. Complete first-time setup.' });
        return;
      }
      ok = verifyPasswordScrypt(password, claimed.salt, claimed.passwordHash);
    }

    if (!ok) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }

    const session = await issueAdminToken();
    res.json(session);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Login failed.' });
  }
});

app.post('/api/admin/logout', async (req, res) => {
  const result = await verifyAdminToken(req.headers.authorization);
  if (result.valid && result.jti && result.exp) {
    revokedTokens.set(result.jti, result.exp);
  }
  res.json({ ok: true });
});

// Public Game Read & Play Routes
app.get('/api/games', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const store = await getStore();
    const games = await store.listGames();
    res.json({ games: games.map(serializeGame) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not load games.' });
  }
});

app.get('/api/posters/:id', async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Invalid poster ID.' });
    return;
  }
  try {
    const store = await getStore();
    const poster = await store.getPoster(id);
    if (!poster || !VALID_MIMES.has(poster.mime)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', poster.mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(Buffer.from(poster.base64, 'base64'));
  } catch {
    res.status(500).end();
  }
});

app.post('/api/games/:id/play', async (req, res) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`play:${ip}`, 120, 60 * 1000)) {
    res.status(429).json({ error: 'Rate limit exceeded.' });
    return;
  }
  const id = String(req.params.id || '');
  if (!SAFE_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Invalid game ID.' });
    return;
  }
  try {
    const store = await getStore();
    const updated = await store.incrementPlay(id, Date.now());
    if (!updated) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    res.json({ game: serializeGame(updated) });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not record play.' });
  }
});

// Admin-Only Game Mutation Routes
app.post('/api/admin/games', requireAdmin, async (req, res) => {
  try {
    const store = await getStore();
    const validated = validateGameBody((req.body ?? {}) as Record<string, unknown>, false, false);
    const id = `gm_${crypto.randomBytes(10).toString('hex')}`;
    const now = Date.now();

    if (validated.featured) {
      await store.clearFeatured();
    }

    const newGame: StoredGame = {
      id,
      title: validated.title,
      playUrl: validated.playUrl,
      posterUrl: validated.posterUrl,
      hasUploadedPoster: validated.posterMode === 'new-upload',
      genre: validated.genre,
      description: validated.description,
      featured: validated.featured,
      playCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await store.createGame(newGame, validated.uploadedPoster);
    res.status(201).json({ game: serializeGame(newGame) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid game data.' });
  }
});

app.put('/api/admin/games/:id', requireAdmin, async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Invalid game ID.' });
    return;
  }

  try {
    const store = await getStore();
    const existing = await store.getGame(id);
    if (!existing) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }

    const validated = validateGameBody(
      (req.body ?? {}) as Record<string, unknown>,
      true,
      existing.hasUploadedPoster
    );
    const now = Date.now();

    if (validated.featured) {
      await store.clearFeatured();
    }

    const updatedGame: StoredGame = {
      ...existing,
      title: validated.title,
      playUrl: validated.playUrl,
      posterUrl:
        validated.posterMode === 'keep-upload' ? existing.posterUrl : validated.posterUrl,
      hasUploadedPoster:
        validated.posterMode === 'keep-upload'
          ? existing.hasUploadedPoster
          : validated.posterMode === 'new-upload',
      genre: validated.genre,
      description: validated.description,
      featured: validated.featured,
      updatedAt: now,
    };

    const posterAction =
      validated.posterMode === 'keep-upload'
        ? 'keep'
        : validated.posterMode === 'new-upload'
          ? 'replace'
          : 'clear';

    await store.updateGame(updatedGame, posterAction, validated.uploadedPoster);
    res.json({ game: serializeGame(updatedGame) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid game data.' });
  }
});

app.delete('/api/admin/games/:id', requireAdmin, async (req, res) => {
  const id = String(req.params.id || '');
  if (!SAFE_ID_REGEX.test(id)) {
    res.status(400).json({ error: 'Invalid game ID.' });
    return;
  }
  try {
    const store = await getStore();
    const deleted = await store.deleteGame(id);
    if (!deleted) {
      res.status(404).json({ error: 'Game not found.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed.' });
  }
});

app.post('/api/admin/seed', requireAdmin, async (_req, res) => {
  try {
    const store = await getStore();
    const now = Date.now();
    await store.clearFeatured();

    for (let i = 0; i < STARTER_GAMES.length; i++) {
      const item = STARTER_GAMES[i];
      const id = `gm_${crypto.randomBytes(10).toString('hex')}`;
      await store.createGame(
        {
          id,
          title: item.title,
          playUrl: item.playUrl,
          posterUrl: item.posterUrl,
          hasUploadedPoster: false,
          genre: item.genre,
          description: item.description,
          featured: item.featured,
          playCount: 0,
          createdAt: now - i * 1000,
          updatedAt: now - i * 1000,
        },
        null
      );
    }

    const games = await store.listGames();
    res.status(201).json({ games: games.map(serializeGame), added: STARTER_GAMES.length });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Could not seed games.' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

export default app;
