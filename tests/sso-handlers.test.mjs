import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import * as oidc from 'openid-client';
import { createSsoHandlers } from '../server/entra-sso.mjs';
import { getSsoSettings, safeReturnTo, DEV_AUTH_URL } from '../server/sso-config.mjs';
import { openCookie, sealCookie, sessionCookieName, transactionCookieName } from '../server/sso-cookies.mjs';

const keys = await generateKeyPair('RS256');
const otherKeys = await generateKeyPair('RS256');
const publicKey = { ...await exportJWK(keys.publicKey), kid: 'test-key', use: 'sig', alg: 'RS256' };
const environment = {
  NBDT_ENTRA_CLIENT_SECRET: 'test-only-client-secret-not-a-real-credential',
  NBDT_SESSION_SECRET: 'test-only-session-key-with-more-than-32-characters',
};

function responseRecorder() {
  const headers = new Map();
  return {
    statusCode: 200, body: '',
    setHeader(name, value) { headers.set(name.toLowerCase(), value); },
    getHeader(name) { return headers.get(name.toLowerCase()); },
    end(value = '') { this.body = value; },
    get location() { return headers.get('location'); },
    get cookies() { return headers.get('set-cookie') || []; },
    get json() { return JSON.parse(this.body); },
  };
}
const cookieHeader = response => response.cookies.map(cookie => cookie.split(';')[0]).join('; ');

async function fixture(options = {}) {
  const settings = getSsoSettings(environment);
  let time = Date.now();
  const codes = new Map(), tokenRequests = [];
  const config = new oidc.Configuration({
    issuer: settings.issuer,
    authorization_endpoint: `https://login.microsoftonline.com/${settings.tenantId}/oauth2/v2.0/authorize`,
    token_endpoint: `https://login.microsoftonline.com/${settings.tenantId}/oauth2/v2.0/token`,
    jwks_uri: 'https://login.microsoftonline.com/test-keys',
    response_types_supported: ['code'],
    id_token_signing_alg_values_supported: ['RS256'],
  }, settings.clientId, { id_token_signed_response_alg: 'RS256' }, oidc.ClientSecretPost(settings.clientSecret));
  oidc.enableNonRepudiationChecks(config);
  config[oidc.customFetch] = async (input, init) => {
    if (String(input).endsWith('/test-keys')) return Response.json({ keys: [publicKey] });
    assert.ok(String(input).endsWith('/token'));
    const body = new URLSearchParams(init.body);
    tokenRequests.push(body);
    const code = body.get('code'), authorization = codes.get(code);
    if (!authorization) return Response.json({ error: 'invalid_grant' }, { status: 400 });
    codes.delete(code); // A real authorization code may only be redeemed once.
    assert.equal(body.get('client_secret'), settings.clientSecret);
    assert.equal(body.get('client_id'), settings.clientId);
    assert.equal(body.get('redirect_uri'), settings.redirectUri);
    assert.equal(createHash('sha256').update(body.get('code_verifier')).digest('base64url'), authorization.get('code_challenge'));
    const seconds = Math.floor(Date.now() / 1000);
    const claims = {
      iss: settings.issuer, aud: settings.clientId,
      sub: 'subject-123', oid: 'employee-456', tid: settings.tenantId,
      name: 'Test Employee', preferred_username: 'employee@example.test', email: 'employee@example.test',
      iat: seconds, exp: seconds + 3600,
      nonce: authorization.get('nonce'),
      ...(options.claims || {}),
    };
    const token = await new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'test-key' }).sign(options.badSignature ? otherKeys.privateKey : keys.privateKey);
    return Response.json({ access_token: 'test-access-token-stays-on-server', token_type: 'Bearer', expires_in: 3600,
      ...(options.noIdToken ? {} : { id_token: token }) });
  };
  const handlers = createSsoHandlers({ environment, configuration: async () => config, now: () => time });
  async function invoke(name, { url = '/api/auth/' + name, method = name === 'logout' ? 'POST' : 'GET', cookie = '', headers = {} } = {}) {
    const response = responseRecorder();
    await handlers[name]({ url, method, headers: { host: new URL(settings.baseUrl).host, cookie, ...headers } }, response);
    return response;
  }
  async function begin(returnTo = '/projects/legend-ots/assignment') {
    const response = await invoke('login', { url: '/api/auth/login?returnTo=' + encodeURIComponent(returnTo) });
    const authorization = new URL(response.location).searchParams;
    codes.set('code-' + authorization.get('state'), authorization);
    return { response, authorization };
  }
  async function finish(start, extra = {}) {
    const state = start.authorization.get('state');
    return invoke('callback', {
      url: '/api/auth/callback?code=' + encodeURIComponent('code-' + state) + '&state=' + state,
      cookie: cookieHeader(start.response), ...extra,
    });
  }
  return { settings, invoke, begin, finish, tokenRequests, advance: seconds => { time += seconds * 1000; } };
}

