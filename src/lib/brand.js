import { useEffect, useState } from 'react'
import { doc, getDoc } from './cachedFirestore'
import { db } from './firebase-config'
import { BRAND } from './brandConfig.js'

export { BRAND }

// Who this installation belongs to: build-time values come from brandConfig.js (VITE_BRAND_*); once an admin fills in
// Finance → Company Settings, the signed-in app shows those details instead (useBrand below).
let cached = null
let inflight = null

// Names to print in headers and documents: what the admin saved in Company Settings, else the build-time brand.
export function loadBrand() {
  if (cached) return Promise.resolve(cached)
  if (!inflight) {
    inflight = getDoc(doc(db, 'company_settings', 'UIPL'))
      .then(snap => {
        const s = snap.exists() ? snap.data() : {}
        cached = {
          ...BRAND,
          companyName: s.legalName || BRAND.companyName,
          companyShort: s.displayName || BRAND.companyShort,
          supportEmail: s.email || BRAND.supportEmail,
          logoDataUrl: s.logoDataUrl || '',
        }
        return cached
      })
      .catch(() => ({ ...BRAND, logoDataUrl: '' }))
      .finally(() => { inflight = null })
  }
  return inflight
}

export const resetBrandCache = () => { cached = null }

export function useBrand() {
  const [brand, setBrand] = useState(cached || { ...BRAND, logoDataUrl: '' })
  useEffect(() => {
    let live = true
    loadBrand().then(b => { if (live) setBrand(b) })
    return () => { live = false }
  }, [])
  return brand
}
