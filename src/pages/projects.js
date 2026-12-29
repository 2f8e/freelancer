// The page "Projects", the first of Work (docs/app/DESIGN.md, section 15): how much is under way and not billed, the time budgets,
// and below that every project with its next step. Finished and lost ones are the same list. The leads are in leads.js.
import { boardName, boardsIn } from '../parts/board-home.js'
import { finishProject, reopenProject } from '../parts/crm-actions.js'
import { clientOf, nameOf, projectsIn, stateOf } from '../parts/crm-read.js'
import { running } from '../parts/time-actions.js'
import { colourOf } from '../parts/time-colour.js'
import { shortDay, weekOf } from '../parts/time-days.js'
import { entriesOf, standing } from '../parts/time-report.js'
import { hours } from '../parts/time-words.js'
import { worksOf } from '../parts/work-read.js'
import { barList, figureRow } from '../shell/charts.js'
import { h } from '../shell/dom.js'
import { listPage } from '../shell/listpage.js'
import { billIt, cashOf } from './bill-make.js'
import { dateWords, dueState, followWords, many, markOf, pathOf, stateMarkOf } from './common.js'
import { csvButton } from './export.js'
import { newFollowUp, newProject } from './make.js'
import { count, todayOf, weekStartOf } from './time-common.js'
import { newTime, newTimer, stopIt } from './time-make.js'
import { billingWords, budgetState, spentWords } from './time-work.js'

const BUDGETS = 4 // so many stand above the list, those nearest their end; the list has them all
const ORDER = ['bill', 'owed', 'work'] // of the states, when the list is sorted by them
/** A lead belongs to Sales, whatever became of it to Work. */
export const projectHome = (ctx, id) => (ctx && ctx.store.get(id) && stateOf(ctx.store, ctx.store.get(id)) === 'lead' ? 'sales' : 'work')

