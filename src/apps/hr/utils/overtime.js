// Overtime pay calculation. Defaults follow India's Factories Act, 1948 (s.59), which requires overtime to be
// paid at twice the ordinary rate of wages; the "ordinary rate" here is the employee's monthly salary spread
// over the working days/hours HR sets below (26 days of 8 hours is the usual Indian payroll divisor). HR can
// override any of these three numbers for the company in company_settings/UIPL.overtime.
export const DEFAULT_OT_SETTINGS = { workingDaysPerMonth: 26, hoursPerDay: 8, multiplier: 2 }

export const mergeOvertimeSettings = (saved) => ({ ...DEFAULT_OT_SETTINGS, ...(saved || {}) })

export const hourlyRateFor = (monthlySalary, settings = DEFAULT_OT_SETTINGS) =>
  (Number(monthlySalary) || 0) / ((settings.workingDaysPerMonth || 1) * (settings.hoursPerDay || 1))

// Sums an employee's overtimeMin across their attendance rows for one payroll month, and prices it per the
// company's current overtime settings.
export function overtimeForMonth(attendanceRows, monthlySalary, settings = DEFAULT_OT_SETTINGS) {
  const overtimeMin = attendanceRows.reduce((s, a) => s + (Number(a.overtimeMin) || 0), 0)
  const hours = overtimeMin / 60
  const rate = hourlyRateFor(monthlySalary, settings)
  const amount = Math.round(hours * rate * (settings.multiplier || 1))
  return { overtimeMin, hours, rate, amount, multiplier: settings.multiplier }
}
