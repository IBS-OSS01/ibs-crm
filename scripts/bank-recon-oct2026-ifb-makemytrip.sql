-- User confirmed: this Rs 86,409 debit (10 Oct 2026, "NET-TPT-SANDEEP KHARBANDA-IFB") was a MakeMyTrip flight
-- booking (MakeMyTrip in turn pays the airline) paid via Sandeep Kharbanda's channel, same category as the
-- separate Rs 97,453 MakeMyTrip line that day.
INSERT INTO docs (col,id,data,v,u) VALUES ('finance_vouchers','zBankPay10OctIfbMmt01','{"narration":"NET-TPT-SANDEEP KHARBANDA-IFB -066452000001865 (MakeMyTrip flight booking, paid to airline)","accountLines":[{"description":"Travel Expense - MakeMyTrip flight booking","amount":86409,"accountCode":"5125"}],"createdBy":"59DQfwYZpqgimYtZSVsl8OEHKEJ2","company":"UIPL","status":"active","tds":{"applicable":false},"allocations":[],"date":"2026-10-10","bankAccountCode":"1100","amount":86409,"createdAt":"2026-11-29T00:00:00.000Z","currency":"INR","voucherType":"payment","partyAmount":0,"createdByName":"Sandeep Kharbanda","bankAccountId":"bMRQT7XKcmLlIIXxWElt","bankStatementLine":"aCMUZ1nUX7h6KsGaRZAC","voucherNumber":"UIPL/PAY/26-27/158","onAccountFc":0,"bankAmountInr":null,"fxRate":1,"fy":"26-27","refNumber":"","revision":1}',1,CAST(strftime('%s','now') AS INTEGER)*1000);

UPDATE docs SET data=json_set(data,'$.next',159), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='finance_counters' AND id='UIPL_payment_26-27';

UPDATE docs SET data=json_set(data,'$.matchedKey','payment:zBankPay10OctIfbMmt01|0|86409|1','$.matchedAt','2026-11-29T00:00:00.000Z'), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000
WHERE col='finance_bank_statement_lines' AND id='aCMUZ1nUX7h6KsGaRZAC';

INSERT INTO colstamp (col,u) VALUES ('finance_vouchers',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
INSERT INTO colstamp (col,u) VALUES ('finance_counters',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
INSERT INTO colstamp (col,u) VALUES ('finance_bank_statement_lines',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
