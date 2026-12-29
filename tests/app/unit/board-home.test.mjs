// What this app adds to a board (src/parts/board-home.js): its project, the time on its cards, and the cards whose day
// has come. The board itself is tested by Planfile's own tests (board-*.test.mjs, written by tests/app/board-port.mjs).
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { linesFor } from '../../../src/parts/bill-actions.js'
import { workOn } from '../../../src/parts/bill-read.js'
import { addBoard, boardOf, boardsIn, cardsDue, countsOf, projectOf, setBoardProject, timeByCard, timeOnBoard } from '../../../src/parts/board-home.js'
import { addClient, addWork, removeWork } from '../../../src/parts/crm-actions.js'
import { logTime, startTimer, stopTimers } from '../../../src/parts/time-actions.js'
import { deleteBoard } from '../../../src/pages/board/actions-board.js'
import { addCards } from '../../../src/pages/board/actions.js'

const t = suite('board-home')
const T0 = Date.UTC(2027, 0, 20, 15)
let seed = 7
let ms = T0
const now = () => (ms += 2000)
const store = createStore({ data: emptyData(SCHEMA), clock: createClock({ now, client: 'aaaa' }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
const set = (id, fields) => store.tx('Edit', (x) => x.update(id, fields))
const client = addClient(store, { name: 'Smith Bakery' })
const shop = addWork(store, { name: 'Shop', client: { id: client }, billing: 'hourly', rate: 9000 })

const board = addBoard(store, { name: '  Shop  ', project: shop })
const lists = store.children(board, 'list')
t.eq([store.value(store.get(board), 'name'), lists.map((one) => store.value(one, 'name')), lists.map((one) => store.value(one, 'doneRule'))], ['Shop', ['To do', 'Doing', 'Done'], [false, false, true]], 'a new board has three lists, and the last one completes its cards')
t.eq([boardsIn(store, { project: shop }).map((one) => one.id), boardsIn(store, { archived: true }), projectOf(store, store.get(board)).id], [[board], [], shop], 'it stands with its project')
const code = (fn) => {
  try {
    return fn()
  } catch (e) {
    return e.code
  }
}
t.eq([code(() => addBoard(store, { name: ' ' })), code(() => addBoard(store, { name: 'x', project: 'p_none' })), code(() => setBoardProject(store, board, 'p_none')), store.list('board').length], ['E_VALIDATION', 'E_VALIDATION', 'E_VALIDATION', 1], 'without a name, or for a project that is gone, nothing is made')

const [photos, hours, form] = addCards(store, lists[0].id, ['Photos', 'Opening hours', 'Contact form'], { now })
t.eq(boardOf(store, store.get(photos)).id, board, 'a card knows its board')
set(photos, { due: '2027-01-19' })
set(hours, { due: '2027-01-20T09:00' })
set(form, { due: '2027-01-21' })
t.eq([cardsDue(store, '2027-01-20').map((one) => one.card.id), countsOf(store, board, '2027-01-20')], [[photos, hours], { lists: 3, cards: 3, open: 3, late: 1 }], 'due are those of today and before; late are those before')
for (const [id, field] of [[photos, 'done'], [photos, 'archived'], [photos, 'template'], [lists[0].id, 'archived'], [board, 'archived']]) {
  set(id, { [field]: true })
  t.ok(!cardsDue(store, '2027-01-20').some((one) => one.card.id === photos), 'nobody is told about a card when ' + store.get(id).type + ' is ' + field)
  set(id, { [field]: null })
}

logTime(store, { project: shop, card: photos, day: '2027-01-19', minutes: 90 }, now())
const run = startTimer(store, { project: shop, card: photos }, now())
t.eq(timeByCard(store).get(photos), { seconds: 5400, running: run }, 'a card has the time that was spent, and says that the timer runs')
ms += 1800e3
stopTimers(store, [run], now())
t.eq([timeOnBoard(store, board), timeOnBoard(store, 'b_none')], [timeByCard(store).get(photos).seconds, 0], 'and a board that of all its cards')
t.eq([timeByCard(store).get(photos).running, timeByCard(store).get(photos).seconds >= 7200, timeByCard(store).has(form)], [null, true, false], 'once it is stopped its time is added')
const texts = () => {
  const work = workOn(store, shop)
  return linesFor(store, [{ work, times: work.entries.map((one) => one.id) }], 'entry').filter((one) => one.role === 'item').map((one) => one.text)
}
t.eq(new Set(texts()), new Set(['Photos']), 'an invoice entry by entry says which card it was')

set(photos, { title: 'Photos of the shop' })
t.eq(new Set(texts()), new Set(['Photos of the shop']), 'by its name of today, as the lists have it')
set(photos, { title: 'Photos' })

deleteBoard(store, board)
t.eq([boardsIn(store).length, workOn(store, shop).entries.length, new Set(texts())], [0, 2, new Set(['Photos'])], 'a deleted board leaves the time and its words')
while (store.canUndo && boardsIn(store).length === 0) store.undo()
removeWork(store, shop)
t.eq([boardsIn(store).length, projectOf(store, store.get(board))], [1, null], 'a deleted project leaves its board, which belongs to none then')
t.done()
