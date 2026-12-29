// The view "Boards" of Projects, the boards on the page of a project, and the windows for a new board and a new card.
// A board itself: board.js.
import { addBoard, boardName, boardOf, boardsIn, cardName, countsOf, projectOf, timeOnBoard } from '../parts/board-home.js'
import { clientOf, nameOf } from '../parts/crm-read.js'
import { colourOf } from '../parts/time-colour.js'
import { hours } from '../parts/time-words.js'
import { button, h } from '../shell/dom.js'
import { openForm } from '../shell/forms.js'
import { createList, listPage, openMenu } from '../shell/listpage.js'
import { archiveBoard, deleteBoard, restoreBoard, shiftBoard } from './board/actions-board.js'
import { addCards } from './board/actions.js'
import { many, markOf } from './common.js'
import { bookedAt, count, projectOptions, todayOf } from './time-common.js'
import { addProject } from '../parts/time-actions.js'
import { csvButton } from './export.js'

/** `about`: the page it was asked for on; on that of a project the board is for that project. */
export function newBoard(ctx, about) {
  const { store } = ctx
  const here = about && about.type === 'project' ? store.get(about.id) : null
  openForm(ctx, {
    test: 'new-board', title: 'New board', submit: 'Create board', intro: 'A board holds lists, and lists hold cards that move from one to the next.',
    fields: [
      { id: 'name', label: 'Name', placeholder: 'Online shop', value: here ? nameOf(store, here) : undefined, required: 'A board needs a name.' },
      { id: 'project', label: 'Project', kind: 'pick', placeholder: 'Choose, or type a new name', none: 'No project', value: here && { id: here.id, label: nameOf(store, here) }, options: () => projectOptions(ctx), create: (text) => 'New project \u201c' + text + '\u201d' },
      { id: 'starter', label: 'Start with To do, Doing and Done', kind: 'check', value: true },
    ],
    run(values) {
      const { project } = bookedAt(ctx, values)
      return 'board/' + addBoard(store, { name: values.name, project: project && project.name ? addProject(store, project) : project, starter: values.starter === true })
    },
  })
}

/** The lists a card can go on: on a board that is on show its own come first. */
function listOptions(ctx, boardId) {
  const { store } = ctx
  const boards = boardsIn(store)
  return [...boards.filter((one) => one.id === boardId), ...boards.filter((one) => one.id !== boardId)].flatMap((board) =>
    store.children(board.id, 'list').filter((list) => store.value(list, 'archived') !== true).map((list) => ({ id: list.id, label: store.value(list, 'name') || 'Untitled list', line: boardName(store, board) })))
}
export function newCard(ctx, about) {
  const { store } = ctx
  const board = about && about.type === 'board' ? about.id : about && about.type === 'project' ? (boardsIn(store, { project: about.id })[0] || {}).id || null : null
  const all = listOptions(ctx, board)
  if (!all.length || (about && about.type === 'project' && !board)) return newBoard(ctx, about) // a card needs a list to lie in, and that of a project lies on its board
  openForm(ctx, {
    test: 'new-card', title: 'New card', submit: 'Add card',
    fields: [
      { id: 'title', label: 'What is to be done?', required: 'A card needs a title.' },
      { id: 'list', label: 'List', kind: 'pick', placeholder: 'Choose a list', value: { ...all[0], label: all[0].label + (store.list('board').length > 1 ? ' \u00b7 ' + all[0].line : '') }, required: 'Choose the list it goes on.', options: () => listOptions(ctx, board) },
    ],
    run({ title, list }) {
      const target = store.get(list.id)
      const [id] = addCards(store, list.id, [title], { now: ctx.now })
      const home = store.value(target, 'board')
      ctx.sayUndo('Card added to ' + boardName(store, store.get(home)), 'card')
      const at = ctx.where()
      return at.type === 'board' && at.id === home && id ? undefined : 'board/' + home
    },
  })
}

