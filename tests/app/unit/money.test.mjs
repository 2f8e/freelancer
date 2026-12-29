// What the first page of Finance counts (src/parts/money-read.js): when money should come, and this year beside the last.
import { suite } from '../../lib/assert.mjs'
import { at, storeAt } from '../lib.mjs'
import { addInvoice, addPayment, issue } from '../../../src/parts/bill-actions.js'
import { bookOf, unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addWork } from '../../../src/parts/crm-actions.js'
import { comingOf, yearSoFar } from '../../../src/parts/money-read.js'

const t = suite('money')
const time = { now: at('2026-02-10 10:00') }
const store = storeAt(time)
const TODAY = '2027-01-20' // a Wednesday
const on = (day) => void (time.now = Math.max(time.now + 1000, at(day + ' 10:00')))
const billed = (client, name, cents, day, currency = null) => {
  on(day)
  if (currency) store.tx('Currency', (x) => x.update('ws', { currency }))
  const project = addWork(store, { name, client: { id: client }, billing: 'fixed', price: cents })
  const doc = addInvoice(store, { client: { id: client }, picks: [{ work: unbilled(store).find((each) => each.key === project), price: cents, times: [] }] })
  issue(store, doc, { today: day, now: time.now, name: 'Laptop' })
  if (currency) store.tx('Currency', (x) => x.update('ws', { currency: null }))
  return doc
}
const coming = (first = 0) => {
  const { marks, ...sums } = comingOf(store, TODAY, first)
  return { ...sums, marks: marks.filter((one) => one.owed || one.left).map((one) => [one.id, one.owed, one.left]) }
}

t.eq([comingOf(store, TODAY).marks.map((one) => one.id), coming()], [['week 0', 'week 1', 'week 2', 'week 3', 'week 4'], { owed: 0, left: 0, others: 0, marks: [] }], 'without anything there are five empty weeks, and neither late nor later')
t.eq(comingOf(store, TODAY).marks.slice(0, 2).map((one) => [one.first, one.last]), [['2027-01-17', '2027-01-23'], ['2027-01-24', '2027-01-30']], 'a week begins on Sunday')
t.eq(comingOf(store, TODAY, 1).marks[0].first, '2027-01-18', 'or on the day that was chosen')

store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
const bakery = addClient(store, { name: 'Smith Bakery' })
const old = billed(bakery, 'Old', 50000, '2026-03-01')
addPayment(store, old, { day: '2026-03-20', amount: 30000 })
addPayment(store, old, { day: '2026-01-20', amount: 5000 })
addPayment(store, old, { day: '2026-01-10', amount: 15000 })
t.eq(yearSoFar(store, TODAY).before, 20000, 'of last year counts what came in until the same day, that day too')
t.eq([yearSoFar(store, '2026-06-01').before, yearSoFar(store, TODAY).came], [null, 0], 'and nothing is said about a year nobody knows anything of')

billed(bakery, 'Late', 10000, '2027-01-02') // due on the 16th
billed(bakery, 'Now', 20000, '2027-01-06') // due today
const next = billed(bakery, 'Next', 40000, '2027-01-10') // due on the 24th
addPayment(store, next, { day: '2027-01-15', amount: 10000 })
t.eq(coming(), { owed: 60000, left: 0, others: 0, marks: [['late', 10000, 0], ['week 0', 20000, 0], ['week 1', 30000, 0]] }, 'each invoice stands in the week it is due, with what is still open of it; what is due today is not late')
billed(bakery, 'Pounds', 70000, '2027-01-19', 'GBP')
t.eq([coming().owed, coming().others], [60000, 1], 'another currency is in no sum, but it is said that there is one')

const cycles = addClient(store, { name: 'Northwind Cycles' })
store.tx('Slow', (x) => x.update(cycles, { payDays: 60 }))
addWork(store, { name: 'Poster', client: { id: bakery }, billing: 'fixed', price: 8000 })
addWork(store, { name: 'Guide', client: { id: cycles }, billing: 'fixed', price: 9000 })
t.eq(coming().marks.filter(([, , left]) => left), [['week 2', 0, 8000], ['later', 0, 9000]], 'what is not billed is due when it would be if it was billed today, by the days that client has')
store.tx('Quick', (x) => x.update('ws', { payDays: 0 }))
t.eq(coming().marks.find(([, , left]) => left === 8000)[0], 'week 0', 'or everybody has')
t.eq(bookOf(store).invoices.size, 5, 'nothing was written down for it')

t.done()
