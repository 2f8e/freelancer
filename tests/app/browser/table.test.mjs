// Bringing in a list of another program, as somebody does it (docs/app/DESIGN.md, "Lists from other programs"): from the
// first screen on a small phone to clients that are there, and expenses by keyboard.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('table-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const file = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form, .pf-fs-main, .fl-table-in')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const small = (page) => page.evaluate(() => Array.from(document.querySelectorAll('[data-test="table-plan"] button, .pf-page-actions button, .pf-none-actions button')).filter((el) => el.offsetParent && !el.matches('.pf-icon-btn') && (el.offsetHeight < 40 || el.offsetWidth < 40)).map((el) => el.textContent || el.getAttribute('aria-label')))
const names = (page, type, field = 'name') => page.evaluate(([of, f]) => window.planfile.store.list(of).map((rec) => rec[f]).sort(), [type, field])
const PEOPLE = 'First Name,Last Name,Organization Name,E-mail 1 - Value,Phone 1 - Value\nAnna,Berg,Harbor Bakery,anna@example.com,555 0100\nTom,Lane,Harbor Bakery,tom@example.com,\nEva,Stone,,eva@example.com,555 0102\n,,,x@example.com,\n'
const COSTS = 'When,Date,Vendor,Category,Total\nx,03/04/2027,Fontshop,Software,"$1,040.00"\nx,05/06/2027,Oregon Rail,Travel,24.00\nx,07/08/2027,Cafe,Meals,4.50\n'

