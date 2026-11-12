// Annual salary & tax statement for one employee and financial year. A summary built from this system's salary slips;
// NOT the TRACES Form 16 (Part A needs the filed quarterly TDS returns). pdf-lib is loaded on demand.
import { annualTax, fyStartYear, slipGross } from './statutory.js'

const A4 = [595.28, 841.89]
const M = 30
const num = (v) => Number(v) || 0
const clean = (s) => String(s ?? '').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
const money = (n) => num(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function taxStatementData(emp, slips, fy) {
  const from = `${fy}-04`, to = `${fy + 1}-03`
  const rows = slips.filter(s => s.month >= from && s.month <= to).sort((a, b) => a.month.localeCompare(b.month)).map(s => {
    const gross = slipGross(s, emp)
    return { month: s.month, gross, pf: num(s.pfEmployee) || num(s.greythrReference?.pf), pt: num(s.ptEmployee), tds: num(s.tdsEmployee) || num(s.greythrReference?.tds), net: num(s.netSalary), approx: !!s.breakdownIncomplete && !(Array.isArray(s.earnings) && s.earnings.length) }
  })
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0)
  const gross = sum('gross') + num(emp.prevEmployerIncome)
  const regime = emp.taxRegime === 'old' ? 'old' : 'new'
  const t = annualTax(gross, regime, emp.taxDeductionsOld)
  const tds = sum('tds') + num(emp.prevEmployerTds)
  return { rows, gross, regime, taxable: t.taxable, tax: t.tax, tds, balance: t.tax - tds, approx: rows.some(r => r.approx) }
}

export async function buildTaxStatementPdf({ logo = null, company = {}, emp = {}, slips = [], fy }) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const D = taxStatementData(emp, slips, fy)
  const doc = await PDFDocument.create()
  doc.setTitle(`Salary and tax statement FY ${fy}-${String(fy + 1).slice(2)}`)
  const serif = await doc.embedFont(StandardFonts.TimesRoman), serifB = await doc.embedFont(StandardFonts.TimesRomanBold)
  const page = doc.addPage(A4), W = A4[0] - 2 * M, cx = A4[0] / 2
  const text = (t, x, y, { size = 9, f = serif, align = 'left' } = {}) => {
    const s = clean(t); const w = f.widthOfTextAtSize(s, size)
    page.drawText(s, { x: align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, y, size, font: f, color: rgb(0.1, 0.1, 0.1) })
  }
  const line = (y) => page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 0.5, color: rgb(0.35, 0.35, 0.35) })
  let y = A4[1] - M
  if (logo?.bytes) { try { const img = await doc.embedPng(logo.bytes); const lh = 40; page.drawImage(img, { x: M, y: y - lh, width: lh * (logo.width / logo.height), height: lh }) } catch { /* a logo must never stop the statement */ } }
  text(company.legalName || '', cx, y - 14, { size: 14, f: serifB, align: 'center' })
  text([company.address, company.city, company.state, company.pincode].filter(Boolean).join(', '), cx, y - 27, { size: 8.5, align: 'center' })
  text(`Salary and tax statement, financial year ${fy}-${String(fy + 1).slice(2)}`, cx, y - 50, { size: 11, f: serifB, align: 'center' })
  y -= 72
  const info = [['Name', emp.name || ''], ['Employee No', emp.employeeNo || ''], ['PAN', emp.panNumber || emp.pan || ''], ['Designation', emp.designation || ''], ['Tax regime', D.regime === 'old' ? 'Old regime' : 'New regime']]
  info.forEach(([k, v], i) => { text(`${k}:`, M, y - i * 13); text(v, M + 90, y - i * 13) })
  y -= info.length * 13 + 10
  const cols = [['Month', M + 4, 'left'], ['Gross salary', M + 170, 'right'], ['PF', M + 250, 'right'], ['Prof. tax', M + 330, 'right'], ['Income tax (TDS)', M + 430, 'right'], ['Net pay', M + W - 4, 'right']]
  cols.forEach(([h, x, a]) => text(h, x, y, { f: serifB, align: a }))
  y -= 4; line(y); y -= 12
  D.rows.forEach(r => {
    [r.month + (r.approx ? ' *' : ''), money(r.gross), money(r.pf), money(r.pt), money(r.tds), money(r.net)].forEach((v, i) => text(v, cols[i][1], y, { align: cols[i][2] }))
    y -= 13
  })
  line(y + 9); y -= 2
  const tot = (k) => D.rows.reduce((t, r) => t + r[k], 0);
  ['Total', money(tot('gross')), money(tot('pf')), money(tot('pt')), money(tot('tds')), money(tot('net'))].forEach((v, i) => text(v, cols[i][1], y, { f: serifB, align: cols[i][2] }))
  y -= 24
  const calc = [
    ['Salary from this employer', tot('gross')], ['Income from previous employer (declared)', num(emp.prevEmployerIncome)], ['Gross total income from salary', D.gross],
    [`Taxable income (after standard deduction${D.regime === 'old' ? ' and declared deductions' : ''})`, D.taxable], ['Tax on total income incl. 4% cess', D.tax],
    ['Tax deducted (this employer + previous)', D.tds], [D.balance > 0.5 ? 'Tax still payable' : 'Tax paid in excess', Math.abs(D.balance)]]
  calc.forEach(([k, v], i) => { const f = i >= 4 ? serifB : serif; text(k, M + 4, y - i * 14, { f }); text(money(v), M + W - 4, y - i * 14, { f, align: 'right' }) })
  y -= calc.length * 14 + 10
  if (D.approx) { text('* Months imported from greytHR hold only part of the gross; the current monthly salary is used for them, so figures are approximate.', M, y, { size: 8 }); y -= 12 }
  text('Computed from this system\'s salary slips; exemptions and deductions that are not recorded here are ignored. This is not Form 16:', M, y, { size: 8 }); y -= 11
  text('Form 16 Part A is issued from the TRACES portal after the quarterly TDS returns are filed.', M, y, { size: 8 })
  return doc.save()
}

export async function downloadTaxStatement(slip, emp = {}, companyId = 'UIPL') {
  const { getDoc, getDocs, collection, query, where, doc } = await import('../../../lib/cachedFirestore')
  const { db } = await import('../../../lib/firebase-config')
  const { logoPng } = await import('../../../lib/brandLogo.js')
  const { downloadPdf } = await import('../../finance/utils/invoicePdf.js')
  let company = {}
  try { const d = await getDoc(doc(db, 'company_settings', companyId)); if (d.exists()) company = d.data() } catch { /* blank header */ }
  const slips = []
  const snap = await getDocs(query(collection(db, 'hr_salary_slips'), where('employeeId', '==', slip.employeeId)))
  // the statement runs up to the month of the slip it was opened from: later months are not shown
  snap.forEach(d => { const s = d.data(); if (!s.month || s.month <= slip.month) slips.push(s) })
  let logo = null
  try { logo = await logoPng(company.logoDataUrl) } catch { /* optional */ }
  const fy = fyStartYear(slip.month)
  const bytes = await buildTaxStatementPdf({ logo, company, emp: { ...emp, name: emp.name || slip.employeeName }, slips, fy })
  downloadPdf(bytes, `Tax_statement_${fy}-${fy + 1}_${(slip.employeeName || 'employee').replace(/\s+/g, '_')}.pdf`)
}
