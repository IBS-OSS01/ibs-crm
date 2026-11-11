/**
 * EmployeeProfile — full KYC & document record for one employee.
 * Route: /hr/employee/:id
 * Saves KYC fields directly onto the hr_employees document.
 */
import React, { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { doc, getDoc, getDocs, collection, updateDoc, callWorker } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

const SECTIONS = [
  { id: 'personal',   label: '👤 Personal',        icon: '👤' },
  { id: 'job',        label: '💼 Job',             icon: '💼' },
  { id: 'family',     label: '👪 Family & Emergency', icon: '👪' },
  { id: 'identity',   label: '🪪 Identity',       icon: '🪪' },
  { id: 'insurance',  label: '🏥 Insurance',       icon: '🏥' },
  { id: 'education',  label: '🎓 Education',       icon: '🎓' },
  { id: 'employment', label: '📄 Employment Docs', icon: '📄' },
  { id: 'bank',       label: '🏦 Bank Details',    icon: '🏦' },
]

// ID and bank numbers are shown masked (last 4 only); "Show" reveals for 30 s and records the click in the HR audit log (DPDP / IT Act s.43A)
const MASKED = new Set(['panNumber', 'aadharNumber', 'bankAccountNo', 'uan'])
const maskText = (v) => { const s = String(v); return s.length <= 4 ? '••••' : '•'.repeat(s.length - 4) + s.slice(-4) }
function MaskedValue({ value, field, empId }) {
  const [shown, setShown] = useState(false)
  useEffect(() => { if (!shown) return; const t = setTimeout(() => setShown(false), 30000); return () => clearTimeout(t) }, [shown])
  const reveal = () => {
    setShown(true)
    callWorker('/v1/audit-reveal', { emp: empId, field }).catch(() => {})
  }
  return (
    <p className="text-sm text-slate-800 py-1 flex items-center gap-2">
      <span className="font-mono">{shown ? value : maskText(value)}</span>
      <button type="button" onClick={shown ? () => setShown(false) : reveal} className="text-xs text-blue-600 hover:underline">{shown ? 'Hide' : 'Show'}</button>
    </p>
  )
}

// Defined at module level so inputs keep focus while typing (a component defined inside another re-mounts on every keystroke)
function Field({ c, label, value, editKey, type = 'text', options }) {
  const { editing, form, set } = c
  const cls = 'w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'
  const isV = label.includes('Verified')
  return (
    <div>
      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">{label}</label>
      {editing ? (
        options ? (
          <select value={form[editKey] || ''} onChange={e => set(editKey, e.target.value)} className={cls}>
            <option value="">— Select —</option>
            {options.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        ) : type === 'checkbox' ? (
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={!!form[editKey]} onChange={e => set(editKey, e.target.checked)} className="w-4 h-4 rounded-lg border-slate-300 text-blue-600" />
            <span className="text-sm text-slate-700">{isV ? 'Verified' : 'Yes'}</span>
          </label>
        ) : type === 'textarea' ? (
          <textarea rows={2} value={form[editKey] || ''} onChange={e => set(editKey, e.target.value)} className={cls + ' resize-none'} />
        ) : (
          <input type={type} value={form[editKey] || ''} onChange={e => set(editKey, e.target.value)} className={cls} />
        )
      ) : (
        MASKED.has(editKey) && value ? <MaskedValue value={value} field={editKey} empId={c.empId} /> :
        <p className="text-sm text-slate-800 py-1 whitespace-pre-line">
          {type === 'checkbox'
            ? (value ? <span className="text-green-600 font-semibold">{isV ? '✓ Verified' : 'Yes'}</span> : <span className="text-slate-400">{isV ? 'Not verified' : 'No'}</span>)
            : value || <span className="text-slate-400">—</span>}
        </p>
      )}
    </div>
  )
}

// greytHR-style field checks. Returns an error message or ''.
const RX = { pan: /^[A-Z]{5}[0-9]{4}[A-Z]$/, aadhaar: /^\d{12}$/, ifsc: /^[A-Z]{4}0[A-Z0-9]{6}$/, uan: /^\d{12}$/, phone: /^[6-9]\d{9}$/, pin: /^\d{6}$/, email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/ }
export function validateProfile(f) {
  const bad = (v, rx) => v && !rx.test(String(v).replace(/\s/g, ''))
  if (bad((f.panNumber || '').toUpperCase(), RX.pan)) return 'PAN must look like ABCDE1234F.'
  if (bad(f.aadharNumber, RX.aadhaar)) return 'Aadhaar must be 12 digits.'
  if (bad((f.bankIfsc || '').toUpperCase(), RX.ifsc)) return 'IFSC must look like HDFC0001234.'
  if (f.bankAccountNo && !/^\d{6,18}$/.test(String(f.bankAccountNo).replace(/\s/g, ''))) return 'Bank account number must be 6-18 digits.'
  if (bad(f.uan, RX.uan)) return 'UAN must be 12 digits.'
  if (bad(f.emergencyPhone, RX.phone)) return 'Emergency contact number must be a 10-digit mobile number.'
  if (bad(f.permanentPin, RX.pin) || bad(f.presentPin, RX.pin)) return 'PIN code must be 6 digits.'
  if (f.personalEmail && !RX.email.test(f.personalEmail)) return 'Personal email is not valid.'
  if (f.dob && new Date(f.dob) > new Date(Date.now() - 16 * 365.25 * 864e5)) return 'Date of birth makes the employee younger than 16.'
  if (f.confirmationDate && f.joinDate && f.confirmationDate < f.joinDate) return 'Confirmation date is before the joining date.'
  return ''
}

const GENDERS = ['Male', 'Female', 'Other']
const MARITAL = ['Single', 'Married', 'Divorced', 'Widowed']
const ORGS = ['UIPL', 'Wayzim']      // anyone not employed by UIPL is outside HR compliance (privacy notice, two-step sign-in)
const EMP_TYPES = ['Permanent', 'Contract', 'Consultant', 'Intern', 'Trainee']
const RELATIONS = ['Spouse', 'Father', 'Mother', 'Son', 'Daughter', 'Brother', 'Sister', 'Other']
const ACCOUNT_TYPES = ['Savings', 'Current', 'Salary']
const NEW_KEYS = ['gender', 'maritalStatus', 'marriageDate', 'fatherName', 'nationality', 'personalEmail', 'emergencyName', 'emergencyRelation', 'emergencyPhone',
  'permanentAddress', 'permanentCity', 'permanentState', 'permanentPin', 'presentAddress', 'presentCity', 'presentState', 'presentPin',
  'spouseName', 'childrenNote', 'confirmationDate', 'probationMonths', 'noticePeriodDays', 'employmentType', 'referredBy', 'previousEmployer', 'totalExperienceYears',
  'uan', 'pfJoinDate', 'bankAccountType', 'nameAsPerPan', 'nameAsPerAadhaar', 'organisation']

export default function EmployeeProfile() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { userProfile } = useAuth()
  const isAdmin = ['admin', 'service_manager', 'project_manager'].includes(userProfile?.role)

  const [emp, setEmp] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeSection, setActiveSection] = useState('personal')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [centres, setCentres] = useState([])

  useEffect(() => { getDocs(collection(db, 'finance_cost_centres')).then(sn => setCentres(sn.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.active !== false && c.code && c.bookedFor !== 'Wayzim' && !/^wayzim-/i.test(c.code)).sort((a, b) => a.name.localeCompare(b.name)))).catch(() => {}) }, [])
  useEffect(() => {
    getDoc(doc(db, 'hr_employees', id)).then(d => {
      if (d.exists()) {
        const data = { id: d.id, ...d.data() }
        setEmp(data)
        setForm(buildForm(data))
      }
      setLoading(false)
    })
  }, [id])

  const buildForm = (e) => ({
    ...Object.fromEntries(NEW_KEYS.map(k => [k, e[k] || ''])),
    joinDate: e.joinDate || '',
    projectCostCentreId: e.projectCostCentreId || '',
    // Identity
    dob:        e.dob        || '',
    bloodGroup: e.bloodGroup || '',
    panNumber:  e.panNumber  || '',
    aadharNumber: e.aadharNumber || '',
    panVerified:    e.panVerified    || false,
    aadharVerified: e.aadharVerified || false,
    // Insurance
    insuranceProvider:  e.insuranceProvider  || '',
    insurancePolicyNo:  e.insurancePolicyNo  || '',
    insuranceSumInsured: e.insuranceSumInsured || '',
    insuranceExpiry:    e.insuranceExpiry    || '',
    insuranceNominee:   e.insuranceNominee   || '',
    // Education
    highestQualification: e.highestQualification || '',
    institution:          e.institution          || '',
    passingYear:          e.passingYear          || '',
    educationDocNote:     e.educationDocNote     || '',
    // Employment
    employmentLetterDate:   e.employmentLetterDate   || '',
    employmentLetterIssuedBy: e.employmentLetterIssuedBy || '',
    offerLetterDate:        e.offerLetterDate        || '',
    relievingLetterDate:    e.relievingLetterDate    || '',
    pfAccountNo:            e.pfAccountNo            || '',
    esiNo:                  e.esiNo                  || '',
    // Bank
    bankName:       e.bankName       || '',
    bankAccountNo:  e.bankAccountNo  || '',
    bankIfsc:       e.bankIfsc       || '',
    bankBranch:     e.bankBranch     || '',
    upiId:          e.upiId          || '',
  })

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const handleSave = async () => {
    const bad = validateProfile(form)
    if (bad) { setError(bad); return }
    setSaving(true); setError('')
    try {
      await updateDoc(doc(db, 'hr_employees', id), { ...form, updatedAt: new Date().toISOString() })
      setEmp(prev => ({ ...prev, ...form }))
      setEditing(false)
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (err) { setError('Save failed: ' + err.message) }
    finally { setSaving(false) }
  }

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading…</div>
  if (!emp)    return <div className="flex items-center justify-center h-64 text-slate-400">Employee not found.</div>

  const ctx = { editing, form, set, empId: id }

  return (
    <div className="p-3 sm:p-4 max-w-4xl mx-auto space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/hr/employees')}
            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-medium rounded-xl transition">
            ← Back
          </button>
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">{emp.name}</h2>
            <p className="text-sm text-slate-500">{emp.designation || '—'} · {emp.department || '—'} · Joined {emp.joinDate || '—'}{emp.exitDate ? ` · Left ${emp.exitDate}${emp.exitDateApproximate ? ' (approx.)' : ''}` : ''}</p>
            {(emp.openingLeave || emp.servicePeriods || emp.bankAccountUnverified || emp.employeeNoAliases) && (
              <div className="mt-1 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 space-y-0.5">
                {emp.source && <div>Imported from greytHR ({emp.importedAt || ''}).</div>}
                {emp.openingLeave && <div>Opening leave balance as on {emp.openingLeave.asOf}: Privilege {emp.openingLeave.privilege}, Sick {emp.openingLeave.sick}.</div>}
                {emp.employeeNoAliases && <div>Also known as {emp.employeeNoAliases.join(', ')}.</div>}
                {emp.servicePeriods && <div>Service: {emp.servicePeriods.map(p => `${p.from || '?'} to ${p.to || 'present'}`).join('; ')} (dates to be confirmed).</div>}
                {emp.bankAccountUnverified && <div>Bank account number looks like a placeholder — verify before paying.</div>}
              </div>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {saved && <span className="text-xs text-green-600 font-semibold self-center">✓ Saved</span>}
          {editing ? (
            <>
              <button onClick={handleSave} disabled={saving}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition disabled:opacity-50">
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
              <button onClick={() => { setEditing(false); setForm(buildForm(emp)) }}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold rounded-xl transition">
                Cancel
              </button>
            </>
          ) : (
            <button onClick={() => setEditing(true)}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition">
              ✏️ Edit Profile
            </button>
          )}
        </div>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 text-sm">{error}</div>}

      {/* Section tabs */}
      <div className="flex gap-1 bg-slate-100 p-1 rounded-xl overflow-x-auto">
        {SECTIONS.map(s => (
          <button key={s.id} onClick={() => setActiveSection(s.id)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
              activeSection === s.id ? 'bg-white text-blue-700 shadow' : 'text-slate-500 hover:text-slate-700'
            }`}>
            {s.icon} {s.label.split(' ').slice(1).join(' ')}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-5">
        {/* ── Personal ── */}
        {activeSection === 'personal' && (
          <div className="space-y-5">
            <h3 className="font-bold text-slate-700 text-sm uppercase tracking-wide border-b pb-2">Personal Information</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field c={ctx} label="Gender" value={emp.gender} editKey="gender" options={GENDERS} />
              <Field c={ctx} label="Marital Status" value={emp.maritalStatus} editKey="maritalStatus" options={MARITAL} />
              <Field c={ctx} label="Marriage Date" value={emp.marriageDate} editKey="marriageDate" type="date" />
              <Field c={ctx} label="Father's Name" value={emp.fatherName} editKey="fatherName" />
              <Field c={ctx} label="Nationality" value={emp.nationality} editKey="nationality" />
              <Field c={ctx} label="Personal Email" value={emp.personalEmail} editKey="personalEmail" type="email" />
            </div>
            <h4 className="font-semibold text-slate-600 text-xs uppercase tracking-wide">Permanent address</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><Field c={ctx} label="Address" value={emp.permanentAddress} editKey="permanentAddress" type="textarea" /></div>
              <Field c={ctx} label="City" value={emp.permanentCity} editKey="permanentCity" />
              <Field c={ctx} label="State" value={emp.permanentState} editKey="permanentState" />
              <Field c={ctx} label="PIN" value={emp.permanentPin} editKey="permanentPin" />
            </div>
            <h4 className="font-semibold text-slate-600 text-xs uppercase tracking-wide">Present address</h4>
            {editing && <button type="button" className="text-xs text-blue-600 hover:underline"
              onClick={() => setForm(p => ({ ...p, presentAddress: p.permanentAddress, presentCity: p.permanentCity, presentState: p.permanentState, presentPin: p.permanentPin }))}>Same as permanent</button>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><Field c={ctx} label="Address" value={emp.presentAddress} editKey="presentAddress" type="textarea" /></div>
              <Field c={ctx} label="City" value={emp.presentCity} editKey="presentCity" />
              <Field c={ctx} label="State" value={emp.presentState} editKey="presentState" />
              <Field c={ctx} label="PIN" value={emp.presentPin} editKey="presentPin" />
            </div>
          </div>
        )}

        {/* ── Job ── */}
        {activeSection === 'job' && (
          <div className="space-y-5">
            <h3 className="font-bold text-slate-700 text-sm uppercase tracking-wide border-b pb-2">Job Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field c={ctx} label="Date of Joining" value={emp.joinDate} editKey="joinDate" type="date" />
              <Field c={ctx} label="Confirmation Date" value={emp.confirmationDate} editKey="confirmationDate" type="date" />
              <Field c={ctx} label="Probation (months)" value={emp.probationMonths} editKey="probationMonths" type="number" />
              <Field c={ctx} label="Notice Period (days)" value={emp.noticePeriodDays} editKey="noticePeriodDays" type="number" />
              <Field c={ctx} label="Employment Type" value={emp.employmentType} editKey="employmentType" options={EMP_TYPES} />
              <Field c={ctx} label="Employed by (organisation)" value={emp.organisation || 'UIPL'} editKey="organisation" options={ORGS} />
              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Project (payroll cost is charged to it)</label>
                {editing ? (
                  <select value={form.projectCostCentreId || ''} onChange={e => set('projectCostCentreId', e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400">
                    <option value="">— Overhead (no project) —</option>
                    {centres.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                ) : <p className="text-sm text-slate-800">{centres.find(c => c.id === emp.projectCostCentreId)?.name || (emp.projectCostCentreId ? emp.projectCostCentreId : 'Overhead (no project)')}</p>}
              </div>
              <Field c={ctx} label="Referred By" value={emp.referredBy} editKey="referredBy" />
              <Field c={ctx} label="Previous Employer" value={emp.previousEmployer} editKey="previousEmployer" />
              <Field c={ctx} label="Total Experience (years)" value={emp.totalExperienceYears} editKey="totalExperienceYears" type="number" />
            </div>
            <h4 className="font-semibold text-slate-600 text-xs uppercase tracking-wide">Statutory</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field c={ctx} label="UAN" value={emp.uan} editKey="uan" />
              <Field c={ctx} label="PF Join Date" value={emp.pfJoinDate} editKey="pfJoinDate" type="date" />
              <Field c={ctx} label="Name as per PAN" value={emp.nameAsPerPan} editKey="nameAsPerPan" />
              <Field c={ctx} label="Name as per Aadhaar" value={emp.nameAsPerAadhaar} editKey="nameAsPerAadhaar" />
            </div>
          </div>
        )}

        {/* ── Family & Emergency ── */}
        {activeSection === 'family' && (
          <div className="space-y-5">
            <h3 className="font-bold text-slate-700 text-sm uppercase tracking-wide border-b pb-2">Family & Emergency Contact</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field c={ctx} label="Spouse Name" value={emp.spouseName} editKey="spouseName" />
              <Field c={ctx} label="Children" value={emp.childrenNote} editKey="childrenNote" />
              <Field c={ctx} label="Emergency Contact Name" value={emp.emergencyName} editKey="emergencyName" />
              <Field c={ctx} label="Relation" value={emp.emergencyRelation} editKey="emergencyRelation" options={RELATIONS} />
              <Field c={ctx} label="Emergency Phone" value={emp.emergencyPhone} editKey="emergencyPhone" />
            </div>
          </div>
        )}

        {/* ── Identity ── */}
        {activeSection === 'identity' && (
          <div className="space-y-5">
            <h3 className="font-bold text-slate-700 text-sm uppercase tracking-wide border-b pb-2">Identity Documents</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field c={ctx} label="Date of Birth" value={emp.dob} editKey="dob" type="date" />
              <Field c={ctx} label="Blood Group" value={emp.bloodGroup} editKey="bloodGroup" options={BLOOD_GROUPS} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Field c={ctx} label="PAN Number" value={emp.panNumber} editKey="panNumber" />
                <Field c={ctx} label="PAN Verified" value={emp.panVerified} editKey="panVerified" type="checkbox" />
              </div>
              <div className="space-y-2">
                <Field c={ctx} label="Aadhar Number" value={emp.aadharNumber} editKey="aadharNumber" />
                <Field c={ctx} label="Aadhar Verified" value={emp.aadharVerified} editKey="aadharVerified" type="checkbox" />
              </div>
            </div>
            {!editing && (emp.panVerified || emp.aadharVerified) && (
              <div className="flex gap-2 flex-wrap">
                {emp.panVerified    && <span className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded-full font-medium">✓ PAN Verified</span>}
                {emp.aadharVerified && <span className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded-full font-medium">✓ Aadhar Verified</span>}
              </div>
            )}
          </div>
        )}

        {/* ── Insurance ── */}
        {activeSection === 'insurance' && (
          <div className="space-y-5">
            <h3 className="font-bold text-slate-700 text-sm uppercase tracking-wide border-b pb-2">Health / Life Insurance</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field c={ctx} label="Insurance Provider" value={emp.insuranceProvider} editKey="insuranceProvider" />
              <Field c={ctx} label="Policy Number" value={emp.insurancePolicyNo} editKey="insurancePolicyNo" />
              <Field c={ctx} label="Sum Insured (₹)" value={emp.insuranceSumInsured ? `₹${Number(emp.insuranceSumInsured).toLocaleString('en-IN')}` : null} editKey="insuranceSumInsured" type="number" />
              <Field c={ctx} label="Policy Expiry" value={emp.insuranceExpiry} editKey="insuranceExpiry" type="date" />
              <Field c={ctx} label="Nominee Name" value={emp.insuranceNominee} editKey="insuranceNominee" />
            </div>
          </div>
        )}

        {/* ── Education ── */}
        {activeSection === 'education' && (
          <div className="space-y-5">
            <h3 className="font-bold text-slate-700 text-sm uppercase tracking-wide border-b pb-2">Education & Qualifications</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field c={ctx} label="Highest Qualification" value={emp.highestQualification} editKey="highestQualification" />
              <Field c={ctx} label="Institution / University" value={emp.institution} editKey="institution" />
              <Field c={ctx} label="Passing Year" value={emp.passingYear} editKey="passingYear" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1">Document Status / Notes</label>
              {editing ? (
                <textarea rows={3} value={form.educationDocNote || ''} onChange={e => set('educationDocNote', e.target.value)}
                  placeholder="e.g. 10th — submitted, 12th — submitted, Degree — pending original…"
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 resize-none" />
              ) : (
                <p className="text-sm text-slate-800 whitespace-pre-line">{emp.educationDocNote || <span className="text-slate-400">—</span>}</p>
              )}
            </div>
          </div>
        )}

        {/* ── Employment Docs ── */}
        {activeSection === 'employment' && (
          <div className="space-y-5">
            <h3 className="font-bold text-slate-700 text-sm uppercase tracking-wide border-b pb-2">Employment Documents</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field c={ctx} label="Offer Letter Date" value={emp.offerLetterDate} editKey="offerLetterDate" type="date" />
              <Field c={ctx} label="Employment Letter Date" value={emp.employmentLetterDate} editKey="employmentLetterDate" type="date" />
              <Field c={ctx} label="Employment Letter Issued By" value={emp.employmentLetterIssuedBy} editKey="employmentLetterIssuedBy" />
              <Field c={ctx} label="Relieving Letter Date" value={emp.relievingLetterDate} editKey="relievingLetterDate" type="date" />
              <Field c={ctx} label="PF Account No." value={emp.pfAccountNo} editKey="pfAccountNo" />
              <Field c={ctx} label="ESI No." value={emp.esiNo} editKey="esiNo" />
            </div>
          </div>
        )}

        {/* ── Bank Details ── */}
        {activeSection === 'bank' && (
          <div className="space-y-5">
            <h3 className="font-bold text-slate-700 text-sm uppercase tracking-wide border-b pb-2">Bank & Payment Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field c={ctx} label="Account Type" value={emp.bankAccountType} editKey="bankAccountType" options={ACCOUNT_TYPES} />
              <Field c={ctx} label="Bank Name" value={emp.bankName} editKey="bankName" />
              <Field c={ctx} label="Account Number" value={emp.bankAccountNo} editKey="bankAccountNo" />
              <Field c={ctx} label="IFSC Code" value={emp.bankIfsc} editKey="bankIfsc" />
              <Field c={ctx} label="Branch" value={emp.bankBranch} editKey="bankBranch" />
              <Field c={ctx} label="UPI ID" value={emp.upiId} editKey="upiId" />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
