// HR Asset Register — issue/return tracking per employee (laptops, phones, SIMs), adapting the plain
// catalog-CRUD shape of Services > EquipmentMaster.jsx but with per-instance issue/return state.
import React, { useState, useEffect, useMemo } from 'react'
import { collection, getDocs, addDoc, updateDoc, doc, serverTimestamp } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { useAuth } from '../../../context/AuthContext'
import { isUipl } from '../utils/org.js'

const HR_STAFF = ['admin', 'hr_manager', 'general_manager']
const TYPES = ['Laptop', 'Phone', 'SIM', 'Monitor', 'Other']
const STATUS_CLS = { in_stock: 'bg-slate-100 text-slate-600', issued: 'bg-blue-100 text-blue-700', retired: 'bg-red-100 text-red-600' }
const inp = 'w-full border border-slate-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400'
const EMPTY = { type: 'Laptop', assetTag: '', make: '', model: '', serialNumber: '', remarks: '' }

export default function Assets() {
  const { user, userProfile } = useAuth()
  const isHR = HR_STAFF.includes(userProfile?.role || '')

  const [emps, setEmps] = useState([])
  const [assets, setAssets] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [issueRow, setIssueRow] = useState(null) // asset id → employee picker
  const [issueTo, setIssueTo] = useState('')
  const [search, setSearch] = useState('')
  const [err, setErr] = useState('')

  const load = async () => {
    const [empSnap, assetSnap] = await Promise.all([getDocs(collection(db, 'hr_employees')), getDocs(collection(db, 'hr_assets'))])
    const e = []; empSnap.forEach(d => { const x = { id: d.id, ...d.data() }; if (x.active !== false && isUipl(x)) e.push(x) })
    setEmps(e)
    const a = []; assetSnap.forEach(d => a.push({ id: d.id, ...d.data() }))
    a.sort((x, y) => (x.assetTag || '').localeCompare(y.assetTag || ''))
    setAssets(a)
    setLoading(false)
  }
  useEffect(() => { load() }, [])

  const myEmp = useMemo(() => emps.find(e => e.userId === user?.uid), [emps, user?.uid])
  const visible = useMemo(() => {
    let list = isHR ? assets : assets.filter(a => a.assignedToId === myEmp?.id)
    if (search) { const s = search.toLowerCase(); list = list.filter(a => [a.assetTag, a.make, a.model, a.serialNumber, a.assignedToName].some(v => String(v || '').toLowerCase().includes(s))) }
    return list
  }, [assets, isHR, myEmp, search])

  const addAsset = async () => {
    if (!form.assetTag.trim()) { setErr('Give the asset a tag/id.'); return }
    if (assets.some(a => a.assetTag.toLowerCase() === form.assetTag.trim().toLowerCase())) { setErr('That asset tag already exists.'); return }
    setErr('')
    await addDoc(collection(db, 'hr_assets'), { ...form, assetTag: form.assetTag.trim(), status: 'in_stock', assignedToId: '', assignedToName: '', history: [], createdAt: serverTimestamp() })
    setForm(EMPTY); setShowForm(false); load()
  }

  const issue = async (asset) => {
    const emp = emps.find(e => e.id === issueTo)
    if (!emp) return
    const today = new Date().toISOString().slice(0, 10)
    await updateDoc(doc(db, 'hr_assets', asset.id), {
      status: 'issued', assignedToId: emp.id, assignedToName: emp.name, issueDate: today,
      history: [...(asset.history || []), { action: 'issued', to: emp.name, date: today }],
    })
    setIssueRow(null); setIssueTo(''); load()
  }

  const returnAsset = async (asset) => {
    const today = new Date().toISOString().slice(0, 10)
    await updateDoc(doc(db, 'hr_assets', asset.id), {
      status: 'in_stock', returnDate: today,
      history: [...(asset.history || []), { action: 'returned', from: asset.assignedToName, date: today }],
      assignedToId: '', assignedToName: '',
    })
    load()
  }

  const retire = async (asset) => {
    if (!confirm(`Retire ${asset.assetTag}? It will no longer be issuable.`)) return
    await updateDoc(doc(db, 'hr_assets', asset.id), { status: 'retired' })
    load()
  }

  if (loading) return <div className="flex items-center justify-center h-40 text-slate-400">Loading…</div>

  return (
    <div className="p-4 max-w-4xl mx-auto space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-800">💻 Asset Register</h2>
          <p className="text-xs text-slate-500">{isHR ? 'Company laptops, phones &amp; SIMs — issue, return, retire' : 'Assets currently issued to you'}</p>
        </div>
        {isHR && (
          <div className="flex gap-2 items-center">
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search…" className={inp + ' w-40'} />
            <button onClick={() => { setForm(EMPTY); setShowForm(!showForm); setErr('') }} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition">
              {showForm ? '✕ Cancel' : '+ Add Asset'}
            </button>
          </div>
        )}
      </div>

      {showForm && isHR && (
        <div className="bg-white border border-blue-200 rounded-xl p-4 grid grid-cols-2 gap-2 shadow-sm">
          <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className={inp}>
            {TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <input value={form.assetTag} onChange={e => setForm({ ...form, assetTag: e.target.value })} placeholder="Asset Tag / ID *" className={inp} />
          <input value={form.make} onChange={e => setForm({ ...form, make: e.target.value })} placeholder="Make" className={inp} />
          <input value={form.model} onChange={e => setForm({ ...form, model: e.target.value })} placeholder="Model" className={inp} />
          <input value={form.serialNumber} onChange={e => setForm({ ...form, serialNumber: e.target.value })} placeholder="Serial Number" className={inp} />
          <input value={form.remarks} onChange={e => setForm({ ...form, remarks: e.target.value })} placeholder="Remarks" className={inp} />
          {err && <p className="col-span-2 text-xs text-red-600">{err}</p>}
          <button onClick={addAsset} className="col-span-2 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-xl transition">Save Asset</button>
        </div>
      )}

      {visible.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400">
          <p className="text-2xl mb-2">💻</p>
          <p className="text-sm">{isHR ? 'No assets registered yet.' : 'Nothing issued to you right now.'}</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-card border border-slate-200/70 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50/80 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-medium">Tag</th>
                <th className="px-4 py-3 text-left font-medium">Type / Make / Model</th>
                <th className="px-4 py-3 text-left font-medium">Status</th>
                <th className="px-4 py-3 text-left font-medium">Assigned To</th>
                {isHR && <th className="px-4 py-3 text-left font-medium">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map(a => (
                <tr key={a.id} className="hover:bg-slate-50 align-top">
                  <td className="px-4 py-3 font-medium text-slate-800">{a.assetTag}</td>
                  <td className="px-4 py-3 text-slate-600">{a.type} · {a.make || '—'} {a.model || ''}</td>
                  <td className="px-4 py-3"><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_CLS[a.status] || STATUS_CLS.in_stock}`}>{a.status.replace('_', ' ')}</span></td>
                  <td className="px-4 py-3 text-slate-600">{a.assignedToName || '—'}{a.issueDate && a.status === 'issued' ? <span className="text-xs text-slate-400 block">since {a.issueDate}</span> : null}</td>
                  {isHR && (
                    <td className="px-4 py-3">
                      {a.status === 'in_stock' && (
                        issueRow === a.id ? (
                          <div className="flex gap-1 items-center">
                            <select value={issueTo} onChange={e => setIssueTo(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1 text-xs">
                              <option value="">Select…</option>
                              {emps.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
                            </select>
                            <button onClick={() => issue(a)} className="text-xs text-blue-600 hover:underline">Issue</button>
                          </div>
                        ) : (
                          <div className="flex gap-3">
                            <button onClick={() => { setIssueRow(a.id); setIssueTo('') }} className="text-xs text-blue-600 hover:underline">Issue</button>
                            <button onClick={() => retire(a)} className="text-xs text-red-500 hover:underline">Retire</button>
                          </div>
                        )
                      )}
                      {a.status === 'issued' && <button onClick={() => returnAsset(a)} className="text-xs text-green-600 hover:underline">↩ Mark Returned</button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
