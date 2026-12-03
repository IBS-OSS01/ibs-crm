// Site / service managers (and HR) define the four shift timings for their site (G general/flexible, A morning,
// B afternoon, C night). Employees pick which one applies each time they punch in — there is no saved weekly roster.
import React, { useState, useEffect } from 'react'
import { collection, getDocs, getDoc, doc, setDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { SHIFT_CODES, DEFAULT_SHIFT_DEFS, shiftTimeLabel } from '../utils/shifts.js'

const SM_ROLES = ['admin', 'service_manager', 'project_manager', 'hr_manager', 'general_manager']
const inp = 'w-full px-2 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'

export default function ShiftSchedule() {
  const { user, userProfile } = useAuth()
  const role = userProfile?.role || ''
  const canManage = SM_ROLES.includes(role)

  const [locations, setLocations] = useState([])
  const [siteId, setSiteId] = useState('')
  const [shiftDef, setShiftDef] = useState(DEFAULT_SHIFT_DEFS)
  const [loading, setLoading] = useState(true)
  const [savingDef, setSavingDef] = useState(false)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    getDocs(collection(db, 'hr_locations')).then(ls => {
      const locs = []; ls.forEach(d => locs.push({ id: d.id, ...d.data() })); locs.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      setLocations(locs)
      setSiteId(prev => prev || locs[0]?.id || '')
    }).catch(e => setErr(e.message)).finally(() => setLoading(false))
  }, [])

  useEffect(() => { if (siteId) loadShiftDef() }, [siteId])     // eslint-disable-line react-hooks/exhaustive-deps

  const loadShiftDef = async () => {
    try {
      const defSnap = await getDoc(doc(db, 'hr_shift_definitions', siteId))
      setShiftDef(defSnap.exists() && defSnap.data().shifts ? { ...DEFAULT_SHIFT_DEFS, ...defSnap.data().shifts } : DEFAULT_SHIFT_DEFS)
    } catch (e) { setErr(e.message) }
  }

  const setShift = (code, field, value) => setShiftDef(prev => ({ ...prev, [code]: { ...prev[code], [field]: value } }))

  const saveShiftDef = async () => {
    setSavingDef(true); setErr(''); setMsg('')
    try {
      await setDoc(doc(db, 'hr_shift_definitions', siteId), { locationId: siteId, shifts: shiftDef, updatedAt: new Date().toISOString(), updatedBy: user.uid }, { merge: true })
      setMsg('Shift timings saved.')
    } catch (e) { setErr(e.message) } finally { setSavingDef(false) }
  }

  if (!canManage) return <div className="p-6 text-sm text-slate-500">Only a site / service manager, HR or admin can set shift timings.</div>

  return (
    <div className="p-6 space-y-4 max-w-5xl">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Shift schedule</h2>
        <p className="text-slate-500 text-sm">Set the shift timings for a site. Each employee picks the shift that applies (G/A/B/C) when they punch in.</p>
      </div>

      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{err}</div>}
      {msg && <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">✅ {msg}</div>}

      <div className="flex flex-wrap gap-3 items-center">
        <select value={siteId} onChange={e => setSiteId(e.target.value)} className={inp + ' w-auto'}>
          {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>

      {loading ? <div className="text-slate-400 text-sm">Loading…</div> : locations.length === 0 ? (
        <p className="text-sm text-slate-400">No sites yet — add one in HR → Locations first.</p>
      ) : (<>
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

        <p className="text-xs text-slate-400">Shift legend: {SHIFT_CODES.map(c => `${c} = ${shiftDef[c]?.label || ''} (${shiftTimeLabel(shiftDef[c])})`).join(' · ')}.</p>
      </>)}
    </div>
  )
}
