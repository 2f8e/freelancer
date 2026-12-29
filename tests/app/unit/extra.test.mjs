// Extra work (src/parts/paper-actions.js, extra-read.js): what is agreed on the way comes on top of what was agreed before. It
// takes nothing away, is not counted twice, and is billed as what it is.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { mergeData } from '../../../src/core/merge.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addInvoice, issue } from '../../../src/parts/bill-actions.js'
import { unbilled, workOn } from '../../../src/parts/bill-read.js'
import { addClient, addWork } from '../../../src/parts/crm-actions.js'
import { acceptPlan, acceptQuote, addExtra, addLost, addQuote, giveOut, takeAnswerBack } from '../../../src/parts/paper-actions.js'
import { lostRaise } from '../../../src/parts/extra-read.js'
import { linesOf, versionsOf } from '../../../src/parts/paper-read.js'
import { keepSaved } from '../../../src/parts/saved-actions.js'

const t = suite('extra')
const TODAY = '2027-01-04'
let seed = 17
function world(fields = {}) {
  let ms = Date.UTC(2027, 0, 4, 15)
  const now = () => (ms += 2000)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'aaaa' }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio' }))
  const client = addClient(store, { name: 'Harbor Bakery' })
  const project = addWork(store, { name: 'Website', client: { id: client } })
  store.tx('x', (x) => x.update(project, fields))
  return { store, client, project }
}
const v = (store, id, field) => store.value(store.get(id), field)
const set = (store, id, fields) => store.tx('Edit', (x) => x.update(id, fields))
const give = (store, doc) => giveOut(store, doc, { today: TODAY, now: Date.UTC(2027, 0, 4, 16) })
const money = (store, project) => ['billing', 'price', 'rate', 'budget'].map((name) => v(store, project, name))
/** Accept it as the window does when nobody changes anything in it. */
const yes = (store, doc, more = {}) => {
  const plan = acceptPlan(store, doc, TODAY)
  return acceptQuote(store, doc, { picked: plan.items.map((one) => one.id), billing: plan.billing, price: plan.price, rate: plan.rate, budget: plan.budget, ...more }, TODAY)
}
/** The first quote: design for 3,000 and texts for 500, 40 hours. */
function agreed() {
  const all = world()
  const { store, project } = all
  const quote = addQuote(store, { project: { id: project }, billing: 'fixed' })
  set(store, linesOf(store, quote)[0].id, { text: 'Design', price: 300000, minutes: 1800 })
  store.tx('x', (x) => x.create('line', { document: quote, role: 'item', text: 'Texts', price: 50000, minutes: 600 }))
  give(store, quote)
  yes(store, quote)
  return { ...all, quote }
}
const lines = (store, doc) => linesOf(store, doc).map((one) => [store.value(one, 'text'), store.value(one, 'price')])
const bill = (store, client, project, cents, detail = 'one') => addInvoice(store, { client: { id: client }, picks: [{ work: workOn(store, project), price: cents }], detail, project })

// ---- it comes on top ----
{
  const { store, project } = agreed()
  t.eq(money(store, project), ['fixed', 350000, null, 2400], 'what was agreed at first')
  const doc = addExtra(store, project, { text: 'Blog', price: 50000, minutes: 300 })
  t.eq([v(store, doc, 'kind'), v(store, doc, 'extra'), v(store, doc, 'title'), lines(store, doc)], ['quote', true, 'Website: Blog', [['Blog', 50000]]], 'extra work is a small quote, without what was quoted before')
  give(store, doc)
  t.eq(money(store, project), ['fixed', 350000, null, 2400], 'nothing changes while they think about it')
  const plan = acceptPlan(store, doc, TODAY)
  t.eq([plan.first, plan.price, plan.budget, plan.total], [false, 400000, 2700, 50000], 'price and time go up')
  yes(store, doc)
  t.eq([money(store, project), store.children(project, 'task').map((one) => store.value(one, 'name'))], [['fixed', 400000, null, 2700], ['Design', 'Texts', 'Blog']], 'and it is a task like the others')
  takeAnswerBack(store, doc)
  t.eq(money(store, project), ['fixed', 350000, null, 2400], 'an answer that is taken back takes its price and its time with it')
  yes(store, doc)
  t.eq(money(store, project), ['fixed', 400000, null, 2700], 'accepted again, it counts once')
  store.undo()
  store.undo()
  t.eq(money(store, project), ['fixed', 400000, null, 2700], 'and each is one step of undo')
}

// ---- a price that was typed by hand ----
{
  const { store, client, project } = world({ billing: 'fixed', price: 350000 })
  const doc = addExtra(store, project, { text: 'Blog', price: 50000, minutes: 300 })
  give(store, doc)
  yes(store, doc)
  t.eq(money(store, project), ['fixed', 400000, null, null], 'a price that was never quoted is not lost, and nobody gets a limit that was not set')
  t.eq(lines(store, bill(store, client, project, 350000)), [['Website', 350000]], 'what was agreed first is billed as that')
  t.eq(lines(store, bill(store, client, project, 50000)), [['Website: Blog', 50000]], 'and the extra as what it is')
  t.eq(unbilled(store), [], 'then nothing is left')
}

