// Shared price list used when building quotations — one catalog, two currencies: UIPL quotes price in INR,
// Wayzim quotes price in USD, so each item carries both rates side by side. Adding/editing/deleting is admin-only;
// everyone else can view it for reference while drafting a quote.
import React, { useState, useEffect } from 'react'
import { collection, getDocs, addDoc, doc, updateDoc, deleteDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'

const UNITS = ['pcs', 'nos', 'set', 'kg', 'ltr', 'mtr', 'sqft', 'hours', 'days', 'lot']
const DIM_UNITS = ['mm', 'cm', 'm', 'inch']

const emptyForm = { description: '', specification: '', length: '', width: '', height: '', dimUnit: 'mm', uom: 'pcs', rateINR: '', rateUSD: '' }

const inp = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'

export default function Pricing() {
  const { user, userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => { load() }, [])

  const load = async () => {
    try {
      const snap = await getDocs(collection(db, 'quotations_pricing'))
      const data = []
      snap.forEach(d => data.push({ id: d.id, ...d.data() }))
      data.sort((a, b) => (a.description || '').localeCompare(b.description || ''))
      setRows(data)
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }

  const resetForm = () => { setForm(emptyForm); setEditing(null); setError('') }

  const handleEdit = (r) => {
    setEditing(r.id)
    setForm({
      description: r.description || '', specification: r.specification || '',
      length: r.length ?? '', width: r.width ?? '', height: r.height ?? '', dimUnit: r.dimUnit || 'mm',
      uom: r.uom || 'pcs', rateINR: r.rateINR ?? '', rateUSD: r.rateUSD ?? '',
    })
    setShowForm(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!isAdmin) return
    setError('')
    if (!form.description.trim()) { setError('Item description is required.'); return }
    setSaving(true)
    try {
      const payload = {
        ...form,
        length: Number(form.length) || 0, width: Number(form.width) || 0, height: Number(form.height) || 0,
        rateINR: Number(form.rateINR) || 0, rateUSD: Number(form.rateUSD) || 0,
      }
      if (editing) {
        await updateDoc(doc(db, 'quotations_pricing', editing), { ...payload, updatedBy: user.uid, updatedAt: new Date().toISOString() })
        setRows(prev => prev.map(r => r.id === editing ? { ...r, ...payload } : r))
      } else {
        const newRow = { ...payload, createdBy: user.uid, createdAt: new Date().toISOString() }
        const ref = await addDoc(collection(db, 'quotations_pricing'), newRow)
        setRows(prev => [...prev, { id: ref.id, ...newRow }])
      }
      setShowForm(false)
      resetForm()
    } catch (err) { setError('Error: ' + err.message) }
    finally { setSaving(false) }
  }

  const handleDelete = async (r) => {
    if (!isAdmin) return
    if (!window.confirm(`Remove "${r.description}" from the price list?`)) return
    try {
      await deleteDoc(doc(db, 'quotations_pricing', r.id))
      setRows(prev => prev.filter(x => x.id !== r.id))
    } catch (err) { setError('Error: ' + err.message) }
  }

  const filtered = rows.filter(r => {
    const q = search.toLowerCase()
    return !q || (r.description || '').toLowerCase().includes(q) || (r.specification || '').toLowerCase().includes(q)
  })

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Pricing</h2>
          <p className="text-slate-500 text-sm">{rows.length} items · UIPL prices in ₹, Wayzim prices in $ {!isAdmin && '· view only'}</p>
        </div>
        {isAdmin && (
          <button onClick={() => { setShowForm(!showForm); resetForm() }}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition">
            {showForm && !editing ? '✕ Cancel' : '+ Add Item'}
          </button>
        )}
      </div>

      <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by description or specification..."
        className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />

      {isAdmin && showForm && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-5">
          <h3 className="font-bold text-slate-800 mb-4">{editing ? 'Edit Item' : 'Add New Item'}</h3>
          {error && <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
          <form onSubmit={handleSave} className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Description *</label>
              <input type="text" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} autoComplete="off"
                placeholder="e.g. Helical gear motor, 2HP" className={inp} required />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Specification</label>
              <textarea value={form.specification} onChange={e => setForm(p => ({ ...p, specification: e.target.value }))} rows={2}
                placeholder="Material, rating, standard, etc." className={inp} />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Dimensions (L × W × H)</label>
              <div className="flex gap-2 items-center">
                <input type="number" min="0" step="0.01" value={form.length} onChange={e => setForm(p => ({ ...p, length: e.target.value }))} placeholder="Length" className={inp} />
                <input type="number" min="0" step="0.01" value={form.width} onChange={e => setForm(p => ({ ...p, width: e.target.value }))} placeholder="Width" className={inp} />
                <input type="number" min="0" step="0.01" value={form.height} onChange={e => setForm(p => ({ ...p, height: e.target.value }))} placeholder="Height" className={inp} />
                <select value={form.dimUnit} onChange={e => setForm(p => ({ ...p, dimUnit: e.target.value }))} className={`${inp} w-24 flex-shrink-0`}>
                  {DIM_UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">UOM</label>
              <select value={form.uom} onChange={e => setForm(p => ({ ...p, uom: e.target.value }))} className={inp}>
                {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div />
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">UIPL Rate (₹ per unit)</label>
              <input type="number" value={form.rateINR} onChange={e => setForm(p => ({ ...p, rateINR: e.target.value }))} autoComplete="off"
                min="0" step="0.01" className={inp} />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Wayzim Rate ($ per unit)</label>
              <input type="number" value={form.rateUSD} onChange={e => setForm(p => ({ ...p, rateUSD: e.target.value }))} autoComplete="off"
                min="0" step="0.01" className={inp} />
            </div>
            <div className="col-span-2 flex gap-3">
              <button type="submit" disabled={saving}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition disabled:opacity-50">
                {saving ? 'Saving...' : editing ? 'Update Item' : 'Add Item'}
              </button>
              <button type="button" onClick={() => { setShowForm(false); resetForm() }}
                className="px-6 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg transition">
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider">
            <tr>
              <th className="text-left px-4 py-3">Description</th>
              <th className="text-left px-4 py-3">Specification</th>
              <th className="text-left px-4 py-3">Dimensions</th>
              <th className="text-left px-4 py-3">UOM</th>
              <th className="text-right px-4 py-3">UIPL ₹</th>
              <th className="text-right px-4 py-3">Wayzim $</th>
              {isAdmin && <th className="text-right px-4 py-3">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map(r => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-medium text-slate-800">{r.description}</td>
                <td className="px-4 py-3 text-slate-500 max-w-xs truncate" title={r.specification}>{r.specification || '—'}</td>
                <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                  {r.length || r.width || r.height ? `${r.length || 0} × ${r.width || 0} × ${r.height || 0} ${r.dimUnit || 'mm'}` : '—'}
                </td>
                <td className="px-4 py-3 text-slate-500">{r.uom || '—'}</td>
                <td className="px-4 py-3 text-right text-slate-700">{r.rateINR ? `₹${Number(r.rateINR).toLocaleString('en-IN')}` : '—'}</td>
                <td className="px-4 py-3 text-right text-slate-700">{r.rateUSD ? `$${Number(r.rateUSD).toLocaleString('en-US')}` : '—'}</td>
                {isAdmin && (
                  <td className="px-4 py-3 text-right space-x-3 whitespace-nowrap">
                    <button onClick={() => handleEdit(r)} className="text-blue-600 hover:text-blue-700 font-medium">✏️ Edit</button>
                    <button onClick={() => handleDelete(r)} className="text-red-600 hover:text-red-700 font-medium">🗑️ Delete</button>
                  </td>
                )}
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={isAdmin ? 7 : 6} className="text-center py-8 text-slate-400">No items in the price list yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
