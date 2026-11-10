// Gratuity (Payment of Gratuity Act, 1972) and statutory bonus (Payment of Bonus Act, 1965). Pure functions.
// Defaults are the long-standing figures; they live in company_settings/benefits so an admin can change them. Have your CA / lawyer confirm.
//   Gratuity  15/26 x last drawn wage (basic + DA) x completed years; 6 months or more in the last year counts as a full year;
//             payable after 5 years' continuous service (earlier on death or disablement); tax-free ceiling / cap Rs 20,00,000.
//   Bonus     employees with wages up to Rs 21,000 a month who worked at least 30 days in the year; 8.33% to 20% of the year's wages,
//             wages taken at the higher of Rs 7,000 or the state minimum wage (the "calculation ceiling"); due within 8 months of year end.
export const DEFAULT_BENEFITS = { gratuityCap: 2000000, gratuityYears: 5, bonusRate: 8.33, bonusCeiling: 7000, bonusEligibleWage: 21000, wageBasicPct: 50 }

const num = (v) => Number(v) || 0
export const mergeBenefits = (s) => ({ ...DEFAULT_BENEFITS, ...(s || {}) })
export const wageOf = (emp, S) => { const b = num(emp?.basicSalary); return b > 0 ? b : Math.round(num(emp?.salary) * num(S.wageBasicPct) / 100) }

const parse = (d) => { const x = new Date(d); return isNaN(x) ? null : x }
const addYears = (d, n) => { const x = new Date(d); x.setFullYear(x.getFullYear() + n); return x }
export const iso = (d) => d.toISOString().slice(0, 10)

// service between join date and asOf: whole years + leftover months
export function service(joinDate, asOf = new Date()) {
  const j = parse(joinDate); if (!j || j > asOf) return null
  let months = (asOf.getFullYear() - j.getFullYear()) * 12 + (asOf.getMonth() - j.getMonth())
  if (asOf.getDate() < j.getDate()) months -= 1
  return { years: Math.floor(months / 12), months: months % 12, totalMonths: months }
}

export function gratuity(emp, S, asOf = new Date()) {
  const sv = service(emp.joinDate, asOf); if (!sv) return null
  const wage = wageOf(emp, S)
  const yrs = sv.years + (sv.months >= 6 ? 1 : 0)
  const raw = Math.round(wage * 15 / 26 * yrs)
  const eligibleOn = parse(emp.joinDate) ? iso(addYears(parse(emp.joinDate), num(S.gratuityYears))) : ''
  return { wage, service: sv, countedYears: yrs, amount: Math.min(raw, num(S.gratuityCap)), capped: raw > num(S.gratuityCap), eligible: sv.years >= num(S.gratuityYears), eligibleOn }
}

// financial year `fy` = April fy to March fy+1
export function bonus(emp, S, fy) {
  const wage = wageOf(emp, S)
  const start = new Date(Date.UTC(fy, 3, 1)), end = new Date(Date.UTC(fy + 1, 2, 31))
  const j = parse(emp.joinDate) || start
  const from = j > start ? j : start
  if (from > end) return { wage, months: 0, days: 0, eligible: false, amount: 0, why: 'Joined after the year ended' }
  const days = Math.round((end - from) / 86400000) + 1
  const months = Math.min(12, Math.round(days / 365 * 12))      // whole months
  const over = wage > num(S.bonusEligibleWage)
  const eligible = !over && days >= 30
  const base = Math.min(wage, num(S.bonusCeiling))
  return { wage, days, months, eligible, base, amount: eligible ? Math.round(base * months * num(S.bonusRate) / 100) : 0,
    why: over ? `Wages above Rs ${num(S.bonusEligibleWage).toLocaleString('en-IN')}` : days < 30 ? 'Under 30 working days' : '' }
}
