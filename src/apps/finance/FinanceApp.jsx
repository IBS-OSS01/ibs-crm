import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Routes, Route, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { clearDataCache, dataCacheInfo, getCollectionCached, setDoc, updateDoc, doc } from '../../lib/cachedFirestore'
import { db } from '../../lib/firebase-config'
import { useFinancePerms } from './components/FinanceUI.jsx'
import { projectCentreWork } from './utils/projectPnl.js'
import FinanceDashboard from './pages/FinanceDashboard.jsx'
import ProjectCosts from './pages/ProjectCosts.jsx'
import CompanySettings from './pages/CompanySettings.jsx'
import Vendors from './pages/Vendors.jsx'
import HsnCodes from './pages/HsnCodes.jsx'
import Invoices from './pages/Invoices.jsx'
import ChartOfAccounts from './pages/ChartOfAccounts.jsx'
import JournalEntries from './pages/JournalEntries.jsx'
import TrialBalance from './pages/TrialBalance.jsx'
import GeneralLedger from './pages/GeneralLedger.jsx'
import BalanceSheet from './pages/BalanceSheet.jsx'
import BankAccounts from './pages/BankAccounts.jsx'
import GstFiling from './pages/GstFiling.jsx'
import Vouchers from './pages/Vouchers.jsx'
import Expenses from './pages/Expenses.jsx'
import { invalidateFinanceCache } from './hooks/useFinanceData.js'
import { NAV_GROUPS, allNavItems } from './navConfig.js'
import { recordVisit } from './utils/reportsCatalog.js'
import { CommandPalette, QuickAddSheet } from './components/NavOverlays.jsx'
import Parties from './pages/Parties.jsx'
import GstReturns from './pages/GstReturns.jsx'
import StockItems from './pages/StockItems.jsx'
import TdsCompliance from './pages/TdsCompliance.jsx'
import Statements from './pages/Statements.jsx'
import CostCentres from './pages/CostCentres.jsx'
import Budgets from './pages/Budgets.jsx'
import ProjectPnl from './pages/ProjectPnl.jsx'
import BankRecon from './pages/BankRecon.jsx'
import BankingOverview from './pages/BankingOverview.jsx'
import AuditTrail from './pages/AuditTrail.jsx'
import DataExport from './pages/DataExport.jsx'
import Analysis from './pages/Analysis.jsx'
import EInvoice from './pages/EInvoice.jsx'
import FxRates from './pages/FxRates.jsx'
import Payroll from './pages/Payroll.jsx'
import ReportsHub from './pages/ReportsHub.jsx'
import StockReports from './pages/StockReports.jsx'
import DayBook from './pages/DayBook.jsx'
import LedgerStatement from './pages/LedgerStatement.jsx'
import Outstanding from './pages/Outstanding.jsx'
import CashBankBook from './pages/CashBankBook.jsx'
import Registers from './pages/Registers.jsx'
import ModuleMyTasks from '../../components/tasks/ModuleMyTasks.jsx'
import ModuleTaskTracker from '../../components/tasks/ModuleTaskTracker.jsx'

const ICONS = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  items: 'M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8',
  inventory: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5',
  sales: 'M3 4h2l2.4 11h10.2l2-8H6M9 20a1 1 0 100-2 1 1 0 000 2zM17 20a1 1 0 100-2 1 1 0 000 2z',
  purchases: 'M6 7h12l1 13H5L6 7zM9 7a3 3 0 016 0',
  banking: 'M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18',
  compliance: 'M6 3h9l4 4v14H6V3zM14 3v5h5M9 14l2 2 4-4',
  accountant: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  reports: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  documents: 'M3 6a2 2 0 012-2h4l2 2h8a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V6z',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
}
const NavIcon = ({ id }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[id] || ICONS.documents} /></svg>
)

const MANAGER_ROLES = ['admin','sales_manager','sales_director','project_manager','service_manager','solution_manager']

