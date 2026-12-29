// The page of a board (docs/app/DESIGN.md, "Boards"). The board itself is Planfile's (src/pages/board/, written by
// tests/app/board-port.mjs); here is what it stands in: its name, the project it belongs to, the view and the filter in a
// row above it, and its menu.
//
// There is one stage for all boards. It is made once, before the first page, because its modules listen on the document
// and hand their pages to Settings, and it goes into the page of the board that is on show. While none is, `board()` is
// null for all of them, and that keeps their keys quiet.
import { boardName, projectOf, setBoardProject } from '../parts/board-home.js'
import { nameOf } from '../parts/crm-read.js'
import { button, h, icon } from '../shell/dom.js'
import { openFields } from '../shell/forms.js'
import { notice, recordField, tile } from '../shell/pieces.js'
import { pickButton } from '../shell/picker.js'
import { menuItem } from '../shell/popover.js'
import { archiveBoard, deleteBoard, restoreBoard, setBoardTicks } from './board/actions-board.js'
import { mountArchive } from './board/archive.js'
import { mountComments } from './board/comments.js'
import { mountCovers } from './board/covers.js'
import { mountDialog } from './board/dialog.js'
import { mountDrag } from './board/drag.js'
import { mountDue } from './board/due.js'
import { mountEstimates } from './board/estimates.js'
import { mountFilter } from './board/filter.js'
import { mountBoardKeys } from './board/keys.js'
import { mountLabels } from './board/labels.js'
import { mountLists } from './board/lists.js'
import { mountMembers } from './board/members.js'
import { mountMenus } from './board/menus.js'
import { FACETS, TEXTS } from './board/model.js'
import { mountSelect } from './board/select.js'
import { mountTemplates } from './board/templates.js'
import { mountTimeline } from './board/timeline.js'
import { mountCardTime } from './board-time.js'
import { markOf } from './common.js'
import { saveCards } from './export.js'
import { projectOptions } from './time-common.js'

const MODULES = [mountFilter, mountMenus, mountDialog, mountLabels, mountDue, mountArchive, mountBoardKeys, mountMembers, mountComments, mountCovers, mountEstimates, mountTemplates, mountSelect, mountCardTime]

/** What a browser remembers of the boards, for SCREEN.state. */
export const BOARD_STATE = { usual: { filter: null, openCardId: null, view: 'board', scope: null, range: 'week' }, never: ['openCardId'] }

/** A feature of SCREEN: called once, before the first page is drawn. */
export function mountBoardStage(ctx) {
  const { store, state, hooks, planfile } = ctx
  const painters = []
  let shown = null // the board on show

  const own = {
    ...ctx,
    lists: null,
    drag: null,
    slot: h('div', { class: 'fl-board-slot' }),
    parts: { tile: [], list: [], dialog: [], cardMenu: [], listMenu: [], keys: [], filter: FACETS, text: TEXTS, lanes: [] },
    menu: [],
    board: () => shown,
    filter: () => state.get('filter') || null,
    onPaint: (fn) => painters.push(fn),
    // Which board is on show is said by the address alone: who sets it goes there.
    state: {
      ...state,
      get: (key) => (key === 'boardId' ? shown && shown.id : state.get(key)),
      set({ boardId, ...rest }) {
        if (Object.keys(rest).length) state.set(rest)
        if (boardId && !(shown && shown.id === boardId)) ctx.go('board/' + boardId)
      },
    },
  }
  own.lists = mountLists(own)
  own.drag = mountDrag(own, own.lists)
  const timeline = mountTimeline(own)
  hooks.openBoards = () => ctx.go('work/boards')
  for (const mount of MODULES) mount(own)
  timeline.bar.insertBefore(own.slot, timeline.bar.querySelector('.pf-grow'))
  const el = h('div', { class: 'pf-stage', test: 'board-screen' }, timeline.bar, timeline.strip, own.lists.el, timeline.el)

  function paint(board) {
    shown = board
    own.lists.el.hidden = !board || timeline.on()
    own.drag.check() // a drag does not outlive its board
    if (!own.drag.active()) own.lists.paint(board)
    timeline.paint(board)
    for (const fn of painters) fn(board)
  }
  planfile.on('change', (event) => {
    own.lists.touch(event)
    own.drag.check()
  })
  hooks.boardStage = {
    el,
    paint,
    menu: own.menu,
    /** The page is left: nothing of the board goes on behind another one. */
    leave() {
      if (own.drag.active()) own.drag.cancel()
      if (shown && store.get(shown.id)) paint(null)
      shown = null
    },
  }
}

