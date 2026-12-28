// Expenses (src/parts/spend-*.js, bill-*.js): one is billed once, whatever is deleted, corrected or done on two computers
// at once, and it outlives its project and its client.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { mergeData } from '../../../src/core/merge.js'
import { addInvoice, addPayment, correctInvoice, issue, linesFor, renewExpense, settleElsewhere } from '../../../src/parts/bill-actions.js'
import { bookOf, expenseOn, moneyNeeds, moneyOf, troubles, unbilled, workByClient, workOn } from '../../../src/parts/bill-read.js'
import { addClient, addWork, removeClient, removeWork } from '../../../src/parts/crm-actions.js'
import { tracesOf } from '../../../src/parts/crm-read.js'
import { removePaper } from '../../../src/parts/paper-actions.js'
import { linesOf } from '../../../src/parts/paper-read.js'
import { monthsOf, moneyCsv, yearOf, yearsOf } from '../../../src/parts/spend-read.js'
import { addExpense, billedOn, removeExpense, setExpenseProject } from '../../../src/parts/spend-actions.js'

const t = suite('spend')
let seed = 7
const T0 = Date.UTC(2027, 0, 20, 15)
function world(data = emptyData(SCHEMA), client = 'aaaa', from = T0) {
  let ms = from
  const now = () => (ms += 2000)
  return createStore({ data, clock: createClock({ now, client }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
}
const HOW = { today: '2027-01-20', now: T0 }
const v = (store, id, field) => store.value(store.get(id), field)
const set = (store, id, fields) => store.tx('Edit', (x) => x.update(id, fields))
/** Another app of the family may delete the draft of what was given out. */
const drop = (store, id) => store.tx('Delete', (x) => x.remove(id))
const all = (work) => ({ work, price: work.price ? work.price.left : 0, times: work.entries.map((one) => one.id), expenses: work.expenses.map((one) => one.id) })
const bill = (store, client, project) => addInvoice(store, { client: { id: client }, picks: [all(workOn(store, project))], project })

/** A client, a project at a fixed price that is billed already, and two expenses for it. */
function begun() {
  const store = world()
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'By bank transfer' }))
  const client = addClient(store, { name: 'Smith Bakery' })
  const shop = addWork(store, { name: 'Shop', client: { id: client }, billing: 'hourly', rate: 9000 })
  const train = addExpense(store, { day: '2027-01-12', amount: 8450, payee: 'Amtrak', text: 'Train to the bakery\nand back', category: 'Travel', way: 'Card', project: shop, billable: true })
  const font = addExpense(store, { day: '2027-01-08', amount: 4000, payee: 'Type House', project: shop, billable: true })
  const own = addExpense(store, { day: '2027-01-05', amount: 2000, payee: 'Phone Co', billable: true })
  return { store, client, shop, train, font, own }
}

// ---- entering one ----
{
  const { store, shop, own, train } = begun()
  t.eq([v(store, train, 'projectName'), v(store, own, 'billable')], ['Shop', false], 'it keeps the name of its project, and without one there is nobody to bill it to')
  for (const [fields, words] of [[{ day: '2027-01-05', amount: 0 }, 'an amount'], [{ day: '2027-01-05', amount: null }, 'an amount'], [{ day: null, amount: 100 }, 'a day']]) t.throws(() => addExpense(store, fields), 'E_VALIDATION', 'it needs ' + words)
  setExpenseProject(store, train, null)
  t.eq([v(store, train, 'project'), v(store, train, 'projectName'), v(store, train, 'billable')], [null, null, false], 'without its project it is not billed on')
  store.undo()
  t.eq([v(store, train, 'project'), v(store, train, 'billable')], [shop, true], 'one step of undo')
}

// ---- it is offered once ----
{
  const { store, client, shop, train, font } = begun()
  const [work] = unbilled(store)
  t.eq([work.expenses.map((one) => one.id), work.sum, work.since, work.minutes], [[font, train], 12450, '2027-01-08', 0], 'what is billable is offered, the oldest first')
  t.eq(workByClient(store)[0].sum, 12450, 'and counts for the client')
  t.eq(linesFor(store, [{ work, expenses: [train] }]), [{ role: 'item', project: shop, bills: 'expense', expense: train, price: 8450, text: 'Train to the bakery', detail: 'Amtrak, Jan 12, 2027' }], 'an invoice can be for an expense alone')
  t.eq(linesFor(store, [{ work, expenses: [font] }]).map((one) => [one.text, one.detail]), [['Type House', 'Jan 8, 2027']], 'without words it is named by who was paid')
  const id = bill(store, client, shop)
  t.eq([linesOf(store, id).length, workOn(store, shop), billedOn(store, train)], [2, null, { invoice: id, version: null, line: linesOf(store, id)[1].id, sum: 0, sent: false, serial: '' }], 'on a draft it is not offered again')
  t.throws(() => setExpenseProject(store, train, null), 'E_VALIDATION', 'and stays with its project')
  store.undo()
  t.eq(workOn(store, shop).expenses.length, 2, 'without the draft it is')
  store.redo()
  const { serial } = issue(store, id, HOW)
  drop(store, id)
  t.eq([workOn(store, shop), billedOn(store, train).serial], [null, serial], 'what was given out counts without its draft')
  t.eq(moneyOf(store, shop).billed, 12450, 'and for the project')
  t.throws(() => removeExpense(store, train), 'E_VALIDATION', 'it cannot be deleted any more')
}

