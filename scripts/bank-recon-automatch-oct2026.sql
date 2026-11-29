-- Auto-matched using the app's own bookEntries/autoMatch logic (src/apps/finance/utils/bankRecon.js), same as
-- clicking "Auto-match" on Finance > Bank Reconciliation for the UIPL bank account. Both are within the 7-10 day
-- window and exact amount matches to an existing payment voucher.
UPDATE docs SET data=json_set(data,'$.matchedKey','payment:iTwZyNrX2f598AhrQQJz|0|177407|1','$.matchedAt','2026-11-29T00:00:00.000Z'), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000
WHERE col='finance_bank_statement_lines' AND id='AWFohN8z2wEPcGFLxXnE';

UPDATE docs SET data=json_set(data,'$.matchedKey','payment:1ti7HBnGYurX1oUSg4VB|0|460200|1','$.matchedAt','2026-11-29T00:00:00.000Z'), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000
WHERE col='finance_bank_statement_lines' AND id='6B02wx9KugTOaC0FjhQe';

INSERT INTO colstamp (col,u) VALUES ('finance_bank_statement_lines',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
