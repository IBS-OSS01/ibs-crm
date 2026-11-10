/**
 * POSH Act 2013 (sexual harassment of women at the workplace) compliance.
 *   Committee   : Internal Committee roster with the composition test of section 4 (applies once an organisation has 10+ employees).
 *   Complaints  : confidential register, ADMIN ONLY. Section 16 forbids publishing the identity of the people involved, so names are
 *                 not shown anywhere else and every view is audit-logged by the Worker.
 *   Awareness   : training / orientation sessions held (the Act expects regular awareness programmes).
 *   Annual report: the counts the IC must give each year (section 21) and the employer must put in the annual report (section 22).
 * Time limits: complaint within 3 months of the incident (extendable by 3 months); inquiry done in 90 days; IC report in 10 days
 * after that; employer acts within 60 days of the report. This page keeps the record and the clock; it does not decide a case.
 */
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { addDays, daysBetween } from '../utils/maternity.js'

const HR = ['admin', 'hr_manager', 'general_manager']
const ROLES = { presiding: 'Presiding Officer', member: 'Member (employee)', external: 'External member (NGO / law)' }
const STAGES = { received: 'Received', conciliation: 'Conciliation', inquiry: 'Inquiry', report: 'Report given', action: 'Action taken', closed: 'Closed' }
const inp = 'w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'
const lbl = 'block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1'
const today = () => new Date().toISOString().slice(0, 10)

export function checkCommittee(members, today0 = today()) {
  const active = members.filter(m => !m.termEnd || m.termEnd >= today0)
  const pres = active.filter(m => m.role === 'presiding'), ext = active.filter(m => m.role === 'external'), emp = active.filter(m => m.role === 'member')
  const women = active.filter(m => m.gender === 'Female').length
  const out = []
  out.push({ ok: pres.length === 1 && pres[0].gender === 'Female', text: 'One Presiding Officer, a woman employed at a senior level' })
  out.push({ ok: emp.length >= 2, text: 'At least two employee members, committed to the cause of women or with social-work / legal experience' })
  out.push({ ok: ext.length >= 1, text: 'One external member from an NGO or person familiar with sexual-harassment issues' })
  out.push({ ok: active.length > 0 && women * 2 >= active.length, text: 'At least half of the members are women' })
  return { out, pass: out.every(o => o.ok), count: active.length }
}

export function complaintClock(c, t = today()) {
  if (c.stage === 'closed') return null
  const steps = []
  if (c.incidentDate && c.receivedOn) {
    const gap = daysBetween(c.incidentDate, c.receivedOn)
    if (gap > 90) steps.push({ text: `Received ${gap} days after the incident (limit 3 months, extendable by 3 with reasons)`, bad: gap > 180 })
  }
  if (c.inquiryStart && !c.reportDate) { const d = addDays(c.inquiryStart, 90); const l = daysBetween(t, d); steps.push({ text: l >= 0 ? `Inquiry must finish by ${d} (${l} days left)` : `Inquiry overdue by ${-l} days (due ${d})`, bad: l < 0 }) }
  if (c.reportDate && !c.actionDate) { const d = addDays(c.reportDate, 60); const l = daysBetween(t, d); steps.push({ text: l >= 0 ? `Employer to act on the report by ${d} (${l} days left)` : `Action overdue by ${-l} days (due ${d})`, bad: l < 0 }) }
  if (!c.inquiryStart && c.receivedOn) { const l = daysBetween(c.receivedOn, t); if (l > 7) steps.push({ text: `Inquiry not started ${l} days after receipt (copy to the respondent within 7 days)`, bad: l > 14 }) }
  return steps
}

const EMPTY_M = { name: '', role: 'member', gender: 'Female', appointedOn: today(), termEnd: addDays(today(), 365 * 3), contact: '' }
const EMPTY_C = { complainant: '', respondent: '', receivedOn: today(), incidentDate: '', description: '', stage: 'received', conciliationRequested: false, inquiryStart: '', reportDate: '', findings: '', actionDate: '', actionTaken: '', notes: '' }
const EMPTY_E = { date: today(), topic: '', conductedBy: '', attendees: '' }

