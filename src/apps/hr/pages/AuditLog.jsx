/**
 * HR audit log (admin only): who read, changed or un-masked personal data, and when.
 * Rows are written by the Worker itself (field names only, never values) and cannot be edited or deleted through the API.
 */
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'

const ACTION_LABEL = { create: 'Created', update: 'Changed', delete: 'Deleted', 'read-list': 'Viewed list', read: 'Viewed record', reveal: 'Un-masked' }
const ACTION_CLS = { create: 'bg-green-100 text-green-700', update: 'bg-amber-100 text-amber-700', delete: 'bg-red-100 text-red-700', 'read-list': 'bg-slate-100 text-slate-600', read: 'bg-blue-100 text-blue-700', reveal: 'bg-purple-100 text-purple-700' }
const COL_LABEL = { hr_employees: 'Employee', hr_salary_slips: 'Salary slip', hr_salary_revisions: 'Salary revision', hr_advances: 'Advance', hr_leaves: 'Leave', hr_attendance: 'Attendance', hr_expenses: 'Expense' }
const fmt = (iso) => { try { return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) } catch { return iso || '' } }

export default function AuditLog() {
  const { userProfile } = useAuth()
  const [rows, setRows] = useState(null)
  const [emps, setEmps] = useState({})
  const [err, setErr] = useState('')
  const [q, setQ] = useState('')
  const [action, setAction] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [limit, setLimit] = useState(200)

  useEffect(() => {
    if (userProfile?.role !== 'admin') return
    ;(async () => {
      try {
        const [a, e] = await Promise.all([getDocs(collection(db, 'hr_audit_log')), getDocs(collection(db, 'hr_employees'))])
        const list = []; a.forEach(d => { const x = d.data(); list.push({ ...x, rowId: d.id, emp: x.emp || (x.col === 'hr_employees' ? x.id : undefined) }) })
        const m = {}; e.forEach(d => { m[d.id] = d.data().name || d.data().fullName || d.id })
        list.sort((x, y) => String(y.at).localeCompare(String(x.at)))
        setEmps(m); setRows(list)
      } catch (ex) { setErr(ex.message || 'Could not load the audit log') }
    })()
  }, [userProfile?.role])

  const shown = useMemo(() => (rows || []).filter(r => {
    if (action !== 'all' && r.action !== action) return false
    if (from && String(r.at).slice(0, 10) < from) return false
    if (to && String(r.at).slice(0, 10) > to) return false
    if (q.trim()) {
      const s = q.toLowerCase()
      const hay = `${r.email || ''} ${r.uid || ''} ${r.role || ''} ${emps[r.emp] || ''} ${r.col || ''} ${(r.keys || []).join(' ')}`.toLowerCase()
      if (!hay.includes(s)) return false
    }
    return true
  }), [rows, action, from, to, q, emps])

  const exportCsv = () => {
    const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = [['When', 'By', 'Role', 'Action', 'Record type', 'Employee', 'Fields'].map(esc).join(',')]
    shown.forEach(r => lines.push([r.at, r.email || r.uid, r.role, ACTION_LABEL[r.action] || r.action, COL_LABEL[r.col] || r.col, emps[r.emp] || r.emp || '', (r.keys || []).join('; ')].map(esc).join(',')))
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = `hr-audit-log-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url)
  }

  if (userProfile?.role !== 'admin') return <div className="p-6 text-sm text-slate-500">The audit log is visible to administrators only.</div>
  const inp = 'px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'
  return (
    <div className="p-4 max-w-6xl mx-auto">
      <h2 className="text-lg font-bold text-slate-800">🛡️ HR audit log</h2>
      <p className="text-xs text-slate-500 mb-3">Every change to HR data, every time HR staff open pay or personal records, and every time an ID or bank number is un-masked. Values are never stored here, only which fields were touched. Entries cannot be edited or deleted.</p>
      <div className="flex flex-wrap gap-2 mb-3">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search person, employee, field…" className={inp + ' flex-1 min-w-[200px]'} />
        <select value={action} onChange={e => setAction(e.target.value)} className={inp}>
          <option value="all">All actions</option>
          {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input type="date" value={from} onChange={e => setFrom(e.target.value)} className={inp} title="From" />
        <input type="date" value={to} onChange={e => setTo(e.target.value)} className={inp} title="To" />
        <button onClick={exportCsv} disabled={!shown.length} className="px-3 py-2 rounded-xl bg-slate-800 text-white text-sm disabled:opacity-40">⬇ CSV</button>
      </div>
      {err && <div className="p-3 mb-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      {!rows && !err && <div className="p-6 text-sm text-slate-500">Loading…</div>}
      {rows && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="text-left p-2">When</th><th className="text-left p-2">By</th><th className="text-left p-2">Action</th><th className="text-left p-2">Record</th><th className="text-left p-2">Employee</th><th className="text-left p-2">Fields</th></tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map(r => (
                <tr key={r.rowId} className="border-t border-slate-100 align-top">
                  <td className="p-2 whitespace-nowrap text-slate-600">{fmt(r.at)}</td>
                  <td className="p-2">{r.email || r.uid}<div className="text-xs text-slate-400">{r.role}</div></td>
                  <td className="p-2"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${ACTION_CLS[r.action] || 'bg-slate-100'}`}>{ACTION_LABEL[r.action] || r.action}</span></td>
                  <td className="p-2">{COL_LABEL[r.col] || r.col}</td>
                  <td className="p-2">{emps[r.emp] || (r.emp ? r.emp : '—')}</td>
                  <td className="p-2 text-xs text-slate-500">{(r.keys || []).join(', ') || (r.n != null ? `${r.n} records` : '—')}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={6} className="p-6 text-center text-slate-400">No entries match.</td></tr>}
            </tbody>
          </table>
          <div className="p-2 text-xs text-slate-500 flex items-center gap-3">
            Showing {Math.min(limit, shown.length)} of {shown.length} ({rows.length} total)
            {shown.length > limit && <button onClick={() => setLimit(l => l + 300)} className="text-blue-600 hover:underline">Show more</button>}
          </div>
        </div>
      )}
    </div>
  )
}
