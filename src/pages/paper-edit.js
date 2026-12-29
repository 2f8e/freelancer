// The side of a paper somebody writes on: for whom, how it is priced, and its blocks. Everything is saved as it is typed
// and shows beside it as the client will see it. Nothing here is a window: what a paper says stands on one page.
import { addLine, moveLine, removeLine, setWay } from '../parts/paper-actions.js'
import { renewExpense, renewTimes } from '../parts/bill-actions.js'
import { expenseOn, timeOn, unbilled, worthBilling } from '../parts/bill-read.js'
import { byHour, dueOf, itemOf, numbered, timesOf, totalsOf, validUntil } from '../parts/paper-copy.js'
import { isHourly, itemsOf, linesOf } from '../parts/paper-read.js'
import { paperHours, quantityWords, readQuantity } from '../parts/paper-words.js'
import { amount } from '../parts/time-words.js'
import { button, h } from '../shell/dom.js'
import { notice, recordCheck, recordField } from '../shell/pieces.js'
import { createRows, keepPlace } from '../shell/rows.js'
import { billIt, openLineTime } from './bill-make.js'
import { daySmart } from './common.js'
import { openExpense } from './spend.js'
import { mountPeople } from './people.js'
import { fromList, keepIt } from './saved.js'
import { rateSmart } from './paper-make.js'
import { budgetSmart, count, currencyOf, moneySmart, todayOf } from './time-common.js'

/** What to write below the headings a spec begins with. */
const HINTS = {
  Goal: 'What should be different when it is done?',
  'Not included': 'What somebody might expect, and does not get: hosting, texts, photos\u2026',
  'What I need from you': 'Texts, access, somebody who decides\u2026',
  When: 'When it begins, when it is done, and what that depends on.',
}

