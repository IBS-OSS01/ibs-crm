// Build-time identity of this installation. No Firebase / browser imports, so tests and plain-JS utilities can use it too.
// Who this installation belongs to. Build-time values (VITE_BRAND_*) are what the sign-in page, browser tab and e-mails show;
// once an admin fills in Finance → Company Settings, the signed-in app shows those details instead (useBrand below).
// A customer package (scripts/make-customer-package.mjs) replaces the fallbacks with neutral ones, so nothing of the original company is left.
const env = (import.meta.env) || {}

export const BRAND = {
  productName: env.VITE_BRAND_PRODUCT || 'India Business Suite',
  companyName: env.VITE_BRAND_COMPANY || env.VITE_COMPANY_NAME || 'Udishtha Innovations Private Limited',
  companyShort: env.VITE_BRAND_SHORT || env.VITE_COMPANY_NAME || 'Udishtha',
  city: env.VITE_BRAND_CITY || 'Pune',
  supportEmail: env.VITE_BRAND_EMAIL || 'operations@udishtha.com',
  noReplyEmail: env.VITE_BRAND_NOREPLY || 'no-reply@udishtha.com',
  appUrl: env.VITE_BRAND_APP_URL || 'https://uipl-erp.web.app',
  // The Firebase console project (used for the "usage" link on the admin Plan page)
  firebaseProject: env.VITE_FIREBASE_PROJECT_ID || 'uipl-erp',
  // E-mail notifications (EmailJS). Each customer uses their own account; blank = notifications switched off.
  emailjs: {
    publicKey: env.VITE_EMAILJS_PUBLIC_KEY ?? '3uqAo5easMGfnJi78',
    serviceId: env.VITE_EMAILJS_SERVICE_ID ?? 'service_nanuhzc',
    templateTaskAssigned: env.VITE_EMAILJS_TEMPLATE_ASSIGNED ?? 'template_0op9m3x',
    templateTaskCompleted: env.VITE_EMAILJS_TEMPLATE_COMPLETED ?? 'template_514dw5r',
    // Birthday/anniversary milestone mail — optional, off until an admin creates this template in the
    // EmailJS dashboard (same fields as the other two: to_email, to_name, plus milestone_text) and sets
    // VITE_EMAILJS_TEMPLATE_MILESTONE. No fallback here on purpose — stays off for every install until configured.
    templateMilestone: env.VITE_EMAILJS_TEMPLATE_MILESTONE ?? '',
  },
}
