// Annualised income-tax working shown on the payslip ("TDS Details" + "Income Tax Deduction"), built only from figures
// the slips already carry: this month's itemised earnings projected for the financial year, the tax already deducted
// in earlier months and the employee's tax profile. Nothing is guessed: when the month has no itemised earnings
// (imported breakup incomplete) the function returns null and the payslip leaves the tax box out.
//
//   regular earnings  × months employed in the FY (12 for a full year)     one-time earnings (bonus, encashment, arrears…) as paid
//   − meal-coupon recovery × months      → income after Section 10 exemption
//   − standard deduction (new ₹75,000 / old ₹50,000) − declared deductions (old regime)  → taxable income → tax + surcharge + 4% cess
//   monthly tax = (tax for the year without this month's one-time pay − tax deducted so far − previous employer) ÷ months left
//                 + the extra tax caused by this month's one-time pay
import { taxBreakdown, fyStartYear } from './statutory.js'

const num = (v) => Number(v) || 0
const rnd = (n) => Math.round(n + 1e-9)
const ONE_TIME = /BONUS|ENCASH|ARREAR|OVERTIME|INCENTIVE|COMMISSION|SEVERANCE|GRATUITY|EX-?GRATIA/i
const REIMBURSEMENT = /REIMB/i
const slipTds = (s) => num(s?.tdsEmployee) || num(s?.greythrReference?.tds)
const itemised = (s) => Array.isArray(s?.earnings) && s.earnings.length > 0 && !s.breakdownIncomplete

// → null | { regime, rows, meal, viA, box, monthsLeft, monthsEmployed, notes[] }
export function tdsWorking({ slip, emp = {}, fySlips = [] }) {
  if (!slip?.month || !itemised(slip)) return null
  const month = slip.month
  const m = Number(month.split('-')[1])
  const fyFrom = `${fyStartYear(month)}-04`
  const monthsLeft = m >= 4 ? 16 - m : 4 - m                       // incl. this month: Apr → 12 … Mar → 1
  // months of this financial year the employee is on our payroll (a joiner mid-year is not annualised over 12)
  let employed = 12
  const jd = String(emp.joinDate || '').slice(0, 7)
  if (jd >= fyFrom && jd <= month) { const jm = Number(jd.split('-')[1]); employed = 12 - (jm >= 4 ? jm - 4 : jm + 8) }
  const regime = emp.taxRegime === 'old' ? 'old' : 'new'
  const prior = fySlips.filter(s => s.employeeId === slip.employeeId && s.month >= fyFrom && s.month < month && s.id !== slip.id)
  const notes = []

  const own = slip.earnings.filter(e => !REIMBURSEMENT.test(e.name || '') && num(e.amount) !== 0)
  const rows = []
  const oneTimeNow = {}
  for (const e of own) {
    const name = String(e.name || '').toUpperCase(), amt = num(e.amount)
    if (ONE_TIME.test(name)) { oneTimeNow[name] = (oneTimeNow[name] || 0) + amt; continue }
    rows.push({ name, gross: amt * employed, exempt: 0, taxable: amt * employed })
  }
  // one-time pay: this month's plus whatever earlier itemised slips of the year paid
  const oneTime = { ...oneTimeNow }
  let priorUnknown = false
  for (const s of prior) {
    if (!itemised(s)) { priorUnknown = true; continue }
    for (const e of s.earnings) { const name = String(e.name || '').toUpperCase(); if (ONE_TIME.test(name)) oneTime[name] = (oneTime[name] || 0) + num(e.amount) }
  }
  for (const [name, amt] of Object.entries(oneTime)) if (amt) rows.push({ name: `${name} (as paid)`, gross: amt, exempt: 0, taxable: amt })
  if (priorUnknown) notes.push('Earlier months of this year carry no itemised breakup, so one-time earnings paid then are not in this projection.')

  const sumNow = (list) => list.reduce((t, r) => t + r.taxable, 0)
  const meal = num(slip.greythrReference?.mealded) * employed        // meal-coupon recovery: not part of taxable pay
  const prevIncome = num(emp.prevEmployerIncome), prevTds = num(emp.prevEmployerTds)
  const incomeAfter = sumNow(rows) - meal + prevIncome
  const pt = regime === 'old' ? num(slip.ptEmployee) * employed : 0
  const declared = regime === 'old' ? num(emp.taxDeductionsOld) : 0
  const full = taxBreakdown(incomeAfter - pt, regime, declared)
  const currentOneTime = Object.values(oneTimeNow).reduce((t, v) => t + v, 0)
  const beforeThisMonth = taxBreakdown(incomeAfter - pt - currentOneTime, regime, declared)
  const tillDate = prior.reduce((t, s) => t + slipTds(s), 0)
  const toBe = full.total   // greytHR prints the full annual tax here
  const regularPart = Math.max(0, beforeThisMonth.total - tillDate - prevTds)
  const monthly = Math.max(0, rnd(regularPart / monthsLeft) + (full.total - beforeThisMonth.total))
  const deducted = slipTds(slip)
  const mismatch = Math.abs(monthly - deducted) > 10 ? deducted : null

  const pf = num(slip.pfEmployee) || num(slip.greythrReference?.pf)
  const viA = pf ? [['PF', pf * employed]] : []
  return {
    regime, rows, meal, viA, monthsLeft, monthsEmployed: employed, notes, deducted, mismatch,
    box: {
      incomeAfterExemption: incomeAfter, professionTax: pt, standardDeduction: full.standardDeduction, totalViA: declared, taxableIncome: full.taxable,
      totalTax: full.baseTax, surcharge: full.surcharge, cess: full.cess, prevEmployerTds: prevTds, tillDate, toBeDeducted: toBe, monthlyProjected: monthly,
    },
  }
}
