// Tests the attendance punch endpoint (/v1/punch) against a LOCAL Worker — same setup as test-cloudflare.mjs:
//   cd cloudflare && npx wrangler d1 execute ibs-data --local --file=schema.sql
//   cd cloudflare && npx wrangler dev --local --var DEV_AUTH:1 --port 8787
//   node scripts/test-punch.mjs        (wipes the LOCAL database first)
import { execSync } from 'child_process'
import { distanceM, localClock } from '../cloudflare/src/punch.js'

const BASE = process.env.API || 'http://127.0.0.1:8787'
let pass = 0, fail = 0
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m) } }
const post = async (path, body, uid) => {
  const r = await fetch(BASE + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(uid ? { 'X-Dev-Uid': uid } : {}) }, body: JSON.stringify(body) })
  return { status: r.status, body: await r.json() }
}
const punch = (uid, body) => post('/v1/punch', body, uid)
const put = (col, id, data, uid = 'admin1') => post('/v1/commit', { ops: [{ t: 'set', col, id, data }] }, uid)
const sql = (q) => execSync(`npx wrangler d1 execute ibs-data --local --command "${q}"`, { cwd: new URL('../cloudflare', import.meta.url), stdio: 'pipe' })

// pure
ok(Math.abs(distanceM(18.52043, 73.856743, 18.52043, 73.856743)) < 0.01, 'distance: same point is 0')
ok(Math.abs(distanceM(18.52043, 73.856743, 18.52043 + 0.001, 73.856743) - 111.2) < 1, 'distance: 0.001° of latitude is about 111 m')
ok(localClock(Date.UTC(2026, 10, 8, 19, 0), 330).date === '2026-11-09', 'clock: 19:00 UTC is already the next day in India')

sql("DELETE FROM docs; DELETE FROM colstamp; DELETE FROM tomb;")
sql(`INSERT INTO docs (col,id,data,v,u) VALUES ('users','admin1','{\\"role\\":\\"admin\\",\\"name\\":\\"Admin\\",\\"email\\":\\"admin@x.com\\"}',1,1), ('users','mgr1','{\\"role\\":\\"sales_manager\\",\\"name\\":\\"Manager\\",\\"email\\":\\"mgr@x.com\\"}',1,1), ('users','late1','{\\"role\\":\\"sales\\",\\"name\\":\\"Late Larry\\",\\"email\\":\\"larry@x.com\\"}',1,1), ('users','ontime1','{\\"role\\":\\"sales\\",\\"name\\":\\"Prompt Priya\\",\\"email\\":\\"priya@x.com\\"}',1,1), ('users','free1','{\\"role\\":\\"sales\\",\\"name\\":\\"Field Fred\\",\\"email\\":\\"fred@x.com\\"}',1,1), ('users','noemp1','{\\"role\\":\\"sales\\",\\"name\\":\\"Nobody\\",\\"email\\":\\"nobody@x.com\\"}',1,1)`)

// make the company's local time 12:00 right now, whatever the real hour is (offset in minutes from UTC)
const utcMin = new Date().getUTCHours() * 60 + new Date().getUTCMinutes()
const tz = 720 - utcMin
const base = { lat: 18.52043, lng: 73.856743, radiusM: 500, graceMin: 15, halfDayMin: 240, tzOffsetMin: tz }       // 500 configured — the server caps it at 100
await put('hr_locations', 'loc-hard', { ...base, name: 'Head office', shiftStart: '11:00', outsideRule: 'block' })     // 12:00 is 60 min late
await put('hr_locations', 'loc-ok', { ...base, name: 'Plant', shiftStart: '12:30', outsideRule: 'block' })               // not late
await put('hr_locations', 'loc-flag', { ...base, name: 'Site', shiftStart: '12:30', outsideRule: 'flag' })      // an old "flag" setting no longer lets anyone punch from afar
await put('hr_employees', 'e-late', { name: 'Late Larry', email: 'larry@x.com', active: true, locationId: 'loc-hard', managerUserId: 'mgr1' })
await put('hr_employees', 'e-ok', { name: 'Prompt Priya', userId: 'ontime1', active: true, locationId: 'loc-ok', managerUserId: 'mgr1' })
await put('hr_employees', 'e-free', { name: 'Field Fred', email: 'fred@x.com', active: true, locationId: 'loc-flag' })       // no manager → admins
const here = { lat: 18.52043, lng: 73.856743, accuracy: 10 }
const far = { lat: 18.53043, lng: 73.856743, accuracy: 10 }                                                                // ~1.1 km north

