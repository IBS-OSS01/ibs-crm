-- Recompute professional tax for pending (unpaid) salary slips now that PT is enabled for all employees.
-- PT was 0 at the time these slips were generated (employee's ptApplicable flag was still false); this brings
-- ptEmployee and netSalary up to date using the real Maharashtra PT slab, without touching any already-paid slip.
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',25050), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='56LiiKl4RhEInwxdTqil';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',59750), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='6gf3VgNW09GPc6JhiH7A';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',24867), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='9NzlLrSSAbePgajrhNc8';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',139054), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='GmRsP4KOQFeKgucBw0gp';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',19000), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='Nszlh2wdbjHDcPjJAzdW';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',42383), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='OPHCBnuyAeHqT16NUSKQ';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',19010), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='R9m8zvK4jFYfGKouesNq';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',19010), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='TP3PdmApccdbc7oXvdqP';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',93005), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='YDCRd2rVdyoe03AAgQ54';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',138817), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='Z1vfZyXp7EP0DXVXVC1E';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',22050), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='he8nwiPZ0aLJ55qoB5mb';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',278336), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='kyOWlWLvY5YbL0X5QCZO';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',19010), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='rA2JpUTgAd1WFPfnjdbR';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',28049), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='tIJDQiNTMBgKtUjuxj8N';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',106308), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='tJ27w79OZ1zTdy3owBtn';
UPDATE docs SET data=json_set(data,'$.ptEmployee',200,'$.netSalary',22798), v=v+1, u=CAST(strftime('%s','now') AS INTEGER)*1000 WHERE col='hr_salary_slips' AND id='uMXfv1yyEA9G8UPORmtp';
INSERT INTO colstamp (col,u) VALUES ('hr_salary_slips',CAST(strftime('%s','now') AS INTEGER)*1000) ON CONFLICT(col) DO UPDATE SET u=MAX(colstamp.u+1,excluded.u);
