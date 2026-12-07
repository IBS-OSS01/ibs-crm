// Builds a generic NEFT/RTGS bulk-payment CSV for salary payouts. Column set matches what most Indian banks'
// corporate net-banking "bulk upload" screens expect (beneficiary name, account, IFSC, amount, narration) —
// exact templates vary bank to bank, so this is a universal base the finance team pastes into whichever
// template their bank wants, rather than a bank-specific proprietary format.
export function eligibleForBankFile(emp) {
  return !!(emp?.bankAccountNo && emp?.bankIfsc) && !emp?.bankAccountUnverified
}

export function buildBankTransferRows(slips, employeesById) {
  const rows = [['Employee Code', 'Beneficiary Name', 'Bank Name', 'Account Number', 'IFSC', 'Amount', 'Narration']]
  slips.forEach(slip => {
    const emp = employeesById[slip.employeeId] || {}
    rows.push([
      emp.employeeCode || emp.code || '',
      slip.employeeName || emp.name || '',
      emp.bankName || '',
      emp.bankAccountNo || '',
      (emp.bankIfsc || '').toUpperCase(),
      Number(slip.netSalary || 0).toFixed(2),
      `Salary ${slip.month}`,
    ])
  })
  return rows
}
