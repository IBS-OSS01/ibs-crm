import React from 'react'
import { useNavigate, useLocation, Routes, Route, Navigate } from 'react-router-dom'
import Quotations from './pages/Quotations.jsx'
import Pricing from './pages/Pricing.jsx'

const TABS = [
  { label: 'Projects', path: '/quotations/projects' },
  { label: 'Services', path: '/quotations/services' },
  { label: 'Pricing', path: '/quotations/pricing' },
]

export default function QuotationsApp() {
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <div className="h-full overflow-auto bg-slate-50 flex flex-col">
      <div className="flex flex-wrap gap-1 px-4 pt-3 bg-white border-b border-slate-200 flex-shrink-0">
        {TABS.map(t => (
          <button key={t.path} onClick={() => navigate(t.path)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px whitespace-nowrap transition ${
              location.pathname.startsWith(t.path) ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="app-main flex-1 overflow-auto">
        <Routes>
          <Route path="/" element={<Navigate to="/quotations/projects" replace />} />
          <Route path="/projects" element={<Quotations quoteType="project" />} />
          <Route path="/services" element={<Quotations quoteType="service" />} />
          <Route path="/pricing" element={<Pricing />} />
        </Routes>
      </div>
    </div>
  )
}
