// CRM pipeline configuration + the date / bid / alert rules that go with it.
//
// PURE module: no React, no Firebase, no browser globals — it is imported by the UI and by scripts/test-crm-pipeline.mjs.
//
// Two pipeline modes:
//   'standard' — Lead → Pre-bid → Bid → Closing → On Hold → Closed (Won / Lost / Rejected / No Bid)   (the original pipeline)
//   'tender'   — Lead → Bid → Closing → Won / Lost                                                     (tendering businesses)
// The mode is chosen per installation (company_settings/crm_pipeline.mode, or VITE_CRM_PIPELINE_MODE at build time).
// Stored deals are never rewritten when the mode changes: a deal whose saved stage does not exist in the active mode is
// SHOWN under the nearest stage (normalizeStage) and only gets a new stage value if somebody moves it.

export const MODE_STANDARD = 'standard'
export const MODE_TENDER = 'tender'
export const PIPELINE_MODES = [MODE_STANDARD, MODE_TENDER]

export const normalizeMode = m => (m === MODE_TENDER ? MODE_TENDER : MODE_STANDARD)

// ── Stage catalogue (every stage id that can exist in saved data) ─────────────────────────────────────────────────────
const S = {
  lead:     { id: 'lead',     label: 'Lead',     cls: 'border-slate-300',  color: 'bg-slate-100 text-slate-600' },
  prebid:   { id: 'prebid',   label: 'Pre-bid',  cls: 'border-blue-300',   color: 'bg-blue-100 text-blue-700' },
  bid:      { id: 'bid',      label: 'Bid',      cls: 'border-amber-300',  color: 'bg-amber-100 text-amber-700' },
  closing:  { id: 'closing',  label: 'Closing',  cls: 'border-purple-300', color: 'bg-purple-100 text-purple-700' },
  hold:     { id: 'hold',     label: 'On Hold',  cls: 'border-cyan-300',   color: 'bg-cyan-100 text-cyan-700' },
  won:      { id: 'won',      label: 'Won',      cls: 'border-green-300',  color: 'bg-green-100 text-green-700' },
  lost:     { id: 'lost',     label: 'Lost',     cls: 'border-red-300',    color: 'bg-red-100 text-red-700' },
  rejected: { id: 'rejected', label: 'Rejected', cls: 'border-orange-300', color: 'bg-orange-100 text-orange-700' },
  nobid:    { id: 'nobid',    label: 'No Bid',   cls: 'border-slate-400',  color: 'bg-slate-200 text-slate-500' },
}

// Stages that end a deal, in ANY mode. Used for "is this deal still open?" so a legacy 'rejected' deal is never "overdue".
export const ALL_CLOSED_STAGE_IDS = ['won', 'lost', 'rejected', 'nobid']

const MODES = {
  [MODE_STANDARD]: {
    stages: [S.lead, S.prebid, S.bid, S.closing, S.hold, S.won, S.lost, S.rejected, S.nobid],
    closed: ['won', 'lost', 'rejected', 'nobid'],
    kanban: [
      { key: 'lead',    label: 'Lead',    stageIds: ['lead'],                         cls: 'border-slate-300' },
      { key: 'prebid',  label: 'Pre-bid', stageIds: ['prebid'],                       cls: 'border-blue-300' },
      { key: 'bid',     label: 'Bid',     stageIds: ['bid'],                          cls: 'border-amber-300' },
      { key: 'closing', label: 'Closing', stageIds: ['closing'],                      cls: 'border-purple-300' },
      { key: 'hold',    label: 'On Hold', stageIds: ['hold'],                         cls: 'border-cyan-300' },
      { key: 'closed',  label: 'Closed',  stageIds: ['won', 'lost', 'rejected', 'nobid'], cls: 'border-green-300', isGroup: true },
    ],
    // saved stage → stage shown in this mode (identity: every saved stage exists)
    alias: {},
    startLabel: 'Opportunity Identified Date',
    endLabel: 'Expected Closing Date',
    startShort: 'Identified',
    endShort: 'Closing',
  },
  [MODE_TENDER]: {
    stages: [S.lead, S.bid, S.closing, S.won, S.lost],
    closed: ['won', 'lost'],
    kanban: [
      { key: 'lead',    label: 'Lead',       stageIds: ['lead'],          cls: 'border-slate-300' },
      { key: 'bid',     label: 'Bid',        stageIds: ['bid'],           cls: 'border-amber-300' },
      { key: 'closing', label: 'Closing',    stageIds: ['closing'],       cls: 'border-purple-300' },
      { key: 'closed',  label: 'Won / Lost', stageIds: ['won', 'lost'],   cls: 'border-green-300', isGroup: true },
    ],
    // Older / standard-mode stages shown under the nearest tender stage. Nothing is rewritten in the database.
    alias: { prebid: 'bid', hold: 'bid', rejected: 'lost', nobid: 'lost' },
    startLabel: 'Start Date (lead created)',
    endLabel: 'End Date (tender due / expected closing)',
    startShort: 'Start',
    endShort: 'End',
  },
}

