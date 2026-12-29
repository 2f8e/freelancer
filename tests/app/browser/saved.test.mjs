// The price list and templates, as somebody uses them (docs/app/DESIGN.md, section 6): from the first screen on a small phone
// to a quote that has them, and by keyboard from a paper that is there to the next one.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('saved-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form, .pf-fs-main, .fl-line-top')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const small = (page) => page.evaluate(() => Array.from(document.querySelectorAll('[data-test="from-list"] .pf-item-main, .fl-line-tools button, .fl-adds button')).filter((el) => el.offsetParent && (el.offsetHeight < 40 || el.offsetWidth < 40)).map((el) => el.textContent || el.getAttribute('aria-label')))
const seed = async (page) => {
  const ids = await page.evaluate(() => {
    const ids = {}
    window.planfile.store.tx('Seed', (t) => {
      t.update('ws', { name: 'Swift Studio' })
      ids.client = t.create('customer', { name: 'Harbor Bakery' })
      ids.web = t.create('project', { name: 'New shop', customer: ids.client, state: 'lead' })
    })
    return ids
  })
  await settled(page)
  return ids
}
const values = (all) => all.evaluateAll((list) => list.map((one) => one.value))

const stories = {
  'the list is written and used, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    const { web } = await seed(page)
    await tap('page-sales')
    t.eq(await T('views-sales').locator('.pf-view-btn > span:not(.pf-count)').evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 0.5).length), 0, 'every view of Sales has its whole name')
    await tap('viewtab-sales-prices')
    t.eq([(await T('none').textContent()).startsWith('Nothing in your list yet'), await fits(page)], [true, true], 'an empty page says what it is for')
    await tap('saved-first')
    await tap('new-saved-go')
    t.eq([await T('new-saved-text-wrong').textContent(), await fits(page)], ['Give it a name.', true], 'it needs a name')
    await T('new-saved-text').fill('Logo')
    await T('new-saved-price').fill('800')
    await tap('new-saved-go')
    t.eq([await T('row-title').allTextContents(), await T('row-amount').allTextContents(), await fits(page)], [['Logo'], ['$800'], true], 'it stands in the list')
    await tap('saved-new')
    await T('new-saved-text').fill('Care')
    await T('new-saved-price').fill('90')
    await tap('new-saved-per-hour')
    await tap('new-saved-more')
    await T('new-saved-minutes').fill('2h')
    t.ok(await fits(page), 'the window fits')
    await tap('new-saved-go')
    await tap('saved-new')
    await tap('new-saved-kind-text')
    t.eq([await T('new-saved-price').isVisible(), await T('new-saved-words').isVisible()], [false, true], 'a text has no price')
    await T('new-saved-text').fill('Terms of payment')
    await T('new-saved-words').fill('Half when we begin, the rest on delivery.')
    await tap('new-saved-go')
    t.eq([await T('row-title').allTextContents(), await T('row-amount').first().textContent(), await fits(page)], [['Care', 'Logo', 'Terms of payment'], '$90 an hour', true], 'items first, then texts')
    // onto a quote
    await page.evaluate((id) => window.__ctx.go('project/' + id + '/quote'), web)
    await settled(page)
    await tap('quote-first')
    await tap('tab-write')
    t.eq([await fits(page), await small(page)], [true, []], 'the tools of a block fit and can be pressed')
    await tap('add-saved')
    t.eq([await T('from-list').locator(q('row-title')).allTextContents(), await T('from-list-search').isVisible(), await fits(page), await small(page)], [['Care', 'Logo', 'Terms of payment'], false, true, []], 'all of them, and nothing to search in so few')
    await T('from-list').locator(q('row-open')).nth(1).tap()
    await settled(page)
    await T('from-list').locator(q('row-open')).nth(0).tap()
    await settled(page)
    await T('from-list').locator(q('row-open')).nth(2).tap()
    await settled(page)
    t.eq(await T('from-list').locator(q('row-state')).allTextContents(), ['Added', 'Added', 'Added'], 'it stays open for the next, and says what it did')
    await tap('from-list-close')
    t.eq([await values(T('line-text')), await values(T('line-price')), await T('paper-total').textContent(), await fits(page)], [['Logo', 'Care', 'Half when we begin, the rest on delivery.'], ['$800', '$180'], 'Total $980 \u00b7 2 h', true], 'they are on the quote, an hour as what its time costs')
    await tap('page-sales')
    await tap('viewtab-sales-prices')
    await T('row-open').nth(1).tap()
    await settled(page)
    await T('saved-price').fill('900')
    await T('saved-price').blur()
    await settled(page)
    t.ok(await fits(page), 'the window of an item fits')
    await tap('saved-delete')
    t.eq(await T('row-title').allTextContents(), ['Care', 'Terms of payment'], 'an item can be changed and deleted')
    t.eq(page.errors, [], 'no error in the console')
  },

  'from a paper that is there to the next one, by keyboard': async () => {
    const page = await open()
    const T = on(page)
    const press = async (name, nth = 0) => {
      await T(name).nth(nth).focus()
      await page.keyboard.press('Enter')
      await settled(page)
    }
    const { web } = await seed(page)
    await page.evaluate((id) => window.__ctx.go('project/' + id + '/quote'), web)
    await settled(page)
    await press('quote-first')
    t.eq(await T('line-keep').first().isDisabled(), true, 'an empty item is not kept')
    await press('add-saved')
    t.eq((await T('from-list').locator(q('none')).textContent()).startsWith('Your list is empty'), true, 'an empty list says how something gets there')
    await press('from-list-close')
    await T('line-text').first().focus()
    await page.keyboard.type('Design')
    await T('line-price').first().focus()
    await page.keyboard.type('1500')
    await page.keyboard.press('Enter')
    await settled(page)
    await press('line-keep')
    t.eq((await T('toast').last().textContent()).includes('\u201cDesign\u201d is in your price list now'), true, 'the star keeps an item')
    await press('line-keep')
    t.eq((await T('toast').last().textContent()).includes('is in your price list as it is here'), true, 'a second time it says so')
    await press('record-more')
    await press('paper-template')
    t.eq(await T('as-template-name').inputValue(), 'New shop', 'a template has the name of the paper at first')
    await T('as-template-name').fill('Small shop')
    await page.keyboard.press('Enter')
    await press('as-template-go')
    t.eq(await page.evaluate(() => window.planfile.store.list('template').map((one) => one.name)), ['Small shop'], 'kept')
    await page.evaluate(() => window.__ctx.go('sales/prices'))
    await settled(page)
    t.eq([await T('row-title').allTextContents(), await T('row-line').last().textContent()], [['Design', 'Small shop'], 'Quote: Design'], 'both stand in the list')
    await press('row-open', 1)
    t.eq(await T('template-lines').textContent(), 'Design, $1,500', 'what is in it can be looked at')
    await press('template-use')
    t.eq([await T('new-quote-template').inputValue(), await T('new-quote-billing-fixed').count() === 1 && await T('new-quote-billing-fixed').isVisible()], ['Small shop', false], 'a new quote begins with it, and is billed as it says')
    await T('new-quote-project').fill('Second shop')
    await page.keyboard.press('Enter')
    await press('new-quote-go')
    t.eq([await values(T('line-text')), await values(T('line-price')), await T('record-name').inputValue()], [['Design'], ['$1,500'], 'Second shop'], 'with all that was in it, and its own name')
    await press('add-saved')
    await T('from-list').locator(q('row-open')).nth(1).focus()
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([await T('from-list').count(), await values(T('line-text'))], [0, ['Design', 'Design']], 'a template is put on a paper as well')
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