function boardRow(ctx, rec, { place = true } = {}) {
  const { store } = ctx
  const project = projectOf(store, rec)
  const now = countsOf(store, rec.id, todayOf(ctx))
  const put = (label, fn, words) => ctx.act(label, () => {
    if (fn(store, rec.id)) ctx.sayUndo(words, 'board')
  })
  const archived = store.value(rec, 'archived') === true
  const client = project && clientOf(store, project)
  const done = now.cards - now.open
  const spent = timeOnBoard(store, rec.id)
  return {
    id: rec.id, title: boardName(store, rec), path: 'board/' + rec.id, done: archived,
    line: place ? (project ? [nameOf(store, project), client && nameOf(store, client)].filter(Boolean).join(' \u00b7 ') : 'No project') : String(store.value(rec, 'desc') || '').split('\n')[0],
    mark: boardMark(ctx, rec),
    cells: { cards: now.cards ? { text: done + ' of ' + now.cards + ' done', part: done ? done / now.cards : undefined, colour: project ? colourOf(store, project) : null } : 'no cards', time: spent ? hours(spent) + ' h' : '' },
    by: { cards: now.cards ? done / now.cards : null, time: spent || null, state: now.late || null },
    facts: [count(now.lists, 'list', 'lists'), now.cards ? now.open + ' of ' + count(now.cards, 'card', 'cards') + ' open' : 'no cards'],
    state: now.late && !archived ? { word: now.late + ' overdue', tone: 'bad' } : null,
    menu: () => (archived ? [
      { label: 'Bring back', icon: 'restore', test: 'boards-restore', run: () => put('Restore board', restoreBoard, 'The board is back') },
      { label: 'Delete', icon: 'trash', danger: true, test: 'boards-delete', run: () => put('Delete board', deleteBoard, 'Board deleted. Time spent on its cards stays') },
    ] : [
      place && project && { label: 'Open the project', icon: 'folder', test: 'boards-project', run: () => ctx.go('project/' + project.id) },
      { label: 'Move up', icon: 'up', test: 'boards-up', run: () => put('Move board', () => shiftBoard(store, rec.id, -1), 'Moved') },
      { label: 'Move down', icon: 'down', test: 'boards-down', run: () => put('Move board', () => shiftBoard(store, rec.id, 1), 'Moved') },
      { label: 'Archive', icon: 'archive', test: 'boards-archive', run: () => put('Archive board', archiveBoard, 'Board archived') },
      { label: 'Delete', icon: 'trash', danger: true, test: 'boards-delete', run: () => put('Delete board', deleteBoard, 'Board deleted. Time spent on its cards stays') },
    ]),
  }
}

export function mountBoards(ctx) {
  const { store } = ctx
  const all = (archived) => boardsIn(store, { archived })
  return listPage(ctx, {
    test: 'boards', title: 'Boards',
    lead() {
      const boards = all(false)
      const sum = boards.map((rec) => countsOf(store, rec.id, todayOf(ctx))).reduce((now, one) => ({ open: now.open + one.open, late: now.late + one.late }), { open: 0, late: 0 })
      return boards.length ? many(boards.length) + (boards.length === 1 ? ' board, ' : ' boards, ') + (sum.open ? count(sum.open, 'card', 'cards') + ' open' + (sum.late ? ', ' + sum.late + ' of them overdue' : '') : 'nothing open') + '.' : ''
    },
    action: { label: 'New board', icon: 'plus', test: 'boards-new', run: () => newBoard(ctx) },
    others: [csvButton(ctx, 'boards-csv', 'cards')],
    filters: [{ id: 'which', label: 'Which', usual: 'open', options: [{ id: 'open', label: 'In use' }, { id: 'archived', label: 'Archived' }] }],
    search: 'Search boards',
    columns: [{ id: 'title', label: 'Board' }, { id: 'cards', label: 'Cards', bar: true, down: true }, { id: 'time', label: 'Time spent', end: true, down: true }, { id: 'state', label: 'State', down: true }],
    read: ({ which }) => ({ groups: [{ id: 'all', rows: all(which === 'archived').map((rec) => boardRow(ctx, rec)) }], counts: { which: { open: all(false).length, archived: all(true).length } } }),
    empty: ({ which }) => (which === 'archived'
      ? { title: 'No board is archived', text: 'A board that is put away is kept here, with everything on it.' }
      : { title: 'No boards', text: 'A board shows work as cards that move from one list to the next: to do, doing, done.', actions: [{ label: 'New board', test: 'boards-first', icon: 'plus', run: () => newBoard(ctx) }] }),
  })
}

