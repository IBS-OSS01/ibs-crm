import { isUipl } from '../utils/org.js'
import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { collection, getDocs, getDoc, addDoc, doc, updateDoc, query, where, getCachedSnap } from '../../../lib/cachedFirestore'
import { computeStatutory, computePT, computeTds, fyStartYear, mergeStatutory, slipGross, slipReimbursement } from '../utils/statutory.js'
import { addExpenseToSalary } from '../utils/expenseReimbursement.js'
import { eligibleForBankFile, buildBankTransferRows } from '../utils/bankTransfer.js'
import { currentFY, flexiDeclId, buildMonthlyEarnings, hasFlexiStructure } from '../utils/flexiBenefits.js'
import { downloadCsv } from '../../finance/utils/exportUtils.js'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'

const STATUS_BADGE = {
  paid:    { label: slip => `✓ Paid ${slip.paidOn || ''}`,            cls: 'bg-green-100 text-green-700' },
  sent:    { label: () => '↗ Sent to bank',                           cls: 'bg-blue-100 text-blue-700' },
  failed:  { label: slip => `✕ Failed${slip.failReason ? ` — ${slip.failReason}` : ''}`, cls: 'bg-red-100 text-red-700' },
  pending: { label: () => 'Pending',                                  cls: 'bg-amber-100 text-amber-700' },
}

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
const HR_STAFF = ['admin', 'hr_manager', 'general_manager']

