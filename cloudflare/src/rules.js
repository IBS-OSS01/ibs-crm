// Who may read / create / update / delete which collection — a port of firestore.rules.
//   P = any signed-in person who has a profile in the `users` collection ("provisioned")
//   A = an admin (users/{uid}.role == 'admin')
// Anything not listed is denied.
const P = 'P', A = 'A'
const open = { read: P, create: P, update: P, delete: P }
const adminWrites = { read: P, create: A, update: A, delete: A }

const OPEN = [
  'tasks',
  'inventory_items', 'inventory_warehouses', 'inventory_stocks', 'inventory_consumption_requests', 'inventory_spare_requests',
  'inventory_stock_adjustments', 'inventory_stock_transfers', 'inventory_reorder_consolidations',
  'crm_customers', 'crm_contacts', 'crm_products', 'crm_orders', 'crm_deals', 'crm_sites', 'crm_tasks',
  'hr_employees', 'hr_attendance', 'hr_leaves', 'hr_salary_slips', 'hr_advances', 'hr_expenses', 'hr_overtime_claims', 'hr_profile_change_requests', 'hr_compoff',
  'project_tasks', 'project_service_logs', 'projects', 'project_costs',
  'finance_expenses', 'finance_payments', 'finance_payables', 'finance_vendors', 'finance_hsn_codes', 'finance_invoices', 'finance_bank_accounts', 'finance_quotations',
  'finance_vouchers', 'finance_counters', 'finance_purchase_orders', 'finance_stock_journals', 'finance_tds_sections', 'finance_tds_challans',
  'finance_statutory_challans', 'finance_salary_payments', 'finance_fx_rates', 'finance_tds_returns', 'finance_gst_challans', 'finance_gstr2b_imports',
  'finance_bank_statement_lines', 'finance_bank_statement_files', 'finance_cost_centres', 'finance_budgets', 'finance_attachments',
]

