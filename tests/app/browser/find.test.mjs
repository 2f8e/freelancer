// Search (src/shell/finder.js) over what Freelancer has, and Settings, which it leads to: what somebody types who does not
// know where a thing stands. On a small phone and by keyboard.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('find')
const b = await launchApp()
const seed = (page) => page.evaluate(() => {
  const at = new Date()
  const two = (n) => String(n).padStart(2, '0')
  window.planfile.store.tx('Seed', (x) => {
    const client = x.create('customer', { name: 'Harbor Bakery' })
    const shop = x.create('project', { name: 'Online shop', customer: client, rate: 9000 })
    x.create('board', { name: 'Shop launch', project: shop })
    x.create('time', { project: shop, projectName: 'Online shop', day: at.getFullYear() + '-' + two(at.getMonth() + 1) + '-' + two(at.getDate()), minutes: 90, billable: true, rate: 9000, note: 'Shop window' })
  })
})
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  await seed(page)
  await settled(page)
  return page
}

const stories = {
  'by keyboard': async () => {
    const page = await open()
    const T = (name) => page.locator(q(name))
    const look = async (words) => {
      await T('find-input').fill(words)
      await settled(page)
    }
    const kind = (id) => page.locator('[data-kind="' + id + '"] ' + q('find-row'))
    await page.keyboard.press('/')
    await look('shop')
    const colour = (id) => kind(id).first().locator('.pf-tile').evaluate((el) => [el.textContent, getComputedStyle(el).backgroundImage])
    const [project, board, time] = [await colour('project'), await colour('board'), await colour('time')]
    t.eq([project[0], board, time], ['OS', project, project], 'a project, its board and its time have one mark, the same everywhere')
    t.ok(/^Shop window\w{3}, \w{3} \d+ \u00b7 1:30 h \u00b7 Online shop$/.test((await kind('time').first().textContent()).replace(/^OS/, '')), 'time says its day as every page does', await kind('time').first().textContent())
    const found = {}
    for (const words of ['tax', 'currency', 'theme', 'csv', 'reminder', 'estimates', 'backup', 'dropbox']) {
      await look(words)
      found[words] = (await kind('settings').locator('.pf-find-title').allTextContents())[0]
    }
    t.eq(found, { tax: 'Business', currency: 'Workspace', theme: 'General', csv: 'Export', reminder: 'Business', estimates: 'Boards', backup: 'History', dropbox: 'Connections' }, 'what is set somewhere is found by what it is')
    await look('letter a4')
    await page.keyboard.press('Enter')
    await T('settings').waitFor()
    t.eq([await T('set-biz-paperSize').isVisible(), await T('set-business').locator('h2').allTextContents()], [true, ['Quotes', 'Tax and paper', 'Invoices', 'What your emails say']], 'and opens there, in parts that say what they are for')
    t.eq(page.errors, [], 'no error in the console')
  },
  'on a small phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = (name) => page.locator(q(name))
    await T('search').tap()
    await T('find-input').fill('shop')
    await settled(page)
    t.eq(await page.evaluate(() => { const box = document.querySelector('[data-test="find"]'); return [box.scrollWidth <= box.clientWidth, Array.from(box.querySelectorAll('[data-test="find-row"]')).every((el) => el.getBoundingClientRect().height >= 40)] }), [true, true], 'what was found fits, and can be pressed')
    await T('find-input').fill('tax')
    await settled(page)
    await page.locator('[data-kind="settings"] ' + q('find-row')).tap()
    await T('set-biz-taxRate').scrollIntoViewIfNeeded()
    t.eq([await T('set-biz-taxRate').isVisible(), await page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth)], [true, true], 'the tax is two presses away')
    t.eq(page.errors, [], 'no error in the console')
  },
}
await Promise.all(Object.entries(stories).map(async ([name, run]) => {
  try {
    await run()
  } catch (err) {
    t.ok(false, name + ': ran to the end', String(err && err.message).split('\n')[0])
  }
}))
await b.close()
t.done()
