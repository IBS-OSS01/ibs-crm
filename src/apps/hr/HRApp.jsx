import React from 'react'
import { Routes, Route, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import HRDashboard from './pages/HRDashboard.jsx'
import Employees from './pages/Employees.jsx'
import EmployeeProfile from './pages/EmployeeProfile.jsx'
import EmployeeImport from './pages/EmployeeImport.jsx'
import ProfileRequests from './pages/ProfileRequests.jsx'
import AuditLog from './pages/AuditLog.jsx'
import BreachRegister from './pages/BreachRegister.jsx'
import PrivacyAdmin from './pages/PrivacyAdmin.jsx'
import SecuritySettings from './pages/SecuritySettings.jsx'
import StatutoryCalendar from './pages/StatutoryCalendar.jsx'
import IncomeTaxSlabs from './pages/IncomeTaxSlabs.jsx'
import Benefits from './pages/Benefits.jsx'
import Attendance from './pages/Attendance.jsx'
import TeamAttendance from './pages/TeamAttendance.jsx'
import Locations from './pages/Locations.jsx'
import ShiftSchedule from './pages/ShiftSchedule.jsx'
import Leaves from './pages/Leaves.jsx'
import Holidays from './pages/Holidays.jsx'
import Maternity from './pages/Maternity.jsx'
import LeaveSchemes from './pages/LeaveSchemes.jsx'
import OrgChart from './pages/OrgChart.jsx'
import Retention from './pages/Retention.jsx'
import Onboarding from './pages/Onboarding.jsx'
import Exits from './pages/Exits.jsx'
import Posh from './pages/Posh.jsx'
import Salary from './pages/Salary.jsx'
import SalaryRevision from './pages/SalaryRevision.jsx'
import Advances from './pages/Advances.jsx'
import CompOff from './pages/CompOff.jsx'
import Statutory from './pages/Statutory.jsx'
import HRExpenses from './pages/Expenses.jsx'
import Overtime from './pages/Overtime.jsx'
import Performance from './pages/Performance.jsx'
import Bulletins from './pages/Bulletins.jsx'
import Helpdesk from './pages/Helpdesk.jsx'
import Assets from './pages/Assets.jsx'
import Letters from './pages/Letters.jsx'
import ReportBuilder from './pages/ReportBuilder.jsx'
import Navos from './pages/Navos.jsx'
import ModuleMyTasks from '../../components/tasks/ModuleMyTasks.jsx'
import ModuleTaskTracker from '../../components/tasks/ModuleTaskTracker.jsx'

const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
const MANAGER_ROLES = ['admin','sales_manager','sales_director','project_manager','service_manager','solution_manager']
const SHIFT_MANAGER_ROLES = ['admin', 'service_manager', 'project_manager', 'hr_manager', 'general_manager']

export default function HRApp() {
  const location = useLocation()
  const navigate = useNavigate()
  const { userProfile } = useAuth()
  const role = userProfile?.role || ''
  const isManager = MANAGER_ROLES.includes(role)

  const isHrStaff = HR_STAFF.includes(role)
  const canShiftSchedule = SHIFT_MANAGER_ROLES.includes(role)
  const t = (label, path, match) => ({ label, path, match: match || ((p) => p.startsWith(path)) })
  // top bar = groups; a group with several pages gets a second row. Routes are unchanged.
  const GROUPS = [
    { label: '📊 Dashboard', items: [t('Dashboard', '/hr', (p) => p === '/hr' || p === '/hr/')] },
    { label: '👤 Employees', items: [t('Employees', '/hr/employees', (p) => p.startsWith('/hr/employee')), t('Org Structure', '/hr/org'), ...(isHrStaff ? [t('Onboarding', '/hr/onboarding'), t('Profile Requests', '/hr/profile-requests')] : []), t('Import', '/hr/import')] },
    { label: '📅 Attendance', items: [t('My Attendance', '/hr/attendance', (p) => p.startsWith('/hr/attendance')), t('Team Attendance', '/hr/team-attendance'), t('Locations', '/hr/locations'), ...(canShiftSchedule ? [t('Shift Schedule', '/hr/shift-schedule')] : [])] },
    { label: '🏖️ Leaves', items: [t('Leaves', '/hr/leaves'), t('Comp-Off', '/hr/compoff'), t('Holidays', '/hr/holidays'), ...(isHrStaff ? [t('Maternity', '/hr/maternity'), t('Exits & F&F', '/hr/exits'), t('Leave Schemes', '/hr/leave-schemes')] : [])] },
    { label: '💵 Payroll', items: [
      t('Salary', '/hr/salary', (p) => p.startsWith('/hr/salary') && !p.startsWith('/hr/salary-revision')), t('Salary Revision', '/hr/salary-revision'),
      t('Advances', '/hr/advances'), t('Expenses', '/hr/expenses'), t('Overtime', '/hr/overtime')] },
    { label: '📜 Statutory', items: [t('PF / ESIC', '/hr/statutory'), t('Income Tax Slabs', '/hr/tax-slabs')] },
    { label: '🎯 Performance', items: [t('Performance', '/hr/performance')] },
    { label: '📣 Engagement', items: [t('Bulletins', '/hr/bulletins'), t('Helpdesk', '/hr/helpdesk')] },
    { label: '📁 Assets & Docs', items: [t('Asset Register', '/hr/assets'), t('Document Library', '/hr/letters')] },
    { label: '📊 Reports & NAVOS', items: [t('Report Builder', '/hr/reports'), t('NAVOS', '/hr/navos')] },
    { label: '✅ Tasks', items: [t('My Tasks', '/hr/my-tasks'), ...(isManager ? [t('Task Tracker', '/hr/task-tracker')] : [])] },
    ...(isHrStaff ? [{ label: '🛡️ Compliance', items: [t('Calendar', '/hr/calendar'), t('Gratuity & Bonus', '/hr/benefits'), t('POSH', '/hr/posh'), t('Privacy (DPDP)', '/hr/privacy'), t('Retention', '/hr/retention'), ...(role === 'admin' ? [t('Audit Log', '/hr/audit'), t('Breaches', '/hr/breaches'), t('Security', '/hr/security')] : [])] }] : []),
  ]
  const group = GROUPS.find(g => g.items.some(i => i.match(location.pathname))) || GROUPS[0]

  return (
    <div className="h-full overflow-auto bg-slate-50 flex flex-col">
      <div className="flex flex-wrap gap-1 px-4 pt-3 bg-white border-b border-slate-200 flex-shrink-0">
        {GROUPS.map(g => (
          <button key={g.label} onClick={() => navigate(g.items[0].path)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${
              g === group ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            {g.label}
          </button>
        ))}
      </div>
      {group.items.length > 1 && (
        <div className="flex flex-wrap gap-2 px-4 py-2 bg-slate-100 border-b border-slate-200 flex-shrink-0">
          {group.items.map(i => (
            <button key={i.path} onClick={() => navigate(i.path)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap ${i.match(location.pathname) ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}`}>
              {i.label}
            </button>
          ))}
        </div>
      )}
      <div className="app-main flex-1 overflow-auto">
        <Routes>
          <Route path="/"             element={<HRDashboard />} />
          <Route path="/employees"        element={<Employees />} />
          <Route path="/employee/:id"     element={<EmployeeProfile />} />
          <Route path="/import"           element={<EmployeeImport />} />
          <Route path="/profile-requests" element={<ProfileRequests />} />
          <Route path="/audit"            element={<AuditLog />} />
          <Route path="/breaches"         element={<BreachRegister />} />
          <Route path="/privacy"          element={<PrivacyAdmin />} />
          <Route path="/security"         element={<SecuritySettings />} />
          <Route path="/calendar"         element={<StatutoryCalendar />} />
          <Route path="/tax-slabs"        element={<IncomeTaxSlabs />} />
          <Route path="/benefits"         element={<Benefits />} />
          <Route path="/attendance"       element={<Attendance />} />
          <Route path="/team-attendance"  element={<TeamAttendance />} />
          <Route path="/locations"        element={<Locations />} />
          <Route path="/shift-schedule"    element={<ShiftSchedule />} />
          <Route path="/leaves"           element={<Leaves />} />
          <Route path="/compoff"          element={<CompOff />} />
          <Route path="/holidays"         element={<Holidays />} />
          <Route path="/maternity"        element={<Maternity />} />
          <Route path="/posh"             element={<Posh />} />
          <Route path="/exits"            element={<Exits />} />
          <Route path="/leave-schemes"    element={<LeaveSchemes />} />
          <Route path="/org"              element={<OrgChart />} />
          <Route path="/retention"        element={<Retention />} />
          <Route path="/onboarding"       element={<Onboarding />} />
          <Route path="/salary"           element={<Salary />} />
          <Route path="/salary-revision"  element={<SalaryRevision />} />
          <Route path="/statutory"        element={<Statutory />} />
          <Route path="/advances"         element={<Advances />} />
          <Route path="/expenses"         element={<HRExpenses />} />
          <Route path="/overtime"         element={<Overtime />} />
          <Route path="/performance"      element={<Performance />} />
          <Route path="/bulletins"        element={<Bulletins />} />
          <Route path="/helpdesk"         element={<Helpdesk />} />
          <Route path="/assets"           element={<Assets />} />
          <Route path="/letters"          element={<Letters />} />
          <Route path="/reports"          element={<ReportBuilder />} />
          <Route path="/navos"            element={<Navos />} />
          <Route path="/my-tasks"         element={<ModuleMyTasks />} />
          <Route path="/task-tracker"     element={<ModuleTaskTracker />} />
        </Routes>
      </div>
    </div>
  )
}
