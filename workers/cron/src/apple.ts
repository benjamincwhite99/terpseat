/**
 * Sign in with Apple token revocation, required by Apple when a user who signed
 * in with Apple deletes their account.
 *
 *   POST /apple/revoke   Authorization: Bearer <Supabase access token>
 *                        body: { "code": "<authorizationCode from a fresh Apple sign-in>" }
 *
 * Exchanges the one-time code for a refresh token, then revokes it. Needs a
 * "Sign in with Apple" key from the Apple developer portal (secrets below).
 */

export interface AppleEnv {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  /** e.g. 8HMW5H7KF8 */
  APPLE_TEAM_ID?: string;
  /** Key ID of the Sign in with Apple key. */
  APPLE_SIWA_KEY_ID?: string;
  /** Contents of that key's AuthKey_<id>.p8 file. */
  APPLE_SIWA_PRIVATE_KEY?: string;
}

const CLIENT_ID = 'com.terpseat.app';
const APPLE = 'https://appleid.apple.com';

const b64url = (bytes: ArrayBuffer | Uint8Array | string) => {
  const u8 = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : new Uint8Array(bytes);
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** The ES256 JWT Apple wants as client_secret (valid 5 minutes). */
async function clientSecret(env: Required<AppleEnv>): Promise<string> {
  const pem = env.APPLE_SIWA_PRIVATE_KEY.replace(/-----[^-]+-----|\s/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64url(JSON.stringify({ alg: 'ES256', kid: env.APPLE_SIWA_KEY_ID }))}.${b64url(
    JSON.stringify({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + 300, aud: APPLE, sub: CLIENT_ID }),
  )}`;
  // WebCrypto ECDSA signatures are already raw r||s, which is what JWS wants.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(data));
  return `${data}.${b64url(sig)}`;
}

const form = (body: Record<string, string>) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(body).toString(),
});

function jwtSub(idToken: string | undefined): string | undefined {
  try {
    const payload = idToken?.split('.')[1];
    if (!payload) return undefined;
    return (JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: string }).sub;
  } catch {
    return undefined;
  }
}

export async function handleAppleRevoke(request: Request, env: AppleEnv): Promise<Response> {
  if (!env.APPLE_TEAM_ID || !env.APPLE_SIWA_KEY_ID || !env.APPLE_SIWA_PRIVATE_KEY) {
    return Response.json({ error: 'apple revoke not configured' }, { status: 503 });
  }
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { code } = ((await request.json().catch(() => ({}))) ?? {}) as { code?: string };
  if (!token || !code) return Response.json({ error: 'token and code required' }, { status: 400 });

  // Who is asking? Supabase validates the access token.
  const userRes = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) return Response.json({ error: 'not signed in' }, { status: 401 });
  const user = (await userRes.json()) as { identities?: { provider: string; id: string }[] };
  const appleId = user.identities?.find((i) => i.provider === 'apple')?.id;
  if (!appleId) return Response.json({ error: 'not an Apple account' }, { status: 400 });

  const secret = await clientSecret(env as Required<AppleEnv>);
  const tokenRes = await fetch(
    `${APPLE}/auth/token`,
    form({ client_id: CLIENT_ID, client_secret: secret, code, grant_type: 'authorization_code' }),
  );
  if (!tokenRes.ok) {
    return Response.json({ error: `apple token exchange failed (${tokenRes.status})` }, { status: 502 });
  }
  const grant = (await tokenRes.json()) as { refresh_token?: string; access_token?: string; id_token?: string };
  // The code must belong to this user's Apple ID.
  if (jwtSub(grant.id_token) !== appleId) return Response.json({ error: 'apple account mismatch' }, { status: 403 });

  const revokeToken = grant.refresh_token ?? grant.access_token;
  if (!revokeToken) return Response.json({ error: 'apple returned no token' }, { status: 502 });
  const revokeRes = await fetch(
    `${APPLE}/auth/revoke`,
    form({
      client_id: CLIENT_ID,
      client_secret: secret,
      token: revokeToken,
      token_type_hint: grant.refresh_token ? 'refresh_token' : 'access_token',
    }),
  );
  if (!revokeRes.ok) return Response.json({ error: `apple revoke failed (${revokeRes.status})` }, { status: 502 });
  return Response.json({ revoked: true });
}
