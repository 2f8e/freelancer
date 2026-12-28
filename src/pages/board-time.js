// Time on the cards of a board: the timer is started and stopped where the work stands, and a card says how long it took.
// It adds to the board through its parts (Planfile's docs/BOARD.md, "ctx.parts") and changes nothing in it.
import { boardOf, projectOf, timeByCard } from '../parts/board-home.js'
import { stateOf } from '../parts/crm-read.js'
import { running } from '../parts/time-actions.js'
import { hours } from '../parts/time-words.js'
import { h, icon } from '../shell/dom.js'
import { menuItem } from '../shell/popover.js'
import { newTime, newTimer, startOn, stopIt } from './time-make.js'

/** Called once with the board's context, as its own modules are. */
export function mountCardTime(ctx) {
  const { store, parts } = ctx
  const on = (cardId) => timeByCard(store).get(cardId) || { seconds: 0, running: null }
  const about = (cardId) => {
    const project = projectOf(store, boardOf(store, store.get(cardId)))
    return project ? { type: 'project', id: project.id } : null
  }
  /** Start at once where the board says what for. Without a project nobody could bill it: then the window asks. */
  function start(cardId) {
    const where = about(cardId)
    const project = where && store.get(where.id)
    if (project && ['open', 'lead'].includes(stateOf(store, project))) startOn(ctx, { project: where.id, card: cardId })
    else newTimer(ctx, null, undefined, cardId)
  }
  const words = ({ seconds, running: run }) => [run && 'Running', seconds > 0 && hours(seconds) + ' h'].filter(Boolean).join(' \u00b7 ')

  parts.tile.push({
    key: 'time', order: 60, zone: 'badge',
    sig: (card) => words(on(card.id)),
    paint(card) {
      const one = on(card.id)
      const said = words(one)
      return said ? h('span', { class: 'pf-badge fl-card-time', 'data-running': one.running ? 'true' : null, title: one.running ? 'The timer runs on this card' : 'Time spent', test: 'card-time' }, icon('clock'), h('span', null, one.running ? 'Running' : hours(one.seconds))) : null
    },
  })
  parts.dialog.push(
    {
      key: 'time', order: 40, zone: 'meta', title: 'Time spent',
      build(api) {
        const el = h('span', { class: 'pf-dlg-value', test: 'card-time-spent' })
        return { el, update() {
          const said = words(on(api.cardId))
          el.hidden = !said
          if (el.textContent !== said) el.textContent = said
        } }
      },
    },
    { key: 'timer', order: 2, zone: 'action', label: 'Start timer', icon: 'play', can: (card) => !!card && !on(card.id).running, run: (cardId) => start(cardId) },
    { key: 'timer-stop', order: 3, zone: 'action', label: 'Stop timer', icon: 'stop', can: (card) => !!card && !!on(card.id).running, run: (cardId) => stopIt(ctx, on(cardId).running) },
    { key: 'add-time', order: 4, zone: 'action', label: 'Add time', icon: 'clock', popup: 'dialog', can: (card) => !!card, run: (cardId) => newTime(ctx, about(cardId), { card: cardId }) },
  )
  parts.cardMenu.push({
    key: 'time', order: 15, rule: true,
    rows(cardId, menu) {
      const run = on(cardId).running
      const row = (label, test, glyph, go) => menuItem(label, () => {
        menu.close(true)
        go()
      }, { test, icon: glyph })
      return [run ? row('Stop timer', 'card-timer-stop', 'stop', () => stopIt(ctx, run)) : row('Start timer', 'card-timer', 'play', () => start(cardId)), row('Add time\u2026', 'card-add-time', 'clock', () => newTime(ctx, about(cardId), { card: cardId }))]
    },
  })
  parts.keys.push({
    id: 'timer', group: 'card', order: 90, text: 'Start or stop the timer on the card', keys: ['s'], can: () => !!ctx.board() && !ctx.frozen(),
    run(cardId) {
      const [now] = running(store).slice(-1)
      if (cardId && !on(cardId).running) start(cardId)
      else if (now) stopIt(ctx, now.id)
      else newTimer(ctx, null)
    },
  })
  ctx.hooks.timeOpenCard = (cardId) => {
    const board = boardOf(store, store.get(cardId))
    if (!board) return void ctx.layers.toast('That card is not on a board any more.', { kind: 'note', key: 'card-gone' })
    ctx.go('board/' + board.id)
    ctx.hooks.openCard(cardId)
  }
}