export function mountWork(ctx) {
  const { store } = ctx
  const cash = cashOf(ctx)
  let open = []
  let done = []
  const put = (label, change, words) => ctx.act(label, () => {
    change()
    ctx.sayUndo(words, 'project')
  })

  /** What comes next: what is planned, else what its state asks for. */
  function nextOf({ project, next, stage, late, invoice }) {
    const end = stateOf(store, project) === 'open' ? store.value(project, 'due') : null
    const due = next && dueState(ctx, next)
    if (next) return { text: followWords(store, next) + (due ? ', ' + due.word : ''), tone: due ? due.tone : 'plain' }
    if (late) return { text: 'Invoice is ' + count(late, 'day', 'days') + ' late', tone: 'bad' }
    if (stage === 'bill') return { text: 'Make an invoice', tone: 'warn' }
    if (stage === 'owed') return { text: 'To be paid by ' + shortDay(invoice.due) }
    if (end) return { text: 'Finish by ' + dateWords(end, todayOf(ctx)), tone: end < todayOf(ctx) ? 'bad' : 'plain' }
    return { text: 'Nothing planned' }
  }
  const stateFor = ({ stage, late }) => (late ? { word: 'Late', tone: 'bad' } : stage === 'bill' ? { word: 'To bill', tone: 'warn' } : stage === 'owed' ? { word: 'Owed', tone: 'info' } : { word: 'Under way', tone: 'good' })

  function row(work) {
    const { project, stage, bill } = work
    const { id } = project
    const about = { type: 'project', id }
    const state = stateOf(store, project)
    const client = clientOf(store, project)
    const { seconds, budget } = standing(store, project, ctx.now())
    const near = budgetState(ctx, project)
    const run = running(store).find((entry) => store.value(entry, 'project') === id)
    const make = () => billIt(ctx, { project: id })
    const ripe = stage === 'bill'
    const is = state === 'open'
    return {
      id, title: nameOf(store, project), line: [client && nameOf(store, client), state === 'lost' && store.value(project, 'lost')].filter(Boolean).join(' \u00b7 '), mark: markOf(ctx, project), path: pathOf(project), done: !is,
      words: [store.value(project, 'asked'), billingWords(ctx, project)].filter(Boolean).join(' '),
      cells: {
        next: is ? nextOf(work) : ripe ? { text: 'Not all of it is billed', tone: 'warn' } : work.late || stage === 'owed' ? nextOf(work) : '',
        hours: { text: spentWords(ctx, project), tone: is && near ? near.tone : 'plain', part: budget ? seconds / budget : undefined, late: !!budget && seconds > budget, colour: colourOf(store, project) },
      },
      by: { next: work.next ? store.value(work.next, 'due') || '9998' : '9999', hours: seconds || null, state: is ? ORDER.indexOf(stage) : null, amount: bill || null },
      state: is ? stateFor(work) : stateMarkOf(store, project),
      amount: bill ? cash(bill) : '',
      act: !is ? (ripe ? { label: 'Make an invoice', run: make } : null) : run ? { label: 'Stop timer', run: () => stopIt(ctx, run.id) } : ripe ? { label: 'Make an invoice', run: make } : { label: 'Start timer', run: () => newTimer(ctx, about) },
      menu: () => [
        ...(is ? [
          !run && ripe && { label: 'Start timer', icon: 'play', test: 'work-timer', run: () => newTimer(ctx, about) },
          { label: 'Add time', icon: 'clock', test: 'work-time', run: () => newTime(ctx, about) },
          !ripe && bill > 0 && { label: 'Make an invoice', icon: 'text', test: 'work-bill', run: make },
          { label: 'Plan next step', icon: 'calendar', test: 'work-plan', run: () => newFollowUp(ctx, about) },
        ] : []),
        ...boardsIn(store, { project: id }).slice(0, 3).map((board) => ({ label: 'Board: ' + boardName(store, board), icon: 'board', test: 'work-board', run: () => ctx.go('board/' + board.id) })),
        is ? { label: 'Finish project', icon: 'check', test: 'work-finish', run: () => put('Finish project', () => finishProject(store, id), 'Finished') } : { label: 'Open again', icon: 'restore', test: 'done-again', run: () => put('Open project again', () => reopenProject(store, id), 'It is open again') },
      ],
    }
  }

  const figures = figureRow('work-figures')
  const bars = barList('work-bars')
  const budgets = h('section', { class: 'pf-card fl-budgets', test: 'work-budgets' }, h('header', { class: 'fl-card-head' }, h('h2', null, 'Time budgets'), h('span', { class: 'fl-dim' }, 'Those nearest their end first')), bars.el)
  const over = h('div', { class: 'fl-over', 'data-one': 'true' }, budgets)
  /** Open projects with a budget, the one with the least left of it first. */
  const planned = () => open.map(({ project }) => ({ project, ...standing(store, project, ctx.now()) })).filter((one) => one.budget).sort((a, b) => b.seconds / b.budget - a.seconds / a.budget)

  function paintFigures() {
    const idle = open.filter((one) => !one.next).length
    const bill = [...open, ...done].filter((one) => one.bill || one.unpriced)
    const sum = bill.reduce((cents, one) => cents + one.bill, 0)
    const ended = done.filter((one) => one.bill).length
    const days = weekOf(todayOf(ctx), weekStartOf(ctx))
    const week = entriesOf(store, { first: days[0], last: days[6] }, ctx.now())
    const worked = week.reduce((all, one) => all + one.seconds, 0)
    const on = new Set(week.map((one) => one.project).filter(Boolean)).size
    figures.paint([
      { id: 'open', label: 'Under way', value: String(open.length), line: !open.length ? 'no project is open' : idle ? idle + ' without a next step' : 'each has a next step' },
      { id: 'week', label: 'Worked this week', value: hours(worked) + ' h', line: on ? 'on ' + count(on, 'project', 'projects') : 'nothing yet', run: () => ctx.go('time/week') },
      { id: 'bill', label: 'Not billed yet', value: cash(sum), line: !bill.length ? 'all of it is billed' : 'on ' + count(bill.length, 'project', 'projects') + (ended ? ', ' + ended + ' of them finished' : ''), tone: ended ? 'warn' : null, run: () => ctx.go('finance/invoices') },
    ])
  }

  return listPage(ctx, {
    test: 'work', title: 'Projects',
    lead() {
      if (!open.length) return ''
      const near = planned().map((one) => ({ ...one, state: budgetState(ctx, one.project) })).filter((one) => one.state)
      const [first] = near
      const rest = near.length - 1
      return many(open.length) + ' under way.' + (first ? ' ' + nameOf(store, first.project) + (first.seconds > first.budget ? ' is ' + first.state.word + ' its budget' : ' has ' + first.state.word + ' in its budget') + (rest ? ', and ' + many(rest).toLowerCase() + ' more ' + (rest === 1 ? 'is' : 'are') + ' close to the end of theirs' : '') + '.' : '')
    },
    action: { label: 'New project', icon: 'plus', test: 'work-new', run: () => newProject(ctx) },
    others: [csvButton(ctx, 'work-csv', 'projects', { name: 'Projects' })],
    above: h('div', { class: 'fl-above' }, figures.el, over),
    paintAbove() {
      open = worksOf(store, todayOf(ctx), 'open')
      done = worksOf(store, todayOf(ctx), 'done')
      figures.el.hidden = !open.length && !done.length
      if (!figures.el.hidden) paintFigures()
      const some = planned()
      over.hidden = !some.length
      bars.paint(some.slice(0, BUDGETS).map(({ project, seconds, budget }) => ({ id: project.id, label: nameOf(store, project), words: spentWords(ctx, project), value: seconds, of: budget, late: seconds > budget, colour: colourOf(store, project), run: () => ctx.go(pathOf(project)) })))
    },
    search: 'Search projects',
    filters: [{ id: 'which', label: 'Which', usual: 'open', options: [{ id: 'open', label: 'Open' }, { id: 'done', label: 'Finished' }, { id: 'lost', label: 'Lost' }] }],
    columns: [{ id: 'title', label: 'Project' }, { id: 'state', label: 'State' }, { id: 'next', label: 'Next step' }, { id: 'hours', label: 'Time', bar: true, down: true }, { id: 'amount', label: 'To bill', down: true }],
    read: ({ which }) => ({
      groups: [{ id: 'all', rows: (which === 'open' ? open : which === 'done' ? done : worksOf(store, todayOf(ctx), 'lost')).map(row) }],
      counts: { which: { open: open.length, done: done.length, lost: projectsIn(store, 'lost').length } },
    }),
    empty({ which }) {
      if (which === 'lost') return { title: 'Nothing was lost', text: 'A lead that came to nothing is kept here, with the reason.' }
      if (which === 'done') return { title: 'Nothing is finished yet', text: 'Projects that are finished are kept here.' }
      const waiting = projectsIn(store, 'lead').length
      return {
        title: 'No open projects', text: waiting ? 'A lead becomes one with \u201cStart work\u201d.' : 'Work that is agreed stands here.',
        actions: [{ label: 'New project', test: 'work-first', icon: 'plus', run: () => newProject(ctx) }, ...(waiting ? [{ label: 'See the leads', test: 'work-leads', run: () => ctx.go('sales/leads') }] : [])],
      }
    },
  })
}
