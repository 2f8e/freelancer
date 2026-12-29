// Handing something to somebody else, as a person does it: from the first screen, by touch on a small phone, by keyboard,
// and in a file that can only be read (docs/app/DESIGN.md, "Export").
import { readFileSync } from 'node:fs'
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, sampleFile, settled } from '../../lib/app.mjs'

const t = suite('export')
const b = await launchApp()
const focus = (page) => page.evaluate(() => document.activeElement.dataset.test || document.activeElement.localName)
/** What a press puts among the downloads: { name, text }. */
async function file(page, press) {
  const [got] = await Promise.all([page.waitForEvent('download'), press()])
  return { name: got.suggestedFilename(), text: readFileSync(await got.path(), 'latin1') }
}
const utf8 = (one) => Buffer.from(one.text, 'latin1').toString('utf8')
const lines = (one) => utf8(one).trim().split('\r\n')
/** What is too low to press, or wider than the phone, inside `name`. */
const tight = (page, name) => page.evaluate((sel) => {
  const box = document.querySelector(sel)
  const low = Array.from(box.querySelectorAll('button, .pf-check')).filter((el) => el.offsetParent && el.getBoundingClientRect().height < 40).map((el) => el.dataset.test || el.textContent)
  return [low, box.scrollWidth > box.clientWidth, document.scrollingElement.scrollWidth > innerWidth]
}, q(name))

