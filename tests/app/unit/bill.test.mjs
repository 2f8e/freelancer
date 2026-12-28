// Invoices and payments (src/parts/bill-*.js): no hour is billed twice, no number is given twice or changed, and what is
// owed is right whatever is deleted, undone, restored or done on two computers at once.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { mergeData } from '../../../src/core/merge.js'
import { addClient, addWork, removeClient, removeWork } from '../../../src/parts/crm-actions.js'
import { tracesOf } from '../../../src/parts/crm-read.js'
import { addLine, giveOut, removePaper } from '../../../src/parts/paper-actions.js'
import { itemsOf, linesOf } from '../../../src/parts/paper-read.js'
import { addCredit, addInvoice, addPayment, correctInvoice, issue, linesFor, missingInBill, putInvoice, renewTimes, setTimes, setSeries, settleElsewhere } from '../../../src/parts/bill-actions.js'
import { billCopy, billState, bookOf, cameIn, invoiceOf, invoicesOn, moneyNeeds, moneyOf, owed, seriesFor, seriesOf, timeOn, troubles, unbilled, workByClient, workOn } from '../../../src/parts/bill-read.js'
import { readShare, reminderText } from '../../../src/parts/bill-words.js'

const t = suite('bill')
let seed = 11
const T0 = Date.UTC(2027, 0, 20, 15)
function world(data = emptyData(SCHEMA), client = 'aaaa', from = T0) {
  let ms = from
  const now = () => (ms += 2000)
  return createStore({ data, clock: createClock({ now, client }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
}
const TODAY = '2027-01-20'
const HOW = { today: TODAY, now: T0 }
const v = (store, id, field) => store.value(store.get(id), field)
const set = (store, id, fields) => store.tx('Edit', (x) => x.update(id, fields))
const copyIn = (store, version) => store.value(store.get(version), 'copy')
const log = (store, project, day, minutes, more = {}) => store.tx('Time', (x) => x.create('time', { project, projectName: v(store, project, 'name'), day, minutes, billable: true, rate: v(store, project, 'rate'), ...more }))
const all = (work, more = {}) => ({ work, price: work.price ? work.price.left : 0, times: work.entries.filter((one) => one.usual).map((one) => one.id), ...more })

/** A client with a project by the hour and one at a fixed price, and four entries of time. */
function begun() {
  const store = world()
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'By bank transfer to 12 34' }))
  const client = addClient(store, { name: 'Smith Bakery', contact: 'Anna Smith', email: 'anna@smith.example' })
  const web = addWork(store, { name: 'Website', client: { id: client }, billing: 'hourly', rate: 9000 })
  const shop = addWork(store, { name: 'Shop', client: { id: client }, billing: 'fixed', price: 480000 })
  const task = store.tx('Task', (x) => x.create('task', { project: web, name: 'Writing', billable: true }))
  const times = [log(store, web, '2027-01-05', 90, { task, taskName: 'Writing', note: 'About us' }), log(store, web, '2027-01-08', 45), log(store, web, '2027-01-08', 30, { rate: 12000, note: 'At night' }), log(store, web, '2027-01-09', 60, { billable: false })]
  const inside = log(store, shop, '2027-01-10', 300)
  return { store, client, web, shop, task, times, inside }
}

// ---- what is not billed ----
{
  const { store, client, web, shop, times } = begun()
  const [fixed, hourly] = unbilled(store)
  t.eq([hourly.key, hourly.entries.map((one) => one.id), hourly.minutes, hourly.sum, hourly.since], [web, times.slice(0, 3), 165, 20250 + 6000, '2027-01-05'], 'time that is billable is not billed yet, each rate by itself')
  t.eq([fixed.key, fixed.entries, fixed.price, fixed.sum], [shop, [], { whole: 480000, before: 0, left: 480000 }, 480000], 'time on a fixed price is covered by it, and the price is left')
  t.eq([workByClient(store)[0].client, workByClient(store)[0].sum], [client, 506250], 'and it adds up for the client')
  const running = store.tx('Timer', (x) => x.create('time', { project: web, start: '2027-01-20T10:00:00.000Z', billable: true, rate: 9000 }))
  t.eq(workOn(store, web).entries.some((one) => one.id === running), false, 'a timer that runs is not offered')
  set(store, web, { billing: 'fixed', price: 100000 })
  t.eq([workOn(store, web).entries.length, workOn(store, web).entries.some((one) => one.usual), workOn(store, web).sum], [3, false, 100000], 'time from before a price was agreed is offered, but not proposed')
}

