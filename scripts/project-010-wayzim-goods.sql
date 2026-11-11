-- New project UIPL-2026-010 "Wayzim Goods Supply": goods bought by UIPL and re-billed to Wayzim.
-- Sales UI/SL/26-27/9 and /18, purchases UIPL/PUR/26-27/045 and /050 are booked to it.
INSERT INTO docs (col, id, data, v, u) VALUES ('projects', 'wayzim-goods-supply',
 json_object('projectNumber','UIPL-2026-010','projectName','Wayzim Goods Supply','dealTitle','Wayzim Goods Supply','company','UIPL','companyId','UIPL','customerId','c4KN8dWS8OOH9DWhRv6E','customerName','Wayzim Technology Co.,Ltd.','status','active',
   'contractValue',(SELECT COALESCE(SUM(json_extract(data,'$.subTotal')),0) FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber') IN ('UI/SL/26-27/9','UI/SL/26-27/18')),
   'notes','Goods purchased by UIPL and billed back to Wayzim (pipes, electrical items); purchases are booked to the same project.','createdAt','2026-11-11T00:00:00.000Z','createdBy','admin-script'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'proj_wayzim-goods-supply',
 json('{"name":"UIPL-2026-010 – Wayzim Goods Supply","code":"UIPL-2026-010","projectId":"wayzim-goods-supply","active":true,"createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_wayzim-goods-supply',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_wayzim-goods-supply'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE (col='finance_invoices' AND json_extract(data,'$.invoiceNumber') IN ('UI/SL/26-27/9','UI/SL/26-27/18'))
   OR (col='finance_vouchers' AND json_extract(data,'$.voucherNumber') IN ('UIPL/PUR/26-27/045','UIPL/PUR/26-27/050'));
INSERT INTO colstamp (col, u) VALUES ('projects', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_cost_centres', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_vouchers', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
