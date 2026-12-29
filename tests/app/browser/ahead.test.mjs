// Looking ahead, as somebody does it (docs/app/DESIGN.md, "Looking ahead"): from the first screen on a small phone to a week that is
// free, by keyboard, and the money by month with the way to it from Finance.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('ahead-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const small = (page) => page.evaluate(() => Array.from(document.querySelectorAll('[data-test="ahead-page"] button:not(.pf-chart-mark), .pf-form button')).filter((el) => el.offsetParent && !el.matches('.pf-table-name') && (el.offsetHeight < 40 || el.offsetWidth < 40)).map((el) => el.textContent || el.getAttribute('aria-label')))
/** A day so many weeks from this Monday. */
const mondayIn = (page, weeks, plus = 0) => page.evaluate(([weeks, plus]) => {
  const now = new Date()
  const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7) + weeks * 7 + plus)
  return [at.getFullYear(), String(at.getMonth() + 1).padStart(2, '0'), String(at.getDate()).padStart(2, '0')].join('-')
}, [weeks, plus])
const waitFor = (page, name, text) => page.waitForFunction(([sel, text]) => Array.from(document.querySelectorAll(sel)).some((el) => el.offsetParent && el.textContent.includes(text)), [q(name), text])

const stories = {
  'from nothing to a week off, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    await tap('page-work')
    await tap('viewtab-work-ahead')
    t.eq([(await T('ahead-none').textContent()).includes('how full your weeks are'), await T('ahead-first').isVisible(), await fits(page), await small(page)], [true, true, true, []], 'an empty page says what it is for, and has the button that begins it')
    await tap('ahead-first')
    await T('new-project-name').fill('Online shop')
    await tap('new-project-go')
    await T('project-page').waitFor()
    await tap('page-work')
    await tap('viewtab-work-ahead')
    await waitFor(page, 'ahead-work', 'Not planned yet')
    t.eq([await T('ahead-weeks-say').textContent(), await fits(page), await small(page)], ['1 project is not in here, because nobody said until when or how long.', true, []], 'what has no day is named')
    await T('ahead-work').locator(q('row-act')).tap()
    await tap('plan-work-go')
    t.eq(await T('plan-work-due-wrong').textContent(), 'Say which day.', 'only the day is asked for')
    await T('plan-work-due').fill(await mondayIn(page, 3, 4)) // three weeks or more, also when today is a Sunday
    await T('plan-work-budget').fill('60h')
    t.eq(await fits(page), true, 'the window fits')
    await tap('plan-work-go')
    await waitFor(page, 'ahead-work', 'Planned')
    await tap('ahead-hours-first')
    await T('week-hours-minutes').fill('10h')
    await tap('week-hours-go')
    await waitFor(page, 'ahead-page', 'more work than you have hours for')
    t.eq([await T('ahead-hours-first').isVisible(), await T('figure-value').first().textContent(), await fits(page), await small(page)], [false, 'None', true, []], 'with the hours of a week it says that there are too few')
    const before = await T('ahead-weeks').locator(q('bar-words')).allTextContents()
    await T('ahead-weeks').locator(q('bar')).nth(1).tap()
    t.eq([(await T('week-parts').textContent()).startsWith('Online shop'), await fits(page)], [true, true], 'a week says what it holds')
    await T('ahead-week-minutes').fill('0')
    await tap('ahead-week-go')
    await waitFor(page, 'ahead-weeks', 'Off')
    const after = await T('ahead-weeks').locator(q('bar-words')).allTextContents()
    t.eq([before[1].endsWith('of 10 h'), after[1], parseInt(after[2], 10) > parseInt(before[2], 10)], [true, 'Off', true], 'a week off moves its work into the others')
    t.eq(page.errors, [], 'no error in the console')
  },
  'money by month, by keyboard': async () => {
    const page = await open({})
    const T = on(page)
    const day = await mondayIn(page, 3)
    await page.evaluate((day) => window.planfile.store.tx('Seed', (x) => {
      const customer = x.create('customer', { name: 'Harbor Bakery' })
      x.create('project', { name: 'Shop', customer, billing: 'fixed', price: 400000, budget: 2400, due: day })
      x.create('project', { name: 'Someday', customer, billing: 'fixed', price: 70000 })
      x.create('project', { name: 'Campaign', customer, state: 'lead', expected: 300000, due: day })
    }), day)
    await page.evaluate(() => window.__ctx.go('finance/overview'))
    await T('finance-ahead').focus()
    await page.keyboard.press('Enter')
    await T('ahead-page').waitFor()
    await waitFor(page, 'ahead-money-say', '$700 more has no day yet')
    t.eq([await T('ahead-sums').locator(q('group-sum')).filter({ hasText: '$' }).allTextContents(), await T('ahead-sums').locator(q('group-title')).last().textContent()], [['$4,000, $3,000 if leads come'], 'No day yet'], 'a lead is never added to what is sure')
    t.eq(await T('ahead-sums').locator(q('row-line')).allTextContents().then((all) => all.map((one) => one.split(' \u00b7 ').pop()).sort()), ['A guess, if the lead comes', 'The rest of the price, when it is finished', 'The rest of the price, when it is finished'], 'every row says where it comes from')
    const mark = T('ahead-months').locator(q('chart-mark')).filter({ hasNot: page.locator('x') })
    const named = await mark.evaluateAll((all) => all.findIndex((one) => one.getAttribute('aria-label').includes('$4,000')))
    await mark.nth(named).focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq(await page.evaluate(() => document.activeElement.closest('[data-group]') && document.activeElement.closest('[data-test="ahead-sums"]') !== null), true, 'a month in the drawing leads to its rows')
    t.eq(page.errors, [], 'no error in the console')
  },
  'the two days on the page of a project': async () => {
    const page = await open({})
    const T = on(page)
    const id = await page.evaluate(() => window.planfile.store.tx('Seed', (x) => x.create('project', { name: 'Shop', budget: 2400 })))
    await page.evaluate((id) => window.__ctx.go('project/' + id), id)
    await T('project-due').fill('2031-01-15')
    await page.keyboard.press('Tab')
    await settled(page)
    t.eq([await page.evaluate((id) => window.planfile.store.get(id).due, id), (await T('project-page').textContent()).includes('finish by Jan 15, 2031')], ['2031-01-15', true], 'what is said there is kept, and stands among the facts')
    await page.evaluate(() => window.__ctx.go('work/projects'))
    await waitFor(page, 'work-page', 'Finish by Jan 15, 2031')
    t.eq(page.errors, [], 'the list of projects says it where nothing else is planned')
  },
}
await Promise.all(Object.entries(stories).map(([name, run]) => run().catch((err) => t.ok(false, name + ': ' + String(err).split('\n').slice(0, 6).join(' | ')))))
await b.close()
t.done()