// ---- the lines ----
{
  const { store, web, shop, times } = begun()
  const [fixed, hourly] = unbilled(store)
  const text = (picks, detail) => linesFor(store, picks, detail).map((line) => [line.text, line.detail ?? null, line.minutes ?? null, line.price ?? null])
  t.eq(text([all(hourly)]), [['Work on Website', 'Jan 5, 2027 to Jan 8, 2027', 135, 9000], ['Work on Website', 'Jan 8, 2027', 30, 12000]], 'as one line, but for each rate')
  t.eq(text([all(hourly)], 'task').map((line) => [line[0], line[2]]), [['Writing', 90], ['Work on Website', 45], ['Work on Website', 30]], 'by task')
  t.eq(text([all(hourly)], 'entry').map((line) => line.slice(0, 2)), [['About us', 'Jan 5, 2027'], ['Website', 'Jan 8, 2027'], ['At night', 'Jan 8, 2027']], 'or every entry')
  t.eq(text([all(fixed, { price: 240000 })]), [['Deposit for Shop', '50% of $4,800.00', null, 240000]], 'a share of a price is a deposit')
  t.eq(text([all(fixed), all(hourly)]).map((line) => line[0]), ['Shop', 'Website', 'Website'], 'with several projects each line says which')
  t.eq(linesFor(store, [all(fixed), all(hourly)], 'task').map((line) => [line.role, line.text]).slice(0, 3), [['heading', 'Shop'], ['item', 'Shop'], ['heading', 'Website']], 'and in detail each has a heading')
  t.eq(Object.keys(linesFor(store, [all(hourly)])[0].times), times.slice(0, 2), 'a line knows the entries it bills')
  t.ok(web !== shop, 'two projects')
}

