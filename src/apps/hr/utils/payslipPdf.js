// Payslip PDF (A4, real text) laid out like the greytHR payslip: company header, employee box, earnings / deductions,
// net pay in words, TDS working and tax paid by month. pdf-lib is loaded on demand; standard fonts only print Latin-1,
// so the rupee sign is not used (amounts are plain numbers, as on the greytHR slip).
import { amountInWords } from '../../finance/utils/indiaConstants.js'

const A4 = [595.28, 841.89]
const M = 30
const clean = (s) => String(s ?? '').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const mask = (v) => { const s = String(v || ''); return s.length > 4 ? 'X'.repeat(s.length - 4) + s.slice(-4) : s }
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const FY_ORDER = ['APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC', 'JAN', 'FEB', 'MAR']
const num = (v) => Number(v) || 0

// → { earnings:[[name, amount]], deductions:[[name, amount]], totalEarnings, totalDeductions, net, note }
export function payslipLines(slip, emp = {}) {
  const ref = slip.greythrReference
  let earnings = []
  if (Array.isArray(slip.earnings) && slip.earnings.length) earnings = slip.earnings.map(e => [e.name, num(e.amount)])
  else if (ref) {
    earnings = [['BASIC', ref.basic], ['HRA', ref.hra], ['SPECIAL ALLOWANCE', ref.special], ['MEAL ALLOWANCE', ref.meal], ['BONUS', ref.bonus], ['OVERTIME', ref.overtime], ['LEAVE ENCASHMENT', ref.encash], ['REIMBURSEMENTS', ref.reimb]].filter(([, v]) => num(v)).map(([n, v]) => [n, num(v)])
  } else {
    const basic = num(emp.basicSalary), gross = num(slip.baseSalary)
    earnings = basic > 0 && basic < gross ? [['BASIC', basic], ['OTHER ALLOWANCES', gross - basic]] : [['GROSS SALARY', gross]]
  }
  const deductions = []
  const pf = num(slip.pfEmployee) || num(ref?.pf)
  if (pf) deductions.push(['PF', pf])
  if (num(slip.esicEmployee)) deductions.push(['ESIC', num(slip.esicEmployee)])
  if (num(slip.ptEmployee)) deductions.push(['PROF TAX', num(slip.ptEmployee)])
  const tds = num(slip.tdsEmployee) || num(ref?.tds)
  if (tds) deductions.push(['INCOME TAX', tds])
  if (num(ref?.mealded)) deductions.push(['MEAL DEDUCTION', num(ref.mealded)])
  if (num(slip.advancesDeducted)) deductions.push(['ADVANCE RECOVERY', num(slip.advancesDeducted)])
  // imported slips keep greytHR's lump of "deductions"; show whatever part of it is not already itemised
  const itemised = deductions.reduce((t, [, v]) => t + v, 0) - (slip.advancesDeducted ? num(slip.advancesDeducted) : 0) - (slip.esicEmployee ? num(slip.esicEmployee) : 0) - (slip.pfEmployee ? num(slip.pfEmployee) : 0) - (slip.ptEmployee ? num(slip.ptEmployee) : 0)
  const other = ref ? Math.max(0, num(slip.deductions) - (tds + num(ref.mealded))) : num(slip.deductions)
  if (other > 0.004) deductions.push([ref ? 'OTHER DEDUCTIONS (per greytHR)' : 'OTHER DEDUCTIONS', other])
  void itemised
  const net = num(slip.netSalary)
  const totalDeductions = deductions.reduce((t, [, v]) => t + v, 0)
  let totalEarnings = earnings.reduce((t, [, v]) => t + v, 0)
  let note = ''
  if (slip.breakdownIncomplete) {
    const gap = net + totalDeductions - totalEarnings
    if (Math.abs(gap) > 0.5) { earnings = [...earnings, [gap > 0 ? 'OTHER EARNINGS (per greytHR)' : 'ADJUSTMENT', gap]]; totalEarnings += gap }
    note = 'Imported from greytHR: net pay is exact; the line-by-line breakdown of this month is not complete.'
  }
  return { earnings, deductions, totalEarnings, totalDeductions, net, note }
}

