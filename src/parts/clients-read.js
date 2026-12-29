// What the pages about clients count: who has work, who was heard of last and when, what they were billed and how fast they
// pay; and what happened with a client or on a project, put together from the papers and payments. Pure, and nothing here is
// stored: it is worked out from the records each time. `today` is handed in.
import { stampTime } from '../core/clock.js'
import { bookOf, invoicesOn, owed } from './bill-read.js'
import { projectsIn, stateOf, timeOf } from './crm-read.js'
import { versionsOf, whole } from './paper-read.js'
import { dayOf } from './time-count.js'
import { addDays, daysBetween } from './time-days.js'

const YEAR = 365
const homeOf = (store) => (store.get('ws') && store.value(store.get('ws'), 'currency')) || 'USD'
const middle = (list) => {
  const all = list.slice().sort((a, b) => a - b)
  const at = Math.floor(all.length / 2)
  return all.length === 0 ? null : all.length % 2 ? all[at] : Math.round((all[at - 1] + all[at]) / 2)
}

/**
 * How long invoices took to be paid: { days, after, n } or null without a paid one. `days`: from the day on it to the payment that
 * settled it, the middle one of all; `after`: the same from its last day on, below zero when they pay before it.
 */
export function payTime(store, invoices) {
  const paid = invoices.filter((one) => one.standing.length > 0 && one.open <= 0 && one.payments.length > 0)
  const last = (one) => store.value(one.payments[one.payments.length - 1], 'day') || one.day
  return paid.length ? { days: middle(paid.map((one) => Math.max(0, daysBetween(one.day, last(one))))), after: middle(paid.map((one) => daysBetween(one.due, last(one)))), n: paid.length } : null
}

/** The day each client was heard of last: Map id → day. What was written down, a paper that went out, an email, a payment; else the day they were added. */
export function lastWords(store) {
  const last = new Map()
  const heard = new Map()
  const owner = new Map(store.list('project').map((rec) => [rec.id, store.value(rec, 'customer')]))
  const say = (id, day) => {
    if (id && day && day > (heard.get(id) || '')) heard.set(id, day)
  }
  const of = (rec) => store.value(rec, 'customer') || owner.get(store.value(rec, 'project'))
  for (const rec of store.list('activity')) if (store.value(rec, 'kind') !== 'follow-up' || store.value(rec, 'done') === true) say(of(rec), dayOf(timeOf(store, rec)))
  for (const rec of store.list('version').filter(whole(store))) say(of(rec), store.value(rec, 'copy').day)
  for (const rec of store.list('message')) if (store.value(rec, 'state') === 'sent') say(of(rec), dayOf(Date.parse(store.value(rec, 'doneAt') || store.value(rec, 'at'))))
  for (const rec of store.list('customer')) last.set(rec.id, heard.get(rec.id) || dayOf(stampTime(rec.c)))
  return last
}

/**
 * The clients with what is worth knowing: Map id → { open, leads (how many), last (a day), billed (cents since the beginning, less
 * what was taken back, in the currency of the workspace), lately (the same of the last twelve months), owes: owed(), pays: payTime() }.
 */
export function clientsAt(store, today) {
  const home = homeOf(store)
  const last = lastWords(store)
  const from = addDays(today, -YEAR)
  const theirs = new Map()
  for (const one of bookOf(store).invoices.values()) {
    if (!theirs.has(one.client)) theirs.set(one.client, [])
    theirs.get(one.client).push(one)
  }
  const works = new Map()
  for (const project of projectsIn(store, 'open', 'lead')) {
    const id = store.value(project, 'customer')
    const one = works.get(id) || { open: 0, lead: 0 }
    one[stateOf(store, project)] += 1
    works.set(id, one)
  }
  return new Map(store.list('customer').map((rec) => {
    const mine = theirs.get(rec.id) || []
    const same = mine.filter((one) => (one.currency || home) === home)
    const sum = (list) => list.reduce((cents, one) => cents + one.billed - one.credited, 0)
    const work = works.get(rec.id) || { open: 0, lead: 0 }
    return [rec.id, { open: work.open, leads: work.lead, last: last.get(rec.id), billed: sum(same), lately: sum(same.filter((one) => one.day > from)), owes: owed(store, today, rec.id), pays: payTime(store, mine) }]
  }))
}

/** A day as a moment: what came later on it stands later. */
const at = (day, late) => Date.parse(day + (late ? 'T18:00:00' : 'T12:00:00'))
/**
 * What the papers and the payments say happened with a client or on a project, in no order:
 * [{ id, at (ms), kind: 'given', 'answer' or 'paid', version, doc, payment, day, ... }]. A paper that was sent by email is left out: the email says it.
 */
export function eventsOf(store, about) {
  const v = (rec, field) => store.value(rec, field)
  const project = about.type === 'project'
  const mine = new Set(project ? [about.id] : store.list('project', { where: { customer: about.id } }).map((rec) => rec.id))
  const mailed = new Set(store.list('message').filter((rec) => v(rec, 'state') === 'sent' && (v(rec, 'kind') || 'paper') === 'paper').map((rec) => v(rec, 'version')))
  const bills = project ? invoicesOn(store, about.id).sent : Array.from(bookOf(store).invoices.values()).filter((one) => one.client === about.id)
  const onBills = new Set(bills.flatMap((one) => [...one.versions, ...one.notes]).map((rec) => rec.id))
  const given = store.list('version').filter(whole(store)).filter((rec) => onBills.has(rec.id) || mine.has(v(rec, 'project')) || (!project && v(rec, 'customer') === about.id)).filter((rec) => !mailed.has(rec.id))
    .map((rec) => ({ id: 'given-' + rec.id, at: Date.parse(v(rec, 'at')) || at(v(rec, 'copy').day), kind: 'given', version: rec, day: v(rec, 'copy').day }))
  const answers = store.list('document').filter((doc) => mine.has(v(doc, 'project')) || (!project && v(doc, 'customer') === about.id)).filter((doc) => ['accepted', 'declined'].includes(v(doc, 'answer')) && v(doc, 'answerDay'))
    .map((doc) => ({ id: 'answer-' + doc.id, at: Math.max(at(v(doc, 'answerDay'), true), ...versionsOf(store, doc.id).slice(-1).map((one) => (v(one, 'copy').day === v(doc, 'answerDay') ? Date.parse(v(one, 'at')) + 1 : 0))), kind: 'answer', doc, answer: v(doc, 'answer'), day: v(doc, 'answerDay') }))
  const paid = bills.flatMap((bill) => bill.payments.map((payment) => ({ id: 'paid-' + payment.id, at: at(v(payment, 'day') || bill.day, true), kind: 'paid', payment, bill, day: v(payment, 'day') || bill.day })))
  return [...given, ...answers, ...paid]
}