export const RULES = {
  ...Object.fromEntries(OPEN.map(c => [c, open])),
  users: adminWrites,
  roles: adminWrites,
  crm_targets: adminWrites,
  hr_salary_revisions: adminWrites,
  hr_goals: open, hr_reviews: open,            // My Space > Performance (goals set by employee/manager, review ratings)
  hr_appraisal_cycles: { read: P, create: 'H', update: 'H', delete: 'H' },  // appraisal periods (HR > Performance)
  hr_appraisals: open,                          // one record per employee per cycle; self-rating + manager rating
  hr_feedback_requests: open,                   // 360 peer-feedback requests tied to an appraisal
  hr_bulletins: { read: P, create: 'H', update: 'H', delete: 'H' },        // company bulletin/announcements board (HR > Engagement)
  hr_milestone_log: { read: 'H', create: 'H', update: 'H', delete: false }, // dedup log so a birthday/anniversary email fires once per day
  hr_assets: { read: P, create: 'H', update: 'H', delete: 'H' },           // asset register (laptops/phones/SIMs); HR issues/returns, owner can see their own
  hr_letters_log: { read: P, create: P, update: false, delete: false },    // append-only record of letters generated (HR > Documents)
  hr_flexi_declarations: { read: P, create: P, update: P, delete: false }, // employee's annual flexi-benefit allocation (My Space > Compensation); client scopes to own employeeId
  hr_audit_log: { read: A, create: false, update: false, delete: false },   // written only by the Worker itself (hrprivacy.js)
  hr_consents: { read: P, create: P, update: false, delete: false },      // DPDP notice acceptances; append-only, row-level privacy in hrprivacy.js
  hr_dsr: { read: P, create: P, update: P, delete: false },               // DPDP data-principal requests (access / correction / erasure / grievance); only HR may update
  hr_breaches: { read: A, create: A, update: A, delete: false },            // personal-data breach register (CERT-In / DPDP); incidents are never deleted
  hr_benefit_payments: { read: 'H', create: 'H', update: 'H', delete: false },      // gratuity / bonus payment record (HR > Compliance > Gratuity & Bonus); never deleted
  hr_statutory_filings: { read: 'H', create: 'H', update: 'H', delete: false },      // PF / ESI / PT / TDS filing record (HR > Compliance > Calendar); never deleted
  hr_holidays: { read: P, create: 'H', update: 'H', delete: 'H' },     // company holiday list (HR > Leaves > Holidays); readable by every signed-in user
  hr_maternity: { read: 'H', create: 'H', update: 'H', delete: false },              // maternity / adoption / miscarriage leave cases (HR > Leaves > Maternity); never deleted
  hr_posh_ic: { read: P, create: 'H', update: 'H', delete: 'H' },                    // POSH Internal Committee roster (committee names are public to staff)
  hr_posh_complaints: { read: A, create: A, update: A, delete: false },              // POSH complaints: confidential, admin only, never deleted
  hr_onboarding: { read: 'H', create: 'H', update: 'H', delete: false },             // onboarding checklist per employee (HR > Employees > Onboarding); never deleted
  hr_preboarding: { read: 'H', create: 'H', update: 'PREBOARD_LINK', delete: false }, // pre-joining portal: HR creates the record and shares its link; the candidate (no login) can only set PREBOARD_LINK_KEYS, never read or list the collection
  hr_exits: { read: 'H', create: 'H', update: 'H', delete: false },                  // exit and full & final settlement records (HR > Leaves > Exits); never deleted
  hr_posh_events: { read: 'H', create: 'H', update: 'H', delete: 'H' },              // POSH awareness sessions / training record
  hr_locations: adminWrites,            // office / site locations used to check attendance punches
  hr_shift_definitions: { read: P, create: 'SM', update: 'SM', delete: 'SM' },   // per-site shift timings (G/A/B/C), set by the site/service manager
  inventory_item_audit: { read: A, create: P, update: false, delete: false },   // who changed what on an item master (name, rates, HSN…) and when; admin-only read, append-only
  company_settings: adminWrites,
  quotations_pricing: adminWrites,     // Quotations > Pricing item catalog; admin adds/edits, everyone can view
  finance_accounts: adminWrites,
  finance_journal_entries: adminWrites,
  team_member_requests: { read: P, create: P, update: A, delete: A },
  finance_audit_log: { read: P, create: P, update: false, delete: false },        // append-only
  project_plan_tasks: { read: P, create: 'PM', update: 'PM', delete: 'PM' },       // admin, project manager or sales manager
  public_task_links: { read: 'public', create: P, update: 'LINK', delete: false },  // read by anyone with the link; outsiders may only change status fields
}

export const PUBLIC_LINK_KEYS = ['status', 'statusNote', 'updatedAt']
export const PREBOARD_LINK_KEYS = ['status', 'submittedAt', 'personalEmail', 'personalPhone', 'address', 'emergencyContactName', 'emergencyContactPhone', 'bloodGroup', 'educationSummary', 'previousEmployer']

// ctx: { uid: string|null, provisioned: boolean, role: string|null }; extra.changedKeys is used by the public-link rule
export function allowed(col, action, ctx, extra = {}) {
  const rule = RULES[col]
  if (!rule) return false
  // people employed by another organisation (contractors) are outside HR: only the name directory (hr_employees read) stays open for pickers
  if (col.startsWith('hr_') && ctx?.org && ctx.org !== 'UIPL' && !(col === 'hr_employees' && action === 'read')) return false
  const need = rule[action]
  if (!need) return false
  const signedIn = !!ctx?.uid, provisioned = signedIn && !!ctx.provisioned, admin = provisioned && ctx.role === 'admin'
  switch (need) {
    case 'public': return true
    case P: return provisioned
    case A: return admin
    case 'H': return provisioned && ['admin', 'hr_manager', 'general_manager'].includes(ctx.role)      // HR staff
    case 'PM': return provisioned && (admin || ctx.role === 'project_manager' || ctx.role === 'sales_manager')
    case 'SM': return provisioned && (admin || ['service_manager', 'project_manager', 'hr_manager', 'general_manager'].includes(ctx.role))   // site / service manager, or HR
    case 'LINK': return (extra.changedKeys || []).every(k => PUBLIC_LINK_KEYS.includes(k))
    case 'PREBOARD_LINK': return (extra.changedKeys || []).every(k => PREBOARD_LINK_KEYS.includes(k))
    default: return false
  }
}
