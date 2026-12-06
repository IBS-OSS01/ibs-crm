// One layout for every customer / vendor document (tax invoice, sales order, pro-forma, credit note, debit note, purchase order),
// modelled on the Zoho Books print: logo + company block top-left, big title top-right, Bill To + dates, a dark item table with
// HSN/SAC and CGST / SGST (or IGST) columns, totals, total in words, notes, terms and the signature line.
// Both the browser print (docHtml) and the PDF (invoicePdf.js buildDocPdf) are drawn from the same model, built here.
import { amountInWords } from './indiaConstants.js'

export const fmt = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100

// 'intra' = CGST + SGST columns, 'inter' = IGST column, 'none' = no tax columns
export const taxMode = (gstLines = []) => gstLines.some(g => /IGST/i.test(g.label || '')) ? 'inter' : gstLines.length ? 'intra' : 'none'

const lineTaxable = (it) => it.taxable != null && it.taxable !== '' ? Number(it.taxable) : (Number(it.qty) || 0) * (Number(it.rate) || 0) * (1 - Math.min(100, Math.max(0, Number(it.discountPct) || 0)) / 100)

// the rows the table prints: taxable amount plus each line's own tax (zero-rated lines show "-")
export function docRows(items = [], mode) {
  return items.filter(it => (it.description || '').trim()).map(it => {
    const taxable = lineTaxable(it), rate = mode === 'none' ? 0 : Number(it.gstRate) || 0
    const tax = r2(taxable * rate / 100)
    return { description: it.description, hsn: it.hsnCode || '', qty: it.qty, unit: it.unit || '', rate: Number(it.rate) || 0, gstRate: rate, taxable: r2(taxable),
      cgst: mode === 'intra' ? r2(tax / 2) : 0, sgst: mode === 'intra' ? r2(tax / 2) : 0, igst: mode === 'inter' ? tax : 0 }
  })
}

const addrLines = (name, a, c, s, p, gstin) => [name, a, [c, s, p].filter(Boolean).join(' '), gstin ? `GSTIN ${gstin}` : ''].filter(Boolean)

export const sellerBlock = (seller = {}, fallbackName = '') => ({
  name: seller.legalName || fallbackName || '',
  lines: [seller.companyId ? `Company ID : ${seller.companyId}` : '', seller.address, [seller.city, seller.state, seller.pincode].filter(Boolean).join(' '), seller.country || 'India',
    seller.gstin ? `GSTIN ${seller.gstin}` : '', seller.phone, seller.email, seller.website].filter(Boolean),
})

// ── models ──
export function invoiceModel({ inv, items, seller, gstLines, subTotal, roundOff, total, typeLabel, symbol = '₹', totalInWords, balance = null }) {
  const mode = taxMode(gstLines)
  const bill = addrLines(inv.billToName, inv.billToAddress, inv.billToCity, inv.billToState, inv.billToPincode, inv.billToGstin)
  const ship = inv.sameShipTo !== false ? null : addrLines(inv.shipToName || inv.billToName, inv.shipToAddress, inv.shipToCity, inv.shipToState, inv.shipToPincode, inv.shipToGstin)
  return {
    title: typeLabel, numberLabel: typeLabel === 'Sales Order' ? 'SO' : '', number: inv.invoiceNumber || '', balanceDue: balance != null ? balance : null,
    seller: sellerBlock(seller, inv.company), partyLabel: 'Bill To', party: bill, shipTo: ship,
    meta: [[typeLabel === 'Sales Order' ? 'Order Date' : 'Invoice Date', inv.invoiceDate], inv.poNumber ? ['P.O. #', inv.poNumber] : null, inv.terms ? ['Terms', inv.terms] : null, inv.dueDate ? ['Due Date', inv.dueDate] : null].filter(Boolean),
    pos: inv.posState ? `${inv.posState}${inv.posStateCode ? ` (${inv.posStateCode})` : ''}` : '', subject: inv.subject || '',
    mode, rows: docRows(items, mode), gstLines, subTotal, roundOff, total, symbol, words: totalInWords ?? amountInWords(total),
    notes: inv.notes || '', terms: inv.termsAndConditions || '',
    extra: inv.isExport ? `Export supply ${inv.exportType === 'WOPAY' ? 'under Letter of Undertaking (LUT) without payment of IGST' : 'with payment of IGST'}${inv.shippingBillNo ? ` - Shipping bill ${inv.shippingBillNo}${inv.shippingBillDate ? ' dt ' + inv.shippingBillDate : ''}` : ''}` : '',
    bank: seller.bankAccount ? { name: seller.bankName || '', branch: seller.bankBranch || '', address: seller.bankBranchAddress || '', account: seller.bankAccount, ifsc: seller.ifsc || '' } : null,
  }
}

