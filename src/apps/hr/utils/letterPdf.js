// HR document/letter library — mail-merge-style letters (Salary Certificate, NOC, Address Proof) beyond
// onboarding/exit. Same pdf-lib approach as payslipPdf.js, but prose-laid-out with word wrap instead of a grid.
const A4 = [595.28, 841.89]
const M = 56
const clean = (s) => String(s ?? '').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
const fmtDate = (d = new Date()) => d.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })
const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const LETTER_TEMPLATES = [
  {
    id: 'salary_certificate',
    label: 'Salary Certificate',
    fields: [],
    body: (emp) => [
      `This is to certify that ${emp.name}, holding the position of ${emp.designation || 'employee'} in the ${emp.department || ''} department, has been employed with us since ${emp.joinDate || '—'}.`,
      `As per our records, the current gross monthly salary of ${emp.name} is Rs. ${money(emp.salary)} (Rupees ${money(emp.salary)} only).`,
      `This certificate is issued on the request of the employee for whatever purpose it may serve.`,
    ],
  },
  {
    id: 'noc',
    label: 'No Objection Certificate (NOC)',
    fields: [{ key: 'purpose', label: 'Purpose (e.g. Visa application, Passport, Bank loan)', required: true }],
    body: (emp, p) => [
      `This is to certify that ${emp.name}, working as ${emp.designation || 'an employee'} with us since ${emp.joinDate || '—'}, is a permanent/confirmed employee of this organisation in good standing.`,
      `We have no objection to ${emp.name} applying for ${p.purpose || 'the stated purpose'}, and confirm that there are no pending disciplinary or financial matters against the employee.`,
      `This letter is issued at the request of the employee.`,
    ],
  },
  {
    id: 'address_proof',
    label: 'Address Proof Letter',
    fields: [{ key: 'purpose', label: 'Purpose (e.g. Bank account opening, Utility connection)', required: false }],
    body: (emp, p) => [
      `This is to certify that ${emp.name}, employed with us as ${emp.designation || 'an employee'} since ${emp.joinDate || '—'}, has provided the following residential address on our records:`,
      `${emp.address || '(address not on file — please update the employee record before issuing this letter)'}`,
      `This letter is issued as proof of address${p.purpose ? ` for ${p.purpose}` : ''}, at the request of the employee.`,
    ],
  },
]

function wrap(f, t, maxW, size) {
  const words = clean(t).split(/\s+/)
  const lines = []; let cur = ''
  for (const word of words) {
    const test = cur ? cur + ' ' + word : word
    if (f.widthOfTextAtSize(test, size) > maxW && cur) { lines.push(cur); cur = word } else cur = test
  }
  if (cur) lines.push(cur)
  return lines
}

export async function buildLetterPdf({ logo = null, company = {}, emp, templateId, params = {} }) {
  const tmpl = LETTER_TEMPLATES.find(t => t.id === templateId)
  if (!tmpl) throw new Error('Unknown letter template')
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  doc.setTitle(`${tmpl.label} - ${emp.name || ''}`); doc.setProducer('India Business Suite')
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const page = doc.addPage(A4)
  const W = A4[0] - 2 * M
  const ink = rgb(0.1, 0.1, 0.1), grey = rgb(0.45, 0.45, 0.45)
  let y = A4[1] - M

  const text = (t, x, yy, { size = 10, f = font, color = ink } = {}) => { page.drawText(clean(t), { x, y: yy, size, font: f, color }); }

  if (logo) { try { const img = await doc.embedPng(logo); const w = 90, h = (img.height / img.width) * w; page.drawImage(img, { x: M, y: y - h + 10, width: w, height: h }); } catch { /* optional */ } }
  text(company.legalName || company.name || 'Company', M + (logo ? 100 : 0), y, { size: 13, f: bold })
  y -= 16
  const addrLines = [company.address, [company.city, company.state, company.pincode].filter(Boolean).join(', ')].filter(Boolean)
  addrLines.forEach(l => { text(l, M + (logo ? 100 : 0), y, { size: 8.5, color: grey }); y -= 11 })
  y -= 18
  page.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: 0.75, color: grey })
  y -= 28

  text(fmtDate(), M, y, { size: 10 }); y -= 26
  text('To Whomsoever It May Concern', M, y, { size: 12, f: bold }); y -= 20
  text(tmpl.label.toUpperCase(), M, y, { size: 11, f: bold }); y -= 24

  tmpl.body(emp, params).forEach(para => {
    for (const line of wrap(font, para, W, 10.5)) { text(line, M, y, { size: 10.5 }); y -= 16 }
    y -= 10
  })

  y -= 30
  text('For ' + (company.legalName || company.name || 'Company'), M, y, { size: 10, f: bold }); y -= 40
  text('Authorised Signatory', M, y, { size: 9, color: grey })

  return doc.save()
}

async function prepareLetterPdf(templateId, emp, params, companyId = 'UIPL') {
  const { getDoc, doc } = await import('../../../lib/cachedFirestore')
  const { db } = await import('../../../lib/firebase-config')
  const { logoPng } = await import('../../../lib/brandLogo.js')
  let company = {}
  try { const d = await getDoc(doc(db, 'company_settings', companyId)); if (d.exists()) company = d.data() } catch { /* header falls back to blank */ }
  let logo = null
  try { logo = await logoPng(company.logoDataUrl) } catch { /* optional */ }
  return buildLetterPdf({ logo, company, emp, templateId, params })
}

export async function downloadLetter(templateId, emp, params, companyId = 'UIPL') {
  const { downloadPdf } = await import('../../finance/utils/invoicePdf.js')
  const bytes = await prepareLetterPdf(templateId, emp, params, companyId)
  const tmpl = LETTER_TEMPLATES.find(t => t.id === templateId)
  downloadPdf(bytes, `${tmpl?.label || 'Letter'}_${(emp.name || 'employee').replace(/\s+/g, '_')}.pdf`)
}
