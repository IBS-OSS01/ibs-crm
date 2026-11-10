/**
 * HR staff: data retention review (DPDP Act 2023, s.8(7): erase personal data once the purpose is served and no law requires keeping it).
 * Read-only. Lists employees who have left, the date their statutory retention period ends, and which are due for a decision.
 * Nothing is deleted from here; HR decides, and records needed for tax, PF, ESIC, gratuity or a pending dispute are kept.
 */
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { isUipl } from '../utils/org.js'

const HR = ['admin', 'hr_manager', 'general_manager']
export function retentionUntil(exitDate, years) { if (!exitDate) return ''; const d = new Date(exitDate); d.setFullYear(d.getFullYear() + Number(years)); return d.toISOString().slice(0, 10) }

export default function Retention() {
  const { userProfile } = useAuth()
  const ok = HR.includes(userProfile?.role)
  const [emps, setEmps] = useState(null)
  const [years, setYears] = useState(8)
  const [err, setErr] = useState('')
  useEffect(() => { if (ok) getDocs(collection(db, 'hr_employees')).then(s => { const l = []; s.forEach(d => l.push({ id: d.id, ...d.data() })); setEmps(l.filter(e => e.active === false && isUipl(e))) }).catch(e => setErr(e.message || 'Could not load')) }, [ok])
  const today = new Date().toISOString().slice(0, 10)
  const rows = useMemo(() => (emps || []).map(e => ({ e, until: retentionUntil(e.exitDate, years) })).sort((a, b) => String(a.until || '9999').localeCompare(String(b.until || '9999'))), [emps, years])
  if (!ok) return <div className="p-6 text-sm text-slate-600">Retention is managed by HR staff.</div>
  if (!emps) return <div className="p-6 text-sm text-slate-500">{err || 'Loading…'}</div>
  const due = rows.filter(r => r.until && r.until <= today).length
  return (
    <div className="p-4 max-w-4xl mx-auto space-y-3">
      <h2 className="text-lg font-bold text-slate-800">🗄️ Data retention review</h2>
      <p className="text-xs text-slate-500">Personal data should not be kept longer than needed. Payroll, PF, ESIC, TDS and gratuity records usually must be kept for several years after exit, so the default here is 8 years from the exit date. Confirm the period with your CA or lawyer. This page only lists; it never deletes. Keep anything tied to an open dispute, audit or claim.</p>
      {err && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-sm">{err}</div>}
      <label className="text-sm text-slate-600">Retention period after exit (years) <input type="number" min="1" max="30" value={years} onChange={e => setYears(Math.max(1, Math.min(30, Number(e.target.value) || 8)))} className="ml-2 w-20 px-2 py-1 border border-slate-300 rounded-lg" /></label>
      <div className={`p-3 rounded-xl text-sm ${due ? 'bg-amber-50 text-amber-800' : 'bg-green-50 text-green-700'}`}>{due ? `${due} former employee(s) are past the retention period. Review whether their records can be erased or anonymised.` : 'No former employee is past the retention period.'}</div>
      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {rows.length === 0 && <p className="p-4 text-sm text-slate-500">No former employees.</p>}
        {rows.map(({ e, until }) => (
          <div key={e.id} className="p-2 px-3 flex items-center gap-3 text-sm flex-wrap"><b className="flex-1 text-slate-800">{e.name}</b>
            <span className="text-xs text-slate-500">{e.exitDate ? `left ${e.exitDate}` : 'no exit date recorded'}</span>
            <span className="text-xs text-slate-500">{until ? `keep until ${until}` : '—'}</span>
            <span className={`px-2 py-0.5 rounded-full text-xs ${!until ? 'bg-slate-100 text-slate-500' : until <= today ? 'bg-amber-100 text-amber-700' : 'bg-green-100 text-green-700'}`}>{!until ? 'Add exit date' : until <= today ? 'Review' : 'Retain'}</span></div>))}
      </div>
    </div>
  )
}
