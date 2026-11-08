import React, { useState } from 'react'
import { doc, updateDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { getStartDate, getEndDate, getDateLabels, endDateBadge, todayStr } from '../utils/pipelineConfig.js'

const inp = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'

// Quick "update the dates" panel — used from the overdue alert and the deal card badge. Every change to the end date is
// logged on the deal (dateChanges) so a manager can see who moved it, when and why.
export default function DealDatesModal({ deal, mode, onClose, onSaved }) {
  const { user, userProfile } = useAuth()
  const labels = getDateLabels(mode)
  const [start, setStart] = useState(getStartDate(deal) || todayStr())
  const [end, setEnd] = useState(getEndDate(deal))
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const badge = endDateBadge(deal)
  const endChanged = end !== getEndDate(deal)

  const save = async () => {
    setError('')
    if (!end) { setError('Enter the new end date.'); return }
    if (start && end < start) { setError('The end date cannot be before the start date.'); return }
    setSaving(true)
    try {
      const now = new Date().toISOString()
      const patch = { identifiedDate: start, closingDate: end, updatedAt: now }
      if (endChanged) {
        patch.dateChanges = [
          ...(deal.dateChanges || []),
          { at: now, by: user?.uid || '', byName: userProfile?.name || userProfile?.email || '', from: getEndDate(deal), to: end, reason: reason.trim() },
        ]
      }
      await updateDoc(doc(db, 'crm_deals', deal.id), patch)
      onSaved({ ...deal, ...patch })
    } catch (e) { setError('Could not save: ' + e.message) }
    finally { setSaving(false) }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-800">Update dates</h2>
          <p className="text-xs text-slate-500 mt-0.5 truncate">{deal.title}</p>
          {badge?.tone === 'overdue' && (
            <p className="text-xs text-red-600 font-semibold mt-1">⚠ The end date ({getEndDate(deal)}) has passed — {badge.text.toLowerCase()}. Enter the new date, or move the deal to Won / Lost.</p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{labels.startShort} date</label>
            <input type="date" className={inp} value={start} onChange={e => setStart(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">{labels.endShort} date *</label>
            <input type="date" className={inp} value={end} min={start || undefined} onChange={e => setEnd(e.target.value)} />
          </div>
        </div>
        {endChanged && getEndDate(deal) && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Why is the date moving? (optional)</label>
            <input className={inp} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. customer extended the submission deadline" />
          </div>
        )}
        {(deal.dateChanges || []).length > 0 && (
          <p className="text-[11px] text-slate-400">
            End date moved {(deal.dateChanges || []).length}× — last: {deal.dateChanges[deal.dateChanges.length - 1].from || '—'} → {deal.dateChanges[deal.dateChanges.length - 1].to}
            {deal.dateChanges[deal.dateChanges.length - 1].byName ? ` by ${deal.dateChanges[deal.dateChanges.length - 1].byName}` : ''}
          </p>
        )}
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
          <button onClick={save} disabled={saving} className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium disabled:opacity-50">
            {saving ? 'Saving…' : 'Save dates'}
          </button>
        </div>
      </div>
    </div>
  )
}
