-- Tenant isolation is enforced here as well as in the application.
-- Request code runs as guardian_app, which owns nothing and cannot bypass row level security.
do $$ begin
  if not exists (select from pg_roles where rolname = 'guardian_app') then create role guardian_app nologin; end if;
end $$;
do $$ begin execute format('grant guardian_app to %I', current_user); exception when others then null; end $$;

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  settings jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create table users (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces on delete cascade,
  entra_tenant_id uuid,
  entra_object_id uuid,
  name text not null,
  email text not null,
  role text not null check (role in ('owner', 'admin', 'analyst', 'viewer')),
  created_at timestamptz not null default now(),
  unique (entra_tenant_id, entra_object_id)
);
create table tenants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces on delete cascade,
  name text not null,
  domain text not null,
  entra_tenant_id uuid,
  mode text not null check (mode in ('demo', 'live')),
  settings jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (workspace_id, entra_tenant_id),
  check (mode = 'demo' or entra_tenant_id is not null)
);
create table tenant_access (
  workspace_id uuid not null references workspaces on delete cascade,
  tenant_id uuid not null references tenants on delete cascade,
  user_id uuid not null references users on delete cascade,
  primary key (tenant_id, user_id)
);
create table assessments (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants on delete cascade,
  trigger text not null check (trigger in ('manual', 'scheduled', 'seed')),
  engine_version text not null,
  scores jsonb not null,
  dataset_status jsonb not null,
  datasets jsonb,
  assessed_at timestamptz not null
);
create index on assessments (tenant_id, assessed_at desc);
create table results (
  tenant_id uuid not null references tenants on delete cascade,
  assessment_id uuid not null references assessments on delete cascade,
  control_id text not null,
  status text not null check (status in ('PASS', 'FAIL', 'WARNING', 'NOT_APPLICABLE', 'UNKNOWN', 'ERROR')),
  summary text not null,
  evidence jsonb not null,
  affected jsonb not null,
  primary key (assessment_id, control_id)
);
create index on results (tenant_id, control_id);
create table remediation (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants on delete cascade,
  control_id text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'awaiting_approval', 'approved', 'resolved', 'risk_accepted', 'false_positive')),
  assignee_id uuid references users on delete set null,
  due_date date,
  requested_by uuid references users on delete set null,
  accepted_until date,
  updated_at timestamptz not null default now(),
  unique (tenant_id, control_id)
);
create table remediation_events (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references tenants on delete cascade,
  control_id text not null,
  actor text not null,
  kind text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create index on remediation_events (tenant_id, control_id, id desc);
create table notifications (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references tenants on delete cascade,
  kind text not null,
  title text not null,
  body text not null,
  href text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications (tenant_id, id desc);
create table schedules (
  tenant_id uuid primary key references tenants on delete cascade,
  cadence text not null check (cadence in ('daily', 'weekly', 'monthly')),
  enabled boolean not null default true,
  next_run_at timestamptz not null,
  last_run_at timestamptz
);
create table jobs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants on delete cascade,
  trigger text not null check (trigger in ('manual', 'scheduled')),
  status text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed')),
  progress int not null default 0,
  attempts int not null default 0,
  max_attempts int not null default 3,
  error text,
  assessment_id uuid references assessments on delete set null,
  run_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  heartbeat_at timestamptz,
  finished_at timestamptz
);
create index on jobs (status, run_at);
create unique index one_active_job_per_tenant on jobs (tenant_id) where status in ('queued', 'running');
create table audit_log (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces on delete cascade,
  tenant_id uuid references tenants on delete set null,
  actor text not null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index on audit_log (workspace_id, tenant_id, id desc);
-- Single-use values for OAuth state. Used only by the sign-in code, never by request code.
create table login_states (
  state_hash text primary key,
  payload jsonb not null,
  expires_at timestamptz not null
);

grant usage on schema public to guardian_app;
grant select, insert, update, delete on workspaces, users, tenants, tenant_access, assessments, results, remediation, remediation_events, notifications, schedules, jobs to guardian_app;
grant select, insert on audit_log to guardian_app;
grant usage on all sequences in schema public to guardian_app;

create function guardian_workspace() returns uuid language sql stable as $$ select nullif(current_setting('app.workspace_id', true), '')::uuid $$;
create function guardian_tenant() returns uuid language sql stable as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

alter table workspaces enable row level security;
create policy own on workspaces using (id = guardian_workspace());
do $$ declare t text; begin
  foreach t in array array['users', 'tenants', 'tenant_access'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own on %I using (workspace_id = guardian_workspace())', t);
  end loop;
  foreach t in array array['assessments', 'results', 'remediation', 'remediation_events', 'notifications', 'schedules', 'jobs'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own on %I using (tenant_id = guardian_tenant())', t);
  end loop;
end $$;
alter table audit_log enable row level security;
create policy own on audit_log using (workspace_id = guardian_workspace() and tenant_id is not distinct from guardian_tenant());
alter table login_states enable row level security;
