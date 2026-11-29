// Two linked search boxes for picking a project — one searches by its project number, the other by its name
// (deal title). They share the same value, so picking in either one fills in both: whichever one you
// remember, you can find it from, and the other confirms you got the right project.
import React from 'react'
import SearchSelect from '../apps/finance/components/SearchSelect.jsx'

export default function ProjectPicker({
  projects = [], value, onChange, className = '', required = false, disabled = false,
  includeGeneral = false, generalLabel = 'General (no project)', generalValue = '',
}) {
  const nameOf = (p) => p.dealTitle || p.projectName || p.name || p.title || ''
  const general = includeGeneral ? [{ value: generalValue, label: generalLabel, hint: '' }] : []
  const byNumber = [...general, ...projects.map(p => ({ value: p.id, label: p.projectNumber || '(no number)', hint: [nameOf(p), p.customerName].filter(Boolean).join(' · ') }))]
  const byName = [...general, ...projects.map(p => ({ value: p.id, label: nameOf(p) || '(untitled)', hint: p.projectNumber || '' }))]

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <div>
        <label className="block text-xs font-medium text-slate-500 mb-1">Project #</label>
        <SearchSelect value={value} onChange={onChange} options={byNumber} placeholder="Search by project number…" className={className} required={required} disabled={disabled} />
      </div>
      <div>
        <label className="block text-xs font-medium text-slate-500 mb-1">Project name</label>
        <SearchSelect value={value} onChange={onChange} options={byName} placeholder="Search by project name…" className={className} required={required} disabled={disabled} />
      </div>
    </div>
  )
}
