// Tax time (src/parts/tax.js, tax-us.js, tax-read.js). The brackets are checked against the "tax is" column of the revenue procedures
// (2025-32 for 2026, 2026-35 for 2027), the days against those the IRS published.
import { suite } from '../../lib/assert.mjs'
import { at, storeAt } from '../lib.mjs'
import { addPayment, correctInvoice, issue, putInvoice } from '../../../src/parts/bill-actions.js'
import { addClient } from '../../../src/parts/crm-actions.js'
import { CATEGORIES } from '../../../src/parts/spend-read.js'
import { SYSTEMS, systemOf } from '../../../src/parts/tax.js'
import { bracketTax, US } from '../../../src/parts/tax-us.js'
import { lineName, papersFor, readMe, receiptPaths, tablesOf } from '../../../src/parts/tax-pack.js'
import { addTax, booksOf, lineFor, paidOf, saysOf, setLine, setSystem, taxWaiting, taxYear } from '../../../src/parts/tax-read.js'

const t = suite('tax')
const c = (dollars) => Math.round(dollars * 100)

// ---- the figures ----
const ENDS = {
  2026: { single: [12400, 50400, 105700, 201775, 256225, 640600], joint: [24800, 100800, 211400, 403550, 512450, 768700], head: [17700, 67450, 105700, 201750, 256200, 640600], separate: [12400, 50400, 105700, 201775, 256225, 384350] },
  2027: { single: [12800, 52025, 109125, 208325, 264550, 661375], joint: [25600, 104050, 218250, 416650, 529100, 793650], head: [18250, 69650, 109100, 208300, 264550, 661350], separate: [12800, 52025, 109125, 208325, 264550, 396825] },
}
const TAX_IS = {
  2026: { single: [1240, 5800, 17966, 41024, 58448, 192979.25], joint: [2480, 11600, 35932, 82048, 116896, 206583.5], head: [1770, 7740, 16155, 39207, 56631, 191171], separate: [1240, 5800, 17966, 41024, 58448, 103291.75] },
  2027: { single: [1280, 5987, 18549, 42357, 60349, 199237.75], joint: [2560, 11974, 37098, 84714, 120698, 213290.5], head: [1825, 7993, 16672, 40480, 58480, 197360], separate: [1280, 5987, 18549, 42357, 60349, 106645.25] },
}
for (const year of [2026, 2027]) for (const status of ['single', 'joint', 'head', 'separate']) t.eq(ENDS[year][status].map((end) => Math.round(bracketTax(year, status, c(end)))), TAX_IS[year][status].map(c), year + ', ' + status + ': the tax at the end of every bracket is the published one')
t.eq(Math.round(bracketTax(2026, 'single', c(740600))), c(192979.25 + 37000), 'above the last end it is 37 %')

const rows = (year, profit, says = {}) => Object.fromEntries(US.estimate(year, c(profit), says).rows.map((one) => [one.id, one.cents / 100]))
// 100,000: 92,350 x 15.3 % = 14,129.55; half 7,064.78; 100,000 - 7,064.78 - 16,100 = 76,835.22; less 20 % of it = 61,468.18; 5,800 + 22 % of 11,068.18
t.eq(rows(2026, 100000), { self: 14129.55, income: 8235 }, 'a profit of 100,000 in 2026, single')
t.eq(rows(2026, 433), { self: 0, income: 0 }, 'below 400 of net earnings there is no self-employment tax')
t.eq(rows(2026, 434).self > 0, true, 'and from there on there is')
t.eq([rows(2026, 0), rows(2026, -5000), US.estimate(2026, 0, {}).total], [{ self: 0, income: 0 }, { self: 0, income: 0 }, 0], 'without a profit there is nothing')
// 300,000: 277,050; 12.4 % of 184,500 = 22,878; 2.9 % = 8,034.45; 0.9 % of 77,050 = 693.45
t.eq(rows(2026, 300000).self, 31605.9, 'social security ends at the wage base, and the additional Medicare tax begins at 200,000')
t.eq(rows(2026, 100000, { wages: c(184500) }).self, Math.round((92350 * 0.029 + 0.009 * (92350 + 184500 - 200000)) * 100) / 100, 'wages use up the wage base first')
t.ok(rows(2026, 100000, { status: 'joint' }).income < rows(2026, 100000).income, 'filing jointly costs less')
t.eq(rows(2026, 100000, { state: 5000 }).state, 5000, 'a state takes the share that was said')
t.eq(rows(2026, 100000, { withheld: c(3000) }).withheld, -3000, 'what was taken from wages is taken off')
t.eq(rows(2026, 100000, { credits: c(20000) }).income, 0, 'credits do not make the income tax less than nothing')
t.eq(rows(2031, 100000), rows(2027, 100000), 'a year without figures uses the nearest')
t.ok(US.notes(2031)[0].includes('2027') && US.notes(2025)[0].includes('2026') && !US.notes(2027)[0].includes('not in this version'), 'and says so')
// The deduction for business income ends in its range: 2026, single, 201,750 to 276,750
const slope = (profit) => US.estimate(2026, c(profit), {}).federal
t.ok(slope(400000) - slope(399000) < c(400) && slope(250000) - slope(249000) > c(350), 'in the range of the deduction for business income a dollar costs more than its bracket')

