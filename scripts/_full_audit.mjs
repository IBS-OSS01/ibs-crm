import fs from 'fs'
import { deriveAllLines, manualEntryLines, mergeRequiredAccounts } from '../src/apps/finance/utils/ledger.js'
import { computeOutstanding } from '../src/apps/finance/utils/outstanding.js'

const SP = 'C:/Users/sankh/AppData/Local/Temp/claude/b499fc7b713c16bf/fb374bbd-a84c-4bda-a6c6-ebdf2bf1eb31/scratchpad'
const load = (f) => JSON.parse(fs.readFileSync(`${SP}/${f}`, 'utf8'))[0].results.map(r => ({ ...JSON.parse(r.data), id: r.id }))

const accountsRaw = load('audit_finance_accounts.json')
const invoices = load('audit_finance_invoices.json')
const vouchers = load('audit_finance_vouchers.json')
const journalEntries = load('audit_finance_journal_entries.json')
const accounts = mergeRequiredAccounts(accountsRaw)

const asOf = '2026-03-31'
const allLines = [...deriveAllLines({ invoices, vouchers, accounts }), ...manualEntryLines(journalEntries)]

// ---------- A. Missing reference numbers ----------
console.log('\n================ A. MISSING REFERENCE NUMBERS (dated on/before ' + asOf + ') ================\n')
const refWorthy = { purchase: 1, payment: 1, receipt: 1, credit_note: 1, debit_note: 1, contra: 1 }
const missingRef = vouchers.filter(v =>
  v.status !== 'cancelled' &&
  refWorthy[v.voucherType] &&
  (v.date || '') <= asOf &&
  !String(v.refNumber || '').trim()
).sort((a, b) => (a.date || '').localeCompare(b.date || ''))

const byType = {}
missingRef.forEach(v => { (byType[v.voucherType] ||= []).push(v) })
for (const [type, list] of Object.entries(byType)) {
  console.log(`-- ${type} (${list.length}) --`)
  list.forEach(v => console.log(`  ${v.date}  ${v.voucherNumber}  ${v.partyName || '(no party)'}  amt=${v.amount}  "${(v.narration || '').slice(0, 50)}"`))
}
console.log(`\nTOTAL missing reference: ${missingRef.length}`)

// ---------- B. Outstanding payables as of asOf, per ERP ----------
console.log('\n\n================ B. ERP OUTSTANDING PAYABLES as of ' + asOf + ' ================\n')
const { parties, totals } = computeOutstanding(allLines, { kind: 'payable', company: 'UIPL', asOf, ageBy: 'due' })
console.log(`Total payable per ERP: ${totals.total.toFixed(2)}  (${parties.length} vendors with open bills)\n`)
const rows = []
parties.forEach(p => {
  p.bills.forEach(b => {
    rows.push({ vendor: p.name, docNo: b.docNo, ref: b.externalRef, date: b.date, dueDate: b.dueDate, original: b.original, pending: b.pending, daysOverdue: b.daysOverdue })
  })
})
rows.sort((a, b) => (a.date || '').localeCompare(b.date || ''))
rows.forEach(r => console.log(`${r.date}  ${r.docNo.padEnd(22)} ref=${String(r.ref).padEnd(20)} ${r.vendor.padEnd(40)} pending=${r.pending.toFixed(2).padStart(12)} / orig=${r.original.toFixed(2).padStart(12)}  overdue=${r.daysOverdue}d`))

fs.writeFileSync(`${SP}/erp_open_payables.json`, JSON.stringify(rows, null, 2))
console.log(`\nWrote ${rows.length} open-bill rows to ${SP}/erp_open_payables.json`)
