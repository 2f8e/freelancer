// The page "Ahead" of Work (docs/app/DESIGN.md, section 15, "Looking ahead"): how full the coming weeks are, what money should come in
// which month, and below both where every number comes from. What cannot be placed has "Plan it".
import { hoursOf, MONTHS, freeIn, moneyAhead, planWork, setWeek, weeksAhead } from '../parts/ahead-read.js'
import { clientOf, nameOf } from '../parts/crm-read.js'
import { titleOfPlan } from '../parts/repeat-read.js'
import { colourOf } from '../parts/time-colour.js'
import { shortDay } from '../parts/time-days.js'
import { hours } from '../parts/time-words.js'
import { barList, columnChart, figureRow } from '../shell/charts.js'
import { button, h } from '../shell/dom.js'
import { openForm } from '../shell/forms.js'
import { createList } from '../shell/listpage.js'
import { recordField } from '../shell/pieces.js'
import { cashOf } from './bill-make.js'
import { dateWords, daySmart, markOf, pathOf } from './common.js'
import { newProject } from './make.js'
import { shortCash } from './money-words.js'
import { overviewPage } from './overview.js'
import { openRepeat } from './repeat.js'
import { budgetSmart, count, todayOf, weekStartOf } from './time-common.js'

const NEAR = 4 // weeks that are added up above the drawing
const SOON = 3 // and months
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** Whole hours: what is planned is known no better than that. */
const long = (minutes) => (minutes > 0 && minutes < 30 ? 'under 1 h' : Math.round(minutes / 60) + ' h')
const monthName = (id, today) => MONTH_NAMES[Number(id.slice(5)) - 1] + (id.slice(0, 4) === today.slice(0, 4) ? '' : ' ' + id.slice(0, 4))
const weekWords = (week) => shortDay(week.first) + ' to ' + shortDay(week.last)
/** Hours of a week: like those something may take, and none at all. */
const weekSmart = (ctx) => {
  const smart = budgetSmart(ctx)
  return { ...smart, placeholder: '40h', read: (text) => (/^0+ ?h?$/i.test(text.trim()) ? { value: 0 } : smart.read(text)), show: (minutes) => (minutes ? smart.show(minutes) : '0 h') }
}

/** When the work on a project is to be done, and how long it may take. */
export function planIt(ctx, id) {
  const { store } = ctx
  const v = (field) => store.value(store.get(id), field)
  openForm(ctx, {
    test: 'plan-work', title: 'Plan ' + nameOf(store, store.get(id)), submit: 'Plan it',
    intro: 'Its hours are spread evenly over the working days until then, so you see how full your weeks are and when the money should come.',
    fields: [
      { id: 'due', label: 'When is it to be finished?', kind: 'smart', value: v('due'), required: 'Say which day.', ...daySmart(ctx) },
      { id: 'budget', label: 'How long may it take in all?', kind: 'smart', value: v('budget'), ...budgetSmart(ctx) },
      { id: 'start', label: 'When does it begin?', kind: 'smart', value: v('start'), more: true, ...daySmart(ctx) },
    ],
    run({ start, due, budget }) {
      const [first, last] = start && start > due ? [due, start] : [start, due] // the two days the wrong way round
      planWork(store, id, { start: first || null, due: last, budget: budget || null })
      ctx.sayUndo('To be finished by ' + dateWords(last, todayOf(ctx)), 'project')
    },
  })
}
/** The two days of a project, where the rest of it is changed. → [{ el, paint() }] */
export const planFields = (ctx, id) => [
  recordField(ctx, { id, field: 'start', label: 'Begins', test: 'project-start', placeholder: 'Now', ...daySmart(ctx) }),
  recordField(ctx, { id, field: 'due', label: 'Finish by', test: 'project-due', ...daySmart(ctx) }),
]

