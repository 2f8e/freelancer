// What changes expenses. Each function is one step of undo. A mistake is refused with a PlanfileError before anything is
// changed. Whether an expense was billed is not written into it: the line of the invoice names it (bill-read.js).
import { PlanfileError } from '../core/errors.js'
import { bookOf } from './bill-read.js'

const refuse = (message, info) => new PlanfileError('E_VALIDATION', message, info)
const live = (store, id) => {
  const rec = store.get(id)
  if (!rec || rec.type !== 'expense') throw new PlanfileError('E_NOT_FOUND', 'the expense is not there any more', { id })
  return rec
}
const nameOf = (store, project) => {
  const rec = project ? store.get(project) : null
  if (project && (!rec || rec.type !== 'project')) throw new PlanfileError('E_NOT_FOUND', 'the project is not there any more', { id: project })
  return rec ? store.value(rec, 'name') : null
}

/** Money that was spent. It can be billed on when it was for a project. `receipts`: [{ path, name, size }], files that are in the folder (receipt.js). → its id */
export function addExpense(store, { day, amount, payee = null, text = null, category = null, way = null, receipt = null, project = null, billable = false, receipts = [] }) {
  if (!Number.isInteger(amount) || amount <= 0) throw refuse('say how much it was')
  if (!day) throw refuse('say which day it was')
  const projectName = nameOf(store, project)
  return store.tx('Add expense', (t) => {
    const id = t.create('expense', { day, amount, payee, text, category, way, receipt, project, projectName, billable: billable === true && project !== null })
    for (const { path, name, size } of receipts) t.create('receipt', { expense: id, path, name, size })
    return id
  })
}
/** Where an expense is on an invoice: { invoice, sent, serial }, or null. */
export const billedOn = (store, id) => (bookOf(store).spent.get(id) || [])[0] || null
/** Another project, or none. One that is on an invoice stays where it is. */
export function setExpenseProject(store, id, project) {
  live(store, id)
  if (billedOn(store, id)) throw refuse('it is on an invoice')
  const projectName = nameOf(store, project)
  store.tx('Edit expense', (t) => t.update(id, { project, projectName, ...(project ? {} : { billable: false }) }))
}
/** What somebody was billed for stays: their invoice has to be explained. */
export function removeExpense(store, id) {
  live(store, id)
  const on = billedOn(store, id)
  if (on && on.sent) throw refuse('it is on invoice ' + on.serial)
  store.tx('Delete expense', (t) => t.remove(id))
}
