// PF (EPF / EPS / EDLI) and ESIC calculations for payroll. Pure functions, shared by the HR module (salary slips)
// and the Finance module (payroll posting, statutory dues, ECR / ESIC files).
//
// ⚠ Rates and ceilings are the long-standing statutory defaults and can change — they live in
// company_settings/<company>.statutory so an admin can update them without a code change. Nothing is
// deducted for an employee unless PF / ESIC is switched on in their HR profile.
//
//   PF   employee 12% of PF wage; employer 12% = EPS 8.33% (on wage up to the ceiling) + EPF balance;
//        EDLI 0.5% and admin charge 0.5% (minimum per month) are employer costs on top.
//        PF wage = basic (+DA). If basic isn't recorded we take 50% of gross — the minimum under the Labour Codes.
//        Wage ceiling ₹15,000 unless the employee contributes on actual wages.
//   ESIC applies while monthly gross is ₹21,000 or less: employee 0.75%, employer 3.25%, each rounded UP to the next rupee.
//        Employees earning ₹176 a day or less pay no employee share.
export const DEFAULT_STATUTORY = {
  pfEmployeePct: 12, pfEmployerPct: 12, pfEpsPct: 8.33, pfCeiling: 15000, edliPct: 0.5, pfAdminPct: 0.5, pfAdminMin: 500,
  wageBasicPct: 50,
  esicCeiling: 21000, esicEmployeePct: 0.75, esicEmployerPct: 3.25, esicDailyExempt: 176,
  pfEstablishmentCode: '', esicCode: '', ptState: 'Maharashtra',
}

const num = (v) => Number(v) || 0
const rnd = (n) => Math.round(n + 1e-9)
const ceil = (n) => Math.ceil(n - 1e-9)

export const mergeStatutory = (stored) => ({ ...DEFAULT_STATUTORY, ...(stored || {}) })

export function pfWageOf(emp, gross, s) {
  const basic = num(emp?.basicSalary)
  return basic > 0 ? basic : rnd(num(gross) * num(s.wageBasicPct) / 100)
}

// → everything a salary slip needs about PF / ESIC for one employee-month
export function computeStatutory({ emp, gross, s }) {
  const out = { pfApplicable: false, pfWage: 0, pfBase: 0, pfEmployee: 0, pfEmployerEps: 0, pfEmployerEpf: 0, pfEdli: 0, pfAdminBase: 0, esicApplicable: false, esicWage: 0, esicEmployee: 0, esicEmployer: 0 }
  gross = num(gross)
  if (emp?.pfApplicable === true && gross > 0) {
    const wage = pfWageOf(emp, gross, s)
    const capped = Math.min(wage, num(s.pfCeiling))
    const base = emp.pfOnActual ? wage : capped
    const employerTotal = rnd(base * num(s.pfEmployerPct) / 100)
    const eps = rnd(capped * num(s.pfEpsPct) / 100)
    Object.assign(out, {
      pfApplicable: true, pfWage: wage, pfBase: base,
      pfEmployee: rnd(base * num(s.pfEmployeePct) / 100), pfEmployerEps: eps, pfEmployerEpf: Math.max(0, employerTotal - eps),
      pfEdli: rnd(capped * num(s.edliPct) / 100), pfAdminBase: base,
    })
  }
  if (emp?.esicApplicable === true && gross > 0 && gross <= num(s.esicCeiling)) {
    const exempt = gross / 30 <= num(s.esicDailyExempt)
    Object.assign(out, {
      esicApplicable: true, esicWage: gross,
      esicEmployee: exempt ? 0 : ceil(gross * num(s.esicEmployeePct) / 100), esicEmployer: ceil(gross * num(s.esicEmployerPct) / 100),
    })
  }
  return out
}

// Establishment-level PF admin charge for a month: 0.5% of PF wages, at least the monthly minimum (if any PF member).
export const pfAdminCharge = (slips, s) => {
  const base = slips.reduce((t, x) => t + num(x.pfAdminBase ?? x.pfBase), 0)
  return base > 0 ? Math.max(rnd(base * num(s.pfAdminPct) / 100), num(s.pfAdminMin)) : 0
}

