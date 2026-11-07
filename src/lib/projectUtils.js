/**
 * IBS — Shared Project Utilities
 * src/lib/projectUtils.js
 *
 * Pure async helpers for project-number generation.
 * No React imports — safe to use from any module.
 */

import { collection, getDocs, numbered } from './cachedFirestore'
import { db } from './firebase-config'

/**
 * Generate the next sequential project number for a given company and year.
 * Format: <COMPANY>-<YEAR>-<SEQ padded to 3 digits>
 * Example: UIPL-2026-003, Wayzim-2026-001
 *
 * The number comes from a shared counter, so two people creating a project at the same moment
 * never get the same one. The highest number already in the projects collection only sets
 * where a series that predates the counter carries on from. (A number is used up as soon as it
 * is handed out — if the project is then not saved, that number is simply skipped.)
 *
 * @param {string} company — 'UIPL' | 'Wayzim' (defaults to 'UIPL')
 * @returns {Promise<string>} e.g. 'UIPL-2026-004'
 */
export const generateProjectNumber = async (company) => {
  const year   = new Date().getFullYear()
  const co     = company || 'UIPL'
  const prefix = `${co}-${year}`
  const snap   = await getDocs(collection(db, 'projects'))
  let max = 0
  snap.forEach(d => {
    const pn = d.data().projectNumber || ''
    if (pn.startsWith(prefix + '-')) {
      const seq = parseInt(pn.slice(prefix.length + 1), 10)
      if (!isNaN(seq)) max = Math.max(max, seq)
    }
  })
  return numbered(`proj_${co}_${year}`, max + 1, (n) => `${prefix}-${String(n).padStart(3, '0')}`)
}
