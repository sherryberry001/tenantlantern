-- IDs and earlier values, so that a change can be put back after the evidence is gone. Empty for changes saved earlier.
alter table change_log add column undo jsonb;
