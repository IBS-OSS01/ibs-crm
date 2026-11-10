/**
 * Admin: session timeout and two-step sign-in. People employed by another organisation (contractors) are not part of HR compliance
 * and are never asked for a code. Setting the organisation is done on the user (Admin > Users) and on the employee record.
 */
import React, { useState, useEffect, useCallback } from 'react'
import { collection, getDocs, setDoc, doc } from '../../../lib/cachedFirestore'
import { callWorker } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'

const card = 'bg-white rounded-2xl border border-slate-200 p-4'
const inp = 'w-24 px-3 py-2 border border-slate-300 rounded-xl text-sm'
const fmt = d => { try { return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) } catch { return '—' } }
const HR_STAFF = ['admin', 'hr_manager', 'general_manager']

export default function SecuritySettings() {
  const [users, setUsers] = useState([])
  const [mfa, setMfa] = useState([])
  const [form, setForm] = useState({ mfaEnforce: false, idleMinutesHr: 30, idleMinutesOther: 120 })
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const [u, s, m] = await Promise.all([getDocs(collection(db, 'users')), getDocs(collection(db, 'company_settings')), callWorker('/v1/mfa/admin-list', {})])
      const ul = []; u.forEach(d => ul.push({ id: d.id, ...d.data() })); setUsers(ul)
      s.forEach(d => { if (d.id === 'security') setForm(f => ({ ...f, ...d.data() })) })
      setMfa(m.users || [])
    } catch (e) { setErr(e.message || 'Could not load') }
  }, [])
  useEffect(() => { load() }, [load])

  const save = async () => {
    setErr(''); setMsg('')
    const hr = Math.round(Number(form.idleMinutesHr)), ot = Math.round(Number(form.idleMinutesOther))
    if (!(hr >= 5 && hr <= 480) || !(ot >= 5 && ot <= 1440)) { setErr('Idle time must be 5 minutes or more (HR up to 8 hours, others up to 24 hours).'); return }
    try { await setDoc(doc(db, 'company_settings', 'security'), { mfaEnforce: !!form.mfaEnforce, idleMinutesHr: hr, idleMinutesOther: ot, updatedAt: new Date().toISOString() }); setMsg('Saved.') }
    catch (e) { setErr(e.message || 'Could not save') }
  }
  const reset = async (u) => {
    if (!window.confirm(`Reset two-step sign-in for ${u.name || u.email}? They will set it up again at their next sign-in.`)) return
    setErr(''); setMsg('')
    try { await callWorker('/v1/mfa/admin-reset', { uid: u.id }); setMsg('Reset.'); await load() } catch (e) { setErr(e.message || 'Could not reset') }
  }
  const enrolled = new Set(mfa.filter(m => m.enabled).map(m => m.uid))
  const staff = users.filter(u => HR_STAFF.includes(u.role) && (u.organisation || 'UIPL') === 'UIPL')

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-4">
      <h2 className="text-lg font-bold text-slate-800">🔐 Security (sign-in and timeout)</h2>
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {msg && <div className="p-3 rounded-xl bg-green-50 text-green-700 text-sm">{msg}</div>}
      <div className={card + ' space-y-3'}>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={!!form.mfaEnforce} onChange={e => setForm(f => ({ ...f, mfaEnforce: e.target.checked }))} />
          <span><b>Require two-step sign-in for HR staff</b> (admin, HR manager, general manager). When on, each of them must set up an authenticator app at their next sign-in. Turn it on after you have set up your own. People who set it up themselves are asked for a code even while this is off.</span></label>
        <div className="flex gap-4 flex-wrap text-sm">
          <label>Sign out HR staff after <input className={inp} type="number" min="5" max="480" value={form.idleMinutesHr} onChange={e => setForm(f => ({ ...f, idleMinutesHr: e.target.value }))} /> idle minutes</label>
          <label>Everyone else after <input className={inp} type="number" min="5" max="1440" value={form.idleMinutesOther} onChange={e => setForm(f => ({ ...f, idleMinutesOther: e.target.value }))} /> idle minutes</label>
        </div>
        <button onClick={save} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm">Save</button>
      </div>
      <div className={card}>
        <h3 className="font-semibold mb-2">HR staff and two-step sign-in</h3>
        <p className="text-xs text-slate-500 mb-2">Contractors from other organisations are not listed: they are outside HR compliance.</p>
        <div className="divide-y divide-slate-100">
          {staff.map(u => { const m = mfa.find(x => x.uid === u.id); return (
            <div key={u.id} className="py-2 flex items-center gap-3 text-sm flex-wrap">
              <span className="font-medium">{u.name || u.email}</span><span className="text-xs text-slate-400">{u.role}</span>
              {enrolled.has(u.id) ? <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">On{m?.enrolledAt ? ` since ${fmt(m.enrolledAt)}` : ''}{m?.locked ? ' · locked' : ''}</span> : <span className="px-2 py-0.5 rounded-full text-xs bg-amber-100 text-amber-700">Not set up</span>}
              {(enrolled.has(u.id) || m) && <button onClick={() => reset(u)} className="ml-auto text-xs text-red-600">Reset</button>}
            </div>) })}
          {!staff.length && <p className="text-sm text-slate-400">No HR staff.</p>}
        </div>
      </div>
    </div>
  )
}
