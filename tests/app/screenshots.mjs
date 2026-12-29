#!/usr/bin/env node
// Makes docs/app/screenshots: the pictures, taken from the built app with a made-up business in it (made-up.mjs), and the page that shows
// them (README.md there). The README of the repository uses two of the same pictures.
//
//   node tools/build.mjs && node tests/app/screenshots.mjs [names…]     with names: only those pictures, to look at one while working on it
//
// Needs playwright-core and Chromium, as the browser tests do. The clock in the pictures stands still, so they only change when the app does.
// The page says which version they are of, and tests/app/unit/release.test.mjs lets no release go out with those of another one.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { serializeData } from '../../src/core/format.js'
import { APP_VERSION } from '../../src/core/version.js'
import { distText, fileWith, launch, openApp } from '../lib/browser.mjs'
import { business, NOW, ZONE } from './made-up.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = path.join(ROOT, 'docs', 'app', 'screenshots')
const FILE = 'swift-studio.html'

const { data, ids } = business()
const built = distText()
const ANCHOR = 'function mountKeys(ctx) {' // as tests/lib/app.mjs: it hands the pictures the way to a page
if (built.split(ANCHOR).length !== 2) throw new Error('the built file does not hold "' + ANCHOR + '" exactly once')
const text = fileWith(built.replace(ANCHOR, ANCHOR + '\n  window.__ctx = ctx'), serializeData(data))
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'freelancer-pictures-'))
const file = path.join(temp, FILE)
fs.writeFileSync(file, text)
// A stand-in for the connected file, so that the page says "Saved" as it does in use, and services that are connected already
const linked = 'window.__fake = window.__makeFakeHandle(' + JSON.stringify(FILE) + ', ' + JSON.stringify(text).replace(/</g, '\\u003c') + ', {}); window.__planfileTest = { handleStore: { get: () => window.__fake, put: () => undefined, delete: () => undefined } };'
  + 'localStorage.setItem("planfile:service:smtp2go", JSON.stringify({ key: "api-example", from: "hello@swift.example" })); localStorage.setItem("planfile:service:stripe", JSON.stringify({ key: "rk_test_example" }));'
  + 'localStorage.setItem("planfile:freelancer:device", JSON.stringify({ id: "laptop" }));'

const q = (name) => '[data-test="' + name + '"]'
const on = (page) => (name) => page.locator(q(name) + ':visible').first()
const go = (to) => (page) => page.evaluate((path) => window.__ctx.go(path), to)
const click = (...names) => async (page) => {
  for (const name of names) await on(page)(name).click()
}
/** Scroll until that stands at the top, below the bar. */
const to = (name, block = 'start') => (page) => page.locator(q(name) + ':visible').first().evaluate((el, where) => el.scrollIntoView({ block: where }), block)
const all = (...steps) => async (page) => {
  for (const step of steps) {
    await step(page)
    await page.waitForTimeout(150)
  }
}
const accent = (name) => (page) => page.evaluate((id) => window.__ctx.state.set({ accent: id }), name)
/** The statement of a bank, with two invoices that were paid and what was spent. */
const statement = async (page) => {
  const rows = [['06/07/2027', 'WIRE IN LUMEN ARCHITECTS INV 2027-A010', '5049.00'], ['06/08/2027', 'ACH CREDIT NORTHWIND CYCLES', '950.00'], ['06/08/2027', 'CHECKCARD 0607 ADOBE *CREATIVE CLOUD', '-59.99'], ['06/07/2027', 'POS PURCHASE FERN PRINTS PORTLAND ME', '-142.00'], ['06/04/2027', 'CHECKCARD 0603 RAILWAY BATH ME', '-31.50'], ['06/04/2027', 'POS PURCHASE SQ *CORNER CAFE', '-14.50']]
  await on(page)('finance-bank').click()
  await on(page)('table-file').waitFor({ state: 'attached' }).catch(() => {})
  await page.locator(q('table-file')).setInputFiles({ name: 'june.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount\n' + rows.map((row) => row.join(',')).join('\n') + '\n') })
  await on(page)('table-plan').waitFor()
}

