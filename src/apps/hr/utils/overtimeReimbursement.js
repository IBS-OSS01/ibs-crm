// Posts an approved overtime claim two places at once, the same way an expense claim is reimbursed
// (see expenseReimbursement.js):
//  1. Onto the employee's salary slip for the claim's payroll month, as an extra earning.
//  2. As a Finance voucher, Dr Salaries & Wages (5110) / Cr Salary Payable (2150) — overtime is salary cost,
//     booked the same way the base salary itself is.
// Requires the slip to already exist (HR -> Salary -> Generate Payroll); if that month's salary is already
// paid, the claim rolls forward onto the next month's slip instead.
import { collection, getDocs, doc, updateDoc, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { todayStr } from '../../finance/utils/financeConstants.js'
import { createVoucher, getBooksLockDate } from '../../finance/utils/voucherService.js'

async function slipAlreadyPaid(slip) {
  if (slip.status === 'paid') return true
  const snap = await getDocs(collection(db, 'finance_salary_payments'))
  let paid = false
  snap.forEach(d => { if (paid) return; if ((d.data().items || []).some(i => i.slipId === slip.id)) paid = true })
  return paid
}

const nextMonthOf = (ym) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}` }

async function postOvertimeVoucher(claim, { user, profile }) {
  const lockedUpTo = await getBooksLockDate('UIPL')
  return createVoucher({
    voucherType: 'expense', company: 'UIPL', date: todayStr(), amount: Number(claim.amount) || 0,
    expenseAccountCode: '5110', settleAccountCode: '2150',
    narration: `Overtime pay — ${claim.employeeName || 'employee'}: ${(claim.hours || 0).toFixed(1)}h @ ₹${claim.rate}/hr x${claim.multiplier || 2} for ${claim.month}`,
  }, { user, profile, lockedUpTo })
}

export async function addOvertimeToSalary(claim, user, profile) {
  if (!claim.employeeId || !claim.month) throw new Error('This claim has no linked employee or month, so it cannot be posted to salary.')

  let targetMonth = claim.month, rolledOver = false, slip = null
  for (let i = 0; i < 12; i++) {
    const snap = await getDocs(query(collection(db, 'hr_salary_slips'), where('employeeId', '==', claim.employeeId), where('month', '==', targetMonth)))
    let candidate = null
    snap.forEach(d => { if (!candidate) candidate = { id: d.id, ...d.data() } })
    if (!candidate) {
      throw new Error(rolledOver
        ? `${claim.month}'s salary was already paid, so this rolls forward to ${targetMonth} — but there's no salary slip for ${claim.employeeName || 'this employee'} in ${targetMonth} yet. Generate payroll for that month first.`
        : `No salary slip for ${claim.employeeName || 'this employee'} in ${targetMonth} yet — generate payroll for that month first.`)
    }
    if (!(await slipAlreadyPaid(candidate))) { slip = candidate; break }
    targetMonth = nextMonthOf(targetMonth); rolledOver = true
  }
  if (!slip) throw new Error(`Could not find an unpaid salary slip for ${claim.employeeName || 'this employee'} within a year of ${claim.month} — check payroll has been generated for the right months.`)

  const earnings = Array.isArray(slip.earnings) && slip.earnings.length ? [...slip.earnings] : [{ name: 'Basic', amount: Number(slip.baseSalary) || 0 }]
  earnings.push({ name: `Overtime — ${(claim.hours || 0).toFixed(1)}h @ 2x${rolledOver ? ` (earned in ${claim.month}, already paid)` : ''}`, amount: Number(claim.amount) || 0 })
  const netSalary = (Number(slip.netSalary) || 0) + (Number(claim.amount) || 0)
  await updateDoc(doc(db, 'hr_salary_slips', slip.id), { earnings, netSalary, updatedAt: new Date().toISOString() })

  const voucher = await postOvertimeVoucher(claim, { user, profile })

  const update = {
    status: 'reimbursed', reimbursedAt: new Date().toISOString(), reimbursedBy: user.uid, reimbursedInSlipId: slip.id,
    reimbursedVoucherId: voucher.id, reimbursedVoucherNumber: voucher.voucherNumber,
    ...(rolledOver ? { reimbursedInMonth: targetMonth } : {}),
  }
  await updateDoc(doc(db, 'hr_overtime_claims', claim.id), update)
  return { slip: { ...slip, earnings, netSalary }, update, rolledOver, targetMonth }
}
