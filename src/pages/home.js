// The page "Home" (docs/app/DESIGN.md, section 15): what waits, one thing at a time; the figures; where every piece of work
// stands; the time of today with its timer; and what came in and went out. Below them the way to bring in another file:
// nobody looks in a menu for what they have not heard of.
import { aboutOf, clientOf, nameOf, needsYou } from '../parts/crm-read.js'
import { owed, unbilled, worthBilling } from '../parts/bill-read.js'
import { lastMonths, stagesOf } from '../parts/round-read.js'
import { monthWords } from '../parts/spend-read.js'
import { addDays, dayWords, weekOf } from '../parts/time-days.js'
import { entriesOf } from '../parts/time-report.js'
import { amount, hours } from '../parts/time-words.js'
import { columnChart, figureRow } from '../shell/charts.js'
import { h } from '../shell/dom.js'
import { createList, pageHead } from '../shell/listpage.js'
import { createQueue } from '../shell/queue.js'
import { cashOf, hourWords, newInvoice } from './bill-make.js'
import { chooser, openBringIn } from './bring-in.js'
import { dueState, followWords, pathOf } from './common.js'
import { finishFollowUp, openNote } from './feed.js'
import { newClient, newFollowUp, newLead, newProject } from './make.js'
import { MONEY_SETS, monthMarks, shortCash } from './money-words.js'
import { mountRound } from './round.js'
import { currencyOf, todayOf, weekStartOf } from './time-common.js'
import { sumOf } from './time-lists.js'
import { mountTimeToday } from './time-today.js'
import { waitingFor } from './waiting.js'

const WEEKS = 6
const NUMBERS = ['Nothing waits', 'One thing waits', 'Two things wait', 'Three things wait', 'Four things wait', 'Five things wait', 'Six things wait', 'Seven things wait', 'Eight things wait', 'Nine things wait']