// One call for the UI: loads company profile + the employee's slips for the financial year, builds and downloads the PDF.
export async function downloadPayslip(slip, emp = {}, companyId = 'UIPL') {
  const { getDoc, getDocs, collection, query, where, doc } = await import('../../../lib/cachedFirestore')
  const { db } = await import('../../../lib/firebase-config')
  const { logoPng } = await import('../../../lib/brandLogo.js')
  const { downloadPdf } = await import('../../finance/utils/invoicePdf.js')
  let company = {}
  try { const d = await getDoc(doc(db, 'company_settings', companyId)); if (d.exists()) company = d.data() } catch { /* header falls back to blank */ }
  const fyTds = {}
  try {
    const snap = await getDocs(query(collection(db, 'hr_salary_slips'), where('employeeId', '==', slip.employeeId)))
    snap.forEach(d => { const s = d.data(); fyTds[s.month] = num(s.tdsEmployee) || num(s.greythrReference?.tds) })
  } catch { /* tax-paid grid is optional */ }
  fyTds[slip.month] = num(slip.tdsEmployee) || num(slip.greythrReference?.tds)
  let logo = null
  try { logo = await logoPng(company.logoDataUrl) } catch { /* optional */ }
  const bytes = await buildPayslipPdf({ logo, company, emp, slip, fyTds })
  downloadPdf(bytes, `Payslip_${slip.month}_${(slip.employeeName || 'employee').replace(/\s+/g, '_')}.pdf`)
}

