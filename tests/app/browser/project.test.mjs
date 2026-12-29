// The page of a project (docs/app/DESIGN.md, section 15): its steps say what became of each and how far the work is, the hours
// climb towards the budget, a colour can be chosen, and the people one talks to stand beside it. On a wide screen by keyboard,
// and by touch on a small phone.
import { suite } from '../../lib/assert.mjs'
import { fileWith } from '../../lib/browser.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addInvoice, addPayment, issue } from '../../../src/parts/bill-actions.js'
import { unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addContact, addLead, startWork } from '../../../src/parts/crm-actions.js'
import { acceptQuote, agreeSpec, giveOut } from '../../../src/parts/paper-actions.js'
import { dayOf } from '../../../src/parts/time-count.js'
import { shortDay } from '../../../src/parts/time-days.js'

const t = suite('project')
const b = await launchApp()
const NOW = Date.now()
const moment = (n) => NOW + n * 864e5
const day = (n) => dayOf(moment(n))

/** One project that went all the way, with a budget of ten hours and six of them used, and one that is still a lead. */
function file() {
  let ms = moment(-60)
  const now = () => (ms += 5)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'seed' }), now, rand: Math.random })
  const make = (type, fields) => store.tx('Add', (x) => x.create(type, fields))
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank' }))
  const bakery = addClient(store, { name: 'Harbor Bakery', contact: 'Mia Torres', email: 'mia@harbor.example' })
  const shop = addLead(store, { name: 'Online shop', client: { id: bakery }, source: 'Referral' })
  const anna = addContact(store, { id: bakery }, { name: 'Anna Berg', role: 'Owner', phone: '555 0100' })
  store.tx('Contact', (x) => x.update(shop, { contact: anna }))
  const paper = (kind) => {
    const doc = make('document', { kind, project: shop, title: 'Online shop' })
    make('line', { document: doc, role: 'item', text: 'All of it', price: kind === 'quote' ? 300000 : null })
    giveOut(store, doc, { today: day(-40), now: moment(-40) })
    return doc
  }
  agreeSpec(store, paper('spec'), day(-38))
  const quote = paper('quote')
  make('line', { document: quote, role: 'item', text: 'And a little more', price: 50000 })
  giveOut(store, quote, { today: day(-36), now: moment(-36) })
  const picked = store.children(quote, 'line').map((line) => line.id)
  acceptQuote(store, quote, { picked, billing: 'fixed', price: 350000, budget: 600 }, day(-35))
  for (const [n, minutes] of [[-20, 90], [-12, 120], [-5, 90], [-2, 60]]) make('time', { project: shop, projectName: 'Online shop', day: day(n), minutes, billable: true })
  const bill = (cents, n) => {
    const doc = addInvoice(store, { client: { id: bakery }, picks: [{ work: unbilled(store).find((one) => one.key === shop), price: cents, times: [] }] })
    issue(store, doc, { today: day(n), now: moment(n), name: 'Laptop' })
    return doc
  }
  const [first] = [bill(100000, -10), bill(250000, -3)]
  addPayment(store, first, { day: day(-4), amount: 100000 })
  const menu = addLead(store, { name: 'Menu cards', client: { id: bakery } })
  const sign = addLead(store, { name: 'Shop sign' })
  startWork(store, sign)
  return { text: fileWith(b.html, store.data()), ids: { shop, menu, sign, anna } }
}
const seeded = file()
const { ids } = seeded
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const tools = (page) => {
  page.setDefaultTimeout(4000)
  const T = (name) => page.locator(q(name))
  const act = (how) => async (what) => {
    await (typeof what === 'string' ? page.locator(q(what) + ':visible') : what).first()[how]()
    await settled(page)
  }
  const go = async (path) => {
    await page.evaluate((to) => window.__ctx.go(to), path)
    await settled(page)
  }
  const press = async (key) => {
    await page.keyboard.press(key)
    await settled(page)
  }
  const step = async (id) => [await T('tab-state-' + id).textContent(), await T('tab-' + id).getAttribute('data-done')]
  const focus = () => page.evaluate(() => document.activeElement.dataset.test)
  const colour = (id = ids.shop) => page.evaluate((one) => window.planfile.store.get(one).color ?? null, id)
  return { T, tap: act('tap'), click: act('click'), go, press, step, focus, colour }
}

