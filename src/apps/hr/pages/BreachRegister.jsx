/**
 * Personal-data breach / security-incident register (admin only).
 *   CERT-In Directions (28 Apr 2022): report cyber incidents to CERT-In within 6 hours of noticing them (incident@cert-in.org.in).
 *   DPDP Act 2023 s.8(6): on a personal-data breach, tell the Data Protection Board and each affected person (as the Rules prescribe).
 *   IT Act s.43A / SPDI Rules: keep records of reasonable security practices.
 * This page keeps the record and the clock; it does not send anything to the authorities by itself.
 * Incidents can be edited while open but are never deleted (the Worker also writes an audit-log row for every change).
 */
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, addDoc, updateDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'

const TYPES = ['Unauthorised access / data theft', 'Lost or stolen device', 'Phishing / credential compromise', 'Malware / ransomware', 'Data sent to wrong person', 'Misconfiguration / exposure', 'Insider misuse', 'Service provider incident', 'Other']
const DATA = ['PAN', 'Aadhaar', 'Bank account', 'Salary / pay', 'Date of birth', 'Address / phone', 'Family details', 'Health / insurance', 'Login credentials', 'Other']
const STATUS = { open: 'Open', contained: 'Contained', reported: 'Reported', closed: 'Closed' }
const STATUS_CLS = { open: 'bg-red-100 text-red-700', contained: 'bg-amber-100 text-amber-700', reported: 'bg-blue-100 text-blue-700', closed: 'bg-green-100 text-green-700' }
const SIX_H = 6 * 3600 * 1000
const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16) }
const fmt = (s) => { try { return new Date(s).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) } catch { return s || '' } }
const EMPTY = { title: '', type: TYPES[0], description: '', detectedAt: '', systems: '', dataTypes: [], peopleAffected: '', contained: false, rootCause: '', actions: '',
  certInReportedAt: '', certInRef: '', boardNotifiedAt: '', individualsNotifiedAt: '', status: 'open', closedAt: '', lessons: '' }

function clock(b, now) {
  if (b.certInReportedAt) {
    const late = new Date(b.certInReportedAt) - new Date(b.detectedAt) > SIX_H
    return { text: late ? 'Reported late' : 'Reported within 6 h', cls: late ? 'text-red-600' : 'text-green-600' }
  }
  if (b.status === 'closed') return { text: 'Not reported to CERT-In', cls: 'text-slate-500' }
  const left = new Date(b.detectedAt).getTime() + SIX_H - now
  if (left <= 0) return { text: `CERT-In 6 h deadline passed ${Math.floor(-left / 3600000)} h ${Math.floor((-left % 3600000) / 60000)} m ago`, cls: 'text-red-600 font-semibold' }
  return { text: `${Math.floor(left / 3600000)} h ${Math.floor((left % 3600000) / 60000)} m left to report to CERT-In`, cls: left < 3600000 ? 'text-red-600 font-semibold' : 'text-amber-600 font-semibold' }
}

