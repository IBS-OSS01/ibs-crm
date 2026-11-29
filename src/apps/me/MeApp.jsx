import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { collection, getDocs, getDoc, addDoc, updateDoc, doc, query, where } from '../../lib/cachedFirestore'
import { db } from '../../lib/firebase-config'
import { useAuth } from '../../context/AuthContext.jsx'
import { computeStatutory, mergeStatutory } from '../hr/utils/statutory.js'
import MyPrivacy, { ConsentGate, useConsent } from '../hr/privacy/MyPrivacy.jsx'
import { LEAVE_TYPES, daysBetween, leaveBalances } from '../hr/utils/leavePolicy.js'
import { useLeaveSchemes } from '../hr/utils/useLeaveSchemes.js'
import { EXPENSE_CATEGORIES } from '../hr/utils/expenseCategories.js'
import { payrollMonthFor, monthLabel } from '../hr/utils/expenseCutoff.js'
import { DEFAULT_SHIFT_DEFS, DAY_KEYS, mondayOf, shiftTimeLabel, daysForRotation } from '../hr/utils/shifts.js'
import AttachmentPanel, { useAttachmentDraft } from '../finance/components/AttachmentPanel.jsx'
import { uploadAttachments } from '../finance/utils/attachments.js'
import { getPendingRequest, submitChangeRequest } from '../hr/utils/profileChangeRequests.js'
import { validateProfile } from '../hr/pages/EmployeeProfile.jsx'
import ProjectPicker from '../../components/ProjectPicker.jsx'

// My Space - the employee's own view: profile, compensation, leave, attendance, expenses, payslips, performance.
// Thin first version; reads the same hr_* collections HR uses (rows filtered to this employee).

const TABS = [
  ['overview', '🏠 Overview'], ['profile', '🪪 Profile'], ['comp', '💰 Compensation'], ['leave', '🏖️ Leave'],
  ['attendance', '📅 Attendance'], ['expenses', '🧾 Expenses'], ['payslips', '🧾 Payslips'], ['performance', '🎯 Performance'], ['privacy', '🔒 Privacy'],
]
const inr = n => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN')
const fmtDate = d => { try { return new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) } catch { return d || '—' } }
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
const card = 'bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 sm:p-5'
const inp = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500'
const STATUS = { pending: 'bg-amber-100 text-amber-700', pending_manager: 'bg-amber-100 text-amber-700', pending_hr: 'bg-sky-100 text-sky-700', approved: 'bg-green-100 text-green-700', reimbursed: 'bg-green-100 text-green-700', rejected: 'bg-red-100 text-red-700', cancelled: 'bg-slate-100 text-slate-500' }

async function rowsFor(col, empId) {
  const snap = await getDocs(query(collection(db, col), where('employeeId', '==', empId)))
  const out = []; snap.forEach(d => out.push({ id: d.id, ...d.data() })); return out
}

export default function MeApp() {
  const { user, userProfile } = useAuth()
  const [emp, setEmp] = useState(undefined)  // undefined = loading, null = not linked
  const [manager, setManager] = useState('')
  const [allEmp, setAllEmp] = useState([])

  useEffect(() => {
    (async () => {
      try {
        const snap = await getDocs(collection(db, 'hr_employees'))
        const all = []; snap.forEach(d => all.push({ id: d.id, ...d.data() }))
        setAllEmp(all)
        const email = (user?.email || '').toLowerCase()
        const me = all.find(e => e.userId && e.userId === user?.uid) || all.find(e => email && (e.email || '').toLowerCase() === email) || null
        setEmp(me)
        if (me?.managerUserId) {
          const m = all.find(e => e.userId === me.managerUserId)
          setManager(m?.name || '')
        }
      } catch (e) { console.error(e); setEmp(null) }
    })()
  }, [user?.uid])

  if (emp === undefined) return <div className="p-6 text-slate-400">Loading…</div>
  if (!emp) return (
    <div className="p-6"><div className={card + ' max-w-lg'}>
      <h2 className="text-lg font-bold text-slate-900 mb-2">🙋 My Space</h2>
      <p className="text-sm text-slate-600">Your login ({user?.email}) isn't linked to an employee record yet. Ask HR to open your record in HR → Employees and set your login / work email, then come back here.</p>
    </div></div>
  )

  return <MeLinked emp={emp} setEmp={setEmp} manager={manager} user={user} allEmp={allEmp} />
}

// own component so the consent hook only runs once we know which employee this is
function MeLinked({ emp, setEmp, manager, user, allEmp }) {
  const [tab, setTab] = useState('overview')
  const c = useConsent(emp.id)
  const reports = useMemo(() => allEmp.filter(e => e.managerUserId && e.managerUserId === user?.uid), [allEmp, user?.uid])
  if (c.accepted === undefined) return <div className="p-6 text-slate-400">Loading…</div>
  if (c.accepted === false && (emp.organisation || 'UIPL') === 'UIPL') return <ConsentGate c={c} />          // DPDP: must see the current privacy notice before using My Space
  return (
    <div className="h-full overflow-auto bg-slate-50 flex flex-col">
      <div className="flex gap-1 px-4 pt-3 bg-white border-b border-slate-200 flex-shrink-0 overflow-x-auto scrollbar-hide">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${tab === k ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}>{label}</button>
        ))}
      </div>
      <div className="app-main flex-1 overflow-auto p-4 sm:p-6 space-y-4">
        {tab === 'overview' && <Overview emp={emp} manager={manager} go={setTab} />}
        {tab === 'profile' && <ProfileTab emp={emp} user={user} />}
        {tab === 'comp' && <Compensation emp={emp} />}
        {tab === 'leave' && <LeaveTab emp={emp} user={user} />}
        {tab === 'attendance' && <AttendanceTab emp={emp} />}
        {tab === 'expenses' && <ExpensesTab emp={emp} user={user} reports={reports} />}
        {tab === 'payslips' && <Payslips emp={emp} />}
        {tab === 'performance' && <Performance emp={emp} user={user} manager={manager} />}
        {tab === 'privacy' && <MyPrivacy emp={emp} c={c} />}
      </div>
    </div>
  )
}

