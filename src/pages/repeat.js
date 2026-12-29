// Invoices that come again, and retainers (docs/app/DESIGN.md, section 6): the window that plans one, the list of them under
// Finance, what waits on Home when a day has come, and the hours of a retainer on the page of its project.
import { addRepeat, makeNext, planFrom, removeRepeat, resumeRepeat, setRepeat, skipNext, stopRepeat } from '../parts/repeat-actions.js'
import { spanAt, spanName } from '../parts/repeat-plan.js'
import { everyWords, feeOf, goesOn, linesOfPlan, nextOf, projectOfPlan, repeatsDue, repeatsOf, retainerNow, retainerPast, titleOfPlan } from '../parts/repeat-read.js'
import { clientOf, nameOf } from '../parts/crm-read.js'
import { colourOf } from '../parts/time-colour.js'
import { paperHours } from '../parts/paper-words.js'
import { dayWords, shortDay } from '../parts/time-days.js'
import { hours } from '../parts/time-words.js'
import { barList } from '../shell/charts.js'
import { button, fill, h } from '../shell/dom.js'
import { openFields, openForm } from '../shell/forms.js'
import { listPage } from '../shell/listpage.js'
import { recordField } from '../shell/pieces.js'
import { billedElsewhere, cashOf, hourWords } from './bill-make.js'
import { dateWords, daySmart, markOf, untilSmart } from './common.js'
import { clientOptions } from './make.js'
import { rateSmart } from './paper-make.js'
import { budgetSmart, count, moneySmart, projectOptions, todayOf } from './time-common.js'

const OFTEN = [{ id: 'week 1', label: 'Week' }, { id: 'week 2', label: '2 weeks' }, { id: 'month 1', label: 'Month' }, { id: 'month 3', label: '3 months' }, { id: 'year 1', label: 'Year' }]
const COVERS = [{ id: 'next', label: 'The time after that day' }, { id: 'past', label: 'The time before it' }]
const stepOf = (often) => ({ unit: often.split(' ')[0], every: Number(often.split(' ')[1]) })
const clientOn = (store, rec) => store.get(store.value(rec, 'customer') || '-') || null
const PAST = 6