// The app keeps what it has read from Firebase (so pages open instantly and the free daily read quota lasts). Changes made by
// someone else, or from another device, appear after a few hours — or right away when this is pressed.
function RefreshData({ compact }) {
  const [busy, setBusy] = useState(false)
  const t = dataCacheInfo().oldest
  const when = t ? new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ''
  const go = async () => {
    if (!window.confirm('Re-read all the finance data from the server now?\n\nThis uses a few thousand of the free daily Firebase reads. Your own saves already show up without this — use it only to pick up changes made by someone else or from another device.')) return
    setBusy(true); await clearDataCache(); window.location.reload()
  }
  return (
    <button onClick={go} disabled={busy} title={`Data last read from the server at ${when || 'this session'} — click to re-read everything`}
      className={compact ? 'p-1.5 rounded-lg bg-slate-100 text-slate-600 text-sm' : 'h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-500 text-xs flex items-center gap-1'} aria-label="Refresh data">
      <span className={busy ? 'animate-spin inline-block' : ''}>↻</span>{!compact && <span className="hidden xl:inline">{when ? `Data ${when}` : 'Refresh'}</span>}
    </button>
  )
}

export default function FinanceApp() {
  const location = useLocation()
  const navigate = useNavigate()
  const { userProfile } = useAuth()
  const isManager = MANAGER_ROLES.includes(userProfile?.role || '')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const { canWrite } = useFinancePerms()

  // every project of the Projects register gets its own cost centre (id proj_<projectId>) so it can be chosen on bills, payments, invoices and journals
  useEffect(() => {
    if (!canWrite) return
    let alive = true
    ;(async () => {
      try {
        const [projects, centres] = await Promise.all([getCollectionCached('projects'), getCollectionCached('finance_cost_centres')])
        const work = projectCentreWork(projects, centres)
        for (const w of work) { if (!alive) return; w.isNew ? await setDoc(doc(db, 'finance_cost_centres', w.id), w.data, { merge: true }) : await updateDoc(doc(db, 'finance_cost_centres', w.id), w.data) }
        if (work.length) invalidateFinanceCache()
      } catch (e) { console.warn('project cost centres:', e.message) }
    })()
    return () => { alive = false }
  }, [canWrite])

  // Some pages write straight to Firestore without telling the shared report cache. When you leave
  // one of them, drop the cache so the next report reads the new data.
  const prevPath = useRef(location.pathname)
  // layout effect: must run before the new page's own data-loading effect, or it would read the stale cache first
  useLayoutEffect(() => {
    if (/^\/finance\/(invoices|journal|vendors|banking|settings|hsn|accounts|projectcosts)/.test(prevPath.current)) invalidateFinanceCache()
    prevPath.current = location.pathname
    recordVisit(location.pathname)                 // feeds “last visited” in the Reports Center
  }, [location.pathname])

  const here = location.pathname + location.search
  const claimed = allNavItems().find(it => it.path.includes('?') && here.startsWith(it.path))   // e.g. /finance/invoices?tab=orders
  const isActive = (path) => {
    const base = path.split('?')[0]
    if (path.includes('?')) return here.startsWith(path)
    if (claimed && claimed.path.split('?')[0] === base) return false
    return base === '/finance' ? (location.pathname === '/finance' || location.pathname === '/finance/') : location.pathname.startsWith(base)
  }
  const activeGroupId = NAV_GROUPS.find(g => g.items.some(it => isActive(it.path)))?.id || 'home'
  const activeGroup = NAV_GROUPS.find(g => g.id === activeGroupId) || NAV_GROUPS[0]
  const currentLabel = NAV_GROUPS.flatMap(g => g.items).find(it => isActive(it.path))?.label || 'Finance'

  const go = (path) => navigate(path)

  // Ctrl/Cmd+K opens search from anywhere in Finance (typing "/" does too, unless you are in a field).
  useEffect(() => {
    const onKey = (e) => {
      const el = document.activeElement
      const inField = /INPUT|TEXTAREA|SELECT/.test(el?.tagName || '') || el?.isContentEditable
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(o => !o) }
      else if (e.key === '/' && !inField && !e.ctrlKey && !e.metaKey) { e.preventDefault(); setPaletteOpen(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="h-full flex flex-col overflow-hidden bg-slate-50">
      {/* Utility bar: search, refresh, quick-add — the same on every screen size */}
      <div className="flex items-center gap-2 bg-white border-b border-slate-200 px-3 sm:px-4 py-2 flex-shrink-0">
        <button onClick={() => setPaletteOpen(true)} className="flex items-center gap-2 flex-1 max-w-md px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200/70 text-slate-500 text-sm transition">
          <span>🔍</span><span className="flex-1 text-left truncate">Search in Finance</span><kbd className="hidden sm:inline text-[10px] border border-slate-300 rounded px-1">/</kbd>
        </button>
        <span className="hidden lg:inline text-xs text-slate-500 truncate">{currentLabel}</span>
        <RefreshData compact />
        <button onClick={() => setAddOpen(true)} className="w-8 h-8 flex-shrink-0 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xl leading-none flex items-center justify-center shadow-sm" aria-label="New" title="Create new">＋</button>
      </div>

      {/* Group tabs — horizontal, wraps at any width instead of a hamburger + sidebar overlay */}
      <div className="flex flex-wrap gap-1 px-3 sm:px-4 pt-2 bg-white border-b border-slate-200 flex-shrink-0">
        {NAV_GROUPS.map(g => (
          <button key={g.id} onClick={() => go(g.items[0].path)}
            className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${
              g.id === activeGroup.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            <NavIcon id={g.id} />{g.label}
          </button>
        ))}
        <button onClick={() => go('/finance/my-tasks')}
          className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${
            isActive('/finance/my-tasks') ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}>✅ My tasks</button>
        {isManager && (
          <button onClick={() => go('/finance/task-tracker')}
            className={`flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${
              isActive('/finance/task-tracker') ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>📊 Task tracker</button>
        )}
      </div>

      {/* Pages within the active group */}
      {activeGroup.items.length > 1 && (
        <div className="flex flex-wrap gap-2 px-3 sm:px-4 py-2 bg-slate-100 border-b border-slate-200 flex-shrink-0">
          {activeGroup.items.map(it => (
            <button key={it.path} onClick={() => go(it.path)}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap flex items-center gap-1 transition ${
                isActive(it.path) ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}>
              <span>{it.icon}</span>{it.label}
            </button>
          ))}
        </div>
      )}

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onGo={go} />
      <QuickAddSheet open={addOpen} onClose={() => setAddOpen(false)} onGo={go} />

      <main className="app-main flex-1 overflow-auto">
        <Routes>
          <Route path="/"             element={<FinanceDashboard />} />
          <Route path="/invoices"     element={<Invoices />} />
          <Route path="/projectcosts" element={<ProjectCosts />} />
          <Route path="/vendors"      element={<Vendors />} />
          <Route path="/hsn"          element={<HsnCodes />} />
          <Route path="/settings"     element={<CompanySettings />} />
          <Route path="/accounts"       element={<ChartOfAccounts />} />
          <Route path="/journal"        element={<JournalEntries />} />
          <Route path="/trial-balance"  element={<TrialBalance />} />
          <Route path="/gl"             element={<GeneralLedger />} />
          <Route path="/balance-sheet"  element={<BalanceSheet />} />
          <Route path="/banking"        element={<BankAccounts />} />
          <Route path="/gst-filing"     element={<GstFiling />} />
          <Route path="/payroll/:tab"   element={<Payroll />} />
          <Route path="/fx/:tab"        element={<FxRates />} />
          <Route path="/einvoice"        element={<EInvoice />} />
          <Route path="/reports"         element={<ReportsHub />} />
          <Route path="/statements/:tab" element={<Statements />} />
          <Route path="/analysis/:tab"   element={<Analysis />} />
          <Route path="/cost-centres"    element={<CostCentres />} />
          <Route path="/budgets"         element={<Budgets />} />
          <Route path="/project-pnl"     element={<ProjectPnl />} />
          <Route path="/bank-recon"      element={<BankRecon />} />
          <Route path="/bank-overview"   element={<BankingOverview />} />
          <Route path="/audit"           element={<AuditTrail />} />
          <Route path="/export"          element={<DataExport />} />
          <Route path="/tds/:tab"        element={<TdsCompliance />} />
          <Route path="/stock-items"     element={<StockItems />} />
          <Route path="/stock/:tab"      element={<StockReports />} />
          <Route path="/gst/:tab"        element={<GstReturns />} />
          <Route path="/expenses"        element={<Expenses />} />
          <Route path="/vouchers/:type"  element={<Vouchers />} />
          <Route path="/parties"         element={<Parties />} />
          <Route path="/daybook"         element={<DayBook />} />
          <Route path="/ledger"          element={<LedgerStatement />} />
          <Route path="/cashbank"        element={<CashBankBook />} />
          <Route path="/outstanding/:kind" element={<Outstanding />} />
          <Route path="/registers/:type" element={<Registers />} />
          <Route path="/my-tasks"     element={<ModuleMyTasks />} />
          <Route path="/task-tracker" element={<ModuleTaskTracker />} />
        </Routes>
      </main>
    </div>
  )
}
