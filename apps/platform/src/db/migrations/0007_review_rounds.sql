-- Who was on the list when the owner answered, as ids. Null for older answers, so that nobody is called new without a list to compare with.
alter table access_reviews add column listed jsonb;
-- Earlier answers from the same owner. The current round is in access_reviews.
create table access_review_rounds (
  tenant_id uuid not null references tenants on delete cascade,
  owner text not null,
  owner_name text not null,
  sent_at timestamptz,
  due_date date,
  answered_at timestamptz not null,
  remove jsonb not null default '[]',
  keep int not null default 0,
  unclear int not null default 0,
  unanswered int not null default 0,
  listed jsonb,
  primary key (tenant_id, owner, answered_at)
);
grant select, insert, update, delete on access_review_rounds to lantern_app;
alter table access_review_rounds enable row level security;
create policy own on access_review_rounds using (tenant_id = lantern_tenant());
