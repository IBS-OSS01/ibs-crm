import React, { useState, useEffect } from 'react'
import { collection, getDocs, addDoc, doc, deleteDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'

// Company holiday list (like greytHR's Holiday calendar). Everyone can read it; HR staff (admin, HR manager, general manager) maintain it.
// "Optional" holidays are floating ones an employee may choose to take.
const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
const dayName = (d) => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long' }) : ''

export default function Holidays() {
  const { userProfile } = useAuth()
  const canEdit = HR_STAFF.includes(userProfile?.role)
  const [list, setList] = useState([])
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [form, setForm] = useState({ date: '', name: '', optional: false })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const snap = await getDocs(collection(db, 'hr_holidays'))
    const rows = []; snap.forEach(d => rows.push({ id: d.id, ...d.data() }))
    rows.sort((a, b) => String(a.date).localeCompare(String(b.date)))
    setList(rows)
  }
  useEffect(() => { load().catch(e => setErr(e.message)) }, [])

  const add = async () => {
    setErr('')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || !form.name.trim()) { setErr('Enter a date and a name.'); return }
    if (list.some(h => h.date === form.date)) { setErr('There is already a holiday on that date.'); return }
    setBusy(true)
    try {
      await addDoc(collection(db, 'hr_holidays'), { date: form.date, name: form.name.trim(), optional: !!form.optional, createdAt: new Date().toISOString() })
      setForm({ date: '', name: '', optional: false }); await load()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  const remove = async (h) => {
    if (!window.confirm(`Remove ${h.name} (${h.date})?`)) return
    try { await deleteDoc(doc(db, 'hr_holidays', h.id)); await load() } catch (e) { setErr(e.message) }
  }
  const years = [...new Set([String(new Date().getFullYear()), ...list.map(h => String(h.date).slice(0, 4))])].sort()
  const shown = list.filter(h => String(h.date).startsWith(year))

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-900">Holiday list</h2>
        <select value={year} onChange={e => setYear(e.target.value)} className="px-3 py-1.5 border rounded-xl text-sm">{years.map(y => <option key={y}>{y}</option>)}</select>
      </div>
      {err && <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{err}</div>}
      {canEdit && (
        <div className="flex flex-wrap gap-2 items-center bg-white border rounded-2xl p-3">
          <input type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))} className="px-2 py-1.5 border rounded-lg text-sm" />
          <input placeholder="Holiday name" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))} className="flex-1 min-w-[10rem] px-2 py-1.5 border rounded-lg text-sm" />
          <label className="text-xs text-slate-600 flex items-center gap-1"><input type="checkbox" checked={form.optional} onChange={e => setForm(p => ({ ...p, optional: e.target.checked }))} />Optional</label>
          <button onClick={add} disabled={busy} className="px-3 py-1.5 bg-blue-600 text-white text-sm rounded-xl disabled:opacity-50">Add</button>
        </div>
      )}
      <div className="bg-white border rounded-2xl divide-y">
        {shown.map(h => (
          <div key={h.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
            <div><span className="font-medium text-slate-800">{h.name}</span>{h.optional && <span className="ml-2 text-[10px] font-bold text-amber-700 bg-amber-100 rounded px-1.5 py-0.5">OPTIONAL</span>}</div>
            <div className="flex items-center gap-3 text-slate-500"><span>{h.date} · {dayName(h.date)}</span>{canEdit && <button onClick={() => remove(h)} className="text-red-500 text-xs">Remove</button>}</div>
          </div>
        ))}
        {shown.length === 0 && <div className="px-4 py-6 text-center text-slate-400 text-sm">No holidays listed for {year}.</div>}
      </div>
    </div>
  )
}
