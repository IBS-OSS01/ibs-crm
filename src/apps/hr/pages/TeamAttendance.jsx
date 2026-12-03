import React, { useState, useEffect, useMemo, useRef } from 'react'
import { collection, getDocs, doc, setDoc, updateDoc, query, where, callWorker } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { isOffDate } from '../utils/shifts.js'
import { downloadXlsx } from '../../finance/utils/exportUtils.js'

// One consolidated attendance view: a single day works exactly like the old "Team attendance" (punches, flags,
// and one-click Full day / Half day / Absent / Paid leave / Week off); picking a date range turns it into the
// old "Punch report" (every day, every employee, read-only, exportable) — marking only makes sense for one day
// at a time, so that column is swapped for a site-wide totals/export view once the range is more than a day.
// Admins and HR see everyone (optionally filtered to one site); anyone else sees people who report to them.
const STATUSES = [
  { v: 'present', label: 'Full day', cls: 'bg-green-100 text-green-800 border-green-300' },
  { v: 'half-day', label: 'Half day', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  { v: 'absent', label: 'Absent', cls: 'bg-red-100 text-red-700 border-red-300' },
  { v: 'paid-leave', label: 'Paid leave', cls: 'bg-blue-100 text-blue-700 border-blue-300' },
  { v: 'week-off', label: 'Week off', cls: 'bg-slate-200 text-slate-700 border-slate-400' },
]
const hm = (iso) => iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : '—'
const dur = (m) => m || m === 0 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : '—'
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

const geoKey = (geo) => geo ? `${Number(geo.lat).toFixed(4)},${Number(geo.lng).toFixed(4)}` : ''

// Same rule the punch Worker uses, so an HR-edited day lines up with the auto-calculated ones.
const FULL_SHIFT_MIN = 9 * 60
const OT_MIN_EXTRA_MIN = 2 * 60
const overtimeOf = (workedMin) => { const extra = Math.max(0, workedMin - FULL_SHIFT_MIN); return extra > OT_MIN_EXTRA_MIN ? extra : 0 }
const toTimeInput = (iso) => { if (!iso) return ''; const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
const fromTimeInput = (dateStr, t) => t ? new Date(`${dateStr}T${t}:00`).toISOString() : null

// Where a punch actually happened: the assigned site if they were actually near it (even on an unrestricted
// location — reverse geocoding can name the nearest shop/bank instead of the office itself, which reads as
// wrong even though the punch was right there), a readable place name (resolved via reverse geocoding, raw
// coordinates while that's still loading) once they're far from any assigned site, or a flagged "too far" if
// the site DOES enforce its radius and they punched outside it.
function locationText(r, which, geoLabels) {
  const geo = which === 'in' ? r?.punchInGeo : r?.punchOutGeo
  const status = which === 'in' ? r?.geoStatusIn : r?.geoStatusOut
  if (!geo) return { text: '—', flagged: false }
  if (status === 'inside' || (status === 'unrestricted' && geo.inside)) return { text: `${r.locationName || 'assigned site'} (${geo.distanceM} m)`, flagged: false }
  const place = geoLabels[geoKey(geo)]
  if (status === 'unrestricted') return { text: `📍 ${place || `${geo.lat}, ${geo.lng}`}${r.locationName ? ` (${geo.distanceM} m from ${r.locationName})` : ''}`, flagged: false }
  if (status === 'outside') return { text: `✗ ${geo.distanceM} m from ${r.locationName || 'site'}`, flagged: true }
  return { text: `📍 ${place || `${geo.lat ?? 'unknown'}, ${geo.lng ?? ''}`} (no site assigned)`, flagged: false }
}

export default function TeamAttendance() {
  const { user, userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'
  const isHR = isAdmin || ['hr_manager', 'general_manager'].includes(userProfile?.role)
  const [date, setDate] = useState(todayStr())
  const [to, setTo] = useState(todayStr())
  const [emps, setEmps] = useState({})             // employeeId -> employee
  const [recs, setRecs] = useState([])             // attendance docs in range, newest first
  const [locations, setLocations] = useState([])
  const [siteId, setSiteId] = useState('')        // '' = all sites
  const [onlyReview, setOnlyReview] = useState(false)
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState('')
  const [err, setErr] = useState('')
  const [geoLabels, setGeoLabels] = useState({})   // "lat,lng" -> place name, for unrestricted/no-site punches
  const geoInFlight = useRef(new Set())

  const singleDay = date === to

  useEffect(() => {
    getDocs(collection(db, 'hr_locations')).then(ls => {
      const locs = []; ls.forEach(d => locs.push({ id: d.id, ...d.data() })); locs.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      setLocations(locs)
    }).catch(() => {})
  }, [])

  useEffect(() => {
    let off = false
    setLoading(true); setErr('')
    Promise.all([
      getDocs(collection(db, 'hr_employees')),
      getDocs(query(collection(db, 'hr_attendance'), where('date', '>=', date), where('date', '<=', to))),
    ]).then(([es, as]) => {
      if (off) return
      const e = {}; es.forEach(d => { const x = d.data(); if (x.active !== false) e[d.id] = { id: d.id, ...x } })
      const r = []; as.forEach(d => r.push({ id: d.id, ...d.data() }))
      r.sort((a, b) => a.date.localeCompare(b.date) || (e[a.employeeId]?.name || '').localeCompare(e[b.employeeId]?.name || ''))
      setEmps(e); setRecs(r)
    }).catch(x => setErr(x.message)).finally(() => !off && setLoading(false))
    return () => { off = true }
  }, [date, to])

  const locName = (id) => locations.find(l => l.id === id)?.name || ''

  // A manager sees their direct reports AND everyone under them (their reports' reports, and so on) — e.g. if
  // Mandeep reports to Pavan and has 9 people of his own, Pavan sees all 10, not just Mandeep.
  const empByUserId = useMemo(() => { const m = {}; Object.values(emps).forEach(x => { if (x.userId) m[x.userId] = x }); return m }, [emps])
  const reportsUpTo = (e, uid, depth = 0) => {
    if (!e || !uid || depth > 15) return false
    if (e.managerUserId === uid) return true
    return reportsUpTo(empByUserId[e.managerUserId], uid, depth + 1)
  }
  const canSee = (e) => e && (isHR || reportsUpTo(e, user?.uid)) && (!siteId || e.locationId === siteId)
  const mine = useMemo(() => Object.values(emps).filter(canSee), [emps, isHR, user, siteId])

  // What the day shows with no explicit record: the employee's default week off (Sat+Sun for a 5-day work
  // week, else just Sunday).
  const effStatus = (e, d) => recs.find(r => r.employeeId === e.id && r.date === d)?.status || (isOffDate(e.workWeek, d) ? 'week-off' : '')

  // Single-day mode: one row per visible employee (matching the old "Team attendance" behaviour, including
  // people who haven't punched at all). Range mode: one row per attendance record that falls in range (matching
  // the old "Punch report"), since marking isn't offered and an employee with no record has nothing to show.
  const rows = singleDay
    ? mine.map(e => ({ e, date, r: recs.find(x => x.employeeId === e.id) }))
    : recs.filter(r => canSee(emps[r.employeeId])).map(r => ({ e: emps[r.employeeId], date: r.date, r }))
  const shown = onlyReview ? rows.filter(({ r }) => r?.needsReview && !r?.reviewed) : rows

  // Resolve place names for any unrestricted/no-site punches currently on screen — one lookup per distinct point,
  // skipping ones already resolved (the Worker itself caches each point too).
  useEffect(() => {
    const geos = []
    for (const { r } of shown) {
      for (const which of ['in', 'out']) {
        const geo = which === 'in' ? r?.punchInGeo : r?.punchOutGeo
        const status = which === 'in' ? r?.geoStatusIn : r?.geoStatusOut
        const k = geo && geoKey(geo)
        if (geo && (status === 'unrestricted' || status === 'no-location') && !geoLabels[k] && !geoInFlight.current.has(k)) geos.push(geo)
      }
    }
    const uniq = [...new Map(geos.map(g => [geoKey(g), g])).values()]
    if (!uniq.length) return
    uniq.forEach(g => geoInFlight.current.add(geoKey(g)))
    let off = false
    Promise.all(uniq.map(g => callWorker('/v1/reverse-geocode', { lat: g.lat, lng: g.lng }).then(res => [geoKey(g), res.label]).catch(() => null)))
      .then(pairs => {
        uniq.forEach(g => geoInFlight.current.delete(geoKey(g)))
        if (off) return
        const add = {}; for (const p of pairs) if (p) add[p[0]] = p[1]
        if (Object.keys(add).length) setGeoLabels(prev => ({ ...prev, ...add }))
      })
    return () => { off = true }
  }, [shown, geoLabels])

  const mark = async (e, status) => {
    setSavingId(e.id); setErr('')
    const r = recs.find(x => x.employeeId === e.id && x.date === date)
    const patch = { status, statusSetBy: 'manager', statusSetById: user.uid, statusSetByName: userProfile?.name || user.email || '', markedAt: new Date().toISOString(), reviewed: true, needsReview: false }
    try {
      if (r) { await updateDoc(doc(db, 'hr_attendance', r.id), patch); setRecs(p => p.map(x => x.id === r.id ? { ...x, ...patch } : x)) }
      else {
        const id = `${e.id}_${date}`
        const full = { employeeId: e.id, employeeName: e.name || '', date, month: date.slice(0, 7), source: 'manual', ...patch }
        await setDoc(doc(db, 'hr_attendance', id), full)
        setRecs(p => [...p, { id, ...full }])
      }
    } catch (x) { setErr('Could not save: ' + x.message) } finally { setSavingId('') }
  }

  // Admin/HR can amend a punch that was missed, wrong, or needs a correction — editing the times directly
  // recomputes worked/overtime/incomplete so the day stays consistent with what the punch Worker would show.
  const [editRow, setEditRow] = useState(null)   // { e, date, punchIn: 'HH:MM', punchOut: 'HH:MM' }
  const openEdit = (e, d, r) => setEditRow({ e, date: d, punchIn: toTimeInput(r?.punchIn), punchOut: toTimeInput(r?.punchOut) })
  const saveEditTimes = async () => {
    const { e, date: d, punchIn, punchOut } = editRow
    setSavingId(e.id); setErr('')
    try {
      const inIso = fromTimeInput(d, punchIn), outIso = fromTimeInput(d, punchOut)
      const workedMin = inIso && outIso ? Math.max(0, Math.round((new Date(outIso) - new Date(inIso)) / 60000)) : 0
      const patch = {
        punchIn: inIso, punchOut: outIso, workedMin, overtimeMin: inIso && outIso ? overtimeOf(workedMin) : 0,
        incompleteShift: !!(inIso && outIso) && workedMin < FULL_SHIFT_MIN,
        editedById: user.uid, editedByName: userProfile?.name || user.email || '', editedAt: new Date().toISOString(),
        needsReview: false, reviewed: true,
      }
      const existing = recs.find(x => x.employeeId === e.id && x.date === d)
      if (existing) { await updateDoc(doc(db, 'hr_attendance', existing.id), patch); setRecs(p => p.map(x => x.id === existing.id ? { ...x, ...patch } : x)) }
      else {
        const id = `${e.id}_${d}`
        const full = { employeeId: e.id, employeeName: e.name || '', date: d, month: d.slice(0, 7), status: inIso ? 'present' : '', statusSetBy: 'manager', source: 'manual', ...patch }
        await setDoc(doc(db, 'hr_attendance', id), full)
        setRecs(p => [...p, { id, ...full }])
      }
      setEditRow(null)
    } catch (x) { setErr('Could not save: ' + x.message) } finally { setSavingId('') }
  }

  const count = (s) => mine.filter(e => effStatus(e, date) === s).length
  const notIn = mine.filter(e => !recs.find(r => r.employeeId === e.id && r.date === date)?.punchIn && effStatus(e, date) !== 'week-off').length
  const pending = shown.filter(({ r }) => r?.needsReview && !r?.reviewed).length
  const lateCount = shown.filter(({ r }) => r?.late).length
  const incompleteCount = shown.filter(({ r }) => r?.incompleteShift).length

  const exportSheet = () => {
    downloadXlsx(`Attendance ${date}${!singleDay ? ' to ' + to : ''}`, [{
      name: 'Attendance',
      rows: [
        ['Date', 'Employee', 'Shift', 'Punch in', 'Punch out', 'Worked', 'Overtime', 'Late (min)', 'Shift incomplete', 'Location in', 'Location out', 'Status'],
        ...shown.map(({ e, date: d, r }) => [
          d, e?.name || r?.employeeName || '', r?.shiftCode || '', hm(r?.punchIn), hm(r?.punchOut), dur(r?.workedMin), dur(r?.overtimeMin),
          r?.late ? r.lateByMin : '', r?.incompleteShift ? 'Yes' : 'No', locationText(r, 'in', geoLabels).text, locationText(r, 'out', geoLabels).text, r?.status || '',
        ]),
      ],
    }])
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Attendance</h2>
          <p className="text-slate-500 text-sm">{isHR ? 'Everyone' : 'People who report to you'} · punches are timed by the server and checked against each person's work location.{!singleDay ? ' Pick a single date to mark the day.' : ''}</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <select value={siteId} onChange={e => setSiteId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
            <option value="">All sites</option>
            {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <input type="date" value={date} max={to} onChange={e => e.target.value && setDate(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          <span className="text-slate-400 text-sm">to</span>
          <input type="date" value={to} min={date} max={todayStr()} onChange={e => e.target.value && setTo(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          {singleDay && <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={onlyReview} onChange={e => setOnlyReview(e.target.checked)} /> Needs my review ({pending})</label>}
          <button onClick={exportSheet} disabled={!shown.length} className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium rounded-lg disabled:opacity-50">⬇ Export</button>
        </div>
      </div>

      {singleDay ? (
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {[['Full day', count('present'), 'text-green-700 bg-green-50 border-green-200'], ['Half day', count('half-day'), 'text-amber-700 bg-amber-50 border-amber-200'],
            ['Absent', count('absent'), 'text-red-700 bg-red-50 border-red-200'], ['Paid leave', count('paid-leave'), 'text-blue-700 bg-blue-50 border-blue-200'],
            ['Week off', count('week-off'), 'text-slate-700 bg-slate-100 border-slate-300'],
            ['Not punched in', notIn, 'text-slate-700 bg-slate-50 border-slate-200']].map(([l, n, c]) => (
            <div key={l} className={`rounded-xl border p-3 text-center ${c}`}><p className="text-2xl font-bold">{n}</p><p className="text-xs">{l}</p></div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <div className="rounded-xl border p-3 text-center text-red-700 bg-red-50 border-red-200"><p className="text-2xl font-bold">{lateCount}</p><p className="text-xs">Late arrivals</p></div>
          <div className="rounded-xl border p-3 text-center text-red-700 bg-red-50 border-red-200"><p className="text-2xl font-bold">{incompleteCount}</p><p className="text-xs">Shift under 9h</p></div>
          <div className="rounded-xl border p-3 text-center text-slate-700 bg-slate-50 border-slate-200"><p className="text-2xl font-bold">{shown.length}</p><p className="text-xs">Punch records</p></div>
        </div>
      )}

      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{err}</div>}

      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-x-auto">
        {loading ? <p className="p-4 text-sm text-slate-400">Loading…</p> : shown.length === 0 ? (
          <p className="p-4 text-sm text-slate-400">{mine.length === 0 ? 'Nobody reports to you yet. HR sets the reporting manager on each employee.' : singleDay ? 'Nothing needs review.' : 'No attendance records in this range.'}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr>
              {!singleDay && <th className="text-left px-3 py-2">Date</th>}
              <th className="text-left px-4 py-2">Employee</th><th className="text-left px-3 py-2">In</th><th className="text-left px-3 py-2">Out</th>
              <th className="text-left px-3 py-2">Worked</th><th className="text-left px-3 py-2">Location</th>
              {singleDay ? <th className="text-left px-3 py-2">Mark the day</th> : <th className="text-center px-3 py-2">Status</th>}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map(({ e, date: d, r }) => {
                const locIn = locationText(r, 'in', geoLabels), locOut = locationText(r, 'out', geoLabels)
                const flagged = r?.late || r?.incompleteShift
                return (
                  <tr key={`${e?.id}_${d}`} className={flagged ? 'bg-red-50/60' : r?.needsReview && !r?.reviewed ? 'bg-amber-50/50' : ''}>
                    {!singleDay && <td className="px-3 py-2 whitespace-nowrap text-slate-500">{d}</td>}
                    <td className="px-4 py-2"><div className="font-medium text-slate-800">{e?.name || r?.employeeName}</div><div className="text-xs text-slate-400">{[e?.designation || e?.department, locName(e?.locationId)].filter(Boolean).join(' · ')}</div></td>
                    <td className="px-3 py-2 whitespace-nowrap">{hm(r?.punchIn)}{r?.shiftCode && <span className="ml-1 text-slate-400">· {r.shiftCode}</span>}{r?.late && <span className="ml-1 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">LATE {r.lateByMin}m</span>}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{hm(r?.punchOut)}
                      {isHR && e && <button onClick={() => openEdit(e, d, r)} title="Amend punch in/out" className="ml-1 text-slate-400 hover:text-slate-700">✎</button>}
                      {r?.editedByName && <div className="text-[10px] text-slate-400">edited by {r.editedByName}</div>}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{dur(r?.workedMin)}
                      {r?.overtimeMin > 0 && <span className="ml-1 px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold">OT {dur(r.overtimeMin)}</span>}
                      {r?.incompleteShift && <span className="ml-1 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">UNDER 9H</span>}
                      {r?.suggestedStatus === 'half-day' && !r.reviewed && <div className="text-[10px] text-amber-700">short day — half day?</div>}</td>
                    <td className="px-3 py-2 text-xs">
                      <span className={locIn.flagged ? 'text-red-600 font-medium' : 'text-slate-600'}>{locIn.text}</span>
                      {r?.punchOut && locOut.text !== locIn.text && <div className={locOut.flagged ? 'text-red-600' : 'text-slate-400'}>out: {locOut.text}</div>}
                    </td>
                    {singleDay ? (
                      <td className="px-3 py-2">
                        <div className="flex gap-1 flex-wrap">
                          {STATUSES.map(s => (
                            <button key={s.v} disabled={savingId === e.id} onClick={() => mark(e, s.v)}
                              title={!r?.status && effStatus(e, d) === s.v ? 'Default — not yet saved for this day' : ''}
                              className={`px-2 py-1 rounded-md border text-xs font-medium transition disabled:opacity-50 ${effStatus(e, d) === s.v ? s.cls + (r?.status ? ' ring-2 ring-offset-1 ring-slate-400' : ' opacity-70') : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}>
                              {s.label}
                            </button>
                          ))}
                        </div>
                        {r?.statusSetBy === 'manager' && r.statusSetByName && <div className="text-[10px] text-slate-400 mt-0.5">by {r.statusSetByName}</div>}
                      </td>
                    ) : (
                      <td className="px-3 py-2 text-center">
                        <span className={`px-2 py-0.5 rounded-lg text-xs font-bold ${r?.status === 'present' ? 'bg-green-100 text-green-700' : r?.status === 'absent' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>{r?.status || '—'}</span>
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {editRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setEditRow(null)}>
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200/70 p-5 w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-slate-900">Amend punch times</h3>
            <p className="text-sm text-slate-500 mb-4">{editRow.e?.name} · {editRow.date}</p>
            <div className="grid grid-cols-2 gap-3 mb-4">
              <label className="text-xs text-slate-500">Punch in<input type="time" value={editRow.punchIn} onChange={e => setEditRow(p => ({ ...p, punchIn: e.target.value }))} className="mt-1 w-full px-2 py-1.5 border border-slate-300 rounded-lg text-sm" /></label>
              <label className="text-xs text-slate-500">Punch out<input type="time" value={editRow.punchOut} onChange={e => setEditRow(p => ({ ...p, punchOut: e.target.value }))} className="mt-1 w-full px-2 py-1.5 border border-slate-300 rounded-lg text-sm" /></label>
            </div>
            <p className="text-xs text-slate-400 mb-4">Leave a field blank to clear that punch. Worked hours and overtime are recalculated from the times entered here.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEditRow(null)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button onClick={saveEditTimes} disabled={savingId === editRow.e?.id} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">Save</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
