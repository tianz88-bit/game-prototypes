// HS256 access tokens, and RS256 verification of Google / Apple ID tokens. WebCrypto only.
import { base64url, fromBase64url, randomToken } from './util';
import type { Env } from './util';

export interface AccessClaims {
  sub: string; // account_id
  sid: string; // session_id
  iat: number;
  exp: number;
}

const enc = new TextEncoder();
let keyCache: { secret: string; key: CryptoKey } | null = null;

/** The signing secret: the JWT_SECRET Worker secret if set, else one generated once and kept in D1. */
export async function jwtSecret(env: Env): Promise<string> {
  if (env.JWT_SECRET) return env.JWT_SECRET;
  const row = await env.DB.prepare("SELECT value FROM server_secrets WHERE name = 'jwt'").first<{ value: string }>();
  if (row) return row.value;
  await env.DB.prepare("INSERT OR IGNORE INTO server_secrets (name, value) VALUES ('jwt', ?)").bind(randomToken(48)).run();
  const again = await env.DB.prepare("SELECT value FROM server_secrets WHERE name = 'jwt'").first<{ value: string }>();
  return again!.value;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  if (keyCache?.secret === secret) return keyCache.key;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  keyCache = { secret, key };
  return key;
}

const encodePart = (v: unknown): string => base64url(enc.encode(JSON.stringify(v)));

export async function signAccess(secret: string, claims: AccessClaims): Promise<string> {
  const head = encodePart({ alg: 'HS256', typ: 'JWT' });
  const body = encodePart(claims);
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(`${head}.${body}`));
  return `${head}.${body}.${base64url(new Uint8Array(sig))}`;
}

export async function verifyAccess(secret: string, token: string, now: number): Promise<AccessClaims | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const head = JSON.parse(new TextDecoder().decode(fromBase64url(parts[0])));
    if (head.alg !== 'HS256') return null;
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromBase64url(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromBase64url(parts[1]))) as AccessClaims;
    if (typeof claims.sub !== 'string' || typeof claims.sid !== 'string' || typeof claims.exp !== 'number') return null;
    if (claims.exp * 1000 <= now) return null;
    return claims;
  } catch {
    return null;
  }
}

interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

const PROVIDERS = {
  google: { jwks: 'https://www.googleapis.com/oauth2/v3/certs', issuers: ['accounts.google.com', 'https://accounts.google.com'] },
  apple: { jwks: 'https://appleid.apple.com/auth/keys', issuers: ['https://appleid.apple.com'] },
} as const;

const jwksCache = new Map<string, { at: number; keys: Jwk[] }>();

/**
 * Verifies a Google or Apple ID token: RS256 signature against the provider's published keys,
 * issuer, audience (our client id) and expiry. Returns the stable subject and email, or null.
 */
export async function verifyIdToken(
  provider: 'google' | 'apple',
  idToken: string,
  audience: string,
  now: number,
  fetcher: typeof fetch = fetch,
): Promise<{ sub: string; email: string | null } | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const head = JSON.parse(new TextDecoder().decode(fromBase64url(parts[0])));
    const claims = JSON.parse(new TextDecoder().decode(fromBase64url(parts[1])));
    if (head.alg !== 'RS256') return null;
    const p = PROVIDERS[provider];
    let cached = jwksCache.get(provider);
    if (!cached || now - cached.at > 3_600_000 || !cached.keys.some((k) => k.kid === head.kid)) {
      const res = await fetcher(p.jwks);
      if (!res.ok) return null;
      cached = { at: now, keys: ((await res.json()) as { keys: Jwk[] }).keys };
      jwksCache.set(provider, cached);
    }
    const jwk = cached.keys.find((k) => k.kid === head.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromBase64url(parts[2]), enc.encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    if (!(p.issuers as readonly string[]).includes(claims.iss)) return null;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(audience)) return null;
    if (typeof claims.exp !== 'number' || claims.exp * 1000 <= now) return null;
    if (typeof claims.sub !== 'string' || !claims.sub) return null;
    return { sub: claims.sub, email: typeof claims.email === 'string' ? claims.email : null };
  } catch {
    return null;
  }
}