// ---- from the work to the money ----
{
  const { store, client, web, shop, times } = begun()
  const [fixed, hourly] = unbilled(store)
  const deposit = addInvoice(store, { client: { id: client }, picks: [all(fixed, { price: 240000 })] })
  t.eq([v(store, deposit, 'title'), v(store, deposit, 'project'), v(store, deposit, 'customer')], ['Shop', null, client], 'an invoice names its client itself, and no project')
  t.eq([workOn(store, shop).price, unbilled(store).length], [{ whole: 480000, before: 240000, left: 240000 }, 2], 'what is on a draft is not offered a second time')
  t.eq([bookOf(store).drafts.map((doc) => doc.id), invoiceOf(store, deposit), missingInBill(store, store.get(deposit))], [[deposit], null, []], 'nobody has it yet')
  t.throws(() => giveOut(store, deposit, HOW), 'E_VALIDATION', 'it does not go out as a quote does')
  const first = issue(store, deposit, HOW)
  const copy = copyIn(store, first.version)
  t.eq([first.serial, copy.serial, copy.due, copy.paper.facts, copy.paper.mark, copy.paper.to.label], ['2027-A001', '2027-A001', '2027-02-03', [['Number', '2027-A001'], ['Date', 'Jan 20, 2027'], ['Due', 'Feb 3, 2027']], null, 'Bill to'], 'given out it has a number, its day and the last day to pay')
  t.eq(copy.paper.blocks.slice(-2).map((block) => block.text), ['How to pay', 'By bank transfer to 12 34'], 'and says how to pay')
  t.throws(() => issue(store, deposit, HOW), 'E_VALIDATION', 'it is given out once')
  t.throws(() => removePaper(store, deposit), 'E_VALIDATION', 'and not deleted any more')
  const work = addInvoice(store, { client: { id: client }, picks: [all(workOn(store, shop)), all(hourly)] })
  t.eq([unbilled(store), linesOf(store, work).map((line) => v(store, line.id, 'text')), v(store, work, 'title')], [[], ['Shop, the rest', 'Website', 'Website'], 'Shop and Website'], 'one invoice for two projects, and nothing is left to bill')
  const second = issue(store, work, { ...HOW, series: first.series })
  t.eq([second.serial, second.series], ['2027-A002', first.series], 'the next number, from the same series')
  t.eq(copyIn(store, second.version).paper.columns, ['Quantity', 'Price', 'Amount'], 'hours and prices stand in the same columns')
  t.eq([moneyOf(store, shop), moneyOf(store, web)], [{ billed: 480000, paid: 0 }, { billed: 26250, paid: 0 }], 'each project knows its part')
  t.eq([owed(store, TODAY), billState(invoiceOf(store, work), TODAY)], [{ open: 506250, late: 0, currency: 'USD', mixed: false }, { now: 'open', open: 266250, late: 0 }], 'and it is owed')
  t.eq([billState(invoiceOf(store, deposit), '2027-02-03').now, billState(invoiceOf(store, deposit), '2027-02-08')], ['open', { now: 'late', open: 240000, late: 5 }], 'after its last day it is late')

  // ---- payments ----
  addPayment(store, deposit, { day: '2027-02-01', amount: 100000, way: 'Check', note: '1042' })
  t.eq([billState(invoiceOf(store, deposit), TODAY), owed(store, TODAY, client).open], [{ now: 'part', open: 140000, late: 0 }, 406250], 'a part of it is paid')
  const rest = addPayment(store, deposit, { day: '2027-02-05', amount: 140000 })
  t.eq([billState(invoiceOf(store, deposit), '2027-02-08').now, moneyOf(store, shop).paid, cameIn(store, '2027-02-01', '2027-02-04')], ['paid', 240000, 100000], 'then all of it, and what came in goes by its day')
  addPayment(store, deposit, { day: '2027-02-05', amount: 140000 })
  t.eq(billState(invoiceOf(store, deposit), TODAY), { now: 'over', open: -140000, late: 0 }, 'too much is said, too')
  store.undo()
  store.undo()
  t.eq([billState(invoiceOf(store, deposit), TODAY).open, !!store.get(rest)], [140000, false], 'a payment is a step of undo')
  t.throws(() => addPayment(store, deposit, { day: TODAY, amount: 0 }), 'E_VALIDATION', 'nothing is no payment')

  // ---- nothing takes an invoice away ----
  while (store.canUndo) store.undo()
  t.eq([!!store.get(web), !!store.get(client), store.get(times[0]) && v(store, times[0], 'minutes'), invoiceOf(store, work).billed], [true, true, 90, 266250], 'undoing everything leaves the invoices, and what stands on them')
  addPayment(store, deposit, { day: '2027-02-01', amount: 100000 })
  const state = () => [invoiceOf(store, work).billed, invoiceOf(store, deposit).open, owed(store, TODAY).open, unbilled(store).length]
  const before = state()
  removeWork(store, web)
  t.eq(state(), before, 'deleting a project does not')
  store.tx('By another app', (x) => x.remove(deposit))
  t.eq([state(), invoiceOf(store, deposit).doc, troubles(store)], [before, null, []], 'nor does deleting the paper itself')
  removeClient(store, client)
  t.eq([state(), invoiceOf(store, work).to], [before, 'Smith Bakery'], 'nor deleting the client')
}

// ---- restoring an older state ----
{
  const { store, client, times } = begun()
  const old = store.data()
  const draft = addInvoice(store, { client: { id: client }, picks: unbilled(store).map((work) => all(work)) })
  const given = issue(store, draft, HOW)
  addPayment(store, draft, { day: TODAY, amount: 6250 })
  store.replaceLive(old, 'Restore snapshot')
  t.eq([store.get(draft), invoiceOf(store, draft).open, unbilled(store), seriesFor(store, given.series).last], [undefined, 500000, [], 1], 'an older state brings back the draft, but not the invoice, its payment, its hours or its number')
  t.eq(v(store, times[0], 'minutes'), 90, 'the time is there')
  const again = addInvoice(store, { client: { id: client } })
  set(store, linesOf(store, again)[0].id, { text: 'Extra', price: 5000 })
  t.eq(issue(store, again, { ...HOW, series: given.series }).serial, '2027-A002', 'and the next number is the next')
}

