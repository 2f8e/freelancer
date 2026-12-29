// Looking ahead (docs/app/DESIGN.md, section 15): how full the coming weeks are, and what money should come in which month. Pure,
// and nothing here is stored but what somebody planned: the days of a project, and the hours of a week. `today` is handed in.
import { bookOf, unbilled, worthBilling } from './bill-read.js'
import { payTime } from './clients-read.js'
import { clientOf, projectsIn, stateOf } from './crm-read.js'
import { payDaysOf } from './money-read.js'
import { totalsOf } from './paper-copy.js'
import { itemsOf, papersIn, standOf } from './paper-read.js'
import { feeOf, hoursIn, linesOfPlan } from './repeat-read.js'
import { planOf, retainersOf, spansTo, stepsTo } from './repeat-plan.js'
import { leadsOf } from './sales-read.js'
import { budgetLine } from './time-budget.js'
import { addDays, daysBetween, monthOf, weekdayOf, weekOf } from './time-days.js'
import { entriesOf, spent } from './time-report.js'

export const WEEKS = 8
export const MONTHS = 6
const USUAL = 2400 // a week of 40 hours, only to tell a short week from a whole one while nobody has said how long theirs is
const FAR = 1100 // days: a file may hold any day, and nobody plans further
const homeOf = (store) => (store.get('ws') && store.value(store.get('ws'), 'currency')) || 'USD'
const wsOf = (store, field) => (store.get('ws') ? store.value(store.get('ws'), field) : null)
const later = (a, b) => (a > b ? a : b)

// ---- the hours of a week ----

/** The name a week has in the file: its Monday, on whatever day somebody's week begins. */
export const weekKey = (day, weekStart) => weekOf(weekOf(day, weekStart)[6], 1)[0]
/** Minutes somebody has for clients in the week of a day: { minutes (null: nobody said), own (said for this week only) }. */
export function hoursOf(store, day, weekStart) {
  const others = wsOf(store, 'weekOthers')
  const other = others && typeof others === 'object' ? others[weekKey(day, weekStart)] : null
  const own = Number.isInteger(other) && other >= 0
  return { minutes: own ? other : wsOf(store, 'weekMinutes'), own }
}
/** Say how long somebody works in the week of a day; null: as long as usual. */
export function setWeek(store, day, weekStart, minutes) {
  const others = { ...(wsOf(store, 'weekOthers') || {}) }
  if (minutes === null) delete others[weekKey(day, weekStart)]
  else others[weekKey(day, weekStart)] = minutes
  store.tx('Change the hours of a week', (t) => t.update('ws', { weekOthers: Object.keys(others).length ? others : null }))
}

// ---- what is left of a project ----

const quotedMinutes = (store, id) => {
  const [doc] = papersIn(store, id, 'quote').map((one) => ({ one, c: one.c })).sort((a, b) => (a.c < b.c ? 1 : -1))
  if (!doc) return null
  const { last } = standOf(store, doc.one, '2000-01-01')
  const items = last ? store.value(last, 'copy').items : itemsOf(store, doc.one)
  return items.filter((one) => !one.optional).reduce((sum, one) => sum + (one.minutes || 0), 0) || null
}
/** Minutes that are left to be worked on it, and what says so: { minutes, from: 'budget', 'tasks' or 'quote' }, or null. */
export function leftOf(store, project) {
  const budget = store.value(project, 'budget')
  const done = (id) => (spent(store).get(id) || 0) / 60
  if (budget > 0) return { minutes: Math.max(0, budget - done(project.id)), from: 'budget' }
  const tasks = store.children(project.id, 'task').filter((task) => store.value(task, 'archived') !== true && store.value(task, 'estimate') > 0)
  if (tasks.length) return { minutes: tasks.reduce((sum, task) => sum + Math.max(0, store.value(task, 'estimate') - done(task.id)), 0), from: 'tasks' }
  const quoted = stateOf(store, project) === 'lead' ? quotedMinutes(store, project.id) : null
  return quoted ? { minutes: quoted, from: 'quote' } : null
}

/**
 * Every open project and lead: [{ project, lead, left (minutes, or null), from, start, due, late, first, last, how }]. `first` to `last`: the days
 * its work is spread over, null when nothing says where it belongs. `how`: 'due' (somebody said until when), 'pace' (at that of the last
 * weeks), 'retainer' (its hours come again), 'done' (none are left) or null.
 */
