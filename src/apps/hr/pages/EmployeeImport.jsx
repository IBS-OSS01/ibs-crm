import React, { useState, useMemo } from 'react'
import * as XLSX from 'xlsx'
import { collection, getDocs, addDoc, doc, updateDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { invalidatePeopleCache } from '../../../lib/usePeople'
import { validateProfile } from './EmployeeProfile.jsx'

// Bring employee details in from a spreadsheet (e.g. a greytHR employee export, .xlsx or .csv).
//   1. each row is matched to an existing employee by NAME (employees already created for app access are found first)
//   2. no employee but a login with that name  -> an employee is created and linked to that login
//   3. nobody by that name                     -> a new employee is created (My Space opens for them as soon as a login with the same e-mail exists)
// Existing values are never overwritten unless "Overwrite" is ticked; nothing is written until you press Import.
const FIELDS = {   // our field -> header spellings (lower-cased, punctuation removed)
  name: ['employee name', 'name', 'full name', 'emp name', 'employee'],
  employeeNo: ['employee no', 'employee number', 'emp no', 'emp id', 'employee id', 'employee code', 'emp code'],
  email: ['email', 'official email', 'work email', 'email id', 'official email id'],
  personalEmail: ['personal email', 'personal email id'],
  phone: ['mobile', 'mobile no', 'mobile number', 'phone', 'contact no', 'phone number'],
  designation: ['designation', 'job title', 'position'],
  department: ['department', 'dept'],
  joinDate: ['date of joining', 'joining date', 'doj', 'join date'],
  dob: ['date of birth', 'dob', 'birth date'],
  gender: ['gender', 'sex'],
  maritalStatus: ['marital status'],
  fatherName: ['father name', 'fathers name', 'father or husband name'],
  panNumber: ['pan', 'pan no', 'pan number'],
  aadharNumber: ['aadhaar', 'aadhar', 'aadhaar no', 'aadhar no', 'aadhaar number', 'aadhar number'],
  uan: ['uan', 'uan no', 'uan number'],
  pfMemberId: ['pf no', 'pf number', 'pf account no', 'pf account number', 'pf member id'],
  esicIpNumber: ['esi no', 'esic no', 'esi number', 'esic number', 'esic ip number'],
  bankName: ['bank name', 'bank'],
  bankAccountNo: ['account no', 'account number', 'bank account no', 'bank account number', 'a c no'],
  bankIfsc: ['ifsc', 'ifsc code'],
  bankBranch: ['branch', 'bank branch'],
  presentAddress: ['present address', 'current address', 'address'],
  permanentAddress: ['permanent address'],
  emergencyName: ['emergency contact name', 'emergency contact'],
  emergencyPhone: ['emergency contact no', 'emergency contact number', 'emergency phone'],
  salary: ['gross salary', 'monthly gross', 'gross', 'monthly salary', 'salary'],
  basicSalary: ['basic', 'basic salary'],
}
const normHeader = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
const HEADER_MAP = new Map(Object.entries(FIELDS).flatMap(([k, list]) => list.map(h => [h, k])))

// names compare without titles, punctuation, case or word order ("Kharbanda, Sandeep" = "Mr. Sandeep Kharbanda")
const TITLES = new Set(['mr', 'mrs', 'ms', 'miss', 'dr', 'shri', 'smt', 'late'])
const nameTokens = (n) => String(n || '').toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter(t => t && !TITLES.has(t))
const nameKey = (n) => nameTokens(n).sort().join(' ')
const DATE_FIELDS = new Set(['joinDate', 'dob'])
const NUM_FIELDS = new Set(['salary', 'basicSalary'])

function cleanValue(field, v) {
  if (v === undefined || v === null) return ''
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  let s = String(v).trim()
  if (DATE_FIELDS.has(field)) {
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
    const m = s.match(/^(\d{1,2})[\/\-. ](\d{1,2})[\/\-. ](\d{4})$/)          // dd/mm/yyyy (Indian order)
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
    const d = new Date(s); return isNaN(d) ? '' : d.toISOString().slice(0, 10)
  }
  if (NUM_FIELDS.has(field)) return Number(s.replace(/[, ]/g, '')) || ''
  if (field === 'panNumber') return s.toUpperCase().replace(/\s/g, '')
  if (field === 'bankIfsc') return s.toUpperCase().replace(/\s/g, '')
  if (field === 'aadharNumber' || field === 'uan') return s.replace(/\s|-/g, '')
  if (field === 'phone' || field === 'emergencyPhone') return s.replace(/[^\d]/g, '').slice(-10)
  if (field === 'gender') { const g = s.toLowerCase(); return g.startsWith('m') ? 'Male' : g.startsWith('f') ? 'Female' : s }
  return s
}

export default function EmployeeImport() {
  const { user } = useAuth()
  const [rows, setRows] = useState(null)          // parsed + matched rows
  const [employees, setEmployees] = useState([])
  const [overwrite, setOverwrite] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [result, setResult] = useState(null)

  const readFile = async (file) => {
    setMsg(''); setResult(null); setBusy(true)
    try {
      const [empSnap, userSnap] = await Promise.all([getDocs(collection(db, 'hr_employees')), getDocs(collection(db, 'users'))])
      const emps = []; empSnap.forEach(d => emps.push({ id: d.id, ...d.data() }))
      const users = []; userSnap.forEach(d => users.push({ id: d.id, name: d.data().name || '', email: (d.data().email || '').toLowerCase() }))
      setEmployees(emps)
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true })
      const sheet = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: true })
      if (!sheet.length) { setMsg('The file has no rows.'); setRows(null); return }
      const colField = {}
      Object.keys(sheet[0]).forEach(h => { const f = HEADER_MAP.get(normHeader(h)); if (f && !Object.values(colField).includes(f)) colField[h] = f })
      if (!Object.values(colField).includes('name')) { setMsg('Could not find an employee-name column. Expected a header like "Employee Name".'); setRows(null); return }
      const byKey = new Map(), byEmail = new Map()
      emps.forEach(e => { const k = nameKey(e.name); if (k) { byKey.set(k, [...(byKey.get(k) || []), e]) } if (e.email) byEmail.set(e.email.toLowerCase(), e) })
      const out = sheet.map((r, i) => {
        const data = {}
        for (const [h, f] of Object.entries(colField)) { const v = cleanValue(f, r[h]); if (v !== '') data[f] = v }
        if (!data.name) return null
        const k = nameKey(data.name), tokens = nameTokens(data.name)
        let match = null, how = ''
        const exact = byKey.get(k) || []
        if (exact.length === 1) { match = exact[0]; how = 'name' }
        else if (exact.length > 1) { match = exact.find(e => data.email && (e.email || '').toLowerCase() === data.email.toLowerCase()) || null; how = match ? 'name + e-mail' : 'several with this name' }
        if (!match && data.email && byEmail.get(data.email.toLowerCase())) { match = byEmail.get(data.email.toLowerCase()); how = 'e-mail' }
        if (!match && !exact.length) {      // same first + last word, different middle name / initials -> offer, but let the person confirm
          const near = emps.filter(e => { const t = nameTokens(e.name); return t.length && tokens.length && t[0] === tokens[0] && t[t.length - 1] === tokens[tokens.length - 1] })
          if (near.length === 1) { match = near[0]; how = 'similar name — please confirm' }
        }
        const login = !match ? users.find(u => nameKey(u.name) === k || (data.email && u.email === data.email.toLowerCase())) : null
        const action = match ? (how.includes('confirm') || how.startsWith('several') ? 'skip' : 'update') : 'create'
        return { row: i + 2, data, matchId: match?.id || '', how, login: login || null, action }
      }).filter(Boolean)
      setRows(out)
    } catch (e) { setMsg('Could not read the file: ' + e.message); setRows(null) }
    finally { setBusy(false) }
  }

  const setRow = (i, patch) => setRows(p => p.map((r, j) => j === i ? { ...r, ...patch } : r))
  const empById = useMemo(() => Object.fromEntries(employees.map(e => [e.id, e])), [employees])

  // what would be written for a row
  const planFor = (r) => {
    const cur = r.matchId ? empById[r.matchId] : null
    const patch = {}
    for (const [k, v] of Object.entries(r.data)) {
      if (k === 'name' && cur) continue                                    // keep the name already in the system
      if (k === 'employeeNo') { if (overwrite || !cur?.employeeCode) patch.employeeCode = v; continue }
      const old = cur?.[k]
      if (overwrite || old === undefined || old === null || old === '' || old === 0) patch[k] = v
    }
    return patch
  }

  const run = async () => {
    setBusy(true); setMsg('')
    const done = { updated: 0, created: 0, skipped: 0, failed: [] }
    const now = new Date().toISOString()
    for (const r of rows) {
      if (r.action === 'skip') { done.skipped++; continue }
      try {
        const patch = planFor(r)
        const problem = validateProfile({ ...(empById[r.matchId] || {}), ...r.data, ...patch })
        if (problem) { done.failed.push(`Row ${r.row} (${r.data.name}): ${problem}`); continue }
        if (r.action === 'update' && r.matchId) {
          if (Object.keys(patch).length) await updateDoc(doc(db, 'hr_employees', r.matchId), { ...patch, updatedAt: now, importedAt: now })
          done.updated++
        } else {
          const link = r.login ? { userId: r.login.id, email: patch.email || r.login.email } : {}
          await addDoc(collection(db, 'hr_employees'), { active: true, ...patch, ...link, name: r.data.name, createdBy: user.uid, createdAt: now, importedAt: now })
          done.created++
        }
      } catch (e) { done.failed.push(`Row ${r.row} (${r.data.name}): ${e.message}`) }
    }
    invalidatePeopleCache(); setResult(done); setRows(null); setBusy(false)
  }

  const counts = rows ? { update: rows.filter(r => r.action === 'update').length, create: rows.filter(r => r.action === 'create').length, skip: rows.filter(r => r.action === 'skip').length } : null

  return (
    <div className="p-6 space-y-4 max-w-5xl">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Import employees</h2>
        <p className="text-slate-500 text-sm">Upload an employee export (.xlsx or .csv). Each row is matched to an existing employee by name; people who are not there yet are added.</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <input type="file" accept=".xlsx,.xls,.csv" onChange={e => e.target.files[0] && readFile(e.target.files[0])} className="text-sm" />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={overwrite} onChange={e => setOverwrite(e.target.checked)} />
          Overwrite values that are already filled in (otherwise only blanks are filled)
        </label>
        <p className="text-xs text-slate-400">Employee data is personal data. The file is read in your browser and only the rows you import are saved; every change is recorded in the HR audit log.</p>
      </div>

      {busy && <p className="text-sm text-slate-500">Working…</p>}
      {msg && <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3">{msg}</div>}

      {result && (
        <div className="bg-green-50 border border-green-200 text-green-800 text-sm rounded-lg p-3 space-y-1">
          <p className="font-semibold">Import finished: {result.updated} updated, {result.created} created, {result.skipped} skipped, {result.failed.length} failed.</p>
          {result.failed.map((f, i) => <p key={i} className="text-red-700">{f}</p>)}
          {result.created > 0 && <p>New employees can open <b>My Space</b> once a login with the same e-mail exists (Admin → Users). Those whose name matched an existing login were linked to it automatically.</p>}
        </div>
      )}

      {rows && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between flex-wrap gap-2">
            <p className="text-sm text-slate-700"><b>{counts.update}</b> to update · <b>{counts.create}</b> to create · <b>{counts.skip}</b> skipped</p>
            <button onClick={run} disabled={busy || counts.update + counts.create === 0}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg">Import {counts.update + counts.create} employees</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500 uppercase"><tr>
                <th className="text-left px-3 py-2">Row</th><th className="text-left px-3 py-2">Name in file</th><th className="text-left px-3 py-2">Matched to</th>
                <th className="text-left px-3 py-2">Fields</th><th className="text-left px-3 py-2">Action</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} className="border-t border-slate-100 align-top">
                    <td className="px-3 py-2 text-slate-400">{r.row}</td>
                    <td className="px-3 py-2 font-medium text-slate-800">{r.data.name}</td>
                    <td className="px-3 py-2">
                      <select value={r.matchId} onChange={e => setRow(i, { matchId: e.target.value, how: e.target.value ? 'chosen' : '', action: e.target.value ? 'update' : 'create' })} className="border border-slate-300 rounded px-2 py-1 text-xs max-w-[190px]">
                        <option value="">— new employee —</option>
                        {employees.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                      </select>
                      {r.how && <p className="text-xs text-slate-400 mt-0.5">by {r.how}</p>}
                      {!r.matchId && r.login && <p className="text-xs text-green-600 mt-0.5">will link to login “{r.login.name || r.login.email}”</p>}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-500">{Object.keys(planFor(r)).length} field(s)</td>
                    <td className="px-3 py-2">
                      <select value={r.action} onChange={e => setRow(i, { action: e.target.value })} className="border border-slate-300 rounded px-2 py-1 text-xs">
                        <option value="update" disabled={!r.matchId}>Update</option>
                        <option value="create" disabled={!!r.matchId}>Create</option>
                        <option value="skip">Skip</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