// ---- somebody asks to be removed ----
{
  const { store, client, web, shop } = begun()
  const draft = addInvoice(store, { client: { id: client }, picks: unbilled(store).map((work) => all(work)) })
  issue(store, draft, HOW)
  addPayment(store, draft, { day: TODAY, amount: 6250 })
  const open = addInvoice(store, { client: { id: client }, project: web })
  t.eq([tracesOf(store, client).invoices, tracesOf(store, client).sent], [1, 0], 'it is said before that invoices stay')
  removeClient(store, client, { erase: true })
  t.eq([invoiceOf(store, draft).open, invoiceOf(store, draft).to, unbilled(store), store.get(open), JSON.stringify(store.get(open, { deleted: true })).includes('Website')], [500000, 'Smith Bakery', [], undefined, false], 'invoices stay, with their payments: no hour is offered a second time. A draft goes, emptied')
  t.ok(!!store.get(shop), 'the projects stay')
}

// ---- drafts and the time on them ----
{
  const { store, client, web, times } = begun()
  const draft = addInvoice(store, { client: { id: client }, picks: [all(workOn(store, web))] })
  const [line, night] = linesOf(store, draft)
  set(store, times[0], { minutes: 120 })
  t.eq([timeOn(store, store.get(line.id)).changed, timeOn(store, store.get(line.id)).minutes], [[times[0]], 165], 'time that is changed meanwhile is found')
  renewTimes(store, line.id)
  t.eq([v(store, line.id, 'minutes'), timeOn(store, store.get(line.id)).changed], [165, []], 'and taken over')
  setTimes(store, line.id, [times[1]])
  t.eq([v(store, line.id, 'minutes'), workOn(store, web).entries.map((one) => one.id)], [45, [times[0]]], 'an entry that is taken off can be billed elsewhere')
  setTimes(store, night.id, [])
  t.eq([linesOf(store, draft).length, workOn(store, web).entries.length], [1, 2], 'a line without time goes')
  addInvoice(store, { into: draft, picks: [all(workOn(store, web))] })
  t.eq([linesOf(store, draft).length, unbilled(store).some((work) => work.key === web)], [3, false], 'what is left comes onto the draft')
  removePaper(store, draft)
  t.eq(workOn(store, web).entries.length, 3, 'a draft that is deleted gives all of it back')
}

// ---- lines typed by hand, tax ----
{
  const { store, client, shop } = begun()
  store.tx('Tax', (x) => x.update('ws', { taxRate: 8250, taxName: 'Sales tax' }))
  const draft = addInvoice(store, { client: { id: client }, project: shop })
  const [first] = linesOf(store, draft)
  t.eq([missingInBill(store, store.get(draft)).map((one) => one.what), v(store, first.id, 'project')], [['items'], shop], 'an empty one says what is missing')
  set(store, first.id, { text: 'Banner', price: 10000 })
  const hours = addLine(store, draft, 'hours')
  set(store, hours, { text: 'Moving the site', price: 6000, minutes: 90, untaxed: true })
  t.eq(itemsOf(store, store.get(draft)).map((one) => one.sum), [10000, 9000], 'a line can be counted by the hour')
  const copy = billCopy(store, store.get(draft), { today: TODAY })
  t.eq([copy.totals, copy.paper.blocks.find((block) => block.kind === 'totals').rows.map((row) => [row.label, row.value])], [{ net: 19000, tax: 825, total: 19825, minutes: 90, optional: 0 }, [['Subtotal', '$190.00'], ['Sales tax 8.25% of $100.00', '$8.25'], ['Total', '$198.25']]], 'tax is on what is taxed, and the paper says of how much')
  issue(store, draft, HOW)
  t.eq(workOn(store, shop).price.left, 480000, 'an extra does not count against the fixed price')
}

