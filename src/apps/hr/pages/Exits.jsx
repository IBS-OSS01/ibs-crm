/**
 * Exit and full and final settlement (HR staff only). One record per exit in hr_exits (never deleted; the Worker audit-logs reads and changes).
 * The page calculates pending salary, leave encashment, gratuity, notice shortfall and the net payable, lets HR override any figure,
 * and tracks the exit checklist (PF/ESIC exit, letters, Form 16). Closing the employee record is a separate, confirmed step.
 */
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, addDoc, updateDoc, getDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { mergeBenefits } from '../utils/benefits.js'
import { EXIT_TYPES, CHECKLIST, settle, noticeShortfall, fnfWarnings } from '../utils/fnf.js'
import { downloadXlsx } from '../../finance/utils/exportUtils.js'

const HR = ['admin', 'hr_manager', 'general_manager']
const inp = 'w-full px-3 py-2 rounded-xl border border-slate-300 text-sm'
const lbl = 'block text-xs font-medium text-slate-600 mb-1'
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const STATUS = { notice: 'Serving notice', settling: 'Settlement pending', paid: 'Settled', closed: 'Closed' }
const STATUS_CLS = { notice: 'bg-amber-100 text-amber-700', settling: 'bg-blue-100 text-blue-700', paid: 'bg-green-100 text-green-700', closed: 'bg-slate-100 text-slate-600' }
const EMPTY = { employeeId: '', exitType: 'resignation', resignDate: '', lastDay: '', noticeDays: 30, reason: '', daysWorkedLastMonth: '', leaveDays: '', leaveRate: '',
  noticeRecovery: '', advancesOutstanding: '', otherEarnings: '', otherDeductions: '', tds: '', bonusDue: '', gratuityOverride: '', status: 'notice', paidOn: '', paidRef: '', checklist: {}, notes: '' }

