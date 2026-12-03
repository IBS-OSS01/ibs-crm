import React, { useEffect, useState, useCallback } from 'react'
import { callWorker } from '../../lib/cachedFirestore'
import { useAuth } from '../../context/AuthContext'

// A thin strip under the app header for everyone who has an employee record: shows today's punch and the Punch in / Punch out button.
// The server (Worker /v1/punch) takes the time and checks the distance from the person's assigned location; this component only
// reads the phone / laptop position and shows the answer.

const hm = (iso) => iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }) : ''

export function getPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('This browser cannot read your location.'))
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (e) => reject(new Error(e.code === 1 ? 'Location access is blocked. Allow location for this site in the browser settings, then try again.'
        : e.code === 3 ? 'Could not get your location in time. Move to an open area and try again.' : 'Could not read your location.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 })
  })
}

const shiftLabel = (def) => !def ? '' : (def.flexible || (!def.start && !def.end)) ? 'Flexible' : `${def.start || '?'}–${def.end || '?'}`

export default function PunchBar() {
  const { user } = useAuth()
  const [st, setSt] = useState(null)          // /v1/punch status
  const [hidden, setHidden] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)        // { ok, text }
  const [shiftCode, setShiftCode] = useState('')

  const load = useCallback(async () => {
    try {
      const r = await callWorker('/v1/punch', { action: 'status' })
      setSt(r); setHidden(false)
      setShiftCode(r.today?.shiftCode || 'G')
    } catch (e) { if (e.code === 'no-employee' || e.code === 'permission-denied') setHidden(true) }
  }, [])
  useEffect(() => { if (user) load() }, [user, load])

  if (!user || hidden || !st) return null
  const t = st.today
  const state = !t?.punchIn ? 'out-of-office' : !t.punchOut ? 'working' : 'done'
  const shiftOptions = st.shiftOptions || {}

  const doPunch = async (action) => {
    setBusy(true); setMsg(null)
    try {
      const pos = await getPosition()
      const r = await callWorker('/v1/punch', { action, ...pos, ...(action === 'in' ? { shiftCode } : {}) })
      setSt(s => ({ ...s, today: r.today }))
      const where = r.distanceM !== null && r.distanceM !== undefined ? ` · ${r.distanceM} m from ${st.location?.name || 'your location'}` : ' · no location assigned to you yet'
      const ot = r.today?.overtimeMin > 0 ? ` · ${(r.today.overtimeMin / 60).toFixed(1)}h overtime` : ''
      setMsg({ ok: true, text: action === 'in'
        ? `Punched in at ${r.time}${r.late ? ` — ${r.lateByMin} min late, your manager has been told` : ''}${where}`
        : `Punched out at ${r.time}${where}${ot}` })
    } catch (e) { setMsg({ ok: false, text: e.message }) }
    finally { setBusy(false) }
  }

  return (
    <div className={`px-4 py-2 text-xs flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 border-b ${state === 'working' ? 'bg-green-50 border-green-200 text-green-800' : state === 'done' ? 'bg-slate-50 border-slate-200 text-slate-600' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
      <span className="font-semibold">📍 {state === 'out-of-office' ? 'You have not punched in today' : state === 'working' ? `In since ${hm(t.punchIn)}${t.shiftCode ? ` · Shift ${t.shiftCode}` : ''}${t.late ? ` (${t.lateByMin} min late)` : ''}` : `Today: ${hm(t.punchIn)} – ${hm(t.punchOut)}${t.shiftCode ? ` · Shift ${t.shiftCode}` : ''}${t.overtimeMin > 0 ? ` (${(t.overtimeMin / 60).toFixed(1)}h overtime)` : ''}${t.incompleteShift ? ' · shift not completed' : ''}`}</span>
      {state === 'out-of-office' && (
        <div className="flex items-center gap-1">
          {['G', 'A', 'B', 'C'].map(c => (
            <button key={c} onClick={() => setShiftCode(c)} title={`${shiftOptions[c]?.label || c} (${shiftLabel(shiftOptions[c])})`}
              className={`px-2 py-1 rounded-md font-bold border ${shiftCode === c ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'}`}>
              {c}
            </button>
          ))}
        </div>
      )}
      {state !== 'done' && (
        <button onClick={() => doPunch(state === 'working' ? 'out' : 'in')} disabled={busy}
          className={`self-start px-4 py-1.5 rounded-lg font-bold text-white disabled:opacity-50 ${state === 'working' ? 'bg-red-600 hover:bg-red-700' : 'bg-green-600 hover:bg-green-700'}`}>
          {busy ? 'Checking location…' : state === 'working' ? 'Punch out' : 'Punch in'}
        </button>
      )}
      {t?.status && state !== 'out-of-office' && <span className="text-slate-500">Marked: {t.status}</span>}
      {!st.location && <span className="text-amber-700">No work location assigned — ask HR. Your punch is recorded but flagged.</span>}
      {msg && <span className={msg.ok ? 'text-green-700' : 'text-red-600 font-medium'}>{msg.text}</span>}
    </div>
  )
}
