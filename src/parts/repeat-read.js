// Invoices that come again, and retainers: what is due, what stands on the next one, and how many of the included hours are
// used (docs/app/DESIGN.md, section 6). Pure, and nothing here is stored. `today` is handed in.
import { bookOf, settledBefore } from './bill-read.js'
import { hoursDetail } from './bill-words.js'
import { nameOf } from './crm-read.js'
import { timesHours, timesQuantity } from './paper-words.js'
import { nextStep, planOf, spanName, spansTo, stepsTo } from './repeat-plan.js'
import { dayOfEntry, isRunning, secondsOf } from './time-count.js'
import { addDays } from './time-days.js'

const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const words = (x) => (typeof x === 'string' && x.trim() ? x : null)
const whole = (x) => (Number.isInteger(x) ? x : null)
/** What stands on each invoice of a plan. A file may hold anything. */
export const linesOfPlan = (store, rec) => (Array.isArray(store.value(rec, 'lines')) ? store.value(rec, 'lines') : []).filter((one) => one && typeof one === 'object').map((one) => ({ role: ['text', 'heading'].includes(one.role) ? one.role : 'item', text: words(one.text), detail: words(one.detail), quantity: whole(one.quantity), unit: words(one.unit), price: whole(one.price), untaxed: one.untaxed === true }))
/** What they come to, in cents, before tax. */
export const feeOf = (lines) => lines.reduce((sum, one) => sum + (one.role === 'item' && one.price !== null ? timesQuantity(one.price, one.quantity) : 0), 0)
export const projectOfPlan = (store, rec) => store.get(store.value(rec, 'project') || '-') || null

/**
 * The hours of one stretch of a retainer: { span, included, used, over, left, open: [{ id, seconds }], free }, in minutes. `open`: the
 * entries no invoice has yet; `free`: how much of them is still included; `over`: what of them is to be billed.
 */
export function hoursIn(store, plan, span) {
  const { claims } = bookOf(store)
  const project = plan.project && store.get(plan.project)
  const mine = !project ? [] : store.list('time', { where: { project: plan.project } }).filter((entry) => {
    const day = dayOfEntry(entry) || ''
    return store.value(entry, 'billable') === true && !isRunning(entry) && day >= span.first && day <= span.last && (claims.has(entry.id) || !settledBefore(store, project, entry, day))
  })
  const [billed, open] = [mine.filter((one) => claims.has(one.id)), mine.filter((one) => !claims.has(one.id)).map((one) => ({ id: one.id, day: dayOfEntry(one), seconds: secondsOf(one, 0) })).filter((one) => one.seconds > 0).sort((a, b) => byText(a.day, b.day) || byText(a.id, b.id))]
  const minutes = (seconds) => Math.round(seconds / 60)
  const had = minutes(billed.reduce((sum, one) => sum + claims.get(one.id)[0].seconds, 0))
  const now = minutes(open.reduce((sum, one) => sum + one.seconds, 0))
  const free = Math.max(0, plan.minutes - had)
  return { span, included: plan.minutes, used: had + now, left: plan.minutes - had - now, open, now, free, over: Math.max(0, now - free) }
}
/** The stretches of a retainer that are over on a day, with hours no invoice has yet. */
const waitingHours = (store, plan, day) => spansTo(plan, day).filter((one) => one.last < day).map((one) => hoursIn(store, plan, one)).filter((one) => one.open.length > 0)
/** How the stretch of today stands, or null: { span, included, used, left }. */
export function retainerNow(store, rec, today) {
  const plan = planOf(store, rec)
  const span = plan && spansTo(plan, today).find((one) => one.first <= today && today <= one.last)
  return span ? hoursIn(store, plan, span) : null
}
/** The stretches so far, the newest first. */
export const retainerPast = (store, rec, today, n) => {
  const plan = planOf(store, rec)
  return plan ? spansTo(plan, today).slice(-n).reverse().map((one) => hoursIn(store, plan, one)) : []
}
const rateOf = (store, plan) => plan.rate ?? (plan.project && store.get(plan.project) ? store.value(store.get(plan.project), 'rate') : null) ?? null

/**
 * The next invoice of a plan: { rec, plan, day, span, k, closing, lines, sum, more }, or null when none comes any more. `closing`: the
 * plan has ended, and hours above what was included are left to bill. `more`: how many are due after this one already.
 */
export function nextOf(store, rec, today) {
  const plan = planOf(store, rec)
  if (!plan) return null
  const step = nextStep(plan)
  const rate = rateOf(store, plan)
  const hours = plan.minutes === null ? [] : waitingHours(store, plan, step ? step.day : today)
  if (!step && !hours.some((one) => one.over > 0)) return null
  const span = step ? step.span : hours[hours.length - 1].span
  const fee = step ? linesOfPlan(store, rec) : []
  const first = fee.findIndex((one) => one.role === 'item')
  const lines = [
    ...fee.map((one, i) => ({ ...one, ...(i === first ? { detail: [one.detail, spanName(span)].filter(Boolean).join('\n') } : {}), project: plan.project && store.get(plan.project) ? plan.project : null })),
    ...hours.map((one) => ({ role: 'item', bills: 'time', project: plan.project, text: (one.over ? 'More hours in ' : 'Hours in ') + spanName(one.span), detail: hoursDetail(one.now, one.free), minutes: one.over, price: rate ?? (one.over ? null : 0), included: one.free, times: Object.fromEntries(one.open.map((each) => [each.id, each.seconds])) })),
  ]
  const sum = feeOf(fee) + hours.reduce((cents, one) => cents + timesHours(rate || 0, one.over), 0)
  return { rec, plan, day: step ? step.day : addDays(span.last, 1), span, k: step ? step.k : null, closing: !step, lines, sum, more: step ? stepsTo(plan, today).filter((one) => one.day > step.day).length : 0 }
}
/** Those whose day has come, the oldest first. */
export const repeatsDue = (store, today) => store.list('repeat').map((rec) => nextOf(store, rec, today)).filter((one) => one && one.day <= today).sort((a, b) => byText(a.day, b.day) || byText(a.rec.id, b.rec.id))
/** Whether more invoices come of it. */
export const goesOn = (store, rec) => {
  const plan = planOf(store, rec)
  return !!plan && nextStep(plan) !== null
}
/** What it is called: its own title, else its project, else its first line. */
export const titleOfPlan = (store, rec) => store.value(rec, 'title') || (projectOfPlan(store, rec) ? nameOf(store, projectOfPlan(store, rec)) : '') || (linesOfPlan(store, rec).find((one) => one.text) || {}).text || 'Invoice'
/** "every month", "every 2 weeks". */
export const everyWords = (store, rec) => {
  const n = Math.max(1, store.value(rec, 'every') || 1)
  return 'every ' + (n === 1 ? '' : n + ' ') + store.value(rec, 'unit') + (n === 1 ? '' : 's')
}
/** The plans of a client or a project. */
export const repeatsOf = (store, id) => store.list('repeat').filter((rec) => store.value(rec, 'customer') === id || store.value(rec, 'project') === id)
