// Invoices that come again, as somebody uses them (docs/app/DESIGN.md, section 6): planned from the first screen on a small
// phone, made when their day has come, with the hours of a retainer; and from an invoice that is there, by keyboard.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('repeat-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const seed = async (page) => {
  const ids = await page.evaluate(() => {
    const ids = {}
    const { store } = window.planfile
    store.tx('Seed', (t) => {
      t.update('ws', { name: 'Swift Studio', howToPay: 'Bank transfer to 12 34' })
      ids.client = t.create('customer', { name: 'Harbor Bakery' })
      ids.web = t.create('project', { name: 'Website care', customer: ids.client, rate: 9000, billing: 'hourly' })
    })
    return ids
  })
  await settled(page)
  return ids
}
const months = (n) => {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth() + n, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}
const firstOf = (n) => {
  const now = new Date()
  const at = new Date(now.getFullYear(), now.getMonth() + n, 1)
  return at.getFullYear() + '-' + String(at.getMonth() + 1).padStart(2, '0') + '-01'
}

const stories = {
  'a retainer, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    const { web } = await seed(page)
    await tap('page-finance')
    t.eq(await T('views-finance').locator('.pf-view-btn > span:not(.pf-count)').evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 0.5).length), 0, 'every view of Finance has its whole name')
    await tap('viewtab-finance-repeating')
    t.eq([(await T('none').textContent()).startsWith('Nothing comes again yet'), await fits(page)], [true, true], 'an empty page says what it is for')
    await tap('repeats-first')
    await tap('new-repeat-go')
    t.eq([await T('new-repeat-client-wrong').textContent(), await T('new-repeat-text-wrong').textContent(), await T('new-repeat-amount-wrong').textContent(), await fits(page)], ['An invoice is for somebody.', 'Say what it is for.', 'Say how much it is.', true], 'three things are asked for')
    await T('new-repeat-client').fill('Harbor')
    await page.keyboard.press('Enter')
    await T('new-repeat-text').fill('Website care')
    await T('new-repeat-amount').fill('1500')
    await T('new-repeat-first').fill(firstOf(-1))
    t.eq([(await T('new-repeat-told').textContent()).startsWith('$1,500 for ' + months(-1)), (await T('new-repeat-told').textContent()).includes('Then $1,500 for ' + months(0))], [true, true], 'the window says what will come', await T('new-repeat-told').textContent())
    t.eq(await T('new-repeat-minutes').isVisible(), false, 'nobody is asked about hours who has none in it')
    await tap('new-repeat-retainer')
    // until when: such a plan ends with a month
    await T('new-repeat-more').tap()
    await T('new-repeat-until').fill('june ' + (new Date().getFullYear() + 1))
    t.eq((await T('new-repeat-until-say').textContent()).includes('Jun 30, ' + (new Date().getFullYear() + 1)), true, 'a month typed as its end is that month to its last day')
    await T('new-repeat-until-pick').tap()
    t.eq([await T('new-repeat-until-pick-title').textContent(), await T('new-repeat-until-pick-month').count(), await fits(page)], [String(new Date().getFullYear() + 1), 12, true], 'its calendar opens on the months')
    await page.locator('[data-test="new-repeat-until-pick-month"][data-id$="-03"]').tap()
    t.eq((await T('new-repeat-until').inputValue()).includes('Mar 31, ' + (new Date().getFullYear() + 1)), true, 'and one press on a month is enough')
    await T('new-repeat-until-pick').tap()
    t.eq(await page.locator('[data-test="new-repeat-until-pick-month"][data-id$="-03"]').getAttribute('aria-pressed'), 'true', 'which is marked when it is opened again')
    await T('new-repeat-until-pick-clear').tap()
    t.eq(await T('new-repeat-until').inputValue(), '', 'it can be left open again')
    await T('new-repeat-project').fill('Website')
    await page.keyboard.press('Enter')
    await T('new-repeat-minutes').fill('10h')
    t.ok(await fits(page), 'the window fits')
    await tap('new-repeat-go')
    t.eq([await T('row-title').textContent(), await T('row-state').textContent(), await T('row-amount').textContent(), await T('repeats-page').locator('.pf-page-names').textContent(), await fits(page)], ['Harbor Bakery', 'Retainer', '$1,500', 'Repeating1 invoice comes again and again: $1,500 in a usual month.', true], 'it stands in its list')
    t.eq(await page.evaluate(() => window.planfile.store.list('document').length), 0, 'and no invoice was made by itself')
    // hours of last month, above what is included
    await page.evaluate(([project, day]) => window.planfile.store.tx('Time', (x) => x.create('time', { project, day, minutes: 750, billable: true, rate: 9000 })), [web, firstOf(-1)])
    await tap('page-home')
    t.eq([await T('queue-title').textContent(), await T('queue-amount').first().textContent(), await fits(page)], ['The invoice for ' + months(-1) + ' can go out', '$1,500', true], 'on its day it waits on Home')
    await tap('queue-act')
    await tap('tab-write')
    t.eq([await T('line-text').inputValue(), await T('line-detail').inputValue(), await T('line-price').inputValue()], ['Website care', months(-1), '$1,500'], 'the draft says which month')
    await tap('page-home')
    t.eq(await T('queue-text').textContent(), '2:30 h more than was included.', 'the next one has the hours above it')
    await tap('queue-act')
    await tap('tab-write')
    t.eq([await T('line-text').last().inputValue(), await T('line-detail').last().inputValue(), await T('line-minutes').inputValue(), await T('line-changed').last().isVisible(), await fits(page)], ['More hours in ' + months(-1), '12:30 h, of which 10 h are included', '2:30 h', false, true], 'with what they are')
    t.eq(await T('paper-total').textContent(), 'Total $1,725 \u00b7 2:30 h', 'and what they come to')
    // the project says how much is left
    await page.evaluate((id) => window.__ctx.go('project/' + id + '/work'), web)
    await settled(page)
    t.eq([await T('retainer-used').textContent(), await T('retainer-bars').locator(q('bar-label')).evaluateAll((all) => all.map((el) => (el.scrollWidth > el.clientWidth + 0.5 ? 'cut: ' : '') + el.textContent)), await T('retainer-bars').locator(q('bar-words')).allTextContents(), await fits(page)], ['10:00 h left', [months(0), months(-1)], ['0:00 of 10 h', '12:30 of 10 h'], true], 'the project shows used and left')
    await tap('retainer-change')
    await T('repeat-price').fill('1600')
    await T('repeat-price').blur()
    await settled(page)
    t.eq([await T('repeat-first').count(), await T('repeat-delete').count(), await fits(page)], [0, 0, true], 'what invoices were made of is not deleted')
    await tap('repeat-stop')
    await page.evaluate(() => window.__ctx.go('finance/repeating'))
    await settled(page)
    t.eq([await T('row-state').textContent(), await T('row-amount').textContent()], ['Stopped', '$1,600'], 'it can be changed and stopped')
    await tap('row-more')
    await tap('repeat-resume')
    t.eq([await T('row-state').textContent(), await fits(page)], ['Retainer', true], 'and goes on')
    t.eq(page.errors, [], 'no error in the console')
  },

  'an invoice comes again, by keyboard': async () => {
    const page = await open()
    const T = on(page)
    const { client } = await seed(page)
    const doc = await page.evaluate((customer) => {
      let id
      window.planfile.store.tx('Paper', (x) => {
        id = x.create('document', { kind: 'invoice', customer, title: 'Hosting' })
        x.create('line', { document: id, role: 'item', text: 'Hosting', price: 2500 })
        x.create('line', { document: id, role: 'item', text: 'Backups', price: 500, quantity: 300 })
      })
      return id
    }, client)
    await page.evaluate((id) => window.__ctx.go('document/' + id), doc)
    await settled(page)
    await T('record-more').focus()
    await page.keyboard.press('Enter')
    await T('paper-repeat').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([await T('new-repeat-text').count(), await T('new-repeat-client').inputValue(), (await T('new-repeat-told').textContent()).startsWith('$40 for ')], [0, 'Harbor Bakery', true], 'its lines come along')
    await T('new-repeat-often-month 1').focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await T('new-repeat-first').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([await T('row-act').textContent(), await T('repeats-page').locator('.pf-page-names p').textContent()], ['Make the invoice', '1 invoice comes again and again: $3.33 in a usual month.'], 'once a year')
    await T('row-open').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([await T('repeat-text').count(), await T('repeat-price').evaluateAll((all) => all.map((one) => one.value))], [2, ['$25', '$5']], 'every line can be changed')
    await T('repeat-add-line').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    await page.keyboard.type('Certificate')
    await settled(page)
    t.eq([await T('repeat-text').count(), await T('repeat-text').last().inputValue()], [3, 'Certificate'], 'and one added, where it is typed at once')
    await T('repeat-line-delete').last().focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq(await T('repeat-text').count(), 2, 'or taken away')
    await page.keyboard.press('Escape')
    await settled(page)
    await T('row-act').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([await T('line-text').evaluateAll((all) => all.map((one) => one.value)), await T('paper-total').textContent()], [['Hosting', 'Backups'], 'Total $40'], 'the draft has them all')
    await page.keyboard.press('Control+z')
    await settled(page)
    t.eq(await page.evaluate(() => window.planfile.store.list('document').length), 1, 'Undo takes the draft back')
    t.eq(page.errors, [], 'no error in the console')
  },
}
for (const [name, story] of Object.entries(stories)) {
  try {
    await story()
  } catch (err) {
    t.ok(false, name, err.message.split('\n').slice(0, 3).join(' '))
  }
}
await b.close()
t.done()
