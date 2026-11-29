import fs from 'fs'
import { computeTds, fyStartYear } from '../src/apps/hr/utils/statutory.js'

const SP = 'C:/Users/sankh/AppData/Local/Temp/claude/b499fc7b713c16bf/fb374bbd-a84c-4bda-a6c6-ebdf2bf1eb31/scratchpad'
const load = (f) => JSON.parse(fs.readFileSync(`${SP}/${f}`, 'utf8'))[0].results.map(r => ({ ...JSON.parse(r.data), id: r.id }))

const employees = load('tds_employees.json')
const slips = load('tds_slips.json')

const month = '2026-11'
const fyFrom = `${fyStartYear(month)}-04`
const empById = Object.fromEntries(employees.map(e => [e.id, e]))

const monthSlips = slips.filter(s => s.month === month && s.status !== 'paid')
const out = []
for (const slip of monthSlips) {
  const emp = empById[slip.employeeId]
  if (!emp) { console.log('NO EMPLOYEE for', slip.employeeId); continue }
  const gross = Number(emp.salary) || 0
  const priorSlips = slips.filter(x => x.employeeId === emp.id && x.month >= fyFrom && x.month < month)
  const tx = computeTds({ emp, gross, month, priorSlips })
  const oldTds = Number(slip.tdsEmployee) || 0
  const newTds = tx.tds || 0
  if (Math.abs(oldTds - newTds) < 0.5) continue   // no real change
  const newNet = Math.max((Number(slip.baseSalary) || 0) - (Number(slip.advancesDeducted) || 0) - (Number(slip.pfEmployee) || 0) - (Number(slip.esicEmployee) || 0) - (Number(slip.ptEmployee) || 0) - newTds - (Number(slip.deductions) || 0), 0)
  out.push({ id: slip.id, employeeName: emp.name, oldTds, newTds, oldNet: slip.netSalary, newNet, regime: tx.regime, projection: tx.projection })
}
out.forEach(o => console.log(`${o.employeeName.padEnd(25)} TDS ${o.oldTds} -> ${o.newTds}   Net ${o.oldNet} -> ${o.newNet}`))
fs.writeFileSync(`${SP}/nov_tds_updates.json`, JSON.stringify(out, null, 2))
console.log(`\n${out.length} slip(s) need updating`)
