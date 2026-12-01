# NBDT Hub v0.6.128 validation

Base revision: v0.6.127, commit `2fe439e4a70325daf77213ed3ad97246e8d82861`.

## Passed

- `npm run build`: runtime symbol/initialization preflight and Vite production build.
- `npm run test:sso`: **24/24 passed**. Real RSA-signed synthetic ID tokens and
  a mocked HTTPS token/JWKS transport exercise code redemption, PKCE, state,
  nonce, signature, issuer, audience, tenant and expiry. Includes cancellation,
  code replay, two concurrent tabs, tampered/expired/purpose-separated cookies,
  safe redirects, fail-closed configuration, logout origin/CSRF checks and blocked
  browser-storage handling. No corporate credentials are used by the tests.
- Existing authentication/welcome regression selection: **38/38 passed** across
  `access-v047`, `access-v048-sidebar`, `header-login-v049` and `signin-v099` through
  `signin-v106` tests.
- `npm run check:syntax`: no parse errors. `node --check` passes for every changed
  or new JavaScript server/client/test module.
- Live Microsoft OIDC discovery succeeds for the supplied tenant. The returned
  issuer matches; authorization, token and JWKS endpoints are present. This
  discovery-only request does not validate the application secret or user access.
- Cloud-browser inspection of the local preview: the welcome screen renders;
  clicking SSO reaches the server handler and shows the configuration message
  when secrets are absent. A direct project URL also stays on the welcome screen.
- `git diff --check`: passed.

## Configured sandbox deployment

- Both `NBDT_ENTRA_CLIENT_SECRET` and `NBDT_SESSION_SECRET` were saved as **Secret**
  variables for **Production** in the existing `nbdt-sand-box` Vercel project.
  Their values are not in source, archives or this report.
- The configured deployment reached **Ready**:
  `https://vercel.com/larency33-cmyks-projects/nbdt-sand-box/6huvQd1Gag5Rz5Yk3YssnfrRDvUR`.
  Its application source is commit `0b3213dfc145052913b6e6a80317eb2118db22d0`.
- On the public `https://nbdt-sand-box.vercel.app/` domain, selecting **Sign in
  with corporate SSO** successfully reached Microsoft's **Sign in to your account**
  page, with the supplied tenant/client IDs, root redirect URI, code flow and PKCE.
  The email/phone field and **Next** button were visibly present. No configuration
  or registration error was shown.
- Corporate credentials were not entered during this verification. The live
  token exchange, MFA, company access policies and authenticated return to the
  workspace still need the user's interactive sign-in. Signed-token tests above
  verify the callback/session logic separately.

## Existing general-suite failures

Before adding the final storage regression test, the full suite produced
**698 passed / 23 failed / 721 total**. Running the unchanged v0.6.127 source
with the same installed dependencies produced **675 passed / 23 failed / 698 total**.
The failing test names are identical; no new failures were introduced.
The failures are older source/CSS assertions about superseded Registry, Tracker,
Guide and Overview layouts. They are outside the SSO change.

The production build retains existing warnings about the old `.nb-status-n/a`
CSS selector and large application chunks. Neither blocks the build.

## Verification limits and deployment prerequisite

- The standalone Playwright browser contract suite is included as `npm run
  smoke:sso`, but could not run here: the available `/usr/bin/chromium` launcher
  has no underlying browser binary. Cloud-browser checks above were performed
  instead. The full success/logout UI fixture is not claimed as executed.
- The initial live Microsoft authorization redirect is verified as described
  above; the complete corporate round trip still requires the user's interactive
  Microsoft sign-in/MFA. No real secret values are committed or placed in the
  archives. See `SSO_SETUP.md` for repeatable deployment instructions.
- Existing storage and POC administrator roles remain browser-local. This release
  adds corporate authentication; it does not migrate shared data or implement
  corporate administrator role management.
