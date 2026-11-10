-- Wayzim EOR project (10 Nov 2026): UIPL provides employees to Wayzim under an EOR contract, 1 Apr 2026 - 31 Mar 2028.
-- Project register entry + its Finance cost centre (id proj_<projectId>), so payroll can be charged to it.
INSERT INTO docs (col, id, data, v, u) VALUES ('projects', 'wayzim-eor',
 '{"projectNumber":"UIPL-2026-006","projectName":"Wayzim EOR","dealTitle":"Wayzim EOR","company":"UIPL","companyId":"UIPL","customerId":"c4KN8dWS8OOH9DWhRv6E","customerName":"Wayzim Technology Co.,Ltd.","status":"active","contractValue":0,"startDate":"2026-04-01","endDate":"2028-03-31","contractStart":"2026-04-01","contractEnd":"2028-03-31","notes":"Employer-of-record contract with Wayzim, valid 1 Apr 2026 to 31 Mar 2028. UIPL employs the staff; their cost is recharged to Wayzim.","createdAt":"2026-11-10T00:00:00.000Z","createdBy":"admin-script"}',
 1, CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT INTO docs (col, id, data, v, u) VALUES ('finance_cost_centres', 'proj_wayzim-eor',
 '{"name":"UIPL-2026-006 – Wayzim EOR","code":"UIPL-2026-006","projectId":"wayzim-eor","active":true,"createdAt":"2026-11-10T00:00:00.000Z","createdBy":"admin-script"}',
 1, CAST(strftime('%s','now') AS INTEGER) * 1000);
INSERT INTO colstamp (col, u) VALUES ('projects', CAST(strftime('%s','now') AS INTEGER) * 1000)
  ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_cost_centres', CAST(strftime('%s','now') AS INTEGER) * 1000)
  ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
