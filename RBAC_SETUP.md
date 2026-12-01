# Corporate RBAC v0.6.129 — staging only

Do not deploy to the live sandbox until database provisioning, migration and verification are complete.

## Server configuration

1. Provision a company-approved PostgreSQL database and apply server/rbac-schema.sql. Give the app runtime a restricted account with SELECT, INSERT, UPDATE on users and records; SELECT and INSERT on audit, and usage on its identity sequence. No DELETE or UPDATE on audit. Require verified TLS and use a database connection pool appropriate for serverless deployments.
2. In Vercel server-only environment variables set NBDT_DATABASE_URL, NBDT_SUPER_ADMIN_OID (the intended employee's Entra **user Object ID**, not the application/client ID), and NBDT_SUPER_ADMIN_EMAIL (that employee's corporate sign-in UPN). Do not commit the UPN, credentials or secrets to this public repository. Existing Entra and session settings remain unchanged.
3. Before any deployment, back up current local IndexedDB records. There is NO automatic import or deletion of demo data. Export existing records in the browser running the old sandbox, review the export for sensitive information, and migrate approved project data, project list, assignment roster and user-projects to nbdt_records with the configured tenant ID and version 1. Never import POC accounts/passwords or local authentication flags. The records use JSONB and the original storage keys. Existing project list and assignment data should be seeded before allowing users into the workspace. If records are absent the legacy workspace can display bundled demo defaults; do not treat these as shared data.

## Access behavior

- Sign out and sign back in through Entra after deployment. Old SSO cookies without a verified object ID are not accepted by the new workspace API.
- The configured Entra tenant + user Object ID determines the owner. The UPN is checked during initial registration; an email match alone never grants owner rights.
- New corporate users register as Viewer on their first authenticated workspace request. Only the protected owner can assign Admin, Editor or Viewer, suspend/restore users and inspect audit.
- The server checks the current database role on each API request. User Management displays last login and the latest 100 audit events. Full old/new values are stored server-side. The client also refreshes role state on focus and every 60 seconds.
- Shared record writes require an authenticated cookie, same-origin CSRF header, role permission, and matching record version. A stale record is rejected rather than overwritten.
- Editor can change tracker data and allowed system checks, but cannot create or remove systems or alter protected definitions. Admin can edit system data, assignments and reports. The owner manages project-level configuration.

## Before live use

Run the build and policy tests. Perform a real Entra login after the app assignment is granted, and test owner, admin, editor, viewer and suspended accounts with separate browsers. Exercise direct API calls, cross-origin rejection, stale-version conflicts, simultaneous writes, role changes during active sessions, guide checks and all tracker paths. The old project creation/copy/rename/delete flows, initial data migration, editor-specific guide controls and legacy storage paths still require integration validation and refinement; this branch is a staging candidate, not an approved production release. The role API does not revoke a Microsoft session when Entra assignment is removed: configure and test a corporate revocation policy as part of production hardening.
