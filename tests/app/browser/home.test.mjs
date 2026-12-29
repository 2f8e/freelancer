// The first screen (docs/app/DESIGN.md, section 15): it says how much waits and shows one thing at a time with the button that
// does it; the round shows every project where it stands; the figures lead to their lists. By touch on a small phone, and by keyboard.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('home')
const b = await launchApp()
const seed = async (page) => {
  await page.evaluate(() => {
    const { store } = window.planfile
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
    store.tx('Seed', (x) => {
      x.update('ws', { name: 'Swift Studio' })
      const client = x.create('customer', { name: 'Harbor Bakery' })
      const care = x.create('project', { name: 'Website care', customer: client, rate: 9000, billing: 'hourly' })
      x.create('project', { name: 'Menu cards', customer: client, state: 'lead', expected: 120000 })
      x.create('time', { project: care, projectName: 'Website care', day: day(-70), minutes: 120, billable: true, rate: 9000 })
      x.create('activity', { kind: 'follow-up', project: care, text: 'Send the photos', due: day(-2) })
      x.create('activity', { kind: 'follow-up', project: care, text: 'Ask about spring', due: day(4) })
      x.create('expense', { payee: 'Print shop', amount: 4500, day: day(0), currency: 'USD' })
    })
  })
  await settled(page)
}
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const where = (page) => page.evaluate(() => window.__ctx.where().path)

const stories = {
  'on a small phone': async () => {
    const page = await b.open({ text: b.html, width: 320, height: 640, touch: true })
    page.setDefaultTimeout(4000)
    const T = (name) => page.locator(q(name))
    const tap = async (what) => {
      await (typeof what === 'string' ? T(what) : what).first().tap()
      await settled(page)
    }
    t.eq([await T('home-title').textContent(), await T('round').isVisible(), await T('home-figures').isVisible()], ['Welcome', false, false], 'an empty file shows the first steps and nothing else')
    await seed(page)
    t.eq([await T('home-title').textContent(), await T('needs-count').textContent(), await fits(page)], ['Three things wait for you.', '3', true], 'then it says how much waits')
    t.eq([await T('queue-title').textContent(), await T('queue-name').textContent(), await T('queue-line').textContent(), await T('queue-act').textContent()], ['Send the photos', 'Website care', 'Harbor Bakery', 'Done'], 'the first of it stands on the card, with whom it is for')
    await tap('queue-later')
    t.eq([await T('queue-title').textContent(), await T('queue-row').last().textContent(), await T('needs-count').textContent()], ['2:00 h not billed yet', 'WCSend the photos \u00b7 Website care', '3'], 'Later puts it behind the others, and keeps it')
    await tap(T('queue-pick').filter({ hasText: 'Send the photos' }))
    await tap('queue-act')
    t.eq([await T('home-title').textContent(), await T('queue-title').textContent()], ['Two things wait for you.', '2:00 h not billed yet'], 'what is done makes room for the next one')
    const mark = T('round-project').and(page.locator('[aria-label^="Menu cards"]'))
    t.eq(await mark.getAttribute('aria-label'), 'Menu cards, Leads, about $1,200, waiting for you', 'the round has the lead where it stands')
    await tap(mark)
    t.eq([await T('queue-name').textContent(), await mark.getAttribute('data-on')], ['Menu cards', 'true'], 'a tap on its mark puts what waits on the card')
    t.eq(await T('stage-bill').textContent(), 'To bill$180', 'a stage says what it is worth')
    await tap('stage-lead')
    t.eq(await where(page), 'sales/leads', 'and leads to its list')
    await tap('page-home')
    const left = page.locator(q('figure') + '[data-id="bill"]')
    t.eq(await left.textContent(), 'Not billed yet$1802:00 h, Website care', 'a figure says what it counts')
    await tap(left)
    t.eq(await where(page), 'finance/invoices', 'and leads there')
    t.eq(page.errors, [], 'no error in the console')
  },
  'a file nobody has used, on a computer': async () => {
    const page = await b.open({ text: b.html, width: 1280, height: 800 })
    page.setDefaultTimeout(4000)
    const T = (name) => page.locator(q(name))
    const top = (name) => T(name).evaluate((el) => el.getBoundingClientRect().top)
    t.eq([await T('home-title').textContent(), await top('home-new-lead') < await top('day-line'), await T('home-new-lead').evaluate((el) => el.getBoundingClientRect().bottom < innerHeight)], ['Welcome', true, true], 'the first steps stand first, in sight, and the day below them')
  },
  'by keyboard': async () => {
    const page = await b.open({ text: b.html })
    page.setDefaultTimeout(4000)
    const T = (name) => page.locator(q(name))
    const held = () => page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-test'))
    await seed(page)
    await T('round-hub').focus()
    await page.keyboard.press('Enter')
    t.eq(await held(), 'queue-act', 'the middle of the round leads to what waits')
    await page.keyboard.down('Enter')
    await page.keyboard.down('Enter') // held down: the browser repeats it
    await page.keyboard.up('Enter')
    await settled(page)
    t.eq([await T('needs-count').textContent(), await held()], ['2', 'queue-act'], 'a key that is held does one thing, not the next one as well')
    t.eq(await T('coming').locator(q('row-title')).allTextContents(), ['Ask about spring'], 'what has a day to come is listed')
    t.ok((await T('home-money').locator(q('chart-mark')).count()) === 6, 'six months of money can be reached')
    await T('home-money').locator(q('chart-mark')).last().focus()
    t.ok((await T('home-money-said').textContent()).includes('$45'), 'and each says its sums', await T('home-money-said').textContent())
    t.eq(page.errors, [], 'no error in the console')
  },
  'the old addresses': async () => {
    const page = await b.open({ text: b.html })
    const got = []
    for (const old of ['today', 'projects/leads', 'projects/open', 'projects/done', 'projects/boards', 'clients', 'clients/emails', 'finances', 'finances/quotes', 'finances/expenses', 'finances/year']) {
      await page.evaluate((to) => window.__ctx.go(to), old)
      await settled(page)
      got.push(await where(page))
    }
    t.eq(got, ['home', 'sales/leads', 'work/projects', 'work/projects', 'work/boards', 'sales/clients', 'sales/emails', 'finance/invoices', 'sales/quotes', 'finance/expenses', 'finance/year'], 'lead to the new places')
    t.eq(page.errors, [], 'no error in the console')
  },
}
await Promise.all(Object.entries(stories).map(async ([name, run]) => {
  try {
    await run()
  } catch (err) {
    t.ok(false, name + ': ran to the end', String((err && err.stack) || err).replace(/\s+/g, ' ').slice(0, 700))
  }
}))
await b.close()
t.done()
