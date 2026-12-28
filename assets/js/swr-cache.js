/**
 * Layer 3 Frontend SWR Cache, Safe localStorage Quota Manager, & In-Flight Request Deduplicator.
 * Prefix kunci: subdit5_swr_v2_${userKey}_${moduleKey}
 *
 * PENGECUALIAN KEAMANAN: Status akses Tarif BUBU 24 jam, Log Aktivitas, dan Notifikasi
 * tidak pernah disimpan sebagai kebenaran offline di SWR cache.
 */

export const SWR_CACHE_PREFIX = 'subdit5_swr_v2_';
export const SWR_PREFETCH_TTL_MS = 3 * 60 * 1000; // 3 menit
export const NOTIF_POLL_INTERVAL_MS = 90 * 1000; // 90 detik
export const NOTIF_VISIBILITY_MIN_GAP_MS = 60 * 1000; // 60 detik

const FORBIDDEN_MODULES = new Set([
  'tarif_bubu',
  'bubu_access',
  'log_aktivitas',
  'activity_logs',
  'notifications',
  'auth',
  'session',
]);

const inFlightRequests = new Map();

function getDefaultStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizePart(raw, fallback = 'default') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

export function buildUserKey(userOrKey) {
  if (typeof userOrKey === 'string') {
    return sanitizePart(userOrKey, 'anon');
  }
  if (userOrKey && typeof userOrKey === 'object') {
    const nip = sanitizePart(userOrKey.nip || '', '');
    const role = sanitizePart(String(userOrKey.role || 'USER').toUpperCase(), 'USER');
    if (nip) return `${nip}_${role}`;
    return `anon_${role}`;
  }
  return 'anon';
}

export function buildStorageKey(userOrKey, moduleKey) {
  const uKey = buildUserKey(userOrKey);
  const mKey = sanitizePart(moduleKey, 'module');
  return `${SWR_CACHE_PREFIX}${uKey}_${mKey}`;
}

export function isForbiddenModule(moduleKey) {
  const normalized = String(moduleKey || '').trim().toLowerCase();
  if (!normalized) return true;
  if (FORBIDDEN_MODULES.has(normalized)) return true;
  for (const forbidden of FORBIDDEN_MODULES) {
    if (normalized.startsWith(`${forbidden}:`) || normalized.startsWith(`${forbidden}_`)) {
      return true;
    }
  }
  return false;
}

export function get(userOrKey, moduleKey, storageArg) {
  if (isForbiddenModule(moduleKey)) return null;
  const storage = storageArg || getDefaultStorage();
  if (!storage || typeof storage.getItem !== 'function') return null;

  const fullKey = buildStorageKey(userOrKey, moduleKey);
  try {
    const raw = storage.getItem(fullKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) {
      return null;
    }
    return {
      data: parsed.data,
      savedAt: String(parsed.savedAt || ''),
      updatedAtMs: Number(parsed.updatedAtMs || 0),
      cacheInfo: parsed.cacheInfo || null,
    };
  } catch {
    return null;
  }
}

export function isFresh(entry, maxAgeMs = SWR_PREFETCH_TTL_MS, nowMs = Date.now()) {
  if (!entry || typeof entry !== 'object') return false;
  const ts = Number(entry.updatedAtMs || 0);
  if (!ts || !Number.isFinite(ts)) return false;
  return (nowMs - ts) < Math.max(0, Number(maxAgeMs) || 0);
}

function listSwrEntriesSortedOldestFirst(storage) {
  const entries = [];
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') {
    return entries;
  }
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (!k || !k.startsWith(SWR_CACHE_PREFIX)) continue;
    let updatedAtMs = 0;
    try {
      const raw = storage.getItem(k);
      if (raw) {
        const parsed = JSON.parse(raw);
        updatedAtMs = Number(parsed && parsed.updatedAtMs ? parsed.updatedAtMs : 0);
      }
    } catch {
      updatedAtMs = 0;
    }
    entries.push({ key: k, updatedAtMs });
  }
  entries.sort((a, b) => a.updatedAtMs - b.updatedAtMs);
  return entries;
}

export function set(userOrKey, moduleKey, data, meta = {}, storageArg) {
  if (isForbiddenModule(moduleKey)) return false;
  const storage = storageArg || getDefaultStorage();
  if (!storage || typeof storage.setItem !== 'function') return false;

  const fullKey = buildStorageKey(userOrKey, moduleKey);
  const nowMs = Number(meta.nowMs || Date.now());
  const payload = JSON.stringify({
    savedAt: String(meta.savedAt || new Date(nowMs).toISOString()),
    updatedAtMs: nowMs,
    cacheInfo: meta.cacheInfo || null,
    data,
  });

  try {
    storage.setItem(fullKey, payload);
    return true;
  } catch {
    // QuotaExceededError atau penyimpanan penuh: hapus entri SWR terlama lalu coba ulang aman
    const existing = listSwrEntriesSortedOldestFirst(storage).filter((item) => item.key !== fullKey);
    for (let i = 0; i < existing.length; i++) {
      try {
        storage.removeItem(existing[i].key);
      } catch {
        // Lanjutkan penghapusan
      }
      try {
        storage.setItem(fullKey, payload);
        return true;
      } catch {
        // Masih penuh, lanjut hapus entri lama berikutnya
      }
    }
    return false;
  }
}

export function remove(userOrKey, moduleKey, storageArg) {
  const storage = storageArg || getDefaultStorage();
  if (!storage || typeof storage.removeItem !== 'function') return;
  try {
    storage.removeItem(buildStorageKey(userOrKey, moduleKey));
  } catch {
    // Abaikan error storage
  }
}

export function clearAll(storageArg) {
  const storage = storageArg || getDefaultStorage();
  if (!storage || typeof storage.length !== 'number' || typeof storage.key !== 'function') return 0;
  const keysToRemove = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith(SWR_CACHE_PREFIX)) {
      keysToRemove.push(k);
    }
  }
  let removed = 0;
  for (let i = 0; i < keysToRemove.length; i++) {
    try {
      storage.removeItem(keysToRemove[i]);
      removed++;
    } catch {
      // Abaikan
    }
  }
  return removed;
}

export function dedupFetch(requestKey, fetcherFn) {
  const key = String(requestKey || '').trim();
  if (!key || typeof fetcherFn !== 'function') {
    return Promise.resolve(null);
  }
  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }
  const promise = Promise.resolve()
    .then(() => fetcherFn())
    .finally(() => {
      if (inFlightRequests.get(key) === promise) {
        inFlightRequests.delete(key);
      }
    });
  inFlightRequests.set(key, promise);
  return promise;
}

export function isInFlight(requestKey) {
  return inFlightRequests.has(String(requestKey || '').trim());
}

export function clearInFlight() {
  inFlightRequests.clear();
}

export const SwrCache = {
  PREFIX: SWR_CACHE_PREFIX,
  PREFETCH_TTL_MS: SWR_PREFETCH_TTL_MS,
  NOTIF_POLL_INTERVAL_MS,
  NOTIF_VISIBILITY_MIN_GAP_MS,
  buildUserKey,
  buildStorageKey,
  isForbiddenModule,
  get,
  isFresh,
  set,
  remove,
  clearAll,
  dedupFetch,
  isInFlight,
  clearInFlight,
};

if (typeof window !== 'undefined') {
  window.SwrCache = SwrCache;
}