/** Something new that comes again. `from`: what an invoice that is there has (planFrom). */
function openNew(ctx, { client = null, project = null, from = null }) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const pick = (rec) => rec && { id: rec.id, label: nameOf(store, rec) }
  const kept = from && from.lines.filter((one) => one.role !== 'item' || one.price !== null)
  const taxRate = from ? from.taxRate : store.value(store.get('ws'), 'taxRate')
  const linesFrom = (now) => kept || [{ role: 'item', text: now.text, detail: null, quantity: null, unit: null, price: now.amount, untaxed: false }]
  openForm(ctx, {
    test: 'new-repeat', title: from ? 'Repeat this invoice' : 'New repeating invoice', submit: 'Repeat it',
    intro: 'When its day has come, the invoice waits on Home. You look at it, and send it. Nothing goes out by itself.',
    fields: [
      { id: 'client', label: 'Client', kind: 'pick', placeholder: 'Choose, or type a new name', required: 'An invoice is for somebody.', value: pick(client), create: (text) => 'New client \u201c' + text + '\u201d', options: () => clientOptions(ctx) },
      !from && { id: 'text', label: 'What for?', required: 'Say what it is for.', placeholder: 'Website care, hosting\u2026' },
      !from && { id: 'amount', label: 'How much each time?', kind: 'smart', required: 'Say how much it is.', ...moneySmart(ctx) },
      { id: 'often', label: 'Every', kind: 'choice', value: 'month 1', options: OFTEN },
      { id: 'first', label: 'When is the first one?', kind: 'smart', value: todayOf(ctx), required: 'Say which day it is.', ...daySmart(ctx) },
      { id: 'covers', label: 'It is for', kind: 'choice', value: 'next', options: COVERS },
      { id: 'retainer', label: 'It includes hours of work (a retainer)', kind: 'check', value: false },
      { id: 'project', label: 'Hours on which project?', kind: 'pick', placeholder: 'Choose', required: 'Say whose hours are included.', value: pick(project), options: () => projectOptions(ctx), when: (now) => now.retainer },
      { id: 'minutes', label: 'How many hours are included?', kind: 'smart', required: 'Say how many hours.', ...budgetSmart(ctx), when: (now) => now.retainer },
      { id: 'rate', label: 'An hour above that costs', kind: 'smart', ...moneySmart(ctx), placeholder: 'As usual on this project', when: (now) => now.retainer },
      { id: 'until', label: 'Until when?', kind: 'smart', more: true, ...untilSmart(ctx), placeholder: 'Until you stop it' },
    ].filter(Boolean),
    told(now) {
      const sum = kept ? feeOf(kept) : now.amount
      if (!now.first || !sum) return ''
      const plan = { first: now.first, covers: now.covers, ...stepOf(now.often) }
      return cash(sum) + ' for ' + spanName(spanAt(plan, 0)) + ', on ' + dayWords(now.first, todayOf(ctx)) + '. Then ' + cash(sum) + ' for ' + spanName(spanAt(plan, 1)) + ', and so on.' + (now.retainer ? ' Hours above what is included stand on the invoice after them.' : '')
    },
    run(now) {
      const id = addRepeat(store, {
        client: now.client, project: now.retainer ? now.project.id : from ? from.project : project ? project.id : null, contact: from && now.client.id === from.client ? from.contact : null, title: from ? from.title : null, taxRate,
        lines: linesFrom(now), first: now.first, ...stepOf(now.often), covers: now.covers, until: now.until, minutes: now.retainer ? now.minutes : null, rate: now.retainer ? now.rate : null,
      })
      const next = nextOf(store, store.get(id), todayOf(ctx))
      ctx.sayUndo(!next ? 'It is written down' : next.day <= todayOf(ctx) ? 'The first one waits for you' : 'The first one comes on ' + dayWords(next.day, todayOf(ctx)), 'repeat')
      return 'finance/repeating'
    },
  })
}
/** From "New", with what is on show: a client, a project, or something that belongs to one. */
export function newRepeat(ctx, about) {
  const { store } = ctx
  const rec = about && store.get(about.id)
  if (rec && rec.type === 'document' && store.value(rec, 'kind') === 'invoice') return repeatIt(ctx, rec.id)
  const project = rec && rec.type === 'project' ? rec : null
  openNew(ctx, { client: rec && rec.type === 'customer' ? rec : project ? clientOf(store, project) : null, project })
}
/** An invoice that is there comes again from now on. */
export function repeatIt(ctx, docId) {
  const { store } = ctx
  const from = planFrom(store, docId)
  if (feeOf(from.lines) <= 0) return newRepeat(ctx, from.client && { type: 'customer', id: from.client })
  openNew(ctx, { client: store.get(from.client || '-') || null, project: store.get(from.project || '-') || null, from })
}

/** Make the draft of the next one, and go there. */
const make = (ctx, id) => ctx.act('New invoice', () => {
  const doc = makeNext(ctx.store, id, todayOf(ctx))
  ctx.go('document/' + doc)
  ctx.sayUndo('The invoice is made. Look at it, and send it', 'paper')
})
const skip = (ctx, id, name) => ctx.act('Leave one invoice out', () => {
  skipNext(ctx.store, id)
  ctx.sayUndo('No invoice for ' + name, 'repeat')
})

/** What stands on each invoice, line by line, to be changed for those to come. → { el, paint() } */
function lineFields(ctx, id) {
  const { store } = ctx
  const rec = () => store.get(id)
  const all = () => linesOfPlan(store, rec())
  const save = (i, change) => setRepeat(store, id, { lines: all().map((one, k) => (k === i ? { ...one, ...change } : one)) })
  const rows = h('div', { class: 'pf-stack' })
  const add = button('Another line', { class: 'pf-btn pf-quiet', test: 'repeat-add-line', icon: 'plus', onclick: () => ctx.act('Add line', () => {
    setRepeat(store, id, { lines: [...all(), { role: 'item', text: null, detail: null, quantity: null, unit: null, price: 0, untaxed: false }] })
    paint()
    const last = rows.querySelector('.fl-repeat-line:last-child input, .fl-repeat-line:last-child textarea')
    if (last) last.focus()
  }) })
  const el = h('div', { class: 'pf-stack' }, rows, add)
  let [drawn, fields] = ['', []]
  function rowOf(one, i, many) {
    const at = () => id
    const now = () => all()[i] || {}
    const text = recordField(ctx, { id: at, field: 'line ' + i, label: one.role === 'item' ? 'What for' : 'Text on it', what: 'line', test: 'repeat-text', long: true, oneLine: one.role !== 'text', keep: many === 1, value: () => now().text || null, save: (value) => save(i, { text: value }) })
    const price = one.role === 'item' && recordField(ctx, { id: at, field: 'price ' + i, label: one.quantity === null ? 'Amount' : 'Price, times ' + one.quantity / 100 + (one.unit ? ' ' + one.unit : ''), what: 'amount', test: 'repeat-price', keep: true, ...moneySmart(ctx), value: () => now().price, save: (value) => save(i, { price: value }) })
    const gone = many > 1 && button('', { class: 'pf-icon-btn', icon: 'trash', label: 'Delete this line', test: 'repeat-line-delete', onclick: () => ctx.act('Delete line', () => {
      setRepeat(store, id, { lines: all().filter((_, k) => k !== i) })
      ctx.sayUndo('Line deleted', 'repeat')
    }) })
    fields.push(text, ...(price ? [price] : []))
    return h('div', { class: 'fl-repeat-line' }, text.el, price && price.el, gone)
  }
  function paint() {
    const lines = all()
    const key = JSON.stringify(lines.map((one) => [one.role, one.quantity, one.unit]))
    if (key !== drawn) {
      ;[drawn, fields] = [key, []]
      fill(rows, lines.map((one, i) => rowOf(one, i, lines.length)))
    }
    for (const one of fields) one.paint()
    add.hidden = ctx.frozen()
  }
  return { el, paint }
}

