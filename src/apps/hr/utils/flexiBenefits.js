// Flexi-benefit salary components — the item deferred from Phase 1 of the greytHR parity plan, because the
// payroll engine only stored one flat `emp.salary` number with no itemized breakdown.
//
// Scope, deliberately kept narrow: this itemizes gross pay into named components (Basic, HRA, Flexi Benefit
// heads, Special Allowance) that sum to the SAME gross `emp.salary` as before, and feeds them into the
// existing payslip line-item renderer (payslipLines() in payslipPdf.js already handles a `slip.earnings`
// array — this is the first thing to actually populate it on a freshly generated slip). It is NOT a tax-
// exemption engine: PF/ESIC/PT/TDS keep being computed on the full gross exactly as before. Real exemption
// treatment for LTA/fuel/telephone/meal-card reimbursements depends on proofs and policy choices that need
// a dedicated scoping pass — flagged here rather than guessed at.
export const FLEXI_HEADS = [
  { key: 'lta', label: 'Leave Travel Allowance (LTA)', defaultAnnualCap: 50000 },
  { key: 'fuel', label: 'Fuel & Maintenance Reimbursement', defaultAnnualCap: 100000 },
  { key: 'telephone', label: 'Telephone / Internet Reimbursement', defaultAnnualCap: 24000 },
  { key: 'mealCard', label: 'Meal Card', defaultAnnualCap: 26400 },
  { key: 'books', label: 'Books & Periodicals', defaultAnnualCap: 24000 },
]

const num = (v) => Number(v) || 0

// Indian financial year: April to March. "2026-27" style label.
export function currentFY(d = new Date()) {
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`
}

export const flexiDeclId = (employeeId, fy) => `${employeeId}_${fy}`

export function flexiCaps(settings) {
  const m = {}
  FLEXI_HEADS.forEach(h => { m[h.key] = num(settings?.[h.key]) || h.defaultAnnualCap })
  return m
}

// Has HR set up a flexi pool for this employee at all? If not, the feature is simply inactive for them.
export const hasFlexiStructure = (emp) => num(emp?.flexiPoolAmount) > 0

export function validateAllocation(allocations, pool, caps) {
  const total = FLEXI_HEADS.reduce((s, h) => s + num(allocations[h.key]), 0)
  if (total > pool) return `Total allocation (₹${total.toLocaleString('en-IN')}) exceeds your annual flexi pool of ₹${pool.toLocaleString('en-IN')}.`
  for (const h of FLEXI_HEADS) {
    const v = num(allocations[h.key])
    if (v > caps[h.key]) return `${h.label} allocation (₹${v.toLocaleString('en-IN')}) exceeds its annual cap of ₹${caps[h.key].toLocaleString('en-IN')}.`
  }
  return ''
}

// Itemized monthly earnings for a salary slip. Returns null if the employee has no flexi structure set up
// (caller should fall back to the existing flat gross/basic behaviour).
export function buildMonthlyEarnings(emp, declaration) {
  if (!hasFlexiStructure(emp)) return null
  const gross = num(emp.salary)
  const basic = num(emp.basicSalary) || Math.round(gross * 0.5)
  const hra = num(emp.hraAmount)
  const pool = num(emp.flexiPoolAmount)
  const alloc = declaration?.allocations || {}
  const flexiLines = FLEXI_HEADS
    .map(h => [h.label, Math.round(num(alloc[h.key]) / 12)])
    .filter(([, v]) => v > 0)
  const flexiMonthlyTotal = flexiLines.reduce((s, [, v]) => s + v, 0)
  const special = gross - basic - hra - flexiMonthlyTotal
  const earnings = [['BASIC', basic]]
  if (hra) earnings.push(['HRA', hra])
  earnings.push(...flexiLines)
  if (special > 0) earnings.push(['SPECIAL ALLOWANCE', special])
  return earnings
}
