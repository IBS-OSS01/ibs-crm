// Site / service managers define the four shift timings for their site (G general/flexible, A morning, B afternoon,
// C night) and build a weekly roster for the people who report to them at that site — including themselves.
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, getDoc, doc, setDoc, writeBatch, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { SHIFT_CODES, DEFAULT_SHIFT_DEFS, DAY_KEYS, mondayOf, shiftTimeLabel, daysForRotation, dayKeyOf, isOffDayKey, isOffDate } from '../utils/shifts.js'

const SM_ROLES = ['admin', 'service_manager', 'project_manager']
const inp = 'w-full px-2 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
const DEFAULT_SEQUENCE = ['B', 'A', 'C']
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']   // Sun..Sat, for the day-of-week letter under each date
const CYCLE = ['', 'G', 'A', 'B', 'C', 'OFF']
const daysInMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate() }

export default function ShiftSchedule() {
  const { user, userProfile } = useAuth()
  const role = userProfile?.role || ''
  const isAdmin = role === 'admin'
  const canManage = SM_ROLES.includes(role)

  const [locations, setLocations] = useState([])
  const [employees, setEmployees] = useState([])
  const [siteId, setSiteId] = useState('')
  const [viewMode, setViewMode] = useState('week')   // 'week' | 'month'
  const [week, setWeek] = useState(mondayOf())
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7))
  const [shiftDef, setShiftDef] = useState(DEFAULT_SHIFT_DEFS)
  const [schedules, setSchedules] = useState({})   // employeeId -> { id, days, auto } — this week only
  const [allSchedules, setAllSchedules] = useState({})   // `${employeeId}_${weekStart}` -> { id, days } — every week at this site, for the month view
  const [holidays, setHolidays] = useState([])     // [{date, name}]
  const [leaves, setLeaves] = useState([])         // approved leaves [{employeeId, fromDate, toDate}]
  const [rotations, setRotations] = useState({})   // employeeId -> { sequence, startWeek, offDays }
  const [rotSel, setRotSel] = useState({})         // employeeId -> bool, picked for the rotation form below
  const [rotForm, setRotForm] = useState({ sequence: DEFAULT_SEQUENCE, startWeek: mondayOf(), offDays: ['sun'] })
  const [genWeeks, setGenWeeks] = useState(8)
  const [loading, setLoading] = useState(true)
  const [savingDef, setSavingDef] = useState(false)
  const [savingSched, setSavingSched] = useState(false)
  const [savingRot, setSavingRot] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    Promise.all([getDocs(collection(db, 'hr_locations')), getDocs(collection(db, 'hr_employees'))]).then(([ls, es]) => {
      const locs = []; ls.forEach(d => locs.push({ id: d.id, ...d.data() })); locs.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      const emps = []; es.forEach(d => { const x = d.data(); if (x.active !== false) emps.push({ id: d.id, ...x }) })
      setLocations(locs); setEmployees(emps)
      setSiteId(prev => prev || locs[0]?.id || '')
    }).catch(e => setErr(e.message)).finally(() => setLoading(false))
  }, [])

  useEffect(() => { if (siteId) loadShiftDef() }, [siteId])     // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (siteId) loadRotations() }, [siteId])    // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (siteId && viewMode === 'week') loadWeek() }, [siteId, week, viewMode])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (siteId && viewMode === 'month') loadMonth() }, [siteId, month, viewMode, employees])   // eslint-disable-line react-hooks/exhaustive-deps

  const loadShiftDef = async () => {
    try {
      const defSnap = await getDoc(doc(db, 'hr_shift_definitions', siteId))
      setShiftDef(defSnap.exists() && defSnap.data().shifts ? { ...DEFAULT_SHIFT_DEFS, ...defSnap.data().shifts } : DEFAULT_SHIFT_DEFS)
    } catch (e) { setErr(e.message) }
  }

  const loadWeek = async () => {
    setLoading(true); setErr(''); setMsg('')
    try {
      const snap = await getDocs(query(collection(db, 'hr_shift_schedules'), where('locationId', '==', siteId), where('weekStart', '==', week)))
      const map = {}; snap.forEach(d => { const x = d.data(); map[x.employeeId] = { id: d.id, days: x.days || {} } })
      setSchedules(map)
    } catch (e) { setErr(e.message) } finally { setLoading(false) }
  }

  const loadRotations = async () => {
    try {
      const snap = await getDocs(query(collection(db, 'hr_shift_rotations'), where('locationId', '==', siteId)))
      const map = {}; snap.forEach(d => { const x = d.data(); map[x.employeeId] = x })
      setRotations(map)
    } catch (e) { setErr(e.message) }
  }

  // Month view: every saved week at this site (so each date can find the week it falls in), company holidays,
  // and approved leaves for this site's employees — "the roster continues until there's a change, a holiday or
  // someone's on leave" means the grid should show those instead of guessing a shift for that day.
  const loadMonth = async () => {
    setLoading(true); setErr(''); setMsg('')
    try {
      const empIds = employees.filter(e => e.locationId === siteId).map(e => e.id)
      const [schedSnap, holSnap, leaveSnap] = await Promise.all([
        getDocs(query(collection(db, 'hr_shift_schedules'), where('locationId', '==', siteId))),
        getDocs(collection(db, 'hr_holidays')),
        getDocs(collection(db, 'hr_leaves')),
      ])
      const map = {}; schedSnap.forEach(d => { const x = d.data(); map[`${x.employeeId}_${x.weekStart}`] = { id: d.id, days: x.days || {} } })
      setAllSchedules(map)
      const hols = []; holSnap.forEach(d => hols.push(d.data()))
      setHolidays(hols)
      const lv = []; leaveSnap.forEach(d => { const x = d.data(); if (x.status === 'approved' && empIds.includes(x.employeeId)) lv.push(x) })
      setLeaves(lv)
    } catch (e) { setErr(e.message) } finally { setLoading(false) }
  }

  const siteEmployees = useMemo(() =>
    employees.filter(e => e.locationId === siteId && (isAdmin || e.managerUserId === user?.uid || e.userId === user?.uid))
      .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [employees, siteId, isAdmin, user])

  // Explicit saved days for this week if any; else the rotation's projection; else the default week off
  // (the rotation's own offDays if it has one, else Sat+Sun for a 5-day work week, else just Sunday).
  const effectiveDays = (empId) => {
    if (schedules[empId]?.days) return schedules[empId].days
    if (rotations[empId]) return daysForRotation(rotations[empId], week)
    const emp = siteEmployees.find(e => e.id === empId)
    const days = {}
    for (const [k] of DAY_KEYS) days[k] = isOffDayKey(emp?.workWeek, null, k) ? 'OFF' : ''
    return days
  }
  const isAuto = (empId) => !schedules[empId]

  const setShift = (code, field, value) => setShiftDef(prev => ({ ...prev, [code]: { ...prev[code], [field]: value } }))

  const saveShiftDef = async () => {
    setSavingDef(true); setErr(''); setMsg('')
    try {
      await setDoc(doc(db, 'hr_shift_definitions', siteId), { locationId: siteId, shifts: shiftDef, updatedAt: new Date().toISOString(), updatedBy: user.uid }, { merge: true })
      setMsg('Shift timings saved.')
    } catch (e) { setErr(e.message) } finally { setSavingDef(false) }
  }

  const setDay = (empId, dayKey, code) => {
    setSchedules(prev => ({ ...prev, [empId]: { ...(prev[empId] || { days: effectiveDays(empId) }), days: { ...(prev[empId]?.days || effectiveDays(empId)), [dayKey]: code } } }))
  }

  const saveSchedules = async () => {
    setSavingSched(true); setErr(''); setMsg('')
    try {
      const batch = writeBatch(db)
      for (const emp of siteEmployees) {
        const id = schedules[emp.id]?.id || `${emp.id}_${week}`
        batch.set(doc(db, 'hr_shift_schedules', id), { employeeId: emp.id, employeeName: emp.name || '', locationId: siteId, weekStart: week, days: effectiveDays(emp.id), updatedAt: new Date().toISOString(), updatedBy: user.uid }, { merge: true })
      }
      await batch.commit()
      setMsg('Schedule saved.'); await loadWeek()
    } catch (e) { setErr(e.message) } finally { setSavingSched(false) }
  }

  const toggleRotSel = (empId) => setRotSel(prev => ({ ...prev, [empId]: !prev[empId] }))
  const setSeqStep = (i, code) => setRotForm(f => { const seq = [...f.sequence]; seq[i] = code; return { ...f, sequence: seq } })
  const toggleOffDay = (k) => setRotForm(f => ({ ...f, offDays: f.offDays.includes(k) ? f.offDays.filter(x => x !== k) : [...f.offDays, k] }))

  const saveRotations = async () => {
    const picked = siteEmployees.filter(e => rotSel[e.id])
    if (!picked.length) { setErr('Pick at least one employee for the rotation.'); return }
    setSavingRot(true); setErr(''); setMsg('')
    try {
      const batch = writeBatch(db)
      for (const emp of picked) {
        batch.set(doc(db, 'hr_shift_rotations', emp.id), {
          employeeId: emp.id, employeeName: emp.name || '', locationId: siteId,
          sequence: rotForm.sequence, startWeek: rotForm.startWeek, offDays: rotForm.offDays,
          updatedAt: new Date().toISOString(), updatedBy: user.uid,
        }, { merge: true })
      }
      await batch.commit()
      setMsg(`Rotation set for ${picked.length} employee(s).`); setRotSel({}); await loadRotations()
    } catch (e) { setErr(e.message) } finally { setSavingRot(false) }
  }

  const removeRotation = async (empId) => {
    try { await writeBatch(db).delete(doc(db, 'hr_shift_rotations', empId)).commit(); await loadRotations() } catch (e) { setErr(e.message) }
  }

  // ── Month view helpers ──
  const holidayOn = (dateStr) => holidays.find(h => h.date === dateStr)
  const leaveOn = (empId, dateStr) => leaves.find(l => l.employeeId === empId && (l.fromDate || '') <= dateStr && dateStr <= (l.toDate || l.fromDate || ''))
  const codeForDate = (empId, dateStr) => {
    const wk = mondayOf(dateStr), dk = dayKeyOf(dateStr)
    const explicit = allSchedules[`${empId}_${wk}`]?.days?.[dk]
    if (explicit !== undefined && explicit !== '') return explicit
    if (rotations[empId]) return daysForRotation(rotations[empId], wk)[dk]
    const emp = siteEmployees.find(e => e.id === empId)
    return isOffDate(emp?.workWeek, null, dateStr) ? 'OFF' : ''
  }
  const cycleDate = async (empId, empName, dateStr) => {
    const wk = mondayOf(dateStr), dk = dayKeyOf(dateStr)
    const cur = codeForDate(empId, dateStr)
    const next = CYCLE[(CYCLE.indexOf(cur) + 1) % CYCLE.length]
    const base = allSchedules[`${empId}_${wk}`]?.days || (rotations[empId] ? daysForRotation(rotations[empId], wk) : {})
    const newDays = { ...base, [dk]: next }
    try {
      await setDoc(doc(db, 'hr_shift_schedules', `${empId}_${wk}`), { employeeId: empId, employeeName: empName, locationId: siteId, weekStart: wk, days: newDays, updatedAt: new Date().toISOString(), updatedBy: user.uid }, { merge: true })
      setAllSchedules(prev => ({ ...prev, [`${empId}_${wk}`]: { id: prev[`${empId}_${wk}`]?.id || `${empId}_${wk}`, days: newDays } }))
    } catch (e) { setErr(e.message) }
  }

  // Writes explicit hr_shift_schedules docs for the next `genWeeks` weeks (starting this week), for every
  // site employee who has a rotation set — so the roster exists ahead of time, not just as a live projection.
  const generateRoster = async () => {
    const rotated = siteEmployees.filter(e => rotations[e.id])
    if (!rotated.length) { setErr('No one at this site has a rotation set yet — set one below first.'); return }
    setGenerating(true); setErr(''); setMsg('')
    try {
      const batch = writeBatch(db)
      let count = 0
      for (let i = 0; i < genWeeks; i++) {
        const d = new Date(week + 'T00:00:00'); d.setDate(d.getDate() + i * 7)
        const wk = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        for (const emp of rotated) {
          const days = daysForRotation(rotations[emp.id], wk)
          batch.set(doc(db, 'hr_shift_schedules', `${emp.id}_${wk}`), { employeeId: emp.id, employeeName: emp.name || '', locationId: siteId, weekStart: wk, days, updatedAt: new Date().toISOString(), updatedBy: user.uid }, { merge: true })
          count++
        }
      }
      await batch.commit()
      setMsg(`Generated ${genWeeks} week(s) of roster for ${rotated.length} employee(s).`); await loadWeek()
    } catch (e) { setErr(e.message) } finally { setGenerating(false) }
  }

  if (!canManage) return <div className="p-6 text-sm text-slate-500">Only a site / service manager or admin can set shift schedules.</div>

  return (
    <div className="p-6 space-y-4 max-w-5xl">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Shift schedule</h2>
        <p className="text-slate-500 text-sm">Set the shift timings for a site, then build the roster for the people who report to you there — week by week, or see the whole month at a glance.</p>
      </div>

      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{err}</div>}
      {msg && <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">✅ {msg}</div>}

      <div className="flex flex-wrap gap-3 items-center">
        <select value={siteId} onChange={e => setSiteId(e.target.value)} className={inp + ' w-auto'}>
          {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <div className="flex rounded-lg border border-slate-300 overflow-hidden text-sm">
          {[['week', 'Week'], ['month', 'Month']].map(([k, l]) => (
            <button key={k} onClick={() => setViewMode(k)} className={`px-3 py-1.5 font-medium ${viewMode === k ? 'bg-slate-800 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{l}</button>
          ))}
        </div>
        {viewMode === 'week' ? (
          <label className="flex items-center gap-2 text-sm text-slate-600">Week of
            <input type="date" value={week} onChange={e => setWeek(mondayOf(e.target.value))} className={inp + ' w-auto'} />
          </label>
        ) : (
          <label className="flex items-center gap-2 text-sm text-slate-600">Month
            <input type="month" value={month} onChange={e => setMonth(e.target.value)} className={inp + ' w-auto'} />
          </label>
        )}
      </div>

      {loading ? <div className="text-slate-400 text-sm">Loading…</div> : locations.length === 0 ? (
        <p className="text-sm text-slate-400">No sites yet — add one in HR → Locations first.</p>
      ) : (<>
        {/* Shift definitions for this site */}
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4">
          <h3 className="font-bold text-slate-800 mb-3">Shift timings at this site</h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {SHIFT_CODES.map(code => {
              const d = shiftDef[code] || {}
              return (
                <div key={code} className="border border-slate-200 rounded-xl p-3">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-6 h-6 flex items-center justify-center rounded-lg bg-slate-800 text-white text-xs font-bold">{code}</span>
                    <input value={d.label || ''} onChange={e => setShift(code, 'label', e.target.value)} className={inp} placeholder="Shift name" />
                  </div>
                  {code === 'G' ? (
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input type="checkbox" checked={d.flexible !== false} onChange={e => setShift(code, 'flexible', e.target.checked)} /> Flexible (no fixed timing)
                    </label>
                  ) : null}
                  {(code !== 'G' || d.flexible === false) && (
                    <div className="flex gap-2 mt-2">
                      <input type="time" value={d.start || ''} onChange={e => setShift(code, 'start', e.target.value)} className={inp} />
                      <input type="time" value={d.end || ''} onChange={e => setShift(code, 'end', e.target.value)} className={inp} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <button onClick={saveShiftDef} disabled={savingDef} className="mt-3 px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium rounded-lg disabled:opacity-50">
            {savingDef ? 'Saving…' : 'Save shift timings'}
          </button>
        </div>

        {/* Weekly roster */}
        {viewMode === 'week' && (<>
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="text-left px-3 py-2">Employee</th>
                {DAY_KEYS.map(([k, l]) => <th key={k} className="px-2 py-2">{l}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {siteEmployees.map(emp => {
                const days = effectiveDays(emp.id)
                const auto = isAuto(emp.id)
                return (
                  <tr key={emp.id}>
                    <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap">
                      {emp.name}{emp.userId === user?.uid ? ' (me)' : ''}
                      {rotations[emp.id] && <span className="ml-1 text-[10px] text-blue-500" title={`Rotating ${rotations[emp.id].sequence.join('→')}`}>🔁</span>}
                    </td>
                    {DAY_KEYS.map(([k]) => (
                      <td key={k} className="px-1 py-1 text-center">
                        <select value={days[k] || ''} onChange={e => setDay(emp.id, k, e.target.value)}
                          className={`px-1 py-1 border rounded text-xs bg-white w-16 ${auto && days[k] ? 'border-blue-300 text-blue-700' : 'border-slate-300'}`}
                          title={auto ? (rotations[emp.id] ? 'Projected from rotation — not yet saved for this week' : 'Default week off — not yet saved for this week') : ''}>
                          <option value="">—</option>
                          {SHIFT_CODES.map(c => <option key={c} value={c}>{c}</option>)}
                          <option value="OFF">OFF</option>
                        </select>
                      </td>
                    ))}
                  </tr>
                )
              })}
              {siteEmployees.length === 0 && (
                <tr><td colSpan={8} className="text-center py-6 text-slate-400">No one at this site reports to you yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {siteEmployees.length > 0 && (
          <button onClick={saveSchedules} disabled={savingSched} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">
            {savingSched ? 'Saving…' : 'Save schedule'}
          </button>
        )}
        </>)}

        {/* Monthly roster — a read-first view of the whole month: the roster normally stays the same week to week
            (or follows the rotation) until someone takes leave or it's a holiday, so those are shown instead. Click
            a day to override it directly. */}
        {viewMode === 'month' && (
          <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-left px-3 py-2 sticky left-0 bg-slate-50">Employee</th>
                  {Array.from({ length: daysInMonth(month) }, (_, i) => i + 1).map(d => {
                    const dateStr = `${month}-${String(d).padStart(2, '0')}`
                    const dow = new Date(dateStr + 'T00:00:00').getDay()
                    return <th key={d} className={`px-1 py-1 font-normal ${dow === 0 ? 'text-red-500' : ''}`}><div>{d}</div><div className="text-[9px]">{DOW[dow]}</div></th>
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {siteEmployees.map(emp => (
                  <tr key={emp.id}>
                    <td className="px-3 py-2 font-medium text-slate-800 whitespace-nowrap sticky left-0 bg-white">
                      {emp.name}{emp.userId === user?.uid ? ' (me)' : ''}
                      {rotations[emp.id] && <span className="ml-1 text-[10px] text-blue-500" title={`Rotating ${rotations[emp.id].sequence.join('→')}`}>🔁</span>}
                    </td>
                    {Array.from({ length: daysInMonth(month) }, (_, i) => i + 1).map(d => {
                      const dateStr = `${month}-${String(d).padStart(2, '0')}`
                      const hol = holidayOn(dateStr)
                      const lv = leaveOn(emp.id, dateStr)
                      const code = codeForDate(emp.id, dateStr)
                      const label = hol ? 'HOL' : lv ? 'LV' : (code || '—')
                      const cls = hol ? 'bg-amber-100 text-amber-700' : lv ? 'bg-red-100 text-red-700' : code === 'OFF' ? 'bg-slate-100 text-slate-400' : code ? 'bg-blue-50 text-blue-700' : 'bg-white text-slate-300'
                      return (
                        <td key={d} className="p-0.5 text-center">
                          <button onClick={() => cycleDate(emp.id, emp.name, dateStr)} title={hol ? hol.name : lv ? `On leave (${lv.type || 'leave'})` : shiftTimeLabel(shiftDef[code])}
                            disabled={!!hol || !!lv}
                            className={`w-9 h-7 rounded text-[10px] font-bold ${cls} ${!hol && !lv ? 'hover:opacity-70 cursor-pointer' : 'cursor-default'}`}>
                            {label}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
                {siteEmployees.length === 0 && (
                  <tr><td colSpan={daysInMonth(month) + 1} className="text-center py-6 text-slate-400">No one at this site reports to you yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        <p className="text-xs text-slate-400">Shift legend: {SHIFT_CODES.map(c => `${c} = ${shiftDef[c]?.label || ''} (${shiftTimeLabel(shiftDef[c])})`).join(' · ')} · OFF = week off{viewMode === 'month' ? ' · HOL = holiday · LV = on approved leave · click a day to change it' : '. 🔁 = on a rotation; blue cells are projected from it but not saved yet.'}</p>

        {/* Rotating roster */}
        {siteEmployees.length > 0 && (
          <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 space-y-3">
            <h3 className="font-bold text-slate-800">Rotating shift (e.g. B → A → C, one step every week)</h3>
            <p className="text-xs text-slate-500">Set once per employee; the roster above projects their current week automatically from it. Use "Generate roster" to save it in advance for several weeks.</p>

            {Object.keys(rotations).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {siteEmployees.filter(e => rotations[e.id]).map(e => (
                  <span key={e.id} className="px-2 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs flex items-center gap-1.5">
                    {e.name}: {rotations[e.id].sequence.join('→')} (off {rotations[e.id].offDays.map(d => DAY_KEYS.find(([k]) => k === d)?.[1]).join(',') || 'none'})
                    <button onClick={() => removeRotation(e.id)} className="text-blue-400 hover:text-red-600">✕</button>
                  </span>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Who's on this rotation</label>
                <div className="border border-slate-200 rounded-lg p-2 max-h-32 overflow-y-auto space-y-1">
                  {siteEmployees.map(e => (
                    <label key={e.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={!!rotSel[e.id]} onChange={() => toggleRotSel(e.id)} /> {e.name}
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Sequence (repeats every week)</label>
                  <div className="flex gap-1">
                    {rotForm.sequence.map((code, i) => (
                      <select key={i} value={code} onChange={e => setSeqStep(i, e.target.value)} className="px-2 py-1.5 border border-slate-300 rounded-lg text-sm bg-white">
                        {SHIFT_CODES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Starts this sequence in the week of</label>
                  <input type="date" value={rotForm.startWeek} onChange={e => setRotForm(f => ({ ...f, startWeek: mondayOf(e.target.value) }))} className={inp} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Weekly off day(s)</label>
                  <div className="flex gap-2 flex-wrap">
                    {DAY_KEYS.map(([k, l]) => (
                      <label key={k} className="flex items-center gap-1 text-xs"><input type="checkbox" checked={rotForm.offDays.includes(k)} onChange={() => toggleOffDay(k)} /> {l}</label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <button onClick={saveRotations} disabled={savingRot} className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium rounded-lg disabled:opacity-50">
              {savingRot ? 'Saving…' : 'Save rotation for selected'}
            </button>

            <div className="pt-3 border-t border-slate-100 flex items-center gap-2 flex-wrap">
              <label className="text-sm text-slate-600">Generate roster for the next
                <input type="number" min="1" max="52" value={genWeeks} onChange={e => setGenWeeks(Math.max(1, Math.min(52, Number(e.target.value) || 1)))} className="w-16 mx-2 px-2 py-1 border border-slate-300 rounded-lg text-sm" />
                week(s), starting this week
              </label>
              <button onClick={generateRoster} disabled={generating} className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">
                {generating ? 'Generating…' : '⚡ Generate roster'}
              </button>
            </div>
          </div>
        )}
      </>)}
    </div>
  )
}
