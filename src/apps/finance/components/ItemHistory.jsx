// Small "edit history" button shown beside an item's name — admin-only — that lists who changed what and when,
// pulled from inventory_item_audit regardless of whether the edit happened in Finance > Stock Items or
// Services > Items Catalog (both write to the same inventory_items doc and log through the same place).
import React, { useState } from 'react'
import { useAuth } from '../../../context/AuthContext'
import { listItemAudit, ITEM_FIELD_LABELS } from '../utils/itemAudit.js'

export default function ItemHistory({ itemId }) {
  const { userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState('')

  if (!isAdmin || !itemId) return null

  const toggle = async (e) => {
    e.stopPropagation()
    if (open) { setOpen(false); return }
    setOpen(true)
    if (rows === null) {
      setLoading(true); setErr('')
      try { setRows(await listItemAudit(itemId)) } catch (ex) { setErr(ex.message) } finally { setLoading(false) }
    }
  }

  return (
    <span className="relative inline-block" onClick={e => e.stopPropagation()}>
      <button type="button" onClick={toggle} title="Edit history (admin only)" className="ml-1.5 text-xs text-slate-400 hover:text-slate-600">🕘</button>
      {open && (
        <div className="absolute z-50 left-0 top-5 w-80 max-h-72 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lift p-3 text-xs">
          <div className="flex items-center justify-between mb-2">
            <p className="font-bold text-slate-700">Edit history</p>
            <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-slate-600">✕</button>
          </div>
          {loading && <p className="text-slate-400">Loading…</p>}
          {err && <p className="text-red-600">{err}</p>}
          {rows && rows.length === 0 && <p className="text-slate-400">No edits logged yet.</p>}
          {rows && rows.map(r => (
            <div key={r.id} className="py-1.5 border-t border-slate-100 first:border-0 first:pt-0">
              <p className="text-slate-500">{r.editedAt ? new Date(r.editedAt).toLocaleString('en-IN') : '—'} · <span className="font-medium text-slate-700">{r.editedByName || 'Unknown'}</span></p>
              {(r.changes || []).map((c, i) => (
                <p key={i} className="text-slate-600">
                  {ITEM_FIELD_LABELS[c.field] || c.field}: <span className="line-through text-slate-400">{String(c.from) || '—'}</span> → <span className="text-slate-800">{String(c.to) || '—'}</span>
                </p>
              ))}
            </div>
          ))}
        </div>
      )}
    </span>
  )
}
