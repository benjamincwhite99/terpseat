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

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createSyncStoragePersister({ storage: storage(), key: KEY, throttleTime: 1000 }),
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
