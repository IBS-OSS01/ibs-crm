// Punch in / punch out, done on the server so the time is the server's clock and the distance check cannot be skipped.
//
//   POST /v1/punch { action: 'status' }                                  → who you are, your assigned location, today's record
//   POST /v1/punch { action: 'in' | 'out', lat, lng, accuracy? }          → records the punch (refused when more than 100 m from the assigned location)
//
// Data used (all normal documents, so they sync and back up like everything else):
//   hr_employees/{id}   userId (the app login) or email → who this person is;  locationId;  managerUserId;  optional shiftStart "HH:MM"
//   hr_locations/{id}   name, lat, lng, radiusM (default and maximum 100), shiftStart "09:30", graceMin (15), halfDayMin (240),
//                       tzOffsetMin (default 330 = India).  Outside the radius a punch is always refused.
//   hr_attendance/{employeeId}_{date}   one record per person per day (older records made by hand keep their own ids and are re-used)
// A late arrival, or a punch outside the area that was allowed ('flag'), also creates a task for the employee's manager
// (or the admins when no manager is set) so they see it in My Tasks; the manager then marks the day on the Team Attendance screen.
let Http = null      // the Worker's HttpError class, handed in by index.js (so these errors are answered like every other)
const fail = (status, code, message) => { throw new Http(status, code, message) }

export function distanceM(lat1, lng1, lat2, lng2) {
  const R = 6371000, rad = (d) => d * Math.PI / 180
  const dLat = rad(lat2 - lat1), dLng = rad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)))
}

const hhmm = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null }
const fmt = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
const parse = (s) => { try { return JSON.parse(s) } catch { return null } }
const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v !== null && v !== undefined ? Number(v) : d)

// ── Shift codes (G general/flexible, A morning, B afternoon, C night) ──────────────────────────────────────────
// Mirrors src/apps/hr/utils/shifts.js on the frontend (duplicated here since the Worker bundles separately).
const SHIFT_CODES = ['G', 'A', 'B', 'C']
const DEFAULT_SHIFT_DEFS = {
  G: { label: 'General', start: '', end: '', flexible: true },
  A: { label: 'Morning', start: '06:00', end: '14:00' },
  B: { label: 'Afternoon', start: '14:00', end: '22:00' },
  C: { label: 'Night', start: '22:00', end: '06:00' },
}
// A full shift is 9 hours worked; less than that is flagged incomplete for HR to see.
const FULL_SHIFT_MIN = 9 * 60

// The employee's shift options at their location: custom timings if the site manager set them, else the defaults.
// There is no saved weekly roster any more — the employee just picks a shift each time they punch in.
async function loadShiftContext(env, emp, loc) {
  const defRow = loc ? await env.DB.prepare("SELECT data FROM docs WHERE col = 'hr_shift_definitions' AND id = ?").bind(loc.id).first() : null
  const customShifts = defRow ? (parse(defRow.data)?.shifts || {}) : {}
  const shifts = Object.fromEntries(SHIFT_CODES.map(c => [c, { ...DEFAULT_SHIFT_DEFS[c], ...(customShifts[c] || {}) }]))
  return { shifts }
}
// Punching is allowed only within 100 m of the assigned location; a location can ask for less, never more.
export const MAX_RADIUS_M = 100
const radiusOf = (loc) => Math.min(MAX_RADIUS_M, Math.max(10, num(loc?.radiusM, MAX_RADIUS_M)))
// Overtime: a day is 9 hours. Staying past that only counts as overtime once the extra time is itself more than 2 hours —
// under that it's not worth tracking, so 9h30m worked is still 0 overtime, but 11h30m worked is 2h30m overtime (the full extra).
const FULL_DAY_MIN = 9 * 60
const OT_MIN_EXTRA_MIN = 2 * 60
const overtimeOf = (workedMin) => { const extra = Math.max(0, workedMin - FULL_DAY_MIN); return extra > OT_MIN_EXTRA_MIN ? extra : 0 }

// the company's local clock: { date: 'YYYY-MM-DD', min: minutes since midnight }
export function localClock(nowMs, offsetMin) {
  const d = new Date(nowMs + offsetMin * 60000)
  return { date: d.toISOString().slice(0, 10), min: d.getUTCHours() * 60 + d.getUTCMinutes() }
}

