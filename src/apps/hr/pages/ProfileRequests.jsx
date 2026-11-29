// HR reviews what employees submitted from My Space → Profile before it ever touches their real record.
import React, { useEffect, useState } from 'react'
import { useAuth } from '../../../context/AuthContext'
import { listPending, approveRequest, rejectRequest } from '../utils/profileChangeRequests.js'

const fmtDate = (d) => { try { return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) } catch { return d || '—' } }

export default function ProfileRequests() {
  const { user, userProfile } = useAuth()
  const [rows, setRows] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [err, setErr] = useState('')

  const load = () => { listPending().then(setRows).catch(e => setErr(e.message)) }
  useEffect(() => { load() }, [])

  const approve = async (req) => {
    setBusyId(req.id); setErr('')
    try { await approveRequest(req, { user, profile: userProfile }); load() }
    catch (e) { setErr(e.message) } finally { setBusyId('') }
  }
  const reject = async (req) => {
    const note = window.prompt(`Reject ${req.employeeName}'s change request? Reason (optional):`)
    if (note === null) return
    setBusyId(req.id); setErr('')
    try { await rejectRequest(req, { user, profile: userProfile }, note); load() }
    catch (e) { setErr(e.message) } finally { setBusyId('') }
  }

  return (
    <div className="p-6 space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Profile change requests</h2>
        <p className="text-slate-500 text-sm">Personal-detail and tax-declaration edits employees submitted from My Space — nothing changes on their record until you approve it here.</p>
      </div>
      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{err}</div>}
      {rows === null ? <p className="text-sm text-slate-400">Loading…</p> : rows.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-8 text-center text-slate-400">Nothing waiting for review.</div>
      ) : (
        <div className="space-y-3">
          {rows.map(r => (
            <div key={r.id} className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                <div><p className="font-bold text-slate-800">{r.employeeName}</p><p className="text-xs text-slate-400">Submitted {fmtDate(r.requestedAt)}</p></div>
                <div className="flex gap-2">
                  <button onClick={() => approve(r)} disabled={busyId === r.id} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium rounded-lg disabled:opacity-50">✓ Approve all</button>
                  <button onClick={() => reject(r)} disabled={busyId === r.id} className="px-3 py-1.5 bg-white border border-red-300 text-red-600 hover:bg-red-50 text-xs font-medium rounded-lg disabled:opacity-50">✕ Reject</button>
                </div>
              </div>
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-400 uppercase"><tr><th className="text-left py-1">Field</th><th className="text-left py-1">Current</th><th className="text-left py-1">Requested</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(r.fields).map(([k, v]) => (
                    <tr key={k}><td className="py-1.5 text-slate-600">{v.label || k}</td><td className="py-1.5 text-slate-400">{String(v.old || '—')}</td><td className="py-1.5 font-medium text-slate-800">{String(v.new || '—')}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