export default function Posh() {
  const { userProfile, user } = useAuth()
  const role = userProfile?.role
  const isAdmin = role === 'admin'
  const [tab, setTab] = useState('committee')
  const [members, setMembers] = useState(null)
  const [complaints, setComplaints] = useState(null)
  const [events, setEvents] = useState(null)
  const [err, setErr] = useState('')
  const [form, setForm] = useState(null)          // { kind, id, data }
  const [saving, setSaving] = useState(false)

  const read = async (col, setter, sort) => {
    try { const s = await getDocs(collection(db, col)); const l = []; s.forEach(d => l.push({ id: d.id, ...d.data() })); l.sort(sort); setter(l) } catch (e) { setErr(e.message || 'Could not load') ; setter([]) }
  }
  const loadAll = () => {
    read('hr_posh_ic', setMembers, (a, b) => String(a.role).localeCompare(String(b.role)))
    read('hr_posh_events', setEvents, (a, b) => String(b.date).localeCompare(String(a.date)))
    if (isAdmin) read('hr_posh_complaints', setComplaints, (a, b) => String(b.receivedOn).localeCompare(String(a.receivedOn)))
  }
  useEffect(() => { if (HR.includes(role)) loadAll() }, [role])

  const check = useMemo(() => checkCommittee(members || []), [members])
  const year = new Date().getFullYear()
  const report = useMemo(() => {
    const inYear = (d) => d && String(d).startsWith(String(year))
    const cs = (complaints || [])
    return {
      received: cs.filter(c => inYear(c.receivedOn)).length,
      disposed: cs.filter(c => c.stage === 'closed' && (inYear(c.actionDate) || inYear(c.reportDate) || inYear(c.receivedOn))).length,
      pending90: cs.filter(c => c.stage !== 'closed' && c.inquiryStart && daysBetween(c.inquiryStart, today()) > 90).length,
      sessions: (events || []).filter(e => inYear(e.date)).length,
    }
  }, [complaints, events, year])

  const save = async () => {
    const { kind, id, data } = form
    const col = kind === 'member' ? 'hr_posh_ic' : kind === 'complaint' ? 'hr_posh_complaints' : 'hr_posh_events'
    if (kind === 'member' && !data.name.trim()) { setErr('Name is required.'); return }
    if (kind === 'complaint' && (!data.receivedOn || !data.description.trim())) { setErr('Date received and a summary are required.'); return }
    if (kind === 'event' && !data.topic.trim()) { setErr('Topic is required.'); return }
    setSaving(true); setErr('')
    try {
      const body = { ...data, updatedAt: new Date().toISOString(), updatedBy: user?.uid || '' }
      if (kind === 'event') body.attendees = data.attendees === '' ? null : Number(data.attendees)
      if (id) await updateDoc(doc(db, col, id), body); else await addDoc(collection(db, col), { ...body, createdAt: new Date().toISOString(), createdBy: user?.uid || '' })
      setForm(null); loadAll()
    } catch (e) { setErr(e.message || 'Save failed') } finally { setSaving(false) }
  }
  const remove = async (col, id) => { if (!window.confirm('Remove this entry?')) return; try { await deleteDoc(doc(db, col, id)); loadAll() } catch (e) { setErr(e.message || 'Could not remove') } }

  if (!HR.includes(role)) return <div className="p-6 text-sm text-slate-500">POSH compliance is visible to HR only.</div>
  const set = (k, v) => setForm(f => ({ ...f, data: { ...f.data, [k]: v } }))
  const tabBtn = (k, t) => <button key={k} onClick={() => { setTab(k); setForm(null); setErr('') }} className={`px-4 py-2 text-sm rounded-xl border ${tab === k ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'}`}>{t}</button>

  const renderForm = () => {
    const { kind, id, data } = form
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-4 mb-4">
        <h3 className="font-bold text-slate-800 mb-3">{id ? 'Update' : 'Add'} {kind === 'member' ? 'committee member' : kind === 'complaint' ? 'complaint' : 'awareness session'}</h3>
        <div className="grid sm:grid-cols-2 gap-3">
          {kind === 'member' && <>
            <div><label className={lbl}>Name *</label><input className={inp} value={data.name} onChange={e => set('name', e.target.value)} /></div>
            <div><label className={lbl}>Role</label><select className={inp} value={data.role} onChange={e => set('role', e.target.value)}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div><label className={lbl}>Gender</label><select className={inp} value={data.gender} onChange={e => set('gender', e.target.value)}><option>Female</option><option>Male</option><option>Other</option></select></div>
            <div><label className={lbl}>Contact (shown to staff)</label><input className={inp} value={data.contact} onChange={e => set('contact', e.target.value)} placeholder="email or phone" /></div>
            <div><label className={lbl}>Appointed on</label><input type="date" className={inp} value={data.appointedOn} onChange={e => { set('appointedOn', e.target.value); if (e.target.value) set('termEnd', addDays(e.target.value, 365 * 3)) }} /></div>
            <div><label className={lbl}>Term ends (max 3 years)</label><input type="date" className={inp} value={data.termEnd} max={data.appointedOn ? addDays(data.appointedOn, 365 * 3 + 1) : undefined} onChange={e => set('termEnd', e.target.value)} /></div>
          </>}
          {kind === 'complaint' && <>
            <div><label className={lbl}>Complainant (kept confidential)</label><input className={inp} value={data.complainant} onChange={e => set('complainant', e.target.value)} /></div>
            <div><label className={lbl}>Respondent</label><input className={inp} value={data.respondent} onChange={e => set('respondent', e.target.value)} /></div>
            <div><label className={lbl}>Date of last incident</label><input type="date" className={inp} value={data.incidentDate} onChange={e => set('incidentDate', e.target.value)} /></div>
            <div><label className={lbl}>Complaint received on *</label><input type="date" className={inp} value={data.receivedOn} max={today()} onChange={e => set('receivedOn', e.target.value)} /></div>
            <div className="sm:col-span-2"><label className={lbl}>Summary * (do not paste names of witnesses here)</label><textarea rows={3} className={inp} value={data.description} onChange={e => set('description', e.target.value)} /></div>
            <div><label className={lbl}>Stage</label><select className={inp} value={data.stage} onChange={e => set('stage', e.target.value)}>{Object.entries(STAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            <div className="flex items-center gap-2 pt-5"><input id="conc" type="checkbox" checked={!!data.conciliationRequested} onChange={e => set('conciliationRequested', e.target.checked)} /><label htmlFor="conc" className="text-sm text-slate-700">Complainant asked for conciliation (no monetary settlement)</label></div>
            <div><label className={lbl}>Inquiry started on</label><input type="date" className={inp} value={data.inquiryStart} onChange={e => set('inquiryStart', e.target.value)} /></div>
            <div><label className={lbl}>IC report given on</label><input type="date" className={inp} value={data.reportDate} onChange={e => set('reportDate', e.target.value)} /></div>
            <div className="sm:col-span-2"><label className={lbl}>Findings / recommendation</label><textarea rows={2} className={inp} value={data.findings} onChange={e => set('findings', e.target.value)} /></div>
            <div><label className={lbl}>Employer action taken on</label><input type="date" className={inp} value={data.actionDate} onChange={e => set('actionDate', e.target.value)} /></div>
            <div><label className={lbl}>Action taken</label><input className={inp} value={data.actionTaken} onChange={e => set('actionTaken', e.target.value)} placeholder="e.g. warning, suspension, termination, none" /></div>
          </>}
          {kind === 'event' && <>
            <div><label className={lbl}>Date</label><input type="date" className={inp} value={data.date} onChange={e => set('date', e.target.value)} /></div>
            <div><label className={lbl}>Topic *</label><input className={inp} value={data.topic} onChange={e => set('topic', e.target.value)} placeholder="POSH orientation for all staff" /></div>
            <div><label className={lbl}>Conducted by</label><input className={inp} value={data.conductedBy} onChange={e => set('conductedBy', e.target.value)} /></div>
            <div><label className={lbl}>Attendees</label><input type="number" min="0" className={inp} value={data.attendees ?? ''} onChange={e => set('attendees', e.target.value)} /></div>
          </>}
        </div>
        <div className="flex gap-2 mt-4">
          <button onClick={save} disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
          <button onClick={() => { setForm(null); setErr('') }} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
        </div>
      </div>)
  }

  return (
    <div className="p-4 max-w-5xl mx-auto">
      <h2 className="text-lg font-bold text-slate-800">🛡️ POSH (sexual harassment) compliance</h2>
      <p className="text-xs text-slate-500 max-w-3xl mb-3">Prevention of Sexual Harassment Act 2013: every workplace with 10 or more employees needs an Internal Committee. Keep it constituted, hold awareness sessions, handle complaints inside the time limits, and report the yearly counts.</p>
      <div className="flex flex-wrap gap-2 mb-4">{tabBtn('committee', 'Committee')}{isAdmin && tabBtn('complaints', 'Complaints')}{tabBtn('events', 'Awareness')}{tabBtn('report', 'Annual report')}</div>
      {err && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {form && renderForm()}

      {tab === 'committee' && members && (
        <div>
          <div className={`p-3 mb-3 rounded-xl text-sm ${check.pass ? 'bg-green-50 text-green-800' : 'bg-amber-50 text-amber-800'}`}>
            <div className="font-semibold mb-1">{check.pass ? 'Committee meets the composition rules' : 'Committee does not yet meet the composition rules'}</div>
            {check.out.map((o, i) => <div key={i}>{o.ok ? '✔' : '✖'} {o.text}</div>)}
          </div>
          <div className="flex justify-between items-center mb-2"><span className="text-sm text-slate-600">{members.length} member(s) on record</span><button onClick={() => setForm({ kind: 'member', data: { ...EMPTY_M } })} className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-sm">+ Add member</button></div>
          <div className="space-y-2">{members.map(m => { const expired = m.termEnd && m.termEnd < today(); return (
            <div key={m.id} className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center justify-between gap-2">
              <div><div className="font-semibold text-slate-800">{m.name} <span className="text-xs font-normal text-slate-500">{ROLES[m.role]} · {m.gender}</span></div>
                <div className={`text-xs ${expired ? 'text-red-600' : 'text-slate-500'}`}>{m.appointedOn} to {m.termEnd}{expired ? ' (term over, reconstitute)' : ''}{m.contact ? ` · ${m.contact}` : ''}</div></div>
              <div className="space-x-3 text-xs"><button className="text-blue-600" onClick={() => setForm({ kind: 'member', id: m.id, data: { ...EMPTY_M, ...m } })}>Edit</button><button className="text-red-600" onClick={() => remove('hr_posh_ic', m.id)}>Remove</button></div>
            </div>) })}
            {!members.length && <div className="p-6 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">No Internal Committee recorded.</div>}</div>
        </div>)}

      {tab === 'complaints' && isAdmin && complaints && (
        <div>
          <div className="flex justify-between items-center mb-2"><span className="text-sm text-slate-600">{complaints.length} complaint(s), <b>{complaints.filter(c => c.stage !== 'closed').length}</b> open. Visible to administrators only; never deleted.</span><button onClick={() => setForm({ kind: 'complaint', data: { ...EMPTY_C } })} className="px-3 py-1.5 rounded-xl bg-red-600 text-white text-sm">+ Log complaint</button></div>
          <div className="space-y-2">{complaints.map(c => { const steps = complaintClock(c) || []; return (
            <button key={c.id} onClick={() => setForm({ kind: 'complaint', id: c.id, data: { ...EMPTY_C, ...c } })} className="w-full text-left bg-white rounded-2xl border border-slate-200 p-3 hover:border-blue-300">
              <div className="font-semibold text-slate-800">Received {c.receivedOn} <span className="ml-2 px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-700">{STAGES[c.stage]}</span></div>
              <div className="text-xs text-slate-500 mt-0.5 truncate">{c.description}</div>
              {steps.map((s, i) => <div key={i} className={`text-xs mt-0.5 ${s.bad ? 'text-red-600 font-semibold' : 'text-amber-600'}`}>{s.text}</div>)}
            </button>) })}
            {!complaints.length && <div className="p-6 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">No complaints recorded.</div>}</div>
        </div>)}

      {tab === 'events' && events && (
        <div>
          <div className="flex justify-between items-center mb-2"><span className="text-sm text-slate-600">{events.length} session(s) recorded</span><button onClick={() => setForm({ kind: 'event', data: { ...EMPTY_E } })} className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-sm">+ Add session</button></div>
          <div className="space-y-2">{events.map(e => (
            <div key={e.id} className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center justify-between gap-2">
              <div><div className="font-semibold text-slate-800">{e.topic}</div><div className="text-xs text-slate-500">{e.date}{e.conductedBy ? ` · ${e.conductedBy}` : ''}{e.attendees != null ? ` · ${e.attendees} attended` : ''}</div></div>
              <div className="space-x-3 text-xs"><button className="text-blue-600" onClick={() => setForm({ kind: 'event', id: e.id, data: { ...EMPTY_E, ...e } })}>Edit</button><button className="text-red-600" onClick={() => remove('hr_posh_events', e.id)}>Remove</button></div>
            </div>))}
            {!events.length && <div className="p-6 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">No sessions recorded. Hold at least one awareness session a year.</div>}</div>
        </div>)}

      {tab === 'report' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <h3 className="font-bold text-slate-800 mb-2">Annual report {year}</h3>
          {isAdmin ? (
            <ul className="text-sm text-slate-700 space-y-1">
              <li>Complaints received: <b>{report.received}</b></li>
              <li>Complaints disposed of: <b>{report.disposed}</b></li>
              <li>Cases pending more than 90 days: <b>{report.pending90}</b></li>
              <li>Awareness sessions held: <b>{report.sessions}</b></li>
            </ul>) : <ul className="text-sm text-slate-700"><li>Awareness sessions held: <b>{report.sessions}</b></li><li className="text-slate-400 mt-1">Complaint counts are shown to administrators only.</li></ul>}
          <p className="text-xs text-slate-500 mt-3">The Internal Committee gives these counts to the employer and the District Officer every year (section 21). The employer must also state them in the annual report (section 22). Print or copy them; this page does not file anything.</p>
        </div>)}
    </div>
  )
}
