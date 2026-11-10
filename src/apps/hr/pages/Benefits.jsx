/**
 * HR staff: gratuity and statutory bonus. Gratuity = what each person has earned so far (the liability to provide for) and when they
 * become eligible; Bonus = the year's bonus for each eligible employee. Payments are recorded here and never deleted.
 * Employees employed by another organisation (contractors) are outside this screen.
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { collection, getDocs, setDoc, getDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { isUipl } from '../utils/org.js'
import { mergeBenefits, gratuity, bonus, wageOf } from '../utils/benefits.js'
import { currentFy } from '../utils/calendar.js'
import { downloadXlsx } from '../../finance/utils/exportUtils.js'

const card = 'bg-white rounded-2xl border border-slate-200 p-4'
const inp = 'w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'
const inr = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN')}`
const fmt = d => { try { return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) } catch { return '—' } }
const today = () => new Date().toISOString().slice(0, 10)

export default function Benefits() {
  const [tab, setTab] = useState('bonus')
  const [fy, setFy] = useState(currentFy() - 1)            // bonus is paid after the year ends, so the last closed year is the usual one
  const [emps, setEmps] = useState([])
  const [pays, setPays] = useState({})
  const [S, setS] = useState(mergeBenefits())
  const [cfg, setCfg] = useState(null)
  const [edit, setEdit] = useState(null)
  const [form, setForm] = useState({})
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const [e, p, s] = await Promise.all([getDocs(collection(db, 'hr_employees')), getDocs(collection(db, 'hr_benefit_payments')), getDoc(doc(db, 'company_settings', 'benefits'))])
      const list = []; e.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.active !== false && isUipl(x)) list.push(x) })
      list.sort((a, b) => (a.name || '').localeCompare(b.name || '')); setEmps(list)
      const m = {}; p.forEach(d => { m[d.id] = { id: d.id, ...d.data() } }); setPays(m)
      setS(mergeBenefits(s.exists() ? s.data() : null))
    } catch (ex) { setErr(ex.message || 'Could not load') }
  }, [])
  useEffect(() => { load() }, [load])

  const grat = useMemo(() => emps.map(e => ({ e, g: gratuity(e, S) })).filter(r => r.g), [emps, S])
  const bon = useMemo(() => emps.map(e => ({ e, b: bonus(e, S, fy), p: pays[`BONUS_${fy}_${e.id}`] })), [emps, S, fy, pays])
  const noJoin = emps.filter(e => !e.joinDate).length
  const gKey = (e) => `GRAT_${e.id}`, bKey = (e) => `BONUS_${fy}_${e.id}`

  const open = (key, suggested, existing) => { setEdit(key); setErr(''); setMsg(''); setForm({ paidOn: existing?.paidOn || today(), amount: existing?.amount ?? suggested ?? '', ref: existing?.ref || '', note: existing?.note || '' }) }
  const save = async (key, kind, e) => {
    setErr(''); setMsg('')
    if (!form.paidOn || form.paidOn > today()) { setErr('Enter the date it was paid (not in the future).'); return }
    if (!(Number(form.amount) >= 0) || form.amount === '') { setErr('Enter the amount paid.'); return }
    try {
      await setDoc(doc(db, 'hr_benefit_payments', key), { kind, fy: kind === 'BONUS' ? fy : null, employeeId: e.id, employeeName: e.name || '', amount: Number(form.amount), paidOn: form.paidOn, ref: String(form.ref || '').trim(), note: form.note || '', savedAt: new Date().toISOString() })
      setEdit(null); setMsg('Saved.'); await load()
    } catch (ex) { setErr(ex.message || 'Could not save') }
  }
  const saveCfg = async () => {
    setErr(''); setMsg('')
    const n = { bonusRate: Number(cfg.bonusRate), bonusCeiling: Number(cfg.bonusCeiling), bonusEligibleWage: Number(cfg.bonusEligibleWage), gratuityCap: Number(cfg.gratuityCap), gratuityYears: Number(cfg.gratuityYears) }
    if (!(n.bonusRate >= 8.33 && n.bonusRate <= 20)) { setErr('Bonus rate must be between 8.33% and 20%.'); return }
    if (!(n.bonusCeiling > 0 && n.bonusEligibleWage > 0 && n.gratuityCap > 0 && n.gratuityYears >= 1)) { setErr('Enter valid numbers.'); return }
    try { await setDoc(doc(db, 'company_settings', 'benefits'), n); setCfg(null); setMsg('Settings saved.'); await load() } catch (ex) { setErr(ex.message || 'Could not save') }
  }

  const totalBonus = bon.reduce((s, r) => s + r.b.amount, 0), paidBonus = bon.reduce((s, r) => s + (r.p ? Number(r.p.amount) || 0 : 0), 0)
  const totalGrat = grat.reduce((s, r) => s + r.g.amount, 0), dueGrat = grat.filter(r => r.g.eligible).reduce((s, r) => s + r.g.amount, 0)

  const form_ = (key, kind, e) => edit === key && (
    <div className="mt-2 grid sm:grid-cols-4 gap-2">
      <div><label className="block text-xs text-slate-500 mb-1">Paid on</label><input type="date" className={inp} max={today()} value={form.paidOn} onChange={x => setForm(f => ({ ...f, paidOn: x.target.value }))} /></div>
      <div><label className="block text-xs text-slate-500 mb-1">Amount (₹)</label><input type="number" className={inp} value={form.amount} onChange={x => setForm(f => ({ ...f, amount: x.target.value }))} /></div>
      <div><label className="block text-xs text-slate-500 mb-1">Reference</label><input className={inp} value={form.ref} onChange={x => setForm(f => ({ ...f, ref: x.target.value }))} /></div>
      <div><label className="block text-xs text-slate-500 mb-1">Note</label><input className={inp} value={form.note} onChange={x => setForm(f => ({ ...f, note: x.target.value }))} /></div>
      <div className="sm:col-span-4 flex gap-2"><button onClick={() => save(key, kind, e)} className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs">Save</button><button onClick={() => setEdit(null)} className="px-4 py-1.5 rounded-xl border border-slate-300 text-xs">Cancel</button></div>
    </div>)

  return (
    <div className="p-4 max-w-5xl mx-auto space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-lg font-bold text-slate-800">🎁 Gratuity and bonus</h2>
        <button onClick={() => setCfg(c => c ? null : { ...S })} className="text-xs text-blue-600">⚙ Rates and limits</button>
      </div>
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {msg && <div className="p-3 rounded-xl bg-green-50 text-green-700 text-sm">{msg}</div>}
      {noJoin > 0 && <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-sm">{noJoin} active employee(s) have no joining date, so they are left out. Add it on their profile.</div>}
      {cfg && (
        <div className={card + ' grid sm:grid-cols-5 gap-2'}>
          {[['bonusRate', 'Bonus % (8.33–20)'], ['bonusCeiling', 'Bonus wage ceiling ₹ (₹7,000 or state minimum wage, whichever is higher)'], ['bonusEligibleWage', 'Bonus eligible up to ₹ / month'], ['gratuityCap', 'Gratuity cap ₹'], ['gratuityYears', 'Gratuity after (years)']].map(([k, l]) =>
            <div key={k}><label className="block text-xs text-slate-500 mb-1">{l}</label><input type="number" className={inp} value={cfg[k]} onChange={x => setCfg(c => ({ ...c, [k]: x.target.value }))} /></div>)}
          <div className="sm:col-span-5"><button onClick={saveCfg} className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs">Save</button></div>
        </div>)}
      <div className="flex gap-2">{[['bonus', 'Bonus'], ['gratuity', 'Gratuity']].map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-4 py-1.5 rounded-full text-sm ${tab === k ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>)}</div>

      {tab === 'bonus' && (<>
        <div className="flex items-center gap-3 flex-wrap">
          <select value={fy} onChange={e => setFy(Number(e.target.value))} className="px-3 py-2 border border-slate-300 rounded-lg text-sm">{[currentFy(), currentFy() - 1, currentFy() - 2, currentFy() - 3].map(y => <option key={y} value={y}>FY {y}-{String(y + 1).slice(2)}</option>)}</select>
          <span className="text-sm text-slate-500">Payable by 30 Nov {fy + 1} (8 months after year end) at {S.bonusRate}% of wages up to {inr(S.bonusCeiling)}.</span>
          <button onClick={() => downloadXlsx(`Bonus FY ${fy}-${fy + 1}`, [{ name: 'Bonus', rows: [['Employee', 'Wage', 'Months', 'Eligible', 'Bonus', 'Paid', 'Paid on', 'Reference'], ...bon.map(r => [r.e.name, r.b.wage, r.b.months, r.b.eligible ? 'Yes' : r.b.why, r.b.amount, r.p?.amount ?? '', r.p?.paidOn || '', r.p?.ref || ''])] }])} className="ml-auto text-xs text-blue-600">⬇ Excel (for Form D)</button>
        </div>
        <div className="grid grid-cols-3 gap-3">{[['Total bonus', totalBonus], ['Paid', paidBonus], ['Still to pay', Math.max(totalBonus - paidBonus, 0)]].map(([l, v]) => <div key={l} className={card}><p className="text-xs text-slate-400">{l}</p><p className="text-xl font-bold">{inr(v)}</p></div>)}</div>
        <div className={card + ' !p-0 divide-y divide-slate-100'}>
          {bon.map(({ e, b, p }) => (
            <div key={e.id} className="p-3 text-sm">
              <div className="flex items-center gap-2 flex-wrap">
                <b>{e.name}</b><span className="text-xs text-slate-500">wage {inr(b.wage)} · {b.months} months</span>
                {b.eligible ? <span className="font-semibold">{inr(b.amount)}</span> : <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-500">Not eligible: {b.why}</span>}
                {p && <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">Paid {inr(p.amount)} on {fmt(p.paidOn)}</span>}
                {b.eligible && <button onClick={() => edit === bKey(e) ? setEdit(null) : open(bKey(e), b.amount, p)} className="ml-auto text-xs text-blue-600">{p ? 'Edit' : 'Record payment'}</button>}
              </div>
              {form_(bKey(e), 'BONUS', e)}
            </div>))}
          {!bon.length && <p className="p-4 text-sm text-slate-400">No employees.</p>}
        </div>
      </>)}

      {tab === 'gratuity' && (<>
        <div className="grid grid-cols-2 gap-3">{[['Earned so far (all staff)', totalGrat], ['Payable now (5+ years served)', dueGrat]].map(([l, v]) => <div key={l} className={card}><p className="text-xs text-slate-400">{l}</p><p className="text-xl font-bold">{inr(v)}</p></div>)}</div>
        <div className="flex justify-end"><button onClick={() => downloadXlsx('Gratuity liability', [{ name: 'Gratuity', rows: [['Employee', 'Joined', 'Service', 'Wage (basic)', 'Gratuity earned', 'Eligible from', 'Eligible now'], ...grat.map(r => [r.e.name, r.e.joinDate, `${r.g.service.years}y ${r.g.service.months}m`, r.g.wage, r.g.amount, r.g.eligibleOn, r.g.eligible ? 'Yes' : 'No'])] }])} className="text-xs text-blue-600">⬇ Excel (liability for the auditor)</button></div>
        <div className={card + ' !p-0 divide-y divide-slate-100'}>
          {grat.map(({ e, g }) => { const p = pays[gKey(e)]; return (
            <div key={e.id} className="p-3 text-sm">
              <div className="flex items-center gap-2 flex-wrap">
                <b>{e.name}</b><span className="text-xs text-slate-500">joined {fmt(e.joinDate)} · {g.service.years}y {g.service.months}m · wage {inr(g.wage)}</span>
                <span className="font-semibold">{inr(g.amount)}{g.capped ? ' (capped)' : ''}</span>
                {g.eligible ? <span className="px-2 py-0.5 rounded-full text-xs bg-amber-100 text-amber-700">Eligible</span> : <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-500">Eligible from {fmt(g.eligibleOn)}</span>}
                {p && <span className="px-2 py-0.5 rounded-full text-xs bg-green-100 text-green-700">Paid {inr(p.amount)} on {fmt(p.paidOn)}</span>}
                <button onClick={() => edit === gKey(e) ? setEdit(null) : open(gKey(e), g.amount, p)} className="ml-auto text-xs text-blue-600">{p ? 'Edit' : 'Record payment'}</button>
              </div>
              {form_(gKey(e), 'GRAT', e)}
            </div>) })}
          {!grat.length && <p className="p-4 text-sm text-slate-400">No employees with a joining date.</p>}
        </div>
      </>)}
      <p className="text-xs text-slate-400">Gratuity = last basic (with DA) x 15/26 x completed years, 6 months or more counting as a year, capped at the limit above; it becomes payable after 5 years (earlier on death or disablement, when the person leaves). Bonus: eligible up to the wage limit with at least 30 days worked; wages for the calculation are capped at the ceiling. The figure shown is an estimate: have your CA confirm the rates, the state minimum wage and the Form D return. If basic pay is not recorded, {S.wageBasicPct}% of salary is used. Payments are recorded here only; nothing is paid or filed from this page.</p>
    </div>
  )
}
