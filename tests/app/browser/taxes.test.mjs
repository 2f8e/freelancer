// Tax time, as somebody does it (docs/app/DESIGN.md, "Tax time"): from the first screen on a small phone to a payment, from Home when a
// day is near, by keyboard to another line, and the file for the accountant. The day is always April 10, 2027.
import { readFileSync } from 'node:fs'
import { suite } from '../../lib/assert.mjs'
import { fileWith } from '../../lib/browser.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addPayment, issue, putInvoice } from '../../../src/parts/bill-actions.js'
import { addClient } from '../../../src/parts/crm-actions.js'
import { addExpense } from '../../../src/parts/spend-actions.js'
import { setSystem } from '../../../src/parts/tax-read.js'
import { US } from '../../../src/parts/tax-us.js'

const t = suite('taxes-pages')
const b = await launchApp()
const init = () => {
  const Real = Date
  const off = new Real(2027, 3, 10, 10).getTime() - Real.now()
  window.Date = class extends Real {
    constructor(...args) {
      if (args.length) super(...args)
      else super(Real.now() + off)
    }
    static now() { return Real.now() + off }
  }
  window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Desk', { create: true })
}
/** 30,000 came in with 3,000 of sales tax, 1,000 was spent. `says`: the answers for 2027, or null while nobody chose a system. */
function file(says = null, set = {}) {
  let ms = Date.UTC(2027, 2, 1, 15)
  const now = () => (ms += 5)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'seed' }), now, rand: Math.random })
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank', ...set }))
  const client = addClient(store, { name: 'Harbor Bakery' })
  const doc = store.tx('Bill', (x) => putInvoice(x, store, { client: { id: client }, taxRate: 10000, lines: [{ role: 'item', text: 'Work', price: 3000000 }] }))
  issue(store, doc, { today: '2027-02-01', now: Date.UTC(2027, 1, 1, 15), name: 'Laptop' })
  addPayment(store, doc, { day: '2027-02-10', amount: 3300000 })
  const spent = addExpense(store, { day: '2027-03-01', amount: 80000, payee: 'Font shop', category: 'Software' })
  addExpense(store, { day: '2027-03-02', amount: 40000, payee: 'Cafe', category: 'Meals' })
  store.tx('Receipt', (x) => x.create('receipt', { expense: spent, path: '2027/font.pdf', name: 'font.pdf', size: 4 }))
  store.tx('Receipt', (x) => x.create('receipt', { expense: spent, path: '2027/lost.pdf', name: 'lost.pdf', size: 4 }))
  if (says) setSystem(store, 'us', 2027, says)
  return fileWith(b.html, store.data())
}
const cash = (cents) => '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0 })
const open = async (opts) => {
  const page = await b.open({ init, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const small = (page) => page.evaluate(() => Array.from(document.querySelectorAll('[data-test="taxes-page"] button, .pf-form button')).filter((el) => el.offsetParent && !el.matches('.pf-table-name') && (el.offsetHeight < 40 || el.offsetWidth < 40)).map((el) => el.textContent || el.getAttribute('aria-label')))
const waitFor = (page, name, text) => page.waitForFunction(([sel, text]) => Array.from(document.querySelectorAll(sel)).some((el) => el.offsetParent && el.textContent.includes(text)), [q(name), text])
const figure = (page) => page.locator(q('taxes-figures') + ' ' + q('figure-value')).allTextContents()
const taps = (page) => async (name) => {
  await page.locator(q(name) + ':visible').first().tap()
  await settled(page)
}

const stories = {
  'from nothing to a payment, on a phone': async () => {
    const page = await open({ text: file(), width: 320, height: 640, touch: true })
    const [T, tap] = [on(page), taps(page)]
    await tap('page-finance')
    await tap('viewtab-finance-taxes')
    t.eq([(await T('taxes-none').textContent()).includes('what to pay by when'), await T('taxes-figures').isVisible(), await fits(page), await small(page)], [true, false, true, []], 'nothing is worked out before somebody says where they pay')
    await tap('taxes-us')
    t.eq([await T('taxes-status-single').isVisible(), await T('taxes-wages').isVisible(), await fits(page), await small(page)], [true, false, true, []], 'three questions first, the rest can wait')
    await T('taxes-expected').fill('116,000')
    await tap('taxes-go')
    await waitFor(page, 'taxes-page', 'You expect $116,000')
    const whole = US.estimate(2027, 11600000, {}).total
    const aside = Math.round((whole / 11600000) * 2900000) // 30,000 less 800 and half of 400 is left
    const first = await figure(page)
    t.eq([first[0], first[2]], [cash(aside), cash(whole)], 'the sales tax is no income, and half of the meals counts')
    t.eq([await T('taxes-dues').locator(q('row')).count(), await fits(page), await small(page)], [4, true, []], 'four days to pay')
    await T('taxes-dues').locator(q('row-act') + ':visible').first().tap()
    t.eq([await T('tax-paid-amount').inputValue(), await fits(page)], [first[3], true], 'the window begins with what is needed')
    await tap('tax-paid-go')
    await waitFor(page, 'taxes-dues', 'Covered')
    t.eq([(await T('taxes-paid').textContent()).includes(first[3]), (await figure(page))[0] !== first[0], await fits(page)], [true, true, true], 'it stands among what was paid, and less is to be set aside')
    await T('taxes-paid').locator(q('row-more')).tap()
    await tap('tax-delete')
    await settled(page)
    t.eq((await figure(page))[0], first[0], 'deleted, it counts no more')
    t.eq(page.errors, [], 'no error in the console')
  },
  'a day that is near stands on Home': async () => {
    const page = await open({ text: file({ expected: 11600000 }), width: 320, height: 640, touch: true })
    const [T, tap] = [on(page), taps(page)]
    await waitFor(page, 'queue-title', 'Your estimated tax is due Apr 15')
    t.eq([await T('queue-act').textContent(), await fits(page)], ['I paid it\u2026', true], 'with the button that writes it down')
    await tap('queue-open')
    await waitFor(page, 'taxes-page', 'When to pay')
    await tap('page-home')
    await tap('queue-act')
    await tap('tax-paid-go')
    await page.waitForFunction((sel) => !Array.from(document.querySelectorAll(sel)).some((el) => el.offsetParent && el.textContent.includes('estimated tax')), q('queue-title'))
    t.eq([await page.evaluate(() => window.planfile.store.list('tax').length), page.errors], [1, []], 'and then it is gone')
  },
  'another line, by keyboard, and the file for the accountant': async () => {
    const page = await open({ text: file({ expected: 11600000 }) })
    const T = on(page)
    const press = async (name, key = 'Enter') => {
      await page.locator(q(name) + ':visible').first().focus()
      await page.keyboard.press(key)
      await settled(page)
    }
    await press('view-finance-year')
    await press('year-to-taxes')
    await waitFor(page, 'taxes-lines', 'Line 27b, Other expenses')
    await T('taxes-lines').locator('[data-group="line 27b"]').locator(q('row-act')).focus()
    await page.keyboard.press('Enter')
    await T('tax-line-line').fill('office')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await waitFor(page, 'taxes-lines', 'Line 18, Office expense')
    t.eq(await page.evaluate(() => window.planfile.store.value(window.planfile.store.get('ws'), 'taxLines')), { us: { software: '18' } }, 'a kind of cost goes to the line somebody chose')
    await page.evaluate(async () => {
      const folder = window.planfile.folder('Receipts')
      await folder.choose()
      await folder.save(['2027', 'font.pdf'], new File(['%PDF'], 'font.pdf'))
    })
    const [got] = await Promise.all([page.waitForEvent('download'), press('taxes-pack-go')])
    const zip = readFileSync(await got.path())
    const names = []
    for (let at = zip.readUInt32LE(zip.length - 6); zip.readUInt32LE(at) === 0x02014b50; at += 46 + zip.readUInt16LE(at + 28)) names.push(zip.subarray(at + 46, at + 46 + zip.readUInt16LE(at + 28)).toString())
    t.eq([got.suggestedFilename(), names], ['Taxes 2027.zip', ['Receipts/2027/font.pdf', 'Summary.csv', 'Income.csv', 'Expenses.csv', names[4], 'Read me.txt']], 'one file with the tables, the receipts and the invoices')
    t.eq([/^Invoices\/Invoice 2027-A001.*\.pdf$/.test(names[4]), zip.includes('- 2027/lost.pdf'), zip.includes('18,Office expense,Software,800.00,800.00')], [true, true, true], 'what was not found is named in it')
    t.ok((await T('toast').last().textContent()).includes('1 invoice and 1 receipt. 1 receipt was not found'), 'and said')
    t.eq(page.errors, [], 'no error in the console')
  },
  'another currency, and another country': async () => {
    const page = await open({ text: file({ expected: 11600000 }, { currency: 'EUR' }) })
    const T = on(page)
    await page.evaluate(() => window.__ctx.go('finance/taxes'))
    await waitFor(page, 'taxes-currency', 'counts in EUR')
    t.eq([await T('taxes-figures').isVisible(), await T('taxes-costs').isVisible()], [false, true], 'dollars are never taken for euros')
    await T('taxes-currency-other').click()
    t.eq(await T('taxes-share').inputValue(), '30%', 'a share to begin with')
    await T('taxes-share').fill('25')
    await T('taxes-go').click()
    await waitFor(page, 'taxes-figures', '25%')
    t.eq([await T('taxes-when').isVisible(), await T('taxes-lines').textContent().then((text) => text.includes('Line ')), page.errors], [false, false, []], 'no days and no lines of another country')
  },
}
await Promise.all(Object.entries(stories).map(([name, run]) => run().catch((err) => t.ok(false, name + ': ' + String(err).split('\n').slice(0, 6).join(' | ')))))
await b.close()
t.done()
