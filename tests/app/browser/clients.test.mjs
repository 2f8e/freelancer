// Clients and Emails (docs/app/DESIGN.md, section 15): what each client is worth, who owes and who pays late; everything of one
// client on one page, with what happened told by their papers and payments; and one place for every email. By touch on a small
// phone, and by keyboard; tables sort by what a number means, not by its letters.
import { suite } from '../../lib/assert.mjs'
import { fileWith } from '../../lib/browser.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addInvoice, addPayment, issue } from '../../../src/parts/bill-actions.js'
import { unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addLead, addWork } from '../../../src/parts/crm-actions.js'
import { giveOut } from '../../../src/parts/paper-actions.js'
import { dayOf } from '../../../src/parts/time-count.js'

const t = suite('clients-pages')
const b = await launchApp()
const NOW = Date.now()
const moment = (n) => NOW + n * 864e5
const day = (n) => dayOf(moment(n))
const iso = (n) => new Date(moment(n)).toISOString()

/** Three clients: one owes late, one owes a lot and pays early, one was never billed; and four emails. */
function file() {
  let ms = moment(-120)
  const now = () => (ms += 5)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'seed' }), now, rand: Math.random })
  const make = (type, fields) => store.tx('Add', (x) => x.create(type, fields))
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
  const bakery = addClient(store, { name: 'Harbor Bakery', contact: 'Mia Torres', email: 'mia@harbor.example' })
  const cycles = addClient(store, { name: 'Northwind Cycles', contact: 'Ben Ode', email: 'ben@northwind.example' })
  const clinic = addClient(store, { name: 'Oak Clinic' })
  const bill = (client, name, cents, n) => {
    const project = addWork(store, { name, client: { id: client }, billing: 'fixed', price: cents })
    const doc = addInvoice(store, { client: { id: client }, picks: [{ work: unbilled(store).find((each) => each.key === project), price: cents, times: [] }] })
    return { project, doc, version: issue(store, doc, { today: day(n), now: moment(n), name: 'Laptop' }).version }
  }
  const [old, late, big] = [bill(bakery, 'Shop', 30000, -100), bill(bakery, 'Signs', 90000, -60), bill(cycles, 'Bike guide', 1100000, -4)]
  addPayment(store, old.doc, { day: day(-60), amount: 30000 })
  const menu = addLead(store, { name: 'Menu cards', client: { id: bakery } })
  const quote = make('document', { kind: 'quote', project: menu, title: 'Menu cards' })
  make('line', { document: quote, role: 'item', text: 'All of it', price: 45000 })
  giveOut(store, quote, { today: day(-20), now: moment(-20) })
  make('activity', { kind: 'call', customer: clinic, text: 'Talked about a website', at: iso(-11) })
  const mail = (n, state, fields) => make('message', { kind: 'paper', to: 'ben@northwind.example', toName: 'Ben Ode', text: 'Hello', state, at: iso(n), device: 'other', ...(state === 'waiting' ? {} : { doneAt: iso(n) }), ...fields })
  mail(-4, 'sent', { customer: cycles, project: big.project, document: big.doc, version: big.version, subject: 'Your invoice' })
  mail(-2, 'failed', { customer: cycles, subject: 'Hello again', answer: 'The address does not exist' })
  mail(-9, 'cancelled', { customer: cycles, subject: 'Too early' })
  mail(-59, 'sent', { customer: bakery, project: late.project, document: late.doc, version: late.version, to: 'mia@harbor.example', toName: 'Mia Torres', subject: 'The signs' })
  return { text: fileWith(b.html, store.data()), ids: { bakery, cycles, clinic, quote, old: old.doc } }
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
  const titles = async () => {
    await settled(page)
    return T('row-title').allTextContents()
  }
  const cells = async (col) => {
    await settled(page)
    return page.locator(q('row-cell') + '[data-col="' + col + '"] .pf-tcell-words').allTextContents()
  }
  const go = async (path) => {
    await page.evaluate((to) => window.__ctx.go(to), path)
    await settled(page)
  }
  return { T, tap: act('tap'), click: act('click'), titles, cells, go, row: (name) => T('row').filter({ has: page.locator(q('row-title'), { hasText: name }) }) }
}

