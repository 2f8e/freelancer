// Invoices and payments as somebody uses them (docs/app/DESIGN.md, sections 6 and 10): from the first screen to the money
// that came in, by touch on a small phone and by keyboard; what is wrong is put right; and nothing is billed twice.
import { readFileSync } from 'node:fs'
import { suite } from '../../lib/assert.mjs'
import { extractParts, renderFile, serializeData } from '../../../src/core/format.js'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('bill-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const download = async (page, act) => {
  const [file] = await Promise.all([page.waitForEvent('download'), act()])
  return [file.suggestedFilename(), readFileSync(await file.path(), 'latin1')]
}
const says = (page, name) => page.locator(q(name) + ' p').first().textContent()
const go = async (page, path) => {
  await page.evaluate((to) => window.__ctx.go(to), path)
  await settled(page)
}
/** The page is closed and opened again. One without a file has its work back when that is asked for. */
const again = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
  await page.reload()
  await page.locator(q('draft-restore')).click()
  await settled(page)
}
const year = new Date().getFullYear()
/** A client with a project by the hour (2:15 h, $202.50) and one at a fixed price ($4,800). */
const seed = async (page) => {
  const ids = await page.evaluate(() => {
    const { store } = window.planfile
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
    const ids = {}
    store.tx('Seed', (t) => {
      t.update('ws', { name: 'Swift Studio' })
      ids.client = t.create('customer', { name: 'Harbor Bakery' })
      t.create('contact', { customer: ids.client, name: 'Anna Berg' })
      ids.web = t.create('project', { name: 'Website care', customer: ids.client, rate: 9000, billing: 'hourly' })
      ids.shop = t.create('project', { name: 'Online shop', customer: ids.client, billing: 'fixed', price: 480000 })
      ids.long = t.create('time', { project: ids.web, projectName: 'Website care', day: day(-9), minutes: 90, billable: true, rate: 9000, note: 'About us' })
      ids.short = t.create('time', { project: ids.web, projectName: 'Website care', day: day(-2), minutes: 45, billable: true, rate: 9000 })
    })
    return ids
  })
  await settled(page)
  return ids
}

