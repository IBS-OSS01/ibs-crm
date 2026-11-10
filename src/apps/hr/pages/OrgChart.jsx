/**
 * Organisation structure: reporting lines from the "Reporting manager" on each employee record (managerUserId -> the manager's login),
 * plus a department view. Anyone signed in to HR can see names and designations; no pay or personal data is shown.
 */
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { isUipl } from '../utils/org.js'

export function buildTree(emps) {
  const byUser = new Map(emps.filter(e => e.userId).map(e => [e.userId, e]))
  const kids = new Map(); const roots = []
  for (const e of emps) {
    const m = e.managerUserId ? byUser.get(e.managerUserId) : null
    if (m && m.id !== e.id) { if (!kids.has(m.id)) kids.set(m.id, []); kids.get(m.id).push(e) } else roots.push(e)
  }
  // a reporting loop (A reports to B, B to A) would hide both people from the roots: surface anyone not reachable
  const seen = new Set(); const walk = (e) => { if (seen.has(e.id)) return; seen.add(e.id); (kids.get(e.id) || []).forEach(walk) }
  roots.forEach(walk)
  const loops = emps.filter(e => !seen.has(e.id))
  return { roots, kids, loops }
}

function Node({ e, kids, depth, seen }) {
  if (seen.has(e.id)) return null
  seen.add(e.id)
  const k = kids.get(e.id) || []
  return (
    <div className={depth ? 'ml-5 border-l border-slate-200 pl-3' : ''}>
      <div className="py-1.5 text-sm"><b className="text-slate-800">{e.name}</b> <span className="text-slate-500">{e.designation || ''}{e.department ? ` · ${e.department}` : ''}</span>{k.length > 0 && <span className="ml-2 text-xs text-blue-600">{k.length} direct report{k.length > 1 ? 's' : ''}</span>}</div>
      {k.map(c => <Node key={c.id} e={c} kids={kids} depth={depth + 1} seen={seen} />)}
    </div>
  )
}

export default function OrgChart() {
  const [emps, setEmps] = useState(null)
  const [tab, setTab] = useState('lines')
  const [err, setErr] = useState('')
  useEffect(() => {
    getDocs(collection(db, 'hr_employees')).then(s => { const l = []; s.forEach(d => l.push({ id: d.id, ...d.data() })); setEmps(l.filter(e => e.active !== false && isUipl(e)).sort((a, b) => (a.name || '').localeCompare(b.name || ''))) }).catch(e => setErr(e.message || 'Could not load'))
  }, [])
  const tree = useMemo(() => emps ? buildTree(emps) : null, [emps])
  const depts = useMemo(() => { const m = {}; (emps || []).forEach(e => { (m[e.department || 'No department'] ||= []).push(e) }); return Object.entries(m).sort((a, b) => a[0].localeCompare(b[0])) }, [emps])
  if (!emps) return <div className="p-6 text-sm text-slate-500">{err || 'Loading…'}</div>
  const seen = new Set()
  const unlinked = emps.filter(e => !e.managerUserId).length
  return (
    <div className="p-4 max-w-4xl mx-auto space-y-3">
      <h2 className="text-lg font-bold text-slate-800">🏢 Organisation structure</h2>
      <div className="flex gap-2">{[['lines', 'Reporting lines'], ['dept', 'Departments']].map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-4 py-1.5 rounded-full text-sm ${tab === k ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{l}</button>)}</div>
      {tab === 'lines' && (<>
        {unlinked > 0 && <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs">{unlinked} employee(s) have no reporting manager set, so they appear at the top level. Set it on the employee record (Reporting manager).</div>}
        {tree.loops.length > 0 && <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs">Reporting loop: {tree.loops.map(e => e.name).join(', ')} report to each other. Fix the Reporting manager on one of them.</div>}
        <div className="bg-white rounded-2xl border border-slate-200 p-4">{tree.roots.map(r => <Node key={r.id} e={r} kids={tree.kids} depth={0} seen={seen} />)}
          {tree.loops.map(r => <Node key={r.id} e={r} kids={tree.kids} depth={0} seen={seen} />)}</div>
      </>)}
      {tab === 'dept' && depts.map(([d, l]) => (
        <div key={d} className="bg-white rounded-2xl border border-slate-200 p-4"><div className="font-semibold text-slate-800 mb-1">{d} <span className="text-xs text-slate-400">{l.length}</span></div>
          <div className="text-sm text-slate-600 grid sm:grid-cols-2 gap-x-4">{l.map(e => <div key={e.id}>{e.name} <span className="text-xs text-slate-400">{e.designation || ''}</span></div>)}</div></div>))}
    </div>
  )
}
