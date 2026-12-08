// Pre-joining portal — HR creates a record before the candidate's first day and shares its link; the
// candidate fills personal details and acknowledges policies with no CRM login. The Worker enforces which
// fields an anonymous caller may set (see cloudflare/src/rules.js PREBOARD_LINK_KEYS) — this list must match.
export const PREBOARD_FIELDS = [
  { key: 'personalEmail', label: 'Personal email' },
  { key: 'personalPhone', label: 'Personal phone' },
  { key: 'address', label: 'Current address' },
  { key: 'emergencyContactName', label: 'Emergency contact — name' },
  { key: 'emergencyContactPhone', label: 'Emergency contact — phone' },
  { key: 'bloodGroup', label: 'Blood group' },
  { key: 'educationSummary', label: 'Highest education' },
  { key: 'previousEmployer', label: 'Previous employer' },
]

export function newPreboardToken() {
  return 'pb_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10)
}

export function preboardLink(token) {
  return `${window.location.origin}/preboard/${token}`
}
