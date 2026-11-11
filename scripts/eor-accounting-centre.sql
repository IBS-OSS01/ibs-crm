-- New non-project accounting cost centre CC-2026-001 holds Wayzim EOR pass-through (salary / expenses, ledger 2160).
-- Project UIPL-2026-006 keeps only the administration fee. 006 is flagged eorFee; the accounting centre carries eor.
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'acc_eor-passthrough',
 json('{"name":"CC-2026-001 – Wayzim EOR pass-through (salary & expenses)","code":"CC-2026-001","active":true,"eor":true,"accounting":true,"createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000)
ON CONFLICT(col, id) DO NOTHING;
UPDATE docs SET data = json_set(json_remove(data, '$.eor'), '$.eorFee', json('true')), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE col='finance_cost_centres' AND id='proj_wayzim-eor';
-- invoices: pass-through lines + 2160 split -> accounting centre; every other line + 4000 split + document -> project 006
UPDATE docs SET data = (
  SELECT json_set(docs.data,
    '$.items', (SELECT json_group_array(json(CASE WHEN json_extract(i.value,'$.eorCategory') IS NOT NULL AND json_extract(i.value,'$.eorCategory') <> '' THEN json_set(i.value,'$.costCentreId','acc_eor-passthrough') ELSE json_set(i.value,'$.costCentreId','proj_wayzim-eor') END)) FROM json_each(json_extract(docs.data,'$.items')) i),
    '$.revenueSplit', (SELECT json_group_array(json(json_set(s.value,'$.costCentreId', CASE WHEN json_extract(s.value,'$.accountCode')='2160' THEN 'acc_eor-passthrough' ELSE 'proj_wayzim-eor' END))) FROM json_each(json_extract(docs.data,'$.revenueSplit')) s),
    '$.costCentreId', 'proj_wayzim-eor')
 ), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceType')='TI' AND data LIKE '%UIPL-2026-006 Wayzim EOR%' AND json_extract(data,'$.revenueSplit') IS NOT NULL;
INSERT INTO colstamp (col, u) VALUES ('finance_cost_centres', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
