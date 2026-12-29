-- One row per owner and tenant: when the list was sent, and what came back. Not the file, and not the comments.
create table access_reviews (
  tenant_id uuid not null references tenants on delete cascade,
  owner text not null,
  owner_name text not null,
  sent_at timestamptz,
  due_date date,
  answered_at timestamptz,
  remove jsonb not null default '[]',
  keep int not null default 0,
  unclear int not null default 0,
  unanswered int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, owner)
);
grant select, insert, update, delete on access_reviews to lantern_app;
alter table access_reviews enable row level security;
create policy own on access_reviews using (tenant_id = lantern_tenant());