// company: { legalName, address, city, state, pincode }   fyTds: { 'YYYY-MM': amount }   logo: from brandLogo.logoPng
export async function buildPayslipPdf({ logo = null, company = {}, emp = {}, slip, fyTds: allTds = {} }) {
  // Tax-paid grid runs only up to the month of this payslip: a payslip never shows tax of later months
  const fyTds = Object.fromEntries(Object.entries(allTds).filter(([m]) => m <= slip.month))
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  const [y0, m0] = slip.month.split('-').map(Number)
  const monthLabel = `${MONTH_NAMES[m0 - 1]} - ${y0}`
  doc.setTitle(`Payslip ${monthLabel} ${slip.employeeName || ''}`); doc.setProducer('India Business Suite')
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), serif = await doc.embedFont(StandardFonts.TimesRoman), serifB = await doc.embedFont(StandardFonts.TimesRomanBold)
  const page = doc.addPage(A4)
  const W = A4[0] - 2 * M, grey = rgb(0.45, 0.45, 0.45), ink = rgb(0.1, 0.1, 0.1), edge = rgb(0.35, 0.35, 0.35)
  const text = (t, x, y, { size = 9, f = serif, color = ink, align = 'left' } = {}) => {
    const s = clean(t); const w = f.widthOfTextAtSize(s, size)
    page.drawText(s, { x: align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, y, size, font: f, color })
  }
  const box = (x, y, w, h, fill) => page.drawRectangle({ x, y, width: w, height: h, borderColor: edge, borderWidth: 0.6, ...(fill ? { color: fill } : {}) })
  const ln = (x1, y1, x2, y2) => page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.5, color: edge })

  let y = A4[1] - M
  let tx = M
  if (logo?.bytes) {
    try { const img = await doc.embedPng(logo.bytes); const lh = 44, lw = lh * (logo.width / logo.height); page.drawImage(img, { x: M, y: y - lh, width: lw, height: lh }); tx = M + lw + 12 } catch { /* a logo must never stop a payslip */ }
  }
  const cx = A4[0] / 2
  text(company.legalName || '', cx, y - 14, { size: 14, f: serifB, align: 'center' })
  text([company.address, company.city, company.state, company.pincode].filter(Boolean).join(', ') + ', INDIA', cx, y - 27, { size: 8.5, align: 'center' })
  text(`Payslip for the month of ${monthLabel}`, cx, y - 52, { size: 11, f: serifB, align: 'center' })
  void tx
  y -= 66

  // employee box
  const left = [['Name:', (slip.employeeName || emp.name || '').toUpperCase()], ['Joining Date:', emp.joinDate || ''], ['Designation:', emp.designation || ''], ['Department:', emp.department || ''], ['Location:', emp.location || emp.city || ''],
    ['Effective Work Days:', String(Math.max(0, num(slip.greythrReference?.dim || new Date(y0, m0, 0).getDate()) - num(slip.ncpDays)))], ['LOP:', String(num(slip.ncpDays))]]
  const right = [['Employee No:', emp.employeeNo || ''], ['Bank Name:', emp.bankName || ''], ['Bank Account No:', mask(emp.bankAccountNo)], ['PAN Number:', emp.panNumber || emp.pan || ''], ['PF No:', emp.pfMemberId || ''], ['PF UAN:', emp.uan || '']]
  const rows = Math.max(left.length, right.length), bh = rows * 13 + 8
  box(M, y - bh, W, bh); ln(M + W * 0.5, y, M + W * 0.5, y - bh)
  left.forEach(([k, v], i) => { text(k, M + 6, y - 13 - i * 13); text(v, M + 150, y - 13 - i * 13) })
  right.forEach(([k, v], i) => { text(k, M + W * 0.5 + 6, y - 13 - i * 13); text(v, M + W * 0.5 + 120, y - 13 - i * 13) })
  y -= bh + 12

  // earnings | deductions
  const L = payslipLines(slip, emp)
  const n = Math.max(L.earnings.length, L.deductions.length), th = 16, bodyH = n * 14 + 6
  box(M, y - th, W, th, rgb(0.93, 0.93, 0.93)); text('Earnings', M + 6, y - 11, { f: serifB }); text('Amount', M + W * 0.5 - 6, y - 11, { f: serifB, align: 'right' })
  text('Deductions', M + W * 0.5 + 6, y - 11, { f: serifB }); text('Amount', M + W - 6, y - 11, { f: serifB, align: 'right' })
  y -= th; box(M, y - bodyH, W, bodyH); ln(M + W * 0.5, y, M + W * 0.5, y - bodyH)
  L.earnings.forEach(([k, v], i) => { text(k, M + 6, y - 14 - i * 14); text(money(v), M + W * 0.5 - 6, y - 14 - i * 14, { align: 'right' }) })
  L.deductions.forEach(([k, v], i) => { text(k, M + W * 0.5 + 6, y - 14 - i * 14); text(money(v), M + W - 6, y - 14 - i * 14, { align: 'right' }) })
  y -= bodyH; box(M, y - th, W, th); ln(M + W * 0.5, y, M + W * 0.5, y - th)
  text('Total Earnings', M + 6, y - 11, { f: serifB }); text(money(L.totalEarnings), M + W * 0.5 - 6, y - 11, { f: serifB, align: 'right' })
  text('Total Deduction', M + W * 0.5 + 6, y - 11, { f: serifB }); text(money(L.totalDeductions), M + W - 6, y - 11, { f: serifB, align: 'right' })
  y -= th + 14
  text('Net Pay for the month :', M + 4, y, { size: 9.5 }); text(money(L.net), M + 110, y, { size: 9.5, f: serifB })
  y -= 16; text(`(Rupees ${amountInWords(L.net).replace(/^(Indian\s+)?Rupees?\s+/i, '')})`, M + 4, y, { size: 9 })
  y -= 14
  if (L.note) { text(L.note, M + 4, y, { size: 8, f: font, color: grey }); y -= 12 }
  y -= 6

  // TDS working (only when the slip carries one)
  const tp = slip.tdsProjection
  if (tp) {
    box(M, y - 16, W, 16, rgb(0.8, 0.8, 0.8)); text('TDS Details', cx, y - 11, { f: serifB, align: 'center' }); y -= 16
    const items = [['Projected income for the year', tp.income], ['Taxable income (after standard deduction' + (slip.tdsRegime === 'old' ? ' and declared deductions' : '') + ')', tp.taxable], ['Total tax for the year (incl. 4% cess)', tp.annualTax], ['Tax deducted till date (incl. earlier employer)', tp.alreadyDeducted], ['Tax to be deducted in the remaining months', Math.max(0, tp.annualTax - tp.alreadyDeducted)], ['TDS this month', slip.tdsEmployee]]
    box(M, y - items.length * 14 - 6, W, items.length * 14 + 6)
    items.forEach(([k, v], i) => { text(k, M + 6, y - 14 - i * 14, { size: 8.5 }); text(money(v), M + W - 6, y - 14 - i * 14, { size: 8.5, align: 'right' }) })
    y -= items.length * 14 + 6
    text(`Regime: ${slip.tdsRegime === 'old' ? 'Old' : 'New'} tax regime. Projection assumes this month's pay continues for the remaining ${tp.monthsLeft} month(s) including this one.`, M + 4, y - 11, { size: 7.5, f: font, color: grey })
    y -= 22
  }
  // tax paid by month
  const fyStart = m0 >= 4 ? y0 : y0 - 1
  const monthKey = (i) => { const mm = ((i + 3) % 12) + 1; return `${mm >= 4 ? fyStart : fyStart + 1}-${String(mm).padStart(2, '0')}` }
  const any = FY_ORDER.some((_, i) => num(fyTds[monthKey(i)]))
  if (any) {
    box(M, y - 14, W, 14, rgb(0.93, 0.93, 0.93)); text('Tax Paid Details', cx, y - 10, { f: serifB, align: 'center' }); y -= 14
    for (let r = 0; r < 2; r++) {
      const cw = W / 6; box(M, y - 14, W, 14); box(M, y - 28, W, 14)
      for (let c = 0; c < 6; c++) {
        const i = r * 6 + c, mk = monthKey(i)
        text(FY_ORDER[i], M + c * cw + cw / 2, y - 10, { size: 8.5, f: serifB, align: 'center' })
        text(fyTds[mk] !== undefined ? String(Math.round(num(fyTds[mk]))) : '', M + c * cw + cw / 2, y - 24, { size: 8.5, align: 'center' })
        if (c > 0) { ln(M + c * cw, y, M + c * cw, y - 28) }
      }
      y -= 28
    }
    y -= 8
  }
  text('Remarks:', M, y - 8, { f: serifB }); ln(M, y - 14, M + W, y - 14)
  text('This is a computer generated payslip and does not require a signature', cx, y - 28, { size: 8, color: grey, align: 'center' })
  void bold
  return doc.save()
}
