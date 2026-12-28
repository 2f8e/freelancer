// The page "Overview": what is in the file, of the boards and of the time.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('overview')
const b = await launchApp()
const page = await b.open({ width: 320, height: 640, touch: true })
const T = (name) => page.locator(q(name))
const said = async () => [await T('overview-boards').textContent(), await T('overview-time').textContent(), (await T('overview-running').isVisible()) ? await T('overview-running').textContent() : null]
const change = async (what) => {
  await page.evaluate(({ remove = [], start }) => window.planfile.store.tx('Change', (tx) => {
    for (const id of remove) tx.remove(id)
    if (start) tx.create('time', { day: '2027-01-15', start })
  }), what)
  await settled(page)
}
t.eq(await said(), ['1 board with 2 cards.', '1 project and 2 time entries.', null], 'it says what is in the file')
t.eq(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing is wider than a small phone')
await change({ start: '2027-01-15T14:00:00.000Z' })
t.eq(await said(), ['1 board with 2 cards.', '1 project and 3 time entries.', '1 timer is running.'], 'and that a timer runs')
await change({ remove: ['b_1'] })
t.eq(await said(), ['No boards yet.', '1 project and 3 time entries.', '1 timer is running.'], 'a deleted board leaves the time spent')
t.eq(page.errors, [], 'no error in the console')
await b.close()
t.done()