/** The way from a project to its boards, beside its next step: the one it has, or a choice. For notice(); null without one. */
export function boardStep(ctx, projectId) {
  const boards = boardsIn(ctx.store, { project: projectId })
  if (!boards.length) return null
  const go = (rec) => ctx.go('board/' + rec.id)
  if (boards.length === 1) return { label: 'Open the board', icon: 'board', test: 'next-board', quiet: true, run: () => go(boards[0]) }
  return { label: 'Boards (' + boards.length + ')', icon: 'board', test: 'next-board', quiet: true, run: () => openMenu(ctx, document.querySelector('[data-test="next-board"]'), boards.map((rec) => ({ label: boardName(ctx.store, rec), icon: 'board', test: 'go-board', run: () => go(rec) }))) }
}

/** The boards of a project, on its step Work. → { el, paint() } */
export function mountProjectBoards(ctx, projectId) {
  const { store } = ctx
  const about = { type: 'project', id: projectId }
  const add = button('New board', { class: 'pf-btn', test: 'project-new-board', icon: 'plus', onclick: () => newBoard(ctx, about) })
  const list = createList(ctx, {
    test: 'project-boards',
    read: () => ({ groups: [{ id: 'all', rows: boardsIn(store, { project: projectId }).map((rec) => boardRow(ctx, rec, { place: false })) }] }),
    empty: () => ({ text: 'No board yet. On a board the work stands as cards that move from one list to the next, and the timer starts on a card.' }),
  })
  return {
    el: h('section', { class: 'tm-part', test: 'work-boards' }, h('header', { class: 'pf-group-head' }, h('h2', null, 'Boards')), h('div', { class: 'tm-actions' }, add), list.el),
    paint() {
      add.hidden = ctx.frozen()
      list.paint()
    },
  }
}

/** What Search looks through. A card opens on its board. */
const boardMark = (ctx, board) => (projectOf(ctx.store, board) ? markOf(ctx, projectOf(ctx.store, board)) : markOf(ctx, null, boardName(ctx.store, board)))
export const FIND_BOARDS = {
  board: { icon: 'board', fields: ['name', 'desc'], mark: boardMark, line: (ctx, rec) => nameOf(ctx.store, projectOf(ctx.store, rec)) },
  card: {
    icon: 'check', fields: ['title', 'desc'], mark: (ctx, rec) => boardMark(ctx, boardOf(ctx.store, rec)),
    all: (ctx) => ctx.store.list('card').filter((rec) => boardOf(ctx.store, rec)),
    title: (ctx, rec) => cardName(ctx.store, rec),
    more: (ctx, rec) => [...ctx.store.children(rec.id, 'check').map((one) => ctx.store.value(one, 'text')), ...ctx.store.children(rec.id, 'comment').map((one) => ctx.store.value(one, 'body')), ctx.store.value(rec, 'num') === null ? '' : '#' + ctx.store.value(rec, 'num')].join(' '),
    line: (ctx, rec) => [boardName(ctx.store, boardOf(ctx.store, rec)), ctx.store.value(ctx.store.get(rec.list), 'name'), ctx.store.value(rec, 'archived') === true && 'archived'].filter(Boolean).join(' \u00b7 '),
    path: (ctx, rec) => 'board/' + boardOf(ctx.store, rec).id,
    open: (ctx, rec) => ctx.hooks.openCard(rec.id),
  },
}