const stories = {
  'clients on a wide screen': async () => {
    const page = await b.open({ text: seeded.text, width: 1440, height: 900 })
    const { T, click, titles, cells, go } = tools(page)
    await go('sales/clients')
    t.eq(await titles(), ['Harbor Bakery', 'Northwind Cycles', 'Oak Clinic'], 'clients stand by name')
    t.eq(await T('clients-lead').textContent(), 'Two clients owe you $11,900, $900 of it late.', 'a sentence says what is owed')
    const figure = async (id) => (await T('clients-figures').locator('[data-id="' + id + '"]').allTextContents()).join('')
    const [most, pays] = [await figure('most'), await figure('pays')]
    t.ok(most.includes('90%') && most.includes('Northwind Cycles'), 'how much hangs on the biggest client', most)
    t.ok(pays.includes('40 days'), 'and how long they take to pay', pays)
    t.eq(await cells('last'), ['20 days ago', '4 days ago', '11 days ago'], 'when they were heard of last: a quote, an email, a call')
    await click('clients-by-last')
    const once = await titles()
    await click('clients-by-last')
    t.eq([once, await titles()].map((list) => list.join()).sort(), [['Harbor Bakery', 'Oak Clinic', 'Northwind Cycles'].join(), ['Northwind Cycles', 'Oak Clinic', 'Harbor Bakery'].join()].sort(), 'days are sorted as days: 4 before 11 before 20')
    await click('clients-by-amount')
    t.eq((await titles()).slice(0, 2), ['Northwind Cycles', 'Harbor Bakery'], 'and money as money: $11,000 is more than $900')
    await click('clients-which-owe')
    t.eq([(await titles()).sort(), await T('clients-which-owe').textContent()], [['Harbor Bakery', 'Northwind Cycles'], 'Owe you 2'], 'one press shows who owes, and says how many before it is pressed')
    await click(T('clients-figures').locator('[data-id="most"]'))
    t.eq(await where(page), 'customer/' + seeded.ids.cycles, 'the biggest client leads to their page')
    t.eq(page.errors, [], 'no error in the console')
  },
  'one client, by touch on a small phone': async () => {
    const page = await b.open({ text: seeded.text, width: 320, height: 640, touch: true })
    const { T, tap, titles, row } = tools(page)
    await tap('page-sales')
    await tap('viewtab-sales-clients')
    t.eq([await titles(), await fits(page)], [['Harbor Bakery', 'Northwind Cycles', 'Oak Clinic'], true], 'Clients is a tab of Sales, and nothing is wider than the phone')
    await tap(row('Harbor Bakery').locator(q('row-open')))
    const figures = await T('client-figures').innerText()
    t.ok(/\$900/.test(figures) && /it is late/.test(figures) && /\$1,200/.test(figures) && /40 days/.test(figures), 'the page begins with what they owe, were billed, and how long they take', figures)
    t.eq(await fits(page), true, 'the page fits')
    for (const [tab, list, first] of [['quotes', 'client-quotes', 'Menu cards'], ['emails', 'client-emails', 'Mia Torres'], ['contacts', 'client-contacts', 'Mia Torres']]) {
      await tap('tab-' + tab)
      t.eq([await T(list).isVisible(), (await titles())[0], await fits(page)], [true, first, true], tab + ' of this client stand under ' + tab)
      await page.goBack()
      await settled(page)
    }
    await tap('tab-activity')
    const said = (await T('feed-past').locator(q('feed-text')).allTextContents())
    t.eq(said.filter((one) => /given out|came in|signs/.test(one)).map((one) => one.replace(/ \d{4}-A\d+/, ' N').replace(/for \S+$/, 'for N')), ['Quote given out', 'The signs', '$300 came in for N', 'Invoice N given out'], 'what happened tells itself: papers, emails and payments, the newest first; an invoice that went by email stands there once')
    await tap(T('feed-event').filter({ hasText: 'came in' }))
    t.eq(await T('paid').isVisible(), true, 'a payment opens its window')
    t.eq(page.errors, [], 'no error in the console')
  },
  'an event leads to its paper, by keyboard': async () => {
    const page = await b.open({ text: seeded.text, width: 1280, height: 800 })
    const { T, go } = tools(page)
    await go('customer/' + seeded.ids.bakery)
    await T('feed-event').filter({ hasText: 'Quote given out' }).focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq(await where(page), 'document/' + seeded.ids.quote, 'Enter on "Quote given out" opens the quote')
    await go('customer/' + seeded.ids.clinic)
    t.eq([await T('client-figures').isVisible(), await T('client-projects').locator(q('none')).isVisible()], [false, true], 'a client without money has no row of zeros, and says what to do first')
    await go('customer/' + seeded.ids.clinic + '/quotes')
    await T('client-new-quote').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq(await T('new-quote').isVisible(), true, 'a quote is begun right there')
    t.eq(page.errors, [], 'no error in the console')
  },
  'every email in one place': async () => {
    const page = await b.open({ text: seeded.text, width: 1440, height: 900 })
    const { T, click, titles, cells, go } = tools(page)
    await go('sales/emails')
    t.eq((await T('emails-lead').textContent()).startsWith('One has not gone out.'), true, 'what did not leave is said first')
    t.eq([await T('row-state').first().textContent(), (await cells('when')).length], ['Not sent', 4], 'and stands first in the list')
    t.eq((await cells('what')).filter(Boolean).every((one) => /^Invoice \S+$/.test(one)), true, 'an email says which paper it was about')
    t.eq(await T('emails-connect').isVisible(), true, 'without a mail service it says how to get one')
    const count = {}
    for (const id of ['all', 'left', 'sent', 'dropped']) {
      await click('emails-which-' + id)
      count[id] = (await titles()).length
    }
    t.eq(count, { all: 4, left: 1, sent: 2, dropped: 1 }, 'each state can be shown alone')
    await click('emails-which-all')
    await click(T('row').filter({ hasText: 'The signs' }).locator(q('row-open')))
    t.eq(await T('mail-subject').textContent(), 'The signs', 'a press shows what was written')
    t.eq(page.errors, [], 'no error in the console')
  },
  'emails on a small phone': async () => {
    const page = await b.open({ text: seeded.text, width: 320, height: 640, touch: true })
    const { T, tap } = tools(page)
    await tap('page-sales')
    await tap('viewtab-sales-emails')
    t.eq([await T('row').count(), await fits(page), await page.locator(q('row-cell') + '[data-col="what"]:visible').count()], [4, true, 0], 'on a phone the subject is enough')
    t.eq(page.errors, [], 'no error in the console')
  },
  'an empty file': async () => {
    const page = await b.open({ text: b.html, width: 320, height: 640, touch: true })
    const { T, tap } = tools(page)
    await tap('page-sales')
    await tap('viewtab-sales-clients')
    t.eq([await T('clients-figures').isVisible(), await T('clients-first').isVisible(), await T('clients-lead').isVisible()], [false, true, false], 'without clients there is nothing to count, only the button that adds one')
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
