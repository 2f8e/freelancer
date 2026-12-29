// What is used again (src/parts/saved-*.js): what is put on a paper is a copy, a price is never taken for a rate, nothing
// somebody has written gives way, and nothing of one client goes into the list.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addInvoice } from '../../../src/parts/bill-actions.js'
import { addClient, addWork } from '../../../src/parts/crm-actions.js'
import { addLine, addQuote, addSpec } from '../../../src/parts/paper-actions.js'
import { itemsOf, linesOf } from '../../../src/parts/paper-read.js'
import { keepLine, keepSaved, keepTemplate, putSaved, putTemplate, removeSaved, removeTemplate } from '../../../src/parts/saved-actions.js'
import { linesOfTemplate, priceOn, savedNamed, savedOf, templatesOf } from '../../../src/parts/saved-read.js'

const t = suite('saved')
let seed = 11
function world(more = {}) {
  let ms = Date.UTC(2027, 0, 1, 15)
  const now = () => (ms += 2000)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'aaaa' }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', ...more }))
  const client = addClient(store, { name: 'Harbor Bakery' })
  const project = addWork(store, { name: 'Website', client: { id: client }, rate: 9000 })
  return { store, client, project }
}
const v = (store, id, field) => store.value(store.get(id), field)
const set = (store, id, fields) => store.tx('Edit', (x) => x.update(id, fields))
const shown = (store, doc) => linesOf(store, doc).map((line) => [store.value(line, 'role'), store.value(line, 'text')])
const items = (store, doc) => itemsOf(store, store.get(doc)).map((one) => [one.text, one.price, one.minutes, one.quantity, one.unit, one.sum])
const throws = (run) => {
  try {
    run()
    return null
  } catch (err) {
    return err.code
  }
}

// ---- a price is no rate ----
t.eq([
  priceOn({ price: 50000, hourly: false, minutes: 300 }, false, 9000), priceOn({ price: 10000, hourly: true, minutes: 90 }, false), priceOn({ price: 10000, hourly: true, minutes: null }, false),
  priceOn({ price: 10000, hourly: true, minutes: null }, true, 9000), priceOn({ price: 50000, hourly: false, minutes: 300 }, true, 9000), priceOn({ price: 50000, hourly: false, minutes: 300 }, true), priceOn({ price: 50000, hourly: false, minutes: null }, true),
  priceOn({ price: null, hourly: false, minutes: 60 }, true, 9000), priceOn({ price: null, hourly: true, minutes: 60 }, false, 9000),
], [50000, 15000, null, 10000, 9000, 10000, null, 9000, null], 'a price for an hour is one only by the hour, and the other way round')

// ---- the list ----
{
  const { store } = world()
  const made = keepSaved(store, 'item', { text: 'Logo', price: 80000, minutes: 600 })
  t.eq([made.was, keepSaved(store, 'item', { text: ' logo ', price: 80000, minutes: 600 }).was, savedOf(store).length, v(store, made.id, 'text')], ['new', 'same', 1, 'Logo'], 'a name is there once, however it is written')
  t.eq([keepSaved(store, 'item', { text: ' logo ', price: 80000 }).was, keepSaved(store, 'item', { text: 'Logo', price: 90000 }).was, v(store, made.id, 'price'), v(store, made.id, 'minutes')], ['same', 'changed', 90000, 600], 'the new price counts, and what was not said stays')
  store.undo()
  t.eq(v(store, made.id, 'price'), 80000, 'Undo has the old price again')
  t.eq([throws(() => keepSaved(store, 'item', { text: ' ' })), throws(() => keepSaved(store, 'text', { text: 'Payment' }))], ['E_VALIDATION', 'E_VALIDATION'], 'nothing without a name, and no text without words')
  keepSaved(store, 'text', { text: 'Logo', detail: 'Three drafts.' })
  t.eq([savedOf(store).length, savedOf(store, 'text').length], [2, 1], 'an item and a text can have the same name')
  removeSaved(store, made.id)
  t.eq([savedNamed(store, 'item', 'logo'), savedOf(store).length], [null, 1], 'deleted from the list')
}

