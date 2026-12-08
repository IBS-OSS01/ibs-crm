// Field schemas for the ad-hoc HR report builder — one generic filter/group/export UI over several
// hr_* collections instead of a bespoke page per report. Each entry lists the fields worth filtering,
// grouping or showing as a column. A source is either a flat collection (`collection: 'hr_x'`, rows read
// as-is) or a computed view (`compute: async () => rows`) for data that isn't a flat Firestore collection —
// onboarding checklists and leave balances are both derived, not stored row-per-row.
import { collection, getDocs, getDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { isUipl } from './org.js'
import { progress, probation } from './onboarding.js'
import { leaveBalances, LEAVE_TYPES } from './leavePolicy.js'

async function activeUiplEmployees() {
  const snap = await getDocs(collection(db, 'hr_employees'))
  const out = []; snap.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.active !== false && isUipl(x)) out.push(x) })
  return out
}

async function computeOnboardingProgress() {
  const emps = await activeUiplEmployees()
  const onbSnap = await getDocs(collection(db, 'hr_onboarding'))
  const manualByEmp = {}; onbSnap.forEach(d => { const x = d.data(); manualByEmp[x.employeeId] = x.manual || {} })
  return emps.map(e => {
    const p = progress(e, manualByEmp[e.id] || {})
    const pr = probation(e)
    return {
      id: e.id, employeeName: e.name, department: e.department || '',
      checklistDone: p.done, checklistTotal: p.total,
      pctDone: p.total ? Math.round((p.done / p.total) * 100) : 0,
      probationState: pr.state, probationEnd: pr.end,
    }
  })
}

async function computeLeaveBalances() {
  const [emps, schemesDoc, leaveSnap] = await Promise.all([
    activeUiplEmployees(),
    getDoc(doc(db, 'company_settings', 'leave_schemes')),
    getDocs(collection(db, 'hr_leaves')),
  ])
  const schemes = schemesDoc.exists() ? (schemesDoc.data().schemes || {}) : {}
  const allLeaves = []; leaveSnap.forEach(d => allLeaves.push(d.data()))
  const year = String(new Date().getFullYear())
  const rows = []
  emps.forEach(e => {
    const empLeaves = allLeaves.filter(l => l.employeeId === e.id)
    const bal = leaveBalances(empLeaves, year, e, schemes)
    LEAVE_TYPES.forEach(t => rows.push({
      id: `${e.id}_${t}`, employeeName: e.name, leaveType: t,
      allocated: bal[t].alloc, used: bal[t].used, pending: bal[t].pending, balance: bal[t].balance,
    }))
  })
  return rows
}