test('login requests Microsoft OIDC code flow with PKCE, state and nonce; cookies are protected', async () => {
  const f = await fixture(), { response, authorization } = await f.begin();
  assert.equal(response.statusCode, 303);
  assert.equal(new URL(response.location).origin, 'https://login.microsoftonline.com');
  assert.equal(authorization.get('client_id'), f.settings.clientId);
  assert.equal(authorization.get('redirect_uri'), DEV_AUTH_URL + '/');
  assert.equal(authorization.get('response_type'), 'code');
  assert.equal(authorization.get('response_mode'), 'query');
  assert.equal(authorization.get('scope'), 'openid profile email');
  assert.equal(authorization.get('code_challenge_method'), 'S256');
  assert.equal(authorization.get('prompt'), 'select_account');
  assert.ok(authorization.get('state').length >= 32 && authorization.get('nonce').length >= 32);
  assert.match(response.cookies[0], /^__Host-nbdt_oidc_/);
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=600']) assert.ok(response.cookies[0].includes(attribute));
  assert.ok(!response.location.includes(f.settings.clientSecret));
  assert.equal(response.getHeader('cache-control'), 'no-store, max-age=0');
});

test('signed Microsoft identity returns to the original page and becomes a server session, without admin privileges', async () => {
  const f = await fixture({ claims: { roles: ['super_admin'] } });
  const start = await f.begin('/projects/legend-ots/assignment?week=12#team');
  const result = await f.finish(start);
  assert.equal(result.location, '/projects/legend-ots/assignment?week=12#team');
  assert.equal(result.statusCode, 303);
  const sessionCookie = result.cookies.find(cookie => cookie.startsWith('__Host-nbdt_session_v1='));
  assert.ok(sessionCookie);
  assert.ok(!sessionCookie.includes('employee@example.test'));
  assert.ok(!sessionCookie.includes('test-access-token'));
  assert.ok(result.cookies.some(cookie => cookie.startsWith('__Host-nbdt_oidc_') && cookie.includes('Max-Age=0')));
  const session = await f.invoke('session', { cookie: sessionCookie.split(';')[0] });
  assert.equal(session.json.authenticated, true);
  assert.equal(session.json.user.name, 'Test Employee');
  assert.equal(session.json.user.role, 'viewer');
  assert.equal(session.json.user.tenantId, f.settings.tenantId);
  assert.ok(!session.body.includes('access_token') && !session.body.includes('id_token') && !session.body.includes(f.settings.clientSecret));
  assert.equal(f.tokenRequests[0].get('redirect_uri'), DEV_AUTH_URL + '/');
});

for (const [label, options] of [
  ['wrong audience', { claims: { aud: 'another-app' } }],
  ['wrong issuer', { claims: { iss: 'https://attacker.example' } }],
  ['wrong tenant', { claims: { tid: 'another-tenant' } }],
  ['wrong nonce', { claims: { nonce: 'another-transaction' } }],
  ['missing nonce', { claims: { nonce: undefined } }],
  ['expired ID token', { claims: { exp: Math.floor(Date.now() / 1000) - 120 } }],
  ['forged signature', { badSignature: true }],
  ['missing ID token', { noIdToken: true }],
]) test('callback rejects ' + label + ' and never issues a session', async () => {
  const f = await fixture(options), start = await f.begin(), result = await f.finish(start);
  assert.equal(result.location, '/signin?auth_error=sign_in_failed');
  assert.ok(!result.cookies.some(cookie => cookie.startsWith('__Host-nbdt_session_v1=')));
});

test('missing, tampered, expired and mismatched transaction cookies fail before contacting the token endpoint', async () => {
  for (const scenario of ['missing', 'tampered', 'expired', 'state']) {
    const f = await fixture(), start = await f.begin();
    let cookie = cookieHeader(start.response);
    if (scenario === 'missing') cookie = '';
    if (scenario === 'tampered') cookie += 'x';
    if (scenario === 'expired') f.advance(601);
    const state = scenario === 'state' ? oidc.randomState() : start.authorization.get('state');
    const result = await f.invoke('callback', { cookie, url: '/?code=test-code&state=' + state });
    assert.equal(result.location, '/signin?auth_error=invalid_response', scenario);
    assert.equal(f.tokenRequests.length, 0, scenario);
  }
});

test('independent login transactions can complete from two tabs', async () => {
  const f = await fixture(), first = await f.begin('/projects/first/overview'), second = await f.begin('/projects/second/systems');
  assert.notEqual(first.response.cookies[0].split('=')[0], second.response.cookies[0].split('=')[0]);
  const allCookies = cookieHeader(first.response) + '; ' + cookieHeader(second.response);
  assert.equal((await f.finish(first, { cookie: allCookies })).location, '/projects/first/overview');
  assert.equal((await f.finish(second, { cookie: allCookies })).location, '/projects/second/systems');
});

