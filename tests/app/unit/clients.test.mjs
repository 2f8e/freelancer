// What the pages about clients count (src/parts/clients-read.js): who was heard of last and when, what they were billed, how fast
// they pay, and what happened with a client, told by the papers and payments themselves.
import { suite } from '../../lib/assert.mjs'
import { at, storeAt } from '../lib.mjs'
import { addCredit, addInvoice, addPayment, issue } from '../../../src/parts/bill-actions.js'
import { bookOf, unbilled } from '../../../src/parts/bill-read.js'
import { clientsAt, eventsOf, lastWords, payTime } from '../../../src/parts/clients-read.js'
import { addClient, addLead, addWork } from '../../../src/parts/crm-actions.js'
import { acceptQuote, giveOut } from '../../../src/parts/paper-actions.js'

const t = suite('clients')
const time = { now: at('2027-01-04 10:00') }
const store = storeAt(time)
const TODAY = '2027-06-01'
const create = (type, fields) => store.tx('Add', (x) => x.create(type, fields))
const on = (day) => void (time.now = Math.max(time.now + 1000, at(day + ' 10:00')))
const iso = (text) => new Date(at(text)).toISOString()
const invoices = () => Array.from(bookOf(store).invoices.values())
/** A job at a fixed price that is billed on `day`. → the id of the invoice */
const billed = (client, name, cents, day) => {
  on(day)
  const project = addWork(store, { name, client: { id: client }, billing: 'fixed', price: cents })
  const work = unbilled(store).find((each) => each.key === project)
  const doc = addInvoice(store, { client: { id: client }, picks: [{ work, price: cents, times: [] }] })
  return { project, doc, version: issue(store, doc, { today: day, now: time.now, name: 'Laptop' }).version }
}

t.eq([clientsAt(store, TODAY).size, lastWords(store).size, payTime(store, [])], [0, 0, null], 'an empty file has nothing to say')

// ---- who was heard of last ----
store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
const bakery = addClient(store, { name: 'Smith Bakery' })
const cycles = addClient(store, { name: 'Northwind Cycles' })
const last = (id) => lastWords(store).get(id)
t.eq([last(bakery), last(cycles)], ['2027-01-04', '2027-01-04'], 'before a word is written down it is the day they were added')
const lead = addLead(store, { name: 'Menu', client: { id: bakery } })
create('activity', { kind: 'call', project: lead, text: 'Talked', at: iso('2027-01-08 10:00') })
t.eq([last(bakery), last(cycles)], ['2027-01-08', '2027-01-04'], 'a call about their project is a word with them')
create('activity', { kind: 'follow-up', customer: bakery, text: 'Ask again', due: '2027-01-20', at: iso('2027-01-10 10:00') })
t.eq(last(bakery), '2027-01-08', 'what is only planned is none')
create('message', { kind: 'paper', customer: cycles, to: 'a@b.example', subject: 'Hi', state: 'failed', at: iso('2027-01-12 10:00') })
t.eq(last(cycles), '2027-01-04', 'an email that did not leave is none')
create('message', { kind: 'paper', customer: cycles, to: 'a@b.example', subject: 'Hi', state: 'sent', at: iso('2027-01-12 10:00'), doneAt: iso('2027-01-13 10:00') })
t.eq(last(cycles), '2027-01-13', 'one that did is, on the day it left')

// ---- what they were billed, owe, and how fast they pay ----
const one = billed(bakery, 'Shop', 100000, '2027-02-01')
const due = invoices()[0].due
t.eq([last(bakery), clientsAt(store, TODAY).get(bakery).pays], ['2027-02-01', null], 'a paper that went out is a word; nothing is paid yet')
addPayment(store, one.doc, { day: '2027-02-05', amount: 40000 })
t.eq(payTime(store, invoices()), null, 'a part of the money is not paid')
addPayment(store, one.doc, { day: '2027-02-11', amount: 60000 })
t.eq(payTime(store, invoices()), { days: 10, after: Math.round((at('2027-02-11 12:00') - at(due + ' 12:00')) / 864e5), n: 1 }, 'it counts to the payment that settled it')
const two = billed(bakery, 'Poster', 50000, '2027-03-01')
addPayment(store, two.doc, { day: '2027-03-01', amount: 50000 })
const three = billed(bakery, 'Signs', 70000, '2027-04-01')
addPayment(store, three.doc, { day: '2027-05-31', amount: 70000 })
t.eq([payTime(store, invoices()).days, payTime(store, invoices()).n], [10, 3], 'one that took long does not spoil the rest: it is the middle one')
const four = billed(cycles, 'Guide', 200000, '2027-05-20')
let now = clientsAt(store, TODAY)
t.eq([now.get(bakery).billed, now.get(bakery).owes.open, now.get(cycles).billed, now.get(cycles).owes.open], [220000, 0, 200000, 200000], 'billed is what stands on the invoices, owed what is open')
t.eq([now.get(bakery).open, now.get(bakery).leads, now.get(cycles).open], [3, 1, 1], 'open work and leads are counted apart')
now = clientsAt(store, '2028-02-10')
t.eq([now.get(bakery).billed, now.get(bakery).lately, now.get(cycles).owes.late], [220000, 120000, 200000], 'after a year the first one is no longer among the last twelve months')
on('2027-05-21')
const note = addCredit(store, four.version)
issue(store, note, { today: '2027-05-21', now: time.now, name: 'Laptop' })
t.eq([clientsAt(store, TODAY).get(cycles).billed, clientsAt(store, TODAY).get(cycles).owes.open], [0, 0], 'what was taken back is not billed')
t.eq(payTime(store, invoices().filter((each) => each.client === cycles)), null, 'and it is not counted as paid')

// ---- what happened ----
const story = (about) => eventsOf(store, about).sort((a, b) => a.at - b.at).map((each) => each.kind + ' ' + each.day)
t.eq(story({ type: 'customer', id: cycles }), ['given 2027-05-20', 'given 2027-05-21'], 'the papers a client got, the credit note too')
t.eq(story({ type: 'project', id: one.project }), ['given 2027-02-01', 'paid 2027-02-05', 'paid 2027-02-11'], 'on a project it is what belongs to it')
const quote = create('document', { kind: 'quote', project: lead, title: 'Quote' })
create('line', { document: quote, role: 'item', text: 'All of it', price: 30000 })
on('2027-05-25')
const version = giveOut(store, quote, { today: '2027-05-25', now: time.now })
acceptQuote(store, quote, { billing: 'fixed', price: 30000, tasks: false }, '2027-05-25')
t.eq(story({ type: 'project', id: lead }), ['given 2027-05-25', 'answer 2027-05-25'], 'on the same day the answer comes after the quote')
create('message', { kind: 'paper', project: lead, customer: bakery, version, to: 'a@b.example', subject: 'Quote', state: 'sent', at: iso('2027-05-25 10:00') })
t.eq(story({ type: 'project', id: lead }), ['answer 2027-05-25'], 'what went by email is told by the email, not twice')
t.eq(story({ type: 'customer', id: bakery }).filter((each) => each.startsWith('paid')).length, 4, 'a client has the payments of all their invoices')

t.done()
