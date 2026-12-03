// Shared shift-schedule constants: the four standard shift codes, default timings (overridden per site in
// hr_shift_definitions), and the weekly-schedule day keys. Used by HR > Shift Schedule and by My Space's "this
// week's shift" display.
export const SHIFT_CODES = ['G', 'A', 'B', 'C']
export const DEFAULT_SHIFT_DEFS = {
  G: { label: 'General', start: '', end: '', flexible: true },
  A: { label: 'Morning', start: '06:00', end: '14:00' },
  B: { label: 'Afternoon', start: '14:00', end: '22:00' },
  C: { label: 'Night', start: '22:00', end: '06:00' },
}
export const DAY_KEYS = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']]

// Monday of the week containing the given YYYY-MM-DD (or today).
export function mondayOf(dateStr) {
  const d = dateStr ? new Date(dateStr + 'T00:00:00') : new Date()
  const day = d.getDay()
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function shiftTimeLabel(def) {
  if (!def) return ''
  if (def.flexible || (!def.start && !def.end)) return 'Flexible'
  return `${def.start || '?'}–${def.end || '?'}`
}

// Which DAY_KEYS entry (mon..sun) a YYYY-MM-DD falls on.
export function dayKeyOf(dateStr) {
  const idx = (new Date(dateStr + 'T00:00:00').getDay() + 6) % 7   // JS: 0=Sun..6=Sat → 0=Mon..6=Sun
  return DAY_KEYS[idx][0]
}

// Default weekly off day(s) when nothing more specific is set: a 5-day work week (head office) defaults to
// Saturday + Sunday off; a 6-day work week (the usual site default) to Sunday only.
export function isOffDayKey(workWeek, dayKey) {
  if (workWeek === '5') return dayKey === 'sat' || dayKey === 'sun'
  return dayKey === 'sun'
}
export function isOffDate(workWeek, dateStr) {
  return isOffDayKey(workWeek, dayKeyOf(dateStr))
}
