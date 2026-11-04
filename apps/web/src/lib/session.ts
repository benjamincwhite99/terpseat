import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { clearPersistedCache } from './cache';
import { AUTH_STORAGE_KEY, supabase } from './supabase';

/**
 * The session Supabase saved last time, read synchronously so the first render
 * already knows who's signed in (and can show their cached data) instead of
 * waiting for getSession(), which may refresh an expired token over the network.
 */
function storedSession(): Session | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    const s = raw ? (JSON.parse(raw) as Session) : null;
    return s?.user?.id ? s : null;
  } catch {
    return null;
  }
}

export function useSession(): { session: Session | null; loading: boolean } {
  const [session, setSession] = useState<Session | null>(storedSession);
  // Only block rendering when there's no saved session (e.g. returning from Google sign-in).
  const [loading, setLoading] = useState(() => session === null && window.location.search.includes('code='));

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  return { session, loading };
}

export function signInWithGoogle(returnTo = window.location.pathname) {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}${returnTo}` },
  });
}

export const signOut = async () => {
  await supabase.auth.signOut();
  // Don't leave this user's cached swipes/profile on a shared device.
  clearPersistedCache();
};
