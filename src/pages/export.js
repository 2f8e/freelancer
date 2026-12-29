// What is handed to somebody else (docs/app/DESIGN.md, "Export"): lists as spreadsheets, a project as a document, the
// data as JSON. The button stands on the page it concerns; Settings, "Export" has them all in one place.
import { APP_VERSION } from '../core/version.js'
import { APP } from '../parts/app.js'
import { boardName, boardsIn } from '../parts/board-home.js'
import { bookOf } from '../parts/bill-read.js'
import { clientOf, nameOf, projectsIn } from '../parts/crm-read.js'
import { dataJson } from '../parts/data-json.js'
import { cardsCsv, clientsCsv, expensesCsv, invoicesCsv, projectsCsv, quotesCsv } from '../parts/lists-csv.js'
import { orphanVersions } from '../parts/paper-read.js'
import { partsOf, reportOf, reportText, USUAL } from '../parts/project-report.js'
import { movements, moneyCsv } from '../parts/spend-read.js'
import { addDays, monthOf, roughSpan, weekOf } from '../parts/time-days.js'
import { csvOf, entriesOf } from '../parts/time-report.js'
import { hours } from '../parts/time-words.js'
import { withPick } from '../shell/calendar.js'
import { button, fill, h } from '../shell/dom.js'
import { openFields } from '../shell/forms.js'
import { pickButton } from '../shell/picker.js'
import { menuItem } from '../shell/popover.js'
import { WORKSPACE, quiet } from '../shell/settingspages.js'
import { drawSheets, largerButton, printOnce, savePdf } from './paper-out.js'
import { count, currencyOf, monthSmart, todayOf, weekStartOf } from './time-common.js'

// ---- lists as spreadsheets ----

/** What each list is called, one of it and many, and how it is made from its records. */
const LISTS = {
  clients: { name: 'Clients', one: 'client', many: 'clients', make: (ctx, list) => clientsCsv(ctx.store, list) },
  projects: { name: 'Projects', one: 'project', many: 'projects', make: (ctx, list) => projectsCsv(ctx.store, list) },
  quotes: { name: 'Quotes', one: 'quote', many: 'quotes', make: (ctx, list) => quotesCsv(ctx.store, list, todayOf(ctx)) },
  invoices: { name: 'Invoices', one: 'invoice or credit note', many: 'invoices and credit notes', make: (ctx) => invoicesCsv(ctx.store, todayOf(ctx)) },
  expenses: { name: 'Expenses', one: 'expense', many: 'expenses', make: (ctx, list) => expensesCsv(ctx.store, list) },
  cards: { name: 'Cards', one: 'card', many: 'cards', make: (ctx, list) => cardsCsv(ctx.store, list) },
  time: { name: 'Time', one: 'entry', many: 'entries', make: (ctx, list) => ({ csv: csvOf(list, currencyOf(ctx)), rows: list.filter((one) => !one.running).length }) },
  money: { name: 'Income and expenses', one: 'payment or expense', many: 'payments and expenses', make: (ctx, list) => ({ csv: moneyCsv(list), rows: list.length }) },
}
const saved = (ctx, name, words) => ctx.layers.toast('\u201c' + name + '\u201d is among your downloads' + (words ? ', with ' + words : '') + '.', { key: 'export' })

/** Save a list as a file. `name`: what it is a list of, when its own name does not say it. */
export function saveList(ctx, what, list, name = '') {
  const { name: own, one, many, make } = LISTS[what]
  ctx.act('Save a spreadsheet', () => {
    const { csv, rows } = make(ctx, list)
    saved(ctx, ctx.planfile.file.downloadText((name || own) + ' ' + todayOf(ctx) + '.csv', csv, 'text/csv'), count(rows, one, many))
  })
}
/** The button of a list page: what the list shows is what is saved. `name`: of the file; `when`: whether there is something. */
export const csvButton = (ctx, test, what, { name = '', when = (rows) => rows.length > 0 } = {}) => ({
  label: 'Spreadsheet', icon: 'download', test, always: true, when, run: (rows) => saveList(ctx, what, rows.map((row) => ctx.store.get(row.id)).filter(Boolean), name),
})
export const hasInvoices = (ctx) => bookOf(ctx.store).invoices.size > 0
export const saveCards = (ctx, board) => saveList(ctx, 'cards', [board], boardName(ctx.store, board))

