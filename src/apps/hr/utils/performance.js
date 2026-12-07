// Structured performance appraisals: HR/admin opens a cycle (period), and one hr_appraisals record per employee
// per cycle holds both the employee's self-rating and the manager's rating — a real two-step workflow instead of
// the old flat "review" list that nobody could actually write to. hr_feedback_requests adds lightweight 360 peer
// feedback tied to an appraisal: anyone can ask a colleague to rate someone for the current cycle.
export const RATING_LABEL = { 1: 'Needs improvement', 2: 'Below expectations', 3: 'Meets expectations', 4: 'Exceeds expectations', 5: 'Outstanding' }
export const RATINGS = [1, 2, 3, 4, 5]

export function appraisalStatus(a) {
  if (!a) return 'not_started'
  if (a.managerRating) return 'completed'
  if (a.selfRating) return 'pending_manager'
  return 'pending_self'
}

export const STATUS_LABEL = { not_started: 'Not started', pending_self: 'Awaiting self-rating', pending_manager: 'Awaiting manager rating', completed: 'Completed' }
export const STATUS_CLS = { not_started: 'bg-slate-100 text-slate-500', pending_self: 'bg-amber-100 text-amber-700', pending_manager: 'bg-blue-100 text-blue-700', completed: 'bg-green-100 text-green-700' }

export const stars = (n) => '★'.repeat(Number(n) || 0) + '☆'.repeat(5 - (Number(n) || 0))