// ---- the days ----
const days = (year) => US.dues(year).map((one) => one.day)
t.eq(days(2026), ['2026-04-15', '2026-06-15', '2026-09-15', '2027-01-15'], 'the days of 2026')
t.eq(days(2027), ['2027-04-15', '2027-06-15', '2027-09-15', '2028-01-18'], 'January 15, 2028 is a Saturday, and the Monday is a holiday')
t.eq([days(2017)[3], days(2018)[0], days(2022)[0], days(2023)[0], days(2016)[0]], ['2018-01-16', '2018-04-17', '2022-04-18', '2023-04-18', '2016-04-18'], 'and those the IRS published in other years')

// ---- what is needed by each of them ----
const even = (profit) => (i) => c(profit) * [3, 5, 8, 12][i] / 12
const need = (profit, says = {}, until = even(profit)) => US.needed(2026, until, says, c(profit))
const whole = US.estimate(2026, c(120000), {}).federal
t.eq(need(120000), [0.225, 0.45, 0.675, 0.9].map((share) => Math.round(whole * share)), 'an even year pays 90 % of its tax in four parts')
t.eq(need(120000, { lastTax: c(8000) }), [2000, 4000, 6000, 8000].map(c), "last year's tax is enough when it is less")
t.eq(need(120000, { lastTax: c(8000), lastIncome: c(150001) }), [2200, 4400, 6600, 8800].map(c), 'and 110 % of it above 150,000')
t.eq(need(120000, { lastTax: 0 }), [0, 0, 0, 0], 'nothing was due last year: nothing is needed')
t.eq(need(120000, {}, (i) => [0, 0, 0, c(120000)][i]).slice(0, 3), [0, 0, 0], 'who earns late pays late')
t.eq(need(5000), [0, 0, 0, 0], 'nothing below 1,000')
t.eq(need(120000, { withheld: c(4000) })[0], Math.round(whole * 0.225 - c(1000)), 'a quarter of what wages pay counts on each day')

// ---- Schedule C ----
t.eq(['Meals', 'meals ', 'Contract labor', 'Office supplies', 'Something', ''].map(US.lineOf), ['24b', '24b', '11', '18', '27b', '27b'], 'every kind has a line, and one nobody knows is "other"')
t.eq([US.counts('24b', 1001), US.counts('8', 1001)], [501, 1001], 'half of meals counts')
t.eq(US.extra(2026, { miles0: 1000, miles1: 1000, feet: 400 }), [{ line: '9', cents: 72500, words: '1000 miles at 72.5 cents' }, { line: '9', cents: 76000, words: '1000 miles at 76 cents' }, { line: '30', cents: 150000, words: '300 square feet at $5' }], 'miles by the half of the year, and at most 300 square feet')