// ---- a project as a document ----

const DAYS = [
  ['all', 'All time', () => [null, null]],
  ['week', 'This week', (today, first) => [weekOf(today, first)[0], weekOf(today, first)[6]]],
  ['lastweek', 'Last week', (today, first) => [weekOf(addDays(today, -7), first)[0], weekOf(addDays(today, -7), first)[6]]],
  ['month', 'This month', (today) => monthOf(today)],
  ['lastmonth', 'Last month', (today) => monthOf(today, -1)],
  ['other', 'Another month'],
]
const TIMES = [['task', 'By task'], ['entry', 'Every entry'], ['none', 'Leave out']]

/** One of a few, all in sight. → { el, paint(chosen) } */
function choice(test, label, options, pick) {
  const all = options.map(([id, words]) => h('button', { type: 'button', class: 'pf-seg-btn', test: test + '-' + id, onclick: () => pick(id) }, words))
  const el = h('div', { class: 'pf-field' }, h('span', { class: 'pf-field-label', 'aria-hidden': 'true' }, label), h('div', { class: 'pf-seg', role: 'group', 'aria-label': label, test }, all))
  return { el, paint: (chosen) => all.forEach((one, i) => one.setAttribute('aria-pressed', String(options[i][0] === chosen))) }
}

/**
 * The window that makes a document of a project. Everything in the document is seen below before it goes out. What was
 * ticked is not kept for the next time: what goes to one client is not what goes to another.
 */