{
  const s = await punch('late1', { action: 'status' })
  ok(s.status === 200 && s.body.employee.id === 'e-late' && s.body.location.name === 'Head office' && s.body.today === null, 'status: found the employee by e-mail and the location')
  const s2 = await punch('ontime1', { action: 'status' })
  ok(s2.body.employee?.id === 'e-ok', 'status: found the employee by linked login (userId)')
  const none = await punch('noemp1', { action: 'status' })
  ok(none.status === 404 && none.body.error.code === 'no-employee', 'status: a login with no employee record gets a clear answer')
  const anon = await punch(null, { action: 'status' })
  ok(anon.status === 403, 'punch: no sign-in is refused')
  ok((await punch('late1', { action: 'dance' })).status === 400, 'punch: unknown action is refused')
}
{
  const bad = await punch('late1', { action: 'in', lat: 'x', lng: 1 })
  ok(bad.status === 400, 'in: missing coordinates are refused')
  const weak = await punch('late1', { action: 'in', ...here, accuracy: 900 })
  ok(weak.status === 400 && weak.body.error.code === 'weak-gps', 'in: a very vague GPS fix is refused')
  const out = await punch('late1', { action: 'in', ...far })
  ok(out.status === 403 && out.body.error.code === 'outside-area' && /m from Head office/.test(out.body.error.message), 'in: outside the area is refused with the distance')
  const d150 = await punch('late1', { action: 'in', lat: 18.52043 + 0.00135, lng: 73.856743, accuracy: 5 })
  ok(d150.status === 403 && d150.body.error.code === 'outside-area' && /within 100 m/.test(d150.body.error.message), 'in: 150 m away is refused even though the location was set to 500 m')
  const vague = await punch('late1', { action: 'in', ...here, accuracy: 150 })
  ok(vague.status === 400 && vague.body.error.code === 'weak-gps', 'in: a GPS fix vaguer than 100 m cannot prove you are inside 100 m')
  const edge = await punch('late1', { action: 'status' })
  ok(edge.body.location.radiusM === 100, 'status: the allowed distance shown is capped at 100 m')
  const notIn = await punch('late1', { action: 'out', ...here })
  ok(notIn.status === 409 && notIn.body.error.code === 'not-in', 'out: cannot punch out before punching in')
}
{
  const r = await punch('late1', { action: 'in', ...here })
  ok(r.status === 200 && r.body.late === true && r.body.lateByMin >= 59 && r.body.lateByMin <= 61 && r.body.inside === true, 'in: late arrival is recorded as late (~60 min)')
  const again = await punch('late1', { action: 'in', ...here })
  ok(again.status === 409 && again.body.error.code === 'already-in', 'in: a second punch-in is refused')
  const rec = await post('/v1/get', { col: 'hr_attendance', id: r.body.today.id }, 'admin1')
  const d = rec.body.doc?.data
  ok(d && d.status === 'present' && d.late && d.needsReview && d.punchIn && d.employeeId === 'e-late' && d.month === d.date.slice(0, 7), 'in: the attendance record has status present, late flag, review flag')
  ok(d.punchInGeo.distanceM === 0 && d.geoStatusIn === 'inside', 'in: distance and inside/outside are stored')
  const tasks = await post('/v1/list', { col: 'tasks', eq: { assignedToId: 'mgr1' } }, 'mgr1')
  ok(tasks.body.docs.length === 1 && /Late arrival: Late Larry/.test(tasks.body.docs[0].data.title), 'in: the manager gets a task about the late arrival')
  const out = await punch('late1', { action: 'out', ...here })
  ok(out.status === 200 && out.body.today.punchOut, 'out: punch-out is recorded')
  const d2 = (await post('/v1/get', { col: 'hr_attendance', id: r.body.today.id }, 'admin1')).body.doc.data
  ok(d2.workedMin === 0 && d2.suggestedStatus === 'half-day' && d2.punchOutGeo, 'out: a very short day suggests half-day')
  const out2 = await punch('late1', { action: 'out', ...here })
  ok(out2.status === 409 && out2.body.error.code === 'already-out', 'out: a second punch-out is refused')
}
{
  const r = await punch('ontime1', { action: 'in', ...here })
  ok(r.status === 200 && r.body.late === false, 'on time: not late')
  const tasks = await post('/v1/list', { col: 'tasks', eq: { employeeId: 'e-ok' } }, 'admin1')
  ok(tasks.body.docs.length === 0, 'on time: no alert task')
}
{
  const bad = await punch('free1', { action: 'in', ...far })
  ok(bad.status === 403 && bad.body.error.code === 'outside-area', 'old "flag" locations still refuse a punch from afar')
  const r90 = await punch('free1', { action: 'in', lat: 18.52043 + 0.00081, lng: 73.856743, accuracy: 20 })
  ok(r90.status === 200 && r90.body.inside === true && r90.body.distanceM >= 88 && r90.body.distanceM <= 92, 'a punch 90 m away is accepted')
  // an employee with no work location assigned can punch, but it is flagged for the manager to look at
  await put('hr_employees', 'e-free', { name: 'Field Fred', email: 'fred@x.com', active: true })
  sql(`INSERT INTO docs (col,id,data,v,u) VALUES ('users','nowhere1','{\\"role\\":\\"sales\\",\\"name\\":\\"No Place\\",\\"email\\":\\"np@x.com\\"}',1,1)`)
  await put('hr_employees', 'e-np', { name: 'No Place', email: 'np@x.com', active: true })
  const np = await punch('nowhere1', { action: 'in', ...far })
  const dn = (await post('/v1/get', { col: 'hr_attendance', id: np.body.today.id }, 'admin1')).body.doc.data
  ok(np.status === 200 && dn.geoStatusIn === 'no-location' && dn.needsReview === true, 'no location assigned: punch recorded and flagged for review')
}
{
  // a manager's mark survives, and the stamp for hr_attendance moved so other devices see the change
  const id = (await punch('ontime1', { action: 'status' })).body.today.id
  const mark = await post('/v1/commit', { ops: [{ t: 'update', col: 'hr_attendance', id, data: { status: 'half-day', statusSetBy: 'manager', reviewed: true } }] }, 'mgr1')
  ok(mark.status === 200, 'manager: a signed-in manager can mark the day')
  const out = await punch('ontime1', { action: 'out', ...here })
  const d = (await post('/v1/get', { col: 'hr_attendance', id }, 'admin1')).body.doc.data
  ok(out.status === 200 && d.status === 'half-day' && d.statusSetBy === 'manager', 'manager: punching out afterwards does not undo the manager\'s mark')
  const st = await post('/v1/stamps', { cols: ['hr_attendance', 'hr_locations'] }, 'mgr1')
  ok(st.body.stamps.hr_attendance > 0, 'stamps: attendance collection stamp moved')
  const sales = await post('/v1/commit', { ops: [{ t: 'set', col: 'hr_locations', id: 'x', data: { name: 'x' } }] }, 'late1')
  ok(sales.status === 403, 'rules: an ordinary user cannot create work locations')
}
console.log(`\npunch tests: ${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
