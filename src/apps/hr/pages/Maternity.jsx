/**
 * Maternity & related leave cases (Maternity Benefit Act 1961, as amended 2017). HR staff only; cases are never deleted
 * (the Worker also writes an audit-log row for every read and change).
 * Entitlement: 26 weeks for the first two children (at most 8 before the expected delivery), 12 weeks from the third child
 * (6 before), adoption / commissioning 12 weeks, miscarriage or MTP 6 weeks, tubectomy 2 weeks, illness 4 weeks.
 * Eligible after 80 days worked in the 12 months before the expected delivery. Employees covered by ESIC claim the cash benefit
 * from ESIC instead of the employer. This page is a record and checklist, it does not touch the leave balance.
 */
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, addDoc, updateDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { MAT_TYPES, entitlement, estimateBenefit, daysBetween, addDays, eligible80 } from '../utils/maternity.js'

const STATUS = { planned: 'Planned', on_leave: 'On leave', returned: 'Returned', closed: 'Closed' }
const STATUS_CLS = { planned: 'bg-slate-100 text-slate-700', on_leave: 'bg-amber-100 text-amber-700', returned: 'bg-green-100 text-green-700', closed: 'bg-blue-100 text-blue-700' }
const EMPTY = { employeeId: '', type: 'maternity', children: 0, expectedDate: '', startDate: '', endDate: '', actualDeliveryDate: '', daysWorked: '', medicalBonusPaid: false, creche: '', status: 'planned', notes: '' }
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')
const HR = ['admin', 'hr_manager', 'general_manager']