export function openReport(ctx, projectId) {
  const { store } = ctx
  if (!store.get(projectId)) return
  let days = 'all'
  let month = monthOf(todayOf(ctx), -2)[0].slice(0, 7) // of 'other': a month, a year, or a day
  const want = { ...USUAL }
  const range = () => (days === 'other' ? roughSpan(month) : DAYS.find(([id]) => id === days)[2](todayOf(ctx), weekStartOf(ctx)))
  const chosen = () => {
    const [first, last] = range()
    return { ...want, first, last }
  }
  const now = () => reportOf(store, projectId, chosen(), { today: todayOf(ctx), now: ctx.now() })

  const period = choice('report-days', 'Days', DAYS, (id) => {
    days = id
    paint()
    if (id === 'other') when.select()
  })
  const smart = monthSmart(ctx)
  const wrong = h('span', { class: 'pf-field-wrong', test: 'report-when-wrong', role: 'alert', hidden: true })
  const said = (value) => {
    const got = value ? { value } : when.value.trim() ? smart.read(when.value) : { value: month }
    wrong.hidden = !got.problem
    wrong.textContent = got.problem || ''
    if (got.problem) return
    month = got.value
    when.value = smart.show(month)
    paint()
  }
  const when = h('input', { class: 'pf-input', test: 'report-when', type: 'text', autocomplete: 'off', placeholder: smart.placeholder, value: smart.show(month), onchange: () => said(null) })
  const other = h('label', { class: 'pf-field' }, h('span', { class: 'pf-field-label' }, 'Which month or year?'), withPick(when, smart.pick, { test: 'report-when', label: 'Which month or year?', value: () => month, put: said }).el, wrong)
  const time = choice('report-time', 'Time', TIMES, (id) => {
    want.time = id
    paint()
  })
  /** A tick for a part; it is there when the project has any of it. `said(parts)`: how much, at the end of its row. */
  const tick = (field, label, said, there) => {
    const input = h('input', { type: 'checkbox', test: 'report-' + field, onchange: () => {
      want[field] = input.checked
      paint()
    } })
    const much = h('span', { class: 'pf-check-amount' })
    const el = h('label', { class: 'pf-check' }, input, h('span', null, label), much)
    return { el, paint(parts) {
      el.hidden = !there(parts)
      input.checked = want[field]
      much.textContent = said(parts)
    } }
  }
  const ticks = [
    tick('cards', 'Cards, by where they stand', (parts) => String(parts.cards), (parts) => parts.cards > 0),
    tick('tasks', 'Names of the tasks', (parts) => String(parts.tasks), (parts) => parts.tasks > 0),
    tick('unbillable', 'Also time that is not billed', (parts) => hours(parts.unbillable) + ' h', (parts) => parts.unbillable > 0 && want.time !== 'none'),
    tick('amounts', 'Prices and what the time is worth', () => '', () => true),
    tick('expenses', 'Expenses they pay for', (parts) => String(parts.expenses), (parts) => parts.expenses > 0),
    tick('invoices', 'Invoices', (parts) => String(parts.invoices), (parts) => parts.invoices > 0),
    tick('asked', 'What they asked for', () => '', (parts) => parts.asked),
    tick('notes', 'Your notes, calls and meetings', (parts) => String(parts.notes), (parts) => parts.notes > 0),
  ]

  const run = (label, fn) => () => ctx.act(label, () => fn(now()))
  const pdf = button('Save as PDF', { class: 'pf-btn pf-primary', test: 'report-pdf', icon: 'download', onclick: run('Save as PDF', (copy) => saved(ctx, savePdf(ctx, copy, new Date(ctx.now()).toISOString()))) })
  const print = button('Print', { class: 'pf-btn', test: 'report-print-it', icon: 'print', onclick: run('Print', (copy) => printOnce(ctx, copy)) })
  const text = button('Copy as text', { class: 'pf-btn', test: 'report-copy', icon: 'copy', onclick: run('Copy as text', async (copy) => {
    try {
      await navigator.clipboard.writeText(reportText(copy))
    } catch (err) {
      throw new Error('the browser does not allow copying. Save it as a PDF instead.')
    }
    ctx.layers.toast('Copied. Paste it into an email or a chat.', { key: 'export' })
  }) })
  const says = h('p', { class: 'fl-dim', test: 'report-says', 'aria-live': 'polite' })
  const sheets = h('div', { class: 'fl-sheets', test: 'report-preview' })
  const larger = largerButton(sheets, 'report-larger')
  let drawn = ''
  function paint() {
    if (!store.get(projectId)) return
    const [first, last] = range()
    const parts = partsOf(store, projectId, { first, last }, ctx.now())
    period.paint(days)
    other.hidden = days !== 'other'
    time.el.hidden = parts.entries === 0
    time.paint(want.time)
    for (const one of ticks) one.paint(parts)
    const copy = now()
    const empty = copy.paper.blocks.length === 0
    for (const one of [pdf, print, text]) one.disabled = empty
    const words = empty ? 'There is nothing in it yet: choose other days, or tick what belongs in it.' : 'This is all that is in it. Nothing else of your workspace goes along.'
    if (says.textContent !== words) says.textContent = words
    const key = JSON.stringify(copy)
    if (key === drawn) return
    drawn = key
    fill(sheets, empty ? null : drawSheets(copy))
  }
  const el = h('div', { class: 'pf-stack' }, period.el, other, time.el, h('div', { class: 'fl-ticks', role: 'group', 'aria-label': 'What is in it' }, ticks.map((one) => one.el)), h('div', { class: 'fl-adds' }, pdf, print, text, larger), says, sheets)
  openFields(ctx, projectId, { test: 'report-window', title: 'Report on ' + nameOf(store, store.get(projectId)), size: 'wide', fields: [{ el, paint }] })
}

// ---- all of it in one place ----

/** What there is of each list: name of the button → [the list, what it is made from]. */
const everything = (ctx) => {
  const { store } = ctx
  return {
    clients: store.list('customer'),
    projects: projectsIn(store, 'lead', 'open', 'done', 'lost'),
    quotes: [...store.list('document').filter((doc) => store.value(doc, 'kind') === 'quote'), ...orphanVersions(store, 'quote')],
    invoices: hasInvoices(ctx) ? ['all'] : [],
    expenses: store.list('expense'),
    time: entriesOf(store, {}, ctx.now()).filter((one) => !one.running),
    money: movements(store),
  }
}

