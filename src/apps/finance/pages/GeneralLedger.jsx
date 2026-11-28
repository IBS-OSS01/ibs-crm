import { DateRange, periodPresets } from '../components/FinanceUI.jsx'
import React, { useState, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useFinanceData } from '../hooks/useFinanceData.js'
import { useVoucherModal } from '../components/useVoucherModal.jsx'
import { companyLabel } from '../../../lib/companyNames'

const SOURCE_LABELS = {
  invoice: '🧾 Sales Invoice', receipt: '💰 Receipt', payment: '💸 Payment', expense: '📤 Expense', payable: '🧾 Payable', manual: '📝 Journal',
  purchase: '🛒 Purchase', credit_note: '↩️ Credit Note', debit_note: '↪️ Debit Note', contra: '🔁 Contra', opening: '🏁 Opening Balance', stock: '📦 Stock valuation',
}

export default function GeneralLedger() {
  // Deep-linkable from any other report: /finance/gl?account=1100&from=2025-04-01&to=2026-03-31&company=UIPL
  const [params] = useSearchParams()
  const [company, setCompany] = useState(params.get('company') || 'UIPL')
  const [accountCode, setAccountCode] = useState(params.get('account') || '')
  const [q, setQ] = useState('')
  const [period, setPeriod] = useState(() => {
    const qFrom = params.get('from'), qTo = params.get('to')
    if (qFrom || qTo) return { from: qFrom || '', to: qTo || '' }
    const p = periodPresets()[4]; return { from: p.from, to: p.to }     // this year
  })
  const dateFrom = period.from, dateTo = period.to

  const { raw, loading, allLines, reload } = useFinanceData()
  const { openKey, modal } = useVoucherModal({ raw, allLines, reload })

  const account = raw?.accounts.find(a => a.code === accountCode)

  const rows = useMemo(() => {
    if (!raw || !account) return []
    const filtered = allLines
      .filter(l => l.accountCode === accountCode && l.company === company)
      .filter(l => !dateFrom || (l.date || '') >= dateFrom)
      .filter(l => !dateTo || (l.date || '') <= dateTo)
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''))

    let running = 0
    const withRunning = filtered.map(l => {
      const delta = account.normalBalance === 'debit' ? (l.debit - l.credit) : (l.credit - l.debit)
      running += delta
      return { ...l, running }
    })
    // Search narrows which rows are shown, but the running balance above already reflects every line in the date range.
    return q ? withRunning.filter(l => `${l.sourceDocNumber || ''} ${l.description || ''} ${l.sourceType || ''}`.toLowerCase().includes(q.toLowerCase())) : withRunning
  }, [allLines, raw, account, accountCode, company, dateFrom, dateTo, q])

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>

  return (
    <div className="p-6 space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">General Ledger</h2>
        <p className="text-slate-500 text-sm">Every line that hit one account, in order, with a running balance.</p>
      </div>

      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex rounded-lg border border-slate-300 overflow-hidden text-sm">
          {['UIPL'].map(co => (
            <button key={co} onClick={() => setCompany(co)}
              className={`px-4 py-1.5 font-medium transition ${company === co ? (co === 'UIPL' ? 'bg-blue-600 text-white' : 'bg-purple-600 text-white') : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
              {companyLabel(co)}
            </button>
          ))}
        </div>
        <input
          list="gl-account-list"
          defaultValue={account ? `${account.code} — ${account.name}` : ''}
          onChange={e => {
            const hit = (raw?.accounts || []).find(a => `${a.code} — ${a.name}` === e.target.value)
            if (hit) setAccountCode(hit.code)
          }}
          placeholder="Choose an account — type to search..."
          className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-64" />
        <datalist id="gl-account-list">
          {(raw?.accounts || []).map(a => <option key={a.code} value={`${a.code} — ${a.name}`} />)}
        </datalist>
        <DateRange from={period.from} to={period.to} onChange={setPeriod} />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search this account — doc #, description, source..." className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-72" />
      </div>

      {(raw?.accounts || []).length === 0 ? (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-8 text-center text-slate-400">
          Seed the Chart of Accounts first (Finance → Chart of Accounts).
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider">
              <tr>
                <th className="text-left px-4 py-3">Date</th>
                <th className="text-left px-4 py-3">Source</th>
                <th className="text-left px-4 py-3">Doc #</th>
                <th className="text-left px-4 py-3">Description</th>
                <th className="text-right px-4 py-3">Debit</th>
                <th className="text-right px-4 py-3">Credit</th>
                <th className="text-right px-4 py-3">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, i) => (
                <tr key={i} onClick={() => openKey(`${r.sourceType}:${r.sourceId}`)} className="cursor-pointer hover:bg-blue-50/40" title="Open this document">
                  <td className="px-4 py-3 text-slate-500">{r.date}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {SOURCE_LABELS[r.sourceType] || r.sourceType}
                    {r.companyInferred && <span className="ml-1.5 text-xs text-amber-600" title="This source document has no company field — defaulted to ${companyLabel('UIPL')}">⚠ company assumed</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-500 font-mono text-xs">{r.sourceDocNumber}</td>
                  <td className="px-4 py-3 text-slate-700">{r.description || '—'}</td>
                  <td className="px-4 py-3 text-right text-slate-700">{r.debit > 0 ? `₹${r.debit.toLocaleString('en-IN')}` : ''}</td>
                  <td className="px-4 py-3 text-right text-slate-700">{r.credit > 0 ? `₹${r.credit.toLocaleString('en-IN')}` : ''}</td>
                  <td className="px-4 py-3 text-right font-medium text-slate-800">₹{r.running.toLocaleString('en-IN')}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={7} className="text-center py-8 text-slate-400">{q ? 'No lines match your search.' : `No activity for this account in ${companyLabel(company)}${dateFrom || dateTo ? ' in this date range' : ''}.`}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {modal}
    </div>
  )
}
