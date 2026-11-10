import React, { useState, useEffect } from 'react'
import { collection, getDocs, addDoc, doc, updateDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'

export default function StockTransfer() {
  const { user, userProfile } = useAuth()
  const [warehouses, setWarehouses] = useState([])
  const [items, setItems] = useState([])
  const [transfers, setTransfers] = useState([])
  const [people, setPeople] = useState([])
  const [confirming, setConfirming] = useState('')
  const [loading, setLoading] = useState(false)
  const [form, setForm] = useState({ itemName: '', sku: '', qty: 1, fromLocationId: '', toLocationId: '', notes: '', receiverId: '' })
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  useEffect(() => { fetchData() }, [])

  const fetchData = async () => {
    try {
      const [whSnap, itemSnap, transferSnap, userSnap] = await Promise.all([
        getDocs(collection(db, 'inventory_warehouses')),
        getDocs(collection(db, 'inventory_items')),
        getDocs(collection(db, 'inventory_stock_transfers')),
        getDocs(collection(db, 'users')),
      ])
      const whs = [], itms = [], trns = [], ppl = []
      userSnap.forEach(d => { const u = d.data(); if (u.active !== false) ppl.push({ id: d.id, name: u.name || u.email || d.id }) })
      ppl.sort((a, b) => a.name.localeCompare(b.name))
      setPeople(ppl)
      whSnap.forEach(d => whs.push({ id: d.id, ...d.data() }))
      itemSnap.forEach(d => itms.push({ id: d.id, ...d.data() }))
      transferSnap.forEach(d => trns.push({ id: d.id, ...d.data() }))
      setWarehouses(whs)
      setItems(itms)
      trns.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      setTransfers(trns)
      if (whs.length >= 2) setForm(prev => ({ ...prev, fromLocationId: whs[0].id, toLocationId: whs[1].id }))
    } catch (err) { console.error(err) }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (form.fromLocationId === form.toLocationId) { setError('From and To locations must be different.'); return }
    if (!form.itemName) { setError('Item name is required.'); return }
    const receiver = people.find(p => p.id === form.receiverId)
    if (!receiver) { setError('Choose the person who will receive the stock.'); return }
    setError('')
    setLoading(true)
    try {
      const transfer = {
        ...form, qty: parseInt(form.qty), status: 'pending',          // pending until the receiver confirms
        transferredBy: user.uid, transferredByName: userProfile?.name || user.email,
        receiverId: receiver.id, receiverName: receiver.name,
        createdAt: new Date().toISOString(),
      }
      const ref = await addDoc(collection(db, 'inventory_stock_transfers'), transfer)
      setTransfers(prev => [{ id: ref?.id || Date.now().toString(), ...transfer }, ...prev])
      setSuccess(true)
      setForm(prev => ({ ...prev, itemName: '', sku: '', qty: 1, notes: '', receiverId: '' }))
      setTimeout(() => setSuccess(false), 3000)
    } catch (err) { setError('Error: ' + err.message) }
    finally { setLoading(false) }
  }

  // the receiver (or an admin) confirms the stock really arrived
  const confirmReceipt = async (t) => {
    if (!window.confirm(`Confirm you have received ${t.qty} × ${t.itemName}?`)) return
    setConfirming(t.id)
    try {
      const patch = { status: 'received', receivedAt: new Date().toISOString(), receivedBy: user.uid, receivedByName: userProfile?.name || user.email }
      await updateDoc(doc(db, 'inventory_stock_transfers', t.id), patch)
      setTransfers(prev => prev.map(x => x.id === t.id ? { ...x, ...patch } : x))
    } catch (err) { setError('Could not confirm: ' + err.message) }
    finally { setConfirming('') }
  }
  const canConfirm = (t) => t.status === 'pending' && (t.receiverId === user?.uid || userProfile?.role === 'admin')

  const formatDate = (d) => { try { return new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) } catch { return d } }

  return (
    <div className="p-6 space-y-6">
      <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Stock Transfer</h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Transfer Form */}
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-6">
          <h3 className="font-bold text-slate-800 mb-4">New Transfer</h3>
          {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
          {success && <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-lg text-green-600 text-sm">✅ Transfer recorded!</div>}

          <form onSubmit={handleSubmit} className="space-y-4">
            {items.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Select Item</label>
                <select onChange={e => { const i = items.find(x => x.id === e.target.value); if (i) setForm(p => ({ ...p, itemName: i.name || i.itemName, sku: i.sku || '' })) }}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">— Select —</option>
                  {items.map(i => <option key={i.id} value={i.id}>{i.name || i.itemName}</option>)}
                </select>
              </div>
            )}
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Item Name *</label>
              <input type="text" value={form.itemName} onChange={e => setForm(p => ({ ...p, itemName: e.target.value }))} autoComplete="off"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Quantity *</label>
              <input type="number" value={form.qty} onChange={e => setForm(p => ({ ...p, qty: e.target.value }))} min="1"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">From Location *</label>
              <select value={form.fromLocationId} onChange={e => setForm(p => ({ ...p, fromLocationId: e.target.value }))}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                {warehouses.map(wh => <option key={wh.id} value={wh.id}>{wh.name || wh.id}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">To Location *</label>
              <select value={form.toLocationId} onChange={e => setForm(p => ({ ...p, toLocationId: e.target.value }))}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                {warehouses.map(wh => <option key={wh.id} value={wh.id}>{wh.name || wh.id}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Received by (person) *</label>
              <select value={form.receiverId} onChange={e => setForm(p => ({ ...p, receiverId: e.target.value }))}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" required>
                <option value="">— Select person —</option>
                {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <p className="text-xs text-slate-400 mt-1">They confirm receipt in the history list once the stock reaches them.</p>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
              <textarea value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} rows={2}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" />
            </div>
            <button type="submit" disabled={loading}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg transition disabled:opacity-50">
              {loading ? 'Processing...' : '🔀 Transfer Stock'}
            </button>
          </form>
        </div>

        {/* Transfer History */}
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-6">
          <h3 className="font-bold text-slate-800 mb-4">Transfer History</h3>
          {transfers.length === 0 ? (
            <div className="text-center py-8 text-slate-400">No transfers recorded yet</div>
          ) : (
            <div className="space-y-3">
              {transfers.slice(0, 40).map(t => (
                <div key={t.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-sm">
                  <p className="font-medium text-slate-800">{t.itemName} × {t.qty}</p>
                  <p className="text-slate-500 text-xs">{t.fromLocationId} → {t.toLocationId}</p>
                  <p className="text-slate-400 text-xs">{formatDate(t.createdAt)} · Sent by {t.transferredByName}{t.receiverName ? ` → for ${t.receiverName}` : ''}</p>
                  {t.status === 'pending' && (
                    <div className="mt-2 flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-medium">⏳ Awaiting receipt{t.receiverName ? ` by ${t.receiverName}` : ''}</span>
                      {canConfirm(t) && <button onClick={() => confirmReceipt(t)} disabled={confirming === t.id}
                        className="px-3 py-1 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-medium disabled:opacity-50">{confirming === t.id ? 'Saving…' : '✔ Confirm receipt'}</button>}
                    </div>
                  )}
                  {t.status === 'received' && <p className="text-green-700 text-xs mt-1">✅ Received by {t.receivedByName} · {formatDate(t.receivedAt)}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
