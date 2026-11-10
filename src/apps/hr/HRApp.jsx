import React from 'react'
import { Routes, Route, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import HRDashboard from './pages/HRDashboard.jsx'
import Employees from './pages/Employees.jsx'
import EmployeeProfile from './pages/EmployeeProfile.jsx'
import EmployeeImport from './pages/EmployeeImport.jsx'
import AuditLog from './pages/AuditLog.jsx'
import BreachRegister from './pages/BreachRegister.jsx'
import Attendance from './pages/Attendance.jsx'
import TeamAttendance from './pages/TeamAttendance.jsx'
import Locations from './pages/Locations.jsx'
import Leaves from './pages/Leaves.jsx'
import Salary from './pages/Salary.jsx'
import SalaryRevision from './pages/SalaryRevision.jsx'
import Advances from './pages/Advances.jsx'
import Statutory from './pages/Statutory.jsx'
import HRExpenses from './pages/Expenses.jsx'
import ModuleMyTasks from '../../components/tasks/ModuleMyTasks.jsx'
import ModuleTaskTracker from '../../components/tasks/ModuleTaskTracker.jsx'

const MANAGER_ROLES = ['admin','sales_manager','sales_director','project_manager','service_manager','solution_manager']

export default function HRApp() {
  const location = useLocation()
  const navigate = useNavigate()
  const { userProfile } = useAuth()
  const role = userProfile?.role || ''
  const isManager = MANAGER_ROLES.includes(role)

  const TABS = [
    { label: '📊 Dashboard',     path: '/hr',               match: (p) => p === '/hr' || p === '/hr/' },
    { label: '👤 Employees',     path: '/hr/employees',     match: (p) => p.startsWith('/hr/employees') },
    { label: '📥 Import',        path: '/hr/import',        match: (p) => p.startsWith('/hr/import') },
    { label: '📅 Attendance',    path: '/hr/attendance',    match: (p) => p.startsWith('/hr/attendance') },
    { label: '👥 Team Attendance', path: '/hr/team-attendance', match: (p) => p.startsWith('/hr/team-attendance') },
    { label: '📍 Locations',     path: '/hr/locations',     match: (p) => p.startsWith('/hr/locations') },
    { label: '🏖️ Leaves',       path: '/hr/leaves',        match: (p) => p.startsWith('/hr/leaves') },
    { label: '💵 Salary',          path: '/hr/salary',           match: (p) => p.startsWith('/hr/salary') && !p.startsWith('/hr/salary-revision') },
    { label: '📈 Salary Revision', path: '/hr/salary-revision',  match: (p) => p.startsWith('/hr/salary-revision') },
    { label: '🏛️ PF / ESIC',          path: '/hr/statutory',        match: (p) => p.startsWith('/hr/statutory') },
    { label: '💳 Advances',        path: '/hr/advances',         match: (p) => p.startsWith('/hr/advances') },
    { label: '🧾 Expenses',        path: '/hr/expenses',         match: (p) => p.startsWith('/hr/expenses') },
    { label: '✅ My Tasks',      path: '/hr/my-tasks',      match: (p) => p.startsWith('/hr/my-tasks') },
    ...(role === 'admin' ? [{ label: '🛡️ Audit Log', path: '/hr/audit', match: (p) => p.startsWith('/hr/audit') },
      { label: '🚨 Breaches', path: '/hr/breaches', match: (p) => p.startsWith('/hr/breaches') }] : []),
    ...(isManager ? [{ label: '📊 Task Tracker', path: '/hr/task-tracker', match: (p) => p.startsWith('/hr/task-tracker') }] : []),
  ]

  return (
    <div className="h-full overflow-auto bg-slate-50 flex flex-col">
      <div className="flex gap-1 px-4 pt-3 bg-white border-b border-slate-200 flex-shrink-0 overflow-x-auto">
        {TABS.map(t => (
          <button key={t.path} onClick={() => navigate(t.path)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${
              t.match(location.pathname) ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="app-main flex-1 overflow-auto">
        <Routes>
          <Route path="/"             element={<HRDashboard />} />
          <Route path="/employees"        element={<Employees />} />
          <Route path="/employee/:id"     element={<EmployeeProfile />} />
          <Route path="/import"           element={<EmployeeImport />} />
          <Route path="/audit"            element={<AuditLog />} />
          <Route path="/breaches"         element={<BreachRegister />} />
          <Route path="/attendance"       element={<Attendance />} />
          <Route path="/team-attendance"  element={<TeamAttendance />} />
          <Route path="/locations"        element={<Locations />} />
          <Route path="/leaves"           element={<Leaves />} />
          <Route path="/salary"           element={<Salary />} />
          <Route path="/salary-revision"  element={<SalaryRevision />} />
          <Route path="/statutory"        element={<Statutory />} />
          <Route path="/advances"         element={<Advances />} />
          <Route path="/expenses"         element={<HRExpenses />} />
          <Route path="/my-tasks"         element={<ModuleMyTasks />} />
          <Route path="/task-tracker"     element={<ModuleTaskTracker />} />
        </Routes>
      </div>
    </div>
  )
}
