export const GAME_GENRES = [
  'Action',
  'Arcade',
  'Puzzle',
  'Racing',
  'Strategy',
  'RPG',
  'Other',
] as const;

export type GameGenre = (typeof GAME_GENRES)[number];

export const GAME_STATUSES = ['published', 'draft', 'archived'] as const;
export type GameStatus = (typeof GAME_STATUSES)[number];

export type PosterMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export const GAME_CONSTRAINTS = {
  title: { minLength: 1, maxLength: 80 },
  playUrl: {
    minLength: 4,
    maxLength: 500,
    pattern: /^(https?:\/\/|builtin:\/\/)[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+$/,
  },
  posterUrl: {
    minLength: 0,
    maxLength: 500,
    pattern:
      /^(|https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+|\/src\/assets\/images\/[A-Za-z0-9_\-./]+|\/api\/posters\/[a-zA-Z0-9_\-]+(\?v=\d+)?)$/,
  },
  description: { minLength: 0, maxLength: 280 },
  tags: { minLength: 0, maxLength: 120 },
  posterData: {
    minLength: 22,
    maxLength: 260000,
    pattern: /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/,
  },
} as const;

export interface StorefrontSettings {
  heroTitle: string;
  heroSubtitle: string;
  footerNote: string;
}

export const DEFAULT_STOREFRONT_SETTINGS: StorefrontSettings = {
  heroTitle: 'Play every title on DEI Gamezone.',
  heroSubtitle:
    'Browse our curated game posters, check game details, and launch straight into play with zero sign-up required.',
  footerNote: 'DEI Gamezone',
};

export interface GameRecord {
  id: string;
  title: string;
  playUrl: string;
  posterUrl: string;
  hasUploadedPoster: boolean;
  genre: GameGenre;
  description: string;
  tags: string;
  status: GameStatus;
  sortOrder: number;
  featured: boolean;
  playCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface GameFormInput {
  title: string;
  playUrl: string;
  posterUrl: string;
  hasUploadedPoster: boolean;
  uploadedPosterData?: string | null;
  uploadedPosterMimeType?: PosterMimeType | null;
  genre: GameGenre;
  description: string;
  tags: string;
  status: GameStatus;
  sortOrder: number;
  featured: boolean;
}

export interface PosterPreset {
  id: string;
  label: string;
  genre: GameGenre;
  path: string;
  aspect: '16:9' | '3:4';
}

export const HERO_FALLBACK_POSTER = '/src/assets/images/poster_solaris_hero_1796958390824.jpg';

export const POSTER_PRESETS: PosterPreset[] = [
  {
    id: 'chronos-blade',
    label: 'Sunken Citadel',
    genre: 'RPG',
    path: '/src/assets/images/poster_chronos_blade_1796958368304.jpg',
    aspect: '3:4',
  },
  {
    id: 'apex-circuit',
    label: 'Alpine Hairpin',
    genre: 'Racing',
    path: '/src/assets/images/poster_apex_circuit_1796958369692.jpg',
    aspect: '3:4',
  },
  {
    id: 'monolith-puzzle',
    label: 'Limestone Steps',
    genre: 'Puzzle',
    path: '/src/assets/images/poster_monolith_puzzle_1796958369933.jpg',
    aspect: '3:4',
  },
  {
    id: 'iron-bastion',
    label: 'Winter Fortress',
    genre: 'Strategy',
    path: '/src/assets/images/poster_iron_bastion_1796958370983.jpg',
    aspect: '3:4',
  },
  {
    id: 'starfall-arcade',
    label: 'Starfall Vector',
    genre: 'Arcade',
    path: '/src/assets/images/poster_starfall_arcade_1796958370539.jpg',
    aspect: '3:4',
  },
  {
    id: 'solaris-hero',
    label: 'Ringed Horizon',
    genre: 'Action',
    path: HERO_FALLBACK_POSTER,
    aspect: '16:9',
  },
];
