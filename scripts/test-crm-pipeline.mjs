// Tests the CRM pipeline rules (stage modes, start/end dates, overdue alerts, L1–L4 bids). Pure logic, no server needed.
//   node scripts/test-crm-pipeline.mjs
import * as P from '../src/apps/crm/utils/pipelineConfig.js'

let pass = 0, fail = 0
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  ✗ ' + m) } }
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m} — got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`)
const section = n => console.log('• ' + n)

const TODAY = '2026-11-08'

section('modes')
eq(P.normalizeMode('tender'), 'tender', 'tender kept')
eq(P.normalizeMode('anything'), 'standard', 'unknown → standard')
eq(P.normalizeMode(undefined), 'standard', 'undefined → standard')
eq(P.resolveMode('', 'tender'), 'tender', 'build default used when nothing saved')
eq(P.resolveMode('standard', 'tender'), 'standard', 'saved setting wins over build default')
eq(P.resolveMode(undefined, undefined), 'standard', 'default is standard')

section('standard stages unchanged')
eq(P.getStages('standard').map(s => s.id), ['lead', 'prebid', 'bid', 'closing', 'hold', 'won', 'lost', 'rejected', 'nobid'], 'standard stage list')
eq(P.getClosedStageIds('standard'), ['won', 'lost', 'rejected', 'nobid'], 'standard closed')
eq(P.getKanbanCols('standard').map(c => c.key), ['lead', 'prebid', 'bid', 'closing', 'hold', 'closed'], 'standard kanban')
for (const s of ['lead', 'prebid', 'bid', 'closing', 'hold', 'won', 'lost', 'rejected', 'nobid']) eq(P.normalizeStage(s, 'standard'), s, `standard keeps ${s}`)

section('tender stages: Lead → Bid → Closing → Won/Lost')
eq(P.getStages('tender').map(s => s.id), ['lead', 'bid', 'closing', 'won', 'lost'], 'tender stage list')
eq(P.getKanbanCols('tender').map(c => c.label), ['Lead', 'Bid', 'Closing', 'Won / Lost'], 'tender kanban labels')
eq(P.getKanbanCols('tender')[3].stageIds, ['won', 'lost'], 'Won/Lost column holds won+lost')
eq(P.getOpenStageIds('tender'), ['lead', 'bid', 'closing'], 'tender open stages')
eq(P.normalizeStage('prebid', 'tender'), 'bid', 'prebid shown as Bid')
eq(P.normalizeStage('hold', 'tender'), 'bid', 'hold shown as Bid')
eq(P.normalizeStage('rejected', 'tender'), 'lost', 'rejected shown as Lost')
eq(P.normalizeStage('nobid', 'tender'), 'lost', 'nobid shown as Lost')
eq(P.normalizeStage('won', 'tender'), 'won', 'won stays')
eq(P.normalizeStage('', 'tender'), 'lead', 'blank → lead')
eq(P.normalizeStage('garbage', 'tender'), 'lead', 'unknown → lead')
// every stage that can be saved lands in a tender column (no deal vanishes from the board)
const tenderCols = P.getKanbanCols('tender')
for (const s of P.getStages('standard').map(x => x.id)) {
  const shown = P.normalizeStage(s, 'tender')
  ok(tenderCols.some(c => c.stageIds.includes(shown)), `saved stage ${s} appears in a tender column`)
}
eq(P.stageInfo('prebid', 'tender').label, 'Bid', 'stageInfo label via alias')
eq(P.getDateLabels('tender').endShort, 'End', 'tender date labels')
eq(P.getDateLabels('standard').endLabel, 'Expected Closing Date', 'standard date labels unchanged')

section('dates')
eq(P.todayStr(new Date(2026, 10, 8, 1, 0)), '2026-11-08', 'todayStr is local date')
eq(P.daysBetween('2026-11-08', '2026-11-10'), 2, 'daysBetween forward')
eq(P.daysBetween('2026-11-08', '2026-11-01'), -7, 'daysBetween backward')
eq(P.daysBetween('2026-02-28', '2026-03-01'), 1, 'daysBetween across month end')
eq(P.daysBetween('2026-12-31', '2027-01-01'), 1, 'daysBetween across year end')
ok(Number.isNaN(P.daysBetween('', '2026-01-01')), 'blank date → NaN')
eq(P.getStartDate({ identifiedDate: '2026-10-01' }), '2026-10-01', 'start = identifiedDate')
eq(P.getStartDate({ createdAt: '2026-09-30T10:00:00.000Z' }), '2026-09-30', 'start falls back to createdAt')
eq(P.getStartDate({}), '', 'start empty')
eq(P.getEndDate({ closingDate: '2026-12-01' }), '2026-12-01', 'end = closingDate')

section('overdue')
const d = (over) => ({ id: 'x', stage: 'bid', closingDate: '2026-11-01', ...over })
ok(P.isOverdue(d(), TODAY), 'open deal, end in past → overdue')
ok(!P.isOverdue(d({ closingDate: '2026-11-08' }), TODAY), 'end = today → not overdue')
ok(!P.isOverdue(d({ closingDate: '2026-11-09' }), TODAY), 'end tomorrow → not overdue')
ok(P.isOverdue(d({ closingDate: '2026-11-07' }), TODAY), 'end yesterday → overdue')
ok(!P.isOverdue(d({ stage: 'won' }), TODAY), 'won deal never overdue')
ok(!P.isOverdue(d({ stage: 'lost' }), TODAY), 'lost deal never overdue')
ok(!P.isOverdue(d({ stage: 'rejected' }), TODAY), 'rejected deal never overdue')
ok(!P.isOverdue(d({ stage: 'nobid' }), TODAY), 'nobid deal never overdue')
ok(P.isOverdue(d({ stage: 'hold' }), TODAY), 'on-hold deal with passed date is overdue')
ok(P.isOverdue(d({ stage: 'prebid' }), TODAY), 'prebid deal overdue')
ok(!P.isOverdue(d({ closingDate: '' }), TODAY), 'no end date → not "overdue" (flagged as missing instead)')
ok(P.missingEndDate(d({ closingDate: '' })), 'missing end date flagged')
ok(!P.missingEndDate(d({ stage: 'won', closingDate: '' })), 'closed deal not flagged for missing end')
ok(!P.isOverdue(null, TODAY), 'null-safe')
ok(P.isDueSoon(d({ closingDate: '2026-11-12' }), TODAY), 'due in 4 days → due soon')
ok(!P.isDueSoon(d({ closingDate: '2026-11-20' }), TODAY), 'due in 12 days → not soon')
ok(!P.isDueSoon(d({ closingDate: '2026-11-01' }), TODAY), 'already overdue → not "soon"')
eq(P.endDateBadge(d({ closingDate: '2026-11-01' }), TODAY), { text: 'Overdue 7d', tone: 'overdue' }, 'badge overdue')
eq(P.endDateBadge(d({ closingDate: '2026-11-08' }), TODAY), { text: 'Due today', tone: 'warn' }, 'badge today')
eq(P.endDateBadge(d({ closingDate: '2026-11-10' }), TODAY), { text: '2d left', tone: 'warn' }, 'badge soon')
eq(P.endDateBadge(d({ closingDate: '2026-12-10' }), TODAY), { text: '32d left', tone: 'ok' }, 'badge ok')
eq(P.endDateBadge(d({ closingDate: '' }), TODAY), { text: 'No end date', tone: 'warn' }, 'badge no date')
eq(P.endDateBadge(d({ stage: 'won' }), TODAY), null, 'no badge on closed deal')

section('overdueDeals ordering')
const list = [
  d({ id: 'a', closingDate: '2026-11-05' }),
  d({ id: 'b', closingDate: '2026-10-01' }),
  d({ id: 'c', closingDate: '2026-12-01' }),
  d({ id: 'e', closingDate: '2026-10-20', stage: 'won' }),
]
eq(P.overdueDeals(list, TODAY).map(x => x.id), ['b', 'a'], 'most overdue first, open only')

section('who is alerted')
const deals = [
  d({ id: 'm1', salesManagerId: 'u_sales1', assignedUserIds: ['u_sales1'] }),
  d({ id: 'm2', salesManagerId: 'u_sales2', assignedUserIds: ['u_sales2', 'u_eng'], teamMembers: [{ userId: 'u_eng' }] }),
  d({ id: 'm3', assignedToId: 'u_sales1' }),
  d({ id: 'm4', salesManagerId: 'u_sales1', closingDate: '2027-01-01' }),
]
eq(P.alertsForUser({ deals, userId: 'u_sales1', role: 'sales_engineer', today: TODAY }).map(x => x.id).sort(), ['m1', 'm3'], 'salesperson sees only own overdue')
eq(P.alertsForUser({ deals, userId: 'u_eng', role: 'sales_engineer', today: TODAY }).map(x => x.id), ['m2'], 'team member sees the deal they are on')
eq(P.alertsForUser({ deals, userId: 'u_other', role: 'sales_engineer', today: TODAY }), [], 'unrelated user sees none')
eq(P.alertsForUser({ deals, userId: 'mgr', role: 'sales_manager', today: TODAY }).length, 3, 'sales_manager sees all overdue')
eq(P.alertsForUser({ deals, userId: 'dir', role: 'sales_director', today: TODAY }).length, 3, 'sales_director sees all overdue')
eq(P.alertsForUser({ deals, userId: 'adm', role: 'admin', today: TODAY }).length, 3, 'admin sees all overdue')
ok(P.isManagerRole('sales_manager') && P.isManagerRole('admin') && !P.isManagerRole('sales_assistant') && !P.isManagerRole(undefined), 'manager roles')
eq(P.dealOwnerIds(deals[1]).sort(), ['u_eng', 'u_sales2'], 'owner ids deduplicated')
const users = [{ id: 'u_sales1', role: 'sales_engineer' }, { id: 'u_sales2', role: 'sales_engineer' }, { id: 'mgr', role: 'sales_manager' }, { id: 'adm', role: 'admin' }, { id: 'x', role: 'hr' }]
eq(P.alertRecipients(deals[0], users).map(u => u.id).sort(), ['adm', 'mgr', 'u_sales1'], 'recipients = owner + managers')

section('bids L1–L4')
eq(P.normalizeBids(undefined).map(b => b.rank), ['L1', 'L2', 'L3', 'L4'], 'always four slots')
eq(P.normalizeBids([{ rank: 'L3', bidder: ' Acme ', price: '1,20,000' }])[2], { rank: 'L3', bidder: 'Acme', price: 120000, isOurs: false }, 'trim + parse price with commas')
eq(P.normalizeBids([{ rank: 'L9', bidder: 'x' }]).every(b => !b.bidder), true, 'unknown rank ignored')
eq(P.normalizeBids([{ rank: 'L1', price: -5 }])[0].price, null, 'negative price rejected')
eq(P.normalizeBids([{ rank: 'L1', price: 'abc' }])[0].price, null, 'junk price rejected')
eq(P.cleanBids([{ rank: 'L2', bidder: 'B', price: 200 }, { rank: 'L1', bidder: 'A', price: 100 }]).map(b => b.rank), ['L1', 'L2'], 'clean sorts by rank, drops empty slots')
eq(P.cleanBids([{ rank: 'L1', bidder: 'A', isOurs: true }, { rank: 'L2', bidder: 'B', isOurs: true }]).filter(b => b.isOurs).length, 1, 'only one bid is ours')
const bids = [{ rank: 'L1', bidder: 'Acme', price: 100 }, { rank: 'L2', bidder: 'We', price: 105, isOurs: true }, { rank: 'L3', bidder: 'Zed', price: 120 }]
eq(P.ourRank(bids), 'L2', 'our rank')
eq(P.ourRank([{ rank: 'L1', bidder: 'A', price: 1 }]), null, 'our rank unknown')
eq(P.gapToL1Pct(bids), 5, 'gap to L1 is 5%')
eq(P.gapToL1Pct([{ rank: 'L1', bidder: 'We', price: 100, isOurs: true }]), 0, 'we are L1 → 0%')
eq(P.gapToL1Pct([{ rank: 'L2', bidder: 'We', price: 100, isOurs: true }]), null, 'no L1 price → null')
eq(P.l1Bid(bids).bidder, 'Acme', 'l1Bid')
eq(P.validateBids(bids), [], 'valid bids → no warnings')
ok(P.validateBids([{ rank: 'L1', bidder: 'A', price: 200 }, { rank: 'L2', bidder: 'B', price: 100 }]).some(w => /lower than L1/.test(w)), 'warns when L2 is cheaper than L1')
ok(P.validateBids([{ rank: 'L1', bidder: 'A' }]).some(w => /price missing/.test(w)), 'warns on missing price')
ok(P.validateBids([{ rank: 'L1', price: 5 }]).some(w => /name missing/.test(w)), 'warns on missing name')
ok(P.validateBids([{ rank: 'L1', bidder: 'A', price: 1 }, { rank: 'L2', bidder: 'a', price: 2 }]).some(w => /same bidder/.test(w)), 'warns on duplicate bidder')
ok(P.validateBids([{ rank: 'L1', bidder: 'A', price: 1, isOurs: true }, { rank: 'L2', bidder: 'B', price: 2, isOurs: true }]).some(w => /Only one/.test(w)), 'warns on two "ours"')
eq(P.bidsSummary(bids, n => '₹' + n), 'L1 Acme ₹100 · L2 We ₹105 (ours) · L3 Zed ₹120', 'summary line')
eq(P.bidsSummary([]), '', 'empty summary')

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