// ---- a wrong invoice ----
{
  const { store, client, web, shop, times } = begun()
  const draft = addInvoice(store, { client: { id: client }, picks: unbilled(store).map((work) => all(work)) })
  const one = issue(store, draft, HOW)
  addPayment(store, draft, { day: '2027-01-22', amount: 6250 })
  const got = correctInvoice(store, one.version, { ...HOW, series: one.series })
  t.eq([got.serial, copyIn(store, got.version).paper.title, copyIn(store, got.version).paper.facts.slice(-1)[0], copyIn(store, got.version).totals.total], ['2027-A002', 'Credit note', ['For invoice', '2027-A001'], 506250], 'the credit note has a number of its own and says what it corrects')
  t.eq([billState(invoiceOf(store, draft), TODAY).now, bookOf(store).claims.get(times[0]).map((each) => each.invoice), unbilled(store), troubles(store)], ['back', [got.draft], [], []], 'the old one is taken back, and its hours and prices are on the new draft alone')
  t.eq([billCopy(store, store.get(got.draft), { today: TODAY }).paid, moneyOf(store, shop)], [6250, { billed: 0, paid: 0 }], 'what was paid counts for the new one')
  set(store, linesOf(store, got.draft)[0].id, { price: 400000 })
  const two = issue(store, got.draft, { ...HOW, series: one.series })
  t.eq([two.serial, invoiceOf(store, got.draft).open, copyIn(store, two.version).paper.blocks.find((block) => block.kind === 'totals').rows.map((row) => row.value)], ['2027-A003', 420000, ['$4,262.50', '\u201362.50'.replace('62', '$62'), '$4,200.00']], 'and the paper says what is still to pay')
  // paid on another computer that did not know of the correction yet
  addPayment(store, draft, { day: '2027-01-25', amount: 20000 })
  t.eq([invoiceOf(store, got.draft).open, invoiceOf(store, draft).open], [400000, 0], 'a payment entered for the old one counts for the new one')
  t.throws(() => correctInvoice(store, one.version, HOW), 'E_VALIDATION', 'it is not taken back twice')
  removePaper(store, addInvoice(store, { client: { id: client }, project: web }))

  const some = addCredit(store, two.version)
  t.throws(() => issue(store, addCredit(store, one.version), HOW), 'E_VALIDATION', 'nor credited once it was')
  const [price, ...rest] = linesOf(store, some)
  store.tx('Cut', (x) => rest.forEach((line) => x.remove(line.id)))
  set(store, price.id, { price: 9900000 })
  t.eq(missingInBill(store, store.get(some)).map((each) => each.what), ['total'], 'a credit note is never more than the invoice')
  set(store, price.id, { price: 50000 })
  issue(store, some, { ...HOW, series: one.series })
  t.eq([invoiceOf(store, got.draft).open, billState(invoiceOf(store, got.draft), TODAY).now, bookOf(store).claims.has(times[0]), workOn(store, shop).price.left], [350000, 'part', true, 130000], 'a part that is credited is owed no more, and its price is left to bill. The hours stay billed')
}

