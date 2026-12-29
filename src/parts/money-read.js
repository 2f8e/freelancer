// What the first page of Finance counts: when the money for what is billed, and for what could be, should come, and how this
// year goes beside the last. Pure, and nothing here is stored. `today` is handed in.
import { bookOf, unbilled, worthBilling } from './bill-read.js'
import { PAY_DAYS } from './paper-copy.js'
import { yearOf } from './spend-read.js'
import { addDays, weekOf } from './time-days.js'

const WEEKS = 5
const homeOf = (store) => (store.get('ws') && store.value(store.get('ws'), 'currency')) || 'USD'

/** How many days a client has to pay an invoice: their own, else the usual ones. `client`: a record, or null. */
export function payDaysOf(store, client) {
  const ws = store.get('ws')
  return (client ? store.value(client, 'payDays') : null) ?? (ws ? store.value(ws, 'payDays') : null) ?? PAY_DAYS
}

/**
 * When money should come, by the day it is due, in the currency of the workspace: { marks: [{ id: 'late', 'week 0' to 'week 4' or
 * 'later', first, last (days, null for late and later), owed, left, n }], owed, left, others (invoices in another currency, in
 * none of the sums) }. `owed`: billed and not paid. `left`: not billed yet; it is due when its client would have to pay an invoice
 * of today. "late" and "later" are only there when something stands in them. `weekStart`: 0 for Sunday.
 */
export function comingOf(store, today, weekStart = 0) {
  const home = homeOf(store)
  const week = weekOf(today, weekStart)
  const marks = [
    { id: 'late', first: null, last: null },
    ...Array.from({ length: WEEKS }, (_, i) => ({ id: 'week ' + i, first: addDays(week[0], 7 * i), last: addDays(week[6], 7 * i) })),
    { id: 'later', first: null, last: null },
  ].map((one) => ({ ...one, owed: 0, left: 0, n: 0 }))
  const at = (day) => (day < today ? marks[0] : marks.find((one) => one.last && day <= one.last) || marks[marks.length - 1])
  let others = 0
  for (const one of bookOf(store).invoices.values()) {
    if (one.open <= 0) continue
    if ((one.currency || home) !== home) {
      others += 1
      continue
    }
    const mark = at(one.due || today)
    mark.owed += one.open
    mark.n += 1
  }
  for (const work of unbilled(store).filter(worthBilling)) {
    if (work.sum <= 0) continue
    const client = work.client ? store.get(work.client) : null
    at(addDays(today, payDaysOf(store, client))).left += work.sum
  }
  const sum = (key) => marks.reduce((cents, one) => cents + one[key], 0)
  return { marks: marks.filter((one) => one.first || one.owed > 0 || one.left > 0), owed: sum('owed'), left: sum('left'), others }
}

/** This year as yearOf() has it, and `before`: what came in last year until the same day, or null when nothing is known of last year. */
export function yearSoFar(store, today) {
  const year = Number(today.slice(0, 4))
  const home = homeOf(store)
  const last = yearOf(store, year - 1)
  const until = year - 1 + today.slice(4)
  const came = last.list.filter((one) => one.kind === 'in' && one.currency === home)
  return { ...yearOf(store, year), before: came.length ? came.filter((one) => one.day <= until).reduce((cents, one) => cents + one.amount, 0) : null }
}