// Month totals from salary slips — what a payroll journal needs.
// What a slip means for the books. Slips calculated here carry every figure; slips imported from greytHR keep only the basic in baseSalary, with PF / TDS / reimbursements
// in greythrReference and one lump of deductions - so gross is net pay plus everything deducted, and PF / TDS are lifted out of the lump.
// Gross pay of a slip: sum of the itemised earnings when present (includes reimbursements), else baseSalary.
export function slipGross(s, emp) {
  const e = Array.isArray(s.earnings) ? s.earnings.reduce((t, x) => t + num(x.amount), 0) : 0
  if (e > 0) return e
  // no itemised earnings: reconstruct from net pay + deductions (same as slipFigures), not a guess from basic/current salary —
  // a month's net pay can include a large one-time bonus that basic/current salary would miss entirely
  if (s.greythrReference) return slipFigures(s).gross
  void emp
  return num(s.baseSalary)
}
export function slipReimbursement(s) {
  return Array.isArray(s.earnings) ? s.earnings.filter(x => /reimb/i.test(x.name || '')).reduce((t, x) => t + num(x.amount), 0) : 0
}

export function slipFigures(x) {
  const ref = x.greythrReference
  if (!ref) return { gross: num(x.baseSalary), pf: num(x.pfEmployee), tds: num(x.tdsEmployee), other: num(x.deductions) }
  const pf = num(x.pfEmployee) || num(ref.pf), tds = num(x.tdsEmployee) || num(ref.tds)
  const deducted = num(x.deductions) + num(x.esicEmployee) + num(x.ptEmployee) + num(x.advancesDeducted) + (num(x.pfEmployee) ? num(x.pfEmployee) : 0) + (num(x.tdsEmployee) ? num(x.tdsEmployee) : 0)
  const other = Math.max(0, num(x.deductions) - (num(x.pfEmployee) ? 0 : pf) - (num(x.tdsEmployee) ? 0 : tds))
  return { gross: num(x.netSalary) + deducted, pf, tds, other }
}

export function payrollTotals(slips, s) {
  const sum = (f) => slips.reduce((t, x) => t + num(x[f]), 0)
  const fig = slips.map(slipFigures), figSum = (k) => fig.reduce((t, f) => t + f[k], 0)
  const gross = figSum('gross')
  const pfEmployee = figSum('pf'), eps = sum('pfEmployerEps'), epf = sum('pfEmployerEpf'), edli = sum('pfEdli')
  const esicEmployee = sum('esicEmployee'), esicEmployer = sum('esicEmployer')
  const pfAdmin = pfAdminCharge(slips, s)
  const ptEmployee = sum('ptEmployee'), tdsEmployee = figSum('tds')
  const advances = sum('advancesDeducted'), otherDeductions = figSum('other'), net = sum('netSalary')
  return {
    count: slips.length, gross, pfEmployee, pfEmployerEps: eps, pfEmployerEpf: epf, pfEdli: edli, pfAdmin, esicEmployee, esicEmployer, ptEmployee, tdsEmployee, advances, otherDeductions, net,
    employerPf: eps + epf, pfCharges: edli + pfAdmin,
    pfPayable: pfEmployee + eps + epf + edli + pfAdmin, esicPayable: esicEmployee + esicEmployer,
  }
}

