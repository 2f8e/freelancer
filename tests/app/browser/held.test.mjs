// The page "Home" on a file of boards and time: the time is there with its timer, and the cards whose day has come.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('held')
const b = await launchApp()
const page = await b.open({ width: 320, height: 640, touch: true })
const T = (name) => page.locator(q(name))
const cards = () => page.locator(q('queue-card') + ':visible', { hasText: 'Start page' }).filter({ hasText: 'Relaunch' }).count()
const change = async (what) => {
  await page.evaluate(({ remove = [], start, due }) => window.planfile.store.tx('Change', (tx) => {
    for (const id of remove) tx.remove(id)
    if (due) tx.update('c_1', { due })
    if (start) tx.create('time', { day: '2027-01-15', start })
  }), what)
  await settled(page)
}
t.eq([await cards(), await T('time-today').isVisible(), await T('today-again').count()], [0, true, 2], 'a card without a day does not need anybody; it offers to go on with what was worked on')
t.eq(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'nothing is wider than a small phone')
await change({ due: '2026-01-02' })
t.eq(await cards(), 1, 'one whose day has come is there, with its board')
await change({ start: new Date(Date.now() - 6e5).toISOString() })
t.eq([await cards(), await T('timer').isVisible()], [1, true], 'a timer that runs is in sight')
await change({ remove: ['b_1'] })
t.eq([await cards(), await page.evaluate(() => window.planfile.store.list('time').length)], [0, 3], 'a deleted board leaves the time spent')
t.eq(page.errors, [], 'no error in the console')
await b.close()
t.done()
