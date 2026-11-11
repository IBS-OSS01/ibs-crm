-- SO-00007 (Wayzim, linked to invoice UI/SL/26-27/18) -> UIPL-2026-010.
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_wayzim-goods-supply',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_wayzim-goods-supply'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='SO-00007';
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