export const REPORT_SOURCES = [
  {
    id: 'hr_employees', label: 'Employees',
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'department', label: 'Department' },
      { key: 'designation', label: 'Designation' },
      { key: 'role', label: 'Role' },
      { key: 'joinDate', label: 'Joining Date', type: 'date' },
      { key: 'dob', label: 'Date of Birth', type: 'date' },
      { key: 'active', label: 'Active', type: 'bool' },
      { key: 'salary', label: 'Salary', type: 'number' },
      { key: 'email', label: 'Email' },
      { key: 'phone', label: 'Phone' },
      { key: 'pan', label: 'PAN' },
      { key: 'uan', label: 'UAN' },
    ],
  },
  {
    id: 'hr_leaves', label: 'Leave Requests',
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'type', label: 'Leave Type' },
      { key: 'fromDate', label: 'From', type: 'date' },
      { key: 'toDate', label: 'To', type: 'date' },
      { key: 'days', label: 'Days', type: 'number' },
      { key: 'status', label: 'Status' },
    ],
  },
  {
    id: 'hr_advances', label: 'Advances & Loans',
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'amount', label: 'Amount', type: 'number' },
      { key: 'numInstallments', label: 'Installments', type: 'number' },
      { key: 'interestRate', label: 'Interest %', type: 'number' },
      { key: 'installmentsPaid', label: 'Installments Paid', type: 'number' },
      { key: 'deductFromMonth', label: 'Deduct From' },
      { key: 'status', label: 'Status' },
    ],
  },
  {
    id: 'hr_compoff', label: 'Comp-Off',
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'workedDate', label: 'Worked', type: 'date' },
      { key: 'earnedDays', label: 'Credit (days)', type: 'number' },
      { key: 'redeemedDate', label: 'Redeemed On', type: 'date' },
      { key: 'status', label: 'Status' },
    ],
  },
  {
    id: 'hr_salary_slips', label: 'Salary Slips',
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'month', label: 'Month' },
      { key: 'baseSalary', label: 'Base Salary', type: 'number' },
      { key: 'netSalary', label: 'Net Salary', type: 'number' },
      { key: 'status', label: 'Status' },
    ],
  },
  {
    id: 'hr_assets', label: 'Assets',
    fields: [
      { key: 'assetTag', label: 'Tag' },
      { key: 'type', label: 'Type' },
      { key: 'make', label: 'Make' },
      { key: 'model', label: 'Model' },
      { key: 'status', label: 'Status' },
      { key: 'assignedToName', label: 'Assigned To' },
      { key: 'issueDate', label: 'Issue Date', type: 'date' },
    ],
  },
  {
    id: 'hr_overtime_claims', label: 'Overtime Claims',
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'hours', label: 'Hours', type: 'number' },
      { key: 'status', label: 'Status' },
    ],
  },
  {
    id: 'hr_expenses', label: 'Expense Claims',
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'category', label: 'Category' },
      { key: 'amount', label: 'Amount', type: 'number' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'payrollMonth', label: 'Payroll Month' },
      { key: 'status', label: 'Status' },
    ],
  },
  {
    id: 'hr_maternity', label: 'Maternity Cases', hrOnly: true,
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'type', label: 'Type' },
      { key: 'expectedDate', label: 'Expected Date', type: 'date' },
      { key: 'startDate', label: 'Leave Start', type: 'date' },
      { key: 'endDate', label: 'Leave End', type: 'date' },
      { key: 'daysWorked', label: 'Days Worked', type: 'number' },
      { key: 'medicalBonusPaid', label: 'Medical Bonus Paid', type: 'bool' },
      { key: 'status', label: 'Status' },
    ],
  },
  {
    id: 'hr_posh_complaints', label: 'POSH Complaints', adminOnly: true,
    fields: [
      { key: 'complainant', label: 'Complainant' },
      { key: 'respondent', label: 'Respondent' },
      { key: 'receivedOn', label: 'Received On', type: 'date' },
      { key: 'incidentDate', label: 'Incident Date', type: 'date' },
      { key: 'stage', label: 'Stage' },
      { key: 'reportDate', label: 'Report Date', type: 'date' },
      { key: 'actionTaken', label: 'Action Taken' },
    ],
  },
  {
    id: 'onboarding_progress', label: 'Onboarding Progress', hrOnly: true, compute: computeOnboardingProgress,
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'department', label: 'Department' },
      { key: 'checklistDone', label: 'Checklist Done', type: 'number' },
      { key: 'checklistTotal', label: 'Checklist Total', type: 'number' },
      { key: 'pctDone', label: '% Done', type: 'number' },
      { key: 'probationState', label: 'Probation State' },
      { key: 'probationEnd', label: 'Probation End', type: 'date' },
    ],
  },
  {
    id: 'leave_balance', label: 'Leave Balance', compute: computeLeaveBalances,
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'leaveType', label: 'Leave Type' },
      { key: 'allocated', label: 'Allocated', type: 'number' },
      { key: 'used', label: 'Used', type: 'number' },
      { key: 'pending', label: 'Pending', type: 'number' },
      { key: 'balance', label: 'Balance', type: 'number' },
    ],
  },
]

export const OPERATORS = {
  text: [['contains', 'contains'], ['equals', 'equals'], ['not_equals', 'is not']],
  number: [['equals', '='], ['gte', '>='], ['lte', '<=']],
  date: [['equals', 'on'], ['gte', 'on/after'], ['lte', 'on/before']],
  bool: [['equals', 'is']],
}

export function fieldType(source, key) {
  return source.fields.find(f => f.key === key)?.type || 'text'
}

export function applyFilter(rows, filters, source) {
  return rows.filter(row => filters.every(f => {
    if (!f.field || f.value === '' || f.value == null) return true
    const type = fieldType(source, f.field)
    let v = row[f.field]
    if (type === 'bool') v = v !== false // hr_employees.active defaults true when unset
    if (type === 'number') {
      const n = Number(v) || 0, target = Number(f.value) || 0
      if (f.op === 'gte') return n >= target
      if (f.op === 'lte') return n <= target
      return n === target
    }
    if (type === 'date') {
      const s = String(v || ''), target = String(f.value || '')
      if (f.op === 'gte') return s >= target
      if (f.op === 'lte') return s <= target
      return s === target
    }
    if (type === 'bool') return String(v) === String(f.value === 'true')
    const s = String(v ?? '').toLowerCase(), target = String(f.value).toLowerCase()
    if (f.op === 'equals') return s === target
    if (f.op === 'not_equals') return s !== target
    return s.includes(target)
  }))
}

export function groupRows(rows, groupBy) {
  if (!groupBy) return null
  const m = {}
  rows.forEach(r => { const k = String(r[groupBy] ?? '(blank)'); (m[k] ||= []).push(r) })
  return Object.entries(m).map(([key, items]) => ({ key, count: items.length })).sort((a, b) => b.count - a.count)
}
