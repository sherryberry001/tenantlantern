-- The accounts behind the names, so that a message can be written to them. Empty for apps and for changes saved earlier.
alter table change_log add column by_ids jsonb not null default '[]';