// ---- numbers from several computers ----
{
  const { store, client, web, shop } = begun()
  const base = store.data()
  const [a, b] = [world(base, 'bbbb', T0 + 1e6), world(base, 'cccc', T0 + 2e6)]
  const give = (one, project, series = null) => {
    const id = addInvoice(one, { client: { id: client }, picks: [all(workOn(one, project))] })
    return { id, ...issue(one, id, { ...HOW, series }) }
  }
  const [x, y] = [give(a, web), give(b, shop)]
  t.eq([x.serial, y.serial, x.series !== y.series], ['2027-A001', '2027-A001', true], 'two computers that never met take the same letter')
  const both = world(mergeData(a.data(), b.data(), { base }).data, 'dddd', T0 + 3e6)
  t.eq([troubles(both).map((one) => one.kind), v(both, x.version, 'serial'), v(both, y.version, 'serial')], [['number'], '2027-A001', '2027-A001'], 'both invoices stay as they are, and it is said')
  t.eq([seriesFor(both, x.series).letter, seriesFor(both, y.series).letter, seriesFor(both, null).letter], ['A', 'B', 'B'], 'from then on the later one takes another letter')
  correctInvoice(both, y.version, { ...HOW, series: y.series, again: false })
  t.eq([troubles(both), seriesOf(both).map((one) => [one.letter, one.last])], [[], [['A', 1], ['B', 1]]], 'and taking one of them back settles it')
  t.eq(seriesFor(world(both.data()), 'sr_gone').letter, 'C', 'a computer that forgot which was its own begins with a new letter')

  // the counter only grows, on whatever side of a merge
  const c = world(both.data(), 'eeee', T0 + 4e6)
  const before = c.data()
  const d = world(before, 'ffff', T0 + 5e6)
  c.tx('Up', (q) => q.update(x.series, { last: 9 }))
  d.tx('Up', (q) => q.update(x.series, { last: 4 }))
  t.eq(mergeData(c.data(), d.data(), { base: before }).data.records.find((rec) => rec.id === x.series).last, 9, 'the larger number wins')
  c.undo()
  t.eq(v(c, x.series, 'last'), 9, 'and undo does not lower it')

  // the same draft from both, and the same hours on two drafts
  const paper = addInvoice(both, { client: { id: client }, project: shop })
  set(both, linesOf(both, paper)[0].id, { text: 'Extra', price: 1000 })
  const start = both.data()
  const [e, f] = [world(start, 'gggg', T0 + 6e6), world(start, 'hhhh', T0 + 7e6)]
  issue(e, paper, { ...HOW, series: x.series })
  issue(f, paper, { ...HOW, series: y.series })
  const twice = world(mergeData(e.data(), f.data(), { base: start }).data, 'iiii', T0 + 8e6)
  t.eq([troubles(twice).map((one) => one.kind), invoiceOf(twice, paper).billed], [['twice'], 2000], 'a draft given out on two computers is two invoices, and it is said')
  correctInvoice(twice, invoiceOf(twice, paper).standing[1].id, { ...HOW, again: false })
  t.eq([troubles(twice), invoiceOf(twice, paper).open], [[], 1000], 'one of them can be taken back')
}
{
  const { store, client, web, times } = begun()
  const base = store.data()
  const [a, b] = [world(base, 'bbbb', T0 + 1e6), world(base, 'cccc', T0 + 2e6)]
  const make = (one) => addInvoice(one, { client: { id: client }, picks: [all(workOn(one, web))] })
  const [x, y] = [make(a), make(b)]
  const drafts = world(mergeData(a.data(), b.data(), { base }).data, 'dddd', T0 + 3e6)
  const lost = timeOn(drafts, linesOf(drafts, x)[0])
  t.eq([bookOf(drafts).claims.get(times[0])[0].invoice, lost.taken.map((one) => one.id), lost.minutes, timeOn(drafts, linesOf(drafts, y)[0]).taken], [y, times.slice(0, 2), 0, []], 'of two drafts with the same hours the later one has them, and the other says so')
  renewTimes(drafts, linesOf(drafts, x)[0].id)
  t.eq(linesOf(drafts, x).length, 1, 'its line can go')
  issue(a, x, HOW)
  issue(b, y, HOW)
  const sent = world(mergeData(a.data(), b.data(), { base }).data, 'eeee', T0 + 3e6)
  t.eq(troubles(sent).map((one) => [one.kind, one.minutes || null]), [['number', null], ['hours', 165]], 'given out from both, it says how much time is on two invoices')
  // changed in another app after it was billed
  sent.tx('Time', (q) => q.update(times[0], { minutes: 200 }))
  t.eq(timeOn(sent, copyIn(sent, bookOf(sent).claims.get(times[0])[0].version).items[0]).changed, [times[0]], 'time that was changed after it was billed is found')
}

