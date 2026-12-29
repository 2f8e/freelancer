// Projects (docs/app/DESIGN.md, section 15): what is under way and what of it is not billed, the time budgets, and each project
// with its next step and the button for it. By touch on a small phone from the first screen on, and by keyboard.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('work-pages')
const b = await launchApp()
const seed = async (page) => {
  await page.evaluate(() => {
    const { store } = window.planfile
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
    store.tx('Seed', (x) => {
      x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' })
      const bakery = x.create('customer', { name: 'Harbor Bakery' })
      const cycles = x.create('customer', { name: 'Northwind Cycles' })
      const project = (name, customer, more) => x.create('project', { name, customer, billing: 'hourly', rate: 9000, ...more })
      const [shop, care, booking, guide] = [project('Online shop', bakery, { budget: 2400 }), project('Website care', bakery), project('Booking system', cycles, { budget: 600 }), project('Bike guide', cycles, { archived: true })]
      const log = (id, name, n, minutes, billable = true) => x.create('time', { project: id, projectName: name, day: day(n), minutes, billable, rate: 9000 })
      log(shop, 'Online shop', 0, 1200, false)
      log(care, 'Website care', -70, 120)
      log(booking, 'Booking system', 0, 660, false)
      log(guide, 'Bike guide', -40, 60)
      x.create('activity', { kind: 'follow-up', project: booking, text: 'Call Tom', due: day(5) })
      x.create('board', { name: 'Launch plan', project: shop })
      x.create('project', { name: 'Menu cards', customer: bakery, state: 'lead' })
      x.create('project', { name: 'Poster', customer: bakery, state: 'lost', archived: true, lost: 'Too expensive' })
    })
  })
  await settled(page)
}
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const where = (page) => page.evaluate(() => window.__ctx.where().path)
const tools = (page) => {
  page.setDefaultTimeout(4000)
  const T = (name) => page.locator(q(name))
  const act = (how) => async (what) => {
    await (typeof what === 'string' ? page.locator(q(what) + ':visible') : what).first()[how]()
    await settled(page)
  }
  const row = (name) => T('row').filter({ has: page.locator(q('row-title'), { hasText: name }) })
  return { T, row, tap: act('tap'), titles: () => T('row-title').allTextContents(), of: (name, what) => row(name).locator(q(what)) }
}

const stories = {
  'on a small phone': async () => {
    const page = await b.open({ text: b.html, width: 320, height: 640, touch: true })
    const { T, row, tap, titles, of } = tools(page)
    await tap('page-work')
    t.eq([await T('work-figures').isVisible(), await T('work-budgets').isVisible(), await T('work-first').isVisible()], [false, false, true], 'without a project there is nothing to add up, only what to do')
    await seed(page)
    t.eq([await titles(), await fits(page)], [['Website care', 'Booking system', 'Online shop'], true], 'what wants an invoice stands first, and a lead is not among them')
    t.eq(await T('work-page').evaluate((el) => { const [list, card] = ['work', 'work-budgets'].map((one) => el.querySelector('[data-test="' + one + '"]').getBoundingClientRect().top); return list < card }), true, 'on a phone the list comes before the drawing')
    t.eq([await of('Website care', 'row-act').textContent(), await of('Website care', 'row-amount').textContent(), await of('Online shop', 'row-act').textContent()], ['Make an invoice', '$180', 'Start timer'], 'each has the button that is needed, and says what is not billed')
    const small = await T('row').locator('button:visible').evaluateAll((all) => all.filter((el) => el.getBoundingClientRect().height < 40).map((el) => el.textContent))
    t.eq(small, [], 'everything in a row can be pressed with a thumb')
    await tap(of('Online shop', 'row-act'))
    await tap('start-timer-go')
    t.eq(await of('Online shop', 'row-act').textContent(), 'Stop timer', 'while its timer runs, the button stops it')
    await tap(of('Online shop', 'row-act'))
    t.eq(await of('Online shop', 'row-act').textContent(), 'Start timer', 'and then it starts one again')
    await tap(of('Online shop', 'row-more'))
    await tap('work-board')
    t.eq([(await where(page)).startsWith('board/'), await T('board-name').inputValue()], [true, 'Launch plan'], 'its board is one press away')
    await page.goBack()
    await settled(page)
    await tap(of('Booking system', 'row-more'))
    await tap('work-finish')
    t.eq([await titles(), await T('toast-action').isVisible()], [['Website care', 'Online shop'], true], 'a project is finished from its row, with Undo')
    await tap('work-which-done')
    t.eq([await titles(), await of('Bike guide', 'row-act').textContent(), await of('Bike guide', 'row-state').textContent()], [['Bike guide', 'Booking system'], 'Make an invoice', 'Finished'], 'what is finished and not billed stands first there')
    await tap('work-which-lost')
    t.eq([await titles(), await row('Poster').textContent().then((words) => words.includes('Too expensive'))], [['Poster'], true], 'what was lost says why')
    await tap(of('Poster', 'row-more'))
    await tap('done-again')
    t.eq(await T('work-which-lost').textContent(), 'Lost 0', 'and can be opened again')
    t.eq(page.errors, [], 'no error in the console')
  },
  'by keyboard': async () => {
    const page = await b.open({ text: b.html })
    const { T, titles, of } = tools(page)
    await seed(page)
    await T('view-work-projects').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq(await T('work-lead').textContent(), 'Three under way. Booking system is 1:00 h over its budget.', 'a sentence says what there is to know')
    t.eq(await T('work-figures').locator(q('figure')).evaluateAll((all) => all.map((el) => [el.getAttribute('data-id'), el.querySelector('.pf-figure-value').textContent, el.querySelector('.pf-figure-line').textContent])), [['open', '3', '2 without a next step'], ['week', '31:00 h', 'on 2 projects'], ['bill', '$270', 'on 2 projects, 1 of them finished']], 'the figures')
    t.eq(await T('work-bars').locator(q('bar')).evaluateAll((all) => all.map((el) => [el.querySelector('.pf-bar-label').textContent, el.querySelector('.pf-bar-words').textContent, el.querySelector('i').getAttribute('data-late')])), [['Booking system', '11:00 of 10:00 h', 'true'], ['Online shop', '20:00 of 40:00 h', 'false']], 'the budget nearest its end first, and only what has one')
    t.eq(await page.locator(q('row-cell') + '[data-col="next"] .pf-tcell-words').allTextContents().then((all) => all.map((one) => one.split(',')[0])), ['Make an invoice', 'Call Tom', 'Nothing planned'], 'each row says what comes next')
    t.eq(await T('row-state').allTextContents(), ['To bill', 'Under way', 'Under way'], 'and where it stands')
    await T('work-by-hours').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq(await titles(), ['Online shop', 'Booking system', 'Website care'], 'sorted by the time it took: 20 hours are more than 11')
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await settled(page)
    await page.locator(q('work-figures') + ' [data-id="bill"]').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([await where(page), await T('invoices').isVisible()], ['finance/invoices', true], 'what is not billed leads to where it is')
    await page.goBack()
    await settled(page)
    await T('work-bars').locator(q('bar')).first().focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([(await where(page)).startsWith('project/'), await T('record-name').inputValue()], [true, 'Booking system'], 'and a budget to its project')
    t.eq(await of('x', 'row').count(), 0, 'nothing of the list is left there')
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
