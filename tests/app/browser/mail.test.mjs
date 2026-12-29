// Sending as somebody uses it (docs/app/DESIGN.md, section 7): from the first screen to the email, by touch on a small phone and by
// keyboard; and whatever is cut, closed, undone or opened twice, an email goes out once. The mail service is played here and
// answers as SMTP2GO does. Any other address that is asked for fails the test: nothing leaves this computer.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { suite } from '../../lib/assert.mjs'
import { fileWith, openApp } from '../../lib/browser.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addCredit, addInvoice, issue } from '../../../src/parts/bill-actions.js'
import { unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addWork } from '../../../src/parts/crm-actions.js'
import { putMail } from '../../../src/parts/mail-actions.js'

const t = suite('mail-pages')
const b = await launchApp()
const KEY = 'api-0123456789abcdef0123456789abcdef'
const HOST = 'https://api.smtp2go.com'
const year = new Date().getFullYear()

// ---- the files ----

/** A client with a job at a fixed price, and what `more` adds. → the text of the file */
function fileOf(more = () => {}, { address = 'anna@smith.example' } = {}) {
  let ms = Date.now() - 60000
  const now = () => (ms += 5)
  const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'seed' }), now, rand: Math.random })
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', email: 'hello@swift.example', howToPay: 'Bank transfer to 12 34' }))
  const client = addClient(store, { name: 'Smith Bakery', contact: 'Anna Smith', email: address })
  const shop = addWork(store, { name: 'Online shop', client: { id: client }, billing: 'fixed', price: 480000 })
  const invoice = () => addInvoice(store, { client: { id: client }, picks: [{ work: unbilled(store)[0], price: 480000, times: [] }] })
  more(store, { client, shop, invoice })
  return fileWith(b.html, store.data())
}
/** An invoice that is given out, and its email waits on the device `device`. */
const waiting = (device = 'one', at = Date.now()) => fileOf((store, { invoice }) => {
  const today = new Date().toISOString().slice(0, 10)
  issue(store, invoice(), { today, now: at, name: 'Laptop', also: (x, version, serial) => putMail(x, store, version, { toName: 'Anna Smith', to: 'anna@smith.example', subject: 'Invoice ' + serial, text: 'Hi Anna' }, { device: { id: device, name: device === 'one' ? 'Laptop' : 'Office' }, now: at }) })
})

// ---- the mail service ----

