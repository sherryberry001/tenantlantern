-- What could not be compared with the assessment before. Null when nothing was compared, so that a report never calls it "no changes".
alter table assessments add column change_gaps jsonb;
update assessments a set change_gaps = '["An older version of Lantern did not save what could not be compared."]'
  where exists (select from change_log c where c.tenant_id = a.tenant_id and c.seen_at = a.assessed_at);
