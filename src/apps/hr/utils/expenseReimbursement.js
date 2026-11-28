// Posts an approved expense claim's amount onto the employee's salary slip for its payroll month (increases net
// pay), then marks the claim reimbursed with a link back to the slip. Requires the slip to already exist —
// reimbursements ride on top of the base-salary slip (HR → Salary → Generate Payroll), they don't create one.
import { collection, getDocs, doc, updateDoc, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'

export async function addExpenseToSalary(exp, user) {
  if (!exp.employeeId || !exp.payrollMonth) throw new Error('This claim has no linked employee or payroll month, so it cannot be posted to salary.')
  const snap = await getDocs(query(collection(db, 'hr_salary_slips'), where('employeeId', '==', exp.employeeId), where('month', '==', exp.payrollMonth)))
  let slip = null
  snap.forEach(d => { if (!slip) slip = { id: d.id, ...d.data() } })
  if (!slip) throw new Error(`No salary slip for ${exp.employeeName || 'this employee'} in ${exp.payrollMonth} yet — generate payroll for that month first.`)
  const earnings = Array.isArray(slip.earnings) && slip.earnings.length ? [...slip.earnings] : [{ name: 'Basic', amount: Number(slip.baseSalary) || 0 }]
  earnings.push({ name: `Expense Reimbursement — ${exp.description}`, amount: Number(exp.amount) || 0 })
  const netSalary = (Number(slip.netSalary) || 0) + (Number(exp.amount) || 0)
  await updateDoc(doc(db, 'hr_salary_slips', slip.id), { earnings, netSalary, updatedAt: new Date().toISOString() })
  const update = { status: 'reimbursed', reimbursedAt: new Date().toISOString(), reimbursedBy: user.uid, reimbursedInSlipId: slip.id }
  await updateDoc(doc(db, 'hr_expenses', exp.id), update)
  return { slip: { ...slip, earnings, netSalary }, update }
}
