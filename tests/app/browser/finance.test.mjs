// The four pages of Finance (docs/app/DESIGN.md, section 15): when money comes and what is late, invoices as a table in which every
// group can be reached, expenses with what a client can pay for, and a year ready for taxes. By touch on a small phone, and by
// keyboard; tables sort by what a number means, not by its letters.
import { suite } from '../../lib/assert.mjs'
import { fileWith } from '../../lib/browser.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addCredit, addInvoice, addPayment, issue, noteReminder } from '../../../src/parts/bill-actions.js'
import { unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addWork } from '../../../src/parts/crm-actions.js'
import { addExpense } from '../../../src/parts/spend-actions.js'
import { dayOf } from '../../../src/parts/time-count.js'

const t = suite('finance-pages')
const b = await launchApp()
const NOW = Date.now()
const moment = (n) => NOW + n * 864e5
const day = (n) => dayOf(moment(n))
const YEAR = day(0).slice(0, 4)

/** Invoices in every state (the work of the one taken back can be billed again), work that is not billed, and expenses of each sort. */
function file() {
  let ms = moment(-120)
  const now = () => (ms += 5)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'seed' }), now, rand: Math.random })
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
  const bakery = addClient(store, { name: 'Harbor Bakery', contact: 'Mia Torres', email: 'mia@harbor.example' })
  const cycles = addClient(store, { name: 'Northwind Cycles' })
  const draft = (client, name, cents) => {
    const project = addWork(store, { name, client: { id: client }, billing: 'fixed', price: cents })
    return { project, doc: addInvoice(store, { client: { id: client }, picks: [{ work: unbilled(store).find((each) => each.key === project), price: cents, times: [] }] }) }
  }
  const bill = (client, name, cents, n) => {
    const made = draft(client, name, cents)
    return { ...made, version: issue(store, made.doc, { today: day(n), now: moment(n), name: 'Laptop' }).version }
  }
  const signs = bill(bakery, 'Signs', 90000, -40)
  const window = bill(bakery, 'Window', 50000, -30)
  noteReminder(store, window.doc, moment(-2))
  const guide = bill(cycles, 'Bike guide', 1100000, -1)
  addPayment(store, guide.doc, { day: day(0), amount: 100000 })
  const paid = bill(cycles, 'Poster', 30000, -20)
  addPayment(store, paid.doc, { day: day(-10), amount: 30000 })
  const wrong = bill(cycles, 'Wrong one', 20000, -15)
  issue(store, addCredit(store, wrong.version), { today: day(-14), now: moment(-14), name: 'Laptop' })
  draft(bakery, 'Menu', 45000)
  const site = addWork(store, { name: 'Site', client: { id: cycles }, billing: 'fixed', price: 60000 })
  const spent = (amount, n, payee, category, project, billable) => addExpense(store, { amount, day: day(n), payee, category, project, billable })
  spent(8450, 0, 'Amtrak', 'Travel', site, true)
  spent(120000, 0, 'Laptop Outlet', 'Equipment', null, false)
  spent(1999, 0, 'Type House', 'Software', null, false)
  return { text: fileWith(b.html, store.data()), ids: { bakery, cycles, site, signs: signs.doc, window: window.doc, guide: guide.doc } }
}
const seeded = file()
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const where = (page) => page.evaluate(() => window.__ctx.where().path)
const tools = (page) => {
  page.setDefaultTimeout(4000)
  const T = (name) => page.locator(q(name))
  const act = (how) => async (what) => {
    await (typeof what === 'string' ? page.locator(q(what) + ':visible') : what).first()[how]()
    await settled(page)
  }
  const texts = (name) => async () => {
    await settled(page)
    return T(name).allTextContents()
  }
  const cells = async (col) => {
    await settled(page)
    return page.locator(q('row-cell') + '[data-col="' + col + '"] .pf-tcell-words').allTextContents()
  }
  const go = async (path) => {
    await page.evaluate((to) => window.__ctx.go(to), path)
    await settled(page)
  }
  const figure = (box, id) => T(box).locator('[data-id="' + id + '"]').innerText()
  return { T, tap: act('tap'), click: act('click'), titles: texts('row-title'), groups: texts('group-title'), amounts: texts('row-amount'), cells, go, figure, row: (name) => T('row').filter({ hasText: name }) }
}

