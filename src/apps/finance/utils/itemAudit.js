// Shared item-edit audit trail (inventory_items). Written from wherever an item master gets edited — Finance >
// Stock Items or Services > Items Catalog both write to the same inventory_items doc, so this is the one place
// that logs it, regardless of which screen did the editing.
import { collection, addDoc, getDocs, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'

const FIELDS = ['name', 'make', 'sku', 'unit', 'hsnCode', 'gstRate', 'purchaseRate', 'saleRate', 'minStock', 'valuationMethod', 'description', 'specifications', 'equipmentName', 'remarks']

export const ITEM_FIELD_LABELS = {
  name: 'Name', make: 'Make', sku: 'SKU', unit: 'Unit', hsnCode: 'HSN/SAC', gstRate: 'GST %', purchaseRate: 'Purchase rate',
  saleRate: 'Sale rate', minStock: 'Min stock', valuationMethod: 'Valuation', description: 'Description',
  specifications: 'Specifications', equipmentName: 'Equipment', remarks: 'Remarks',
}

// before/after are plain field objects (not full docs); only logs fields that actually changed, and only if
// something changed — an edit that only touches images/opening stock/etc. (not tracked here) logs nothing.
export async function logItemEdit(itemId, before, after, { user, profile } = {}) {
  if (!before) return   // new item — nothing to diff against
  const changes = FIELDS
    .filter(f => String(before[f] ?? '') !== String(after[f] ?? ''))
    .map(f => ({ field: f, from: before[f] ?? '', to: after[f] ?? '' }))
  if (!changes.length) return
  await addDoc(collection(db, 'inventory_item_audit'), {
    itemId, changes, editedBy: user?.uid || '', editedByName: profile?.name || user?.email || '', editedAt: new Date().toISOString(),
  })
}

export async function listItemAudit(itemId) {
  const snap = await getDocs(query(collection(db, 'inventory_item_audit'), where('itemId', '==', itemId)))
  const rows = []; snap.forEach(d => rows.push({ id: d.id, ...d.data() }))
  return rows.sort((a, b) => (b.editedAt || '').localeCompare(a.editedAt || ''))
}
