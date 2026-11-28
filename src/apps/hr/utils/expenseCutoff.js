// Which payroll month an expense claim lands in: the cutoff is 3 calendar days before the
// last working day (Mon-Fri) of a month. Submitted on/before that cutoff -> paid in that month's
// salary; submitted after -> rolls to next month's.
const lastWorkingDayOfMonth = (year, monthIndex0) => {
  const d = new Date(year, monthIndex0 + 1, 0)
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1)
  return d
}
// local calendar date, not toISOString() — that converts to UTC and shows the wrong (previous) day for any
// timezone ahead of UTC, e.g. India (UTC+5:30) would show 27 Nov as 26 Nov
const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export const cutoffForMonth = (year, monthIndex0) => {
  const d = lastWorkingDayOfMonth(year, monthIndex0)
  d.setDate(d.getDate() - 3)
  return d
}

// dateStr: the claim's own date (YYYY-MM-DD), or omit for "as of now". Returns the payroll month
// (YYYY-MM) and that month's cutoff; afterCutoff tells the UI to warn the employee.
export function payrollMonthFor(dateStr) {
  const d = dateStr ? new Date(dateStr + 'T00:00:00') : new Date()
  const y = d.getFullYear(), m = d.getMonth()
  const cutoff = cutoffForMonth(y, m)
  if (d <= cutoff) return { month: `${y}-${String(m + 1).padStart(2, '0')}`, cutoff: fmt(cutoff), afterCutoff: false }
  const ny = m === 11 ? y + 1 : y, nm = (m + 1) % 12
  return { month: `${ny}-${String(nm + 1).padStart(2, '0')}`, cutoff: fmt(cutoffForMonth(ny, nm)), afterCutoff: true }
}

export const monthLabel = (ym) => { const [y, m] = String(ym || '').split('-').map(Number); return y && m ? new Date(y, m - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : '—' }
