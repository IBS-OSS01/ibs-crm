// One place for the leave scheme, used by HR > Leaves and by the employee's My Space.
// (Until leave schemes are configurable like greytHR's "General Leave Scheme", every employee gets the same yearly allocation.)
export const LEAVE_TYPES = ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Unpaid Leave']
export const LEAVE_ALLOC = { 'Casual Leave': 12, 'Sick Leave': 12, 'Earned Leave': 15, 'Unpaid Leave': 999 }

export function daysBetween(from, to) {
  if (!from || !to) return 1
  const d = (new Date(to) - new Date(from)) / (1000 * 60 * 60 * 24) + 1
  return d > 0 ? d : 1
}

// → { 'Casual Leave': { alloc, used, pending, balance }, ... } for one employee's leave rows in a calendar year.
// An employee brought over from greytHR carries an opening balance (emp.openingLeave: Privilege = Earned, Sick, as on a date);
// then those two types start from that balance and only leave taken on/after that date is counted. greytHR gave no Casual leave.
// Leave schemes (company_settings/leave_schemes: { schemes: { Name: { 'Casual Leave': 12, ... } } }): an employee with emp.leaveScheme set
// to a scheme's name gets that yearly allocation instead of the default. Missing types in a scheme fall back to the default.
export const allocFor = (emp, schemes) => {
  const sc = emp?.leaveScheme && schemes?.[emp.leaveScheme]
  const out = { ...LEAVE_ALLOC }
  if (sc) for (const t of LEAVE_TYPES) if (t !== 'Unpaid Leave' && sc[t] !== undefined && sc[t] !== '' && Number.isFinite(Number(sc[t]))) out[t] = Number(sc[t])
  return out
}
export function leaveBalances(leaves, year = String(new Date().getFullYear()), emp = null, schemes = null) {
  const out = {}
  const A = allocFor(emp, schemes)
  for (const t of LEAVE_TYPES) out[t] = { alloc: A[t], used: 0, pending: 0, balance: A[t] }
  const op = emp?.openingLeave
  if (op) { out['Earned Leave'].alloc = Number(op.privilege) || 0; out['Sick Leave'].alloc = Number(op.sick) || 0; out['Casual Leave'].alloc = 0 }
  for (const l of leaves) {
    if (!out[l.type]) continue
    const counted = op && (l.type === 'Earned Leave' || l.type === 'Sick Leave') ? (l.fromDate || '') >= op.asOf : (l.fromDate || '').startsWith(year)
    if (!counted) continue
    const d = Number(l.days) || 1
    if (l.status === 'approved') out[l.type].used += d
    else if (l.status === 'pending') out[l.type].pending += d
  }
  for (const t of LEAVE_TYPES) out[t].balance = out[t].alloc - out[t].used
  return out
}