// ── EPFO ECR (version 2) text file: one line per member, fields separated by #~# ──
// UAN#~#name#~#gross wages#~#EPF wages#~#EPS wages#~#EDLI wages#~#EPF contribution#~#EPS contribution#~#EPF-EPS difference#~#NCP days#~#refund of advances
export function buildEcr(slips, employeesById, s) {
  const lines = []
  const problems = []
  slips.filter(x => num(x.pfEmployee) > 0 || num(x.pfEmployerEps) > 0).forEach(x => {
    const e = employeesById[x.employeeId] || {}
    const uan = String(e.uan || '').replace(/\D/g, '')
    if (uan.length !== 12) problems.push(`${x.employeeName}: UAN is missing or not 12 digits`)
    const capped = Math.min(num(x.pfWage), num(s.pfCeiling))
    const epfWage = e.pfOnActual ? num(x.pfWage) : capped
    const clean = String(x.employeeName || '').replace(/#~#/g, ' ').replace(/[^A-Za-z .]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase()
    lines.push([uan, clean, rnd(num(x.baseSalary)), epfWage, capped, capped, num(x.pfEmployee), num(x.pfEmployerEps), num(x.pfEmployerEpf), num(x.ncpDays), 0].join('#~#'))
  })
  return { text: lines.join('\n'), count: lines.length, problems }
}

// ── ESIC monthly contribution template rows ──
export function esicRows(slips, employeesById) {
  return slips.filter(x => num(x.esicWage) > 0).map(x => {
    const e = employeesById[x.employeeId] || {}
    return { ipNumber: e.esicIpNumber || '', name: x.employeeName, days: 30 - num(x.ncpDays), wages: num(x.esicWage), reason: '', lastWorkingDay: '', employee: num(x.esicEmployee), employer: num(x.esicEmployer) }
  })
}

// Due date for both PF and ESIC contributions: the 15th of the following month.
export const contributionDue = (ym) => {
  const [y, m] = ym.split('-').map(Number)
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1
  return `${ny}-${String(nm).padStart(2, '0')}-15`
}


// ── Professional tax (state law; deducted from salary, paid to the state) ──
// ⚠ Slabs are revised by the states from time to time — check them against your PT registration (PTRC / PTEC) certificate.
// An amount typed on the employee's profile (ptOverride) always wins over the slab. Tamil Nadu (half-yearly) and states
// not listed here: choose "Enter manually" and type the amount per employee.
const feb = (mi, usual, last) => (mi === 1 ? last : usual)
export const PT_STATES = {
  'Maharashtra': (g, e, mi) => (e.gender === 'female' ? (g > 25000 ? feb(mi, 200, 300) : 0) : g <= 7500 ? 0 : g <= 10000 ? 175 : feb(mi, 200, 300)),
  'Karnataka': (g, e, mi) => (g >= 25000 ? feb(mi, 200, 300) : 0),
  'Telangana': (g) => (g <= 15000 ? 0 : g <= 20000 ? 150 : 200),
  'Andhra Pradesh': (g) => (g <= 15000 ? 0 : g <= 20000 ? 150 : 200),
  'West Bengal': (g) => (g <= 10000 ? 0 : g <= 15000 ? 110 : g <= 25000 ? 130 : g <= 40000 ? 150 : 200),
  'Gujarat': (g) => (g <= 12000 ? 0 : 200),
  'No professional tax': () => 0,
  'Enter manually': () => 0,
}
export const PT_STATE_NAMES = Object.keys(PT_STATES)

// monthIndex: 0 = January … 11 = December
export function computePT({ emp, gross, monthIndex, s }) {
  if (emp?.ptApplicable !== true) return 0
  if (emp.ptOverride !== undefined && emp.ptOverride !== '' && emp.ptOverride !== null) return Math.max(0, rnd(num(emp.ptOverride)))
  const fn = PT_STATES[emp.ptState || s?.ptState || 'Maharashtra']
  return fn ? fn(num(gross), emp, monthIndex) : 0
}

// ── Income-tax TDS on salary (section 192) ──
// Projects the year's pay, works out the annual tax and spreads what is still unpaid over the months left.
// New regime (default) uses the Budget 2025 slabs: ₹75,000 standard deduction, rebate so nothing is payable up to
// ₹12,00,000 taxable. Old regime: ₹50,000 standard deduction plus the deductions the employee has declared
// (80C, 80D, HRA, home-loan interest …, entered as one total), rebate up to ₹5,00,000.
// ⚠ Surcharge is applied without marginal relief above ₹50 lakh — have the payroll CA review any such case.
export const NEW_SLABS = [[400000, 0], [800000, 5], [1200000, 10], [1600000, 15], [2000000, 20], [2400000, 25], [Infinity, 30]]
export const OLD_SLABS = [[250000, 0], [500000, 5], [1000000, 20], [Infinity, 30]]
// Surcharge (on tax, before cess) and cess — same for both regimes.
export const SURCHARGE_SLABS = [[5000000, 0], [10000000, 10], [20000000, 15], [Infinity, 25]]
export const CESS_PCT = 4
export const REBATE = { new: { taxableLimit: 1200000, amount: 60000 }, old: { taxableLimit: 500000, amount: 12500 } }
export const STANDARD_DEDUCTION = { new: 75000, old: 50000 }
const slabTax = (income, slabs) => { let prev = 0, tax = 0; for (const [cap, pct] of slabs) { if (income > prev) tax += (Math.min(income, cap) - prev) * pct / 100; prev = cap } return tax }

// Full working of the annual tax: taxable income, tax before surcharge and cess, surcharge, 4% cess, total (whole rupees, as on the payslip).
export function taxBreakdown(income, regime, declared = 0) {
  const old = regime === 'old'
  const taxable = Math.max(0, num(income) - (old ? 50000 + num(declared) : 75000))
  let tax = slabTax(taxable, old ? OLD_SLABS : NEW_SLABS)
  if (old) { if (taxable <= 500000) tax = 0 }
  else if (taxable <= 1200000) tax = 0
  else tax = Math.min(tax, taxable - 1200000)          // marginal relief just above ₹12 lakh
  const surchargePct = taxable > 20000000 ? 25 : taxable > 10000000 ? 15 : taxable > 5000000 ? 10 : 0
  const baseTax = rnd(tax), surcharge = rnd(tax * surchargePct / 100), cess = rnd((baseTax + surcharge) * 0.04)
  return { taxable, baseTax, surcharge, surchargePct, cess, total: baseTax + surcharge + cess, standardDeduction: old ? 50000 : 75000 }
}

export function annualTax(income, regime, declared = 0) {
  const old = regime === 'old'
  const taxable = Math.max(0, num(income) - (old ? 50000 + num(declared) : 75000))
  let tax = slabTax(taxable, old ? OLD_SLABS : NEW_SLABS)
  if (old) { if (taxable <= 500000) tax = 0 }
  else if (taxable <= 1200000) tax = 0
  else tax = Math.min(tax, taxable - 1200000)          // marginal relief just above ₹12 lakh
  const sur = taxable > 20000000 ? 25 : taxable > 10000000 ? 15 : taxable > 5000000 ? 10 : 0
  tax = tax * (1 + sur / 100)
  return { taxable, tax: rnd(tax * 1.04), surchargeApplied: sur > 0 }          // 4% health & education cess
}

// ── Labour Welfare Fund (state law; small periodic employee + employer contribution) ──
// ⚠ Amounts and frequency (monthly / half-yearly) vary by state and are revised from time to time — check
// your state's LWF notification. Most states don't levy LWF at all; "No LWF" states return {employee:0, employer:0}.
export const LWF_STATES = {
  'Maharashtra': { employee: 25, employer: 75, frequency: 'Half-yearly (Jun & Dec)' },
  'Gujarat': { employee: 6, employer: 12, frequency: 'Half-yearly (Jun & Dec)' },
  'Karnataka': { employee: 20, employer: 40, frequency: 'Yearly (Dec)' },
  'Tamil Nadu': { employee: 20, employer: 40, frequency: 'Yearly (Dec)' },
  'Delhi': { employee: 0.75, employer: 2.25, frequency: 'Half-yearly (Jun & Dec)' },
  'West Bengal': { employee: 3, employer: 15, frequency: 'Half-yearly (Jun & Dec)' },
  'No LWF': { employee: 0, employer: 0, frequency: '—' },
}
export const LWF_STATE_NAMES = Object.keys(LWF_STATES)

// Per-employee LWF for the contribution period (not monthly — states levy this half-yearly/yearly).
export function computeLwf(lwfState) {
  const cfg = LWF_STATES[lwfState] || LWF_STATES['No LWF']
  return { employee: cfg.employee, employer: cfg.employer, frequency: cfg.frequency }
}

export const fyStartYear = (ym) => { const [y, m] = ym.split('-').map(Number); return m >= 4 ? y : y - 1 }

// priorSlips: this employee's slips for earlier months of the same financial year (incl. any imported from another system)
export function computeTds({ emp, gross, month, priorSlips = [] }) {
  const none = { tds: 0 }
  if (emp?.tdsApplicable !== true || num(gross) <= 0) return none
  const m = Number(month.split('-')[1])
  const monthsLeft = m >= 4 ? 16 - m : 4 - m          // incl. this month: Apr → 12 … Mar → 1
  const regime = emp.taxRegime === 'old' ? 'old' : 'new'
  // imported greytHR slips only keep part of the gross (e.g. basic), so use the employee's monthly gross for those months
  const earned = priorSlips.reduce((t, x) => t + (x.breakdownIncomplete ? Math.max(num(x.baseSalary), num(emp.salary)) : num(x.baseSalary)), 0)
  const paid = priorSlips.reduce((t, x) => t + num(x.tdsEmployee ?? x.greythrReference?.tds), 0)
  const income = earned + num(gross) * monthsLeft + num(emp.prevEmployerIncome)
  const { taxable, tax, surchargeApplied } = annualTax(income, regime, emp.taxDeductionsOld)
  const remaining = Math.max(0, tax - paid - num(emp.prevEmployerTds))
  return { tds: rnd(remaining / monthsLeft), regime, projection: { income: rnd(income), taxable: rnd(taxable), annualTax: tax, alreadyDeducted: rnd(paid + num(emp.prevEmployerTds)), monthsLeft }, review: surchargeApplied }
}
