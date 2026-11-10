// Full and final settlement on exit. Pure functions; HR confirms every figure before paying.
//   Pending salary  = salary / days in the month x days worked in the last (part) month
//   Leave encashment = earned-leave days x salary / 30 (policy dependent; HR can override the rate)
//   Gratuity        = Payment of Gratuity Act, only after 5 years (earlier on death or disablement)
//   Notice shortfall = (notice days - days served) x salary / 30, recovered when the employee leaves short
//   Statutory: PF exit date / UAN, ESIC, PT and TDS on the settlement, Form 16, relieving and experience letters.
import { gratuity } from './benefits.js'

const num = (v) => Number(v) || 0
const r2 = (n) => Math.round(num(n) * 100) / 100
export const EXIT_TYPES = { resignation: 'Resignation', termination: 'Termination', retirement: 'Retirement', end_of_contract: 'End of contract / absconding', death: 'Death', disablement: 'Disablement' }
export const CHECKLIST = [
  ['handover', 'Work handover done'], ['assets', 'Laptop, ID card and other assets returned'], ['access', 'System, email and building access removed'],
  ['advances', 'Advances / loans cleared or recovered'], ['pf', 'PF exit date entered on the EPFO portal (UAN)'], ['esic', 'ESIC exit recorded (if covered)'],
  ['fnf', 'Full and final paid within the policy time (commonly 30-45 days)'], ['relieving', 'Relieving letter issued'], ['experience', 'Experience letter issued'],
  ['form16', 'Form 16 / tax statement shared'], ['interview', 'Exit interview held'],
]

export function daysInMonth(isoDate) { const d = new Date(isoDate); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() }

export function noticeShortfall({ noticeDays, lastDay, resignDate, salary }) {
  const nd = num(noticeDays)
  if (!lastDay || !resignDate || nd <= 0) return { served: 0, short: 0, recovery: 0 }
  const served = Math.max(0, Math.round((new Date(lastDay) - new Date(resignDate)) / 86400000) + 1)
  const short = Math.max(0, nd - served)
  return { served, short, recovery: r2(short * num(salary) / 30) }
}

// inputs: emp, S (benefits settings), x = { lastDay, exitType, daysWorkedLastMonth, leaveDays, leaveRate, noticeRecovery, advancesOutstanding,
//   otherEarnings, otherDeductions, tds, bonusDue, gratuityOverride }
export function settle(emp, S, x) {
  const salary = num(emp?.salary)
  const dim = x.lastDay ? daysInMonth(x.lastDay) : 30
  const worked = x.daysWorkedLastMonth === '' || x.daysWorkedLastMonth == null ? (x.lastDay ? new Date(x.lastDay).getDate() : 0) : num(x.daysWorkedLastMonth)
  const pendingSalary = r2(salary / dim * worked)
  const rate = num(x.leaveRate) > 0 ? num(x.leaveRate) : salary / 30
  const leaveEnc = r2(num(x.leaveDays) * rate)
  const g = x.lastDay ? gratuity(emp, S, new Date(x.lastDay)) : null
  const early = ['death', 'disablement'].includes(x.exitType)
  const gratuityDue = g && (g.eligible || early) ? g.amount : 0
  const gratuityAmt = x.gratuityOverride !== '' && x.gratuityOverride != null ? num(x.gratuityOverride) : gratuityDue
  const earnings = r2(pendingSalary + leaveEnc + gratuityAmt + num(x.bonusDue) + num(x.otherEarnings))
  const deductions = r2(num(x.noticeRecovery) + num(x.advancesOutstanding) + num(x.otherDeductions) + num(x.tds))
  return { dim, worked, pendingSalary, leaveEnc, gratuityAmt, gratuityDue, gratuityInfo: g, earnings, deductions, net: r2(earnings - deductions) }
}

// Warnings HR should look at before paying out
export function fnfWarnings(emp, x, S) {
  const w = []
  const r = settle(emp, S, x)
  if (x.lastDay && emp.joinDate && x.lastDay < emp.joinDate) w.push('Last working day is before the joining date.')
  if (r.gratuityInfo && !r.gratuityInfo.eligible && !['death', 'disablement'].includes(x.exitType) && num(x.gratuityOverride) > 0) w.push('Gratuity is being paid with under 5 years of service. That is allowed as a company policy but is not required by the Act.')
  if (r.net < 0) w.push('Deductions exceed what is due; the employee owes the company. Recover only what the offer letter or policy allows, and never from wages beyond the limits in the Payment of Wages Act.')
  if (num(x.tds) === 0 && r.earnings > 250000) w.push('Settlement is large and TDS is zero. Leave encashment above the exempt limit and gratuity above Rs 20 lakh are taxable; check with your CA.')
  return w
}
