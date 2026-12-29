// What was agreed for a project, quote by quote (docs/app/DESIGN.md, section 6, "Extra work"). Pure. The project has one price:
// this says what it is made of, so that an invoice can name what it bills.
import { papersIn } from './paper-read.js'

const v = (store, rec, field) => store.value(rec, field)
export const isExtra = (store, doc) => v(store, doc, 'kind') === 'quote' && v(store, doc, 'extra') === true
/** The accepted quotes of a project, the one accepted first standing first; one for extra work after what it comes on top of. */
export const acceptedOf = (store, projectId) => papersIn(store, projectId, 'quote').filter((doc) => v(store, doc, 'answer') === 'accepted')
  .map((doc, i) => ({ doc, i, extra: isExtra(store, doc), day: v(store, doc, 'answerDay') || '' }))
  .sort((a, b) => a.extra - b.extra || (a.day < b.day ? -1 : a.day > b.day ? 1 : a.i - b.i)).map((one) => one.doc)

/** The copy somebody accepted, or null. */
export function answeredCopy(store, doc) {
  const version = store.get(v(store, doc, 'answered') || '-')
  return (version && v(store, version, 'copy')) || null
}
const sumOf = (items) => items.reduce((sum, one) => sum + (one.sum || 0), 0)
/** The items that were taken, when they come to `whole`: those that were offered beside the rest are known by their task. Else null. */
function takenItems(store, copy, whole) {
  if (!Array.isArray(copy.items)) return null
  const chosen = (one) => !!store.get('a' + one.id.slice(1), { deleted: true })
  const ways = [(one) => !one.optional, (one) => !one.optional || chosen(one)].map((fits) => copy.items.filter((one) => fits(one) && one.sum !== null))
  return ways.find((items) => items.length > 0 && sumOf(items) === whole) || null
}
/** What the price of a project went up by with a quote, and the time it may take: { price, minutes }, in cents and minutes. */
export function broughtBy(store, doc) {
  const copy = answeredCopy(store, doc)
  const items = copy && Array.isArray(copy.items) ? copy.items.filter((one) => !one.optional || !!store.get('a' + one.id.slice(1), { deleted: true })) : []
  return { price: v(store, doc, 'addedPrice') ?? sumOf(items), minutes: v(store, doc, 'addedBudget') ?? items.reduce((sum, one) => sum + (one.minutes || 0), 0) }
}

/**
 * What a fixed price is made of, in the order it was agreed: [{ doc, sum, items }]. `doc` is null for what no quote says, a
 * price somebody typed; items is null when they do not come to that sum. null: the quotes come to more than the price, so
 * nobody knows.
 */
export function priceParts(store, projectId, whole) {
  const all = acceptedOf(store, projectId)
  if (all.length === 1 && !isExtra(store, all[0])) { // one quote, one price: what came of it by hand is part of it
    const copy = answeredCopy(store, all[0])
    return [{ doc: all[0], sum: whole, items: copy && copy.billing === 'fixed' ? takenItems(store, copy, whole) : null }]
  }
  const parts = all.map((doc) => {
    const copy = answeredCopy(store, doc)
    const sum = broughtBy(store, doc).price
    return { doc, sum, items: copy && copy.billing === 'fixed' ? takenItems(store, copy, sum) : null }
  }).filter((one) => one.sum > 0)
  const rest = whole - parts.reduce((sum, one) => sum + one.sum, 0)
  return rest < 0 ? null : rest > 0 ? [{ doc: null, sum: rest, items: null }, ...parts] : parts
}
/**
 * What is missing in the price when two quotes were accepted at once, on two devices: both found the same price, and the
 * project has what the later one made of it. → { price, minutes }, or null when nothing is, or somebody has changed the price since
 */
export function lostRaise(store, projectId) {
  const price = v(store, store.get(projectId), 'price')
  const all = acceptedOf(store, projectId).filter((doc) => v(store, doc, 'priceBefore') !== null && v(store, doc, 'addedPrice') > 0)
  const ends = (doc) => v(store, doc, 'priceBefore') + v(store, doc, 'addedPrice')
  const last = all.find((doc) => ends(doc) === price)
  if (!last || v(store, store.get(projectId), 'billing') !== 'fixed') return null
  const lost = all.filter((doc) => doc !== last && v(store, doc, 'priceBefore') === v(store, last, 'priceBefore'))
  return lost.length ? { price: lost.reduce((sum, doc) => sum + v(store, doc, 'addedPrice'), 0), minutes: lost.reduce((sum, doc) => sum + (v(store, doc, 'addedBudget') || 0), 0) } : null
}
/** The parts of a price that `cents` are, when `before` was billed already and it is exactly some of them; else null. */
export function partsBilled(store, projectId, { whole, before }, cents) {
  const parts = priceParts(store, projectId, whole)
  if (!parts) return null
  let at = 0
  let sum = 0
  while (at < parts.length && sum < before) sum += parts[at++].sum
  if (sum !== before) return null
  const out = []
  let left = cents
  while (at < parts.length && left > 0) {
    out.push(parts[at])
    left -= parts[at++].sum
  }
  return left === 0 && out.length ? out : null
}
