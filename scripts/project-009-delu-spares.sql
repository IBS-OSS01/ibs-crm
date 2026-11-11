-- New project UIPL-2026-009 "DELU Spares" (Amazon PO H5-19470787); invoice UI/SL/25-26/17 is booked to it.
INSERT INTO docs (col, id, data, v, u) VALUES ('projects', 'delu-spares-h5-19470787',
 json('{"projectNumber":"UIPL-2026-009","projectName":"DELU Spares","dealTitle":"DELU Spares","company":"UIPL","companyId":"UIPL","customerId":"GnOoAUUdzF49URGJNvx5","customerName":"AMAZON TRANSPORTATION SERVICES PRIVATE LIMITED","status":"active","contractValue":134772,"poNumber":"H5-19470787","notes":"Customer PO H5-19470787","createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'proj_delu-spares-h5-19470787',
 json('{"name":"UIPL-2026-009 – DELU Spares","code":"UIPL-2026-009","projectId":"delu-spares-h5-19470787","active":true,"createdAt":"2026-11-11T00:00:00.000Z","createdBy":"admin-script"}'),
 1, CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col, id) DO NOTHING;
UPDATE docs SET data = json_set(data, '$.costCentreId', 'proj_delu-spares-h5-19470787', '$.poNumber', 'H5-19470787',
   '$.items', (SELECT json_group_array(json(json_set(i.value, '$.costCentreId', 'proj_delu-spares-h5-19470787'))) FROM json_each(json_extract(docs.data,'$.items')) i)),
 v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col='finance_invoices' AND id='Om7QJRwGtgC4C9wqUBlr' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/17';
INSERT INTO colstamp (col, u) VALUES ('projects', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_cost_centres', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
