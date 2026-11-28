-- User instruction: enable Professional Tax for all employees by default.
-- Sets ptApplicable=true on every hr_employees record (state/override left as-is, so it falls back to
-- the company default PT state already set in company_settings, or the employee's own ptState/ptOverride if set).
UPDATE docs
SET data = json_set(data, '$.ptApplicable', json('true')),
    v = v + 1,
    u = CAST(strftime('%s','now') AS INTEGER)*1000
WHERE col = 'hr_employees';

INSERT INTO colstamp (col,u) VALUES ('hr_employees', CAST(strftime('%s','now') AS INTEGER)*1000)
ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
