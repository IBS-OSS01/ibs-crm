// Builds a clean, white-labelled copy of the app for a new customer: none of the original company's data,
// keys, addresses or accounts — just the code, blank config, and a setup guide.
//
//   node scripts/make-customer-package.mjs <outDir> [--name "Customer Name"] [--entity-name "Company Name"] [--without-saleseng] [--force] [--with-firebase]
//
// By default the package has its OWN sign-in (username + password kept in the customer's Cloudflare D1 — no Firebase at all);
// package-variants/own-signin/apply.mjs converts the copied source. --with-firebase builds the older edition that signs in through the customer's Firebase project.
// Nothing is deployed and nothing is sent anywhere; the customer's Cloudflare / e-mail details are filled in later
// (see the README written into the package).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const flag = (n) => args.includes(n)
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
const outDir = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--name' && args[i - 1] !== '--domain' && args[i - 1] !== '--entity-name')
if (!outDir) {
  console.error('Usage: node scripts/make-customer-package.mjs <outDir> [--name "Customer Name"] [--domain erp.their-company.com] [--entity-name "Company Name"] [--without-saleseng] [--force] [--with-firebase]')
  process.exit(1)
}
const customer = opt('--name') || 'the customer'
const domain = (opt('--domain') || '').trim().toLowerCase()
if (domain && !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(domain)) { console.error(`--domain "${domain}" is not a valid host name.`); process.exit(1) }
const entityName = (opt('--entity-name') || '').trim()
const withoutSaleseng = flag('--without-saleseng')
const OWN = !flag('--with-firebase')
const out = path.resolve(outDir)
if (out === root || out.startsWith(root + path.sep)) { console.error('Output folder must be outside the project.'); process.exit(1) }
if (fs.existsSync(out) && fs.readdirSync(out).length) {
  if (!flag('--force')) { console.error(`${out} is not empty (use --force to replace it).`); process.exit(1) }
  fs.rmSync(out, { recursive: true, force: true })
}

// ── 1. Which files go in ─────────────────────────────────────────────────────
// git knows the tracked files; --others picks up new files that are not committed yet.
const listed = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, maxBuffer: 64 * 1024 * 1024 })
  .toString('utf8').split('\0').filter(Boolean)

const EXCLUDE_DIRS = ['docs/', '.claude/', 'tools/', 'infrastructure/', 'scripts/', 'tests/', 'backend/', 'frontend/', 'mobile/', 'services/', 'dist/', 'node_modules/', 'cloudflare/node_modules/', '.firebase/', 'package-variants/']
const EXCLUDE_FILES = new Set([
  'statistics.txt', 'run.bat', 'project_structure.txt', 'CHANGELOG.md', 'LICENSE', 'README.md', '.firebaserc', 'firebase.json',
  'firestore.rules', 'firestore.indexes.json', 'cloudflare/README.md', 'cloudflare/wrangler.toml',
  'src/apps/finance/utils/zohoPayrollData.js',   // the original company's payroll figures
])
const files = listed.filter((f) => {
  if (!fs.existsSync(path.join(root, f))) return false                      // deleted but still in the index
  if (EXCLUDE_FILES.has(f)) return false
  if (EXCLUDE_DIRS.some((d) => f.startsWith(d))) return false
  if (/^\.env($|\.)/.test(path.basename(f)) && f !== '.env.example') return false
  if (/\.(log|txt)$/.test(f) && !f.startsWith('public/')) return false     // stray listings / logs
  return true
})

for (const f of files) {
  const dest = path.join(out, f)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(path.join(root, f), dest)
}

// ── helpers ──────────────────────────────────────────────────────────────────
const P = (...p) => path.join(out, ...p)
const read = (rel) => fs.readFileSync(P(rel), 'utf8')
const write = (rel, text) => { fs.mkdirSync(path.dirname(P(rel)), { recursive: true }); fs.writeFileSync(P(rel), text) }
const rewrite = (rel, fn) => {
  const before = read(rel), after = fn(before)
  if (after === before) throw new Error(`Nothing changed in ${rel} — the package script is out of date with the source.`)
  write(rel, after)
}