const WIDE = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 780, phone: true }
// [title, what is said about it, pictures: [file name, what is in it, window, what to do first]]
const GALLERY = [
  ['Home', 'What is under way, who waits for you, and what to do next. A press on anything leads there.', [
    ['home', 'Home: projects under way, leads and money at a glance, and beside them what waits for you today', { ...WIDE, height: 960 }],
  ]],
  ['Leads and quotes', 'Who asks for work and what it could bring. A spec becomes a quote, and an accepted quote becomes the project, with its tasks and its budget.', [
    ['leads', 'The leads with what they are worth and what comes next', WIDE, go('sales/leads')],
    ['quote', 'An accepted quote on one side, and beside it the paper the client has', WIDE, go('document/' + ids.quote)],
    ['prices', 'The price list, with items, texts and a template', WIDE, go('sales/prices')],
  ]],
  ['Projects', 'Where each stands, its time against the budget, and what is not billed yet.', [
    ['projects', 'All projects in a table', WIDE, go('work/projects')],
    ['project', 'One project: its tasks, its hours against the budget, and the timer that runs', WIDE, go('project/' + ids.shop + '/work')],
    ['ahead', 'How full the next eight weeks are, and what money should come in which month', WIDE, go('work/ahead')],
  ]],
  ['Boards', 'The work of a project as cards, with the timer on each. Boards from Planfile can be brought in.', [
    ['board', 'The board of a project with three lists', WIDE, go('board/' + ids.board)],
    ['card', 'An open card with a checklist, a due date and the time spent on it', WIDE, all(go('board/' + ids.board), (page) => page.locator(q('card-tile'), { hasText: 'Checkout' }).last().click())],
  ]],
  ['Time', 'A timer in sight on every page, the week as a table, and a report to print or to save as a spreadsheet.', [
    ['week', 'The week as a table, with what it comes to', WIDE, go('time/week')],
    ['report', 'The report of a month by project, with a drawing of how it went', WIDE, all((page) => page.evaluate(() => window.__ctx.state.set({ 'time:report': { period: 'days', first: '2027-05-01', last: '2027-05-31' } })), go('time/report'))],
    ['month', 'Choosing a month or a whole year on the calendar', WIDE, all(go('time/report'), click('report-period'), (page) => page.keyboard.type('A month'), (page) => page.keyboard.press('Enter'), click('month-when-pick'))],
  ]],
  ['Invoices', 'From the hours and the prices of your projects, with a number of their own. What somebody was given stays as it was.', [
    ['invoice', 'An open invoice with a link to pay it online, and beside it the paper the client has', WIDE, all(go('document/' + ids.open), click('pay-ask'))],
    ['invoices', 'All invoices: what is late, open and paid', WIDE, go('finance/invoices')],
    ['send', 'The window that sends a reminder by email, with the link to pay', WIDE, all(go('document/' + ids.late), click('bill-remind'))],
  ]],
  ['Money', 'What came in and what was spent. A bank statement says which invoices were paid.', [
    ['finance', 'What came in and what was spent, month by month', WIDE, go('finance/overview')],
    ['bank', 'A bank statement being brought in: which lines paid an invoice, and which are expenses', WIDE, all(go('finance/overview'), statement)],
    ['expenses', 'Expenses by month and by kind, with their receipts', WIDE, go('finance/expenses')],
    ['year', 'The year: income, expenses and what is left', WIDE, go('finance/year')],
    ['taxes', 'What to set aside for taxes, and what to pay by when', WIDE, go('finance/taxes')],
  ]],
  ['Light, dark and colours', 'Seven accents, or a colour of your own, in light and in dark.', [
    ['home-dark', 'Home in the dark theme', { ...WIDE, height: 960, dark: true }],
    ['finance-dark', 'The money in the dark theme, with another accent', { ...WIDE, dark: true }, all(accent('blue'), go('finance/overview'))],
  ]],
  ['On a phone', 'Everything is there on a phone as well, down to 320 pixels.', [
    ['phone', 'Home on a phone', PHONE],
    ['phone-project', 'A project on a phone', PHONE, go('project/' + ids.shop)],
    ['phone-invoice', 'Paying online, on the page of an invoice on a phone', PHONE, all(go('document/' + ids.open), click('tab-write'), click('pay-ask'))],
    ['phone-week', 'The week on a phone', PHONE, go('time/week')],
  ]],
]