export function mountBoardPage(ctx, at) {
  const { store, layers } = ctx
  const stage = ctx.hooks.boardStage
  const { id } = at
  const rec = () => store.get(id)
  const project = () => projectOf(store, rec())
  const archived = () => store.value(rec(), 'archived') === true

  const upWords = h('span')
  const up = h('button', { type: 'button', class: 'pf-up', test: 'board-up', onclick: () => ctx.go(project() ? 'project/' + project().id + '/work' : 'work/boards') }, icon('left'), upWords)
  const heading = h('h1', { class: 'pf-page-title pf-quiet-title', tabindex: '-1', test: 'board-heading' })
  const name = recordField(ctx, { id: () => id, field: 'name', label: 'Name', what: 'name', quiet: true, long: true, oneLine: true, keep: true, test: 'board-name', placeholder: 'Name' })
  name.el.classList.add('pf-name')
  const mark = tile()
  const desc = h('p', { class: 'fl-board-desc', test: 'board-desc' })
  const give = pickButton(ctx, {
    test: 'board-project', label: 'Project', placeholder: 'Choose a project', none: 'No project', options: () => projectOptions(ctx),
    text: () => (project() ? nameOf(store, project()) : 'None'),
    onPick: (value) => ctx.act('Choose project', () => {
      setBoardProject(store, id, value ? value.id : null)
      ctx.sayUndo(value ? 'The board belongs to ' + nameOf(store, project()) : 'The board belongs to no project now', 'board')
    }),
  })
  give.el.classList.add('fl-board-project')
  const more = button('', { class: 'pf-icon-btn', test: 'board-more', icon: 'more', label: 'More', 'aria-haspopup': 'menu', onclick: openMenu })
  const away = notice('board-notice')
  const el = h('div', { class: 'pf-page fl-board', test: 'board-page' }, h('header', { class: 'fl-board-head' }, h('div', { class: 'fl-board-top' }, up, give.el, more), heading, h('div', { class: 'fl-board-name' }, h('span', { test: 'board-mark', class: 'fl-board-mark' }, mark.el), name.el), desc), away.el, stage.el)

  function describe() {
    openFields(ctx, id, { test: 'board-about', title: 'About this board', fields: [{ field: 'name', label: 'Name', test: 'board-about-name', keep: true }, { field: 'desc', label: 'What it is for', long: true, test: 'board-about-desc' }] })
  }
  const put = (label, fn, words) => ctx.act(label, () => {
    if (fn(store, id)) ctx.sayUndo(words, 'board')
  })
  function openMenu() {
    layers.open(more, (box, close) => {
      const row = (label, test, glyph, run, danger) => {
        const one = menuItem(label, () => {
          close(true)
          run()
        }, { test, icon: glyph })
        if (danger) one.classList.add('pf-menu-danger')
        return one
      }
      const ticks = store.value(rec(), 'hideTicks') === true
      if (!archived()) {
        for (const build of stage.menu) {
          const own = build(close)
          if (own && !(own.nodeType === 1 && own.getAttribute('data-test') === 'menu-timeline')) box.append(own) // the timeline has its button above the board
        }
      }
      box.append(row('About this board\u2026', 'board-describe', 'text', describe))
      if (!archived()) box.append(row('Spreadsheet (CSV)', 'board-csv', 'download', () => saveCards(ctx, rec())))
      if (ctx.frozen()) return
      box.append(
        row(ticks ? 'Show checkboxes on cards' : 'Hide checkboxes on cards', 'board-ticks', 'check', () => put('Change checkboxes', () => setBoardTicks(store, id, ticks), ticks ? 'Cards have a checkbox again' : 'Cards have no checkbox now')),
        row('Labels\u2026', 'board-labels', 'tag', () => ctx.hooks.openSettings('labels')),
        row('People\u2026', 'board-people', 'user', () => ctx.hooks.openSettings('members')),
        h('hr', { class: 'pf-menu-rule' }),
        archived() ? row('Bring back from the archive', 'board-restore', 'restore', () => put('Restore board', restoreBoard, 'The board is back')) : row('Archive board', 'board-archive', 'archive', () => put('Archive board', archiveBoard, 'Board archived')),
        row('Delete board', 'board-delete', 'trash', () => {
          ctx.go('work/boards')
          put('Delete board', deleteBoard, 'Board deleted. Time spent on its cards stays')
        }, true),
      )
    }, { test: 'board-menu', align: 'end' })
  }

  return {
    el,
    title: () => boardName(store, rec()),
    paint() {
      const board = rec()
      const home = project() ? nameOf(store, project()) : 'Boards'
      if (upWords.textContent !== home) upWords.textContent = home
      if (heading.textContent !== boardName(store, board)) heading.textContent = boardName(store, board)
      name.paint()
      mark.paint(project() ? markOf(ctx, project()) : null)
      const about = String(store.value(board, 'desc') || '').replace(/\s+/g, ' ').trim()
      desc.hidden = !about
      if (desc.textContent !== about) desc.textContent = about
      give.paint()
      away.paint(archived() ? { text: 'This board is in the archive.', tone: 'info', actions: ctx.frozen() ? [] : [{ label: 'Bring it back', test: 'board-back', run: () => put('Restore board', restoreBoard, 'The board is back') }] } : null)
      stage.el.hidden = archived()
      stage.paint(archived() ? null : board)
    },
    leave: stage.leave,
  }
}