export default function Exits() {
  const { userProfile, user } = useAuth()
  const ok = HR.includes(userProfile?.role)
  const [rows, setRows] = useState(null)
  const [emps, setEmps] = useState([])
  const [S, setS] = useState(mergeBenefits())
  const [form, setForm] = useState(null)
  const [editId, setEditId] = useState(null)
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  const load = async () => {
    try {
      const [x, e, b] = await Promise.all([getDocs(collection(db, 'hr_exits')), getDocs(collection(db, 'hr_employees')), getDoc(doc(db, 'company_settings', 'benefits'))])
      const l = []; x.forEach(d => l.push({ id: d.id, ...d.data() })); l.sort((a, c) => String(c.lastDay || '').localeCompare(String(a.lastDay || '')))
      setRows(l)
      const el = []; e.forEach(d => el.push({ id: d.id, ...d.data() })); setEmps(el.sort((a, c) => (a.name || '').localeCompare(c.name || '')))
      if (b.exists()) setS(mergeBenefits(b.data()))
    } catch (x) { setErr(x.message || 'Could not load') }
  }
  useEffect(() => { if (ok) load() }, [ok])

  const empOf = (id) => emps.find(e => e.id === id)
  const emp = form ? empOf(form.employeeId) : null
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const calc = useMemo(() => emp && form ? settle(emp, S, form) : null, [emp, S, form])
  const ns = useMemo(() => emp && form ? noticeShortfall({ noticeDays: form.noticeDays, lastDay: form.lastDay, resignDate: form.resignDate, salary: emp.salary }) : null, [emp, form])
  const warns = useMemo(() => emp && form ? fnfWarnings(emp, form, S) : [], [emp, form, S])

  const save = async () => {
    setErr('')
    if (!form.employeeId) return setErr('Choose the employee.')
    if (!form.lastDay) return setErr('Enter the last working day.')
    if (form.status === 'paid' && !form.paidOn) return setErr('Enter the date the settlement was paid.')
    setSaving(true)
    try {
      const data = { ...form, employeeName: emp?.name || '', computed: calc, noticeInfo: ns, updatedBy: user?.uid || '', updatedAt: new Date().toISOString() }
      if (editId) await updateDoc(doc(db, 'hr_exits', editId), data)
      else await addDoc(collection(db, 'hr_exits'), { ...data, createdBy: user?.uid || '', createdAt: new Date().toISOString() })
      setForm(null); setEditId(null); await load()
    } catch (x) { setErr(x.message || 'Could not save') } finally { setSaving(false) }
  }

  const closeRecord = async (r) => {
    if (!window.confirm(`Mark ${r.employeeName} as left on ${r.lastDay}? The employee record is set to inactive (no more payroll, attendance or sign-in). This is normally done after the settlement is paid.`)) return
    try {
      await updateDoc(doc(db, 'hr_employees', r.employeeId), { active: false, exitDate: r.lastDay, exitReason: EXIT_TYPES[r.exitType] || r.exitType })
      await updateDoc(doc(db, 'hr_exits', r.id), { status: 'closed', closedAt: new Date().toISOString() })
      await load()
    } catch (x) { setErr(x.message || 'Could not close') }
  }

  if (!ok) return <div className="p-6 text-sm text-slate-600">Exit records are visible to HR staff only.</div>
  if (!rows) return <div className="p-6 text-sm text-slate-500">{err || 'Loading…'}</div>

  if (form) {
    const num = (k, l, ph) => <div><label className={lbl}>{l}</label><input type="number" min="0" className={inp} value={form[k]} placeholder={ph} onChange={ev => set(k, ev.target.value)} /></div>
    return (
      <div className="p-4 max-w-4xl mx-auto">
        <h2 className="text-lg font-bold text-slate-800 mb-3">{editId ? 'Update exit' : '🚪 New exit and full & final settlement'}</h2>
        {err && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
        {warns.map((w, i) => <div key={i} className="p-3 mb-2 rounded-xl bg-amber-50 text-amber-800 text-sm">{w}</div>)}
        <div className="grid sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2"><label className={lbl}>Employee *</label>
            <select className={inp} value={form.employeeId} disabled={!!editId} onChange={ev => set('employeeId', ev.target.value)}><option value="">Select…</option>{emps.filter(x => x.active !== false || x.id === form.employeeId).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
          <div><label className={lbl}>Type of exit</label><select className={inp} value={form.exitType} onChange={ev => set('exitType', ev.target.value)}>{Object.entries(EXIT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className={lbl}>Resignation / notice date</label><input type="date" className={inp} value={form.resignDate} onChange={ev => set('resignDate', ev.target.value)} /></div>
          <div><label className={lbl}>Last working day *</label><input type="date" className={inp} value={form.lastDay} onChange={ev => set('lastDay', ev.target.value)} /></div>
          {num('noticeDays', 'Notice period (days)')}
          <div className="sm:col-span-3"><label className={lbl}>Reason</label><input className={inp} value={form.reason} onChange={ev => set('reason', ev.target.value)} /></div>
        </div>
        {emp && calc && (<>
          <h3 className="text-sm font-bold text-slate-700 mt-5 mb-2">Settlement for {emp.name} (monthly gross {inr(emp.salary)})</h3>
          {ns && ns.short > 0 && <div className="p-3 mb-2 rounded-xl bg-blue-50 text-blue-900 text-sm">Notice served {ns.served} days of {form.noticeDays}; shortfall {ns.short} days = {inr(ns.recovery)} if recovered per the offer letter.
            <button className="ml-2 underline" onClick={() => set('noticeRecovery', ns.recovery)}>Use this figure</button></div>}
          <div className="grid sm:grid-cols-3 gap-3">
            {num('daysWorkedLastMonth', `Days worked in last month (of ${calc.dim})`, String(calc.worked))}
            {num('leaveDays', 'Earned leave to encash (days)')}
            {num('leaveRate', 'Rate per leave day ₹', 'salary / 30')}
            {num('bonusDue', 'Bonus / incentive due ₹')}
            {num('otherEarnings', 'Other earnings ₹')}
            {num('gratuityOverride', 'Gratuity ₹ (override)', String(calc.gratuityDue))}
            {num('noticeRecovery', 'Notice pay recovery ₹')}
            {num('advancesOutstanding', 'Advances / loans outstanding ₹')}
            {num('otherDeductions', 'Other deductions ₹')}
            {num('tds', 'TDS on settlement ₹')}
          </div>
          <div className="mt-3 rounded-xl border border-slate-200 overflow-hidden text-sm">
            {[['Pending salary', calc.pendingSalary], ['Leave encashment', calc.leaveEnc], [`Gratuity${calc.gratuityInfo ? ` (${calc.gratuityInfo.service.years}y ${calc.gratuityInfo.service.months}m service${calc.gratuityInfo.eligible ? '' : ', not yet eligible'})` : ''}`, calc.gratuityAmt], ['Bonus and other earnings', (Number(form.bonusDue) || 0) + (Number(form.otherEarnings) || 0)]].map(([k, v]) =>
              <div key={k} className="flex justify-between px-3 py-1.5 border-b border-slate-100"><span>{k}</span><span>{inr(v)}</span></div>)}
            <div className="flex justify-between px-3 py-1.5 bg-slate-50 font-semibold"><span>Total earnings</span><span>{inr(calc.earnings)}</span></div>
            <div className="flex justify-between px-3 py-1.5 border-b border-slate-100"><span>Deductions (notice, advances, other, TDS)</span><span>− {inr(calc.deductions)}</span></div>
            <div className={`flex justify-between px-3 py-2 font-bold ${calc.net < 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-800'}`}><span>{calc.net < 0 ? 'Employee owes the company' : 'Net payable to employee'}</span><span>{inr(Math.abs(calc.net))}</span></div>
          </div>
        </>)}
        <h3 className="text-sm font-bold text-slate-700 mt-5 mb-2">Exit checklist</h3>
        <div className="grid sm:grid-cols-2 gap-1">{CHECKLIST.map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={!!form.checklist[k]} onChange={ev => set('checklist', { ...form.checklist, [k]: ev.target.checked })} />{l}</label>)}</div>
        <div className="grid sm:grid-cols-3 gap-3 mt-4">
          <div><label className={lbl}>Status</label><select className={inp} value={form.status} onChange={ev => set('status', ev.target.value)}>{Object.entries(STATUS).filter(([k]) => k !== 'closed').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className={lbl}>Settlement paid on</label><input type="date" className={inp} value={form.paidOn} onChange={ev => set('paidOn', ev.target.value)} /></div>
          <div><label className={lbl}>Payment reference</label><input className={inp} value={form.paidRef} onChange={ev => set('paidRef', ev.target.value)} /></div>
          <div className="sm:col-span-3"><label className={lbl}>Notes</label><textarea rows={2} className={inp} value={form.notes} onChange={ev => set('notes', ev.target.value)} /></div>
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
        <div><h2 className="text-lg font-bold text-slate-800">🚪 Exits and full & final settlement</h2>
          <p className="text-xs text-slate-500">Resignations, terminations and retirements. Records are never deleted; reads and changes are audit-logged.</p></div>
        <div className="flex gap-2">
          <button onClick={() => downloadXlsx('Exits', [{ name: 'Exits', rows: [['Employee', 'Type', 'Notice date', 'Last day', 'Status', 'Earnings', 'Deductions', 'Net payable', 'Paid on'], ...rows.map(r => [r.employeeName, EXIT_TYPES[r.exitType] || r.exitType, r.resignDate, r.lastDay, STATUS[r.status] || r.status, r.computed?.earnings, r.computed?.deductions, r.computed?.net, r.paidOn || ''])] }])} className="text-xs text-blue-600">⬇ Excel</button>
          <button onClick={() => { setForm({ ...EMPTY }); setEditId(null) }} className="px-3 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium">+ New exit</button>
        </div>
      </div>
      {err && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {rows.length === 0 ? <p className="text-sm text-slate-500 p-6 text-center">No exits recorded.</p> : (
        <div className="space-y-2">{rows.map(r => {
          const done = CHECKLIST.filter(([k]) => r.checklist?.[k]).length
          return (
            <div key={r.id} className="bg-white rounded-2xl border border-slate-200/70 p-3 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[200px]"><div className="font-semibold text-slate-800">{r.employeeName}</div>
                <div className="text-xs text-slate-500">{EXIT_TYPES[r.exitType]} · last day {r.lastDay} · checklist {done}/{CHECKLIST.length}</div></div>
              <div className="text-sm text-slate-700">Net {inr(r.computed?.net)}</div>
              <span className={`px-2 py-0.5 rounded-lg text-xs font-bold ${STATUS_CLS[r.status] || ''}`}>{STATUS[r.status] || r.status}</span>
              {r.status !== 'closed' && <button onClick={() => { setForm({ ...EMPTY, ...r }); setEditId(r.id) }} className="text-xs text-blue-600">Edit</button>}
              {r.status === 'paid' && <button onClick={() => closeRecord(r)} className="text-xs text-red-600">Close employee record</button>}
            </div>)
        })}</div>)}
    </div>
  )
}
