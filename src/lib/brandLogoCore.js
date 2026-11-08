// Pure helpers for the company logo (no Vite / browser imports, so the test scripts can load this file).
// The browser-side wiring - which file is THE logo - is in brandLogo.js.

// SVG text -> a data: URI. Print windows opened with window.open('') cannot resolve relative URLs, so documents need the logo inline.
export function svgToDataUri(svg) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(String(svg || '').replace(/\s+/g, ' ').trim())
}

// A logo the admin uploaded in Company Settings (an image data URL) wins; otherwise the shared logo file is used.
export function pickLogoSrc(uploaded, fallback) {
  return typeof uploaded === 'string' && /^data:image\/[a-z0-9.+-]+[;,]/i.test(uploaded) ? uploaded : fallback
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// <img> markup for the printed header. Height is fixed, width follows the picture.
export function logoImgHtml(src, { height = 56, alt = '' } = {}) {
  if (!src) return ''
  return `<img src="${esc(src)}" alt="${esc(alt)}" style="height:${Number(height) || 56}px;width:auto;max-width:180px;object-fit:contain;display:block"/>`
}

// width / height of an SVG from its viewBox (falls back to a square).
export function svgAspect(svg) {
  const m = /viewBox\s*=\s*"\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/i.exec(String(svg || ''))
  const w = m ? parseFloat(m[1]) : 0, h = m ? parseFloat(m[2]) : 0
  return w > 0 && h > 0 ? w / h : 1
}
