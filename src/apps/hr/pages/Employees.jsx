import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, addDoc, doc, updateDoc, deleteDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { invalidatePeopleCache } from '../../../lib/usePeople'
import { useNavigate } from 'react-router-dom'
import { isUipl } from '../utils/org.js'
import { syncEmployeeOrg } from '../utils/syncOrg.js'
import { SINGLE_COMPANY, companyLabel } from '../../../lib/companyNames'
import { PT_STATE_NAMES } from '../utils/statutory.js'

const DEPARTMENTS = ['Sales', 'Delivery', 'Warehouse', 'Admin', 'Accounts', 'Management', 'Other']
const emptyForm = {
  name: '', designation: '', department: 'Sales', phone: '', email: '',
  address: '', emergencyContact: '', joinDate: '', salary: '', active: true,
  basicSalary: '', hraAmount: '', flexiPoolAmount: '', servesCompany: 'UIPL', pfApplicable: false, pfOnActual: false, uan: '', pfMemberId: '', esicApplicable: false, esicIpNumber: '',
  gender: '', pan: '', ptApplicable: true, ptState: '', ptOverride: '', tdsApplicable: true, taxRegime: 'new', taxDeductionsOld: '', prevEmployerIncome: '', prevEmployerTds: '',
  userId: '', locationId: '', managerUserId: '', shiftStart: '', workWeek: '6',
}

