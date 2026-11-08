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
  const only = "const COMPANIES = ['UIPL']"
  for (const f of ['src/apps/admin/pages/UserManagement.jsx', 'src/apps/admin/pages/Permissions.jsx', 'src/apps/crm/pages/Sites.jsx', 'src/apps/crm/pages/NewOrder.jsx']) {
    patch(f, [["const COMPANIES = ['UIPL', 'Wayzim']", only]])
  }
  const labels = `const COMPANY_LABELS = { UIPL: '${N}', Wayzim: '${N}' }`
  for (const f of ['src/apps/crm/pages/Pipeline.jsx', 'src/apps/crm/pages/Customers.jsx']) {
    patch(f, [["const COMPANIES = ['UIPL', 'Wayzim']", only], ["const COMPANY_LABELS = { UIPL: 'UIPL', Wayzim: 'Wayzim Technology Co Ltd' }", labels]])
  }
  patch('src/apps/finance/pages/CompanySettings.jsx', [["const COMPANY_LABELS = { UIPL: BRAND.companyShort, Wayzim: 'Wayzim Technology Co Ltd' }", labels]])

  // raw keys rendered on screen
  const shown = `{c === 'UIPL' ? '${N}' : c}`
  patch('src/apps/admin/pages/UserManagement.jsx', [
    ['                    {c}\n                  </button>', `                    ${shown}\n                  </button>`],
    ["bg-blue-100 text-blue-700'}`}>{c}</span>", `bg-blue-100 text-blue-700'}\`}>${shown}</span>`],
  ])
  patch('src/apps/admin/pages/Permissions.jsx', [
    ['title={`Toggle ${c} access`}', "title={`Toggle ${c === 'UIPL' ? '" + N + "' : c} access`}"],
    ['                            {c}\n                          </button>', `                            ${shown}\n                          </button>`],
  ])
  patch('src/apps/crm/pages/Sites.jsx', [['<option key={c} value={c}>{c}</option>', `<option key={c} value={c}>${shown}</option>`]])
  patch('src/apps/crm/pages/NewOrder.jsx', [['<option key={c} value={c}>{c}</option>', `<option key={c} value={c}>${shown}</option>`]])
  patch('src/apps/finance/pages/BankAccounts.jsx', [
    ['<option key={c} value={c}>{c}</option>', `<option key={c} value={c}>${shown}</option>`],
    ['per books — {co}</p>', `per books — {co === 'UIPL' ? '${N}' : co}</p>`],
  ])
  patch('src/apps/finance/pages/Parties.jsx', [['<option key={c}>{c}</option>', `<option key={c} value={c}>${shown}</option>`]])
  patch('src/apps/finance/pages/JournalEntries.jsx', [['<option>UIPL</option>', `<option value="UIPL">${N}</option>`]])
  patch('src/apps/projects/pages/AllPlansPage.jsx', [
    ['          <option value="UIPL">UIPL</option>\n          <option value="Wayzim">Wayzim</option>\n', `          <option value="UIPL">${N}</option>\n`],
  ])
  patch('src/apps/hr/pages/Employees.jsx', [
    ['<option value="UIPL">UIPL</option><option value="Wayzim">Wayzim (employed by UIPL)</option><option value="Both">Both</option>', `<option value="UIPL">${N}</option>`],
    ["Salary, PF and ESIC are always UIPL's — it is the employer.", `Salary, PF and ESIC are always ${N}'s — it is the employer.`],
  ])
  patch('src/apps/finance/components/FinanceUI.jsx', [['title="Wayzim only sells — UIPL handles this on its behalf">UIPL</span>', `>${N}</span>`]])
  patch('src/apps/finance/pages/DayBook.jsx', [['No company on this record — assumed UIPL', 'No company on this record — assumed the default company']])
  patch('src/apps/finance/pages/GeneralLedger.jsx', [['no company field — defaulted to UIPL', 'no company field — defaulted to the default company']])
  patch('src/apps/finance/utils/ledger.js', [
    ['Business EOR Purchase Services (Wayzim recharge)', 'Business EOR Purchase Services (recharge)'],
    ['Service Fee to UIPL (inter-company)', 'Service Fee (inter-company)'],
  ])
  // new users asked for through the "request a user" form start in the one company
  patch('src/components/common/RequestUserModal.jsx', [["const DEFAULT_COMPANY = 'Wayzim'", "const DEFAULT_COMPANY = 'UIPL'"]])

  // CRM
  patch('src/apps/crm/pages/CRMDashboard.jsx', [
    ['label: BRAND.companyShort, subtitle: BRAND.companyName,', `label: '${N}', subtitle: '${N}',`],
    ["label: 'Wayzim Technology Co Ltd', subtitle: 'Wayzim Technology Co Ltd',", `label: '${N}', subtitle: '${N}',`],
    ["const availableCompanies = isSalesAssistant ? ['Wayzim'] : ['UIPL', 'Wayzim']", "const availableCompanies = ['UIPL']"],
  ])
  patch('src/apps/crm/pages/Targets.jsx', [
    ["label: 'UIPL',                   cls:", `label: '${N}', cls:`],
    ["label: 'Wayzim Technology Co Ltd', cls:", `label: '${N}', cls:`],
    ["    ? ['UIPL', 'Wayzim']\n    : userCos.filter(c => ['UIPL', 'Wayzim'].includes(c))", "    ? ['UIPL']\n    : userCos.filter(c => ['UIPL'].includes(c))"],
  ])
  patch('src/apps/crm/pages/Pipeline.jsx', [
    ['UIPL won opportunities auto-create a Finance project. Wayzim won opportunities promote the site only.', 'Won opportunities auto-create a Finance project.'],
  ])
  patch('src/apps/crm/pages/Pipeline.jsx', [
    ['            Wayzim (view only)\n', `            ${N} (view only)\n`],
    ["{['all', 'UIPL', 'Wayzim'].map(co => (", "{['all', 'UIPL'].map(co => ("],
  ])
  patch('src/apps/crm/components/PipelineImportModal.jsx', [
    ["label: 'Company (UIPL/Wayzim)'", "label: 'Company'"],
    ["label: 'Entity (UIPL/Wayzim)'", "label: 'Entity'", 2],
  ])
  patch('src/apps/crm/components/MeetingNotesModal.jsx', [
    ['UIPL / Our Team', `${N} / Our Team`],
    ['placeholder="Sandeep, Rutvi"', 'placeholder="e.g. Rahul, Priya"'],
  ])

  // Bi-weekly report: one report (the second entity's card, its download and its slide map are removed)
  const BW = 'src/apps/crm/pages/BiWeeklyReport.jsx'
  patch(BW, [
    ["companyLabel:   'Wayzim Technology Co Ltd',", `companyLabel:   '${N}',`],
    ['<h3 className="text-base font-bold text-blue-800">UIPL Report</h3>', `<h3 className="text-base font-bold text-blue-800">${N} Report</h3>`],
    ['Only UIPL opportunities · Values in Indian Rupees', 'Values in Indian Rupees'],
    ['No active UIPL opportunities', 'No active opportunities'],
    ["{ label: 'UIPL Report', slides: uiplSlides", `{ label: '${N} Report', slides: uiplSlides`],
    ["          { label: 'Wayzim Report', slides: wayzimSlides, weekNum, smSlides: wayzimSMSlides, cls: 'border-purple-200', hcls: 'text-purple-700' },\n", ''],
    ['<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">\n\n        {/* UIPL Report */}', '<div className="grid grid-cols-1 gap-4">\n\n        {/* Company report */}'],
  ])
  cut(BW, '        {/* Wayzim Report */}', '      </div>\n\n      {/* Combined preview table */')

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
