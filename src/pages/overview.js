// The page "Overview". Boards and time get pages of their own (docs/app/SPEC.md, milestones 3 and 4); until then it says
// how much of each is in the file, so that somebody who opens a file of Planfile or Time sees that all of it is there.
import { h } from '../shell/dom.js'
import { isRunning } from '../parts/time-count.js'

const count = (n, one, many) => n + ' ' + (n === 1 ? one : many)

export function mountOverview(ctx) {
  const { store } = ctx
  const boards = h('p', { test: 'overview-boards' })
  const time = h('p', { test: 'overview-time' })
  const running = h('p', { class: 'fl-running', test: 'overview-running' })
  const el = h('div', { class: 'fl-page', test: 'overview' }, h('div', { class: 'fl-card' }, boards, time, running))

  function paint() {
    const held = store.list('board').length
    const cards = store.list('card').length
    boards.textContent = held || cards ? count(held, 'board', 'boards') + ' with ' + count(cards, 'card', 'cards') + '.' : 'No boards yet.'
    const entries = store.list('time')
    const projects = store.list('project').length
    time.textContent = projects || entries.length ? count(projects, 'project', 'projects') + ' and ' + count(entries.length, 'time entry', 'time entries') + '.' : 'No projects and no time yet.'
    const open = entries.filter(isRunning).length
    running.hidden = open === 0
    running.textContent = count(open, 'timer is', 'timers are') + ' running.'
  }
  return { el, paint }
}
