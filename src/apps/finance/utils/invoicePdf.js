// A4 PDF of a sales / purchase document, laid out like the Zoho print (see docLayout.js) and built in the browser (text, not a picture),
// with an empty digital-signature field on the "Authorized Signature" line. The PDF can be signed with a DSC (USB token or certificate)
// in Adobe Acrobat / Reader - or any PDF signer - and then shared. pdf-lib is loaded on demand.
//
// Standard PDF fonts can only print Latin-1, so the rupee sign is written "Rs." and anything else outside Latin-1 becomes "?".
import { fmt } from './docLayout.js'

const A4 = [595.28, 841.89]
const M = 36                                           // page margin
const clean = (s) => String(s ?? '').replace(/₹/g, 'Rs.').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\r/g, '').replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '?')

export async function buildDocPdf(m, logo = null) {
  const { PDFDocument, StandardFonts, rgb, PDFName, PDFString } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  doc.setTitle(`${m.title} ${m.number || ''}`); doc.setProducer('India Business Suite'); doc.setCreator(m.seller?.name || '')
  const font = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), ital = await doc.embedFont(StandardFonts.HelveticaBoldOblique)
  const ink = rgb(0.13, 0.13, 0.13), grey = rgb(0.4, 0.4, 0.4), ruleC = rgb(0.85, 0.85, 0.85), dark = rgb(0.24, 0.24, 0.23)
  const S = clean(m.symbol)
  const W = A4[0] - 2 * M
  let page = doc.addPage(A4), y = A4[1] - M

  const text = (t, x, yy, { size = 9, f = font, color = ink, align = 'left' } = {}) => {
    const s = clean(t); const w = f.widthOfTextAtSize(s, size)
    page.drawText(s, { x: align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, y: yy, size, font: f, color })
  }
  const wrap = (t, maxW, size = 9, f = font) => {
    const out = []; for (const para of clean(t).split('\n')) {
      let cur = ''; for (const word of para.split(/\s+/).filter(Boolean)) {
        const test = cur ? `${cur} ${word}` : word
        if (f.widthOfTextAtSize(test, size) > maxW && cur) { out.push(cur); cur = word } else cur = test
      }
      out.push(cur)
    } return out
  }
  const hr = (yy, color = ruleC, x1 = M, x2 = A4[0] - M, th = 0.6) => page.drawLine({ start: { x: x1, y: yy }, end: { x: x2, y: yy }, thickness: th, color })
  const newPage = () => { page = doc.addPage(A4); y = A4[1] - M }

  // ── header: logo left, title right, company block under the logo
  let logoBottom = y
  if (logo?.bytes) {
    try {
      const img = await doc.embedPng(logo.bytes)
      const lh = 78, lw = Math.min(150, lh * (logo.width / logo.height)), h = lw / (logo.width / logo.height)
      page.drawImage(img, { x: M, y: y - h, width: lw, height: h }); logoBottom = y - h - 8
    } catch { /* a logo that will not embed must never stop the document */ }
  }
  text(m.title.toUpperCase(), A4[0] - M, y - 24, { size: 23, align: 'right' })
  text(`# ${m.numberLabel ? m.numberLabel + '-' : ''}${m.number || ''}`, A4[0] - M, y - 42, { size: 9, f: bold, align: 'right' })
  if (m.balanceDue != null) { text('Balance Due', A4[0] - M, y - 64, { size: 8, f: bold, align: 'right' }); text(`${S}${fmt(m.balanceDue)}`, A4[0] - M, y - 80, { size: 13, f: bold, align: 'right' }) }
  y = Math.min(logoBottom, y - 90)
  text(String(m.seller.name || '').toUpperCase(), M, y, { size: 9.5, f: bold }); y -= 12
  for (const l of m.seller.lines) { for (const w of wrap(l, 300, 8.5)) { text(w, M, y, { size: 8.5 }); y -= 10.5 } }
  y -= 14

  // ── bill to (left) + dates (right)
  const top = y
  text(m.partyLabel, M, y, { size: 10 }); y -= 13
  m.party.forEach((l, i) => { for (const w of wrap(l, 280, 9, i === 0 ? bold : font)) { text(w, M, y, { f: i === 0 ? bold : font }); y -= 11 } })
  if (m.shipTo) { y -= 6; text('Ship To', M, y, { size: 10 }); y -= 13; m.shipTo.forEach((l, i) => { for (const w of wrap(l, 280, 9, i === 0 ? bold : font)) { text(w, M, y, { f: i === 0 ? bold : font }); y -= 11 } }) }
  let my = top
  for (const [k, v] of m.meta) { text(`${k} :`, A4[0] - M - 150, my, { size: 9.5, color: grey, align: 'right' }); text(String(v ?? ''), A4[0] - M, my, { size: 9.5, align: 'right' }); my -= 17 }
  y = Math.min(y, my) - 10
  if (m.pos) { text(`Place Of Supply: ${m.pos}`, M, y); y -= 16 }
  if (m.subject) { text('Subject :', M, y); y -= 12; for (const w of wrap(m.subject, W, 9)) { text(w, M, y); y -= 11 } y -= 14 }

  // ── item table. Columns are right edges, except description / HSN which are left edges.
  const hasTax = m.mode !== 'none'
  const C = hasTax
    ? { n: M + 6, desc: M + 24, descW: 150, hsn: M + 182, qty: M + 252, rate: M + 322, t1: M + 392, t2: M + 452, amt: M + W - 4 }
    : { n: M + 6, desc: M + 24, descW: 230, hsn: M + 270, qty: M + 350, rate: M + 440, amt: M + W - 4 }
  const taxCols = m.mode === 'intra' ? [['CGST', C.t1], ['SGST', C.t2]] : m.mode === 'inter' ? [['IGST', C.t2]] : []
  const header = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W, height: 20, color: dark })
    const w = { size: 8.5, f: bold, color: rgb(1, 1, 1) }
    text('#', C.n, y, w); text('Item & Description', C.desc, y, w); text('HSN/SAC', C.hsn, y, w); text('Qty', C.qty, y, { ...w, align: 'right' }); text('Rate', C.rate, y, { ...w, align: 'right' })
    taxCols.forEach(([l, x]) => text(l, x, y, { ...w, align: 'right' })); text('Amount', C.amt, y, { ...w, align: 'right' })
    y -= 22
  }
  header()
  m.rows.forEach((r, i) => {
    const desc = wrap(r.description || '', C.descW, 9)
    const h = Math.max(desc.length * 11, hasTax && r.gstRate ? 22 : 11) + 10
    if (y - h < 120) { newPage(); header() }
    text(String(i + 1), C.n, y); desc.forEach((d, k) => text(d, C.desc, y - k * 11)); text(r.hsn, C.hsn, y)
    text(`${r.qty}${r.unit ? ' ' + r.unit : ''}`, C.qty, y, { align: 'right' }); text(fmt(r.rate), C.rate, y, { align: 'right' })
    taxCols.forEach(([l, x]) => {
      const a = l === 'CGST' ? r.cgst : l === 'SGST' ? r.sgst : r.igst
      if (a) { text(fmt(a), x, y, { align: 'right' }); text(`${m.mode === 'intra' ? r.gstRate / 2 : r.gstRate}%`, x, y - 10, { size: 7.5, color: grey, align: 'right' }) } else text('-', x, y, { align: 'right' })
    })
    text(fmt(r.taxable), C.amt, y, { align: 'right' })
    y -= h; hr(y + 6)
  })

  // ── totals
  const tNeed = 80 + m.gstLines.length * 15
  if (y < 120 + tNeed - 100) newPage()
  y -= 6
  const tot = (label, val, { b = false, band = false } = {}) => {
    if (band) page.drawRectangle({ x: M + W - 215, y: y - 6, width: 215, height: 22, color: rgb(0.95, 0.95, 0.94) })
    text(label, M + W - 130, y, { f: b ? bold : font, size: b ? 10 : 9, align: 'right' }); text(val, M + W - 6, y, { f: b ? bold : font, size: b ? 10 : 9, align: 'right' }); y -= b ? 22 : 17
  }
  tot('Sub Total', fmt(m.subTotal)); m.gstLines.forEach(g => tot(g.label, fmt(g.amount)))
  if (Math.abs(m.roundOff) > 0.004) tot('Rounding', fmt(m.roundOff))
  tot('Total', `${S}${fmt(m.total)}`, { b: true })
  if (m.balanceDue != null) tot('Balance Due', `${S}${fmt(m.balanceDue)}`, { b: true, band: true })
  text('Total In Words:', M + W - 215, y, { size: 8.5, color: grey, align: 'right' })
  let wy = y; for (const l of wrap(m.words, 205, 8.5, ital)) { text(l, M + W - 205, wy, { size: 8.5, f: ital }); wy -= 11 } y = wy - 10
  if (m.extra) { for (const l of wrap(m.extra, W, 8)) { text(l, M, y, { size: 8, color: grey }); y -= 10 } y -= 4 }

  // ── notes, terms, bank
  const section = (title, body, size = 8) => {
    const ls = wrap(body, W, size); if (y - 24 - Math.min(ls.length, 4) * 10 < 60) newPage()
    text(title, M, y, { size: 10 }); y -= 13
    for (const l of ls) { if (y < 60) newPage(); text(l, M, y, { size, color: grey }); y -= size + 2.5 } y -= 8
  }
  if (m.notes) section('Notes', m.notes)
  if (m.terms) section('Terms & Conditions', m.terms)
  if (m.bank) { for (const l of wrap(m.bank, W, 8)) { text(l, M, y, { size: 8 }); y -= 10 } y -= 6 }

  // ── signature line with the digital-signature field above it
  if (y < 110) newPage()
  y -= 34
  text('Authorized Signature', M, y, { size: 10 }); hr(y - 2, ink, M + 118, M + 318, 0.8)
  const ctx = doc.context
  const sig = ctx.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFString.of('AuthorisedSignatory'), Rect: [M + 120, y, M + 316, y + 46], F: 4, P: page.ref })
  const sigRef = ctx.register(sig)
  const annots = page.node.lookup(PDFName.of('Annots'))
  if (annots) annots.push(sigRef); else page.node.set(PDFName.of('Annots'), ctx.obj([sigRef]))
  doc.catalog.set(PDFName.of('AcroForm'), ctx.obj({ Fields: [sigRef], SigFlags: 3 }))

  // ── Annexure: purchase-order terms on their own pages, full width
  if (m.annexure) {
    const AW = W, size = 8.5
    newPage(); text(`${m.title} ${m.number || ''}`, A4[0] - M, y, { size: 8, color: grey, align: 'right' }); text('Annexure A', M, y, { size: 15, f: bold }); y -= 28
    for (const block of String(m.annexure).split(/\n\s*\n/).map(b => b.trim()).filter(Boolean)) {
      const head = /^#{1,2} /.test(block), t = block.replace(/^#{1,2} /, '')
      const ls = wrap(t, AW, head ? 10 : size, head ? bold : font)
      if (y - ls.length * 11 - 8 < 50) newPage()
      if (head) y -= 4
      for (const l of ls) { if (y < 50) newPage(); text(l, M, y, { size: head ? 10 : size, f: head ? bold : font }); y -= head ? 13 : 11.2 }
      y -= head ? 2 : 5
    }
  }

  doc.getPages().forEach((p, i, all) => {
    p.drawLine({ start: { x: M, y: 30 }, end: { x: A4[0] - M, y: 30 }, thickness: 0.5, color: ruleC })
    p.drawText(`${i + 1}`, { x: A4[0] - M - 6, y: 18, size: 8, font, color: grey })
  })
  return doc.save()
}

export function downloadPdf(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
  const a = document.createElement('a'); a.href = url; a.download = name.replace(/[\\/:*?"<>|]+/g, '-'); document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
