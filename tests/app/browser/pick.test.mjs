// Every field for a day has a calendar (src/shell/calendar.js), in windows and on papers: by touch on a small phone. What
// Time has of them is in time.test.mjs.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('pick')
const b = await launchApp()
const page = await b.open({ text: b.html, width: 320, height: 640, touch: true })
page.setDefaultTimeout(4000)
const T = (name) => page.locator(q(name))
const NOW = new Date(2027, 0, 15, 16, 20).getTime() // a Friday
const go = async (path) => {
  await page.evaluate((to) => window.__ctx.go(to), path)
  await settled(page)
}
const ids = await page.evaluate((now) => {
  const { store } = window.planfile
  window.__ctx.now = () => now
  const ids = {}
  store.tx('Seed', (tx) => {
    tx.update('ws', { name: 'Swift Studio', weekStart: 1 })
    ids.client = tx.create('customer', { name: 'Harbor Bakery' })
    ids.project = tx.create('project', { name: 'Online shop', customer: ids.client, billing: 'fixed', price: 480000 })
    ids.quote = tx.create('document', { kind: 'quote', project: ids.project, title: 'Online shop' })
    ids.invoice = tx.create('document', { kind: 'invoice', project: ids.project, title: 'Online shop', day: '2027-01-15' })
    ids.expense = tx.create('expense', { payee: 'Fonts Inc', amount: 4000, day: '2027-01-12' })
  })
  return ids
}, NOW)
await settled(page)
const day = (field, id) => page.locator(q(field + '-pick-day') + '[data-id="' + id + '"]')
const value = (id, field) => page.evaluate(([one, name]) => window.planfile.store.get(one)[name] || null, [id, field])
/** Whether what is open lies in the window, and nothing in it is too small for a finger. */
const fits = () => page.evaluate(() => {
  const box = document.querySelector('.pf-pop').getBoundingClientRect()
  return [box.left >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, Array.from(document.querySelectorAll('.pf-pop button')).filter((el) => el.offsetWidth < 40 || el.offsetHeight < 40).length]
})

// ---- a new lead, from the first screen ----
await T('new').tap()
await T('make-lead').tap()
await T('new-lead-name').fill('Menu cards')
await T('new-lead-followUp-pick').tap()
t.eq([await fits(), await page.locator('.pf-cal-week').textContent(), await T('new-lead-followUp-pick-quick').allTextContents()], [[true, 0], 'MoTuWeThFrSaSu', ['Today', 'Tomorrow', 'In a week']], 'the calendar is whole on a small phone, and its week begins where the settings say')
await day('new-lead-followUp', '2027-01-20').tap()
t.eq(await T('new-lead-followUp').inputValue(), 'Wed, Jan 20', 'the day stands in the field as the app says it')
await T('new-lead-go').tap()
await settled(page)
t.eq(await page.evaluate(() => window.planfile.store.list('activity').map((one) => one.due)), ['2027-01-20'], 'and is what is kept')

// ---- papers ----
await go('document/' + ids.quote + '/write')
await T('paper-until-pick').tap()
await T('paper-until-pick-after').tap()
await day('paper-until', '2027-02-26').tap()
await settled(page)
t.eq([await value(ids.quote, 'until'), await T('paper-until').inputValue()], ['2027-02-26', 'Fri, Feb 26'], 'how long a quote holds')
await T('paper-until-pick').tap()
await T('paper-until-pick-clear').tap()
await settled(page)
t.eq([await value(ids.quote, 'until'), await T('paper-until').inputValue(), (await T('paper-until').getAttribute('placeholder')) !== ''], [null, '', true], 'emptied, it is the usual day again')
await go('document/' + ids.invoice + '/write')
await T('paper-day-pick').tap()
await day('paper-day', '2027-01-11').tap()
await settled(page)
await T('paper-due-pick').tap()
await T('paper-due-pick-quick').filter({ hasText: 'In a week' }).tap()
await settled(page)
t.eq([await value(ids.invoice, 'day'), await T('paper-day').inputValue(), await value(ids.invoice, 'due')], ['2027-01-11', 'Mon, Jan 11, 2027', '2027-01-22'], 'the date of an invoice, a day before today too, and when it is due')

// ---- money ----
await go('finance/expenses')
await T('row-open').first().tap()
await T('expense-day-pick').tap()
await T('expense-day-pick-quick').filter({ hasText: 'Yesterday' }).tap()
await settled(page)
t.eq(await value(ids.expense, 'day'), '2027-01-14', 'when an expense was paid')
await page.keyboard.press('Escape')

t.eq(page.errors, [], 'no error in the console')
await b.close()
t.done()
