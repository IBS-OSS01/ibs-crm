// DPDP Act 2023 employee privacy notice. This is a starting template: the company's lawyer should review it, then an admin edits it
// in HR > Privacy & Compliance > Privacy. Saving a changed notice raises `version`, which asks every employee to accept again.
import { doc, getDoc } from '../../../lib/cachedFirestore'
import { db } from '../../../lib/firebase-config'

export const DEFAULT_NOTICE = {
  version: 1,
  company: 'the Company',
  grievance: { name: '', email: '', phone: '' },
  sections: [
    { h: 'Why we hold your data', p: 'We collect and use your personal data to employ you and run the business: to onboard you, mark attendance and leave, pay salary, deduct and deposit PF, ESI, professional tax and income tax, give you statutory forms, and meet labour, tax and other legal obligations.' },
    { h: 'What we hold', p: 'Identity and contact details, date of birth, PAN, Aadhaar, bank account, UAN, family and emergency contacts, address, education and past employment, salary and deductions, attendance and punch location, leave, performance records and your use of company systems.' },
    { h: 'Who can see it', p: 'Only HR and Accounts staff who need it for payroll and compliance, your reporting manager (limited to leave, attendance and performance), and the authorities, banks, insurers and statutory bodies we must share it with. ID and bank numbers are masked on screen and every un-masking is logged. We do not sell your data.' },
    { h: 'How long we keep it', p: 'For as long as you work with us and afterwards for the period the law requires: payroll, PF, ESI and tax records for at least 8 years, and attendance and leave registers for at least 3 years. After that, the data is erased or anonymised.' },
    { h: 'Your rights', p: 'You may ask to see the data we hold about you, correct or complete it, have it erased where we have no legal reason to keep it, nominate someone to act for you if you die or cannot act, and raise a grievance. Use Privacy in My Space. We aim to reply within 30 days.' },
    { h: 'If something goes wrong', p: 'If your personal data is lost or exposed, we will record it, report it to CERT-In and the Data Protection Board as the law requires, and tell you.' },
    { h: 'Complaints', p: 'If we do not resolve your grievance you may complain to the Data Protection Board of India.' },
  ],
}

export async function loadNotice() {
  try {
    const s = await getDoc(doc(db, 'company_settings', 'privacy_notice'))
    if (s.exists()) return { ...DEFAULT_NOTICE, ...s.data(), grievance: { ...DEFAULT_NOTICE.grievance, ...(s.data().grievance || {}) } }
  } catch (e) { console.error(e) }
  return DEFAULT_NOTICE
}
// Set by the sign-in screen when the person ticks "I agree to the privacy notice"; consumed once by useConsent.
export const LOGIN_ACK_KEY = 'ibs_privacy_ack_at_login'
export const consentId =(empId, version) => `${empId}_v${version}`
