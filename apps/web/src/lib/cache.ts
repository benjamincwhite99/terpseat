import { QueryClient } from '@tanstack/react-query';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';

const KEY = 'terpseat-cache';

export const queryClient = new QueryClient({
  defaultOptions: {
    // gcTime must be >= maxAge or restored queries get garbage-collected right away.
    queries: { retry: 1, refetchOnWindowFocus: false, gcTime: 24 * 60 * 60_000 },
  },
});

/** Queries worth showing instantly on the next open (stale data, then a background refresh). */
const PERSISTED = new Set(['menu', 'curated', 'profile', 'swipes', 'liked-dishes']);

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

// JSON drops Maps (they become {}), and the swipes query is a Map — tag and revive them.
const MAP_TAG = '__terpseat_map__';
export const serialize = (v: unknown) =>
  JSON.stringify(v, (_k, x: unknown) => (x instanceof Map ? { [MAP_TAG]: [...x] } : x));
export const deserialize = <T = unknown>(s: string): T =>
  JSON.parse(s, (_k, x: unknown) =>
    x && typeof x === 'object' && MAP_TAG in x ? new Map((x as Record<string, [unknown, unknown][]>)[MAP_TAG]) : x,
  ) as T;

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createSyncStoragePersister({ storage: storage(), key: KEY, throttleTime: 1000, serialize, deserialize }),
  maxAge: 24 * 60 * 60_000,
  // A new deploy can change data shapes; start fresh rather than render old ones.
  buster: import.meta.env.VITE_BUILD_ID ?? '',
  dehydrateOptions: {
    shouldDehydrateQuery: (q) => q.state.status === 'success' && PERSISTED.has(String(q.queryKey[0])),
  },
};

export function clearPersistedCache() {
  queryClient.clear();
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
}
