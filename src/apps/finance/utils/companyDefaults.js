// Company details pre-filled the first time Company Settings is opened. A customer package ships this as an empty object
// (scripts/make-customer-package.mjs), so the new company types in its own details.
export const COMPANY_DEFAULTS = {
  legalName: 'UDISHTHA INNOVATIONS PRIVATE LIMITED',
  companyId: 'U33200PN2025PTC240334',
  gstin: '27AADCU8036C1ZF',
  pan: 'AADCU8036C',
  state: 'Maharashtra',
  stateCode: '27',
  address: 'D 102, Pittie Kourtyard, Near Sundra Bai Shalla',
  city: 'Pune',
  pincode: '411014',
  phone: '9022314285',
  email: 'operations@udishtha.com',
  website: 'www.udishtha.com',
  bankName: '',
  bankAccount: '',
  ifsc: '',
  bankBranch: '',
  termsAndConditions:
    '1. Subject to Pune Jurisdiction only.\n2. Payments should be made within due period from the date of issue of this invoice as per the MSMED Act, 2006 as we are registered as a "Small Entity".',
}
