import React, { useState, useEffect } from 'react'
import { collection, getDocs } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import ItemsImportModal from './ItemsImportModal'
import ItemPhotos from '../components/ItemPhotos'
import { computeStock } from '../../finance/utils/stockEngine.js'
import { isAccountingInvoice } from '../../finance/utils/ledger.js'

// Qty shown here is the same ledger-derived figure Finance's Stock Summary uses (purchases, sales, adjustments,
// transfers, consumption — not just what Services itself received), so the two screens can never show different numbers.
export default function StockLevels() {
  const { userProfile } = useAuth()
  const [stocks, setStocks] = useState([])
  const [warehouses, setWarehouses] = useState([])
  const [items, setItems] = useState([])
  const [qtyByItem, setQtyByItem] = useState({})   // itemId -> { total, warehouses: { warehouseId: qty } }
  const [selectedWarehouse, setSelectedWarehouse] = useState('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [showImport, setShowImport] = useState(false)
  const [tab, setTab] = useState('byItem')   // 'byItem' | 'bySite'
  const isManager = ['admin', 'service_manager', 'project_manager'].includes(userProfile?.role)

  useEffect(() => { fetchAll() }, [])

  const fetchAll = async () => {
    try {
      const [whSnap, itemSnap, stockSnap, voucherSnap, invoiceSnap, adjSnap, transferSnap, consumptionSnap] = await Promise.all([
        getDocs(collection(db, 'inventory_warehouses')),
        getDocs(collection(db, 'inventory_items')),
        getDocs(collection(db, 'inventory_stocks')),
        getDocs(collection(db, 'finance_vouchers')),
        getDocs(collection(db, 'finance_invoices')),
        getDocs(collection(db, 'inventory_stock_adjustments')),
        getDocs(collection(db, 'inventory_stock_transfers')),
        getDocs(collection(db, 'inventory_consumption_requests')),
      ])
      const whs = [], itms = [], stks = [], vouchers = [], invoices = [], adjustments = [], transfers = [], consumption = []
      whSnap.forEach(d => whs.push({ id: d.id, ...d.data() }))
      itemSnap.forEach(d => itms.push({ id: d.id, ...d.data() }))
      stockSnap.forEach(d => stks.push({ id: d.id, ...d.data() }))
      voucherSnap.forEach(d => vouchers.push({ id: d.id, ...d.data() }))
      invoiceSnap.forEach(d => invoices.push({ id: d.id, ...d.data() }))
      adjSnap.forEach(d => adjustments.push({ id: d.id, ...d.data() }))
      transferSnap.forEach(d => transfers.push({ id: d.id, ...d.data() }))
      consumptionSnap.forEach(d => consumption.push({ id: d.id, ...d.data() }))
      setWarehouses(whs)
      setItems(itms)
      setStocks(stks)

      const { summary } = computeStock(
        { stockItems: itms, warehouses: whs, vouchers, invoices, stockAdjustments: adjustments, stockTransfers: transfers, consumptionRequests: consumption },
        [], isAccountingInvoice, {}
      )
      const byItem = {}
      summary.forEach(s => {
        const e = byItem[s.itemId] || (byItem[s.itemId] = { total: 0, warehouses: {} })
        e.total += s.qty
        Object.entries(s.warehouses || {}).forEach(([wh, q]) => { e.warehouses[wh] = (e.warehouses[wh] || 0) + q })
      })
      setQtyByItem(byItem)
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }

  const warehouseName = (id) => warehouses.find(w => w.id === id)?.name || id || '—'

  // One row per item PER WAREHOUSE that actually has ledger quantity (purchases, sales, adjustments, transfers,
  // consumption), not just the item's original "home" location — a transfer out of Central Warehouse, say, needs
  // to show up at the warehouse it was transferred TO as well, even though no inventory_stocks catalog row was
  // ever created there. Legacy inventory_stocks rows are kept too (in case one is now at zero after a full
  // transfer out) so a location doesn't silently disappear from view.
  const rows = React.useMemo(() => {
    const out = []
    for (const it of items) {
      const whQty = qtyByItem[it.id]?.warehouses || {}
      const whIds = new Set(Object.keys(whQty))
      stocks.forEach(s => { if (s.sku && s.sku === it.sku) whIds.add(s.locationId) })
      for (const whId of whIds) {
        const qty = whQty[whId] ?? 0
        const hasLegacyRow = stocks.some(s => s.sku === it.sku && s.locationId === whId)
        if (qty === 0 && !hasLegacyRow) continue   // never stocked here and nothing in the ledger — skip the empty combo
        out.push({ id: `${it.id}_${whId}`, item: it, locationId: whId, qty })
      }
    }
    return out
  }, [items, stocks, qtyByItem])

  const filtered = rows.filter(r => {
    const matchWh = selectedWarehouse === 'all' || r.locationId === selectedWarehouse
    const it = r.item
    const matchSearch = !search || [it.name, it.sku, it.make, it.equipmentName, it.specifications, it.remarks].some(v => String(v || '').toLowerCase().includes(search.toLowerCase()))
    return matchWh && matchSearch
  })

  // Site-wise pivot: one row per item, one column per warehouse that has at least one nonzero
  // or legacy balance anywhere, so you can compare the same item across every site at a glance.
  const siteCols = React.useMemo(() => {
    const ids = new Set()
    rows.forEach(r => ids.add(r.locationId))
    return warehouses.filter(w => ids.has(w.id)).sort((a, b) => (a.name || '').localeCompare(b.name || ''))
  }, [rows, warehouses])

  const siteRows = React.useMemo(() => {
    return items
      .map(it => {
        const whQty = qtyByItem[it.id]?.warehouses || {}
        const byWh = {}
        siteCols.forEach(w => { byWh[w.id] = whQty[w.id] ?? 0 })
        const total = Object.values(byWh).reduce((s, q) => s + q, 0)
        const hasAny = rows.some(r => r.item.id === it.id)
        return hasAny ? { item: it, byWh, total } : null
      })
      .filter(Boolean)
      .filter(r => !search || [r.item.name, r.item.sku, r.item.make, r.item.equipmentName, r.item.specifications, r.item.remarks].some(v => String(v || '').toLowerCase().includes(search.toLowerCase())))
  }, [items, qtyByItem, siteCols, rows, search])

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading stock levels...</div>

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Inventory master</h2>
          <p className="text-slate-500 text-sm">{tab === 'byItem' ? `${filtered.length} items` : `${siteRows.length} items across ${siteCols.length} sites`}</p>
        </div>
        {isManager && (
          <button onClick={() => setShowImport(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition">
            ⬆ Bulk Upload Stock
          </button>
        )}
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {[['byItem', 'By Item'], ['bySite', 'Site-wise Stock']].map(([v, label]) => (
          <button key={v} onClick={() => setTab(v)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition ${tab === v ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>
            {label}
          </button>
        ))}
      </div>

      {showImport && (
        <ItemsImportModal
          warehouses={warehouses}
          existingItems={items}
          existingStocks={stocks}
          onClose={() => setShowImport(false)}
          onImported={() => { setShowImport(false); fetchAll() }}
        />
      )}

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <input
          type="text"
          placeholder="Search item, code, make, equipment..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-64"
        />
        {tab === 'byItem' && (
          <select
            value={selectedWarehouse}
            onChange={e => setSelectedWarehouse(e.target.value)}
            className="px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Locations</option>
            {warehouses.map(wh => (
              <option key={wh.id} value={wh.id}>{wh.name || wh.id}</option>
            ))}
          </select>
        )}
      </div>

      {tab === 'bySite' ? (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-auto">
          {siteRows.length === 0 ? (
            <div className="p-12 text-center text-slate-400">
              <p className="text-4xl mb-3">🏭</p>
              <p>No stock records found</p>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 text-left text-slate-600 font-medium sticky left-0 bg-slate-50/80">Item</th>
                  <th className="px-4 py-3 text-left text-slate-600 font-medium">Code</th>
                  {siteCols.map(w => (
                    <th key={w.id} className="px-4 py-3 text-right text-slate-600 font-medium whitespace-nowrap">{w.name || w.id}</th>
                  ))}
                  <th className="px-4 py-3 text-right text-slate-600 font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {siteRows.map(r => (
                  <tr key={r.item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-800 sticky left-0 bg-white">{r.item.name || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">{r.item.sku || '—'}</td>
                    {siteCols.map(w => {
                      const q = r.byWh[w.id] ?? 0
                      return <td key={w.id} className={`px-4 py-3 text-right font-medium ${q < 0 ? 'text-red-600' : q === 0 ? 'text-slate-300' : 'text-slate-700'}`}>{q}</td>
                    })}
                    <td className={`px-4 py-3 text-right font-bold ${r.total < 0 ? 'text-red-600' : 'text-slate-800'}`}>{r.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <p className="text-4xl mb-3">📦</p>
            <p>No stock records found</p>
            <p className="text-sm mt-1">Add items to the catalog and receive stock to see levels here</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Photo</th>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Item</th>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Make</th>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Equipment Name</th>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Model Item Code</th>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Location</th>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Qty</th>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Min Stock</th>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Status</th>
                <th className="px-4 py-3 text-left text-slate-600 font-medium">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map(r => (
                <tr key={r.id} className={`hover:bg-slate-50 ${r.qty < 0 ? 'bg-red-50/60' : ''}`}>
                  <td className="px-4 py-3"><ItemPhotos item={r.item} /></td>
                  <td className="px-4 py-3 font-medium text-slate-800">{r.item.name || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{r.item.make || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{r.item.equipmentName || '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{r.item.sku || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{warehouseName(r.locationId)}</td>
                  <td className={`px-4 py-3 font-bold ${r.qty < 0 ? 'text-red-600' : 'text-slate-800'}`}>{r.qty}</td>
                  <td className="px-4 py-3 text-slate-500">{r.item.minStock ?? '—'}</td>
                  <td className="px-4 py-3">
                    {r.qty < 0
                      ? <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-lg text-xs font-bold">NEGATIVE</span>
                      : r.item.minStock && r.qty < r.item.minStock
                      ? <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-lg text-xs font-bold">LOW STOCK</span>
                      : <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded-lg text-xs font-bold">OK</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{r.item.remarks || r.item.description || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      )}
    </div>
  )
}
