// A project as a document for somebody else (docs/app/DESIGN.md, "Export"). Pure. It holds what was chosen and nothing
// more: each part is made only when it is asked for, and what is private by its nature is off until somebody ticks it.
// The result has the form of a paper (paper-copy.js), so the preview, the print and the PDF are those of the quotes.
import { billState, invoicesOn, shareOf } from './bill-read.js'
import { boardName, boardsIn } from './board-home.js'
import { activitiesOf, clientOf, contactOf, isOpenFollowUp, nameOf, timeOf } from './crm-read.js'
import { businessName } from './paper-copy.js'
import { paperDay, paperHours, paperMoney } from './paper-words.js'
import { dayOf } from './time-count.js'
import { doneWords, entriesOf } from './time-report.js'

const has = (x) => x !== null && x !== undefined
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const KINDS = { note: 'Note', call: 'Call', meeting: 'Meeting', 'follow-up': 'Follow-up' }

/** What a report has when nobody chose anything: what was done and how long it took, and no amount. */
export const USUAL = Object.freeze({ asked: false, tasks: false, cards: true, time: 'task', unbillable: false, amounts: false, expenses: false, invoices: false, notes: false, first: null, last: null })

/** All there is to choose from, within the days. */
function read(store, projectId, { first, last }, now) {
  const project = store.get(projectId)
  const v = (rec, field) => store.value(rec, field)
  const within = (day) => (!first && !last) || (!!day && (!first || day >= first) && (!last || day <= last))
  const entries = entriesOf(store, { project: projectId, first, last }, now).filter((one) => !one.running && one.seconds > 0)
  return {
    project, asked: (v(project, 'asked') || '').trim(),
    tasks: store.children(projectId, 'task').filter((rec) => v(rec, 'archived') !== true),
    cards: boardsIn(store, { project: projectId }).flatMap((board) => store.children(board.id, 'list').filter((list) => v(list, 'archived') !== true)
      .map((list) => ({ board, list, cards: store.children(list.id, 'card').filter((card) => v(card, 'archived') !== true && v(card, 'template') !== true) }))).filter((one) => one.cards.length > 0),
    entries: entries.filter((one) => one.billable), others: entries.filter((one) => !one.billable),
    expenses: store.list('expense', { where: { project: projectId } }).filter((rec) => v(rec, 'billable') === true && within(v(rec, 'day'))).sort((a, b) => byText(v(a, 'day') || '', v(b, 'day') || '') || byText(a.id, b.id)),
    invoices: invoicesOn(store, projectId).sent.filter((one) => within(one.day)).sort((a, b) => byText(a.day, b.day)),
    notes: activitiesOf(store, { type: 'project', id: projectId }).filter((rec) => !isOpenFollowUp(store, rec) && within(dayOf(timeOf(store, rec)))).sort((a, b) => timeOf(store, a) - timeOf(store, b)),
  }
}

/** How much there is of each part, so that only what is there is offered: { asked, tasks, cards, entries, unbillable (seconds), expenses, invoices, notes }. */
export function partsOf(store, projectId, days, now) {
  const all = read(store, projectId, days, now)
  return {
    asked: all.asked !== '', tasks: all.tasks.length, cards: all.cards.reduce((sum, one) => sum + one.cards.length, 0), entries: all.entries.length + all.others.length,
    unbillable: all.others.reduce((sum, one) => sum + one.seconds, 0), expenses: all.expenses.length, invoices: all.invoices.length, notes: all.notes.length,
  }
}