/** `placed`: where each line stands now, by id: { first, last, above }, above being the heading over it. */
function blockRow(ctx, line, hourly, placed) {
  const { store } = ctx
  const id = () => line.id
  const role = store.value(line, 'role')
  const what = role === 'item' ? 'item' : role
  const field = (name, label, more) => recordField(ctx, { id, field: name, label, what, test: 'line-' + name, ...more })
  const cash = (cents) => amount(cents, currencyOf(ctx))
  const tool = (label, glyph, test, run) => button('', { class: 'pf-icon-btn', test, icon: glyph, label, onclick: () => run() })
  const up = tool('Move up', 'up', 'line-up', () => shift(-1))
  const down = tool('Move down', 'down', 'line-down', () => shift(1))
  const shift = (by) => ctx.act('Move', () => {
    moveLine(store, line.id, by)
  })
  const gone = tool('Delete ' + what, 'trash', 'line-delete', () => ctx.act('Delete', () => {
    removeLine(store, line.id)
    ctx.sayUndo((role === 'item' ? 'Item' : role === 'heading' ? 'Heading' : 'Text') + ' deleted', 'paper')
  }))
  const keep = role !== 'heading' && tool('Keep it for other papers', 'star', 'line-keep', () => keepIt(ctx, line.id))
  const tools = h('div', { class: 'fl-line-tools' }, h('span', { class: 'fl-line-kind', 'aria-hidden': 'true' }, role === 'item' ? 'Item' : role === 'heading' ? 'Heading' : 'Text'), keep, up, down, gone)
  const doc = () => store.get(line.document)
  const kind = store.value(doc(), 'kind')
  const bill = numbered(kind)
  const quote = kind === 'quote' || bill // it has prices
  if (bill) hourly = byHour(store, doc(), line)

  if (role !== 'item') {
    const text = field('text', role === 'heading' ? 'Heading' : 'Text', { quiet: true, long: true, oneLine: role === 'heading', placeholder: role === 'heading' ? 'Heading' : 'Text' })
    const el = h('li', { class: 'fl-line', test: 'line', id: line.id, 'data-role': role }, h('div', { class: 'fl-line-top' }, text.el, tools))
    return { el, paint(rec) {
    const at = placed.get(rec.id)
      if (role === 'text') text.input.placeholder = HINTS[at.above] || 'Text. A line that begins with \u201c- \u201d is a point of a list, **two stars** make it bold.'
      text.paint()
      if (keep) keep.disabled = !store.value(rec, 'text')
      up.disabled = at.first
      down.disabled = at.last
      tools.hidden = ctx.frozen()
    } }
  }
  const name = field('text', 'Item', { quiet: true, long: true, oneLine: true, placeholder: quote ? 'What they get' : 'Something they get' })
  const detail = field('detail', 'Details', { quiet: true, long: true, placeholder: 'Details, if they need any' })
  const sum = h('span', { class: 'fl-line-sum', test: 'line-sum' })
  const time = field('minutes', hourly ? 'Hours' : 'Time, only for you', { ...budgetSmart(ctx), keep: bill })
  const numbers = !quote
    ? [time]
    : hourly
      ? [time, field('price', 'Rate per hour', moneySmart(ctx))]
      : [field('price', 'Price', moneySmart(ctx)), recordField(ctx, {
        id, field: 'quantity', label: 'Quantity', what: 'quantity', test: 'line-quantity', placeholder: '1, or \u201c3 pages\u201d', read: readQuantity,
        value: (rec) => (store.value(rec, 'quantity') === null ? null : { quantity: store.value(rec, 'quantity'), unit: store.value(rec, 'unit') }), show: ({ quantity, unit }) => quantityWords(quantity, unit),
        save: (now) => store.tx('Edit quantity', (t) => t.update(line.id, now || { quantity: null, unit: null })),
      }), !bill && time].filter(Boolean)
  const untaxed = quote && recordCheck(ctx, { id, field: 'untaxed', label: 'No tax on it', test: 'line-untaxed', what: 'item' })
  // What a line of an invoice takes from: the entries of time on it can be looked at, and changed as long as it is a draft
  const timesWords = h('span')
  const times = bill && button('', { class: 'pf-btn pf-quiet', test: 'line-times', icon: 'clock', onclick: () => openLineTime(ctx, line.id) })
  if (times) times.append(timesWords)
  const expense = bill && button('See the expense', { class: 'pf-btn pf-quiet', test: 'line-expense', icon: 'tag', onclick: () => openExpense(ctx, store.value(store.get(line.id), 'expense')) })
  const from = h('span', { class: 'fl-dim', test: 'line-from' })
  const other = notice('line-changed')
  const optional = quote && !bill && recordCheck(ctx, { id, field: 'optional', label: 'Optional: offered, but not in the total', test: 'line-optional', what: 'item' })
  const el = h('li', { class: 'fl-line', test: 'line', id: line.id, 'data-role': role }, h('div', { class: 'fl-line-top' }, name.el, tools), detail.el, h('div', { class: 'fl-line-numbers' }, numbers.map((one) => one.el), sum), optional && optional.el, untaxed && untaxed.el, bill && h('div', { class: 'fl-line-from' }, from, times, expense), other.el)
  function paintFrom(rec) {
    const bills = store.value(rec, 'bills')
    const project = store.get(store.value(rec, 'project') || '-')
    const on = project ? store.value(project, 'name') || '' : ''
    from.textContent = bills === 'price' ? 'From the price of ' + on : bills === 'time' && on ? 'Time on ' + on : bills === 'expense' ? 'You paid this' + (on ? ' for ' + on : '') : ''
    from.hidden = !from.textContent
    const n = bills === 'time' ? timesOf(store.value(rec, 'times')).length : 0
    times.hidden = n === 0 || ctx.frozen()
    timesWords.textContent = count(n, 'entry', 'entries')
    expense.hidden = !store.get(store.value(rec, 'expense') || '-')
    const cost = expenseOn(store, rec)
    if (cost) return void other.paint({ tone: 'warn', text: cost.now === 'gone' ? 'The expense was deleted since.' : cost.now === 'taken' ? 'The expense is on ' + (cost.serial ? 'invoice ' + cost.serial : 'another draft') + ' as well.' : 'The expense is ' + cash(cost.amount) + ' now.', actions: ctx.frozen() ? [] : [{ label: cost.now === 'changed' ? 'Make it ' + cash(cost.amount) : 'Take the line off', test: 'line-renew', run: () => ctx.act('Change the expense on the invoice', () => {
      renewExpense(store, line.id)
      ctx.sayUndo('The invoice fits the expense again', 'paper')
    }) }] })
    const { gone, changed, taken, minutes } = n ? timeOn(store, rec) : { gone: [], changed: [], taken: [], minutes: 0 }
    const off = gone.length + taken.length
    other.paint(!off && !changed.length ? null : { tone: 'warn', text: [taken.length && count(taken.length, 'entry is', 'entries are') + ' on ' + (taken[0].serial ? 'invoice ' + taken[0].serial : 'another draft'), gone.length && count(gone.length, 'entry was', 'entries were') + ' deleted', changed.length && count(changed.length, 'entry was', 'entries were') + ' changed'].filter(Boolean).join(', ') + ' since.', actions: ctx.frozen() ? [] : [{ label: minutes || (store.value(rec, 'included') !== null && gone.length + taken.length < n) ? 'Make it ' + paperHours(minutes) : 'Take the line off', test: 'line-renew', run: () => ctx.act('Change the time on the invoice', () => {
      renewTimes(store, line.id)
      ctx.sayUndo('The line is as the time is now', 'paper')
    }) }] })
  }
  return { el, paint(rec) {
    const at = placed.get(rec.id)
    for (const one of [name, detail, ...numbers]) one.paint()
    keep.disabled = !store.value(rec, 'text')
    if (optional) optional.paint()
    if (untaxed) {
      untaxed.paint()
      untaxed.el.hidden = store.value(doc(), 'taxRate') === null
    }
    if (bill) paintFrom(rec)
    const now = quote ? itemOf(store, rec, hourly).sum : null
    sum.hidden = now === null || (!hourly && store.value(rec, 'quantity') === null)
    sum.textContent = now === null ? '' : '= ' + cash(now)
    up.disabled = at.first
    down.disabled = at.last
    tools.hidden = ctx.frozen()
  } }
}