// ---- Undo, and an invoice that is taken back ----
{
  const { store, client, shop, train } = begun()
  const id = bill(store, client, shop)
  const { version } = issue(store, id, HOW)
  while (store.canUndo) store.undo()
  t.ok(store.get(train), 'Undo does not take an expense from under an invoice')
  set(store, 'ws', { name: 'Swift Studio' })
  const { draft } = correctInvoice(store, version, HOW)
  t.eq([linesOf(store, draft).map((line) => store.value(line, 'expense')).includes(train), billedOn(store, train).invoice], [true, draft], 'the new draft bills it again')
  removePaper(store, draft)
  t.eq(workOn(store, shop).expenses.length, 2, 'and without that draft it is offered again')
}
{
  const { store, client, shop } = begun()
  const id = bill(store, client, shop)
  const { version } = issue(store, id, HOW)
  drop(store, id)
  const { draft } = correctInvoice(store, version, HOW)
  t.eq([workOn(store, shop), linesOf(store, draft).filter((line) => store.value(line, 'expense')).length], [null, 2], 'also when the first draft is gone')
}

{
  const { store, client, shop, train } = begun()
  const { version } = issue(store, bill(store, client, shop), HOW)
  drop(store, train)
  removeClient(store, client, { projects: true })
  const { draft, serial } = correctInvoice(store, version, HOW)
  t.eq([serial, linesOf(store, draft).map((line) => [store.value(line, 'price'), store.value(line, 'project')])], ['2027-B001', [[4000, null], [8450, null]]], 'an invoice can be put right without its client, its project and what it billed')
}

// ---- what is not offered ----
{
  const { store, client, shop, train, font } = begun()
  settleElsewhere(store, [shop], { day: '2027-01-10' }, T0 + 1e6)
  t.eq(workOn(store, shop).expenses.map((one) => one.id), [train], 'billed elsewhere, up to a day')
  const late = addExpense(store, { day: '2027-01-09', amount: 100, project: shop, billable: true })
  t.eq(workOn(store, shop).expenses.length, 1, 'one that was in the file at that moment')
  store.undo()
  t.eq(store.get(late), undefined, 'undone')
  set(store, train, { billable: false })
  t.eq(workOn(store, shop), null, 'one that is not billable')
  set(store, font, { day: '2027-01-15' })
  set(store, shop, { state: 'lost', archived: true })
  t.eq([workOn(store, shop).expenses.map((one) => one.usual), workOn(store, shop).sum], [[false], 0], 'of work that came to nothing it is offered and not proposed')
  t.eq(client !== null, true, 'the client is there')
}

// ---- a draft whose expense changes ----
{
  const { store, client, shop, train, font } = begun()
  const id = bill(store, client, shop)
  const lineOf = (expense) => linesOf(store, id).find((line) => store.value(line, 'expense') === expense)
  t.eq(expenseOn(store, lineOf(train)), null, 'it fits')
  set(store, lineOf(train).id, { price: 9000 })
  t.eq(expenseOn(store, lineOf(train)), null, 'a price changed on the invoice is what somebody wants to bill')
  set(store, train, { amount: 9450 })
  t.eq(expenseOn(store, lineOf(train)), { now: 'changed', amount: 9450 }, 'an amount put right later is said')
  renewExpense(store, lineOf(train).id)
  t.eq([store.value(lineOf(train), 'price'), expenseOn(store, lineOf(train))], [9450, null], 'and taken over')
  removeExpense(store, font)
  t.eq(expenseOn(store, lineOf(font)), { now: 'gone' }, 'one that is gone is said')
  renewExpense(store, lineOf(font).id)
  t.eq(linesOf(store, id).length, 1, 'and its line goes')
}

// ---- it outlives its project and its client ----
{
  const { store, client, shop, train } = begun()
  t.eq(tracesOf(store, client).expenses, 2, 'what stays is said before')
  removeWork(store, shop)
  t.eq([!!store.get(train), unbilled(store)[0].name, unbilled(store)[0].client, unbilled(store)[0].sum], [true, 'Shop', client, 12450], 'without its project it can still be billed')
}
{
  const { store, client, shop, train } = begun()
  removeClient(store, client, { projects: true, erase: true })
  t.eq([!!store.get(train), v(store, train, 'amount'), v(store, train, 'payee'), v(store, train, 'projectName')], [true, 8450, 'Amtrak', null], 'erasing a client keeps the expense, without the name of the project')
  t.eq(!!store.get(shop), false, 'the project is gone')
}

