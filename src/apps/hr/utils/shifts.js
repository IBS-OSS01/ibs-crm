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

// Whole weeks between two Monday dates (b - a), rounded — both must be YYYY-MM-DD Mondays.
export function weeksBetween(a, b) {
  return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / (7 * 86400000))
}

// A rotation is { sequence: ['B','A','C'], startWeek: 'YYYY-MM-DD', offDays: ['sun'] }. Returns the shift code
// that applies on `week` (a Monday), cycling through the sequence one step per week since startWeek.
export function rotatedCodeFor(rotation, week) {
  if (!rotation?.sequence?.length || !rotation.startWeek) return ''
  const n = weeksBetween(rotation.startWeek, week)
  const len = rotation.sequence.length
  const idx = ((n % len) + len) % len
  return rotation.sequence[idx]
}

// Builds a full week's { mon:.., tue:.., ... } day map for a rotation: the rotated code on working days, 'OFF' on offDays.
export function daysForRotation(rotation, week) {
  const code = rotatedCodeFor(rotation, week)
  const off = new Set(rotation.offDays || [])
  const days = {}
  for (const [k] of DAY_KEYS) days[k] = off.has(k) ? 'OFF' : code
  return days
}

// Which DAY_KEYS entry (mon..sun) a YYYY-MM-DD falls on.
export function dayKeyOf(dateStr) {
  const idx = (new Date(dateStr + 'T00:00:00').getDay() + 6) % 7   // JS: 0=Sun..6=Sat → 0=Mon..6=Sun
  return DAY_KEYS[idx][0]
}

// Default weekly off day(s) when nothing more specific is set: a site employee's own shift rotation wins if
// they have one (its offDays may not be Sunday at all, e.g. a rotating roster); otherwise a 5-day work week
// (head office) defaults to Saturday + Sunday off, and a 6-day work week (the usual site default) to Sunday only.
export function isOffDayKey(workWeek, rotation, dayKey) {
  if (rotation?.offDays?.length) return rotation.offDays.includes(dayKey)
  if (workWeek === '5') return dayKey === 'sat' || dayKey === 'sun'
  return dayKey === 'sun'
}
export function isOffDate(workWeek, rotation, dateStr) {
  return isOffDayKey(workWeek, rotation, dayKeyOf(dateStr))
}
