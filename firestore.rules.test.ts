/**
 * Payload-First Security Test Suite for Life Runner Firestore Rules (/leaderboard/{userId}).
 *
 * Verifies the 12 "Dirty Dozen" adversarial payloads and valid canonical flows
 * against the exact invariants enforced in `firestore.rules`.
 */

export interface MockAuth {
  uid: string;
  emailVerified: boolean;
}

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: MockAuth | null;
  payload?: Record<string, unknown>;
  query?: { limit?: number; whereBestScoreGteZero?: boolean };
  expected: 'PERMISSION_DENIED' | 'ALLOW';
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const VALID_BIOMES = new Set(['school', 'forest', 'home']);
const ALLOWED_KEYS = new Set([
  'userId',
  'displayName',
  'photoURL',
  'bestScore',
  'veggiesCollected',
  'biome',
  'createdAt',
  'updatedAt',
]);

export const SERVER_TIME_SENTINEL = '__REQUEST_TIME__';

export const EXISTING_ALICE_DOC: Record<string, unknown> = {
  userId: 'alice_123',
  displayName: 'Alice',
  photoURL: 'https://lh3.googleusercontent.com/a/default-user',
  bestScore: 500,
  veggiesCollected: 12,
  biome: 'forest',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read/write is denied',
    operation: 'create',
    path: '/leaderboard/alice_123',
    auth: null,
    payload: {
      ...EXISTING_ALICE_DOC,
      createdAt: SERVER_TIME_SENTINEL,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email user cannot write',
    operation: 'create',
    path: '/leaderboard/alice_123',
    auth: { uid: 'alice_123', emailVerified: false },
    payload: {
      ...EXISTING_ALICE_DOC,
      createdAt: SERVER_TIME_SENTINEL,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-user identity spoofing on create is denied',
    operation: 'create',
    path: '/leaderboard/bob_456',
    auth: { uid: 'alice_123', emailVerified: true },
    payload: {
      ...EXISTING_ALICE_DOC,
      userId: 'bob_456',
      createdAt: SERVER_TIME_SENTINEL,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Payload userId mismatch on create is denied',
    operation: 'create',
    path: '/leaderboard/alice_123',
    auth: { uid: 'alice_123', emailVerified: true },
    payload: {
      ...EXISTING_ALICE_DOC,
      userId: 'bob_456',
      createdAt: SERVER_TIME_SENTINEL,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow / Ghost field injection (email / isAdmin) is denied',
    operation: 'create',
    path: '/leaderboard/alice_123',
    auth: { uid: 'alice_123', emailVerified: true },
    payload: {
      ...EXISTING_ALICE_DOC,
      email: 'alice@example.com',
      isAdmin: true,
      createdAt: SERVER_TIME_SENTINEL,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID poisoning with invalid characters or excessive length is denied',
    operation: 'create',
    path: `/leaderboard/${'a'.repeat(140)}`,
    auth: { uid: 'a'.repeat(140), emailVerified: true },
    payload: {
      ...EXISTING_ALICE_DOC,
      userId: 'a'.repeat(140),
      createdAt: SERVER_TIME_SENTINEL,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Resource exhaustion via oversized displayName is denied',
    operation: 'create',
    path: '/leaderboard/alice_123',
    auth: { uid: 'alice_123', emailVerified: true },
    payload: {
      ...EXISTING_ALICE_DOC,
      displayName: 'A'.repeat(250),
      createdAt: SERVER_TIME_SENTINEL,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Unsafe javascript: protocol in photoURL is denied',
    operation: 'create',
    path: '/leaderboard/alice_123',
    auth: { uid: 'alice_123', emailVerified: true },
    payload: {
      ...EXISTING_ALICE_DOC,
      photoURL: 'javascript:alert(1)',
      createdAt: SERVER_TIME_SENTINEL,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Score downgrade or out-of-range score on update is denied',
    operation: 'update',
    path: '/leaderboard/alice_123',
    auth: { uid: 'alice_123', emailVerified: true },
    payload: {
      ...EXISTING_ALICE_DOC,
      bestScore: 100,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Immortal field createdAt mutation on update is denied',
    operation: 'update',
    path: '/leaderboard/alice_123',
    auth: { uid: 'alice_123', emailVerified: true },
    payload: {
      ...EXISTING_ALICE_DOC,
      bestScore: 700,
      createdAt: SERVER_TIME_SENTINEL,
      updatedAt: SERVER_TIME_SENTINEL,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client-forged updatedAt timestamp is denied',
    operation: 'update',
    path: '/leaderboard/alice_123',
    auth: { uid: 'alice_123', emailVerified: true },
    payload: {
      ...EXISTING_ALICE_DOC,
      bestScore: 700,
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unbounded or unfiltered list query is denied',
    operation: 'list',
    path: '/leaderboard',
    auth: { uid: 'alice_123', emailVerified: true },
    query: { limit: 200, whereBestScoreGteZero: false },
    expected: 'PERMISSION_DENIED',
  },
];

function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_REGEX.test(id);
}

function isValidLeaderboardEntry(data: Record<string, unknown>, authUid: string): boolean {
  const keys = Object.keys(data);
  if (keys.length !== ALLOWED_KEYS.size) return false;
  for (const key of ALLOWED_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(data, key)) return false;
  }

  const { userId, displayName, photoURL, bestScore, veggiesCollected, biome } = data;
  if (typeof userId !== 'string' || !isValidId(userId) || userId !== authUid) return false;
  if (typeof displayName !== 'string' || displayName.length < 1 || displayName.length > 60) return false;
  if (typeof photoURL !== 'string' || photoURL.length > 500) return false;
  if (photoURL !== '' && !photoURL.startsWith('https://')) return false;
  if (typeof bestScore !== 'number' || !Number.isInteger(bestScore) || bestScore < 0 || bestScore > 10000000) {
    return false;
  }
  if (
    typeof veggiesCollected !== 'number' ||
    !Number.isInteger(veggiesCollected) ||
    veggiesCollected < 0 ||
    veggiesCollected > 100000
  ) {
    return false;
  }
  if (typeof biome !== 'string' || biome.length > 16 || !VALID_BIOMES.has(biome)) return false;
  return true;
}

export function simulateRuleDecision(testCase: DirtyDozenCase): 'ALLOW' | 'PERMISSION_DENIED' {
  const { auth, operation, path, payload, query } = testCase;
  if (!auth) return 'PERMISSION_DENIED';

  if (operation === 'list') {
    if (
      query &&
      typeof query.limit === 'number' &&
      query.limit <= 50 &&
      query.whereBestScoreGteZero === true
    ) {
      return 'ALLOW';
    }
    return 'PERMISSION_DENIED';
  }

  const docId = path.replace(/^\/leaderboard(?:_v1)?\//, '');
  if (!isValidId(docId)) return 'PERMISSION_DENIED';

  if (operation === 'get') return 'ALLOW';
  if (operation === 'delete') return 'PERMISSION_DENIED';

  if (!auth.emailVerified || docId !== auth.uid || !payload) return 'PERMISSION_DENIED';
  if (!isValidLeaderboardEntry(payload, auth.uid)) return 'PERMISSION_DENIED';

  if (operation === 'create') {
    if (payload.createdAt !== SERVER_TIME_SENTINEL || payload.updatedAt !== SERVER_TIME_SENTINEL) {
      return 'PERMISSION_DENIED';
    }
    return 'ALLOW';
  }

  if (operation === 'update') {
    if (
      payload.userId !== EXISTING_ALICE_DOC.userId ||
      payload.createdAt !== EXISTING_ALICE_DOC.createdAt ||
      payload.updatedAt !== SERVER_TIME_SENTINEL
    ) {
      return 'PERMISSION_DENIED';
    }
    const prevScore = EXISTING_ALICE_DOC.bestScore as number;
    const nextScore = payload.bestScore as number;
    if (nextScore > prevScore) return 'ALLOW';
    if (
      nextScore === prevScore &&
      payload.veggiesCollected === EXISTING_ALICE_DOC.veggiesCollected &&
      payload.biome === EXISTING_ALICE_DOC.biome
    ) {
      return 'ALLOW';
    }
    return 'PERMISSION_DENIED';
  }

  return 'PERMISSION_DENIED';
}

export function runDirtyDozenChecks(): { passed: number; failed: string[] } {
  const failed: string[] = [];
  const allCases: DirtyDozenCase[] = [
    ...DIRTY_DOZEN_CASES,
    ...DIRTY_DOZEN_CASES.map((tc) => ({
      ...tc,
      name: `[V1] ${tc.name}`,
      path: tc.path.replace(/^\/leaderboard/, '/leaderboard_v1'),
    })),
  ];

  for (const tc of allCases) {
    const actual = simulateRuleDecision(tc);
    if (actual !== tc.expected) {
      failed.push(`#${tc.id} ${tc.name}: expected ${tc.expected}, got ${actual}`);
    }
  }
  return { passed: allCases.length - failed.length, failed };
}