const stories = {
  'one that went all the way, by keyboard on a wide screen': async () => {
    const page = await b.open({ text: seeded.text, width: 1440, height: 900 })
    const { T, go, press, step, focus, colour, click } = tools(page)
    await go('project/' + ids.shop)
    t.eq([await step('lead'), await step('spec'), await step('quote'), await step('work'), await step('invoices')], [['Referral', 'true'], ['Agreed ' + shortDay(day(-38)), 'true'], ['Accepted, version 2', 'true'], ['6:00 of 10:00 h', 'false'], ['1 of 2 paid', 'false']], 'each step says what became of it, and is ticked off when it is over')
    const part = () => T('tab-work').locator('.pf-step-part i').evaluate((el) => [el.style.width, el.style.getPropertyValue('--pf-ink')])
    t.eq((await part())[0], '60%', 'the work shows how much of its time is used')
    const tops = await page.evaluate(() => ['project-budget-card', 'project-tasks', 'project-boards'].map((name) => document.querySelector('[data-test="' + name + '"]').getBoundingClientRect().top))
    t.ok(tops[0] < tops[1] && tops[1] < tops[2], 'the hours against the budget stand first, then the tasks and the boards', tops)
    t.eq([await T('budget-used').textContent(), (await T('budget-says').textContent()).startsWith('At this pace the budget lasts until about ')], ['6:00 used, 4:00 h left', true], 'and say what is left, and for how long')

    // ---- its colour ----
    await T('record-mark').focus()
    await press('Enter')
    t.eq(await focus(), 'project-colour-usual', 'its mark opens the colours, on the one it has')
    await T('project-colour-pink').focus()
    await press('Enter')
    t.eq([await colour(), (await part())[1], await focus(), await T('project-colour').textContent()], ['pink', 'var(--pf-draw-pink)', 'record-mark', 'ColourPink'], 'the one chosen is everywhere on the page at once')
    await go('project/' + ids.shop + '/lead')
    t.eq([await T('project-colour').textContent(), await T('project-client').count(), await T('project-people').isVisible()], ['ColourPink', 1, true], 'its first step has the same, and says once whom it is for')

    // ---- the people ----
    const people = T('project-people')
    t.eq([await people.locator(q('row-title')).allTextContents(), await people.locator(q('row-line')).first().textContent(), await people.locator(q('row-facts')).first().textContent()], [['Anna Berg', 'Mia Torres'], 'Owner', '555 0100'], 'the one of this project stands first, with how to reach them')
    await people.locator(q('row-open')).first().focus()
    await press('Enter')
    t.eq(await T('edit-contact').isVisible(), true, 'a press opens them')
    await press('Escape')
    await click('people-add')
    await T('new-contact-name').fill('Ben Ode')
    await press('Enter')
    t.eq(await people.locator(q('row-title')).allTextContents(), ['Anna Berg', 'Mia Torres', 'Ben Ode'], 'and another one is added there')

    // ---- to the end ----
    await page.evaluate((id) => {
      const { store } = window.planfile
      store.tx('Pay', (x) => x.create('payment', { document: store.list('document').filter((doc) => store.value(doc, 'kind') === 'invoice').map((doc) => doc.id).find((doc) => !store.list('payment').some((one) => store.value(one, 'document') === doc)), day: new Date().toLocaleDateString('sv'), amount: 250000 }))
      return id
    }, ids.shop)
    await settled(page)
    t.eq(await step('invoices'), ['All 2 paid', 'true'], 'once all of it is paid that step is over too')
    await click('next-finish')
    t.eq((await step('work'))[1], 'true', 'and so is the work, when it is finished')
    t.eq(page.errors, [], 'no error in the console')
  },
  'a lead, and one without a client': async () => {
    const page = await b.open({ text: seeded.text, width: 1280, height: 800 })
    const { T, go, step, click } = tools(page)
    await go('project/' + ids.menu)
    t.eq([(await step('lead'))[1], await T('tab-state-lead').isVisible(), (await step('invoices'))[1]], ['false', false, 'false'], 'nothing is ticked off before it happened')
    await click('next-start')
    t.eq([await step('lead'), await T('project-budget-card').isVisible()], [['Won', 'true'], false], 'once work begins the first step is over, and hours are drawn when there are some')
    await go('project/' + ids.sign)
    t.eq([await T('project-people').isVisible(), await T('project-client').isVisible()], [false, true], 'without a client there is nobody to show, and a field to choose one')
    t.eq(page.errors, [], 'no error in the console')
  },
  'by touch on a small phone': async () => {
    const page = await b.open({ text: seeded.text, width: 320, height: 640, touch: true })
    const { T, tap, go, colour, step } = tools(page)
    await tap('page-work')
    await tap(T('row').filter({ has: page.locator(q('row-title'), { hasText: 'Online shop' }) }).locator(q('row-open')))
    t.eq([await step('work'), await fits(page)], [['6:00 of 10:00 h', 'false'], true], 'the steps are rows that say how far it is')
    await tap('tab-work')
    t.eq([await T('budget-chart').isVisible(), await fits(page)], [true, true], 'the hours are drawn on a phone too')
    await tap('project-colour')
    await tap('project-colour-teal')
    t.eq([await colour(), await T('project-colour').textContent()], ['teal', 'ColourTeal'], 'a colour is chosen by touch')
    await go('project/' + ids.shop + '/activity')
    t.eq([await T('feed').isVisible(), await T('project-people').isVisible(), await fits(page)], [true, false, true], 'what happened has a page of its own, with nothing above it')
    t.eq(page.errors, [], 'no error in the console')
  },
}
await Promise.all(Object.entries(stories).map(([name, run]) => run().catch((error) => t.ok(false, name + ': ' + (error.stack || error)))))
await b.close()
t.done()
