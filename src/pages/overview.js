// The page "Overview". Boards and time get pages of their own (docs/app/SPEC.md, milestones 3 and 4); until then it says
// how much of each is in the file, so that somebody who opens a file of Planfile or Time sees that all of it is there.
// Bringing in another file stands on the page itself, with a button: nobody looks in a menu for what they have not heard of.
import { isRunning } from '../parts/time-count.js'
import { h } from '../shell/dom.js'
import { chooser, openBringIn } from './bring-in.js'

const count = (n, one, many) => n + ' ' + (n === 1 ? one : many)

export function mountOverview(ctx) {
  const { store } = ctx
  const boards = h('p', { test: 'overview-boards' })
  const time = h('p', { test: 'overview-time' })
  const running = h('p', { class: 'fl-running', test: 'overview-running' })
  const held = h('section', { class: 'fl-card', test: 'overview-held' }, h('h2', null, 'In this file'), boards, time, running)
  const title = h('h2', { test: 'overview-bring-title' })
  const words = h('p', { test: 'overview-bring-words' })
  const bring = h('section', { class: 'fl-card', test: 'overview-bring' }, title, words, h('div', { class: 'pf-fs-actions' }, chooser('Choose a file\u2026', 'overview-bring-file', (file) => openBringIn(ctx, file))))
  const el = h('div', { class: 'fl-page', test: 'overview' }, held, bring)

  function paint() {
    const nBoards = store.list('board').length
    const nCards = store.list('card').length
    const entries = store.list('time')
    const nProjects = store.list('project').length
    const hasBoards = nBoards > 0 || nCards > 0
    const hasTime = nProjects > 0 || entries.length > 0
    boards.textContent = hasBoards ? count(nBoards, 'board', 'boards') + ' with ' + count(nCards, 'card', 'cards') + '.' : 'No boards yet.'
    time.textContent = hasTime ? count(nProjects, 'project', 'projects') + ' and ' + count(entries.length, 'time entry', 'time entries') + '.' : 'No projects and no time yet.'
    const open = entries.filter(isRunning).length
    running.hidden = open === 0
    running.textContent = count(open, 'timer is', 'timers are') + ' running.'

    bring.hidden = ctx.frozen()
    held.hidden = !hasBoards && !hasTime && !ctx.frozen()
    const [heading, text] = !hasBoards && !hasTime
      ? ['Start with what you have', 'Bring in your boards from Planfile or your hours from Time.']
      : !hasBoards
        ? ['Do you have boards in Planfile?', 'Bring them in, so that your work and your hours are in one place.']
        : !hasTime
          ? ['Do you track your hours in Time?', 'Bring them in, so that your work and your hours are in one place.']
          : ['Bring in another file', 'Boards from Planfile or hours from Time can be added to this workspace.']
    title.textContent = heading
    words.textContent = text + ' You see what comes before anything changes, and the other file stays as it is.'
  }
  return { el, paint }
}
