-- User instruction: delete purchase voucher UIPL/PUR/26-27/060 (Wayzim Technology co ltd, Medchal CMC maintenance,
-- zoho-import WAYZ-05012026IN-01) - not currently being paid and not actually booked in Zoho.
DELETE FROM docs WHERE col='finance_vouchers' AND id='J6KSjNloSsImyOAqa1RE';

-- User confirmed: October's combined payroll voucher UIPL/PRL/26-27/001 duplicates the 16 per-employee detailed
-- journals (ZB-JV-519 to 534) built later this session - same gross/PF/net-pay/TDS totals posted twice.
-- The detailed journals are the intended replacement (match Apr/May style); delete the stale combined posting.
-- Note: Finance's PF/ESIC compliance report reads payroll.pfPayable specifically off voucherType='payroll' docs,
-- so October's PF will show 0 there afterwards even though account 2610's ledger balance stays correct.
DELETE FROM docs WHERE col='finance_vouchers' AND id='zNuUe1araclzLsnrRlK9';

INSERT INTO colstamp (col,u) VALUES ('finance_vouchers',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
