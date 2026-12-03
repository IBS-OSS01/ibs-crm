import React from 'react'
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import ServicesDashboard from './pages/ServicesDashboard.jsx'
import StockLevels from './pages/StockLevels.jsx'
import ConsumptionRequests from './pages/ConsumptionRequests.jsx'
import NewConsumptionRequest from './pages/NewConsumptionRequest.jsx'
import SpareRequests from './pages/SpareRequests.jsx'
import NewSpareRequest from './pages/NewSpareRequest.jsx'
import ReorderConsolidation from './pages/ReorderConsolidation.jsx'
import StockTransfer from './pages/StockTransfer.jsx'
import ReceiveStock from './pages/ReceiveStock.jsx'
import ItemsCatalog from './pages/ItemsCatalog.jsx'
import EquipmentMaster from './pages/EquipmentMaster.jsx'
import Locations from './pages/Locations.jsx'
import StockAdjustment from './pages/StockAdjustment.jsx'
import ServiceSites from './pages/ServiceSites.jsx'
import ModuleMyTasks from '../../components/tasks/ModuleMyTasks.jsx'
import ModuleTaskTracker from '../../components/tasks/ModuleTaskTracker.jsx'
import TeamAttendance from '../hr/pages/TeamAttendance.jsx'

const MANAGER_ROLES = ['admin', 'sales_manager', 'sales_director', 'project_manager', 'service_manager', 'solution_manager']

// HR-style horizontal tab navigation (group tabs on top, that group's pages on a second row) — the same
// treatment already used by the HR module, which wraps cleanly on a phone instead of needing a hamburger
// menu and a full-screen sidebar overlay. Every existing page keeps its exact same route path.
const NAV_GROUPS = [
  { label: 'Dashboard', items: [
    { label: 'Dashboard', icon: '📊', path: '/services', exact: true },
  ]},
  { label: 'Inventory', items: [
    { label: 'Stock Levels',     icon: '📦', path: '/services/stock-levels' },
    { label: 'Items Catalog',    icon: '🗂️', path: '/services/items' },
    { label: 'Equipment Master', icon: '⚙️', path: '/services/equipment' },
    { label: 'Warehouses',       icon: '🏭', path: '/services/locations' },
    { label: 'Stock Adjustment', icon: '⚖️', path: '/services/adjustment' },
    { label: 'Stock Transfer',   icon: '🔀', path: '/services/transfer' },
    { label: 'Receive Stock',    icon: '📥', path: '/services/receive' },
    { label: 'Reorder',          icon: '📋', path: '/services/reorder' },
    { label: 'Consumption',      icon: '🔄', path: '/services/consumption' },
  ]},
  { label: 'Service Requests', items: [
    { label: 'Requests (Tickets)', icon: '🎫', path: '/services/spare' },
  ]},
  { label: 'Service Sites', items: [
    { label: 'Sites', icon: '📍', path: '/services/sites' },
  ]},
  { label: 'Team', items: [
    // Reuses the HR module's own Team Attendance page — it already shows only the people who report to you
    // (full company view is HR/admin only), so a service manager with no HR module access can still see and
    // mark attendance for their own reporting team without being given the rest of HR.
    { label: 'Team Attendance', icon: '🕒', path: '/services/team-attendance' },
  ]},
  { label: 'Tasks', items: [
    { label: 'My Tasks',     icon: '✅', path: '/services/my-tasks' },
    { label: 'Task Tracker', icon: '📊', path: '/services/task-tracker', roles: MANAGER_ROLES },
  ]},
]

export default function ServicesApp() {
  const navigate = useNavigate()
  const location = useLocation()
  const { userProfile } = useAuth()
  const userRole = userProfile?.role || ''

  const filteredGroups = NAV_GROUPS.map(g => ({
    ...g,
    items: g.items.filter(it => !it.roles || it.roles.includes(userRole)),
  })).filter(g => g.items.length > 0)

  const isActive = (item) =>
    item.exact ? (location.pathname === item.path || location.pathname === item.path + '/') : location.pathname.startsWith(item.path)

  const activeGroup = filteredGroups.find(g => g.items.some(isActive)) || filteredGroups[0]

  const go = (path) => navigate(path)

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">
      <div className="flex flex-wrap gap-1 px-3 sm:px-4 pt-3 bg-white border-b border-slate-200 flex-shrink-0">
        {filteredGroups.map(g => (
          <button key={g.label} onClick={() => go(g.items[0].path)}
            className={`px-3 sm:px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${
              g === activeGroup ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            {g.label}
          </button>
        ))}
      </div>
      {activeGroup?.items.length > 1 && (
        <div className="flex flex-wrap gap-2 px-3 sm:px-4 py-2 bg-slate-100 border-b border-slate-200 flex-shrink-0">
          {activeGroup.items.map(it => (
            <button key={it.path} onClick={() => go(it.path)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap flex items-center gap-1 transition ${
                isActive(it) ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}>
              <span>{it.icon}</span>{it.label}
            </button>
          ))}
        </div>
      )}

      <main className="app-main flex-1 overflow-auto">
        <Routes>
          <Route path="/"            element={<ServicesDashboard />} />
          <Route path="/stock-levels" element={<StockLevels />} />
          <Route path="/consumption" element={<ConsumptionRequests />} />
          <Route path="/consumption/new" element={<NewConsumptionRequest />} />
          <Route path="/spare"       element={<SpareRequests />} />
          <Route path="/spare/new"   element={<NewSpareRequest />} />
          <Route path="/reorder"     element={<ReorderConsolidation />} />
          <Route path="/transfer"    element={<StockTransfer />} />
          <Route path="/receive"     element={<ReceiveStock />} />
          <Route path="/sites"       element={<ServiceSites />} />
          <Route path="/items"        element={<ItemsCatalog />} />
          <Route path="/equipment"    element={<EquipmentMaster />} />
          <Route path="/locations"    element={<Locations />} />
          <Route path="/adjustment"   element={<StockAdjustment />} />
          <Route path="/team-attendance" element={<TeamAttendance />} />
          <Route path="/my-tasks"     element={<ModuleMyTasks />} />
          <Route path="/task-tracker" element={<ModuleTaskTracker />} />
        </Routes>
      </main>
    </div>
  )
}