// ---- onto a quote ----
{
  const { store, project } = world()
  const logo = keepSaved(store, 'item', { text: 'Logo', detail: 'Three drafts', price: 80000, minutes: 600 }).id
  const page = keepSaved(store, 'item', { text: 'Page', price: 20000, unit: 'page', untaxed: true }).id
  const care = keepSaved(store, 'item', { text: 'Care', price: 12000, hourly: true, minutes: 30 }).id
  const quote = addQuote(store, { project: { id: project }, billing: 'fixed' })
  t.eq(items(store, quote), [['', null, null, null, null, null]], 'a new quote has an empty item')
  putSaved(store, quote, logo)
  putSaved(store, quote, page)
  const last = putSaved(store, quote, care)
  t.eq(items(store, quote), [['Logo', 80000, 600, null, null, 80000], ['Page', 20000, null, 100, 'page', 20000], ['Care', 6000, 30, null, null, 6000]], 'which gives way; the others follow in their order')
  t.eq(linesOf(store, quote).map((line) => store.value(line, 'untaxed') === true), [false, true, false], 'without tax stays without tax')
  set(store, logo, { price: 99000 })
  t.eq(items(store, quote)[0][1], 80000, 'a price that changes in the list changes no paper')
  store.undo()
  store.undo()
  t.eq([store.get(last), items(store, quote).length], [undefined, 2], 'Undo takes one off again')
  // somebody has written in it
  const own = addLine(store, quote, 'item')
  set(store, own, { text: 'Own' })
  putSaved(store, quote, care)
  t.eq(items(store, quote).map((one) => one[0]), ['Logo', 'Page', 'Own', 'Care'], 'what somebody wrote does not')
  const hourly = addQuote(store, { project: { id: project }, billing: 'hourly' })
  for (const id of [logo, care, page]) putSaved(store, hourly, id)
  t.eq(items(store, hourly), [['Logo', 9000, 600, null, null, 90000], ['Care', 12000, 30, null, null, 6000], ['Page', 9000, null, null, null, null]], 'by the hour, a fixed price is never the rate')
}

// ---- onto a spec and an invoice ----
{
  const { store, client, project } = world()
  const logo = keepSaved(store, 'item', { text: 'Logo', price: 80000, minutes: 600 }).id
  const care = keepSaved(store, 'item', { text: 'Care', price: 12000, hourly: true }).id
  const goal = keepSaved(store, 'text', { text: 'Goal', detail: 'More visitors.' }).id
  const spec = addSpec(store, { project: { id: project } })
  putSaved(store, spec, logo)
  putSaved(store, spec, goal)
  t.eq(shown(store, spec).slice(0, 5), [['heading', 'Goal'], ['text', 'More visitors.'], ['heading', 'What you get'], ['item', 'Logo'], ['heading', 'Not included']], 'a text goes below the heading of its name, an item among the items')
  t.eq(linesOf(store, spec).filter((line) => store.value(line, 'price') !== null).length, 0, 'a spec says no price')
  putSaved(store, spec, goal)
  t.eq(shown(store, spec).pop(), ['text', 'More visitors.'], 'a second time it goes to the end, over nothing')
  const quote = addQuote(store, { project: { id: project }, from: spec, billing: 'fixed' })
  t.eq(items(store, quote), [['Logo', 80000, 600, null, null, 80000]], 'a quote of it knows the price of the list')
  const bill = addInvoice(store, { client: { id: client } })
  putSaved(store, bill, care)
  putSaved(store, bill, logo)
  t.eq(items(store, bill), [['Care', 12000, 60, null, null, 12000], ['Logo', 80000, null, null, null, 80000]], 'on an invoice an hour is an hour, and what has a price has no hours')
  t.eq(linesOf(store, bill).map((line) => store.value(line, 'bills')), ['else', 'else'], 'and neither takes from the time or the price of a project')
}

