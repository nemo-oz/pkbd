import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';

export interface StoredPokemon {
  id: string;
  pokemon: string;
  form: string;
  type1: string;
  type2: string;
  category: string;
  terastal: string;
  item: string;
}

export interface StoredTeamRecord {
  rank: number;
  rating_value: number | null;
  team: StoredPokemon[];
}

export interface StoredSeasonData {
  season: string;
  season_number: number;
  rule: string;
  teams: StoredTeamRecord[];
}

export interface SeasonCloudMeta {
  docId: string;
  season: string;
  seasonNumber: number;
  rule: string;
  teamCount: number;
  chunkCount: number;
  version: number;
  updatedAtMs: number | null;
}

interface CachedSeasonRecord {
  docId: string;
  version: number;
  data: StoredSeasonData;
}

const IDB_NAME = 'pokebuild_analyst_cloud_cache';
const IDB_VERSION = 1;
const IDB_STORE = 'seasons';
const MAX_TEAMS_PER_CHUNK = 200;
const MAX_BYTES_PER_CHUNK = 220_000;
const MAX_BATCH_OPS = 400;

const utf8Encoder = new TextEncoder();

// --- IndexedDB helpers (prevents localStorage 5MB quota errors and minimizes Firestore reads) ---

function openCacheDB(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: 'docId' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readAllCachedSeasons(): Promise<Record<string, CachedSeasonRecord>> {
  const database = await openCacheDB();
  if (!database) return {};
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const map: Record<string, CachedSeasonRecord> = {};
        const rows = (req.result || []) as CachedSeasonRecord[];
        rows.forEach((row) => {
          if (row && row.docId) {
            map[row.docId] = row;
          }
        });
        database.close();
        resolve(map);
      };
      req.onerror = () => {
        database.close();
        resolve({});
      };
    } catch {
      database.close();
      resolve({});
    }
  });
}

async function putCachedSeason(record: CachedSeasonRecord): Promise<void> {
  const database = await openCacheDB();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => {
        database.close();
        resolve();
      };
      tx.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}

async function removeCachedSeason(docId: string): Promise<void> {
  const database = await openCacheDB();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(docId);
      tx.oncomplete = () => {
        database.close();
        resolve();
      };
      tx.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}

export async function clearCachedSeasons(): Promise<void> {
  const database = await openCacheDB();
  if (!database) return;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => {
        database.close();
        resolve();
      };
      tx.onerror = () => {
        database.close();
        resolve();
      };
    } catch {
      database.close();
      resolve();
    }
  });
}

// --- Sanitization & ID helpers ---

export function toSeasonDocId(seasonName: string): string {
  const trimmed = (seasonName || '').trim();
  if (trimmed.length >= 1 && trimmed.length <= 64 && /^[a-zA-Z0-9_\-]+$/.test(trimmed)) {
    return trimmed;
  }
  const bytes = utf8Encoder.encode(trimmed || 'Unknown');
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `s_${hex}`.slice(0, 128);
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (value === null || value === undefined) return '';
  return String(value).slice(0, maxLen);
}

function sanitizePokemon(raw: unknown): StoredPokemon {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    id: sanitizeString(obj.id, 64),
    pokemon: sanitizeString(obj.pokemon ?? obj.name, 64),
    form: sanitizeString(obj.form, 64),
    type1: sanitizeString(obj.type1, 32),
    type2: sanitizeString(obj.type2, 32),
    category: sanitizeString(obj.category, 64),
    terastal: sanitizeString(obj.terastal, 32),
    item: sanitizeString(obj.item, 64),
  };
}

function sanitizeTeamRecord(raw: unknown): StoredTeamRecord {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawTeam = Array.isArray(obj.team)
    ? obj.team
    : Array.isArray(obj.pokemons)
      ? obj.pokemons
      : [];
  const rawRating = obj.rating_value;
  const ratingValue =
    typeof rawRating === 'number' && Number.isFinite(rawRating) ? rawRating : null;
  const rawRank = Number(obj.rank);
  const rank = Number.isFinite(rawRank) ? Math.floor(rawRank) : 0;

  return {
    rank,
    rating_value: ratingValue,
    team: rawTeam.slice(0, 12).map(sanitizePokemon),
  };
}

function sanitizeSeasonPayload(raw: Record<string, unknown>): {
  docId: string;
  seasonData: StoredSeasonData;
  seasonNumber: number;
  rule: string;
} {
  const seasonLabel = sanitizeString(raw.season, 64).trim() || 'Unknown';
  const docId = toSeasonDocId(seasonLabel);
  const parsedSeasonNum = Number(raw.season_number);
  const seasonNumber =
    Number.isFinite(parsedSeasonNum)
      ? Math.max(0, Math.min(100000, Math.floor(parsedSeasonNum)))
      : 0;
  const rule = sanitizeString(raw.rule, 128).trim();
  const rawTeams = Array.isArray(raw.teams) ? raw.teams : [];
  const teams = rawTeams.slice(0, 100000).map(sanitizeTeamRecord);

  return {
    docId,
    seasonNumber,
    rule,
    seasonData: {
      season: seasonLabel,
      season_number: seasonNumber,
      rule,
      teams,
    },
  };
}

