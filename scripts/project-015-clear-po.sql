-- UIPL-2026-015: PO number not known yet - clear I8-21600773 from the project, invoice UI/SL/25-26/6 and purchases 038 / 029.
UPDATE docs SET data = json_set(json_remove(data,'$.poNumber'),'$.notes','PO number to be added'), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE col='projects' AND id='delu-peak-service-i8-21600773';
UPDATE docs SET data = json_set(data,'$.poNumber',''), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE (col='finance_invoices' AND json_extract(data,'$.invoiceNumber')='UI/SL/25-26/6') OR (col='finance_vouchers' AND json_extract(data,'$.voucherNumber') IN ('UIPL/PUR/25-26/038','UIPL/PUR/25-26/029'));
INSERT INTO colstamp (col, u) VALUES ('projects', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
INSERT INTO colstamp (col, u) VALUES ('finance_vouchers', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
