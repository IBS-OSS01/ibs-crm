// Compensatory off — credit earned for working a holiday/weekend, tracked separately from regular leave
// (HR > Leaves > Comp-Off). Employee applies for credit against a worked date; HR approves; the employee
// (or HR) later redeems an approved credit against a day off.
import React, { useState, useEffect } from 'react'
import { collection, getDocs, addDoc, doc, updateDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'

const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
const STATUS_COLORS = { pending: 'bg-amber-100 text-amber-700', approved: 'bg-blue-100 text-blue-700', redeemed: 'bg-green-100 text-green-700', rejected: 'bg-red-100 text-red-700' }
const inp = 'w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'

export default function CompOff() {
  const { user, userProfile } = useAuth()
  const isHR = HR_STAFF.includes(userProfile?.role || '')

  const [employees, setEmployees] = useState([])
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ employeeId: '', workedDate: '', reason: '', earnedDays: '1' })
  const [redeemFor, setRedeemFor] = useState(null)
  const [redeemDate, setRedeemDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    const load = async () => {
      try {
        const [empSnap, coSnap] = await Promise.all([
          getDocs(collection(db, 'hr_employees')),
          getDocs(collection(db, 'hr_compoff')),
        ])
        const emps = []; empSnap.forEach(d => emps.push({ id: d.id, ...d.data() }))
        setEmployees(emps.filter(e => e.active !== false).sort((a, b) => a.name.localeCompare(b.name)))
        const arr = []; coSnap.forEach(d => arr.push({ id: d.id, ...d.data() }))
        setEntries(arr.sort((a, b) => (b.appliedAt || '').localeCompare(a.appliedAt || '')))
      } catch (err) { console.error(err) }
      finally { setLoading(false) }
    }
    load()
  }, [])

  const myEmp = employees.find(e => e.userId === user?.uid)
  useEffect(() => { if (!isHR && myEmp && !form.employeeId) setForm(p => ({ ...p, employeeId: myEmp.id })) }, [isHR, myEmp])

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const handleApply = async (ev) => {
    ev.preventDefault(); setError(''); setSuccess('')
    if (!form.employeeId) { setError('Select an employee.'); return }
    if (!form.workedDate) { setError('Pick the date worked.'); return }
    setSaving(true)
    try {
      const emp = employees.find(e => e.id === form.employeeId)
      const payload = {
        employeeId: form.employeeId,
        employeeName: emp?.name || '',
        workedDate: form.workedDate,
        reason: form.reason,
        earnedDays: Number(form.earnedDays) || 1,
        status: 'pending',
        appliedBy: user.uid,
        appliedAt: new Date().toISOString(),
      }
      const ref = await addDoc(collection(db, 'hr_compoff'), payload)
      setEntries(prev => [{ id: ref.id, ...payload }, ...prev])
      setShowForm(false); setForm({ employeeId: isHR ? '' : form.employeeId, workedDate: '', reason: '', earnedDays: '1' })
      setSuccess('Comp-off credit requested.')
    } catch (err) { setError('Error: ' + err.message) }
    finally { setSaving(false) }
  }

  const handleAction = async (id, action) => {
    try {
      await updateDoc(doc(db, 'hr_compoff', id), { status: action, actionBy: user.uid, actionAt: new Date().toISOString() })
      setEntries(prev => prev.map(e => e.id === id ? { ...e, status: action } : e))
    } catch (err) { setError('Error: ' + err.message) }
  }

  const handleRedeem = async () => {
    if (!redeemDate) { setError('Pick the date being taken off.'); return }
    try {
      await updateDoc(doc(db, 'hr_compoff', redeemFor.id), { status: 'redeemed', redeemedDate: redeemDate, redeemedAt: new Date().toISOString() })
      setEntries(prev => prev.map(e => e.id === redeemFor.id ? { ...e, status: 'redeemed', redeemedDate: redeemDate } : e))
      setRedeemFor(null); setRedeemDate(''); setSuccess('Comp-off redeemed.')
    } catch (err) { setError('Error: ' + err.message) }
  }

  const balanceFor = (employeeId) => entries.filter(e => e.employeeId === employeeId && e.status === 'approved').reduce((s, e) => s + (Number(e.earnedDays) || 0), 0)
  const visible = isHR ? entries : entries.filter(e => e.employeeId === myEmp?.id)
  const myBalance = myEmp ? balanceFor(myEmp.id) : 0

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Compensatory Off</h2>
          <p className="text-slate-500 text-sm">
            {!isHR && myEmp ? `Your available balance: ${myBalance} day${myBalance !== 1 ? 's' : ''} · ` : ''}
            Credit earned for working a holiday or weekend, redeemed separately from regular leave.
          </p>
        </div>
        <button onClick={() => setShowForm(p => !p)}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition">
          {showForm ? '✕ Cancel' : '+ Request Comp-Off Credit'}
        </button>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
      {success && <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">✅ {success}</div>}

      {showForm && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-5">
          <h3 className="font-bold text-slate-800 mb-4">Request Comp-Off Credit</h3>
          <form onSubmit={handleApply} className="grid grid-cols-2 gap-4">
            {isHR && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Employee *</label>
                <select value={form.employeeId} onChange={e => set('employeeId', e.target.value)} className={inp}>
                  <option value="">Select employee</option>
                  {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Date Worked *</label>
              <input type="date" value={form.workedDate} onChange={e => set('workedDate', e.target.value)} className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Credit (days)</label>
              <select value={form.earnedDays} onChange={e => set('earnedDays', e.target.value)} className={inp}>
                <option value="1">1 (full day)</option>
                <option value="0.5">0.5 (half day)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Reason</label>
              <input type="text" value={form.reason} onChange={e => set('reason', e.target.value)} autoComplete="off" className={inp} />
            </div>
            <div className="col-span-2 flex gap-3">
              <button type="submit" disabled={saving}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition disabled:opacity-50">
                {saving ? 'Submitting...' : 'Submit Request'}
              </button>
              <button type="button" onClick={() => setShowForm(false)}
                className="px-6 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg transition">Cancel</button>
            </div>
          </form>
        </div>
      )}

      {redeemFor && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-5 space-y-3">
          <h3 className="font-bold text-slate-800">Redeem Comp-Off for {redeemFor.employeeName}</h3>
          <div className="flex items-end gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Date being taken off</label>
              <input type="date" value={redeemDate} onChange={e => setRedeemDate(e.target.value)} className={inp} />
            </div>
            <button onClick={handleRedeem} className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-medium rounded-lg">Confirm Redemption</button>
            <button onClick={() => { setRedeemFor(null); setRedeemDate('') }} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg">Cancel</button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider">
            <tr>
              <th className="text-left px-4 py-3">Employee</th>
              <th className="text-left px-4 py-3">Worked</th>
              <th className="text-right px-4 py-3">Credit</th>
              <th className="text-left px-4 py-3">Reason</th>
              <th className="text-left px-4 py-3">Redeemed On</th>
              <th className="text-center px-4 py-3">Status</th>
              <th className="text-right px-4 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map(e => (
              <tr key={e.id}>
                <td className="px-4 py-3 font-medium text-slate-800">{e.employeeName}</td>
                <td className="px-4 py-3 text-slate-600">{e.workedDate || '—'}</td>
                <td className="px-4 py-3 text-right text-slate-600">{e.earnedDays}</td>
                <td className="px-4 py-3 text-slate-600 max-w-xs truncate">{e.reason || '—'}</td>
                <td className="px-4 py-3 text-slate-600">{e.redeemedDate || '—'}</td>
                <td className="px-4 py-3 text-center">
                  <span className={`px-2 py-0.5 rounded-lg text-xs font-bold capitalize ${STATUS_COLORS[e.status] || 'bg-slate-100 text-slate-500'}`}>{e.status}</span>
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {isHR && e.status === 'pending' && (
                    <>
                      <button onClick={() => handleAction(e.id, 'approved')} className="text-green-600 hover:text-green-700 font-medium mr-3">✔ Approve</button>
                      <button onClick={() => handleAction(e.id, 'rejected')} className="text-red-600 hover:text-red-700 font-medium">✕ Reject</button>
                    </>
                  )}
                  {e.status === 'approved' && (isHR || e.employeeId === myEmp?.id) && (
                    <button onClick={() => setRedeemFor(e)} className="text-blue-600 hover:text-blue-700 font-medium">Redeem</button>
                  )}
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr><td colSpan={7} className="text-center py-8 text-slate-400">No comp-off entries yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
