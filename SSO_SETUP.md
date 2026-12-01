# NBDT Hub: Microsoft Entra SSO on Vercel

## Sandbox configuration

The existing **New Build Deployment Site - Dev** registration is used. Its Web
redirect URI stays `https://nbdt-sand-box.vercel.app/`, including the root slash.
The application's display name does not affect the flow.

In the existing Vercel sandbox project, open **Settings → Environment Variables**.
Add the following as sensitive **server/runtime** variables to the environment
that serves the sandbox domain (normally **Production**, even though the Entra
registration is named **Dev**). The names must not start with `VITE_`.

| Variable | Value |
| --- | --- |
| `NBDT_ENTRA_CLIENT_SECRET` | The **Secret Value** for the **Dev** registration supplied by IT. Use Value, not Secret ID. |
| `NBDT_SESSION_SECRET` | A new random value of at least 32 bytes; generate with the command below. Keep it stable between deployments. |

Generate the session key locally, then paste it directly into Vercel:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

These non-secret sandbox defaults are already in the server configuration; set
them explicitly only when overriding them for a different deployment:

| Variable | Sandbox default |
| --- | --- |
| `NBDT_ENTRA_TENANT_ID` | `1caa43b8-bf09-48b6-9b3c-bd5a56fec019` |
| `NBDT_ENTRA_CLIENT_ID` | `657eaf57-45ac-4e5f-b147-c94c2f07a0f3` |
| `NBDT_AUTH_URL` | `https://nbdt-sand-box.vercel.app` (origin only, without a path) |
| `NBDT_SESSION_MAX_AGE_SECONDS` | `28800` (maximum; also capped by Microsoft ID token expiry) |

Redeploy after saving the environment variables. Vercel variables are applied to
new deployments; changing them does not configure an already-running deployment.
The screenshot supplied by IT gives the Dev secret's expiration as **30 May 2027**.
Update the Vercel value and redeploy when IT rotates it. Real secrets are absent
from both the source repository and the delivery archives.

## Test on the sandbox domain

1. Open `https://nbdt-sand-box.vercel.app/` in a private browser window.
2. Select **Sign in with corporate SSO**. The browser navigates to Microsoft's
   account selection/sign-in page in the same tab, so popup blocking is avoided.
3. Use your corporate account and complete any MFA or company access checks.
   An existing Microsoft session can avoid asking for the password again.
4. Microsoft returns to the registered root URI. The server validates the code,
   token signature, issuer, audience, tenant, state, nonce and expiration, then
   returns to the original NBDT page.
5. The sidebar displays the corporate identity. The existing **Sign in** action
   opens the separate local POC administrator form. SSO starts with viewer rights.
6. Refresh and follow a direct project link: a valid server session restores entry.
7. Select **Sign out**: the app cookie is cleared and the welcome page returns.
   Other Microsoft apps remain signed in. Existing local project records remain.

Do not use a Vercel preview hostname for the corporate test. Login from a preview
hostname moves to the canonical registered sandbox domain before creating the
transaction cookie.

## Endpoints and hosting

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/auth/login` | GET | Start Microsoft Authorization Code + PKCE, with a 10-minute encrypted transaction cookie. |
| `/` with `code` or `error` query parameter | GET | Vercel rewrite to the callback, preserving the registered root redirect URI. |
| `/api/auth/callback` | GET | Validate the response, consume the transaction, issue the app session and restore the safe local return path. |
| `/api/auth/session` | GET | Return verified display identity/expiry, or unauthenticated status. Never return OAuth tokens. |
| `/api/auth/logout` | POST | Same-origin, CSRF-protected app sign-out. |

Cookies use HttpOnly, Secure and SameSite=Lax on HTTPS. Production cookie names
have a `__Host-` prefix; tokens/secrets are never stored in browser web storage.
API responses are not cacheable. Local welcome/POC flags cannot authorize entry.
The browser rechecks its session every minute and on focus/visibility changes,
and locks the workspace at its known expiry.

The current application remains a browser-local POC (`LOCAL_UI_MODE = true`).
This change authenticates corporate users; shared data storage and server-managed
administrator permissions are separate work. Every future shared data API must
verify the server session and its own authorization before reading or writing.
The existing local administrator accounts are not Entra roles.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| “Corporate sign-in is not configured…” | Both secret variables exist in the Vercel environment serving the sandbox, then redeploy. |
| `AADSTS50011` | The registration and request both use exactly `https://nbdt-sand-box.vercel.app/` as a **Web** redirect URI. |
| Microsoft reports approval/access required | IT should check enterprise-app assignments, consent and company access policies for the account. |
| Sign-in returns a generic failure | Check the Dev **Secret Value**, its expiry, tenant/client IDs, Vercel configuration and Entra sign-in logs. Do not copy tokens or secrets into logs/screenshots. |
| Expired or unverifiable request | Restart using the SSO button; allow first-party cookies and finish within 10 minutes. |
| Session ends after deployment | Check whether `NBDT_SESSION_SECRET`, client/tenant configuration or the canonical origin changed. |

Local development uses the same server handlers via the Vite API plugin. For a real
Microsoft round trip on localhost, set the server variables in ignored `.env.local`,
set `NBDT_AUTH_URL` to that exact local origin, and have IT register the corresponding
root **Web** redirect URI. No localhost registration is needed for the automated
signed-token tests.

## Verification commands

```sh
npm install --package-lock=false
npm run build
npm run test:sso
```

For UI contract tests, first start the existing local preview/dev server, then run:

```sh
NBDT_TEST_ORIGIN=http://127.0.0.1:4173 npm run smoke:sso
```

Use an installed Playwright Chromium, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`
to an existing Chromium executable on your machine.

Browser tests mock only the HTTP session responses. The server tests separately
exercise signed ID tokens, JWKS verification and code redemption without using a
corporate account. A completed corporate sign-in still requires a deployed,
configured sandbox and the user's interactive Microsoft sign-in.

## Production environment

For the future production site, set its own Entra **Prod** client ID/secret,
canonical origin and matching registered root **Web** redirect URI. Use a distinct
session key. The sandbox defaults must not be used for the production registration.

## Root callback fallback (v0.6.130)
If the registered root redirect URL is served as static HTML before Vercel's query rewrite, the browser entry point forwards the original query to `/api/auth/callback` using same-origin `location.replace` before starting the React session gate. The server still validates state, nonce, PKCE, signed identity and the tenant and redeems against the original registered root redirect URI. No Entra configuration changes are required. The callback never grants entry based on a client flag. If the callback is misrouted to HTML too, the client displays a callback-unavailable error instead of repeating the navigation. Do not copy real authorization codes to tickets or logs.
