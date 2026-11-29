import type { CachedValue } from './api';

const LOCAL_STORAGE_CACHE_SIZE_LIMIT = 2_500_000;

export const CACHE_NAME = 'busmap-static-api-cache-v1';

const getLocalStorageItem = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const setLocalStorageItem = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors
  }
};

const removeLocalStorageItem = (key: string): void => {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
};

const removeLocalStorageItemsByPrefix = (prefix: string): void => {
  try {
    const keysToRemove: string[] = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key?.startsWith(prefix)) {
        keysToRemove.push(key);
      }
    }

    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
};

const parseJson = (value: string): unknown | null => {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const stringifyJson = (value: unknown): string | null => {
  try {
    return JSON.stringify(value) ?? null;
  } catch {
    return null;
  }
};

const writeLocalStorageSerialized = (key: string, serialized: string): void => {
  if (serialized.length > LOCAL_STORAGE_CACHE_SIZE_LIMIT) {
    removeLocalStorageItem(key);
    return;
  }

  setLocalStorageItem(key, serialized);
};

const getCacheStorageRequest = (key: string): Request | null => {
  if (typeof window === 'undefined') return null;

  return new Request(`${window.location.origin}/__busmap-api-cache/${encodeURIComponent(key)}`);
};

const readCacheStorageItem = async (key: string): Promise<unknown | null> => {
  if (typeof window === 'undefined' || !window.caches) return null;

  const request = getCacheStorageRequest(key);
  if (!request) return null;

  try {
    const cache = await window.caches.open(CACHE_NAME);
    const response = await cache.match(request);
    if (!response) return null;

    return await response.json();
  } catch {
    return null;
  }
};

const writeCacheStorageItem = async (key: string, serialized: string): Promise<void> => {
  if (typeof window === 'undefined' || !window.caches) return;

  const request = getCacheStorageRequest(key);
  if (!request) return;

  try {
    const cache = await window.caches.open(CACHE_NAME);
    await cache.put(request, new Response(serialized, {
      headers: { 'Content-Type': 'application/json' },
    }));
  } catch {
    // Ignore storage errors
  }
};

const removeCacheStorageItem = async (key: string): Promise<void> => {
  if (typeof window === 'undefined' || !window.caches) return;

  const request = getCacheStorageRequest(key);
  if (!request) return;

  try {
    const cache = await window.caches.open(CACHE_NAME);
    await cache.delete(request);
  } catch {
    // Ignore storage errors
  }
};

const deleteCacheStorage = async (cacheName: string): Promise<void> => {
  if (typeof window === 'undefined' || !window.caches) return;

  try {
    await window.caches.delete(cacheName);
  } catch {
    // Ignore storage errors
  }
};

const normalizeTimedCachePayload = <T>(
  payload: unknown,
  field: string,
  normalizeValue: (value: unknown) => T | null,
  ttlMs: number,
): CachedValue<T> | null => {
  if (!isRecord(payload) || typeof payload.timestamp !== 'number') return null;

  if (Date.now() - payload.timestamp > ttlMs) return null;

  const value = normalizeValue(payload[field]);
  if (!value) return null;

  return { value, timestamp: payload.timestamp };
};

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

export const createCache = (keyPrefix = '') => {
  const TTL = 24 * 60 * 60 * 1000;
  const prefixKey = (key: string): string => (keyPrefix ? `${keyPrefix}${key}` : key);

  const readTimedCacheValue = <T>(
    key: string,
    field: string,
    normalizeValue: (value: unknown) => T | null
  ): CachedValue<T> | null => {
    const prefixedKey = prefixKey(key);
    const cached = getLocalStorageItem(prefixedKey);
    if (!cached) return null;

    const parsed = parseJson(cached);
    const cacheValue = normalizeTimedCachePayload(parsed, field, normalizeValue, TTL);
    if (!cacheValue) {
      removeLocalStorageItem(prefixedKey);
      return null;
    }

    return cacheValue;
  };

  const readPersistentTimedCacheValue = async <T>(
    key: string,
    field: string,
    normalizeValue: (value: unknown) => T | null
  ): Promise<CachedValue<T> | null> => {
    const prefixedKey = prefixKey(key);
    const cachedPayload = await readCacheStorageItem(prefixedKey);
    const cachedValue = normalizeTimedCachePayload(cachedPayload, field, normalizeValue, TTL);
    if (cachedValue) return cachedValue;

    if (cachedPayload !== null) {
      await removeCacheStorageItem(prefixedKey);
    }

    const localValue = readTimedCacheValue(key, field, normalizeValue);
    if (!localValue) return null;

    const serialized = stringifyJson({ [field]: localValue.value, timestamp: localValue.timestamp });
    if (serialized) {
      await writeCacheStorageItem(prefixedKey, serialized);
    }

    return localValue;
  };

  const writePersistentTimedCacheValue = async (key: string, field: string, value: unknown): Promise<void> => {
    const prefixedKey = prefixKey(key);
    const serialized = stringifyJson({ [field]: value, timestamp: Date.now() });
    if (!serialized) return;

    writeLocalStorageSerialized(prefixedKey, serialized);
    await writeCacheStorageItem(prefixedKey, serialized);
  };

  return {
    readTimedCacheValue,
    readPersistentTimedCacheValue,
    writePersistentTimedCacheValue,
    writeCacheStorageItem: (key: string, serialized: string) => writeCacheStorageItem(prefixKey(key), serialized),
    removeLocalStorageItem: (key: string) => removeLocalStorageItem(prefixKey(key)),
    removeLocalStorageItemsByPrefix: (prefix: string) => removeLocalStorageItemsByPrefix(prefixKey(prefix)),
    deleteCacheStorage,
  };
};