/** One plan, changed where it stands. What was made of it stays as it is. */
export function openRepeat(ctx, id) {
  const { store } = ctx
  const rec = () => store.get(id)
  if (!rec()) return
  const today = todayOf(ctx)
  const v = (name) => store.value(rec(), name)
  const at = () => id
  const next = nextOf(store, rec(), today)
  const on = goesOn(store, rec())
  const says = h('p', { class: 'fl-dim', test: 'repeat-says' })
  const field = (name, label, more) => recordField(ctx, { id: at, field: name, label, test: 'repeat-' + name, save: (value) => setRepeat(store, id, { [name]: value }), ...more })
  const pair = (...parts) => ({ el: h('div', { class: 'pf-pair' }, parts.map((part) => part.el)), paint: () => parts.forEach((part) => part.paint()) })
  const often = h('div', { class: 'pf-seg', role: 'group', 'aria-label': 'Every' }, OFTEN.map((one) => h('button', { type: 'button', class: 'pf-seg-btn', test: 'repeat-often-' + one.id.replace(' ', '-'), 'data-often': one.id, onclick: () => ctx.act('Edit repeating invoice', () => setRepeat(store, id, stepOf(one.id))) }, one.label)))
  const retainer = v('minutes') !== null
  const client = clientOn(store, rec())
  const project = projectOfPlan(store, rec())
  openFields(ctx, id, {
    test: 'repeat', title: client ? 'Repeating invoice for ' + nameOf(store, client) : 'Repeating invoice',
    fields: [
      { el: says, paint() {
        const one = nextOf(store, rec(), today)
        says.textContent = !one || one.closing ? 'No more invoices come of it.' : 'The next one is for ' + spanName(one.span) + ', on ' + dayWords(one.day, today) + '. What you change here counts from that one on.'
      } },
      lineFields(ctx, id),
      { el: h('div', { class: 'pf-field' }, h('span', { class: 'pf-field-label', 'aria-hidden': 'true' }, 'Every'), often), paint() {
        for (const el of often.children) {
          el.setAttribute('aria-pressed', String(el.getAttribute('data-often') === v('unit') + ' ' + (v('every') || 1)))
          el.disabled = ctx.frozen()
        }
      } },
      ...(v('through') === null ? [pair(field('first', 'The first one', { keep: true, ...daySmart(ctx) }), field('until', 'Until', { ...untilSmart(ctx), placeholder: 'Until you stop it' }))] : [field('until', 'Until', { ...untilSmart(ctx), placeholder: 'Until you stop it' })]),
      ...(retainer ? [pair(field('minutes', 'Hours included', { keep: true, ...budgetSmart(ctx) }), field('rate', 'An hour above that', { ...moneySmart(ctx), placeholder: 'As usual' }))] : []),
      pair(field('title', 'Title of the invoice', { placeholder: titleOfPlan(store, rec()) }), field('taxRate', 'Tax', rateSmart)),
    ],
    actions: [
      next && !next.closing && { label: next.day <= today ? 'Make the invoice' : 'Make the next one now', icon: 'plus', test: 'repeat-make', run: () => make(ctx, id) },
      next && !next.closing && { label: 'Leave out ' + spanName(next.span), test: 'repeat-skip', run: () => skip(ctx, id, spanName(next.span)) },
      project && { label: 'Open project', icon: 'folder', test: 'repeat-project', run: () => ctx.go('project/' + project.id) },
      ...(on ? [{ label: 'Stop it', icon: 'stop', test: 'repeat-stop', run: () => stop(ctx, id) }] : client ? [{ label: 'Repeat it again', icon: 'play', test: 'repeat-again', run: () => again(ctx, id) }] : []),
    ].filter(Boolean),
    ...(v('through') === null ? { remove() {
      removeRepeat(store, id)
      ctx.sayUndo('Repeating invoice deleted', 'repeat')
    } } : {}),
  })
}
const stop = (ctx, id) => ctx.act('Stop repeating invoice', () => {
  stopRepeat(ctx.store, id, todayOf(ctx))
  ctx.sayUndo('No more invoices come after today', 'repeat')
})
const again = (ctx, id) => ctx.act('Repeat the invoice again', () => {
  resumeRepeat(ctx.store, id, todayOf(ctx))
  const next = nextOf(ctx.store, ctx.store.get(id), todayOf(ctx))
  ctx.sayUndo(next ? 'The next one comes on ' + dayWords(next.day, todayOf(ctx)) : 'It goes on', 'repeat')
})