export const getMode = mode => MODES[normalizeMode(mode)]
export const getStages = mode => getMode(mode).stages
export const getKanbanCols = mode => getMode(mode).kanban
export const getClosedStageIds = mode => getMode(mode).closed
export const getOpenStageIds = mode => getMode(mode).stages.map(s => s.id).filter(id => !getMode(mode).closed.includes(id))
export const getDateLabels = mode => {
  const m = getMode(mode)
  return { startLabel: m.startLabel, endLabel: m.endLabel, startShort: m.startShort, endShort: m.endShort }
}

// The stage under which a saved deal is shown in `mode`. Unknown / empty stages fall back to 'lead'.
export function normalizeStage(stage, mode) {
  const m = getMode(mode)
  const s = stage || 'lead'
  if (m.alias[s]) return m.alias[s]
  return m.stages.some(x => x.id === s) ? s : 'lead'
}

export const stageInfo = (stage, mode) => {
  const id = normalizeStage(stage, mode)
  return getMode(mode).stages.find(x => x.id === id) || S.lead
}

// Is the deal finished (won / lost / rejected / no-bid)? Looks at the SAVED stage so it is the same in every mode.
export const isClosedDeal = deal => ALL_CLOSED_STAGE_IDS.includes(deal?.stage)

// Stages a user may MOVE a deal to in this mode (the stages of that mode).
export const moveTargets = mode => getMode(mode).stages

// ── Dates ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The two dates keep their original field names (identifiedDate / closingDate) so no data has to be migrated.
// Tender mode only relabels them: identifiedDate = Start date (lead creation), closingDate = End date.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const isDateStr = s => typeof s === 'string' && DATE_RE.test(s)
const toDateStr = v => {
  if (!v) return ''
  if (isDateStr(v)) return v
  const s = typeof v === 'string' ? v : (v?.toDate ? v.toDate().toISOString() : v instanceof Date ? v.toISOString() : '')
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ''
}

// Local-calendar today as YYYY-MM-DD (not UTC, so an Indian user at 1 am is not "yesterday").
export function todayStr(now = new Date()) {
  const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, '0'), d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export const getStartDate = deal => toDateStr(deal?.identifiedDate) || toDateStr(deal?.createdAt)
export const getEndDate = deal => toDateStr(deal?.closingDate)

const dayNumber = s => { const [y, m, d] = s.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 86400000) }

// Whole days from `from` to `to` (to − from). Negative = `to` is in the past. NaN if either date is missing/invalid.
export function daysBetween(from, to) {
  if (!isDateStr(from) || !isDateStr(to)) return NaN
  return dayNumber(to) - dayNumber(from)
}

// Days until the deal's end date (negative once it has passed). NaN when the deal has no end date.
export const daysToEnd = (deal, today = todayStr()) => daysBetween(today, getEndDate(deal))

// Open deal whose end date is strictly before today.
export function isOverdue(deal, today = todayStr()) {
  if (!deal || isClosedDeal(deal)) return false
  const d = daysToEnd(deal, today)
  return Number.isFinite(d) && d < 0
}

// Open deal with no end date at all (cannot be chased, so it is flagged separately).
export const missingEndDate = deal => !!deal && !isClosedDeal(deal) && !getEndDate(deal)

// Open deal that ends within the next `withinDays` days (today counts).
export function isDueSoon(deal, today = todayStr(), withinDays = 7) {
  if (!deal || isClosedDeal(deal)) return false
  const d = daysToEnd(deal, today)
  return Number.isFinite(d) && d >= 0 && d <= withinDays
}

export function overdueDeals(deals, today = todayStr()) {
  return (deals || [])
    .filter(d => isOverdue(d, today))
    .sort((a, b) => daysToEnd(a, today) - daysToEnd(b, today)) // most overdue first
}

// "Overdue 12d" / "Due today" / "5d left" / "No end date"
export function endDateBadge(deal, today = todayStr()) {
  if (!deal || isClosedDeal(deal)) return null
  const d = daysToEnd(deal, today)
  if (!Number.isFinite(d)) return { text: 'No end date', tone: 'warn' }
  if (d < 0) return { text: `Overdue ${-d}d`, tone: 'overdue' }
  if (d === 0) return { text: 'Due today', tone: 'warn' }
  if (d <= 7) return { text: `${d}d left`, tone: 'warn' }
  return { text: `${d}d left`, tone: 'ok' }
}

// ── Who gets alerted ──────────────────────────────────────────────────────────────────────────────────────────────────
// Managers = anyone whose role is in MANAGER_ROLES. (The deal's own "Sales Manager" field is the SALESPERSON who owns it.)
export const MANAGER_ROLES = ['admin', 'sales_manager', 'sales_director']
export const isManagerRole = role => MANAGER_ROLES.includes(role)