test('an authorization code cannot be redeemed twice', async () => {
  const f = await fixture(), start = await f.begin();
  assert.equal((await f.finish(start)).location, '/projects/legend-ots/assignment');
  assert.equal((await f.finish(start)).location, '/signin?auth_error=sign_in_failed');
});

test('cancelled sign-in consumes a matching transaction without exposing the provider error description', async () => {
  const f = await fixture(), start = await f.begin();
  const result = await f.invoke('callback', {
    cookie: cookieHeader(start.response),
    url: '/?error=access_denied&error_description=private-provider-details&state=' + start.authorization.get('state'),
  });
  assert.equal(result.location, '/signin?auth_error=access_denied');
  assert.ok(!result.body.includes('private-provider-details'));
  assert.ok(result.cookies[0].includes('Max-Age=0'));
  assert.equal(f.tokenRequests.length, 0);
});

test('session rejects missing, tampered, expired, wrong-purpose and duplicate cookies', async () => {
  const f = await fixture(), start = await f.begin(), result = await f.finish(start);
  const value = result.cookies.find(cookie => cookie.startsWith('__Host-nbdt_session_v1=')).split(';')[0];
  assert.equal((await f.invoke('session')).json.authenticated, false);
  assert.equal((await f.invoke('session', { cookie: value + 'x' })).json.authenticated, false);
  assert.equal((await f.invoke('session', { cookie: value + '; ' + value })).json.authenticated, false);
  const transaction = start.response.cookies[0].split(';')[0].split('=').slice(1).join('=');
  assert.equal((await f.invoke('session', { cookie: sessionCookieName(f.settings) + '=' + transaction })).json.authenticated, false);
  f.advance(3601);
  const expired = await f.invoke('session', { cookie: value });
  assert.equal(expired.json.authenticated, false);
  assert.ok(expired.cookies[0].includes('Max-Age=0'));
});

test('logout requires POST plus same-origin CSRF protection and clears the app cookies', async () => {
  const f = await fixture(), start = await f.begin(), result = await f.finish(start), cookie = cookieHeader(result);
  assert.equal((await f.invoke('logout', { method: 'GET', cookie })).statusCode, 405);
  assert.equal((await f.invoke('logout', { cookie })).statusCode, 403);
  assert.equal((await f.invoke('logout', { cookie, headers: { origin: 'https://attacker.example', 'x-nbdt-csrf': '1' } })).statusCode, 403);
  const logout = await f.invoke('logout', { cookie: cookie + '; ' + cookieHeader(start.response), headers: { origin: f.settings.baseUrl, 'x-nbdt-csrf': '1' } });
  assert.equal(logout.json.signedOut, true);
  assert.ok(logout.cookies.every(item => item.includes('Max-Age=0')));
  assert.ok(logout.cookies.some(item => item.startsWith('__Host-nbdt_session_v1=')));
  assert.equal((await f.invoke('session')).json.authenticated, false);
});

test('missing server configuration fails closed, and preview login moves to the canonical registered origin', async () => {
  const handlers = createSsoHandlers({ environment: {} });
  const login = responseRecorder(), session = responseRecorder();
  await handlers.login({ method: 'GET', url: '/api/auth/login', headers: {} }, login);
  await handlers.session({ method: 'GET', url: '/api/auth/session', headers: {} }, session);
  assert.equal(login.location, '/signin?auth_error=configuration');
  assert.equal(session.statusCode, 503);
  assert.equal(session.json.authenticated, false);
  const f = await fixture();
  const preview = await f.invoke('login', { headers: { host: 'preview.example' } });
  assert.equal(preview.location, DEV_AUTH_URL + '/api/auth/login?returnTo=%2F');
  assert.equal(preview.cookies.length, 0);
});

test('return targets reject open redirects, encoded auth paths and malformed URLs', () => {
  for (const target of [null, 'https://attacker.example', '//attacker.example', '/\\attacker.example', '/%2f%2fattacker.example', '/%5cattacker.example', '/api/auth/login', '/%61pi/auth/login', '/signin', '/bad\npath', '/%00path', '/%E0%A4%A']) {
    assert.equal(safeReturnTo(target, DEV_AUTH_URL), '/', String(target));
  }
  assert.equal(safeReturnTo('/projects/demo/systems?device=pos#guide', DEV_AUTH_URL), '/projects/demo/systems?device=pos#guide');
  assert.equal(safeReturnTo('/?code=secret&state=state&week=2', DEV_AUTH_URL), '/?week=2');
});

test('session and transaction cookies are cryptographically separated and reject another deployment key', async () => {
  const settings = getSsoSettings(environment);
  const sealed = await sealCookie(settings, 'transaction', { state: oidc.randomState() }, 600);
  assert.ok(await openCookie(settings, 'transaction', sealed));
  assert.equal(await openCookie(settings, 'session', sealed), null);
  assert.equal(await openCookie({ ...settings, sessionSecret: 'a-different-session-key-for-this-deployment' }, 'transaction', sealed), null);
  assert.equal(transactionCookieName(settings, '../invalid-state'), null);
});
