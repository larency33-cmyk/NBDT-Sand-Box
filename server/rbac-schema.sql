CREATE TABLE IF NOT EXISTS nbdt_users (
 id text PRIMARY KEY, tenant_id uuid NOT NULL, object_id uuid NOT NULL,
 username text NOT NULL, name text NOT NULL, email text NOT NULL DEFAULT '',
 role text NOT NULL CHECK(role IN ('viewer','admin','super_admin')),
 enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 last_login_at timestamptz NOT NULL DEFAULT now(), last_session bigint,
 UNIQUE(tenant_id,object_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS nbdt_one_owner ON nbdt_users(tenant_id) WHERE role='super_admin';
CREATE TABLE IF NOT EXISTS nbdt_records (
 tenant_id uuid NOT NULL, key text NOT NULL, value jsonb NOT NULL,
 version bigint NOT NULL CHECK(version>0), PRIMARY KEY(tenant_id,key)
);
CREATE TABLE IF NOT EXISTS nbdt_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant_id uuid NOT NULL,
 actor_id text NOT NULL REFERENCES nbdt_users(id), action text NOT NULL,
 target text NOT NULL, before_value jsonb, after_value jsonb,
 at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS nbdt_audit_tenant_at ON nbdt_audit(tenant_id,at DESC);

-- Upgrade from staging v129: retire Editor as read-only Guest.
UPDATE nbdt_users SET role='viewer' WHERE role='editor';
ALTER TABLE nbdt_users DROP CONSTRAINT IF EXISTS nbdt_users_role_check;
ALTER TABLE nbdt_users ADD CONSTRAINT nbdt_users_role_check CHECK(role IN ('viewer','admin','super_admin'));
