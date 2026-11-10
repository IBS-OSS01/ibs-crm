/**
 * HR side of the DPDP workflow (HR staff): answer data-principal requests, see who has accepted the current privacy notice,
 * and (admin only) edit the notice. Saving a changed notice raises its version, so everyone is asked to accept again.
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { collection, getDocs, setDoc, updateDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { loadNotice, DEFAULT_NOTICE } from '../privacy/notice.js'
import { KINDS, ST } from '../privacy/MyPrivacy.jsx'

const card = 'bg-white rounded-2xl border border-slate-200 p-4'
const inp = 'w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'
const DAY = 86400000
const fmt = d => { try { return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) } catch { return '—' } }

export default function PrivacyAdmin() {
  const { userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'
  const [reqs, setReqs] = useState(null)
  const [emps, setEmps] = useState([])
  const [cons, setCons] = useState([])
  const [notice, setNotice] = useState(null)
  const [draft, setDraft] = useState(null)
  const [reply, setReply] = useState({})
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const [n, r, e, c] = await Promise.all([loadNotice(), getDocs(collection(db, 'hr_dsr')), getDocs(collection(db, 'hr_employees')), getDocs(collection(db, 'hr_consents'))])
      const rl = []; r.forEach(d => rl.push({ id: d.id, ...d.data() })); rl.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      const el = []; e.forEach(d => el.push({ id: d.id, ...d.data() }))
      const cl = []; c.forEach(d => cl.push({ id: d.id, ...d.data() }))
      setNotice(n); setReqs(rl); setEmps(el); setCons(cl)
    } catch (ex) { setErr(ex.message || 'Could not load') }
  }, [])
  useEffect(() => { load() }, [load])

  const active = useMemo(() => emps.filter(e => (e.organisation || 'UIPL') === 'UIPL' && !['exited', 'inactive', 'terminated', 'resigned'].includes(String(e.status || '').toLowerCase())), [emps])
  const accepted = useMemo(() => new Set(cons.filter(c => c.noticeVersion === notice?.version).map(c => c.employeeId)), [cons, notice])
  const pending = active.filter(e => !accepted.has(e.id))
  const openReqs = (reqs || []).filter(r => r.status === 'open' || r.status === 'inprogress')

  const setStatus = async (r, status) => {
    setErr('')
    try { await updateDoc(doc(db, 'hr_dsr', r.id), { status, response: reply[r.id] ?? r.response ?? '', respondedAt: new Date().toISOString(), ...(status === 'closed' || status === 'rejected' ? { closedAt: new Date().toISOString() } : {}) }); await load() }
    catch (ex) { setErr(ex.message || 'Could not update') }
  }
  const saveNotice = async () => {
    setErr(''); setMsg('')
    const sections = draft.sections.filter(s => s.h.trim() && s.p.trim())
    if (!sections.length) { setErr('The notice needs at least one section.'); return }
    try {
      await setDoc(doc(db, 'company_settings', 'privacy_notice'), { ...draft, sections, version: (notice.version || 1) + 1, updatedAt: new Date().toISOString() })
      setDraft(null); setMsg('Saved. Everyone will be asked to accept the new version.'); await load()
    } catch (ex) { setErr(ex.message || 'Could not save') }
  }

  if (!reqs && !err) return <div className="p-6 text-sm text-slate-500">Loading…</div>
  return (
    <div className="p-4 max-w-5xl mx-auto space-y-4">
      <h2 className="text-lg font-bold text-slate-800">🔒 Privacy (DPDP Act)</h2>
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {msg && <div className="p-3 rounded-xl bg-green-50 text-green-700 text-sm">{msg}</div>}

      <div className="grid sm:grid-cols-3 gap-3">
        <div className={card}><p className="text-xs text-slate-400">Notice version</p><p className="text-2xl font-bold">{notice?.version}</p></div>
        <div className={card}><p className="text-xs text-slate-400">Accepted</p><p className="text-2xl font-bold">{active.length - pending.length} <span className="text-sm text-slate-400">of {active.length}</span></p></div>
        <div className={card}><p className="text-xs text-slate-400">Open requests</p><p className="text-2xl font-bold">{openReqs.length}</p></div>
      </div>

      <div className={card}>
        <h3 className="font-semibold mb-2">Data-principal requests</h3>
        <p className="text-xs text-slate-500 mb-2">Reply target is 30 days from the date raised. Erasure requests must be checked against legal retention (payroll, PF, ESI and tax records) before you agree.</p>
        <div className="space-y-2">
          {(reqs || []).map(r => {
            const [lab, cls] = ST[r.status] || ST.open
            const due = new Date(r.createdAt).getTime() + 30 * DAY
            const over = (r.status === 'open' || r.status === 'inprogress') && Date.now() > due
            return (
              <div key={r.id} className="border border-slate-200 rounded-xl p-3 text-sm">
                <div className="flex items-center gap-2 flex-wrap"><b>{r.employeeName || r.employeeId}</b><span>{KINDS[r.kind] || r.kind}</span><span className={`px-2 py-0.5 rounded-full text-xs ${cls}`}>{lab}</span>
                  <span className="text-xs text-slate-400">raised {fmt(r.createdAt)}, due {fmt(due)}</span>{over && <span className="text-xs text-red-600 font-semibold">overdue</span>}</div>
                <p className="text-slate-600 mt-1">{r.details}</p>
                {(r.status === 'open' || r.status === 'inprogress') ? (
                  <div className="mt-2 space-y-2">
                    <textarea rows={2} className={inp} placeholder="Reply to the employee" value={reply[r.id] ?? r.response ?? ''} onChange={e => setReply(x => ({ ...x, [r.id]: e.target.value }))} />
                    <div className="flex gap-2">
                      {r.status === 'open' && <button onClick={() => setStatus(r, 'inprogress')} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs">Mark in progress</button>}
                      <button onClick={() => (reply[r.id] ?? r.response ?? '').trim() ? setStatus(r, 'closed') : setErr('Write a reply before closing.')} className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-xs">Close with reply</button>
                      <button onClick={() => (reply[r.id] ?? r.response ?? '').trim() ? setStatus(r, 'rejected') : setErr('Give the reason in the reply.')} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs">Decline with reason</button>
                    </div>
                  </div>
                ) : r.response && <p className="mt-1 text-slate-800"><b>Reply:</b> {r.response}</p>}
              </div>)
          })}
          {!reqs?.length && <p className="text-sm text-slate-400">No requests.</p>}
        </div>
      </div>

      <div className={card}>
        <h3 className="font-semibold mb-2">Not yet accepted version {notice?.version} ({pending.length})</h3>
        <p className="text-sm text-slate-600">{pending.map(e => e.name || e.id).join(', ') || 'Everyone has accepted.'}</p>
        <p className="text-xs text-slate-400 mt-2">People are asked when they next open My Space. Employees without a linked login cannot accept until HR links them.</p>
      </div>

      {isAdmin && (
        <div className={card}>
          <div className="flex items-center justify-between mb-2"><h3 className="font-semibold">Privacy notice text</h3>
            {!draft && <button onClick={() => setDraft(JSON.parse(JSON.stringify(notice)))} className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs">Edit notice</button>}</div>
          {!draft && <p className="text-xs text-slate-500">{notice?.updatedAt ? `Last edited ${fmt(notice.updatedAt)}.` : 'Still the built-in template: have your lawyer review it, then edit and save.'}</p>}
          {draft && (
            <div className="space-y-3">
              <div className="grid sm:grid-cols-3 gap-2">
                {['name', 'email', 'phone'].map(k => <div key={k}><label className="block text-xs text-slate-500 mb-1">Grievance officer {k}</label>
                  <input className={inp} value={draft.grievance[k] || ''} onChange={e => setDraft(d => ({ ...d, grievance: { ...d.grievance, [k]: e.target.value } }))} /></div>)}
              </div>
              {draft.sections.map((s, i) => (
                <div key={i} className="border border-slate-200 rounded-xl p-2 space-y-1">
                  <input className={inp} value={s.h} onChange={e => setDraft(d => ({ ...d, sections: d.sections.map((x, j) => j === i ? { ...x, h: e.target.value } : x) }))} />
                  <textarea rows={3} className={inp} value={s.p} onChange={e => setDraft(d => ({ ...d, sections: d.sections.map((x, j) => j === i ? { ...x, p: e.target.value } : x) }))} />
                  <button onClick={() => setDraft(d => ({ ...d, sections: d.sections.filter((_, j) => j !== i) }))} className="text-xs text-red-600">Remove section</button>
                </div>))}
              <button onClick={() => setDraft(d => ({ ...d, sections: [...d.sections, { h: '', p: '' }] }))} className="text-xs text-blue-600">+ Add section</button>
              <div className="flex gap-2">
                <button onClick={saveNotice} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm">Save as version {(notice.version || 1) + 1}</button>
                <button onClick={() => setDraft(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
                <button onClick={() => setDraft(d => ({ ...DEFAULT_NOTICE, grievance: d.grievance }))} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Reset to template</button>
              </div>
            </div>)}
        </div>)}
    </div>
  )
}
