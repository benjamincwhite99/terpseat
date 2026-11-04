import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !anonKey) {
  throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY (see apps/web/.env.example)');
}

export const supabase = createClient(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

/**
 * Signed-out client for public reads (menus, curation flag, photo credits).
 * The main client makes every request wait for auth to initialize, which can
 * mean a token-refresh round trip when the app was closed for over an hour;
 * public data shouldn't wait on that.
 */
export const publicDb = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'terpseat-public' },
});

/** Supabase's localStorage key for the session ("sb-<project ref>-auth-token"). */
export const AUTH_STORAGE_KEY = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;

export const SCHOOL = 'umd';
export const TIMEZONE = 'America/New_York';