// ── 2. Neutralise the original company's fallbacks ───────────────────────────
write('src/lib/brandConfig.js', `// Build-time identity of this installation. No Firebase / browser imports, so tests and plain-JS utilities can use it too.
// Build-time values (VITE_BRAND_*) are what the sign-in page, browser tab and e-mails show;
// once an admin fills in Finance → Company Settings, the signed-in app shows those details instead (useBrand in brand.js).
const env = (import.meta.env) || {}

export const BRAND = {
  productName: env.VITE_BRAND_PRODUCT || 'India Business Suite',
  companyName: env.VITE_BRAND_COMPANY || env.VITE_COMPANY_NAME || '',
  companyShort: env.VITE_BRAND_SHORT || env.VITE_COMPANY_NAME || '',
  city: env.VITE_BRAND_CITY || '',
  supportEmail: env.VITE_BRAND_EMAIL || '',
  noReplyEmail: env.VITE_BRAND_NOREPLY || '',
  appUrl: env.VITE_BRAND_APP_URL || '',
  // The Firebase console project (used for the "usage" link on the admin Plan page)
  firebaseProject: env.VITE_FIREBASE_PROJECT_ID || '',
  // E-mail notifications (EmailJS). Blank = notifications switched off.
  emailjs: {
    publicKey: env.VITE_EMAILJS_PUBLIC_KEY ?? '',
    serviceId: env.VITE_EMAILJS_SERVICE_ID ?? '',
    templateTaskAssigned: env.VITE_EMAILJS_TEMPLATE_ASSIGNED ?? '',
    templateTaskCompleted: env.VITE_EMAILJS_TEMPLATE_COMPLETED ?? '',
  },
}
`)

