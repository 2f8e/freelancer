// Bringing in another file, from the first look at the page to Undo: that it is found, what it says, and what it does.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, sampleFile, settled, tool } from '../../lib/app.mjs'
import { distText } from '../../lib/browser.mjs'
import { extractDataText, extractParts, renderFile } from '../../../src/core/format.js'

const t = suite('bring-in')
const b = await launchApp()
const html = distText()
const create = (type, id, fields) => ({ op: 'create', type, id, fields })
const make = (name, ops, app = 'freelancer') => {
  const files = { app: html }
  for (const args of [['new', 'w', '--name', name, '--from', 'app'], ['apply', 'w', '--ops', JSON.stringify(ops)]]) {
    const { code, out } = tool(files, args)
    if (code !== 0) throw new Error(out)
  }
  return renderFile({ ...extractParts(files.w), app, dataText: extractDataText(files.w) })
}
const planfile = make('Relaunch', [create('board', 'b_9', { name: 'Shop' }), create('list', 'l_9', { board: 'b_9', name: 'To do' }), create('card', 'c_9', { list: 'l_9', title: 'Checkout' }), create('comment', 'm_9', { card: 'c_9', body: 'Said before' })], null)
const hours = make('Hours', [create('customer', 'r_9', { name: 'Smith' }), create('project', 'p_9', { name: 'Shop', customer: 'r_9', rate: 9000 }), create('time', 'h_9', { project: 'p_9', projectName: 'Shop', day: '2027-01-15', minutes: 30, billable: true, rate: 9000 })], 'time')
const euro = make('Paris', [{ op: 'update', id: 'ws', fields: { currency: 'EUR' } }, create('project', 'p_8', { name: 'Paris', rate: 1 })], 'time')
const asFile = (name, text) => ({ name, mimeType: 'text/html', buffer: Buffer.from(text) })
const on = (page) => (name) => page.locator(q(name))
const shown = (page) => page.waitForSelector(q('bring-title') + ', ' + q('bring-error'))
const n = (page, type) => page.evaluate((of) => window.planfile.store.list(of).length, type)