const stories = {
  'clients from an address book, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    await tap('page-sales')
    await tap('viewtab-sales-clients')
    t.eq([await T('none').locator('button').allTextContents(), await T('clients-bring').isVisible(), await fits(page), await small(page)], [['New client', 'Bring in a list'], false, true, []], 'an empty page offers it, once')
    await tap('clients-first-bring')
    t.eq([await T('table-how').isVisible(), await fits(page)], [true, true], 'it says how to get such a file')
    await T('table-file').setInputFiles(file('book.xlsx', 'PK\u0003\u0004abc'))
    await T('table-error').waitFor()
    t.ok((await T('table-error').textContent()).includes('CSV'), 'an Excel file is refused, with what to do instead', await T('table-error').textContent())
    await T('table-file').setInputFiles(file('contacts.csv', PEOPLE))
    await T('table-plan').waitFor()
    await settled(page)
    t.eq([await T('table-sum').textContent(), await T('table-plan').locator(q('group-title')).allTextContents(), await names(page, 'customer'), await fits(page), await small(page)], ['2 clients and 3 contacts.', ['New', 'Left out'], [], true, []], 'it shows what would come, and nothing has changed')
    await tap('table-plan-solo')
    t.eq(await T('table-sum').textContent(), '1 client and 2 contacts.', 'somebody without a company can be left out')
    await tap('table-plan-solo')
    await T('table-plan').locator(q('row-tick')).nth(1).tap()
    await settled(page)
    t.eq(await T('table-sum').textContent(), '2 clients and 2 contacts.', 'a row can be unticked')
    await tap('table-plan-go')
    await T('table-plan').waitFor({ state: 'detached' })
    t.eq([await names(page, 'customer'), await names(page, 'contact'), await T('row-title').allTextContents(), await fits(page)], [['Eva Stone', 'Harbor Bakery'], ['Anna Berg', 'Eva Stone'], ['Eva Stone', 'Harbor Bakery'], true], 'what was ticked is there, and the page shows it')
    await tap('clients-bring')
    await T('table-file').setInputFiles(file('contacts.csv', PEOPLE))
    await T('table-plan').waitFor()
    await settled(page)
    t.eq([await T('table-plan').locator(q('group-title')).allTextContents(), await T('table-sum').textContent()], [['New', 'Here already', 'Left out'], '1 contact.'], 'the same file again has only what did not come')
    await T('table-plan').locator(q('row-tick')).first().tap()
    await settled(page)
    await tap('table-plan-go')
    t.ok((await T('table-plan-failed').textContent()).includes('nothing is ticked'), 'with nothing ticked it says so')
    await tap('table-plan-cancel')
    await page.evaluate(() => window.planfile.store.undo())
    await settled(page)
    t.eq([await names(page, 'customer'), await names(page, 'contact')], [[], []], 'one Undo takes all of it back')
    t.eq(page.errors, [], 'no error in the console')
  },
  'expenses, by keyboard': async () => {
    const page = await open({})
    const T = on(page)
    await page.evaluate(() => window.__ctx.go('finance/expenses'))
    await settled(page)
    await T('expenses-first-bring').focus()
    await page.keyboard.press('Enter')
    await T('table-file').setInputFiles(file('card.csv', COSTS))
    await T('table-plan').waitFor()
    await settled(page)
    t.eq([await T('table-plan-kind').count(), await T('table-plan-kind-expenses').getAttribute('aria-checked'), await T('table-sum').textContent()], [0, 'true', '3 expenses, together $1,068.50.'], 'it knows them for expenses')
    t.eq(await T('table-plan-order-mdy').getAttribute('aria-checked'), 'true', 'where the day could be the month, it asks, and begins with the month')
    await T('table-plan-order-mdy').focus()
    await page.keyboard.press('ArrowRight')
    t.ok((await T('table-plan').locator(q('row-line')).first().textContent()).includes('Apr 3'), 'the preview follows', await T('table-plan').locator(q('row-line')).first().textContent())
    await page.keyboard.press('ArrowLeft')
    await T('table-plan').locator(q('row-tick')).nth(2).focus()
    await page.keyboard.press('Space')
    await settled(page)
    t.eq([await T('table-sum').textContent(), await page.evaluate(() => document.activeElement.getAttribute('aria-pressed'))], ['2 expenses, together $1,064.', 'false'], 'a row is unticked, and the keyboard stays on it')
    // a wrong column is put right
    await T('table-plan-more').focus()
    await page.keyboard.press('Enter')
    await T('table-plan-expenses-payee').fill('Categ')
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([await T('table-plan').isVisible(), await T('table-plan').locator(q('row-title')).first().textContent()], [true, 'Software'], 'another column can be chosen, and Enter there does not bring it in')
    await T('table-plan-expenses-payee').fill('Vend')
    await page.keyboard.press('Enter')
    await T('table-plan-go').focus()
    await page.keyboard.press('Enter')
    await T('table-plan').waitFor({ state: 'detached' })
    t.eq([await names(page, 'expense', 'payee'), await names(page, 'expense', 'day'), await names(page, 'expense', 'amount')], [['Fontshop', 'Oregon Rail'], ['2027-03-04', '2027-05-06'], [104000, 2400]], 'they are there')
    await T('expenses-bring').click()
    await T('table-file').setInputFiles(file('card.csv', COSTS))
    await T('table-plan').waitFor()
    await settled(page)
    t.eq([await T('table-plan').locator(q('group-title')).allTextContents(), await T('table-sum').textContent()], [['New', 'Here already'], '1 expense, together $4.50.'], 'the same file again brings only what is new')
    t.eq(page.errors, [], 'no error in the console')
  },
  'a longer list is searched, and other ways in lead there': async () => {
    const page = await open({})
    const T = on(page)
    await T('home-bring').click()
    await T('bring-file').setInputFiles(file('people.csv', 'Name,Email\n' + Array.from({ length: 12 }, (_, i) => 'Person ' + i + ',p' + i + '@example.com').join('\n')))
    await T('table-plan').waitFor()
    await settled(page)
    t.eq([await T('bring-sheet').count(), await T('table-sum').textContent()], [0, '12 clients and 12 contacts.'], 'a list chosen on Home opens its own window')
    await T('table-all').click()
    await T('table-rows-search').fill('p11@')
    await settled(page)
    await page.keyboard.press('Enter')
    await settled(page)
    t.eq([await T('table-plan').isVisible(), await names(page, 'customer')], [true, []], 'Enter in the search brings nothing in')
    await T('table-plan').locator(q('row-tick')).click()
    t.eq(await T('table-sum').textContent(), '1 client and 1 contact.', 'one of many')
    await T('table-plan-kind-expenses').click()
    await settled(page)
    t.eq([await T('table-plan-expenses-day').isVisible(), await T('table-plan-expenses-amount').isVisible()], [true, true], 'columns it cannot do without, and did not find, are in sight')
    await T('table-plan-kind-people').click()
    await T('table-plan-go').click()
    await T('table-plan').waitFor({ state: 'detached' })
    t.eq(await names(page, 'customer'), ['Person 11'], 'and only that one comes')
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
