// "Pay now" as somebody uses it (docs/app/DESIGN.md, section 7): from the first screen to the money, by touch on a small phone and by keyboard.
// Stripe and the mail service are played here. Any other address that is asked for fails the test: nothing leaves this computer.
import { readFileSync } from 'node:fs'
import { suite } from '../../lib/assert.mjs'
import { fileWith, openApp } from '../../lib/browser.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addInvoice, issue } from '../../../src/parts/bill-actions.js'
import { unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addWork } from '../../../src/parts/crm-actions.js'

const t = suite('pay-pages')
const b = await launchApp()
const KEY = 'rk_live_0123456789abcdef'
const MAILKEY = 'api-0123456789abcdef0123456789abcdef'
const year = new Date().getFullYear()

/** An invoice over $4,800, a draft or `out` already. → the text of the file */
function fileOf({ out = false } = {}) {
  let ms = Date.now() - 60000
  const now = () => (ms += 5)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'seed' }), now, rand: Math.random })
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', email: 'hello@swift.example', howToPay: 'Bank transfer to 12 34' }))
  const client = addClient(store, { name: 'Smith Bakery', contact: 'Anna Smith', email: 'anna@smith.example' })
  addWork(store, { name: 'Online shop', client: { id: client }, billing: 'fixed', price: 480000 })
  const doc = addInvoice(store, { client: { id: client }, picks: [{ work: unbilled(store)[0], price: 480000, times: [] }] })
  if (out) issue(store, doc, { today: new Date().toISOString().slice(0, 10), now: Date.now(), name: 'Laptop' })
  return fileWith(b.html, store.data())
}

let count = 0
const strays = [] // in any story
/** `stripe.mode`: 'take', 'refuse', 'cut' (nobody answers), 'lost' (it made the link, and the answer never came) */
async function start(text, { touch = false, width = 1280, height = 800, connected = true } = {}) {
  const ctx = await b.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] })
  const stripe = { links: new Map(), made: [], off: [], asked: 0, paid: [], mode: 'take' }
  const mails = []
  await ctx.route(/^https?:/, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === b.server.origin) return route.continue()
    const say = (status, body) => route.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) })
    if (url.host === 'api.smtp2go.com') {
      if (url.pathname === '/v3/api_keys/permissions') return say(200, { data: ['/email/send'] })
      mails.push(JSON.parse(request.postData()))
      return say(200, { data: { succeeded: 1, failed: 0, failures: [], email_id: 'id-' + mails.length } })
    }
    if (url.host !== 'api.stripe.com') {
      strays.push(url.href)
      return route.abort()
    }
    if (request.method() === 'OPTIONS') return say(204, {})
    if (stripe.mode === 'cut') return route.abort('connectionreset')
    if (request.headers().authorization !== 'Bearer ' + KEY) return say(401, { error: { message: 'Invalid API Key provided' } })
    if (request.method() === 'GET') {
      const link = url.searchParams.get('payment_link')
      if (link) stripe.asked += 1
      return say(200, { object: 'list', data: stripe.paid.filter((one) => one.payment_link === link) })
    }
    const body = Object.fromEntries(new URLSearchParams(request.postData()))
    if (url.pathname !== '/v1/payment_links') {
      if (stripe.mode === 'stuck') return route.abort('connectionreset')
      if (url.pathname.endsWith('/plink_none')) return say(404, { error: { message: 'No such payment link' } }) // it looks whether the key may write
      stripe.off.push(url.pathname.split('/').at(-1))
      return say(200, { id: stripe.off.at(-1), active: false })
    }
    if (stripe.mode === 'refuse') return say(400, { error: { message: 'Your account cannot make live charges yet.' } })
    const key = request.headers()['idempotency-key']
    stripe.made.push({ key, body })
    if (!stripe.links.has(key)) stripe.links.set(key, { id: 'plink_' + (stripe.links.size + 1), url: 'https://buy.stripe.com/link' + (stripe.links.size + 1), active: true })
    if (stripe.mode === 'lost') return route.abort('connectionreset')
    return say(200, stripe.links.get(key))
  })
  const url = '/pay-' + ++count + '.html'
  b.server.put(url, text)
  await ctx.addInitScript((all) => {
    if (localStorage.getItem('begun')) return
    localStorage.setItem('begun', '1')
    for (const [key, value] of Object.entries(all)) localStorage.setItem(key, value)
  }, { 'planfile:service:smtp2go': JSON.stringify({ key: MAILKEY, from: 'me@swift.example' }), ...(connected ? { 'planfile:service:stripe': JSON.stringify({ key: KEY }) } : {}) })
  const page = await openApp(ctx, url, { view: 'board' })
  await page.clock.install()
  page.setDefaultTimeout(5000)
  page.on('dialog', (dialog) => dialog.accept())
  await page.waitForSelector(q('app-screen'))
  await settled(page)
  const T = (name) => page.locator(q(name) + ':visible').first()
  return {
    page, stripe, mails, T,
    async tap(name) {
      await T(name).tap()
      await settled(page)
    },
    async enter(name) {
      await T(name).focus()
      await page.keyboard.press('Enter')
      await settled(page)
    },
    async pass(ms) {
      await page.clock.fastForward(ms)
      await page.waitForTimeout(80)
      await settled(page)
    },
    says: async (name) => (await T(name).textContent()).trim(),
    pay(id, cents = 480000) {
      stripe.paid.push({ id: 'cs_live_' + id + 'x'.repeat(50), payment_link: id, payment_status: 'paid', amount_total: cents, currency: 'usd', created: Math.floor(Date.now() / 1000) })
    },
  }
}
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const has = (page, name, words) => page.waitForFunction(([test, want]) => Array.from(document.querySelectorAll('[data-test="' + test + '"]')).some((el) => el.offsetParent && el.textContent.includes(want)), [name, words])
const payments = (page) => page.evaluate(() => window.planfile.store.list('payment').map((one) => [window.planfile.store.value(one, 'amount'), window.planfile.store.value(one, 'way')]))

