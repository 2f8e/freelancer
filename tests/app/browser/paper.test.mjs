// Specs and quotes as somebody uses them (docs/app/DESIGN.md, sections 6 and 10): from the first screen to the project
// with nothing typed twice, by keyboard and on a small phone; and a paper is the same on the screen, in print and as PDF.
import { readFileSync } from 'node:fs'
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('paper-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open(opts)
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const words = (scope) => scope.locator('text').allTextContents()
const kept = (page) => page.evaluate(() => window.planfile.store.list('version').map((one) => window.planfile.store.value(one, 'copy').paper.blocks.filter((block) => block.kind === 'item').map((block) => block.text)))
/** Something is downloaded. → [its name, what is in it] */
const download = async (page, act) => {
  const [file] = await Promise.all([page.waitForEvent('download'), act()])
  return [file.suggestedFilename(), readFileSync(await file.path(), 'latin1')]
}
const seed = (page) => page.evaluate(() => {
  const { store } = window.planfile
  let id = null
  store.tx('Seed', (t) => {
    t.update('ws', { name: 'Swift Studio' })
    const customer = t.create('customer', { name: 'Smith Bakery' })
    const project = t.create('project', { name: 'Online shop', customer, state: 'lead' })
    id = t.create('document', { kind: 'quote', project, title: 'Online shop' })
    t.create('line', { document: id, role: 'item', text: 'Design', detail: 'Two drafts', price: 120000, minutes: 960 })
    t.create('line', { document: id, role: 'item', text: 'Photos', price: 45000, optional: true })
  })
  return id
})

const stories = {
  'from the spec to the project, by keyboard': async () => {
    const page = await open({ text: b.html })
    const T = on(page)
    const press = async (...keys) => {
      for (const key of keys) await page.keyboard.press(key)
      await settled(page)
    }
    const type = async (name, text) => {
      await T(name).focus()
      await page.keyboard.type(text)
      await press('Tab')
    }
    await T('new').focus()
    await press('Enter')
    await T('make-spec').focus()
    await press('Enter')
    await page.keyboard.type('Online shop')
    await press('Tab')
    await page.keyboard.type('Smith Bakery')
    await press('Enter')
    await T('new-spec-go').focus()
    await press('Enter')
    t.eq([await T('record-name').inputValue(), await T('record-state').textContent(), await T('record-facts').textContent(), await T('record-up').textContent()], ['Online shop', 'Draft', 'SpecSmith Bakery', 'Online shop'], 'a spec for work nobody wrote down before makes the lead and the client too')
    const text = T('lines').locator(q('line-text'))
    t.eq([await text.nth(0).inputValue(), (await text.nth(1).getAttribute('placeholder')).startsWith('What should be different')], ['Goal', true], 'it begins with the headings, and says what belongs below them')
    await text.nth(1).focus()
    await page.keyboard.type('Orders before 6 pm')
    await settled(page)
    t.ok((await words(T('preview'))).includes('Orders before 6 pm'), 'the preview beside it follows the typing')
    await text.nth(3).focus()
    await page.keyboard.type('Design')
    await T('line-minutes').focus()
    await page.keyboard.type('10h')
    await press('Tab')
    await T('add-item').focus()
    await press('Enter')
    await page.keyboard.type('Order list')
    t.eq((await T('lines').locator('li').evaluateAll((all) => all.map((el) => el.getAttribute('data-role')))).slice(2, 5), ['heading', 'item', 'item'], 'a new item stands below the last one, with the keyboard in it')
    t.eq((await T('record-next').locator('p').textContent()).startsWith('Your name'), true, 'before it goes out, the name on it is asked for')
    await T('paper-business').focus()
    await press('Enter')
    await type('biz-business', 'Swift Studio')
    await T('business-close').focus()
    await press('Enter')
    await T('paper-give').focus()
    await press('Enter')
    await T('give-how-pdf').waitFor()
    await T('give-go').focus()
    const [name, pdf] = await download(page, () => page.keyboard.press('Enter'))
    await settled(page)
    t.eq([name, pdf.slice(0, 5), pdf.trimEnd().endsWith('%%EOF')], ['Spec Online shop, Smith Bakery.pdf', '%PDF-', true], 'given out, it is a PDF with a name that says what it is')
    t.eq([await T('record-state').textContent(), await T('paper-agree').isVisible()], ['With the client', true], 'and the page asks for the answer')
    await T('paper-agree').focus()
    await press('Enter')
    await T('paper-quote').focus()
    await press('Enter')
    t.eq([await T('record-facts').textContent(), await text.evaluateAll((all) => all.map((el) => el.value)), await T('line-minutes').first().inputValue()], ['QuoteSmith Bakery', ['Design', 'Order list'], '10:00 h'], 'the quote has the items of the spec')
    t.eq(await T('record-next').locator('p').textContent().then((said) => said.includes('no price')), true, 'and says that prices are missing')
    for (const [i, price] of [[0, '1200'], [1, '800']]) {
      await T('line-price').nth(i).focus()
      await page.keyboard.type(price)
      await press('Tab')
    }
    t.eq(await T('paper-total').textContent(), 'Total $2,000 \u00b7 10 h', 'its total stands below the items')
    await T('paper-give').focus()
    await press('Enter')
    await T('give-how-none').click()
    await T('give-go').focus()
    await press('Enter')
    await T('paper-accept').focus()
    await press('Enter')
    t.eq([(await page.locator('.pf-form-intro').textContent()).includes('open project with 2 tasks'), await T('accept-price').inputValue(), await T('accept-budget').inputValue()], [true, '$2,000', '10:00 h'], 'accepting says before what it does')
    await T('accept-go').focus()
    await press('Enter')
    t.eq([await T('record-name').inputValue(), await T('record-state').textContent(), await T('tab-work').getAttribute('aria-current'), await page.evaluate(() => window.planfile.store.list('task').map((one) => [one.name, one.estimate ?? null]))], ['Online shop', 'Open', 'true', [['Design', 600], ['Order list', null]]], 'and the project is open, with a task for each item')
    await press('Control+z')
    t.eq(await page.evaluate(() => [window.planfile.store.list('task').length, window.planfile.store.list('version').length]), [0, 2], 'Undo takes the answer back, and what was given out stays')
    t.eq(page.errors, [], 'no error in the console')
  },

  'a quote on a phone, and a second version': async () => {
    const page = await open({ text: b.html, width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    await seed(page)
    await tap('page-sales')
    await tap('viewtab-sales-quotes')
    t.eq([await T('group-title').allTextContents(), await T('row-title').allTextContents(), await fits(page)], [['Not given out yet'], ['Online shop'], true], 'quotes stand under Sales')
    await tap('row-open')
    t.eq(await page.locator('[aria-current="page"]:visible').getAttribute('data-test'), 'page-sales', 'the quote of a lead belongs to Sales, as the lead does')
    await tap('tab-preview')
    const width = () => T('preview').locator('svg').first().evaluate((el) => Math.round(el.getBoundingClientRect().width))
    const small = await width()
    await tap('preview-size')
    t.eq([small < 320, await width(), await fits(page)], [true, 640, true], 'its preview can be made larger to read, and moves inside its place')
    await tap('record-up')
    await tap('paper-give')
    await tap('give-how-none')
    t.ok(await fits(page), 'the window fits')
    await tap('give-go')
    t.eq([await T('record-state').textContent(), (await T('record-next').locator('p').textContent()).startsWith('Smith Bakery has it since')], ['With the client', true], 'somebody has it')
    await page.evaluate(() => window.planfile.store.undo())
    t.eq(await kept(page), [['Design', 'Photos (optional)']], 'Undo does not reach what was given out')
    await page.evaluate(() => window.planfile.store.redo()) // it took back the name of the business, which was typed before
    await tap('tab-write')
    await T('line-text').first().fill('Design and texts')
    await tap('record-up')
    t.ok((await T('record-next').locator('p').textContent()).includes('is not given out'), 'a change after that is said')
    await tap('paper-give')
    await tap('give-how-none')
    await tap('give-go')
    t.eq(await kept(page), [['Design', 'Photos (optional)'], ['Design and texts', 'Photos (optional)']], 'the second version is another, and the first stays as it was')
    await tap('tab-preview')
    await tap('version-1')
    t.eq([(await words(T('preview'))).includes('Design'), await fits(page)], [true, true], 'and can be looked at')
    await tap('record-up')
    await tap('paper-accept')
    t.eq(await T('accept-price').inputValue(), '$1,200', 'what is optional is not in the price')
    await page.locator('.pf-form .pf-check').first().tap()
    await tap('accept-go')
    t.eq(await page.evaluate(() => { const { store } = window.planfile; return [store.list('task').map((one) => one.name), store.value(store.list('project')[0], 'price')] }), [['Design and texts', 'Photos'], 165000], 'until it is ticked')
    t.eq(page.errors, [], 'no error in the console')
  },

  'the same on the screen, in print and as PDF': async () => {
    const page = await open({ text: b.html })
    const T = on(page)
    const id = await seed(page)
    await page.evaluate((to) => window.__ctx.go('document/' + to), id)
    await settled(page)
    const shown = await words(T('preview'))
    t.ok(shown.includes('Draft') && shown.includes('$1,200.00'), 'the preview is drawn', shown.join('|'))
    const [, pdf] = await download(page, () => T('paper-pdf').click())
    const inPdf = (one) => pdf.includes('(' + one.replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7e]/g, (c) => '\\' + c.charCodeAt(0).toString(8)) + ')')
    t.eq(shown.filter((one) => !inPdf(one)), [], 'every text of the preview is text in the PDF')
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')))
    await page.emulateMedia({ media: 'print' })
    const seen = await page.evaluate(() => Array.from(document.body.children).filter((el) => getComputedStyle(el).display !== 'none').map((el) => el.getAttribute('data-test')))
    t.eq([seen, await words(T('print-sheets'))], [['print-sheets'], shown], 'print has the paper and nothing else')
    await page.emulateMedia({ media: 'screen' })
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
    t.eq(await T('print-sheets').count(), 0, 'and leaves nothing behind')

    // given out on paper, from the page that prints as well
    await page.evaluate(() => { window.printed = []; window.print = () => { window.dispatchEvent(new Event('beforeprint')); window.printed.push(Array.from(document.querySelectorAll('.fl-print'), (el) => el.textContent.includes('Draft'))); window.dispatchEvent(new Event('afterprint')) } })
    await T('paper-give').click()
    await T('give-how-print').click()
    await T('give-go').click()
    await page.waitForFunction(() => window.printed.length > 0)
    t.eq([await page.evaluate(() => window.printed), await T('print-sheets').count()], [[[false]], 0], 'given out on paper it is printed once, and no draft any more')

    // letters the fonts of a PDF do not have
    await T('line-text').first().fill('Дизайн')
    await settled(page)
    const [, picture] = await download(page, () => T('paper-pdf').click())
    t.ok(picture.includes('/DCTDecode') && !picture.includes('/DCTDecode', picture.indexOf('/DCTDecode') + 1), 'a page with other letters is a picture in the PDF')
    const letters = Array.from(picture.matchAll(/<[0-9A-F]{2}> <([0-9A-F]{4})>/g), (m) => String.fromCharCode(parseInt(m[1], 16)))
    t.eq(Array.from('Дизайн').filter((one) => !letters.includes(one)), [], 'and its words lie behind it, to be found and copied')
    t.eq(page.errors, [], 'no error in the console')
  },

  'the pages of a printer are those of the PDF': async () => {
    const page = await open({ text: b.html })
    const T = on(page)
    const id = await seed(page)
    await page.evaluate((to) => {
      window.planfile.store.tx('Long', (t) => { for (let i = 1; i <= 40; i++) t.create('line', { document: to, role: 'item', text: 'Item ' + i, detail: 'What is in it', price: 1000 * i }) })
      window.__ctx.go('document/' + to)
    }, id)
    for (const [size, box] of [['letter', [612, 792]], ['a4', [595.28, 841.89]]]) {
      await page.evaluate((to) => window.planfile.store.tx('Size', (t) => t.update('ws', { paperSize: to })), size)
      await settled(page)
      const sheets = await T('preview').locator('svg').count()
      const printed = (await page.pdf({ preferCSSPageSize: true })).toString('latin1') // the browser says "beforeprint" itself
      const boxes = Array.from(printed.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g), (m) => [Number(m[1]), Number(m[2])])
      const [, own] = await download(page, () => T('paper-pdf').click())
      t.eq([sheets > 1, (own.match(/\/Type \/Page\b(?!s)/g) || []).length, boxes.length], [true, sheets, sheets], size + ': as many pages on the screen, in the PDF and from the printer')
      t.eq(boxes.filter(([w, height]) => Math.abs(w - box[0]) > 1 || Math.abs(height - box[1]) > 1), [], size + ': and of the same size')
    }
    t.eq(page.errors, [], 'no error in the console')
  },

  'a paper that is deleted': async () => {
    const page = await open({ text: b.html })
    const T = on(page)
    const id = await seed(page)
    await page.evaluate((to) => window.__ctx.go('document/' + to), id)
    await settled(page)
    await T('paper-give').click()
    await T('give-how-none').click()
    await T('give-go').click()
    await settled(page)
    await T('record-more').click()
    await T('paper-delete').click()
    await settled(page)
    await T('view-sales-quotes').click()
    await settled(page)
    t.eq([await T('group-title').allTextContents(), await T('row-title').allTextContents()], [['Deleted, but somebody has them'], ['Online shop']], 'what somebody has is still there')
    await T('row-open').click()
    await settled(page)
    t.eq((await words(T('sent-sheets'))).includes('$1,200.00'), true, 'and can be read')
    await page.keyboard.press('Escape')
    await T('row-act').click()
    await settled(page)
    t.eq([await T('group-title').allTextContents(), await page.evaluate(() => window.planfile.store.list('line').length)], [['Waiting for an answer'], 2], 'and brought back with its lines')
    t.eq(page.errors, [], 'no error in the console')
  },
}
await Promise.all(Object.entries(stories).map(async ([name, run]) => {
  try {
    await run()
  } catch (err) {
    t.ok(false, name + ': ran to the end', String((err && err.stack) || err))
  }
}))
await b.close()
t.done()
