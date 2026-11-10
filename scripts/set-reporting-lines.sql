-- Reporting lines (HR > Org Structure), set 10 Nov 2026 at the user's request.
-- After Sales and Services -> Amandeep singh; Amandeep singh -> Pavan Karande; everyone else -> Sandeep Kharbanda.
-- Also links the three managers' app logins to their employee records so the org tree can find them.
UPDATE docs SET data = json_set(data, '$.managerUserId', 'fwNY1pwq5YOKO4MzevjgOvu5DiT2'), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
  WHERE col = 'hr_employees' AND id IN ('gt-UIPL', 'gt-UIPL007', 'gt-UIPL008', 'gt-UIPL009', 'gt-UIPL010', 'ELCd0HFLPg2XUMTFlAe0', 'PHCifhNmwd7MOjCLSwEM', 'h29zlvdD8ttxmrez0e3H');
UPDATE docs SET data = json_set(data, '$.managerUserId', 'oeiCihnm1fbReFDXam5s96Rpmhw1'), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
  WHERE col = 'hr_employees' AND id = 'THf6vzLCCdSA55LxZRud';
UPDATE docs SET data = json_set(data, '$.managerUserId', '59DQfwYZpqgimYtZSVsl8OEHKEJ2'), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
  WHERE col = 'hr_employees' AND id IN ('5OBYNJWzVCAFA7gcrz83', 'EBvJ03X0KX0NTKI7lRUS', 'GFLqDIDAJdbVjhPuJ7Wa', 'Go8Ypet4E9QYtrYwptWw', 'gt-UIPL003', 'CIjVpwK6fLYyoh4DlVjz');
UPDATE docs SET data = json_set(data, '$.userId', 'fwNY1pwq5YOKO4MzevjgOvu5DiT2'), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE col = 'hr_employees' AND id = 'THf6vzLCCdSA55LxZRud';
UPDATE docs SET data = json_set(data, '$.userId', 'oeiCihnm1fbReFDXam5s96Rpmhw1'), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE col = 'hr_employees' AND id = 'CIjVpwK6fLYyoh4DlVjz';
UPDATE docs SET data = json_set(data, '$.userId', '59DQfwYZpqgimYtZSVsl8OEHKEJ2'), v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000 WHERE col = 'hr_employees' AND id = 'gowuiIrPAi8FuQ4TEg0I';
INSERT INTO colstamp (col, u) VALUES ('hr_employees', CAST(strftime('%s','now') AS INTEGER) * 1000)
  ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);