const stories = {
  'hours become an invoice, and money comes in, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    await tap('page-finance')
    await tap('viewtab-finance-invoices')
    t.eq([(await T('none').textContent()).startsWith('No invoices yet'), await T('invoices-first').isVisible()], [true, true], 'an empty page says what an invoice does, and has the button')
    const { long } = await seed(page)
    await tap('page-home')
    const left = page.locator(q('figure') + '[data-id="bill"]')
    t.eq([await left.locator(q('figure-label')).textContent(), await left.locator(q('figure-value')).textContent()], ['Not billed yet', '$5,002.50'], 'the first screen says what is not billed')
    await left.tap()
    await settled(page)
    t.eq([await T('group-title').allTextContents(), await T('row-title').allTextContents(), await fits(page)], [['Not billed yet'], ['Harbor Bakery'], true], 'and leads to it')
    await tap('row-act')
    t.eq([await T('bill-told').textContent(), await fits(page)], ['Together $5,002.50', true], 'everything is ticked, and the sum stands below')
    await page.locator('.pf-form .pf-check', { hasText: 'Online shop' }).tap()
    await settled(page)
    t.eq(await T('bill-told').textContent(), 'Together $202.50', 'what is unticked does not count')
    await tap('bill-go')
    t.eq([await T('record-name').inputValue(), await T('record-state').textContent(), await T('tab-state-write').textContent(), await fits(page)], ['Website care', 'Draft', '1 line', true], 'a draft begins, with its name and its line')
    await tap('tab-write')
    t.eq([await T('line-minutes').inputValue(), await T('line-price').inputValue(), await fits(page)], ['2:15 h', '$90', true], 'the hours and the rate stand on it')
    await tap('line-times')
    t.eq([await page.locator('.pf-form .pf-check').count(), await fits(page)], [2, true], 'and which entries they are')
    await page.locator('.pf-form .pf-check', { hasText: '0:45' }).tap()
    await tap('line-times-go')
    t.eq(await T('line-minutes').inputValue(), '1:30 h', 'one is taken off')
    await tap('record-up')
    await tap('bill-issue')
    t.eq([await T('issue-told').textContent(), await fits(page)], ['Number ' + year + '-A001. It stays as it is from then on.', true], 'giving it out says the number before')
    await T('issue-howToPay').fill('Bank transfer to 12 34')
    await T('issue-name').fill('Phone')
    const [name, pdf] = await download(page, () => tap('issue-go'))
    t.eq([name, ['Harbor Bakery', year + '-A001', '$135.00', 'Bank transfer to 12 34'].map((one) => pdf.includes('(' + one + ')'))], ['Invoice ' + year + '-A001, Harbor Bakery.pdf', [true, true, true, true]], 'the PDF has the number, the sum and how to pay')
    t.eq([await T('record-state').textContent(), await T('tab-state-write').textContent(), await fits(page)], ['Open', '$135 open', true], 'the page says what is open')
    await page.evaluate(() => window.planfile.store.undo())
    t.eq(await page.evaluate(() => window.planfile.store.list('version').length), 1, 'Undo does not reach it')
    await page.evaluate(() => window.planfile.store.redo())
    await settled(page)
    await tap('bill-pay')
    await T('payment-amount').fill('35')
    await T('payment-amount').press('Tab')
    t.eq([await T('payment-told').textContent(), await fits(page)], ['$100 stays open', true], 'a part of the money: the window says what stays open')
    await tap('payment-go')
    t.ok((await says(page, 'record-next')).startsWith('$35 came in. $100 is due'), 'and so does the page', await says(page, 'record-next'))
    await tap('bill-pay')
    t.eq(await T('payment-told').textContent(), 'It is paid with that', 'the rest is filled in')
    await tap('payment-go')
    t.eq([await T('record-state').textContent(), await T('tab-state-write').textContent()], ['Paid', '2 payments'], 'then it is paid')
    await tap('bill-project')
    t.eq([await T('record-heading').textContent(), (await T('project-money').textContent()).includes('Paid$135'), await fits(page)], ['Invoices', true, true], 'and it leads to the project, where the money stands')
    await go(page, 'time/entries')
    t.ok(await fits(page), 'the entries fit')
    await page.locator('[data-id="' + long + '"] ' + q('row-open')).tap()
    await settled(page)
    t.ok((await T('time-held').textContent()).includes('invoice ' + year + '-A001'), 'an entry that is billed says where, and is not changed', await T('time-held').textContent())
    t.eq(page.errors, [], 'no error in the console')
  },

  'half of a price, and a mistake put right, by keyboard': async () => {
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
    const { shop } = await seed(page)
    await enter('new')
    await enter('make-invoice')
    await page.keyboard.type('Harbor')
    await press('Enter')
    await T('bill-share-' + shop).focus()
    await page.keyboard.type('50%')
    await press('Tab')
    t.eq(await T('bill-told').textContent(), 'Together $2,602.50', 'half of the price and all of the hours')
    await enter('bill-go')
    t.eq([await T('record-name').inputValue(), await T('line-text').evaluateAll((all) => all.map((el) => el.value)), await T('record-up').textContent(), await T('page-finance').getAttribute('aria-current')], ['Online shop and Website care', ['Deposit for Online shop', 'Website care'], 'Invoices', 'page'], 'one invoice for two projects belongs to Finances')
    await enter('bill-issue')
    await T('issue-howToPay').fill('Check to Swift Studio')
    await T('issue-how-none').click()
    await enter('issue-go')
    await enter('bill-pay')
    await T('payment-amount').fill('1000')
    await enter('payment-go')
    await T('bill-correct').click()
    t.ok((await page.locator('.pf-form-intro').textContent()).includes('The $1,000 they paid counts for the new one'), 'correcting says what becomes of the money')
    await T('correct-how-none').click()
    await enter('correct-go')
    t.eq([await T('record-state').textContent(), await T('line-text').count(), (await T('preview').locator('text').allTextContents()).includes('To pay')], ['Draft', 2, true], 'a new draft has the same lines, and takes off what was paid')
    await enter('bill-issue')
    await T('issue-how-none').click()
    await enter('issue-go')
    t.eq([(await T('record-facts').textContent()).startsWith('Invoice ' + year + '-A003'), await says(page, 'record-next').then((said) => said.startsWith('$1,000 came in. $1,602.50 is due'))], [true, true], 'the new one has the next number after the credit note, and what is open')
    await go(page, 'finance/invoices')
    t.eq(await T('group-title').allTextContents(), ['Waiting for payment', 'Not billed yet', 'Taken back', 'Credit notes'], 'the list has all three, and the other half of the price')
    await go(page, 'project/' + shop + '/invoices')
    t.eq(await T('project-money').locator('dd').allTextContents(), ['$4,800', '$2,400', '$922.19', '$2,400'], 'the project knows its own share: what came in for both is split by what each was billed')
    t.eq(page.errors, [], 'no error in the console')
  },

  'a deposit when they say yes': async () => {
    const page = await open()
    const T = on(page)
    const id = await page.evaluate(() => {
      const { store } = window.planfile
      let id = null
      store.tx('Seed', (t) => {
        t.update('ws', { name: 'Swift Studio', business: 'Swift Studio' })
        const project = t.create('project', { name: 'Online shop', customer: t.create('customer', { name: 'Harbor Bakery' }), state: 'lead' })
        id = t.create('document', { kind: 'quote', project, title: 'Online shop' })
        t.create('line', { document: id, role: 'item', text: 'Design', price: 120000 })
      })
      return id
    })
    await go(page, 'document/' + id)
    await T('paper-give').click()
    await T('give-how-none').click()
    await T('give-go').click()
    await T('paper-accept').click()
    await page.locator('.pf-form .pf-check', { hasText: 'deposit' }).click()
    t.eq(await T('accept-share').inputValue(), '$600', 'half is proposed')
    await T('accept-go').click()
    await settled(page)
    t.eq([await T('record-name').inputValue(), await T('record-state').textContent(), await T('line-price').inputValue()], ['Online shop', 'Draft', '$600'], 'the invoice for it is there to be given out')
    await page.keyboard.press('Control+z')
    await settled(page)
    t.eq(await page.evaluate(() => [window.planfile.store.list('document').length, window.planfile.store.value(window.planfile.store.list('project')[0], 'state')]), [1, 'lead'], 'one Undo takes back all of it')
    t.eq(page.errors, [], 'no error in the console')
  },

  'late: seen on the first screen, and a reminder to copy': async () => {
    const page = await open()
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    const T = on(page)
    const { client, web } = await seed(page)
    await go(page, 'project/' + web)
    await T('tab-invoices').click()
    await T('project-bill').click()
    await T('bill-go').click()
    await settled(page)
    await page.evaluate(() => { const { store } = window.planfile; store.tx('Date', (x) => x.update(store.list('document')[0].id, { day: new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10) })) })
    await T('bill-issue').click()
    await T('issue-howToPay').fill('Check')
    await T('issue-how-none').click()
    await T('issue-go').click()
    await T('page-home').click()
    await settled(page)
    t.eq([/^Invoice .*-A001 is \d+ days late$/.test(await T('queue-title').textContent()), await T('queue-text').textContent(), await T('queue-act').textContent()], [true, 'Nobody was reminded yet', 'Remind them\u2026'], 'a late invoice is what waits first, with the reminder as its button')
    await T('queue-act').click()
    await T('remind-pdf').click()
    await T('remind-go').click()
    await settled(page)
    const text = await page.evaluate(() => navigator.clipboard.readText())
    t.eq([text.startsWith('Hi Anna,'), text.includes(year + '-A001') || text.includes(year - 1 + '-A001'), text.trimEnd().endsWith('Swift Studio')], [true, true, true], 'the words for an email are copied', text)
    t.eq([(await T('queue-text').textContent()).startsWith('They were reminded'), await T('queue-act').textContent()], [true, 'Enter payment'], 'and it is noted that they were reminded: what is left is the payment')
    await go(page, 'customer/' + client + '/invoices')
    t.eq([await T('tab-state-invoices').textContent(), await T('row-title').textContent().then((said) => said.endsWith('-A001'))], ['$202.50 late', true], 'the client page says so too')
    t.ok(await T('row-title').evaluate((el) => el.scrollWidth <= el.clientWidth), 'with the whole number of the invoice')
    await T('record-more').click()
    await T('client-delete').click()
    t.ok((await T('delete-client').textContent()).includes('1 invoice with what was paid'), 'deleting them says that invoices stay', await T('delete-client').textContent())
    t.eq(page.errors, [], 'no error in the console')
  },

  'which computer gives which numbers': async () => {
    const page = await open()
    const { client } = await seed(page)
    const given = async (at) => {
      const T = on(at)
      await go(at, 'customer/' + client + '/invoices')
      await T('client-bill').click()
      await T('bill-go').click()
      await settled(at)
      await T('bill-issue').click()
      return T
    }
    let T = await given(page)
    await T('issue-howToPay').fill('Check')
    await T('issue-name').fill('Office')
    await T('issue-how-none').click()
    await T('issue-go').click()
    await settled(page)
    const more = (at, note) => at.evaluate((words) => { const { store } = window.planfile; store.tx('Time', (x) => x.create('time', { project: store.list('project').find((one) => one.name === 'Website care').id, projectName: 'Website care', day: '2026-01-05', minutes: 60, billable: true, rate: 9000, note: words })) }, note)
    // another tab of this browser that was open before the first number, and remembers its own view
    await page.evaluate(() => window.__ctx.state.set({ page: 'today' }))
    await more(page, 'Later')
    const text = await page.evaluate(() => JSON.stringify(window.planfile.store.data()))
    await again(page)
    T = await given(page)
    t.eq([await T('issue-name').count(), await T('issue-series').count(), await T('issue-told').textContent()], [0, 0, 'Number ' + year + '-A002. It stays as it is from then on.'], 'after a reload the computer knows its numbers, and asks nothing')
    // the same file on another computer
    const other = await open({ text: renderFile({ ...extractParts(b.html), dataText: serializeData(JSON.parse(text)) }) })
    T = await given(other)
    t.eq([await T('issue-series').inputValue(), await T('issue-told').textContent()], ['A letter of its own: B', 'Number ' + year + '-B001. It stays as it is from then on.'], 'another computer is asked, and has a letter of its own')
    await T('issue-name').fill('Laptop')
    await T('issue-how-none').click()
    await T('issue-go').click()
    await settled(other)
    t.ok((await T('record-facts').textContent()).includes(year + '-B001'), 'and gives its first number')
    t.eq([page.errors, other.errors], [[], []], 'no error in the console')
  },

  'a view kept by another tab does not take the numbers away': async () => {
    const page = await open()
    await seed(page)
    await page.evaluate(() => window.__ctx.hooks.openSettings('business'))
    await on(page)('set-biz-next').fill('41')
    await on(page)('set-biz-next').press('Tab')
    await settled(page)
    await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.includes(':ui:')) localStorage.setItem(key, JSON.stringify({ theme: 'system', page: 'today' })) })
    await again(page)
    await page.evaluate(() => window.__ctx.hooks.openSettings('business'))
    t.eq(await on(page)('set-biz-next').inputValue(), '41', 'the numbers are remembered by themselves')
    t.eq(page.errors, [], 'no error in the console')
  },

  'a discount, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    const { web } = await seed(page)
    await go(page, 'project/' + web + '/invoices')
    await tap('project-bill')
    await tap('bill-go')
    await tap('bill-issue')
    await T('issue-howToPay').fill('Check')
    await download(page, () => tap('issue-go'))
    await tap('bill-pay')
    await T('payment-amount').fill('100')
    await tap('payment-go')
    await tap('tab-write')
    const clear = await T('bill-credit').evaluate((el) => {
      el.scrollIntoView({ block: 'end' })
      const page = el.closest('.pf-page')
      page.scrollTop = page.scrollHeight
      const box = el.getBoundingClientRect()
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
    })
    t.ok(clear, 'what was just said does not lie over the last buttons of the page')
    await tap('bill-credit')
    t.eq([await T('record-state').textContent(), (await T('record-facts').textContent()).startsWith('Credit note'), await says(page, 'record-next'), await fits(page)], ['Draft', true, 'A draft. Leave on it only what they are to get back.', true], 'crediting a part begins a credit note, and says what to do with it')
    await tap('tab-write')
    await T('line-minutes').fill('0:15')
    await T('line-minutes').press('Tab')
    t.ok(await fits(page), 'its lines fit')
    await tap('record-up')
    await tap('bill-issue')
    await tap('issue-how-none')
    await tap('issue-go')
    t.eq([await T('record-state').textContent(), await says(page, 'record-next'), await fits(page)], ['Given out', 'Credit note ' + year + '-A002 is final.', true], 'it has the next number')
    await tap('bill-to-invoice')
    t.ok((await says(page, 'record-next')).startsWith('$100 came in. $80 is due'), 'and the invoice has that much less open', await says(page, 'record-next'))
    t.eq(page.errors, [], 'no error in the console')
  },

  'the numbers of this computer, in Settings': async () => {
    const page = await open()
    const T = on(page)
    await seed(page)
    await page.evaluate(() => window.__ctx.hooks.openSettings('business'))
    await T('set-biz-next').fill('41')
    await T('set-biz-next').press('Tab')
    await settled(page)
    t.ok((await T('set-biz-serial').textContent()).includes(year + '-A041'), 'the numbers can begin where another program stopped', await T('set-biz-serial').textContent())
    await T('set-biz-next').fill('7')
    await T('set-biz-next').press('Tab')
    await settled(page)
    t.ok((await T('set-biz-serial').textContent()).includes(year + '-A041'), 'but never go back')
    t.eq(page.errors, [], 'no error in the console')
  },
}

try {
  await Promise.all(Object.entries(stories).map(async ([name, story]) => {
    try {
      await story()
    } catch (err) {
      t.ok(false, name + ' ran to its end', String((err && err.message) || err).slice(0, 700))
    }
  }))
} finally {
  await b.close()
}
t.done()