export default function Salary() {
  const { user, userProfile } = useAuth()
  const navigate = useNavigate()
  const isAdmin = userProfile?.role === 'admin'
  const canManage = HR_STAFF.includes(userProfile?.role)

  const today = new Date()
  const [selYear, setSelYear] = useState(today.getFullYear())
  const [selMonth, setSelMonth] = useState(today.getMonth())
  const [employees, setEmployees] = useState([])
  const [slips, setSlips] = useState([])
  const [advances, setAdvances] = useState([])
  const [postedVoucher, setPostedVoucher] = useState(null)
  const [statutory, setStatutory] = useState(mergeStatutory())
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [reimbByEmp, setReimbByEmp] = useState({})
  const [reimbBusy, setReimbBusy] = useState('')
  const [bankAccounts, setBankAccounts] = useState([])
  const [bankFileOpen, setBankFileOpen] = useState(false)
  const [fromAccountId, setFromAccountId] = useState('')
  const [bankFileBusy, setBankFileBusy] = useState(false)

  const monthKey = `${selYear}-${String(selMonth + 1).padStart(2, '0')}`

  useEffect(() => {
    getDocs(collection(db, 'hr_employees')).then(snap => {
      const data = []; snap.forEach(d => data.push({ id: d.id, ...d.data() }))
      setEmployees(data.filter(e => e.active !== false && isUipl(e)))
    })
    getDoc(doc(db, 'company_settings', 'UIPL')).then(d => setStatutory(mergeStatutory(d.exists() ? d.data().statutory : null))).catch(() => {})
    getDocs(collection(db, 'hr_advances')).then(snap => {
      const data = []; snap.forEach(d => data.push({ id: d.id, ...d.data() }))
      setAdvances(data)
    })
    getCachedSnap('finance_bank_accounts').then(snap => {
      const data = []; snap.forEach(d => data.push({ id: d.id, ...d.data() }))
      const live = data.filter(a => a.type === 'bank' && a.active !== false && a.company === 'UIPL')
      setBankAccounts(live)
      if (live.length) setFromAccountId(live[0].id)
    }).catch(() => {})
  }, [])

  const employeesById = React.useMemo(() => Object.fromEntries(employees.map(e => [e.id, e])), [employees])

  const downloadBankFile = async () => {
    const fromAccount = bankAccounts.find(a => a.id === fromAccountId)
    const pending = slips.filter(s => s.status === 'pending')
    const eligible = pending.filter(s => eligibleForBankFile(employeesById[s.employeeId]))
    const skipped = pending.length - eligible.length
    if (!eligible.length) { setError('No pending salaries have complete bank details to include in the file.'); return }
    setBankFileBusy(true); setError(''); setSuccess('')
    try {
      const rows = buildBankTransferRows(eligible, employeesById)
      downloadCsv(`Bank-Transfer-${monthKey}${fromAccount ? '-' + fromAccount.name.replace(/\s+/g, '_') : ''}`, rows)
      const sentOn = new Date().toISOString()
      await Promise.all(eligible.map(s => updateDoc(doc(db, 'hr_salary_slips', s.id), { status: 'sent', sentOn, bankFileAccountId: fromAccountId })))
      setSlips(prev => prev.map(s => eligible.some(e => e.id === s.id) ? { ...s, status: 'sent', sentOn, bankFileAccountId: fromAccountId } : s))
      setSuccess(`Bank file downloaded for ${eligible.length} employee(s).` + (skipped ? ` ${skipped} skipped — missing or unverified bank details.` : ''))
      setBankFileOpen(false)
    } catch (err) { setError('Error: ' + err.message) }
    finally { setBankFileBusy(false) }
  }

  const markFailed = async (slip) => {
    const reason = window.prompt(`Why did ${slip.employeeName}'s payment fail? (optional)`, '') || ''
    try {
      await updateDoc(doc(db, 'hr_salary_slips', slip.id), { status: 'failed', failReason: reason, updatedAt: new Date().toISOString() })
      setSlips(prev => prev.map(s => s.id === slip.id ? { ...s, status: 'failed', failReason: reason } : s))
    } catch (err) { setError('Error: ' + err.message) }
  }

  const retrySlip = async (slip) => {
    try {
      await updateDoc(doc(db, 'hr_salary_slips', slip.id), { status: 'pending', failReason: '', sentOn: '', updatedAt: new Date().toISOString() })
      setSlips(prev => prev.map(s => s.id === slip.id ? { ...s, status: 'pending', failReason: '', sentOn: '' } : s))
    } catch (err) { setError('Error: ' + err.message) }
  }

  useEffect(() => { loadSlips() }, [monthKey])

  const loadSlips = async () => {
    setLoading(true); setError('')
    try {
      const q = query(collection(db, 'hr_salary_slips'), where('month', '==', monthKey))
      const snap = await getDocs(q)
      const data = []; snap.forEach(d => data.push({ id: d.id, ...d.data() }))
      setSlips(data)
      // Has this month already been posted to the books? If so, disable "Post to books" to avoid a duplicate posting.
      // Older months were booked by hand as a plain journal entry before this button existed — a journal dated in this
      // month whose memo mentions "salary" counts as posted too, not just this app's own payroll voucher.
      const vq = query(collection(db, 'finance_vouchers'), where('voucherType', '==', 'payroll'), where('month', '==', monthKey))
      const vsnap = await getDocs(vq)
      let posted = null
      vsnap.forEach(d => { const v = { id: d.id, ...d.data() }; if (v.status !== 'cancelled') posted = v })
      if (!posted) {
        const jq = query(collection(db, 'finance_journal_entries'), where('date', '>=', `${monthKey}-01`), where('date', '<=', `${monthKey}-31`))
        const jsnap = await getDocs(jq)
        jsnap.forEach(d => {
          if (posted) return
          const j = d.data()
          if (j.status !== 'cancelled' && /salary/i.test(j.memo || '')) posted = { id: d.id, voucherNumber: j.reference || 'journal entry' }
        })
      }
      setPostedVoucher(posted)
      // Approved expense claims waiting to be added to this month's salary
      const rq = query(collection(db, 'hr_expenses'), where('status', '==', 'approved'), where('payrollMonth', '==', monthKey))
      const rsnap = await getDocs(rq)
      const byEmp = {}
      rsnap.forEach(d => { const x = { id: d.id, ...d.data() }; (byEmp[x.employeeId] ||= []).push(x) })
      setReimbByEmp(byEmp)
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }

  const postReimbursements = async (slip) => {
    const claims = reimbByEmp[slip.employeeId] || []
    if (!claims.length || !canManage) return
    setReimbBusy(slip.employeeId); setError(''); setSuccess('')
    try {
      let total = 0, rolled = 0
      for (const exp of claims) { const r = await addExpenseToSalary(exp, user, userProfile); total += Number(exp.amount) || 0; if (r.rolledOver) rolled++ }
      await loadSlips()
      setSuccess(`Added ₹${total.toLocaleString('en-IN')} reimbursement(s) to ${slip.employeeName}'s salary.` +
        (rolled ? ` ${rolled} of them rolled forward to next month — ${monthKey}'s salary was already paid.` : ` (${MONTHS[selMonth]} ${selYear})`))
    } catch (err) { setError('Error: ' + err.message) }
    finally { setReimbBusy('') }
  }

  const generatePayroll = async () => {
    if (!isAdmin) return
    const existing = new Set(slips.map(s => s.employeeId))
    const toCreate = employees.filter(e => !existing.has(e.id))
    if (toCreate.length === 0) { setSuccess('All employees already have slips for this month.'); return }
    setGenerating(true); setError(''); setSuccess('')
    try {
      const newSlips = []
      const fyFrom = `${fyStartYear(monthKey)}-04`
      const allSlips = []; (await getDocs(collection(db, 'hr_salary_slips'))).forEach(d => allSlips.push({ id: d.id, ...d.data() }))
      const fy = currentFY(new Date(monthKey + '-01'))
      const flexiEmpIds = toCreate.filter(hasFlexiStructure).map(e => e.id)
      const flexiDecls = {}
      for (const empId of flexiEmpIds) {
        try { const d = await getDoc(doc(db, 'hr_flexi_declarations', flexiDeclId(empId, fy))); if (d.exists()) flexiDecls[empId] = d.data() } catch { /* no declaration yet — falls back to flat gross */ }
      }
      for (const emp of toCreate) {
        // Approved advances scheduled for this month
        const empAdvances = advances.filter(a => a.employeeId === emp.id && a.status === 'approved' && a.deductFromMonth === monthKey)
        const totalAdvanceDeduct = empAdvances.reduce((s, a) => s + (Number(a.amount) || 0), 0)
        const st = computeStatutory({ emp, gross: emp.salary, s: statutory })
        const pt = computePT({ emp, gross: emp.salary, monthIndex: selMonth, s: statutory })
        const priorSlips = allSlips.filter(x => x.employeeId === emp.id && x.month >= fyFrom && x.month < monthKey)
        const tx = computeTds({ emp, gross: emp.salary, month: monthKey, priorSlips })
        const earnings = buildMonthlyEarnings(emp, flexiDecls[emp.id])
        const payload = {
          employeeId: emp.id,
          employeeName: emp.name || '',
          month: monthKey,
          baseSalary: Number(emp.salary) || 0,
          ...(earnings ? { earnings } : {}),
          deductions: 0,
          advancesDeducted: totalAdvanceDeduct,
          // PF / ESIC (employee share comes off the pay; employer share is a cost to the company)
          pfWage: st.pfWage, pfBase: st.pfBase, pfEmployee: st.pfEmployee, pfEmployerEps: st.pfEmployerEps, pfEmployerEpf: st.pfEmployerEpf, pfEdli: st.pfEdli, pfAdminBase: st.pfAdminBase,
          esicWage: st.esicWage, esicEmployee: st.esicEmployee, esicEmployer: st.esicEmployer, ncpDays: 0,
          ptEmployee: pt, tdsEmployee: tx.tds, ...(tx.projection ? { tdsRegime: tx.regime, tdsProjection: tx.projection } : {}),
          netSalary: Math.max((Number(emp.salary) || 0) - totalAdvanceDeduct - st.pfEmployee - st.esicEmployee - pt - tx.tds, 0),
          status: 'pending',
          createdAt: new Date().toISOString(),
          createdBy: user.uid,
        }
        const ref = await addDoc(collection(db, 'hr_salary_slips'), payload)
        newSlips.push({ id: ref.id, ...payload })
      }
      setSlips(prev => [...prev, ...newSlips])
      setSuccess(`Generated ${newSlips.length} salary slip(s).`)
    } catch (err) { setError('Error: ' + err.message) }
    finally { setGenerating(false) }
  }

  const openEdit = (slip) => {
    setEditingId(slip.id)
    setEditForm({ deductions: slip.deductions ?? 0, advancesDeducted: slip.advancesDeducted ?? 0, notes: slip.notes || '' })
  }

  const saveEdit = async (slip) => {
    setSaving(true)
    try {
      const deductions = Number(editForm.deductions) || 0
      const advancesDeducted = Number(editForm.advancesDeducted) || 0
      const netSalary = Math.max((slip.baseSalary || 0) - deductions - advancesDeducted - (slip.pfEmployee || 0) - (slip.esicEmployee || 0) - (slip.ptEmployee || 0) - (slip.tdsEmployee || 0), 0)
      const update = { deductions, advancesDeducted, netSalary, notes: editForm.notes, updatedAt: new Date().toISOString() }
      await updateDoc(doc(db, 'hr_salary_slips', slip.id), update)
      setSlips(prev => prev.map(s => s.id === slip.id ? { ...s, ...update } : s))
      setEditingId(null)
    } catch (err) { setError('Error: ' + err.message) }
    finally { setSaving(false) }
  }

  const markPaid = async (slip) => {
    if (!window.confirm(`Mark ${slip.employeeName}'s salary as paid?`)) return
    try {
      await updateDoc(doc(db, 'hr_salary_slips', slip.id), { status: 'paid', paidOn: new Date().toISOString().slice(0, 10), updatedAt: new Date().toISOString() })
      setSlips(prev => prev.map(s => s.id === slip.id ? { ...s, status: 'paid', paidOn: new Date().toISOString().slice(0, 10) } : s))
    } catch (err) { setError('Error: ' + err.message) }
  }

  const totalNet = slips.reduce((s, sl) => s + (Number(sl.netSalary) || 0), 0)
  const paidCount = slips.filter(s => s.status === 'paid').length

  const years = [today.getFullYear(), today.getFullYear() - 1]

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Salary / Payroll</h2>
          <p className="text-slate-500 text-sm">{paidCount} of {slips.length} paid for {MONTHS[selMonth]} {selYear}</p>
        </div>
        <div className="flex gap-2">
          <select value={selMonth} onChange={e => setSelMonth(Number(e.target.value))}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            {MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}
          </select>
          <select value={selYear} onChange={e => setSelYear(Number(e.target.value))}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          {isAdmin && (<>
            <button onClick={() => navigate('/finance/payroll/post')} disabled={!!postedVoucher}
              title={postedVoucher ? `Already posted as ${postedVoucher.voucherNumber} — cancel that voucher in the Day Book to redo it` : ''}
              className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white">
              {postedVoucher ? `✓ Posted (${postedVoucher.voucherNumber})` : 'Post to books'}
            </button>
            <button onClick={() => navigate('/finance/payroll/paid')} disabled={slips.length > 0 && paidCount === slips.length}
              title={slips.length > 0 && paidCount === slips.length ? 'Everyone is already marked paid for this month.' : ''}
              className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white">Confirm payments</button>
          </>)}
          {isAdmin && bankAccounts.length > 0 && (
            <button onClick={() => setBankFileOpen(o => !o)} disabled={!slips.some(s => s.status === 'pending')}
              title={!slips.some(s => s.status === 'pending') ? 'No pending salaries to pay for this month.' : ''}
              className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-white">
              🏦 Bank File
            </button>
          )}
          {isAdmin && (
            <button onClick={generatePayroll} disabled={generating}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition disabled:opacity-50">
              {generating ? 'Generating...' : '⚡ Generate Payroll'}
            </button>
          )}
        </div>
      </div>

      {bankFileOpen && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 flex items-center gap-3 flex-wrap">
          <label className="text-sm text-slate-600">Pay from</label>
          <select value={fromAccountId} onChange={e => setFromAccountId(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            {bankAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <button onClick={downloadBankFile} disabled={bankFileBusy}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">
            {bankFileBusy ? 'Preparing…' : '⬇ Download CSV & mark sent'}
          </button>
          <button onClick={() => setBankFileOpen(false)} className="px-3 py-2 text-slate-500 hover:text-slate-700 text-sm">Cancel</button>
          <p className="w-full text-xs text-slate-400">
            Generic NEFT/RTGS bulk-upload CSV (beneficiary, account, IFSC, amount, narration) — paste into your bank's own bulk-payment template.
            Only pending salaries with complete, verified bank details are included.
          </p>
        </div>
      )}

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
      {success && <div className="p-3 bg-green-50 border border-green-200 rounded-lg text-green-700 text-sm">✅ {success}</div>}

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 text-center">
          <p className="text-2xl font-bold text-slate-900 tracking-tight">₹{totalNet.toLocaleString('en-IN')}</p>
          <p className="text-xs text-slate-500 mt-1">Total Payroll ({MONTHS[selMonth]})</p>
        </div>
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 text-center">
          <p className="text-2xl font-bold text-green-600">{paidCount}</p>
          <p className="text-xs text-slate-500 mt-1">Paid</p>
        </div>
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 text-center">
          <p className="text-2xl font-bold text-blue-600">{slips.filter(s => s.status === 'sent').length}</p>
          <p className="text-xs text-slate-500 mt-1">Sent to bank</p>
        </div>
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 text-center">
          <p className="text-2xl font-bold text-red-600">{slips.filter(s => s.status === 'failed').length}</p>
          <p className="text-xs text-slate-500 mt-1">Failed</p>
        </div>
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 text-center">
          <p className="text-2xl font-bold text-amber-600">{slips.filter(s => s.status !== 'paid' && s.status !== 'sent' && s.status !== 'failed').length}</p>
          <p className="text-xs text-slate-500 mt-1">Pending</p>
        </div>
      </div>

      {loading ? <div className="text-slate-400 text-sm">Loading...</div> : (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider">
              <tr>
                <th className="text-left px-4 py-3">Employee</th>
                <th className="text-right px-4 py-3">Base</th>
                <th className="text-right px-4 py-3" title="Expense reimbursement paid with salary (part of gross)">Reimb.</th>
                <th className="text-right px-4 py-3">PF</th>
                <th className="text-right px-4 py-3">ESIC</th>
                <th className="text-right px-4 py-3" title="Professional tax">PT</th>
                <th className="text-right px-4 py-3" title="Income-tax TDS on salary">TDS</th>
                <th className="text-right px-4 py-3">Deductions</th>
                <th className="text-right px-4 py-3">Advance</th>
                <th className="text-right px-4 py-3">Net Pay</th>
                <th className="text-center px-4 py-3">Status</th>
                {isAdmin && <th className="text-right px-4 py-3">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slips.map(slip => (
                <tr key={slip.id}>
                  <td className="px-4 py-3 font-medium text-slate-800">{slip.employeeName}</td>
                  <td className="px-4 py-3 text-right text-slate-600" title={Array.isArray(slip.earnings) ? `Gross ₹${slipGross(slip).toLocaleString('en-IN')}` : ''}>₹{(slip.baseSalary || 0).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3 text-right text-slate-600">
                    {slipReimbursement(slip) ? `₹${slipReimbursement(slip).toLocaleString('en-IN')}` : '—'}
                    {canManage && reimbByEmp[slip.employeeId]?.length > 0 && (
                      <button onClick={() => postReimbursements(slip)} disabled={reimbBusy === slip.employeeId}
                        title={`${reimbByEmp[slip.employeeId].length} approved claim(s) · ₹${reimbByEmp[slip.employeeId].reduce((s, x) => s + (Number(x.amount) || 0), 0).toLocaleString('en-IN')} — adds them to net pay`}
                        className="block ml-auto mt-0.5 text-[11px] text-blue-600 hover:text-blue-700 font-medium disabled:opacity-50">
                        {reimbBusy === slip.employeeId ? 'Adding…' : `+ Add (${reimbByEmp[slip.employeeId].length})`}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right text-slate-600" title={slip.pfEmployee ? `Employer also pays ₹${(slip.pfEmployerEps || 0) + (slip.pfEmployerEpf || 0)} + EDLI ₹${slip.pfEdli || 0}` : ''}>{slip.pfEmployee ? `₹${slip.pfEmployee.toLocaleString('en-IN')}` : '—'}</td>
                  <td className="px-4 py-3 text-right text-slate-600" title={slip.esicEmployer ? `Employer also pays ₹${slip.esicEmployer}` : ''}>{slip.esicEmployer ? `₹${(slip.esicEmployee || 0).toLocaleString('en-IN')}` : '—'}</td>
                  <td className="px-4 py-3 text-right text-slate-600">{slip.ptEmployee ? `₹${slip.ptEmployee.toLocaleString('en-IN')}` : '—'}</td>
                  <td className="px-4 py-3 text-right text-slate-600" title={slip.tdsProjection ? `${slip.tdsRegime} regime · projected income ₹${slip.tdsProjection.income.toLocaleString('en-IN')} · annual tax ₹${slip.tdsProjection.annualTax.toLocaleString('en-IN')} · already deducted ₹${slip.tdsProjection.alreadyDeducted.toLocaleString('en-IN')} · ${slip.tdsProjection.monthsLeft} month(s) left` : ''}>{(slip.tdsEmployee || slip.greythrReference?.tds) ? `₹${(slip.tdsEmployee || slip.greythrReference.tds).toLocaleString('en-IN')}` : '—'}</td>
                  <td className="px-4 py-3 text-right text-red-600">
                    {editingId === slip.id ? (
                      <input type="number" value={editForm.deductions} onChange={e => setEditForm(p => ({ ...p, deductions: e.target.value }))}
                        className="w-24 px-2 py-1 border rounded-lg text-xs text-right" />
                    ) : `₹${(slip.deductions || 0).toLocaleString('en-IN')}`}
                  </td>
                  <td className="px-4 py-3 text-right text-orange-600">
                    {editingId === slip.id ? (
                      <input type="number" value={editForm.advancesDeducted} onChange={e => setEditForm(p => ({ ...p, advancesDeducted: e.target.value }))}
                        className="w-24 px-2 py-1 border rounded-lg text-xs text-right" />
                    ) : `₹${(slip.advancesDeducted || 0).toLocaleString('en-IN')}`}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-slate-800">₹{(slip.netSalary || 0).toLocaleString('en-IN')}</td>
                  <td className="px-4 py-3 text-center">
                    <span className={`px-2 py-0.5 rounded-lg text-xs font-bold ${(STATUS_BADGE[slip.status] || STATUS_BADGE.pending).cls}`}>
                      {(STATUS_BADGE[slip.status] || STATUS_BADGE.pending).label(slip)}
                    </span>
                    {slip.status !== 'paid' && !eligibleForBankFile(employeesById[slip.employeeId]) && <span title="Missing or unverified bank account / IFSC — won't be included in the bank file" className="block mt-1 text-[10px] font-semibold text-red-600">⚠ No bank details</span>}
                    {slip.breakdownIncomplete && <span title="Net pay copied from greytHR; the line-by-line breakdown is not complete" className="block mt-1 text-[10px] font-semibold text-amber-700">Imported · breakdown incomplete</span>}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      {editingId === slip.id ? (
                        <>
                          <button onClick={() => saveEdit(slip)} disabled={saving} className="text-green-600 hover:text-green-700 font-medium text-xs">Save</button>
                          <button onClick={() => setEditingId(null)} className="text-slate-400 hover:text-slate-600 text-xs">Cancel</button>
                        </>
                      ) : (
                        <>
                          <button onClick={async () => { try { const { downloadPayslip } = await import('../utils/payslipPdf.js'); await downloadPayslip(slip, employees.find(e => e.id === slip.employeeId) || {}) } catch (e) { console.error(e); setError('Could not build the payslip PDF.') } }} className="text-slate-600 hover:text-slate-800 font-medium text-xs">⬇ PDF</button>
                          <button onClick={async () => { try { const { downloadTaxStatement } = await import('../utils/taxStatementPdf.js'); await downloadTaxStatement(slip, employees.find(e => e.id === slip.employeeId) || {}) } catch (e) { console.error(e); setError('Could not build the tax statement.') } }} className="text-slate-600 hover:text-slate-800 font-medium text-xs" title="Salary and tax statement for this financial year">⬇ Tax</button>
                          {!slip.breakdownIncomplete && <button onClick={() => openEdit(slip)} className="text-blue-600 hover:text-blue-700 font-medium text-xs">✏️ Edit</button>}
                          {slip.status !== 'paid' && (
                            <button onClick={() => markPaid(slip)} className="text-green-600 hover:text-green-700 font-medium text-xs">✔ Mark Paid</button>
                          )}
                          {slip.status === 'sent' && (
                            <button onClick={() => markFailed(slip)} className="text-red-600 hover:text-red-700 font-medium text-xs">✕ Mark Failed</button>
                          )}
                          {slip.status === 'failed' && (
                            <button onClick={() => retrySlip(slip)} className="text-slate-600 hover:text-slate-800 font-medium text-xs">↺ Retry</button>
                          )}
                        </>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {slips.length === 0 && (
                <tr><td colSpan={11} className="text-center py-8 text-slate-400">
                  No salary slips for {MONTHS[selMonth]} {selYear}.
                  {isAdmin && ' Click "Generate Payroll" to create them.'}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
