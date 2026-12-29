// What changes invoices that come again. Each function is one step of undo. No invoice is ever made by the clock: when its day
// has come it waits, and somebody makes the draft (docs/app/DESIGN.md, section 6).
import { PlanfileError } from '../core/errors.js'
import { invoiceOf } from './bill-read.js'
import { linesOf } from './paper-read.js'
import { nextStep, planOf, stepsTo } from './repeat-plan.js'
import { feeOf, linesOfPlan, nextOf, titleOfPlan } from './repeat-read.js'
import { addDays } from './time-days.js'

const refuse = (message, info) => new PlanfileError('E_VALIDATION', message, info)
const live = (store, id, type = 'repeat') => {
  const rec = store.get(id)
  if (!rec || rec.type !== type) throw new PlanfileError('E_NOT_FOUND', 'it is not there any more', { id })
  return rec
}
const here = (store, id, type) => (id && store.get(id) && store.get(id).type === type ? id : null)
const FIELDS = ['title', 'lines', 'taxRate', 'first', 'unit', 'every', 'covers', 'until', 'minutes', 'rate']

function checked({ lines, first, minutes = null, project = null, every = 1 }) {
  if (!first) throw refuse('say when the first one is')
  if (!Array.isArray(lines) || feeOf(lines) <= 0) throw refuse('say how much it is')
  if (minutes !== null && !project) throw refuse('a retainer includes the hours of a project')
  if (!Number.isInteger(every) || every < 1) throw refuse('say how often it comes')
}

/** `client`: { id } or { create: name }. → its id */
export function addRepeat(store, { client, project = null, contact = null, ...rest }) {
  if (!client) throw refuse('an invoice is for somebody')
  checked({ ...rest, project })
  if (project) live(store, project, 'project')
  return store.tx('Add repeating invoice', (t) => t.create('repeat', { customer: client.create ? t.create('customer', { name: client.create }) : live(store, client.id, 'customer').id, project, contact, ...Object.fromEntries(FIELDS.filter((name) => rest[name] !== undefined).map((name) => [name, rest[name]])) }))
}
/** Change it from the next invoice on: those that were made stay as they are. */
export function setRepeat(store, id, fields) {
  const rec = live(store, id)
  const v = (name) => (fields[name] !== undefined ? fields[name] : store.value(rec, name))
  checked({ lines: fields.lines || linesOfPlan(store, rec), first: v('first'), minutes: v('minutes'), project: v('project'), every: v('every') ?? 1 })
  store.tx('Edit repeating invoice', (t) => t.update(id, fields))
}

/** The id of the draft for one day of a plan: the same on every device, so that two that make it at once make one. */
const draftId = (id, day) => 'd' + id.slice(2) + 'n' + day.replace(/-/g, '')
/** Make the draft of the next invoice, also before its day. → its id */
export function makeNext(store, id, today) {
  const rec = live(store, id)
  const next = nextOf(store, rec, today)
  if (!next) throw refuse('no invoice comes of it any more')
  const project = here(store, store.value(rec, 'project'), 'project')
  const ids = next.closing ? null : draftId(id, next.day)
  return store.tx('New invoice', (t) => {
    const free = (one) => ids !== null && !t.get(one, { deleted: true }) // it was made before and taken back: then it gets another
    const own = free(ids)
    const doc = t.create('document', { kind: 'invoice', customer: here(store, store.value(rec, 'customer'), 'customer'), contact: here(store, store.value(rec, 'contact'), 'contact'), title: titleOfPlan(store, rec), taxRate: store.value(rec, 'taxRate') }, own ? { id: ids } : {})
    next.lines.forEach((line, i) => {
      const at = 'q' + String(ids).slice(1) + 'n' + i
      t.create('line', { ...line, project: line.project && project, document: doc }, own && free(at) ? { id: at } : {})
    })
    if (!next.closing) t.update(id, { through: next.day })
    return doc
  })
}
/** Leave the next one out. The hours a retainer would have included are billed like others then. */
export function skipNext(store, id) {
  const rec = live(store, id)
  const plan = planOf(store, rec)
  const step = plan && nextStep(plan)
  if (!step) throw refuse('no invoice comes of it any more')
  store.tx('Leave one invoice out', (t) => t.update(id, { through: step.day, skipped: [...plan.skipped, step.day] }))
}
/** None comes after today. What is due already still waits. */
export function stopRepeat(store, id, today) {
  live(store, id)
  store.tx('Stop repeating invoice', (t) => t.update(id, { until: today }))
}
/** It goes on from today. What would have come in between is left out. */
export function resumeRepeat(store, id, today) {
  const plan = planOf(store, live(store, id))
  const missed = stepsTo({ ...plan, until: null }, addDays(today, -1)).map((one) => one.day).filter((day) => day > (plan.until || '') && day > (plan.through || ''))
  store.tx('Repeat the invoice again', (t) => t.update(id, { until: null, ...(missed.length ? { through: missed[missed.length - 1], skipped: [...plan.skipped, ...missed] } : {}) }))
}
/** Only one nothing was made of: the others say which hours are included, so they are stopped. */
export function removeRepeat(store, id) {
  if (store.value(live(store, id), 'through') !== null) throw refuse('invoices were made of it: stop it instead')
  store.tx('Delete repeating invoice', (t) => t.remove(id))
}

/** What a plan takes from an invoice that is there: { client, contact, project, title, taxRate, lines }. */
export function planFrom(store, docId) {
  const doc = live(store, docId, 'document')
  const out = invoiceOf(store, docId)
  const items = new Map((out ? store.value(out.last, 'copy').items : []).map((one) => [one.id, one]))
  const v = (rec, field) => store.value(rec, field)
  const projects = new Set()
  const lines = linesOf(store, docId).map((line) => {
    if (v(line, 'project')) projects.add(v(line, 'project'))
    const text = { role: v(line, 'role'), text: v(line, 'text'), detail: v(line, 'role') === 'item' ? v(line, 'detail') : null }
    if (text.role !== 'item') return text
    const given = items.get(line.id) || {}
    const [price, minutes] = [given.price ?? v(line, 'price'), given.minutes ?? v(line, 'minutes')]
    // Hours were those of that time: what they came to comes again, and the words about their days do not
    if (minutes !== null) return { role: 'item', text: v(line, 'text'), detail: null, quantity: null, unit: null, price: price === null ? null : Math.round((price * minutes) / 60), untaxed: v(line, 'untaxed') === true }
    return { ...text, quantity: v(line, 'quantity'), unit: v(line, 'unit'), price, untaxed: v(line, 'untaxed') === true }
  })
  return { client: here(store, v(doc, 'customer'), 'customer'), contact: here(store, v(doc, 'contact'), 'contact'), project: projects.size === 1 ? here(store, [...projects][0], 'project') : null, title: v(doc, 'title'), taxRate: v(doc, 'taxRate'), lines }
}
