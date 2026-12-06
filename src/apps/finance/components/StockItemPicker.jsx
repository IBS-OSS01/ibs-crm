// Searchable item picker (same SearchSelect used for customers/vendors/ledgers) for linking a line item to the
// stock master. If what's typed doesn't match an existing item, it offers to create one on the spot instead of
// forcing a trip to the Stock Items master first.
import React, { useState } from 'react'
import { addDoc, collection } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import SearchSelect from './SearchSelect.jsx'

// A reasonable, unique-enough SKU from the typed name, so creating an item needs no extra prompt.
function skuFrom(name, taken) {
  const base = (name || 'ITEM').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'ITEM'
  if (!taken.has(base)) return base
  for (let n = 2; n < 1000; n++) { const c = `${base}-${n}`; if (!taken.has(c)) return c }
  return `${base}-${Date.now()}`
}

export default function StockItemPicker({ stockItems = [], value, onPick, onClear, onCreated, disabled, className = '' }) {
  const [err, setErr] = useState('')
  // A just-created item shown immediately, even before the parent's own stockItems list has been refreshed with it.
  const [justCreated, setJustCreated] = useState(null)
  const allItems = justCreated && !stockItems.some(s => s.id === justCreated.id) ? [...stockItems, justCreated] : stockItems
  const options = allItems.map(s => ({ value: s.id, label: `${s.sku ? `${s.sku} · ` : ''}${s.name || s.itemName || ''}`, hint: s.make || '' }))

  const createNew = async (name) => {
    setErr('')
    try {
      const taken = new Set(stockItems.map(s => (s.sku || '').toUpperCase()))
      const sku = skuFrom(name, taken)
      const payload = { name, sku, unit: 'pcs', hsnCode: '', gstRate: 18, purchaseRate: '', saleRate: '', minStock: 0, valuationMethod: 'avg', description: '', openingStock: {}, createdAt: new Date().toISOString() }
      const ref = await addDoc(collection(db, 'inventory_items'), payload)
      const created = { id: ref.id, ...payload }
      setJustCreated(created)
      onCreated(created)
    } catch (e) { setErr(e.code === 'permission-denied' ? "You can't add stock items." : 'Could not add: ' + e.message) }
  }

  return (
    <div>
      <SearchSelect value={value} options={options} disabled={disabled} className={className}
        placeholder="Search an item, or type a new one…" emptyLabel={value ? '— none —' : ''}
        onChange={id => (id ? onPick(id) : onClear?.())}
        onCreate={createNew} createLabel={name => `"${name}" as a new item`} />
      {err && <p className="text-xs text-red-600 mt-0.5">{err}</p>}
    </div>
  )
}