const stories = {
  'on a phone, by touch': async () => {
    const page = await b.open({ width: 320, height: 640, touch: true })
    const T = (name) => page.locator(q(name))
    const at = async (path) => {
      await page.evaluate((to) => window.__ctx.go(to), path)
      await settled(page)
    }
    for (const [path, name, start, rows] of [['clients', 'clients', 'client,contact,', 2], ['sales/leads', 'leads', 'project,client,', 2], ['work/projects', 'work', 'project,client,', 2], ['sales/quotes', 'quotes', 'client,title,', 3], ['finance/invoices', 'invoices', 'number,type,', 2], ['finance/expenses', 'expenses', 'date,payee,', 2], ['work/boards', 'boards', 'board,project,', 3]]) {
      await at(path)
      const got = await file(page, () => T(name + '-csv').tap())
      t.eq([lines(got)[0].replace('\ufeff', '').startsWith(start), lines(got).length, got.name.endsWith('.csv')], [true, rows, true], path + ' has its button, which saves the list')
      t.eq(await T('toast').last().textContent().then((words) => words.includes(got.name)), true, 'and says what the file is called')
    }
    await at('work/projects')
    t.eq(await T('done-csv').isVisible(), false, 'an empty list has none')
    await at('clients')
    await T('clients-which-away').tap()
    await settled(page)
    t.eq(await T('clients-csv').isVisible(), false, 'nor one that its filter leaves empty')

    // the way in, from the first screen
    await at('today')
    await T('page-work').tap()
    await T('viewtab-work-projects').tap()
    await T('row-open').first().tap()
    await T('tab-work').tap()
    await T('end-report').tap()
    await T('report-window').waitFor()
    t.eq(await tight(page, 'report-window'), [[], false, false], 'the window of a report fits the phone, and everything can be pressed')
    t.eq([await T('report-cards').isVisible(), await T('report-amounts').isChecked(), await T('report-notes').isVisible()], [false, false, false], 'it offers what the project has, and begins without prices')
    const words = () => T('report-preview').textContent()
    t.eq([(await words()).includes('Writing'), (await words()).includes('$')], [true, false], 'below it stands the document as it will be')
    await T('report-amounts').tap()
    t.eq((await words()).includes('$270.00'), true, 'and it follows each tick')
    await T('report-time-none').tap()
    await settled(page)
    t.eq([await T('report-pdf').isDisabled(), await T('report-says').textContent().then((said) => said.startsWith('There is nothing in it yet'))], [true, true], 'an empty one cannot be handed over, and says why')
    await T('report-days-other').tap()
    const lastYear = String(new Date().getFullYear() - 1)
    t.eq([await T('report-when').isVisible(), await tight(page, 'report-window')], [true, [[], false, false]], 'any month can be asked for, and it fits')
    await T('report-when').fill('nothing')
    await T('report-when').press('Tab')
    t.eq((await T('report-when-wrong').textContent()).startsWith('Not a month'), true, 'what is no month is said')
    await T('report-when').fill(lastYear)
    await T('report-when').press('Tab')
    t.eq([await T('report-when').inputValue(), await T('report-pdf').isDisabled()], [lastYear, true], 'or a year; there is nothing in that one')
    await T('report-when-pick').tap()
    t.eq(await T('report-when-pick-month').count(), 12, 'and there is a calendar of months')
    await page.keyboard.press('Escape')
    await T('report-days-all').tap()
    t.eq(await T('report-when').isVisible(), false, 'with other days the field goes')
    await T('report-time-entry').tap()
    await T('report-larger').tap()
    t.eq(await T('report-preview').evaluate((el) => el.scrollWidth > el.clientWidth && document.scrollingElement.scrollWidth <= innerWidth), true, 'a page can be made large enough to read')
    const pdf = await file(page, () => T('report-pdf').tap())
    t.eq([pdf.name, pdf.text.startsWith('%PDF-'), await T('report-window').count()], ['Project report Website, Smith.pdf', true, 1], 'it is saved as a PDF, and the window stays for another')
    await page.keyboard.press('Escape')
    await at('project/p_1')
    await T('record-more').tap()
    await T('project-report').tap()
    t.eq([await T('report-window').count(), await T('report-amounts').isChecked(), await T('report-time-task').getAttribute('aria-pressed')], [1, false, 'true'], 'the next time nothing is ticked that was ticked for somebody else')
    t.eq(page.errors, [], 'no error in the console')
  },

  'by keyboard, from the menu': async () => {
    const page = await b.open()
    const T = (name) => page.locator(q(name))
    const tabTo = async (name) => {
      for (let i = 0; i < 80 && (await focus(page)) !== name; i++) await page.keyboard.press('Tab')
      return focus(page)
    }
    await T('app-menu').focus()
    await page.keyboard.press('Enter')
    for (let i = 0; i < 12 && (await focus(page)) !== 'menu-export'; i++) await page.keyboard.press('ArrowDown')
    t.eq(await focus(page), 'menu-export', 'the menu at the top has \u201cExport\u201d')
    await page.keyboard.press('Enter')
    await T('set-export').waitFor()
    t.eq(await tabTo('export-json'), 'export-json', 'all of it is in one place')
    const data = await file(page, () => page.keyboard.press('Enter'))
    const got = JSON.parse(utf8(data))
    t.eq([got.format, got.app, got.records.customer.map((one) => one.name), got.records.time.length], [1, 'Freelancer', ['Smith'], 2], 'the data as JSON')
    for (const what of ['clients', 'projects', 'quotes', 'invoices', 'expenses', 'time', 'money']) {
      const one = await file(page, () => T('export-' + what).click())
      t.ok(lines(one).length > 1, 'and each list: ' + one.name)
    }
    await T('export-board').click()
    await page.keyboard.type('Rel')
    const cards = await file(page, () => page.keyboard.press('Enter'))
    t.eq([cards.name.startsWith('Relaunch '), lines(cards).length], [true, 3], 'the cards of a board')
    await T('export-project').click()
    await page.keyboard.type('Web')
    await page.keyboard.press('Enter')
    await T('report-window').waitFor()
    t.eq(await T('settings').count(), 0, 'choosing a project leads to its report')
    t.eq(await tabTo('report-amounts'), 'report-amounts', 'its ticks are reached with Tab')
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await T('report-copy').focus()
    await page.keyboard.press('Enter')
    await settled(page)
    const text = await page.evaluate(() => navigator.clipboard.readText())
    t.eq([text.startsWith('Project report: Website\nFor Smith\n'), text.includes('- Writing, 1:30 h'), text.includes('$')], [true, true, false], 'as text for an email')
    await page.evaluate(() => {
      window.print = () => {
        window.dispatchEvent(new Event('beforeprint'))
        window.__printed = Array.from(document.querySelectorAll('.fl-print')).map((el) => el.textContent.includes('Project report'))
        window.dispatchEvent(new Event('afterprint'))
      }
    })
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }))
    await T('report-copy').click()
    t.eq(await T('toast').last().textContent().then((words) => words.includes('does not allow copying')), true, 'a browser that cannot copy says what to do instead')
    await T('report-print-it').click()
    await page.waitForFunction(() => window.__printed)
    t.eq([await page.evaluate(() => window.__printed), await page.locator('.fl-print').count()], [[true], 0], 'printed is the report alone, and nothing of it stays behind')
    await page.evaluate(() => window.planfile.store.tx('Elsewhere', (tx) => tx.remove('p_1'), { origin: 'external' }))
    await settled(page)
    t.eq(await T('report-window').count(), 0, 'when the project is deleted meanwhile, its window closes')
    await page.keyboard.press('/')
    await page.keyboard.type('spreadsheet')
    t.eq(await page.locator('.pf-find-row').count() > 5, true, 'Search knows where spreadsheets are')
    await page.keyboard.press('Escape')
    await T('file-chip').click()
    await file(page, () => T('fm-download').click())
    t.ok((await T('toast').last().textContent()).includes('it holds only what you choose'), 'who downloads a copy is told that it holds everything, and what to use for somebody else')
    t.eq(page.errors, [], 'no error in the console')
  },

  'the menu of a board': async () => {
    const page = await b.open({ width: 320, height: 640, touch: true })
    const T = (name) => page.locator(q(name))
    await page.evaluate(() => window.__ctx.go('board/b_1'))
    await settled(page)
    await T('board-more').tap()
    const got = await file(page, () => T('board-csv').tap())
    t.eq(lines(got).slice(1).map((line) => line.split(',').slice(2, 4)), [['To do', 'Start page'], ['To do', 'About page']], 'its cards as a spreadsheet, list by list')
    t.eq(page.errors, [], 'no error in the console')
  },

  'a file that can only be read': async () => {
    // written by a newer version, and somebody has a quote whose paper is gone
    const text = sampleFile(b.html).replace(/"schema":\d+/, '"schema":99').split('\n').map((line) => (line.includes('"id":"vs_1"') ? line.replace('"document":"d_2"', '"document":"d_gone"') : line)).join('\n')
    const page = await b.open({ text })
    const T = (name) => page.locator(q(name))
    t.eq(await page.evaluate(() => window.planfile.store.readonly), true, 'this file was written by a newer version')
    const at = async (path) => {
      await page.evaluate((to) => window.__ctx.go(to), path)
      await settled(page)
    }
    await at('clients')
    t.eq([await T('clients-new').isVisible(), lines(await file(page, () => T('clients-csv').click())).length], [false, 2], 'nothing can be added, and the list can be saved')
    await at('project/p_1/work')
    t.eq([await T('end-delete').isVisible(), await T('end-lead').isVisible()], [false, false], 'a project cannot be deleted')
    await T('end-report').click()
    t.ok((await file(page, () => T('report-pdf').click())).text.startsWith('%PDF-'), 'and a report on it can be made')
    await page.keyboard.press('Escape')
    await at('board/b_1')
    await T('board-more').click()
    t.eq(lines(await file(page, () => T('board-csv').click())).length, 3, 'so can the cards of a board')
    await page.evaluate(() => window.__ctx.hooks.openSettings('export'))
    t.ok(JSON.parse(utf8(await file(page, () => T('export-json').click()))).records.project.length > 0, 'and all the data')
    await page.keyboard.press('Escape')
    await at('sales/quotes')
    await page.locator('[data-id="vs_1"] [data-test="row-open"]').click()
    t.ok((await file(page, () => T('sent-pdf').click())).text.startsWith('%PDF-'), 'and a quote whose paper is gone')
    await at('document/d_3/preview')
    t.ok((await file(page, () => T('paper-pdf').click())).text.startsWith('%PDF-'), 'and an invoice as a PDF')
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
