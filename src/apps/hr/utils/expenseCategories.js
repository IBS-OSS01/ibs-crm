export const EXPENSE_CATEGORIES = ['Travel', 'Food & Meals', 'Accommodation', 'Client Entertainment', 'Fuel', 'Stationery', 'Courier', 'Other']

// Which GL expense account a reimbursed claim's category books to (see expenseReimbursement.js).
export const EXPENSE_CATEGORY_ACCOUNTS = {
  'Travel': '5125',              // Travel & Conveyance
  'Food & Meals': '5126',        // Staff Meals & Refreshments
  'Accommodation': '5127',       // Accommodation (Business Travel)
  'Client Entertainment': '5128',
  'Fuel': '5129',                // Fuel & Vehicle Running
  'Stationery': '5141',          // Stationery & Printing
  'Courier': '5142',             // Courier & Postage
  'Other': '5900',               // Miscellaneous Expenses
}
