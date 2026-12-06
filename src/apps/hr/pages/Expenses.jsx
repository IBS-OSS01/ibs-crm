import React, { useState, useEffect } from 'react'
import { collection, getDocs, addDoc, doc, updateDoc, setDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { EXPENSE_CATEGORIES as CATEGORIES } from '../utils/expenseCategories.js'
import { payrollMonthFor } from '../utils/expenseCutoff.js'
import { addExpenseToSalary } from '../utils/expenseReimbursement.js'
import AttachmentPanel, { useAttachmentDraft } from '../../finance/components/AttachmentPanel.jsx'
import { uploadAttachments } from '../../finance/utils/attachments.js'
import ProjectPicker from '../../../components/ProjectPicker.jsx'

// Claims from My Space go pending_manager -> pending_hr -> approved -> reimbursed (or rejected at either stage).
// A claim booked here directly (no employee self-service, no manager in the loop) starts at pending_hr.
// HR and Admin both run approvals and post reimbursements into salary; hr_manager/general_manager are HR staff same as admin here.
const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
const STATUS_COLORS = {
  pending:         'bg-amber-100 text-amber-700',   // legacy, pre two-stage approval
  pending_manager: 'bg-amber-100 text-amber-700',
  pending_hr:      'bg-sky-100 text-sky-700',
  approved:        'bg-blue-100 text-blue-700',
  rejected:        'bg-red-100 text-red-700',
  reimbursed:      'bg-green-100 text-green-700',
}
const STATUS_LABELS = { pending: 'Pending', pending_manager: 'Awaiting manager', pending_hr: 'Awaiting HR', approved: 'Approved', rejected: 'Rejected', reimbursed: 'Reimbursed' }
// HR can act once a claim has cleared the manager stage (or never needed one)
const HR_ACTIONABLE = new Set(['pending', 'pending_hr'])

const GENERAL_EXPENSE_PROJECT = {
  id: 'general-expense',
  projectNumber: 'GENERAL',
  dealTitle: 'General Expense',
  isGeneral: true,
}

const emptyForm = {
  date: new Date().toISOString().slice(0, 10),
  employeeId: '',
  projectId: 'general-expense',
  projectNumber: 'GENERAL',
  projectName: 'General Expense',
  category: 'Travel',
  amount: '',
  description: '',
  billRef: '',
  notes: '',
}

export default function Expenses() {
  const { user, userProfile } = useAuth()
  const canManage = HR_STAFF.includes(userProfile?.role)

  const [projects, setProjects] = useState([])
  const [expenses, setExpenses] = useState([])
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [postingId, setPostingId] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [myOnly, setMyOnly] = useState(!canManage)
  const [openRow, setOpenRow] = useState('')
  const draft = useAttachmentDraft()

  useEffect(() => { seedGeneralExpense().then(load) }, [])

  const seedGeneralExpense = async () => {
    try {
      await setDoc(doc(db, 'projects', 'general-expense'), {
        projectNumber: 'GENERAL',
        dealTitle: 'General Expense',
        isGeneral: true,
        status: 'active',
        createdAt: new Date().toISOString(),
      }, { merge: true })
    } catch (err) { console.error('Seed error', err) }
  }

  const load = async () => {
    try {
      const [projSnap, expSnap, empSnap] = await Promise.all([
        getDocs(collection(db, 'projects')),
        getDocs(collection(db, 'hr_expenses')),
        getDocs(collection(db, 'hr_employees')),
      ])
      const projData = [GENERAL_EXPENSE_PROJECT]
      projSnap.forEach(d => {
        const data = d.data()
        if (!data.isGeneral) projData.push({ id: d.id, ...data })
      })
      // Expense claims are a UIPL-only process — only UIPL projects (plus the General Expense entry) can be picked
      const visible = projData.filter(p => p.isGeneral || p.company === 'UIPL')
      visible.sort((a, b) => {
        if (a.isGeneral) return 1
        if (b.isGeneral) return -1
        return (b.projectNumber || '').localeCompare(a.projectNumber || '')
      })
      const expData = []
      expSnap.forEach(d => expData.push({ id: d.id, ...d.data() }))
      expData.sort((a, b) => (b.date || '').localeCompare(a.date || ''))
      const empData = []
      // Wayzim-EOR staff can still claim here — only for costs UIPL itself bears (not ones already invoiced to / paid by Wayzim)
      empSnap.forEach(d => { const x = d.data(); if (x.active !== false) empData.push({ id: d.id, ...x }) })
      empData.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      setProjects(visible)
      setExpenses(expData)
      setEmployees(empData)
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }

  const handleProjectChange = (projectId) => {
    const proj = projects.find(p => p.id === projectId) || GENERAL_EXPENSE_PROJECT
    setForm(p => ({
      ...p,
      projectId: proj.id,
      projectNumber: proj.projectNumber || '',
      projectName: proj.dealTitle || '',
    }))
  }

  const resetForm = () => { setForm(emptyForm); setError(''); draft.reset() }

  const handleSave = async (e) => {
    e.preventDefault(); setError('')
    if (!form.description.trim()) { setError('Description is required.'); return }
    if (!form.amount || Number(form.amount) <= 0) { setError('Enter a valid amount.'); return }
    setSaving(true)
    try {
      const emp = employees.find(x => x.id === form.employeeId)
      const pm = payrollMonthFor(form.date)
      const payload = {
        ...form,
        amount: Number(form.amount),
        status: 'pending_hr',
        employeeId: emp?.id || '',
        employeeName: emp?.name || '',
        payrollMonth: pm.month,
        submittedBy: user.uid,
        submittedByName: userProfile?.name || user.email || '',
        createdAt: new Date().toISOString(),
      }
      const ref = await addDoc(collection(db, 'hr_expenses'), payload)
      if (draft.pending.length) await uploadAttachments(draft.pending, { entityType: 'hr_expense', entityId: ref.id, company: 'UIPL', user, profile: userProfile })
      setExpenses(prev => [{ id: ref.id, ...payload }, ...prev])
      setShowForm(false); resetForm()
    } catch (err) { setError('Error: ' + err.message) }
    finally { setSaving(false) }
  }

  const handleStatus = async (exp, newStatus) => {
    try {
      const update = { status: newStatus, [`${newStatus}At`]: new Date().toISOString(), [`${newStatus}By`]: user.uid }
      await updateDoc(doc(db, 'hr_expenses', exp.id), update)
      setExpenses(prev => prev.map(e => e.id === exp.id ? { ...e, ...update } : e))
    } catch (err) { console.error(err) }
  }

  const addToSalary = async (exp) => {
    setError(''); setSuccess('')
    setPostingId(exp.id)
    try {
      const { update, rolledOver, targetMonth } = await addExpenseToSalary(exp, user, userProfile)
      setExpenses(prev => prev.map(e => e.id === exp.id ? { ...e, ...update } : e))
      setSuccess(`Added Rs.${Number(exp.amount).toLocaleString('en-IN')} to ${exp.employeeName || 'the employee'}'s ${targetMonth} salary.` +
        (rolledOver ? ` (${exp.payrollMonth}'s salary was already paid, so it rolled forward to ${targetMonth}.)` : ''))
    } catch (err) { setError(err.message) }
    finally { setPostingId('') }
  }

  const filtered = expenses.filter(e => {
    if (myOnly && e.submittedBy !== user.uid) return false
    if (statusFilter !== 'all' && e.status !== statusFilter) return false
    return true
  })

  const totalFiltered = filtered.reduce((s, e) => s + (Number(e.amount) || 0), 0)
  const pendingCount = expenses.filter(e => HR_ACTIONABLE.has(e.status)).length

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Expense Claims</h2>
          <p className="text-slate-500 text-sm">Book expenses and link to a project · {pendingCount > 0 && <span className="text-amber-600 font-bold">{pendingCount} pending approval</span>}</p>
        </div>
        <button onClick={() => { setShowForm(p => !p); resetForm() }}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition">
          {showForm ? '✕ Cancel' : '+ New Expense'}
        </button>
      </div>

      {success && <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm flex justify-between"><span>✅ {success}</span><button onClick={() => setSuccess('')}>✕</button></div>}

      {showForm && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-5">
          <h3 className="font-bold text-slate-800 mb-4">Submit Expense Claim</h3>
          {error && <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
          <form onSubmit={handleSave} className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Date *</label>
              <input type="date" value={form.date} onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Employee</label>
              <select value={form.employeeId} onChange={e => setForm(p => ({ ...p, employeeId: e.target.value }))}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">— myself —</option>
                {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Project</label>
              <ProjectPicker projects={projects} value={form.projectId} onChange={handleProjectChange}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
              <select value={form.category} onChange={e => setForm(p => ({ ...p, category: e.target.value }))}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Amount (Rs.) *</label>
              <input type="number" value={form.amount} onChange={e => setForm(p => ({ ...p, amount: e.target.value }))} min="0"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Description *</label>
              <input type="text" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} autoComplete="off"
                placeholder="e.g. Cab to client site, lunch with prospect"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Bill / Receipt Ref</label>
              <input type="text" value={form.billRef} onChange={e => setForm(p => ({ ...p, billRef: e.target.value }))} autoComplete="off"
                placeholder="Receipt no., bill number"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
              <input type="text" value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} autoComplete="off"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="col-span-2">
              <AttachmentPanel entityType="hr_expense" entityId="" editable draft={draft} label="Receipt" hint="Attach a photo or PDF of the bill — it's shrunk automatically to keep it small." />
            </div>
            <div className="col-span-2 flex gap-3">
              <button type="submit" disabled={saving}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition disabled:opacity-50">
                {saving ? 'Submitting...' : 'Submit Claim'}
              </button>
              <button type="button" onClick={() => { setShowForm(false); resetForm() }}
                className="px-6 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg transition">
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
          className="px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
          <option value="all">All Statuses</option>
          <option value="pending_manager">Awaiting manager</option>
          <option value="pending_hr">Awaiting HR</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="reimbursed">Reimbursed</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
          <input type="checkbox" checked={myOnly} onChange={e => setMyOnly(e.target.checked)} className="rounded-lg" />
          My expenses only
        </label>
        <span className="text-xs text-slate-400 ml-auto">{filtered.length} records · Rs.{totalFiltered.toLocaleString('en-IN')} total</span>
      </div>

      {/* Expenses table */}
      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider">
            <tr>
              <th className="text-left px-4 py-3">Date</th>
              <th className="text-left px-4 py-3">Employee</th>
              <th className="text-left px-4 py-3">Project</th>
              <th className="text-left px-4 py-3">Category</th>
              <th className="text-left px-4 py-3">Description</th>
              <th className="text-left px-4 py-3">Payroll month</th>
              <th className="text-right px-4 py-3">Amount</th>
              <th className="text-center px-4 py-3">Status</th>
              {canManage && <th className="text-right px-4 py-3">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map(e => (<React.Fragment key={e.id}>
              <tr>
                <td className="px-4 py-3 text-slate-600 whitespace-nowrap">{e.date || '—'}</td>
                <td className="px-4 py-3 text-slate-700">{e.employeeName || e.submittedByName || '—'}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded-lg text-xs font-mono font-bold ${e.projectNumber === 'GENERAL' || (!e.projectNumber && (!e.costCentreId || e.costCentreId === 'acc_general-admin')) ? 'bg-slate-100 text-slate-500' : 'bg-green-50 text-green-700'}`}>
                    {e.projectNumber || (e.costCentreId && e.costCentreId !== 'acc_general-admin' ? e.costCentreId.replace(/^(proj_|acc_)/, '') : 'GENERAL')}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-600">{e.category}</td>
                <td className="px-4 py-3 text-slate-800 font-medium">
                  <button type="button" onClick={() => setOpenRow(p => p === e.id ? '' : e.id)} className="hover:underline text-left">{e.description} {e.billRef ? <span className="text-slate-400 font-normal">· {e.billRef}</span> : ''}</button>
                </td>
                <td className="px-4 py-3 text-slate-500 text-xs">{e.reimbursedInMonth || e.payrollMonth || '—'}{e.reimbursedInMonth ? ' (rolled forward)' : ''}</td>
                <td className="px-4 py-3 text-right font-semibold text-slate-800">
                  Rs.{(Number(e.amount) || 0).toLocaleString('en-IN')}
                </td>
                <td className="px-4 py-3 text-center">
                  <span className={`px-2 py-0.5 rounded-lg text-xs font-bold ${STATUS_COLORS[e.status] || 'bg-slate-100 text-slate-600'}`}>
                    {STATUS_LABELS[e.status] || e.status}
                  </span>
                </td>
                {canManage && (
                  <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                    {HR_ACTIONABLE.has(e.status) && (
                      <>
                        <button onClick={() => handleStatus(e, 'approved')}
                          className="text-blue-600 hover:text-blue-700 text-xs font-medium">Approve</button>
                        <button onClick={() => handleStatus(e, 'rejected')}
                          className="text-red-500 hover:text-red-700 text-xs font-medium">Reject</button>
                      </>
                    )}
                    {e.status === 'approved' && (
                      <button onClick={() => addToSalary(e)} disabled={postingId === e.id}
                        title="Adds this amount to the employee's net pay for its payroll month"
                        className="text-green-600 hover:text-green-700 text-xs font-medium disabled:opacity-50">
                        {postingId === e.id ? 'Posting…' : 'Add to Salary'}
                      </button>
                    )}
                  </td>
                )}
              </tr>
              {openRow === e.id && (
                <tr>
                  <td colSpan={canManage ? 8 : 7} className="px-4 pb-4 bg-slate-50/60">
                    {e.managerActionAt && <p className="text-xs text-slate-500 mb-2">Manager ({e.managerActionByName || '—'}): <b>{e.managerDecision}</b> on {new Date(e.managerActionAt).toLocaleDateString('en-IN')}{e.managerComment ? ` — "${e.managerComment}"` : ''}</p>}
                    {e.reimbursedInSlipId && <p className="text-xs text-green-700 mb-2">Posted to the {e.reimbursedInMonth || e.payrollMonth} salary slip on {new Date(e.reimbursedAt).toLocaleDateString('en-IN')}{e.reimbursedInMonth ? ` (rolled forward — ${e.payrollMonth}'s salary was already paid)` : ''}{e.reimbursedVoucherNumber ? ` · booked as ${e.reimbursedVoucherNumber}` : ''}.</p>}
                    <AttachmentPanel entityType="hr_expense" entityId={e.id} editable={false} label="Attachments" hint="No attachment." />
                  </td>
                </tr>
              )}
            </React.Fragment>))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={canManage ? 8 : 7} className="text-center py-8 text-slate-400">
                  No expense claims found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
