// The page "Today": what needs somebody now, with the button that does it, and the time of today with its timer. Below
// them, the boards that are in the file, and the way to bring in another one: nobody looks in a menu for what they have not heard of.
import { aboutOf, clientOf, lastTouch, nameOf, needsYou } from '../parts/crm-read.js'
import { boardName, cardName, cardsDue, projectOf } from '../parts/board-home.js'
import { moneyNeeds } from '../parts/bill-read.js'
import { agoWords, dayWords } from '../parts/time-days.js'
import { h } from '../shell/dom.js'
import { createList, pageHead } from '../shell/listpage.js'
import { setCardDone } from './board/actions.js'
import { chooser, openBringIn } from './bring-in.js'
import { dueState, followWords, pathOf } from './common.js'
import { finishFollowUp, openNote } from './feed.js'
import { newClient, newFollowUp, newLead, newProject } from './make.js'
import { todayOf } from './time-common.js'
import { billRow, mountOwed, troubleRow, workRow } from './bill-list.js'
import { mailRow, unsentMails } from './mail.js'
import { paperRow } from './paper-list.js'
import { mountTimeToday } from './time-today.js'

const MOST_CARDS = 5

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
  /** Cards whose day has come. A board that was left alone may have a hundred: then the boards say how many. */
  function cardRows() {
    const due = cardsDue(store, todayOf(ctx))
    const rows = due.slice(0, MOST_CARDS).map(({ card, board }) => ({
      id: card.id,
      title: cardName(store, card),
      line: [projectOf(store, board) && nameOf(store, projectOf(store, board)), boardName(store, board)].filter(Boolean).join(' \u00b7 '),
      state: dueState(ctx, card),
      open: () => ctx.hooks.timeOpenCard(card.id),
      act: { label: 'Done', run: () => ctx.act('Mark card done', () => {
        if (setCardDone(store, card.id, true, { now: ctx.now })) ctx.sayUndo('Card done', 'card')
      }) },
    }))
    const more = due.length - rows.length
    return more > 0 ? [...rows, { id: 'more-cards', title: more + ' more', line: 'Every board says how many of its cards are overdue', path: 'projects/boards' }] : rows
  }
  /** Nothing is in the file yet: the first steps are all there is to show. */
  const isNew = () => ['customer', 'project', 'activity', 'document', 'board', 'card', 'time'].every((type) => store.list(type).length === 0)
  const list = createList(ctx, { // what is needed first; when that is nothing, it is said in few words, and the time follows
    test: 'needs',
    read() {
      const { due, quiet, quotes, coming } = needsYou(store, ctx.now())
      const { late, bill, trouble } = moneyNeeds(store, todayOf(ctx))
      return { groups: [
        { id: 'trouble', title: 'Look at this', rows: trouble.map((one) => troubleRow(ctx, one)) },
        { id: 'mails', title: 'Emails not sent', rows: unsentMails(ctx).map((rec) => mailRow(ctx, rec)) },
        { id: 'due', title: 'Follow-ups', rows: due.map(followRow) },
        { id: 'cards', title: 'Cards', rows: cardRows() },
        { id: 'late', title: 'Late invoices', rows: late.map((one) => billRow(ctx, one)) },
        { id: 'bill', title: 'Work not billed', rows: bill.map((one) => workRow(ctx, one)) },
        { id: 'quotes', title: 'Quotes without an answer', rows: quotes.map(({ doc }) => ({ ...paperRow(ctx, doc), act: store.get(store.value(doc, 'project') || '-') ? { label: 'Plan a follow-up', run: () => newFollowUp(ctx, { type: 'project', id: store.value(doc, 'project') }) } : null })) },
        { id: 'quiet', title: 'Leads without a next step', rows: quiet.map(quietRow) },
        { id: 'coming', title: 'Coming up', rows: coming.map(followRow) },
      ] }
    },
    empty() {
      const began = !isNew()
      const [lead, client, project] = [{ label: 'New lead', test: 'today-new-lead', icon: 'plus', run: () => newLead(ctx) }, { label: 'New client', test: 'today-client', run: () => newClient(ctx) }, { label: 'New project', test: 'today-project', run: () => newProject(ctx) }]
      return began
        ? { title: 'Nothing needs you today', text: 'Here stand follow-ups and cards when their day has come, leads that nothing is planned for, quotes that nobody answered, and invoices that are late.', actions: [{ label: 'Plan a follow-up', test: 'today-follow', icon: 'plus', run: () => newFollowUp(ctx) }] }
        : { title: 'Begin with the work you have', text: 'A lead is work somebody asked about, a project is agreed. Or bring in a file of Planfile or Time.', actions: [lead, project, client, { label: 'Bring in a file\u2026', test: 'today-bring', icon: 'folder', run: () => openBringIn(ctx) }] }
    },
  })

  const time = mountTimeToday(ctx)
  const money = mountOwed(ctx)
  const title = h('h2', { test: 'bring-card-title' })
  const words = h('p', { test: 'bring-card-words' })
  const bring = h('section', { class: 'pf-card', test: 'bring-card' }, title, words, h('div', { class: 'pf-fs-actions' }, chooser('Choose a file\u2026', 'bring-card-file', (file) => openBringIn(ctx, file), true)))
  const el = h('div', { class: 'pf-page', test: 'today-page' }, h('div', { class: 'pf-page-in' }, head.el, list.el, time.el, h('div', { class: 'fl-cards' }, money.el, bring)))

  function paintFile() {
    const [hasBoards, hasTime] = [store.list('board').length > 0, store.list('time').length > 0]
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
      time.paint()
      money.paint()
      paintFile()
    },
  }
}
