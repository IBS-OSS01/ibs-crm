import { isUipl } from '../utils/org.js'
import { probation, AUTO } from '../utils/onboarding.js'
import { upcomingMilestones, milestoneKey } from '../utils/milestones.js'
import React, { useState, useEffect } from 'react'
import { collection, getDocs, getDoc, setDoc, doc, onSnapshot } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext'
import { notifyMilestone } from '../../../lib/emailNotifications.js'

const HR_STAFF = ['admin', 'hr_manager', 'general_manager']

export default function HRDashboard() {
  const navigate = useNavigate()
  const { userProfile } = useAuth()
  const isHR = HR_STAFF.includes(userProfile?.role || '')
  const [employees, setEmployees] = useState([])
  const [leaves, setLeaves] = useState([])
  const [advances, setAdvances] = useState([])
  const [slips, setSlips] = useState([])
  const [loading, setLoading] = useState(true)
  const [milestoneSettings, setMilestoneSettings] = useState({ enabled: false, notifyEmails: '' })
  const [editingMilestoneSettings, setEditingMilestoneSettings] = useState(false)
  const [milestoneDraft, setMilestoneDraft] = useState({ enabled: false, notifyEmails: '' })
  const [bulletins, setBulletins] = useState([])

  useEffect(() => {
    return onSnapshot(collection(db, 'hr_bulletins'), snap => {
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      items.sort((a, b) => (b.pinned === true) - (a.pinned === true) || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0))
      setBulletins(items.slice(0, 3))
    })
  }, [])

  useEffect(() => {
    const load = async () => {
      try {
        const [empSnap, leaveSnap, advSnap, slipSnap] = await Promise.all([
          getDocs(collection(db, 'hr_employees')),
          getDocs(collection(db, 'hr_leaves')),
          getDocs(collection(db, 'hr_advances')),
          getDocs(collection(db, 'hr_salary_slips')),
        ])
        const toArr = snap => { const a = []; snap.forEach(d => a.push({ id: d.id, ...d.data() })); return a }
        const all = toArr(empSnap); const ext = new Set(all.filter(e => !isUipl(e)).map(e => e.id)); setEmployees(all.filter(isUipl))
        setLeaves(toArr(leaveSnap).filter(l => !ext.has(l.employeeId)))
        setAdvances(toArr(advSnap).filter(a => !ext.has(a.employeeId)))
        setSlips(toArr(slipSnap).filter(s => !ext.has(s.employeeId)))
      } catch (err) { console.error(err) }
      finally { setLoading(false) }
    }
    load()
    if (isHR) getDoc(doc(db, 'company_settings', 'hr_milestone_notify')).then(d => {
      if (d.exists()) setMilestoneSettings({ enabled: !!d.data().enabled, notifyEmails: d.data().notifyEmails || '' })
    })
  }, [isHR])

  const activeEmp = employees.filter(e => e.active !== false)
  const milestones = upcomingMilestones(activeEmp)

  // Fire the optional birthday/anniversary email once per milestone per day (hr_milestone_log dedups it).
  useEffect(() => {
    if (!isHR || loading || !milestoneSettings.enabled || !milestoneSettings.notifyEmails || milestones.today.length === 0) return
    milestones.today.forEach(async (item) => {
      const key = milestoneKey(item)
      const already = await getDoc(doc(db, 'hr_milestone_log', key))
      if (already.exists()) return
      const text = item.type === 'birthday'
        ? `🎂 ${item.emp.name}'s birthday is today`
        : `🎉 ${item.emp.name} completes ${item.years} year${item.years > 1 ? 's' : ''} today`
      await notifyMilestone(milestoneSettings.notifyEmails, text)
      await setDoc(doc(db, 'hr_milestone_log', key), { employeeId: item.emp.id, type: item.type, sentAt: new Date().toISOString() })
    })
  }, [isHR, loading, milestoneSettings, milestones.today.map(i => i.emp.id + i.type).join(',')])

  const saveMilestoneSettings = async () => {
    await setDoc(doc(db, 'company_settings', 'hr_milestone_notify'), milestoneDraft)
    setMilestoneSettings(milestoneDraft)
    setEditingMilestoneSettings(false)
  }

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>

  const monthlyBill = activeEmp.reduce((s, e) => s + (Number(e.salary) || 0), 0)
  const pendingLeaves = leaves.filter(l => l.status === 'pending')
  const pendingAdvances = advances.filter(a => a.status === 'pending')
  const currentMonth = new Date().toISOString().slice(0, 7)
  const unpaidSlips = slips.filter(s => s.month === currentMonth && s.status !== 'paid')

  const cards = [
    { label: 'Active Employees', value: activeEmp.length, total: employees.length, icon: '👤', color: 'text-blue-600', path: '/hr/employees' },
    { label: 'Monthly Salary Bill', value: `₹${monthlyBill.toLocaleString('en-IN')}`, icon: '💵', color: 'text-green-600', path: '/hr/salary' },
    { label: 'Leave Requests', value: pendingLeaves.length, sub: 'pending approval', icon: '🏖️', color: 'text-amber-600', path: '/hr/leaves' },
    { label: 'Advance Requests', value: pendingAdvances.length, sub: 'pending approval', icon: '💳', color: 'text-purple-600', path: '/hr/advances' },
    { label: 'Salary This Month', value: unpaidSlips.length ? `${unpaidSlips.length} unpaid` : 'All paid', icon: '✅', color: unpaidSlips.length ? 'text-red-600' : 'text-green-600', path: '/hr/salary' },
  ]

  // Things HR should act on: probations ending, missing statutory details
  const probDue = activeEmp.map(e => ({ e, pr: probation(e) })).filter(x => x.pr.state === 'due' || x.pr.state === 'overdue').sort((a, b) => a.pr.end.localeCompare(b.pr.end))
  const missing = activeEmp.map(e => ({ e, gaps: AUTO.filter(([, , f]) => !f(e)).map(([, l]) => l.replace(' recorded', '')) })).filter(x => x.gaps.length)

  // Department breakdown
  const deptMap = {}
  activeEmp.forEach(e => {
    const d = e.department || 'Unassigned'
    deptMap[d] = (deptMap[d] || 0) + 1
  })
  const depts = Object.entries(deptMap).sort((a, b) => b[1] - a[1])

  return (
    <div className="p-6 space-y-5">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 tracking-tight">👥 HR Dashboard</h2>
        <p className="text-slate-500 text-sm">{activeEmp.length} active of {employees.length} total employees</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {cards.map(c => (
          <button key={c.label} onClick={() => navigate(c.path)}
            className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 text-left hover:border-blue-300 transition">
            <p className="text-2xl mb-1">{c.icon}</p>
            <p className={`text-xl font-bold ${c.color}`}>{c.value}</p>
            <p className="text-xs text-slate-500 mt-0.5">{c.label}</p>
            {c.sub && <p className="text-xs text-slate-400">{c.sub}</p>}
            {c.total && <p className="text-xs text-slate-400">{c.total} total</p>}
          </button>
        ))}
      </div>

      {(probDue.length > 0 || missing.length > 0) && (
        <div className="bg-white rounded-2xl shadow-card border border-amber-200 p-4 space-y-2">
          <h3 className="font-bold text-slate-800 text-sm">Needs attention</h3>
          {probDue.map(({ e, pr }) => (
            <button key={e.id} onClick={() => navigate('/hr/onboarding')} className="block w-full text-left text-sm text-slate-700 hover:text-blue-600">
              {pr.state === 'overdue' ? '🔴' : '🟡'} {e.name}: probation {pr.state === 'overdue' ? `ended ${-pr.days} days ago, not confirmed` : `ends in ${pr.days} days (${pr.end})`}</button>))}
          {missing.length > 0 && <button onClick={() => navigate('/hr/onboarding')} className="block w-full text-left text-sm text-slate-700 hover:text-blue-600">
            📋 {missing.length} employee(s) have missing details: {missing.slice(0, 3).map(x => `${x.e.name} (${x.gaps.join(', ')})`).join('; ')}{missing.length > 3 ? '…' : ''}</button>}
        </div>)}

      {(milestones.today.length > 0 || milestones.upcoming.length > 0 || isHR) && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800 text-sm">🎉 Birthdays &amp; Anniversaries</h3>
            {isHR && (
              <button onClick={() => { setMilestoneDraft(milestoneSettings); setEditingMilestoneSettings(!editingMilestoneSettings) }}
                className="text-xs text-blue-600 hover:underline">⚙️ Email alerts</button>
            )}
          </div>
          {editingMilestoneSettings && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={milestoneDraft.enabled} onChange={e => setMilestoneDraft({ ...milestoneDraft, enabled: e.target.checked })} />
                Email HR when there's a birthday/anniversary today
              </label>
              <input value={milestoneDraft.notifyEmails} onChange={e => setMilestoneDraft({ ...milestoneDraft, notifyEmails: e.target.value })}
                placeholder="hr@company.com, admin@company.com"
                className="w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
              <p className="text-xs text-slate-400">Needs a "Milestone" template set up in the EmailJS dashboard first — see src/lib/emailNotifications.js for the fields it needs.</p>
              <button onClick={saveMilestoneSettings} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition">Save</button>
            </div>
          )}
          {milestones.today.length === 0 && milestones.upcoming.length === 0 ? (
            <p className="text-slate-400 text-sm">Nothing in the next 7 days.</p>
          ) : (
            <div className="space-y-1">
              {milestones.today.map((m, i) => (
                <p key={'t' + i} className="text-sm text-slate-800 font-medium">
                  {m.type === 'birthday' ? '🎂' : '🎉'} {m.emp.name} — {m.type === 'birthday' ? 'birthday today!' : `${m.years} year${m.years > 1 ? 's' : ''} today!`}
                </p>
              ))}
              {milestones.upcoming.slice(0, 6).map((m, i) => (
                <p key={'u' + i} className="text-xs text-slate-500">
                  {m.type === 'birthday' ? '🎂' : '🎉'} {m.emp.name} — {m.type === 'birthday' ? 'birthday' : `${m.years}yr anniversary`} in {m.inDays} day{m.inDays > 1 ? 's' : ''}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {bulletins.length > 0 && (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-800 text-sm">📣 Latest Bulletins</h3>
            <button onClick={() => navigate('/hr/bulletins')} className="text-xs text-blue-600 hover:underline">View all</button>
          </div>
          <div className="space-y-1">
            {bulletins.map(b => (
              <p key={b.id} className="text-sm text-slate-700">{b.pinned && '📌 '}<span className="font-medium">{b.title}</span></p>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Department breakdown */}
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4">
          <h3 className="font-bold text-slate-800 text-sm mb-3">Staff by Department</h3>
          {depts.length === 0 ? (
            <p className="text-slate-400 text-sm">No employees yet.</p>
          ) : (
            <div className="space-y-2">
              {depts.map(([dept, count]) => (
                <div key={dept} className="flex items-center gap-3">
                  <span className="text-sm text-slate-600 w-32 truncate">{dept}</span>
                  <div className="flex-1 bg-slate-100 rounded-full h-2">
                    <div className="bg-blue-500 h-2 rounded-full" style={{ width: `${(count / activeEmp.length) * 100}%` }} />
                  </div>
                  <span className="text-sm font-medium text-slate-700 w-6 text-right">{count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent leave requests */}
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-slate-800 text-sm">Pending Leave Requests</h3>
            <button onClick={() => navigate('/hr/leaves')} className="text-xs text-blue-600 hover:underline">View all</button>
          </div>
          {pendingLeaves.length === 0 ? (
            <p className="text-slate-400 text-sm">No pending requests.</p>
          ) : (
            <div className="space-y-2">
              {pendingLeaves.slice(0, 5).map(l => (
                <div key={l.id} className="flex items-center justify-between text-sm">
                  <div>
                    <span className="font-medium text-slate-800">{l.employeeName}</span>
                    <span className="text-slate-400 ml-2">{l.type} · {l.days}d</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-lg text-xs bg-amber-100 text-amber-700 font-bold">Pending</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
