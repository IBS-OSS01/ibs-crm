// Employed by UIPL? People employed by another organisation (contractors, e.g. Wayzim) are outside HR compliance:
// no payroll, PF, ESIC, leave or attendance handling here.
export const isUipl = (e) => ((e && e.organisation) || 'UIPL') === 'UIPL'