async function findEmployee(env, uid, email) {
  const rows = (await env.DB.prepare(
    "SELECT id, data, CASE WHEN json_extract(data,'$.userId') = ?1 THEN 0 ELSE 1 END AS rank FROM docs WHERE col = 'hr_employees' AND (json_extract(data,'$.userId') = ?1 OR (?2 <> '' AND lower(json_extract(data,'$.email')) = ?2)) ORDER BY rank LIMIT 5"
  ).bind(uid, (email || '').toLowerCase()).all()).results || []
  for (const r of rows) { const d = parse(r.data); if (d && d.active !== false) return { id: r.id, ...d } }
  return null
}

async function loadDoc(env, col, id) {
  const r = await env.DB.prepare('SELECT v, data FROM docs WHERE col = ? AND id = ?').bind(col, id).first()
  return r ? { id, v: r.v, ...parse(r.data) } : null
}

const bump = (env, col, ms) => env.DB.prepare('INSERT INTO colstamp (col, u) VALUES (?, ?) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u)').bind(col, ms)

export async function punch(body, ctx, env, HttpError) {
  Http = HttpError
  if (!ctx.uid || !ctx.provisioned) fail(403, 'permission-denied', 'Sign in first')
  const action = body.action
  if (!['status', 'in', 'out'].includes(action)) fail(400, 'invalid-argument', 'Unknown punch action')

  const me = await loadDoc(env, 'users', ctx.uid)
  const emp = await findEmployee(env, ctx.uid, me?.email)
  if (!emp) fail(404, 'no-employee', 'No employee record is linked to your login. Ask HR to open your employee record and pick your login there.')
  const loc = emp.locationId ? await loadDoc(env, 'hr_locations', emp.locationId) : null

  const nowMs = Date.now()
  const offset = num(loc?.tzOffsetMin, num(env.TZ_OFFSET_MIN, 330))
  const clock = localClock(nowMs, offset)
  const grace = num(loc?.graceMin, 15)
  const { shifts: shiftOptions } = await loadShiftContext(env, emp, loc)

  // today's record (made by a punch, or by hand earlier)
  const todayRow = (await env.DB.prepare("SELECT id, v, data FROM docs WHERE col = 'hr_attendance' AND json_extract(data,'$.employeeId') = ? AND json_extract(data,'$.date') = ? ORDER BY id LIMIT 1").bind(emp.id, clock.date).first())
  let today = todayRow ? { id: todayRow.id, v: todayRow.v, ...parse(todayRow.data) } : null

  // A night shift can straddle midnight: punched in before midnight, punching out (or just checking status)
  // after the calendar date has already rolled over. If there is no record yet for today but yesterday's is
  // still open (punched in, never punched out), that is the record this request belongs to — keep using it
  // (same id/date) instead of treating the person as never having punched in.
  if (!today) {
    const prevDate = localClock(nowMs - 24 * 3600000, offset).date
    const prevRow = await env.DB.prepare("SELECT id, v, data FROM docs WHERE col = 'hr_attendance' AND json_extract(data,'$.employeeId') = ? AND json_extract(data,'$.date') = ? ORDER BY id LIMIT 1").bind(emp.id, prevDate).first()
    const prevOpen = prevRow ? { id: prevRow.id, v: prevRow.v, ...parse(prevRow.data) } : null
    if (prevOpen?.punchIn && !prevOpen.punchOut) today = prevOpen
  }

  // The shift this punch-in uses: whatever the employee picks (or today's, if already punched in),
  // falling back to the old single per-employee/location shift start for anyone not on the newer shift system.
  const chosenCode = (body.shiftCode && SHIFT_CODES.includes(body.shiftCode)) ? body.shiftCode : (today?.shiftCode || '')
  const chosenShift = chosenCode ? shiftOptions[chosenCode] : null
  const legacyShiftStart = hhmm(emp.shiftStart) ?? hhmm(loc?.shiftStart)
  const shiftStart = chosenShift && !chosenShift.flexible && chosenShift.start ? hhmm(chosenShift.start) : (chosenCode ? null : legacyShiftStart)

  const pub = (d) => d && ({ id: d.id, date: d.date, status: d.status, punchIn: d.punchIn || null, punchOut: d.punchOut || null, late: !!d.late, lateByMin: d.lateByMin || 0, workedMin: d.workedMin || 0, overtimeMin: d.overtimeMin || 0, needsReview: !!d.needsReview, shiftCode: d.shiftCode || '', incompleteShift: !!d.incompleteShift })
  const locOut = loc && { id: loc.id, name: loc.name, lat: loc.lat, lng: loc.lng, radiusM: radiusOf(loc), shiftStart: emp.shiftStart || loc.shiftStart || '', graceMin: grace, outsideRule: 'block' }
  if (action === 'status') return { employee: { id: emp.id, name: emp.name }, location: locOut, date: clock.date, time: fmt(clock.min), now: nowMs, today: pub(today), shiftOptions }

  // ── where is the person? ────────────────────────────────────────────────────────────────────────────────────────────────────
  // No restriction for a Wayzim (non-UIPL) employee, or for anyone whose assigned location is itself marked
  // "no restriction" (HR → Locations — for office/field staff who aren't expected to be on one site) — their
  // punch is never blocked by distance or weak GPS, but wherever they are is still recorded and shown to HR.
  const isUiplStaff = ((emp.organisation) || 'UIPL') === 'UIPL'
  const noGeofence = !isUiplStaff || !!loc?.noGeofence
  const lat = Number(body.lat), lng = Number(body.lng), acc = num(body.accuracy, 0)
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) fail(400, 'invalid-argument', 'Your location was not received — allow location access and try again')
  if (!noGeofence && acc > MAX_RADIUS_M) fail(400, 'weak-gps', `Your location is too vague (about ${Math.round(acc)} m) to confirm you are within ${MAX_RADIUS_M} m of your location. Move to an open area or switch on GPS and try again.`)
  const hasPlace = loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng))
  const radius = radiusOf(loc)
  const dist = hasPlace ? Math.round(distanceM(lat, lng, Number(loc.lat), Number(loc.lng))) : null
  const inside = hasPlace ? dist <= radius : null
  if (!noGeofence && hasPlace && !inside) {      // a hard limit: no punch from further away than the allowed distance (never more than MAX_RADIUS_M)
    fail(403, 'outside-area', `You are about ${dist} m from ${loc.name || 'your assigned location'} — punching is allowed only within ${radius} m.`)
  }
  const geo = { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6, accuracy: Math.round(acc), distanceM: dist, inside, locationId: loc?.id || null }
  const geoStatus = noGeofence ? 'unrestricted' : !hasPlace ? 'no-location' : inside ? 'inside' : 'outside'
  const iso = new Date(nowMs).toISOString()
  const stmts = []
  let doc, alert = null

  if (action === 'in') {
    if (today?.punchIn) fail(409, 'already-in', `You already punched in today at ${fmt(localClock(Date.parse(today.punchIn), offset).min)}.`)
    const lateByMin = shiftStart !== null ? clock.min - shiftStart : 0
    const late = shiftStart !== null && lateByMin > grace
    const keepStatus = today?.statusSetBy === 'manager' && today.status
    doc = {
      ...(today || {}), employeeId: emp.id, employeeName: emp.name || '', date: clock.date, month: clock.date.slice(0, 7),
      status: keepStatus || 'present', statusSetBy: keepStatus ? 'manager' : 'auto', source: 'punch',
      punchIn: iso, punchInGeo: geo, geoStatusIn: geoStatus, late, lateByMin: late ? lateByMin : 0,
      locationId: loc?.id || null, locationName: loc?.name || '', shiftStart: shiftStart !== null ? fmt(shiftStart) : '',
      shiftCode: chosenCode, shiftEnd: chosenShift && !chosenShift.flexible ? (chosenShift.end || '') : '',
      needsReview: late || (!noGeofence && geoStatus !== 'inside'), updatedAt: iso,
    }
    if (late || (!noGeofence && geoStatus === 'outside')) alert = { late, lateByMin, dist, loc }
  } else {
    if (!today?.punchIn) fail(409, 'not-in', 'Punch in first.')
    if (today.punchOut) fail(409, 'already-out', `You already punched out today at ${fmt(localClock(Date.parse(today.punchOut), offset).min)}.`)
    const workedMin = Math.max(0, Math.round((nowMs - Date.parse(today.punchIn)) / 60000))
    const halfDayMin = num(loc?.halfDayMin, 240)
    const overtimeMin = overtimeOf(workedMin)
    const incompleteShift = workedMin < FULL_SHIFT_MIN
    doc = {
      ...today, punchOut: iso, punchOutGeo: geo, geoStatusOut: geoStatus, workedMin, overtimeMin, incompleteShift,
      suggestedStatus: workedMin < halfDayMin ? 'half-day' : '',
      needsReview: !!today.needsReview || (!noGeofence && geoStatus !== 'inside') || workedMin < halfDayMin || incompleteShift, updatedAt: iso,
    }
  }
  const { id: docId, v: prevV, ...data } = doc
  const id = today?.id || `${emp.id}_${clock.date}`
  const json = JSON.stringify(data)
  if (today) stmts.push(env.DB.prepare("UPDATE docs SET data = ?, v = v + 1, u = ? WHERE col = 'hr_attendance' AND id = ? AND v = ?").bind(json, nowMs, id, today.v))
  else stmts.push(env.DB.prepare("INSERT OR IGNORE INTO docs (col, id, data, v, u) VALUES ('hr_attendance', ?, ?, 1, ?)").bind(id, json, nowMs))
  stmts.push(bump(env, 'hr_attendance', nowMs))

  // the first statement must have changed a row — otherwise someone (this person on another device) punched at the same moment
  const [first] = await env.DB.batch(stmts)
  if (!first.meta || first.meta.changes !== 1) fail(409, 'aborted', 'Your punch was already recorded from another device — refresh.')

  if (alert) await notifyManager(env, emp, me, { ...alert, date: clock.date, atMin: clock.min }, ctx, nowMs, iso)
  return { ok: true, action, date: clock.date, time: fmt(clock.min), distanceM: dist, inside, late: !!data.late, lateByMin: data.lateByMin || 0, today: pub({ id, ...data }) }
}

