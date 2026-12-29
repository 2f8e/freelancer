// Leads and Quotes (docs/app/DESIGN.md, section 15): who waits for a word and for how long, where work comes from, and which
// quotes nobody answered. By touch on a small phone, and by keyboard; tables sort by what a number means, not by its letters.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('sales-pages')
const b = await launchApp()
const seed = async (page) => {
  await page.evaluate(() => {
    const { store } = window.planfile
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
    const at = (n) => new Date(Date.now() + n * 864e5).toISOString()
    store.tx('Seed', (x) => {
      x.update('ws', { name: 'Swift Studio' })
      const bakery = x.create('customer', { name: 'Harbor Bakery', source: 'Referral' })
      const cycles = x.create('customer', { name: 'Northwind Cycles' })
      const project = (name, customer, more) => x.create('project', { name, customer, ...more })
      const spoke = (id, n) => x.create('activity', { kind: 'call', project: id, text: 'Talked', at: at(n) })
      const quote = (on, customer, title, cents, out, answer, more = {}) => {
        const doc = x.create('document', { kind: 'quote', project: on, customer, title, ...(answer ? { answer, answerDay: day(out + 3) } : {}) })
        if (out === null) return x.create('line', { document: doc, role: 'item', text: 'All of it', price: cents })
        const copy = { kind: 'quote', day: day(out), until: day(out + 30), currency: 'USD', billing: 'fixed', items: [{ id: 'i_1', text: 'All of it', sum: cents }], totals: { net: cents, tax: 0, total: cents }, to: { name: 'Client' }, paper: { title: 'Quote', from: {}, to: {}, blocks: [] }, ...more }
        return x.create('version', { document: doc, kind: 'quote', number: 1, at: at(out), title, project: on, copy })
      }
      const [menu, shop, poster, signup] = [project('Menu cards', bakery, { state: 'lead', expected: 90000 }), project('Autumn window', bakery, { state: 'lead', expected: 140000 }), project('Poster', cycles, { state: 'lead' }), project('Workshop signup', cycles, { state: 'lead', expected: 100 })]
      spoke(menu, -2)
      spoke(shop, -19)
      spoke(poster, -10)
      spoke(signup, -12)
      x.create('activity', { kind: 'follow-up', project: poster, text: 'Call them', due: day(3) })
      const [done, guide] = [project('Online shop', bakery), project('Bike guide', cycles)]
      quote(signup, cycles, 'Workshop signup', 290000, -12)
      quote(guide, cycles, 'Bike guide', 1100000, -3)
      quote(done, bakery, 'Online shop', 480000, -40, 'accepted')
      quote(done, bakery, 'Second language', 60000, -45, 'declined')
      quote(menu, bakery, 'Menu cards', 95000, null)
      quote(done, bakery, 'Newsletter', 20000, -100)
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
  const titles = async () => {
    await settled(page)
    return T('row-title').allTextContents()
  }
  /** What stands under one heading, in the order of the rows. */
  const cells = async (col) => {
    await settled(page)
    return page.locator(q('row-cell') + '[data-col="' + col + '"] .pf-tcell-words').allTextContents()
  }
  return { T, tap: act('tap'), click: act('click'), titles, cells, row: (name) => T('row').filter({ has: page.locator(q('row-title'), { hasText: name }) }) }
}

const stories = {
  'leads on a small phone': async () => {
    const page = await b.open({ text: b.html, width: 320, height: 640, touch: true })
    const { T, tap, titles, row } = tools(page)
    await tap('page-sales')
    t.eq([await T('leads-figures').isVisible(), await T('leads-waits').isVisible(), await T('none').isVisible()], [false, false, true], 'without a lead there is nothing to draw, only what to do')
    await seed(page)
    t.eq([await titles(), await fits(page)], [['Autumn window', 'Workshop signup', 'Poster', 'Menu cards'], true], 'the longest silence stands first')
    t.eq(await T('leads-page').evaluate((el) => { const [list, chart] = ['leads', 'leads-waits'].map((one) => el.querySelector('[data-test="' + one + '"]').getBoundingClientRect().top); return list < chart }), true, 'on a phone the list comes before the drawings')
    t.eq([await row('Autumn window').locator(q('row-act')).textContent(), await row('Workshop signup').locator(q('row-act')).textContent(), await row('Poster').locator(q('row-act')).isVisible()], ['Plan next step', 'Plan a follow-up', false], 'what nothing is planned for says so, with a button that does it')
    await tap(row('Autumn window').locator(q('row-act')))
    await T('new-follow-due').fill('tomorrow')
    await tap('new-follow-go')
    await settled(page)
    t.eq([await page.evaluate(() => { const { store } = window.planfile; return store.list('activity').filter((one) => one.kind === 'follow-up').map((one) => store.value(store.get(one.project), 'name')).sort() }), await row('Autumn window').locator(q('row-act')).isVisible()], [['Autumn window', 'Poster'], false], 'it is planned in a small window, and the row asks no more')
    await tap('leads-which-quote')
    t.eq([await titles(), await T('leads-which-lead').textContent()], [['Workshop signup'], 'No quote yet 3'], 'leads whose quote is out can be seen alone, and each choice says how many it has')
    t.eq(page.errors, [], 'no error in the console')
  },
  'leads by keyboard': async () => {
    const page = await b.open({ text: b.html })
    const { T, click, titles, cells } = tools(page)
    await seed(page)
    await click('view-sales-leads')
    t.eq(await page.locator(q('leads-figures') + ' ' + q('figure')).evaluateAll((all) => all.map((el) => [el.getAttribute('data-id'), el.querySelector('strong, b, .pf-figure-value') ? el.querySelector('strong, b, .pf-figure-value').textContent : ''])), [['leads', '$2,300'], ['out', '$14,100'], ['won', '$4,800'], ['reply', '3 days']], 'the figures')
    t.eq(await cells('last'), ['19 days ago', '12 days ago', '10 days ago', '2 days ago'], 'when somebody spoke to them last')
    await T('leads-by-amount').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq(await T('row-amount').allTextContents().then((all) => all.filter(Boolean)), ['$2,900', '~$1,400', '~$900'], 'sorted by what it is worth: a sum, not its letters')
    await page.keyboard.press('Enter')
    t.eq((await titles())[0], 'Menu cards', 'and the other way round')
    await T('leads-by-last').focus()
    await page.keyboard.press('Enter')
    t.eq((await cells('last'))[0], '19 days ago', '19 days are more than 2')
    const dot = page.locator(q('leads-ages') + ' button[aria-label^="Autumn window"]')
    t.ok((await dot.getAttribute('aria-label')).includes('last contact 19 days ago'), 'a dot says what it is', await dot.getAttribute('aria-label'))
    await dot.focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([(await where(page)).startsWith('project/'), await T('record-name').inputValue()], [true, 'Autumn window'], 'and leads to it')
    t.eq(page.errors, [], 'no error in the console')
  },
  'where work comes from': async () => {
    const page = await b.open({ text: b.html, width: 320, height: 640, touch: true })
    const { T, tap } = tools(page)
    await seed(page)
    await tap('page-sales')
    t.eq([await T('leads-sources').isVisible(), await T('leads-hint').isVisible()], [true, false], 'one client has a source, so there is something to say')
    t.ok((await T('leads-sources').textContent()).includes('Referral') && (await T('leads-sources').textContent()).includes('Not written down'), 'and what is not known is said', await T('leads-sources').textContent())
    await page.evaluate(() => { const { store } = window.planfile; window.__ctx.go('customer/' + store.list('customer').find((one) => one.name === 'Northwind Cycles').id) })
    await settled(page)
    await tap('tab-details')
    await tap('client-source')
    const options = await page.locator('.pf-pick-row').allTextContents()
    t.ok(options.some((one) => one.startsWith('Referral')) && options.some((one) => one.startsWith('Website')), 'what was written before can be chosen, and what is common', options.join('|'))
    await tap(page.locator('.pf-pick-row', { hasText: 'Website' }))
    t.eq([await page.evaluate(() => window.planfile.store.list('customer').find((one) => one.name === 'Northwind Cycles').source), await fits(page)], ['Website', true], 'one tap writes it down')
    t.eq(page.errors, [], 'no error in the console')
  },
  'quotes on a small phone': async () => {
    const page = await b.open({ text: b.html, width: 320, height: 640, touch: true })
    const { T, tap, titles, cells, row } = tools(page)
    await tap('page-sales')
    await tap('viewtab-sales-quotes')
    t.eq(await T('none').isVisible(), true, 'without one it says what a quote is for')
    await seed(page)
    t.eq([await T('group-title').allTextContents(), await titles(), await fits(page)], [['Waiting for an answer', 'Not given out yet', 'Accepted', 'Declined'], ['Newsletter', 'Workshop signup', 'Bike guide', 'Menu cards', 'Online shop', 'Second language'], true], 'who waits longest stands first')
    t.eq((await cells('answer')).slice(0, 3), ['waiting 100 days', 'waiting 12 days', 'waiting 3 days'], 'each says for how long')
    t.eq(await T('quotes-lead').textContent(), 'Three are out, worth $14,100. Two have had no answer for too long, the oldest for 100 days.', 'and the page says it in a sentence')
    t.eq([await row('Workshop signup').locator(q('row-act')).isVisible(), await row('Bike guide').locator(q('row-act')).isVisible()], [true, false], 'three days are not long')
    for (const [which, title] of [['out', 'Newsletter'], ['draft', 'Menu cards'], ['accepted', 'Online shop'], ['declined', 'Second language']]) {
      await tap('quotes-which-' + which)
      t.eq((await titles())[0], title, 'only those: ' + which)
    }
    await tap('quotes-which-out')
    await tap(row('Bike guide').locator(q('row-more')))
    await tap('quote-accept')
    await tap('accept-go')
    await page.evaluate(() => window.__ctx.go('sales/quotes'))
    t.eq([await titles(), await T('quotes-which-accepted').textContent()], [['Newsletter', 'Workshop signup'], 'Accepted 2'], 'an answer can be written down from the list')
    t.eq(page.errors, [], 'no error in the console')
  },
  'quotes by keyboard': async () => {
    const page = await b.open({ text: b.html })
    const { T, click, titles } = tools(page)
    await seed(page)
    await click('view-sales-quotes')
    await T('quotes-by-amount').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq((await T('row-amount').allTextContents()).slice(0, 3), ['$11,000', '$4,800', '$2,900'], '$11,000 is more than $4,800')
    await T('quotes-by-answer').focus()
    await page.keyboard.press('Enter')
    t.eq(await titles(), ['Newsletter', 'Workshop signup', 'Bike guide', 'Online shop', 'Second language', 'Menu cards'], 'by the answer: who waits longest, then the last answer, then what nobody has')
    await T('quotes-by-out').focus()
    await page.keyboard.press('Enter')
    t.eq((await titles()).slice(0, 3), ['Bike guide', 'Workshop signup', 'Online shop'], 'by the day it went out, also across the turn of a year')
    await T('quotes-search').fill('harbor')
    t.eq((await titles()).sort(), ['Menu cards', 'Newsletter', 'Online shop', 'Second language'], 'the search finds a client')
    t.eq(page.errors, [], 'no error in the console')
  },
  'a quote is written': async () => {
    const page = await b.open({ text: b.html })
    const { T, titles } = tools(page)
    await seed(page)
    await page.evaluate(() => { const { store } = window.planfile; window.__ctx.go('document/' + store.list('document').find((one) => one.title === 'Menu cards').id) })
    await titles()
    t.eq([await T('paper-total').textContent(), await T('paper-earns').isVisible()], ['Total $950', false], 'without its time an hour cannot be said')
    await T('line-minutes').fill('10h')
    await page.keyboard.press('Tab')
    await settled(page)
    t.eq(await T('paper-earns').textContent(), 'That is $95 for an hour of your time. Only you see this.', 'with it, it is')
    t.eq((await T('preview').textContent()).includes('$95 for'), false, 'and the client never sees it')
    await T('add-item').click()
    await settled(page)
    t.eq(await T('paper-earns').isVisible(), false, 'an item without price or time makes it unknown again')
    const inView = async () => T('paper-total').evaluate((el) => { const box = el.getBoundingClientRect(); return box.bottom <= innerHeight && box.top > 0 })
    for (let i = 0; i < 4; i++) await T('add-item').click()
    await page.evaluate(() => { document.querySelector('.pf-page').scrollTop = 300 })
    await settled(page)
    t.eq([await inView(), await T('preview').evaluate((el) => el.getBoundingClientRect().top < innerHeight / 2)], [true, true], 'the total and the preview stay in sight while somebody writes')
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
