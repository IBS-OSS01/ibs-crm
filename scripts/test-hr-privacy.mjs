// HR privacy rules against a LOCAL Worker (same setup as test-cloudflare.mjs: schema applied, `wrangler dev --local --var DEV_AUTH:1 --port 8787`).
import { execSync } from 'child_process'
const BASE = process.env.API || 'http://127.0.0.1:8787'
let pass = 0, fail = 0
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m) } }
const post = async (path, body, uid, email) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(uid ? { 'X-Dev-Uid': uid } : {}), ...(email ? { 'X-Dev-Email': email } : {}) }, body: JSON.stringify(body) })
  return { status: r.status, body: await r.json() }
}
const sql = (q) => execSync(`npx wrangler d1 execute ibs-data --local --command "${q}"`, { cwd: new URL('../cloudflare', import.meta.url), stdio: 'pipe' })
sql("DELETE FROM docs; DELETE FROM colstamp; DELETE FROM tomb;")
sql(`INSERT INTO docs (col,id,data,v,u) VALUES ('users','admin1','{\\"role\\":\\"admin\\"}',1,1),('users','hr1','{\\"role\\":\\"hr_manager\\"}',1,1),('users','e1','{\\"role\\":\\"sales_assistant\\"}',1,1),('users','m1','{\\"role\\":\\"site_manager\\"}',1,1),('users','x1','{\\"role\\":\\"sales_assistant\\"}',1,1)`)
const set = (col, id, data) => ({ t: 'set', col, id, data })
const seed = await post('/v1/commit', { ops: [
  set('hr_employees', 'E1', { name: 'Eve', email: 'e1@x.com', managerUserId: 'm1', salary: 50000, bankAccountNo: '123456789', panNumber: 'ABCDE1234F', department: 'Sales', permanentCity: 'Pune' }),
  set('hr_employees', 'E2', { name: 'Raj', email: 'e2@x.com', salary: 70000, department: 'Ops' }),
  set('hr_employees', 'M1', { name: 'Mgr', userId: 'm1', salary: 90000 }),
  set('hr_salary_slips', 'S1', { employeeId: 'E1', netSalary: 1 }), set('hr_salary_slips', 'S2', { employeeId: 'E2', netSalary: 2 }),
  set('hr_leaves', 'L1', { employeeId: 'E1', status: 'pending' }), set('hr_leaves', 'L2', { employeeId: 'E2', status: 'pending' }),
] }, 'admin1')
ok(seed.status === 200, 'seed ' + JSON.stringify(seed.body))
const ids = (r) => (r.body.docs || []).map(d => d.id).sort().join(',')
const ls = (col, uid, email) => post('/v1/list', { col }, uid, email)