export function mountHome(ctx) {
  const { store } = ctx
  const cash = cashOf(ctx)
  let waiting = []
  const head = pageHead(ctx, { title: 'Home', test: 'home', action: { label: 'New lead', icon: 'bolt', test: 'home-lead', run: () => newLead(ctx) }, others: [{ label: 'New invoice', icon: 'bill', test: 'home-invoice', run: () => newInvoice(ctx) }] })
  /** Nothing is in the file yet: the first steps are all there is to show. */
  const isNew = () => ['customer', 'project', 'activity', 'document', 'board', 'card', 'time'].every((type) => store.list(type).length === 0)

  const queue = createQueue(ctx, {
    test: 'needs', title: 'Waiting for you',
    read: () => waiting,
    empty() {
      const [lead, client, project] = [{ label: 'New lead', test: 'home-new-lead', icon: 'plus', run: () => newLead(ctx) }, { label: 'New client', test: 'home-client', run: () => newClient(ctx) }, { label: 'New project', test: 'home-project', run: () => newProject(ctx) }]
      return isNew()
        ? { title: 'Begin with the work you have', text: 'A lead is work somebody asked about, a project is agreed. Or bring in a file of Planfile or Time.', actions: [lead, project, client, { label: 'Bring in a file\u2026', test: 'home-bring', icon: 'folder', run: () => openBringIn(ctx) }] }
        : { title: 'That was all of it', text: 'Here stand follow-ups and cards when their day has come, leads that nothing is planned for, quotes that nobody answered, and invoices that are late.', actions: [{ label: 'Plan a follow-up', test: 'home-follow', icon: 'plus', run: () => newFollowUp(ctx) }] }
    },
    chosen: () => mark(),
  })
  const round = mountRound(ctx, { pick: (id) => queue.pick(id), begin: () => queue.now() && queue.pick(queue.now()) })
  const mark = () => round.chosen((waiting.find((one) => one.id === queue.now()) || {}).project || null)

  const figures = figureRow('home-figures')
  const time = mountTimeToday(ctx)
  const chart = columnChart({ test: 'home-money', label: 'What came in and what was spent, by month', tick: shortCash(ctx) })
  const coming = createList(ctx, {
    test: 'coming',
    read: () => ({ groups: [{ id: 'coming', rows: needsYou(store, ctx.now()).coming.map((rec) => {
      const on = aboutOf(store, rec)
      const client = on && on.type === 'project' ? clientOf(store, on) : null
      return { id: rec.id, title: followWords(store, rec), line: [on && nameOf(store, on), client && nameOf(store, client)].filter(Boolean).join(' \u00b7 '), state: dueState(ctx, rec), ...(on ? { path: pathOf(on) } : { open: () => openNote(ctx, rec.id) }), act: { label: 'Done', run: () => finishFollowUp(ctx, rec.id) } }
    }) }] }),
    empty: () => ({}),
  })
  const title = h('h2', { test: 'bring-card-title' })
  const words = h('p', { class: 'fl-dim', test: 'bring-card-words' })
  const bring = h('section', { class: 'pf-card', test: 'bring-card' }, title, words, h('div', { class: 'pf-fs-actions' }, chooser('Choose a file\u2026', 'bring-card-file', (file) => openBringIn(ctx, file), true)))
  const way = h('section', { class: 'pf-card fl-home-round' }, h('h2', null, 'Your work, from the first call to the money'), round.el)
  const money = h('section', { class: 'pf-card fl-home-money' }, h('h2', null, 'In and out'), chart.el)
  const next = h('section', { class: 'fl-home-coming' }, h('header', { class: 'pf-group-head' }, h('h2', null, 'Coming up')), coming.el)
  queue.el.classList.add('fl-home-queue')
  figures.el.classList.add('fl-home-figures')
  const places = h('div', { class: 'fl-home' }, queue.el, figures.el, way, h('div', { class: 'fl-home-side' }, time.el, bring), h('div', { class: 'fl-home-side' }, next, money))
  const el = h('div', { class: 'pf-page', test: 'home-page' }, h('div', { class: 'pf-page-in' }, head.el, places))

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
  /** "$4,840 is owed to you, $1,305 is worked but not billed, and $2,900 hangs on an answer." */
  function standing(due, left, asked) {
    const parts = [due && due + ' is owed to you', left && left + ' is worked but not billed', asked && asked + ' hangs on an answer'].filter(Boolean)
    return parts.length < 2 ? (parts[0] ? parts[0] + '.' : '') : parts.slice(0, -1).join(', ') + (parts.length > 2 ? ',' : '') + ' and ' + parts[parts.length - 1] + '.'
  }
  function paintFigures(works, due, months) {
    const today = todayOf(ctx)
    const week = weekOf(today, weekStartOf(ctx))
    const all = entriesOf(store, { first: addDays(week[0], -7 * (WEEKS - 1)), last: week[6] }, ctx.now())
    const weeks = Array.from({ length: WEEKS }, (_, i) => sumOf(all.filter((one) => one.day >= addDays(week[0], -7 * (WEEKS - 1 - i)) && one.day <= addDays(week[6], -7 * (WEEKS - 1 - i)))))
    const day = sumOf(all.filter((one) => one.day === today))
    const [minutes, sum] = [works.reduce((n, one) => n + one.minutes, 0), works.reduce((n, one) => n + one.sum, 0)]
    const month = months[months.length - 1]
    figures.paint([
      { id: 'owed', label: 'Owed to you', value: due.mixed ? 'Several' : amount(due.open, due.currency || currencyOf(ctx)), line: due.mixed ? 'in more than one currency' : due.late > 0 ? (due.late === due.open ? 'all of it is late' : amount(due.late, due.currency) + ' of it is late') : due.open > 0 ? 'none of it is late' : 'nobody owes you anything', tone: due.late > 0 ? 'bad' : null, run: () => ctx.go('finance/invoices') },
      { id: 'bill', label: 'Not billed yet', value: cash(sum), line: [minutes > 0 && hourWords(minutes), works.length > 1 ? works.length + ' projects' : works.length && works[0].name].filter(Boolean).join(', ') || 'all of it is billed', run: () => ctx.go('finance/invoices') },
      { id: 'week', label: 'Hours this week', value: hours(weeks[WEEKS - 1]), line: day ? hours(day) + ' today' : 'none today', values: weeks, run: () => ctx.go('time/week') },
      { id: 'came', label: 'Came in, ' + monthWords(month.month, month.month.slice(0, 4)), value: cash(month.came), line: month.spent ? cash(month.spent) + ' spent' : 'nothing spent', values: months.map((one) => one.came), run: () => ctx.go('finance/year') },
    ])
  }
  return {
    el,
    paint() {
      const fresh = isNew()
      const today = todayOf(ctx)
      waiting = waitingFor(ctx)
      const heading = fresh ? 'Welcome' : (NUMBERS[waiting.length] || waiting.length + ' things wait') + ' for you.'
      const h1 = head.el.querySelector('h1')
      if (h1.textContent !== heading) h1.textContent = heading
      const works = unbilled(store).filter(worthBilling)
      const due = owed(store, today)
      const left = works.reduce((sum, one) => sum + one.sum, 0)
      const asked = stagesOf(store, today)[1].amount
      head.paint([dayWords(today, today) + '.', fresh ? '' : standing(!due.mixed && due.open > 0 && amount(due.open, due.currency), left > 0 && cash(left), asked > 0 && cash(asked))].filter(Boolean).join(' '))
      queue.paint()
      const months = lastMonths(store, today)
      places.setAttribute('data-new', String(fresh))
      for (const one of [figures.el, way]) one.hidden = fresh
      if (!fresh) {
        paintFigures(works, due, months)
        round.paint(waiting)
        mark()
      }
      time.paint()
      coming.paint()
      next.hidden = coming.rows().length === 0
      money.hidden = !months.some((one) => one.came || one.spent)
      if (!money.hidden) chart.paint({ sets: MONEY_SETS, marks: monthMarks(ctx, months, () => ctx.go('finance/year')) })
      paintFile()
    },
  }
}
