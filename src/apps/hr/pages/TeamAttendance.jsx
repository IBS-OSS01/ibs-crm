import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, doc, setDoc, updateDoc, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { isOffDate } from '../utils/shifts.js'

// The manager's day view: who punched in / out, who was late or punched away from their location, and a one-click
// "Full day / Half day / Absent / Paid leave / Week off" for each person. Admins see everyone; a manager sees the people who report to them.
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

export default function TeamAttendance() {
  const { user, userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'
  const [date, setDate] = useState(todayStr())
  const [emps, setEmps] = useState([])
  const [recs, setRecs] = useState({})            // employeeId -> attendance doc { id, ...data }
  const [rotations, setRotations] = useState({})  // employeeId -> shift rotation (its offDays win over the default)
  const [onlyReview, setOnlyReview] = useState(false)
  const [loading, setLoading] = useState(true)
  const [savingId, setSavingId] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    let off = false
    setLoading(true); setErr('')
    Promise.all([
      getDocs(collection(db, 'hr_employees')),
      getDocs(query(collection(db, 'hr_attendance'), where('date', '==', date))),
      getDocs(collection(db, 'hr_shift_rotations')),
    ]).then(([es, as, rs]) => {
      if (off) return
      const e = []; es.forEach(d => { if (d.data().active !== false) e.push({ id: d.id, ...d.data() }) })
      e.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      const r = {}; as.forEach(d => { r[d.data().employeeId] = { id: d.id, ...d.data() } })
      const rot = {}; rs.forEach(d => { const x = d.data(); rot[x.employeeId] = x })
      setEmps(e); setRecs(r); setRotations(rot)
    }).catch(x => setErr(x.message)).finally(() => !off && setLoading(false))
    return () => { off = true }
  }, [date])

  const mine = useMemo(() => emps.filter(e => isAdmin || e.managerUserId === user?.uid), [emps, isAdmin, user])
  // What the day shows with no explicit record: the employee's default week off (their shift rotation's own
  // off day(s) if they have one, else Sat+Sun for a 5-day work week, else just Sunday).
  const effStatus = (e) => recs[e.id]?.status || (isOffDate(e.workWeek, rotations[e.id], date) ? 'week-off' : '')
  const rows = onlyReview ? mine.filter(e => recs[e.id]?.needsReview && !recs[e.id]?.reviewed) : mine

  const mark = async (e, status) => {
    setSavingId(e.id); setErr('')
    const r = recs[e.id]
    const patch = { status, statusSetBy: 'manager', statusSetById: user.uid, statusSetByName: userProfile?.name || user.email || '', markedAt: new Date().toISOString(), reviewed: true, needsReview: false }
    try {
      if (r) { await updateDoc(doc(db, 'hr_attendance', r.id), patch); setRecs(p => ({ ...p, [e.id]: { ...r, ...patch } })) }
      else {
        const id = `${e.id}_${date}`
        const full = { employeeId: e.id, employeeName: e.name || '', date, month: date.slice(0, 7), source: 'manual', ...patch }
        await setDoc(doc(db, 'hr_attendance', id), full)
        setRecs(p => ({ ...p, [e.id]: { id, ...full } }))
      }
    } catch (x) { setErr('Could not save: ' + x.message) } finally { setSavingId('') }
  }

  const count = (s) => mine.filter(e => effStatus(e) === s).length
  const notIn = mine.filter(e => !recs[e.id]?.punchIn && effStatus(e) !== 'week-off').length
  const pending = mine.filter(e => recs[e.id]?.needsReview && !recs[e.id]?.reviewed).length

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Team attendance</h2>
          <p className="text-slate-500 text-sm">{isAdmin ? 'Everyone' : 'People who report to you'} · punches are timed by the server and checked against each person's work location.</p>
        </div>
        <div className="flex items-center gap-3">
          <input type="date" value={date} max={todayStr()} onChange={e => e.target.value && setDate(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={onlyReview} onChange={e => setOnlyReview(e.target.checked)} /> Needs my review ({pending})</label>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {[['Full day', count('present'), 'text-green-700 bg-green-50 border-green-200'], ['Half day', count('half-day'), 'text-amber-700 bg-amber-50 border-amber-200'],
          ['Absent', count('absent'), 'text-red-700 bg-red-50 border-red-200'], ['Paid leave', count('paid-leave'), 'text-blue-700 bg-blue-50 border-blue-200'],
          ['Week off', count('week-off'), 'text-slate-700 bg-slate-100 border-slate-300'],
          ['Not punched in', notIn, 'text-slate-700 bg-slate-50 border-slate-200']].map(([l, n, c]) => (
          <div key={l} className={`rounded-xl border p-3 text-center ${c}`}><p className="text-2xl font-bold">{n}</p><p className="text-xs">{l}</p></div>
        ))}
      </div>

      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{err}</div>}

      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-x-auto">
        {loading ? <p className="p-4 text-sm text-slate-400">Loading…</p> : rows.length === 0 ? (
          <p className="p-4 text-sm text-slate-400">{mine.length === 0 ? 'Nobody reports to you yet. HR sets the reporting manager on each employee.' : 'Nothing needs review.'}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr>
              <th className="text-left px-4 py-2">Employee</th><th className="text-left px-3 py-2">In</th><th className="text-left px-3 py-2">Out</th>
              <th className="text-left px-3 py-2">Worked</th><th className="text-left px-3 py-2">Location check</th><th className="text-left px-3 py-2">Mark the day</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(e => {
                const r = recs[e.id]
                const flagIn = r?.geoStatusIn && r.geoStatusIn !== 'inside'
                return (
                  <tr key={e.id} className={r?.needsReview && !r?.reviewed ? 'bg-amber-50/50' : ''}>
                    <td className="px-4 py-2"><div className="font-medium text-slate-800">{e.name}</div><div className="text-xs text-slate-400">{e.designation || e.department || ''}</div></td>
                    <td className="px-3 py-2 whitespace-nowrap">{hm(r?.punchIn)}{r?.late && <span className="ml-1 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">LATE {r.lateByMin}m</span>}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{hm(r?.punchOut)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{dur(r?.workedMin)}
                      {r?.overtimeMin > 0 && <span className="ml-1 px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[10px] font-bold">OT {dur(r.overtimeMin)}</span>}
                      {r?.suggestedStatus === 'half-day' && !r.reviewed && <div className="text-[10px] text-amber-700">short day — half day?</div>}</td>
                    <td className="px-3 py-2 text-xs">
                      {!r?.punchIn ? <span className="text-slate-400">—</span>
                        : <span className={flagIn ? 'text-red-600 font-medium' : 'text-green-700'}>
                          {r.geoStatusIn === 'inside' ? `✓ ${r.punchInGeo?.distanceM} m from ${r.locationName || 'location'}` : r.geoStatusIn === 'outside' ? `✗ ${r.punchInGeo?.distanceM} m away` : 'No location assigned'}
                        </span>}
                      {r?.punchOutGeo && r.geoStatusOut === 'outside' && <div className="text-red-600">out: ✗ {r.punchOutGeo.distanceM} m away</div>}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-1 flex-wrap">
                        {STATUSES.map(s => (
                          <button key={s.v} disabled={savingId === e.id} onClick={() => mark(e, s.v)}
                            title={!r?.status && effStatus(e) === s.v ? 'Default — not yet saved for this day' : ''}
                            className={`px-2 py-1 rounded-md border text-xs font-medium transition disabled:opacity-50 ${effStatus(e) === s.v ? s.cls + (r?.status ? ' ring-2 ring-offset-1 ring-slate-400' : ' opacity-70') : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'}`}>
                            {s.label}
                          </button>
                        ))}
                      </div>
                      {r?.statusSetBy === 'manager' && r.statusSetByName && <div className="text-[10px] text-slate-400 mt-0.5">by {r.statusSetByName}</div>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
