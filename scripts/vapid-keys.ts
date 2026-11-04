/**
 * Generate a VAPID key pair for web push (one-off).
 *
 *   npm run vapid
 *
 * Put VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY in the root .env, the same public
 * key in apps/web/.env.local as VITE_VAPID_PUBLIC_KEY, and set both as cron
 * Worker secrets. Rotating keys invalidates every existing subscription.
 */
import { webcrypto } from 'node:crypto';

const b64url = (bytes: ArrayBuffer | Uint8Array) => Buffer.from(bytes as ArrayBuffer).toString('base64url');

const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const publicKey = b64url(await webcrypto.subtle.exportKey('raw', pair.publicKey)); // 65-byte uncompressed point
const { d } = await webcrypto.subtle.exportKey('jwk', pair.privateKey);

console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${d}`);
console.log(`VITE_VAPID_PUBLIC_KEY=${publicKey}`);
