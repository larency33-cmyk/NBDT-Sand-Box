// Server-only configuration. None of these variables use Vite's public prefix.
export const DEV_TENANT_ID = '1caa43b8-bf09-48b6-9b3c-bd5a56fec019';
export const DEV_CLIENT_ID = '657eaf57-45ac-4e5f-b147-c94c2f07a0f3';
export const DEV_AUTH_URL = 'https://nbdt-sand-box.vercel.app';

export class SsoConfigurationError extends Error {
  constructor() { super('Corporate sign-in is not configured on this deployment.'); }
}

export function getSsoSettings(environment = process.env) {
  const tenantId = (environment.NBDT_ENTRA_TENANT_ID || DEV_TENANT_ID).trim().toLowerCase();
  const clientId = (environment.NBDT_ENTRA_CLIENT_ID || DEV_CLIENT_ID).trim().toLowerCase();
  const clientSecret = environment.NBDT_ENTRA_CLIENT_SECRET;
  const sessionSecret = environment.NBDT_SESSION_SECRET;
  let base;
  try { base = new URL(environment.NBDT_AUTH_URL || DEV_AUTH_URL); } catch { throw new SsoConfigurationError(); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if (!uuid.test(tenantId) || !uuid.test(clientId) ||
      !clientSecret || !sessionSecret || Buffer.byteLength(sessionSecret) < 32 ||
      (base.protocol !== 'https:' && !(base.protocol === 'http:' && loopback)) ||
      base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new SsoConfigurationError();
  }
  const requestedAge = Number(environment.NBDT_SESSION_MAX_AGE_SECONDS || 28800);
  if (!Number.isInteger(requestedAge) || requestedAge < 300 || requestedAge > 28800) throw new SsoConfigurationError();
  return {
    tenantId, clientId, clientSecret, sessionSecret,
    baseUrl: base.origin,
    redirectUri: base.origin + '/', // Matches the existing Entra Web registration exactly.
    issuer: `https://login.microsoftonline.com/${tenantId}/v2.0`,
    secure: base.protocol === 'https:',
    sessionMaxAge: requestedAge,
  };
}

// Never redirect to another origin, an auth endpoint, or a protocol-relative URL.
export function safeReturnTo(value, baseUrl) {
  if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('/') ||
      value.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(value)) return '/';
  try {
    const url = new URL(value, baseUrl);
    const path = decodeURIComponent(url.pathname);
    if (url.origin !== baseUrl || path.startsWith('//') || /[\\\u0000-\u0020\u007f]/.test(path) ||
        /^\/(?:api(?:\/|$)|signin(?:\/|$))/i.test(path)) return '/';
    for (const key of ['code', 'state', 'error', 'error_description', 'auth_error']) url.searchParams.delete(key);
    return url.pathname + url.search + url.hash;
  } catch { return '/'; }
}