export function plansOf(store, today) {
  const retainers = retainersOf(store)
  return projectsIn(store, 'open', 'lead').map((project) => {
    const lead = stateOf(store, project) === 'lead'
    const [start, due] = ['start', 'due'].map((field) => store.value(project, field))
    const { minutes = null, from = null } = leftOf(store, project) || {}
    const one = { project, lead, left: minutes, from, start, due, late: !!due && due < today, first: null, last: null, how: null }
    const goes = (retainers.get(project.id) || []).filter((plan) => spansTo(plan, addDays(today, 7 * WEEKS)).some((span) => span.last >= today))
    if (!lead && goes.length) return { ...one, left: null, from: null, how: 'retainer', retainers: goes }
    if (minutes === 0) return { ...one, how: 'done' }
    const first = later(today, start || '')
    if (due) return { ...one, first, last: later(first, due), how: 'due' }
    if (lead || minutes === null || first > today) return one
    const line = budgetLine(store, project, today)
    return line && line.lasts ? { ...one, first, last: line.lasts, how: 'pace' } : one
  })
}

// ---- how full the weeks are ----

/** Minutes over the days from one to another: [{ day, minutes }]. More on a day of a week with more hours, none on a weekend unless there is nothing else. */
function spread(store, minutes, first, last, weekStart) {
  const n = Math.min(FAR, Math.max(0, daysBetween(first, last))) + 1
  const days = Array.from({ length: n }, (_, i) => addDays(first, i))
  const had = new Map()
  const hours = (day) => {
    const key = weekKey(day, weekStart)
    if (!had.has(key)) had.set(key, hoursOf(store, day, weekStart).minutes ?? USUAL)
    return had.get(key)
  }
  const works = (day) => ![0, 6].includes(weekdayOf(day))
  for (const weight of [(day) => (works(day) ? hours(day) : 0), (day) => (works(day) ? 1 : 0), () => 1]) {
    const all = days.map((day) => ({ day, weight: weight(day) })).filter((one) => one.weight > 0)
    const sum = all.reduce((total, one) => total + one.weight, 0)
    if (sum > 0) return all.map((one) => ({ day: one.day, minutes: (minutes * one.weight) / sum }))
  }
  return []
}
/** The planned minutes of a project by day, up to a day. */
function daysOf(store, plan, today, until, weekStart) {
  if (plan.how === 'retainer') {
    return plan.retainers.flatMap((one) => spansTo(one, until).filter((span) => span.last >= today).flatMap((span) => {
      const left = span.first <= today ? Math.max(0, hoursIn(store, one, span).left) : one.minutes
      return spread(store, left, later(span.first, today), span.last, weekStart)
    })).filter((one) => one.day <= until)
  }
  return plan.first && plan.left ? spread(store, plan.left, plan.first, plan.last, weekStart).filter((one) => one.day <= until) : []
}

/**
 * The coming weeks: [{ id (its first day), first, last, has (minutes somebody has, or null), own, done (worked already, only this week), sure,
 * maybe, parts: [{ project, lead, minutes }] }]. `sure`: planned on open projects; `maybe`: on leads, if they come.
 */
export function weeksAhead(store, today, weekStart = 0, now = 0, n = WEEKS) {
  const begin = weekOf(today, weekStart)[0]
  const weeks = Array.from({ length: n }, (_, i) => {
    const [first, last] = [addDays(begin, 7 * i), addDays(begin, 7 * i + 6)]
    const { minutes, own } = hoursOf(store, first, weekStart)
    return { id: first, first, last, has: minutes, own, done: 0, sure: 0, maybe: 0, parts: [] }
  })
  weeks[0].done = entriesOf(store, { first: begin, last: weeks[0].last }, now).reduce((sum, one) => sum + one.seconds, 0) / 60
  const plans = plansOf(store, today)
  for (const plan of plans) {
    for (const { day, minutes } of daysOf(store, plan, today, weeks[n - 1].last, weekStart)) {
      const week = weeks[Math.floor(daysBetween(begin, day) / 7)]
      const part = week.parts.find((one) => one.project === plan.project) || week.parts[week.parts.push({ project: plan.project, lead: plan.lead, minutes: 0 }) - 1]
      part.minutes += minutes
      week[plan.lead ? 'maybe' : 'sure'] += minutes
    }
  }
  for (const week of weeks) week.parts.sort((a, b) => a.lead - b.lead || b.minutes - a.minutes)
  return { weeks, plans }
}
/** Minutes that are free in a week, below zero when it holds too much; null when nobody said how long it is. */
export const freeIn = (week) => (week.has === null ? null : week.has - week.done - week.sure)

// ---- what money comes when ----

/**
 * Money by the month it should be there: { months: [{ id: '2027-01', first, last, billed, coming, leads, list }], more (the same, after the last
 * of them, or null), loose (what no day is known of), slip (days clients usually take beyond the last one), others (invoices in another
 * currency, in none of the sums) }. An entry of a list is { kind, day, cents, project, client, id, serial, due }, in cents; kind:
 *   'invoice'  what is open of one                                        → billed
 *   'draft', 'bill' (could be billed today), 'price' (the rest of a fixed price, at the end), 'hours' (planned ones), 'repeat'   → coming
 *   'lead'     what a lead could be worth                                  → leads
 */
