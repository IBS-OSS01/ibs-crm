// What a person SEES for a company. Pure (no Vite imports) so tests can load it.
//
// Stored data keeps the two entity keys 'UIPL' and 'Wayzim' (deal.company, company_settings/UIPL, voucher numbers, user permissions ...).
// Those keys are never shown as they are: every screen, report and printout goes through companyLabel().
//
// ONE place decides the name: VITE_COMPANY_NAME (src/lib/companyNames.js).
//   set   -> a one-company installation: both keys show that name and the second entity is hidden from pickers / filters / reports.
//   empty -> the original two-company installation (UIPL, Wayzim).
export function makeCompanyNames(name) {
  const one = String(name || '').trim()
  const label = (key, { long = false } = {}) => {
    if (one) return one
    if (key === 'Wayzim') return long ? 'Wayzim Technology Co Ltd' : 'Wayzim'
    if (key === 'UIPL') return 'UIPL'
    return key == null ? '' : String(key)
  }
  // the companies a picker / filter / report should offer
  const visible = (keys) => (one ? keys.filter(k => k !== 'Wayzim') : keys)
  return { single: !!one, name: one, label, visible }
}
