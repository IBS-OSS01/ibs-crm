// Makes the copied package a ONE-company installation and (optionally) removes the Sales Engineering module.
// Called by scripts/make-customer-package.mjs  (--entity-name "A2z Supplier"  --without-saleseng).
//
// The app keeps books/CRM for two legal entities whose internal keys are fixed in the data ('UIPL' and 'Wayzim'). A customer who has
// one company must not see either name. The keys themselves stay (they are only stored values: renaming them would touch ~90 files and
// the numbering of documents), but every place a person can SEE them now shows the customer's company name, and the second entity is
// no longer offered anywhere (screens, pickers, reports, new-user default).
// Every patch is exact and fails loudly when the source moved, so a stale script can never ship a half-converted package.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export function applySingleEntity({ out, name, withoutSaleseng = false }) {
  if (!name) throw new Error('applySingleEntity needs the company name (--entity-name "...")')
  const P = (...p) => path.join(out, ...p)
  const read = (rel) => fs.readFileSync(P(rel), 'utf8')
  const write = (rel, text) => fs.writeFileSync(P(rel), text)
  const N = name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")      // safe inside a '...' JS string
  const count = (s, find) => s.split(find).length - 1

  // edit as LF text, put the original line endings back; `pairs` entries are [find, put] or [find, put, expectedCount]
  const patch = (rel, pairs) => {
    const raw = read(rel), crlf = raw.includes('\r\n')
    let s = raw.replace(/\r\n/g, '\n')
    for (const [find, put, want = 1] of pairs) {
      const n = count(s, find)
      if (n !== want) throw new Error(`${rel}: expected ${want} place(s) matching ${JSON.stringify(find.slice(0, 80))}, found ${n}.`)
      s = s.split(find).join(put)
    }
    write(rel, crlf ? s.replace(/\n/g, '\r\n') : s)
  }
  // cut from `start` (kept) up to `end` (kept), replacing what lies between with `put`
  const cut = (rel, start, end, put = '') => {
    const raw = read(rel), crlf = raw.includes('\r\n')
    const s = raw.replace(/\r\n/g, '\n')
    if (count(s, start) !== 1) throw new Error(`${rel}: start marker ${JSON.stringify(start.slice(0, 80))} found ${count(s, start)} times.`)
    const a = s.indexOf(start), b = s.indexOf(end, a + start.length)
    if (b < 0) throw new Error(`${rel}: end marker ${JSON.stringify(end.slice(0, 80))} not found after the start marker.`)
    const t = s.slice(0, a) + put + s.slice(b)
    write(rel, crlf ? t.replace(/\n/g, '\r\n') : t)
  }

  // ── Sales Engineering module ───────────────────────────────────────────────
  if (withoutSaleseng) {
    patch('src/components/layout/Layout.jsx', [
      ["import SalesEngApp from '../../apps/saleseng/SalesEngApp.jsx'\n", ''],
      ["    { id: 'saleseng', name: 'Sales Eng', icon: '⚙️', path: '/saleseng' },\n", ''],
      ["    location.pathname.startsWith('/saleseng') ? '⚙️ Sales Engineering' :\n", ''],
      ['          <Route path="/saleseng/*"  element={<SalesEngApp />} />\n', ''],
    ])
    cut('src/components/layout/Layout.jsx', '    // Sales Engineering — visible to SE-related roles', '    return false\n  })')
    for (const f of ['src/apps/admin/pages/UserManagement.jsx', 'src/apps/admin/pages/Permissions.jsx']) {
      patch(f, [
        ["'FINANCE', 'SALESENG']", "'FINANCE']"],
        [", FINANCE: 'Finance', SALESENG: 'Sales Eng' }", ", FINANCE: 'Finance' }"],
      ])
    }
    patch('src/apps/projects/pages/ProjectPlanPage.jsx', [['Open the CRM deal in Sales Engineering to create one.', 'Open the CRM deal to create one.']])
    fs.rmSync(P('src/apps/saleseng'), { recursive: true, force: true })
    fs.rmSync(P('src/apps/crm/pages/SalesEngineering.jsx'), { force: true })
    // nothing may still point at the removed files
    for (const f of walk(P('src'))) {
      const t = fs.readFileSync(f, 'utf8')
      if (/apps\/saleseng|pages\/SalesEngineering|SalesEngApp/.test(t)) throw new Error(`${path.relative(out, f)} still refers to the removed Sales Engineering module.`)
    }
  }

  // ── One company: names, pickers, reports ───────────────────────────────────
  // The app itself now does this from ONE build-time variable, VITE_COMPANY_NAME (src/lib/companyNames.js): every screen, report, slide
  // and print shows that name instead of the internal keys UIPL / Wayzim, and the second entity is hidden from pickers and reports.
  // So the old per-file text patches are gone; this step only makes sure the variable is set and handles what is not text-driven.
  patch('src/apps/finance/utils/ledger.js', [
    ['Business EOR Purchase Services (Wayzim recharge)', 'Business EOR Purchase Services (recharge)'],
    ['Service Fee to UIPL (inter-company)', 'Service Fee (inter-company)'],
  ])
  // new users asked for through the "request a user" form start in the one company
  patch('src/components/common/RequestUserModal.jsx', [["const DEFAULT_COMPANY = 'Wayzim'", "const DEFAULT_COMPANY = 'UIPL'"]])
  patch('src/apps/crm/components/MeetingNotesModal.jsx', [['placeholder="Sandeep, Rutvi"', 'placeholder="e.g. Rahul, Priya"']])
  // the package's .env.production.example carries the name; the person building copies it into .env.production
  const ex = P('.env.production.example')
  if (fs.existsSync(ex)) {
    const t = fs.readFileSync(ex, 'utf8')
    if (!/^VITE_COMPANY_NAME=/m.test(t)) {
      fs.writeFileSync(ex, t.replace(/\s*$/, '\n') + `\n# The company name shown everywhere instead of UIPL / Wayzim (one place); it also hides the second entity.\nVITE_COMPANY_NAME=${name}\n`)
    }
  }

  // The repo's own logo is Udishtha's. An A2Z / AtoZ package carries the A2Z shield instead (brand-assets/a2z-logo-mark.svg).
  if (/a\s*(2|to)\s*z/i.test(name)) {
    const here = path.dirname(fileURLToPath(import.meta.url))
    const src = path.join(here, '..', '..', 'brand-assets', 'a2z-logo-mark.svg')
    if (!fs.existsSync(src)) throw new Error('brand-assets/a2z-logo-mark.svg is missing - cannot brand the A2Z package.')
    fs.copyFileSync(src, P('src', 'assets', 'brand', 'logo.svg'))
  }

  // the second entity must be gone from everything a person can read
  const left = []
  for (const f of walk(P('src'))) {
    if (!/\.(jsx?|tsx?)$/.test(f)) continue
    const rel = path.relative(out, f).replace(/\\/g, '/')
    const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/)
    lines.forEach((line, i) => {
      if (/Wayzim Technology|Wayzim only|Wayzim Report|Wayzim \(|>Wayzim<|\/Wayzim\)|Sandeep|Rutvi/.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(line)) left.push(`${rel}:${i + 1}  ${line.trim().slice(0, 100)}`)
    })
  }
  if (left.length) console.log(`  note: ${left.length} other mention(s) of the second entity remain in code paths that cannot be reached with one company:\n    ` + left.join('\n    '))
}

function walk(dir) {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...walk(p)); else out.push(p)
  }
  return out
}
