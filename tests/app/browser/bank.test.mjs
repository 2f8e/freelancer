// Bringing in a bank statement, as somebody does it (docs/app/DESIGN.md, "The bank statement"): from the first screen on a
// small phone to an invoice that is paid, and a line that is put right by keyboard.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('bank-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form, .pf-fs-main, .fl-table-in')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const small = (page) => page.evaluate(() => Array.from(document.querySelectorAll('[data-test="table-plan"] button, .pf-page-actions button, .pf-none-actions button')).filter((el) => el.offsetParent && !el.matches('.pf-icon-btn') && (el.offsetHeight < 40 || el.offsetWidth < 40)).map((el) => el.textContent || el.getAttribute('aria-label')))
/** Two invoices of 1,200 and 300 dollars that Harbor Bakery has, and an expense from before. */
const seed = async (page) => {
  const ids = await page.evaluate(() => {
    const ids = {}
    window.planfile.store.tx('Seed', (t) => {
      t.update('ws', { name: 'Swift Studio' })
      const client = t.create('customer', { name: 'Harbor Bakery' })
      for (const [name, serial, total] of [['big', '2027-A001', 120000], ['small', '2027-A002', 30000]]) {
        ids[name] = t.create('document', { kind: 'invoice', customer: client, title: name })
        t.create('version', { document: ids[name], kind: 'invoice', number: 1, serial, at: '2027-01-04T10:00:00.000Z', title: name, customer: client, layout: 1, copy: { layout: 1, kind: 'invoice', number: 1, serial, client, day: '2027-01-04', due: '2027-01-18', currency: 'USD', paper: { subject: name, title: name, blocks: [] }, from: { name: 'Swift Studio' }, to: { name: 'Harbor Bakery' }, items: [{ id: 'q_' + name, text: name, sum: total }], totals: { net: total, tax: 0, total } } })
      }
      t.create('expense', { day: '2026-12-10', amount: 2299, payee: 'Adobe', category: 'Software' })
    })
    return ids
  })
  await settled(page)
  return ids
}
const books = (page) => page.evaluate(() => {
  const { store } = window.planfile
  return { payments: store.list('payment').map((rec) => [rec.document, rec.amount]).sort((a, b) => b[1] - a[1]), expenses: store.list('expense').filter((rec) => rec.origin).map((rec) => [rec.payee, rec.amount, rec.category]) }
})
const TEXT = 'Date,Description,Amount,Running Bal.\n01/20/2027,ACH CREDIT HARBOR BAKERY LLC,"1,200.00",1\n01/21/2027,MOBILE DEPOSIT,250.00,1\n01/21/2027,CHECKCARD 0120 ADOBE *CREATIVE 408,-22.99,1\n01/22/2027,SQ *CORNER CAFE 0042917,-4.50,1\n01/23/2027,ONLINE TRANSFER TO SAVINGS,-900.00,1\n'
const bring = async (page, text = TEXT) => {
  await on(page)('table-file').setInputFiles(file('january.csv', text))
  await on(page)('table-plan').waitFor()
  await settled(page)
}

const stories = {
  'an invoice is paid by a statement, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const plan = (name) => T('table-plan').locator(q(name))
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    await tap('page-finance')
    t.eq([await T('finance-none-bank').isVisible(), await fits(page), await small(page)], [true, true, []], 'an empty page offers it')
    const { big, small: little } = await seed(page)
    await tap('finance-bank')
    t.eq([(await T('table-how').textContent()).includes('Download'), await fits(page)], [true, true], 'it says where a bank has that file')
    await bring(page)
    t.eq([await plan('group-title').allTextContents(), await T('table-sum').textContent(), await books(page), await fits(page), await small(page)], [['Paid an invoice', 'Came in, and we cannot tell what for', 'Went out'], '1 payment, $1,200, and 1 expense, $22.99.', { payments: [], expenses: [] }, true, []], 'what it is sure of is ticked, and nothing has changed')
    t.ok((await plan('row-line').first().textContent()).includes('invoice 2027-A001'), 'it names the invoice', await plan('row-line').first().textContent())
    await plan('row-act').filter({ hasText: 'What for?' }).first().tap()
    await settled(page)
    t.ok(await fits(page), 'the window of a line fits')
    await T('bank-in-invoice').tap()
    await T('bank-in-invoice-option').filter({ hasText: '2027-A002' }).tap()
    t.eq(await T('bank-in-told').textContent(), '$50 stays open', 'what is left of it is said')
    await tap('bank-in-go')
    await T('bank-in').waitFor({ state: 'detached' })
    await settled(page)
    t.eq([await T('table-sum').textContent(), await plan('row-title').count()], ['2 payments, $1,450, and 1 expense, $22.99.', 5], 'the line is ticked then')
    await tap('table-plan-go')
    await T('table-plan').waitFor({ state: 'detached' })
    t.eq([await books(page), await fits(page)], [{ payments: [[big, 120000], [little, 25000]], expenses: [['Adobe', 2299, 'Software']] }, true], 'both invoices have their money, and the expense its kind')
    await tap('invoices-bank')
    await bring(page, TEXT + '02/02/2027,HARBOR BAKERY,50.00,1\n')
    t.eq([await plan('group-title').allTextContents(), await T('table-sum').textContent()], [['Paid an invoice', 'Went out', 'Here already'], '1 payment, $50.'], 'the next statement brings only what is new')
    await tap('table-plan-cancel')
    await page.evaluate(() => window.planfile.store.undo())
    await settled(page)
    t.eq(await books(page), { payments: [], expenses: [] }, 'one Undo takes all of it back')
    t.eq(page.errors, [], 'no error in the console')
  },
  'a line is put right, by keyboard': async () => {
    const page = await open({})
    const T = on(page)
    await seed(page)
    await page.evaluate(() => window.__ctx.go('finance'))
    await settled(page)
    await T('finance-bank').focus()
    await page.keyboard.press('Enter')
    await bring(page)
    await T('table-rows').locator('[data-group="spends"] ' + q('row-open')).nth(1).focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq(await T('bank-out-payee').inputValue(), 'Corner Cafe', 'the name is read out of what the bank says')
    await T('bank-out-category').fill('Meals')
    await page.keyboard.press('Enter')
    await T('bank-out-go').focus()
    await page.keyboard.press('Enter')
    await T('bank-out').waitFor({ state: 'detached' })
    await settled(page)
    t.eq(await T('table-sum').textContent(), '1 payment, $1,200, and 2 expenses, $27.49.', 'and it is ticked')
    await T('table-plan-spent-plus').click()
    await settled(page)
    t.ok((await T('table-rows').locator('[data-group="in"], [data-group="pays"]').first().textContent()).includes('Corner'), 'read the other way round, what went out came in')
    await T('table-plan-spent-minus').click()
    await settled(page)
    await T('table-plan-go').click()
    await T('table-plan').waitFor({ state: 'detached' })
    t.eq((await books(page)).expenses.sort(), [['Adobe', 2299, 'Software'], ['Corner Cafe', 450, 'Meals']], 'it is written down as it was said')
    t.eq(page.errors, [], 'no error in the console')
  },
}
for (const [name, story] of Object.entries(stories)) {
  try {
    await story()
  } catch (err) {
    t.ok(false, name, err.message.split('\n').slice(0, 4).join(' '))
  }
}
await b.close()
t.done()
