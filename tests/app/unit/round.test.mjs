// Where every piece of work stands (src/parts/round-read.js): each project in one stage, the one that asks for something,
// with what the stage is worth; its colour, which no other project can change; and the months behind the chart.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addInvoice, addPayment, issue } from '../../../src/parts/bill-actions.js'
import { unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addLead, addWork, removeWork } from '../../../src/parts/crm-actions.js'
import { giveOut } from '../../../src/parts/paper-actions.js'
import { lastMonths, projectsBilled, STAGES, stagesOf } from '../../../src/parts/round-read.js'
import { colourOf } from '../../../src/parts/time-colour.js'

const t = suite('round')
const TODAY = '2027-01-20'
let seed = 7
let ms = Date.UTC(2027, 0, 20, 15)
const now = () => (ms += 2000)
const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'aaaa' }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
const where = () => Object.fromEntries(stagesOf(store, TODAY).filter((one) => one.projects.length).map((one) => [one.id, one.projects.map((each) => store.value(each.project, 'name'))]))
const worth = (id) => stagesOf(store, TODAY).find((one) => one.id === id).amount
const set = (id, fields) => store.tx('Edit', (x) => x.update(id, fields))
const log = (project, day, minutes) => store.tx('Time', (x) => x.create('time', { project, projectName: 'x', day, minutes, billable: true, rate: 6000 }))

t.eq(stagesOf(store, TODAY).map((one) => [one.id, one.projects.length, one.amount]), [['lead', 0, 0], ['quote', 0, 0], ['work', 0, null], ['bill', 0, 0], ['owed', 0, 0]], 'an empty file has five empty stages')
t.eq(STAGES.length, 5, 'and no more')
store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
const client = addClient(store, { name: 'Smith Bakery', contact: 'Anna', email: 'a@smith.example' })
const lead = addLead(store, { name: 'Menu', client: { id: client }, expected: 120000 })
const care = addWork(store, { name: 'Care', client: { id: client }, billing: 'hourly', rate: 6000 })
const shop = addWork(store, { name: 'Shop', client: { id: client }, billing: 'fixed', price: 480000 })
t.eq([where().lead, worth('lead')], [['Menu'], 120000], 'a lead stands first, with what it may bring')

// a quote goes out
const quote = store.tx('Quote', (x) => {
  const id = x.create('document', { kind: 'quote', project: lead, customer: client, title: 'Menu' })
  x.create('line', { document: id, role: 'item', text: 'All of it', price: 150000 })
  return id
})
t.eq(where().lead, ['Menu'], 'a quote that nobody has yet changes nothing')
giveOut(store, quote, { today: TODAY, now: now() })
t.eq([where().lead, where().quote, worth('lead'), worth('quote')], [undefined, ['Menu'], 0, 150000], 'given out, it waits for an answer, worth what was asked')

// work, and what is to be billed
log(care, '2027-01-18', 60)
t.eq([where().work.includes('Care'), worth('bill')], [true, 480000 + 6000], 'work of this month goes on, and the sum counts it')
log(care, '2026-12-30', 120)
t.eq([where().bill.includes('Care'), worth('bill')], [true, 480000 + 18000], 'work of a month that is over wants an invoice')

// an invoice, late, then paid
const bill = (key, day) => {
  const work = unbilled(store).find((one) => one.key === key)
  const doc = addInvoice(store, { client: { id: client }, picks: [{ work, price: work.price ? work.price.left : 0, times: work.entries.map((one) => one.id) }] })
  set(doc, { day })
  issue(store, doc, { today: TODAY, now: now(), name: 'Laptop' })
  return doc
}
const doc = bill(care, '2027-01-19')
t.eq([where().owed, worth('owed'), worth('bill')], [['Care'], 18000, 480000], 'billed, it waits for the money')
log(care, '2027-01-20', 30)
t.eq([where().work.includes('Care'), where().owed], [true, undefined], 'new work on it is more to the point than an invoice that is not due')
const [{ invoice }] = stagesOf(store, '2027-06-01').find((one) => one.id === 'owed').projects
t.eq([invoice.doc.id === doc, projectsBilled(store, invoice)], [true, [care]], 'late, it stands under Owed again, with that invoice')
addPayment(store, doc, { amount: 18000, day: '2027-01-20', way: 'Bank' })
t.eq(worth('owed'), 0, 'paid is paid')
const all = stagesOf(store, TODAY).flatMap((one) => one.projects.map((each) => each.project.id))
t.eq([all.length, new Set(all).size], [3, 3], 'no project stands in two places')

// colours
const before = [lead, care, shop].map((id) => colourOf(store, store.get(id)))
t.eq(before, [0, 1, 2], 'colours are given in the order the projects were made')
removeWork(store, lead)
t.eq([care, shop].map((id) => colourOf(store, store.get(id))), [1, 2], 'and stay when another project goes')
set(care, { color: 'red' })
t.eq(colourOf(store, store.get(care)), 'red', 'its own colour comes first')

// months
t.eq(lastMonths(store, TODAY).map((one) => one.month), ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01'], 'six months, over the turn of the year')
t.eq(lastMonths(store, TODAY).map((one) => one.came), [0, 0, 0, 0, 0, 18000], 'with what came in, and none left out')
t.done()
