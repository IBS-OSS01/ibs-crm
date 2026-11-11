-- SO-00002 (PO I8-21600773, invoice UI/SL/26-27/6) -> UIPL-2026-002; SO-00003 (PO PO25203152259) -> UIPL-2026-003.
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_Xw6rT6rlmF8QoG7qqROg',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_Xw6rT6rlmF8QoG7qqROg'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber') IN ('SO-00002','UI/SL/26-27/6');
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_Ht7gDFLenSECfAuJjaeu',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_Ht7gDFLenSECfAuJjaeu'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='SO-00003';
UPDATE docs SET data = json_set(data,'$.poNumber','I8-21600773'), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE col='projects' AND id='Xw6rT6rlmF8QoG7qqROg' AND json_extract(data,'$.poNumber') IS NULL;
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('projects', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
