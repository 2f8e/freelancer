// The days of an invoice that comes again (docs/app/DESIGN.md, section 6, "What comes again"): which day is next, and which
// time it is for. Pure, and nothing here is stored. bill-read.js asks it which hours are included in a retainer.
import { addDays, monthOf, shortDay } from './time-days.js'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MOST = 3000 // a file may hold anything: nobody bills more often than that
const list = (x) => (Array.isArray(x) ? x : [])

/** The day a number of its steps after the first one; before it when `k` is below zero. The 31st is the last day of a shorter month. */
export function dayAt({ first, unit, every }, k) {
  const n = Math.max(1, every || 1) * k
  if (unit === 'week') return addDays(first, 7 * n)
  const [start, end] = monthOf(first, unit === 'year' ? 12 * n : n)
  return [addDays(start, Number(first.slice(8)) - 1), end].sort()[0]
}
/** The time the invoice of step `k` is for: ahead of its day, or behind it. */
export const spanAt = (plan, k) => (plan.covers === 'past' ? { first: dayAt(plan, k - 1), last: addDays(dayAt(plan, k), -1) } : { first: dayAt(plan, k), last: addDays(dayAt(plan, k + 1), -1) })

/** A plan as plain values, or null when it has no day to begin with. */
export function planOf(store, rec) {
  const v = (field) => store.value(rec, field)
  if (!v('first')) return null
  return { id: rec.id, first: v('first'), unit: v('unit'), every: Math.max(1, v('every') || 1), covers: v('covers'), until: v('until'), through: v('through'), skipped: list(v('skipped')), project: v('project'), minutes: v('minutes'), rate: v('rate') }
}
/** Its steps up to a day, and not beyond its last one: [{ k, day, skipped, span }]. */
export function stepsTo(plan, day) {
  const last = plan.until && plan.until < day ? plan.until : day
  const out = []
  for (let k = 0; k < MOST && dayAt(plan, k) <= last; k++) out.push({ k, day: dayAt(plan, k), skipped: plan.skipped.includes(dayAt(plan, k)), span: spanAt(plan, k) })
  return out
}
/** The first step nobody has dealt with yet, or null when none comes any more. */
export function nextStep(plan) {
  for (let k = 0; k < MOST; k++) {
    const day = dayAt(plan, k)
    if (plan.until && day > plan.until) return null
    if (!plan.through || day > plan.through) return { k, day, skipped: false, span: spanAt(plan, k) }
  }
  return null
}

/** The time a retainer includes hours in, up to a day: [{ first, last }]. What was left out includes none. */
export const spansTo = (plan, day) => (plan.minutes === null ? [] : stepsTo(plan, plan.covers === 'past' ? dayAt(plan, stepsTo(plan, day).length) : day).filter((one) => !one.skipped).map((one) => one.span).filter((one) => one.first <= day))
/** Retainers by the project whose hours they include: Map: id → [plan]. */
export function retainersOf(store) {
  const all = new Map()
  for (const rec of store.list('repeat')) {
    const plan = planOf(store, rec)
    if (plan && plan.minutes !== null && plan.project) all.set(plan.project, (all.get(plan.project) || []).concat(plan))
  }
  return all
}
/**
 * Which hours a retainer has, for entries up to the day `last`: fits(project, day). Those stand on its next invoice and are
 * not billed by themselves.
 */
export function includedUntil(store, last) {
  const spans = new Map(Array.from(retainersOf(store), ([project, plans]) => [project, plans.flatMap((plan) => spansTo(plan, last))]))
  return (project, day) => (spans.get(project) || []).some((one) => one.first <= day && day <= one.last)
}

/** The time an invoice is for, in words: "January 2027", "2027", "Jan 15 to Feb 14, 2027". */
export function spanName({ first, last }) {
  const [y, m, d] = first.split('-').map(Number)
  const year = last.slice(0, 4)
  if (d === 1 && last === monthOf(first)[1]) return MONTHS[m - 1] + ' ' + y
  if (d === 1 && first.slice(5) === '01-01' && last === y + '-12-31') return String(y)
  return shortDay(first) + (first.slice(0, 4) === year ? '' : ', ' + y) + ' to ' + shortDay(last) + ', ' + year
}
