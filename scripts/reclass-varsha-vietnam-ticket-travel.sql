-- Reclass UIPL/PAY/26-27/081 (Rg2cB0VYUh0QPfbJD1cZ): Vietnam ticket reimbursed to Varsha Kaushik.
-- Was booked to 2910 Directors' Current Account (placeholder, description itself was an open question).
-- User confirmed: Varsha paid MakeMyTrip, airline invoice raised to UIPL -> genuine business travel expense, not a director advance.
UPDATE docs SET data=json_set(data,
    '$.accountLines[0].accountCode','5125',
    '$.accountLines[0].description','Vietnam ticket - reimbursed to Varsha Kaushik; MakeMyTrip booked, airline invoice raised to UIPL'
  ), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000
  WHERE col='finance_vouchers' AND id='Rg2cB0VYUh0QPfbJD1cZ';
INSERT INTO colstamp (col,u) VALUES ('finance_vouchers',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
