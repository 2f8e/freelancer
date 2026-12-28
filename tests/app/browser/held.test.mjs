// The page "Today" on a file of boards and time: the time is there with its timer, and it says that there are boards, so
// that nobody thinks they are lost.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('held')
const b = await launchApp()
const page = await b.open({ width: 320, height: 640, touch: true })
const T = (name) => page.locator(q(name))
const boards = async () => ((await T('held-boards').isVisible()) ? T('held-boards').textContent() : null)
const change = async (what) => {
  await page.evaluate(({ remove = [], start }) => window.planfile.store.tx('Change', (tx) => {
    for (const id of remove) tx.remove(id)
    if (start) tx.create('time', { day: '2027-01-15', start })
  }), what)
  await settled(page)
}
t.eq([await boards(), await T('time-today').isVisible(), await T('today-again').count()], ['1 board with 2 cards.', true, 2], 'it says which boards are in the file, and offers to go on with what was worked on')
t.eq(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing is wider than a small phone')
await change({ start: new Date(Date.now() - 6e5).toISOString() })
t.eq([await boards(), await T('timer').isVisible()], ['1 board with 2 cards.', true], 'a timer that runs is in sight')
await change({ remove: ['b_1'] })
t.eq([await boards(), await page.evaluate(() => window.planfile.store.list('time').length)], [null, 3], 'a deleted board leaves the time spent')
t.eq(page.errors, [], 'no error in the console')
await b.close()
t.done()
