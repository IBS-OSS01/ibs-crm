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
  {
    id: 'offer_letter',
    label: 'Offer Letter',
    fields: [
      { key: 'ctc', label: 'Annual CTC (₹)', required: true },
      { key: 'startDate', label: 'Proposed Joining Date', required: true },
      { key: 'reportingTo', label: 'Reporting To', required: false },
    ],
    body: (emp, p) => [
      `We are pleased to offer you employment with us as ${emp.designation || 'an employee'} in the ${emp.department || ''} department, with an annual Cost to Company (CTC) of Rs. ${money(p.ctc)} (Rupees ${money(p.ctc)} only), subject to the terms and policies of the organisation.`,
      `Your proposed date of joining is ${p.startDate || '—'}.${p.reportingTo ? ` You will be reporting to ${p.reportingTo}.` : ''}`,
      `This offer is contingent upon satisfactory verification of the documents and references provided by you. Please confirm your acceptance of this offer by signing and returning a copy of this letter.`,
    ],
  },
  {
    id: 'relieving_letter',
    label: 'Relieving Letter',
    fields: [{ key: 'lastWorkingDay', label: 'Last Working Day', required: true }],
    body: (emp, p) => [
      `This is to certify that ${emp.name}, who was employed with us as ${emp.designation || 'an employee'} in the ${emp.department || ''} department since ${emp.joinDate || '—'}, has been relieved of their duties with effect from ${p.lastWorkingDay}.`,
      `We place on record our appreciation for the services rendered by ${emp.name} during the tenure of employment, and all dues, if any, have been / will be settled as per company policy.`,
      `We wish ${emp.name} success in all future endeavours.`,
    ],
  },
  {
    id: 'experience_letter',
    label: 'Experience / Service Certificate',
    fields: [{ key: 'lastWorkingDay', label: 'Last Working Day', required: true }],
    body: (emp, p) => [
      `This is to certify that ${emp.name} was employed with us as ${emp.designation || 'an employee'} in the ${emp.department || ''} department from ${emp.joinDate || '—'} to ${p.lastWorkingDay}.`,
      `During this period, we found ${emp.name} to be sincere, hardworking and professional in conduct. Their performance and conduct during the tenure of employment was found to be satisfactory.`,
      `This certificate is issued on request for whatever purpose it may serve.`,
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
