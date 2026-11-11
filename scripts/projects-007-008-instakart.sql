-- UIPL-2026-007 (PO26203150693, Medchal Linear Sorter 2 Year additional spare): UI/SL/26-27/13 and SO-00006.
-- UIPL-2026-008 (PO25203113234, Medchal Linear Sorter 1st Year): UI/SL/25-26/12, 18, 22 and 26-27/3 (their PO number is corrected).
INSERT INTO docs (col, id, data, v, u) VALUES ('projects', 'cmc-medchal-spare-2y',
 json_object('projectNumber','UIPL-2026-007','projectName','CMC - Medchal Linear Sorter 2 Year additional Spare','dealTitle','CMC - Medchal Linear Sorter 2 Year additional Spare','company','UIPL','companyId','UIPL',
   'customerId',(SELECT json_extract(data,'$.customerId') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/26-27/13'),
   'customerName','INSTAKART SERVICES PRIVATE LIMITED','status','active','poNumber','PO26203150693',
   'contractValue',(SELECT json_extract(data,'$.subTotal') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='SO-00006'),
   'notes','Customer PO PO26203150693','createdAt','2026-11-11T00:00:00.000Z','createdBy','admin-script'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
INSERT INTO docs (col, id, data, v, u) VALUES ('projects', 'cmc-medchal-1y',
 json_object('projectNumber','UIPL-2026-008','projectName','CMC - Medchal Linear Sorter 1st Year','dealTitle','CMC - Medchal Linear Sorter 1st Year','company','UIPL','companyId','UIPL',
   'customerId',(SELECT json_extract(data,'$.customerId') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/12'),
   'customerName','INSTAKART SERVICES PRIVATE LIMITED','status','active','poNumber','PO25203113234',
   'contractValue',(SELECT COALESCE(SUM(json_extract(data,'$.subTotal')),0) FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber') IN ('UI/SL/25-26/12','UI/SL/25-26/18','UI/SL/25-26/22','UI/SL/26-27/3')),
   'notes','Customer PO PO25203113234','createdAt','2026-11-11T00:00:00.000Z','createdBy','admin-script'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'proj_cmc-medchal-spare-2y',
 json('{"name":"UIPL-2026-007 – CMC - Medchal Linear Sorter 2 Year additional Spare","code":"UIPL-2026-007","projectId":"cmc-medchal-spare-2y","active":true,"createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'proj_cmc-medchal-1y',
 json('{"name":"UIPL-2026-008 – CMC - Medchal Linear Sorter 1st Year","code":"UIPL-2026-008","projectId":"cmc-medchal-1y","active":true,"createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_cmc-medchal-spare-2y',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_cmc-medchal-spare-2y'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber') IN ('UI/SL/26-27/13','SO-00006');
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_cmc-medchal-1y', '$.poNumber', 'PO25203113234',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_cmc-medchal-1y'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber') IN ('UI/SL/25-26/12','UI/SL/25-26/18','UI/SL/25-26/22','UI/SL/26-27/3');
INSERT INTO colstamp (col, u) VALUES ('projects', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_cost_centres', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
