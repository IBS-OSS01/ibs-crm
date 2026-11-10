/**
 * HR staff: statutory calendar. Every PF, ESIC, Professional Tax and TDS due date for the financial year, with a record of when each
 * was filed, the amount and the challan / acknowledgement number. Overdue and late items are flagged. Records are never deleted.
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { collection, getDocs, setDoc, getDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { downloadXlsx } from '../../finance/utils/exportUtils.js'
import { obligations, statusOf, KINDS, currentFy, payableFor, reconcile, quarter24Q } from '../utils/calendar.js'

const card = 'bg-white rounded-2xl border border-slate-200 p-4'
const inp = 'w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'
const fmt = d => { try { return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) } catch { return '—' } }
const ST = { filed: ['Filed', 'bg-green-100 text-green-700'], late: ['Filed late', 'bg-orange-100 text-orange-700'], overdue: ['Overdue', 'bg-red-100 text-red-700'], soon: ['Due soon', 'bg-amber-100 text-amber-700'], pending: ['Upcoming', 'bg-slate-100 text-slate-600'] }
const today = () => new Date().toISOString().slice(0, 10)

export default function StatutoryCalendar() {
  const [fy, setFy] = useState(currentFy())
  const [ptDay, setPtDay] = useState(30)
  const [filings, setFilings] = useState({})
  const [slips, setSlips] = useState([])
  const [emps, setEmps] = useState([])
  const [filter, setFilter] = useState('open')
  const [edit, setEdit] = useState(null)
  const [form, setForm] = useState({})
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const [f, s, sl] = await Promise.all([getDocs(collection(db, 'hr_statutory_filings')), getDoc(doc(db, 'company_settings', 'stat_calendar')), getDocs(collection(db, 'hr_salary_slips'))])
      const sls = []; sl.forEach(d => sls.push(d.data())); setSlips(sls)
      const eg = await getDocs(collection(db, 'hr_employees')); const el = []; eg.forEach(d => el.push({ id: d.id, ...d.data() })); setEmps(el)
      const m = {}; f.forEach(d => { m[d.id] = { id: d.id, ...d.data() } }); setFilings(m)
      if (s.exists() && s.data().ptDay) setPtDay(Number(s.data().ptDay))
    } catch (e) { setErr(e.message || 'Could not load') }
  }, [])
  useEffect(() => { load() }, [load])

  const rows = useMemo(() => obligations(fy, ptDay).map(o => { const pay = payableFor(o.key, slips); const f = filings[o.key]; return { ...o, filing: f, st: statusOf(o, f), pay, rec: f ? reconcile(o.kind, f.amount, pay?.amount) : null } }), [fy, ptDay, filings, slips])
  const mism = rows.filter(r => r.rec && r.rec.state !== 'ok').length
  const count = (k) => rows.filter(r => r.st === k).length
  const shown = rows.filter(r => filter === 'all' ? true : filter === 'open' ? !['filed', 'late'].includes(r.st) : filter === 'filed' ? ['filed', 'late'].includes(r.st) : r.st === filter)

  const open = (r) => { setEdit(r.key); setErr(''); setMsg(''); setForm({ filedOn: r.filing?.filedOn || today(), amount: r.filing?.amount ?? '', ref: r.filing?.ref || '', note: r.filing?.note || '' }) }
  const save = async (r) => {
    setErr(''); setMsg('')
    if (!form.filedOn) { setErr('Enter the date it was filed or paid.'); return }
    if (form.filedOn > today()) { setErr('The filing date cannot be in the future.'); return }
    if (form.amount !== '' && !(Number(form.amount) >= 0)) { setErr('Amount must be a number.'); return }
    if (!String(form.ref).trim()) { setErr('Enter the challan / acknowledgement number so the record can be traced.'); return }
    try {
      await setDoc(doc(db, 'hr_statutory_filings', r.key), { kind: r.kind, period: r.period, due: r.due, status: 'filed', filedOn: form.filedOn, amount: form.amount === '' ? null : Number(form.amount), ref: String(form.ref).trim(), note: form.note || '', savedAt: new Date().toISOString() })
      setEdit(null); setMsg('Saved.'); await load()
    } catch (e) { setErr(e.message || 'Could not save') }
  }
  const export24Q = (r) => {
    const q = Number(r.key.slice(-1)); const d = quarter24Q(fy, q, slips, emps, filings)
    const warn = []
    if (d.short > 1) warn.push(`TDS deducted exceeds challans recorded by Rs ${d.short.toLocaleString('en-IN')}. Deposit the shortfall with interest before filing.`)
    if (d.noPan) warn.push(`${d.noPan} employee(s) with TDS have no PAN recorded (higher rate and 24Q rejection risk).`)
    if (warn.length && !window.confirm(warn.join(' ') + ' Download the working anyway?')) return
    downloadXlsx(`24Q working ${r.period}`, [{ name: 'Employees', rows: [['Employee', 'PAN', 'Months paid', 'Salary paid', 'TDS deducted'], ...d.rows.map(x => [x.name, x.pan, x.months, x.gross, x.tds]), ['Total', '', '', d.rows.reduce((t, x) => t + x.gross, 0), d.deducted]] },
      { name: 'Challans', rows: [['Month', 'Challan / ack. no.', 'Deposited on', 'Amount'], ...d.challans.map(c => [c.month, c.ref, c.on, c.amount]), ['Total deposited', '', '', d.deposited]] }])
  }
  const savePt = async (v) => {
    const n = Math.round(Number(v)); if (!(n >= 1 && n <= 31)) { setErr('Day must be 1 to 31.'); return }
    setPtDay(n); try { await setDoc(doc(db, 'company_settings', 'stat_calendar'), { ptDay: n }) } catch (e) { setErr(e.message || 'Could not save') }
  }

  return (
    <div className="p-4 max-w-5xl mx-auto space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-lg font-bold text-slate-800">📆 Statutory calendar</h2>
        <select value={fy} onChange={e => setFy(Number(e.target.value))} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">
          {[currentFy() + 1, currentFy(), currentFy() - 1, currentFy() - 2].map(y => <option key={y} value={y}>FY {y}-{String(y + 1).slice(2)}</option>)}
        </select>
      </div>
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {msg && <div className="p-3 rounded-xl bg-green-50 text-green-700 text-sm">{msg}</div>}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[['overdue', 'Overdue'], ['soon', 'Due within 7 days'], ['late', 'Filed late'], ['filed', 'Filed on time']].map(([k, l]) =>
          <button key={k} onClick={() => setFilter(k)} className={card + ' text-left'}><p className="text-xs text-slate-400">{l}</p><p className={`text-2xl font-bold ${k === 'overdue' && count(k) ? 'text-red-600' : ''}`}>{count(k)}</p></button>)}
      </div>
      {mism > 0 && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{mism} filing(s) differ from what payroll says is payable. A short TDS or PF deposit attracts interest and penalty; a difference may also be an arrear or a payroll that needs correcting. Rows marked "short" or "more" show the gap.</div>}
      <div className="flex items-center gap-2 flex-wrap text-sm">
        {[['open', 'To do'], ['filed', 'Filed'], ['all', 'All']].map(([k, l]) => <button key={k} onClick={() => setFilter(k)} className={`px-3 py-1 rounded-full text-xs ${filter === k ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>)}
        <span className="ml-auto text-xs text-slate-500">Professional Tax due on day <input type="number" min="1" max="31" value={ptDay} onChange={e => setPtDay(e.target.value)} onBlur={e => savePt(e.target.value)} className="w-14 px-2 py-1 border border-slate-300 rounded-lg" /> of the following month (set for your state)</span>
      </div>
      <div className={card + ' !p-0 divide-y divide-slate-100'}>
        {shown.map(r => { const [lab, cls] = ST[r.st]; const [kl, kc] = KINDS[r.kind]; return (
          <div key={r.key} className="p-3 text-sm">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2 py-0.5 rounded-full text-xs ${kc}`}>{kl}</span><b>{r.period}</b>
              <span className="text-xs text-slate-500">due {fmt(r.due)}</span>
              <span className={`px-2 py-0.5 rounded-full text-xs ${cls}`}>{lab}</span>
              {r.filing && <span className="text-xs text-slate-500">filed {fmt(r.filing.filedOn)}{r.filing.amount != null ? ` · ₹${Number(r.filing.amount).toLocaleString('en-IN')}` : ''} · {r.filing.ref}</span>}
              {r.kind === 'TDSQ' && <button onClick={() => export24Q(r)} className="text-xs text-blue-600">⬇ 24Q working</button>}
              {r.pay && <span className="text-xs text-slate-500">payroll ₹{r.pay.amount.toLocaleString('en-IN')}</span>}
              {r.rec && r.rec.state !== 'ok' && <span className="px-2 py-0.5 rounded-full text-xs bg-red-100 text-red-700">{r.rec.state === 'short' ? `Paid ₹${Math.abs(r.rec.diff).toLocaleString('en-IN')} short` : `Paid ₹${r.rec.diff.toLocaleString('en-IN')} more`}</span>}
              {r.rec && r.rec.state === 'ok' && <span className="text-xs text-green-600">matches payroll</span>}
              <button onClick={() => edit === r.key ? setEdit(null) : open(r)} className="ml-auto text-xs text-blue-600">{r.filing ? 'Edit' : 'Mark filed'}</button>
            </div>
            {edit === r.key && (
              <div className="mt-2 grid sm:grid-cols-4 gap-2">
                <div><label className="block text-xs text-slate-500 mb-1">Filed / paid on</label><input type="date" className={inp} value={form.filedOn} max={today()} onChange={e => setForm(f => ({ ...f, filedOn: e.target.value }))} /></div>
                <div><label className="block text-xs text-slate-500 mb-1">Amount (₹)</label><input type="number" className={inp} value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} /></div>
                <div><label className="block text-xs text-slate-500 mb-1">Challan / ack. no.</label><input className={inp} value={form.ref} onChange={e => setForm(f => ({ ...f, ref: e.target.value }))} /></div>
                <div><label className="block text-xs text-slate-500 mb-1">Note</label><input className={inp} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} /></div>
                <div className="sm:col-span-4 flex gap-2"><button onClick={() => save(r)} className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs">Save</button><button onClick={() => setEdit(null)} className="px-4 py-1.5 rounded-xl border border-slate-300 text-xs">Cancel</button></div>
              </div>)}
          </div>) })}
        {!shown.length && <p className="p-4 text-sm text-slate-400">Nothing here.</p>}
      </div>
      <p className="text-xs text-slate-400">Dates are the usual central-law dates: PF and ESIC on the 15th, TDS on the 7th (30 April for March), 24Q on 31 Jul / 31 Oct / 31 Jan / 31 May, Form 16 by 15 June, bonus within 8 months of year end, POSH annual report by 31 January. Government extensions and state rules change them, so confirm with your CA. This page records filings; it does not file anything. "Payroll" amounts come from salary slips (PF excludes the 0.5% admin charge, so a PF challan can be slightly higher).</p>
    </div>
  )
}