export default function Employees() {
  const navigate = useNavigate()
  const { user, userProfile } = useAuth()
  const isAdmin = userProfile?.role === 'admin'
  const [employees, setEmployees] = useState([])
  const [userEmailSet, setUserEmailSet] = useState(new Set())  // emails with app accounts
  const [appUsers, setAppUsers] = useState([])                 // app logins (to link an employee to a login / pick a manager)
  const [locations, setLocations] = useState([])               // work locations (attendance geofence)
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [deptFilter, setDeptFilter] = useState('')

  useEffect(() => { load() }, [])

  const load = async () => {
    try {
      const [empSnap, userSnap, locSnap] = await Promise.all([
        getDocs(collection(db, 'hr_employees')),
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'hr_locations')).catch(() => null),
      ])
      const us = []; const contractors = []; userSnap.forEach(d => { const x = d.data(); if (!isUipl(x)) { contractors.push({ id: d.id, email: x.email, organisation: x.organisation }); return } us.push({ id: d.id, name: x.name || x.email || d.id, email: x.email || '' }) })
      for (const c of contractors) { try { await syncEmployeeOrg(c) } catch { /* ignore */ } }      // contractors who are app users are outside HR
      setAppUsers(us.sort((a, b) => a.name.localeCompare(b.name)))
      const ls = []; if (locSnap) locSnap.forEach(d => ls.push({ id: d.id, name: d.data().name || d.id }))
      setLocations(ls.sort((a, b) => a.name.localeCompare(b.name)))
      const data = []
      empSnap.forEach(d => data.push({ id: d.id, ...d.data() }))
      const outside = new Set(contractors.flatMap(c => [c.id, (c.email || '').toLowerCase()]).filter(Boolean))
      data.sort((a, b) => (a.name || '').localeCompare(b.name || ''))
      setEmployees(data.filter(e => isUipl(e) && !outside.has(e.userId) && !outside.has((e.email || '').toLowerCase())))
      const emails = new Set()
      userSnap.forEach(d => { const e = (d.data().email || '').toLowerCase(); if (e) emails.add(e) })
      setUserEmailSet(emails)
    } catch (err) { console.error(err) }
    finally { setLoading(false) }
  }

  const resetForm = () => { setForm(emptyForm); setEditing(null); setError('') }

  const handleEdit = (e) => {
    setEditing(e.id)
    setForm({
      name: e.name || '', designation: e.designation || '', department: e.department || 'Sales',
      phone: e.phone || '', email: e.email || '', address: e.address || '',
      emergencyContact: e.emergencyContact || '', joinDate: e.joinDate || '',
      salary: e.salary ?? '', active: e.active !== false,
      basicSalary: e.basicSalary ?? '', hraAmount: e.hraAmount ?? '', flexiPoolAmount: e.flexiPoolAmount ?? '', servesCompany: e.servesCompany || 'UIPL', pfApplicable: e.pfApplicable === true, pfOnActual: e.pfOnActual === true, uan: e.uan || '', pfMemberId: e.pfMemberId || '',
      esicApplicable: e.esicApplicable === true, esicIpNumber: e.esicIpNumber || '',
      gender: e.gender || '', pan: e.pan || '', ptApplicable: e.ptApplicable === true, ptState: e.ptState || '', ptOverride: e.ptOverride ?? '', tdsApplicable: e.tdsApplicable === true, taxRegime: e.taxRegime === 'old' ? 'old' : 'new', taxDeductionsOld: e.taxDeductionsOld ?? '', prevEmployerIncome: e.prevEmployerIncome ?? '', prevEmployerTds: e.prevEmployerTds ?? '',
      userId: e.userId || '', locationId: e.locationId || '', managerUserId: e.managerUserId || '', shiftStart: e.shiftStart || '', workWeek: e.workWeek === '5' ? '5' : '6',
    })
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: 'smooth' })   // the form sits at the top of the page — without this, editing someone far down the list leaves it off-screen
  }

  const handleSave = async (ev) => {
    ev.preventDefault()
    setError('')
    if (!form.name.trim()) { setError('Employee name is required.'); return }
    const email = form.email.trim().toLowerCase()
    if (email) {
      const dupe = employees.find(e => e.id !== editing && (e.email || '').trim().toLowerCase() === email)
      if (dupe) { setError(`"${form.email.trim()}" is already used by ${dupe.name} — each employee needs their own unique email, or they'd be able to see each other's attendance, payslips and personal records.`); return }
    }
    setSaving(true)
    try {
      if (form.uan && !/^\d{12}$/.test(form.uan.trim())) { setError('UAN must be 12 digits.'); setSaving(false); return }
      const payload = { ...form, salary: Number(form.salary) || 0, basicSalary: Number(form.basicSalary) || 0, hraAmount: Number(form.hraAmount) || 0, flexiPoolAmount: Number(form.flexiPoolAmount) || 0, uan: form.uan.trim(), esicIpNumber: form.esicIpNumber.trim(), pfMemberId: form.pfMemberId.trim(),
        pan: form.pan.trim().toUpperCase(), ptOverride: form.ptOverride === '' ? '' : Number(form.ptOverride) || 0, taxDeductionsOld: Number(form.taxDeductionsOld) || 0, prevEmployerIncome: Number(form.prevEmployerIncome) || 0, prevEmployerTds: Number(form.prevEmployerTds) || 0 }
      if (payload.pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(payload.pan)) { setError('PAN must look like ABCDE1234F.'); setSaving(false); return }
      if (editing) {
        await updateDoc(doc(db, 'hr_employees', editing), { ...payload, updatedAt: new Date().toISOString() })
        setEmployees(prev => prev.map(e => e.id === editing ? { ...e, ...payload } : e))
      } else {
        const newEmp = { ...payload, createdBy: user.uid, createdAt: new Date().toISOString() }
        const ref = await addDoc(collection(db, 'hr_employees'), newEmp)
        setEmployees(prev => [...prev, { id: ref.id, ...newEmp }].sort((a, b) => a.name.localeCompare(b.name)))
      }
      setShowForm(false); resetForm()
      invalidatePeopleCache()
    } catch (err) { setError('Error: ' + err.message) }
    finally { setSaving(false) }
  }

  const handleDelete = async (e) => {
    if (!window.confirm(`Remove "${e.name}" permanently? This also removes their attendance and leave history.`)) return
    try {
      await deleteDoc(doc(db, 'hr_employees', e.id))
      setEmployees(prev => prev.filter(x => x.id !== e.id))
      invalidatePeopleCache()
    } catch (err) { setError('Error: ' + err.message) }
  }

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const filtered = employees.filter(e => {
    const q = search.toLowerCase()
    const matchQ = !q || (e.name || '').toLowerCase().includes(q) || (e.designation || '').toLowerCase().includes(q) || (e.phone || '').includes(q)
    const matchDept = !deptFilter || e.department === deptFilter
    return matchQ && matchDept
  })

  const active = filtered.filter(e => e.active !== false)
  const inactive = filtered.filter(e => e.active === false)

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Employees</h2>
          <p className="text-slate-500 text-sm">{employees.filter(e => e.active !== false).length} active · {employees.length} total</p>
        </div>
        <button onClick={() => { setShowForm(!showForm); resetForm(); if (!showForm) window.scrollTo({ top: 0, behavior: 'smooth' }) }}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition">
          {showForm && !editing ? '✕ Cancel' : '+ Add Employee'}
        </button>
      </div>

      <div className="flex gap-2 flex-wrap">
        <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, designation, phone..."
          className="flex-1 min-w-48 px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
        <select value={deptFilter} onChange={e => setDeptFilter(e.target.value)}
          className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
          <option value="">All Departments</option>
          {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-600 text-sm">{error}</div>}

      {showForm && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-5">
          <h3 className="font-bold text-slate-800 mb-4">{editing ? 'Edit Employee' : 'Add New Employee'}</h3>
          <form onSubmit={handleSave} className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Full Name *</label>
              <input type="text" value={form.name} onChange={e => set('name', e.target.value)} autoComplete="off"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" required />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
              <input type="email" value={form.email} onChange={e => set('email', e.target.value)} autoComplete="off"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className={editing ? '' : 'col-span-2'}>
              <label className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
              <input type="text" value={form.phone} onChange={e => set('phone', e.target.value)} autoComplete="off"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            {!editing && (
              <p className="col-span-2 text-xs text-slate-500 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
                That's all that's needed to create the record. Once they have an app login, ask the employee to fill in the rest themselves
                (designation, address, bank details, documents, etc.) from <b>My Space → Profile</b> — every change they submit there waits
                here for your approval before it takes effect. You can still fill in anything yourself below, or later via ✏️ Edit / 📋 Profile.
              </p>
            )}
          {editing && (<>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Designation</label>
              <input type="text" value={form.designation} onChange={e => set('designation', e.target.value)} autoComplete="off"
                placeholder="e.g. Sales Rep, Driver"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Department</label>
              <select value={form.department} onChange={e => set('department', e.target.value)}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                {DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Emergency Contact</label>
              <input type="text" value={form.emergencyContact} onChange={e => set('emergencyContact', e.target.value)} autoComplete="off"
                placeholder="Name & number"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Address</label>
              <input type="text" value={form.address} onChange={e => set('address', e.target.value)} autoComplete="off"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Joining Date</label>
              <input type="date" value={form.joinDate} onChange={e => set('joinDate', e.target.value)}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Monthly Salary (₹)</label>
              <input type="number" value={form.salary} onChange={e => set('salary', e.target.value)} autoComplete="off" min="0"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="col-span-2 rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Professional tax &amp; income-tax TDS</p>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Gender</label>
                  <select value={form.gender} onChange={e => set('gender', e.target.value)} className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm"><option value="">—</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">PAN</label>
                  <input type="text" value={form.pan} onChange={e => set('pan', e.target.value.toUpperCase())} maxLength={10} placeholder="ABCDE1234F" className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm" /></div>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.ptApplicable} onChange={e => set('ptApplicable', e.target.checked)} />Professional tax applies</label>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.tdsApplicable} onChange={e => set('tdsApplicable', e.target.checked)} />Deduct income-tax TDS</label>
                {form.ptApplicable && <>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">PT state</label>
                    <select value={form.ptState} onChange={e => set('ptState', e.target.value)} className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm"><option value="">Company default</option>{PT_STATE_NAMES.map(n => <option key={n}>{n}</option>)}</select></div>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">Fixed PT per month (₹)</label>
                    <input type="number" min="0" value={form.ptOverride} onChange={e => set('ptOverride', e.target.value)} placeholder="blank = state slab" className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm" /></div>
                </>}
                {form.tdsApplicable && <>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">Tax regime</label>
                    <select value={form.taxRegime} onChange={e => set('taxRegime', e.target.value)} className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm"><option value="new">New regime (default)</option><option value="old">Old regime</option></select></div>
                  {form.taxRegime === 'old' && <div><label className="block text-sm font-medium text-slate-700 mb-1">Declared deductions (₹ / year)</label>
                    <input type="number" min="0" value={form.taxDeductionsOld} onChange={e => set('taxDeductionsOld', e.target.value)} placeholder="80C + 80D + HRA + home loan …" className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm" /></div>}
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">Earlier employer this year — income (₹)</label>
                    <input type="number" min="0" value={form.prevEmployerIncome} onChange={e => set('prevEmployerIncome', e.target.value)} className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm" /></div>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">Earlier employer this year — TDS (₹)</label>
                    <input type="number" min="0" value={form.prevEmployerTds} onChange={e => set('prevEmployerTds', e.target.value)} className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm" /></div>
                </>}
              </div>
              <p className="text-xs text-slate-400">Nothing is deducted unless ticked. PT slabs are the states' published ones — check them against your PT registration. TDS is projected from this year's pay and spread over the remaining months; have your CA review high earners.</p>
            </div>
            <div className="col-span-2 rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Payroll &amp; statutory (PF / ESIC)</p>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Basic salary (₹ / month)</label>
                  <input type="number" min="0" value={form.basicSalary} onChange={e => set('basicSalary', e.target.value)} placeholder="blank = 50% of gross"
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" /></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">HRA (₹ / month)</label>
                  <input type="number" min="0" value={form.hraAmount} onChange={e => set('hraAmount', e.target.value)} placeholder="blank = not itemized"
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" /></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Flexi Benefit Pool (₹ / year)</label>
                  <input type="number" min="0" value={form.flexiPoolAmount} onChange={e => set('flexiPoolAmount', e.target.value)} placeholder="blank = flexi benefits off"
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  <p className="text-xs text-slate-400 mt-1">Part of the gross above — the employee allocates this across LTA/fuel/telephone/meal-card/books in My Space.</p></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Works for</label>
                  <select value={form.servesCompany} onChange={e => set('servesCompany', e.target.value)} className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm"><option value="UIPL">{companyLabel('UIPL')}</option>{!SINGLE_COMPANY && <option value="Wayzim">{`${companyLabel('Wayzim')} (employed by ${companyLabel('UIPL')})`}</option>}{!SINGLE_COMPANY && <option value="Both">Both</option>}</select>
                  <p className="text-xs text-slate-400 mt-1">Salary, PF and ESIC are always {companyLabel('UIPL')}'s — it is the employer.</p></div>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.pfApplicable} onChange={e => set('pfApplicable', e.target.checked)} />Provident Fund (PF) applies</label>
                <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.esicApplicable} onChange={e => set('esicApplicable', e.target.checked)} />ESIC applies <span className="text-xs text-slate-400">(only while gross ≤ ₹21,000)</span></label>
                {form.pfApplicable && <>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">UAN (12 digits)</label>
                    <input type="text" value={form.uan} onChange={e => set('uan', e.target.value)} maxLength={12} className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm" /></div>
                  <div><label className="block text-sm font-medium text-slate-700 mb-1">PF member ID</label>
                    <input type="text" value={form.pfMemberId} onChange={e => set('pfMemberId', e.target.value)} className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm" /></div>
                  <label className="col-span-2 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={form.pfOnActual} onChange={e => set('pfOnActual', e.target.checked)} />Contribute on actual basic, not capped at the ₹15,000 wage ceiling</label>
                </>}
                {form.esicApplicable && <div><label className="block text-sm font-medium text-slate-700 mb-1">ESIC IP number</label>
                  <input type="text" value={form.esicIpNumber} onChange={e => set('esicIpNumber', e.target.value)} className="w-full px-4 py-2 border border-slate-300 rounded-lg text-sm" /></div>}
              </div>
              <p className="text-xs text-slate-400">Nothing is deducted unless you tick PF or ESIC here. Rates are in Finance → Payroll → Statutory rates.</p>
            </div>
            <div className="col-span-2 rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/50">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Attendance (punch in / out)</p>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block text-sm font-medium text-slate-700 mb-1">App login of this person</label>
                  <select value={form.userId} onChange={e => set('userId', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                    <option value="">Match by e-mail address</option>
                    {appUsers.map(u => <option key={u.id} value={u.id}>{u.name}{u.email ? ` — ${u.email}` : ''}</option>)}
                  </select></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Work location (punch must be within it)</label>
                  <select value={form.locationId} onChange={e => set('locationId', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                    <option value="">None — punches are recorded but flagged</option>
                    {locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Reporting manager (told about late arrivals)</label>
                  <select value={form.managerUserId} onChange={e => set('managerUserId', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                    <option value="">None — the admins are told</option>
                    {appUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Own shift start (optional)</label>
                  <input type="time" value={form.shiftStart} onChange={e => set('shiftStart', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm" />
                  <p className="text-xs text-slate-400 mt-1">Blank = the location's shift start.</p></div>
                <div><label className="block text-sm font-medium text-slate-700 mb-1">Working days per week</label>
                  <select value={form.workWeek} onChange={e => set('workWeek', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm">
                    <option value="6">6 days (Sunday off)</option>
                    <option value="5">5 days (Saturday & Sunday off)</option>
                  </select></div>
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <input type="checkbox" checked={form.active} onChange={e => set('active', e.target.checked)} id="emp-active" />
              <label htmlFor="emp-active" className="text-sm text-slate-700">Active employee</label>
            </div>
          </>)}
            <div className="col-span-2 flex gap-3">
              <button type="submit" disabled={saving}
                className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition disabled:opacity-50">
                {saving ? 'Saving...' : editing ? 'Update Employee' : 'Add Employee'}
              </button>
              <button type="button" onClick={() => { setShowForm(false); resetForm() }}
                className="px-6 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium rounded-lg transition">Cancel</button>
            </div>
          </form>
        </div>
      )}

      {[{ label: 'Active', list: active }, { label: 'Inactive', list: inactive }].map(({ label, list }) =>
        list.length === 0 ? null : (
          <div key={label}>
            {inactive.length > 0 && <p className="text-xs font-bold text-slate-400 uppercase mb-2">{label}</p>}
            <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider">
                  <tr>
                    <th className="text-left px-4 py-3">Name</th>
                    <th className="text-left px-4 py-3">Dept / Designation</th>
                    <th className="text-left px-4 py-3">Phone</th>
                    <th className="text-left px-4 py-3">Joined</th>
                    <th className="text-right px-4 py-3">Salary</th>
                    <th className="text-right px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map(e => {
                    const hasUserAccount = e.email && userEmailSet.has(e.email.toLowerCase())
                    return (
                    <tr key={e.id} className={e.active === false ? 'opacity-60' : ''}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-800">{e.name}</span>
                          {hasUserAccount && (
                            <span className="text-xs px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded-lg font-medium" title="Has IBS app login">👤 App User</span>
                          )}
                        </div>
                        {e.email && <p className="text-xs text-slate-400 mt-0.5">{e.email}</p>}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-lg mr-2">{e.department || '—'}</span>
                        {e.designation || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{e.phone || '—'}</td>
                      <td className="px-4 py-3 text-slate-500">{e.joinDate || '—'}</td>
                      <td className="px-4 py-3 text-right text-slate-700 font-medium">₹{(Number(e.salary) || 0).toLocaleString('en-IN')}</td>
                      <td className="px-4 py-3 text-right space-x-3 whitespace-nowrap">
                        <button onClick={() => navigate(`/hr/employee/${e.id}`)} className="text-purple-600 hover:text-purple-700 font-medium">📋 Profile</button>
                        <button onClick={() => handleEdit(e)} className="text-blue-600 hover:text-blue-700 font-medium">✏️ Edit</button>
                        {isAdmin && <button onClick={() => handleDelete(e)} className="text-red-600 hover:text-red-700 font-medium">🗑️</button>}
                      </td>
                    </tr>
                  )})}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
      {filtered.length === 0 && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-8 text-center text-slate-400">No employees found.</div>
      )}
    </div>
  )
}
