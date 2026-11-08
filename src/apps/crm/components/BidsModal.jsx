import React, { useMemo, useState } from 'react'
import { doc, updateDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { BID_RANKS, normalizeBids, cleanBids, validateBids, gapToL1Pct, ourRank } from '../utils/pipelineConfig.js'

const inp = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'

// Tender result sheet: who bid what. L1 = lowest price, L2 = next lowest, … up to L4. One rank can be marked as OUR bid.
// Saved straight onto the deal as `bids: [{ rank, bidder, price, isOurs }]`.
export default function BidsModal({ deal, onClose, onDealUpdate, competitorNames = [] }) {
  const [rows, setRows] = useState(() => normalizeBids(deal.bids).map(b => ({ ...b, price: b.price ?? '' })))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const warnings = useMemo(() => validateBids(rows), [rows])
  const gap = useMemo(() => gapToL1Pct(rows.map(r => ({ ...r, price: r.price === '' ? null : Number(r.price) }))), [rows])
  const mine = ourRank(rows)

  const set = (rank, patch) => setRows(prev => prev.map(r => r.rank === rank ? { ...r, ...patch } : r))
  // Only one row can be ours
  const markOurs = (rank, on) => setRows(prev => prev.map(r => ({ ...r, isOurs: on && r.rank === rank })))

  const save = async () => {
    setSaving(true); setError('')
    try {
      const bids = cleanBids(rows)
      await updateDoc(doc(db, 'crm_deals', deal.id), { bids, updatedAt: new Date().toISOString() })
      onDealUpdate({ ...deal, bids })
      onClose()
    } catch (e) { setError('Could not save: ' + e.message) }
    finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="flex-1 bg-black/30" onClick={onClose} />
      <div className="w-full max-w-lg bg-white shadow-2xl flex flex-col h-full">
        <div className="p-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-800">🏷 Bid prices — L1 to L4</h2>
            <p className="text-xs text-slate-500 truncate mt-0.5">{deal.title}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">×</button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          <p className="text-xs text-slate-500">
            L1 is the <b>lowest</b> price, L2 the next lowest, and so on. Enter the bidder's name and price for each rank and tick
            <b> This is us</b> on our own bid.
          </p>

          {rows.map(r => (
            <div key={r.rank} className={`rounded-lg border p-3 ${r.isOurs ? 'border-indigo-300 bg-indigo-50/50' : 'border-slate-200'}`}>
              <div className="flex items-center gap-2 mb-2">
                <span className={`text-xs font-bold px-2 py-0.5 rounded-lg ${r.rank === 'L1' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}`}>{r.rank}</span>
                <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
                  <input type="checkbox" checked={r.isOurs} onChange={e => markOurs(r.rank, e.target.checked)} />
                  This is us
                </label>
              </div>
              <div className="grid grid-cols-5 gap-2">
                <div className="col-span-3">
                  <label className="block text-[11px] text-slate-500 mb-0.5">Bidder / competitor</label>
                  <input className={inp} list="bid-competitors" value={r.bidder} placeholder="Company name"
                    onChange={e => set(r.rank, { bidder: e.target.value })} />
                </div>
                <div className="col-span-2">
                  <label className="block text-[11px] text-slate-500 mb-0.5">Price ({deal.currency || 'INR'})</label>
                  <input className={inp} inputMode="decimal" value={r.price} placeholder="0"
                    onChange={e => set(r.rank, { price: e.target.value })} />
                </div>
              </div>
            </div>
          ))}
          <datalist id="bid-competitors">
            {[...new Set(competitorNames.filter(Boolean))].map(n => <option key={n} value={n} />)}
          </datalist>

          {mine && (
            <p className="text-sm text-indigo-700 font-medium">
              We are {mine}{gap != null && gap > 0 ? ` — ${gap}% above L1` : gap === 0 ? ' — lowest bidder' : ''}
            </p>
          )}
          {warnings.length > 0 && (
            <ul className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2 space-y-0.5 list-disc list-inside">
              {warnings.map(w => <li key={w}>{w}</li>)}
            </ul>
          )}
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>

        <div className="p-4 border-t border-slate-200 flex gap-2 justify-end">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
          <button onClick={save} disabled={saving} className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium disabled:opacity-50">
            {saving ? 'Saving…' : 'Save bids'}
          </button>
        </div>
      </div>
    </div>
  )
}

export { BID_RANKS }
