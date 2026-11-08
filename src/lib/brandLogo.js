// THE company logo - one file for the whole product.
//
//   src/assets/brand/logo.svg
//
// Replace that file (keep the name) and rebuild: the sign-in page, loading screen, shared task page, home bar, browser-tab icon
// and every printed / PDF document (sales invoice, sales order, pro-forma, credit note, purchase bill, vouchers, reports)
// pick up the new picture. An SVG, with its text converted to outlines, prints sharpest.
//
// A logo uploaded in Finance -> Company Settings still overrides this file for that company (useful when two companies share
// one installation); leave it empty and the file is used.
import logoUrl from '../assets/brand/logo.svg?url'
import logoSvg from '../assets/brand/logo.svg?raw'
import { svgToDataUri, pickLogoSrc, logoImgHtml, svgAspect } from './brandLogoCore.js'

export const LOGO_URL = logoUrl                         // for <img src> inside the app
export const LOGO_SVG = logoSvg
export const LOGO_DATA_URI = svgToDataUri(logoSvg)      // for print windows (no relative URLs there)

export const logoSrc = (uploaded) => pickLogoSrc(uploaded, LOGO_URL)
export const printLogoSrc = (uploaded) => pickLogoSrc(uploaded, LOGO_DATA_URI)
export const printLogoHtml = (uploaded, opts) => logoImgHtml(printLogoSrc(uploaded), opts)

// PNG bytes of the logo for pdf-lib (it cannot embed SVG). Returns { bytes, width, height } or null if the browser cannot draw it.
export async function logoPng(uploaded, height = 240) {
  try {
    const src = printLogoSrc(uploaded)
    const img = await new Promise((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error('logo image failed to load'))
      i.src = src
    })
    const aspect = src === LOGO_DATA_URI ? svgAspect(LOGO_SVG) : (img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1)
    const h = Math.round(height), w = Math.max(1, Math.round(h * aspect))
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    canvas.getContext('2d').drawImage(img, 0, 0, w, h)
    const blob = await new Promise(res => canvas.toBlob(res, 'image/png'))
    if (!blob) return null
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: w, height: h }
  } catch { return null }
}
