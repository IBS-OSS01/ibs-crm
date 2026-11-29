// Self-service profile edits from My Space don't write the employee record directly — they queue a request
// that HR reviews (HR → Employees → Profile Requests). Until approved, the field keeps showing its old value
// with a "pending approval" badge; on approval the real hr_employees fields are updated; on rejection the
// request is just marked so, and the employee record never changes.
import { collection, getDocs, addDoc, doc, updateDoc, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'

const COL = 'hr_profile_change_requests'

// → the one open (pending) request for this employee, or null
export async function getPendingRequest(employeeId) {
  const snap = await getDocs(query(collection(db, COL), where('employeeId', '==', employeeId), where('status', '==', 'pending')))
  let row = null
  snap.forEach(d => { row = { id: d.id, ...d.data() } })   // at most one is kept pending at a time
  return row
}

export async function listPending() {
  const snap = await getDocs(query(collection(db, COL), where('status', '==', 'pending')))
  const out = []; snap.forEach(d => out.push({ id: d.id, ...d.data() }))
  return out.sort((a, b) => (a.requestedAt || '').localeCompare(b.requestedAt || ''))
}

// fields: { fieldKey: { label, old, new } } — only the ones that actually changed
export async function submitChangeRequest({ employeeId, employeeName, fields, user }) {
  return addDoc(collection(db, COL), {
    employeeId, employeeName, fields, status: 'pending',
    requestedAt: new Date().toISOString(), requestedBy: user?.uid || '',
  })
}

export async function approveRequest(req, { user, profile }) {
  const patch = Object.fromEntries(Object.entries(req.fields).map(([k, v]) => [k, v.new]))
  await updateDoc(doc(db, 'hr_employees', req.employeeId), { ...patch, updatedAt: new Date().toISOString(), updatedBy: user.uid })
  await updateDoc(doc(db, COL, req.id), {
    status: 'approved', reviewedAt: new Date().toISOString(), reviewedBy: user.uid, reviewedByName: profile?.name || user.email || '',
  })
}

export async function rejectRequest(req, { user, profile }, note) {
  await updateDoc(doc(db, COL, req.id), {
    status: 'rejected', reviewNote: note || '', reviewedAt: new Date().toISOString(), reviewedBy: user.uid, reviewedByName: profile?.name || user.email || '',
  })
}
