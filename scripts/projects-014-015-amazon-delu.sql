-- UIPL-2026-014 DELU Spares (PO H5-18622846): invoice UI/SL/25-26/14 + purchase UIPL/PUR/25-26/057.
-- UIPL-2026-015 DELU Onsite Peak Service Support (PO I8-21600773): invoice UI/SL/25-26/6 + purchases UIPL/PUR/25-26/038 and /029.

INSERT INTO docs (col, id, data, v, u) VALUES ('projects', 'delu-spares-h5-18622846',
 json_object('projectNumber','UIPL-2026-014','projectName','DELU Spares','dealTitle','DELU Spares','company','UIPL','companyId','UIPL','customerId','GnOoAUUdzF49URGJNvx5','customerName','AMAZON TRANSPORTATION SERVICES PRIVATE LIMITED','status','active','poNumber','H5-18622846',
   'contractValue',(SELECT json_extract(data,'$.subTotal') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/14'),
   'notes','Customer PO H5-18622846','createdAt','2026-11-11T00:00:00.000Z','createdBy','admin-script'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'proj_delu-spares-h5-18622846',
 json('{"name":"UIPL-2026-014 – DELU Spares","code":"UIPL-2026-014","projectId":"delu-spares-h5-18622846","active":true,"createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;

INSERT INTO docs (col, id, data, v, u) VALUES ('projects', 'delu-peak-service-i8-21600773',
 json_object('projectNumber','UIPL-2026-015','projectName','DELU Onsite Peak Service Support','dealTitle','DELU Onsite Peak Service Support','company','UIPL','companyId','UIPL','customerId','GnOoAUUdzF49URGJNvx5','customerName','AMAZON TRANSPORTATION SERVICES PRIVATE LIMITED','status','active','poNumber','I8-21600773',
   'contractValue',(SELECT json_extract(data,'$.subTotal') FROM docs WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/6'),
   'notes','Customer PO I8-21600773','createdAt','2026-11-11T00:00:00.000Z','createdBy','admin-script'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'proj_delu-peak-service-i8-21600773',
 json('{"name":"UIPL-2026-015 – DELU Onsite Peak Service Support","code":"UIPL-2026-015","projectId":"delu-peak-service-i8-21600773","active":true,"createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_delu-spares-h5-18622846', '$.poNumber', 'H5-18622846',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_delu-spares-h5-18622846'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/14';
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_delu-spares-h5-18622846', '$.poNumber', 'H5-18622846',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_delu-spares-h5-18622846'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_vouchers' AND json_extract(data,'$.voucherNumber')='UIPL/PUR/25-26/057';
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_delu-peak-service-i8-21600773', '$.poNumber', 'I8-21600773',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_delu-peak-service-i8-21600773'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/6';
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_delu-peak-service-i8-21600773', '$.poNumber', 'I8-21600773',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_delu-peak-service-i8-21600773'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_vouchers' AND json_extract(data,'$.voucherNumber') IN ('UIPL/PUR/25-26/038','UIPL/PUR/25-26/029');
INSERT INTO colstamp (col, u) VALUES ('projects', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_cost_centres', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_vouchers', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
