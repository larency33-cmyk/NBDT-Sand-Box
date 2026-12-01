import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  clearLegacyEntry, rememberCorporateIdentity, fetchCorporateSession,
  corporateLoginPath, corporateErrorMessage,
} from '../src/corporate-session.mjs';

test('the login URL preserves the original route and never contains a credential', () => {
  const target = '/projects/legend-ots/assignment?week=3#person';
  assert.equal(new URL(corporateLoginPath('https://hub.example' + target), 'https://hub.example').searchParams.get('returnTo'), target);
  assert.equal(new URL(corporateLoginPath('https://hub.example/signin?returnTo=%2Fprojects%2Flegend-ots%2Fsystems'), 'https://hub.example').searchParams.get('returnTo'), '/projects/legend-ots/systems');
});

test('old welcome and POC session flags are cleared, without touching saved project data', () => {
  const map = new Map([['nbdt_welcome_entered_v099', '1'], ['nbdt_poc_session_v047', 'old-admin'], ['project-record', 'keep']]);
  const storage = { getItem: key => map.get(key), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
  rememberCorporateIdentity({ id: 'corporate-user-one' }, storage);
  assert.equal(map.get('nbdt_poc_session_v047'), undefined);
  assert.equal(map.get('nbdt_welcome_entered_v099'), undefined);
  assert.equal(map.get('project-record'), 'keep');
  map.set('nbdt_poc_session_v047', 'current-admin');
  rememberCorporateIdentity({ id: 'corporate-user-one' }, storage);
  assert.equal(map.get('nbdt_poc_session_v047'), 'current-admin');
  rememberCorporateIdentity({ id: 'corporate-user-two' }, storage);
  assert.equal(map.get('nbdt_poc_session_v047'), undefined);
  assert.doesNotThrow(() => clearLegacyEntry({ removeItem() { throw Error('blocked'); } }));
});

test('the client accepts only an unexpired authenticated session from the server API', async () => {
  const user = { id: 'employee', name: 'Test Employee', username: 'test@example.test' };
  const session = { authenticated: true, user, expiresAt: Date.now() + 60000 };
  let options;
  assert.deepEqual(await fetchCorporateSession(async (_url, input) => { options = input; return Response.json(session); }), { user, expiresAt: session.expiresAt });
  assert.equal(options.credentials, 'same-origin');
  assert.equal(options.cache, 'no-store');
  assert.equal(await fetchCorporateSession(async () => Response.json({ authenticated: false, user: null })), null);
  await assert.rejects(fetchCorporateSession(async () => Response.json({ ...session, expiresAt: Date.now() - 1 })), /expired|verified/);
  await assert.rejects(fetchCorporateSession(async () => new Response('<html>fallback</html>', { headers: { 'Content-Type': 'text/html' } })), /unavailable/);
  await assert.rejects(fetchCorporateSession(async () => Response.json({ error: 'configuration' }, { status: 503 })), /not configured/);
  assert.ok(!corporateErrorMessage('<script>private-provider-error</script>').includes('script'));
});

test('a browser that denies access to web storage does not break session cleanup', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw Error('Storage access denied'); } });
  try {
    assert.doesNotThrow(() => clearLegacyEntry());
    assert.doesNotThrow(() => rememberCorporateIdentity({ id: 'corporate-user' }));
  } finally {
    if (original) Object.defineProperty(globalThis, 'sessionStorage', original);
    else delete globalThis.sessionStorage;
  }
});

test('Vercel routes root authorization responses to the server and keeps API requests out of the SPA fallback', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  function destination(input) {
    const url = new URL(input, 'https://hub.example');
    return config.rewrites.find(rule => new RegExp('^' + rule.source + '$').test(url.pathname) &&
      (!rule.has || rule.has.every(condition => condition.type === 'query' && url.searchParams.has(condition.key))))?.destination;
  }
  assert.equal(destination('/?code=code&state=state'), '/api/auth/callback');
  assert.equal(destination('/?error=access_denied&state=state'), '/api/auth/callback');
  assert.equal(destination('/'), '/index.html');
  assert.equal(destination('/projects/legend-ots/assignment'), '/index.html');
  for (const path of ['/api/auth/login', '/api/auth/callback', '/api/auth/session', '/api/auth/logout']) assert.equal(destination(path), undefined);
});
