import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { BiomeId } from '../game/types';

export type GameVersion = 'v1' | 'v2';

// Validation constants synchronized verbatim with firebase-blueprint.json and firestore.rules
export const LEADERBOARD_COLLECTION_V2 = 'leaderboard';
export const LEADERBOARD_COLLECTION_V1 = 'leaderboard_v1';
export const LEADERBOARD_LIMIT = 25;
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const MAX_DISPLAY_NAME_LENGTH = 60;
const MAX_PHOTO_URL_LENGTH = 500;
const MAX_BEST_SCORE = 10000000;
const MAX_VEGGIES_COLLECTED = 100000;
const VALID_BIOMES: readonly BiomeId[] = ['school', 'forest', 'home'];

export function getLeaderboardCollection(version: GameVersion): string {
  return version === 'v1' ? LEADERBOARD_COLLECTION_V1 : LEADERBOARD_COLLECTION_V2;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  photoURL: string;
  bestScore: number;
  veggiesCollected: number;
  biome: BiomeId;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface SyncScoreParams {
  user: User;
  version: GameVersion;
  score: number;
  veggiesCollected: number;
  biome: BiomeId;
}

export interface SyncScoreResult {
  saved: boolean;
  isNewCloudRecord: boolean;
  bestScore: number;
}

export function sanitizeDisplayName(raw?: string | null): string {
  const cleaned = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Jogador';
  return cleaned.slice(0, MAX_DISPLAY_NAME_LENGTH);
}

export function sanitizePhotoURL(raw?: string | null): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned || cleaned.length > MAX_PHOTO_URL_LENGTH) return '';
  if (!cleaned.startsWith('https://')) return '';
  return cleaned;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function sanitizeBiome(biome: unknown): BiomeId {
  if (typeof biome === 'string' && VALID_BIOMES.includes(biome as BiomeId)) {
    return biome as BiomeId;
  }
  return 'school';
}

function toDate(value: unknown): Date | null {
  if (value instanceof Timestamp) return value.toDate();
  return null;
}

function parseEntry(id: string, data: Record<string, unknown>): LeaderboardEntry {
  return {
    userId: typeof data.userId === 'string' ? data.userId : id,
    displayName: sanitizeDisplayName(typeof data.displayName === 'string' ? data.displayName : null),
    photoURL: sanitizePhotoURL(typeof data.photoURL === 'string' ? data.photoURL : null),
    bestScore: clampInt(typeof data.bestScore === 'number' ? data.bestScore : 0, 0, MAX_BEST_SCORE),
    veggiesCollected: clampInt(
      typeof data.veggiesCollected === 'number' ? data.veggiesCollected : 0,
      0,
      MAX_VEGGIES_COLLECTED,
    ),
    biome: sanitizeBiome(data.biome),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function fetchLeaderboardTop(
  version: GameVersion,
  maxEntries: number = LEADERBOARD_LIMIT,
): Promise<LeaderboardEntry[]> {
  if (!auth.currentUser) return [];

  const collectionName = getLeaderboardCollection(version);
  const safeLimit = clampInt(maxEntries, 1, 50);
  try {
    const q = query(
      collection(db, collectionName),
      where('bestScore', '>=', 0),
      orderBy('bestScore', 'desc'),
      limit(safeLimit),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) =>
      parseEntry(docSnap.id, docSnap.data() as Record<string, unknown>),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function fetchMyLeaderboardEntry(
  uid: string,
  version: GameVersion,
): Promise<LeaderboardEntry | null> {
  if (!auth.currentUser || !VALID_ID_REGEX.test(uid)) return null;

  const collectionName = getLeaderboardCollection(version);
  const path = `${collectionName}/${uid}`;
  try {
    const snap = await getDoc(doc(db, collectionName, uid));
    if (!snap.exists()) return null;
    return parseEntry(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function syncLeaderboardScore({
  user,
  version,
  score,
  veggiesCollected,
  biome,
}: SyncScoreParams): Promise<SyncScoreResult> {
  const uid = user.uid;
  const clampedScore = clampInt(score, 0, MAX_BEST_SCORE);
  const clampedVeggies = clampInt(veggiesCollected, 0, MAX_VEGGIES_COLLECTED);
  const safeBiome = sanitizeBiome(biome);
  const displayName = sanitizeDisplayName(user.displayName);
  const photoURL = sanitizePhotoURL(user.photoURL);

  if (!user.emailVerified || !VALID_ID_REGEX.test(uid)) {
    return { saved: false, isNewCloudRecord: false, bestScore: clampedScore };
  }

  const collectionName = getLeaderboardCollection(version);
  const path = `${collectionName}/${uid}`;
  const docRef = doc(db, collectionName, uid);

  let existing: LeaderboardEntry | null = null;
  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      existing = parseEntry(snap.id, snap.data() as Record<string, unknown>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existing) {
    if (clampedScore <= 0) {
      return { saved: false, isNewCloudRecord: false, bestScore: 0 };
    }
    try {
      await setDoc(docRef, {
        userId: uid,
        displayName,
        photoURL,
        bestScore: clampedScore,
        veggiesCollected: clampedVeggies,
        biome: safeBiome,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { saved: true, isNewCloudRecord: true, bestScore: clampedScore };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  }

  if (clampedScore > existing.bestScore) {
    try {
      await updateDoc(docRef, {
        bestScore: clampedScore,
        veggiesCollected: clampedVeggies,
        biome: safeBiome,
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
      return { saved: true, isNewCloudRecord: true, bestScore: clampedScore };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  if (displayName !== existing.displayName || photoURL !== existing.photoURL) {
    try {
      await updateDoc(docRef, {
        displayName,
        photoURL,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  return { saved: false, isNewCloudRecord: false, bestScore: existing.bestScore };
}