// ---- billed before this app ----
{
  const { store, web, shop } = begun()
  settleElsewhere(store, [web, shop], { day: '2027-01-08' }, T0 + 1e6)
  t.eq(unbilled(store), [], 'what was billed elsewhere is not offered')
  const after = world(store.data(), 'bbbb', T0 + 9e6)
  const forgot = log(after, web, '2027-01-07', 60)
  t.eq(workOn(after, web).entries.map((one) => one.id), [forgot], 'an hour that is written down later is, also when it is for an earlier day')
  set(after, shop, { price: 500000 })
  t.eq(workOn(after, shop).price.left, 20000, 'and so is what comes on top of the price')
}

// ---- what needs somebody, and a file that holds anything ----
{
  const { store, client, web, shop } = begun()
  t.eq([moneyNeeds(store, TODAY).bill, moneyNeeds(store, '2027-02-01').bill.map((one) => [one.client, one.sum])], [[], [[client, 26250]]], 'work of a month that is over wants to be billed; a fixed price once the work is finished')
  set(store, shop, { state: 'done', archived: true })
  t.eq(moneyNeeds(store, TODAY).bill.map((one) => one.sum), [480000], 'and then at once')
  const draft = addInvoice(store, { client: { id: client }, picks: [all(workOn(store, web))] })
  issue(store, draft, HOW)
  t.eq([moneyNeeds(store, '2027-02-03').late.length, moneyNeeds(store, '2027-02-04').late.length, invoicesOn(store, web).sent.length], [0, 1, 1], 'a late invoice needs somebody')
  const other = addInvoice(store, { client: { id: client }, project: web })
  store.tx('Anything', (x) => {
    x.create('version', { kind: 'invoice', serial: 'seven', copy: { items: 'none' } })
    x.create('version', { kind: 'credit', copy: { items: [], totals: {}, paper: { blocks: [] } } })
    x.create('payment', {})
    x.create('series', { letter: 'a b' })
    x.create('line', { document: other, role: 'item', bills: 'time', times: [1, 2] })
  })
  t.eq([troubles(store).map((one) => one.kind), owed(store, TODAY).open], [['loose'], 26250], 'what makes no sense is left out, and a payment without an invoice is said')
}

// ---- numbers that go on where another program stopped ----
{
  const { store, client, web } = begun()
  const mine = setSeries(store, { next: 41, name: 'Laptop' })
  const paper = addInvoice(store, { client: { id: client }, picks: [all(workOn(store, web))] })
  t.eq(issue(store, paper, { ...HOW, series: mine }).serial, '2027-A041', 'the numbers can begin where another program stopped')
  const back = (next) => {
    try {
      return setSeries(store, { series: mine, next })
    } catch (err) {
      return err.message
    }
  }
  t.eq([back(41).includes('above 41'), back(7).includes('above 41'), back(4.5).includes('above 41'), seriesOf(store).length], [true, true, true, 1], 'and never go back')
  store.undo()
  t.eq(seriesFor(store, mine).last, 41, 'Undo does not bring a given number back')
}

// ---- words ----
{
  const share = (text) => readShare(text, 480000, 240000)
  t.eq(['50%', 'half', '1/3', '12.5 %', '1,200', '1200.50'].map((text) => share(text).value), [240000, 240000, 160000, 60000, 120000, 120050], 'a share of a price, as people write it')
  t.eq(['0', '0%', '60%', '2400.01', 'soon', ''].map((text) => 'value' in share(text)), [false, false, false, false, false, false], 'nothing, more than is left, and what is no amount are refused')
  const remind = (more) => reminderText({ contact: 'Anna Smith', serial: '2027-A001', day: '2027-01-05', due: '2027-01-19', total: 26250, open: 26250, currency: 'USD', from: 'Swift Studio', ...more })
  t.ok(remind().startsWith('Hi Anna,\n') && remind().includes('It comes to $262.50.') && remind().endsWith('Kind regards\nSwift Studio'), 'a reminder', remind())
  t.ok(remind({ contact: '', open: 6250 }).startsWith('Hi,\n') && remind({ open: 6250 }).includes('$62.50 of $262.50 is still open'), 'without a name, and when a part was paid')
}

t.done()