let count = 0
/** A browser with the mail service. `mode`: 'take', 'refuse', 'unread' (it took it, but the answer is lost), 'cut' (it never came), 'hold' (no answer) */
async function start(text, { touch = false, width = 1280, height = 800, connected = true, device = 'one', offline = false, disk = false } = {}) {
  const ctx = await b.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, acceptDownloads: true })
  const post = { mails: [], asked: 0, strays: [], mode: 'take', good: KEY, down: offline }
  await ctx.route(/^https?:/, async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === b.server.origin) return route.continue()
    if (post.play && post.play(url, route)) return
    if (url.origin !== HOST) {
      post.strays.push(url.href)
      return route.abort()
    }
    if (post.down) return route.abort('internetdisconnected')
    const body = JSON.parse(route.request().postData())
    const answer = (status, data) => route.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify({ request_id: 'r', data }) })
    if (body.api_key !== post.good) return answer(400, { error: "An API User matching the passed 'api_key' was not found, Please check the key is correct and try again - Code(01J)", error_code: 'E_ApiResponseCodes.API_EXCEPTION' })
    if (url.pathname === '/v3/api_keys/permissions') {
      post.asked += 1
      if (post.slow) await new Promise((done) => setTimeout(done, post.slow)) // time for another tab to come between
      return answer(200, ['/email/send'])
    }
    post.mails.push(body)
    if (post.mode === 'cut' || post.mode === 'unread') return route.abort('connectionreset')
    if (post.mode === 'hold') return
    if (post.mode === 'refuse') return answer(200, { succeeded: 0, failed: 1, failures: ['anna@smith.example is blocked'] })
    return answer(200, { succeeded: 1, failed: 0, failures: [], email_id: 'id-' + post.mails.length })
  })
  let url = '/mail-' + ++count + '.html'
  if (disk) {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'freelancer-mail-')), 'freelancer.html')
    writeFileSync(file, text)
    url = pathToFileURL(file).href
  } else b.server.put(url, text)
  const kept = { 'planfile:freelancer:device': JSON.stringify({ id: device }), ...(connected ? { 'planfile:service:smtp2go': JSON.stringify({ key: KEY, from: 'me@swift.example' }) } : {}) }
  await ctx.addInitScript((all) => {
    if (localStorage.getItem('begun')) return
    localStorage.setItem('begun', '1')
    for (const [key, value] of Object.entries(all)) localStorage.setItem(key, value)
  }, kept)
  /** One more tab with the file. Its clock can be put forward. */
  const tab = async () => {
    const page = await openApp(ctx, url, { view: 'board' })
    await page.clock.install()
    page.setDefaultTimeout(5000)
    page.on('dialog', (dialog) => dialog.accept())
    await page.waitForSelector(q('app-screen'))
    await settled(page)
    return page
  }
  return { ctx, post, tab, url, page: await tab(), put: (other) => b.server.put(url, other) }
}
const on = (page) => (name) => page.locator(q(name) + ':visible').first()
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const go = async (page, path) => {
  await page.evaluate((to) => window.__ctx.go(to), path)
  await settled(page)
}
const pass = async (page, ms) => {
  await page.clock.fastForward(ms)
  await settled(page)
}
/** Until the email of this page stands like that. */
const until = (page, state) => page.waitForFunction((want) => {
  const { store } = window.planfile
  const all = store.list('message')
  return all.length > 0 && window.__ctx.hooks.mail.stateOf(all[all.length - 1]) === want
}, state, { timeout: 8000 })
const states = (page) => page.evaluate(() => window.planfile.store.list('message').map((rec) => window.planfile.store.value(rec, 'state')))
/** Everything that could make it go out again by itself, and time for it. */
const provoke = async (page) => {
  for (const ms of [4000, 61000, 61000, 300000]) {
    await page.evaluate(() => {
      window.dispatchEvent(new Event('online'))
      window.dispatchEvent(new Event('focus'))
    })
    await pass(page, ms)
    await page.waitForTimeout(120)
  }
}
const documentId = (page) => page.evaluate(() => window.planfile.store.list('document')[0].id)
const says = (page, name) => page.locator(q(name) + ' p').first().textContent()

