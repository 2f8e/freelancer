// The page "Today": what needs somebody now, with the button that does it. Below it, what is in the file besides, and the
// way to bring in another one: nobody looks in a menu for what they have not heard of.
import { aboutOf, clientOf, lastTouch, nameOf, needsYou } from '../parts/crm-read.js'
import { agoWords, dayWords } from '../parts/crm-words.js'
import { isRunning } from '../parts/time-count.js'
import { h } from '../shell/dom.js'
import { createList, pageHead } from '../shell/listpage.js'
import { chooser, openBringIn } from './bring-in.js'
import { count, dueState, followWords, pathOf, todayOf } from './common.js'
import { finishFollowUp, openNote } from './feed.js'
import { newClient, newFollowUp, newLead, newProject } from './make.js'

export function mountToday(ctx) {
  const { store } = ctx
  const head = pageHead(ctx, { title: 'Today', test: 'today' })

  function followRow(rec) {
    const on = aboutOf(store, rec)
    const client = on && on.type === 'project' ? clientOf(store, on) : null
    return {
      id: rec.id,
      title: followWords(store, rec),
      line: [on && nameOf(store, on), client && nameOf(store, client)].filter(Boolean).join(' \u00b7 '),
      state: dueState(ctx, rec),
      ...(on ? { path: pathOf(on) } : { open: () => openNote(ctx, rec.id) }),
      act: { label: 'Done', run: () => finishFollowUp(ctx, rec.id) },
    }
  }
  function quietRow(rec) {
    const client = clientOf(store, rec)
    const last = lastTouch(store, rec)
    return {
      id: rec.id,
      title: nameOf(store, rec),
      line: client ? nameOf(store, client) : '',
      facts: [last < todayOf(ctx) && 'last contact ' + agoWords(last, todayOf(ctx))],
      path: pathOf(rec),
      act: { label: 'Plan next step', run: () => newFollowUp(ctx, { type: 'project', id: rec.id }) },
    }
  }
  /** Nothing is in the file yet: the first steps are all there is to show. */
  const isNew = () => ['customer', 'project', 'activity', 'board', 'card', 'time'].every((type) => store.list(type).length === 0)
  const list = createList(ctx, {
    test: 'needs',
    read() {
      const { due, quiet, coming } = needsYou(store, ctx.now())
      return { groups: [
        { id: 'due', title: 'Follow-ups', rows: due.map(followRow) },
        { id: 'quiet', title: 'Leads without a next step', rows: quiet.map(quietRow) },
        { id: 'coming', title: 'Coming up', rows: coming.map(followRow) },
      ] }
    },
    empty() {
      const began = !isNew()
      const [lead, client, project] = [{ label: 'New lead', test: 'today-new-lead', icon: 'plus', run: () => newLead(ctx) }, { label: 'New client', test: 'today-client', run: () => newClient(ctx) }, { label: 'New project', test: 'today-project', run: () => newProject(ctx) }]
      return began
        ? { title: 'Nothing needs you today', text: 'Follow-ups stand here when their day has come, and leads that nothing is planned for.', actions: [{ label: 'Plan a follow-up', test: 'today-follow', icon: 'plus', run: () => newFollowUp(ctx) }, lead] }
        : { title: 'Begin with the work you have', text: 'A lead is work somebody asked about, a project is agreed. Or bring in a file of Planfile or Time.', actions: [lead, project, client, { label: 'Bring in a file\u2026', test: 'today-bring', icon: 'folder', run: () => openBringIn(ctx) }] }
    },
  })

  const boards = h('p', { test: 'held-boards' })
  const time = h('p', { test: 'held-time' })
  const running = h('p', { class: 'fl-running', test: 'held-running' })
  const held = h('section', { class: 'pf-card', test: 'held' }, h('h2', null, 'Also in this file'), boards, time, running, h('p', { class: 'fl-dim' }, 'Kept safe here. The pages for boards and hours are still being built: until then Planfile and Time open this file as well.'))
  const title = h('h2', { test: 'bring-card-title' })
  const words = h('p', { test: 'bring-card-words' })
  const bring = h('section', { class: 'pf-card', test: 'bring-card' }, title, words, h('div', { class: 'pf-fs-actions' }, chooser('Choose a file\u2026', 'bring-card-file', (file) => openBringIn(ctx, file), true)))
  const el = h('div', { class: 'pf-page', test: 'today-page' }, h('div', { class: 'pf-page-in' }, head.el, list.el, h('div', { class: 'fl-cards' }, bring, held)))

  function paintFile() {
    const [nBoards, nCards] = [store.list('board').length, store.list('card').length]
    const entries = store.list('time')
    const [hasBoards, hasTime] = [nBoards + nCards > 0, entries.length > 0]
    boards.textContent = count(nBoards, 'board', 'boards') + ' with ' + count(nCards, 'card', 'cards') + '.'
    boards.hidden = !hasBoards
    time.textContent = count(entries.length, 'time entry', 'time entries') + '.'
    time.hidden = !hasTime
    const open = entries.filter(isRunning).length
    running.hidden = open === 0
    running.textContent = count(open, 'timer is', 'timers are') + ' running.'
    held.hidden = !hasBoards && !hasTime
    bring.hidden = ctx.frozen() || isNew()
    const [heading, text] = !hasBoards && !hasTime
      ? ['Do you use Planfile or Time?', 'Bring in your boards or your hours, with their customers and projects.']
      : !hasBoards
        ? ['Do you have boards in Planfile?', 'Bring them in, so that your work and your hours are in one place.']
        : !hasTime
          ? ['Do you track your hours in Time?', 'Bring them in, so that your work and your hours are in one place.']
          : ['Bring in another file', 'Boards from Planfile or hours from Time can be added to this workspace.']
    title.textContent = heading
    words.textContent = text + ' You see what comes before anything changes, and the other file stays as it is.'
  }
  return {
    el,
    paint() {
      head.paint(dayWords(todayOf(ctx), todayOf(ctx)))
      list.paint()
      paintFile()
    },
  }
}
