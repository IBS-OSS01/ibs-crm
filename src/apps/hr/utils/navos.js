// NAVOS — a keyword-matched Q&A engine over data already loaded in the app. Not an LLM: it recognises a
// fixed set of common HR questions and answers them from hr_employees / hr_leaves / hr_advances, the same
// way the HR dashboard does. Wiring a real natural-language model would need an API key provisioned by the
// business owner (cost + provider choice) — out of scope here; see Letters.jsx/emailNotifications.js for the
// same "optional, needs configuration" pattern used elsewhere in this app.
import { upcomingMilestones } from './milestones.js'
import { probation, AUTO } from './onboarding.js'

const todayStr = (d = new Date()) => d.toISOString().slice(0, 10)

function overlaps(fromDate, toDate, rangeStart, rangeEnd) {
  return (fromDate || '') <= rangeEnd && (toDate || fromDate || '') >= rangeStart
}

export const SUGGESTIONS = [
  "Who's on leave this week?",
  'Any birthdays or anniversaries coming up?',
  "Who's on probation?",
  'Which employees have missing details?',
  'How many employees do we have?',
  'Any pending leave requests?',
  'Any pending advance requests?',
]

export function answerQuery(text, { employees = [], leaves = [], advances = [] } = {}) {
  const q = (text || '').toLowerCase()
  const activeEmp = employees.filter(e => e.active !== false)

  if (/birthday|anniversary/.test(q)) {
    const { today, upcoming } = upcomingMilestones(activeEmp, 30)
    if (today.length === 0 && upcoming.length === 0) return "Nothing in the next 30 days."
    const lines = []
    today.forEach(m => lines.push(`🎉 Today: ${m.emp.name} — ${m.type === 'birthday' ? 'birthday' : `${m.years}yr anniversary`}`))
    upcoming.slice(0, 8).forEach(m => lines.push(`${m.emp.name} — ${m.type === 'birthday' ? 'birthday' : `${m.years}yr anniversary`} in ${m.inDays} day${m.inDays > 1 ? 's' : ''}`))
    return lines.join('\n')
  }

  if (/leave/.test(q) && /(this week|today|now|who)/.test(q)) {
    const start = todayStr()
    const end = todayStr(new Date(Date.now() + 6 * 864e5))
    const onLeave = leaves.filter(l => l.status === 'approved' && overlaps(l.fromDate, l.toDate, start, end))
    if (onLeave.length === 0) return 'No one is on approved leave in the next 7 days.'
    return onLeave.map(l => `${l.employeeName} — ${l.type || 'Leave'} (${l.fromDate} to ${l.toDate})`).join('\n')
  }

  if (/pending leave|leave request/.test(q)) {
    const pending = leaves.filter(l => l.status === 'pending')
    if (pending.length === 0) return 'No pending leave requests.'
    return pending.map(l => `${l.employeeName} — ${l.type || 'Leave'} (${l.fromDate} to ${l.toDate})`).join('\n')
  }

  if (/pending advance|advance request/.test(q)) {
    const pending = advances.filter(a => a.status === 'pending')
    if (pending.length === 0) return 'No pending advance requests.'
    return pending.map(a => `${a.employeeName} — ₹${Number(a.amount || 0).toLocaleString('en-IN')}`).join('\n')
  }

  if (/probation/.test(q)) {
    const due = activeEmp.map(e => ({ e, pr: probation(e) })).filter(x => x.pr.state === 'due' || x.pr.state === 'overdue')
    if (due.length === 0) return 'No one is due for probation confirmation right now.'
    return due.map(({ e, pr }) => pr.state === 'overdue' ? `${e.name} — probation ended ${-pr.days} day(s) ago, not confirmed` : `${e.name} — probation ends in ${pr.days} day(s) (${pr.end})`).join('\n')
  }

  if (/missing|incomplete|gaps?\b/.test(q) && /(detail|document|record|profile)/.test(q)) {
    const missing = activeEmp.map(e => ({ e, gaps: AUTO.filter(([, , f]) => !f(e)).map(([, l]) => l.replace(' recorded', '')) })).filter(x => x.gaps.length)
    if (missing.length === 0) return 'No employees have missing details.'
    return missing.map(x => `${x.e.name} — ${x.gaps.join(', ')}`).join('\n')
  }

  if (/how many|headcount|total employees/.test(q)) {
    const deptMap = {}
    activeEmp.forEach(e => { const d = e.department || 'Unassigned'; deptMap[d] = (deptMap[d] || 0) + 1 })
    const byDept = Object.entries(deptMap).sort((a, b) => b[1] - a[1]).map(([d, c]) => `${d}: ${c}`).join(', ')
    return `${activeEmp.length} active employee(s) of ${employees.length} total.${byDept ? ' By department — ' + byDept : ''}`
  }

  return `I didn't recognise that one. Try one of:\n${SUGGESTIONS.map(s => '• ' + s).join('\n')}`
}
