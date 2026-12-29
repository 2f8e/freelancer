// Receipts in a folder, as somebody uses them (docs/app/DESIGN.md, "Receipts"): from the first screen on a small phone, by keyboard,
// after a restart, and in a browser that has no folders. The folder is a real one of the browser; the picker is the only thing played.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('receipts-pages')
const b = await launchApp()
const init = () => {
  window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Desk', { create: true })
  const real = FileSystemHandle.prototype.queryPermission
  FileSystemHandle.prototype.queryPermission = function (opts) {
    return sessionStorage.locked === 'yes' ? Promise.resolve('prompt') : real ? real.call(this, opts) : Promise.resolve('granted')
  }
  FileSystemHandle.prototype.requestPermission = async () => {
    sessionStorage.locked = 'no'
    return 'granted'
  }
}
const open = async (opts) => {
  const page = await b.open({ text: b.html, init, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page, .pf-form, .pf-fs-main')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const small = (page) => page.evaluate(() => Array.from(document.querySelectorAll('.pf-form button, .pf-form label.pf-btn, .pf-fs-main button, .pf-fs-main label.pf-btn')).filter((el) => el.offsetParent && (el.offsetHeight < 40 || el.offsetWidth < 40)).map((el) => el.textContent || el.getAttribute('aria-label')))
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64')
const picture = (name) => ({ name, mimeType: 'image/png', buffer: PNG })
const pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% ' + name) })
/** What lies in the folder, and what the workspace knows of it. */
const both = (page) => page.evaluate(async () => {
  const { store } = window.planfile
  return { files: await window.planfile.folder('Receipts').list(), known: store.list('receipt').map((rec) => [store.value(store.get(rec.expense), 'payee'), rec.path, rec.name]).sort() }
})
const put = (page, path, text) => page.evaluate(async ([path, text]) => {
  let dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Desk', { create: true })).getDirectoryHandle('Receipts', { create: true })
  const names = path.split('/')
  for (const name of names.slice(0, -1)) dir = await dir.getDirectoryHandle(name, { create: true })
  const out = await (await dir.getFileHandle(names.at(-1), { create: true })).createWritable()
  await out.write(text)
  await out.close()
}, [path, text])
const spent = async (page, list) => {
  await page.evaluate((list) => window.planfile.store.tx('Seed', (t) => list.forEach((one) => t.create('expense', one))), list)
  await settled(page)
}
const waitFor = (page, name, text) => page.waitForFunction(([sel, text]) => Array.from(document.querySelectorAll(sel)).some((el) => el.offsetParent && el.textContent.includes(text)), [q(name), text])

const stories = {
  'a receipt goes along with a new expense, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    await tap('page-finance')
    await tap('viewtab-finance-expenses')
    await tap('expenses-first')
    await T('new-expense-receipt-choose').scrollIntoViewIfNeeded()
    t.eq([(await T('new-expense-receipt-folder').textContent()).includes('sorted by year'), await T('new-expense-receipt-file').isVisible(), await fits(page), await small(page)], [true, false, true, []], 'before the first one it says what the folder is for')
    await tap('new-expense-receipt-choose')
    await T('new-expense-receipt-file').waitFor({ state: 'attached' })
    await page.locator(q('new-expense-receipts') + ' input[type=file]').setInputFiles(picture('IMG_4711.PNG'))
    await settled(page)
    t.eq([await T('new-expense-receipt-name').textContent(), await fits(page), await small(page), (await both(page)).files], ['IMG_4711.PNG', true, [], []], 'it is held until the expense is written down')
    await T('new-expense-amount').fill('84.50')
    await T('new-expense-day').fill('2027-01-15')
    await T('new-expense-payee').fill('Font/shop')
    await page.keyboard.press('Enter')
    await tap('new-expense-go')
    await T('row').first().waitFor()
    t.eq(await both(page), { files: ['2027/2027-01-15 Font shop 84.50.png'], known: [['Font/shop', '2027/2027-01-15 Font shop 84.50.png', 'IMG_4711.PNG']] }, 'the file stands in the folder of its year under a name that says what it is')
    await page.locator(q('row-open') + ':visible').first().tap()
    await T('expense-receipts').locator(q('row-open')).tap()
    await T('receipt-image').waitFor()
    await page.waitForFunction((sel) => document.querySelector(sel).width === 2, q('receipt-image'))
    t.eq([await T('receipt-image').getAttribute('role'), await fits(page), await small(page)], ['img', true, []], 'a tap shows the picture')
    const [tab] = await Promise.all([page.context().waitForEvent('page'), tap('receipt-tab')])
    t.eq(await tab.evaluate(() => document.contentType), 'image/png', 'or opens it in a tab')
    t.eq(page.errors, [], 'no error in the console')
  },
  'a second one, and one taken off, by keyboard': async () => {
    const page = await open({})
    const T = on(page)
    await spent(page, [{ day: '2027-01-15', amount: 1250, payee: 'Fontshop' }])
    await page.evaluate(() => window.planfile.folder('Receipts').choose())
    await page.evaluate(() => window.__ctx.go('finance/expenses'))
    await T('row-open').first().focus()
    await page.keyboard.press('Enter')
    for (const name of ['a.pdf', 'b.pdf']) {
      await page.locator(q('expense-receipts') + ' input[type=file]').setInputFiles(pdf(name))
      await waitFor(page, 'expense-receipts', name === 'a.pdf' ? '12.50.pdf' : '12.50 2.pdf')
    }
    t.eq((await both(page)).files, ['2027/2027-01-15 Fontshop 12.50 2.pdf', '2027/2027-01-15 Fontshop 12.50.pdf'], 'a second receipt never takes the place of the first')
    await page.locator(q('expense-receipts') + ' input[type=file]').setInputFiles(pdf('b.pdf'))
    await settled(page)
    t.eq([(await both(page)).files.length, (await both(page)).known.length], [2, 2], 'the same file once more is there already')
    await T('expense-receipts').locator(q('row-more')).first().focus()
    await page.keyboard.press('Enter')
    await T('receipt-off').waitFor()
    await T('receipt-off').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    const now = await both(page)
    t.eq([now.files.length, now.known.length], [2, 1], 'taken off, the file stays in the folder')
    t.eq(page.errors, [], 'no error in the console')
  },
  'what the folder and the expenses do not agree on': async () => {
    const page = await open({ width: 390, height: 740, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    await spent(page, [{ day: '2027-01-15', amount: 1250, payee: 'Fontshop' }, { day: '2027-01-14', amount: 700, payee: 'Cafe' }, { day: '2027-01-13', amount: 900, payee: 'Binder', receipt: 'In the binder' }])
    await put(page, 'photo 2027-01-15 12.50.pdf', '%PDF-1.4')
    await put(page, '2027/IMG_20270112.pdf', '%PDF-1.4')
    await tap('page-finance')
    await tap('viewtab-finance-expenses')
    await tap('expenses-receipts')
    await tap('receipts-choose')
    await waitFor(page, 'receipts-lead', '2 expenses have none yet')
    t.eq([await T('receipts-odd').locator(q('row-title')).allTextContents().then((all) => all.sort()), await fits(page), await small(page)], [['IMG_20270112.pdf', 'photo 2027-01-15 12.50.pdf'], true, []], 'files that belong to nothing are listed')
    await T('receipts-odd').locator(q('row')).filter({ hasText: '12.50' }).locator(q('row-open')).tap()
    await T('give-receipt-go').waitFor()
    t.ok((await T('give-receipt-expense').inputValue()).includes('Fontshop'), 'the expense of that amount is chosen already')
    await tap('give-receipt-go')
    await waitFor(page, 'receipts-lead', '1 receipt is')
    t.eq((await both(page)).known, [['Fontshop', 'photo 2027-01-15 12.50.pdf', 'photo 2027-01-15 12.50.pdf']], 'given to it, the file stays where and as it is')
    await T('receipts-odd').locator(q('row')).filter({ hasText: 'IMG_' }).locator(q('row-act')).tap()
    await T('new-expense-amount').fill('30')
    t.ok(/12/.test(await T('new-expense-day').inputValue()), 'an expense is written down for the other, with the day its name says')
    await tap('new-expense-go')
    await waitFor(page, 'receipts-odd', 'Everything is where it belongs')
    await page.evaluate(async () => (await (await (await navigator.storage.getDirectory()).getDirectoryHandle('Desk')).getDirectoryHandle('Receipts')).removeEntry('2027', { recursive: true }))
    await page.keyboard.press('Escape')
    await tap('expenses-receipts')
    await waitFor(page, 'receipts-odd', 'Not in the folder on this computer')
    t.eq(await T('receipts-odd').locator(q('row-title')).allTextContents(), ['IMG_20270112.pdf'], 'a receipt whose file is not here is named')
    await T('receipts-odd').locator(q('row-open')).tap()
    await waitFor(page, 'toast', 'It belongs into')
    await tap('receipts-stop')
    t.eq([await T('receipts-choose').isVisible(), (await page.evaluate(() => window.planfile.store.list('receipt').length))], [true, 2], 'the folder can be left, and nothing is forgotten')
    t.eq(page.errors, [], 'no error in the console')
  },
  'after a restart one click opens the folder again': async () => {
    const page = await open({ text: undefined }) // a file that has been saved: a new one is another one on every start
    const T = on(page)
    await page.evaluate(() => window.planfile.folder('Receipts').choose())
    await page.evaluate(() => (sessionStorage.locked = 'yes'))
    await page.reload()
    await page.waitForSelector(q('app-screen'))
    await spent(page, [{ day: '2027-01-15', amount: 1250, payee: 'Fontshop' }])
    await page.evaluate(() => window.__ctx.go('finance/expenses'))
    await T('expenses-receipts').click()
    await T('receipts-allow').click()
    await waitFor(page, 'receipts-lead', 'No receipt is in')
    t.eq([await T('receipts-folder').isVisible(), page.errors], [false, []], 'then it is there as before')
  },
  'a browser without folders': async () => {
    const page = await open({ width: 320, height: 640, touch: true, init: () => delete window.showDirectoryPicker })
    const T = on(page)
    await spent(page, [{ day: '2027-01-15', amount: 1250, payee: 'Fontshop' }])
    await page.evaluate(() => window.__ctx.go('finance/expenses'))
    await page.locator(q('row-open') + ':visible').first().tap()
    await T('receipts-away').scrollIntoViewIfNeeded()
    t.eq([(await T('receipts-away').textContent()).includes('your downloads'), await fits(page)], [true, true], 'it says what will happen')
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator(q('expense-receipts') + ' input[type=file]').setInputFiles(pdf('a.pdf'))])
    await waitFor(page, 'expense-receipts', '12.50.pdf')
    t.eq([download.suggestedFilename(), await page.evaluate(() => window.planfile.store.list('receipt').map((rec) => rec.path))], ['2027-01-15 Fontshop 12.50.pdf', ['2027/2027-01-15 Fontshop 12.50.pdf']], 'the file comes under its right name, and the workspace knows where it belongs')
    await T('expense-receipts').locator(q('row-open')).tap()
    await waitFor(page, 'toast', 'cannot look into folders')
    t.eq(page.errors, [], 'no error in the console')
  },
}
await Promise.all(Object.entries(stories).map(([name, run]) => run().catch((err) => t.ok(false, name + ': ' + String(err).split('\n').slice(0, 6).join(' | ')))))
await b.close()
t.done()
