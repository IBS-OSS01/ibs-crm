-- PO I8-20956705 is project UIPL-2026-001: SO-00001 and its invoices UI/SL/26-27/5 and /14 are all booked to it.
-- (26-27/5 had been tagged to UIPL-2026-002, which belongs to PO I8-21600773.)
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_r1MgMctYIQxkBONBybzm',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_r1MgMctYIQxkBONBybzm'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber') IN ('SO-00001','UI/SL/26-27/5','UI/SL/26-27/14');
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
