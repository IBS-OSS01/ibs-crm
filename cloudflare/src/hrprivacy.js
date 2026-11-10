// Row- and field-level privacy for HR data (rules.js only decides per collection).
//
//   HR staff (admin, hr_manager, general_manager) see and change everything.
//   Everyone else:
//     hr_salary_slips / hr_advances / hr_salary_revisions : only their own rows, read-only (payroll is HR's)
//     hr_leaves / hr_attendance / hr_expenses / hr_goals / hr_reviews : their own rows and those of people who report to them
//     hr_employees : the whole directory is readable, but pay, bank, ID numbers, address and family details are
//                    removed from every record except their own; only HR staff may change employee records.
//   hr_consents / hr_dsr (DPDP consent + requests): read own only; created by the person themself; requests are answered by HR.
//   A login is linked to an employee record by hr_employees.userId, or by the same e-mail address.
export const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
export const isHr = (ctx) => !!ctx?.provisioned && HR_STAFF.includes(ctx.role) && !(ctx.org && ctx.org !== 'UIPL')      // contractors from other organisations are never HR staff

const SELF_ONLY = new Set(['hr_salary_slips', 'hr_advances', 'hr_salary_revisions', 'hr_consents', 'hr_dsr'])
// DPDP: consent records and data-principal requests. Each person creates their own (never HR on their behalf); only HR changes a request afterwards.
const SELF_CREATE = new Set(['hr_consents', 'hr_dsr'])
const TEAM = new Set(['hr_leaves', 'hr_attendance', 'hr_expenses', 'hr_goals', 'hr_reviews'])
export const isScoped = (col) => SELF_ONLY.has(col) || TEAM.has(col)

// fields of an employee record that only HR and the employee themself may see
const PRIVATE_FIELDS = new Set([
  'salary', 'basicSalary', 'hra', 'allowances', 'ctc', 'dob', 'panNumber', 'panVerified', 'aadharNumber', 'aadharVerified',
  'bankName', 'bankAccountNo', 'bankIfsc', 'bankBranch', 'bankAccountType', 'uan', 'pfMemberId', 'pfJoinDate', 'pfApplicable', 'pfOnActual',
  'esicApplicable', 'esicIpNumber', 'nameAsPerPan', 'nameAsPerAadhaar', 'personalEmail', 'fatherName', 'maritalStatus', 'marriageDate',
  'spouseName', 'childrenNote', 'previousEmployer', 'referredBy', 'totalExperienceYears', 'educationDocNote', 'gender', 'nationality',
])
const PRIVATE_PREFIX = /^(emergency|permanent|present)/

export function stripEmployee(data) {
  const out = {}
  for (const [k, v] of Object.entries(data || {})) if (!PRIVATE_FIELDS.has(k) && !PRIVATE_PREFIX.test(k)) out[k] = v
  return out
}

// { own: Set(employee ids that are this login), managed: Set(employee ids that report to this login) } — one small D1 read per request
export async function scopeOf(ctx, env) {
  if (ctx._scope) return ctx._scope
  const own = new Set(), managed = new Set()
  if (ctx?.uid) {
    const rows = await env.DB.prepare(
      "SELECT id, json_extract(data,'$.userId') AS u, lower(COALESCE(json_extract(data,'$.email'),'')) AS e, json_extract(data,'$.managerUserId') AS m FROM docs WHERE col = 'hr_employees'"
    ).all()
    let mail = String(ctx.email || '').toLowerCase()
    if (!mail) {      // logins without an e-mail in their token (username sign-in): use the e-mail on their profile
      const u = await env.DB.prepare("SELECT json_extract(data,'$.email') AS e FROM docs WHERE col = 'users' AND id = ?").bind(ctx.uid).first()
      mail = String(u?.e || '').toLowerCase()
    }
    for (const r of rows.results || []) {
      if (r.u === ctx.uid || (mail && r.e === mail)) own.add(r.id)
      if (r.m && r.m === ctx.uid) managed.add(r.id)
    }
  }
  ctx._scope = { own, managed }
  return ctx._scope
}

// the employee ids whose rows this login may touch in `col`
export async function visibleEmployees(col, ctx, env) {
  const s = await scopeOf(ctx, env)
  return SELF_ONLY.has(col) ? [...s.own] : [...s.own, ...s.managed]
}

// may this login write (create / update / delete) a row of `col` whose employeeId is in `ids`? Called per op by commit().
export async function canWriteRow(col, ctx, env, ids, action) {
  if (isHr(ctx)) return true
  if (SELF_CREATE.has(col)) return action === 'create' && !!ids[1] && (await scopeOf(ctx, env)).own.has(ids[1])
  if (col === 'hr_employees' || SELF_ONLY.has(col)) return false
  if (!TEAM.has(col)) return true
  const allowedIds = new Set(await visibleEmployees(col, ctx, env))
  const list = ids.filter(x => x !== undefined)
  return list.length > 0 && list.every(id => allowedIds.has(id))
}

// ── audit trail (DPDP Act 2023 / IT Act s.43A "reasonable security practices": who touched personal data, and when) ───────────
// Rows go straight into `hr_audit_log` (nobody can write it through the API; admins read it). Values are never logged, only field names.
export const AUDIT_COL = 'hr_audit_log'
export const REVEALABLE = new Set(['panNumber', 'aadharNumber', 'bankAccountNo', 'uan', 'dob'])      // masked on screen until the viewer clicks Show (that click is logged)
const SENSITIVE_READ = new Set(['hr_salary_slips', 'hr_salary_revisions', 'hr_advances', 'hr_maternity', 'hr_posh_complaints', 'hr_exits', 'hr_onboarding'])
export const isSensitiveRead = (col, ctx) => isHr(ctx) && (SENSITIVE_READ.has(col) || col === 'hr_employees')      // HR staff reading everyone's data; people reading their own is not logged

export function auditStmts(env, ctx, entries) {
  if (!entries.length) return []
  const nowMs = Date.now(), at = new Date(nowMs).toISOString()
  const stmts = entries.map(e => env.DB.prepare('INSERT INTO docs (col, id, data, v, u) VALUES (?, ?, ?, 1, ?)').bind(
    AUDIT_COL, `${nowMs}-${crypto.randomUUID().slice(0, 8)}`,
    JSON.stringify({ at, uid: ctx.uid, email: ctx.email || null, role: ctx.role || null, ...e }), nowMs))
  stmts.push(env.DB.prepare('INSERT INTO colstamp (col, u) VALUES (?, ?) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u + 1, excluded.u)').bind(AUDIT_COL, nowMs))
  return stmts
}
export const logAudit = (env, ctx, entries) => env.DB.batch(auditStmts(env, ctx, entries)).catch(() => {})      // never let logging break a request