// Everyone attached to the deal as salesperson: the owner, assigned users and team members.
export function dealOwnerIds(deal) {
  const ids = new Set()
  const add = v => { if (v) ids.add(v) }
  add(deal?.salesManagerId); add(deal?.assignedToId)
  ;(deal?.assignedUserIds || []).forEach(add)
  ;(deal?.teamMembers || []).forEach(t => add(t?.userId))
  return [...ids]
}

// Overdue deals a given user must act on: the salesperson sees their own, managers see every one.
export function alertsForUser({ deals, userId, role, today = todayStr() }) {
  const all = overdueDeals(deals, today)
  if (isManagerRole(role)) return all
  return all.filter(d => dealOwnerIds(d).includes(userId))
}

// Recipients (user objects) for one deal's alert: its salespeople + all managers. `users` = [{id, role, email, name}].
export function alertRecipients(deal, users) {
  const owners = new Set(dealOwnerIds(deal))
  return (users || []).filter(u => owners.has(u.id) || isManagerRole(u.role))
}

// ── Competitive bids: L1 … L4 ─────────────────────────────────────────────────────────────────────────────────────────
// L1 = lowest bidder (the tender winner on price), L2 = second lowest, … Each rank holds the bidder's name and price;
// `isOurs` marks which rank is our own bid. Stored on the deal as `bids: [{ rank, bidder, price, isOurs }]`.
export const BID_RANKS = ['L1', 'L2', 'L3', 'L4']

const toNum = v => {
  if (v === '' || v == null) return null
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''))
  return Number.isFinite(n) && n >= 0 ? n : null
}

// Always four slots, in rank order, whatever is saved (so the editor and the card render consistently).
export function normalizeBids(bids) {
  const byRank = {}
  ;(Array.isArray(bids) ? bids : []).forEach(b => { if (b && BID_RANKS.includes(b.rank)) byRank[b.rank] = b })
  return BID_RANKS.map(rank => {
    const b = byRank[rank] || {}
    return { rank, bidder: String(b.bidder || '').trim(), price: toNum(b.price), isOurs: !!b.isOurs }
  })
}

// Slots that carry information (name or price), with at most one marked as ours — what gets saved.
export function cleanBids(bids) {
  let ours = false
  return normalizeBids(bids)
    .filter(b => b.bidder || b.price != null)
    .map(b => { const isOurs = b.isOurs && !ours; if (isOurs) ours = true; return { ...b, isOurs } })
}

// Problems worth showing next to the editor (never block saving): prices that do not rise with rank, duplicate names, no price.
export function validateBids(bids) {
  const rows = normalizeBids(bids).filter(b => b.bidder || b.price != null)
  const warns = []
  let prev = null
  rows.forEach(b => {
    if (b.bidder && b.price == null) warns.push(`${b.rank}: price missing`)
    if (b.price != null && !b.bidder) warns.push(`${b.rank}: bidder name missing`)
    if (b.price != null) {
      if (prev && b.price < prev.price) warns.push(`${b.rank} (${b.price}) is lower than ${prev.rank} (${prev.price}) — L1 must be the lowest price`)
      prev = b
    }
  })
  const names = rows.map(b => b.bidder.toLowerCase()).filter(Boolean)
  if (new Set(names).size !== names.length) warns.push('The same bidder appears under more than one rank')
  if (normalizeBids(bids).filter(b => b.isOurs).length > 1) warns.push('Only one rank can be marked as our bid')
  return warns
}

// Where did we finish? 'L2', or null when our bid is not marked.
export const ourRank = bids => normalizeBids(bids).find(b => b.isOurs && (b.bidder || b.price != null))?.rank || null

export const l1Bid = bids => normalizeBids(bids).find(b => b.rank === 'L1' && b.price != null) || null

// Our price relative to L1, in % (0 when we are L1, positive when dearer). null if either is unknown.
export function gapToL1Pct(bids) {
  const all = normalizeBids(bids)
  const ours = all.find(b => b.isOurs && b.price != null)
  const l1 = all.find(b => b.rank === 'L1' && b.price != null)
  if (!ours || !l1 || l1.price === 0) return null
  return Math.round(((ours.price - l1.price) / l1.price) * 1000) / 10
}

// One-line summary for a card: "L1 Acme ₹1,00,000 · L2 Us ₹1,05,000 (ours)"
export function bidsSummary(bids, fmt = n => String(n)) {
  return cleanBids(bids)
    .map(b => `${b.rank} ${b.bidder || '—'}${b.price != null ? ' ' + fmt(b.price) : ''}${b.isOurs ? ' (ours)' : ''}`)
    .join(' · ')
}

// ── Mode resolution ───────────────────────────────────────────────────────────────────────────────────────────────────
// Setting saved by an admin wins; otherwise the build-time default; otherwise 'standard' (the original pipeline).
export const resolveMode = (savedMode, buildDefault) => normalizeMode(savedMode || buildDefault)
