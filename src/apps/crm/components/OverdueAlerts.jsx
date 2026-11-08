import React, { useMemo, useState } from 'react'
import { useAuth } from '../../../context/AuthContext'
import { alertsForUser, isManagerRole, daysToEnd, getEndDate, todayStr } from '../utils/pipelineConfig.js'

// "Update the closing date" alert. Tender mode only (the standard pipeline is left exactly as it was).
//  • a salesperson sees the open deals they are on whose end date has passed;
//  • managers (sales manager, sales director, admin) see every such deal across the team, with the person responsible.
// Shown on the Pipeline page and the CRM dashboard.
export default function OverdueAlerts({ deals, mode, onUpdateDates }) {
  const { user, userProfile } = useAuth()
  const [open, setOpen] = useState(true)
  const role = userProfile?.role || ''
  const manager = isManagerRole(role)

  const list = useMemo(
    () => (mode === 'tender' ? alertsForUser({ deals, userId: user?.uid || '', role, today: todayStr() }) : []),
    [deals, mode, user?.uid, role]
  )
  if (!list.length) return null

  return (
    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm flex-shrink-0">
      <button type="button" onClick={() => setOpen(o => !o)} className="w-full flex items-center justify-between text-left">
        <span className="font-bold text-red-700">
          ⚠ {list.length} {list.length > 1 ? 'opportunities have' : 'opportunity has'} passed {list.length > 1 ? 'their' : 'its'} end date and {list.length > 1 ? 'are' : 'is'} still open
          {manager ? ' — salespeople have not updated them' : ' — please update the dates'}
        </span>
        <span className="text-red-400 text-xs ml-2">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="mt-2 bg-white rounded-lg border border-red-200/70 divide-y divide-red-100 max-h-56 overflow-y-auto">
          {list.map(d => (
            <div key={d.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-800 truncate">{d.title || '(untitled)'}</p>
                <p className="text-xs text-slate-500">
                  Ended {getEndDate(d)} · <span className="text-red-600 font-semibold">{-daysToEnd(d)}d overdue</span>
                  {manager && (d.salesManagerName || d.assignedToName) ? ` · ${d.salesManagerName || d.assignedToName}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => onUpdateDates(d)}
                className="text-xs px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium flex-shrink-0">
                Update dates
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
