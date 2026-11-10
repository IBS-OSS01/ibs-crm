// Keeps hr_employees.organisation in step with the login's organisation (Admin > Users), so a contractor who is an app user
// is outside HR everywhere (employee list, payroll, PF/ESIC, leave, attendance) without anyone editing the employee record too.
import { collection, getDocs, updateDoc, doc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'

export async function syncEmployeeOrg(user) {       // user: { id, email, organisation }
  const org = user.organisation || 'UIPL'
  const email = (user.email || '').toLowerCase()
  const snap = await getDocs(collection(db, 'hr_employees'))
  const jobs = []
  snap.forEach(d => {
    const e = d.data()
    const linked = (e.userId && e.userId === user.id) || (email && (e.email || '').toLowerCase() === email)
    if (linked && (e.organisation || 'UIPL') !== org) jobs.push(updateDoc(doc(db, 'hr_employees', d.id), { organisation: org, updatedAt: new Date().toISOString() }))
  })
  await Promise.all(jobs)
  return jobs.length
}