export function moneyAhead(store, today, weekStart = 0, n = MONTHS) {
  const home = homeOf(store)
  const { invoices, drafts } = bookOf(store)
  const pays = payTime(store, Array.from(invoices.values()))
  const slip = Math.max(0, pays ? pays.after : 0)
  const months = Array.from({ length: n }, (_, i) => {
    const [first, last] = monthOf(today, i)
    return { id: first.slice(0, 7), first, last }
  }).map((one) => ({ ...one, billed: 0, coming: 0, leads: 0, list: [] }))
  const end = months[n - 1].last
  const more = { id: 'more', first: null, last: null, billed: 0, coming: 0, leads: 0, list: [] }
  const loose = []
  const put = (one) => {
    if (!(one.cents > 0)) return
    if (one.day === null) return void loose.push(one)
    const month = months.find((each) => one.day <= each.last) || more
    month[one.kind === 'invoice' ? 'billed' : one.kind === 'lead' ? 'leads' : 'coming'] += one.cents
    month.list.push(one)
  }
  const client = (id) => (id && store.get(id)) || null
  const paid = (day, who) => addDays(day, payDaysOf(store, who) + slip)

  let others = 0
  for (const one of invoices.values()) {
    if (one.open <= 0) continue
    if ((one.currency || home) !== home) others += 1
    else put({ kind: 'invoice', id: one.id, serial: one.serial, due: one.due, day: later(today, addDays(one.due || today, slip)), cents: one.open, project: null, client: one.client })
  }
  for (const doc of drafts) {
    const who = client(store.value(doc, 'customer'))
    put({ kind: 'draft', id: doc.id, day: paid(today, who), cents: totalsOf(itemsOf(store, doc), null).net, project: store.value(doc, 'project'), client: who && who.id })
  }

  const plans = new Map(plansOf(store, today).map((plan) => [plan.project.id, plan]))
  for (const work of unbilled(store).filter(worthBilling)) {
    const plan = plans.get(work.key)
    const rest = work.state === 'open' && work.price ? work.price.left : 0 // the price of a project that is not finished waits for its end
    const mine = { project: work.project, client: work.client, id: work.key, name: work.name }
    put({ ...mine, kind: 'bill', day: paid(today, client(work.client)), cents: work.sum - rest })
    put({ ...mine, kind: 'price', day: plan && plan.last ? paid(plan.last, client(work.client)) : plan && plan.how === 'done' ? paid(today, client(work.client)) : null, cents: rest })
  }
  for (const plan of plans.values()) {
    const rate = store.value(plan.project, 'rate')
    if (plan.lead || plan.how === 'retainer' || store.value(plan.project, 'billing') === 'fixed' || !(rate > 0)) continue
    const who = clientOf(store, plan.project)
    const mine = { kind: 'hours', id: plan.project.id, project: plan.project.id, client: who && who.id }
    if (!plan.first && plan.left) put({ ...mine, day: null, cents: Math.round((plan.left * rate) / 60) })
    const by = new Map()
    for (const { day, minutes } of daysOf(store, plan, today, end, weekStart)) by.set(day.slice(0, 7), (by.get(day.slice(0, 7)) || 0) + minutes)
    for (const [month, minutes] of by) {
      const closes = monthOf(month + '-01')[1]
      put({ ...mine, day: paid(plan.last < closes ? plan.last : closes, who), cents: Math.round((minutes * rate) / 60), minutes })
    }
  }
  for (const rec of store.list('repeat')) {
    const plan = planOf(store, rec)
    const cents = feeOf(linesOfPlan(store, rec))
    const who = client(store.value(rec, 'customer')) || (plan && plan.project && store.get(plan.project) ? clientOf(store, store.get(plan.project)) : null)
    for (const step of plan ? stepsTo(plan, end).filter((one) => !one.skipped && (!plan.through || one.day > plan.through)) : []) {
      const day = paid(later(today, step.day), who)
      if (day <= end) put({ kind: 'repeat', id: rec.id, day, cents, due: step.day, project: plan.project, client: who && who.id })
    }
  }
  for (const { project, worth } of leadsOf(store, today)) {
    const plan = plans.get(project.id)
    const who = clientOf(store, project)
    put({ kind: 'lead', id: project.id, project: project.id, client: who && who.id, day: plan && plan.last ? paid(plan.last, who) : null, cents: worth ? worth.cents : 0, sure: worth ? worth.sure : false })
  }
  for (const one of [...months, more]) one.list.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : b.cents - a.cents))
  loose.sort((a, b) => b.cents - a.cents)
  return { months, more: more.list.length ? more : null, loose, slip, others }
}

/** Plan the work on a project: from when, until when, and how long it may take. */
export function planWork(store, id, { start = null, due = null, budget }) {
  store.tx('Plan the work', (t) => t.update(id, { start, due, ...(budget === undefined ? {} : { budget }) }))
}