const stories = {
  'the first quote by email, from the first screen, on a phone': async () => {
    const { page, post } = await start(fileOf((store, { shop }) => store.tx('Quote', (x) => {
      const quote = x.create('document', { kind: 'quote', project: shop, title: 'Online shop' })
      x.create('line', { document: quote, role: 'item', text: 'Everything', price: 480000 })
    }), { address: null }), { touch: true, width: 320, height: 640, connected: false })
    const T = on(page)
    const tap = async (name) => {
      await T(name).tap()
      await settled(page)
    }
    /** From the first screen to the quote, the way somebody looks for it. */
    const toQuote = async () => {
      await tap('page-home')
      await tap('page-sales')
      await tap('viewtab-sales-quotes')
      await tap('row-open')
    }
    await toQuote()
    await tap('paper-give')
    await tap('give-how-email')
    t.eq([(await T('give-connect').textContent()).includes('for free'), await T('give-go').textContent(), await fits(page)], [true, 'Connect email\u2026', true], 'without a mail service, the window says what is missing, and leads there')
    await tap('give-go')
    const which = page.locator(q('fm-step'))
    t.eq([await which.locator('li').evaluateAll((all) => all.map((el) => el.dataset.id)), await fits(page)], [['smtp2go', 'brevo', 'mailgun', 'gmail', 'outlook'], true], 'five ways to send stand there, and nothing about where the file is kept')
    await which.locator('li[data-id="smtp2go"] ' + q('set-connect')).tap()
    await T('fm-service-key').waitFor()
    t.eq(await fits(page), true, 'the form of the service fits')
    await T('fm-service-key').fill('api-wrong')
    await T('fm-service-from').fill('me@swift.example')
    await tap('fm-service-go')
    await page.waitForFunction(() => /does not know this key/.test(document.querySelector('[data-test="fm-service-error"]').textContent))
    t.eq(await page.evaluate(() => localStorage.getItem('planfile:service:smtp2go')), null, 'a wrong key is told, and not kept')
    await T('fm-service-key').fill(KEY)
    await tap('fm-service-go')
    await page.locator(q('fm-step')).waitFor({ state: 'detached' })
    await page.keyboard.press('Escape')
    await settled(page)
    await toQuote()
    await tap('paper-give')
    t.eq([await T('give-to').isVisible(), await T('send-file').textContent(), await fits(page)], [true, 'Attached: Quote Online shop, Smith Bakery.pdf', true], 'then email is the way that is offered, with the paper attached')
    await tap('give-go')
    t.eq(await page.locator('.pf-form').textContent().then((text) => text.includes('Anna Smith has no email address yet.')), true, 'an address nobody has written down is asked for')
    await T('give-to').fill('anna@smith.example')
    await T('give-to').press('Tab')
    await settled(page)
    t.eq([await T('give-go').textContent(), await T('give-subject').inputValue(), await fits(page)], ['Send to anna@smith.example', 'Quote: Online shop', true], 'the button says to whom')
    await tap('send-look')
    t.eq([await T('send-sheets').isVisible(), await fits(page)], [true, true], 'and what goes along can be looked at')
    await tap('give-go')
    t.eq([await T('mail-words').textContent(), post.mails.length, await page.evaluate(() => window.planfile.store.list('version').length), await fits(page)], ['Sending in 10', 0, 0, true], 'for ten seconds nothing has happened yet')
    const small = await page.evaluate(() => Array.from(document.querySelectorAll('.fl-mail button')).filter((el) => el.offsetParent && el.getBoundingClientRect().height < 40).length)
    t.eq(small, 0, 'what stands there can be pressed')
    await tap('mail-cancel')
    await pass(page, 20000)
    t.eq([post.mails.length, await page.evaluate(() => window.planfile.store.list('version').length), await T('paper-give').isVisible()], [0, 0, true], 'taken back, nothing is sent and the quote is a draft as before')
    await tap('paper-give')
    t.eq(await T('give-to').inputValue(), 'anna@smith.example', 'the address was kept for them')
    await tap('give-go')
    await pass(page, 10500)
    await until(page, 'sent')
    await settled(page)
    const [mail] = post.mails
    t.eq([post.mails.length, mail.sender, mail.to, mail.subject, mail.custom_headers], [1, '"Swift Studio" <me@swift.example>', ['"Anna Smith" <anna@smith.example>'], 'Quote: Online shop', [{ header: 'Reply-To', value: 'hello@swift.example' }]], 'then it goes out, once')
    await tap('tab-preview')
    const [file] = await Promise.all([page.waitForEvent('download'), tap('paper-pdf')])
    t.ok(readFileSync(await file.path()).equals(Buffer.from(mail.attachments[0].fileblob, 'base64')), 'the paper in it is to the byte the one that "Save as PDF" gives')
    await provoke(page)
    t.eq([post.mails.length, post.strays], [1, []], 'and never again; nobody else was asked anything')
    await tap('page-sales')
    await tap('viewtab-sales-emails')
    t.eq([await T('group-title').textContent(), await T('row-title').textContent(), await fits(page)], ['Sent', 'Anna Smith', true], 'it stands under Sales, Emails')
    await T('row-open').tap()
    await settled(page)
    t.eq([await T('mail-to').textContent(), (await T('mail-when').textContent()).endsWith(' with SMTP2GO'), await fits(page)], ['Anna Smith, anna@smith.example', true, true], 'and can be read again')
    t.eq(page.errors.filter((line) => !line.includes('400')), [], 'no error in the console')
  },

  'from a Gmail mailbox, and when the sign-in has ended, on a phone': async () => {
    const { ctx, page, post } = await start(fileOf((store, { invoice }) => invoice()), { touch: true, width: 320, height: 640, connected: false })
    const T = on(page)
    const tap = async (name) => {
      await T(name).tap()
      await settled(page)
    }
    const google = { tokens: [], mails: [], over: false }
    post.play = (url, route) => {
      const say = (status, body) => void route.fulfill({ status, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }, body: JSON.stringify(body) })
      if (url.host === 'accounts.google.com') return !void route.fulfill({ body: 'Google' })
      if (route.request().method() === 'OPTIONS') return !say(204, {})
      if (url.host === 'oauth2.googleapis.com') {
        google.tokens.push(new URLSearchParams(route.request().postData()).get('grant_type'))
        return !say(...(google.over ? [400, { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }] : [200, { access_token: 'access', expires_in: google.short ? 60 : 3600, refresh_token: 'refresh', scope: 'https://www.googleapis.com/auth/gmail.send' }]))
      }
      if (url.host !== 'gmail.googleapis.com') return false
      google.mails.push(Buffer.from(JSON.parse(route.request().postData()).raw, 'base64url').toString())
      return !say(200, { id: 'g' + google.mails.length })
    }
    /** From the form of Gmail to the end of the sign-in. */
    const signIn = async () => {
      await tap('fm-service-go')
      await T('fm-service-show').waitFor()
      const [tab] = await Promise.all([ctx.waitForEvent('page'), T('fm-service-show').tap()])
      await tab.waitForLoadState()
      const state = new URL(tab.url()).searchParams.get('state')
      await tab.close()
      t.eq(await fits(page), true, 'the second half of the form fits')
      await T('fm-service-pasted').fill('http://127.0.0.1:8765/?state=' + state + '&code=4%2F0A&scope=x')
      google.over = false
      await tap('fm-service-finish')
      await page.locator(q('fm-step')).waitFor({ state: 'detached' })
      await page.keyboard.press('Escape')
      await settled(page)
    }
    await tap('page-sales')
    await tap('viewtab-sales-emails')
    await tap('emails-connect-go')
    await page.locator(q('fm-step') + ' li[data-id="gmail"] ' + q('set-connect')).tap()
    await settled(page)
    t.eq(await fits(page), true, 'the form of Gmail fits')
    await T('fm-service-client').fill('me.apps.googleusercontent.com')
    await T('fm-service-secret').fill('GOCSPX-1')
    await T('fm-service-from').fill('me@gmail.example')
    google.short = true // the next email needs a new token
    await signIn()
    google.over = true
    await go(page, 'document/' + (await documentId(page)))
    await tap('bill-issue')
    await T('issue-name').fill('Phone')
    await tap('issue-go')
    await pass(page, 10500)
    await page.waitForFunction(() => window.__ctx.hooks.mail.over())
    await settled(page)
    const asked = google.tokens.length
    for (const ms of [61000, 61000, 61000]) await pass(page, ms)
    t.eq([google.tokens.length, google.mails.length, await says(page, 'record-next')], [asked, 0, 'Not sent to anna@smith.example yet: your sign-in to Google has ended. Sign in again, and it goes out.'], 'the sign-in is over: the email waits, the paper says why, and nobody is asked every minute')
    t.eq(await T('mail-connect').textContent(), 'Sign in again\u2026', 'with the way to put it right')
    await tap('mail-connect')
    google.short = false
    await signIn()
    await until(page, 'sent')
    await settled(page)
    t.eq([google.mails.length, /^To: "Anna Smith" <anna@smith.example>$/m.test(google.mails[0].replace(/\r/g, '')), await states(page), post.strays], [1, true, ['sent'], []], 'then it goes out by itself, once, and nobody else was asked')
    await provoke(page)
    t.eq(google.mails.length, 1, 'and never again')
  },

  'an invoice that never left is taken back, by keyboard': async () => {
    const { page, post } = await start(waiting(), { offline: true })
    const T = on(page)
    const enter = async (name) => {
      await T(name).focus()
      await page.keyboard.press('Enter')
      await settled(page)
    }
    await enter('page-finance')
    await go(page, 'finance/invoices')
    await enter('row-open')
    t.eq(await page.locator(q('mail-back')).count(), 0, 'while its email waits, it cannot be taken back')
    await enter('mail-drop')
    await enter('mail-back')
    t.eq([await T('back-go').textContent(), (await T('back-words').textContent()).includes('Smith Bakery in another way'), await T('back-told').textContent()], ['Nobody has it, take it back', true, 'It is a draft again, which you can change, send or delete. The number ' + year + '-A001 is not used again.'], 'the window says what it cannot know')
    await enter('back-go')
    t.eq([await says(page, 'record-next'), await T('bill-issue').isVisible()], ['A draft. Nobody has it yet. ' + year + '-A001 was taken back, so it gets a new number.', true], 'it is a draft again')
    await go(page, 'finance/invoices')
    t.eq(await page.locator(q('group-title') + ':visible').allTextContents(), ['Not given out yet', 'Taken back, never sent'], 'the list shows the draft, and the number that is used up')
    await page.locator(q('row-open')).last().click()
    await settled(page)
    t.eq([await T('sent-back').textContent(), await page.locator(q('sent-pdf')).count()], ['Taken back, never sent. Its number is not used again.', 0], 'what stood on it can be read, and not given to anybody')
    await page.keyboard.press('Escape')
    await go(page, 'sales/emails')
    await T('row-open').click()
    await settled(page)
    t.eq([await T('mail-paper').isVisible(), await page.locator(q('mail-resend')).count()], [true, 0], 'nor can its email be sent again')
    await page.keyboard.press('Escape')
    post.down = false
    await provoke(page)
    await go(page, 'document/' + (await documentId(page)))
    await T('bill-issue').click()
    await T('issue-go').click()
    await pass(page, 10500)
    await until(page, 'sent')
    t.eq([post.mails.length, post.mails[0].subject.startsWith('Invoice ' + year + '-A001')], [1, false], 'sent again it has another number, and only that one goes out')
    t.eq(page.errors.filter((line) => !line.includes('ERR_')), [], 'no error in the console')
  },

  'an invoice by email, by keyboard': async () => {
    const { page, post } = await start(fileOf((store, { invoice }) => invoice()))
    const T = on(page)
    const enter = async (name) => {
      await T(name).focus()
      await page.keyboard.press('Enter')
      await settled(page)
    }
    await enter('page-finance')
    await go(page, 'finance/invoices')
    await enter('row-open')
    await enter('bill-issue')
    t.eq([await T('issue-subject').inputValue(), await T('issue-told').textContent()], ['Invoice ' + year + '-A001: Online shop', 'Number ' + year + '-A001. You have ten seconds to take it back. This page is not connected to its file yet. Connect it, so that the file knows what was sent.'], 'the number is in the subject, and stands below')
    await T('issue-name').fill('Laptop')
    await enter('issue-go')
    await enter('mail-cancel')
    t.eq([await page.evaluate(() => window.planfile.store.list('series').length), await page.evaluate(() => window.planfile.store.list('version').length)], [0, 0], 'taken back in time, no number was used')
    await enter('bill-issue')
    await T('issue-name').fill('Laptop')
    await enter('issue-go')
    await pass(page, 10500)
    await until(page, 'sent')
    await settled(page)
    t.eq([post.mails.length, post.mails[0].subject, post.mails[0].attachments[0].filename], [1, 'Invoice ' + year + '-A001: Online shop', 'Invoice ' + year + '-A001, Smith Bakery.pdf'], 'it went out with its number')
    t.eq(await T('record-state').textContent(), 'Open', 'the invoice is open')
    await enter('record-more')
    await enter('paper-menu-remind')
    t.eq([await T('remind-subject').inputValue(), (await T('remind-text').inputValue()).includes('$4,800.00 is still open')], ['Reminder: invoice ' + year + '-A001', true], 'a reminder says what is open')
    await enter('remind-go')
    await pass(page, 10500)
    await page.waitForFunction(() => window.planfile.store.list('message').filter((rec) => window.planfile.store.value(rec, 'state') === 'sent').length === 2)
    t.eq([post.mails.length, post.mails[1].attachments[0].fileblob === post.mails[0].attachments[0].fileblob], [2, true], 'and brings the same paper along')
    await page.evaluate(() => {
      while (window.planfile.store.canUndo) window.planfile.store.undo()
    })
    await provoke(page)
    t.eq([post.mails.length, await states(page), post.strays], [2, ['sent', 'sent'], []], 'Undo sends nothing again')
    t.eq(page.errors, [], 'no error in the console')
  },

  'what changes in the ten seconds stops it': async () => {
    const { page, post } = await start(fileOf((store, { invoice }) => invoice()))
    const T = on(page)
    await go(page, 'document/' + (await documentId(page)))
    await T('bill-issue').click()
    await T('issue-go').click()
    await page.evaluate(() => window.planfile.store.tx('Other price', (x) => x.update(window.planfile.store.list('line')[0].id, { price: 100 })))
    await pass(page, 10500)
    await page.waitForTimeout(200)
    t.eq([post.mails.length, await page.evaluate(() => window.planfile.store.list('version').length), (await T('toast').textContent()).includes('changed in the meantime')], [0, 0, true], 'nobody gets what they did not look at')
  },

  'beside a timer that runs, on a phone': async () => {
    const { page, post } = await start(fileOf((store, { shop, invoice }) => {
      invoice()
      store.tx('Start', (x) => x.create('time', { project: shop, projectName: 'Online shop', start: new Date(Date.now() - 45000000).toISOString(), day: new Date().toISOString().slice(0, 10), billable: true }))
    }), { touch: true, width: 320, height: 640 })
    const T = on(page)
    await go(page, 'document/' + (await documentId(page)))
    await T('bill-issue').tap()
    await T('issue-name').fill('Phone')
    await T('issue-to').fill('wilhelmina.wommelsdorf@smith-bakery-and-more.example')
    await T('issue-to').press('Tab')
    await settled(page)
    t.eq(await T('issue-go').evaluate((el) => [el.textContent.startsWith('Send to wilhelm'), el.scrollWidth <= el.clientWidth]), [true, true], 'a long address does not run out of the button')
    await T('issue-go').tap()
    await settled(page)
    // what stands in the strip, from left to right: nothing lies over the next one, or beyond the edge
    const strip = () => page.evaluate(() => {
      const all = Array.from(document.querySelectorAll('.pf-slot button')).filter((el) => el.offsetParent).map((el) => [el.getBoundingClientRect(), el.scrollWidth <= el.clientWidth + 1])
      return [all.length, all.every(([box, whole], n) => whole && box.right <= (n + 1 < all.length ? all[n + 1][0].left : innerWidth) + 0.5)]
    })
    t.eq(await strip(), [3, true], 'the timer and what takes the email back have room')
    await T('mail-cancel').tap()
    post.mode = 'refuse'
    await T('bill-issue').tap()
    await T('issue-go').tap()
    await pass(page, 10500)
    await until(page, 'failed')
    await settled(page)
    t.eq(await strip(), [3, true], 'and so have the timer and what was not sent')
  },

  'without a connection it waits, and then goes out once': async () => {
    const { ctx, page, post } = await start(waiting(), { offline: true })
    await ctx.setOffline(true)
    await pass(page, 4000)
    await provoke(page)
    t.eq([await states(page), post.mails.length], [['waiting'], 0], 'it waits')
    await go(page, 'sales/emails')
    t.eq([await on(page)('group-title').textContent(), await on(page)('mail-words').textContent()], ['Not sent', '1 not sent'], 'and that is said')
    await ctx.setOffline(false)
    await provoke(page)
    t.eq([await states(page), post.mails.length], [['waiting'], 0], 'a network without the internet changes nothing')
    post.down = false
    await provoke(page)
    await until(page, 'sent')
    await provoke(page)
    t.eq(post.mails.length, 1, 'then it goes out, once')
  },

  'without an answer nobody knows, and only a person sends it again': async () => {
    for (const mode of ['unread', 'cut', 'hold']) {
      const { page, post, tab } = await start(waiting())
      post.mode = mode
      await pass(page, 4000)
      if (mode === 'hold') {
        for (let n = 0; n < 100 && post.mails.length === 0; n += 1) await page.waitForTimeout(50)
        await page.close({ runBeforeUnload: false })
      } else await until(page, 'unsure')
      if (mode !== 'hold') await page.close()
      post.mode = 'take'
      // The file on the server never heard of it: the draft is not taken, so it says that the email waits
      const later = await tab()
      await provoke(later)
      t.eq([mode, post.mails.length], [mode, 1], 'the page is closed and opened again, and the file says that it waits: it does not go out again')
      await until(later, 'unsure')
      await go(later, 'sales/emails')
      const T = on(later)
      await T('row-open').click()
      t.ok((await says(later, 'mail-how')).startsWith('Nobody knows whether the email to anna@smith.example arrived'), 'the window says so', await says(later, 'mail-how'))
      if (mode === 'cut') {
        await T('mail-again').click()
        await until(later, 'sent')
        await provoke(later)
        t.eq(post.mails.length, 2, 'somebody has it sent again: once')
      } else {
        await T('mail-arrived').click()
        await until(later, 'sent')
        await provoke(later)
        t.eq(post.mails.length, 1, 'somebody says that it arrived: nothing goes out')
      }
    }
  },

  'two tabs with one file send it once, from a server and opened from disk': async () => {
    for (const disk of [false, true]) {
      const { page, post, tab } = await start(waiting(), { disk })
      const other = await tab()
      t.eq(await page.evaluate(() => navigator.locks.request('a', () => 'held').catch((err) => err.name)), 'held', (disk ? 'from disk' : 'from a server') + ' the tabs can take turns')
      post.slow = 700
      // both begin in the same moment, before either has looked by itself
      await Promise.all([page, other].map((one) => one.evaluate(() => void window.dispatchEvent(new Event('online')))))
      await Promise.all([until(page, 'sent'), until(other, 'sent')])
      await Promise.all([provoke(page), provoke(other)])
      t.eq([post.mails.length, post.strays], [1, []], 'both wanted to')
      if (disk) t.eq([await page.evaluate(() => location.protocol), page.errors], ['file:', []], 'the live file is opened like this')
    }
  },

  'own words, a credit note, and one that is not to go out after all': async () => {
    const { page, post } = await start(fileOf((store, { invoice }) => {
      const today = new Date().toISOString().slice(0, 10)
      const id = invoice()
      issue(store, id, { today, now: Date.now(), name: 'Laptop' })
      addCredit(store, store.list('version')[0].id)
    }))
    const T = on(page)
    await page.evaluate(() => window.__ctx.hooks.openSettings('business'))
    await settled(page)
    await T('set-biz-mailCredit').fill('Dear [name], here is [number]. Sorry!')
    await T('set-biz-mailCredit').press('Tab')
    await page.keyboard.press('Escape')
    await settled(page)
    const credit = await page.evaluate(() => window.planfile.store.list('document').find((rec) => window.planfile.store.value(rec, 'kind') === 'credit').id)
    await go(page, 'document/' + credit)
    await T('bill-issue').click()
    t.eq(await T('issue-text').inputValue(), 'Dear Anna, here is ' + year + '-B001. Sorry!', 'the words from Settings, filled in')
    post.down = true
    await T('issue-go').click()
    await pass(page, 10500)
    await page.waitForFunction(() => window.planfile.store.list('message').length === 1)
    await settled(page)
    await T('mail-drop').click()
    post.down = false
    await provoke(page)
    t.eq([post.mails.length, await says(page, 'record-next')], [0, 'It is final, but the email to anna@smith.example was not sent.'], 'one that was cancelled does not go out, and the paper says so')
    await T('mail-resend').click()
    await T('resend-go').click()
    await pass(page, 10500)
    await page.waitForFunction(() => window.planfile.store.list('message').some((rec) => window.planfile.store.value(rec, 'state') === 'sent'))
    t.eq([post.mails.length, post.mails[0].attachments[0].filename], [1, 'Credit note ' + year + '-B001, Smith Bakery.pdf'], 'and can be sent after all')
    t.eq(page.errors.filter((line) => !line.includes('ERR_')), [], 'no error in the console')
  },

  'an older file, after it was sent': async () => {
    const text = waiting()
    const { page, post, tab, put } = await start(text)
    await pass(page, 4000)
    await until(page, 'sent')
    await page.close()
    put(text)
    const later = await tab()
    await provoke(later)
    t.eq([post.mails.length, await states(later)], [1, ['sent']], 'it says "waiting" in there: this browser knows better, and puts it right')
  },

  'refused, with the reason, and put right': async () => {
    const { page, post } = await start(waiting())
    const T = on(page)
    post.mode = 'refuse'
    await pass(page, 4000)
    await until(page, 'failed')
    await provoke(page)
    t.eq(post.mails.length, 1, 'what was refused is not tried again by itself')
    await go(page, 'document/' + (await documentId(page)))
    t.eq(await says(page, 'record-next'), 'Not sent to anna@smith.example: anna@smith.example is blocked.', 'the paper says why')
    post.mode = 'take'
    await T('mail-change').click()
    await T('resend-to').fill('office@smith.example')
    await T('resend-to').press('Tab')
    await T('resend-go').click()
    await pass(page, 10500)
    await until(page, 'sent')
    t.eq([post.mails.length, post.mails[1].to, await states(page)], [2, ['"Anna Smith" <office@smith.example>'], ['sent']], 'with another address it goes out')
  },

  'one that waits on another device': async () => {
    const { page, post } = await start(waiting('two'))
    await pass(page, 4000)
    await provoke(page)
    t.eq(post.mails.length, 0, 'it is not sent from here by itself')
    await go(page, 'document/' + (await documentId(page)))
    t.ok((await says(page, 'record-next')).includes('waits on Office'), 'the paper says where it waits', await says(page, 'record-next'))
    await on(page)('mail-here').click()
    await until(page, 'sent')
    await provoke(page)
    t.eq(post.mails.length, 1, 'but when somebody says so')
  },

  'one that waited for days asks first': async () => {
    const { page, post } = await start(waiting('one', Date.now() - 5 * 86400000))
    await pass(page, 4000)
    await provoke(page)
    t.eq(post.mails.length, 0, 'it does not go out by itself')
    await go(page, 'sales/emails')
    await on(page)('row-act').click()
    await until(page, 'sent')
    t.eq(post.mails.length, 1, 'but when it is pressed')
  },
}

try {
  await Promise.all(Object.entries(stories).map(async ([name, story]) => {
    try {
      await story()
    } catch (err) {
      t.ok(false, name + ' ran to its end', String((err && err.stack) || err).slice(0, 900))
    }
  }))
} finally {
  await b.close()
}
t.done()
