import { BRAND } from '../../../lib/brandConfig.js'

// Standard Terms & Conditions printed on every purchase order issued by the company named in the brand config (BRAND.companyName).
// A new purchase order starts with this text (editable per order); an older order without its own copy prints this one.
export const PO_TERMS = `# PURCHASE ORDER – TERMS & CONDITIONS

## 1. Applicability & Entire Agreement

These Terms & Conditions (“T&Cs”) apply to all Purchase Orders (“PO”) issued by ${BRAND.companyName} (“Purchaser”). Unless both Purchaser and Supplier have signed a separate written agreement governing the transaction, which shall prevail, these T&Cs constitute the entire agreement between parties. Any conflicting terms in Supplier’s documents are explicitly non-binding unless accepted by Purchaser in writing. Supplier is deemed to have accepted these T&Cs upon signing, shipping Goods, commencing Services, or invoicing Purchaser.

## 2. Definitions

"Goods" means goods, software, hardware, and items supplied under this PO.

"Services" means services or labor provided under this PO.

"Project" means the collective execution and delivery of all Goods and Services.

"Supplier" means the individual or entity specified as the supplier.

"Personnel" means employees, agents, representatives, or subcontractors of Supplier.

## 3. Price & Payment Terms

Prices are fixed and include all applicable taxes, GST, freight, packaging, insurance, handling, and permits. Prices are not subject to increase; however, Purchaser shall receive the benefit of any general price reductions prior to delivery.

Supplier will invoice separately for each shipment or agreed milestone. Invoices must reference only the relevant PO number. Purchaser is not liable for invoices received more than 120 days after project acceptance.

Payment will be made within 45 days after the later of: (a) receipt of a correct tax invoice, or (b) Purchaser’s written acceptance of the Project. Payment timelines are strictly subject to the MSMED Act, 2006, where applicable.

Purchaser is entitled to deduct Tax Deducted at Source (TDS) under the Income Tax Act, 1961, and any other statutory dues before releasing payment. Supplier warrants timely uploading of invoices to the GSTN portal and payment of corresponding GST. If Purchaser loses any Input Tax Credit (ITC) due to Supplier’s delay or faulty filing, Supplier shall immediately reimburse and indemnify Purchaser for the lost credit, interest, and penalties.

## 4. Performance, Delivery & Delay Penalties

Time is strictly of the essence. Supplier will perform the Project strictly according to the PO schedule. Supplier must promptly notify Purchaser in writing of any anticipated delays.

In the event of unexcused delays exceeding 15 days beyond the scheduled date, Purchaser reserves the right to terminate the PO immediately without penalty and claim liquidated damages equivalent to 0.5% of the total PO value per week of delay, capped at a maximum of 10%.

Supplier will properly package Goods against damage or theft. Supplier bears all risk of loss until Purchaser confirms physical receipt. Title transfers to Purchaser upon final written acceptance.

Upon request, Supplier will promptly deliver all Work Product, data, and reports created during the Services. Purchaser may withhold outstanding payments until such delivery is complete.

## 5. Rejection & Buyer Remedies

If the Project does not strictly comply with PO requirements, Purchaser may reject any or all items within a reasonable period after delivery, without regard to prior payment.

Upon rejection, Purchaser may at Supplier’s expense: (a) retain Goods for correction by third parties, (b) return Goods for immediate replacement, or (c) procure replacements from a third party and charge Supplier for all incremental costs.

Supplier shall promptly comply with correction instructions. If Supplier fails or hesitates, Purchaser may have corrections made by third parties at Supplier’s expense. Purchaser may choose to retain substandard Goods subject to an immediate equitable price downward adjustment.

## 6. Inspection Rights

Purchaser may inspect the Project, Goods, or manufacturing facilities at any time prior to shipment, and Supplier must provide reasonable access. No Project is deemed accepted before final inspection at the specified destination. Purchaser's inspection, failure to inspect, or payment shall not waive warranties, relieve Supplier of obligations, or impair Purchaser's legal remedies.

## 7. Warranties

Supplier represents and warrants that the Project is free from defects in design, materials, workmanship, and title.

Supplier represents and warrants that Goods are brand new, unused, and perfectly suitable for their intended purpose.

Supplier represents and warrants that the Project does not infringe any third-party patent, trademark, copyright, or intellectual property rights.

Supplier represents and warrants that Services will be performed in a competent, workmanlike manner by highly skilled professionals.

Supplier represents and warrants that the Project and Personnel comply with all applicable health, safety, environmental, labor, and immigration laws.

Supplier represents and warrants that Software contains no copy protection, lockout mechanisms, "time bombs", or viruses, and is free of open-source terms requiring source code disclosure.

## 8. Cancellation & Modification

Purchaser may cancel or amend the PO prior to shipment without penalty. If Goods or Services are defective or delayed, Purchaser may cancel the PO and obtain replacements at Supplier’s absolute cost.

## 9. Confidentiality

Supplier will comply with the executed NDA. If no NDA exists, Supplier and its Personnel will keep strictly confidential the terms, pricing, and existence of this PO, as well as all technical or commercial data provided by Purchaser. All sketches, drawings, specifications, and Work Product remain Purchaser’s exclusive property. Supplier shall not use Purchaser's name, trademarks, or logos in any advertisements, brochures, or press releases without prior written authorization.

## 10. Intellectual Property & Work Product

Purchaser owns all right, title, and interest (including all copyrights and global IP rights) in all deliverables and work product generated under this Project (“Work Product”). Work Product is commissioned as a "work made for hire”. To the extent it does not so qualify, Supplier hereby assigns all global right, title, and interest in the Work Product to Purchaser.

Supplier explicitly and irrevocably waives—and shall cause its Personnel to waive—any "moral rights" or rights of paternity/integrity under Section 57 of the Indian Copyright Act, 1957 (or similar global laws), ensuring Purchaser's unrestricted commercial exploitation rights.

If ownership cannot transfer under applicable law, Supplier grants Purchaser an exclusive, perpetual, irrevocable, royalty-free, worldwide license to use and modify the Work Product. Supplier will perform all acts to perfect these rights at its own expense.

## 11. Defense and Indemnity

Supplier will defend, indemnify, and hold harmless Purchaser from any loss, damage, settlement, liability, or legal fees arising from third-party claims alleging: (a) defect in design, manufacture, or safety of the Project; (b) breach of Supplier’s warranties or obligations; (c) negligent acts, omissions, or fraud by Supplier or its Personnel; or (d) personal injury, death, or property damage caused by Supplier or its Personnel. Supplier’s duty to defend is independent of its duty to indemnify. Supplier waives any workers' compensation immunity regarding bodily injury claims of its own employees on Purchaser's premises.

## 12. Limitation of Liability

Purchaser shall not be liable under any circumstances for lost opportunities, lost profits, or any consequential, incidental, special, punitive, or indirect damages of any kind arising out of or related to this PO.

## 13. Force Majeure

Neither party shall be liable for delays or failures to perform due to causes beyond their reasonable control, provided prompt written notice is given. If a Force Majeure event prevents Supplier's performance for a continuous period exceeding 15 days, Purchaser may terminate the PO immediately without financial penalty.

## 14. Assignment & Subcontracting

Supplier retains exclusive control over its Personnel and is solely responsible for all salaries, benefits, and statutory deductions (including PF, ESIC, and withholding taxes) under Indian labor laws. Supplier's Personnel are completely ineligible for Purchaser employee benefits. Supplier is solely responsible for any theft, damage, or misconduct by its Personnel.

Supplier shall not subcontract, delegate, or assign any of its obligations under this PO without Purchaser’s prior written consent. If permitted, Supplier remains fully liable for the subcontractor's complete compliance.

## 15. Premises Safety & Regulations

If performing Services on Purchaser’s premises, Supplier is solely responsible for ensuring its Personnel act in strict compliance with health and safety laws and abide by all Purchaser rules, security protocols, and environmental guidelines. At Purchaser’s request, Supplier will immediately remove and replace any Personnel behaving unlawfully or violating safety rules. Supplier’s safety responsibilities are not excused by any instructions provided by Purchaser.

## 16. Governing Law & Dispute Resolution

This PO shall be governed exclusively by the laws of India. Any disputes shall first be attempted to be resolved amicably. Failing amicable settlement within 30 days, the dispute shall be referred to and finally resolved by binding arbitration conducted by a sole arbitrator under the Arbitration and Conciliation Act, 1996. The seat, venue, and place of arbitration shall be ${BRAND.city}, India. Proceedings shall be conducted in English, and the courts in Pune shall hold exclusive jurisdiction.
`

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;')
// "# Title" / "## 3. Heading" / paragraphs → printable HTML
export function termsHtml(text) {
  return String(text || '').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean).map(b => {
    if (/^# /.test(b)) return `<h3 style="margin:18px 0 6px">${esc(b.slice(2))}</h3>`
    if (/^## /.test(b)) return `<h4 style="margin:10px 0 3px;font-size:11px">${esc(b.slice(3))}</h4>`
    return `<p style="margin:3px 0;font-size:9.5px;line-height:1.35;text-align:justify">${esc(b)}</p>`
  }).join('')
}
