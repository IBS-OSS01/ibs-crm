-- New project UIPL-2026-012 "Saidham Manpower Support" (Theorem Business Solution); invoices UI/SL/26-27/11 and /20 are booked to it.
INSERT INTO docs (col, id, data, v, u) VALUES ('projects', 'saidham-manpower-support',
 json_object('projectNumber','UIPL-2026-012','projectName','Saidham Manpower Support','dealTitle','Saidham Manpower Support','company','UIPL','companyId','UIPL',
   'customerId',(SELECT json_extract(data,'$.customerId') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/26-27/11'),
   'customerName',(SELECT json_extract(data,'$.billToName') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/26-27/11'),
   'status','active',
   'contractValue',(SELECT COALESCE(SUM(json_extract(data,'$.subTotal')),0) FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber') IN ('UI/SL/26-27/11','UI/SL/26-27/20')),
   'notes','Manpower support at Saidham for Theorem Business Solution','createdAt','2026-11-11T00:00:00.000Z','createdBy','admin-script'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'proj_saidham-manpower-support',
 json('{"name":"UIPL-2026-012 – Saidham Manpower Support","code":"UIPL-2026-012","projectId":"saidham-manpower-support","active":true,"createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_saidham-manpower-support',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_saidham-manpower-support'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber') IN ('UI/SL/26-27/11','UI/SL/26-27/20');
INSERT INTO colstamp (col, u) VALUES ('projects', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_cost_centres', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