// employee e1 (linked by e-mail)
ok(ids(await ls('hr_salary_slips', 'e1', 'E1@x.com')) === 'S1', 'employee sees only own slip')
ok(ids(await ls('hr_leaves', 'e1', 'e1@x.com')) === 'L1', 'employee sees only own leave')
ok(ids(await ls('hr_salary_slips', 'x1', 'nobody@x.com')) === '', 'unlinked login sees no slips')
let emps = await ls('hr_employees', 'e1', 'e1@x.com')
const byId = Object.fromEntries(emps.body.docs.map(d => [d.id, d.data]))
ok(byId.E1.salary === 50000 && byId.E1.bankAccountNo === '123456789', 'employee sees own full record')
ok(byId.E2.name === 'Raj' && byId.E2.salary === undefined && byId.E2.department === 'Ops', 'others: directory fields only, no salary')
ok(byId.E1.permanentCity === 'Pune' && (await post('/v1/get', { col: 'hr_employees', id: 'E2' }, 'e1', 'e1@x.com')).body.doc.data.salary === undefined, 'get also strips')
ok((await post('/v1/get', { col: 'hr_salary_slips', id: 'S2' }, 'e1', 'e1@x.com')).status === 403, "cannot get someone else's slip")
// manager m1 (userId on M1, E1 reports to m1)
ok(ids(await ls('hr_leaves', 'm1')) === 'L1', 'manager sees the leave of a report')
ok(ids(await ls('hr_salary_slips', 'm1')) === '', "manager does not see reports' slips (no own slip)")
ok((await post('/v1/commit', { ops: [{ t: 'update', col: 'hr_leaves', id: 'L1', data: { status: 'approved' } }] }, 'm1')).status === 200, 'manager approves report leave')
ok((await post('/v1/commit', { ops: [{ t: 'update', col: 'hr_leaves', id: 'L2', data: { status: 'approved' } }] }, 'm1')).status === 403, 'manager cannot approve a non-report leave')
// writes by an employee
ok((await post('/v1/commit', { ops: [set('hr_leaves', 'L9', { employeeId: 'E1', status: 'pending' })] }, 'e1', 'e1@x.com')).status === 200, 'employee applies own leave')
ok((await post('/v1/commit', { ops: [set('hr_leaves', 'L8', { employeeId: 'E2', status: 'pending' })] }, 'e1', 'e1@x.com')).status === 403, 'employee cannot file leave for someone else')
ok((await post('/v1/commit', { ops: [{ t: 'update', col: 'hr_employees', id: 'E1', data: { salary: 999999 } }] }, 'e1', 'e1@x.com')).status === 403, 'employee cannot change own salary')
ok((await post('/v1/commit', { ops: [set('hr_salary_slips', 'S3', { employeeId: 'E1', netSalary: 9 })] }, 'e1', 'e1@x.com')).status === 403, 'employee cannot write a slip')
// HR staff
ok(ids(await ls('hr_salary_slips', 'hr1')) === 'S1,S2', 'hr_manager sees all slips')
ok(ids(await ls('hr_leaves', 'admin1')) === 'L1,L2,L9', 'admin sees all leaves')
ok((await ls('hr_employees', 'hr1')).body.docs.find(d => d.id === 'E2').data.salary === 70000, 'hr_manager sees salaries')
ok((await post('/v1/commit', { ops: [{ t: 'update', col: 'hr_employees', id: 'E1', data: { salary: 55000 } }] }, 'hr1')).status === 200, 'hr_manager edits employee')
// reveal (un-mask) logging
ok((await post('/v1/audit-reveal', { emp: 'E1', field: 'panNumber' }, 'e1', 'e1@x.com')).status === 200, 'employee can log un-masking own PAN')
ok((await post('/v1/audit-reveal', { emp: 'E2', field: 'panNumber' }, 'e1', 'e1@x.com')).status === 403, "employee cannot un-mask someone else's PAN")
ok((await post('/v1/audit-reveal', { emp: 'E2', field: 'salary' }, 'hr1')).status === 400, 'only masked fields can be logged')
ok((await post('/v1/audit-reveal', { emp: 'E2', field: 'aadharNumber' }, 'hr1')).status === 200, 'hr can log un-masking')
const al = await ls('hr_audit_log', 'admin1')
ok((al.body.docs || []).some(d => d.data.action === 'reveal' && d.data.emp === 'E2' && d.data.keys[0] === 'aadharNumber'), 'reveal appears in audit log')
ok((await ls('hr_audit_log', 'hr1')).status === 403, 'hr_manager cannot read audit log')
// breach register: admin only, never deleted
ok((await post('/v1/commit', { ops: [set('hr_breaches', 'B1', { title: 't', detectedAt: '2026-01-01T10:00' })] }, 'admin1')).status === 200, 'admin logs a breach')
ok((await post('/v1/commit', { ops: [set('hr_breaches', 'B2', { title: 'x' })] }, 'hr1')).status === 403, 'hr_manager cannot write breaches')
ok((await ls('hr_breaches', 'hr1')).status === 403, 'hr_manager cannot read breaches')
ok((await ls('hr_breaches', 'admin1')).body.docs.length === 1, 'admin reads breaches')
ok((await post('/v1/commit', { ops: [{ t: 'delete', col: 'hr_breaches', id: 'B1' }] }, 'admin1')).status === 403, 'breach cannot be deleted')
// maternity cases (HR only, never deleted); POSH: complaints admin only, committee roster readable by staff
ok((await post('/v1/commit', { ops: [set('hr_maternity', 'M1', { employeeId: 'E1', type: 'maternity' })] }, 'hr1')).status === 200, 'HR records a maternity case')
ok((await ls('hr_maternity', 'e1', 'e1@x.com')).status === 403, 'employee cannot list maternity cases')
ok((await post('/v1/commit', { ops: [{ t: 'delete', col: 'hr_maternity', id: 'M1' }] }, 'hr1')).status === 403, 'maternity case cannot be deleted')
ok((await post('/v1/commit', { ops: [set('hr_posh_complaints', 'P1', { receivedOn: '2026-01-01' })] }, 'admin1')).status === 200, 'admin logs a POSH complaint')
ok((await post('/v1/commit', { ops: [set('hr_posh_complaints', 'P2', { receivedOn: '2026-01-01' })] }, 'hr1')).status === 403, 'hr_manager cannot log a POSH complaint')
ok((await ls('hr_posh_complaints', 'hr1')).status === 403, 'hr_manager cannot read POSH complaints')
ok((await post('/v1/commit', { ops: [{ t: 'delete', col: 'hr_posh_complaints', id: 'P1' }] }, 'admin1')).status === 403, 'POSH complaint cannot be deleted')
ok((await post('/v1/commit', { ops: [set('hr_posh_ic', 'I1', { name: 'A', role: 'presiding' })] }, 'hr1')).status === 200, 'HR sets the Internal Committee')
ok((await ls('hr_posh_ic', 'e1', 'e1@x.com')).status === 200, 'staff can see who is on the committee')
ok((await post('/v1/commit', { ops: [set('hr_posh_ic', 'I2', { name: 'B' })] }, 'e1', 'e1@x.com')).status === 403, 'employee cannot edit the committee')
// DPDP consent + data-principal requests
ok((await post('/v1/commit', { ops: [set('hr_consents', 'E1_v1', { employeeId: 'E1', noticeVersion: 1, acceptedAt: '1999-01-01' })] }, 'e1', 'e1@x.com')).status === 200, 'employee accepts notice')
ok((await ls('hr_consents', 'e1', 'e1@x.com')).body.docs[0].data.acceptedAt.startsWith('20'), 'acceptance time is set by the server')
ok((await post('/v1/commit', { ops: [set('hr_consents', 'E2_v1', { employeeId: 'E2', noticeVersion: 1 })] }, 'e1', 'e1@x.com')).status === 403, "employee cannot accept for someone else")
ok((await post('/v1/commit', { ops: [set('hr_consents', 'E2_v1', { employeeId: 'E2', noticeVersion: 1 })] }, 'hr1')).status === 403, 'HR cannot record consent for an employee')
ok((await post('/v1/commit', { ops: [set('hr_consents', 'E1_v1', { employeeId: 'E1', noticeVersion: 1 })] }, 'e1', 'e1@x.com')).status === 403, 'consent cannot be rewritten')
ok((await ls('hr_consents', 'm1')).body.docs.length === 0, "manager cannot see a report's consent")
ok((await ls('hr_consents', 'hr1')).body.docs.length === 1, 'HR sees consents')
ok((await post('/v1/commit', { ops: [set('hr_dsr', 'R1', { employeeId: 'E1', kind: 'access', details: 'x', status: 'closed' })] }, 'e1', 'e1@x.com')).status === 200, 'employee raises a request')
ok((await ls('hr_dsr', 'e1', 'e1@x.com')).body.docs[0].data.status === 'open', 'new request is always open')
ok((await post('/v1/commit', { ops: [{ t: 'update', col: 'hr_dsr', id: 'R1', data: { status: 'closed' } }] }, 'e1', 'e1@x.com')).status === 403, 'employee cannot close own request')
ok((await post('/v1/commit', { ops: [{ t: 'update', col: 'hr_dsr', id: 'R1', data: { status: 'closed', response: 'ok' } }] }, 'hr1')).status === 200, 'HR answers a request')
// statutory filings: HR staff only, never deleted
ok((await post('/v1/commit', { ops: [set('hr_statutory_filings', 'PF_2026-04', { kind: 'PF', status: 'filed' })] }, 'hr1')).status === 200, 'HR manager records a filing')
ok((await post('/v1/commit', { ops: [set('hr_statutory_filings', 'PF_2026-05', { kind: 'PF' })] }, 'e1', 'e1@x.com')).status === 403, 'employee cannot record a filing')
ok((await post('/v1/list', { col: 'hr_statutory_filings' }, 'e1', 'e1@x.com')).status === 403, 'employee cannot read filings')
ok((await post('/v1/list', { col: 'hr_statutory_filings' }, 'm1')).status === 403, 'manager cannot read filings')
ok(ids(await ls('hr_statutory_filings', 'hr1')) === 'PF_2026-04', 'HR manager reads filings')
ok((await post('/v1/commit', { ops: [{ t: 'delete', col: 'hr_statutory_filings', id: 'PF_2026-04' }] }, 'admin1')).status === 403, 'filings cannot be deleted')
// contractor (other organisation) is outside HR, even with an admin role
sql(`INSERT INTO docs (col,id,data,v,u) VALUES ('users','wz1','{\\"role\\":\\"admin\\",\\"organisation\\":\\"Wayzim\\"}',1,1)`)
ok((await post('/v1/list', { col: 'hr_leaves' }, 'wz1')).status === 403, 'contractor cannot read leaves')
ok((await post('/v1/list', { col: 'hr_salary_slips' }, 'wz1')).status === 403, 'contractor cannot read pay slips')
ok((await post('/v1/list', { col: 'hr_statutory_filings' }, 'wz1')).status === 403, 'contractor admin cannot read filings')
ok((await post('/v1/commit', { ops: [set('hr_leaves', 'LX', { employeeId: 'E1' })] }, 'wz1')).status === 403, 'contractor cannot write HR data')
const cl = await post('/v1/list', { col: 'hr_employees' }, 'wz1')
ok(cl.status === 200 && !JSON.stringify(cl.body).includes('50000') && !JSON.stringify(cl.body).includes('ABCDE1234F'), 'contractor sees only the stripped name directory')
// gratuity / bonus payment records: HR staff only, never deleted
ok((await post('/v1/commit', { ops: [set('hr_benefit_payments', 'BONUS_2025_E1', { kind: 'BONUS', amount: 1 })] }, 'hr1')).status === 200, 'HR records a bonus payment')
ok((await post('/v1/list', { col: 'hr_benefit_payments' }, 'e1', 'e1@x.com')).status === 403, 'employee cannot read benefit payments')
ok((await post('/v1/commit', { ops: [set('hr_benefit_payments', 'X', { amount: 1 })] }, 'm1')).status === 403, 'manager cannot write benefit payments')
ok((await post('/v1/commit', { ops: [{ t: 'delete', col: 'hr_benefit_payments', id: 'BONUS_2025_E1' }] }, 'admin1')).status === 403, 'benefit payments cannot be deleted')
// exit / full & final records: HR staff only, never deleted
ok((await post('/v1/commit', { ops: [set('hr_exits', 'X1', { employeeId: 'E1', status: 'notice' })] }, 'hr1')).status === 200, 'HR records an exit')
ok((await post('/v1/list', { col: 'hr_exits' }, 'e1', 'e1@x.com')).status === 403, 'employee cannot read exit settlements')
ok((await post('/v1/commit', { ops: [set('hr_exits', 'X2', { employeeId: 'E1' })] }, 'm1')).status === 403, 'manager cannot write exit settlements')
ok((await post('/v1/commit', { ops: [{ t: 'delete', col: 'hr_exits', id: 'X1' }] }, 'admin1')).status === 403, 'exit record cannot be deleted')
// onboarding checklist: HR staff only, never deleted
ok((await post('/v1/commit', { ops: [set('hr_onboarding', 'E1', { employeeId: 'E1', manual: { offer: true } })] }, 'hr1')).status === 200, 'HR saves an onboarding checklist')
ok((await post('/v1/list', { col: 'hr_onboarding' }, 'e1', 'e1@x.com')).status === 403, 'employee cannot read onboarding records')
ok((await post('/v1/commit', { ops: [{ t: 'delete', col: 'hr_onboarding', id: 'E1' }] }, 'admin1')).status === 403, 'onboarding record cannot be deleted')
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0)
