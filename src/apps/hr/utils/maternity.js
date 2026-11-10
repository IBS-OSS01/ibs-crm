// Maternity Benefit Act 1961 (as amended 2017) leave rules. Pure functions so they can be tested.
export const MAT_TYPES = {
  maternity: { label: 'Maternity (childbirth)' },
  adoption: { label: 'Adoption / commissioning mother' },
  miscarriage: { label: 'Miscarriage / MTP' },
  tubectomy: { label: 'Tubectomy' },
  illness: { label: 'Illness arising from pregnancy' },
}
const DAY = 86400000
const iso = (d) => d.toISOString().slice(0, 10)
const parse = (s) => new Date(`${s}T00:00:00Z`)
export const addDays = (s, n) => iso(new Date(parse(s).getTime() + n * DAY))
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY)

// → { weeks, maxPre, endDate } ; children = number of surviving children BEFORE this one
export function entitlement({ type, children = 0, startDate }) {
  let weeks = 0, maxPre = 0
  if (type === 'maternity') { weeks = Number(children) >= 2 ? 12 : 26; maxPre = Number(children) >= 2 ? 6 : 8 }
  else if (type === 'adoption') weeks = 12
  else if (type === 'miscarriage') weeks = 6
  else if (type === 'tubectomy') weeks = 2
  else if (type === 'illness') weeks = 4
  const endDate = startDate && weeks ? addDays(startDate, weeks * 7 - 1) : ''
  return { weeks, maxPre, endDate }
}

// Section 5: 80 days actually worked in the 12 months before the expected delivery date. Attendance rows give days present.
export function eligible80(daysWorked) { return Number(daysWorked) >= 80 }

// Average daily wage x days of leave. Estimate only: the Act uses the 3 months' average, rest days included.
export function estimateBenefit(monthlyGross, startDate, endDate) {
  if (!monthlyGross || !startDate || !endDate) return 0
  const days = daysBetween(startDate, endDate) + 1
  return Math.round((Number(monthlyGross) * 12 / 365) * days)
}
