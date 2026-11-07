import React, { useState, useEffect } from 'react'
import { collection, getDocs, addDoc, doc, updateDoc, deleteDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { getPosition } from '../../../components/attendance/PunchBar.jsx'

// Work locations (office, factory, site) that attendance punches are checked against. Each employee is assigned one on the Employees page.
const MAX_RADIUS = 100     // the server never accepts a punch from further than this
const empty = { name: '', lat: '', lng: '', radiusM: MAX_RADIUS, shiftStart: '09:30', graceMin: 15, halfDayMin: 240, outsideRule: 'block' }

export default function Locations() {
  const { userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'
  const [list, setList] = useState([])
  const [form, setForm] = useState(empty)
  const [editing, setEditing] = useState(null)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const load = async () => {
    const snap = await getDocs(collection(db, 'hr_locations'))
    const rows = []; snap.forEach(d => rows.push({ id: d.id, ...d.data() }))
    rows.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
    setList(rows)
  }
  useEffect(() => { load().catch(e => setErr(e.message)) }, [])

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))
  const useHere = async () => {
    setErr('')
    try { const p = await getPosition(); setForm(f => ({ ...f, lat: p.lat.toFixed(6), lng: p.lng.toFixed(6) })) } catch (e) { setErr(e.message) }
  }
  const edit = (l) => { setEditing(l.id); setForm({ ...empty, ...l }); setShow(true); setErr('') }
  const save = async (ev) => {
    ev.preventDefault(); setErr('')
    const lat = Number(form.lat), lng = Number(form.lng)
    if (!form.name.trim()) return setErr('Give the location a name.')
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return setErr('Enter the latitude and longitude, or stand at the location and press "Use my current position".')
    const data = {
      name: form.name.trim(), lat, lng, radiusM: Math.min(MAX_RADIUS, Math.max(10, Number(form.radiusM) || MAX_RADIUS)),
      shiftStart: form.shiftStart || '', graceMin: Math.max(0, Number(form.graceMin) || 0), halfDayMin: Math.max(0, Number(form.halfDayMin) || 240),
      outsideRule: form.outsideRule === 'flag' ? 'flag' : 'block', updatedAt: new Date().toISOString(),
    }
    setBusy(true)
    try {
      if (editing) await updateDoc(doc(db, 'hr_locations', editing), data)
      else await addDoc(collection(db, 'hr_locations'), { ...data, createdAt: new Date().toISOString() })
      setShow(false); setEditing(null); setForm(empty); await load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const remove = async (l) => {
    if (!window.confirm(`Delete "${l.name}"? Employees assigned to it will have no location until you pick another.`)) return
    try { await deleteDoc(doc(db, 'hr_locations', l.id)); await load() } catch (e) { setErr(e.message) }
  }

  const inp = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
  return (
    <div className="p-6 space-y-4 max-w-4xl">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Work locations</h2>
          <p className="text-slate-500 text-sm">Attendance punches are checked against the location assigned to each employee.</p>
        </div>
        {isAdmin && <button onClick={() => { setShow(!show); setEditing(null); setForm(empty); setErr('') }} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg">{show && !editing ? '✕ Cancel' : '+ Add location'}</button>}
      </div>
      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{err}</div>}

      {show && isAdmin && (
        <form onSubmit={save} className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-5 grid grid-cols-2 gap-3">
          <div className="col-span-2"><label className="block text-sm font-medium text-slate-700 mb-1">Name *</label><input className={inp} value={form.name} onChange={e => set('name', e.target.value)} placeholder="e.g. Head office, Pune plant" /></div>
          <div><label className="block text-sm font-medium text-slate-700 mb-1">Latitude *</label><input className={inp} value={form.lat} onChange={e => set('lat', e.target.value)} placeholder="18.520430" /></div>
          <div><label className="block text-sm font-medium text-slate-700 mb-1">Longitude *</label><input className={inp} value={form.lng} onChange={e => set('lng', e.target.value)} placeholder="73.856743" /></div>
          <div className="col-span-2"><button type="button" onClick={useHere} className="px-3 py-1.5 text-xs font-bold bg-slate-100 hover:bg-slate-200 rounded-lg">📍 Use my current position</button>
            <span className="text-xs text-slate-400 ml-2">Stand at the gate / middle of the site, or copy the coordinates from Google Maps (right-click → the numbers).</span></div>
          <div className="col-span-2"><label className="block text-sm font-medium text-slate-700 mb-1">Allowed distance (metres, 100 at most)</label><input type="number" min="10" max={MAX_RADIUS} className={inp} value={form.radiusM} onChange={e => set('radiusM', e.target.value)} />
            <p className="text-xs text-slate-400 mt-1">Nobody can punch in or out from further away than this — the punch is refused.</p></div>
          <div><label className="block text-sm font-medium text-slate-700 mb-1">Shift starts at</label><input type="time" className={inp} value={form.shiftStart} onChange={e => set('shiftStart', e.target.value)} /></div>
          <div><label className="block text-sm font-medium text-slate-700 mb-1">Grace period (minutes)</label><input type="number" min="0" className={inp} value={form.graceMin} onChange={e => set('graceMin', e.target.value)} /></div>
          <div className="col-span-2"><label className="block text-sm font-medium text-slate-700 mb-1">Suggest "half day" when they work less than (minutes)</label><input type="number" min="0" className={inp} value={form.halfDayMin} onChange={e => set('halfDayMin', e.target.value)} /></div>
          <div className="col-span-2 flex gap-2"><button disabled={busy} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">{busy ? 'Saving…' : 'Save location'}</button></div>
        </form>
      )}

      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
        {list.length === 0 ? <p className="p-4 text-sm text-slate-400">No locations yet.</p> : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="text-left px-4 py-2">Location</th><th className="text-left px-4 py-2">Within</th><th className="text-left px-4 py-2">Shift</th><th /></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {list.map(l => (
                <tr key={l.id}>
                  <td className="px-4 py-2"><div className="font-medium text-slate-800">{l.name}</div><div className="text-xs text-slate-400">{Number(l.lat).toFixed(5)}, {Number(l.lng).toFixed(5)}</div></td>
                  <td className="px-4 py-2">{Math.min(MAX_RADIUS, l.radiusM || MAX_RADIUS)} m</td>
                  <td className="px-4 py-2">{l.shiftStart || '—'} <span className="text-xs text-slate-400">(+{l.graceMin ?? 15} min)</span></td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">{isAdmin && <><button onClick={() => edit(l)} className="text-blue-600 text-xs font-medium mr-3">Edit</button><button onClick={() => remove(l)} className="text-red-600 text-xs font-medium">Delete</button></>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
