import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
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
 * The iOS OAuth client from Google Cloud (bundle ID com.terpseat.app). Signing in with it directly
 * makes Google's screen say "continue to TerpsEat" instead of the Supabase project's domain.
 * Supabase's Google provider must list it under Client IDs to accept its ID tokens.
 */
const GOOGLE_IOS_CLIENT_ID: string = '797903730205-8kfmar5uk55528lg4dcp23evtl2hjqdv.apps.googleusercontent.com';

/** React Native's URLSearchParams is incomplete, so encode and parse by hand. */
const form = (o: Record<string, string>) =>
  Object.entries(o)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
const parseQuery = (url: string) =>
  Object.fromEntries(
    (url.split('?')[1]?.split('#')[0] ?? '')
      .split('&')
      .filter(Boolean)
      .map((kv) => kv.split('=').map((x) => decodeURIComponent(x.replace(/\+/g, ' ')))),
  ) as Record<string, string | undefined>;

const base64Url = (b64: string) => b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Google sign-in: native client + PKCE when configured, otherwise Supabase's hosted OAuth. */
export async function signInWithGoogle() {
  if (!GOOGLE_IOS_CLIENT_ID) return signInWithGoogleViaSupabase();

  const reversed = GOOGLE_IOS_CLIENT_ID.split('.').reverse().join('.');
  const redirectUri = `${reversed}:/oauth2redirect`;
  const verifier = base64Url(btoa(String.fromCharCode(...Crypto.getRandomBytes(32))));
  const challenge = base64Url(
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
      encoding: Crypto.CryptoEncoding.BASE64,
    }),
  );
  const state = base64Url(btoa(String.fromCharCode(...Crypto.getRandomBytes(16))));
  const params = form({
    client_id: GOOGLE_IOS_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    prompt: 'select_account',
  });

  const result = await WebBrowser.openAuthSessionAsync(
    `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
    redirectUri,
  );
  if (result.type !== 'success') throw new SignInCancelled();

  const query = parseQuery(result.url);
  const code = query.code;
  if (query.state !== state || !code) {
    throw new Error(query.error_description ?? query.error ?? 'Google sign-in did not finish.');
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form({
      code,
      client_id: GOOGLE_IOS_CLIENT_ID,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      grant_type: 'authorization_code',
    }),
  });
  const tokens = (await res.json()) as { id_token?: string; error_description?: string; error?: string };
  if (!tokens.id_token) throw new Error(tokens.error_description ?? tokens.error ?? 'Google sign-in failed.');

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: tokens.id_token });
  if (error) throw error;
}

/** Fallback: Supabase's hosted OAuth in an in-app browser sheet (shows the Supabase domain). */
async function signInWithGoogleViaSupabase() {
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
