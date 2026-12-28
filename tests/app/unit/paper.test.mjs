// Specs and quotes (src/parts/paper-*.js): from the spec to the quote to the project with nothing typed twice, and what
// somebody was given stays as it was, whatever is changed, undone or restored.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { mergeData } from '../../../src/core/merge.js'
import { addClient, addLead, removeClient } from '../../../src/parts/crm-actions.js'
import { needsYou, stateOf, tracesOf } from '../../../src/parts/crm-read.js'
import { acceptPlan, acceptQuote, addLine, addQuote, addSpec, agreeSpec, declinePaper, giveOut, moveLine, removePaper, setWay, takeAnswerBack, taskIdOf } from '../../../src/parts/paper-actions.js'
import { copyOf } from '../../../src/parts/paper-copy.js'
import { itemsOf, linesOf, missingIn, orphanVersions, standOf, unanswered, versionsOf, worthOf } from '../../../src/parts/paper-read.js'
import { readDays } from '../../../src/parts/crm-words.js'
import { SAMPLE } from '../sample.mjs'
import { paperHours, quantityWords, rateWords, readQuantity, readRate } from '../../../src/parts/paper-words.js'

const t = suite('paper')
let seed = 7
function world(data = emptyData(SCHEMA), client = 'aaaa') {
  const time = { ms: Date.UTC(2027, 0, 4, 15) }
  const now = () => (time.ms += 2000)
  return createStore({ data, clock: createClock({ now, client }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
}
const TODAY = '2027-01-04'
const GIVE = { today: TODAY, now: Date.UTC(2027, 0, 4, 15) }
const v = (store, id, field) => store.value(store.get(id), field)
const set = (store, id, fields) => store.tx('Edit', (x) => x.update(id, fields))
const copyIn = (store, version) => store.value(store.get(version), 'copy')

/** A lead with a spec of two items, one with an estimate. */
function begun() {
  const store = world()
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', address: '12 Harbour Lane\nPortland' }))
  const customer = addClient(store, { name: 'Smith Bakery', contact: 'Anna Smith', email: 'anna@smith.example' })
  const project = addLead(store, { name: 'Online shop', client: { id: customer } })
  const spec = addSpec(store, { project: { id: project } })
  const [goal, item] = [linesOf(store, spec)[1], linesOf(store, spec)[3]]
  set(store, goal.id, { text: 'Orders before 6 pm' })
  set(store, item.id, { text: 'Design', detail: 'Two drafts', minutes: 600 })
  const second = addLine(store, spec, 'item', item.id)
  set(store, second, { text: 'Order list', minutes: 1800 })
  return { store, customer, project, spec, design: item.id, list: second }
}

// ---- the spec ----
{
  const { store, spec, project, design, list } = begun()
  t.eq(copyOf(store, store.get(spec), { today: TODAY }).paper.blocks.map((b) => [b.kind, b.text]), [['heading', 'Goal'], ['text', 'Orders before 6 pm'], ['heading', 'What you get'], ['item', 'Design'], ['item', 'Order list']], 'headings with nothing below them do not come onto the paper')
  t.eq([standOf(store, store.get(spec), TODAY).now, missingIn(store, store.get(spec))], ['draft', []], 'nobody has it yet, and nothing is missing')
  t.throws(() => agreeSpec(store, spec, TODAY), 'E_VALIDATION', 'and nobody can have agreed to it')
  const one = giveOut(store, spec, GIVE)
  t.eq([standOf(store, store.get(spec), TODAY).now, v(store, one, 'number'), copyIn(store, one).paper.mark, copyIn(store, one).to.email], ['out', 1, null, 'anna@smith.example'], 'given out it has a version')
  agreeSpec(store, spec, TODAY)
  t.eq(standOf(store, store.get(spec), TODAY).answered.id, one, 'agreed is what somebody has')

  // ---- the quote: nothing is typed twice ----
  const quote = addQuote(store, { from: spec })
  const lines = itemsOf(store, store.get(quote))
  t.eq([lines.map((i) => [i.text, i.detail, i.minutes, i.price]), v(store, quote, 'project'), v(store, quote, 'from')], [[['Design', 'Two drafts', 600, null], ['Order list', '', 1800, null]], project, spec], 'the items of the spec are items of the quote, only without a price')
  t.eq(linesOf(store, quote).map((l) => store.value(l, 'from')), [design, list], 'and each knows where it is from')
  t.eq(missingIn(store, store.get(quote)).map((m) => m.what), ['price'], 'it says that a price is missing')
  t.throws(() => giveOut(store, quote, GIVE), 'E_VALIDATION', 'and does not go out like that')
  set(store, lines[0].id, { price: 120000 })
  set(store, lines[1].id, { price: 360000 })
  const extra = addLine(store, quote, 'item')
  set(store, extra, { text: 'Newsletter', price: 50000, optional: true, minutes: 300 })
  const copy = copyOf(store, store.get(quote), { today: TODAY })
  t.eq([copy.totals, copy.until, copy.paper.columns], [{ net: 480000, tax: 0, total: 480000, minutes: 2400, optional: 50000 }, '2027-02-03', ['Amount']], 'an optional item is not in the sum, and a quote is valid for thirty days')
  const v1 = giveOut(store, quote, GIVE)
  const plan = acceptPlan(store, quote, TODAY)
  t.eq([plan.items.map((i) => i.text), plan.price, plan.budget, plan.billing, plan.first], [['Design', 'Order list'], 480000, 2400, 'fixed', true], 'accepting proposes what is not optional')
  t.eq(acceptPlan(store, quote, TODAY, [lines[0].id, extra]).price, 170000, 'and the sum follows what is ticked')
  t.eq(acceptQuote(store, quote, { picked: plan.items.map((i) => i.id), billing: 'fixed', price: plan.price, budget: plan.budget }, TODAY).tasks, 2, 'two tasks were made')
  const rec = store.get(project)
  t.eq([stateOf(store, rec), store.value(rec, 'billing'), store.value(rec, 'price'), store.value(rec, 'budget')], ['open', 'fixed', 480000, 2400], 'the lead is an open project with its price and the time it may take')
  t.eq(store.children(project, 'task').map((task) => [store.value(task, 'name'), store.value(task, 'estimate'), store.value(task, 'billable')]), [['Design', 600, true], ['Order list', 1800, true]], 'and has a task for each item, with its estimate')
  store.undo()
  t.eq([stateOf(store, store.get(project)), store.children(project, 'task').length, standOf(store, store.get(quote), TODAY).now, !!store.get(v1)], ['lead', 0, 'out', true], 'accepting is one step of undo, and the version stays')

  // ---- more work on the way ----
  acceptQuote(store, quote, { picked: plan.items.map((i) => i.id), billing: 'fixed', price: plan.price, budget: plan.budget }, TODAY)
  t.eq(store.children(project, 'task').length, 2, 'accepted again after the undo, the tasks are back')
  const more = addQuote(store, { project: { id: project } })
  const [item] = linesOf(store, more)
  set(store, item.id, { text: 'Gift cards', price: 80000, minutes: 240 })
  giveOut(store, more, GIVE)
  const next = acceptPlan(store, more, TODAY)
  t.eq([next.first, next.price, next.budget], [false, 560000, 2640], 'a second quote adds its price and its time to those of the project')
}

// ---- what somebody was given stays as it was ----
{
  const { store, customer, project, spec } = begun()
  const snapshot = store.data()
  const someone = addClient(store, { name: 'Somebody else' })
  const quote = addQuote(store, { from: spec })
  const early = store.data()
  for (const item of itemsOf(store, store.get(quote))) set(store, item.id, { price: 100000 })
  const one = giveOut(store, quote, GIVE)
  const was = JSON.stringify(copyIn(store, one))
  const kept = () => store.get(one) && JSON.stringify(copyIn(store, one)) === was
  set(store, customer, { name: 'Smith & Daughter' })
  set(store, itemsOf(store, store.get(quote))[0].id, { price: 1 })
  t.eq([kept(), standOf(store, store.get(quote), TODAY).changed, worthOf(store, store.get(quote), standOf(store, store.get(quote), TODAY)).total], [true, true, 200000], 'a client with a new name and another price change the draft, and not what was sent')
  for (let i = 0; i < 40; i++) store.undo()
  t.eq([kept(), !!store.get(quote), itemsOf(store, store.get(quote)).map((i) => i.price)], [true, true, [100000, 100000]], 'however often somebody presses Undo, paper and version stay as they went out')
  t.eq([store.get(someone), v(store, customer, 'name')], [undefined, 'Smith Bakery'], 'and so does the client it went to, while all other work is taken back')
  for (let i = 0; i < 40; i++) store.redo()
  t.eq([kept(), v(store, customer, 'name')], [true, 'Smith & Daughter'], 'and can be done again')
  store.replaceLive(early, 'Restore')
  t.eq([kept(), itemsOf(store, store.get(quote)).map((i) => i.price)], [true, [null, null]], 'restoring a state from before it was sent leaves the version')
  store.replaceLive(snapshot, 'Restore')
  t.eq([kept(), store.get(quote), orphanVersions(store, 'quote').map((x) => x.id)], [true, undefined, [one]], 'also when the paper itself was not there yet: then the version stands alone')
  store.undo()
  store.tx('Delete project', (x) => x.remove(project))
  t.eq([kept(), store.get(quote), linesOf(store, quote).length], [true, undefined, 0], 'and when the project is deleted with its papers')
}

// ---- it goes on being written: version 2 ----
{
  const { store, spec } = begun()
  const quote = addQuote(store, { from: spec })
  for (const item of itemsOf(store, store.get(quote))) set(store, item.id, { price: 100000 })
  const one = giveOut(store, quote, GIVE)
  t.eq(standOf(store, store.get(quote), TODAY).changed, false, 'nothing is new right after it')
  t.eq(standOf(store, store.get(quote), '2027-01-12').changed, false, 'nor is it a week later')
  t.eq([unanswered(store, '2027-01-10').length, unanswered(store, '2027-01-11').length, standOf(store, store.get(quote), '2027-02-04').now], [0, 1, 'late'], 'after seven days without an answer it asks for attention, and after its last day it is late')
  declinePaper(store, quote, TODAY)
  t.eq(standOf(store, store.get(quote), TODAY).now, 'declined', 'declined')
  set(store, itemsOf(store, store.get(quote))[0].id, { price: 60000 })
  const two = giveOut(store, quote, GIVE)
  t.eq([v(store, two, 'number'), copyIn(store, two).paper.mark, standOf(store, store.get(quote), TODAY).now, versionsOf(store, quote).map((x) => x.id)], [2, 'Version 2', 'out', [one, two]], 'a cheaper version 2 is out and asks anew')
  set(store, itemsOf(store, store.get(quote))[0].id, { price: 50 })
  acceptQuote(store, quote, { picked: acceptPlan(store, quote, TODAY).items.map((i) => i.id), billing: 'fixed', price: 160000 }, TODAY)
  t.eq([standOf(store, store.get(quote), TODAY).answered.id, worthOf(store, store.get(quote), standOf(store, store.get(quote), TODAY)).total], [two, 160000], 'accepted is what was sent, not what is being written')
  takeAnswerBack(store, quote)
  t.eq([standOf(store, store.get(quote), TODAY).now, store.list('task').length], ['out', 2], 'an answer can be taken back, and the tasks stay')
  const next = addQuote(store, { from: quote })
  t.eq([linesOf(store, next).length, itemsOf(store, store.get(next))[0].price, standOf(store, store.get(next), TODAY).now], [linesOf(store, quote).length, 50, 'draft'], 'a quote can begin as a copy of another')
  removePaper(store, quote)
  t.eq(versionsOf(store, quote).length, 2, 'deleting a paper keeps what was sent')
}

// ---- by the hour, tax, quantities ----
{
  const { store, customer, project, spec } = begun()
  set(store, customer, { rate: 9500 })
  store.tx('Tax', (x) => x.update('ws', { taxRate: 8875, taxName: 'Sales tax', quoteTerms: 'Half when we begin.' }))
  const quote = addQuote(store, { from: spec, billing: 'hourly' })
  const copy = copyOf(store, store.get(quote), { today: TODAY })
  t.eq([copy.items.map((i) => i.sum), copy.totals.net, copy.totals.tax, copy.totals.total], [[95000, 285000], 380000, 33725, 413725], 'by the hour an item is its estimate at the usual rate of the client, and tax comes on top')
  t.eq(copy.paper.blocks.map((b) => b.kind), ['item', 'item', 'totals', 'heading', 'text', 'sign'], 'the sum stands below the items, and the terms below that')
  t.eq([copy.paper.columns, copy.paper.blocks[0].cells, copy.paper.blocks[2].rows.map((r) => r.label + ' ' + r.value)], [['Hours', 'Rate', 'Amount'], ['10 h', '$95.00', '$950.00'], ['Subtotal $3,800.00', 'Sales tax 8.875% $337.25', 'Estimated total $4,137.25']], 'in words')
  giveOut(store, quote, GIVE)
  const plan = acceptPlan(store, quote, TODAY)
  t.eq([plan.billing, plan.rate, plan.price, plan.budget], ['hourly', 9500, null, 2400], 'the project gets the rate')
  const other = addQuote(store, { project: { id: project } })
  setWay(store, other, 'fixed')
  set(store, itemsOf(store, store.get(other))[0].id, { text: 'Pages', price: 1999, quantity: 350, unit: 'pages' })
  t.eq(copyOf(store, store.get(other), { today: TODAY }).paper.blocks[0].cells, ['3.5 pages', '$19.99', '$69.97'], 'a quantity is multiplied and rounded once')
  const text = linesOf(store, other).find((l) => store.value(l, 'role') === 'text')
  // a price is never taken for a rate
  const priced = itemsOf(store, store.get(other))[0].id
  const way = (store2, id, to) => [setWay(store2, id, to), itemsOf(store2, store2.get(id)).map((i) => [i.price, i.minutes, i.sum])]
  t.eq([setWay(store, other, 'fixed'), way(store, other, 'hourly')], [{ changed: 0, open: 0 }, [{ changed: 1, open: 0 }, [[9500, null, null]]]], 'by the hour an item gets the rate of the project, and has no sum without its hours')
  set(store, priced, { minutes: 90 })
  t.eq(way(store, other, 'fixed'), [{ changed: 1, open: 0 }, [[14250, 90, 14250]]], 'and back, it costs what its hours cost')
  {
    const lone = world()
    const free = addQuote(lone, { project: { create: 'No rate anywhere' }, billing: 'fixed' })
    set(lone, itemsOf(lone, lone.get(free))[0].id, { text: 'Design', price: 60000, quantity: 200, minutes: 960 })
    t.eq([way(lone, free, 'hourly'), way(lone, free, 'fixed')], [[{ changed: 1, open: 0 }, [[7500, 960, 120000]]], [{ changed: 1, open: 0 }, [[120000, 960, 120000]]]], 'without a rate it is what price and hours come to, and the total stays')
    set(lone, itemsOf(lone, lone.get(free))[0].id, { minutes: null })
    t.eq(way(lone, free, 'hourly'), [{ changed: 0, open: 1 }, [[null, null, null]]], 'a price without hours says no rate: the item is counted, so that the page can say so')
    lone.undo()
    t.eq(itemsOf(lone, lone.get(free))[0].price, 120000, 'and Undo brings the price back')
  }
  moveLine(store, text.id, -1)
  t.eq([linesOf(store, other).map((l) => store.value(l, 'role')), moveLine(store, linesOf(store, other)[0].id, -1)], [['item', 'text', 'heading'], false], 'blocks can be moved, but not past the end')
}
t.eq([readRate('8.875 %'), readRate('0').value, readRate('abc').problem !== undefined, readQuantity('3 pages').value, readQuantity('2.5').value, readQuantity('x').problem !== undefined, paperHours(90), paperHours(720)], [{ value: 8875 }, null, true, { quantity: 300, unit: 'pages' }, { quantity: 250, unit: null }, true, '1:30 h', '12 h'], 'rates, quantities and hours as people write them')

// ---- Today, and a client who goes ----
{
  const { store, customer, project, spec } = begun()
  const at = (day) => Date.parse(day + 'T17:00:00Z')
  t.eq(needsYou(store, at('2027-01-05')).quiet.map((r) => r.id), [project], 'a lead nothing is planned for asks for its next step')
  const quote = addQuote(store, { from: spec })
  for (const item of itemsOf(store, store.get(quote))) set(store, item.id, { price: 100000 })
  giveOut(store, quote, GIVE)
  const needs = (day) => [needsYou(store, at(day)).quiet.length, needsYou(store, at(day)).quotes.length]
  t.eq([needs('2027-01-05'), needs('2027-01-12')], [[0, 0], [0, 1]], 'while a quote is out it waits, and after a week the quote asks')
  store.tx('Follow up', (x) => x.create('activity', { project, kind: 'follow-up', due: '2027-01-20' }))
  t.eq(needs('2027-01-12'), [0, 0], 'unless a follow-up is planned')
  removePaper(store, spec)
  t.eq(tracesOf(store, customer).sent, 1, 'what they were sent is counted before they are deleted')
  removeClient(store, customer, { projects: true })
  t.eq([orphanVersions(store, 'quote').length, store.list('document').length], [1, 0], 'deleting a client with the projects keeps what was sent')
  store.undo()
  removeClient(store, customer, { projects: true, erase: true })
  t.eq(/Smith|Anna|anna@|Order list|Two drafts|6 pm/.exec(JSON.stringify(store.data().records)), null, 'erasing takes the papers along, also those deleted before, and what they were sent')
}

// ---- two devices accept the same quote ----
{
  const { store, project, spec } = begun()
  const quote = addQuote(store, { from: spec })
  for (const item of itemsOf(store, store.get(quote))) set(store, item.id, { price: 100000 })
  giveOut(store, quote, GIVE)
  const base = store.data()
  const both = [world(base, 'bbbb'), world(base, 'cccc')]
  for (const one of both) {
    const plan = acceptPlan(one, quote, TODAY)
    acceptQuote(one, quote, { picked: plan.items.map((i) => i.id), billing: 'fixed', price: plan.price, budget: plan.budget }, TODAY)
  }
  const joined = world(mergeData(both[0].data(), both[1].data()).data, 'dddd')
  t.eq([joined.children(project, 'task').length, v(joined, project, 'price')], [2, 200000], 'there is one task for each item, and the price is not doubled')
  t.eq(joined.children(project, 'task')[0].id, taskIdOf(itemsOf(joined, joined.get(quote))[0].id), 'because its id comes from the line')
}
// ---- a field understands the words it shows ----
t.eq([125, 5500, 8875, 19000].map((rate) => readRate(rateWords(rate)).value), [125, 5500, 8875, 19000], 'a tax rate')
t.eq([[100, null], [25, null], [350, 'pages'], [100000, 'h']].filter(([quantity, unit]) => { const got = readQuantity(quantityWords(quantity, unit)).value; return !got || got.quantity !== quantity || got.unit !== unit }), [], 'and a quantity')

t.eq(['1 day', '30 days', '365 days'].map((text) => readDays(text).value), [1, 30, 365], 'and how long a quote is valid')

// ---- what an update of the app must not do ----
{
  // The sample holds a copy that an earlier version made. When this fails, every quote that is out says "changed since".
  const store = world()
  store.tx('Sample', (x) => {
    for (const { type, id, fields } of SAMPLE) if (['customer', 'project', 'document', 'line', 'version'].includes(type)) x.create(type, fields, { id })
  })
  const { now, changed } = standOf(store, store.get('d_2'), TODAY)
  t.eq([now, changed], ['out', false], 'a quote that was given out with an earlier version is not taken for changed')
}

// ---- Undo after giving out ----
{
  const store = world()
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio' }))
  const quote = addQuote(store, { project: { create: 'Shop' }, client: { create: 'Smith' }, billing: 'fixed' })
  set(store, itemsOf(store, store.get(quote))[0].id, { text: 'Design', price: 100 })
  giveOut(store, quote, GIVE)
  while (store.canUndo) store.undo()
  t.eq([store.list('document').length, store.list('project').length, store.list('customer').length, store.list('version').length], [1, 1, 1, 1], 'whom and what it is about is not undone from under it, although it was made in the same step')
}

t.done()