// ---- every system ----
for (const system of SYSTEMS) {
  const ask = system.ask(2027)
  t.ok(system.id && system.name && system.about && ask.every((one) => one.id && one.label && ['choice', 'money', 'rate', 'number'].includes(one.kind)), system.id + ' has a name and questions')
  t.eq(system.estimate(2027, 0, {}).total, 0, system.id + ' takes nothing of nothing')
  t.ok(system.notes(2027).length > 0 && Array.isArray(system.dues(2027)) && Array.isArray(system.needed(2027, () => 0, {}, 0)), system.id + ' answers everything that is asked of it')
  t.ok(!system.lines || (system.lines.some((one) => one.id === system.other) && CATEGORIES.every((kind) => system.lines.some((one) => one.id === system.lineOf(kind)))), system.id + ' has a line for every kind')
}
t.eq([systemOf('nowhere'), systemOf(null)], [null, null], 'a system this version does not know is none')

// ---- a year out of the records ----
const world = (day = '2026-07-01', system = 'us', says = {}) => {
  const time = { now: at(day + ' 10:00') }
  const store = storeAt(time)
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
  const client = addClient(store, { name: 'Smith Bakery' })
  const bill = (on, dollars, taxRate = null) => {
    const id = store.tx('Bill', (x) => putInvoice(x, store, { client: { id: client }, taxRate, lines: [{ role: 'item', text: 'Work', price: c(dollars) }] }))
    return { id, ...issue(store, id, { today: on, now: time.now }) }
  }
  const come = (on, dollars) => addPayment(store, bill(on, dollars).id, { day: on, amount: c(dollars) })
  const spend = (on, dollars, category, payee = null) => store.tx('Cost', (x) => x.create('expense', { day: on, amount: c(dollars), category, payee, text: category }))
  const year = Number(day.slice(0, 4))
  if (system) setSystem(store, system, year, says)
  return { store, bill, come, spend, now: (which = year, today = day) => taxYear(store, which, today) }
}
{
  const w = world('2026-07-01', null)
  t.eq([w.now(), taxWaiting(w.store, '2026-07-01')], [null, null], 'without a system nothing is worked out')
  setSystem(w.store, 'us', 2026, { status: 'joint', state: 5000, wages: c(10) })
  t.eq(saysOf(w.store, 2027), { status: 'joint', state: 5000 }, 'the next year begins with what stands still, and not with the wages')
  t.eq(saysOf(w.store, 2025), {}, 'the year before with nothing')
  w.store.undo()
  t.eq(w.now(), null, 'one step of undo')
}
{
  const w = world()
  const { id, version } = w.bill('2026-02-01', 1000, 10000)
  addPayment(w.store, id, { day: '2026-02-10', amount: c(550) })
  addPayment(w.store, id, { day: '2027-01-10', amount: c(550) })
  w.spend('2026-03-01', 101, 'Meals')
  w.spend('2026-03-02', 50, 'Software')
  w.spend('2026-03-03', 30, 'Groceries')
  const books = () => booksOf(w.store, 2026, US)
  t.eq([books().came, books().collected, booksOf(w.store, 2027, US).came], [c(500), c(50), c(500)], 'the sales tax in a payment is no income, and each payment is in its own year')
  t.eq(books().lines.map((one) => [one.id, one.cents, one.spent]), [['24b', 5050, 10100], ['27b', 8000, 8000]], 'costs by line, half of the meals')
  setLine(w.store, US, 'Groceries', 'none')
  t.eq([books().lines.map((one) => [one.id, one.cents]), lineFor(w.store, US, 'groceries ')], [[['24b', 5050], ['27b', 5000], ['none', 0]], 'none'], 'what is no cost of the business counts nothing, and is still named')
  t.eq(books().profit, c(500) - 10050, 'what is left')
  setSystem(w.store, 'us', 2026, { miles0: 100 })
  t.eq([books().costs, booksOf(w.store, 2026, US, '2026-06-30').costs], [10050 + 7250, 10050], 'miles count for the year')
  correctInvoice(w.store, version, { today: '2026-06-01', now: at('2026-06-01 10:00') })
  t.eq(books().came, c(500), 'an invoice that was corrected: the payment follows it, with its tax')
}
{
  const w = world('2026-01-02')
  w.come('2026-01-02', 5000)
  t.eq([w.now().guess, w.now().expected], ['so far', Math.round((c(5000) * 365) / 60)], 'one payment in January does not make a year')
  w.come('2025-06-01', 40000)
  t.eq([w.now().guess, w.now().expected], ['last', c(40000)], 'the year before says more')
  t.eq([w.now(2026, '2026-07-02').guess, w.now(2026, '2027-01-02').guess, w.now(2026, '2027-01-02').expected], ['so far', 'over', c(5000)], 'later the year itself does, and when it is over it is known')
  setSystem(w.store, 'us', 2026, { expected: c(90000) })
  t.eq([w.now().guess, w.now().expected], ['said', c(90000)], 'and before that, what somebody says')
}
{
  const w = world('2026-07-01', 'us', { expected: c(120000) })
  for (const day of ['2026-01-20', '2026-02-20', '2026-03-20', '2026-04-20', '2026-05-20', '2026-06-20']) w.come(day, 10000)
  const all = US.estimate(2026, c(120000), {}).total
  t.eq(w.now().aside, Math.round((all / 12000000) * 6000000), 'half of the profit is there: half of the tax is to lie ready')
  t.eq(w.now().dues.map((one) => one.state), ['late', 'late', 'next', 'later'], 'two days have passed without a payment')
  const need = w.now().dues[0].needed
  t.eq([taxWaiting(w.store, '2026-07-01').due.id, taxWaiting(w.store, '2026-09-10').due.id], ['q2', 'q3'], 'what waits: a day that has just passed, and one that is near')
  addTax(w.store, { year: 2026, day: '2026-04-10', amount: need })
  const now = w.now()
  t.eq([now.paid, now.dues[0].state, now.dues[1].rest, now.dues[1].state], [need, 'paid', now.dues[1].needed - need, 'late'], 'a payment covers the first')
  t.eq(now.dues.reduce((sum, one) => sum + one.rest, 0), now.dues[3].needed - need, 'what is left for each of them comes to the whole, once')
  addTax(w.store, { year: 2026, day: '2026-04-11', amount: 100, to: 'state' })
  t.eq([w.now().dues[1].rest, w.now().paid], [now.dues[1].rest, need + 100], 'what a state got pays nothing to the federal tax')
  t.eq([paidOf(w.store, 2026).length, paidOf(w.store, 2027).length], [2, 0], 'each payment is for its year')
  t.throws(() => addTax(w.store, { year: 2026, day: '2026-04-10', amount: 0 }), 'E_VALIDATION', 'and it has an amount')
  t.eq(w.now().books.costs, 0, 'tax is no cost of the business')
  setSystem(w.store, 'us', 2026, { expected: c(120000), lastTax: 0 })
  t.eq([w.now().dues.map((one) => one.rest), taxWaiting(w.store, '2026-07-01')], [[0, 0, 0, 0], null], 'nothing is needed, nothing waits')
}
{
  const w = world('2026-12-20', 'us', { expected: c(120000) })
  w.come('2026-10-01', 90000)
  for (const [day, more] of [['2026-03-01', 1500], ['2026-10-01', 500]]) w.spend(day, more, 'Contract labor', 'Ana')
  w.spend('2026-03-01', 1999, 'Contract labor', 'Ben')
  w.spend('2026-03-01', 2501, 'Equipment', 'Shop')
  w.spend('2026-03-01', 2500, 'Equipment', 'Shop')
  t.eq([w.now().contractors, w.now().large.map((one) => one.amount)], [[{ name: 'Ana', cents: c(2000) }], [-c(2501)]], 'who got so much that a form is due, and what cost too much for its line')
  t.eq(taxWaiting(w.store, '2027-01-05').year, 2026, 'in January the last part of the year before is due')
  w.store.tx('Euro', (x) => x.update('ws', { currency: 'EUR' }))
  t.eq([w.now().currency, taxWaiting(w.store, '2027-01-05')], [false, null], 'with another currency than that of the country nothing is said')
}
{
  const w = world('2026-07-01', 'share', { share: 25000 })
  w.come('2026-05-01', 1000)
  w.spend('2026-05-02', 200, 'Meals')
  const now = w.now()
  t.eq([now.aside, now.dues, now.books.costs, now.contractors, now.large], [c(200), [], c(200), [], []], 'a share of what is left, in any country')
  w.spend('2026-05-03', 5000, 'Rent')
  t.eq(w.now().aside, 0, 'and nothing of a loss')
  setSystem(w.store, 'moon', 2026, {})
  t.eq([w.now(), taxWaiting(w.store, '2026-07-01')], [null, null], 'a system of a later version is left alone')
}
// ---- for the accountant ----
{
  const w = world('2027-01-10', 'us', {})
  setSystem(w.store, 'us', 2026, {})
  const old = w.bill('2025-12-20', 100, 10000)
  addPayment(w.store, old.id, { day: '2026-01-05', amount: c(110), note: '=1+1' })
  w.bill('2026-05-01', 300)
  w.bill('2027-01-02', 400)
  const meal = w.spend('2026-03-01', 40, 'Meals', 'Cafe, Corner')
  w.store.tx('Receipt', (x) => x.create('receipt', { expense: meal, path: '2026/cafe.pdf', name: 'a.pdf', size: 3 }))
  w.spend('2026-03-02', 2000, 'Contract labor', 'Ana')
  addTax(w.store, { year: 2026, day: '2026-04-10', amount: c(5), to: 'state' })
  const now = w.now(2026, '2027-01-10')
  t.eq(papersFor(w.store, 2026).map((one) => w.store.value(one, 'copy').day), ['2025-12-20', '2026-05-01'], 'the papers of the year, and those paid in it')
  t.eq(receiptPaths(w.store, now), ['2026/cafe.pdf'], 'its receipts')
  const files = Object.fromEntries(tablesOf(w.store, now).map((one) => [one.name, one.text.replace('\ufeff', '').trim().split('\r\n')]))
  t.eq(Object.keys(files), ['Summary.csv', 'Income.csv', 'Expenses.csv', 'Tax payments.csv', 'Contractors.csv'], 'the tables')
  t.eq(files['Summary.csv'], ['line,what,made_of,amount,counted', '1,Gross receipts,without sales tax,110.00,100.00', '11,Contract labor,Contract labor,2000.00,2000.00', '24b,"Meals, half of them",Meals,40.00,20.00', ',All costs,,,2020.00', ',What is left,,,-1920.00', ',Sales tax in what came in,,10.00,'], 'the summary has a line of the form each')
  t.eq(files['Income.csv'][1], '2026-01-05,Smith Bakery,2025-A001,110.00,10.00,100.00,,\'=1+1', 'nothing in it can run in a spreadsheet')
  t.eq([files['Expenses.csv'].slice(1), files['Tax payments.csv'][1], files['Contractors.csv'][1]], [['2026-03-01,"Cafe, Corner",Meals,Meals,24b,40.00,,2026/cafe.pdf', '2026-03-02,Ana,Contract labor,Contract labor,11,2000.00,,'], '2026-04-10,State,5.00,', 'Ana,2000.00'], 'and the others')
  const words = readMe(now, { business: 'Swift Studio', currency: 'USD', day: '2027-01-10', papers: 2, receipts: 0, gone: ['2026/cafe.pdf'] })
  t.ok(words.startsWith('Swift Studio, 2026') && words.includes('- 2026/cafe.pdf') && !words.includes('- Receipts:') && !words.includes('false'), 'the page on top says what is missing')
  setSystem(w.store, 'share', 2026, { share: 30000 })
  const other = tablesOf(w.store, w.now(2026, '2027-01-10'))
  t.eq([other.map((one) => one.name), other[0].text.includes(',Meals,,40.00,40.00'), lineName(systemOf('share'), null)], [['Summary.csv', 'Income.csv', 'Expenses.csv', 'Tax payments.csv'], true, 'Costs'], 'without lines the kinds stand by themselves')
}
t.done()