function Field({ k, v }) { return <div className="min-w-0"><p className="text-xs text-slate-400">{k}</p><p className="text-sm font-medium text-slate-800 break-words">{v || '—'}</p></div> }

function Overview({ emp, manager, go }) {
  const [leaves, setLeaves] = useState([]); const [att, setAtt] = useState([]); const [slips, setSlips] = useState([])
  const [myShift, setMyShift] = useState(null); const [shiftDef, setShiftDef] = useState(DEFAULT_SHIFT_DEFS)
  useEffect(() => {
    rowsFor('hr_leaves', emp.id).then(setLeaves).catch(() => {})
    rowsFor('hr_attendance', emp.id).then(setAtt).catch(() => {})
    rowsFor('hr_salary_slips', emp.id).then(setSlips).catch(() => {})
    const week = mondayOf()
    rowsFor('hr_shift_schedules', emp.id).then(rows => {
      const saved = rows.find(r => r.weekStart === week)
      if (saved) { setMyShift(saved); return }
      // No explicit schedule saved for this week yet — project it from the rotation, if one is set.
      getDoc(doc(db, 'hr_shift_rotations', emp.id)).then(d => { if (d.exists()) setMyShift({ days: daysForRotation(d.data(), week) }) }).catch(() => {})
    }).catch(() => {})
    if (emp.locationId) getDoc(doc(db, 'hr_shift_definitions', emp.locationId)).then(d => { if (d.exists() && d.data().shifts) setShiftDef({ ...DEFAULT_SHIFT_DEFS, ...d.data().shifts }) }).catch(() => {})
  }, [emp.id, emp.locationId])
  const schemes = useLeaveSchemes()
  const bal = leaveBalances(leaves, undefined, emp, schemes)
  const mk = monthKey()
  const mAtt = att.filter(a => (a.date || '').startsWith(mk))
  const present = mAtt.filter(a => a.status === 'present').length + mAtt.filter(a => a.status === 'half-day').length * 0.5
  const last = [...slips].sort((a, b) => String(b.month).localeCompare(String(a.month)))[0]
  return (<>
    <div className={card}>
      <h2 className="text-xl font-bold text-slate-900">Hi {emp.name?.split(' ')[0]} 👋</h2>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
        <Field k="Designation" v={emp.designation} /><Field k="Department" v={emp.department} />
        <Field k="Date of joining" v={emp.joinDate ? fmtDate(emp.joinDate) : ''} /><Field k="Reporting manager" v={manager} />
        <Field k="Work email" v={emp.email} /><Field k="Phone" v={emp.phone} />
      </div>
    </div>
    {myShift && (
      <div className={card}>
        <h3 className="font-bold text-slate-800 mb-2">This week's shift</h3>
        <div className="flex gap-2 flex-wrap">
          {DAY_KEYS.map(([k, l]) => {
            const c = myShift.days?.[k]
            return (
              <div key={k} className="text-center">
                <p className="text-[10px] text-slate-400">{l}</p>
                <span className={`inline-block mt-0.5 px-2 py-1 rounded-lg text-xs font-bold ${c === 'OFF' || !c ? 'bg-slate-100 text-slate-400' : 'bg-blue-100 text-blue-700'}`} title={c && c !== 'OFF' ? shiftTimeLabel(shiftDef[c]) : ''}>
                  {c || '—'}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    )}
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <button onClick={() => go('leave')} className={card + ' text-left hover:shadow-md'}>
        <p className="text-xs text-slate-400">Leave balance</p>
        <p className="text-2xl font-bold text-slate-900 mt-1">{bal['Casual Leave'].balance + bal['Sick Leave'].balance + bal['Earned Leave'].balance} <span className="text-sm font-medium text-slate-400">days</span></p>
        <p className="text-xs text-slate-500 mt-1">CL {bal['Casual Leave'].balance} · SL {bal['Sick Leave'].balance} · EL {bal['Earned Leave'].balance}</p>
      </button>
      <button onClick={() => go('attendance')} className={card + ' text-left hover:shadow-md'}>
        <p className="text-xs text-slate-400">This month's attendance</p>
        <p className="text-2xl font-bold text-slate-900 mt-1">{present} <span className="text-sm font-medium text-slate-400">days present</span></p>
        <p className="text-xs text-slate-500 mt-1">{mAtt.filter(a => a.late).length} late · {mAtt.filter(a => a.status === 'absent').length} absent</p>
      </button>
      <button onClick={() => go('payslips')} className={card + ' text-left hover:shadow-md'}>
        <p className="text-xs text-slate-400">Latest net pay {last ? `(${last.month})` : ''}</p>
        <p className="text-2xl font-bold text-slate-900 mt-1">{last ? inr(last.netSalary) : '—'}</p>
        <p className="text-xs text-slate-500 mt-1">{last ? (last.status === 'paid' ? 'Paid ' + fmtDate(last.paidOn) : 'Processing') : 'No payslip yet'}</p>
      </button>
    </div>
  </>)
}

// Mirrors the 8 sections of the HR → Employee KYC profile (EmployeeProfile.jsx). Everything here queues a
// request HR must approve — nothing writes hr_employees directly. A few facts HR itself issues (offer/
// employment/relieving letters, PF account/ESI numbers, verification ticks, job/policy settings) are shown
// read-only: the employee can see them but can't self-declare something only HR can actually verify or set.
const GENDERS = ['Male', 'Female', 'Other'], MARITAL = ['Single', 'Married', 'Divorced', 'Widowed']
const RELATIONS = ['Spouse', 'Father', 'Mother', 'Son', 'Daughter', 'Brother', 'Sister', 'Other']
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'], ACCOUNT_TYPES = ['Savings', 'Current', 'Salary']

const PROFILE_SECTIONS = [
  { id: 'personal', label: '👤 Personal', fields: [
    { k: 'phone', label: 'Phone', type: 'tel' },
    { k: 'gender', label: 'Gender', type: 'select', opts: GENDERS },
    { k: 'maritalStatus', label: 'Marital Status', type: 'select', opts: MARITAL },
    { k: 'marriageDate', label: 'Marriage Date', type: 'date' },
    { k: 'fatherName', label: "Father's Name" },
    { k: 'nationality', label: 'Nationality' },
    { k: 'personalEmail', label: 'Personal Email', type: 'email' },
    { k: 'permanentAddress', label: 'Permanent Address', type: 'textarea', wide: true },
    { k: 'permanentCity', label: 'Permanent City' }, { k: 'permanentState', label: 'Permanent State' }, { k: 'permanentPin', label: 'Permanent PIN' },
    { k: 'presentAddress', label: 'Present Address', type: 'textarea', wide: true },
    { k: 'presentCity', label: 'Present City' }, { k: 'presentState', label: 'Present State' }, { k: 'presentPin', label: 'Present PIN' },
  ] },
  { id: 'job', label: '💼 Job', fields: [
    { k: 'referredBy', label: 'Referred By' }, { k: 'previousEmployer', label: 'Previous Employer' },
    { k: 'totalExperienceYears', label: 'Total Experience (years)', type: 'number' },
    { k: 'uan', label: 'UAN (12 digits)' }, { k: 'nameAsPerPan', label: 'Name as per PAN' }, { k: 'nameAsPerAadhaar', label: 'Name as per Aadhaar' },
  ], readOnly: ['joinDate', 'confirmationDate', 'employmentType', 'organisation', 'probationMonths', 'noticePeriodDays'],
    readOnlyLabels: { joinDate: 'Date of Joining', confirmationDate: 'Confirmation Date', employmentType: 'Employment Type', organisation: 'Employed by', probationMonths: 'Probation (months)', noticePeriodDays: 'Notice Period (days)' } },
  { id: 'family', label: '👪 Family & Emergency', fields: [
    { k: 'spouseName', label: 'Spouse Name' }, { k: 'childrenNote', label: 'Children' },
    { k: 'emergencyName', label: 'Emergency Contact Name' }, { k: 'emergencyRelation', label: 'Relation', type: 'select', opts: RELATIONS }, { k: 'emergencyPhone', label: 'Emergency Phone' },
  ] },
  { id: 'identity', label: '🪪 Identity', fields: [
    { k: 'dob', label: 'Date of Birth', type: 'date' }, { k: 'bloodGroup', label: 'Blood Group', type: 'select', opts: BLOOD_GROUPS },
    { k: 'panNumber', label: 'PAN Number' }, { k: 'aadharNumber', label: 'Aadhar Number' },
  ], readOnly: ['panVerified', 'aadharVerified'], readOnlyLabels: { panVerified: 'PAN Verified', aadharVerified: 'Aadhar Verified' }, readOnlyBool: true },
  { id: 'insurance', label: '🏥 Insurance', fields: [
    { k: 'insuranceProvider', label: 'Insurance Provider' }, { k: 'insurancePolicyNo', label: 'Policy Number' },
    { k: 'insuranceSumInsured', label: 'Sum Insured (₹)', type: 'number' }, { k: 'insuranceExpiry', label: 'Policy Expiry', type: 'date' }, { k: 'insuranceNominee', label: 'Nominee Name' },
  ] },
  { id: 'education', label: '🎓 Education', fields: [
    { k: 'highestQualification', label: 'Highest Qualification' }, { k: 'institution', label: 'Institution / University' }, { k: 'passingYear', label: 'Passing Year' },
    { k: 'educationDocNote', label: 'Document Status / Notes', type: 'textarea', wide: true },
  ] },
  { id: 'employment', label: '📄 Employment Docs', fields: [],
    readOnly: ['offerLetterDate', 'employmentLetterDate', 'employmentLetterIssuedBy', 'relievingLetterDate', 'pfAccountNo', 'esiNo'],
    readOnlyLabels: { offerLetterDate: 'Offer Letter Date', employmentLetterDate: 'Employment Letter Date', employmentLetterIssuedBy: 'Employment Letter Issued By', relievingLetterDate: 'Relieving Letter Date', pfAccountNo: 'PF Account No.', esiNo: 'ESI No.' } },
  { id: 'bank', label: '🏦 Bank Details', fields: [
    { k: 'bankAccountType', label: 'Account Type', type: 'select', opts: ACCOUNT_TYPES }, { k: 'bankName', label: 'Bank Name' },
    { k: 'bankAccountNo', label: 'Account Number' }, { k: 'bankIfsc', label: 'IFSC Code' }, { k: 'bankBranch', label: 'Branch' }, { k: 'upiId', label: 'UPI ID' },
  ] },
  { id: 'tax', label: '🧾 PF / Tax Declaration', fields: [
    { k: 'pfMemberId', label: 'PF Member ID' },
    { k: 'taxRegime', label: 'Tax Regime', type: 'select', opts: [['new', 'New regime (default)'], ['old', 'Old regime']] },
    { k: 'taxDeductionsOld', label: 'Declared deductions (₹/yr, old regime)', type: 'number', showIf: (f) => f.taxRegime === 'old' },
    { k: 'prevEmployerIncome', label: 'Earlier employer this FY — income (₹)', type: 'number' }, { k: 'prevEmployerTds', label: 'Earlier employer this FY — TDS (₹)', type: 'number' },
  ] },
]
const ALL_FIELDS = PROFILE_SECTIONS.flatMap(s => s.fields)

function ProfileTab({ emp, user }) {
  const [section, setSection] = useState('personal')
  const [form, setForm] = useState(() => Object.fromEntries(ALL_FIELDS.map(f => [f.k, emp[f.k] ?? ''])))
  const [pending, setPending] = useState(undefined)   // undefined = loading, null = none, else the request doc
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const load = useCallback(() => { getPendingRequest(emp.id).then(setPending).catch(() => setPending(null)) }, [emp.id])
  useEffect(() => { load() }, [load])

  const isPending = (k) => pending && pending.fields && Object.prototype.hasOwnProperty.call(pending.fields, k)
  const changed = ALL_FIELDS.filter(f => !isPending(f.k) && (!f.showIf || f.showIf(form)) && String(form[f.k] ?? '') !== String(emp[f.k] ?? ''))

  const submit = async (e) => {
    e.preventDefault(); setSaving(true); setMsg(null)
    try {
      if (changed.length === 0) { setMsg({ ok: false, text: 'Nothing to submit.' }); return }
      const vals = { ...form, panNumber: String(form.panNumber || '').trim().toUpperCase(), aadharNumber: String(form.aadharNumber || '').trim(), bankIfsc: String(form.bankIfsc || '').trim().toUpperCase(), uan: String(form.uan || '').trim() }
      const bad = validateProfile(vals)
      if (bad) throw new Error(bad)
      const fields = Object.fromEntries(changed.map(f => [f.k, { label: f.label, old: emp[f.k] ?? '', new: vals[f.k] }]))
      await submitChangeRequest({ employeeId: emp.id, employeeName: emp.name || '', fields, user })
      setMsg({ ok: true, text: 'Submitted — waiting for HR to approve.' })
      await load()
    } catch (err) { setMsg({ ok: false, text: err.message }) }
    finally { setSaving(false) }
  }

  const sec = PROFILE_SECTIONS.find(s => s.id === section)
  return (<>
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-1">My profile</h3>
      <p className="text-xs text-slate-500 mb-4">Submit updates across any section below — HR reviews every change before it takes effect. Name, designation, salary, PF/ESIC applicability and documents HR itself issues stay HR-only.</p>
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto mb-4">
        {PROFILE_SECTIONS.map(s => (
          <button key={s.id} type="button" onClick={() => setSection(s.id)}
            className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${section === s.id ? 'bg-white text-blue-700 shadow' : 'text-slate-500 hover:text-slate-700'}`}>
            {s.label}
          </button>
        ))}
      </div>
      {pending === undefined ? <p className="text-sm text-slate-400">Loading…</p> : (
        <form onSubmit={submit} className="space-y-5">
          {sec.readOnly?.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-4 border-b border-slate-100">
              {sec.readOnly.map(k => (
                <div key={k}>
                  <label className="block text-xs text-slate-400 mb-1">{sec.readOnlyLabels[k]} <span className="italic">(set by HR)</span></label>
                  <p className="text-sm text-slate-700">{sec.readOnlyBool ? (emp[k] ? '✓ Yes' : 'No') : (emp[k] || '—')}</p>
                </div>
              ))}
            </div>
          )}
          {sec.fields.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {sec.fields.filter(f => !f.showIf || f.showIf(form)).map(f => (
                <div key={f.k} className={f.wide ? 'sm:col-span-2' : ''}>
                  <label className="block text-xs text-slate-500 mb-1">{f.label}</label>
                  {isPending(f.k) ? (
                    <div className="px-3 py-2 border border-amber-200 bg-amber-50 rounded-lg text-sm">
                      <p className="text-slate-500">{pending.fields[f.k].old || '—'}</p>
                      <p className="text-amber-700 font-medium">⏳ Processing: {pending.fields[f.k].new || '—'}</p>
                    </div>
                  ) : f.type === 'select' ? (
                    <select value={form[f.k]} onChange={e => set(f.k, e.target.value)} className={inp}>
                      <option value="">— select —</option>
                      {f.opts.map(o => Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : f.type === 'textarea' ? (
                    <textarea rows={2} value={form[f.k]} onChange={e => set(f.k, e.target.value)} className={inp + ' resize-none'} />
                  ) : (
                    <input type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : 'text'} value={form[f.k]} onChange={e => set(f.k, e.target.value)} className={inp} />
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="flex items-center gap-3 pt-2">
            <button type="submit" disabled={changed.length === 0 || saving} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">{saving ? 'Submitting…' : `Submit for approval${changed.length ? ` (${changed.length} change${changed.length > 1 ? 's' : ''} across all sections)` : ''}`}</button>
            {msg && <span className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600 font-medium'}`}>{msg.text}</span>}
          </div>
        </form>
      )}
    </div>
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-1">My documents</h3>
      <p className="text-xs text-slate-500 mb-3">ID proof, address proof, certificates — pictures and PDFs are compressed automatically to keep them small.</p>
      <AttachmentPanel entityType="employee_document" entityId={emp.id} company={emp.servesCompany || 'UIPL'}
        label="Proof documents" hint="Aadhaar, PAN card, address proof, certificates, etc." editable />
    </div>
  </>)
}

function Compensation({ emp }) {
  const [revs, setRevs] = useState([]); const [s, setS] = useState(mergeStatutory())
  useEffect(() => {
    rowsFor('hr_salary_revisions', emp.id).then(r => setRevs(r.sort((a, b) => String(b.effectiveDate).localeCompare(String(a.effectiveDate))))).catch(() => {})
    getDoc(doc(db, 'company_settings', 'UIPL')).then(d => setS(mergeStatutory(d.exists() ? d.data().statutory : null))).catch(() => {})
  }, [emp.id])
  const gross = Number(emp.salary) || 0
  const st = computeStatutory({ emp, gross, s })
  const basic = Number(emp.basicSalary) || 0
  const take = gross - st.pfEmployee - st.esicEmployee
  return (<>
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-3">Salary structure</h3>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Field k="Monthly gross" v={inr(gross)} /><Field k="Annual CTC (gross × 12)" v={inr(gross * 12)} />
        <Field k="Basic" v={basic ? inr(basic) : ''} /><Field k="Other allowances" v={basic ? inr(gross - basic) : ''} />
      </div>
    </div>
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-3">Statutory (monthly)</h3>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Field k="PF" v={st.pfApplicable ? 'Covered' : 'Not covered'} /><Field k="UAN" v={emp.uan} />
        <Field k="PF — you pay" v={st.pfApplicable ? inr(st.pfEmployee) : ''} /><Field k="PF — employer pays" v={st.pfApplicable ? inr(st.pfEmployerEps + st.pfEmployerEpf) : ''} />
        <Field k="ESI" v={st.esicApplicable ? 'Covered' : 'Not covered'} /><Field k="ESI number" v={emp.esicIpNumber} />
        <Field k="ESI — you pay" v={st.esicApplicable ? inr(st.esicEmployee) : ''} /><Field k="ESI — employer pays" v={st.esicApplicable ? inr(st.esicEmployer) : ''} />
      </div>
      <p className="text-sm text-slate-600 mt-4">Estimated take-home before other deductions (professional tax, TDS, advances): <b>{inr(take)}</b></p>
    </div>
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-3">Salary revision history</h3>
      {revs.length === 0 ? <p className="text-sm text-slate-400">No revisions recorded.</p> : (
        <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-400"><th className="py-1">Effective</th><th>Previous</th><th>New</th><th>Change</th><th>Reason</th></tr></thead>
          <tbody>{revs.map(r => <tr key={r.id} className="border-t border-slate-100"><td className="py-2">{fmtDate(r.effectiveDate)}</td><td>{inr(r.previousSalary)}</td><td className="font-medium">{inr(r.newSalary)}</td>
            <td className="text-green-700">{r.increment ? '+' + inr(r.increment) : ''}</td><td className="text-slate-500">{r.reason || ''}</td></tr>)}</tbody></table>)}
    </div>
  </>)
}

function LeaveTab({ emp, user }) {
  const [leaves, setLeaves] = useState([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const today = new Date().toISOString().slice(0, 10)
  const [f, setF] = useState({ type: LEAVE_TYPES[0], fromDate: today, toDate: today, reason: '' })
  const load = useCallback(() => rowsFor('hr_leaves', emp.id).then(r => setLeaves(r.sort((a, b) => String(b.fromDate).localeCompare(String(a.fromDate))))).catch(e => setErr(e.message)), [emp.id])
  useEffect(() => { load() }, [load])
  const schemes = useLeaveSchemes()
  const bal = leaveBalances(leaves, undefined, emp, schemes)
  const days = daysBetween(f.fromDate, f.toDate)
  const apply = async e => {
    e.preventDefault(); setErr('')
    if (f.toDate < f.fromDate) { setErr('To date is before From date.'); return }
    if (f.type !== 'Unpaid Leave' && days > bal[f.type].balance - bal[f.type].pending) { setErr(`Only ${bal[f.type].balance - bal[f.type].pending} day(s) of ${f.type} available (including pending requests). Choose Unpaid Leave for the rest.`); return }
    setBusy(true)
    try {
      await addDoc(collection(db, 'hr_leaves'), { employeeId: emp.id, employeeName: emp.name, ...f, days, status: 'pending', appliedBy: user.uid, appliedAt: new Date().toISOString(), managerUserId: emp.managerUserId || null })
      setF(p => ({ ...p, reason: '' })); await load()
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const cancel = async l => {
    if (!window.confirm('Cancel this leave request?')) return
    try { await updateDoc(doc(db, 'hr_leaves', l.id), { status: 'cancelled', actionAt: new Date().toISOString(), actionBy: user.uid }); await load() } catch (x) { setErr(x.message) }
  }
  return (<>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {LEAVE_TYPES.map(t => (
        <div key={t} className={card}>
          <p className="text-xs text-slate-400">{t}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{t === 'Unpaid Leave' ? bal[t].used : bal[t].balance}<span className="text-sm font-medium text-slate-400"> {t === 'Unpaid Leave' ? 'taken' : 'left'}</span></p>
          {t !== 'Unpaid Leave' && <p className="text-xs text-slate-500 mt-1">of {bal[t].alloc} · used {bal[t].used}{bal[t].pending ? ` · ${bal[t].pending} pending` : ''}</p>}
        </div>))}
    </div>
    <form onSubmit={apply} className={card + ' space-y-3'}>
      <h3 className="font-bold text-slate-800">Apply for leave</h3>
      {err && <div className="p-2 bg-red-50 border border-red-200 rounded text-red-600 text-sm">{err}</div>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div><label className="text-xs text-slate-500">Type</label><select className={inp} value={f.type} onChange={e => setF(p => ({ ...p, type: e.target.value }))}>{LEAVE_TYPES.map(t => <option key={t}>{t}</option>)}</select></div>
        <div><label className="text-xs text-slate-500">From</label><input type="date" className={inp} value={f.fromDate} onChange={e => setF(p => ({ ...p, fromDate: e.target.value, toDate: p.toDate < e.target.value ? e.target.value : p.toDate }))} required /></div>
        <div><label className="text-xs text-slate-500">To</label><input type="date" className={inp} value={f.toDate} min={f.fromDate} onChange={e => setF(p => ({ ...p, toDate: e.target.value }))} required /></div>
      </div>
      <div><label className="text-xs text-slate-500">Reason</label><textarea rows={2} className={inp + ' resize-none'} value={f.reason} onChange={e => setF(p => ({ ...p, reason: e.target.value }))} required /></div>
      <div className="flex items-center gap-3"><button disabled={busy} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">{busy ? 'Submitting…' : 'Submit request'}</button><span className="text-sm text-slate-500">{days} day(s)</span></div>
    </form>
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-3">My requests</h3>
      {leaves.length === 0 ? <p className="text-sm text-slate-400">No leave requests yet.</p> : (
        <div className="space-y-2">{leaves.map(l => (
          <div key={l.id} className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200 text-sm">
            <div><p className="font-medium text-slate-800">{l.type} · {l.days} day(s)</p><p className="text-xs text-slate-500">{fmtDate(l.fromDate)} → {fmtDate(l.toDate)}{l.reason ? ' · ' + l.reason : ''}</p></div>
            <div className="flex items-center gap-2 flex-shrink-0"><span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS[l.status] || ''}`}>{l.status}</span>
              {l.status === 'pending' && <button onClick={() => cancel(l)} className="text-xs text-red-600 hover:underline">Cancel</button>}</div>
          </div>))}</div>)}
    </div>
  </>)
}

function AttendanceTab({ emp }) {
  const [month, setMonth] = useState(monthKey()); const [rows, setRows] = useState([])
  useEffect(() => { rowsFor('hr_attendance', emp.id).then(setRows).catch(() => {}) }, [emp.id])
  const byDate = useMemo(() => Object.fromEntries(rows.filter(r => (r.date || '').startsWith(month)).map(r => [r.date, r])), [rows, month])
  const [y, m] = month.split('-').map(Number)
  const dim = new Date(y, m, 0).getDate(); const lead = new Date(y, m - 1, 1).getDay()
  const cnt = s => Object.values(byDate).filter(r => r.status === s).length
  const colors = { present: 'bg-green-100 text-green-800', absent: 'bg-red-100 text-red-700', 'half-day': 'bg-amber-100 text-amber-800', 'paid-leave': 'bg-blue-100 text-blue-800' }
  const t = v => v ? new Date(v).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ''
  return (
    <div className={card}>
      <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
        <h3 className="font-bold text-slate-800">Attendance</h3>
        <input type="month" value={month} onChange={e => setMonth(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg text-sm" />
      </div>
      <div className="flex gap-3 flex-wrap text-xs mb-3">
        <span className="px-2 py-1 rounded bg-green-100 text-green-800">Present {cnt('present')}</span><span className="px-2 py-1 rounded bg-amber-100 text-amber-800">Half-day {cnt('half-day')}</span>
        <span className="px-2 py-1 rounded bg-blue-100 text-blue-800">Paid leave {cnt('paid-leave')}</span><span className="px-2 py-1 rounded bg-red-100 text-red-700">Absent {cnt('absent')}</span>
        <span className="px-2 py-1 rounded bg-slate-100 text-slate-600">Late {Object.values(byDate).filter(r => r.late).length}</span>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <div key={i} className="text-slate-400 py-1">{d}</div>)}
        {Array.from({ length: lead }).map((_, i) => <div key={'e' + i} />)}
        {Array.from({ length: dim }).map((_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, '0')}`; const r = byDate[d]
          return (<div key={d} className={`rounded-lg p-1 min-h-[3.2rem] ${r ? colors[r.status] || 'bg-slate-100' : 'bg-slate-50 text-slate-400'}`}>
            <div className="font-semibold">{i + 1}</div>
            {r && <div className="text-[10px] leading-tight">{t(r.punchIn)}{r.punchOut ? '–' + t(r.punchOut) : ''}</div>}
          </div>)
        })}
      </div>
    </div>
  )
}

function ExpensesTab({ emp, user, reports }) {
  const [claims, setClaims] = useState([]); const [busy, setBusy] = useState(false); const [err, setErr] = useState('')
  const [centres, setCentres] = useState([])
  const today = new Date().toISOString().slice(0, 10)
  const [f, setF] = useState({ date: today, category: EXPENSE_CATEGORIES[0], amount: '', description: '', billRef: '', costCentreId: '' })
  const draft = useAttachmentDraft()
  const [openId, setOpenId] = useState('')
  const [reportClaims, setReportClaims] = useState([])
  const [decision, setDecision] = useState({})   // claimId -> comment being typed

  const load = useCallback(() => rowsFor('hr_expenses', emp.id).then(r => setClaims(r.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))))).catch(e => setErr(e.message)), [emp.id])
  useEffect(() => { load() }, [load])
  // Expense claims are a UIPL-cost thing — the Wayzim EOR pass-through centre is never offered here, even for
  // an employee whose own project is that centre (their salary rides there, but a bill they claim here doesn't).
  useEffect(() => {
    getDocs(collection(db, 'finance_cost_centres')).then(snap => {
      const list = []; snap.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.active !== false && !x.eor) list.push(x) })
      list.sort((a, b) => (a.code || '').localeCompare(b.code || ''))
      setCentres(list)
      const own = list.find(c => c.id === emp.projectCostCentreId)
      setF(p => ({ ...p, costCentreId: p.costCentreId || own?.id || 'acc_general-admin' }))
    }).catch(() => {})
  }, [emp.projectCostCentreId])
  const loadReportClaims = useCallback(async () => {
    if (!reports.length) { setReportClaims([]); return }
    const all = []
    for (const r of reports) all.push(...await rowsFor('hr_expenses', r.id))
    setReportClaims(all.filter(c => c.status === 'pending_manager').sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))))
  }, [reports])
  useEffect(() => { loadReportClaims() }, [loadReportClaims])

  const pm = payrollMonthFor(f.date)

  const submit = async e => {
    e.preventDefault(); setErr('')
    if (!f.description.trim()) { setErr('Description is required.'); return }
    if (!f.amount || Number(f.amount) <= 0) { setErr('Enter a valid amount.'); return }
    setBusy(true)
    try {
      const costCentreId = f.costCentreId || 'acc_general-admin'
      const status = emp.managerUserId ? 'pending_manager' : 'pending_hr'
      const payload = {
        employeeId: emp.id, employeeName: emp.name, managerUserId: emp.managerUserId || '', costCentreId,
        date: f.date, category: f.category, amount: Number(f.amount), description: f.description.trim(), billRef: f.billRef,
        payrollMonth: pm.month, status,
        submittedBy: user.uid, submittedByName: emp.name, createdAt: new Date().toISOString(),
      }
      const ref = await addDoc(collection(db, 'hr_expenses'), payload)
      if (draft.pending.length) await uploadAttachments(draft.pending, { entityType: 'hr_expense', entityId: ref.id, company: emp.organisation || 'UIPL', user, profile: { name: emp.name } })
      setF(p => ({ ...p, amount: '', description: '', billRef: '' })); draft.reset(); await load()
    } catch (x) { setErr(x.message) } finally { setBusy(false) }
  }
  const cancel = async c => {
    if (!window.confirm('Cancel this expense claim?')) return
    try { await updateDoc(doc(db, 'hr_expenses', c.id), { status: 'rejected', managerDecision: 'cancelled by employee', managerActionAt: new Date().toISOString() }); await load() } catch (x) { setErr(x.message) }
  }
  const decide = async (c, approve) => {
    const comment = decision[c.id] || ''
    try {
      await updateDoc(doc(db, 'hr_expenses', c.id), {
        status: approve ? 'pending_hr' : 'rejected', managerDecision: approve ? 'approved' : 'rejected',
        managerActionAt: new Date().toISOString(), managerActionBy: user.uid, managerActionByName: emp.name, managerComment: comment,
      })
      await loadReportClaims()
    } catch (x) { setErr(x.message) }
  }

  return (<>
    {reports.length > 0 && reportClaims.length > 0 && (
      <div className={card}>
        <h3 className="font-bold text-slate-800 mb-1">Expense claims awaiting your approval</h3>
        <p className="text-xs text-slate-400 mb-3">From your direct reports · HR gives final approval before payroll is finalised.</p>
        <div className="space-y-2">
          {reportClaims.map(c => (
            <div key={c.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-sm space-y-2">
              <div className="flex justify-between gap-3">
                <div><p className="font-medium text-slate-800">{c.employeeName} · {c.category} · {inr(c.amount)}</p>
                  <p className="text-xs text-slate-500">{fmtDate(c.date)} · {c.description}{c.billRef ? ` · Ref ${c.billRef}` : ''} · pay in {monthLabel(c.payrollMonth)}</p></div>
              </div>
              <AttachmentPanel entityType="hr_expense" entityId={c.id} editable={false} label="" hint="No attachment." />
              <div className="flex items-center gap-2">
                <input className={inp + ' flex-1'} placeholder="Comment (optional)" value={decision[c.id] || ''} onChange={e => setDecision(p => ({ ...p, [c.id]: e.target.value }))} />
                <button onClick={() => decide(c, true)} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white text-xs font-medium rounded-lg">Approve</button>
                <button onClick={() => decide(c, false)} className="px-3 py-1.5 bg-red-100 hover:bg-red-200 text-red-700 text-xs font-medium rounded-lg">Reject</button>
              </div>
            </div>))}
        </div>
      </div>
    )}
    <div className={card}>
      <h3 className="font-bold text-slate-800">Submit an expense</h3>
      {emp.servesCompany && emp.servesCompany !== 'UIPL' && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-3">
          Only claim here if UIPL itself is bearing the cost. If this was already invoiced to, or paid directly by, Wayzim as part of the EOR service, don't claim it again here.
        </p>
      )}
      {err && <div className="p-2 bg-red-50 border border-red-200 rounded text-red-600 text-sm mb-3">{err}</div>}
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label className="text-xs text-slate-500">Project</label>
          <ProjectPicker className={inp}
            projects={centres.map(c => ({ id: c.id, projectNumber: c.code, dealTitle: c.name }))}
            value={f.costCentreId} onChange={v => setF(p => ({ ...p, costCentreId: v }))} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div><label className="text-xs text-slate-500">Date</label><input type="date" className={inp} max={today} value={f.date} onChange={e => setF(p => ({ ...p, date: e.target.value }))} required /></div>
          <div><label className="text-xs text-slate-500">Category</label><select className={inp} value={f.category} onChange={e => setF(p => ({ ...p, category: e.target.value }))}>{EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div>
          <div><label className="text-xs text-slate-500">Amount (₹)</label><input type="number" min="0" className={inp} value={f.amount} onChange={e => setF(p => ({ ...p, amount: e.target.value }))} required /></div>
        </div>
        <div><label className="text-xs text-slate-500">Description</label><input className={inp} placeholder="e.g. Cab to client site" value={f.description} onChange={e => setF(p => ({ ...p, description: e.target.value }))} required /></div>
        <div><label className="text-xs text-slate-500">Bill / receipt ref (optional)</label><input className={inp} value={f.billRef} onChange={e => setF(p => ({ ...p, billRef: e.target.value }))} /></div>
        <AttachmentPanel entityType="hr_expense" entityId="" editable draft={draft} label="Receipt" hint="Attach a photo or PDF of the bill — it's shrunk automatically to keep it small." />
        <div className={`text-xs rounded-lg px-3 py-2 ${pm.afterCutoff ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-blue-50 text-blue-700 border border-blue-200'}`}>
          {pm.afterCutoff
            ? `This is past the ${pm.cutoff} cutoff, so it will be paid in the ${monthLabel(pm.month)} salary (not the current month).`
            : `Within cutoff (${pm.cutoff}) — if approved in time, this will be paid in the ${monthLabel(pm.month)} salary.`}
        </div>
        <button disabled={busy} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg disabled:opacity-50">{busy ? 'Submitting…' : 'Submit claim'}</button>
      </form>
    </div>
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-3">My expense claims</h3>
      {claims.length === 0 ? <p className="text-sm text-slate-400">No expense claims yet.</p> : (
        <div className="space-y-2">{claims.map(c => (
          <div key={c.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-sm">
            <div className="flex items-center justify-between gap-3">
              <button type="button" onClick={() => setOpenId(p => p === c.id ? '' : c.id)} className="text-left flex-1">
                <p className="font-medium text-slate-800">{c.category} · {inr(c.amount)}</p>
                <p className="text-xs text-slate-500">{fmtDate(c.date)} · {c.description} · pay in {monthLabel(c.payrollMonth)}</p>
              </button>
              <div className="flex items-center gap-2 flex-shrink-0">
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS[c.status] || 'bg-slate-100 text-slate-500'}`}>{{ pending_manager: 'awaiting manager', pending_hr: 'awaiting HR', approved: 'approved', rejected: 'rejected', reimbursed: 'reimbursed' }[c.status] || c.status}</span>
                {c.status === 'pending_manager' && <button onClick={() => cancel(c)} className="text-xs text-red-600 hover:underline">Cancel</button>}
              </div>
            </div>
            {openId === c.id && (
              <div className="mt-2">
                {c.managerActionAt && <p className="text-xs text-slate-500 mb-1">Manager: {c.managerDecision}{c.managerComment ? ` — "${c.managerComment}"` : ''}</p>}
                <AttachmentPanel entityType="hr_expense" entityId={c.id} editable={false} label="" hint="No attachment." />
              </div>
            )}
          </div>))}</div>)}
    </div>
  </>)
}

function Payslips({ emp }) {
  const [slips, setSlips] = useState([]); const [open, setOpen] = useState('')
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('')
  // Only finalised (paid) payslips — a month still processing (not yet marked paid in HR > Salary) isn't shown here until it is.
  useEffect(() => { rowsFor('hr_salary_slips', emp.id).then(r => setSlips(r.filter(s => s.status === 'paid').sort((a, b) => String(b.month).localeCompare(String(a.month))))).catch(() => {}) }, [emp.id])
  const lines = s => [['Gross salary', s.baseSalary], ['PF (employee)', -s.pfEmployee], ['ESI (employee)', -s.esicEmployee], ['Professional tax', -(Number(s.ptEmployee) || 0)], ['Income tax (TDS)', -(Number(s.tdsEmployee) || 0)], ['Advances recovered', -s.advancesDeducted], ['Other deductions', -(Number(s.deductions) || 0)]].filter(([, v]) => v)
  const run = async (key, fn) => { setErr(''); setBusy(key); try { await fn() } catch (e) { setErr(e.message || 'Something went wrong — please try again.') } finally { setBusy('') } }
  return (
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-3">Payslips</h3>
      {err && <div className="p-2 bg-red-50 border border-red-200 rounded text-red-600 text-sm mb-3">{err}</div>}
      {slips.length === 0 ? <p className="text-sm text-slate-400">No payslips yet.</p> : slips.map(s => (
        <div key={s.id} className="border border-slate-200 rounded-lg mb-2">
          <button onClick={() => setOpen(open === s.id ? '' : s.id)} className="w-full flex items-center justify-between p-3 text-sm">
            <span className="font-medium text-slate-800">{s.month}</span>
            <span className="flex items-center gap-3"><b>{inr(s.netSalary)}</b><span className={`px-2 py-0.5 rounded-full text-xs ${s.status === 'paid' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{s.status === 'paid' ? 'Paid' : 'Processing'}</span></span>
          </button>
          {open === s.id && (
            <div className="px-3 pb-3 text-sm">
              {lines(s).map(([k, v]) => <div key={k} className="flex justify-between py-1 border-t border-slate-100"><span className="text-slate-600">{k}</span><span className={v < 0 ? 'text-red-600' : ''}>{inr(v)}</span></div>)}
              <div className="flex justify-between py-1 border-t border-slate-300 font-bold"><span>Net pay</span><span>{inr(s.netSalary)}</span></div>
              {s.paidOn && <p className="text-xs text-slate-400 mt-1">Paid on {fmtDate(s.paidOn)}</p>}
              <button disabled={busy === 'print' + s.id} onClick={() => run('print' + s.id, async () => { const { openPayslipPdf } = await import('../hr/utils/payslipPdf.js'); await openPayslipPdf(s, emp) })} className="mt-2 text-xs text-blue-600 hover:underline disabled:opacity-50">{busy === 'print' + s.id ? 'Opening…' : '🖨 Print'}</button>
              <button disabled={busy === 'dl' + s.id} onClick={() => run('dl' + s.id, async () => { const { downloadPayslip } = await import('../hr/utils/payslipPdf.js'); await downloadPayslip(s, emp) })} className="mt-2 ml-3 text-xs text-blue-600 hover:underline disabled:opacity-50">{busy === 'dl' + s.id ? 'Preparing…' : '⬇ Download PDF'}</button>
              <button disabled={busy === 'tax' + s.id} onClick={() => run('tax' + s.id, async () => { const { downloadTaxStatement } = await import('../hr/utils/taxStatementPdf.js'); await downloadTaxStatement(s, emp) })} className="mt-2 ml-3 text-xs text-blue-600 hover:underline disabled:opacity-50">{busy === 'tax' + s.id ? 'Preparing…' : '⬇ Tax statement (FY)'}</button>
            </div>)}
        </div>))}
    </div>
  )
}

function Performance({ emp, user, manager }) {
  const [goals, setGoals] = useState([]); const [reviews, setReviews] = useState([]); const [err, setErr] = useState('')
  const [title, setTitle] = useState(''); const [due, setDue] = useState('')
  const load = useCallback(async () => {
    try { setGoals((await rowsFor('hr_goals', emp.id)).sort((a, b) => String(a.due || '').localeCompare(String(b.due || '')))); setReviews((await rowsFor('hr_reviews', emp.id)).sort((a, b) => String(b.period).localeCompare(String(a.period)))); setErr('') }
    catch (e) { setErr('Performance data is not available yet (the server update for goals and reviews is pending).') }
  }, [emp.id])
  useEffect(() => { load() }, [load])
  const add = async e => {
    e.preventDefault(); if (!title.trim()) return
    try { await addDoc(collection(db, 'hr_goals'), { employeeId: emp.id, employeeName: emp.name, title: title.trim(), due, progress: 0, status: 'open', createdBy: user.uid, createdAt: new Date().toISOString() }); setTitle(''); setDue(''); load() } catch (x) { setErr(x.message) }
  }
  const setProgress = async (g, progress) => {
    try { await updateDoc(doc(db, 'hr_goals', g.id), { progress, status: progress >= 100 ? 'done' : 'open' }); load() } catch (x) { setErr(x.message) }
  }
  return (<>
    {err && <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-sm">{err}</div>}
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-3">My goals</h3>
      <form onSubmit={add} className="flex gap-2 flex-wrap mb-3">
        <input className={inp + ' flex-1 min-w-[10rem]'} placeholder="Add a goal…" value={title} onChange={e => setTitle(e.target.value)} />
        <input type="date" className={inp + ' w-auto'} value={due} onChange={e => setDue(e.target.value)} />
        <button className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg">Add</button>
      </form>
      {goals.length === 0 ? <p className="text-sm text-slate-400">No goals yet.</p> : goals.map(g => (
        <div key={g.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200 mb-2 text-sm">
          <div className="flex justify-between gap-2"><span className="font-medium text-slate-800">{g.title}</span><span className="text-xs text-slate-400">{g.due ? 'Due ' + fmtDate(g.due) : ''}</span></div>
          <div className="flex items-center gap-3 mt-2"><input type="range" min="0" max="100" step="10" value={g.progress || 0} onChange={e => setProgress(g, Number(e.target.value))} className="flex-1" /><span className="text-xs w-10 text-right">{g.progress || 0}%</span></div>
        </div>))}
    </div>
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-1">Reviews</h3>
      <p className="text-xs text-slate-400 mb-3">{manager ? `Reviewed by ${manager}` : 'Reviews are added by your manager / HR.'}</p>
      {reviews.length === 0 ? <p className="text-sm text-slate-400">No reviews yet.</p> : reviews.map(r => (
        <div key={r.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200 mb-2 text-sm">
          <div className="flex justify-between"><span className="font-medium">{r.period}</span><span>{'★'.repeat(Number(r.rating) || 0)}{'☆'.repeat(5 - (Number(r.rating) || 0))}</span></div>
          {r.comments && <p className="text-slate-600 mt-1">{r.comments}</p>}
        </div>))}
    </div>
  </>)
}