// credit note / debit note / purchase order (finance_vouchers)
export function voucherModel({ entry, voucher, seller, label, termsText = '' }) {
  const v = voucher || {}
  const gstLines = (v.gstLines || []).map(g => ({ label: g.label, rate: g.rate, amount: Number(g.amount) || 0 }))
  const mode = taxMode(gstLines)
  const items = v.items || []
  const subTotal = items.length ? items.reduce((s, i) => s + lineTaxable(i), 0) : Number(v.subTotal) || 0
  const total = Number(entry.amount ?? v.total) || 0
  const party = addrLines(entry.partyName || v.partyName, v.partyAddress, v.partyCity, v.partyState, v.partyPincode, v.partyGstin)
  const isPO = (v.voucherType || entry.kind) === 'purchase_order'
  return {
    title: label, numberLabel: '', number: entry.number || v.voucherNumber || '', balanceDue: null,
    seller: sellerBlock(seller, entry.company), partyLabel: isPO ? 'Vendor Address' : (label === 'Credit Note' ? 'Customer' : 'Vendor'), party, shipTo: null,
    meta: [[`${label} Date`, entry.date || v.date], v.refNumber ? ['Reference #', v.refNumber] : null, v.refInvoiceNumber ? ['Against Invoice', `${v.refInvoiceNumber}${v.refInvoiceDate ? ' / ' + v.refInvoiceDate : ''}`] : null,
      v.expectedDate ? ['Delivery Date', v.expectedDate] : null].filter(Boolean),
    pos: v.placeOfSupply || v.posState || '', subject: v.reason ? `Reason: ${v.reason}` : '',
    mode, rows: docRows(items, mode), gstLines, subTotal, roundOff: Number(v.roundOff) || 0, total, symbol: '₹', words: amountInWords(total),
    notes: entry.narration || v.narration || '', terms: isPO ? '' : termsText, annexure: isPO ? termsText : '', layout: isPO ? 'po' : 'std',
    deliver: isPO ? (v.deliverTo ? String(v.deliverTo).split(String.fromCharCode(10)) : [sellerBlock(seller, entry.company).name, ...sellerBlock(seller, entry.company).lines]) : null, extra: v.tds?.applicable ? `TDS (${v.tds.section} @ ${v.tds.rate}%): ${fmt(v.tds.amount)}` : '', bank: '',
  }
}

