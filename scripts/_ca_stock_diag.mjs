import fs from 'fs'
import { computeStock, balancesAsOf } from '../src/apps/finance/utils/stockEngine.js'

const SP = 'C:/Users/sankh/AppData/Local/Temp/claude/b499fc7b713c16bf/fb374bbd-a84c-4bda-a6c6-ebdf2bf1eb31/scratchpad'
const load = (f) => JSON.parse(fs.readFileSync(`${SP}/${f}`, 'utf8'))[0].results.map(r => ({ ...JSON.parse(r.data), id: r.id }))

const stockItems = load('items.json')
const allVouchers = load('vouchers.json')
const invoices = load('invoices.json')

const isAccountingInvoice = (inv) => !['PI', 'SO'].includes(inv.invoiceType)

const { movements, summary } = computeStock(
  { stockItems, warehouses: [{ id: 'R1Lsr5JhLu89C38ZhVmL', company: 'UIPL' }], vouchers: allVouchers, invoices },
  [], isAccountingInvoice
)

const asOf = '2026-03-31'
const itemName = Object.fromEntries(stockItems.map(i => [i.id, i.name]))

const bal = {}
movements.forEach(m => {
  if (m.date > asOf) return
  bal[m.itemId] = { qty: m.balQty, value: m.balValue }
})

let total = 0
const rows = Object.entries(bal).map(([id, b]) => {
  total += b.value
  return { id, name: itemName[id] || id, qty: b.qty, value: b.value }
}).sort((a, b) => b.value - a.value)

console.log('=== ERP computed closing stock as of', asOf, '===')
rows.forEach(r => console.log(r.value.toFixed(2).padStart(14), ' qty=', String(r.qty).padStart(8), ' ', r.name, '(', r.id, ')'))
console.log('TOTAL:', total.toFixed(2))

console.log('\n=== Collector Arm movement detail ===')
movements.filter(m => m.itemId === 'mXGLQuzxu8qMsxvCKgQp').forEach(m => {
  console.log(m.date, m.kind, m.voucherNo, 'inQty=', m.inQty, 'outQty=', m.outQty, 'inValue=', m.inValue?.toFixed(2), 'outValue=', m.outValue?.toFixed(2), 'balQty=', m.balQty, 'balValue=', m.balValue?.toFixed(2))
})
console.log('\n=== Fast Sorter S SERIES movement detail ===')
movements.filter(m => m.itemId === 'oMWERuhLtoqwKSKXQezj').forEach(m => {
  console.log(m.date, m.kind, m.voucherNo, 'inQty=', m.inQty, 'outQty=', m.outQty, 'inValue=', m.inValue?.toFixed(2), 'outValue=', m.outValue?.toFixed(2), 'balQty=', m.balQty, 'balValue=', m.balValue?.toFixed(2))
})