function chunkTeams(teams: StoredTeamRecord[]): StoredTeamRecord[][] {
  if (teams.length === 0) return [];
  const chunks: StoredTeamRecord[][] = [];
  let current: StoredTeamRecord[] = [];
  let currentBytes = 0;

  for (const record of teams) {
    const recordBytes = utf8Encoder.encode(JSON.stringify(record)).length + 1;
    if (
      current.length > 0 &&
      (current.length >= MAX_TEAMS_PER_CHUNK ||
        currentBytes + recordBytes > MAX_BYTES_PER_CHUNK)
    ) {
      chunks.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push(record);
    currentBytes += recordBytes;
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

// --- Cloud Operations ---

export async function fetchAllSeasonsFromCloud(): Promise<{
  seasons: Record<string, StoredSeasonData>;
  metaBySeason: Record<string, SeasonCloudMeta>;
}> {
  const seasonsPath = 'seasons';
  let metaSnap;
  try {
    const q = query(
      collection(db, seasonsPath),
      where('isPublic', '==', true),
      limit(100)
    );
    metaSnap = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, seasonsPath);
  }

  const cachedMap = await readAllCachedSeasons();
  const activeDocIds = new Set<string>();
  const seasons: Record<string, StoredSeasonData> = {};
  const metaBySeason: Record<string, SeasonCloudMeta> = {};

  const metas: SeasonCloudMeta[] = metaSnap.docs.map((d) => {
    const data = d.data();
    const updatedAt = data.updatedAt;
    const updatedAtMs =
      updatedAt && typeof updatedAt.toMillis === 'function'
        ? updatedAt.toMillis()
        : null;
    return {
      docId: d.id,
      season: typeof data.season === 'string' ? data.season : d.id,
      seasonNumber: typeof data.seasonNumber === 'number' ? data.seasonNumber : 0,
      rule: typeof data.rule === 'string' ? data.rule : '',
      teamCount: typeof data.teamCount === 'number' ? data.teamCount : 0,
      chunkCount: typeof data.chunkCount === 'number' ? data.chunkCount : 0,
      version: typeof data.version === 'number' ? data.version : 1,
      updatedAtMs,
    };
  });

  await Promise.all(
    metas.map(async (meta) => {
      activeDocIds.add(meta.docId);
      metaBySeason[meta.season] = meta;

      const cached = cachedMap[meta.docId];
      if (
        cached &&
        cached.version === meta.version &&
        Array.isArray(cached.data?.teams) &&
        cached.data.teams.length === meta.teamCount
      ) {
        seasons[meta.season] = cached.data;
        return;
      }

      let teams: StoredTeamRecord[] = [];
      if (meta.chunkCount > 0) {
        const chunksPath = `seasons/${meta.docId}/chunks`;
        let chunkSnap;
        try {
          const cq = query(
            collection(db, chunksPath),
            where('seasonId', '==', meta.docId),
            where('isPublic', '==', true),
            limit(200)
          );
          chunkSnap = await getDocs(cq);
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, chunksPath);
        }

        const sortedChunks = chunkSnap.docs
          .map((cd) => cd.data())
          .sort((a, b) => (Number(a.chunkIndex) || 0) - (Number(b.chunkIndex) || 0));

        for (const chunkData of sortedChunks) {
          if (Array.isArray(chunkData.teams)) {
            teams = teams.concat(chunkData.teams as StoredTeamRecord[]);
          }
        }
      }

      const assembled: StoredSeasonData = {
        season: meta.season,
        season_number: meta.seasonNumber,
        rule: meta.rule,
        teams,
      };
      seasons[meta.season] = assembled;
      await putCachedSeason({
        docId: meta.docId,
        version: meta.version,
        data: assembled,
      });
    })
  );

  // Evict deleted seasons from IndexedDB cache
  await Promise.all(
    Object.keys(cachedMap)
      .filter((docId) => !activeDocIds.has(docId))
      .map((docId) => removeCachedSeason(docId))
  );

  return { seasons, metaBySeason };
}

export async function saveSeasonToCloud(
  rawJson: Record<string, unknown>,
  uid: string
): Promise<{
  seasonData: StoredSeasonData;
  meta: SeasonCloudMeta;
  wasUpdate: boolean;
}> {
  if (!uid) {
    throw new Error('Authentication required to save season data.');
  }

  const { docId, seasonData, seasonNumber, rule } = sanitizeSeasonPayload(rawJson);
  const chunks = chunkTeams(seasonData.teams);
  if (chunks.length > 1000) {
    throw new Error('データ件数が上限（1000チャンク）を超えています。');
  }

  const seasonDocPath = `seasons/${docId}`;
  const seasonRef = doc(db, 'seasons', docId);
  let existingSnap;
  try {
    existingSnap = await getDoc(seasonRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, seasonDocPath);
  }

  const wasUpdate = existingSnap.exists();
  const existingData = wasUpdate ? existingSnap.data() : null;
  const nextVersion = wasUpdate ? (Number(existingData?.version) || 1) + 1 : 1;
  const oldChunkCount = wasUpdate ? Number(existingData?.chunkCount) || 0 : 0;

  const parentPayload = wasUpdate
    ? {
        isPublic: true,
        season: seasonData.season,
        seasonNumber,
        rule,
        teamCount: seasonData.teams.length,
        chunkCount: chunks.length,
        version: nextVersion,
        createdByUid: existingData!.createdByUid,
        updatedByUid: uid,
        createdAt: existingData!.createdAt,
        updatedAt: serverTimestamp(),
      }
    : {
        isPublic: true,
        season: seasonData.season,
        seasonNumber,
        rule,
        teamCount: seasonData.teams.length,
        chunkCount: chunks.length,
        version: nextVersion,
        createdByUid: uid,
        updatedByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

  const totalOps = 1 + chunks.length + Math.max(0, oldChunkCount - chunks.length);

  try {
    if (totalOps <= MAX_BATCH_OPS) {
      const batch = writeBatch(db);
      batch.set(seasonRef, parentPayload);
      chunks.forEach((teamSlice, idx) => {
        const chunkRef = doc(db, 'seasons', docId, 'chunks', `chunk_${idx}`);
        batch.set(chunkRef, {
          isPublic: true,
          seasonId: docId,
          chunkIndex: idx,
          version: nextVersion,
          teams: teamSlice,
          updatedByUid: uid,
          updatedAt: serverTimestamp(),
        });
      });
      for (let idx = chunks.length; idx < oldChunkCount; idx++) {
        batch.delete(doc(db, 'seasons', docId, 'chunks', `chunk_${idx}`));
      }
      await batch.commit();
    } else {
      // Very large season fallback: commit parent first, then chunks in slices, then delete stale chunks
      const parentBatch = writeBatch(db);
      parentBatch.set(seasonRef, parentPayload);
      await parentBatch.commit();

      for (let start = 0; start < chunks.length; start += MAX_BATCH_OPS) {
        const sliceBatch = writeBatch(db);
        const end = Math.min(start + MAX_BATCH_OPS, chunks.length);
        for (let idx = start; idx < end; idx++) {
          const chunkRef = doc(db, 'seasons', docId, 'chunks', `chunk_${idx}`);
          sliceBatch.set(chunkRef, {
            isPublic: true,
            seasonId: docId,
            chunkIndex: idx,
            version: nextVersion,
            teams: chunks[idx],
            updatedByUid: uid,
            updatedAt: serverTimestamp(),
          });
        }
        await sliceBatch.commit();
      }

      if (oldChunkCount > chunks.length) {
        for (let start = chunks.length; start < oldChunkCount; start += MAX_BATCH_OPS) {
          const delBatch = writeBatch(db);
          const end = Math.min(start + MAX_BATCH_OPS, oldChunkCount);
          for (let idx = start; idx < end; idx++) {
            delBatch.delete(doc(db, 'seasons', docId, 'chunks', `chunk_${idx}`));
          }
          await delBatch.commit();
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, seasonDocPath);
  }

  await putCachedSeason({
    docId,
    version: nextVersion,
    data: seasonData,
  });

  return {
    seasonData,
    wasUpdate,
    meta: {
      docId,
      season: seasonData.season,
      seasonNumber,
      rule,
      teamCount: seasonData.teams.length,
      chunkCount: chunks.length,
      version: nextVersion,
      updatedAtMs: Date.now(),
    },
  };
}

export async function deleteSeasonFromCloud(
  seasonKey: string,
  knownDocId?: string
): Promise<void> {
  const docId = knownDocId || toSeasonDocId(seasonKey);
  const chunksPath = `seasons/${docId}/chunks`;
  const seasonPath = `seasons/${docId}`;

  let chunkSnap;
  try {
    const cq = query(
      collection(db, chunksPath),
      where('seasonId', '==', docId),
      where('isPublic', '==', true),
      limit(200)
    );
    chunkSnap = await getDocs(cq);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, chunksPath);
  }

  try {
    const chunkDocs = chunkSnap.docs;
    for (let start = 0; start < chunkDocs.length; start += MAX_BATCH_OPS) {
      const batch = writeBatch(db);
      const end = Math.min(start + MAX_BATCH_OPS, chunkDocs.length);
      for (let i = start; i < end; i++) {
        batch.delete(chunkDocs[i].ref);
      }
      if (end === chunkDocs.length) {
        batch.delete(doc(db, 'seasons', docId));
      }
      await batch.commit();
    }
    if (chunkDocs.length === 0) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'seasons', docId));
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, seasonPath);
  }

  await removeCachedSeason(docId);
}

export async function clearAllSeasonsFromCloud(
  metas: SeasonCloudMeta[]
): Promise<void> {
  for (const meta of metas) {
    await deleteSeasonFromCloud(meta.season, meta.docId);
  }
  await clearCachedSeasons();
}
