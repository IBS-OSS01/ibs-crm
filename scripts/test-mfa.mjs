// Two-step sign-in against a LOCAL Worker (wrangler dev --local --var DEV_AUTH:1 --port 8787). Do not run alongside the other test scripts.
import { execSync } from 'child_process'
import { createHmac } from 'crypto'
const BASE = process.env.API || 'http://127.0.0.1:8787'
let pass = 0, fail = 0
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m) } }
const post = async (path, body, uid, mfa) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(uid ? { 'X-Dev-Uid': uid } : {}), ...(mfa ? { 'X-MFA': mfa } : {}) }, body: JSON.stringify(body) })
  return { status: r.status, body: await r.json() }
}
const sql = (q) => execSync(`npx wrangler d1 execute ibs-data --local --command "${q}"`, { cwd: new URL('../cloudflare', import.meta.url), stdio: 'pipe' })
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const dec = (s) => { let b = ''; for (const c of s) b += B32.indexOf(c).toString(2).padStart(5, '0'); const o = []; for (let i = 0; i + 8 <= b.length; i += 8) o.push(parseInt(b.slice(i, i + 8), 2)); return Buffer.from(o) }
const totp = (secret, step) => { const m = Buffer.alloc(8); m.writeUInt32BE(Math.floor(step / 4294967296), 0); m.writeUInt32BE(step >>> 0, 4); const h = createHmac('sha1', dec(secret)).update(m).digest(); const o = h[19] & 15; return String((((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1000000).padStart(6, '0') }
const now = () => Math.floor(Date.now() / 30000)

sql("DELETE FROM docs; DELETE FROM colstamp; DELETE FROM tomb;")
sql(`INSERT INTO docs (col,id,data,v,u) VALUES ('users','admin1','{\\"role\\":\\"admin\\"}',1,1),('users','admin2','{\\"role\\":\\"admin\\"}',1,1),('users','hr1','{\\"role\\":\\"hr_manager\\"}',1,1),('users','wz1','{\\"role\\":\\"admin\\",\\"organisation\\":\\"Wayzim\\"}',1,1),('users','e1','{\\"role\\":\\"sales_assistant\\"}',1,1)`)

ok((await post('/v1/list', { col: 'users' }, 'admin1')).status === 200, 'before enrolment the admin works as normal')
const st = await post('/v1/mfa/status', {}, 'admin1')
ok(st.body.applies && !st.body.enrolled && !st.body.enforce, 'status: applies, not enrolled, not enforced')
ok(!(await post('/v1/mfa/status', {}, 'e1')).body.applies, 'ordinary staff are not subject')
ok(!(await post('/v1/mfa/status', {}, 'wz1')).body.applies, 'contractor (other organisation) admin is not subject')
ok((await post('/v1/mfa/enroll', {}, 'wz1')).status === 403, 'contractor cannot enrol')

const en = await post('/v1/mfa/enroll', {}, 'admin1')
ok(en.status === 200 && /^[A-Z2-7]{32}$/.test(en.body.secret), 'enrol returns a secret')
ok((await post('/v1/mfa/verify', { code: '000000' }, 'admin1')).status === 403, 'wrong code refused')
const code = totp(en.body.secret, now())
const v = await post('/v1/mfa/verify', { code }, 'admin1')
ok(v.status === 200 && /^[0-9a-f]{64}$/.test(v.body.pass) && v.body.backup?.length === 8, 'right code enables, gives pass and 8 backup codes')
const pa = v.body.pass
ok((await post('/v1/mfa/enroll', {}, 'admin1', pa)).status === 409, 'cannot re-enrol while set up')
ok((await post('/v1/mfa/verify', { code }, 'admin1')).status === 403, 'same code cannot be used twice')

const r = await post('/v1/list', { col: 'users' }, 'admin1')
ok(r.status === 401 && r.body.error.code === 'mfa-required', 'no pass: blocked')
ok((await post('/v1/list', { col: 'users' }, 'admin1', 'a'.repeat(64))).status === 401, 'made-up pass: blocked')
ok((await post('/v1/get', { col: 'users', id: 'admin1' }, 'admin1')).status === 200, 'own profile still readable so the app can show the code screen')
ok((await post('/v1/get', { col: 'users', id: 'admin2' }, 'admin1')).status === 401, 'other profiles are not')
ok((await post('/v1/list', { col: 'users' }, 'admin1', pa)).status === 200, 'valid pass: allowed')
ok((await post('/v1/list', { col: 'users' }, 'admin2', pa)).status === 200, 'another admin without MFA set up is unaffected (enforcement off)')
ok((await post('/v1/list', { col: 'hr_audit_log' }, 'admin1', pa)).status === 200, 'audit log readable with pass')
ok((await post('/v1/list', { col: 'mfa_secret' }, 'admin1', pa)).status === 403, 'secrets are not readable through the data API')
ok((await post('/v1/commit', { ops: [{ t: 'set', col: 'mfa_secret', id: 'x', data: {} }] }, 'admin1', pa)).status === 403, 'nor writable')

const bc = v.body.backup[0]
const b = await post('/v1/mfa/verify', { code: bc }, 'admin1')
ok(b.status === 200 && b.body.usedBackup && b.body.backupLeft === 7, 'backup code works once')
ok((await post('/v1/mfa/verify', { code: bc }, 'admin1')).status === 403, 'backup code cannot be reused')

ok((await post('/v1/mfa/end', {}, 'admin1', pa)).status === 200, 'end')
ok((await post('/v1/list', { col: 'users' }, 'admin1', pa)).status === 401, 'pass dead after end')

for (let i = 0; i < 5; i++) await post('/v1/mfa/verify', { code: '111111' }, 'admin1')
const lk = await post('/v1/mfa/verify', { code: totp(en.body.secret, now() + 1) }, 'admin1')
ok(lk.status === 429, 'locked after 5 wrong codes: ' + lk.status)

ok((await post('/v1/mfa/admin-reset', { uid: 'admin1' }, 'admin2')).status === 200, 'another admin resets admin1')
ok((await post('/v1/mfa/admin-reset', { uid: 'admin2' }, 'admin2')).status === 400, 'cannot reset yourself')
ok((await post('/v1/mfa/admin-reset', { uid: 'admin1' }, 'hr1')).status === 403, 'non-admin cannot reset')
ok((await post('/v1/list', { col: 'users' }, 'admin1')).status === 200, 'after reset admin1 is back to normal')
const au = JSON.stringify((await post('/v1/list', { col: 'hr_audit_log' }, 'admin2')).body)
ok(au.includes('mfa-reset') && au.includes('mfa-enrolled'), 'enrol and reset are audit-logged')

await post('/v1/commit', { ops: [{ t: 'set', col: 'company_settings', id: 'security', data: { mfaEnforce: true } }] }, 'admin2')
ok((await post('/v1/list', { col: 'users' }, 'hr1')).status === 401, 'enforcement on: HR manager blocked until enrolled')
ok((await post('/v1/list', { col: 'users' }, 'e1')).status === 200, 'enforcement on: ordinary staff unaffected')
ok((await post('/v1/list', { col: 'users' }, 'wz1')).status === 200, 'enforcement on: contractor unaffected')
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0)