export default function Maternity() {
  const { userProfile, user } = useAuth()
  const [rows, setRows] = useState(null)
  const [emps, setEmps] = useState([])
  const [form, setForm] = useState(null)
  const [editId, setEditId] = useState(null)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)
  const ok = HR.includes(userProfile?.role)

  const load = async () => {
    try {
      const [m, e] = await Promise.all([getDocs(collection(db, 'hr_maternity')), getDocs(collection(db, 'hr_employees'))])
      const l = []; m.forEach(d => l.push({ id: d.id, ...d.data() }))
      l.sort((a, b) => String(b.startDate || b.expectedDate).localeCompare(String(a.startDate || a.expectedDate)))
      setRows(l)
      const el = []; e.forEach(d => el.push({ id: d.id, ...d.data() }))
      setEmps(el.filter(x => x.active !== false).sort((a, b) => (a.name || '').localeCompare(b.name || '')))
    } catch (x) { setErr(x.message || 'Could not load') }
  }
  useEffect(() => { if (ok) load() }, [ok])

  const empOf = (id) => emps.find(e => e.id === id)
  const set = (k, v) => setForm(f => {
    const n = { ...f, [k]: v }
    if (['type', 'children', 'startDate'].includes(k)) { const en = entitlement({ type: n.type, children: n.children, startDate: n.startDate }); if (n.startDate) n.endDate = en.endDate }
    return n
  })
  const ent = useMemo(() => form ? entitlement({ type: form.type, children: form.children, startDate: form.startDate }) : null, [form])
  const warns = useMemo(() => {
    if (!form) return []
    const w = []
    if (form.employeeId && !empOf(form.employeeId)) return w
    const e = empOf(form.employeeId)
    if (e && e.gender && e.gender !== 'Female' && e.gender !== 'female') w.push('This employee is not recorded as female. Check the gender on the employee record (adoptive / commissioning mothers and cases under the Act apply to women).')
    if (form.type === 'maternity' && form.expectedDate && form.startDate) {
      const pre = Math.ceil(daysBetween(form.startDate, form.expectedDate) / 7)
      if (pre > ent.maxPre) w.push(`Leave starts ${pre} weeks before the expected delivery; the Act allows at most ${ent.maxPre}.`)
      if (pre < 0) w.push('Leave starts after the expected delivery date.')
    }
    if (form.daysWorked !== '' && !eligible80(form.daysWorked)) w.push('Fewer than 80 days worked in the 12 months before the expected delivery: not eligible for the benefit under section 5 (record the reason if leave is still granted).')
    if (form.endDate && form.startDate && form.endDate < form.startDate) w.push('End date is before the start date.')
    return w
  }, [form, ent, emps])

  const save = async () => {
    if (!form.employeeId) { setErr('Choose the employee.'); return }
    if (!form.startDate && form.status !== 'planned') { setErr('Enter the leave start date.'); return }
    setSaving(true); setErr('')
    try {
      const e = empOf(form.employeeId)
      const data = { ...form, employeeName: e?.name || form.employeeName || '', children: Number(form.children) || 0, daysWorked: form.daysWorked === '' ? null : Number(form.daysWorked),
        esicCovered: e?.esicApplicable === true, weeks: ent.weeks, updatedAt: new Date().toISOString(), updatedBy: user?.uid || '' }
      if (editId) await updateDoc(doc(db, 'hr_maternity', editId), data)
      else await addDoc(collection(db, 'hr_maternity'), { ...data, createdAt: new Date().toISOString(), createdBy: user?.uid || '' })
      setForm(null); setEditId(null); await load()
    } catch (x) { setErr(x.message || 'Save failed') } finally { setSaving(false) }
  }

  if (!ok) return <div className="p-6 text-sm text-slate-500">Maternity cases are visible to HR only.</div>
  const inp = 'w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'
  const lbl = 'block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1'

  if (form) {
    const e = empOf(form.employeeId)
    const est = e ? estimateBenefit(Number(e.salary) || 0, form.startDate, form.endDate) : 0
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <h2 className="text-lg font-bold text-slate-800 mb-3">{editId ? 'Update case' : '🤱 New maternity / related leave case'}</h2>
        {err && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
        {warns.map((w, i) => <div key={i} className="p-3 mb-2 rounded-xl bg-amber-50 text-amber-800 text-sm">{w}</div>)}
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2"><label className={lbl}>Employee *</label>
            <select className={inp} value={form.employeeId} disabled={!!editId} onChange={ev => set('employeeId', ev.target.value)}><option value="">Select…</option>{emps.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div><label className={lbl}>Type</label><select className={inp} value={form.type} onChange={ev => set('type', ev.target.value)}>{Object.entries(MAT_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
          {form.type === 'maternity' && <div><label className={lbl}>Surviving children before this one</label><input type="number" min="0" className={inp} value={form.children} onChange={ev => set('children', ev.target.value)} /></div>}
          <div><label className={lbl}>Expected delivery date</label><input type="date" className={inp} value={form.expectedDate} onChange={ev => set('expectedDate', ev.target.value)} /></div>
          <div><label className={lbl}>Actual delivery / event date</label><input type="date" className={inp} value={form.actualDeliveryDate} onChange={ev => set('actualDeliveryDate', ev.target.value)} /></div>
          <div><label className={lbl}>Leave starts</label><input type="date" className={inp} value={form.startDate} onChange={ev => set('startDate', ev.target.value)} /></div>
          <div><label className={lbl}>Leave ends ({ent.weeks} weeks from start)</label><input type="date" className={inp} value={form.endDate} onChange={ev => set('endDate', ev.target.value)} /></div>
          <div><label className={lbl}>Days worked in the last 12 months</label><input type="number" min="0" className={inp} value={form.daysWorked} onChange={ev => set('daysWorked', ev.target.value)} placeholder="80 or more to qualify" /></div>
          <div><label className={lbl}>Status</label><select className={inp} value={form.status} onChange={ev => set('status', ev.target.value)}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="sm:col-span-2 flex items-center gap-2"><input id="mb" type="checkbox" checked={!!form.medicalBonusPaid} onChange={ev => set('medicalBonusPaid', ev.target.checked)} /><label htmlFor="mb" className="text-sm text-slate-700">Medical bonus of ₹3,500 paid (due when the employer provides no pre-natal / post-natal care)</label></div>
          <div className="sm:col-span-2"><label className={lbl}>Notes (work from home, return plan, crèche)</label><textarea rows={2} className={inp} value={form.notes} onChange={ev => set('notes', ev.target.value)} /></div>
        </div>
        {e && (
          <div className="mt-3 p-3 rounded-xl bg-blue-50 text-sm text-blue-900 space-y-1">
            {e.esicApplicable === true
              ? <div>This employee is covered by ESIC. The maternity cash benefit (full wage for 26 weeks) is claimed from ESIC; the employer pays it only if ESIC does not.</div>
              : <div>Not covered by ESIC: the employer pays full wages for the leave period{est ? <> (estimate {inr(est)} at the current monthly gross, calendar days)</> : null}.</div>}
            <div>An establishment with 50 or more employees must provide a crèche within a reasonable distance and allow four visits a day.</div>
            <div>A woman may be allowed to work from home after the leave ends, by mutual agreement.</div>
          </div>)}
        <div className="flex gap-2 mt-4">
          <button onClick={save} disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50">{saving ? 'Saving…' : 'Save'}</button>
          <button onClick={() => { setForm(null); setEditId(null); setErr('') }} className="px-4 py-2 rounded-xl border border-slate-300 text-sm">Cancel</button>
        </div>
      </div>
    )
  }

  const today = new Date().toISOString().slice(0, 10)
  return (
    <div className="p-4 max-w-6xl mx-auto">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h2 className="text-lg font-bold text-slate-800">🤱 Maternity &amp; related leave</h2>
          <p className="text-xs text-slate-500 max-w-2xl">Cases under the Maternity Benefit Act: 26 weeks for the first two children, 12 weeks from the third, 12 weeks for adoption, 6 weeks for miscarriage, 2 weeks for tubectomy. Visible to HR only, and every view is logged. Cases are never deleted.</p>
        </div>
        <button onClick={() => { setForm({ ...EMPTY }); setEditId(null); setErr('') }} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium whitespace-nowrap">+ New case</button>
      </div>
      {err && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {!rows && !err && <div className="p-6 text-sm text-slate-500">Loading…</div>}
      {rows && (
        <div className="space-y-2">
          {rows.map(r => {
            const left = r.endDate && r.status === 'on_leave' ? daysBetween(today, r.endDate) : null
            return (
              <button key={r.id} onClick={() => { setForm({ ...EMPTY, ...r, daysWorked: r.daysWorked ?? '' }); setEditId(r.id); setErr('') }} className="w-full text-left bg-white rounded-2xl border border-slate-200 p-3 hover:border-blue-300">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-slate-800">{r.employeeName}</span>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_CLS[r.status] || 'bg-slate-100'}`}>{STATUS[r.status] || r.status}</span>
                  <span className="text-xs text-slate-400">{MAT_TYPES[r.type]?.label || r.type}</span>
                  {r.esicCovered && <span className="px-2 py-0.5 rounded-full text-xs bg-purple-100 text-purple-700">ESIC benefit</span>}
                </div>
                <div className="text-xs text-slate-500 mt-1">{r.startDate ? `${r.startDate} to ${r.endDate || '?'} (${r.weeks || '?'} weeks)` : `Expected ${r.expectedDate || 'not set'}`}{left != null ? ` · ${left >= 0 ? left + ' days left' : 'leave period over, update the status'}` : ''}</div>
                {r.endDate && r.status === 'on_leave' && left != null && left >= 0 && left <= 14 && <div className="text-xs text-amber-600 mt-0.5">Returns on {addDays(r.endDate, 1)}</div>}
              </button>)
          })}
          {!rows.length && <div className="p-8 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">No cases recorded.</div>}
        </div>)}
    </div>
  )
}
