import fs from 'fs'
import { deriveAllLines, manualEntryLines, mergeRequiredAccounts } from '../src/apps/finance/utils/ledger.js'

const SP = 'C:/Users/sankh/AppData/Local/Temp/claude/b499fc7b713c16bf/fb374bbd-a84c-4bda-a6c6-ebdf2bf1eb31/scratchpad'
const load = (f) => JSON.parse(fs.readFileSync(`${SP}/${f}`, 'utf8'))[0].results.map(r => ({ ...JSON.parse(r.data), id: r.id }))

const accountsRaw = load('gst_finance_accounts.json')
const invoices = load('gst_finance_invoices.json')
const vouchers = load('gst_finance_vouchers.json')
const journalEntries = load('gst_finance_journal_entries.json')
const accounts = mergeRequiredAccounts(accountsRaw)

const lines = [...deriveAllLines({ invoices, vouchers, accounts }), ...manualEntryLines(journalEntries)]

const asOf = '2026-03-31'
const code = '2910'
const rows = lines.filter(l => l.accountCode === code && l.company === 'UIPL' && (l.date || '') <= asOf)
  .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
let bal = 0
console.log(`=== ${code} Directors' Current Account ===`)
rows.forEach(r => {
  bal += (r.credit - r.debit)
  console.log(r.date, r.sourceType, r.sourceDocNumber, 'debit=', r.debit.toFixed(2).padStart(12), 'credit=', r.credit.toFixed(2).padStart(12), 'running=', bal.toFixed(2).padStart(12), r.description || '')
})
console.log(`TOTAL ${code} balance (credit-debit):`, bal.toFixed(2))