if (!OWN) rewrite('src/lib/firebase-config.js', (s) => s.replace(/(env\.VITE_FIREBASE_\w+\s*\|\|\s*)(["'])[^"']*\2/g, '$1""'))
rewrite('src/lib/apiConfig.js', (s) => s.replace(/(\|\|\s*)'https?:\/\/[^']*'/, "$1''"))
write('src/apps/finance/utils/companyDefaults.js', `// Starting values for Finance → Company Settings. Empty on a customer installation: the admin types the company's own details in.
export const COMPANY_DEFAULTS = {}
`)

// Entries that rebuild the original company's own books — not meaningful for a new installation.
write('src/apps/finance/utils/zohoFixes.js', `// Not used on a customer installation (these were one-off corrections to the original company's books).
export function buildZohoFixes() { return [] }
`)
write('src/apps/finance/utils/zohoSync.js', `// Not used on a customer installation (these were one-off syncs from the original company's Zoho books).
export function buildZohoSync() { return [] }
`)
write('src/apps/finance/utils/payrollMirror.js', `// Not used on a customer installation (it mirrored the original company's payroll).
export function buildPayrollMirror() { return [] }
`)

// ── 3. Project files for the customer ───────────────────────────────────────
const slug = customer.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'customer'
const pkg = JSON.parse(read('package.json'))
pkg.name = `ibs-${slug}`
pkg.version = '1.0.0'
write('package.json', JSON.stringify(pkg, null, 2) + '\n')

if (!OWN) {
write('firebase.json', JSON.stringify({
  hosting: {
    public: 'dist',
    ignore: ['firebase.json', '**/.*', '**/node_modules/**'],
    rewrites: [{ source: '**', destination: '/index.html' }],
    headers: [{ source: '**/*.@(js|css)', headers: [{ key: 'Cache-Control', value: 'max-age=31536000' }] }],
  },
}, null, 2) + '\n')
write('.firebaserc', JSON.stringify({ projects: { default: 'YOUR-FIREBASE-PROJECT-ID' } }, null, 2) + '\n')

write('cloudflare/wrangler.toml', `name = "ibs-api"
main = "src/index.js"
compatibility_date = "2025-01-01"

[[d1_databases]]
binding = "DB"
database_name = "ibs-data"
database_id = "PASTE-D1-DATABASE-ID-HERE"        # printed by: npx wrangler d1 create ibs-data

[vars]
FIREBASE_PROJECT_ID = "YOUR-FIREBASE-PROJECT-ID"  # the Firebase project that signs people in
# Websites allowed to call the API (comma separated): the hosting address(es) of the app
ALLOWED_ORIGINS = "https://YOUR-FIREBASE-PROJECT-ID.web.app,https://YOUR-FIREBASE-PROJECT-ID.firebaseapp.com,http://localhost:5173,http://localhost:4173"
`)

write('.env.production.example', `# Copy to .env.production and fill in (never commit it). Everything here belongs to the CUSTOMER's own accounts.

# Firebase (sign-in + hosting): Firebase console -> Project settings -> Your apps -> Web app
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=

# Cloudflare Worker (data API) — printed by "wrangler deploy", e.g. https://ibs-api.<subdomain>.workers.dev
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

// First-admin helper: a brand-new database has no users, and nobody can sign in until one admin profile exists.
write('setup/seed-admin.mjs', `// Writes setup/first-admin.sql — the profile that lets the first person in as admin.
//   node setup/seed-admin.mjs <firebase-uid> "Full Name" admin@their-company.com
// <firebase-uid> is the "User UID" shown in Firebase console -> Authentication -> Users, after you add that person there.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const [uid, name, email] = process.argv.slice(2)
if (!uid || !name || !email) {
  console.error('Usage: node setup/seed-admin.mjs <firebase-uid> "Full Name" email')
  process.exit(1)
}
if (!/^[A-Za-z0-9_-]{6,128}$/.test(uid)) { console.error('That does not look like a Firebase UID.'); process.exit(1) }
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'"
const now = Date.now()
const doc = JSON.stringify({ name, email, role: 'admin', departments: [], moduleRights: {}, companies: ['UIPL'], active: true, createdAt: now })
const sql = [
  'INSERT OR REPLACE INTO docs(col,id,data,v,u) VALUES(' + q('users') + ',' + q(uid) + ',' + q(doc) + ',1,' + now + ');',
  'INSERT OR REPLACE INTO colstamp(col,u) VALUES(' + q('users') + ',' + now + ');',
  '',
].join('\\n')
const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'first-admin.sql')
fs.writeFileSync(file, sql)
console.log('Wrote ' + file + '\\nNow run (from the cloudflare folder):\\n  npx wrangler d1 execute ibs-data --remote --file=../setup/first-admin.sql')
`)

write('README.md', [
  `# India Business Suite — ${customer === 'the customer' ? 'customer installation' : customer}`,
  '',
  'CRM, Finance, HR, Projects, Services, Sales Engineering and Admin in one web app. One installation = one company:',
  'its own Firebase project (sign-in + website), its own Cloudflare Worker + database (the data), its own e-mail account.',
  'Nothing is shared with any other installation, and the database starts empty.',
  '',
  '## What you need from the customer',
  '- A Google account for the **Firebase** project (sign-in and hosting) — free Spark plan is enough',
  '- A **Cloudflare** account (the data API and database) — free plan is enough',
  '- Optional: an **EmailJS** account for task e-mails',
  '- The name of the person who will be the first admin, and their e-mail',
  '',
  'Log in to the CLIs yourself (`firebase login`, `npx wrangler login`) — passwords are never typed into scripts or chat.',
  '',
  '## Setup (about 30 minutes)',
  '',
  '### 1. Firebase (sign-in + website)',
  '1. [console.firebase.google.com](https://console.firebase.google.com) → *Add project*. Note the **Project ID**.',
  '2. *Build → Authentication → Get started → Email/Password → Enable*.',
  '3. *Authentication → Users → Add user* for the first admin (e-mail + a temporary password). Copy that user\'s **User UID**.',
  '4. *Project settings → Your apps → Web app (</>)* → register an app → copy the config values.',
  '5. *Build → Hosting → Get started* (no need to follow the wizard).',
  '6. Put the Project ID into `.firebaserc`.',
  '',
  '### 2. Cloudflare (data)',
  '```',
  'cd cloudflare',
  'npm install',
  'npx wrangler login',
  'npx wrangler d1 create ibs-data         # copy database_id into wrangler.toml',
  '```',
  'Edit `cloudflare/wrangler.toml`: `database_id`, `FIREBASE_PROJECT_ID`, and the two hosting addresses in `ALLOWED_ORIGINS`.',
  '```',
  'npx wrangler d1 execute ibs-data --remote --file=schema.sql',
  'cd ..',
  'node setup/seed-admin.mjs <FIREBASE-UID> "Admin Name" admin@their-company.com',
  'cd cloudflare',
  'npx wrangler d1 execute ibs-data --remote --file=../setup/first-admin.sql',
  'npx wrangler deploy                      # prints https://ibs-api.<subdomain>.workers.dev',
  '```',
  '',
  '### 3. Build and publish the website',
  '1. Copy `.env.production.example` to `.env.production` and fill in the Firebase values, `VITE_API_URL` (the Worker address) and the `VITE_BRAND_*` names.',
  '2. ```',
  '   npm install',
  '   npm run build',
  '   npx firebase login',
  '   npx firebase deploy --only hosting',
  '   ```',
  '',
  '### 4. First sign-in',
  '1. Open the hosting address and sign in as the first admin.',
  '2. **Finance → Company Settings**: legal name, GSTIN, PAN, address, bank details, logo, invoice terms. The app\'s header, invoices and e-mails use these.',
  '3. **Admin → User Management**: add the rest of the team (create their Firebase sign-in in the console first, then add their profile and module rights here).',
  '4. Finance → set up the chart of accounts / opening balances, add customers and vendors.',
  '',
  '## Notes',
  '- **Branding:** `VITE_BRAND_*` covers the sign-in page, browser tab and e-mails; after sign-in everything comes from Company Settings.',
  '- **Second entity:** the app can keep books for a second legal entity. Internally the two entities carry fixed keys (`UIPL`, `Wayzim`); the names shown on screen come from Company Settings. If the customer needs only one company, simply use the first.',
  '- **Costs:** free plans cover a small team (Cloudflare free: ~100k requests/day, 5 GB database; Firebase Spark: 10 GB hosting). Upgrade if usage grows.',
  '- **Backup:** `npx wrangler d1 export ibs-data --remote --output=backup.sql` (run from `cloudflare/`) — schedule it weekly.',
  '- **Updating later:** build a newer version and `firebase deploy --only hosting`; redeploy the Worker with `npx wrangler deploy` when `cloudflare/src` changes. If `cloudflare/migrations/` has a new file, run it on the database first.',
  '- **Many users at once:** each screen downloads a collection once, then asks only "what changed since?" (a tiny check, then just the changed records). Two people saving the same record cannot overwrite each other silently, and invoice / journal / project numbers are handed out one at a time with the save, so none repeats.',
  '',
].join('\n'))

write('cloudflare/README.md', [
  '# Data API (Cloudflare Worker + D1)',
  '',
  'Stores every document of the app as JSON in one D1 table and checks the Firebase sign-in token on each call.',
  'Setup steps are in the main `README.md`.',
  '',
  '- `src/index.js` — the Worker (`/v1/list`, `/v1/get`, `/v1/stamps`, `/v1/count`, `/v1/commit`)',
  '- `src/rules.js` — who may read / write what',
  '- `src/auth.js` — verifies the Firebase ID token (project set by `FIREBASE_PROJECT_ID` in `wrangler.toml`)',
  '- `src/docops.js` — how a write changes a document',
  '- `schema.sql` — the three tables (`docs`, `colstamp`, `tomb`); a new database needs only this file',
  '- `migrations/` — only for a database created from an older `schema.sql`: run each file once, in order, **before** deploying a newer Worker (`npx wrangler d1 execute ibs-data --remote --file=migrations/001-delta-sync.sql`)',
  '',
].join('\n'))

} else {
  // Own sign-in edition: replaces the Firebase-specific parts above and writes the Cloudflare-only project files.
  const { applyOwnSignin } = await import('../package-variants/own-signin/apply.mjs')
  applyOwnSignin({ out, customer, domain })
}

if (entityName || withoutSaleseng) {
  // One-company edition: the second entity's names disappear from every screen; optionally the Sales Engineering module is removed.
  const { applySingleEntity } = await import('../package-variants/single-entity/apply.mjs')
  applySingleEntity({ out, name: entityName || customer, withoutSaleseng })
}

// ── 4. Self-check: nothing of the original company may be left ───────────────
const FORBIDDEN = [/udishtha/i, /uipl-erp/i, /sankharbanda/i, /3uqAo5easMGfnJi78/, /AIzaSy[\w-]{20,}/, /operations@/i, /d1500240/, /service_nanuhzc/, /template_0op9m3x/, /template_514dw5r/, /27AADCU8036C1ZF/, /AADCU8036C/]
const hits = []
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name)
    if (e.isDirectory()) { walk(p); continue }
    if (/\.(png|jpg|ico|woff2?|lock)$/.test(e.name) || e.name === 'package-lock.json') continue
    const text = fs.readFileSync(p, 'utf8')
    for (const re of FORBIDDEN) if (re.test(text)) hits.push(`${path.relative(out, p)}  ~ ${re}`)
  }
}
walk(out)
if (hits.length) {
  console.error('\nThe package still contains the original company\'s details:\n  ' + hits.join('\n  '))
  process.exit(2)
}

console.log(`Customer package written to ${out}`)
console.log(`  ${files.length} source files, no original-company data. Next: cd "${out}" && npm install && npm run build`)
console.log('  Setup guide: README.md in that folder.')
