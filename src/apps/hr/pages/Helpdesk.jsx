// HR Helpdesk — a lightweight ticket type reusing the global `tasks` collection (so a submitted
// ticket shows up automatically in the owner's My Tasks / in Task Tracker for managers) with
// HR-specific category routing on top: payroll / IT / admin queries each go to a configured owner.
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, addDoc, doc, setDoc, getDoc, query, where, onSnapshot, serverTimestamp } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { isUipl } from '../utils/org.js'

const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
const CATEGORIES = [
  { id: 'payroll', label: '💵 Payroll query' },
  { id: 'it', label: '💻 IT' },
  { id: 'admin', label: '🗂️ Admin / Facilities' },
]
const STATUS_CLS = {
  pending: 'bg-amber-100 text-amber-700', accepted: 'bg-blue-100 text-blue-700', in_progress: 'bg-indigo-100 text-indigo-700',
  completed: 'bg-green-100 text-green-700', cancelled: 'bg-slate-100 text-slate-500',
}
const inp = 'w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'

export default function Helpdesk() {
  const { user, userProfile } = useAuth()
  const isHR = HR_STAFF.includes(userProfile?.role || '')

  const [emps, setEmps] = useState([])
  const [routing, setRouting] = useState({})
  const [myTickets, setMyTickets] = useState([])
  const [allTickets, setAllTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState({ category: 'payroll', title: '', description: '' })
  const [editingRouting, setEditingRouting] = useState(false)
  const [routingDraft, setRoutingDraft] = useState({})
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')

  useEffect(() => {
    getDocs(collection(db, 'hr_employees')).then(snap => {
      const arr = []; snap.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.active !== false && isUipl(x) && x.userId) arr.push(x) })
      setEmps(arr)
    })
    getDoc(doc(db, 'company_settings', 'hr_helpdesk_routing')).then(d => setRouting(d.exists() ? (d.data() || {}) : {})).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    if (!user?.uid) return
    return onSnapshot(query(collection(db, 'tasks'), where('createdById', '==', user.uid), where('source', '==', 'hr_helpdesk')), snap => {
      setMyTickets(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    })
  }, [user?.uid])

  useEffect(() => {
    if (!isHR) return
    return onSnapshot(query(collection(db, 'tasks'), where('source', '==', 'hr_helpdesk')), snap => {
      setAllTickets(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    })
  }, [isHR])

  const empByUserId = useMemo(() => { const m = {}; emps.forEach(e => { m[e.userId] = e }); return m }, [emps])

  const submit = async () => {
    setErr(''); setOk('')
    if (!form.title.trim()) { setErr('Give the ticket a title.'); return }
    const ownerUserId = routing[form.category]
    const owner = empByUserId[ownerUserId]
    if (!owner) { setErr(`No owner configured yet for "${CATEGORIES.find(c => c.id === form.category)?.label}" — ask an HR admin to set routing below.`); return }
    await addDoc(collection(db, 'tasks'), {
      title: form.title, description: form.description, priority: 'medium', status: 'pending',
      source: 'hr_helpdesk', hrCategory: form.category,
      createdById: user.uid, createdByName: userProfile?.name || user.email,
      assignedToId: owner.userId, assignedToName: owner.name,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    })
    setForm({ category: form.category, title: '', description: '' })
    setOk('Ticket submitted — you can track it in My Tasks, or below.')
  }

  const saveRouting = async () => {
    await setDoc(doc(db, 'company_settings', 'hr_helpdesk_routing'), routingDraft)
    setRouting(routingDraft)
    setEditingRouting(false)
  }

  if (loading) return <div className="flex items-center justify-center h-40 text-slate-400">Loading…</div>

  return (
    <div className="p-4 max-w-3xl mx-auto space-y-5">
      <div>
        <h2 className="text-lg font-bold text-slate-800">🎫 HR Helpdesk</h2>
        <p className="text-xs text-slate-500">Payroll, IT or admin query — raise it here, track it in My Tasks</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 shadow-sm">
        <div className="flex gap-2 flex-wrap">
          {CATEGORIES.map(c => (
            <button key={c.id} onClick={() => setForm({ ...form, category: c.id })}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${form.category === c.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-500 border-slate-300'}`}>
              {c.label}
            </button>
          ))}
        </div>
        <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Short title" className={inp} />
        <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Details" rows={3} className={inp + ' resize-none'} />
        {err && <p className="text-xs text-red-600">{err}</p>}
        {ok && <p className="text-xs text-green-600">{ok}</p>}
        <button onClick={submit} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition">Submit Ticket</button>
      </div>

      {myTickets.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">My Tickets</p>
          {myTickets.map(t => (
            <div key={t.id} className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-slate-800">{t.title}</p>
                <p className="text-xs text-slate-400">{CATEGORIES.find(c => c.id === t.hrCategory)?.label || t.hrCategory} · to {t.assignedToName}</p>
              </div>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${STATUS_CLS[t.status] || STATUS_CLS.pending}`}>{t.status}</span>
            </div>
          ))}
        </div>
      )}

      {isHR && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">All Helpdesk Tickets</p>
            <button onClick={() => { setRoutingDraft(routing); setEditingRouting(!editingRouting) }} className="text-xs text-blue-600 hover:underline">
              ⚙️ Routing
            </button>
          </div>

          {editingRouting && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              {CATEGORIES.map(c => (
                <div key={c.id} className="flex items-center gap-2">
                  <span className="text-xs text-slate-600 w-40 flex-shrink-0">{c.label} owner</span>
                  <select value={routingDraft[c.id] || ''} onChange={e => setRoutingDraft({ ...routingDraft, [c.id]: e.target.value })} className={inp}>
                    <option value="">— not set —</option>
                    {emps.map(e => <option key={e.userId} value={e.userId}>{e.name}</option>)}
                  </select>
                </div>
              ))}
              <button onClick={saveRouting} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition">Save Routing</button>
            </div>
          )}

          {allTickets.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-slate-400 text-sm">No helpdesk tickets yet.</div>
          ) : (
            allTickets.map(t => (
              <div key={t.id} className="bg-white border border-slate-200 rounded-xl p-3 flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-slate-800">{t.title}</p>
                  <p className="text-xs text-slate-400">{CATEGORIES.find(c => c.id === t.hrCategory)?.label || t.hrCategory} · from {t.createdByName} · to {t.assignedToName}</p>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0 ${STATUS_CLS[t.status] || STATUS_CLS.pending}`}>{t.status}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
