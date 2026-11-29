// Posts an approved expense claim two places at once:
//  1. Onto the employee's salary slip for its payroll month (as an extra earning, bumping net pay) — this is what
//     actually gets the money into their hands, riding on the normal salary payment.
//  2. As a Finance voucher (voucherType 'expense'), Dr <category expense account> / Cr Salary Payable (2150) —
//     without this the expense never shows up as an expense anywhere in the books, and Salary Payable wouldn't
//     reconcile once the larger (reimbursement-inflated) net pay is actually paid out.
// Requires the slip to already exist — reimbursements ride on top of the base-salary slip (HR → Salary →
// Generate Payroll), they don't create one.
//
// If that month's salary has ALREADY been paid to the employee (cash is gone), bumping net pay now would never
// actually reach them — so the claim rolls forward onto the next month's (still-due) salary instead, same as a
// bill missed before a payment run.
import { collection, getDocs, doc, updateDoc, query, where } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'
import { todayStr } from '../../finance/utils/financeConstants.js'
import { createVoucher, getBooksLockDate } from '../../finance/utils/voucherService.js'
import { EXPENSE_CATEGORY_ACCOUNTS } from './expenseCategories.js'

async function slipAlreadyPaid(slip) {
  if (slip.status === 'paid') return true
  const snap = await getDocs(collection(db, 'finance_salary_payments'))
  let paid = false
  snap.forEach(d => { if (paid) return; if ((d.data().items || []).some(i => i.slipId === slip.id)) paid = true })
  return paid
}

const nextMonthOf = (ym) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}` }

async function postExpenseVoucher(exp, { user, profile }) {
  const accountCode = EXPENSE_CATEGORY_ACCOUNTS[exp.category] || EXPENSE_CATEGORY_ACCOUNTS.Other
  const lockedUpTo = await getBooksLockDate('UIPL')
  return createVoucher({
    voucherType: 'expense', company: 'UIPL', date: todayStr(), amount: Number(exp.amount) || 0,
    expenseAccountCode: accountCode, settleAccountCode: '2150',
    ...(exp.costCentreId ? { costCentreId: exp.costCentreId } : {}),
    narration: `Expense reimbursement — ${exp.employeeName || 'employee'}: ${exp.description}`,
  }, { user, profile, lockedUpTo })
}

export async function addExpenseToSalary(exp, user, profile) {
  if (!exp.employeeId || !exp.payrollMonth) throw new Error('This claim has no linked employee or payroll month, so it cannot be posted to salary.')

  let targetMonth = exp.payrollMonth, rolledOver = false, slip = null
  for (let i = 0; i < 12; i++) {
    const snap = await getDocs(query(collection(db, 'hr_salary_slips'), where('employeeId', '==', exp.employeeId), where('month', '==', targetMonth)))
    let candidate = null
    snap.forEach(d => { if (!candidate) candidate = { id: d.id, ...d.data() } })
    if (!candidate) {
      throw new Error(rolledOver
        ? `${exp.payrollMonth}'s salary was already paid, so this rolls forward to ${targetMonth} — but there's no salary slip for ${exp.employeeName || 'this employee'} in ${targetMonth} yet. Generate payroll for that month first.`
        : `No salary slip for ${exp.employeeName || 'this employee'} in ${targetMonth} yet — generate payroll for that month first.`)
    }
    if (!(await slipAlreadyPaid(candidate))) { slip = candidate; break }
    targetMonth = nextMonthOf(targetMonth); rolledOver = true
  }
  if (!slip) throw new Error(`Could not find an unpaid salary slip for ${exp.employeeName || 'this employee'} within a year of ${exp.payrollMonth} — check payroll has been generated for the right months.`)

  const earnings = Array.isArray(slip.earnings) && slip.earnings.length ? [...slip.earnings] : [{ name: 'Basic', amount: Number(slip.baseSalary) || 0 }]
  earnings.push({ name: `Expense Reimbursement — ${exp.description}${rolledOver ? ` (claimed for ${exp.payrollMonth}, already paid)` : ''}`, amount: Number(exp.amount) || 0 })
  const netSalary = (Number(slip.netSalary) || 0) + (Number(exp.amount) || 0)
  await updateDoc(doc(db, 'hr_salary_slips', slip.id), { earnings, netSalary, updatedAt: new Date().toISOString() })

  const voucher = await postExpenseVoucher(exp, { user, profile })

  const update = {
    status: 'reimbursed', reimbursedAt: new Date().toISOString(), reimbursedBy: user.uid, reimbursedInSlipId: slip.id,
    reimbursedVoucherId: voucher.id, reimbursedVoucherNumber: voucher.voucherNumber,
    ...(rolledOver ? { reimbursedInMonth: targetMonth } : {}),
  }
  await updateDoc(doc(db, 'hr_expenses', exp.id), update)
  return { slip: { ...slip, earnings, netSalary }, update, rolledOver, targetMonth }
}
