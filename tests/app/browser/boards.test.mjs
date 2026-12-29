// Boards as somebody uses them (docs/app/DESIGN.md, "Boards"): found from the first screen, made for a project, and
// worked on with the timer, by touch on a small phone and by keyboard. That the board itself does what Planfile's does is
// what tests/app/unit/board-*.test.mjs are for.
import { suite } from '../../lib/assert.mjs'
import { launchApp, q, settled } from '../../lib/app.mjs'

const t = suite('boards-pages')
const b = await launchApp()
const open = async (opts) => {
  const page = await b.open({ text: b.html, ...opts })
  page.setDefaultTimeout(4000)
  return page
}
const on = (page) => (name) => page.locator(q(name))
const fits = (page) => page.evaluate(() => document.scrollingElement.scrollWidth <= innerWidth && Array.from(document.querySelectorAll('.pf-page')).every((el) => el.scrollWidth <= el.clientWidth + 1))
const seed = async (page) => {
  const ids = await page.evaluate(() => {
    const ids = {}
    window.planfile.store.tx('Seed', (t) => {
      ids.client = t.create('customer', { name: 'Harbor Bakery' })
      ids.web = t.create('project', { name: 'Website care', customer: ids.client, rate: 9000, billing: 'hourly' })
    })
    return ids
  })
  await settled(page)
  return ids
}
/** The records of a type, without what every record has. */
const all = (page, type) => page.evaluate((type) => window.planfile.store.list(type).map((rec) => ({ ...rec })), type)
const where = (page) => page.evaluate(() => window.__ctx.where().path)
const cardsIn = (page) => page.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('[data-test="list-column"]'), (list) => [list.querySelector('[data-test="list-name"]').textContent, Array.from(list.querySelectorAll('[data-test="card-title"]'), (one) => one.textContent)])))

