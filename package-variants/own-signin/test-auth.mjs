// Tests the package's own sign-in (username + password) against a LOCAL Worker + D1 built from the package itself.
//
//   node scripts/make-customer-package.mjs <pkgDir> --force
//   cd <pkgDir>/cloudflare && npm install && npx wrangler d1 execute ibs-data --local --file=schema.sql
//   npx wrangler dev --local --var SESSION_SECRET:test-secret --port 8787          (leave running)
//   node package-variants/own-signin/test-auth.mjs <pkgDir>
//
// It also runs the package's real setup/seed-admin.mjs and setup/reset-password.mjs, so the "first administrator" and "break-glass
// reset" paths the README describes are tested end to end. It wipes the LOCAL database's accounts/docs — never run it against a remote one.
import { execFileSync, execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const pkg = path.resolve(process.argv[2] || process.env.PKG || '')
if (!process.argv[2] && !process.env.PKG) { console.error('Usage: node package-variants/own-signin/test-auth.mjs <package folder>'); process.exit(1) }
const BASE = process.env.API || 'http://127.0.0.1:8787'
const cfDir = path.join(pkg, 'cloudflare')
let pass = 0, failed = 0
const ok = (c, m) => { if (c) pass++; else { failed++; console.log('  ✗ ' + m) } }
const post = async (p, body, token) => {
  const r = await fetch(BASE + p, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body || {}) })
  return { status: r.status, body: await r.json().catch(() => ({})) }
}
const tmp = path.join(os.tmpdir(), 'ibs-test-auth.sql')
const sqlFile = (file) => execSync(`npx wrangler d1 execute ibs-data --local --file="${file}"`, { cwd: cfDir, stdio: 'pipe' })
const sql = (q) => { fs.writeFileSync(tmp, q); sqlFile(tmp) }
const sha = (s) => createHash('sha256').update(s).digest('hex')
const tokenOf = (linkFile) => fs.readFileSync(linkFile, 'utf8').trim().split('token=')[1]
const code = (r) => r.body?.error?.code

sql('DELETE FROM accounts; DELETE FROM docs; DELETE FROM colstamp;')

// ── the first administrator, made by the real seed script ────────────────────────────────────────────────────────────────────
const seed = (...args) => execFileSync('node', [path.join(pkg, 'setup', 'seed-admin.mjs'), ...args, '--site', 'http://site.test'], { stdio: 'pipe' }).toString()
let bad = false
try { seed('ab', 'Too Short') } catch { bad = true }
ok(bad, 'seed-admin: a 2-letter username is refused')
seed('Boss', 'The Boss', 'boss@x.com')
const seedLink = path.join(pkg, 'setup', 'first-admin-link.txt')
ok(fs.readFileSync(seedLink, 'utf8').startsWith('http://site.test/set-password?token='), 'seed-admin: writes a one-time link for the given site')
sqlFile(path.join(pkg, 'setup', 'first-admin.sql'))
let rerun = false
try { seed('boss', 'The Boss'); sqlFile(path.join(pkg, 'setup', 'first-admin.sql')) } catch { rerun = true }
ok(rerun, 'seed-admin: running it again for an existing username fails instead of overwriting')
sql('DELETE FROM accounts; DELETE FROM docs; DELETE FROM colstamp;')
seed('Boss', 'The Boss', 'boss@x.com'); sqlFile(path.join(pkg, 'setup', 'first-admin.sql'))
const firstToken = tokenOf(seedLink)

ok(code(await post('/v1/auth/login', { username: 'boss', password: 'whatever1' })) === 'wrong-credentials', 'no password yet → cannot sign in')
const weak = await post('/v1/auth/setup', { token: firstToken, password: 'short' })
ok(weak.status === 400 && code(weak) === 'weak-password', 'setup: short password refused')
ok(code(await post('/v1/auth/setup', { token: 'nope', password: 'longenough1' })) === 'invalid-link', 'setup: unknown token refused')
const good = await post('/v1/auth/setup', { token: firstToken, password: 'correct horse 1' })
ok(good.status === 200 && good.body.token && good.body.username === 'boss', 'setup: first admin chooses a password and is signed in')
const adminUid = good.body.uid
ok(code(await post('/v1/auth/setup', { token: firstToken, password: 'another one 22' })) === 'invalid-link', 'setup: the link works only once')

// ── sign in ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
ok((await post('/v1/auth/login', { username: 'boss', password: 'wrong password' })).status === 401, 'login: wrong password → 401')
ok((await post('/v1/auth/login', { username: 'nobody', password: 'correct horse 1' })).status === 401, 'login: unknown username → same 401')
const li = await post('/v1/auth/login', { username: ' BOSS ', password: 'correct horse 1' })
ok(li.status === 200 && li.body.token, 'login: right password (username is case and space insensitive)')
const tok = li.body.token

