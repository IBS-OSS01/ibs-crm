-- Fix IFSC typo (YESB001472 -> YESB0001472, was missing a zero, 10 chars instead of 11)
-- and add the full Yes Bank Wadgaon Sheri branch address, for the invoice "Bank Details for Payment" box.
UPDATE docs SET data=json_set(data,
    '$.ifsc','YESB0001472',
    '$.bankBranch','Wadgaon Sheri, Pune',
    '$.bankBranchAddress','Ground Floor, Shop No. 11, Lotus Court Business Center, Old Kharadi Mundhwa Road, Wadgaon Sheri, Pune, Maharashtra - 411014'
  ), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000
  WHERE col='company_settings' AND id='UIPL';
INSERT INTO colstamp (col,u) VALUES ('company_settings',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
