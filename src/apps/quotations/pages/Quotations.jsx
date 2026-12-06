// A standalone Quotations module — Projects quotes (UIPL or Wayzim, the customer's choice) and Services quotes
// (always UIPL). Each prints with that company's own logo and letterhead, same engine Sales → Invoices uses for
// its "Quotation" (pro-forma) documents, but its own numbered series and its own simple list, outside Finance.
import React, { useState, useEffect } from 'react'
import { collection, getDocs, addDoc, updateDoc, doc, getDoc, getCachedSnap, numbered } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { INDIA_STATES, amountInWords } from '../../finance/utils/indiaConstants.js'
import { todayStr, num, r2 } from '../../finance/utils/financeConstants.js'
import { computeVoucherTotals } from '../../finance/utils/taxCalc.js'
import SearchSelect from '../../finance/components/SearchSelect.jsx'
import { buildDocPdf, downloadPdf } from '../../finance/utils/invoicePdf.js'
import { invoiceModel, docHtml } from '../../finance/utils/docLayout.js'
import { printLogoHtml, logoPng } from '../../../lib/brandLogo.js'
import { companyLabel } from '../../../lib/companyNames.js'

const UNITS = ['pcs', 'nos', 'set', 'kg', 'ltr', 'mtr', 'sqft', 'hours', 'days', 'lot']
// customsDutyPct: reference-only import duty on cross-border (Wayzim/USD) lines — matches the "Customs duty (8.25%)"
// column on the real commercial-offer sheets; not fed into computeVoucherTotals's GST math, which stays domestic-only.
const newItem = () => ({ description: '', hsnCode: '', qty: 1, unit: 'pcs', rate: '', discountPct: '', gstRate: 18, customsDutyPct: '' })
// Base (post-discount, pre-duty) amount for one line — same formula taxCalc.js uses for `taxable`.
const lineBase = (it) => r2(num(it.qty) * num(it.rate) * (1 - Math.min(100, Math.max(0, num(it.discountPct))) / 100))
const lineDuty = (it) => r2(lineBase(it) * num(it.customsDutyPct) / 100)
const lineInclDuty = (it) => r2(lineBase(it) + lineDuty(it))
const getFY = () => { const d = new Date(); const y = d.getFullYear(); const m = d.getMonth() + 1; const s = m >= 4 ? y : y - 1; return `${String(s).slice(2)}-${String(s + 1).slice(2)}` }
const STATUS = { draft: 'bg-slate-100 text-slate-600', sent: 'bg-blue-100 text-blue-700', accepted: 'bg-green-100 text-green-700', rejected: 'bg-red-100 text-red-700' }
const STATUS_LABEL = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted', rejected: 'Rejected' }

const emptyForm = (company) => ({
  company, customerId: '', billToName: '', billToAddress: '', billToCity: '', billToState: '', billToPincode: '', billToGstin: '',
  quoteDate: todayStr(), validUntil: '', subject: '', posState: '', posStateCode: '', applyGst: true, notes: '', termsAndConditions: '',
  currency: 'INR', fxRate: '',
})

const inp = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
function FRow({ label, req, children, hint }) {
  return (
    <div className="flex gap-4 items-start">
      <label className={`w-44 shrink-0 pt-2 text-sm ${req ? 'text-red-500' : 'text-slate-700'}`}>{label}{req ? '*' : ''}</label>
      <div className="flex-1 min-w-0">{children}{hint && <p className="text-xs text-slate-400 mt-1">{hint}</p>}</div>
    </div>
  )
}