// ---- on an invoice ----
{
  const { store, client, project } = agreed()
  const first = bill(store, client, project, 350000, 'task')
  t.eq(lines(store, first), [['Design', 300000], ['Texts', 50000]], 'the items of the quote stand on the invoice')
  issue(store, first, { today: TODAY, now: Date.UTC(2027, 0, 4, 17) })
  const doc = addExtra(store, project, { text: 'Blog', detail: 'Ten posts', price: 50000 })
  give(store, doc)
  yes(store, doc)
  t.eq(workOn(store, project).price, { whole: 400000, before: 350000, left: 50000 }, 'after an extra its price is left')
  const next = bill(store, client, project, 50000, 'task')
  t.eq([lines(store, next), v(store, linesOf(store, next)[0].id, 'detail')], [[['Blog', 50000]], 'Ten posts'], 'with its items')
}
{
  const { store, client, project } = agreed()
  const doc = addExtra(store, project, { text: 'Blog', price: 50000 })
  give(store, doc)
  yes(store, doc)
  t.eq([lines(store, bill(store, client, project, 400000, 'task')), store.undo() && lines(store, bill(store, client, project, 400000))], [[['Design', 300000], ['Texts', 50000], ['Blog', 50000]], [['Website', 400000]]], 'all at once: every item of both, or one line')
  store.undo()
  t.eq(lines(store, bill(store, client, project, 100000)), [['Deposit for Website', 100000]], 'a part is a part')
}

// ---- the other way of billing ----
{
  const { store, project } = world({ billing: 'hourly', rate: 9000, budget: 600 })
  const doc = addExtra(store, project, { text: 'Blog', minutes: 300 })
  t.eq([v(store, doc, 'billing'), lines(store, doc)], ['hourly', [['Blog', 9000]]], 'an extra is billed as its project')
  give(store, doc)
  yes(store, doc)
  t.eq(money(store, project), ['hourly', null, 9000, 900], 'by the hour, only the time goes up')
  // a fixed price beside hours: it is billed by itself, and its hours are not billed again
  const fixed = addQuote(store, { project: { id: project }, billing: 'fixed' })
  set(store, linesOf(store, fixed)[0].id, { text: 'Logo', price: 80000, minutes: 60 })
  give(store, fixed)
  const plan = acceptPlan(store, fixed, TODAY)
  t.eq([plan.billing, plan.aside, plan.rate, plan.budget], ['hourly', true, 9000, 960], 'a fixed price does not take the hours away')
  const made = yes(store, fixed, { bill: true })
  t.eq([money(store, project), lines(store, made.invoice)], [['hourly', null, 9000, 960], [['Logo', 80000]]], 'it goes onto an invoice of its own')
  t.eq(store.children(project, 'task').map((one) => [store.value(one, 'name'), store.value(one, 'billable')]), [['Blog', true], ['Logo', false]], 'and hours on it are not billed again')
}
{
  const { store, project } = agreed()
  const hourly = addQuote(store, { project: { id: project }, billing: 'hourly' })
  set(store, linesOf(store, hourly)[0].id, { text: 'Care', price: 9000, minutes: 120 })
  give(store, hourly)
  yes(store, hourly)
  t.eq(money(store, project), ['fixed', 368000, null, 2520], 'hours beside a fixed price are added to it: the price stays')
}

// ---- accepted on two devices at once ----
{
  const { store, project } = world({ billing: 'fixed', price: 350000, budget: 600 })
  const [blog, shop] = [['Blog', 50000, 60], ['Shop', 70000, 120]].map(([text, price, minutes]) => {
    const doc = addExtra(store, project, { text, price, minutes })
    give(store, doc)
    return doc
  })
  const from = (client, ms) => { let at = ms; const now = () => (at += 2000); return createStore({ data: store.data(), clock: createClock({ now, client }), now, rand: Math.random }) }
  const [one, two] = [from('bbbb', Date.UTC(2027, 0, 5, 9)), from('cccc', Date.UTC(2027, 0, 5, 10))]
  yes(one, blog)
  yes(two, shop)
  for (const data of [mergeData(one.data(), two.data()), mergeData(two.data(), one.data())]) {
    const both = createStore({ data: data.data || data, clock: createClock({ now: () => Date.UTC(2027, 0, 6), client: 'dddd' }), now: () => Date.UTC(2027, 0, 6), rand: Math.random })
    t.eq([v(both, project, 'price'), lostRaise(both, project)], [420000, { price: 50000, minutes: 60 }], 'the project has the price of one, and it is known what is missing')
    addLost(both, project)
    t.eq([v(both, project, 'price'), v(both, project, 'budget'), lostRaise(both, project)], [470000, 780, null], 'with one press it has both')
  }
  yes(store, blog)
  yes(store, shop)
  t.eq([v(store, project, 'price'), lostRaise(store, project)], [470000, null], 'one after the other, nothing is missing')
}

// ---- with the price list, and refused without a project ----
{
  const { store, project } = agreed()
  keepSaved(store, 'item', { text: 'Newsletter', price: 40000, minutes: 240, detail: 'One issue' })
  const doc = addExtra(store, project, { text: 'newsletter' })
  const [line] = linesOf(store, doc)
  t.eq(['price', 'minutes', 'detail'].map((name) => store.value(line, name)), [40000, 240, 'One issue'], 'what is in the price list has its price')
  t.eq(versionsOf(store, doc).length, 0, 'and nobody was sent anything')
  t.throws(() => addExtra(store, 'p_none', { text: 'x' }), 'E_NOT_FOUND', 'it belongs to a project')
  t.throws(() => addExtra(store, project, { text: ' ' }), 'E_VALIDATION', 'and says what it is')
}
t.done()
