// What the page "Projects" says of each project: where it stands, what comes next, and what is not billed yet. Pure, and nothing
// here is stored: a stage is the one Home draws (round-read.js), so the two never say different things.
import { billState } from './bill-read.js'
import { nameOf, nextFollowUp, projectsIn } from './crm-read.js'
import { stagesOf } from './round-read.js'

/**
 * The projects in these states, those that ask for something first: a step that is due, money that is late, work that wants an
 * invoice; then by name. → [{ project, stage, invoice, late, bill, unpriced, next }]
 *   stage     'work', 'bill' or 'owed' as in stagesOf; null when nothing of it is left to do
 *   invoice   the one that waits longest to be paid, or null. late: by how many days, 0 when it is not
 *   bill      what is not billed yet, in cents before tax. unpriced: how many of its entries have no rate
 *   next      the follow-up that is planned, or null
 */
export function worksOf(store, today, ...states) {
  const at = new Map(stagesOf(store, today).flatMap(({ id, projects }) => projects.map((one) => [one.project.id, { ...one, stage: id }])))
  const press = ({ next, late, stage }) => (next && store.value(next, 'due') && store.value(next, 'due') <= today ? 0 : late ? 1 : stage === 'bill' ? 2 : 3)
  const name = ({ project }) => nameOf(store, project).toLowerCase()
  return projectsIn(store, ...states).map((project) => {
    const { stage = null, invoice = null, bill = null } = at.get(project.id) || {}
    return { project, stage, invoice, late: (invoice && billState(invoice, today).late) || 0, bill: bill ? bill.sum : 0, unpriced: bill ? bill.unpriced : 0, next: nextFollowUp(store, { type: 'project', id: project.id }) }
  }).sort((a, b) => press(a) - press(b) || name(a).localeCompare(name(b)))
}
