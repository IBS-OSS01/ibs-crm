-- New project UIPL-2026-013 "Additional Logistic Support" (Amazon PO H5-19271185); invoice UI/SL/25-26/15 is booked to it.
INSERT INTO docs (col, id, data, v, u) VALUES ('projects', 'additional-logistic-support',
 json_object('projectNumber','UIPL-2026-013','projectName','Additional Logistic Support','dealTitle','Additional Logistic Support','company','UIPL','companyId','UIPL',
   'customerId',(SELECT json_extract(data,'$.customerId') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/15'),
   'customerName',(SELECT json_extract(data,'$.billToName') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/15'),
   'status','active','poNumber','H5-19271185',
   'contractValue',(SELECT json_extract(data,'$.subTotal') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/15'),
   'notes','Customer PO H5-19271185','createdAt','2026-11-11T00:00:00.000Z','createdBy','admin-script'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'proj_additional-logistic-support',
 json('{"name":"UIPL-2026-013 – Additional Logistic Support","code":"UIPL-2026-013","projectId":"additional-logistic-support","active":true,"createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_additional-logistic-support', '$.poNumber', 'H5-19271185',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_additional-logistic-support'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/15';
INSERT INTO colstamp (col, u) VALUES ('projects', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_cost_centres', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
