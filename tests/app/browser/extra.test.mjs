// Extra work, as somebody uses it (docs/app/DESIGN.md, section 6): from the page of a project on a small phone to a higher price,
// and back; and beside hours, by keyboard.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('extra-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const seed = async (page, fields) => {
  const ids = await page.evaluate((fields) => {
    const ids = {}
    window.planfile.store.tx('Seed', (t) => {
      t.update('ws', { name: 'Swift Studio' })
      ids.client = t.create('customer', { name: 'Harbor Bakery' })
      ids.web = t.create('project', { name: 'New shop', customer: ids.client, state: 'open', ...fields })
    })
    return ids
  }, fields)
  await settled(page)
  return ids
}
const project = (page, id) => page.evaluate((id) => { const rec = window.planfile.store.get(id); return [rec.billing || 'hourly', rec.price ?? null, rec.rate ?? null, rec.budget ?? null] }, id)
/** Somebody has the quote on show. */
const giveOut = async (page, press) => {
  await press('paper-give')
  await press('give-how-none')
  await press('give-go')
}

const stories = {
  'a price goes up, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    const { web } = await seed(page, { billing: 'fixed', price: 350000, budget: 2400 })
    await tap('page-work')
    await tap('row-open')
    await tap('tab-work')
    t.eq([(await T('extra-says').textContent()).startsWith('They want something that was not agreed?'), await fits(page)], [true, true], 'it stands on the page of the project, and says what it is for')
    await tap('extra-new')
    await tap('new-extra-go')
    t.eq(await T('new-extra-text-wrong').textContent(), 'Say what it is.', 'it has to be something')
    await T('new-extra-text').fill('Blog')
    await T('new-extra-price').fill('500')
    await T('new-extra-minutes').fill('5h')
    t.eq([await T('new-extra-told').textContent(), await fits(page)], ['Once they accept, the price goes from $3,500 to $4,000, and the time from 40 h to 45 h.', true], 'the window says what will come of it')
    await tap('new-extra-go')
    await tap('tab-write')
    t.eq([await T('line-text').inputValue(), await T('line-price').inputValue(), await project(page, web)], ['Blog', '$500', ['fixed', 350000, null, 2400]], 'a small quote, and nothing has changed')
    await tap('record-up')
    await giveOut(page, tap)
    await tap('paper-accept')
    t.eq([(await T('accept-form').locator('.pf-form-intro').textContent()).startsWith('\u201cNew shop\u201d gets 1 more task. It comes on top of what was agreed before.'), await T('accept-price').inputValue(), await fits(page)], [true, '$4,000', true], 'accepting says that it comes on top')
    await tap('accept-go')
    t.eq(await project(page, web), ['fixed', 400000, null, 2700], 'price and time are higher')
    t.eq([await T('extra-says').textContent(), await T('project-extra').locator(q('row-state')).textContent(), await fits(page)], ['$3,500 was agreed first, and $500 on top: $4,000.', 'Accepted', true], 'the project says what it is made of')
    await T('project-extra').locator(q('row-open')).tap()
    await settled(page)
    await tap('record-more')
    await tap('paper-unanswer')
    t.eq([(await T('toast').last().textContent()).includes('$500 is off the price of the project'), await project(page, web)], [true, ['fixed', 350000, null, 2400]], 'an answer that was a mistake takes its price along')
    t.eq(page.errors, [], 'no error in the console')
  },

  'a fixed price beside hours, by keyboard': async () => {
    const page = await open()
    const T = on(page)
    const press = async (name) => {
      await page.locator(q(name) + ':visible').first().focus()
      await page.keyboard.press('Enter')
      await settled(page)
    }
    const { web } = await seed(page, { billing: 'hourly', rate: 9000 })
    await page.evaluate((id) => window.__ctx.go('project/' + id), web)
    await settled(page)
    await press('record-more')
    await press('project-menu-extra')
    await T('new-extra-text').fill('Logo')
    await T('new-extra-minutes').fill('2h')
    t.eq([await T('new-extra-price').count(), await T('new-extra-told').textContent()], [0, 'Once they accept, it comes to about $180.'], 'on a project by the hour, hours are asked for')
    await press('new-extra-go')
    await press('paper-fixed')
    await T('line-price').fill('800')
    await T('line-price').blur()
    await settled(page)
    await giveOut(page, press)
    await press('paper-accept')
    t.eq([(await T('accept-form').locator('.pf-form-intro').textContent()).includes('It is billed by the hour, and stays so.'), await T('accept-bill').isChecked(), await T('accept-rate').count()], [true, true, 0], 'it says that the project stays as it is')
    await press('accept-go')
    t.eq([await project(page, web), await T('line-text').inputValue(), await T('paper-total').textContent()], [['hourly', null, 9000, null], 'Logo', 'Total $800'], 'and its price stands on an invoice of its own')
    await page.keyboard.press('Control+z')
    await settled(page)
    t.eq(await page.evaluate(() => window.planfile.store.list('document').length), 1, 'Undo takes it back in one step')
    t.eq(page.errors, [], 'no error in the console')
  },
}
for (const [name, story] of Object.entries(stories)) {
  try {
    await story()
  } catch (err) {
    t.ok(false, name, err.message.split('\n').slice(0, 5).join(' '))
  }
}
await b.close()
t.done()
