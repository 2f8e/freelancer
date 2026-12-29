// What the pages about clients and projects share: how a row says what it is about, and fields that take a day, an
// amount or an address and show what they understood.
import { clientOf, contactOf, isFollowUp, lastTouch, nameOf, nextFollowUp, stateOf } from '../parts/crm-read.js'
import { readDays, readEmail } from '../parts/crm-words.js'
import { colourOf } from '../parts/time-colour.js'
import { agoWords, dayWords, dueWords, readDue, readMonth, roughOf, roughSpan, shortDay } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { dayPick, monthPick } from '../shell/calendar.js'
import { initials } from '../shell/pieces.js'
import { count, currencyOf, todayOf, weekStartOf } from './time-common.js'
import { billingWords, budgetState, spentWords } from './time-work.js'

// ---- fields ----

/** For openForm and recordField alike: read(text) and show(value). */
export const daySmart = (ctx) => ({
  placeholder: 'tomorrow, fri, jan 8\u2026',
  read: (text) => readDue(text, todayOf(ctx)),
  show: (day) => dayWords(day, todayOf(ctx)),
  pick: dayPick(ctx, { first: () => weekStartOf(ctx), quick: [{ label: 'Today', days: 0 }, { label: 'Tomorrow', days: 1 }, { label: 'In a week', days: 7 }] }),
})
/** The last day of something that goes on for months. "June 2028" is its last day, and the calendar opens on the months. */
export function untilSmart(ctx) {
  const pick = monthPick(ctx, { first: () => weekStartOf(ctx) })
  const whole = (day) => (day ? roughOf(day.slice(0, 7) + '-01', day) || day : null)
  return { ...daySmart(ctx),
    read(text) {
      const got = readMonth(text, todayOf(ctx), true)
      return got.problem ? { problem: got.problem } : { value: roughSpan(got.value)[1] }
    },
    pick: { ...pick, open: (anchor, opts) => pick.open(anchor, { ...opts, value: whole(opts.value), put: (value) => opts.put(value && roughSpan(value)[1]) }) } }
}
export const emailSmart = { type: 'text', mode: 'email', read: readEmail, show: (text) => text }
export const daysSmart = { mode: 'numeric', read: readDays, show: (n) => count(n, 'day', 'days') }

// ---- words ----

/** A day in a column of a table: "Nov 26", and with its year when that is another. */
export const dateWords = (day, today) => shortDay(day) + (day.slice(0, 4) === today.slice(0, 4) ? '' : ', ' + day.slice(0, 4))
const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']
/** A number at the start of a sentence. */
export const many = (n) => NUMBERS[n] || String(n)

const STATES = { lead: { word: 'Lead', tone: 'info' }, open: { word: 'Open', tone: 'good' }, done: { word: 'Finished', tone: 'plain' }, lost: { word: 'Lost', tone: 'plain' } }
export const stateMarkOf = (store, project) => STATES[stateOf(store, project)]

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
/** The mark of a project: two letters on its colour, the same wherever it stands. Whatever is no project has none of its own. */
export const markOf = (ctx, rec, name = nameOf(ctx.store, rec)) => ({ text: initials(name), colour: rec && rec.type === 'project' ? colourOf(ctx.store, rec) : null })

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
    state: (next && dueState(ctx, next)) || budgetState(ctx, rec),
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

/** What was typed before in a field of these records, the newest first, then what is usual: options for a picker. */
export function saidBefore(ctx, type, field, usual = []) {
  const used = ctx.store.list(type).map((rec) => ctx.store.value(rec, field)).filter(Boolean).reverse()
  return Array.from(new Set([...used, ...usual])).map((one) => ({ id: one, label: one }))
}
