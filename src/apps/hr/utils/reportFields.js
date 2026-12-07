// Field schemas for the ad-hoc HR report builder — one generic filter/group/export UI over several
// hr_* collections instead of a bespoke page per report. Each entry lists the fields worth filtering,
// grouping or showing as a column; `get` reads the (possibly nested) value off a row.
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
    id: 'hr_advances', label: 'Advances',
    fields: [
      { key: 'employeeName', label: 'Employee' },
      { key: 'amount', label: 'Amount', type: 'number' },
      { key: 'deductFromMonth', label: 'Deduct From' },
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
