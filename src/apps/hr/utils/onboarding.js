// Onboarding completeness and probation tracking. Auto-checks read the employee record; the rest are ticked by HR.
const has = (v) => String(v ?? '').trim() !== ''
export const AUTO = [
  ['pan', 'PAN recorded', e => has(e.panNumber || e.pan)],
  ['aadhaar', 'Aadhaar recorded', e => has(e.aadhaar)],
  ['bank', 'Bank account recorded', e => has(e.bankAccountNo)],
  ['uan', 'UAN / PF member recorded', e => has(e.uan) || has(e.pfMemberId)],
  ['emergency', 'Emergency contact recorded', e => has(e.emergencyName) && has(e.emergencyPhone)],
  ['salary', 'Salary fixed', e => Number(e.salary) > 0],
]
export const MANUAL = [
  ['offer', 'Offer / appointment letter signed'], ['id_docs', 'Identity and address proof collected'],
  ['education', 'Education and experience documents collected'], ['relieving_prev', 'Previous employer relieving letter received'],
  ['form11', 'PF Form 11 / nomination done'], ['esic', 'ESIC IP number issued (if covered)'],
  ['tax_decl', 'Tax regime and declaration taken'], ['induction', 'Induction and POSH awareness done'],
  ['assets', 'Laptop, ID card and access issued'], ['agreement', 'Confidentiality / policy acknowledgement signed'],
]
export function progress(emp, manual = {}) {
  const auto = AUTO.map(([k, l, f]) => ({ k, l, done: !!f(emp) }))
  const man = MANUAL.map(([k, l]) => ({ k, l, done: !!manual[k] }))
  const all = [...auto, ...man]
  return { auto, man, done: all.filter(x => x.done).length, total: all.length }
}
const addMonths = (d, m) => { const x = new Date(d); x.setMonth(x.getMonth() + Number(m)); return x.toISOString().slice(0, 10) }
// state: confirmed | overdue | due (within 30 days) | running | none
export function probation(emp, today = new Date().toISOString().slice(0, 10)) {
  if (has(emp.confirmationDate)) return { end: emp.confirmationDate, state: 'confirmed' }
  const m = Number(emp.probationMonths)
  if (!emp.joinDate || !(m > 0)) return { end: '', state: 'none' }
  const end = addMonths(emp.joinDate, m)
  const days = Math.round((new Date(end) - new Date(today)) / 86400000)
  return { end, days, state: days < 0 ? 'overdue' : days <= 30 ? 'due' : 'running' }
}