// ── data calls need a valid session ──────────────────────────────────────────────────────────────────────────────────────────
const list = await post('/v1/list', { col: 'users' }, tok)
ok(list.status === 200 && list.body.docs?.length === 1, 'data: valid session reads users')
ok((await post('/v1/list', { col: 'users' }, tok.slice(0, -3) + 'abc')).status === 401, 'data: tampered token → 401')
ok((await post('/v1/list', { col: 'users' }, 'junk')).status === 401, 'data: junk token → 401')
ok((await post('/v1/list', { col: 'users' })).status === 403, 'data: no token → denied')
ok(!!(await post('/v1/auth/refresh', {}, tok)).body.token, 'refresh gives a new token')
ok((await post('/v1/auth/refresh', {})).status === 401, 'refresh without a session → 401')

// ── admin creates people; non-admins cannot ──────────────────────────────────────────────────────────────────────────────────
ok((await post('/v1/auth/admin/invite', { username: 'x.user' })).status === 403, 'nobody signed in cannot create logins')
const inv = await post('/v1/auth/admin/invite', { username: 'Sales.One' }, tok)
ok(inv.status === 200 && inv.body.setupToken && inv.body.uid && inv.body.username === 'sales.one', 'admin: invite returns uid, lower-case username and a setup token')
ok(code(await post('/v1/auth/admin/invite', { username: 'x' }, tok)) === 'invalid-argument', 'admin: invalid username refused')
ok(code(await post('/v1/auth/admin/invite', { username: 'has space' }, tok)) === 'invalid-argument', 'admin: username with a space refused')
sql(`INSERT INTO docs (col,id,data,v,u) VALUES ('users','${inv.body.uid}','{"role":"sales","username":"sales.one","active":true}',1,1)`)
const su = await post('/v1/auth/setup', { token: inv.body.setupToken, password: 'sales password 1' })
ok(su.status === 200 && su.body.username === 'sales.one', 'invited person chooses a password and is in')
ok((await post('/v1/auth/admin/invite', { username: 'x.user' }, su.body.token)).status === 403, 'non-admin cannot create logins')
ok((await post('/v1/auth/admin/rename', { uid: inv.body.uid, username: 'zzz.user' }, su.body.token)).status === 403, 'non-admin cannot rename')
ok((await post('/v1/auth/admin/remove', { uid: adminUid }, su.body.token)).status === 403, 'non-admin cannot remove')
const direct = await post('/v1/auth/admin/invite', { username: 'direct.user', password: 'direct password 1' }, tok)
ok(direct.status === 200 && !direct.body.setupToken, 'admin: invite with a password sets it directly')
ok((await post('/v1/auth/login', { username: 'direct.user', password: 'direct password 1' })).status === 403, 'direct login without a users profile is refused (no profile = not provisioned)')
ok(code(await post('/v1/auth/admin/invite', { username: 'sales.one' }, tok)) === 'username-already-in-use', 'admin: existing username cannot be re-created (cannot overwrite a password)')
ok((await post('/v1/auth/admin/invite', { username: 'sales.one', uid: 'someone-else' }, tok)).status === 409, 'admin: existing username with another uid → 409')

// ── change own password ──────────────────────────────────────────────────────────────────────────────────────────────────────
ok((await post('/v1/auth/change', { old: 'bad', password: 'brand new pass 1' }, su.body.token)).status === 400, 'change: wrong current password refused')
ok((await post('/v1/auth/change', { old: 'sales password 1', password: 'tiny' }, su.body.token)).status === 400, 'change: weak new password refused')
ok((await post('/v1/auth/change', { old: 'sales password 1', password: 'brand new pass 1' })).status === 401, 'change: needs a session')
ok((await post('/v1/auth/change', { old: 'sales password 1', password: 'brand new pass 1' }, su.body.token)).status === 200, 'change: own password changed')
ok((await post('/v1/auth/login', { username: 'sales.one', password: 'sales password 1' })).status === 401, 'change: old password no longer works')
ok((await post('/v1/auth/login', { username: 'sales.one', password: 'brand new pass 1' })).status === 200, 'change: new password works')

// ── forgot password: admin makes a link; old password works until the link is used ───────────────────────────────────────────
const reset = await post('/v1/auth/admin/invite', { username: 'sales.one', uid: inv.body.uid }, tok)
ok(reset.status === 200 && reset.body.setupToken, 'reset: admin makes a fresh link for the same person')
ok((await post('/v1/auth/login', { username: 'sales.one', password: 'brand new pass 1' })).status === 200, 'reset: the old password still works before the link is used')
const rs = await post('/v1/auth/setup', { token: reset.body.setupToken, password: 'after reset pass 1' })
ok(rs.status === 200 && rs.body.uid === inv.body.uid, 'reset: link sets the new password')
ok((await post('/v1/auth/login', { username: 'sales.one', password: 'brand new pass 1' })).status === 401, 'reset: the old password stops working')
ok(code(await post('/v1/auth/setup', { token: reset.body.setupToken, password: 'third try pass 1' })) === 'invalid-link', 'reset: link is single use')