const stories = {
  'the overview on a wide screen': async () => {
    const page = await b.open({ text: seeded.text, width: 1440, height: 900 })
    const { T, click, go, figure, titles } = tools(page)
    await go('finance')
    t.eq(await where(page), 'finance/overview', 'Finance begins with its overview')
    t.eq(await T('finance-lead').textContent(), '$11,400 is on its way to you, and $884.50 is not billed yet.', 'a sentence says what is on its way')
    t.ok((await figure('finance-figures', 'owed')).includes('$1,400 of it is late'), 'and a figure what is late', await figure('finance-figures', 'owed'))
    t.ok((await T('finance-coming-said').textContent()).startsWith('LateOwed to you $1,400'), 'the drawing begins with what is late, not with an empty week', await T('finance-coming-said').textContent())
    const marks = await T('finance-coming').locator(q('chart-mark')).evaluateAll((all) => all.map((el) => el.getAttribute('aria-label')))
    t.eq([marks[0], marks.filter((one) => one.includes('$10,000')).length, marks.filter((one) => one.includes('$884.50')).length], ['Late: Owed to you $1,400, Not billed yet $0', 1, 1], 'every week says its numbers: what is still open of an invoice, and what could be billed')
    t.eq(await T('finance-kinds').locator(q('bar-label')).allTextContents(), ['Equipment', 'Travel', 'Software'], 'costs stand by what they come to')
    t.eq((await titles())[0], 'Northwind Cycles', 'the newest invoice stands first')
    await T('finance-coming').locator(q('chart-mark')).first().focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([await where(page), (await titles()).sort(), await T('invoices-which-late').getAttribute('aria-pressed')], ['finance/invoices', ['Harbor Bakery', 'Harbor Bakery'], 'true'], 'a press on what is late leads to those invoices')
    await go('finance/overview')
    await click(T('finance-kinds').locator(q('bar')).filter({ hasText: 'Travel' }))
    t.eq([await where(page), await titles(), await T('expenses-search').inputValue()], ['finance/expenses', ['Amtrak'], 'Travel'], 'one on a kind of cost to the expenses of that kind')
    await page.keyboard.press('Escape')
    t.eq(page.errors, [], 'no error in the console')
  },
  'the invoices': async () => {
    const page = await b.open({ text: seeded.text, width: 1440, height: 900 })
    const { T, click, go, groups, titles, amounts, cells, row } = tools(page)
    await go('finance/invoices')
    t.eq(await groups(), ['Late', 'Waiting for payment', 'Not given out yet', 'Not billed yet', 'Paid', 'Taken back', 'Credit notes'], 'every kind of invoice has its place')
    t.eq(await T('invoices-lead').textContent(), '$11,400 is owed to you, and two invoices are late. $884.50 of your work is not billed yet.', 'a sentence says what is open')
    const count = {}
    for (const id of ['late', 'open', 'bill', 'paid', 'all']) {
      await click('invoices-which-' + id)
      count[id] = [await T('invoices-which-' + id).textContent(), (await titles()).length]
    }
    t.eq(count, { late: ['Late 2', 2], open: ['Not paid 3', 3], bill: ['To bill 2', 2], paid: ['Paid 3', 3], all: ['All 8', 8] }, 'and each can be shown alone; the buttons say how many before they are pressed')
    t.eq([await row('Signs').locator(q('row-act')).textContent(), await row('Window').locator(q('row-act')).textContent()], ['Remind them', 'Enter payment'], 'who is late is reminded; who was reminded this week is not reminded again')
    t.ok((await row('Window').textContent()).includes('reminded 2 days ago') && (await row('Bike guide').textContent()).includes('$1,000 of $11,000 paid'), 'a row says when they were reminded, and what is paid of it')
    await row('Signs').locator(q('row-more')).click()
    t.eq((await T('bill-payment').textContent()).trim(), 'Enter payment', 'a payment can be entered for that one as well')
    await page.keyboard.press('Escape')
    await click('invoices-by-amount')
    t.eq((await amounts()).slice(0, 4), ['$10,000', '$900', '$884.50', '$500'], 'money is sorted as money')
    await click('invoices-by-due')
    t.eq((await cells('due')).slice(3).every((one) => !one || one.startsWith('paid')), true, 'by the day it is due, what is not due any more stands last')
    await T('invoices-search').fill('mia sign')
    t.eq(await titles(), [], 'nothing is found that is not in a row')
    await T('invoices-search').fill('bakery sign')
    t.eq(await titles(), ['Harbor Bakery'], 'and what is, is')
    await T('invoices-search').fill('')
    t.eq(page.errors, [], 'no error in the console')
  },
  'the money, by touch on a small phone': async () => {
    const page = await b.open({ text: seeded.text, width: 320, height: 640, touch: true })
    const { T, tap, titles, figure, row, cells } = tools(page)
    await tap('page-finance')
    t.eq([await where(page), await fits(page)], ['finance/overview', true], 'nothing is wider than the phone')
    const names = await T('finance-coming').locator('.pf-chart-name').evaluateAll((all) => {
      const at = all.map((el) => {
        const words = document.createRange()
        words.selectNodeContents(el)
        return words.getBoundingClientRect()
      })
      return at.slice(1).every((one, i) => one.left - at[i].right >= 4)
    })
    t.eq(names, true, 'the weeks have room for their names')
    await tap('viewtab-finance-invoices')
    t.eq([(await titles()).length, await fits(page), await T('row-act').first().isVisible()], [8, true, true], 'invoices are a list with the button that is needed')
    await tap('viewtab-finance-expenses')
    t.eq([await titles().then((all) => all.sort()), await cells('kind').then((all) => all.sort()), await fits(page)], [['Amtrak', 'Laptop Outlet', 'Type House'], ['Equipment', 'Software', 'Travel'], true], 'expenses say to whom and what kind')
    t.ok(/\$84\.50/.test(await figure('expenses-figures', 'open')), 'and what a client can pay for stands above', await figure('expenses-figures', 'open'))
    await tap(T('expenses-figures').locator('[data-id="open"]'))
    t.eq(await titles(), ['Amtrak'], 'a press shows them')
    await tap(row('Amtrak').locator(q('row-act')))
    t.eq(await T('bill-told').isVisible(), true, 'and one more puts it on an invoice')
    t.eq(page.errors, [], 'no error in the console')
  },
  'the year': async () => {
    const page = await b.open({ text: seeded.text, width: 1440, height: 900 })
    const { T, click, go, figure } = tools(page)
    await go('finance/year')
    const [spent, left] = [await figure('year-figures', 'spent'), await figure('year-figures', 'left')]
    t.ok(spent.includes('$1,304.49') && /\$/.test(left), 'what was spent and what is left', spent + left)
    const lines = await T('year-figures').locator(q('figure-value')).evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))))
    t.eq(lines, [1, 1, 1, 1], 'no number is broken in two')
    t.eq(await T('year-kinds').locator(q('bar-words')).allTextContents(), ['$1,200', '$84.50', '$19.99'], 'by kind, all of them')
    t.eq(await T('year-months').locator(q('chart-mark')).count(), 12, 'twelve months')
    t.eq((await T('year-clients').locator(q('bar-label')).allTextContents()), ['Northwind Cycles'], 'and by who paid')
    const [saved] = await Promise.all([page.waitForEvent('download'), click('year-csv')])
    t.eq(saved.suggestedFilename(), 'Money ' + YEAR + '.csv', 'a table of every payment for whoever does the taxes')
    await click(T('year-clients').locator(q('bar')))
    t.eq(await where(page), 'customer/' + seeded.ids.cycles, 'a client leads to their page')
    t.eq(page.errors, [], 'no error in the console')
  },
  'an empty file': async () => {
    const page = await b.open({ text: b.html, width: 320, height: 640, touch: true })
    const { T, tap } = tools(page)
    await tap('page-finance')
    t.eq([await T('finance-figures').isVisible(), await T('finance-comes').isVisible(), await T('finance-none-invoice').isVisible(), await fits(page)], [false, false, true, true], 'without money there is nothing to draw, only what to do')
    await tap('viewtab-finance-expenses')
    t.eq([await T('expenses-figures').isVisible(), await T('expenses-first').isVisible()], [false, true], 'the same for expenses')
    t.eq(page.errors, [], 'no error in the console')
  },
}
await Promise.all(Object.entries(stories).map(async ([name, run]) => {
  try {
    await run()
  } catch (err) {
    t.ok(false, name + ': ran to the end', String((err && err.stack) || err))
  }
}))
await b.close()
t.done()