// ── HTML (browser print → "Save as PDF" also works) ──
export function docHtml(m, logoHtml = '') {
  if (m.layout === 'po') return poHtml(m, logoHtml)
  const S = m.symbol
  const tax = m.mode === 'intra' ? ['CGST', 'SGST'] : m.mode === 'inter' ? ['IGST'] : []
  const th = (t, al = 'left') => `<th style="text-align:${al}">${t}</th>`
  const taxCell = (amt, rate) => amt ? `${fmt(amt)}<div class="sm">${m.mode === 'intra' ? rate / 2 : rate}%</div>` : '-'
  const rows = m.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.description)}</td><td>${esc(r.hsn)}</td><td class="r">${esc(r.qty)}${r.unit ? ' ' + esc(r.unit) : ''}</td><td class="r">${fmt(r.rate)}</td>
    ${tax.map(t => `<td class="r">${taxCell(t === 'CGST' ? r.cgst : t === 'SGST' ? r.sgst : r.igst, r.gstRate)}</td>`).join('')}<td class="r">${fmt(r.taxable)}</td></tr>`).join('')
  const meta = m.meta.map(([k, v]) => `<div class="mrow"><span>${esc(k)} :</span><b>${esc(v)}</b></div>`).join('')
  const party = (lines) => lines.map((l, i) => i === 0 ? `<b>${esc(l)}</b>` : esc(l)).join('<br>')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(m.title)} ${esc(m.number)}</title><style>
  body{font-family:'Ubuntu','Segoe UI',Arial,sans-serif;font-size:12px;color:#222;margin:0;padding:34px 40px}
  .top{display:flex;justify-content:space-between;align-items:flex-start}.ttl{text-align:right}.ttl h1{font-size:34px;font-weight:400;margin:0;text-transform:uppercase}
  .sm{font-size:10px;color:#777}.seller{margin-top:10px;line-height:1.45;font-size:11.5px}.seller b{font-size:12.5px}
  .mid{display:flex;justify-content:space-between;margin-top:34px}.mrow{display:flex;gap:40px;justify-content:space-between;min-width:260px;margin-bottom:8px}.mrow span{color:#444}
  table{width:100%;border-collapse:collapse;margin-top:22px}th{background:#3c3d3a;color:#fff;font-weight:600;padding:9px 8px;font-size:11.5px;text-align:left}
  td{padding:10px 8px;border-bottom:1px solid #ddd;vertical-align:top}.r{text-align:right;white-space:nowrap}
  .tot{margin-left:auto;width:300px;margin-top:10px}.tot div{display:flex;justify-content:space-between;padding:7px 8px}.tot .b{font-weight:700}
  .band{background:#f4f4f2;font-weight:700}.words{display:flex;justify-content:flex-end;gap:14px;margin-top:10px;font-size:11.5px}.words i{font-weight:700;max-width:230px}
  h4{font-weight:400;font-size:13px;margin:26px 0 6px}pre{font-family:inherit;white-space:pre-wrap;margin:0;font-size:11px}
  @media print{body{padding:14px 18px}tr{page-break-inside:avoid}}</style></head><body>
  <div class="top"><div>${logoHtml}</div><div class="ttl"><h1>${esc(m.title)}</h1>
    <div><b># ${esc(m.numberLabel ? m.numberLabel + '-' : '')}${esc(m.number)}</b></div>
    ${m.balanceDue != null ? `<div style="margin-top:18px" class="sm"><b style="color:#222">Balance Due</b></div><div style="font-size:16px;font-weight:700">${S}${fmt(m.balanceDue)}</div>` : ''}</div></div>
  <div class="seller"><b>${esc(m.seller.name.toUpperCase())}</b><br>${m.seller.lines.map(esc).join('<br>')}</div>
  <div class="mid"><div style="line-height:1.5;max-width:330px"><div style="font-size:13px;margin-bottom:2px">${esc(m.partyLabel)}</div>${party(m.party)}
    ${m.shipTo ? `<div style="font-size:13px;margin:10px 0 2px">Ship To</div>${party(m.shipTo)}` : ''}</div><div>${meta}</div></div>
  ${m.pos ? `<div style="margin-top:22px">Place Of Supply: ${esc(m.pos)}</div>` : ''}
  ${m.subject ? `<div style="margin-top:20px">Subject :<br><span style="line-height:2">${esc(m.subject)}</span></div>` : ''}
  <table><thead><tr>${th('#')}${th('Item &amp; Description')}${th('HSN/SAC')}${th('Qty', 'right')}${th('Rate', 'right')}${tax.map(t => th(t, 'right')).join('')}${th('Amount', 'right')}</tr></thead><tbody>${rows}</tbody></table>
  <div class="tot"><div><span>Sub Total</span><span>${fmt(m.subTotal)}</span></div>
    ${m.gstLines.map(g => `<div><span>${esc(g.label)}</span><span>${fmt(g.amount)}</span></div>`).join('')}
    ${Math.abs(m.roundOff) > 0.004 ? `<div><span>Rounding</span><span>${fmt(m.roundOff)}</span></div>` : ''}
    <div class="b" style="border-top:1px solid #ddd"><span>Total</span><span>${S}${fmt(m.total)}</span></div>
    ${m.balanceDue != null ? `<div class="band"><span>Balance Due</span><span>${S}${fmt(m.balanceDue)}</span></div>` : ''}</div>
  <div class="words"><span>Total In Words:</span><i>${esc(m.words)}</i></div>
  ${m.extra ? `<div style="margin-top:10px;font-size:11px">${esc(m.extra)}</div>` : ''}
  ${m.notes ? `<h4>Notes</h4><pre>${esc(m.notes)}</pre>` : ''}
  ${m.terms ? `<h4>Terms &amp; Conditions</h4><pre>${esc(m.terms)}</pre>` : ''}
  ${m.bank ? `<div style="margin-top:16px;padding:10px 14px;background:#f2f7fb;border:1px solid #cfe0ec;border-radius:6px;font-size:11px;line-height:1.7">
    <b style="color:#1a4971">Bank Details for Payment</b><br>
    ${esc(m.bank.name)}${m.bank.branch ? ', ' + esc(m.bank.branch) : ''}<br>
    A/C No: <b>${esc(m.bank.account)}</b> &nbsp;|&nbsp; IFSC: <b>${esc(m.bank.ifsc)}</b>
    ${m.bank.address ? `<br>${esc(m.bank.address)}` : ''}
  </div>` : ''}
  <div style="margin-top:20px;font-size:10px;color:#777">This is a digitally generated document and does not require a signature or authorised signatory.</div>
  </body></html>`
}

