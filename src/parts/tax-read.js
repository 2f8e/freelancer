// A year of taxes (docs/app/DESIGN.md, "Tax time"): what counts as income and as a cost, what it comes to with the tax system somebody
// chose, what to set aside, what to pay by when. Pure. What it does not know it does not make up; all of it is an estimate.
import { PlanfileError } from '../core/errors.js'
import { bookOf } from './bill-read.js'
import { yearOf } from './spend-read.js'
import { systemOf } from './tax.js'
import { addDays, daysBetween } from './time-days.js'

const wsOf = (store, field) => (store.get('ws') ? store.value(store.get('ws'), field) : null)
const plain = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
const EARLY = 60 // days: a year is not worked out from fewer, or one payment in January would make somebody rich

export const taxSystem = (store) => systemOf(wsOf(store, 'taxSystem'))
/** What somebody answered for a year; what stands still, such as how they file, is taken from the year before until they say otherwise. */
export function saysOf(store, year) {
  const all = plain(wsOf(store, 'taxYears'))
  if (all[year]) return plain(all[year])
  const { status, state, share } = plain(all[Object.keys(all).filter((one) => Number(one) < year).sort().pop()])
  return JSON.parse(JSON.stringify({ status, state, share }))
}
export function setSystem(store, id, year, says) {
  store.tx('Change what taxes are worked out from', (t) => t.update('ws', { taxSystem: id, taxYears: { ...plain(wsOf(store, 'taxYears')), [year]: says } }))
}
/** The line a kind of cost goes to: what somebody chose, else the usual one. 'none': it is no cost of the business. */
export function lineFor(store, system, kind) {
  const mine = plain(plain(wsOf(store, 'taxLines'))[system.id])
  return mine[kind.trim().toLowerCase()] || system.lineOf(kind)
}
export function setLine(store, system, kind, line) {
  const all = plain(wsOf(store, 'taxLines'))
  const { [kind.trim().toLowerCase()]: _, ...mine } = plain(all[system.id])
  const next = line === system.lineOf(kind) ? mine : { ...mine, [kind.trim().toLowerCase()]: line } // the usual one need not be said
  store.tx('Choose the line of a cost', (t) => t.update('ws', { taxLines: { ...all, [system.id]: next } }))
}

// ---- what was paid ----

export const paidOf = (store, year) => store.list('tax').filter((rec) => store.value(rec, 'year') === year).sort((a, b) => ((store.value(a, 'day') || '') < (store.value(b, 'day') || '') ? -1 : 1))
export function addTax(store, { year, day, amount, to = null, note = null }) {
  if (!(amount > 0)) throw new PlanfileError('E_VALIDATION', 'a tax payment needs an amount', {})
  return store.tx('Enter a tax payment', (t) => t.create('tax', { year, day, amount, to, note }))
}
export const removeTax = (store, id) => store.tx('Delete tax payment', (t) => t.remove(id))

// ---- a year ----

/** The part of each payment that is sales tax somebody collected: Map: id of the payment → cents. */
function collected(store) {
  const book = bookOf(store)
  const parts = new Map()
  const sum = (list, field) => list.reduce((cents, rec) => cents + (store.value(rec, 'copy').totals[field] || 0), 0)
  for (const [doc, payments] of book.paidFor) for (const payment of payments) {
    const one = book.invoices.get(doc) || book.invoices.get(store.value(payment, 'document')) // the invoice in its place may be a draft still
    if (!one) continue
    const left = sum(one.versions, 'total') > sum(one.notes, 'total') ? one.notes : [] // all of it was taken back: then as it was billed
    const [total, tax] = ['total', 'tax'].map((field) => sum(one.versions, field) - sum(left, field))
    if (total > 0 && tax > 0) parts.set(payment.id, Math.round(((store.value(payment, 'amount') || 0) * tax) / total))
  }
  return parts
}

/** Income and costs of a year, as the system counts them: { came, collected, lines: [{ id, label, cents, spent, kinds, extra }], profit, list, undated, others }. */
export function booksOf(store, year, system, until = null) {
  const parts = collected(store)
  const home = wsOf(store, 'currency') || 'USD'
  const all = yearOf(store, year)
  const list = all.list.filter((one) => one.currency === home && (!until || one.day <= until)).map((one) => ({ ...one, tax: one.kind === 'in' ? parts.get(one.id) || 0 : 0, line: one.kind === 'in' ? null : lineFor(store, system, one.category) }))
  const income = list.filter((one) => one.kind === 'in')
  const sorted = new Map()
  const at = (id) => {
    if (!sorted.has(id)) sorted.set(id, { id, spent: 0, cents: 0, kinds: new Map(), extra: [] })
    return sorted.get(id)
  }
  for (const one of list) {
    if (one.kind === 'in') continue
    const line = at(one.line)
    line.spent -= one.amount
    line.kinds.set(one.category, (line.kinds.get(one.category) || 0) - one.amount)
  }
  for (const one of until ? [] : system.extra(year, saysOf(store, year))) at(one.line).extra.push(one)
  const lines = Array.from(sorted.values()).map((one) => ({ ...one, cents: one.id === 'none' ? 0 : system.counts(one.id, one.spent) + one.extra.reduce((sum, each) => sum + each.cents, 0), kinds: Array.from(one.kinds, ([kind, spent]) => ({ kind, spent })).sort((a, b) => b.spent - a.spent) }))
  const order = (system.lines || []).map((one) => one.id)
  lines.sort((a, b) => (a.id === 'none') - (b.id === 'none') || order.indexOf(a.id) - order.indexOf(b.id))
  const sum = (rows, field) => rows.reduce((cents, one) => cents + one[field], 0)
  const came = sum(income, 'amount') - sum(income, 'tax')
  return { came, collected: sum(income, 'tax'), lines, costs: sum(lines, 'cents'), profit: came - sum(lines, 'cents'), list, undated: all.undated, others: all.others }
}

