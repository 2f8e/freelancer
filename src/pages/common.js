// What the pages about clients and projects share: how a row says what it is about, and fields that take a day, an
// amount or an address and show what they understood.
import { clientOf, contactOf, contactsOf, isFollowUp, lastTouch, nameOf, nextFollowUp, projectsIn, stateOf } from '../parts/crm-read.js'
import { agoWords, amount, dayWords, dueWords, readAmount, readDays, readDue, readEmail } from '../parts/crm-words.js'
import { standing } from '../parts/time-report.js'
import { dayOf } from '../parts/time-count.js'
import { hours, readLength } from '../parts/time-words.js'

export const todayOf = (ctx) => dayOf(ctx.now())
export const currencyOf = (ctx) => (ctx.store.get('ws') && ctx.store.value(ctx.store.get('ws'), 'currency')) || 'USD'
export const count = (n, one, many) => n + ' ' + (n === 1 ? one : many)

// ---- fields ----

/** For openForm and recordField alike: read(text) and show(value). */
export const daySmart = (ctx) => ({ placeholder: 'tomorrow, fri, jan 8\u2026', read: (text) => readDue(text, todayOf(ctx)), show: (day) => dayWords(day, todayOf(ctx)) })
export const moneySmart = (ctx) => ({ mode: 'decimal', read: readAmount, show: (cents) => amount(cents, currencyOf(ctx)) })
export const lengthSmart = (ctx) => ({
  placeholder: '40h, 12:30',
  read(text) {
    const got = readLength(text, todayOf(ctx), 'h')
    return got.ok && got.minutes ? { value: got.minutes } : { problem: 'Not a length. Try \u201c40h\u201d or \u201c12:30\u201d.' }
  },
  show: (minutes) => hours(minutes * 60) + ' h',
})
export const emailSmart = { type: 'text', mode: 'email', read: readEmail, show: (text) => text }
export const daysSmart = { mode: 'numeric', read: readDays, show: (n) => count(n, 'day', 'days') }

// ---- words ----

const STATES = { lead: { word: 'Lead', tone: 'info' }, open: { word: 'Open', tone: 'good' }, done: { word: 'Finished', tone: 'plain' }, lost: { word: 'Lost', tone: 'plain' } }
export const stateMarkOf = (store, project) => STATES[stateOf(store, project)]

/** How a project is billed: "$90 an hour", "$2,500 fixed", or nothing when no amount was agreed. */
export function billingWords(ctx, project) {
  const { store } = ctx
  const fixed = store.value(project, 'billing') === 'fixed'
  const cents = store.value(project, fixed ? 'price' : 'rate')
  return cents === null ? '' : amount(cents, currencyOf(ctx)) + (fixed ? ' fixed' : ' an hour')
}
/** The time spent, against the budget when there is one: "12:30 of 40:00 h". Nothing before any time. */
export function spentWords(ctx, project) {
  const { seconds, budget } = standing(ctx.store, project, ctx.now())
  return seconds === 0 && budget === null ? '' : hours(seconds) + (budget === null ? ' h' : ' of ' + hours(budget) + ' h')
}
/** What a follow-up is about, in its own words, else plainly. */
export const followWords = (store, rec) => store.value(rec, 'text') || 'Follow up'
/** The day of a follow-up as a state: a colour once it is due. */
export function dueState(ctx, rec) {
  const due = ctx.store.value(rec, 'due')
  if (due === null) return null
  const today = todayOf(ctx)
  return { word: dueWords(due, today), tone: due < today ? 'bad' : due === today ? 'warn' : 'plain' }
}
export const pathOf = (rec) => rec.type + '/' + rec.id

// ---- rows ----

export function leadRow(ctx, rec) {
  const { store } = ctx
  const client = clientOf(store, rec)
  const next = nextFollowUp(store, { type: 'project', id: rec.id })
  const expected = store.value(rec, 'expected')
  const today = todayOf(ctx)
  const last = lastTouch(store, rec)
  return {
    id: rec.id,
    title: nameOf(store, rec),
    line: client ? nameOf(store, client) : 'No client yet',
    facts: [expected !== null && 'about ' + amount(expected, currencyOf(ctx)), next ? followWords(store, next) : last < today ? 'last contact ' + agoWords(last, today) : 'new today'],
    state: next ? dueState(ctx, next) : null,
    path: pathOf(rec),
  }
}
export function workRow(ctx, rec) {
  const { store } = ctx
  const client = clientOf(store, rec)
  const next = nextFollowUp(store, { type: 'project', id: rec.id })
  return {
    id: rec.id,
    title: nameOf(store, rec),
    line: client ? nameOf(store, client) : '',
    facts: [next && followWords(store, next), spentWords(ctx, rec), billingWords(ctx, rec)],
    state: next ? dueState(ctx, next) : null,
    path: pathOf(rec),
  }
}
export function clientRow(ctx, rec) {
  const { store } = ctx
  const [contact] = contactsOf(store, rec.id)
  const mine = (all) => all.filter((one) => store.value(one, 'customer') === rec.id).length
  const [open, leads] = [mine(projectsIn(store, 'open')), mine(projectsIn(store, 'lead'))]
  const reach = contact ? [store.value(contact, 'name'), store.value(contact, 'phone') || store.value(contact, 'email')] : [store.value(rec, 'phone') || store.value(rec, 'email')]
  return {
    id: rec.id,
    title: nameOf(store, rec),
    line: reach.filter(Boolean).join(' \u00b7 '),
    facts: [open > 0 && count(open, 'open project', 'open projects'), leads > 0 && count(leads, 'lead', 'leads')],
    done: store.value(rec, 'archived') === true,
    path: pathOf(rec),
  }
}
/** What stands beside the name of a project or client in Search and in a list to choose from. */
export function aboutLine(ctx, rec) {
  const { store } = ctx
  if (rec.type === 'customer') return 'Client'
  const client = clientOf(store, rec)
  return [STATES[stateOf(store, rec)].word, client && nameOf(store, client)].filter(Boolean).join(' \u00b7 ')
}
export const reachWords = (ctx, project) => {
  const contact = contactOf(ctx.store, project)
  return contact ? [ctx.store.value(contact, 'name'), ctx.store.value(contact, 'phone')].filter(Boolean).join(', ') : ''
}
export const kindWords = (store, rec) => (isFollowUp(store, rec) ? 'Follow-up' : { note: 'Note', call: 'Call', meeting: 'Meeting' }[store.value(rec, 'kind')])