// Terms & conditions run on their own pages after the document, as an annexure, set full width and justified
export const annexureHtml = (text) => String(text || '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).map(b => {
  if (/^# /.test(b)) return `<h3 style="margin:0 0 10px;font-size:14px">${esc(b.slice(2))}</h3>`
  if (/^## /.test(b)) return `<h4 style="margin:12px 0 3px;font-size:11.5px">${esc(b.slice(3))}</h4>`
  return `<p style="margin:3px 0;font-size:10.5px;line-height:1.45;text-align:justify">${esc(b)}</p>`
}).join('')

// Purchase order: boxed grid like the Zoho PO (no per-line tax columns), terms as Annexure A
export function poHtml(m, logoHtml = '') {
  const S = m.symbol
  const rows = m.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.description)}</td><td>${esc(r.hsn)}</td><td class="r">${esc(r.qty)}${r.unit ? '<br>' + esc(r.unit) : ''}</td><td class="r">${fmt(r.rate)}</td><td class="r">${fmt(r.taxable)}</td></tr>`).join('')
  const lines = (a) => a.map((l, i) => i === 0 ? `<b>${esc(l)}</b>` : esc(l)).join('<br>')
  const meta = m.meta.map(([k, v]) => `<tr><td style="border:0;padding:1px 0;width:120px;color:#555">${esc(k)}</td><td style="border:0;padding:1px 0"><b>: ${esc(v)}</b></td></tr>`).join('')
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(m.title)} ${esc(m.number)}</title><style>
  body{font-family:'Ubuntu','Segoe UI',Arial,sans-serif;font-size:11.5px;color:#222;margin:0;padding:24px}
  .box{border:1px solid #888}table{width:100%;border-collapse:collapse}td,th{padding:5px 8px;vertical-align:top}.r{text-align:right;white-space:nowrap}
  .g td,.g th{border:1px solid #888}.items th{background:#f1f1ef;text-align:left;border:1px solid #888}.items td{border-left:1px solid #888;border-right:1px solid #888;border-bottom:1px solid #ddd}
  .ann{page-break-before:always}@media print{body{padding:10px}tr{page-break-inside:avoid}}</style></head><body>
  <div class="box"><table><tr><td style="width:150px;padding:10px">${logoHtml}</td>
   <td style="padding:10px 0"><b style="font-size:15px">${esc(m.seller.name.toUpperCase())}</b><div style="font-size:10.5px;line-height:1.4;margin-top:4px">${m.seller.lines.map(esc).join('<br>')}</div></td>
   <td style="text-align:right;font-size:26px;width:200px;vertical-align:middle;padding-right:14px;line-height:1.15">${esc(m.title.toUpperCase())}</td></tr></table>
  <table class="g"><tr><td style="width:50%"><table>${`<tr><td style="border:0;padding:1px 0;width:120px;color:#555">${esc(m.title)}#</td><td style="border:0;padding:1px 0"><b>: ${esc(m.number)}</b></td></tr>`}${meta}</table></td>
    <td>${m.pos ? `<span style="color:#555">Place Of Supply</span> <b style="float:right">: ${esc(m.pos)}</b>` : ''}</td></tr>
   <tr><th style="text-align:left;background:#f1f1ef">${esc(m.partyLabel)}</th><th style="text-align:left;background:#f1f1ef">Deliver To</th></tr>
   <tr><td style="line-height:1.5">${lines(m.party)}</td><td style="line-height:1.5">${(m.deliver || []).map(esc).join('<br>')}</td></tr></table>
  <table class="items"><thead><tr><th style="width:26px">#</th><th>Item &amp; Description</th><th style="width:80px">HSN/SAC</th><th class="r" style="width:60px">Qty</th><th class="r" style="width:80px">Rate</th><th class="r" style="width:95px">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <table style="border-top:1px solid #888"><tr><td style="width:55%;font-size:11px">${m.notes ? `<span style="color:#555">Notes</span><br>${esc(m.notes)}<br><br>` : ''}${m.annexure ? '<i>Terms &amp; Conditions: see Annexure A attached.</i>' : ''}
   <div style="margin-top:30px;color:#555">Amount in words: <i style="color:#222">${esc(m.words)}</i></div></td>
   <td><table style="margin-left:auto;width:260px"><tr><td>Sub Total</td><td class="r">${fmt(m.subTotal)}</td></tr>${m.gstLines.map(g => `<tr><td>${esc(g.label)}</td><td class="r">${fmt(g.amount)}</td></tr>`).join('')}
    ${Math.abs(m.roundOff) > 0.004 ? `<tr><td>Rounding</td><td class="r">${fmt(m.roundOff)}</td></tr>` : ''}
    <tr><td><b>Total</b></td><td class="r"><b>${S}${fmt(m.total)}</b></td></tr></table>
    <div style="margin-top:46px;text-align:center;color:#999;font-size:9px;border-top:1px solid #ccc;padding-top:4px">This is a digitally generated document and does not require a signature or authorised signatory.</div></td></tr></table></div>
  ${m.annexure ? `<div class="ann"><div style="text-align:right;color:#555;font-size:10px">${esc(m.title)} ${esc(m.number)}</div><h2 style="margin:6px 0 14px;font-size:16px">Annexure A</h2>${annexureHtml(m.annexure)}</div>` : ''}
  </body></html>`
}
