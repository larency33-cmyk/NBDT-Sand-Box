import * as oidc from 'openid-client';
import { SsoConfigurationError, getSsoSettings, safeReturnTo } from './sso-config.mjs';
import {
  TRANSACTION_SECONDS, openCookie, sealCookie, readCookies, readSession,
  sessionCookieName, transactionCookieName, writeCookie,
} from './sso-cookies.mjs';

let cachedConfiguration;
let cachedSettings;
export async function loadEntraConfiguration(settings) {
  if (cachedSettings !== settings.issuer + settings.clientId + settings.clientSecret) {
    cachedSettings = settings.issuer + settings.clientId + settings.clientSecret;
    cachedConfiguration = oidc.discovery(
      new URL(settings.issuer), settings.clientId,
      { id_token_signed_response_alg: 'RS256' },
      oidc.ClientSecretPost(settings.clientSecret),
      { execute: [oidc.enableNonRepudiationChecks], timeout: 10 },
    ).catch(error => { cachedSettings = undefined; cachedConfiguration = undefined; throw error; });
  }
  return cachedConfiguration;
}

function protectResponse(response) {
  response.setHeader('Cache-Control', 'no-store, max-age=0');
  response.setHeader('Pragma', 'no-cache');
  response.setHeader('Vary', 'Cookie');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('X-Content-Type-Options', 'nosniff');
}
function json(response, status, body) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(body));
}
function redirect(response, location) {
  response.statusCode = 303;
  response.setHeader('Location', location);
  response.end();
}
function requireMethod(request, response, method) {
  protectResponse(response);
  if (request.method === method) return true;
  response.setHeader('Allow', method);
  json(response, 405, { error: 'method_not_allowed' });
  return false;
}
const errorLocation = code => '/signin?auth_error=' + encodeURIComponent(code);
const textClaim = (value, limit = 200) => typeof value === 'string' ? value.slice(0, limit) : '';

