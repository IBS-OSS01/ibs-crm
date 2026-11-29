-- Invoice UI/SL/26-27/21 (UIPL to Wayzim Technology, EOR salary+expense passthrough, Nov 2026) was created directly
-- in the ERP with the default 'draft' status and never updated. It's already in Zoho Books with status "paid" and
-- a matching amount/date, so this just brings the ERP's own record in line with reality.
UPDATE docs
SET data = json_set(data, '$.status', 'paid'),
    v = v + 1,
    u = CAST(strftime('%s','now') AS INTEGER)*1000
WHERE col = 'finance_invoices' AND id = '2SeohICkVhVZj4Y6XVfH';

INSERT INTO colstamp (col,u) VALUES ('finance_invoices', CAST(strftime('%s','now') AS INTEGER)*1000)
ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
