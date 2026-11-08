// Turns the copied package into the "own sign-in" edition: people sign in with a USERNAME and password held by the customer's own
// Cloudflare Worker + D1 — no Firebase at all (no account, no project, no SDK). Called by scripts/make-customer-package.mjs.
//
// What it does, in order:
//   1. copies the new files in package-variants/own-signin/ over the package (Worker auth, session, Login, Set/Change password, Plan page)
//   2. patches the few existing files that must change (Worker router, AuthContext, User management, Layout, App, cfBackend, package.json)
//   3. writes the Cloudflare-only project files (wrangler.toml, .env example, setup scripts, READMEs)
// Every patch is exact and fails loudly when the source moved, so a stale script can never ship a half-converted package.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))

export function applyOwnSignin({ out, customer, domain = '' }) {
  const P = (...p) => path.join(out, ...p)
  const exists = (rel) => fs.existsSync(P(rel))
  const read = (rel) => fs.readFileSync(P(rel), 'utf8')
  const write = (rel, text) => { fs.mkdirSync(path.dirname(P(rel)), { recursive: true }); fs.writeFileSync(P(rel), text) }
  const snippet = (name) => fs.readFileSync(path.join(here, 'snippets', name), 'utf8').replace(/\r\n/g, '\n')

  // edit a file as LF text whatever its line endings are, and put the original endings back
  const edit = (rel, fn) => {
    const raw = read(rel), crlf = raw.includes('\r\n')
    const before = raw.replace(/\r\n/g, '\n')
    const after = fn(before)
    if (after === before) throw new Error(`Nothing changed in ${rel} — the own-signin overlay is out of date with the source.`)
    write(rel, crlf ? after.replace(/\n/g, '\r\n') : after)
  }
  const count = (s, find) => s.split(find).length - 1
  const patch = (rel, pairs) => edit(rel, (s) => {
    for (const [find, put] of pairs) {
      const n = count(s, find)
      if (n !== 1) throw new Error(`${rel}: expected exactly one place matching ${JSON.stringify(find.slice(0, 70))}, found ${n}.`)
      s = s.replace(find, () => put)
    }
    return s
  })
  // replace from the start marker (kept in the cut) up to the end marker (not cut, unless `through`)
  const block = (rel, start, end, put, through = false) => edit(rel, (s) => {
    if (count(s, start) !== 1) throw new Error(`${rel}: start marker ${JSON.stringify(start.slice(0, 70))} found ${count(s, start)} times.`)
    const a = s.indexOf(start), b = s.indexOf(end, a + start.length)
    if (b < 0) throw new Error(`${rel}: end marker ${JSON.stringify(end.slice(0, 70))} not found after the start marker.`)
    return s.slice(0, a) + put + s.slice(through ? b + end.length : b)
  })

  // ── 1. new files ───────────────────────────────────────────────────────────
  const overlay = [
    'cloudflare/src/auth.js',
    'src/lib/session.js',
    'src/lib/firebase-config.js',              // a small stand-in: `auth` from session.js and a `db` marker, so no page needs renaming
    'src/components/auth/Login.jsx',
    'src/components/auth/SetPassword.jsx',
    'src/components/auth/ChangePassword.jsx',
    'src/apps/admin/pages/PlanStatus.jsx',
  ]
  for (const rel of overlay) {
    const src = path.join(here, ...rel.split('/'))
    if (!fs.existsSync(src)) throw new Error(`Missing overlay file ${rel}`)
    write(rel, fs.readFileSync(src, 'utf8'))
  }

  // ── 2. patches ─────────────────────────────────────────────────────────────
  // Worker: session tokens instead of Firebase ID tokens, the /v1/auth/* endpoints, and a server-side "account switched off" check
  patch('cloudflare/src/index.js', [
    ["import { verifyIdToken } from './auth.js'", "import { verifyToken, handleAuth, AuthError } from './auth.js'"],
    ["// Every call carries the user's Firebase ID token; access follows rules.js (a port of firestore.rules).",
     "// Every call carries the session token from /v1/auth/login (a signed token the Worker itself issued); access follows rules.js.\n//   POST /v1/auth/*  sign-in, password setup / change, and (admin) creating / renaming / removing logins — see auth.js"],
    ['      const ctx = await whoIs(req, env)\n      switch (url.pathname) {',
     `      if (url.pathname.startsWith('/v1/auth/')) {                 // login and password-link setup have no session yet; the rest need one
        const open = url.pathname === '/v1/auth/login' || url.pathname === '/v1/auth/setup'
        const c = open ? { uid: null, provisioned: false, role: null, session: null } : await whoIs(req, env)
        return reply(req, env, await handleAuth(url.pathname, body, c.session, c, env))
      }
      const ctx = await whoIs(req, env)
      switch (url.pathname) {`],
    ['      if (e instanceof HttpError) return reply(', '      if (e instanceof HttpError || e instanceof AuthError) return reply('],
  ])
  block('cloudflare/src/index.js', '// who is asking:', 'const need = ', `// who is asking: { uid, provisioned, role, session } (loaded lazily — one D1 read, only when a rule needs it)
// A token that is missing gives "nobody" (the rules then refuse); a token that is present but bad or expired is a 401 so the app signs out.
async function whoIs(req, env) {
  let uid = null, session = null
  const auth = req.headers.get('Authorization') || ''
  if (env.DEV_AUTH === '1' && req.headers.get('X-Dev-Uid')) uid = req.headers.get('X-Dev-Uid')      // local testing only; DEV_AUTH is never set in production
  else if (auth.startsWith('Bearer ')) {
    session = await verifyToken(auth.slice(7), env.SESSION_SECRET)
    if (!session) throw new HttpError(401, 'unauthenticated', 'Your session has expired — sign in again.')
    uid = session.uid
  }
  const ctx = { uid, provisioned: false, role: null, session }
  if (uid) {
    const row = await env.DB.prepare("SELECT data FROM docs WHERE col = 'users' AND id = ?").bind(uid).first()
    if (row) {
      try { const p = JSON.parse(row.data); ctx.provisioned = p.active !== false; ctx.role = ctx.provisioned ? (p.role || null) : null }   // a switched-off person has no access at all
      catch { ctx.provisioned = true }
    }
  }
  return ctx
}

`)

  // database: the logins
  edit('cloudflare/schema.sql', (s) => s.replace(/\s*$/, '\n') + `
-- Logins (people sign in with a username + password). Passwords are stored only as salted PBKDF2 hashes.
-- setup_hash / setup_exp: a one-time "choose your password" link (first password, or a reset) — only its hash is kept; it works once, for 7 days.
CREATE TABLE IF NOT EXISTS accounts (
  username     TEXT PRIMARY KEY,         -- lower case
  uid          TEXT NOT NULL UNIQUE,     -- the id of this person's document in the users collection
  salt         TEXT,
  hash         TEXT,
  iter         INTEGER,
  setup_hash   TEXT,
  setup_exp    INTEGER NOT NULL DEFAULT 0,
  fails        INTEGER NOT NULL DEFAULT 0,       -- wrong passwords in a row (5 locks the login for 10 minutes)
  locked_until INTEGER NOT NULL DEFAULT 0,
  created      INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS accounts_by_setup ON accounts (setup_hash);
`)

  // app: session instead of Firebase Auth
  patch('src/auth/AuthContext.jsx', [
    ["import { onAuthStateChanged } from 'firebase/auth'\n", "import { takeDisabledNote } from '../lib/session'\n"],
    ['const unsubscribe = onAuthStateChanged(auth, async (authUser) => {', 'const unsubscribe = auth.onAuthStateChanged(async (authUser) => {'],
    ['        } else {\n          setUser(null)\n          setUserProfile(null)\n        }',
     "        } else {\n          setUser(null)\n          setUserProfile(null)\n          const note = takeDisabledNote()            // the server switched this login off while they were signed in\n          if (note) setDisabledMessage(note)\n        }"],
  ])
  patch('src/lib/cfBackend.js', [
    ['  if (!res.ok) throw fbError(', '  if (res.status === 401 && token) auth.signOut()          // the session ended (expired, or the login was removed)\n  if (!res.ok) throw fbError('],
  ])
  patch('src/App.jsx', [
    ["import Login from './components/auth/Login.jsx'\n", "import Login from './components/auth/Login.jsx'\nimport SetPassword from './components/auth/SetPassword.jsx'\nimport ChangePassword from './components/auth/ChangePassword.jsx'\n"],
    ['          <Route path="/login" element={<Login />} />\n', '          <Route path="/login" element={<Login />} />\n          <Route path="/set-password" element={<SetPassword />} />\n          <Route path="/change-password" element={<ChangePassword />} />\n'],
  ])
  const pwButton = (pad, cls) => `\n${pad}<button onClick={() => navigate('/change-password')} title="Change password"\n${pad}  className="${cls}">\n${pad}  🔑\n${pad}</button>`
  patch('src/components/layout/Layout.jsx', [
    ['\n            <button onClick={handleLogout} title="Logout"', pwButton('            ', 'p-2 bg-white/10 hover:bg-white/20 rounded-xl text-sm text-white transition') + '\n            <button onClick={handleLogout} title="Logout"'],
    ['\n          <button onClick={handleLogout} title="Logout"', pwButton('          ', 'p-1.5 bg-white/10 hover:bg-white/20 text-white text-sm rounded-xl transition') + '\n          <button onClick={handleLogout} title="Logout"'],
  ])
  patch('src/lib/brandConfig.js', [
    ["  // The Firebase console project (used for the \"usage\" link on the admin Plan page)\n  firebaseProject: env.VITE_FIREBASE_PROJECT_ID || '',\n", ''],
  ])

  // admin → User Management: usernames, and "Password link" in place of the Firebase reset e-mail
  const UM = 'src/apps/admin/pages/UserManagement.jsx'
  patch(UM, [
    ["import { initializeApp, getApps } from 'firebase/app'\nimport { getAuth, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'firebase/auth'\n", ''],
    ["import { auth, db, firebaseConfig } from '../../../lib/firebase-config'\n", "import { db } from '../../../lib/firebase-config'\nimport { inviteLogin, renameLogin, removeLogin, setupLink } from '../../../lib/session'\n"],
    ["setForm({ name: u.name || '', email: u.email || '', password: '',", "setForm({ name: u.name || '', username: u.username || '', email: u.email || '', password: '',"],
    ['placeholder="Search by name or email…"', 'placeholder="Search by name, username or email…"'],
    ["|| (u.email || '').toLowerCase().includes(searchQ.toLowerCase())).map(u => {", "|| (u.username || '').toLowerCase().includes(searchQ.toLowerCase()) || (u.email || '').toLowerCase().includes(searchQ.toLowerCase())).map(u => {"],
    ['<th className="text-left px-4 py-3">Email</th>', '<th className="text-left px-4 py-3">Username</th>\n              <th className="text-left px-4 py-3">Email</th>'],
    ["<td className=\"px-4 py-3 text-slate-600\">{u.email || '—'}</td>", "<td className=\"px-4 py-3 text-slate-800 font-mono text-xs\">{u.username || <span className=\"text-amber-600\">no login yet</span>}</td>\n                  <td className=\"px-4 py-3 text-slate-600\">{u.email || '—'}</td>"],
    ['<tr><td colSpan={6} className', '<tr><td colSpan={8} className'],
    ['🔑 Reset Password</button>', '🔑 Password link</button>'],
  ])
  block(UM, '// A second, independent Firebase app instance.', 'export default function UserManagement', snippet('um-header.txt'))
  block(UM, '  const handleSave = async (e) => {', '  const handleToggleActive = async (u) => {', snippet('um-save.txt'))
  block(UM, '  const handleResetPassword = async (u) => {', '  if (!isAdmin) {', snippet('um-reset-delete.txt'))
  block(UM, '            <div>\n              <label className="block text-sm font-medium text-slate-700 mb-1">Email *</label>',
    '            <div>\n              <label className="block text-sm font-medium text-slate-700 mb-1">Role</label>', snippet('um-fields.txt'))
  block(UM, 'Deleting a user here removes their app access immediately', 'no extra cost.',
    'Deleting a user removes their login and their profile: they are signed out at their next request and cannot sign in again. '
    + '🔑 Password link makes a one-time link (valid 7 days, works once) for someone who forgot their password — send it to them and they choose a new one.', true)

  // wording that mentions the old hosting on screen
  patch('src/apps/finance/FinanceApp.jsx', [['free daily Firebase reads', 'free daily database reads']])
  patch('src/apps/finance/pages/DataExport.jsx', [['are held by Firebase; this page', 'are kept in your Cloudflare database (see the README for backups); this page']])
  patch('src/apps/finance/pages/EInvoice.jsx', [['not possible on the free Firebase plan', 'not possible on the free plan']])

  // the app's package.json: no Firebase SDK
  {
    const pkg = JSON.parse(read('package.json'))
    if (!pkg.dependencies || !pkg.dependencies.firebase) throw new Error('package.json: expected a firebase dependency to remove.')
    delete pkg.dependencies.firebase
    write('package.json', JSON.stringify(pkg, null, 2) + '\n')
  }
  {
    const cp = JSON.parse(read('cloudflare/package.json'))
    cp.devDependencies = { ...cp.devDependencies, wrangler: '^4.0.0' }          // serving the website from the same Worker (assets with run_worker_first) needs a current wrangler
    write('cloudflare/package.json', JSON.stringify(cp, null, 2) + '\n')
    if (exists('cloudflare/package-lock.json')) fs.rmSync(P('cloudflare/package-lock.json'))      // re-created by npm install
  }

  // ── 3. project files ───────────────────────────────────────────────────────
  write('cloudflare/wrangler.toml', `name = "ibs-erp"
main = "src/index.js"
compatibility_date = "2025-01-01"

# The website itself: the built app (npm run build -> ../dist) is served by this same Worker. Only /v1/* runs Worker code.
[assets]
directory = "../dist"
binding = "ASSETS"
not_found_handling = "single-page-application"
run_worker_first = ["/v1/*"]
${domain ? `
# The company's own web address. The domain must already be added to THEIR Cloudflare account (Websites -> Add a site);
# on the first deploy Cloudflare creates the DNS record and certificate by itself.
routes = [
  { pattern = "${domain}", custom_domain = true }
]
` : `
# Optional: the company's own web address (domain must be on their Cloudflare account), then deploy again:
# routes = [ { pattern = "erp.their-company.com", custom_domain = true } ]
`}
[[d1_databases]]
binding = "DB"
database_name = "ibs-data"
database_id = "PASTE-D1-DATABASE-ID-HERE"        # printed by: npx wrangler d1 create ibs-data

[vars]
# Websites other than the Worker's own address that may call the API (comma separated) — only needed while developing on this computer.
ALLOWED_ORIGINS = "http://localhost:5173,http://localhost:4173"
# Optional: PBKDF2 rounds for password hashing (10000-100000, default 100000). Lower it ONLY if the free plan reports
# "exceeded CPU time" when people sign in (see README -> Password hashing and the free plan).
# PBKDF2_ITER = "50000"

# Secret (never written in this file):  npx wrangler secret put SESSION_SECRET
# a long random text that signs the session tokens — see README step 4.
`)

  write('.env.production.example', `# Copy to .env.production and fill in (never commit it). Everything here belongs to the CUSTOMER's own accounts.

# Leave empty: the website and the data API are one Cloudflare Worker, so the app calls its own address.
# (Only set it to test against another address, e.g. a Worker running on this computer: http://127.0.0.1:8787)
VITE_API_URL=

# Branding shown before sign-in and in e-mails (after sign-in, Finance -> Company Settings takes over)
VITE_BRAND_PRODUCT=India Business Suite
VITE_BRAND_COMPANY=${customer === 'the customer' ? '' : customer}
VITE_BRAND_SHORT=
VITE_BRAND_CITY=
VITE_BRAND_EMAIL=
VITE_BRAND_NOREPLY=
VITE_BRAND_APP_URL=

# Optional task e-mail notifications (EmailJS, the customer's own account). Leave blank to switch them off.
VITE_EMAILJS_PUBLIC_KEY=
VITE_EMAILJS_SERVICE_ID=
VITE_EMAILJS_TEMPLATE_ASSIGNED=
VITE_EMAILJS_TEMPLATE_COMPLETED=
`)

  // First admin / break-glass reset. Both write SQL for the customer's own D1 and the link to a git-ignored file — never to the screen.
  const sqlHelpers = `import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.dirname(fileURLToPath(import.meta.url))
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'"
const USERNAME_RE = /^[a-z0-9][a-z0-9._@-]{2,63}$/
const site = (() => { const i = process.argv.indexOf('--site'); return i >= 0 ? String(process.argv[i + 1] || '').replace(/\\/+$/, '') : '' })()
const positional = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--site')
const newToken = () => crypto.randomBytes(24).toString('hex')
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex')
const linkFor = (token) => (site || 'https://YOUR-SITE-ADDRESS') + '/set-password?token=' + token
`
  write('setup/seed-admin.mjs', `// Creates the FIRST administrator: writes setup/first-admin.sql and the one-time "choose your password" link (setup/first-admin-link.txt).
//   node setup/seed-admin.mjs <username> "Full Name" [contact-email] --site https://ibs-erp.<your-subdomain>.workers.dev
// Run it once, on a brand-new database. Everyone after the first admin is added in the app (Admin -> Users).
${sqlHelpers}
const [username, name, email = ''] = positional
if (!username || !name) { console.error('Usage: node setup/seed-admin.mjs <username> "Full Name" [contact-email] --site https://your-site-address'); process.exit(1) }
const user = username.trim().toLowerCase()
if (!USERNAME_RE.test(user)) { console.error('A username is 3-64 letters, digits or . _ - @ (no spaces).'); process.exit(1) }

const uid = crypto.randomBytes(14).toString('hex')
const token = newToken()
const now = Date.now()
const profile = JSON.stringify({ name, username: user, email, role: 'admin', departments: [], moduleRights: {}, companies: ['UIPL'], active: true, createdAt: new Date(now).toISOString() })
const sql = [
  // the login first: if this username already exists, the file stops here and nothing else is written
  'INSERT INTO accounts(username,uid,setup_hash,setup_exp,created) VALUES(' + q(user) + ',' + q(uid) + ',' + q(sha256(token)) + ',' + (now + 7 * 86400e3) + ',' + now + ');',
  'INSERT INTO docs(col,id,data,v,u) VALUES(' + q('users') + ',' + q(uid) + ',' + q(profile) + ',1,' + now + ');',
  'INSERT INTO colstamp(col,u) VALUES(' + q('users') + ',' + now + ') ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u);',
  '',
].join('\\n')
fs.writeFileSync(path.join(dir, 'first-admin.sql'), sql)
fs.writeFileSync(path.join(dir, 'first-admin-link.txt'), linkFor(token) + '\\n')
console.log('Wrote setup/first-admin.sql and setup/first-admin-link.txt (the link works once and for 7 days — keep it private).')
console.log('Next, from the cloudflare folder:  npx wrangler d1 execute ibs-data --remote --file=../setup/first-admin.sql')
console.log('Then open the link in setup/first-admin-link.txt and choose the administrator password.')
`)

  write('setup/reset-password.mjs', `// Break-glass: a new one-time password link for ANY login, straight on the database — for when the administrator is locked out
// (a normal reset is Admin -> Users -> Password link). Writes setup/reset.sql and the link (setup/reset-link.txt).
//   node setup/reset-password.mjs <username> --site https://ibs-erp.<your-subdomain>.workers.dev
// then, from the cloudflare folder:  npx wrangler d1 execute ibs-data --remote --file=../setup/reset.sql
${sqlHelpers}
const [username] = positional
if (!username) { console.error('Usage: node setup/reset-password.mjs <username> --site https://your-site-address'); process.exit(1) }
const user = username.trim().toLowerCase()
const token = newToken()
const sql = 'UPDATE accounts SET setup_hash = ' + q(sha256(token)) + ', setup_exp = ' + (Date.now() + 7 * 86400e3) + ', fails = 0, locked_until = 0 WHERE username = ' + q(user) + ';\\n'
fs.writeFileSync(path.join(dir, 'reset.sql'), sql)
fs.writeFileSync(path.join(dir, 'reset-link.txt'), linkFor(token) + '\\n')
console.log('Wrote setup/reset.sql and setup/reset-link.txt (the link works once and for 7 days — keep it private).')
console.log('Next, from the cloudflare folder:  npx wrangler d1 execute ibs-data --remote --file=../setup/reset.sql')
console.log('Nothing changes if that username does not exist. The old password keeps working until the link is used.')
`)

  const gi = exists('.gitignore') ? read('.gitignore').replace(/\s*$/, '\n') : ''
  write('.gitignore', gi + `
# one-time sign-in links and the SQL that creates them (private)
setup/*.sql
setup/*-link.txt
cloudflare/.dev.vars
.env.production
`)

  const who = customer === 'the customer' ? 'customer installation' : customer
  write('README.md', [
    `# India Business Suite — ${who}`,
    '',
    'CRM, Finance, HR, Projects, Services, Sales Engineering and Admin in one web app. One installation = one company.',
    'It runs entirely on the customer\'s own **Cloudflare** account: one Worker serves the website, signs people in (username + password) and stores the data in a D1 database.',
    'There is **no Firebase, no Google account and no third-party sign-in** — nothing is shared with any other installation, and the database starts empty.',
    '',
    '## What you need from the customer',
    '- A **Cloudflare** account (free plan is enough to start)',
    '- The first administrator\'s **name** and the **username** they want (e-mail is optional)',
    '- Optional: an **EmailJS** account for task e-mails',
    '',
    'Log in to Cloudflare yourself (`npx wrangler login`, in a browser) — passwords and tokens are never typed into scripts or chat.',
    '',
    '## Setup (about 20 minutes)',
    '',
    '### 1. Build the website',
    'Copy `.env.production.example` to `.env.production` and fill in the `VITE_BRAND_*` names (leave `VITE_API_URL` empty). Then:',
    '```',
    'npm install',
    'npm run build',
    '```',
    '',
    '### 2. Create the database',
    '```',
    'cd cloudflare',
    'npm install',
    'npx wrangler login',
    'npx wrangler d1 create ibs-data         # copy the printed database_id into cloudflare/wrangler.toml',
    'npx wrangler d1 execute ibs-data --remote --file=schema.sql',
    '```',
    '',
    '### 3. Publish the Worker (website + API)',
    '```',
    'npx wrangler deploy                      # prints https://ibs-erp.<subdomain>.workers.dev  — this is the address of the app',
    '```',
    '',
    '### 4. Set the session secret (once)',
    'Make a long random text and give it to the Worker. It signs the "you are signed in" tokens; keep it private and do not change it later (everyone would be signed out).',
    '```',
    'node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"     # prints a random text: copy it',
    'npx wrangler secret put SESSION_SECRET                                           # paste it when asked',
    '```',
    '',
    '### 5. Create the first administrator',
    '```',
    'cd ..',
    'node setup/seed-admin.mjs <username> "Admin Name" admin@their-company.com --site https://ibs-erp.<subdomain>.workers.dev',
    'cd cloudflare',
    'npx wrangler d1 execute ibs-data --remote --file=../setup/first-admin.sql',
    '```',
    'Open the link saved in `setup/first-admin-link.txt` (it works once, for 7 days) and choose the administrator\'s password. Delete the two `first-admin` files afterwards.',
    '',
    '### 6. First use',
    '1. **Finance → Company Settings**: legal name, GSTIN, PAN, address, bank details, logo, invoice terms. The header, invoices and e-mails use these.',
    '2. **Admin → Users**: add the team. Give each person a **username** and either type a starting password (8+ characters) or leave it empty — you then get a one-time link to send them, and they choose their own password.',
    '3. Finance → set up the chart of accounts / opening balances, add customers and vendors.',
    '',
    '## Passwords: how people sign in, change and reset',
    '- **Sign in:** username + password. Five wrong passwords in a row lock that login for 10 minutes. Passwords are stored only as salted hashes; nobody — not even the administrator — can read them.',
    '- **Change my own password:** the 🔑 button at the top of the app (asks for the old password).',
    '- **Forgot password:** an administrator opens **Admin → Users → 🔑 Password link** for that person and sends them the link (valid 7 days, works once). The person opens it and chooses a new password. Their old password keeps working until they do.',
    '- **The administrator is locked out** (forgot their own password and no other admin exists): run `node setup/reset-password.mjs <username> --site <address>` and then `npx wrangler d1 execute ibs-data --remote --file=../setup/reset.sql` from the `cloudflare` folder. It needs the customer\'s Cloudflare login, so only the person who runs the Cloudflare account can do it. Tip: keep at least two administrators.',
    '- **Switching someone off:** Admin → Users → Disable (they can no longer sign in, and their open sessions stop working). **Delete** removes their login for good.',
    '- **Reset by e-mail ("send me a reset link") is not included.** It needs an e-mail-sending service (for example Resend or Brevo: an account, an API key stored as a Worker secret, a verified sender address) and an e-mail address on every user. It can be added once the customer picks a service.',
    '',
    '## Password hashing and the free plan',
    'Passwords are hashed with PBKDF2 (100,000 rounds), which takes real CPU time on every sign-in and every password change. The Cloudflare **free** plan allows about 10 ms of CPU per request and may refuse sign-ins with *"exceeded CPU time"*.',
    'If that happens, either switch to the **Workers Paid** plan (about $5 / month; also lifts the daily request limit) or lower the rounds: uncomment `PBKDF2_ITER` in `cloudflare/wrangler.toml` (e.g. `"30000"`) and run `npx wrangler deploy`. Existing passwords keep working — each stores the rounds it was made with — and new / changed passwords use the new value.',
    '',
    '## Notes',
    '- **Branding:** `VITE_BRAND_*` covers the sign-in page, browser tab and e-mails; after sign-in everything comes from Company Settings.',
    '- **Second entity:** the app can keep books for a second legal entity. Internally the two entities carry fixed keys (`UIPL`, `Wayzim`); the names shown on screen come from Company Settings. If the customer needs only one company, simply use the first.',
    '- **Own address:** in Cloudflare → Workers & Pages → this Worker → Settings → Domains you can attach the customer\'s own domain. Nothing else needs to change (the app calls its own address).',
    '- **Costs:** the free plan covers a small team (about 100,000 requests / day, 5 GB database). Upgrade if usage grows; see the Plan & Usage page in Admin.',
    '- **Backup:** `npx wrangler d1 export ibs-data --remote --output=backup.sql` (run from `cloudflare/`) — schedule it weekly.',
    '- **Updating later:** `npm run build`, then `npx wrangler deploy` from `cloudflare/`. If `cloudflare/migrations/` has a new file, run it on the database first.',
    '- **Many users at once:** each screen downloads a collection once, then asks only "what changed since?". Two people saving the same record cannot overwrite each other silently, and invoice / journal / project numbers are handed out one at a time with the save, so none repeats.',
    '- **Trying it on this computer:** create `cloudflare/.dev.vars` containing `SESSION_SECRET=any-long-text`, run `npx wrangler d1 execute ibs-data --local --file=schema.sql` and `npx wrangler dev --local` in `cloudflare/`, then `npm run dev` with `VITE_API_URL=http://127.0.0.1:8787`.',
    '',
  ].join('\n'))

  write('cloudflare/README.md', [
    '# Website + data API (Cloudflare Worker + D1)',
    '',
    'One Worker serves the built website (`../dist`), signs people in, and stores every document of the app as JSON in a D1 database.',
    'Setup steps are in the main `README.md`.',
    '',
    '- `src/index.js` — the Worker (`/v1/list`, `/v1/get`, `/v1/stamps`, `/v1/count`, `/v1/commit`, and `/v1/auth/*`)',
    '- `src/auth.js` — usernames and passwords (salted PBKDF2), session tokens, one-time password links, lock-out after 5 wrong passwords',
    '- `src/rules.js` — who may read / write what',
    '- `src/docops.js` — how a write changes a document',
    '- `schema.sql` — the tables (`docs`, `colstamp`, `tomb`, `accounts`); a new database needs only this file',
    '- `migrations/` — only for a database created from an older `schema.sql`: run each file once, in order, **before** deploying a newer Worker (`npx wrangler d1 execute ibs-data --remote --file=migrations/001-delta-sync.sql`). A database made from this `schema.sql` already has everything.',
    '- Secrets: `SESSION_SECRET` (`npx wrangler secret put SESSION_SECRET`). Optional variable: `PBKDF2_ITER`.',
    '',
  ].join('\n'))

  // ── 4. nothing of Firebase may be left ─────────────────────────────────────
  if (exists('.env.example')) fs.rmSync(P('.env.example'))      // the old example lists the Firebase variables; .env.production.example replaces it
  const left = []
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === 'dist') continue
      const p = path.join(d, e.name)
      if (e.isDirectory()) { walk(p); continue }
      const rel = path.relative(out, p).split(path.sep).join('/')
      if (/\.(png|jpg|ico|woff2?)$/.test(e.name) || e.name === 'package-lock.json') continue
      const text = fs.readFileSync(p, 'utf8')
      if (/from ['"]firebase(\/|['"])/.test(text) || /firebaseapp\.com|firebaseio|identitytoolkit|securetoken|gstatic\.com\/firebasejs|VITE_FIREBASE/i.test(text)) left.push(rel)
    }
  }
  walk(out)
  for (const f of ['firebase.json', '.firebaserc', 'firestore.rules']) if (exists(f)) left.push(f)
  if (left.length) throw new Error('The own-signin package still refers to Firebase in:\n  ' + left.join('\n  '))
}