// Dependency injection is limited to server code and used by the signed-token tests.
export function createSsoHandlers({ environment = process.env, configuration = loadEntraConfiguration, now = Date.now } = {}) {
  const settingsForRequest = () => getSsoSettings(environment);

  async function login(request, response) {
    if (!requireMethod(request, response, 'GET')) return;
    try {
      const settings = settingsForRequest();
      const input = new URL(request.url, settings.baseUrl);
      const returnTo = safeReturnTo(input.searchParams.get('returnTo'), settings.baseUrl);
      // Preview URLs must start the transaction on the registered origin too.
      if (request.headers.host !== new URL(settings.baseUrl).host) {
        redirect(response, settings.baseUrl + '/api/auth/login?returnTo=' + encodeURIComponent(returnTo));
        return;
      }
      const config = await configuration(settings);
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      const verifier = oidc.randomPKCECodeVerifier();
      const challenge = await oidc.calculatePKCECodeChallenge(verifier);
      const transaction = await sealCookie(settings, 'transaction', { state, nonce, verifier, returnTo }, TRANSACTION_SECONDS, now());
      const authorizationUrl = oidc.buildAuthorizationUrl(config, {
        response_type: 'code', response_mode: 'query',
        redirect_uri: settings.redirectUri,
        scope: 'openid profile email',
        state, nonce,
        code_challenge: challenge, code_challenge_method: 'S256',
        prompt: 'select_account',
      });
      writeCookie(response, settings, transactionCookieName(settings, state), transaction, TRANSACTION_SECONDS);
      redirect(response, authorizationUrl.href);
    } catch (error) {
      redirect(response, errorLocation(error instanceof SsoConfigurationError ? 'configuration' : 'provider_unavailable'));
    }
  }

  async function callback(request, response) {
    if (!requireMethod(request, response, 'GET')) return;
    let settings, cookieName;
    try {
      settings = settingsForRequest();
      const input = new URL(request.url, settings.baseUrl);
      if (['state','code','error'].some(key => input.searchParams.getAll(key).length > 1) ||
          (input.searchParams.has('code') && input.searchParams.has('error'))) {
        redirect(response, errorLocation('invalid_response')); return;
      }
      const state = input.searchParams.get('state');
      cookieName = transactionCookieName(settings, state);
      const transaction = cookieName && await openCookie(settings, 'transaction', readCookies(request).get(cookieName), now());
      if (!transaction || transaction.state !== state || typeof transaction.nonce !== 'string' || typeof transaction.verifier !== 'string') {
        redirect(response, errorLocation('invalid_response'));
        return;
      }
      // Consume this browser's transaction even on an OAuth error.
      writeCookie(response, settings, cookieName, '', 0);
      cookieName = null;
      if (input.searchParams.has('error')) {
        redirect(response, errorLocation(input.searchParams.get('error') === 'access_denied' ? 'access_denied' : 'sign_in_failed'));
        return;
      }
      const config = await configuration(settings);
      // The root rewrite or browser fallback routes to /api/auth/callback. Token redemption must
      // still use the original root redirect URI registered with Microsoft.
      const authorizationResponse = new URL(settings.redirectUri);
      authorizationResponse.search = input.search;
      const tokens = await oidc.authorizationCodeGrant(config, authorizationResponse, {
        pkceCodeVerifier: transaction.verifier,
        expectedState: transaction.state,
        expectedNonce: transaction.nonce,
        idTokenExpected: true,
      });
      const claims = tokens.claims();
      if (!claims || claims.tid !== settings.tenantId || !claims.sub || !Number.isFinite(claims.exp)) throw Error('Invalid identity.');
      const user = {
        id: settings.tenantId + ':' + textClaim(claims.oid || claims.sub),
        objectId: textClaim(claims.oid), // Verified directory object ID.
        tenantId: settings.tenantId,
        name: textClaim(claims.name || claims.preferred_username || claims.email || 'Corporate user'),
        username: textClaim(claims.preferred_username || claims.email || claims.sub),
        email: textClaim(claims.email),
        role: 'viewer', // SSO proves identity; it never grants POC administrator rights.
      };
      const lifetime = Math.min(settings.sessionMaxAge, claims.exp - Math.floor(now() / 1000));
      if (lifetime <= 0) throw Error('Expired identity.');
      const session = await sealCookie(settings, 'session', { user }, lifetime, now());
      writeCookie(response, settings, sessionCookieName(settings), session, lifetime);
      redirect(response, safeReturnTo(transaction.returnTo, settings.baseUrl));
    } catch (error) {
      if (settings && cookieName) writeCookie(response, settings, cookieName, '', 0);
      // Provider exceptions can contain codes, tokens or secrets. Never serialize
      // or log them; only stable, non-sensitive categories reach the browser.
      redirect(response, errorLocation(error instanceof SsoConfigurationError ? 'configuration' : 'sign_in_failed'));
    }
  }

  async function session(request, response) {
    if (!requireMethod(request, response, 'GET')) return;
    try {
      const settings = settingsForRequest();
      const active = await readSession(request, settings, now());
      if (!active && readCookies(request).has(sessionCookieName(settings))) {
        writeCookie(response, settings, sessionCookieName(settings), '', 0);
      }
      json(response, 200, active ? { authenticated: true, ...active } : { authenticated: false, user: null });
    } catch {
      json(response, 503, { authenticated: false, user: null, error: 'configuration' });
    }
  }

  async function logout(request, response) {
    if (!requireMethod(request, response, 'POST')) return;
    try {
      const settings = settingsForRequest();
      if (request.headers.origin !== settings.baseUrl || request.headers['x-nbdt-csrf'] !== '1') {
        json(response, 403, { error: 'invalid_origin' });
        return;
      }
      writeCookie(response, settings, sessionCookieName(settings), '', 0);
      for (const name of readCookies(request).keys()) {
        const prefix = settings.secure ? '__Host-nbdt_oidc_' : 'nbdt_oidc_';
        if (name.startsWith(prefix) && /^[a-f0-9]{24}$/.test(name.slice(prefix.length))) {
          writeCookie(response, settings, name, '', 0);
        }
      }
      json(response, 200, { signedOut: true });
    } catch {
      json(response, 503, { error: 'configuration' });
    }
  }

  return { login, callback, session, logout };
}

export const ssoHandlers = createSsoHandlers();
