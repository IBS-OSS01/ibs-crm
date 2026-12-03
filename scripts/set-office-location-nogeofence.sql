-- Head Office - World Trade Center, Kharadi: office-assigned staff work off-site often, so punches there
-- should never be blocked by distance or weak GPS (HR still sees where they actually punched from).
UPDATE docs
SET data = json_set(data, '$.noGeofence', json('true')),
    v = v + 1,
    u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col = 'hr_locations' AND id = '41H4wqRSMRcV9xFjncWl';

INSERT INTO colstamp (col, u) VALUES ('hr_locations', CAST(strftime('%s','now') AS INTEGER) * 1000)
ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
