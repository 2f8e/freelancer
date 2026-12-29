// What Freelancer adds to a board of Planfile (docs/app/DESIGN.md, "Boards"): the project it belongs to, and the time
// spent on its cards. What a board does itself is in src/pages/board/, which is Planfile's.
import { isRunning, secondsOf } from './time-count.js'

const refuse = (words) => Object.assign(new Error(words), { code: 'E_VALIDATION' })

/** What a new board can start with; the last list completes the cards dropped into it. */
export const FIRST_LISTS = Object.freeze(['To do', 'Doing', 'Done'])

export const boardName = (store, board) => (board ? store.value(board, 'name') || 'Untitled board' : '')
export const cardName = (store, card) => (card ? store.value(card, 'title') || 'Untitled card' : '')

/** The boards, in their order. `archived`: those that were put away. */
export const boardsIn = (store, { archived = false, project } = {}) =>
  store.list('board').filter((rec) => store.value(rec, 'archived') === archived && (project === undefined || store.value(rec, 'project') === project))

/** The project a board belongs to, while there is one. */
export const projectOf = (store, board) => (board && store.value(board, 'project') !== null ? store.get(store.value(board, 'project')) || null : null)

/** The board a card lies on, or null: its list or its board may be gone. */
export function boardOf(store, card) {
  const list = card && store.get(store.value(card, 'list'))
  return (list && store.get(store.value(list, 'board'))) || null
}

/** How much is on a board: { lists, cards, open, late }. `late`: open cards whose day is over. What is archived does not count. */
export function countsOf(store, boardId, today) {
  const out = { lists: 0, cards: 0, open: 0, late: 0 }
  for (const list of store.children(boardId, 'list')) {
    if (store.value(list, 'archived') === true) continue
    out.lists++
    for (const card of store.children(list.id, 'card')) {
      if (store.value(card, 'archived') === true || store.value(card, 'template') === true) continue
      out.cards++
      if (store.value(card, 'done') === true) continue
      out.open++
      const due = store.value(card, 'due')
      if (due !== null && due.slice(0, 10) < today) out.late++
    }
  }
  return out
}

/** The open cards of boards in use whose day has come, the oldest first. */
export function cardsDue(store, today) {
  const out = []
  for (const card of store.list('card')) {
    const due = store.value(card, 'due')
    if (due === null || due.slice(0, 10) > today || ['done', 'archived', 'template'].some((field) => store.value(card, field) === true)) continue
    const list = store.get(card.list)
    const board = list && store.value(list, 'archived') !== true ? store.get(store.value(list, 'board')) : null
    if (board && store.value(board, 'archived') !== true) out.push({ card, board, due })
  }
  return out.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
}

/** A new board, with the project it is for and three lists to start with. → its id */
export function addBoard(store, { name, project = null, starter = true }) {
  if (!String(name || '').trim()) throw refuse('a board needs a name')
  if (project !== null && !store.get(project)) throw refuse('that project is not there any more')
  return store.tx('Create board', (t) => {
    const board = t.create('board', { name: String(name).trim(), project })
    if (starter) FIRST_LISTS.forEach((list, i) => t.create('list', { board, name: list, doneRule: i === FIRST_LISTS.length - 1 }))
    return board
  })
}

/** Say which project a board belongs to. Time that was spent on its cards stays where it is. */
export function setBoardProject(store, boardId, project) {
  if (project !== null && !store.get(project)) throw refuse('that project is not there any more')
  store.tx(project === null ? 'Take board off the project' : 'Give board to a project', (t) => t.update(boardId, { project }))
}

const known = new WeakMap() // store → what was added up for one version of it
/** Time by card: id → { seconds, running }. `running`: the id of the entry that runs on it; its seconds are not in the sum. */
export function timeByCard(store) {
  const had = known.get(store)
  if (had && had.version === store.version) return had.cards
  const cards = new Map()
  for (const entry of store.list('time')) {
    const id = store.value(entry, 'card')
    if (id === null) continue
    if (!cards.has(id)) cards.set(id, { seconds: 0, running: null })
    const one = cards.get(id)
    if (isRunning(entry)) one.running = entry.id
    else one.seconds += secondsOf(entry, 0) || 0
  }
  known.set(store, { version: store.version, cards })
  return cards
}
/** The time that was spent on the cards of a board, in seconds, archived ones among them. What still runs is left out. */
export function timeOnBoard(store, boardId) {
  const times = timeByCard(store)
  return store.children(boardId, 'list').flatMap((list) => store.children(list.id, 'card')).reduce((sum, card) => sum + (times.get(card.id) || { seconds: 0 }).seconds, 0)
}