const stories = {
  'the first invoice paid online, from the first screen, on a phone': async () => {
    const { page, stripe, mails, T, tap, pass, says, pay } = await start(fileOf(), { touch: true, width: 320, height: 640, connected: false })
    const toInvoice = async () => {
      await tap('page-finance')
      await tap('viewtab-finance-invoices')
      await tap('row-open')
    }
    await toInvoice()
    await tap('bill-issue')
    t.eq([(await says('pay-hint')).includes('by card'), await fits(page)], [true, true], 'the window that sends an invoice says that they could pay online')
    await tap('pay-connect')
    await T('fm-service-key').waitFor()
    t.eq(await fits(page), true, 'and leads to the form of Stripe, which fits')
    await T('fm-service-key').fill('sk_live_0123456789')
    await tap('fm-service-go')
    await has(page, 'fm-service-error', 'can do everything')
    t.eq(await page.evaluate(() => localStorage.getItem('planfile:service:stripe')), null, 'a key that can do everything is refused, and not kept')
    await T('fm-service-key').fill(KEY)
    await tap('fm-service-go')
    await page.locator(q('fm-step')).waitFor({ state: 'detached' })
    await page.keyboard.press('Escape')
    await settled(page)
    await toInvoice()
    await tap('bill-issue')
    await T('issue-name').fill('Phone')
    t.eq([await T('issue-pay').isChecked(), (await T('issue-text').inputValue()).includes('\n\nYou can pay online: [link]\n\n'), (await says('issue-told')).includes('takes the place of [link]'), await fits(page)], [true, true, true, true], 'then a link goes along, and the text has a place for it')
    await tap('issue-go')
    t.eq(stripe.made.length, 0, 'while it can be taken back, Stripe is not asked')
    await pass(10500)
    await page.waitForFunction(() => window.planfile.store.list('message').some((one) => window.planfile.store.value(one, 'state') === 'sent'))
    await settled(page)
    const [{ body }] = stripe.made
    t.eq([stripe.made.length, body['line_items[0][price_data][unit_amount]'], body['line_items[0][price_data][product_data][name]'], body['restrictions[completed_sessions][limit]']], [1, '480000', 'Invoice ' + year + '-A001: Online shop', '1'], 'one link is made, for this invoice, to be paid once')
    const pdf = Buffer.from(mails[0].attachments[0].fileblob, 'base64')
    t.eq([mails.length, mails[0].text_body.includes('You can pay online: https://buy.stripe.com/link1\n'), pdf.includes('/URI (https://buy.stripe.com/link1)')], [1, true, true], 'the email leaves after that, with the address in its text and to be pressed on the paper')
    await tap('tab-write')
    t.eq([await says('pay-link'), await fits(page)], ['https://buy.stripe.com/link1', true], 'it stands on the page of the invoice')
    const small = await page.evaluate(() => Array.from(document.querySelectorAll('[data-test="pay-card"] button')).filter((el) => el.offsetParent && el.getBoundingClientRect().height < 40).length)
    t.eq(small, 0, 'what stands there can be pressed')
    await tap('record-up')
    await tap('tab-preview')
    const [file] = await Promise.all([page.waitForEvent('download'), tap('paper-pdf')])
    t.ok(readFileSync(await file.path()).equals(pdf), 'and "Save as PDF" gives to the byte what they got')
    await tap('record-up')
    await tap('tab-write')
    await tap('pay-ask')
    await has(page, 'pay-how', 'Not paid yet')
    pay('plink_1')
    await pass(601000)
    await has(page, 'pay-words', 'They paid online')
    t.eq([await payments(page), await fits(page)], [[[480000, 'Stripe']], true], 'once they paid, the payment is entered by itself')
    const asked = stripe.asked
    await pass(601000)
    await pass(601000)
    t.eq([stripe.asked, stripe.off, await payments(page)], [asked, [], [[480000, 'Stripe']]], 'then nobody is asked any more')
    t.eq(page.errors.filter((line) => !line.includes('40')), [], 'no error in the console')
  },

  'Stripe cannot be reached, by keyboard': async () => {
    const { page, stripe, mails, T, enter, pass, says } = await start(fileOf())
    stripe.mode = 'cut'
    await enter('page-finance')
    await page.evaluate(() => window.__ctx.go('finance/invoices'))
    await settled(page)
    await enter('row-open')
    await enter('bill-issue')
    await T('issue-name').fill('Laptop')
    await enter('issue-go')
    await pass(10500)
    await has(page, 'record-next', 'no link to pay online')
    t.eq([mails.length, (await says('record-next')).includes('It is tried again by itself'), await T('mail-without').isVisible()], [0, true, true], 'the email waits, says why, and can go without')
    stripe.mode = 'lost'
    await pass(61000)
    await pass(61000)
    stripe.mode = 'take'
    await pass(61000)
    await page.waitForFunction(() => window.planfile.store.list('message').some((one) => window.planfile.store.value(one, 'state') === 'sent'))
    t.eq([new Set(stripe.made.map((one) => one.key)).size, stripe.made.length > 1, stripe.links.size, mails.length, mails[0].text_body.includes('/link1')], [1, true, 1, 1, true], 'asked again after an answer that was lost, Stripe gives the same link, and the email leaves once')
  },

  'Stripe refuses, and it goes without': async () => {
    const { page, stripe, mails, T, enter, pass, says } = await start(fileOf())
    stripe.mode = 'refuse'
    await page.evaluate(() => window.__ctx.go('finance/invoices'))
    await settled(page)
    await enter('row-open')
    await enter('bill-issue')
    await T('issue-name').fill('Laptop')
    await enter('issue-go')
    await pass(10500)
    await has(page, 'record-next', 'Your account cannot make live charges yet.')
    t.eq((await says('record-next')).includes('tried again'), false, 'it does not say that it is tried again, since it is not')
    await enter('mail-without')
    await page.waitForFunction(() => window.planfile.store.list('message').some((one) => window.planfile.store.value(one, 'state') === 'sent'))
    t.eq([mails.length, /pay online|\[link\]/.test(mails[0].text_body), Buffer.from(mails[0].attachments[0].fileblob, 'base64').includes('Pay online')], [1, false, false], 'without a word of it in the text or on the paper')
    await has(page, 'pay-words', 'With a link they can pay it by card')
    await enter('pay-make')
    await has(page, 'pay-words', 'With a link they can pay it by card')
    t.eq(await page.locator(q('toast') + ':visible').allTextContents().then((all) => all.some((one) => one.includes('cannot make live charges'))), true, 'and what Stripe says is told')
  },

  'as a PDF, and unticked': async () => {
    const { page, stripe, T, enter, says } = await start(fileOf())
    await page.evaluate(() => window.__ctx.go('finance/invoices'))
    await settled(page)
    await enter('row-open')
    await enter('bill-issue')
    await T('issue-how-pdf').click()
    await T('issue-name').fill('Laptop')
    t.eq((await says('issue-told')).includes('The link is made now.'), true, 'the window says when the link is made')
    const [file] = await Promise.all([page.waitForEvent('download'), enter('issue-go')])
    t.eq([readFileSync(await file.path()).includes('https://buy.stripe.com/link1'), stripe.made.length], [true, 1], 'a PDF has the link as well')
  },

  'a link for an invoice that is out, and a check for a part of it, by keyboard': async () => {
    const { page, stripe, T, enter, pass, says, pay } = await start(fileOf({ out: true }))
    await page.evaluate(() => window.__ctx.go('finance/invoices'))
    await settled(page)
    await enter('row-open')
    await enter('pay-make')
    await has(page, 'pay-link', 'link1')
    t.eq(await page.locator(q('preview') + ' svg').first().textContent().then((all) => all.includes('buy.stripe.com')), false, 'the paper they have stays as it is')
    await enter('pay-copy')
    t.eq(await page.evaluate(() => navigator.clipboard.readText()), 'https://buy.stripe.com/link1', 'the link can be copied')
    await enter('bill-pay')
    await T('payment-amount').fill('1000')
    await enter('payment-go')
    await pass(2000)
    await has(page, 'pay-words', 'With a link they can pay it by card')
    t.eq([stripe.off, stripe.asked > 0], [['plink_1'], true], 'with something else open, the link is switched off, after asking whether it was paid')
    await enter('pay-make')
    await has(page, 'pay-link', 'link2')
    t.eq(stripe.made.at(-1).body['line_items[0][price_data][unit_amount]'], '380000', 'a new one is for the rest')
    await enter('pay-off')
    await has(page, 'pay-words', 'With a link they can pay it by card')
    t.eq(stripe.off, ['plink_1', 'plink_2'], 'it can be switched off by hand')
    await enter('pay-make')
    await has(page, 'pay-link', 'link3')
    t.eq(stripe.links.size, 3, 'and another one is a new one, not the one that is off')
    pay('plink_1', 480000)
    await enter('pay-ask')
    await has(page, 'bill-money', 'Too much')
    t.eq((await payments(page)).length, 2, 'money that came through an old link after all is not lost')
    t.eq(await says('record-next').then((text) => text.includes('more came in than it was for')), true, 'and that it is too much is said')
  },

  'a link that cannot be switched off is never replaced': async () => {
    const { page, stripe, mails, T, enter, pass, says } = await start(fileOf({ out: true }))
    await page.evaluate(() => window.__ctx.go('finance/invoices'))
    await settled(page)
    await enter('row-open')
    await enter('pay-make')
    await has(page, 'pay-link', 'link1')
    stripe.mode = 'stuck'
    await enter('bill-pay')
    await T('payment-amount').fill('1000')
    await enter('payment-go')
    await pass(2000)
    await has(page, 'pay-how', 'That did not work')
    await enter('bill-remind')
    await enter('remind-go')
    await pass(10500)
    t.eq((await says('pay-words')).includes('$4,800'), true, 'the page says for how much the old one still is')
    await enter('mail-open')
    await T('row-open').click()
    await has(page, 'mail-how', 'the one before could not be switched off') // only now the first try is over: "1 not sent" stands there before it as well
    t.eq([stripe.made.length, mails.length], [1, 0], 'as long as they could still pay the $4,800, no link for the rest is made, and the reminder waits and says why')
    await page.keyboard.press('Escape')
    stripe.mode = 'take'
    await pass(61000)
    await page.waitForFunction(() => window.planfile.store.list('message').some((one) => window.planfile.store.value(one, 'state') === 'sent'))
    t.eq([stripe.off, stripe.made.length, stripe.made.at(-1).body['line_items[0][price_data][unit_amount]'], (mails[0].text_body.match(/pay online/g) || []).length, mails[0].text_body.includes('/link2')], [['plink_1'], 2, '380000', 1, true], 'then the old one goes first, and the reminder leaves with the new one')
  },

  'a reminder has the link': async () => {
    const { page, stripe, mails, T, enter, pass } = await start(fileOf({ out: true }))
    await page.evaluate(() => window.__ctx.go('finance/invoices'))
    await settled(page)
    await enter('row-open')
    await enter('pay-make')
    await has(page, 'pay-link', 'link1')
    await enter('bill-remind')
    t.eq((await T('remind-text').inputValue()).includes('You can pay online: https://buy.stripe.com/link1'), true, 'the one that is there stands in the text')
    await enter('remind-go')
    await pass(10500)
    await page.waitForFunction(() => window.planfile.store.list('message').some((one) => window.planfile.store.value(one, 'state') === 'sent'))
    t.eq([stripe.made.length, mails[0].text_body.includes('/link1'), Buffer.from(mails[0].attachments[0].fileblob, 'base64').includes('buy.stripe.com')], [1, true, false], 'it goes out with it; the invoice attached is the one they have')
  },
}

const only = process.argv.slice(2).find((one) => !one.startsWith('-'))
await Promise.all(Object.entries(stories).filter(([name]) => !only || name.includes(only)).map(async ([name, story]) => {
  try {
    await story()
  } catch (err) {
    t.ok(false, name + ' :: ' + String(err && err.stack).slice(0, 900))
  }
}))
await b.close()
t.eq(strays, [], 'in no story was anybody else asked for anything')
t.done()
