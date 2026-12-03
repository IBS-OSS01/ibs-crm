import React, { useState, useEffect } from 'react'
import { collection, getDocs, getDoc, doc, setDoc, updateDoc, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { overtimeForMonth, mergeOvertimeSettings, DEFAULT_OT_SETTINGS } from '../utils/overtime.js'
import { addOvertimeToSalary } from '../utils/overtimeReimbursement.js'

// Mirrors the Expense Claims tab: overtime pay is calculated automatically from each employee's punched
// overtime hours for the month, HR can override the hours/amount or reject it, then post it onto that
// month's salary slip the same way an expense reimbursement is added.
const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
const STATUS_COLORS = { draft: 'bg-slate-100 text-slate-600', approved: 'bg-blue-100 text-blue-700', rejected: 'bg-red-100 text-red-700', reimbursed: 'bg-green-100 text-green-700' }
const STATUS_LABELS = { draft: 'Draft', approved: 'Approved', rejected: 'Rejected', reimbursed: 'Added to salary' }
const monthStr = () => new Date().toISOString().slice(0, 7)

export default function Overtime() {
  const { user, userProfile } = useAuth()
  const canManage = HR_STAFF.includes(userProfile?.role)

  const [month, setMonth] = useState(monthStr())
  const [employees, setEmployees] = useState([])
  const [claims, setClaims] = useState({})     // employeeId -> claim
  const [settings, setSettings] = useState(DEFAULT_OT_SETTINGS)
  const [showSettings, setShowSettings] = useState(false)
  const [settingsForm, setSettingsForm] = useState(DEFAULT_OT_SETTINGS)
  const [savingSettings, setSavingSettings] = useState(false)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [savingId, setSavingId] = useState('')
  const [editId, setEditId] = useState('')
  const [editHours, setEditHours] = useState('')
  const [editAmount, setEditAmount] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    getDoc(doc(db, 'company_settings', 'UIPL')).then(d => {
      const s = mergeOvertimeSettings(d.exists() ? d.data().overtime : null)
      setSettings(s); setSettingsForm(s)
    }).catch(() => {})
  }, [])

  useEffect(() => {
    if (!canManage) return
    let off = false
    setLoading(true); setError('')
    Promise.all([
      getDocs(collection(db, 'hr_employees')),
      getDocs(query(collection(db, 'hr_overtime_claims'), where('month', '==', month))),
    ]).then(([es, cs]) => {
      if (off) return
      const emps = []; es.forEach(d => { const x = d.data(); if (x.active !== false) emps.push({ id: d.id, ...x }) })
      emps.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      const c = {}; cs.forEach(d => { c[d.data().employeeId] = { id: d.id, ...d.data() } })
      setEmployees(emps); setClaims(c)
    }).catch(x => setError(x.message)).finally(() => !off && setLoading(false))
    return () => { off = true }
  }, [month, canManage])

  const saveSettings = async () => {
    setSavingSettings(true); setError('')
    try {
      const next = {
        workingDaysPerMonth: Number(settingsForm.workingDaysPerMonth) || DEFAULT_OT_SETTINGS.workingDaysPerMonth,
        hoursPerDay: Number(settingsForm.hoursPerDay) || DEFAULT_OT_SETTINGS.hoursPerDay,
        multiplier: Number(settingsForm.multiplier) || DEFAULT_OT_SETTINGS.multiplier,
      }
      await setDoc(doc(db, 'company_settings', 'UIPL'), { overtime: next }, { merge: true })
      setSettings(next); setSettingsForm(next); setShowSettings(false)
      setSuccess('Overtime rule saved. Recalculate this month to apply it.')
    } catch (x) { setError(x.message) } finally { setSavingSettings(false) }
  }

  const generate = async () => {
    setGenerating(true); setError(''); setSuccess('')
    try {
      const attSnap = await getDocs(query(collection(db, 'hr_attendance'), where('month', '==', month)))
      const byEmp = {}
      attSnap.forEach(d => { const x = d.data(); (byEmp[x.employeeId] ||= []).push(x) })
      let made = 0
      for (const emp of employees) {
        const existing = claims[emp.id]
        if (existing && existing.status !== 'draft') continue   // don't touch what HR already acted on
        const { overtimeMin, hours, rate, amount, multiplier } = overtimeForMonth(byEmp[emp.id] || [], emp.salary, settings)
        if (overtimeMin <= 0 && !existing) continue
        const id = existing?.id || `${emp.id}_${month}`
        const payload = {
          employeeId: emp.id, employeeName: emp.name || '', month, overtimeMin, hours, rate, multiplier, amount,
          status: 'draft', updatedAt: new Date().toISOString(), updatedBy: user.uid,
        }
        await setDoc(doc(db, 'hr_overtime_claims', id), payload, { merge: true })
        setClaims(p => ({ ...p, [emp.id]: { id, ...payload } }))
        made++
      }
      setSuccess(made ? `Calculated overtime for ${made} employee(s).` : 'Nothing to calculate — no new overtime hours this month.')
    } catch (x) { setError(x.message) } finally { setGenerating(false) }
  }

  const startEdit = (c) => { setEditId(c.id); setEditHours(String(c.hours ?? '')); setEditAmount(String(c.amount ?? '')) }
  const saveEdit = async (c) => {
    setSavingId(c.id); setError('')
    try {
      const hours = Number(editHours) || 0, amount = Number(editAmount) || 0
      const update = { hours, overtimeMin: Math.round(hours * 60), amount, updatedAt: new Date().toISOString(), updatedBy: user.uid }
      await updateDoc(doc(db, 'hr_overtime_claims', c.id), update)
      setClaims(p => ({ ...p, [c.employeeId]: { ...p[c.employeeId], ...update } }))
      setEditId('')
    } catch (x) { setError(x.message) } finally { setSavingId('') }
  }

  const setStatus = async (c, status) => {
    setSavingId(c.id); setError('')
    try {
      const update = { status, [`${status}At`]: new Date().toISOString(), [`${status}By`]: user.uid }
      await updateDoc(doc(db, 'hr_overtime_claims', c.id), update)
      setClaims(p => ({ ...p, [c.employeeId]: { ...p[c.employeeId], ...update } }))
    } catch (x) { setError(x.message) } finally { setSavingId('') }
  }

  const addToSalary = async (c) => {
    setSavingId(c.id); setError(''); setSuccess('')
    try {
      const { update, rolledOver, targetMonth } = await addOvertimeToSalary(c, user, userProfile)
      setClaims(p => ({ ...p, [c.employeeId]: { ...p[c.employeeId], ...update } }))
      setSuccess(`Added ₹${Number(c.amount).toLocaleString('en-IN')} overtime to ${c.employeeName || 'the employee'}'s ${targetMonth} salary.` +
        (rolledOver ? ` (${c.month}'s salary was already paid, so it rolled forward to ${targetMonth}.)` : ''))
    } catch (x) { setError(x.message) } finally { setSavingId('') }
  }

  if (!canManage) return <div className="p-6 text-sm text-slate-500">Only HR or admin can review overtime pay.</div>

  const rows = employees.filter(e => claims[e.id])
  const totalAmount = rows.reduce((s, e) => s + (Number(claims[e.id]?.amount) || 0), 0)

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Overtime</h2>
          <p className="text-slate-500 text-sm">Auto-calculated from punched overtime hours · paid at {settings.multiplier}x the hourly rate (salary ÷ {settings.workingDaysPerMonth} days ÷ {settings.hoursPerDay} hrs). Review, edit or reject before posting to salary.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { setSettingsForm(settings); setShowSettings(p => !p) }} className="px-3 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg">
            ⚙️ Overtime rule
          </button>
          <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-sm" />
          <button onClick={generate} disabled={generating || loading} className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium rounded-lg disabled:opacity-50">
            {generating ? 'Calculating…' : '⟳ Calculate overtime'}
          </button>
        </div>
      </div>

      {showSettings && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4">
          <h3 className="font-bold text-slate-800 mb-1">Overtime rule</h3>
          <p className="text-xs text-slate-500 mb-3">Hourly rate = monthly salary ÷ (working days × hours/day). Overtime pay = hours × hourly rate × multiplier. India's Factories Act default is 2x; HR can set a different rule here.</p>
          <div className="grid grid-cols-3 gap-3 max-w-md">
            <label className="text-xs text-slate-600">Working days/month
              <input type="number" min="1" value={settingsForm.workingDaysPerMonth} onChange={e => setSettingsForm(p => ({ ...p, workingDaysPerMonth: e.target.value }))} className="w-full mt-1 px-2 py-1.5 border border-slate-300 rounded-lg text-sm" />
            </label>
            <label className="text-xs text-slate-600">Hours/day
              <input type="number" min="1" value={settingsForm.hoursPerDay} onChange={e => setSettingsForm(p => ({ ...p, hoursPerDay: e.target.value }))} className="w-full mt-1 px-2 py-1.5 border border-slate-300 rounded-lg text-sm" />
            </label>
            <label className="text-xs text-slate-600">OT multiplier
              <input type="number" min="1" step="0.5" value={settingsForm.multiplier} onChange={e => setSettingsForm(p => ({ ...p, multiplier: e.target.value }))} className="w-full mt-1 px-2 py-1.5 border border-slate-300 rounded-lg text-sm" />
            </label>
          </div>
          <div className="flex gap-2 mt-3">
            <button onClick={saveSettings} disabled={savingSettings} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">
              {savingSettings ? 'Saving…' : 'Save rule'}
            </button>
            <button onClick={() => setShowSettings(false)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg">Cancel</button>
          </div>
        </div>
      )}

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
      {success && <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm flex justify-between"><span>✅ {success}</span><button onClick={() => setSuccess('')}>✕</button></div>}

      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-x-auto">
        {loading ? <p className="p-4 text-sm text-slate-400">Loading…</p> : rows.length === 0 ? (
          <p className="p-4 text-sm text-slate-400">No overtime calculated for {month} yet — click "Calculate overtime".</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="text-left px-4 py-2">Employee</th>
                <th className="text-right px-3 py-2">OT hours</th>
                <th className="text-right px-3 py-2">Rate/hr</th>
                <th className="text-right px-3 py-2">Amount</th>
                <th className="text-center px-3 py-2">Status</th>
                <th className="text-right px-4 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(e => {
                const c = claims[e.id]
                const editing = editId === c.id
                return (
                  <tr key={e.id}>
                    <td className="px-4 py-2 font-medium text-slate-800">{e.name}</td>
                    <td className="px-3 py-2 text-right">
                      {editing ? <input type="number" step="0.1" value={editHours} onChange={ev => setEditHours(ev.target.value)} className="w-20 px-2 py-1 border border-slate-300 rounded text-right text-sm" /> : `${(c.hours || 0).toFixed(1)}h`}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-500">₹{Math.round(c.rate || 0)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-800">
                      {editing ? <input type="number" value={editAmount} onChange={ev => setEditAmount(ev.target.value)} className="w-24 px-2 py-1 border border-slate-300 rounded text-right text-sm" /> : `₹${(Number(c.amount) || 0).toLocaleString('en-IN')}`}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span className={`px-2 py-0.5 rounded-lg text-xs font-bold ${STATUS_COLORS[c.status] || 'bg-slate-100 text-slate-600'}`}>{STATUS_LABELS[c.status] || c.status}</span>
                    </td>
                    <td className="px-4 py-2 text-right space-x-2 whitespace-nowrap">
                      {editing ? (
                        <>
                          <button onClick={() => saveEdit(c)} disabled={savingId === c.id} className="text-green-600 hover:text-green-700 text-xs font-medium">Save</button>
                          <button onClick={() => setEditId('')} className="text-slate-500 hover:text-slate-700 text-xs font-medium">Cancel</button>
                        </>
                      ) : c.status === 'draft' ? (
                        <>
                          <button onClick={() => startEdit(c)} className="text-blue-600 hover:text-blue-700 text-xs font-medium">Edit</button>
                          <button onClick={() => setStatus(c, 'approved')} disabled={savingId === c.id} className="text-blue-600 hover:text-blue-700 text-xs font-medium">Approve</button>
                          <button onClick={() => setStatus(c, 'rejected')} disabled={savingId === c.id} className="text-red-500 hover:text-red-700 text-xs font-medium">Reject</button>
                        </>
                      ) : c.status === 'approved' ? (
                        <button onClick={() => addToSalary(c)} disabled={savingId === c.id} title="Adds this amount to the employee's net pay for its payroll month" className="text-green-600 hover:text-green-700 text-xs font-medium disabled:opacity-50">
                          {savingId === c.id ? 'Posting…' : 'Add to Salary'}
                        </button>
                      ) : c.status === 'reimbursed' ? (
                        <span className="text-xs text-slate-400">{c.reimbursedVoucherNumber || 'posted'}</span>
                      ) : null}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      {rows.length > 0 && <p className="text-xs text-slate-400 text-right">{rows.length} employee(s) · ₹{totalAmount.toLocaleString('en-IN')} total overtime for {month}</p>}
    </div>
  )
}