export default function BreachRegister() {
  const { userProfile, user } = useAuth()
  const [rows, setRows] = useState(null)
  const [err, setErr] = useState('')
  const [form, setForm] = useState(null)       // null = list view
  const [editId, setEditId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [now, setNow] = useState(Date.now())
  const isAdmin = userProfile?.role === 'admin'

  const load = async () => {
    try {
      const s = await getDocs(collection(db, 'hr_breaches'))
      const l = []; s.forEach(d => l.push({ id: d.id, ...d.data() }))
      l.sort((a, b) => String(b.detectedAt).localeCompare(String(a.detectedAt)))
      setRows(l)
    } catch (e) { setErr(e.message || 'Could not load the register') }
  }
  useEffect(() => { if (isAdmin) load() }, [isAdmin])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])

  const openCount = useMemo(() => (rows || []).filter(r => r.status !== 'closed').length, [rows])
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const toggleData = (d) => set('dataTypes', form.dataTypes.includes(d) ? form.dataTypes.filter(x => x !== d) : [...form.dataTypes, d])

  const save = async () => {
    if (!form.title.trim() || !form.detectedAt || !form.description.trim()) { setErr('Title, what happened and when it was noticed are required.'); return }
    if (form.certInReportedAt && new Date(form.certInReportedAt) < new Date(form.detectedAt)) { setErr('CERT-In report time cannot be before the time the incident was noticed.'); return }
    if (form.status === 'closed' && (!form.closedAt || !form.rootCause.trim() || !form.actions.trim())) { setErr('To close an incident, fill in root cause, actions taken and the closing date.'); return }
    setSaving(true); setErr('')
    try {
      const data = { ...form, peopleAffected: form.peopleAffected === '' ? null : Number(form.peopleAffected), updatedAt: new Date().toISOString(), updatedBy: user?.uid || '' }
      if (editId) await updateDoc(doc(db, 'hr_breaches', editId), data)
      else await addDoc(collection(db, 'hr_breaches'), { ...data, createdAt: new Date().toISOString(), createdBy: user?.uid || '' })
      setForm(null); setEditId(null); await load()
    } catch (e) { setErr(e.message || 'Save failed') } finally { setSaving(false) }
  }

  if (!isAdmin) return <div className="p-6 text-sm text-slate-500">The breach register is visible to administrators only.</div>
  const inp = 'w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'
  const lbl = 'block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1'

  if (form) {
    const c = form.detectedAt ? clock(form, now) : null
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <h2 className="text-lg font-bold text-slate-800 mb-1">{editId ? 'Update incident' : '🚨 Log a new incident'}</h2>
        {c && <p className={`text-sm mb-3 ${c.cls}`}>{c.text}</p>}
        {err && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><label className={lbl}>Title *</label><input className={inp} value={form.title} onChange={e => set('title', e.target.value)} /></div>
          <div><label className={lbl}>Type</label><select className={inp} value={form.type} onChange={e => set('type', e.target.value)}>{TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
          <div><label className={lbl}>When it was noticed *</label><input type="datetime-local" className={inp} value={form.detectedAt} max={nowLocal()} onChange={e => set('detectedAt', e.target.value)} /></div>
          <div className="sm:col-span-2"><label className={lbl}>What happened *</label><textarea rows={3} className={inp} value={form.description} onChange={e => set('description', e.target.value)} /></div>
          <div><label className={lbl}>Systems / accounts affected</label><input className={inp} value={form.systems} onChange={e => set('systems', e.target.value)} /></div>
          <div><label className={lbl}>People affected (number)</label><input type="number" min="0" className={inp} value={form.peopleAffected ?? ''} onChange={e => set('peopleAffected', e.target.value)} /></div>
          <div className="sm:col-span-2"><label className={lbl}>Kinds of personal data involved</label>
            <div className="flex flex-wrap gap-2">{DATA.map(d => (
              <label key={d} className={`px-3 py-1 rounded-full border text-xs cursor-pointer ${form.dataTypes.includes(d) ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'}`}>
                <input type="checkbox" className="hidden" checked={form.dataTypes.includes(d)} onChange={() => toggleData(d)} />{d}</label>))}</div></div>
          <div className="sm:col-span-2 flex items-center gap-2"><input id="cont" type="checkbox" checked={!!form.contained} onChange={e => set('contained', e.target.checked)} /><label htmlFor="cont" className="text-sm text-slate-700">The leak has been stopped / access revoked</label></div>

          <div className="sm:col-span-2 mt-2 pt-3 border-t border-slate-200 text-xs font-semibold text-slate-500 uppercase">Reporting</div>
          <div><label className={lbl}>Reported to CERT-In at</label><input type="datetime-local" className={inp} value={form.certInReportedAt} onChange={e => set('certInReportedAt', e.target.value)} /></div>
          <div><label className={lbl}>CERT-In reference / acknowledgement</label><input className={inp} value={form.certInRef} onChange={e => set('certInRef', e.target.value)} /></div>
          <div><label className={lbl}>Data Protection Board notified at</label><input type="datetime-local" className={inp} value={form.boardNotifiedAt} onChange={e => set('boardNotifiedAt', e.target.value)} /></div>
          <div><label className={lbl}>Affected people informed at</label><input type="datetime-local" className={inp} value={form.individualsNotifiedAt} onChange={e => set('individualsNotifiedAt', e.target.value)} /></div>

          <div className="sm:col-span-2 mt-2 pt-3 border-t border-slate-200 text-xs font-semibold text-slate-500 uppercase">Investigation and closure</div>
          <div className="sm:col-span-2"><label className={lbl}>Root cause</label><textarea rows={2} className={inp} value={form.rootCause} onChange={e => set('rootCause', e.target.value)} /></div>
          <div className="sm:col-span-2"><label className={lbl}>Actions taken</label><textarea rows={2} className={inp} value={form.actions} onChange={e => set('actions', e.target.value)} /></div>
          <div className="sm:col-span-2"><label className={lbl}>Lessons / preventive steps</label><textarea rows={2} className={inp} value={form.lessons} onChange={e => set('lessons', e.target.value)} /></div>
          <div><label className={lbl}>Status</label><select className={inp} value={form.status} onChange={e => set('status', e.target.value)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className={lbl}>Closed on</label><input type="datetime-local" className={inp} value={form.closedAt} onChange={e => set('closedAt', e.target.value)} /></div>
        </div>
        <div className="flex gap-2 mt-4">
          <button onClick={save} disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
          <button onClick={() => { setForm(null); setEditId(null); setErr('') }} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 max-w-6xl mx-auto">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h2 className="text-lg font-bold text-slate-800">🚨 Breach &amp; incident register</h2>
          <p className="text-xs text-slate-500 max-w-2xl">Log any loss, leak or misuse of personal data the moment it is noticed. CERT-In expects a report within 6 hours (incident@cert-in.org.in); under the DPDP Act the Data Protection Board and the affected people must also be told. This page keeps the record and the clock, it does not send reports itself. Incidents are never deleted.</p>
        </div>
        <button onClick={() => { setForm({ ...EMPTY, detectedAt: nowLocal() }); setEditId(null); setErr('') }} className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-medium whitespace-nowrap">+ Log incident</button>
      </div>
      {err && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {!rows && !err && <div className="p-6 text-sm text-slate-500">Loading…</div>}
      {rows && (
        <>
          <div className="mb-3 text-sm text-slate-600">{rows.length} recorded, <b>{openCount}</b> not closed.</div>
          <div className="space-y-2">
            {rows.map(b => { const c = clock(b, now); return (
              <button key={b.id} onClick={() => { setForm({ ...EMPTY, ...b, dataTypes: b.dataTypes || [] }); setEditId(b.id); setErr('') }} className="w-full text-left bg-white rounded-2xl border border-slate-200 p-3 hover:border-blue-300">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-slate-800">{b.title}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CLS[b.status] || 'bg-slate-100'}`}>{STATUS[b.status] || b.status}</span>
                  <span className="text-xs text-slate-400">{b.type}</span>
                </div>
                <div className="text-xs text-slate-500 mt-1">Noticed {fmt(b.detectedAt)}{b.peopleAffected != null ? ` · ${b.peopleAffected} people` : ''}{(b.dataTypes || []).length ? ` · ${(b.dataTypes || []).join(', ')}` : ''}</div>
                <div className={`text-xs mt-1 ${c.cls}`}>{c.text}</div>
                <div className="text-xs text-slate-400 mt-0.5">Board: {b.boardNotifiedAt ? fmt(b.boardNotifiedAt) : 'not yet'} · Affected people: {b.individualsNotifiedAt ? fmt(b.individualsNotifiedAt) : 'not yet'}</div>
              </button>) })}
            {!rows.length && <div className="p-8 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">No incidents recorded. That is what you want to see.</div>}
          </div>
        </>
      )}
    </div>
  )
}
