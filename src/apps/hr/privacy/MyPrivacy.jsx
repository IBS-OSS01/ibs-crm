// Employee side of the DPDP workflow: accept the privacy notice (gate), see consent history, raise and track data-principal requests.
import React, { useState, useEffect, useCallback, useRef } from 'react'
import { collection, getDocs, setDoc, addDoc, doc, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { loadNotice, consentId, LOGIN_ACK_KEY } from './notice.js'

const card = 'bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 sm:p-5'
export const KINDS = { access: 'See my data', correction: 'Correct my data', erasure: 'Erase my data', nominate: 'Nominate someone to act for me', grievance: 'Grievance / complaint' }
export const ST = { open: ['Open', 'bg-amber-100 text-amber-700'], inprogress: ['In progress', 'bg-blue-100 text-blue-700'], closed: ['Done', 'bg-green-100 text-green-700'], rejected: ['Declined', 'bg-slate-100 text-slate-600'] }
const fmt = d => { try { return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) } catch { return '—' } }

export function NoticeBody({ notice }) {
  return (
    <div className="space-y-3 text-sm text-slate-700">
      {notice.sections.map(s => <div key={s.h}><p className="font-semibold text-slate-900">{s.h}</p><p>{s.p}</p></div>)}
      {(notice.grievance.name || notice.grievance.email) && (
        <p className="text-xs text-slate-500">Grievance officer: {notice.grievance.name} {notice.grievance.email && `· ${notice.grievance.email}`} {notice.grievance.phone && `· ${notice.grievance.phone}`}</p>)}
    </div>
  )
}

// { notice, hist, accepted: true | false | undefined (loading), accept(), busy, err }
export function useConsent(empId) {
  const [notice, setNotice] = useState(null)
  const [hist, setHist] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const [n, s] = await Promise.all([loadNotice(), getDocs(query(collection(db, 'hr_consents'), where('employeeId', '==', empId)))])
    const l = []; s.forEach(d => l.push({ id: d.id, ...d.data() })); l.sort((a, b) => String(b.acceptedAt).localeCompare(String(a.acceptedAt)))
    setNotice(n); setHist(l)
  }, [empId])
  useEffect(() => { load().catch(e => setErr(e.message)) }, [load])
  const accept = async () => {
    setBusy(true); setErr('')
    try { await setDoc(doc(db, 'hr_consents', consentId(empId, notice.version)), { employeeId: empId, noticeVersion: notice.version }); await load() }
    catch (e) { setErr(e.message || 'Could not save') } finally { setBusy(false) }
  }
  const accepted = notice && hist ? hist.some(h => h.noticeVersion === notice.version) : undefined
  // The employee ticked "I agree to the privacy notice" on the sign-in screen: record that as their acceptance once,
  // so My Space does not ask again. The flag is single-use; a new notice version still raises the gate.
  const auto = useRef(false)
  useEffect(() => {
    if (accepted !== false || auto.current) return
    let flagged = false
    try { flagged = !!localStorage.getItem(LOGIN_ACK_KEY) } catch { /* no storage: fall back to the gate */ }
    if (!flagged) return
    auto.current = true
    try { localStorage.removeItem(LOGIN_ACK_KEY) } catch { /* ignore */ }
    accept()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accepted])
  return { notice, hist, accepted, accept, busy, err }
}

export function ConsentGate({ c }) {
  return (
    <div className="p-4 sm:p-6 max-w-2xl mx-auto"><div className={card}>
      <h2 className="text-lg font-bold text-slate-900 mb-1">🔒 How we use your personal data</h2>
      <p className="text-xs text-slate-500 mb-3">Notice version {c.notice.version}. Please read it and confirm to continue.</p>
      <NoticeBody notice={c.notice} />
      {c.err && <p className="text-sm text-red-600 mt-3">{c.err}</p>}
      <button onClick={c.accept} disabled={c.busy} className="mt-4 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50">{c.busy ? 'Saving…' : 'I have read and understood this notice'}</button>
    </div></div>
  )
}

export default function MyPrivacy({ emp, c }) {
  const [reqs, setReqs] = useState([])
  const [kind, setKind] = useState('access')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const s = await getDocs(query(collection(db, 'hr_dsr'), where('employeeId', '==', emp.id)))
    const l = []; s.forEach(d => l.push({ id: d.id, ...d.data() })); l.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))); setReqs(l)
  }, [emp.id])
  useEffect(() => { load().catch(e => setErr(e.message)) }, [load])
  const send = async () => {
    if (!text.trim()) { setErr('Please describe your request.'); return }
    setBusy(true); setErr('')
    try { await addDoc(collection(db, 'hr_dsr'), { employeeId: emp.id, employeeName: emp.name || '', kind, details: text.trim() }); setText(''); await load() }
    catch (e) { setErr(e.message || 'Could not send') } finally { setBusy(false) }
  }
  return (
    <div className="space-y-4">
      <div className={card}>
        <h3 className="font-semibold text-slate-900 mb-2">🔒 Privacy notice</h3>
        <NoticeBody notice={c.notice} />
        <p className="text-xs text-slate-500 mt-3">{(c.hist || []).map(h => `Accepted version ${h.noticeVersion} on ${fmt(h.acceptedAt)}`).join(' · ') || 'Not accepted yet'}</p>
      </div>
      <div className={card}>
        <h3 className="font-semibold text-slate-900 mb-2">Your data rights</h3>
        <div className="grid sm:grid-cols-3 gap-2">
          <select value={kind} onChange={e => setKind(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input value={text} onChange={e => setText(e.target.value)} placeholder="Tell us what you need" className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-sm" />
        </div>
        {err && <p className="text-sm text-red-600 mt-2">{err}</p>}
        <button onClick={send} disabled={busy} className="mt-3 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm disabled:opacity-50">{busy ? 'Sending…' : 'Send request'}</button>
        <div className="mt-4 space-y-2">
          {reqs.map(r => { const [lab, cls] = ST[r.status] || ST.open; return (
            <div key={r.id} className="border border-slate-200 rounded-xl p-3 text-sm">
              <div className="flex items-center gap-2"><span className="font-medium">{KINDS[r.kind] || r.kind}</span><span className={`px-2 py-0.5 rounded-full text-xs ${cls}`}>{lab}</span><span className="text-xs text-slate-400">{fmt(r.createdAt)}</span></div>
              <p className="text-slate-600">{r.details}</p>
              {r.response && <p className="mt-1 text-slate-800"><b>Reply:</b> {r.response}</p>}
            </div>) })}
          {!reqs.length && <p className="text-sm text-slate-400">No requests yet.</p>}
        </div>
      </div>
    </div>
  )
}
