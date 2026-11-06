import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { supabase } from './supabase';

export function useSession(): { session: Session | null; loading: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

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

/** Thrown when the user backs out of a sign-in sheet; callers should stay quiet. */
export class SignInCancelled extends Error {}

/** Native Sign in with Apple (guideline 4.8), verified by Supabase from Apple's identity token. */
export async function signInWithApple() {
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
    throw e;
  }
  if (!credential.identityToken) throw new Error('Apple did not return an identity token.');

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken });
  if (error) throw error;

  // Apple only shares the name on the very first sign-in, so keep it.
  const fullName = credential.fullName
    ? AppleAuthentication.formatFullName(credential.fullName).trim()
    : '';
  if (fullName) await supabase.auth.updateUser({ data: { full_name: fullName } });
}

/**
 * Google through Supabase's hosted OAuth in an in-app browser sheet (PKCE).
 * Reuses the web OAuth client, so no separate iOS client ID is needed.
 */
export async function signInWithGoogle() {
  const redirectTo = Linking.createURL('auth-callback');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') throw new SignInCancelled();

  const { queryParams } = Linking.parse(result.url);
  const code = typeof queryParams?.code === 'string' ? queryParams.code : undefined;
  if (!code) {
    const message = queryParams?.error_description ?? queryParams?.error;
    throw new Error(typeof message === 'string' ? message : 'Google sign-in did not finish.');
  }
  const exchanged = await supabase.auth.exchangeCodeForSession(code);
  if (exchanged.error) throw exchanged.error;
}

export const signOut = () => supabase.auth.signOut();

const API = 'https://api.terpseat.com';

/**
 * Apple requires revoking Sign in with Apple tokens when the account is deleted.
 * A fresh sign-in yields a one-time code; the worker exchanges and revokes it.
 * Best effort: a failure here must not stop the deletion itself.
 */
async function revokeAppleSignIn(accessToken: string) {
  let code: string | null;
  try {
    code = (await AppleAuthentication.signInAsync()).authorizationCode;
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new SignInCancelled();
    throw e;
  }
  if (!code) return;
  try {
    const res = await fetch(`${API}/apple/revoke`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    if (!res.ok) console.warn('apple revoke failed', res.status, await res.text());
  } catch (e) {
    console.warn('apple revoke failed', e);
  }
}

/**
 * Deletes the auth user; every user table cascades (guideline 5.1.1(v)).
 * Apple users confirm with Apple first so their Sign in with Apple grant is revoked too;
 * backing out of that sheet throws SignInCancelled and deletes nothing.
 */
export async function deleteMyAccount() {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (session?.user.identities?.some((i) => i.provider === 'apple')) await revokeAppleSignIn(session.access_token);

  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  await supabase.auth.signOut({ scope: 'local' });
}
