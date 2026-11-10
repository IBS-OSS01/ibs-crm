/**
 * HR staff: onboarding checklist and probation tracking. Auto-checks come from the employee record; document and process items are ticked
 * by HR and kept in hr_onboarding (one row per employee, never deleted). Confirming probation sets confirmationDate on the employee.
 */
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, setDoc, updateDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { isUipl } from '../utils/org.js'
import { progress, probation } from '../utils/onboarding.js'

const HR = ['admin', 'hr_manager', 'general_manager']
const PCLS = { confirmed: 'bg-green-100 text-green-700', overdue: 'bg-red-100 text-red-700', due: 'bg-amber-100 text-amber-700', running: 'bg-slate-100 text-slate-600', none: 'bg-slate-100 text-slate-400' }
const PLAB = { confirmed: 'Confirmed', overdue: 'Confirmation overdue', due: 'Confirmation due', running: 'On probation', none: 'No probation set' }

export default function Onboarding() {
  const { userProfile, user } = useAuth()
  const ok = HR.includes(userProfile?.role)
  const [emps, setEmps] = useState(null)
  const [rec, setRec] = useState({})
  const [open, setOpen] = useState(null)
  const [tab, setTab] = useState('check')
  const [err, setErr] = useState('')

  const load = async () => {
    try {
      const [e, o] = await Promise.all([getDocs(collection(db, 'hr_employees')), getDocs(collection(db, 'hr_onboarding'))])
      const l = []; e.forEach(d => l.push({ id: d.id, ...d.data() }))
      setEmps(l.filter(x => x.active !== false && isUipl(x)).sort((a, b) => String(b.joinDate || '').localeCompare(String(a.joinDate || ''))))
      const m = {}; o.forEach(d => { m[d.id] = d.data() }); setRec(m)
    } catch (x) { setErr(x.message || 'Could not load') }
  }
  useEffect(() => { if (ok) load() }, [ok])

  const rows = useMemo(() => (emps || []).map(e => ({ e, p: progress(e, rec[e.id]?.manual), pr: probation(e) })), [emps, rec])
  const tick = async (e, k, v) => {
    setErr('')
    const manual = { ...(rec[e.id]?.manual || {}), [k]: v }
    try {
      await setDoc(doc(db, 'hr_onboarding', e.id), { employeeId: e.id, manual, updatedBy: user?.uid || '', updatedAt: new Date().toISOString() })
      setRec(r => ({ ...r, [e.id]: { ...r[e.id], manual } }))
    } catch (x) { setErr(x.message || 'Could not save') }
  }
  const confirm = async (e) => {
    const on = window.prompt(`Confirm ${e.name} in service. Confirmation date (YYYY-MM-DD):`, new Date().toISOString().slice(0, 10))
    if (!on) return
    if (!/^\d{4}-\d{2}-\d{2}$/.test(on) || isNaN(new Date(on))) return setErr('Enter the date as YYYY-MM-DD.')
    try { await updateDoc(doc(db, 'hr_employees', e.id), { confirmationDate: on }); await load() } catch (x) { setErr(x.message || 'Could not confirm') }
  }
  if (!ok) return <div className="p-6 text-sm text-slate-600">Onboarding is managed by HR staff.</div>
  if (!emps) return <div className="p-6 text-sm text-slate-500">{err || 'Loading…'}</div>
  const probs = rows.filter(r => r.pr.state !== 'none').sort((a, b) => String(a.pr.end).localeCompare(String(b.pr.end)))
  const action = probs.filter(r => ['due', 'overdue'].includes(r.pr.state)).length
  return (
    <div className="p-4 max-w-5xl mx-auto space-y-3">
      <h2 className="text-lg font-bold text-slate-800">🧾 Onboarding and probation</h2>
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      <div className="flex gap-2">
        {[['check', 'Onboarding checklist'], ['prob', `Probation (${action} need action)`]].map(([k, l]) =>
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-1.5 rounded-full text-sm ${tab === k ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>)}
      </div>
      {tab === 'check' && rows.map(({ e, p }) => (
        <div key={e.id} className="bg-white rounded-2xl border border-slate-200 p-3">
          <button onClick={() => setOpen(open === e.id ? null : e.id)} className="w-full flex items-center gap-3 text-left text-sm">
            <b className="text-slate-800 flex-1">{e.name} <span className="font-normal text-xs text-slate-500">joined {e.joinDate || '—'}</span></b>
            <span className="w-28 h-2 rounded-full bg-slate-100 overflow-hidden"><span className="block h-full bg-blue-500" style={{ width: `${Math.round(p.done / p.total * 100)}%` }} /></span>
            <span className={`text-xs ${p.done === p.total ? 'text-green-600' : 'text-slate-500'}`}>{p.done}/{p.total}</span>
          </button>
          {open === e.id && (
            <div className="mt-2 grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
              {p.auto.map(a => <div key={a.k} className={a.done ? 'text-green-700' : 'text-red-600'}>{a.done ? '✓' : '✗'} {a.l}</div>)}
              {p.man.map(m => <label key={m.k} className="flex items-center gap-2 text-slate-700"><input type="checkbox" checked={m.done} onChange={ev => tick(e, m.k, ev.target.checked)} />{m.l}</label>)}
            </div>)}
        </div>))}
      {tab === 'prob' && (probs.length === 0
        ? <p className="text-sm text-slate-500 p-4">No probation periods are set. Set "Probation (months)" on an employee record.</p>
        : probs.map(({ e, pr }) => (
          <div key={e.id} className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center gap-3 flex-wrap text-sm">
            <b className="flex-1 text-slate-800">{e.name}</b>
            <span className="text-xs text-slate-500">{pr.state === 'confirmed' ? `confirmed ${pr.end}` : `ends ${pr.end}${pr.days != null ? ` (${pr.days < 0 ? `${-pr.days} days ago` : `in ${pr.days} days`})` : ''}`}</span>
            <span className={`px-2 py-0.5 rounded-full text-xs ${PCLS[pr.state]}`}>{PLAB[pr.state]}</span>
            {pr.state !== 'confirmed' && <button onClick={() => confirm(e)} className="text-xs text-blue-600">Confirm</button>}
          </div>)))}
    </div>
  )
}
