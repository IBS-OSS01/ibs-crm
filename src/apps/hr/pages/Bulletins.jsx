import React, { useState, useEffect, useMemo } from 'react'
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, serverTimestamp } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'

const HR_STAFF = ['admin', 'hr_manager', 'general_manager']

export default function Bulletins() {
  const { user, userProfile } = useAuth()
  const isHR = HR_STAFF.includes(userProfile?.role || '')

  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(null) // null | { id?, title, body, pinned }

  useEffect(() => {
    const unsub = onSnapshot(collection(db, 'hr_bulletins'), snap => {
      setItems(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    })
    return unsub
  }, [])

  const visible = useMemo(() => {
    const list = [...items]
    list.sort((a, b) => (b.pinned === true) - (a.pinned === true) || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
    return list
  }, [items])

  const openNew = () => setForm({ title: '', body: '', pinned: false })
  const openEdit = (b) => setForm({ id: b.id, title: b.title, body: b.body, pinned: !!b.pinned })

  const save = async () => {
    if (!form.title.trim()) return
    if (form.id) {
      await updateDoc(doc(db, 'hr_bulletins', form.id), { title: form.title, body: form.body, pinned: form.pinned, updatedAt: serverTimestamp() })
    } else {
      await addDoc(collection(db, 'hr_bulletins'), {
        title: form.title, body: form.body, pinned: form.pinned,
        createdBy: user.uid, createdByName: userProfile?.name || user.email,
        createdAt: serverTimestamp(),
      })
    }
    setForm(null)
  }

  const remove = async (id) => {
    if (!confirm('Delete this bulletin?')) return
    await deleteDoc(doc(db, 'hr_bulletins', id))
  }

  if (loading) return <div className="flex items-center justify-center h-40 text-slate-400">Loading…</div>

  return (
    <div className="p-4 max-w-3xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-800">📣 Company Bulletins</h2>
          <p className="text-xs text-slate-500">Announcements visible to everyone</p>
        </div>
        {isHR && (
          <button onClick={openNew} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition">
            + New Bulletin
          </button>
        )}
      </div>

      {form && (
        <div className="bg-white border border-blue-200 rounded-xl p-4 space-y-2 shadow-sm">
          <input value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Title"
            className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-400" />
          <textarea value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} placeholder="Message" rows={4}
            className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none resize-none" />
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={form.pinned} onChange={e => setForm({ ...form, pinned: e.target.checked })} />
            📌 Pin to top
          </label>
          <div className="flex gap-2">
            <button onClick={save} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition">Save</button>
            <button onClick={() => setForm(null)} className="px-3 py-1.5 border border-slate-300 text-xs font-semibold rounded-xl hover:bg-slate-50 transition">Cancel</button>
          </div>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400">
          <p className="text-2xl mb-2">📣</p>
          <p className="text-sm">No bulletins yet.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {visible.map(b => (
            <div key={b.id} className={`bg-white rounded-xl border shadow-sm p-4 ${b.pinned ? 'border-amber-300' : 'border-slate-200'}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-slate-800 text-sm">{b.pinned && '📌 '}{b.title}</p>
                {isHR && (
                  <div className="flex gap-2 flex-shrink-0">
                    <button onClick={() => openEdit(b)} className="text-xs text-blue-600 hover:underline">Edit</button>
                    <button onClick={() => remove(b.id)} className="text-xs text-red-600 hover:underline">Delete</button>
                  </div>
                )}
              </div>
              {b.body && <p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{b.body}</p>}
              <p className="text-xs text-slate-400 mt-2">{b.createdByName || '—'}{b.createdAt?.seconds ? ` · ${new Date(b.createdAt.seconds * 1000).toLocaleDateString()}` : ''}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
