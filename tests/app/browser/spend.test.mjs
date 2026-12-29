// Expenses as somebody uses them (docs/app/DESIGN.md, sections 4 and 6): entered from the first screen on a small phone,
// found again, billed on once, by touch and by keyboard.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('spend-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const year = new Date().getFullYear()
const seed = async (page) => {
  const ids = await page.evaluate(() => {
    const ids = {}
    window.planfile.store.tx('Seed', (t) => {
      t.update('ws', { name: 'Swift Studio', howToPay: 'Bank transfer to 12 34' })
      ids.client = t.create('customer', { name: 'Harbor Bakery' })
      ids.web = t.create('project', { name: 'Website care', customer: ids.client, rate: 9000, billing: 'hourly' })
    })
    return ids
  })
  await settled(page)
  return ids
}

const stories = {
  'an expense goes onto an invoice, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    const { web } = await seed(page)
    await tap('page-finance')
    t.ok(await fits(page), 'the views of Finances fit')
    await tap('viewtab-finance-expenses')
    t.eq([(await T('none').textContent()).startsWith('No expenses yet'), await T('expenses-first').isVisible(), await fits(page)], [true, true, true], 'an empty page says what an expense is, and has the button')
    await tap('expenses-first')
    await tap('new-expense-go')
    t.eq([await T('new-expense-amount-wrong').textContent(), await fits(page)], ['Say how much it was.', true], 'only the amount is asked for')
    await T('new-expense-amount').fill('84.50')
    await T('new-expense-payee').fill('Amtrak')
    await page.keyboard.press('Enter')
    await T('new-expense-text').fill('Train to the bakery')
    await T('new-expense-category').fill('Trav')
    await page.keyboard.press('Enter')
    t.eq(await T('new-expense-billable').isVisible(), false, 'without a project nobody is asked who pays')
    await T('new-expense-project').fill('Website')
    await page.keyboard.press('Enter')
    t.eq([await T('new-expense-billable').isChecked(), await T('new-expense-told').textContent(), await fits(page)], [true, 'It is offered for the next invoice to Harbor Bakery', true], 'with one, the window says what will come of it')
    await tap('new-expense-go')
    t.eq([await T('row-title').textContent(), await T('row-line').textContent(), await T('row-state').textContent(), await T('row-amount').textContent(), await T('row').locator('[data-col="kind"], [data-col="project"]').locator('.pf-tcell-words').allTextContents(), await fits(page)], ['Amtrak', 'Train to the bakery', 'Not billed yet', '$84.50', ['Travel', 'Website care'], true], 'it stands in the list of its month')
    await tap('row-more')
    await tap('expense-bill')
    t.eq([await T('bill-told').textContent(), await T('bill-detail').isVisible(), await fits(page)], ['Together $84.50', false, true], 'an invoice for it alone')
    await tap('bill-go')
    await tap('tab-write')
    t.eq([await T('line-text').inputValue(), await T('line-price').inputValue(), await T('line-from').textContent(), await fits(page)], ['Train to the bakery', '$84.50', 'You paid this for Website care', true], 'the line says what it is')
    await tap('line-expense')
    t.ok((await T('expense-on').textContent()).startsWith('It is on an invoice that is not given out yet'), 'and leads to the expense', await T('expense-on').textContent())
    await T('expense-amount').fill('94.50')
    await tap('expense-close')
    t.eq([await T('line-changed').locator('p').first().textContent(), await fits(page)], ['The expense is $94.50 now.', true], 'what is put right there is said here')
    await tap('line-renew')
    t.eq([await T('line-price').inputValue(), await T('line-changed').isVisible()], ['$94.50', false], 'and taken over')
    await tap('record-up')
    await tap('bill-issue')
    await tap('issue-how-none')
    await tap('issue-go')
    await tap('page-finance')
    await tap('viewtab-finance-expenses')
    t.eq(await T('row-state').textContent(), 'Invoice ' + year + '-A001', 'then the list says on which invoice it is')
    await tap('row-open')
    t.eq([await T('expense-delete').count(), await T('expense-project').isVisible(), await fits(page)], [0, false, true], 'it is not deleted any more')
    await tap('expense-open-project')
    await page.evaluate((id) => window.__ctx.go('project/' + id + '/work'), web)
    await settled(page)
    t.eq([await T('project-paid-out').textContent(), await T('project-expenses').locator(q('row')).count(), await fits(page)], ['$94.50', 1, true], 'and the project has it')
    t.eq(page.errors, [], 'no error in the console')
  },

  'from a project, by keyboard': async () => {
    const page = await open()
    const T = on(page)
    const press = async (...keys) => {
      for (const key of keys) await page.keyboard.press(key)
      await settled(page)
    }
    const enter = async (name) => {
      await T(name).first().focus()
      await press('Enter')
    }
    const { web } = await seed(page)
    await page.evaluate((id) => window.__ctx.go('project/' + id), web)
    await settled(page)
    await enter('new')
    await enter('make-expense')
    await page.keyboard.type('40')
    await press('Tab', 'Tab')
    await page.keyboard.type('Type House')
    await press('Enter')
    t.eq([await T('new-expense-project').inputValue(), await T('new-expense-billable').isChecked()], ['Website care', true], 'the project on show is filled in')
    await enter('new-expense-go')
    t.eq([await T('project-expenses').locator(q('row-title')).textContent(), await T('next-bill').textContent()], ['Type House', 'Make an invoice ($40)'], 'the project offers the invoice')
    await T('project-expenses').locator(q('row-open')).focus()
    await press('Enter')
    await T('expense-billable').focus()
    await press('Space', 'Escape')
    t.eq([await T('next-bill').count(), await T('project-expenses').locator(q('row-state')).isVisible()], [0, false], 'what the client does not pay for is not offered')
    await press('Control+z')
    t.eq(await T('next-bill').count(), 1, 'Undo takes that back')
    await enter('search')
    await page.keyboard.type('type house')
    await settled(page)
    await press('Enter')
    t.eq(await T('expense-payee').inputValue(), 'Type House', 'Search finds it')
    await enter('expense-delete')
    t.eq(await page.evaluate(() => window.planfile.store.list('expense').length), 0, 'it is deleted')
    await press('Control+z')
    t.eq(await page.evaluate(() => window.planfile.store.list('expense').length), 1, 'and Undo brings it back')
    t.eq(page.errors, [], 'no error in the console')
  },

  'the year, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    const figures = () => Promise.all(['came', 'spent', 'left'].map((id) => T('year-figures').locator('[data-id="' + id + '"] ' + q('figure-value')).textContent()))
    const { web } = await seed(page)
    await tap('page-finance')
    await tap('viewtab-finance-year')
    t.eq([await T('none').locator('h2, h3, strong, p').first().textContent(), await T('year-back').isDisabled(), await T('year-on').isDisabled(), await fits(page)], ['Nothing moved in ' + year, true, true, true], 'a year with nothing in it says what will stand here')
    await page.evaluate(({ web, year }) => {
      const { store } = window.planfile
      store.tx('Seed', (t) => {
        t.create('expense', { day: year + '-01-02', amount: 129900, payee: 'Laptop Outlet', category: 'Equipment' })
        t.create('expense', { day: year + '-01-01', amount: 4000, payee: 'Type House', category: 'Software', project: web, billable: true })
        t.create('expense', { day: year - 1 + '-11-05', amount: 7000, payee: 'Harbor Mobile', category: 'Phone and internet' })
      })
    }, { web, year })
    await settled(page)
    t.eq([await figures(), await T('group-title').allTextContents(), await T('row-title').allTextContents(), await T('year-kinds').locator(q('bar-label')).allTextContents(), await fits(page)], [['$0', '$1,339', '-$1,339'], ['January to March'], ['January'], ['Equipment', 'Software'], true], 'what was spent adds up by month and by kind')
    const [file] = await Promise.all([page.waitForEvent('download'), tap('year-csv')])
    t.eq(file.suggestedFilename(), 'Money ' + year + '.csv', 'and goes out as a table')
    await page.evaluate(() => {
      const { store } = window.planfile
      const ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
      const copy = (day, due) => ({ serial: null, due, until: due, client: null, corrects: null, currency: 'USD', billing: 'fixed', taxRate: null, day, items: [{ id: 'q_x', text: 'Work', sum: 100, price: 100 }], totals: { net: 100, tax: 0, total: 100 }, to: { name: 'Harbor Bakery' }, paper: { subject: 'Work', blocks: [], from: { name: 'S', lines: [] }, to: { name: 'Harbor Bakery', lines: [] }, facts: [], columns: [], title: 'Paper', foot: '' } })
      store.tx('Seed', (t) => {
        for (const kind of ['quote', 'invoice']) t.create('version', { document: t.create('document', { kind, title: 'Work' }), kind, number: 1, at: ago(60) + 'T12:00:00.000Z', title: 'Work', layout: 1, copy: copy(ago(60), ago(30)) })
      })
    })
    await settled(page)
    const tabs = async (of) => {
      const all = page.locator('[data-test^="viewtab-' + of + '-"]')
      return [await all.allTextContents(), await all.evaluateAll((els) => els.every((el) => Array.from(el.children).every((kid) => kid.scrollWidth <= kid.clientWidth + 1)))]
    }
    t.eq(await tabs('finance'), [['Overview', 'Invoices1', 'Repeating', 'Expenses', 'Year', 'Taxes'], true], 'the views fit, also when one of them counts')
    await tap('page-sales')
    t.eq(await tabs('sales'), [['Leads', 'Quotes1', 'Clients', 'Emails', 'Price list'], true], 'and so do those of Sales')
    await tap('page-finance')
    await tap('viewtab-finance-year')
    await tap('year-back')
    t.eq([await T('year-name').textContent(), (await figures())[1], await T('year-back').isDisabled()], [String(year - 1), '$70', true], 'the year before')
    t.eq(page.errors, [], 'no error in the console')
  },
}
for (const [name, story] of Object.entries(stories)) {
  try {
    await story()
  } catch (err) {
    t.ok(false, name, err.message.split('\n').slice(0, 3).join(' '))
  }
}
await b.close()
t.done()
