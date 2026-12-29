// A new version of Freelancer comes to somebody who has it open: the notice, and the new app in their file with all their
// work, or in a copy where a browser cannot write the file. GitHub is answered for here, as it answers. How the engine
// looks for versions is tested in the skeleton (m11-updates).
import { readFileSync } from 'node:fs'
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, sampleFile, settled } from '../../lib/app.mjs'
import { extractDataText, extractParts, parseDataText } from '../../../src/core/format.js'

const t = suite('release-pages')
const b = await launchApp()
const NEXT = '9999.1.1'
const start = sampleFile(b.html)
const mine = extractParts(start).build
const next = b.html.replace('content="' + mine + '"', 'content="' + NEXT + '+0123456789ab"')
const records = (text) => JSON.stringify(parseDataText(extractDataText(text)).records)
const FILE = 'work.html'

async function open(opts) {
  const page = await b.open({ text: start, ...opts })
  page.setDefaultTimeout(9000)
  const asked = []
  await page.context().route(/^https:/, (route) => {
    const url = route.request().url()
    asked.push(url)
    const headers = { 'access-control-allow-origin': '*' }
    if (url === 'https://api.github.com/repos/2f8e/freelancer/releases/latest') return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ tag_name: 'v' + NEXT }) })
    if (url === 'https://raw.githubusercontent.com/2f8e/freelancer/v' + NEXT + '/freelancer.html') return route.fulfill({ status: 200, headers, contentType: 'text/plain', body: next })
    return route.fulfill({ status: 404, headers, body: 'not here' })
  })
  return { page, asked }
}
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth)

const stories = {
  'into the file, on a computer': async () => {
    const { page, asked } = await open({ width: 1280, height: 800 })
    await page.evaluate(([name, text]) => window.__t.seed(name, text), [FILE, start])
    await page.evaluate((name) => window.__t.link(name), FILE)
    await page.evaluate(() => window.planfile.updates.setAuto(true)) // a browser driven by a program does not look by itself
    await page.locator(q('banner-update')).waitFor()
    t.ok((await page.locator(q('banner-update')).textContent()).includes('Freelancer ' + NEXT + ' is available'), 'a notice names the new version', await page.locator(q('banner-update')).textContent())
    await page.locator(q('file-update')).click()
    await page.locator(q('upd-get')).click()
    await page.locator(q('upd-go')).click()
    await page.locator(q('upd-reload')).waitFor()
    const file = await page.evaluate((name) => window.__t.read(name), FILE)
    t.eq([extractParts(file).build, records(file) === records(start)], [NEXT + '+0123456789ab', true], 'three presses later the file has the new app, and every record as it was')
    t.eq(asked, ['https://api.github.com/repos/2f8e/freelancer/releases/latest', 'https://raw.githubusercontent.com/2f8e/freelancer/v' + NEXT + '/freelancer.html'], 'nothing else was asked for')
    t.eq(page.errors, [], 'no error in the console')
  },
  'as a copy, on a small phone': async () => {
    const { page } = await open({ width: 320, height: 640, touch: true, init: 'delete window.showOpenFilePicker; delete window.showSaveFilePicker;' })
    await page.evaluate(() => window.planfile.updates.setAuto(true))
    await page.locator(q('file-update')).tap()
    await page.locator(q('upd-get')).tap()
    await page.locator(q('upd-copy')).waitFor()
    await settled(page)
    t.eq([await page.locator(q('upd-go')).count(), await fits(page)], [0, true], 'where the page cannot write a file it offers a copy, and it fits')
    const [file] = await Promise.all([page.waitForEvent('download'), page.locator(q('upd-copy')).tap()])
    const copy = readFileSync(await file.path(), 'utf8')
    t.eq([extractParts(copy).build, records(copy) === records(start)], [NEXT + '+0123456789ab', true], 'the copy has the new app and every record')
    t.eq(page.errors, [], 'no error in the console')
  },
}
await Promise.all(Object.entries(stories).map(async ([name, run]) => {
  try {
    await run()
  } catch (err) {
    t.ok(false, name + ': ran to the end', String((err && err.stack) || err).replace(/\s+/g, ' ').slice(0, 700))
  }
}))
await b.close()
t.done()