// ---- the list ----

const usedWords = (now) => hours(now.used * 60) + ' of ' + paperHours(now.included)
function repeatRow(ctx, rec) {
  const { store } = ctx
  const today = todayOf(ctx)
  const cash = cashOf(ctx)
  const client = clientOn(store, rec)
  const project = projectOfPlan(store, rec)
  const next = nextOf(store, rec, today)
  const on = goesOn(store, rec)
  const now = retainerNow(store, rec, today)
  const due = next && next.day <= today
  const fee = feeOf(linesOfPlan(store, rec))
  return {
    id: rec.id, title: client ? nameOf(store, client) : 'No client', line: [titleOfPlan(store, rec), now && usedWords(now) + ' used'].filter(Boolean).join(' \u00b7 '), mark: markOf(ctx, project || client, project ? undefined : client ? undefined : 'No client'),
    cells: { often: everyWords(store, rec), next: next ? { text: due ? 'now' : dateWords(next.day, today), tone: due ? 'warn' : 'plain' } : '' },
    by: { often: null, next: next ? next.day : null, amount: fee },
    state: !on ? { word: 'Stopped', tone: 'plain' } : now && now.left < 0 ? { word: hourWords(-now.left) + ' over', tone: 'warn' } : { word: now ? 'Retainer' : 'Repeats', tone: 'info' },
    amount: cash(fee), done: !on, open: () => openRepeat(ctx, rec.id),
    act: due ? { label: 'Make the invoice', run: () => make(ctx, rec.id) } : null,
    menu: () => [
      { label: 'Change\u2026', icon: 'pen', test: 'repeat-change', run: () => openRepeat(ctx, rec.id) },
      next && !next.closing && !due && { label: 'Make the next one now', icon: 'plus', test: 'repeat-early', run: () => make(ctx, rec.id) },
      next && !next.closing && { label: 'Leave out ' + spanName(next.span), icon: 'minus', test: 'repeat-leave', run: () => skip(ctx, rec.id, spanName(next.span)) },
      on ? { label: 'Stop it', icon: 'stop', test: 'repeat-end', run: () => stop(ctx, rec.id) } : client && { label: 'Repeat it again', icon: 'play', test: 'repeat-resume', run: () => again(ctx, rec.id) },
    ],
  }
}
/** What the plans that go on come to in a year, in cents, before tax. */
const yearly = (store, all) => all.reduce((sum, rec) => sum + Math.round(feeOf(linesOfPlan(store, rec)) * { week: 365 / 7, month: 12, year: 1 }[store.value(rec, 'unit')] / Math.max(1, store.value(rec, 'every') || 1)), 0)

export function mountRepeats(ctx) {
  const { store } = ctx
  const add = (test, label) => ({ label, icon: 'plus', test, run: () => newRepeat(ctx) })
  const on = () => store.list('repeat').filter((rec) => goesOn(store, rec))
  return listPage(ctx, {
    test: 'repeats', title: 'Repeating',
    lead() {
      const all = on()
      return all.length ? count(all.length, 'invoice comes', 'invoices come') + ' again and again: ' + cashOf(ctx)(Math.round(yearly(store, all) / 12)) + ' in a usual month.' : ''
    },
    action: add('repeats-new', 'Add one'),
    columns: [{ id: 'title', label: 'Client' }, { id: 'state', label: 'State' }, { id: 'often', label: 'How often', sorts: false, wide: true }, { id: 'next', label: 'Next', before: 'next' }, { id: 'amount', label: 'Each time', down: true }],
    read() {
      const all = store.list('repeat').sort((a, b) => (((nextOf(store, a, todayOf(ctx)) || {}).day || '9') < ((nextOf(store, b, todayOf(ctx)) || {}).day || '9') ? -1 : 1))
      return { groups: [{ id: 'on', rows: all.filter((rec) => goesOn(store, rec)).map((rec) => repeatRow(ctx, rec)) }, { id: 'off', title: 'Stopped', rows: all.filter((rec) => !goesOn(store, rec)).map((rec) => repeatRow(ctx, rec)) }] }
    },
    empty: () => ({ title: 'Nothing comes again yet', text: 'For what you bill every month or every year: care for a website, hosting, a retainer with hours in it. Each invoice waits for you on Home when its day has come.', actions: [add('repeats-first', 'New repeating invoice')] }),
  })
}