function exportPage(ctx, tools) {
  const { store, planfile } = ctx
  const lists = ['clients', 'projects', 'quotes', 'invoices', 'expenses', 'time', 'money'].map((what) => ({ what, el: button(LISTS[what].name, { class: 'pf-btn', test: 'export-' + what, icon: 'download', onclick: () => saveList(ctx, what, everything(ctx)[what]) }) }))
  const none = quiet('There is nothing to put into a spreadsheet yet.', 'export-none')
  const board = pickButton(ctx, {
    always: true, test: 'export-board', label: 'Cards of a board', placeholder: 'Search', text: () => 'Choose a board',
    options: () => boardsIn(store).map((rec) => ({ id: rec.id, label: boardName(store, rec) })),
    onPick: (value) => value && saveCards(ctx, store.get(value.id)),
  })
  board.el.classList.add('fl-set-more')
  const project = pickButton(ctx, {
    always: true, test: 'export-project', label: 'Project', placeholder: 'Search', text: () => 'Choose a project',
    options: () => projectsIn(store, 'open', 'lead', 'done', 'lost').map((rec) => ({ id: rec.id, label: nameOf(store, rec), line: nameOf(store, clientOf(store, rec)) })),
    onPick: (value) => value && tools.leave(() => openReport(ctx, value.id)),
  })
  const noProject = quiet('There is no project yet.', 'export-no-project')
  const data = button('All your data (JSON)', { class: 'pf-btn', test: 'export-json', icon: 'download', onclick: () => ctx.act('Save the data', () => {
    const { json, records, left } = dataJson(store, { at: new Date(ctx.now()).toISOString(), app: APP.name, version: APP_VERSION })
    const name = planfile.file.downloadText('Data ' + todayOf(ctx) + '.json', json, 'application/json')
    saved(ctx, name, count(records, 'record', 'records') + (left ? '. ' + count(left, 'record is', 'records are') + ' of a kind this version does not know, and not in it' : ''))
  }) })
  return {
    kids: [
      h('h4', { class: 'fl-set-head' }, 'Lists as spreadsheets'),
      quiet('A CSV file opens in Excel, Numbers and Google Sheets. It holds the whole list; the same button on a list\u2019s own page saves what its filters show. What you noted about clients, projects and cards is left out; time and payments keep the words written on them.'),
      h('div', { class: 'fl-adds' }, lists.map((one) => one.el)), none, board.el,
      h('h4', { class: 'fl-set-head' }, 'A project as a document'),
      quiet('What was done and how long it took, as a PDF, on paper or as text. You choose what is in it, and see it before it goes out.'),
      project.el, noProject,
      h('h4', { class: 'fl-set-head' }, 'Specs, quotes and invoices'),
      quiet('Each has \u201cSave as PDF\u201d on its own page, and on the row of an invoice under \u201cSee what they have\u201d.'),
      h('h4', { class: 'fl-set-head' }, 'All your data'),
      quiet('For another program: every record with all its fields, your notes and rates among them. To go on working on another computer, use File\u2026, \u201cDownload a copy\u201d instead. Whoever gets either of them can read everything.'),
      h('div', { class: 'fl-adds' }, data),
    ],
    draw() {
      const all = everything(ctx)
      for (const { what, el } of lists) el.hidden = all[what].length === 0
      none.hidden = lists.some(({ el }) => !el.hidden)
      board.el.hidden = boardsIn(store).length === 0
      project.el.hidden = projectsIn(store, 'open', 'lead', 'done', 'lost').length === 0
      noProject.hidden = !project.el.hidden
      board.paint()
      project.paint()
    },
  }
}
export const EXPORT_TAB = { id: 'export', group: WORKSPACE, label: 'Export', icon: 'download', words: 'csv spreadsheet excel json pdf data report download everything', note: 'To hand something to somebody else: it holds what you choose and nothing more.', page: exportPage }

/** The row in the "⋯" menu, above "File…". */
export function mountExport(ctx) {
  ctx.menu.push((close) => menuItem('Export\u2026', () => {
    close(true)
    ctx.hooks.openSettings('export')
  }, { test: 'menu-export', icon: 'download' }))
}