/** `chosen`: as USUAL, days both included. → { size, to: { name }, paper }, to be laid out as any paper; `paper.blocks` is empty when nothing is chosen */
export function reportOf(store, projectId, chosen, { today, now }) {
  const want = { ...USUAL, ...chosen }
  const all = read(store, projectId, want, now)
  const v = (rec, field) => store.value(rec, field)
  const ws = store.get('ws')
  const currency = v(ws, 'currency') || 'USD'
  const cash = (cents, other = currency) => paperMoney(cents, other)
  const long = (seconds) => paperHours(Math.round(seconds / 60))
  const client = clientOf(store, all.project)
  const contact = contactOf(store, all.project)
  const blocks = []
  const entries = want.time === 'none' ? [] : [...all.entries, ...(want.unbillable ? all.others : [])].sort((a, b) => byText(a.day || '', b.day || '') || byText(a.start || '', b.start || '') || byText(a.id, b.id))
  const hoursToo = entries.length > 0
  const moneyToo = (want.amounts && entries.some((one) => one.worth)) || (want.expenses && all.expenses.length > 0) || (want.invoices && all.invoices.length > 0)
  const sumsOnly = hoursToo && moneyToo ? { names: ['', 'Amount'] } : {} // a table without hours does not speak of them
  const cells = (hours, money) => [...(hoursToo ? [hours] : []), ...(moneyToo ? [money] : [])]
  const part = (title, some) => {
    if (some.length > 0) blocks.push({ kind: 'heading', text: title }, ...some)
  }

  if (want.asked && all.asked) part('What was asked for', [{ kind: 'text', text: all.asked }])
  if (want.tasks) part('Tasks', all.tasks.length ? [{ kind: 'text', text: all.tasks.map((rec) => '- ' + nameOf(store, rec)).join('\n') }] : [])
  if (want.cards) {
    const boards = new Set(all.cards.map((one) => one.board.id))
    const line = (card) => '- ' + String(v(card, 'title') || 'Untitled card').replace(/\s+/g, ' ') + (v(card, 'done') === true ? ' (done)' : has(v(card, 'due')) ? ', due ' + paperDay(v(card, 'due').slice(0, 10)) : '')
    part('Where the work stands', all.cards.map(({ board, list, cards }) => ({ kind: 'text', text: '# ' + (boards.size > 1 ? boardName(store, board) + ': ' : '') + (v(list, 'name') || 'List') + '\n' + cards.map(line).join('\n') })))
  }
  if (entries.length > 0) {
    const worth = (some) => (want.amounts && some.some((one) => one.worth) ? cash(some.reduce((sum, one) => sum + (one.worth || 0), 0)) : '')
    const sum = (some) => some.reduce((seconds, one) => seconds + one.seconds, 0)
    const items = []
    const total = worth(entries)
    const names = moneyToo && !total ? { names: ['Hours', ''] } : {}
    if (want.time === 'entry') {
      for (const one of entries) items.push({ kind: 'item', text: doneWords(one) || one.taskName || 'Work', detail: [one.day && paperDay(one.day), doneWords(one) && one.taskName, !one.billable && 'not billed'].filter(Boolean).join(' \u00b7 '), cells: cells(long(one.seconds), worth([one])), ...names })
    } else {
      const tasks = new Map()
      for (const one of entries) tasks.set(one.taskName, [...(tasks.get(one.taskName) || []), one])
      for (const [name, some] of Array.from(tasks).sort((a, b) => (a[0] === '') - (b[0] === '') || byText(a[0].toLowerCase(), b[0].toLowerCase()))) {
        const free = sum(some.filter((one) => !one.billable))
        items.push({ kind: 'item', text: name || (tasks.size > 1 ? 'Other work' : 'Work'), detail: free ? long(free) + ' of it not billed' : '', cells: cells(long(sum(some)), worth(some)), ...names })
      }
    }
    part('Time', [...items, { kind: 'totals', rows: [{ label: 'Total hours', value: long(sum(entries)), strong: true }, ...(total ? [{ label: 'Total', value: total, strong: true }] : [])] }])
  }
  if (want.expenses && all.expenses.length > 0) {
    part('Expenses', [
      ...all.expenses.map((rec) => ({ kind: 'item', text: v(rec, 'text') || v(rec, 'payee') || v(rec, 'category') || 'Expense', detail: [v(rec, 'day') && paperDay(v(rec, 'day')), v(rec, 'text') && v(rec, 'payee')].filter(Boolean).join(' \u00b7 '), cells: cells('', cash(v(rec, 'amount') || 0)), ...sumsOnly })),
      { kind: 'totals', rows: [{ label: 'Total expenses', value: cash(all.expenses.reduce((sum, rec) => sum + (v(rec, 'amount') || 0), 0)), strong: true }] },
    ])
  }
  if (want.invoices) {
    part('Invoices', all.invoices.map((one) => {
      const state = billState(one, today).now
      const { mine, whole } = shareOf(store, one, projectId)
      const words = { open: 'to be paid by ' + paperDay(one.due), part: cash(one.paid, one.currency) + ' paid', late: 'was to be paid by ' + paperDay(one.due), paid: 'paid', over: 'paid', back: 'taken back' }[state]
      return { kind: 'item', text: 'Invoice ' + (one.serial || 'without a number'), detail: [paperDay(one.day), words, !whole && 'this project\u2019s part, before tax'].filter(Boolean).join(' \u00b7 '), cells: cells('', cash(whole ? one.billed - one.credited : mine, one.currency)), ...sumsOnly }
    }))
  }
  if (want.notes) {
    part('Notes', all.notes.map((rec) => ({ kind: 'text', text: '# ' + KINDS[v(rec, 'kind')] + ', ' + paperDay(dayOf(timeOf(store, rec))) + '\n' + (v(rec, 'text') || '') })))
  }

  const name = businessName(store)
  const fixed = v(all.project, 'billing') === 'fixed'
  const [rate, price] = [v(all.project, 'rate'), v(all.project, 'price')]
  const days = [want.first, want.last]
  return {
    size: v(ws, 'paperSize') || 'letter',
    to: { name: nameOf(store, client) },
    paper: {
      title: 'Project report', mark: null,
      from: { name, lines: [[v(ws, 'email'), v(ws, 'phone')].filter(Boolean).join(' \u00b7 '), v(ws, 'website')].filter(Boolean) },
      to: { label: client ? 'For' : '', name: nameOf(store, client), lines: [contact && nameOf(store, contact) !== nameOf(store, client) ? nameOf(store, contact) : ''].filter(Boolean) },
      facts: [
        ['Date', paperDay(today)],
        days.some(Boolean) && ['Days', days[0] === days[1] ? paperDay(days[0]) : days[0] && days[1] ? paperDay(days[0]) + ' to ' + paperDay(days[1]) : days[0] ? 'since ' + paperDay(days[0]) : 'until ' + paperDay(days[1])],
        want.amounts && (fixed ? has(price) && ['Fixed price', cash(price)] : has(rate) && ['Rate', cash(rate) + ' an hour']),
      ].filter(Boolean),
      subject: nameOf(store, all.project),
      columns: [...(hoursToo ? ['Hours'] : []), ...(moneyToo ? ['Amount'] : [])],
      blocks,
      foot: [name, 'Project report', nameOf(store, all.project)].filter(Boolean).join(' \u00b7 '),
    },
  }
}

/** The same as text, for an email or a chat. */
export function reportText({ paper }) {
  const out = [paper.title + ': ' + paper.subject, ...[paper.to.name && 'For ' + paper.to.name, paper.from.name && 'From ' + paper.from.name].filter(Boolean), ...paper.facts.map(([label, value]) => label + ': ' + value)]
  for (const block of paper.blocks) {
    if (block.kind === 'heading') out.push('', block.text.toUpperCase())
    else if (block.kind === 'text') out.push(...block.text.split('\n').map((line) => line.replace(/^#+\s+(.*)$/, '$1:')))
    else if (block.kind === 'item') out.push('- ' + [block.text + (block.detail ? ' (' + block.detail + ')' : ''), ...block.cells.filter(Boolean)].join(', '))
    else if (block.kind === 'totals') out.push(...block.rows.map((row) => row.label + ': ' + row.value))
  }
  return out.join('\n') + '\n'
}
