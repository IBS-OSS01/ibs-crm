// Ad-hoc HR report builder — one generic filter/group/export-to-Excel UI over hr_* collections,
// instead of a bespoke page per report (Phase 5 of the greytHR parity plan).
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { REPORT_SOURCES, OPERATORS, fieldType, applyFilter, groupRows } from '../utils/reportFields.js'
import { downloadXlsx } from '../../finance/utils/exportUtils.js'

const inp = 'border border-slate-300 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'

export default function ReportBuilder() {
  const { userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'
  const isHR = isAdmin || ['hr_manager', 'general_manager'].includes(userProfile?.role)
  const sources = useMemo(() => REPORT_SOURCES.filter(s => (!s.adminOnly || isAdmin) && (!s.hrOnly || isHR)), [isAdmin, isHR])

  const [sourceId, setSourceId] = useState(sources[0].id)
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState([])
  const [columns, setColumns] = useState(sources[0].fields.slice(0, 5).map(f => f.key))
  const [groupBy, setGroupBy] = useState('')

  const source = sources.find(s => s.id === sourceId)

  useEffect(() => {
    setLoading(true)
    const load = source.compute ? source.compute() : getDocs(collection(db, sourceId)).then(snap => snap.docs.map(d => ({ id: d.id, ...d.data() })))
    load.then(setRows).finally(() => setLoading(false))
    setFilters([])
    setColumns(source.fields.slice(0, 5).map(f => f.key))
    setGroupBy('')
  }, [sourceId])

  const filtered = useMemo(() => applyFilter(rows, filters, source), [rows, filters, source])
  const grouped = useMemo(() => groupRows(filtered, groupBy), [filtered, groupBy])

  const addFilter = () => setFilters([...filters, { field: source.fields[0].key, op: 'contains', value: '' }])
  const updateFilter = (i, patch) => setFilters(filters.map((f, idx) => idx === i ? { ...f, ...patch } : f))
  const removeFilter = (i) => setFilters(filters.filter((_, idx) => idx !== i))

  const toggleColumn = (key) => setColumns(cols => cols.includes(key) ? cols.filter(c => c !== key) : [...cols, key])

  const exportExcel = () => {
    const header = columns.map(c => source.fields.find(f => f.key === c)?.label || c)
    const body = filtered.map(r => columns.map(c => r[c] ?? ''))
    downloadXlsx(`${source.label.replace(/\s+/g, '_')}_Report`, [{ name: source.label.slice(0, 31), rows: [header, ...body] }])
  }

  return (
    <div className="p-4 max-w-5xl mx-auto space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-800">📊 Report Builder</h2>
        <p className="text-xs text-slate-500">Filter, group and export any HR dataset</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-sm">
        <div className="flex gap-2 flex-wrap">
          {sources.map(s => (
            <button key={s.id} onClick={() => setSourceId(s.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${sourceId === s.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-500 border-slate-300'}`}>
              {s.label}
            </button>
          ))}
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-600 mb-1">Filters</p>
          <div className="space-y-1">
            {filters.map((f, i) => {
              const type = fieldType(source, f.field)
              return (
                <div key={i} className="flex gap-2 items-center flex-wrap">
                  <select value={f.field} onChange={e => updateFilter(i, { field: e.target.value, op: OPERATORS[fieldType(source, e.target.value)][0][0] })} className={inp}>
                    {source.fields.map(fl => <option key={fl.key} value={fl.key}>{fl.label}</option>)}
                  </select>
                  <select value={f.op} onChange={e => updateFilter(i, { op: e.target.value })} className={inp}>
                    {OPERATORS[type].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  {type === 'bool' ? (
                    <select value={f.value} onChange={e => updateFilter(i, { value: e.target.value })} className={inp}>
                      <option value="">—</option><option value="true">Yes</option><option value="false">No</option>
                    </select>
                  ) : (
                    <input type={type === 'date' ? 'date' : type === 'number' ? 'number' : 'text'} value={f.value} onChange={e => updateFilter(i, { value: e.target.value })} className={inp} />
                  )}
                  <button onClick={() => removeFilter(i)} className="text-xs text-red-500 hover:underline">✕</button>
                </div>
              )
            })}
          </div>
          <button onClick={addFilter} className="mt-1 text-xs text-blue-600 hover:underline">+ Add filter</button>
        </div>

        <div>
          <p className="text-xs font-semibold text-slate-600 mb-1">Columns</p>
          <div className="flex gap-2 flex-wrap">
            {source.fields.map(f => (
              <label key={f.key} className="flex items-center gap-1 text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-full px-2 py-0.5">
                <input type="checkbox" checked={columns.includes(f.key)} onChange={() => toggleColumn(f.key)} />
                {f.label}
              </label>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <p className="text-xs font-semibold text-slate-600">Group by</p>
          <select value={groupBy} onChange={e => setGroupBy(e.target.value)} className={inp}>
            <option value="">— none —</option>
            {source.fields.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
          <button onClick={exportExcel} className="ml-auto px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-semibold rounded-xl transition">
            ⬇ Export to Excel
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40 text-slate-400">Loading…</div>
      ) : grouped ? (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
              <tr><th className="px-4 py-3 text-left font-medium">{source.fields.find(f => f.key === groupBy)?.label}</th><th className="px-4 py-3 text-left font-medium">Count</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {grouped.map(g => (
                <tr key={g.key} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-800">{g.key}</td>
                  <td className="px-4 py-3 text-slate-600">{g.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
          <p className="px-4 py-2 text-xs text-slate-400 border-b border-slate-100">{filtered.length} row{filtered.length !== 1 ? 's' : ''}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
                <tr>{columns.map(c => <th key={c} className="px-4 py-3 text-left font-medium whitespace-nowrap">{source.fields.find(f => f.key === c)?.label || c}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.slice(0, 200).map(r => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    {columns.map(c => <td key={c} className="px-4 py-3 text-slate-600 whitespace-nowrap">{String(r[c] ?? '—')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > 200 && <p className="px-4 py-2 text-xs text-slate-400">Showing first 200 rows — export to Excel for the full set.</p>}
        </div>
      )}
    </div>
  )
}
