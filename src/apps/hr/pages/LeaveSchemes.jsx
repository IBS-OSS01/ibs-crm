/**
 * HR staff: leave schemes. Define yearly allocations per group (e.g. Probation, Senior, Contract) and assign each employee to one.
 * An employee with no scheme gets the default allocation. Saved in company_settings/leave_schemes; assignment is emp.leaveScheme.
 */
import React, { useState, useEffect } from 'react'
import { collection, getDocs, getDoc, setDoc, updateDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { LEAVE_TYPES, LEAVE_ALLOC } from '../utils/leavePolicy.js'

const HR = ['admin', 'hr_manager', 'general_manager']
const TYPES = LEAVE_TYPES.filter(t => t !== 'Unpaid Leave')
const inp = 'px-2 py-1.5 rounded-lg border border-slate-300 text-sm w-20'

export default function LeaveSchemes() {
  const { userProfile } = useAuth()
  const ok = HR.includes(userProfile?.role)
  const [schemes, setSchemes] = useState({})
  const [emps, setEmps] = useState([])
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')

  const load = async () => {
    try {
      const [s, e] = await Promise.all([getDoc(doc(db, 'company_settings', 'leave_schemes')), getDocs(collection(db, 'hr_employees'))])
      setSchemes(s.exists() ? s.data().schemes || {} : {})
      const l = []; e.forEach(d => l.push({ id: d.id, ...d.data() })); setEmps(l.filter(x => x.active !== false).sort((a, b) => (a.name || '').localeCompare(b.name || '')))
    } catch (x) { setErr(x.message || 'Could not load') }
  }
  useEffect(() => { if (ok) load() }, [ok])

  const persist = async (next) => {
    setErr(''); setMsg('')
    try { await setDoc(doc(db, 'company_settings', 'leave_schemes'), { schemes: next, updatedAt: new Date().toISOString() }); setSchemes(next); setMsg('Saved.') }
    catch (x) { setErr(x.message || 'Could not save') }
  }
  const add = () => {
    const n = name.trim()
    if (!n) return setErr('Give the scheme a name.')
    if (schemes[n]) return setErr('A scheme with that name exists.')
    persist({ ...schemes, [n]: Object.fromEntries(TYPES.map(t => [t, LEAVE_ALLOC[t]])) }); setName('')
  }
  const setVal = (n, t, v) => setSchemes(s => ({ ...s, [n]: { ...s[n], [t]: v } }))
  const saveScheme = (n) => {
    const bad = TYPES.some(t => !(Number(schemes[n][t]) >= 0 && Number(schemes[n][t]) <= 365))
    if (bad) return setErr('Days must be between 0 and 365.')
    persist({ ...schemes, [n]: Object.fromEntries(TYPES.map(t => [t, Number(schemes[n][t])])) })
  }
  const remove = (n) => {
    const users = emps.filter(e => e.leaveScheme === n).length
    if (users) return setErr(`${users} employee(s) are on "${n}". Move them to another scheme first.`)
    const { [n]: _gone, ...rest } = schemes
    persist(rest)
  }
  const assign = async (e, v) => {
    setErr(''); setMsg('')
    try { await updateDoc(doc(db, 'hr_employees', e.id), { leaveScheme: v }); setEmps(l => l.map(x => x.id === e.id ? { ...x, leaveScheme: v } : x)); setMsg(`${e.name}: ${v || 'default allocation'}.`) }
    catch (x) { setErr(x.message || 'Could not assign') }
  }

  if (!ok) return <div className="p-6 text-sm text-slate-600">Leave schemes are managed by HR staff.</div>
  return (
    <div className="p-4 max-w-4xl mx-auto space-y-4">
      <div><h2 className="text-lg font-bold text-slate-800">🗂️ Leave schemes</h2>
        <p className="text-xs text-slate-500">Yearly allocation per group. Default for everyone without a scheme: {TYPES.map(t => `${t.replace(' Leave', '')} ${LEAVE_ALLOC[t]}`).join(', ')}.</p></div>
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {msg && <div className="p-3 rounded-xl bg-green-50 text-green-700 text-sm">{msg}</div>}
      {Object.keys(schemes).map(n => (
        <div key={n} className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="flex items-center gap-3 flex-wrap"><b className="text-slate-800">{n}</b><span className="text-xs text-slate-500">{emps.filter(e => e.leaveScheme === n).length} employee(s)</span>
            <button onClick={() => remove(n)} className="ml-auto text-xs text-red-600">Remove</button></div>
          <div className="flex flex-wrap gap-3 mt-2 items-end">
            {TYPES.map(t => <label key={t} className="text-xs text-slate-600">{t}<br /><input type="number" min="0" max="365" className={inp} value={schemes[n][t] ?? ''} onChange={ev => setVal(n, t, ev.target.value)} /></label>)}
            <button onClick={() => saveScheme(n)} className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs">Save</button>
          </div>
        </div>))}
      <div className="flex gap-2"><input className="px-3 py-2 rounded-xl border border-slate-300 text-sm" placeholder="New scheme name (e.g. Probation)" value={name} onChange={e => setName(e.target.value)} />
        <button onClick={add} className="px-3 py-2 rounded-xl bg-blue-600 text-white text-sm">+ Add scheme</button></div>
      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        <div className="p-3 text-sm font-semibold text-slate-700">Assign employees</div>
        {emps.map(e => (
          <div key={e.id} className="p-2 px-3 flex items-center gap-3 text-sm"><span className="flex-1">{e.name} <span className="text-xs text-slate-400">{e.designation || ''}</span></span>
            <select value={e.leaveScheme || ''} onChange={ev => assign(e, ev.target.value)} className="px-2 py-1 border border-slate-300 rounded-lg text-sm">
              <option value="">Default</option>{Object.keys(schemes).map(n => <option key={n} value={n}>{n}</option>)}</select></div>))}
      </div>
    </div>
  )
}
