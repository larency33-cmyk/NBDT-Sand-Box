import { createHash } from 'node:crypto';
import { EncryptJWT, jwtDecrypt } from 'jose';

export const TRANSACTION_SECONDS = 600;
const cookiePrefix = settings => settings.secure ? '__Host-' : '';
export const sessionCookieName = settings => cookiePrefix(settings) + 'nbdt_session_v1';
export function transactionCookieName(settings, state) {
  if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(state)) return null;
  return cookiePrefix(settings) + 'nbdt_oidc_' + createHash('sha256').update(state).digest('hex').slice(0, 24);
}
const encryptionKey = settings => createHash('sha256').update(settings.sessionSecret).digest();

export async function sealCookie(settings, purpose, payload, lifetime, now = Date.now()) {
  const seconds = Math.floor(now / 1000);
  return new EncryptJWT(payload)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuer(settings.baseUrl)
    .setAudience('nbdt:' + purpose)
    .setIssuedAt(seconds)
    .setExpirationTime(seconds + lifetime)
    .encrypt(encryptionKey(settings));
}

export async function openCookie(settings, purpose, value, now = Date.now()) {
  if (!value || value.length > 4096) return null;
  try {
    const { payload } = await jwtDecrypt(value, encryptionKey(settings), {
      issuer: settings.baseUrl,
      audience: 'nbdt:' + purpose,
      keyManagementAlgorithms: ['dir'],
      contentEncryptionAlgorithms: ['A256GCM'],
      currentDate: new Date(now),
      requiredClaims: ['iat', 'exp'],
    });
    if (payload.iat > Math.floor(now / 1000) + 30) return null;
    return payload;
  } catch { return null; }
}

export function readCookies(request) {
  const cookies = new Map();
  for (const part of String(request.headers.cookie || '').split(';')) {
    const separator = part.indexOf('=');
    if (separator <= 0) continue;
    const name = part.slice(0, separator).trim();
    // Duplicate session cookies are ambiguous: don't authenticate with either.
    cookies.set(name, cookies.has(name) ? '' : part.slice(separator + 1).trim());
  }
  return cookies;
}

export function writeCookie(response, settings, name, value, maxAge) {
  const existing = response.getHeader('Set-Cookie');
  const cookies = Array.isArray(existing) ? existing : existing ? [existing] : [];
  response.setHeader('Set-Cookie', [...cookies,
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${settings.secure ? '; Secure' : ''}`,
  ]);
}

export async function readSession(request, settings, now = Date.now()) {
  const payload = await openCookie(settings, 'session', readCookies(request).get(sessionCookieName(settings)), now);
  const user = payload?.user;
  if (!user || user.tenantId !== settings.tenantId || user.role !== 'viewer' ||
      typeof user.id !== 'string' || !user.id || typeof user.name !== 'string' ||
      typeof user.username !== 'string' || typeof user.email !== 'string') return null;
  return { user, expiresAt: payload.exp * 1000 };
}