// ---- kept from a paper ----
{
  const { store, client, project } = world()
  const quote = addQuote(store, { project: { id: project }, billing: 'hourly' })
  const [first] = linesOf(store, quote)
  t.eq(throws(() => keepLine(store, first.id)), 'E_VALIDATION', 'an empty one is not kept')
  set(store, first.id, { text: 'Care', detail: 'Every week', minutes: 120 })
  const care = keepLine(store, first.id).id
  t.eq(['text', 'detail', 'price', 'hourly', 'minutes'].map((name) => v(store, care, name)), ['Care', 'Every week', 9000, true, 120], 'with its rate')
  const spec = addSpec(store, { project: { id: project } })
  const item = linesOf(store, spec).find((line) => store.value(line, 'role') === 'item')
  set(store, item.id, { text: 'Care', minutes: 60 })
  t.eq([keepLine(store, item.id).was, v(store, care, 'price'), v(store, care, 'hourly'), v(store, care, 'minutes')], ['changed', 9000, true, 60], 'a spec has no price and takes none away')
  const [, goal] = linesOf(store, spec)
  set(store, goal.id, { text: 'More visitors.\nAnd more bread.' })
  const kept = keepLine(store, goal.id).id
  t.eq([v(store, kept, 'text'), v(store, kept, 'detail')], ['Goal', 'More visitors.\nAnd more bread.'], 'a text has the name of the heading it stands below')
  const loose = store.tx('x', (x) => x.create('line', { document: quote, role: 'text', text: '- **Half** when we begin.\nThe rest later.' }))
  t.eq(v(store, keepLine(store, loose).id, 'text'), 'Half when we begin.', 'or its first words')
  const bill = addInvoice(store, { client: { id: client } })
  const billed = store.tx('x', (x) => x.create('line', { document: bill, role: 'item', text: 'Work', detail: 'Dec 1 to 7 for the bakery', price: 9000, minutes: 754, bills: 'time', project, times: { h_1: 45240 } }))
  const work = keepLine(store, billed).id
  t.eq(['detail', 'price', 'hourly', 'minutes'].map((name) => v(store, work, name)), [null, 9000, true, null], 'the hours of an invoice and the words about them are not kept')
}

{
  const { store, project } = world()
  const quote = addQuote(store, { project: { id: project }, billing: 'fixed' })
  const [line] = linesOf(store, quote)
  const units = ['pages', 'copies', 'boxes', 'business', 'pcs', 'km'].map((unit) => {
    set(store, line.id, { text: 'In ' + unit, price: 100, quantity: 300, unit })
    return v(store, keepLine(store, line.id).id, 'unit')
  })
  set(store, line.id, { text: 'Lens', quantity: 100, unit: 'lens' })
  t.eq([...units, v(store, keepLine(store, line.id).id, 'unit')], ['page', 'copy', 'box', 'business', 'pc', 'km', 'lens'], 'what was counted is kept as one of them')
}