const stories = {
  'a board for a project, and the timer on a card, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (name) => {
      await page.locator(q(name) + ':visible').first().tap()
      await settled(page)
    }
    const { web } = await seed(page)
    await tap('page-work')
    await tap('viewtab-work-boards')
    t.eq([(await T('none').textContent()).startsWith('No boards'), await T('boards-first').isVisible(), await fits(page)], [true, true, true], 'the view Boards says what a board is, and has the button')
    await tap('boards-first')
    await tap('new-board-go')
    t.eq(await T('new-board-name-wrong').textContent(), 'A board needs a name.', 'a board needs a name')
    await T('new-board-name').fill('Spring update')
    await T('new-board-project').fill('Website')
    await page.keyboard.press('Enter')
    await tap('new-board-go')
    const [board] = await all(page, 'board')
    t.eq([await where(page), board.project, await cardsIn(page), await T('board-up').textContent(), await fits(page)], ['board/' + board.id, web, { 'To do': [], Doing: [], Done: [] }, 'Website care', true], 'it opens with three lists, and says whose it is')
    await tap('composer-open')
    await T('composer-input').fill('Opening hours')
    await tap('composer-add')
    t.eq((await cardsIn(page))['To do'], ['Opening hours'], 'a card is added where one looks for it')
    await page.locator(q('card-tile')).first().tap({ position: { x: 90, y: 14 } })
    await settled(page)
    t.eq([await T('card-dialog').isVisible(), await T('dialog-act-timer').isVisible(), await T('card-time-spent').isVisible(), await fits(page)], [true, true, false, true], 'the card has the timer')
    await tap('dialog-act-timer')
    const [run] = await all(page, 'time')
    t.eq([run.project, run.cardTitle, run.rate, run.end === undefined], [web, 'Opening hours', 9000, true], 'the timer runs for the project of the board, at its rate, without a question')
    t.eq([await T('dialog-act-timer').isVisible(), await T('dialog-act-timer-stop').isVisible(), await T('card-time-spent').textContent()], [false, true, 'Running'], 'and the card says so')
    await tap('dialog-close')
    t.eq([await T('card-time').textContent(), await T('timer').isVisible()], ['Running', true], 'on the board too')
    await page.evaluate((id) => window.planfile.store.tx('x', (t) => t.update(id, { start: new Date(Date.now() - 5400e3).toISOString() })), run.id)
    await page.locator(q('card-tile')).first().tap({ position: { x: 90, y: 14 } })
    await tap('dialog-act-timer-stop')
    t.eq((await T('card-time-spent').textContent()), '1:30 h', 'a card says how long it took')
    await tap('dialog-act-add-time')
    t.eq((await page.locator('.pf-form-intro').textContent()), 'On the card “Opening hours”.', 'time can be added afterwards, and the window says to what')
    await T('new-time-length').fill('0:30')
    await tap('new-time-go')
    t.eq([(await all(page, 'time')).map((one) => [one.project, one.card === run.card]), await T('card-time-spent').textContent()], [[[web, true], [web, true]], '2:00 h'], 'it is counted with the rest')
    await tap('dialog-close')
    await tap('board-up')
    t.eq([await where(page), await page.locator(q('project-boards') + ' ' + q('row-title')).textContent(), await fits(page)], ['project/' + web + '/work', 'Spring update', true], 'the project has its board on its step Work')
    await page.goBack()
    await settled(page)
    t.eq([await where(page), (await cardsIn(page))['To do']], ['board/' + board.id, ['Opening hours']], 'Back leads to the board')
    await tap('board-more')
    await tap('board-archive')
    t.eq([await T('board-notice').isVisible(), await T('board-screen').isVisible()], [true, false], 'an archived board says that it is')
    await tap('board-back')
    t.eq([await T('board-screen').isVisible(), (await cardsIn(page))['To do']], [true, ['Opening hours']], 'and comes back from there')
    await tap('board-more')
    await tap('board-delete')
    t.eq([await where(page), (await all(page, 'board')).length, (await all(page, 'time')).length], ['work/boards', 0, 2], 'a deleted board leaves the time')
    await tap('toast-action')
    t.eq((await all(page, 'card')).length, 1, 'and Undo brings all of it back')
    return page
  },

  'from a project to its board, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (target) => {
      await (typeof target === 'string' ? page.locator(q(target) + ':visible').first() : target).tap()
      await settled(page)
    }
    const { web } = await seed(page)
    await tap('page-work')
    await tap('row-open')
    t.eq([await where(page), await T('next-board').count()], ['project/' + web, 0], 'a project without a board has no button for one')
    const make = (name) => page.evaluate(([name, project]) => window.planfile.store.tx('Board', (x) => {
      const board = x.create('board', { name, project })
      const list = x.create('list', { board, name: 'To do' })
      x.create('card', { list, title: 'Photos', done: true })
      const card = x.create('card', { list, title: 'Opening hours', due: '2026-01-02' })
      x.create('time', { project, projectName: 'Website care', card, cardTitle: 'Opening hours', day: '2026-01-02', minutes: 90 })
      return board
    }), [name, project])
    const project = web
    const first = await make('Spring update')
    await settled(page)
    t.eq([await T('next-board').textContent(), await T('next-board').evaluate((el) => el.getBoundingClientRect().height >= 40), await fits(page)], ['Open the board', true, true], 'with one it stands at the top')
    await tap('next-board')
    t.eq([await where(page), await T('board-mark').textContent(), await fits(page)], ['board/' + first, 'WC', true], 'one press, and the board has the mark of its project')
    await tap('board-up')
    t.eq(await where(page), 'project/' + web + '/work', 'and leads back')
    await page.evaluate((id) => window.__ctx.go('project/' + id), web)
    const second = await make('Photo day')
    await settled(page)
    t.eq(await T('next-board').textContent(), 'Boards (2)', 'with several it says how many')
    await tap('next-board')
    t.eq(await T('go-board').allTextContents(), ['Spring update', 'Photo day'], 'and lets somebody choose')
    await tap(T('go-board').nth(1))
    t.eq(await where(page), 'board/' + second, 'the one that was chosen opens')
    await tap('page-work')
    await tap('viewtab-work-boards')
    const row = T('row').filter({ hasText: 'Spring update' })
    t.eq([await T('boards-lead').textContent(), await row.locator('.pf-tile').textContent(), await row.locator('[data-col="cards"] .pf-tcell-words').textContent(), await row.locator('[data-col="time"] .pf-tcell-words').textContent(), await fits(page)], ['Two boards, 2 cards open, 2 of them overdue.', 'WC', '1 of 2 done', '1:30 h', true], 'the list says how far each is, in the colour of its project')
    await page.evaluate((id) => { const { store } = window.planfile; store.tx('Not done', (x) => { for (const list of store.children(id, 'list')) for (const card of store.children(list.id, 'card')) x.update(card.id, { done: false }) }) }, second)
    await settled(page)
    const none = T('row').filter({ hasText: 'Photo day' }).locator('[data-col="cards"]')
    t.eq([await none.locator('.pf-tcell-words').textContent(), await none.locator('.pf-bar').evaluate((el) => el.hidden)], ['0 of 2 done', true], 'nothing done draws no bar')
    await tap(row.locator(q('row-more')))
    await tap('boards-project')
    t.eq(await where(page), 'project/' + web, 'and leads to the project')
    return page
  },

  'by keyboard': async () => {
    const page = await open({ width: 1280, height: 800 })
    const T = on(page)
    const { web } = await seed(page)
    const press = async (...keys) => {
      for (const key of keys) await page.keyboard.press(key)
      await settled(page)
    }
    await page.evaluate((id) => window.__ctx.go('project/' + id + '/work'), web)
    await settled(page)
    await T('project-new-board').focus()
    await press('Enter')
    t.eq([await T('new-board-name').inputValue(), await T('new-board-project').inputValue()], ['Website care', 'Website care'], 'on a project the window is filled in')
    await press('Enter')
    t.ok((await where(page)).startsWith('board/'), 'Enter makes the board')
    await press('n')
    await page.keyboard.type('Photos')
    await press('Enter')
    await page.keyboard.type('Imprint')
    await press('Enter', 'Escape')
    t.eq((await cardsIn(page))['To do'], ['Photos', 'Imprint'], 'n adds cards, one after the other')
    await T('card-tile').first().focus()
    await press('Shift+ArrowRight')
    t.eq(await cardsIn(page), { 'To do': ['Imprint'], Doing: ['Photos'], Done: [] }, 'a card is moved with the keys')
    await press('s')
    t.eq((await all(page, 'time')).map((one) => [one.project, one.cardTitle, !one.end]), [[web, 'Photos', true]], 's starts the timer on the card that has the focus')
    await press('s')
    t.eq((await all(page, 'time')).map((one) => !!one.end), [true], 'and stops it')
    await press('Shift+ArrowRight')
    t.eq((await all(page, 'card')).map((one) => [one.title, !!one.done]).sort(), [['Imprint', false], ['Photos', true]], 'a card in the last list is done')
    await press('/')
    t.eq(await page.evaluate(() => document.activeElement.getAttribute('data-test')), 'find-input', '/ is Search, as on every page')
    await page.keyboard.type('Imprint')
    await settled(page)
    await press('Enter')
    t.eq([await T('card-dialog').isVisible(), await T('dialog-title').textContent()], [true, 'Imprint'], 'which finds a card and opens it')
    await press('Escape')
    await press('t')
    t.eq([await T('timeline').isVisible(), await T('canvas').isVisible()], [true, false], 't is the timeline')
    await press('t')
    await press('?')
    const rows = await page.evaluate(() => Array.from(document.querySelectorAll('.pf-pop, [role="dialog"]')).map((el) => el.textContent).join(' '))
    t.ok(['Add a card to this list', 'Show the timeline, or the board', 'Search'].every((words) => rows.includes(words)), 'the list of shortcuts has those of the board')
    await press('Escape')
    // on another page the keys are not the board's
    await page.evaluate(() => window.__ctx.go('time/week'))
    await settled(page)
    await press('t', 'b')
    t.eq([await page.evaluate(() => window.__ctx.state.get('view')), await where(page)], ['board', 'time/week'], 'on another page the keys of the board do nothing')
    await press('a')
    t.eq(await T('new-time').isVisible(), true, 'and those of the app are back')
    await press('Escape', 'Escape')
    await press('?')
    t.eq((await page.evaluate(() => Array.from(document.querySelectorAll('.pf-pop, [role="dialog"]')).map((el) => el.textContent).join(' '))).includes('Show the timeline, or the board'), false, 'nor are they in the list of shortcuts')
    return page
  },

  'a card is opened from Today, Search and Entries, on a phone': async () => {
    const page = await open({ width: 320, height: 640, touch: true })
    const T = on(page)
    const tap = async (target) => {
      await (typeof target === 'string' ? page.locator(q(target) + ':visible').first() : target).tap()
      await settled(page)
    }
    const { web } = await seed(page)
    const ids = await page.evaluate((web) => {
      const ids = {}
      window.planfile.store.tx('Boards', (t) => {
        ids.board = t.create('board', { name: 'Spring update', project: web })
        const list = t.create('list', { board: ids.board, name: 'To do' })
        ids.card = t.create('card', { list, title: 'Opening hours', due: '2026-01-02' })
        t.create('card', { list, title: 'Photos' })
        t.create('time', { project: web, projectName: 'Website care', card: ids.card, cardTitle: 'Opening hours', day: window.__ctx.now ? new Date().toLocaleDateString('sv') : '', minutes: 30 })
      })
      return ids
    }, web)
    await settled(page)
    const ways = {
      Home: async () => {
        await tap('page-home')
        const below = T('needs').locator(q('queue-pick'), { hasText: 'Opening hours' })
        if (await below.count()) await tap(below)
        await tap(T('queue-open'))
      },
      Search: async () => {
        await tap('page-home')
        await tap('search')
        await T('find-input').fill('Opening')
        await settled(page)
        await tap(page.locator('.pf-find-row', { hasText: 'Opening hours' }).filter({ hasText: 'Spring update' }))
      },
      Entries: async () => {
        await tap('page-time')
        await tap('viewtab-time-entries')
        await tap('row-title')
        await tap('time-open-card')
      },
    }
    const shows = async () => [await T('card-dialog').isVisible(), (await T('card-dialog').isVisible()) && (await T('dialog-title').textContent()), await where(page), await fits(page)]
    const good = [true, 'Opening hours', 'board/' + ids.board, true]
    const views = {
      'as it is': {},
      'while the timeline is on': { view: 'timeline' },
      'while a filter hides it': { filter: { text: 'Photos' } },
    }
    for (const [how, state] of Object.entries(views)) {
      for (const [from, go] of Object.entries(ways)) {
        await page.evaluate((state) => window.__ctx.state.set({ view: 'board', filter: null, ...state }), state)
        await go()
        t.eq(await shows(), good, from + ' opens the card ' + how)
        await tap('dialog-close')
        t.eq([await T('card-dialog').isVisible(), await where(page)], [false, 'board/' + ids.board], 'and closed, its board is there')
      }
    }
    await page.evaluate((id) => (window.__ctx.state.set({ filter: null }), window.planfile.store.tx('x', (t) => t.update(id, { archived: true }))), ids.board)
    await ways.Entries()
    t.eq([...(await shows()).slice(0, 3)], good.slice(0, 3), 'a card of an archived board can still be read')
    await tap('dialog-close')
    t.eq(await T('board-notice').isVisible(), true, 'and the page says that the board is in the archive')
    return page
  },

  'a board that is not there any more': async () => {
    const page = await open({ width: 1280, height: 800 })
    const T = on(page)
    await seed(page)
    await page.evaluate(() => window.__ctx.go('work/boards'))
    await settled(page)
    await T('boards-first').click()
    await T('new-board-name').fill('Mistake')
    await T('new-board-go').click()
    await settled(page)
    const at = await where(page)
    await page.keyboard.press('Control+z')
    await settled(page)
    t.eq([(await all(page, 'board')).length, await T('app-screen').isVisible(), await T('board-page').isVisible()], [0, true, false], 'Undo on its page takes the new board away, and its page with it')
    const said = await page.locator('.pf-main').textContent()
    t.ok(said.trim().length > 0, 'something sensible is shown instead', said.slice(0, 200))
    await page.evaluate(() => window.__ctx.go('home'))
    await settled(page)
    await page.evaluate((path) => window.__ctx.go(path), at)
    await settled(page)
    t.eq([await T('board-page').isVisible(), (await page.locator('.pf-main').textContent()).trim().length > 0], [false, true], 'an address that leads nowhere says so')
    return page
  },

  'dragged with the mouse, beside the side bar': async () => {
    const page = await open({ width: 1280, height: 800 })
    const T = on(page)
    await seed(page)
    const ids = await page.evaluate(() => {
      const ids = {}
      window.planfile.store.tx('Boards', (t) => {
        for (const name of ['One', 'Two']) {
          const board = (ids[name] = t.create('board', { name }))
          for (const list of ['To do', 'Doing']) {
            const id = t.create('list', { board, name: list })
            if (list === 'To do') for (const title of ['First', 'Second']) ids[name + title] = t.create('card', { list: id, title: title + ' of ' + name })
          }
        }
      })
      window.__ctx.go('board/' + ids.One)
      return ids
    })
    await settled(page)
    const drag = async (from, to, drop = true) => {
      const [a, z] = [await from.boundingBox(), await to.boundingBox()]
      await page.mouse.move(a.x + 80, a.y + 14)
      await page.mouse.down()
      await page.mouse.move(a.x + 100, a.y + 20, { steps: 4 })
      await page.mouse.move(z.x + 80, z.y + 60, { steps: 8 })
      if (drop) await page.mouse.up()
      await page.waitForTimeout(300)
      await settled(page)
    }
    const doing = page.locator(q('list-column')).nth(1)
    await drag(T('card-tile').first(), doing)
    t.eq(await cardsIn(page), { 'To do': ['Second of One'], Doing: ['First of One'] }, 'a card is dropped where the pointer is')
    await drag(T('card-tile').first(), doing, false)
    await page.evaluate((id) => window.__ctx.go('board/' + id), ids.Two)
    await settled(page)
    await page.mouse.up()
    await settled(page)
    t.eq([await cardsIn(page), (await all(page, 'card')).length], [{ 'To do': ['First of Two', 'Second of Two'], Doing: [] }, 4], 'who goes to another board while dragging moves nothing')
    await page.evaluate((id) => window.__ctx.go('board/' + id), ids.One)
    await settled(page)
    t.eq((await cardsIn(page))['To do'], ['Second of One'], 'the card is where it was')
    await page.keyboard.press('f')
    await page.keyboard.type('First')
    await page.waitForTimeout(400)
    t.eq((await page.locator(q('card-title') + ':visible').allTextContents()), ['First of One'], 'the filter leaves what fits')
    await page.evaluate((id) => window.__ctx.go('board/' + id), ids.Two)
    await page.waitForTimeout(200)
    t.eq([await page.locator(q('card-title') + ':visible').allTextContents(), await T('filter-text').inputValue()], [['First of Two'], 'First'], 'it stays on for the next board, as in Planfile, and its field says so')
    return page
  },

  'its settings, and a new card from anywhere': async () => {
    const page = await open({ width: 1280, height: 800 })
    const T = on(page)
    const click = async (name) => {
      await page.locator(q(name) + ':visible').first().click()
      await settled(page)
    }
    await seed(page)
    await click('new')
    await click('make-card')
    t.eq(await T('new-board').isVisible(), true, 'without a board, a new card begins with the board')
    await T('new-board-name').fill('Inbox')
    await click('new-board-go')
    await page.evaluate(() => window.__ctx.go('home'))
    await settled(page)
    await click('new')
    await click('make-card')
    await T('new-card-title').fill('Call the printer')
    await click('new-card-go')
    t.eq([(await where(page)).startsWith('board/'), (await cardsIn(page))['To do']], [true, ['Call the printer']], 'with one, the card goes onto its first list and is shown')
    const { web } = await page.evaluate(() => ({ web: window.planfile.store.list('project')[0].id }))
    await page.evaluate((id) => window.__ctx.go('project/' + id + '/work'), web)
    await settled(page)
    await click('new')
    await click('make-card')
    t.eq([await T('new-board').isVisible(), await T('new-board-project').inputValue()], [true, 'Website care'], 'on a project without a board, a card begins with its board, and not on that of somebody else')
    await page.keyboard.press('Escape')
    await page.evaluate(() => window.history.back())
    await page.waitForTimeout(200)
    await settled(page)
    await T('card-tile').first().focus()
    await page.keyboard.press('s')
    await settled(page)
    t.eq([await T('start-timer').isVisible(), await page.locator('.pf-form-intro').textContent()], [true, 'On the card “Call the printer”.'], 'on a board without a project the timer asks what for')
    await page.keyboard.press('Escape') // the list of projects first
    await page.keyboard.press('Escape')
    await settled(page)
    await click('board-more')
    await click('board-labels')
    t.ok(await T('set-labels').isVisible(), 'the menu leads to the labels')
    for (const tab of ['members', 'boards']) {
      await click('set-tab-' + tab)
      t.ok(await T('set-' + tab).isVisible(), 'Settings has the page ' + tab)
    }
    await T('set-unit').fill('hours')
    await page.keyboard.press('Enter')
    await T('set-clean').selectOption('30')
    await click('set-clean-apply')
    const [ws] = await all(page, 'workspace')
    t.eq(ws.settings, { archiveDays: 30, estimateUnit: 'hours' }, 'and what is chosen there is kept')
    await page.keyboard.press('Escape')
    await page.evaluate(() => window.planfile.store.tx('x', (t) => t.update(window.planfile.store.list('card')[0].id, { due: '2026-01-02' })))
    await page.evaluate(() => window.__ctx.go('home'))
    await settled(page)
    await page.locator(q('queue-act')).click()
    await settled(page)
    t.eq((await all(page, 'card'))[0].done, true, 'a card whose day has come is done from Home')
    return page
  },
}
for (const [name, run] of Object.entries(stories)) {
  try {
    const page = await run()
    t.eq(page.errors, [], name + ': no error in the console')
  } catch (error) {
    t.ok(false, name, String(error.message || error).split('\n').slice(0, 6).join(' '))
  }
}
await b.close()
t.done()