/** The picture as WebP, a fifth of the size of the PNG. The browser converts it. */
async function webp(page, png) {
  const url = await page.evaluate(async (base64) => {
    const img = new Image()
    img.src = 'data:image/png;base64,' + base64
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    canvas.getContext('2d').drawImage(img, 0, 0)
    return canvas.toDataURL('image/webp', 0.9)
  }, png.toString('base64'))
  if (!url.startsWith('data:image/webp')) throw new Error('this browser cannot write WebP')
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')
}
/** Stripe says that nothing was paid yet; nobody else is asked, and nothing leaves this computer. */
const answer = (route) => {
  const request = route.request()
  const { host } = new URL(request.url())
  if (host !== 'api.stripe.com') return route.abort()
  return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }, body: JSON.stringify({ object: 'list', data: [] }) })
}
async function shot([name, , { width, height, dark = false, phone = false }, act]) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce', timezoneId: ZONE, locale: 'en-US', ...(phone ? { hasTouch: true, isMobile: true } : {}) })
  ctx.setDefaultTimeout(15000)
  await ctx.clock.setFixedTime(NOW)
  await ctx.route(/^https?:/, answer)
  const page = await openApp(ctx, 'file://' + file, { view: 'board', init: linked })
  await page.waitForSelector(q('app-screen'))
  try {
    if (act) await act(page)
  } catch (err) {
    throw new Error(name + ': ' + err.message)
  }
  await page.evaluate(() => document.activeElement && document.activeElement !== document.body && !document.activeElement.closest('[role="dialog"]') && document.activeElement.blur())
  await page.waitForTimeout(900)
  const png = await page.screenshot()
  if (page.errors.length) throw new Error(name + ': ' + page.errors.join('\n'))
  const blank = await ctx.newPage()
  fs.writeFileSync(path.join(OUT, name + '.webp'), await webp(blank, png))
  await ctx.close()
}
function readme() {
  const lines = ['<!-- Made by tests/app/screenshots.mjs: change the words and the list of pictures there. -->', '<!-- Pictures of Freelancer ' + APP_VERSION + ' -->', '', '# Screenshots', '', 'The business in the pictures is made up. [Back to Freelancer](../../../README.md)', '']
  for (const [title, words, shots] of GALLERY) {
    lines.push('## ' + title, '', words, '')
    const phones = shots.every(([, , size]) => size.phone)
    const img = ([name, alt]) => '<img src="' + name + '.webp" width="' + (phones ? 210 : 860) + '" alt="' + alt.replace(/"/g, '&quot;') + '">'
    if (phones) lines.push(shots.map(img).join(' '), '')
    else for (const one of shots) lines.push(img(one), '')
  }
  return lines.join('\n').trimEnd() + '\n'
}

const only = process.argv.slice(2)
const pictures = GALLERY.flatMap(([, , shots]) => shots)
const wrong = only.filter((name) => !pictures.some((one) => one[0] === name))
if (wrong.length) throw new Error('there is no picture called ' + wrong.join(', '))
const browser = await launch()
try {
  fs.mkdirSync(OUT, { recursive: true })
  const wanted = pictures.filter(([name]) => !only.length || only.includes(name))
  for (let k = 0; k < wanted.length; k += 5) await Promise.all(wanted.slice(k, k + 5).map(shot))
  if (!only.length) {
    for (const old of fs.readdirSync(OUT)) if (old.endsWith('.webp') && !pictures.some(([name]) => name + '.webp' === old)) fs.rmSync(path.join(OUT, old)) // no longer in the list
    fs.writeFileSync(path.join(OUT, 'README.md'), readme())
  }
  for (const [name] of wanted) console.log(path.join('docs/app/screenshots', name + '.webp'), fs.statSync(path.join(OUT, name + '.webp')).size, 'bytes')
} finally {
  await browser.close()
  fs.rmSync(temp, { recursive: true, force: true })
}
