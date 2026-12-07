// Birthday / work-anniversary surfacing for HRDashboard. Pure date math over hr_employees'
// `dob` and `joinDate` fields — no new collection needed for the surfacing itself.
function monthDay(dateStr) {
  if (!dateStr) return null
  const d = new Date(dateStr)
  if (isNaN(d)) return null
  return { m: d.getMonth(), d: d.getDate() }
}

// Next occurrence (this year, or next year if already passed) of a month/day, counting from `today`.
function nextOccurrence(md, today) {
  let year = today.getFullYear()
  let occ = new Date(year, md.m, md.d)
  occ.setHours(0, 0, 0, 0)
  if (occ < today) occ = new Date(year + 1, md.m, md.d)
  return occ
}

const MS_DAY = 864e5

export function upcomingMilestones(employees, daysAhead = 7, today = new Date()) {
  today = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const items = []
  employees.forEach(e => {
    const dob = monthDay(e.dob)
    if (dob) {
      const occ = nextOccurrence(dob, today)
      const inDays = Math.round((occ - today) / MS_DAY)
      if (inDays <= daysAhead) items.push({ emp: e, type: 'birthday', date: occ, inDays })
    }
    const join = monthDay(e.joinDate)
    if (join) {
      const occ = nextOccurrence(join, today)
      const inDays = Math.round((occ - today) / MS_DAY)
      const years = occ.getFullYear() - new Date(e.joinDate).getFullYear()
      if (inDays <= daysAhead && years > 0) items.push({ emp: e, type: 'anniversary', date: occ, inDays, years })
    }
  })
  items.sort((a, b) => a.inDays - b.inDays)
  return {
    today: items.filter(i => i.inDays === 0),
    upcoming: items.filter(i => i.inDays > 0),
  }
}

export const milestoneKey = (item, today = new Date()) =>
  `${item.emp.id}_${item.type}_${today.toISOString().slice(0, 10)}`
