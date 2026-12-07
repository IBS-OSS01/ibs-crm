// HR > Performance — admin/HR opens appraisal cycles; a manager (or HR) rates whoever reports up to them,
// anywhere in the chain, same hierarchy rule as Team Attendance. The employee's own self-rating and any 360
// peer feedback are filled in from My Space > Performance; this page is where the manager side happens.
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, doc, setDoc, addDoc, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { isUipl } from '../utils/org.js'
import { RATINGS, RATING_LABEL, appraisalStatus, STATUS_LABEL, STATUS_CLS, stars } from '../utils/performance.js'

const inp = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
const todayStr = () => new Date().toISOString().slice(0, 10)

export default function Performance() {
  const { user, userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'
  const isHR = isAdmin || ['hr_manager', 'general_manager'].includes(userProfile?.role)

  const [emps, setEmps] = useState({})
  const [cycles, setCycles] = useState([])
  const [cycleId, setCycleId] = useState('')
  const [appraisals, setAppraisals] = useState({})      // employeeId -> appraisal
  const [feedback, setFeedback] = useState({})           // employeeId -> [request]
  const [loading, setLoading] = useState(true)
  const [showNewCycle, setShowNewCycle] = useState(false)
  const [newCycle, setNewCycle] = useState({ name: '', startDate: todayStr(), endDate: '' })
  const [editRow, setEditRow] = useState(null)            // { e, rating, comments }
  const [requestRow, setRequestRow] = useState(null)       // { e, peerId }
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    getDocs(collection(db, 'hr_employees')).then(snap => {
      const m = {}; snap.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.active !== false && isUipl(x)) m[x.id] = x }); setEmps(m)
    })
    getDocs(collection(db, 'hr_appraisal_cycles')).then(snap => {
      const data = []; snap.forEach(d => data.push({ id: d.id, ...d.data() }))
      data.sort((a, b) => String(b.startDate || '').localeCompare(String(a.startDate || '')))
      setCycles(data)
      if (data.length) setCycleId(data.find(c => c.status === 'open')?.id || data[0].id)
    }).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!cycleId) return
    getDocs(query(collection(db, 'hr_appraisals'), where('cycleId', '==', cycleId))).then(snap => {
      const m = {}; snap.forEach(d => { const x = { id: d.id, ...d.data() }; m[x.employeeId] = x }); setAppraisals(m)
    })
    getDocs(query(collection(db, 'hr_feedback_requests'), where('cycleId', '==', cycleId))).then(snap => {
      const m = {}; snap.forEach(d => { const x = { id: d.id, ...d.data() }; (m[x.employeeId] ||= []).push(x) }); setFeedback(m)
    })
  }, [cycleId])

  const empByUserId = useMemo(() => { const m = {}; Object.values(emps).forEach(x => { if (x.userId) m[x.userId] = x }); return m }, [emps])
  const reportsUpTo = (e, uid, depth = 0) => {
    if (!e || !uid || depth > 15) return false
    if (e.managerUserId === uid) return true
    return reportsUpTo(empByUserId[e.managerUserId], uid, depth + 1)
  }
  const canRate = (e) => e && (isHR || reportsUpTo(e, user?.uid))
  const visible = useMemo(() => Object.values(emps).filter(canRate).sort((a, b) => (a.name || '').localeCompare(b.name || '')), [emps, isHR, user])

  const cycle = cycles.find(c => c.id === cycleId)
  const cycleOpen = cycle?.status !== 'closed'

  const createCycle = async (e) => {
    e.preventDefault(); if (!newCycle.name.trim()) return
    setSaving(true); setErr('')
    try {
      const ref = doc(collection(db, 'hr_appraisal_cycles'))
      const payload = { ...newCycle, status: 'open', createdBy: user.uid, createdAt: new Date().toISOString() }
      await setDoc(ref, payload)
      setCycles(prev => [{ id: ref.id, ...payload }, ...prev])
      setCycleId(ref.id); setShowNewCycle(false); setNewCycle({ name: '', startDate: todayStr(), endDate: '' })
    } catch (x) { setErr(x.message) }
    finally { setSaving(false) }
  }

  const closeCycle = async () => {
    if (!cycle || !window.confirm(`Close "${cycle.name}"? Managers and employees can no longer submit ratings for it.`)) return
    try { await setDoc(doc(db, 'hr_appraisal_cycles', cycle.id), { status: 'closed' }, { merge: true }); setCycles(prev => prev.map(c => c.id === cycle.id ? { ...c, status: 'closed' } : c)) }
    catch (x) { setErr(x.message) }
  }

  const openRate = (e) => { const a = appraisals[e.id]; setEditRow({ e, rating: a?.managerRating || 0, comments: a?.managerComments || '' }) }
  const saveRate = async () => {
    const { e, rating, comments } = editRow
    if (!rating) { setErr('Pick a rating.'); return }
    setSaving(true); setErr('')
    try {
      const id = `${cycleId}_${e.id}`
      const prev = appraisals[e.id] || {}
      const payload = { ...prev, cycleId, cycleName: cycle?.name || '', employeeId: e.id, employeeName: e.name || '', managerRating: rating, managerComments: comments.trim(), managerBy: user.uid, managerSubmittedAt: new Date().toISOString() }
      await setDoc(doc(db, 'hr_appraisals', id), payload, { merge: true })
      setAppraisals(prev2 => ({ ...prev2, [e.id]: { id, ...payload } }))
      setEditRow(null)
    } catch (x) { setErr(x.message) }
    finally { setSaving(false) }
  }

  const sendFeedbackRequest = async () => {
    const { e, peerId } = requestRow
    const peer = emps[peerId]
    if (!peer?.userId) { setErr('That colleague has no login linked yet — ask HR to link their account first.'); return }
    setSaving(true); setErr('')
    try {
      const payload = { cycleId, cycleName: cycle?.name || '', employeeId: e.id, employeeName: e.name || '', peerUserId: peer.userId, peerName: peer.name || '', status: 'pending', requestedBy: user.uid, requestedAt: new Date().toISOString() }
      const ref = await addDoc(collection(db, 'hr_feedback_requests'), payload)
      setFeedback(prev => ({ ...prev, [e.id]: [...(prev[e.id] || []), { id: ref.id, ...payload }] }))
      setRequestRow(null)
    } catch (x) { setErr(x.message) }
    finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Performance</h2>
          <p className="text-slate-500 text-sm">{isHR ? 'Everyone' : 'Your reporting chain'} · {cycle ? cycle.name : 'No cycle yet'}</p>
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          {cycles.length > 0 && (
            <select value={cycleId} onChange={e => setCycleId(e.target.value)} className={inp + ' w-auto'}>
              {cycles.map(c => <option key={c.id} value={c.id}>{c.name}{c.status === 'closed' ? ' (closed)' : ''}</option>)}
            </select>
          )}
          {isHR && cycle && cycleOpen && (
            <button onClick={closeCycle} className="px-3 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg">Close cycle</button>
          )}
          {isHR && (
            <button onClick={() => setShowNewCycle(o => !o)} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg">+ New Cycle</button>
          )}
        </div>
      </div>

      {err && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{err}</div>}

      {showNewCycle && (
        <form onSubmit={createCycle} className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 flex gap-3 flex-wrap items-end">
          <div><label className="block text-xs text-slate-500 mb-1">Cycle name</label><input className={inp} placeholder="e.g. H1 FY26" value={newCycle.name} onChange={e => setNewCycle(p => ({ ...p, name: e.target.value }))} required /></div>
          <div><label className="block text-xs text-slate-500 mb-1">Start</label><input type="date" className={inp} value={newCycle.startDate} onChange={e => setNewCycle(p => ({ ...p, startDate: e.target.value }))} /></div>
          <div><label className="block text-xs text-slate-500 mb-1">End</label><input type="date" className={inp} value={newCycle.endDate} onChange={e => setNewCycle(p => ({ ...p, endDate: e.target.value }))} /></div>
          <button type="submit" disabled={saving} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">Create</button>
        </form>
      )}

      {!cycle ? (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-8 text-center text-slate-400">
          No appraisal cycle yet. {isHR && 'Click "+ New Cycle" to start one.'}
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider">
              <tr>
                <th className="text-left px-4 py-3">Employee</th>
                <th className="text-left px-4 py-3">Self rating</th>
                <th className="text-left px-4 py-3">Manager rating</th>
                <th className="text-left px-4 py-3">360 feedback</th>
                <th className="text-center px-4 py-3">Status</th>
                <th className="text-right px-4 py-3">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map(e => {
                const a = appraisals[e.id]
                const status = appraisalStatus(a)
                const reqs = feedback[e.id] || []
                return (
                  <tr key={e.id}>
                    <td className="px-4 py-3 font-medium text-slate-800">{e.name}</td>
                    <td className="px-4 py-3 text-amber-500" title={a?.selfComments}>{a?.selfRating ? `${stars(a.selfRating)} ` : <span className="text-slate-400">—</span>}</td>
                    <td className="px-4 py-3 text-amber-500" title={a?.managerComments}>{a?.managerRating ? stars(a.managerRating) : <span className="text-slate-400">—</span>}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs">
                      {reqs.length === 0 ? '—' : `${reqs.filter(r => r.status === 'submitted').length}/${reqs.length} responded`}
                    </td>
                    <td className="px-4 py-3 text-center"><span className={`px-2 py-0.5 rounded-lg text-xs font-bold ${STATUS_CLS[status]}`}>{STATUS_LABEL[status]}</span></td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                      {cycleOpen && <button onClick={() => openRate(e)} className="text-blue-600 hover:text-blue-700 font-medium text-xs">{a?.managerRating ? '✏️ Edit rating' : '★ Rate'}</button>}
                      {cycleOpen && <button onClick={() => setRequestRow({ e, peerId: '' })} className="text-slate-600 hover:text-slate-800 font-medium text-xs">+ Request feedback</button>}
                    </td>
                  </tr>
                )
              })}
              {visible.length === 0 && <tr><td colSpan={6} className="text-center py-8 text-slate-400">No one in your reporting chain yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {editRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setEditRow(null)}>
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200/70 p-5 w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-slate-900">Rate {editRow.e?.name}</h3>
            <p className="text-sm text-slate-500 mb-4">{cycle?.name}</p>
            <div className="flex gap-1 mb-3">
              {RATINGS.map(n => (
                <button key={n} onClick={() => setEditRow(p => ({ ...p, rating: n }))} title={RATING_LABEL[n]}
                  className={`flex-1 py-2 rounded-lg border text-sm font-bold ${editRow.rating === n ? 'bg-amber-400 border-amber-500 text-white' : 'bg-white border-slate-300 text-slate-500 hover:bg-slate-50'}`}>{n}</button>
              ))}
            </div>
            <p className="text-xs text-slate-400 mb-3">{editRow.rating ? RATING_LABEL[editRow.rating] : 'Pick a rating 1-5'}</p>
            <textarea className={inp + ' h-20 resize-none'} placeholder="Comments (optional)" value={editRow.comments} onChange={e => setEditRow(p => ({ ...p, comments: e.target.value }))} />
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setEditRow(null)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button onClick={saveRate} disabled={saving} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">Save</button>
            </div>
          </div>
        </div>
      )}

      {requestRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setRequestRow(null)}>
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200/70 p-5 w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-slate-900">Request feedback on {requestRow.e?.name}</h3>
            <p className="text-sm text-slate-500 mb-4">Pick a colleague to ask for 360 feedback this cycle.</p>
            <select className={inp} value={requestRow.peerId} onChange={e => setRequestRow(p => ({ ...p, peerId: e.target.value }))}>
              <option value="">— select colleague —</option>
              {Object.values(emps).filter(x => x.id !== requestRow.e.id).sort((a, b) => (a.name || '').localeCompare(b.name || '')).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setRequestRow(null)} className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg">Cancel</button>
              <button onClick={sendFeedbackRequest} disabled={saving || !requestRow.peerId} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">Send request</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