// ---- where else it shows ----

/** Invoices whose day has come, as cards of the queue on Home (waiting.js). */
export function repeatsWaiting(ctx, whose) {
  const { store } = ctx
  const today = todayOf(ctx)
  return repeatsDue(store, today).map((one) => {
    const { rec, closing } = one
    const project = projectOfPlan(store, rec)
    const name = spanName(one.span)
    const above = one.lines.filter((line) => line.minutes > 0).reduce((sum, line) => sum + line.minutes, 0)
    return {
      id: 'repeat-' + rec.id, kind: 'repeat', title: closing ? 'Hours above the retainer are not billed yet' : 'The invoice for ' + name + ' can go out',
      text: [above > 0 && hourWords(above) + (closing ? ' in ' + name : ' more than was included') + '.', one.more > 0 && count(one.more, 'more is', 'more are') + ' due after it.', !above && !one.more && titleOfPlan(store, rec)].filter(Boolean).join(' '),
      amount: cashOf(ctx)(one.sum), ...whose(ctx, project, clientOn(store, rec), 'No client'), open: () => openRepeat(ctx, rec.id),
      act: { label: 'Make the invoice', icon: 'bill', run: () => make(ctx, rec.id) },
      menu: () => [
        { label: 'Change what comes again\u2026', icon: 'pen', test: 'wait-repeat-change', run: () => openRepeat(ctx, rec.id) },
        !closing && { label: 'Leave out ' + name, icon: 'minus', test: 'wait-repeat-skip', run: () => skip(ctx, rec.id, name) },
        closing && project && { label: 'Already billed elsewhere\u2026', icon: 'check', test: 'wait-repeat-settle', run: () => billedElsewhere(ctx, [project.id], nameOf(store, project)) },
      ],
    }
  })
}

/** On a project: its hours against those a retainer includes, month by month. Hidden without one. → { el, paint() } */
export function mountRetainer(ctx, projectId) {
  const { store } = ctx
  const title = h('h2', null, 'Retainer')
  const used = h('span', { class: 'fl-dim', test: 'retainer-used' })
  const bars = barList('retainer-bars')
  const says = h('p', { class: 'fl-dim', test: 'retainer-says' })
  let id = null
  const change = button('Change\u2026', { class: 'pf-btn pf-quiet', test: 'retainer-change', icon: 'pen', onclick: () => openRepeat(ctx, id) })
  const el = h('section', { class: 'pf-card pf-stack', test: 'project-retainer', hidden: true }, h('header', { class: 'fl-card-head' }, title, used), bars.el, says, h('div', { class: 'fl-adds' }, change))
  return { el, paint() {
    const today = todayOf(ctx)
    const all = repeatsOf(store, projectId).filter((rec) => store.value(rec, 'minutes') !== null).map((rec) => ({ rec, now: retainerNow(store, rec, today) }))
    const one = all.find(({ now }) => now) || null
    el.hidden = !one
    if (!one) return
    id = one.rec.id
    const { now, rec } = one
    used.textContent = hourWords(Math.abs(now.left)) + (now.left < 0 ? ' over' : ' left')
    bars.paint(retainerPast(store, rec, today, PAST).map((each) => ({ id: each.span.first, label: spanName(each.span), words: usedWords(each), value: each.used, of: Math.max(each.included, each.used), late: each.used > each.included, colour: colourOf(store, store.get(projectId)) })))
    const next = nextOf(store, rec, today)
    says.textContent = 'Until ' + shortDay(now.span.last) + '.' + (now.left < 0 ? ' What is above is on the invoice after it.' : '') + (next && !next.closing ? ' The next invoice is ' + (next.day <= today ? 'due.' : 'on ' + dayWords(next.day, today) + '.') : '')
  } }
}