// ---- templates ----
{
  const { store, project } = world({ quoteTerms: 'Half when we begin.' })
  const quote = addQuote(store, { project: { id: project }, billing: 'fixed' })
  t.eq([throws(() => keepTemplate(store, quote, ' ')), shown(store, quote).length], ['E_VALIDATION', 3], 'a template needs a name')
  const [first] = linesOf(store, quote)
  set(store, first.id, { text: 'Design', price: 150000, minutes: 900 })
  const made = keepTemplate(store, quote, 'Small website')
  t.eq([made.was, templatesOf(store, 'quote').length, templatesOf(store, 'spec').length], ['new', 1, 0], 'kept')
  t.eq(JSON.stringify(store.get(made.id)).includes(project), false, 'without the project')
  const next = addQuote(store, { project: { id: project }, template: made.id })
  t.eq([shown(store, next), items(store, next)[0].slice(0, 3), v(store, next, 'title')], [[['item', 'Design'], ['heading', 'Terms'], ['text', 'Half when we begin.']], ['Design', 150000, 900], 'Website'], 'a new quote begins with it, and has its terms once')
  const empty = addQuote(store, { project: { id: project }, billing: 'hourly' })
  putTemplate(store, empty, made.id)
  t.eq([shown(store, empty), v(store, empty, 'billing')], [[['item', 'Design'], ['heading', 'Terms'], ['text', 'Half when we begin.']], 'fixed'], 'an empty one becomes the same')
  store.undo()
  t.eq([shown(store, empty).length, v(store, empty, 'billing')], [3, 'hourly'], 'in one step')
  set(store, linesOf(store, empty)[0].id, { text: 'Own', minutes: 60 })
  putTemplate(store, empty, made.id)
  t.eq([items(store, empty), v(store, empty, 'billing')], [[['Own', 9000, 60, null, null, 9000], ['Design', 9000, 900, null, null, 135000]], 'hourly'], 'one with something in it keeps that and its way, and no price becomes a rate')
  set(store, first.id, { price: 160000 })
  t.eq([keepTemplate(store, quote, 'small  WEBSITE'), linesOfTemplate(store, store.get(made.id))[0].price], [{ id: made.id, was: 'changed' }, 160000], 'the same name takes its place')
  // a template without terms: those from Settings stay at the end
  for (const line of linesOf(store, quote).slice(1)) store.tx('x', (x) => x.remove(line.id))
  keepTemplate(store, quote, 'Bare')
  const bare = templatesOf(store, 'quote').find((rec) => store.value(rec, 'name') === 'Bare').id
  const last = addQuote(store, { project: { id: project }, billing: 'fixed' })
  putTemplate(store, last, bare)
  t.eq([shown(store, last), shown(store, addQuote(store, { project: { id: project }, template: bare }))], Array(2).fill([['item', 'Design'], ['heading', 'Terms'], ['text', 'Half when we begin.']]), 'the usual terms stay at the end')

  const spec = addSpec(store, { project: { id: project } })
  t.eq(throws(() => putTemplate(store, spec, made.id)), 'E_VALIDATION', 'a quote is no template of a spec')
  t.eq(throws(() => keepTemplate(store, addSpec(store, { project: { id: project } }), 'Mine')), null, 'the usual headings alone can be kept')
  const all = linesOf(store, spec)
  set(store, all[1].id, { text: 'More visitors.' })
  for (const line of all.slice(2)) store.tx('x', (x) => x.remove(line.id))
  store.tx('x', (x) => { x.create('line', { document: spec, role: 'heading', text: 'Hosting' }); x.create('line', { document: spec, role: 'text', text: 'With you.' }) })
  const short = keepTemplate(store, spec, 'Short').id
  const other = addSpec(store, { project: { id: project } })
  set(store, linesOf(store, other)[1].id, { text: 'Bread.' })
  putTemplate(store, other, short)
  t.eq(shown(store, other), [['heading', 'Goal'], ['text', 'Bread.'], ['heading', 'Goal'], ['text', 'More visitors.'], ['heading', 'Hosting'], ['text', 'With you.']], 'empty parts give way, and what was written stays')
  t.eq(shown(store, addSpec(store, { project: { id: project }, template: short })).length, 4, 'a new spec begins with it')
  store.tx('x', (x) => x.update(short, { lines: [null, 7, { role: 'item', text: 5, price: 'x' }, { role: 'else' }, { role: 'text', text: 'Ok' }] }))
  t.eq(linesOfTemplate(store, store.get(short)).map((one) => [one.role, one.text]), [['item', null], ['text', 'Ok']], 'a file may hold anything')
  removeTemplate(store, short)
  t.eq(templatesOf(store, 'spec').map((rec) => store.value(rec, 'name')), ['Mine'], 'deleted')
}
t.done()
