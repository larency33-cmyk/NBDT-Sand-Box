import { welcomeTarget } from './signin-model-v099.mjs';
import {cleanLoginTarget} from './sso-callback-route.mjs';

let corporateUser = null; // Display information only; never an authentication decision.
export const getCorporateUser = () => corporateUser;
export const setCorporateUser = user => { corporateUser = user; };
export const SIGNOUT_EVENT_KEY = 'nbdt_corporate_signout_v128';

const messages = {
  callback_unavailable: 'The sign-in callback is unavailable. Please contact the NBDT site administrator.',
  configuration: 'Corporate sign-in is not configured on this deployment. Please contact the site administrator.',
  provider_unavailable: 'Microsoft sign-in is temporarily unavailable. Please try again.',
  access_denied: 'Sign-in was cancelled or your account does not have access. Please try again or contact your IT team.',
  invalid_response: 'This sign-in request has expired or could not be verified. Please sign in again.',
  sign_in_failed: 'Microsoft sign-in could not be completed. Please try again or contact your IT team.',
};
export const corporateErrorMessage = code => messages[code] || messages.sign_in_failed;

export function clearLegacyEntry(storage) {
  try {
    const target = storage ?? globalThis.sessionStorage;
    target?.removeItem('nbdt_welcome_entered_v099');
    target?.removeItem('nbdt_poc_session_v047');
  } catch { /* Storage is optional; the server session remains authoritative. */ }
}

export function rememberCorporateIdentity(user, storage) {
  try {
    const target = storage ?? globalThis.sessionStorage;
    if (target?.getItem('nbdt_corporate_identity_v128') !== user.id) clearLegacyEntry(target);
    target?.setItem('nbdt_corporate_identity_v128', user.id);
  } catch { clearLegacyEntry(storage); }
}

export function corporateLoginPath(href) {
  const url = new URL(href);
  const target = cleanLoginTarget(new URL(welcomeTarget(href) || href, url.origin).href);
  return '/api/auth/login?returnTo=' + encodeURIComponent(target);
}

export async function fetchCorporateSession(fetcher = globalThis.fetch, signal) {
  const response = await fetcher('/api/auth/session', {
    credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal,
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw Error('Corporate sign-in is unavailable on this deployment. Please contact the site administrator.');
  }
  const body = await response.json();
  if (!response.ok) throw Error(corporateErrorMessage(body.error));
  if (!body.authenticated) return null;
  if (!body.user || typeof body.user.id !== 'string' || typeof body.user.name !== 'string' ||
      typeof body.user.username !== 'string' || !Number.isFinite(body.expiresAt) || body.expiresAt <= Date.now()) {
    throw Error(corporateErrorMessage('invalid_response'));
  }
  return { user: body.user, expiresAt: body.expiresAt };
}

export async function signOutCorporate() {
  const response = await fetch('/api/auth/logout', {
    method: 'POST', credentials: 'same-origin', cache: 'no-store',
    headers: { 'X-NBDT-CSRF': '1', Accept: 'application/json' },
  });
  if (!response.ok) throw Error('Could not sign out. Please try again.');
  corporateUser = null;
  clearLegacyEntry();
  try { localStorage.setItem(SIGNOUT_EVENT_KEY, String(Date.now())); } catch { /* Optional cross-tab notification. */ }
  location.replace('/signin');
}
