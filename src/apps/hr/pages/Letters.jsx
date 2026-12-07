// HR Document Library — self-service letter generation (Salary Certificate, NOC, Address Proof) beyond
// the existing onboarding/exit checklists. Any employee can generate their own; HR can generate for anyone.
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, addDoc, serverTimestamp } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { isUipl } from '../utils/org.js'
import { LETTER_TEMPLATES, downloadLetter } from '../utils/letterPdf.js'

const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
const inp = 'w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'

export default function Letters() {
  const { user, userProfile } = useAuth()
  const isHR = HR_STAFF.includes(userProfile?.role || '')

  const [emps, setEmps] = useState([])
  const [loading, setLoading] = useState(true)
  const [templateId, setTemplateId] = useState(LETTER_TEMPLATES[0].id)
  const [employeeId, setEmployeeId] = useState('')
  const [params, setParams] = useState({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState('')

  useEffect(() => {
    getDocs(collection(db, 'hr_employees')).then(snap => {
      const arr = []; snap.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.active !== false && isUipl(x)) arr.push(x) })
      setEmps(arr)
    }).finally(() => setLoading(false))
  }, [])

  const myEmp = useMemo(() => emps.find(e => e.userId === user?.uid), [emps, user?.uid])
  useEffect(() => { if (!isHR && myEmp) setEmployeeId(myEmp.id) }, [isHR, myEmp])

  const tmpl = LETTER_TEMPLATES.find(t => t.id === templateId)
  const emp = emps.find(e => e.id === employeeId)

  const generate = async () => {
    setErr(''); setOk('')
    if (!emp) { setErr('Pick an employee.'); return }
    for (const f of tmpl.fields) if (f.required && !params[f.key]) { setErr(`"${f.label}" is required.`); return }
    setBusy(true)
    try {
      await downloadLetter(templateId, emp, params)
      await addDoc(collection(db, 'hr_letters_log'), {
        templateId, templateLabel: tmpl.label, employeeId: emp.id, employeeName: emp.name,
        params, issuedBy: user.uid, issuedByName: userProfile?.name || user.email, issuedAt: serverTimestamp(),
      })
      setOk('Letter downloaded.')
    } catch (e) { setErr('Could not generate the letter: ' + e.message) }
    finally { setBusy(false) }
  }

  if (loading) return <div className="flex items-center justify-center h-40 text-slate-400">Loading…</div>

  return (
    <div className="p-4 max-w-2xl mx-auto space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-800">📄 Document Library</h2>
        <p className="text-xs text-slate-500">Generate salary certificates, NOCs and address proof letters</p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-sm">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Letter Type</label>
          <select value={templateId} onChange={e => { setTemplateId(e.target.value); setParams({}) }} className={inp}>
            {LETTER_TEMPLATES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </div>

        {isHR && (
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Employee</label>
            <select value={employeeId} onChange={e => setEmployeeId(e.target.value)} className={inp}>
              <option value="">Select…</option>
              {emps.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
        )}
        {!isHR && !myEmp && <p className="text-xs text-amber-600">Your login isn't linked to an employee record yet — ask HR to link it before you can generate letters.</p>}

        {tmpl.fields.map(f => (
          <div key={f.key}>
            <label className="block text-xs font-medium text-slate-600 mb-1">{f.label}{f.required && ' *'}</label>
            <input value={params[f.key] || ''} onChange={e => setParams({ ...params, [f.key]: e.target.value })} className={inp} />
          </div>
        ))}

        {err && <p className="text-xs text-red-600">{err}</p>}
        {ok && <p className="text-xs text-green-600">{ok}</p>}
        <button onClick={generate} disabled={busy || !emp} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl transition">
          {busy ? 'Generating…' : '⬇ Generate & Download'}
        </button>
      </div>
    </div>
  )
}