/** How many hours a week somebody works for clients. */
function sayHours(ctx) {
  const { store } = ctx
  openForm(ctx, {
    test: 'week-hours', title: 'Your hours', submit: 'Keep it',
    intro: 'How many hours a week do you work for clients? A week with less, such as a holiday, is changed by a press on it.',
    fields: [{ id: 'minutes', label: 'Hours a week', kind: 'smart', value: store.value(store.get('ws'), 'weekMinutes'), required: 'Say how many hours.', ...budgetSmart(ctx) }],
    run({ minutes }) {
      store.tx('Change your hours', (t) => t.update('ws', { weekMinutes: minutes }))
      ctx.sayUndo('A week has ' + hours(minutes * 60) + ' h', 'ahead')
    },
  })
}

export function mountAhead(ctx) {
  const { store } = ctx
  const cash = cashOf(ctx)
  let work = { weeks: [], plans: [] }
  let money = { months: [], more: null, loose: [], slip: 0, others: 0 }
  const today = () => todayOf(ctx)
  const nameIn = (id) => (id && store.get(id) ? nameOf(store, store.get(id)) : '')

  /** What a week holds, and other hours for it. */
  function openWeek(first) {
    const start = weekStartOf(ctx)
    const week = work.weeks.find((one) => one.first === first)
    const usual = store.value(store.get('ws'), 'weekMinutes')
    const parts = barList('week-parts')
    parts.paint([...week.parts.map((one) => ({ id: one.project.id, label: nameOf(store, one.project), words: long(one.minutes) + (one.lead ? ' if it comes' : ''), value: one.minutes, colour: colourOf(store, one.project) })), ...(week.done > 0 ? [{ id: 'done', label: 'Worked already', words: long(week.done), value: week.done, colour: null }] : [])])
    openForm(ctx, {
      test: 'ahead-week', title: weekWords(week), submit: 'Keep it',
      intro: week.parts.length ? null : week.done > 0 ? 'No more work is planned for this week.' : 'No work is planned for this week.',
      fields: [
        { id: 'parts', kind: 'own', el: parts.el },
        { id: 'minutes', label: 'Hours you have in this week', kind: 'smart', value: hoursOf(store, first, start).minutes, placeholder: '0 for a week off', ...weekSmart(ctx) },
      ],
      run({ minutes }) {
        const now = hoursOf(store, first, start)
        if (minutes === now.minutes) return
        setWeek(store, first, start, minutes === usual ? null : minutes)
        ctx.sayUndo(minutes === null || minutes === usual ? 'It is a week as usual' : minutes === 0 ? 'A week off' : 'This week has ' + hours(minutes * 60) + ' h', 'ahead')
      },
    })
  }

  // ---- the weeks ----
  const bars = barList('ahead-weeks')
  const ask = button('Say how many hours you have\u2026', { class: 'pf-btn', test: 'ahead-hours-first', icon: 'clock', onclick: () => sayHours(ctx) })
  const weekSays = h('p', { class: 'fl-dim', test: 'ahead-weeks-say' })
  const card = (test, title, words, ...kids) => h('section', { class: 'pf-card', test }, h('header', { class: 'fl-card-head' }, h('h2', null, title), h('span', { class: 'fl-dim' }, words)), kids)
  const weeksCard = card('ahead-load', 'How full the weeks are', 'the next eight', bars.el, weekSays, ask)
  function weekLine(week) {
    const all = week.done + week.sure
    const maybe = week.maybe > 0 ? ', leads ' + long(week.maybe) : ''
    if (week.has === null) return long(all) + maybe
    if (week.has === 0 && all < 1) return 'Off' + maybe
    return Math.round(all / 60) + ' of ' + long(week.has) + maybe
  }
  function paintWeeks() {
    const most = Math.max(1, ...work.weeks.map((week) => week.done + week.sure))
    bars.paint(work.weeks.map((week, i) => ({ id: week.id, label: i === 0 ? 'This week' : weekWords(week), words: weekLine(week), value: week.done + week.sure, of: week.has || most, late: week.has !== null && week.done + week.sure > week.has + 1, colour: 0, run: () => openWeek(week.first) })))
    const said = store.value(store.get('ws'), 'weekMinutes') !== null
    ask.hidden = said || ctx.frozen()
    const none = work.plans.filter((one) => !one.lead && !placed(one)).length
    weekSays.textContent = [none > 0 && count(none, 'project is', 'projects are') + ' not in here, because nobody said until when or how long.', work.weeks.some((one) => one.maybe > 0) && 'Leads are what comes on top if they are won.', said && 'Press a week to see what is in it, or to take time off.'].filter(Boolean).join(' ')
    weekSays.hidden = !weekSays.textContent
  }
  const placed = (plan) => ['retainer', 'done'].includes(plan.how) || (plan.first !== null && plan.left !== null)

  // ---- the months ----
  const chart = columnChart({ test: 'ahead-months', label: 'What money should come, by month', tick: shortCash(ctx) })
  const moneySays = h('p', { class: 'fl-dim', test: 'ahead-money-say' })
  const moneyCard = card('ahead-money', 'What money to expect', 'by the month it should come', chart.el, moneySays)
  /** To the rows of a month, further down. */
  function showMonth(id) {
    const group = sums.el.querySelector('[data-group="' + id + '"]')
    const row = group && group.querySelector('.pf-item-main')
    if (!row) return
    group.scrollIntoView({ block: 'start' })
    row.focus({ preventScroll: true })
  }
  function paintMoney() {
    const leads = money.months.some((one) => one.leads > 0)
    const sets = [{ name: 'Billed', colour: 0 }, { name: 'Not billed yet', colour: 3 }, ...(leads ? [{ name: 'If leads come', colour: 5 }] : [])]
    const first = money.months.find((one) => one.list.length) || money.months[0]
    chart.paint({ sets, rest: first.id, marks: money.months.map((one) => {
      const values = [one.billed, one.coming, ...(leads ? [one.leads] : [])]
      return { id: one.id, short: MONTH_NAMES[Number(one.id.slice(5)) - 1].slice(0, 3), name: monthName(one.id, today()), values, words: values.map(cash), run: one.list.length ? () => showMonth(one.id) : null }
    }) })
    moneySays.textContent = [
      money.slip > 0 && 'Clients usually pay ' + count(money.slip, 'day', 'days') + ' after the last day: that is counted in.',
      'What is not billed yet is before tax.',
      money.loose.length > 0 && cash(money.loose.reduce((sum, one) => sum + one.cents, 0)) + ' more ' + 'has no day yet.',
      money.others > 0 && count(money.others, 'invoice', 'invoices') + ' in another currency ' + (money.others === 1 ? 'is' : 'are') + ' not in here.',
    ].filter(Boolean).join(' ')
  }

  // ---- the figures ----
  const figures = figureRow('ahead-figures')
  function paintFigures() {
    const near = work.weeks.slice(0, NEAR)
    const has = near.every((one) => one.has !== null)
    const planned = near.reduce((sum, one) => sum + one.sure, 0)
    const free = near.reduce((sum, one) => sum + (freeIn(one) || 0), 0)
    const room = has && work.weeks.find((one) => one.has > 0 && freeIn(one) >= one.has / 4)
    const soon = money.months.slice(0, SOON)
    const sum = (field) => soon.reduce((cents, one) => cents + one[field], 0)
    figures.paint([
      has ? { id: 'free', label: 'Free in four weeks', value: free < 0 ? 'None' : long(free), line: free < 0 ? long(-free) + ' more than you have' : long(planned) + ' of work planned', tone: free < 0 ? 'bad' : null } : { id: 'planned', label: 'Planned in four weeks', value: long(planned), line: 'say how many hours you have, to see what is free' },
      ...(has ? [{ id: 'room', label: 'Room for something new', value: !room ? 'Not soon' : room === work.weeks[0] ? 'This week' : shortDay(room.first), line: !room ? 'the next eight weeks are full' : long(freeIn(room)) + ' free ' + (room === work.weeks[0] ? 'in it' : 'in that week') }] : []),
      { id: 'money', label: 'Should come by ' + shortDay(soon[SOON - 1].last), value: cash(sum('billed') + sum('coming')), line: sum('leads') > 0 ? cash(sum('leads')) + ' more if leads come' : cash(sum('billed')) + ' of it is billed' },
    ])
  }

  // ---- where it comes from ----
  function workRow(plan) {
    const { project, left, lead } = plan
    const client = clientOf(store, project)
    const day = plan.due ? dateWords(plan.due, today()) : plan.how === 'pace' ? 'about ' + dateWords(plan.last, today()) : plan.how === 'retainer' ? 'comes again' : ''
    const ready = placed(plan)
    const weeks = plan.first && left ? Math.max(1, Math.ceil((Date.parse(plan.last) - Date.parse(plan.first)) / 6048e5)) : 0
    return {
      id: project.id, title: nameOf(store, project), line: client ? nameOf(store, client) : '', mark: markOf(ctx, project), path: pathOf(project),
      cells: { left: plan.how === 'retainer' ? 'a retainer' : left === null ? '' : left === 0 ? { text: 'none', tone: 'warn' } : long(left), by: { text: day, tone: plan.late ? 'bad' : 'plain' }, week: weeks ? long(left / weeks) : '' },
      by: { left, by: plan.due || plan.last, week: weeks ? left / weeks : null },
      state: plan.late && !lead ? { word: 'Past its day', tone: 'bad' } : !ready ? { word: 'Not planned', tone: 'warn' } : lead ? { word: 'If it comes', tone: 'info' } : plan.how === 'done' ? { word: 'Hours used up', tone: 'warn' } : { word: 'Planned', tone: 'good' },
      act: plan.how === 'retainer' ? null : { label: ready ? 'Change' : 'Plan it', run: () => planIt(ctx, project.id) },
    }
  }
  const WHY = { invoice: (one) => 'Invoice ' + one.serial + ', to be paid by ' + dateWords(one.due, today()), draft: () => 'An invoice that is not given out yet', bill: () => 'Could be billed today', price: () => 'The rest of the price, when it is finished', hours: (one) => (one.minutes ? long(one.minutes) + ' that are planned' : 'Hours that are not planned yet'), repeat: (one) => 'Repeats, next on ' + dateWords(one.due, today()), lead: (one) => (one.sure ? 'If they accept the quote' : 'A guess, if the lead comes') }
  function moneyRow(one) {
    const project = one.project && store.get(one.project)
    const plan = one.kind === 'repeat' ? store.get(one.id) : null
    const title = plan ? titleOfPlan(store, plan) : project ? nameOf(store, project) : one.name || nameIn(one.client) || 'No client'
    const loose = one.day === null
    return {
      id: one.kind + one.id + (one.day || ''), title, line: [nameIn(one.client) !== title && nameIn(one.client), WHY[one.kind](one)].filter(Boolean).join(' \u00b7 '), mark: markOf(ctx, project || null, title),
      cells: { by: loose ? '' : dateWords(one.day, today()) }, by: { by: one.day, amount: one.cents }, amount: (one.kind === 'lead' && !one.sure ? '~' : '') + cash(one.cents),
      state: one.kind === 'invoice' ? { word: one.due < today() ? 'Late' : 'Billed', tone: one.due < today() ? 'bad' : 'good' } : one.kind === 'lead' ? { word: 'If it comes', tone: 'info' } : { word: 'Not billed', tone: 'plain' },
      ...(plan ? { open: () => openRepeat(ctx, one.id) } : { path: one.kind === 'invoice' || one.kind === 'draft' ? 'document/' + one.id : project ? pathOf(project) : 'finance/invoices' }),
      act: loose && project ? { label: 'Plan it', run: () => planIt(ctx, project.id) } : null,
    }
  }
  const groupSum = (one) => [one.billed + one.coming > 0 && cash(one.billed + one.coming), one.leads > 0 && cash(one.leads) + ' if leads come'].filter(Boolean).join(', ')
  const byDay = (a, b) => ((a.due || a.last || '9999') < (b.due || b.last || '9999') ? -1 : 1)
  const works = createList(ctx, {
    test: 'ahead-work',
    columns: [{ id: 'title', label: 'Project' }, { id: 'state', label: 'State' }, { id: 'left', label: 'Hours left', down: true, before: 'left' }, { id: 'week', label: 'In a week', down: true, wide: true }, { id: 'by', label: 'Finished by', before: 'by' }],
    read() {
      const plans = work.plans.slice().sort(byDay)
      return { groups: [
        { id: 'none', title: 'Not planned yet', rows: plans.filter((one) => !one.lead && !placed(one)).map(workRow) },
        { id: 'open', title: 'Planned', rows: plans.filter((one) => !one.lead && placed(one)).map(workRow) },
        { id: 'leads', title: 'If the leads come', rows: plans.filter((one) => one.lead).map(workRow) },
      ] }
    },
    empty: () => ({ title: 'No project is open', text: 'What you could take on is in the hours above.', actions: [{ label: 'New project', icon: 'plus', test: 'ahead-new', run: () => newProject(ctx) }] }),
  })
  const sums = createList(ctx, {
    test: 'ahead-sums',
    columns: [{ id: 'title', label: 'From', sorts: false }, { id: 'state', label: 'State', sorts: false }, { id: 'by', label: 'Expected', sorts: false }, { id: 'amount', label: 'Amount', sorts: false }],
    read() {
      const of = (one, title) => ({ id: one.id, title, sum: groupSum(one), rows: one.list.map(moneyRow) })
      return { groups: [...money.months.map((one) => of(one, monthName(one.id, today()))), ...(money.more ? [of(money.more, 'Later')] : []), { id: 'loose', title: 'No day yet', rows: money.loose.map(moneyRow) }] }
    },
    empty: () => ({ title: 'No money is on its way', text: 'Invoices that are open, work that is not billed yet and projects with a price stand here by month.' }),
  })
  const section = (test, title, list) => h('section', { class: 'fl-ahead-list', test }, h('h2', { class: 'fl-ahead-title', tabindex: '-1' }, title), list.el)
  const theWork = section('ahead-the-work', 'Where the hours come from', works)
  const theMoney = section('ahead-the-money', 'Where the money comes from', sums)
  const none = createList(ctx, {
    test: 'ahead-none',
    read: () => ({ groups: [] }),
    empty: () => ({ title: 'See what is coming', text: 'Once you have projects, you see here how full your weeks are, whether you can take something on, and what money to expect in which month.', actions: [{ label: 'New project', icon: 'plus', test: 'ahead-first', run: () => newProject(ctx) }] }),
  })
  const cards = h('div', { class: 'fl-over', 'data-even': 'true' }, weeksCard, moneyCard)
  const any = () => work.plans.length > 0 || work.weeks.some((one) => one.done > 0) || money.months.some((one) => one.list.length > 0) || !!money.more

  function lead() {
    const full = work.weeks.slice(0, NEAR).filter((one) => one.has !== null && freeIn(one) < 0).length
    const late = work.plans.filter((one) => one.late && !one.lead && one.how !== 'done').length
    return [
      full && (full === NEAR ? 'Each of the next four weeks holds' : count(full, 'week', 'weeks') + ' of the next four ' + (full === 1 ? 'holds' : 'hold')) + ' more work than you have hours for.',
      late && count(late, 'project is', 'projects are') + ' past the day ' + (late === 1 ? 'it was' : 'they were') + ' to be finished.',
    ].filter(Boolean).join(' ') || 'Whether you can take something on, and when money should come.'
  }
  const { el, head } = overviewPage(ctx, {
    head: { test: 'ahead', title: 'Ahead', others: [{ label: 'Your hours', icon: 'clock', test: 'ahead-hours', when: any, run: () => sayHours(ctx) }] },
    parts: [figures.el, cards, theWork, theMoney, none.el],
  })
  return {
    el,
    paint() {
      work = weeksAhead(store, today(), weekStartOf(ctx), ctx.now())
      money = moneyAhead(store, today(), weekStartOf(ctx), MONTHS)
      const bare = !any()
      none.el.hidden = !bare
      for (const one of [figures.el, cards, theWork, theMoney]) one.hidden = bare
      head.paint(bare ? '' : lead())
      if (bare) return void none.paint()
      paintFigures()
      paintWeeks()
      paintMoney()
      works.paint()
      sums.paint()
    },
  }
}