const first = async () => {
  // an empty file, on a small phone
  const page = await b.open({ text: html, width: 320, height: 640, touch: true })
  const T = on(page)
  t.eq([await T('none').locator('button').allTextContents(), await T('bring-card').isVisible()], [['New lead', 'New project', 'New client', 'Bring in a file\u2026'], false], 'an empty file begins with the first steps, and one is to bring in what somebody has')
  const box = await T('home-bring').boundingBox()
  t.ok(box.y + box.height <= 640 - 56 && Math.round(box.height) >= 40 && box.x >= 0 && box.x + box.width <= 320, 'its button is in sight without scrolling, and large enough for a thumb', JSON.stringify(box))
  await T('home-bring').tap()
  await T('bring-file').setInputFiles(asFile('relaunch.html', planfile))
  await shown(page)
  t.eq([await T('bring-title').textContent(), await T('bring-lines').locator('li').allTextContents(), await n(page, 'board')], ['\u201cRelaunch\u201d, a file of Planfile', ['1 board', '1 card'], 0], 'it says what the file is and what comes, and nothing has changed yet')
  t.ok((await T('bring-after').textContent()).includes('is not changed'), 'and that the other file stays as it is')
  t.eq(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing is wider than the phone')
  await T('bring-go').tap()
  await T('bring-sheet').waitFor({ state: 'detached' })
  await settled(page)
  t.eq([await page.evaluate(() => ['board', 'card'].map((type) => window.planfile.store.list(type).length)), await T('workspace-name').textContent(), await T('bring-card-title').textContent()], [[1, 1], 'Relaunch', 'Do you track your hours in Time?'], 'it is there, the workspace has its name, and the page asks for the other half')
  t.eq(await page.evaluate((was) => window.planfile.store.get('m_9').c === was, JSON.parse(extractDataText(planfile)).records.find((rec) => rec.id === 'm_9').c), true, 'a comment still says when it was written')
  await page.locator(q('toast') + ' button', { hasText: 'Undo' }).tap()
  await settled(page)
  t.eq([await n(page, 'board'), await n(page, 'card'), await T('home-bring').isVisible()], [0, 0, true], 'Undo, offered at once, takes all of it back')
  await T('home-bring').tap()
  await T('bring-file').setInputFiles(asFile('relaunch.html', planfile))
  await shown(page)
  t.eq([await T('bring-gone').isVisible(), await T('bring-revive').isChecked()], [true, true], 'after that it can be brought in again')
  await T('bring-go').tap()
  await T('bring-sheet').waitFor({ state: 'detached' })
  t.eq(await n(page, 'card'), 1, 'and is')
  t.eq(page.errors, [], 'no error in the console')
}

const menu = async () => {
  // a file in use, by the menu and with the keyboard alone
  const page = await b.open({})
  const T = on(page)
  t.eq(await T('bring-card-title').textContent(), 'Bring in another file', 'a file with both still offers it on the page')
  await T('app-menu').focus()
  await page.keyboard.press('Enter')
  t.eq((await page.locator(q('app-menu-list') + ' .pf-menu-item').first().textContent()).trim(), 'Bring in another file\u2026', 'it is in the menu too, not inside another one')
  await T('menu-bring-in').focus()
  await page.keyboard.press('Enter')
  await T('bring-file').setInputFiles(asFile('notes.html', '<p>Something else</p>'))
  await page.waitForSelector(q('bring-error'))
  t.ok((await T('bring-error').textContent()).includes('not a file of Freelancer, Planfile or Time'), 'a file of something else is told so, and another can be chosen')
  await T('bring-file').setInputFiles(asFile('euro.html', euro))
  await shown(page)
  t.ok((await T('bring-error').textContent()).includes('EUR') && (await T('bring-go').count()) === 0, 'another currency is refused with the reason')
  await T('bring-file').setInputFiles(asFile('hours.html', hours))
  await page.waitForSelector(q('bring-go'))
  t.eq([await T('bring-pairs').isVisible(), await T('bring-same').isChecked(), await T('bring-lines').locator('li').allTextContents()], [true, true, ['1 project', '1 time entry']], 'a customer who is in both is shown as one')
  await T('bring-same').focus()
  await page.keyboard.press('Space')
  t.eq([await T('bring-lines').locator('li').allTextContents(), await page.evaluate(() => document.activeElement.getAttribute('data-test'))], [['1 client', '1 project', '1 time entry'], 'bring-same'], 'somebody who knows better says so, and keeps their place')
  await page.keyboard.press('Space')
  await T('bring-go').focus()
  await page.keyboard.press('Enter')
  await T('bring-sheet').waitFor({ state: 'detached' })
  await settled(page)
  t.eq([await n(page, 'customer'), await page.evaluate(() => window.planfile.store.get('p_9').customer), await n(page, 'time')], [1, 'r_1', 3], 'and the project is that customer\u2019s')
  await page.keyboard.press('Control+z')
  t.eq([await n(page, 'time'), await n(page, 'project')], [2, 2], 'Ctrl+Z takes it back as one step')

  await T('bring-card-file').setInputFiles(asFile('copy.html', sampleFile(b.html).replace(/"docId":"[^"]+"/, '"docId":"' + (await page.evaluate(() => window.planfile.store.docId)) + '"')))
  await page.waitForSelector(q('bring-merge'))
  t.ok((await T('bring-is-copy').textContent()).includes('another copy of the workspace'), 'a copy of this workspace is merged from the same window')
  await T('bring-merge').click()
  await T('bring-sheet').waitFor({ state: 'detached' })

  // somebody tries "Merge another file…" in the file menu first
  await T('file-chip').click()
  await T('fm-merge').click()
  await T('merge-file').setInputFiles(asFile('hours.html', hours))
  await T('merge-bring-in').click()
  await page.waitForSelector(q('bring-title'))
  t.eq([await T('merge-sheet').count(), (await T('bring-title').textContent()).includes('Hours')], [0, true], '"Merge another file" leads to the same window, with the file that was picked')
  t.eq(page.errors, [], 'no error in the console')
}
await Promise.all([first(), menu()])
await b.close()
t.done()
