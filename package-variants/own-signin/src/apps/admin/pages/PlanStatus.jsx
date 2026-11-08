import React, { useEffect, useState } from 'react'
import { collection, getCountFromServer } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'

// Cloudflare free-plan limits relevant to this app (Workers + D1). Keep in sync if Cloudflare changes them.
const LIMITS = [
  { key: 'requests', label: 'Worker requests', limit: '100,000 / day' },
  { key: 'reads', label: 'Database rows read (D1)', limit: '5 million / day' },
  { key: 'writes', label: 'Database rows written (D1)', limit: '100,000 / day' },
  { key: 'storage', label: 'Database storage (D1)', limit: '5 GB total' },
  { key: 'cpu', label: 'CPU time per request (Worker)', limit: '10 ms (paid plan: 30 s)' },
  { key: 'assets', label: 'Website files (static assets)', limit: 'Free, unlimited requests' },
]

// Collections counted to give a rough sense of how much data has piled up (one cheap query each).
const COLLECTIONS = [
  { key: 'users', label: 'Users' },
  { key: 'crm_customers', label: 'Customers' },
  { key: 'crm_sites', label: 'Sites' },
  { key: 'crm_orders', label: 'Orders' },
  { key: 'crm_deals', label: 'Pipeline deals' },
  { key: 'hr_employees', label: 'HR employees' },
  { key: 'finance_expenses', label: 'Finance expenses' },
]

export default function PlanStatus() {
  const [counts, setCounts] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const run = async () => {
      try {
        const results = {}
        for (const c of COLLECTIONS) {
          const snap = await getCountFromServer(collection(db, c.key))
          results[c.key] = snap.data().count
        }
        setCounts(results)
      } catch (err) {
        setError('Could not load record counts: ' + err.message)
      } finally {
        setLoading(false)
      }
    }
    run()
  }, [])

  const totalRecords = counts ? Object.values(counts).reduce((a, b) => a + b, 0) : null

  return (
    <div className="p-6 space-y-5 max-w-4xl">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Plan &amp; Usage</h2>
        <p className="text-slate-500 text-sm">This app runs on Cloudflare Workers and D1. The free plan is enough for a small team.</p>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-800">
        <p className="font-bold mb-1">⚠️ Why this matters</p>
        <p>
          Cloudflare's free plan has daily limits. The app cannot read your usage itself — Cloudflare shows it in the dashboard
          (Workers &amp; Pages → this Worker → Metrics, and Storage &amp; Databases → D1). Check it occasionally, especially after a big
          import. If the Worker ever reports "exceeded CPU time" when people sign in, the paid Workers plan (about $5 / month) removes that limit.
        </p>
        <a
          href="https://dash.cloudflare.com/"
          target="_blank" rel="noreferrer"
          className="inline-block mt-3 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg transition"
        >
          🔗 Open the Cloudflare dashboard
        </a>
      </div>

      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100">
          <h3 className="font-bold text-slate-800 text-sm">Free plan limits</h3>
        </div>
        <table className="w-full text-sm">
          <tbody className="divide-y divide-slate-100">
            {LIMITS.map(l => (
              <tr key={l.key}>
                <td className="px-4 py-2 text-slate-600">{l.label}</td>
                <td className="px-4 py-2 text-right font-medium text-slate-800">{l.limit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-800 text-sm">Records stored right now</h3>
          {totalRecords !== null && <span className="text-xs text-slate-400">{totalRecords.toLocaleString()} total</span>}
        </div>
        {error && <div className="p-3 text-xs text-red-600">{error}</div>}
        {loading ? (
          <div className="p-4 text-sm text-slate-400">Loading...</div>
        ) : (
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {COLLECTIONS.map(c => (
                <tr key={c.key}>
                  <td className="px-4 py-2 text-slate-600">{c.label}</td>
                  <td className="px-4 py-2 text-right font-medium text-slate-800">{(counts?.[c.key] ?? 0).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="px-4 py-2 text-xs text-slate-400 border-t border-slate-100">
          Record counts are a rough size signal, not a quota measurement — the real numbers are in the Cloudflare dashboard.
        </p>
      </div>

      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-600">
        <p className="font-bold text-slate-800 mb-2">Staying on the free plan</p>
        <ul className="list-disc list-inside space-y-1">
          <li>The app downloads each list once and afterwards asks only for what changed, so a normal working day stays far below the limits.</li>
          <li>A page that loads thousands of rows at once should be changed to paginate or filter — that is the fastest way to use up the daily read allowance.</li>
          <li>Old or closed records (lost opportunities, very old orders) can be archived or deleted now and then to stay well under the 5 GB database size.</li>
          <li>Back the database up regularly: <code>npx wrangler d1 export ibs-data --remote --output=backup.sql</code> (from the <code>cloudflare</code> folder).</li>
        </ul>
      </div>
    </div>
  )
}