/**
 * How a year stands: { year, system, says, books, over (the year is), expected (the profit of the whole year), guess: 'said', 'over', 'last' or
 * 'so far', estimate, share (of each cent of profit, 0 to 1), paid, aside (what should lie ready now), dues: [{ id, first, last, day, needed, rest,
 * state: 'paid', 'late', 'next' or 'later' }], contractors (who got so much that a form about it is due), large (single costs that belong on another line), currency (false: the workspace has another one) }, or null while no system is chosen.
 */
export function taxYear(store, year, today) {
  const system = taxSystem(store)
  if (!system) return null
  const says = saysOf(store, year)
  const books = booksOf(store, year, system)
  const [first, last] = [year + '-01-01', year + '-12-31']
  const over = today > last
  const begun = today >= first
  const days = daysBetween(first, over ? last : today) + 1
  const whole = daysBetween(first, last) + 1
  const before = !over && days < EARLY ? booksOf(store, year - 1, system).profit : 0
  const [expected, guess] = over ? [books.profit, 'over'] : Number.isFinite(says.expected) ? [says.expected, 'said'] : before > 0 ? [before, 'last'] : [begun ? Math.round((books.profit * whole) / Math.max(days, EARLY)) : 0, 'so far']
  const estimate = system.estimate(year, expected, says)
  const share = expected > 0 ? Math.max(0, estimate.total) / expected : 0
  const payments = paidOf(store, year)
  const sum = (some) => some.reduce((cents, rec) => cents + (store.value(rec, 'amount') || 0), 0)
  const paid = sum(payments)
  const federal = sum(payments.filter((rec) => store.value(rec, 'to') !== 'state'))

  const dues = system.dues(year)
  /** The profit up to the end of a part of the year; of one that is not over yet, its share of what the year should bring. */
  const until = (i) => (dues[i].last < today ? booksOf(store, year, system, dues[i].last).profit : Math.max(0, (expected * (daysBetween(first, dues[i].last) + 1)) / whole))
  let covered = federal
  const needed = system.needed(year, until, says, expected)
  const list = dues.map((due, i) => {
    const rest = Math.max(0, needed[i] - covered)
    covered += rest
    return { ...due, needed: needed[i], rest }
  })
  const next = list.find((one) => one.day >= today)
  for (const one of list) one.state = one.rest === 0 && (one.day < today || one === next || federal > 0) ? 'paid' : one.day < today ? 'late' : one === next ? 'next' : 'later'

  const report = system.report(year)
  const people = new Map()
  for (const one of report ? books.list.filter((each) => each.line === report.line && each.who) : []) people.set(one.who, (people.get(one.who) || 0) - one.amount)
  const { large } = system
  return {
    large: large ? books.list.filter((one) => one.kind === 'out' && one.category.trim().toLowerCase() === large.kind && 0 - one.amount > large.cents && one.line !== large.line) : [],
    year, system, says, books, over, expected, guess, estimate, share, payments, paid, aside: Math.max(0, Math.round(share * Math.max(0, books.profit)) - paid), dues: list, report,
    contractors: Array.from(people, ([name, cents]) => ({ name, cents })).filter((one) => one.cents >= (report ? report.cents : 0)).sort((a, b) => b.cents - a.cents),
    currency: !system.currency || (wsOf(store, 'currency') || 'USD') === system.currency,
  }
}
/** The payment that waits for somebody: one that is late, or the next one from two weeks before its day. Also that of last year in January. */
export function taxWaiting(store, today) {
  const before = known.get(store)
  if (before && before.version === store.version && before.today === today) return before.found
  const found = findWaiting(store, today)
  known.set(store, { version: store.version, today, found })
  return found
}
const known = new WeakMap() // the menu asks with every change
function findWaiting(store, today) {
  const system = taxSystem(store)
  if (!system || !system.dues(2027).length) return null
  const year = Number(today.slice(0, 4))
  for (const one of [year - 1, year]) {
    const said = plain(wsOf(store, 'taxYears'))
    if (!Object.keys(said).some((key) => Number(key) <= one)) continue
    const now = taxYear(store, one, today)
    const due = now.dues.find((each) => each.rest > 0 && ((each.state === 'late' && each.day >= addDays(today, -45)) || (each.state === 'next' && each.day <= addDays(today, 14))))
    if (due && now.currency) return { year: one, due }
  }
  return null
}
