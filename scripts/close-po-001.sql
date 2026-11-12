UPDATE docs SET data=json_set(data,'$.closed',json('true')), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='finance_vouchers' AND id='FN7fooIZQ87vAKdtGYHH';
INSERT INTO colstamp (col,u) VALUES ('finance_vouchers',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