// ---- two computers ----
{
  const { store, client, shop, train } = begun()
  const data = JSON.parse(JSON.stringify(store.data()))
  const [a, b] = [world(JSON.parse(JSON.stringify(data)), 'bbbb', T0 + 1e7), world(JSON.parse(JSON.stringify(data)), 'cccc', T0 + 2e7)]
  issue(a, bill(a, client, shop), HOW)
  issue(b, bill(b, client, shop), HOW)
  const both = world(mergeData(a.data(), b.data()).data, 'dddd', T0 + 3e7)
  t.eq(both.list('version').length, 2, 'both gave it out')
  const said = troubles(both).filter((one) => one.kind === 'spent')
  t.eq([said.length, said.find((one) => one.id === 'spent-' + train).amount, /^The same expense is on 2027-A001 and /.test(said[0].words)], [2, 8450, true], 'the same expense on two invoices is said')
  t.eq(workOn(both, shop), null, 'and it is not offered a third time')
}

// ---- Today ----
{
  const { store } = begun()
  t.eq([moneyNeeds(store, '2027-01-31').bill.length, moneyNeeds(store, '2027-02-01').bill.length], [0, 1], 'once the month is over, an expense that is not billed needs somebody')
  t.eq(bookOf(store).spent.size, 0, 'nothing is written into it')
}

// ---- the year, by the day money moved ----
{
  const { store, client, shop, train, font, own } = begun()
  set(store, 'ws', { taxRate: 10000 })
  set(store, font, { day: '2026-12-31', category: 'Software' })
  const id = bill(store, client, shop)
  const { version, serial } = issue(store, id, HOW)
  t.eq([yearOf(store, 2027).came, yearOf(store, 2027).billed, yearOf(store, 2027).tax], [0, 13695, 1245], 'what was only billed did not come in')
  addPayment(store, id, { day: '2027-01-25', amount: 10000, way: 'Check' })
  addPayment(store, id, { day: '2028-01-02', amount: 3695 })
  const year = yearOf(store, 2027)
  t.eq([year.came, year.spent, year.left], [10000, 10450, -450], 'a payment in the next year counts there, and so does what was spent the year before')
  t.eq([yearOf(store, 2026).spent, yearOf(store, 2028).came, yearsOf(store, 2027)], [4000, 3695, [2026, 2028]], 'each in its own')
  t.eq(year.months, [{ month: '2027-01', came: 10000, spent: 10450 }], 'by month')
  t.eq(year.kinds, [{ kind: 'Travel', spent: 8450, n: 1 }, { kind: '', spent: 2000, n: 1 }], 'by kind of cost, the most first')
  t.eq(year.clients, [{ client, name: 'Smith Bakery', came: 10000, n: 1 }], 'by client')
  const csv = moneyCsv(year.list).split('\r\n')
  t.eq([csv.length, csv[2], csv[3]], [5, '2027-01-12,expense,Amtrak,"Train to the bakery\nand back",Travel,-84.50,USD,,Shop,Card,,' + serial + ',' + train, '2027-01-25,income,Smith Bakery,,,100.00,USD,' + serial + ',,Check,,,' + year.list[2].id], 'a table for whoever does the books')
  addPayment(store, id, { day: '2027-02-01', amount: -10000 })
  t.eq([yearOf(store, 2027).came, yearOf(store, 2027).months.length], [0, 2], 'money that went back')
  correctInvoice(store, version, HOW)
  t.eq([yearOf(store, 2027).billed, yearOf(store, 2027).tax], [0, 0], 'a credit note takes it off what was billed, and its tax')
  t.eq(yearOf(store, 2028).clients.map((one) => [one.name, one.came]), [['Smith Bakery', 3695]], 'the payment follows to the invoice that takes its place, and stays in its year')
  removeClient(store, client, { projects: true })
  t.eq([yearOf(store, 2028).came, yearOf(store, 2027).spent], [3695, 10450], 'without the client the year is the same')
  set(store, own, { day: null })
  t.eq([yearOf(store, 2027).spent, yearOf(store, 2027).undated], [8450, 1], 'what has no day is in no year, and is counted')
  set(store, 'ws', { currency: 'EUR' })
  t.eq([yearOf(store, 2028).came, yearOf(store, 2028).others], [0, [{ currency: 'USD', came: 3695 }]], 'currencies are never added up')
  t.eq(monthsOf(store, store.list('expense'), '2027').map((one) => [one.title, one.list.length]), [['January', 1], ['December 2026', 1], ['Without a day', 1]], 'the list by month')
}
t.done()
