// Read-only view of the income-tax (TDS on salary, section 192) slabs the payroll engine actually uses.
// Pulled straight from statutory.js so this page can never drift from what payslips compute.
import React from 'react'
import { NEW_SLABS, OLD_SLABS, SURCHARGE_SLABS, CESS_PCT, REBATE, STANDARD_DEDUCTION } from '../utils/statutory.js'

const inr = (n) => `₹${Number(n).toLocaleString('en-IN')}`
const card = 'bg-white rounded-2xl border border-slate-200 p-4'

function SlabTable({ slabs }) {
  let prev = 0
  return (
    <table className="w-full text-sm">
      <thead className="bg-slate-50 text-xs text-slate-500">
        <tr><th className="text-left px-3 py-2">Taxable income slab</th><th className="text-right px-3 py-2">Rate</th></tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {slabs.map(([cap, pct], i) => {
          const row = <tr key={cap}><td className="px-3 py-2">{prev === 0 ? `Up to ${inr(cap)}` : cap === Infinity ? `Above ${inr(prev)}` : `${inr(prev + 1)} – ${inr(cap)}`}</td><td className="px-3 py-2 text-right font-medium">{pct === 0 ? 'Nil' : `${pct}%`}</td></tr>
          prev = cap
          return row
        })}
      </tbody>
    </table>
  )
}

export default function IncomeTaxSlabs() {
  return (
    <div className="p-4 max-w-4xl mx-auto space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-800">📑 Income tax slabs (TDS on salary)</h2>
        <p className="text-xs text-slate-500 mt-1">Section 192 — what the payroll engine uses to project each employee's annual tax and spread the TDS over the months left in the year. This page only displays the numbers; it does not compute anything itself.</p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className={card}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-slate-800">New regime <span className="text-xs font-normal text-slate-400">(default)</span></h3>
            <span className="px-2 py-0.5 rounded-full text-xs bg-blue-100 text-blue-700">Standard deduction {inr(STANDARD_DEDUCTION.new)}</span>
          </div>
          <SlabTable slabs={NEW_SLABS} />
          <p className="text-xs text-slate-500 mt-2">Rebate (Sec 87A): tax is nil when taxable income is up to {inr(REBATE.new.taxableLimit)} — effectively no tax up to roughly {inr(REBATE.new.taxableLimit + STANDARD_DEDUCTION.new)} gross salary. Marginal relief applies just above that.</p>
        </div>
        <div className={card}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-slate-800">Old regime</h3>
            <span className="px-2 py-0.5 rounded-full text-xs bg-slate-100 text-slate-600">Standard deduction {inr(STANDARD_DEDUCTION.old)}</span>
          </div>
          <SlabTable slabs={OLD_SLABS} />
          <p className="text-xs text-slate-500 mt-2">Plus the employee's declared 80C / 80D / HRA / home-loan interest etc. (entered as one total on their profile). Rebate (Sec 87A): tax is nil when taxable income is up to {inr(REBATE.old.taxableLimit)}.</p>
        </div>
      </div>

      <div className={card}>
        <h3 className="font-semibold text-slate-800 mb-2">Surcharge &amp; cess — same for both regimes</h3>
        <table className="w-full text-sm mb-2">
          <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="text-left px-3 py-2">Taxable income</th><th className="text-right px-3 py-2">Surcharge on tax</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {SURCHARGE_SLABS.map(([cap, pct], i) => {
              const prev = i === 0 ? 0 : SURCHARGE_SLABS[i - 1][0]
              return <tr key={cap}><td className="px-3 py-2">{prev === 0 ? `Up to ${inr(cap)}` : cap === Infinity ? `Above ${inr(prev)}` : `${inr(prev + 1)} – ${inr(cap)}`}</td><td className="px-3 py-2 text-right font-medium">{pct === 0 ? 'None' : `${pct}%`}</td></tr>
            })}
          </tbody>
        </table>
        <p className="text-xs text-slate-500">Plus {CESS_PCT}% health &amp; education cess on tax + surcharge. ⚠ Surcharge is applied here without marginal relief above ₹50 lakh — have the payroll CA review any such case.</p>
      </div>

      <p className="text-xs text-slate-400">FY 2026-27 (AY 2027-28). Confirmed against Union Budget 2026: no change to slabs, rates or rebate from the prior year for either regime — the only change was a new governing law (Income-tax Act, 2025, replacing the 1961 Act from 1 April 2026), which does not affect these figures. Rates are set in code (statutory.js), not editable here — ask engineering to update them if the law changes.</p>
    </div>
  )
}
