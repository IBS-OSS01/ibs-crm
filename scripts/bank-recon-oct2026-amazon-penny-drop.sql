-- User confirmed: the Rs 1 NEFT credit from Amazon Seller Services on 6 Oct 2026 was their bank-account
-- verification penny-drop, not a real trade transaction. Booked to Rounding Off Income (4950) as immaterial.
INSERT INTO docs (col,id,data,v,u) VALUES ('finance_vouchers','zBankRcpt06OctAmzn001','{"tdsReceivable":{"applicable":false},"bankAccountCode":"1100","voucherType":"receipt","revision":1,"narration":"NEFT Cr-HSBC0560002-AMAZON SELLER SERVICES PR-UDISHTHA INNOVATIONS PRIV-HSBCN27994075747 (account verification penny drop)","partyAmount":0,"date":"2026-10-06","company":"UIPL","createdBy":"59DQfwYZpqgimYtZSVsl8OEHKEJ2","createdByName":"Sandeep Kharbanda","amount":1,"bankAmountInr":null,"fxRate":1,"accountLines":[{"description":"Amazon Seller Services account verification (penny drop), immaterial","accountCode":"4950","amount":1}],"bankAccountId":"bMRQT7XKcmLlIIXxWElt","bankStatementLine":"rf2K6TonJ8jYvabTFOul","createdAt":"2026-11-29T00:00:00.000Z","voucherNumber":"UIPL/RCT/26-27/064","onAccountFc":0,"allocations":[],"fy":"26-27","refNumber":"","status":"active","currency":"INR"}',1,CAST(strftime('%s','now') AS INTEGER)*1000);

UPDATE docs SET data=json_set(data,'$.next',65), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='finance_counters' AND id='UIPL_receipt_26-27';

UPDATE docs SET data=json_set(data,'$.matchedKey','receipt:zBankRcpt06OctAmzn001|1|0|1','$.matchedAt','2026-11-29T00:00:00.000Z'), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000
WHERE col='finance_bank_statement_lines' AND id='rf2K6TonJ8jYvabTFOul';

INSERT INTO colstamp (col,u) VALUES ('finance_vouchers',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
INSERT INTO colstamp (col,u) VALUES ('finance_counters',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
INSERT INTO colstamp (col,u) VALUES ('finance_bank_statement_lines',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