// expired link
const stale = await post('/v1/auth/admin/invite', { username: 'sales.one', uid: inv.body.uid }, tok)
sql(`UPDATE accounts SET setup_exp = ${Date.now() - 1000} WHERE username = 'sales.one'`)
ok(code(await post('/v1/auth/setup', { token: stale.body.setupToken, password: 'too late pass 1' })) === 'invalid-link', 'reset: an expired link is refused')
ok((await post('/v1/auth/login', { username: 'sales.one', password: 'after reset pass 1' })).status === 200, 'reset: refused expired link left the password alone')

// ── rename keeps the password ────────────────────────────────────────────────────────────────────────────────────────────────
ok((await post('/v1/auth/admin/rename', { uid: inv.body.uid, username: 'sales.two' }, tok)).status === 200, 'admin: username changed')
ok((await post('/v1/auth/login', { username: 'sales.two', password: 'after reset pass 1' })).status === 200, 'new username works with the same password')
ok((await post('/v1/auth/login', { username: 'sales.one', password: 'after reset pass 1' })).status === 401, 'old username stops working')
ok((await post('/v1/auth/admin/rename', { uid: inv.body.uid, username: 'boss' }, tok)).status === 409, 'admin: rename onto a taken username → 409')

// ── break-glass: the real reset-password.mjs, straight on the database ──────────────────────────────────────────────────────
execFileSync('node', [path.join(pkg, 'setup', 'reset-password.mjs'), 'boss', '--site', 'http://site.test'], { stdio: 'pipe' })
sqlFile(path.join(pkg, 'setup', 'reset.sql'))
const bg = tokenOf(path.join(pkg, 'setup', 'reset-link.txt'))
const bgSet = await post('/v1/auth/setup', { token: bg, password: 'break glass pass 1' })
ok(bgSet.status === 200 && bgSet.body.uid === adminUid, 'break-glass: reset link from the script sets a new admin password')
ok((await post('/v1/auth/login', { username: 'boss', password: 'correct horse 1' })).status === 401, 'break-glass: the forgotten password is gone')

// ── switching a person off blocks sign-in, refresh and data ──────────────────────────────────────────────────────────────────
sql(`UPDATE docs SET data = '{"role":"sales","username":"sales.two","active":false}' WHERE col='users' AND id='${inv.body.uid}'`)
const dis = await post('/v1/auth/login', { username: 'sales.two', password: 'after reset pass 1' })
ok(dis.status === 403 && code(dis) === 'account-disabled', 'disabled person cannot sign in')
ok((await post('/v1/auth/refresh', {}, su.body.token)).status === 403, 'disabled person cannot refresh')
ok((await post('/v1/list', { col: 'crm_customers' }, su.body.token)).status === 403, 'disabled person cannot read data')

// ── lock-out ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
for (let i = 0; i < 5; i++) await post('/v1/auth/login', { username: 'boss', password: 'nope nope nope' })
ok((await post('/v1/auth/login', { username: 'boss', password: 'break glass pass 1' })).status === 429, 'five wrong passwords lock the login')
sql(`UPDATE accounts SET locked_until = 0 WHERE username = 'boss'`)
ok((await post('/v1/auth/login', { username: 'boss', password: 'break glass pass 1' })).status === 200, 'lock ends and the right password works again')
await post('/v1/auth/login', { username: 'boss', password: 'wrong 1 wrong' }); await post('/v1/auth/login', { username: 'boss', password: 'wrong 2 wrong' })
ok((await post('/v1/auth/login', { username: 'boss', password: 'break glass pass 1' })).status === 200, 'a good sign-in clears the wrong-password count')

// ── remove a login ───────────────────────────────────────────────────────────────────────────────────────────────────────────
ok((await post('/v1/auth/admin/remove', { uid: inv.body.uid }, tok)).status === 200, 'admin: login removed')
ok((await post('/v1/auth/refresh', {}, su.body.token)).status === 401, 'removed login cannot refresh (→ 401, the app signs out)')
ok((await post('/v1/auth/login', { username: 'sales.two', password: 'after reset pass 1' })).status === 401, 'removed login cannot sign in')

// the secrets of the one-time links must never be stored in clear
const stored = JSON.stringify(JSON.parse(execSync('npx wrangler d1 execute ibs-data --local --json --command "SELECT setup_hash, hash FROM accounts"', { cwd: cfDir, stdio: 'pipe' }).toString()))
ok(!stored.includes(firstToken) && !stored.includes(bg) && !stored.includes('correct horse') && !stored.includes('break glass pass'), 'database holds no link tokens or passwords in clear')
ok(sha(bg).length === 64, 'sanity: sha256 helper')

fs.rmSync(tmp, { force: true })
for (const f of ['first-admin.sql', 'first-admin-link.txt', 'reset.sql', 'reset-link.txt']) fs.rmSync(path.join(pkg, 'setup', f), { force: true })
console.log(failed ? `\n❌ ${pass} passed, ${failed} failed` : `\n✅ ${pass} passed, 0 failed`)
process.exit(failed ? 1 : 0)
