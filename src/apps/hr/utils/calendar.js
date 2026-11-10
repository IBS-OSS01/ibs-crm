// Statutory due dates for one financial year (April of `fy` to March of fy+1). These are the usual central-law dates; the state
// Professional Tax day differs by state and is a setting. Ask your CA to confirm before relying on them for a filing.
const pad = (n) => String(n).padStart(2, '0')
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const lastDay = (y, m) => new Date(y, m, 0).getDate()      // m is 1-12
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(Math.min(d, lastDay(y, m)))}`

export const KINDS = {
  PF: ['PF contribution + ECR', 'bg-blue-100 text-blue-700'],
  ESIC: ['ESIC contribution', 'bg-teal-100 text-teal-700'],
  PT: ['Professional Tax', 'bg-purple-100 text-purple-700'],
  TDS: ['TDS on salary (challan)', 'bg-amber-100 text-amber-700'],
  TDSQ: ['TDS return 24Q', 'bg-orange-100 text-orange-700'],
  F16: ['Form 16 to employees', 'bg-orange-100 text-orange-700'],
  BONUS: ['Bonus payment (if applicable)', 'bg-green-100 text-green-700'],
  POSH: ['POSH annual report', 'bg-pink-100 text-pink-700'],
}

export function obligations(fy, ptDay = 30) {
  const out = []
  for (let i = 0; i < 12; i++) {
    const m = ((3 + i) % 12) + 1, y = m >= 4 ? fy : fy + 1            // wage month
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1          // following month
    const period = `${MONTHS[m - 1]} ${y}`
    out.push({ key: `PF_${y}-${pad(m)}`, kind: 'PF', period, due: ymd(ny, nm, 15) })
    out.push({ key: `ESIC_${y}-${pad(m)}`, kind: 'ESIC', period, due: ymd(ny, nm, 15) })
    out.push({ key: `PT_${y}-${pad(m)}`, kind: 'PT', period, due: ymd(ny, nm, ptDay) })
    out.push({ key: `TDS_${y}-${pad(m)}`, kind: 'TDS', period, due: m === 3 ? ymd(ny, 4, 30) : ymd(ny, nm, 7) })      // March TDS: 30 April
  }
  const q = [['Q1 (Apr-Jun)', fy, 7], ['Q2 (Jul-Sep)', fy, 10], ['Q3 (Oct-Dec)', fy + 1, 1], ['Q4 (Jan-Mar)', fy + 1, 5]]
  q.forEach(([label, y, m], i) => out.push({ key: `TDSQ_${fy}-Q${i + 1}`, kind: 'TDSQ', period: `${label} FY ${fy}-${String(fy + 1).slice(2)}`, due: ymd(y, m, 31) }))
  out.push({ key: `F16_${fy}`, kind: 'F16', period: `FY ${fy}-${String(fy + 1).slice(2)}`, due: ymd(fy + 1, 6, 15) })
  out.push({ key: `BONUS_${fy}`, kind: 'BONUS', period: `FY ${fy}-${String(fy + 1).slice(2)}`, due: ymd(fy + 1, 11, 30) })
  out.push({ key: `POSH_${fy + 1}`, kind: 'POSH', period: `Calendar year ${fy + 1}`, due: ymd(fy + 2, 1, 31) })
  return out.sort((a, b) => a.due.localeCompare(b.due))
}

// 'filed' | 'late' (filed after the due date) | 'overdue' | 'soon' (due within 7 days) | 'pending'
export function statusOf(o, filing, today = new Date().toISOString().slice(0, 10)) {
  if (filing?.status === 'filed') return filing.filedOn && filing.filedOn > o.due ? 'late' : 'filed'
  if (o.due < today) return 'overdue'
  const days = (new Date(o.due) - new Date(today)) / 86400000
  return days <= 7 ? 'soon' : 'pending'
}
export const currentFy = (d = new Date()) => (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1)

// What payroll says is payable for a monthly obligation (key like PF_2026-10), from that month's salary slips.
// PF = employee + employer EPF + EPS + EDLI (the 0.5% admin charge is not included, so PF can be a little higher on the challan).
// ESIC = employee + employer share. PT and TDS are the amounts deducted. Slips imported from greytHR only carry PF and TDS references.
const n = (v) => Number(v) || 0
export function payableFor(key, slips) {
  const [kind, month] = String(key).split('_')
  if (!['PF', 'ESIC', 'PT', 'TDS'].includes(kind) || !/^\d{4}-\d{2}$/.test(month || '')) return null
  const ms = slips.filter(s => s.month === month)
  if (!ms.length) return null
  const sum = (f) => Math.round(ms.reduce((t, s) => t + f(s), 0) * 100) / 100
  const amount = kind === 'PF' ? sum(s => n(s.pfEmployee || s.greythrReference?.pf) + n(s.pfEmployerEpf) + n(s.pfEmployerEps) + n(s.pfEdli))
    : kind === 'ESIC' ? sum(s => n(s.esicEmployee) + n(s.esicEmployer))
    : kind === 'PT' ? sum(s => n(s.ptEmployee))
    : sum(s => n(s.tdsEmployee || s.greythrReference?.tds))
  return { amount, employees: ms.length }
}
// difference between what was paid and what payroll says: 'ok' | 'short' | 'excess' (PF tolerance covers the admin charge)
export function reconcile(kind, paid, expected) {
  if (paid == null || expected == null) return null
  const diff = Math.round((n(paid) - n(expected)) * 100) / 100
  const tol = kind === 'PF' ? Math.max(600, n(expected) * 0.02) : 1
  return { diff, state: diff < -1 ? 'short' : diff > tol ? 'excess' : 'ok' }
}

// 24Q working for one quarter (key TDSQ_<fy>-Q<n>): per employee, salary and TDS deducted in the quarter's three months, and the total
// deposited per the TDS challans recorded for those months. Use it to prepare / check the 24Q return; it is not the return itself.
export function quarterMonths(fy, q) { const start = [4, 7, 10, 1][q - 1]; return [0, 1, 2].map(i => { const m = start + i; const y = m >= 4 ? fy : fy + 1; return `${y}-${String(m).padStart(2, '0')}` }) }
export function quarter24Q(fy, q, slips, emps, filings) {
  const months = quarterMonths(fy, q)
  const byEmp = new Map()
  for (const s of slips) {
    if (!months.includes(s.month)) continue
    const r = byEmp.get(s.employeeId) || { gross: 0, tds: 0, months: 0 }
    r.gross += n(s.breakdownIncomplete ? Math.max(n(s.baseSalary), n(emps.find(e => e.id === s.employeeId)?.salary)) : s.baseSalary); r.tds += n(s.tdsEmployee || s.greythrReference?.tds); r.months += 1
    byEmp.set(s.employeeId, r)
  }
  const rows = [...byEmp.entries()].map(([id, r]) => { const e = emps.find(x => x.id === id) || {}; return { id, name: e.name || id, pan: e.panNumber || e.pan || '', ...r } }).sort((a, b) => a.name.localeCompare(b.name))
  const deducted = Math.round(rows.reduce((t, r) => t + r.tds, 0) * 100) / 100
  const deposited = months.reduce((t, m) => t + n(filings[`TDS_${m}`]?.amount), 0)
  const challans = months.map(m => filings[`TDS_${m}`]).filter(Boolean).map(f => ({ month: f.period, ref: f.ref, on: f.filedOn, amount: n(f.amount) }))
  return { months, rows, deducted, deposited, short: Math.round((deducted - deposited) * 100) / 100, challans, noPan: rows.filter(r => r.tds > 0 && !r.pan).length }
}
