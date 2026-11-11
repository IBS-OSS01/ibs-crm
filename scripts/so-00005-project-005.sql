-- SO-00005 (PO PO26203139200) -> UIPL-2026-005.
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_ZrpG97dp0QvMPJBO6g7r',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_ZrpG97dp0QvMPJBO6g7r'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='SO-00005';
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