export function mountPaperEdit(ctx, docId) {
  const { store } = ctx
  const doc = () => store.get(docId)
  const kind = store.value(doc(), 'kind')
  const quote = kind === 'quote'
  const bill = numbered(kind)
  const priced = quote || bill
  const id = () => docId
  const people = mountPeople(ctx, () => (bill ? docId : store.value(doc(), 'project') || '-'))

  // ---- how it is priced ----
  const way = (key, label) => button(label, { class: 'pf-seg-btn', test: 'paper-' + key, onclick: () => ctx.act('Change way of billing', () => {
    const { changed, open } = setWay(store, docId, key)
    const hourly = key === 'hourly'
    const said = [changed && (hourly ? 'Prices are rates per hour now. Check them.' : 'An item costs what its hours cost now.'), open && count(open, 'item', 'items') + (hourly ? ' had a price but no hours, and ' : ' had a rate but no hours, and ') + (open === 1 ? 'needs' : 'need') + ' a new ' + (hourly ? 'rate.' : 'price.')].filter(Boolean)
    if (said.length) ctx.sayUndo(said.join(' '), 'paper')
  }) })
  const ways = [['fixed', way('fixed', 'Fixed price')], ['hourly', way('hourly', 'By the hour')]]
  const seg = h('div', { class: 'pf-field' }, h('span', { class: 'pf-field-label', 'aria-hidden': 'true' }, 'Price'), h('div', { class: 'pf-seg', role: 'group', 'aria-label': 'Price' }, ways.map(([, el]) => el)))
  const until = recordField(ctx, { id, field: 'until', label: 'Valid until', what: 'last day', test: 'paper-until', ...daySmart(ctx) })
  const due = recordField(ctx, { id, field: 'due', label: 'Due', what: 'last day to pay', test: 'paper-due', ...daySmart(ctx) })
  const tax = recordField(ctx, { id, field: 'taxRate', label: 'Tax', what: 'tax rate', test: 'paper-tax', ...rateSmart })
  const day = recordField(ctx, { id, field: 'day', label: 'Date', what: 'date', test: 'paper-day', ...daySmart(ctx) })
  const head = h('div', { class: 'pf-card pf-stack fl-edit-head' }, kind !== 'credit' && people.el, h('div', { class: 'pf-pair' }, day.el, quote && until.el, kind === 'invoice' && due.el, quote && seg, priced && tax.el))

  // ---- its blocks ----
  let rows = createRows(store)
  const placed = new Map()
  let drawnWay = null
  const list = h('ol', { class: 'fl-lines', test: 'lines' })
  const settle = keepPlace(ctx, list, '.fl-line')
  const total = h('div', { class: 'fl-lines-total', test: 'paper-total' })
  const earns = h('div', { class: 'fl-dim', test: 'paper-earns' }) // what an hour of it comes to, for whoever writes it
  const sumBox = h('div', { class: 'fl-lines-sums' }, total, earns)
  function add(role) {
    ctx.act('Add ' + role, () => {
      const made = addLine(store, docId, role)
      paint()
      const el = list.querySelector('[data-id="' + made + '"] textarea')
      if (el) el.focus()
    })
  }
  const adds = h('div', { class: 'fl-adds' }, button('Item', { class: 'pf-btn', test: 'add-item', icon: 'plus', onclick: () => add('item') }), bill && button('Hours', { class: 'pf-btn', test: 'add-hours', icon: 'plus', onclick: () => add('hours') }), button('Text', { class: 'pf-btn', test: 'add-text', icon: 'plus', onclick: () => add('text') }), button('Heading', { class: 'pf-btn', test: 'add-heading', icon: 'plus', onclick: () => add('heading') }), button('From your list', { class: 'pf-btn', test: 'add-saved', icon: 'star', onclick: () => fromList(ctx, docId) }))
  const restWords = h('span')
  const rest = button('', { class: 'pf-btn', test: 'add-unbilled', icon: 'clock', onclick: () => billIt(ctx, { into: docId }) })
  rest.append(restWords)
  function paintRest() {
    const client = store.value(doc(), 'customer')
    const works = kind === 'invoice' && client ? unbilled(store).filter((one) => one.client === client && worthBilling(one)) : []
    rest.hidden = works.length === 0 || ctx.frozen()
    restWords.textContent = 'Add what is not billed: ' + amount(works.reduce((sum, one) => sum + one.sum, 0), currencyOf(ctx))
  }
  const el = h('div', { class: 'pf-stack fl-edit' }, head, h('div', { class: 'pf-card pf-stack fl-edit-body' }, list, adds, h('div', { class: 'fl-adds' }, rest), sumBox))

  function paint() {
    const rec = doc()
    if (!rec) return
    people.paint()
    const hourly = isHourly(store, rec)
    for (const [key, btn] of ways) {
      btn.setAttribute('aria-pressed', String((key === 'hourly') === hourly))
      btn.disabled = ctx.frozen()
    }
    const today = todayOf(ctx)
    day.input.placeholder = 'The day you give it out'
    until.input.placeholder = daySmart(ctx).show(validUntil(store, rec, today))
    due.input.placeholder = kind === 'invoice' ? daySmart(ctx).show(dueOf(store, rec, today)) : ''
    for (const one of [day, until, due, tax]) one.paint()
    paintRest()
    if (hourly !== drawnWay) rows = createRows(store) // the fields of an item are others
    drawnWay = hourly
    const lines = linesOf(store, docId)
    let above = ''
    rows.arrange(list, lines.map((line, i) => {
      placed.set(line.id, { first: i === 0, last: i === lines.length - 1, above })
      if (store.value(line, 'role') === 'heading') above = store.value(line, 'text') || ''
      return rows.of(line, () => blockRow(ctx, line, hourly, placed))
    }))
    rows.sweep()
    const items = itemsOf(store, rec)
    const sums = totalsOf(items, priced ? store.value(rec, 'taxRate') : null)
    const said = [priced && items.some((one) => one.sum !== null) && 'Total ' + amount(sums.total, currencyOf(ctx)) + (sums.tax ? ', with ' + amount(sums.tax, currencyOf(ctx)) + ' tax' : ''), sums.minutes > 0 && paperHours(sums.minutes) + (priced ? '' : ' for you')].filter(Boolean)
    total.hidden = said.length === 0
    total.textContent = said.join(' \u00b7 ')
    // only when every item that counts has both its price and its time: else the hour would look better than it is
    const firm = items.filter((one) => !one.optional)
    const known = quote && !hourly && sums.minutes > 0 && firm.every((one) => one.sum !== null && one.minutes)
    earns.hidden = !known
    earns.textContent = known ? 'That is ' + amount(Math.round(sums.net * 60 / sums.minutes), currencyOf(ctx)) + ' for an hour of your time. Only you see this.' : ''
    sumBox.hidden = total.hidden
    adds.hidden = ctx.frozen()
    settle()
  }
  return { el, paint }
}