// quoteType: 'project' (company picker: UIPL or Wayzim) or 'service' (always UIPL)
export default function Quotations({ quoteType }) {
  const { user, userProfile } = useAuth()
  const fixedCompany = quoteType === 'service' ? 'UIPL' : null
  const [quotes, setQuotes] = useState([])
  const [customers, setCustomers] = useState([])
  const [sellers, setSellers] = useState({})
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState('list')
  const [editingId, setEditingId] = useState('')
  const [form, setForm] = useState(emptyForm(fixedCompany || 'UIPL'))
  const [items, setItems] = useState([newItem()])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => { loadAll() }, [])

  const loadAll = async () => {
    try {
      const [qSnap, custSnap, uiplSnap, wayzimSnap] = await Promise.all([
        getCachedSnap('finance_quotations'),
        getCachedSnap('crm_customers'),
        getDoc(doc(db, 'company_settings', 'UIPL')),
        getDoc(doc(db, 'company_settings', 'Wayzim')),
      ])
      const qData = []; qSnap.forEach(d => qData.push({ id: d.id, ...d.data() }))
      qData.sort((a, b) => (b.quoteDate || '').localeCompare(a.quoteDate || ''))
      setQuotes(qData.filter(x => (x.quoteType || 'project') === quoteType))
      const custData = []; custSnap.forEach(d => custData.push({ id: d.id, ...d.data() }))
      setCustomers(custData)
      const sellersMap = {}
      if (uiplSnap.exists()) sellersMap.UIPL = uiplSnap.data()
      if (wayzimSnap.exists()) sellersMap.Wayzim = wayzimSnap.data()
      setSellers(sellersMap)
    } catch (e) { console.error(e) }
    finally { setLoading(false) }
  }

  const seller = sellers[form.company] || {}

  const quoteSeries = async (company) => {
    const fy = getFY()
    const typeCode = quoteType === 'service' ? 'QTN-SVC' : 'QTN-PRJ'
    const prefix = `${company}/${typeCode}/${fy}/`
    const snap = await getCachedSnap('finance_quotations')
    let max = 0
    snap.forEach(d => { const n = d.data().quoteNumber || ''; if (n.startsWith(prefix)) max = Math.max(max, parseInt(n.replace(prefix, '')) || 0) })
    return { floor: max + 1, counterId: `qtn_${company}_${typeCode}_${fy}`, format: (n) => `${prefix}${String(n).padStart(3, '0')}` }
  }

  const handleCustomerChange = (customerId) => {
    const cust = customers.find(c => c.id === customerId)
    if (!cust) { setForm(p => ({ ...p, customerId, billToName: '', billToAddress: '', billToCity: '', billToState: '', billToPincode: '', billToGstin: '' })); return }
    const posState = cust.state || ''
    const posStateCode = INDIA_STATES.find(s => s.name === posState)?.code || ''
    setForm(p => ({ ...p, customerId, billToName: cust.shopName || '', billToAddress: cust.address || '', billToCity: cust.city || '', billToState: posState, billToPincode: cust.pincode || '', billToGstin: cust.gstin || '', posState, posStateCode }))
  }
  const handlePosChange = (stateName) => {
    const code = INDIA_STATES.find(s => s.name === stateName)?.code || ''
    setForm(p => ({ ...p, posState: stateName, posStateCode: code }))
  }
  const updateItem = (idx, field, val) => setItems(prev => prev.map((it, i) => i === idx ? { ...it, [field]: val } : it))
  const addRow = () => setItems(prev => [...prev, newItem()])
  const removeRow = (idx) => setItems(prev => prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev)

  const supplyType = () => (seller.stateCode && form.posStateCode && seller.stateCode === form.posStateCode) ? 'intra' : 'inter'
  const totals = computeVoucherTotals(items, { supplyType: supplyType(), applyGst: form.applyGst })

  const goBack = () => { setEditingId(''); setForm(emptyForm(fixedCompany || 'UIPL')); setItems([newItem()]); setError(''); setView('list') }

  const handleSave = async (e) => {
    e.preventDefault(); setError('')
    if (!form.billToName.trim()) { setError('Customer / Bill To name is required'); return }
    if (items.every(it => !it.description.trim())) { setError('Add at least one line item'); return }
    setSaving(true)
    try {
      const prev = editingId ? quotes.find(x => x.id === editingId) : null
      const lines = items.filter(it => it.description.trim())
      const t = computeVoucherTotals(lines, { supplyType: supplyType(), applyGst: form.applyGst })
      const customsDutyTotal = r2(lines.reduce((s, it) => s + lineDuty(it), 0))
      const inclDutyTotal = r2(t.subTotal + customsDutyTotal)
      const inrEquivalentTotal = form.currency === 'USD' && num(form.fxRate) ? r2(inclDutyTotal * num(form.fxRate)) : null
      const payload = {
        ...form, quoteType, company: fixedCompany || form.company,
        sellerName: seller.legalName || form.company, sellerGstin: seller.gstin || '', sellerState: seller.state || '', sellerStateCode: seller.stateCode || '',
        items: lines, subTotal: t.subTotal, gstLines: t.gstLines, roundOff: t.roundOff, total: t.total, totalInWords: amountInWords(t.total),
        customsDutyTotal, inclDutyTotal, inrEquivalentTotal,
        status: prev ? prev.status : 'draft',
        ...(prev ? { updatedBy: user.uid, updatedAt: new Date().toISOString() } : { createdBy: user.uid, createdByName: userProfile?.name || user.email || '', createdAt: new Date().toISOString() }),
      }
      if (prev) {
        await updateDoc(doc(db, 'finance_quotations', editingId), payload)
        setQuotes(list => list.map(x => x.id === editingId ? { ...x, ...payload } : x))
      } else {
        const series = await quoteSeries(payload.company)
        const ref = doc(collection(db, 'finance_quotations'))
        const number = await numbered(series.counterId, series.floor, (n, tx) => { const num = series.format(n); tx.set(ref, { ...payload, quoteNumber: num }); return num })
        setQuotes(list => [{ id: ref.id, ...payload, quoteNumber: number }, ...list])
      }
      goBack()
    } catch (err) { setError('Error: ' + err.message) }
    finally { setSaving(false) }
  }

  const startEdit = (quote) => {
    setForm({ ...emptyForm(fixedCompany || quote.company), ...Object.fromEntries(Object.keys(emptyForm(quote.company)).map(k => [k, quote[k] ?? emptyForm(quote.company)[k]])), customerId: quote.customerId || '' })
    setItems((quote.items || []).length ? quote.items.map(i => ({ ...newItem(), ...i })) : [newItem()])
    setEditingId(quote.id); setError(''); setView('form')
  }
  const startClone = (quote) => {
    setForm({ ...emptyForm(fixedCompany || quote.company), ...Object.fromEntries(Object.keys(emptyForm(quote.company)).map(k => [k, quote[k] ?? emptyForm(quote.company)[k]])), customerId: quote.customerId || '', quoteDate: todayStr(), validUntil: '' })
    setItems((quote.items || []).length ? quote.items.map(i => ({ ...newItem(), ...i })) : [newItem()])
    setEditingId(''); setError(''); setView('form')
  }
  const setStatus = async (quote, status) => {
    await updateDoc(doc(db, 'finance_quotations', quote.id), { status, updatedAt: new Date().toISOString(), updatedBy: user.uid })
    setQuotes(list => list.map(x => x.id === quote.id ? { ...x, status } : x))
  }

  const docModel = (quote) => {
    const s = { legalName: quote.sellerName, gstin: quote.sellerGstin, state: quote.sellerState, stateCode: quote.sellerStateCode, ...sellers[quote.company] }
    const hasDuty = Number(quote.customsDutyTotal) > 0
    const symbol = quote.currency === 'USD' ? '$' : '₹'
    const total = hasDuty ? quote.inclDutyTotal : quote.total
    const dutyNote = hasDuty
      ? `Customs duty of ${symbol}${Number(quote.customsDutyTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 })} is included for reference only.${quote.inrEquivalentTotal != null ? ` Converted at ${symbol}1 = ₹${quote.fxRate} for reference: ≈ ₹${Number(quote.inrEquivalentTotal).toLocaleString('en-IN')}.` : ''}`
      : ''
    const notes = [quote.notes, dutyNote].filter(Boolean).join('\n\n')
    return invoiceModel({ inv: { ...quote, notes, invoiceDate: quote.quoteDate, invoiceNumber: quote.quoteNumber, dueDate: quote.validUntil, terms: quote.validUntil ? `Valid until ${quote.validUntil}` : '' }, items: quote.items || [], seller: s, gstLines: hasDuty ? [] : quote.gstLines, subTotal: quote.subTotal, roundOff: hasDuty ? 0 : quote.roundOff, total, typeLabel: 'Quotation', symbol, totalInWords: hasDuty ? '' : quote.totalInWords })
  }
  const printQuote = async (quote) => {
    const s = { legalName: quote.sellerName, gstin: quote.sellerGstin, state: quote.sellerState, stateCode: quote.sellerStateCode, ...sellers[quote.company] }
    const html = docHtml(docModel(quote), printLogoHtml(s.logoDataUrl, { height: 90, alt: s.legalName || quote.company }))
    const w = window.open('', '_blank'); w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 400)
  }
  const downloadQuote = async (quote) => {
    const s = { legalName: quote.sellerName, gstin: quote.sellerGstin, state: quote.sellerState, stateCode: quote.sellerStateCode, ...sellers[quote.company] }
    const logo = await logoPng(s.logoDataUrl)
    downloadPdf(await buildDocPdf(docModel(quote), logo), `${quote.quoteNumber || 'Quotation'}.pdf`)
  }

  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = quotes.filter(x => !words.length || words.every(w => [x.quoteNumber, x.billToName, x.subject, x.quoteDate, x.total].some(v => String(v ?? '').toLowerCase().includes(w))))

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>

  if (view === 'form') {
    const billLines = [form.billToAddress, [form.billToCity, form.billToState, form.billToPincode].filter(Boolean).join(', ')].filter(Boolean)
    return (
      <div className="max-w-4xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <button onClick={goBack} className="text-slate-400 hover:text-slate-600">← Back</button>
          <h2 className="text-xl font-semibold text-slate-900">{editingId ? 'Edit' : 'New'} {quoteType === 'service' ? 'Services' : 'Projects'} Quotation</h2>
        </div>
        {error && <div className="mb-3 p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}
        <form onSubmit={handleSave} className="space-y-4 bg-white rounded-2xl shadow-card border border-slate-200/70 p-6">
          <FRow label="Company" req>
            {fixedCompany ? (
              <div className="max-w-sm px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-sm text-slate-700">{seller.legalName || companyLabel('UIPL')} <span className="text-xs text-slate-400">(Services quotes are always UIPL)</span></div>
            ) : editingId ? (
              <div className="max-w-sm px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-700">{seller.legalName || form.company}</div>
            ) : (
              <select className={`${inp} max-w-sm`} value={form.company} onChange={e => setForm(p => ({ ...p, company: e.target.value, posState: '', posStateCode: '' }))}>
                <option value="UIPL">{sellers.UIPL?.legalName || companyLabel('UIPL')}</option>
                <option value="Wayzim">{sellers.Wayzim?.legalName || companyLabel('Wayzim')}</option>
              </select>
            )}
          </FRow>
          <FRow label="Customer Name" req>
            <SearchSelect className={inp} value={form.customerId} onChange={handleCustomerChange} placeholder="Select or add a customer" options={customers.map(c => ({ value: c.id, label: c.shopName }))} />
            <input className={`${inp} mt-2`} value={form.billToName} onChange={e => setForm(p => ({ ...p, billToName: e.target.value }))} placeholder="Name on the quotation" required />
          </FRow>
          <FRow label="Billing Address"><input className={inp} value={form.billToAddress} onChange={e => setForm(p => ({ ...p, billToAddress: e.target.value }))} placeholder="Street address" />
            <div className="grid grid-cols-2 gap-2 mt-2"><input className={inp} value={form.billToCity} onChange={e => setForm(p => ({ ...p, billToCity: e.target.value }))} placeholder="City" /><input className={inp} value={form.billToPincode} onChange={e => setForm(p => ({ ...p, billToPincode: e.target.value }))} placeholder="Pincode" /></div>
            {billLines.length > 0 && <p className="text-xs text-slate-400 mt-1">{billLines.join(' · ')}</p>}
          </FRow>
          <FRow label="Place of Supply">
            <select className={`${inp} max-w-sm`} value={form.posState} onChange={e => handlePosChange(e.target.value)}><option value="">— select state —</option>{INDIA_STATES.map(s => <option key={s.code} value={s.name}>{s.name} ({s.code})</option>)}</select>
          </FRow>
          <div className="grid grid-cols-2 gap-4">
            <FRow label="Quote Date" req><input type="date" className={`${inp} max-w-sm`} value={form.quoteDate} onChange={e => setForm(p => ({ ...p, quoteDate: e.target.value }))} required /></FRow>
            <FRow label="Valid Until"><input type="date" className={`${inp} max-w-sm`} value={form.validUntil} onChange={e => setForm(p => ({ ...p, validUntil: e.target.value }))} /></FRow>
          </div>
          <FRow label="Subject"><input className={inp} value={form.subject} onChange={e => setForm(p => ({ ...p, subject: e.target.value }))} placeholder="e.g. Supply of 12 gear motors" /></FRow>
          <div className="grid grid-cols-2 gap-4">
            <FRow label="Currency" hint="USD for cross-border Wayzim supply quoted CIF/FOB; INR for domestic.">
              <select className={`${inp} max-w-sm`} value={form.currency} onChange={e => setForm(p => ({ ...p, currency: e.target.value }))}>
                <option value="INR">₹ INR</option><option value="USD">$ USD</option>
              </select>
            </FRow>
            {form.currency === 'USD' && (
              <FRow label="FX Rate (USD→INR)" hint="Reference rate only, shown on the quote like the Wayzim sheets do.">
                <input type="number" className={`${inp} max-w-sm`} value={form.fxRate} onChange={e => setForm(p => ({ ...p, fxRate: e.target.value }))} min="0" step="0.01" placeholder="e.g. 93" />
              </FRow>
            )}
          </div>
          <FRow label="Apply GST"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.applyGst} onChange={e => setForm(p => ({ ...p, applyGst: e.target.checked }))} />Show GST on this quotation</label></FRow>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-sm min-w-[900px]">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase"><tr>
                <th className="text-left px-2 py-2">Description</th><th className="text-left px-2 py-2 w-24">HSN/SAC</th>
                <th className="text-right px-2 py-2 w-20">Qty</th><th className="text-left px-2 py-2 w-20">Unit</th>
                <th className="text-right px-2 py-2 w-24">Rate</th><th className="text-right px-2 py-2 w-20">Disc%</th>
                <th className="text-right px-2 py-2 w-20">GST%</th><th className="text-right px-2 py-2 w-20">Duty%</th>
                <th className="text-right px-2 py-2 w-28">Total{form.currency === 'USD' ? ' (incl. duty)' : ''}</th><th className="w-8" />
              </tr></thead>
              <tbody>
                {items.map((it, i) => {
                  const inclDuty = lineInclDuty(it)
                  const inr = form.currency === 'USD' && num(form.fxRate) ? r2(inclDuty * num(form.fxRate)) : null
                  return (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="px-2 py-1.5"><input className={inp} value={it.description} onChange={e => updateItem(i, 'description', e.target.value)} placeholder="Item / service description" /></td>
                      <td className="px-2 py-1.5"><input className={inp} value={it.hsnCode} onChange={e => updateItem(i, 'hsnCode', e.target.value)} /></td>
                      <td className="px-2 py-1.5"><input type="number" className={`${inp} text-right`} value={it.qty} onChange={e => updateItem(i, 'qty', e.target.value)} min="0" /></td>
                      <td className="px-2 py-1.5"><select className={inp} value={it.unit} onChange={e => updateItem(i, 'unit', e.target.value)}>{UNITS.map(u => <option key={u}>{u}</option>)}</select></td>
                      <td className="px-2 py-1.5"><input type="number" className={`${inp} text-right`} value={it.rate} onChange={e => updateItem(i, 'rate', e.target.value)} min="0" /></td>
                      <td className="px-2 py-1.5"><input type="number" className={`${inp} text-right`} value={it.discountPct} onChange={e => updateItem(i, 'discountPct', e.target.value)} min="0" max="100" /></td>
                      <td className="px-2 py-1.5"><input type="number" className={`${inp} text-right`} value={it.gstRate} onChange={e => updateItem(i, 'gstRate', e.target.value)} min="0" /></td>
                      <td className="px-2 py-1.5"><input type="number" className={`${inp} text-right`} value={it.customsDutyPct} onChange={e => updateItem(i, 'customsDutyPct', e.target.value)} min="0" step="0.01" placeholder="e.g. 8.25" /></td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap">
                        {form.currency === 'USD' ? `$${inclDuty.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : `₹${inclDuty.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`}
                        {inr != null && <div className="text-xs text-slate-400">≈ ₹{inr.toLocaleString('en-IN')}</div>}
                      </td>
                      <td className="px-2 py-1.5 text-center"><button type="button" onClick={() => removeRow(i)} className="text-red-400 hover:text-red-600">✕</button></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <button type="button" onClick={addRow} className="m-2 text-sm text-blue-600 hover:underline">+ Add row</button>
          </div>

          <div className="flex justify-end">
            <div className="w-72 text-sm space-y-1">
              {(() => {
                const sym = form.currency === 'USD' ? '$' : '₹'
                const dutyTotal = r2(items.reduce((s, it) => s + lineDuty(it), 0))
                const inclDutyTotal = r2(totals.subTotal + dutyTotal)
                const inrEquivalent = form.currency === 'USD' && num(form.fxRate) ? r2(inclDutyTotal * num(form.fxRate)) : null
                return (
                  <>
                    <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span>{sym}{totals.subTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                    {dutyTotal > 0 && <div className="flex justify-between text-slate-500"><span>Customs Duty (reference)</span><span>{sym}{dutyTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>}
                    {form.applyGst && totals.gstLines.map((g, i) => <div key={i} className="flex justify-between text-slate-500"><span>{g.label}</span><span>₹{g.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>)}
                    {dutyTotal > 0 ? (
                      <div className="flex justify-between font-bold text-base border-t pt-1"><span>Total incl. duty</span><span>{sym}{inclDutyTotal.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                    ) : (
                      <div className="flex justify-between font-bold text-base border-t pt-1"><span>Total</span><span>₹{totals.total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span></div>
                    )}
                    {inrEquivalent != null && <div className="flex justify-between text-slate-400 text-xs"><span>≈ INR (@ {form.fxRate})</span><span>₹{inrEquivalent.toLocaleString('en-IN')}</span></div>}
                  </>
                )
              })()}
            </div>
          </div>

          <FRow label="Notes"><textarea className={inp} rows={2} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} /></FRow>
          <FRow label="Terms &amp; Conditions"><textarea className={inp} rows={3} value={form.termsAndConditions} onChange={e => setForm(p => ({ ...p, termsAndConditions: e.target.value }))} /></FRow>

          <div className="flex gap-3 pt-2">
            <button type="submit" disabled={saving} className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">{saving ? 'Saving…' : editingId ? 'Update Quotation' : 'Save Quotation'}</button>
            <button type="button" onClick={goBack} className="px-6 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg">Cancel</button>
          </div>
        </form>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">{quoteType === 'service' ? 'Services' : 'Projects'} Quotations</h2>
          <p className="text-slate-500 text-sm">{quoteType === 'service' ? 'Always issued as UIPL.' : 'Issue as UIPL or Wayzim — each prints with that company\'s own logo.'}</p>
        </div>
        <button onClick={() => { setForm(emptyForm(fixedCompany || 'UIPL')); setItems([newItem()]); setEditingId(''); setView('form') }} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg">+ New Quotation</button>
      </div>
      <input className={`${inp} max-w-md`} value={q} onChange={e => setQ(e.target.value)} placeholder="Search quotations — number, customer, subject…" />
      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider"><tr>
            <th className="text-left px-4 py-3">Quote #</th><th className="text-left px-4 py-3">Date</th><th className="text-left px-4 py-3">Company</th>
            <th className="text-left px-4 py-3">Customer</th><th className="text-right px-4 py-3">Total</th><th className="text-center px-4 py-3">Status</th><th className="text-right px-4 py-3">Actions</th>
          </tr></thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map(x => (
              <tr key={x.id}>
                <td className="px-4 py-3 font-mono text-xs">{x.quoteNumber}</td>
                <td className="px-4 py-3 text-slate-500">{x.quoteDate}</td>
                <td className="px-4 py-3">{companyLabel(x.company)}</td>
                <td className="px-4 py-3">{x.billToName}</td>
                <td className="px-4 py-3 text-right font-medium">
                  {x.currency === 'USD' ? '$' : '₹'}{(Number(x.customsDutyTotal) > 0 ? Number(x.inclDutyTotal) : Number(x.total) || 0).toLocaleString('en-IN')}
                </td>
                <td className="px-4 py-3 text-center"><span className={`px-2 py-0.5 rounded-full text-xs font-bold ${STATUS[x.status] || STATUS.draft}`}>{STATUS_LABEL[x.status] || 'Draft'}</span></td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                  {x.status === 'draft' && <button onClick={() => setStatus(x, 'sent')} className="text-blue-600 hover:underline">Mark Sent</button>}
                  {x.status === 'sent' && <><button onClick={() => setStatus(x, 'accepted')} className="text-green-600 hover:underline">Accepted</button><button onClick={() => setStatus(x, 'rejected')} className="text-red-600 hover:underline">Rejected</button></>}
                  <button onClick={() => printQuote(x)} className="text-slate-600 hover:underline">Print</button>
                  <button onClick={() => downloadQuote(x)} className="text-slate-600 hover:underline">PDF</button>
                  <button onClick={() => startEdit(x)} className="text-blue-600 hover:underline">Edit</button>
                  <button onClick={() => startClone(x)} className="text-slate-600 hover:underline">Clone</button>
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={7} className="text-center py-8 text-slate-400">No quotations yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