// a task in the manager's My Tasks (the employee's own manager; the admins when none is set)
async function notifyManager(env, emp, me, a, ctx, nowMs, iso) {
  let targets = []
  if (emp.managerUserId && emp.managerUserId !== ctx.uid) {
    const m = await loadDoc(env, 'users', emp.managerUserId)
    if (m) targets = [{ uid: emp.managerUserId, name: m.name || m.email || '', email: m.email || '' }]
  }
  if (!targets.length) {
    const rows = (await env.DB.prepare("SELECT id, data FROM docs WHERE col = 'users' AND json_extract(data,'$.role') = 'admin' AND id <> ? LIMIT 3").bind(ctx.uid).all()).results || []
    targets = rows.map(r => { const d = parse(r.data) || {}; return { uid: r.id, name: d.name || d.email || '', email: d.email || '' } })
  }
  if (!targets.length) return
  const name = emp.name || me?.name || 'An employee'
  const parts = []
  if (a.late) parts.push(`came in ${a.lateByMin} min after the shift start (${fmt(a.atMin)})`)
  if (a.dist !== null && a.loc && a.dist > radiusOf(a.loc)) parts.push(`punched about ${a.dist} m away from ${a.loc.name || 'the assigned location'}`)
  const stmts = targets.map(t => env.DB.prepare("INSERT OR IGNORE INTO docs (col, id, data, v, u) VALUES ('tasks', ?, ?, 1, ?)").bind(`att_${emp.id}_${a.date}_${t.uid}`, JSON.stringify({
    type: 'general', kind: 'attendance-alert', title: `${a.late ? 'Late arrival' : 'Punch outside location'}: ${name} (${a.date})`,
    description: `${name} ${parts.join(' and ')}. Open HR → Team Attendance to mark the day as full day, half day, absent or paid leave.`,
    urgencyNote: '', priority: 'medium', status: 'pending', dueDate: a.date,
    assignedToId: t.uid, assignedToName: t.name, assignedToEmail: t.email,
    createdById: ctx.uid, createdByName: 'Attendance', employeeId: emp.id, activity: [], createdAt: iso, updatedAt: iso, completedAt: null,
  }), nowMs))
  stmts.push(bump(env, 'tasks', nowMs))
  await env.DB.batch(stmts)
}
