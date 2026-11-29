import { isUipl } from '../utils/org.js'
import React, { useState, useEffect } from 'react'
import { collection, getDocs, getDoc, writeBatch, doc, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { isOffDate } from '../utils/shifts.js'

const STATUS_CYCLE = ['present', 'absent', 'half-day', 'paid-leave', 'week-off']
const STATUS_META = {
  present:     { label: 'P',  bg: 'bg-green-100 text-green-800',  full: 'Present' },
  absent:      { label: 'A',  bg: 'bg-red-100 text-red-700',      full: 'Absent' },
  'half-day':  { label: 'H',  bg: 'bg-amber-100 text-amber-700',  full: 'Half Day' },
  'paid-leave':{ label: 'PL', bg: 'bg-blue-100 text-blue-700',    full: 'Paid Leave' },
  'week-off':  { label: 'W',  bg: 'bg-slate-200 text-slate-700',  full: 'Week Off' },
  '':          { label: '—',  bg: 'bg-slate-100 text-slate-400',  full: 'Not marked' },
}

function daysInMonth(year, month) { return new Date(year, month + 1, 0).getDate() }

export default function Attendance() {
  const { userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'

  const today = new Date()
  const [employees, setEmployees] = useState([])
  const [selectedEmp, setSelectedEmp] = useState('')
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth())
  const [records, setRecords] = useState({}) // { 'YYYY-MM-DD': status }
  const [rotation, setRotation] = useState(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    getDocs(collection(db, 'hr_employees')).then(snap => {
      const data = []
      snap.forEach(d => { const x = d.data(); if (isUipl(x)) data.push({ id: d.id, name: x.name || d.id, active: x.active !== false, workWeek: x.workWeek }) })
      data.sort((a, b) => a.name.localeCompare(b.name))
      const activeEmps = data.filter(e => e.active)
      setEmployees(activeEmps)
      if (activeEmps.length > 0) setSelectedEmp(activeEmps[0].id)
    })
  }, [])

  useEffect(() => {
    if (!selectedEmp) return
    setLoading(true); setDirty(false); setMsg('')
    const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`
    const q = query(collection(db, 'hr_attendance'), where('employeeId', '==', selectedEmp))
    getDocs(q).then(snap => {
      const map = {}
      snap.forEach(d => {
        const { date, status, punchIn, punchOut, late, overtimeMin } = d.data()
        if (date && date.startsWith(monthStr)) map[date] = { status, docId: d.id, punchIn, punchOut, late, overtimeMin }
      })
      setRecords(map)
    }).catch(console.error)
    .finally(() => setLoading(false))
    getDoc(doc(db, 'hr_shift_rotations', selectedEmp)).then(d => setRotation(d.exists() ? d.data() : null)).catch(() => setRotation(null))
  }, [selectedEmp, year, month])

  const days = daysInMonth(year, month)
  const monthStr = `${year}-${String(month + 1).padStart(2, '0')}`
  const emp = employees.find(e => e.id === selectedEmp)

  // What shows for a day with no explicit record: its default week off (the employee's own shift rotation if
  // they have one, else Sat+Sun for a 5-day work week, else just Sunday), otherwise blank (a working day).
  const defaultStatus = (dateStr) => isOffDate(emp?.workWeek, rotation, dateStr) ? 'week-off' : ''
  const effectiveStatus = (dateStr) => records[dateStr]?.status || defaultStatus(dateStr)

  const toggle = (day) => {
    const dateStr = `${monthStr}-${String(day).padStart(2, '0')}`
    const curr = effectiveStatus(dateStr)
    const idx = STATUS_CYCLE.indexOf(curr)
    const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length]
    setRecords(prev => ({ ...prev, [dateStr]: { ...(prev[dateStr] || {}), status: next } }))
    setDirty(true)
  }

  const handleSave = async () => {
    if (!selectedEmp) return
    setSaving(true); setMsg('')
    try {
      const batch = writeBatch(db)
      Object.entries(records).forEach(([date, rec]) => {
        if (!date.startsWith(monthStr)) return
        const ref = rec.docId ? doc(db, 'hr_attendance', rec.docId) : doc(collection(db, 'hr_attendance'))
        const empName = employees.find(e => e.id === selectedEmp)?.name || ''
        batch.set(ref, { employeeId: selectedEmp, employeeName: empName, date, status: rec.status, month: monthStr }, { merge: true })
      })
      await batch.commit()
      setDirty(false)
      setMsg('Attendance saved.')
    } catch (err) { setMsg('Error: ' + err.message) }
    finally { setSaving(false) }
  }

  // Summary counts — over every day of the month, using the effective status (explicit, else default week off)
  const summary = { present: 0, absent: 0, 'half-day': 0, 'paid-leave': 0, 'week-off': 0 }
  for (let d = 1; d <= days; d++) {
    const s = effectiveStatus(`${monthStr}-${String(d).padStart(2, '0')}`)
    if (s && summary[s] !== undefined) summary[s]++
  }

  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
  const years = [today.getFullYear(), today.getFullYear() - 1, today.getFullYear() - 2]

  return (
    <div className="p-6 space-y-4">
      <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Attendance</h2>

      {/* Controls */}
      <div className="flex flex-wrap gap-3 items-center">
        <select value={selectedEmp} onChange={e => setSelectedEmp(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
          {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
        <select value={month} onChange={e => setMonth(Number(e.target.value))}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
          {MONTHS.map((m, i) => <option key={i} value={i}>{m}</option>)}
        </select>
        <select value={year} onChange={e => setYear(Number(e.target.value))}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
          {years.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        <button onClick={handleSave} disabled={!dirty || saving}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition disabled:opacity-50">
          {saving ? 'Saving...' : '💾 Save Attendance'}
        </button>
        {dirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
        {msg && <span className={`text-xs ${msg.startsWith('Error') ? 'text-red-600' : 'text-green-600'}`}>{msg}</span>}
      </div>

      {/* Legend */}
      <div className="flex gap-3 flex-wrap text-xs">
        {Object.entries(STATUS_META).filter(([k]) => k !== '').map(([k, v]) => (
          <span key={k} className={`px-2 py-1 rounded-lg font-medium ${v.bg}`}>{v.label} = {v.full}</span>
        ))}
        <span className="text-slate-400">Week Off is shown by default — Sat+Sun for a 5-day employee, Sunday for a 6-day one, or their own shift rotation's off day(s) if they're on one. Click any day to override it, including Sundays, since site staff may work a Sunday and take a different day off instead.</span>
      </div>

      {loading ? <div className="text-slate-400 text-sm">Loading attendance...</div> : (
        <>
          {/* Calendar grid */}
          <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4">
            <div className="grid grid-cols-7 gap-1">
              {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => (
                <div key={d} className="text-center text-xs font-bold text-slate-400 py-1">{d}</div>
              ))}
              {/* Empty cells for first week offset */}
              {Array.from({ length: new Date(year, month, 1).getDay() }).map((_, i) => (
                <div key={`e${i}`} />
              ))}
              {Array.from({ length: days }, (_, i) => i + 1).map(day => {
                const dateStr = `${monthStr}-${String(day).padStart(2, '0')}`
                const status = effectiveStatus(dateStr)
                const meta = STATUS_META[status] || STATUS_META['']
                const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === day
                return (
                  <button key={day} onClick={() => toggle(day)}
                    title={`${day} ${MONTHS[month]} — ${meta.full}${records[dateStr]?.punchIn ? ` · in ${new Date(records[dateStr].punchIn).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}${records[dateStr].punchOut ? ` out ${new Date(records[dateStr].punchOut).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : ""}${records[dateStr].late ? " (late)" : ""}${records[dateStr].overtimeMin > 0 ? ` · ${(records[dateStr].overtimeMin / 60).toFixed(1)}h overtime` : ""}` : ""}`}
                    className={`relative rounded-lg p-1 text-center transition ${meta.bg} hover:opacity-80 cursor-pointer ${isToday ? 'ring-2 ring-blue-500' : ''}`}>
                    <div className="text-xs text-slate-500">{day}</div>
                    <div className="text-xs font-bold">{meta.label}</div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { k: 'present', label: 'Present', color: 'text-green-700 bg-green-50 border-green-200' },
              { k: 'absent', label: 'Absent', color: 'text-red-700 bg-red-50 border-red-200' },
              { k: 'half-day', label: 'Half Day', color: 'text-amber-700 bg-amber-50 border-amber-200' },
              { k: 'paid-leave', label: 'Paid Leave', color: 'text-blue-700 bg-blue-50 border-blue-200' },
              { k: 'week-off', label: 'Week Off', color: 'text-slate-700 bg-slate-100 border-slate-300' },
            ].map(({ k, label, color }) => (
              <div key={k} className={`rounded-xl border p-3 text-center ${color}`}>
                <p className="text-2xl font-bold">{summary[k]}</p>
                <p className="text-xs">{label}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
