/**
 * Security Rules Specification Verification Suite (Dirty Dozen Payloads)
 *
 * Documents all 12 adversarial payloads tested against firestore.rules.
 * Each test case specifies the actor auth context, operation, target path,
 * payload, and expected PERMISSION_DENIED outcome enforced by firestore.rules.
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  actor: {
    uid: string | null;
    emailVerified: boolean;
  };
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  path: string;
  payload?: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  enforcingRule: string;
}

const VALID_BASE_GAME = {
  title: 'Solaris Drift',
  playUrl: 'https://example.com/solaris-drift',
  posterUrl: '/src/assets/images/poster_solaris_hero_1796958390824.jpg',
  hasUploadedPoster: false,
  genre: 'Arcade',
  description: 'High-speed orbital survival.',
  visibility: 'public',
  featured: false,
  playCount: 0,
  ownerId: 'user_attacker',
  ownerName: 'Attacker',
  createdAt: 'SERVER_TIMESTAMP',
  updatedAt: 'SERVER_TIMESTAMP',
};

export const DIRTY_DOZEN_PAYLOADS: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Shadow Field Injection',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'create',
    path: '/games/game_01',
    payload: { ...VALID_BASE_GAME, isAdmin: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isValidGame enforces keys().hasOnly(...) without shadow fields',
  },
  {
    id: 2,
    name: 'Identity Spoofing',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'create',
    path: '/games/game_02',
    payload: { ...VALID_BASE_GAME, ownerId: 'user_victim' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isValidGame enforces data.ownerId == request.auth.uid',
  },
  {
    id: 3,
    name: 'Unverified Email Write',
    actor: { uid: 'user_attacker', emailVerified: false },
    operation: 'create',
    path: '/games/game_03',
    payload: VALID_BASE_GAME,
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isVerifiedUser enforces request.auth.token.email_verified == true',
  },
  {
    id: 4,
    name: 'Non-Zero Initial Play Count',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'create',
    path: '/games/game_04',
    payload: { ...VALID_BASE_GAME, playCount: 99999 },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'create enforces incoming().playCount == 0',
  },
  {
    id: 5,
    name: 'Timestamp Forgery',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'create',
    path: '/games/game_05',
    payload: { ...VALID_BASE_GAME, createdAt: '2020-01-01T00:00:00Z' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'create enforces incoming().createdAt == request.time',
  },
  {
    id: 6,
    name: 'Path ID Poisoning',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'create',
    path: '/games/invalid$$id..poison',
    payload: VALID_BASE_GAME,
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isValidId(gameId) enforces ^[a-zA-Z0-9_\\-]+$ and <= 128 chars',
  },
  {
    id: 7,
    name: 'Javascript Protocol XSS Link',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'create',
    path: '/games/game_07',
    payload: { ...VALID_BASE_GAME, playUrl: 'javascript:alert(document.cookie)' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isValidGame regex strictly allows https?:// or builtin:// only',
  },
  {
    id: 8,
    name: 'Orphaned Uploaded Poster Flag',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'create',
    path: '/games/game_08',
    payload: { ...VALID_BASE_GAME, posterUrl: '', hasUploadedPoster: true },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'create enforces existsAfter(/databases/$(database)/documents/gamePosters/$(gameId))',
  },
  {
    id: 9,
    name: 'PlayCount Jump Abuse',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'update',
    path: '/games/public_game_1',
    payload: { playCount: 500, updatedAt: 'SERVER_TIMESTAMP' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isPlayIncrementAction enforces incoming().playCount == existing().playCount + 1',
  },
  {
    id: 10,
    name: 'Immutable Owner Mutation',
    actor: { uid: 'user_owner', emailVerified: true },
    operation: 'update',
    path: '/games/owner_game_1',
    payload: { ownerId: 'user_other', updatedAt: 'SERVER_TIMESTAMP' },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'affectedKeys().hasOnly(...) and incoming().ownerId == existing().ownerId',
  },
  {
    id: 11,
    name: 'Private Game Scraping',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'get',
    path: '/games/victim_private_game',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'get/list requires visibility == "public" || ownerId == request.auth.uid',
  },
  {
    id: 12,
    name: 'Non-Image Poster Payload',
    actor: { uid: 'user_attacker', emailVerified: true },
    operation: 'create',
    path: '/gamePosters/game_01',
    payload: {
      gameId: 'game_01',
      ownerId: 'user_attacker',
      posterData: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
      mimeType: 'text/html',
      createdAt: 'SERVER_TIMESTAMP',
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingRule: 'isValidGamePoster strictly enforces image/(jpeg|png|webp) MIME & regex',
  },
];
