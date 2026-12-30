-- One row per change that an assessment found, so that it can be looked up and answered after the evidence is gone.
create table change_log (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references tenants on delete cascade,
  seen_at timestamptz not null,
  since timestamptz not null,
  priority text not null,
  what text not null,
  who text not null,
  detail text not null,
  page text,
  start text,
  log_read boolean not null default false,
  by_name text,
  by_at timestamptz,
  answer text check (answer in ('expected', 'look', 'settled')),
  answered_by text,
  answered_at timestamptz,
  note text not null default ''
);
create index change_log_seen on change_log (tenant_id, seen_at desc);
grant select, insert, update, delete on change_log to lantern_app;
alter table change_log enable row level security;
create policy own on change_log using (tenant_id = lantern_tenant());
