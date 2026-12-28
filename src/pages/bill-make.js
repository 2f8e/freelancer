// The windows for invoices: what to bill, giving one out with its number, a payment, a reminder, and putting a wrong one
// right. Each says before what it will do.
import { addCredit, addInvoice, addPayment, correctInvoice, issue, noteReminder, removePayment, settleElsewhere, setTimes } from '../parts/bill-actions.js'
import { billState, bookOf, hoursAt, invoiceOf, seriesFor, seriesOf, serialAfter, timeOn, unbilled, workByClient, workOn, worthBilling } from '../parts/bill-read.js'
import { readShare, reminderText } from '../parts/bill-words.js'
import { APP } from '../parts/app.js'
import { clientOf, nameOf } from '../parts/crm-read.js'
import { businessName, contactFor, timesOf, toWhom } from '../parts/paper-copy.js'
import { beenWords, dayWords, spanWords } from '../parts/time-days.js'
import { entryView } from '../parts/time-report.js'
import { amount, hours } from '../parts/time-words.js'
import { openFields, openForm } from '../shell/forms.js'
import { browserStorage } from '../shell/state.js'
import { clientOptions } from './make.js'
import { printOnce, savePdf } from './paper-out.js'
import { count, currencyOf, moneySmart, pastSmart, todayOf } from './time-common.js'

export const cashOf = (ctx) => (cents) => amount(cents, currencyOf(ctx))
export const hourWords = (minutes) => hours(minutes * 60) + ' h'
/** "14:30 h on 2 projects": what there is to bill, in few words. */
export function workWords(ctx, works) {
  const minutes = works.reduce((sum, one) => sum + one.minutes, 0)
  const prices = works.filter((one) => one.price).length
  const paid = works.reduce((sum, one) => sum + one.expenses.filter((each) => each.usual).length, 0)
  const all = [minutes > 0 && hourWords(minutes), prices > 0 && (prices === 1 ? 'a fixed price' : prices + ' fixed prices'), paid > 0 && count(paid, 'expense', 'expenses')].filter(Boolean)
  return all.slice(0, -1).join(', ') + (all.length > 1 ? ' and ' : '') + all.slice(-1).join('') + (works.length > 1 ? ', ' + works.length + ' projects' : '')
}

// ---- what to bill ----

/** The expenses of a project as ticks: each by itself as long as there are few, else all with one. */
const FEW = 6
function bundles(ctx, work) {
  const [usual, odd] = [true, false].map((is) => work.expenses.filter((one) => one.usual === is))
  const id = (name) => 'spent-' + work.key + '-' + name
  const span = (all) => spanWords(all[0].day || todayOf(ctx), all[all.length - 1].day || todayOf(ctx), todayOf(ctx))
  const lost = ', which came to nothing'
  const each = usual.length <= FEW ? usual.map((one) => ({ id: id(one.id), label: (one.text.split('\n')[0].trim() || one.payee || 'Expense') + ' for ' + work.name + ', ' + beenWords(one.day || todayOf(ctx), todayOf(ctx)), list: [one], usual: true })) : [{ id: id('all'), label: count(usual.length, 'expense', 'expenses') + ' for ' + work.name + ', ' + span(usual), list: usual, usual: true }]
  return [...each, ...(odd.length ? [{ id: id('odd'), label: count(odd.length, 'expense', 'expenses') + ' for ' + work.name + lost, list: odd, usual: false }] : [])]
}
const taken = (ctx, values, work) => ({
  work,
  price: work.price && values['price-' + work.key] ? values['share-' + work.key] ?? work.price.left : 0,
  times: [...(values['time-' + work.key] ? work.entries.filter((one) => one.usual) : []), ...(values['odd-' + work.key] ? work.entries.filter((one) => !one.usual) : [])].map((one) => one.id),
  expenses: bundles(ctx, work).filter((one) => values[one.id]).flatMap((one) => one.list.map((each) => each.id)),
})
const worthOf = ({ work, price, times, expenses = [] }) => {
  const mine = work.entries.filter((one) => times.includes(one.id))
  const rates = new Set(mine.map((one) => one.rate))
  return price + work.expenses.filter((one) => expenses.includes(one.id)).reduce((sum, one) => sum + one.amount, 0) + Array.from(rates).reduce((sum, rate) => sum + (hoursAt(mine.filter((one) => one.rate === rate), rate).sum || 0), 0)
}

/** What one project has to bill, as fields of the window. `on`: ticked from the start; `when`: whether it is on show. */
function workFields(ctx, work, on, when) {
  const cash = cashOf(ctx)
  const { key, name, price } = work
  const usual = work.entries.filter((one) => one.usual)
  const odd = work.entries.filter((one) => !one.usual)
  const when_ = (all) => spanWords(all[0].day || todayOf(ctx), all[all.length - 1].day || todayOf(ctx), todayOf(ctx))
  const worth = (all) => {
    const sum = worthOf({ work, price: 0, times: all.map((one) => one.id) })
    return sum === 0 && all.some((one) => one.rate === null) ? 'no rate yet' : cash(sum)
  }
  const long = (all) => hourWords(Math.round(all.reduce((sum, one) => sum + one.seconds, 0) / 60))
  return [
    price && { id: 'price-' + key, label: (price.before > 0 ? 'The rest of the price of ' : 'The price of ') + name, kind: 'check', value: on, amount: cash(price.left), when },
    price && { id: 'share-' + key, label: 'How much of ' + cash(price.left) + '?', kind: 'smart', placeholder: 'All of it, or \u201c50%\u201d, or an amount', read: (text) => readShare(text, price.whole, price.left), show: cash, when: (now) => when(now) && now['price-' + key] === true },
    usual.length > 0 && { id: 'time-' + key, label: long(usual) + ' on ' + name + ', ' + when_(usual), kind: 'check', value: on, amount: worth(usual), when },
    odd.length > 0 && { id: 'odd-' + key, label: long(odd) + ' on ' + name + (work.state === 'lost' ? ', which came to nothing' : ', from before its price was agreed'), kind: 'check', value: false, amount: worth(odd), when },
    ...bundles(ctx, work).map((one) => ({ id: one.id, label: one.label, kind: 'check', value: on && one.usual, amount: cash(one.list.reduce((sum, each) => sum + each.amount, 0)), when })),
  ].filter(Boolean)
}

/** A new invoice, or more on the draft `into`: everything nobody was billed for, already ticked. */
export function billIt(ctx, { client = null, project = null, into = null } = {}) {
  const { store } = ctx
  const works = unbilled(store)
  const cash = cashOf(ctx)
  const own = project ? store.get(project) : null
  const whose = client || (own && clientOf(store, own) ? clientOf(store, own).id : null) || (into && store.value(store.get(into), 'customer')) || null
  const known = whose !== null || own !== null || into !== null
  const inReach = (work, id) => (own && work.key === own.id) || (id !== null && (work.client === id || work.client === null))
  const mine = works.filter((work) => inReach(work, whose))
  if (known && mine.length === 0 && !into) return void ctx.act('New invoice', () => ctx.go('document/' + addInvoice(store, { client: whose ? { id: whose } : null, project })))
  const idOf = (now) => (known ? whose : now.client && now.client.id ? now.client.id : null)
  const proposed = (work) => (own ? work.key === own.id : work.client !== null && worthBilling(work))
  const picks = (now) => works.filter((work) => inReach(work, idOf(now))).map((work) => taken(ctx, now, work)).filter((one) => one.price > 0 || one.times.length > 0 || one.expenses.length > 0)
  const byClient = new Map(workByClient(store).map((one) => [one.client, one]))
  openForm(ctx, {
    test: 'bill', title: into ? 'Add what is not billed' : 'New invoice', submit: into ? 'Add it' : 'Make the invoice',
    intro: known ? 'This is not billed yet. Untick what is not to come onto the invoice.' : null,
    fields: [
      !known && { id: 'client', label: 'Client', kind: 'pick', placeholder: 'Choose, or type a new name', required: 'An invoice is for somebody.', create: (text) => 'New client \u201c' + text + '\u201d', options: () => clientOptions(ctx).map((one) => ({ ...one, line: byClient.has(one.id) ? cash(byClient.get(one.id).sum) + ' not billed' : one.line })).sort((a, b) => (byClient.has(b.id) ? byClient.get(b.id).sum : 0) - (byClient.has(a.id) ? byClient.get(a.id).sum : 0)) },
      ...(known ? mine : works).flatMap((work) => workFields(ctx, work, proposed(work), (now) => inReach(work, idOf(now)))),
      { id: 'detail', label: 'Show it as', kind: 'choice', value: 'one', options: [{ id: 'one', label: 'One line' }, { id: 'task', label: 'By task' }, { id: 'entry', label: 'Every entry' }], when: (now) => picks(now).some((one) => one.price > 0 || one.times.length > 0) },
    ].filter(Boolean),
    told(now) {
      const all = picks(now)
      if (all.length === 0) return into || (!known && !now.client) ? '' : 'An empty invoice to write on'
      return 'Together ' + cash(all.reduce((sum, one) => sum + worthOf(one), 0)) + (store.value(store.get('ws'), 'taxRate') ? ', before tax' : '')
    },
    run: (now) => 'document/' + addInvoice(store, { client: known ? (whose ? { id: whose } : null) : now.client, picks: picks(now), detail: now.detail, project, into }),
  })
}
/** From "New", with what is on show: a client, a project, or something that belongs to one. */
export function newInvoice(ctx, about) {
  const rec = about && ctx.store.get(about.id)
  if (rec && rec.type === 'customer') return billIt(ctx, { client: rec.id })
  if (rec && rec.type === 'project') return billIt(ctx, { project: rec.id })
  return billIt(ctx)
}

/** The entries of time on a line of a draft, each to be taken off. */
export function openLineTime(ctx, lineId) {
  const { store } = ctx
  const line = store.get(lineId)
  if (!line) return
  const off = new Set([...timeOn(store, line).gone, ...timeOn(store, line).taken.map((one) => one.id)])
  const mine = timesOf(store.value(line, 'times')).map(([id]) => store.get(id)).filter((rec) => rec && !off.has(rec.id)).map((rec) => entryView(store, rec, ctx.now())).sort((a, b) => ((a.day || '') < (b.day || '') ? -1 : 1))
  openForm(ctx, {
    test: 'line-times', title: 'Time on this line', submit: 'Take it over', intro: 'What is unticked can be billed another time.',
    fields: mine.map((one) => ({ id: one.id, label: [one.day && beenWords(one.day, todayOf(ctx)), one.taskName, one.note].filter(Boolean).join(', '), kind: 'check', value: true, amount: hours(one.seconds) })),
    told: (now) => hourWords(Math.round(mine.filter((one) => now[one.id]).reduce((sum, one) => sum + one.seconds, 0) / 60)),
    run(now) {
      setTimes(store, lineId, mine.filter((one) => now[one.id]).map((one) => one.id))
      ctx.sayUndo('The line has the time you chose', 'paper')
    },
  })
}

/** Work that was billed before this app, or without it. */
export function billedElsewhere(ctx, projectIds, name) {
  const { store } = ctx
  const works = projectIds.map((id) => workOn(store, id)).filter(Boolean)
  const left = works.reduce((sum, one) => sum + (one.price ? one.price.left : 0), 0)
  const what = works.some((one) => one.expenses.length > 0) ? 'Time and expenses' : 'Time'
  openForm(ctx, {
    test: 'settle', title: 'Already billed elsewhere', submit: 'It was billed', intro: 'For work on ' + name + ' that you billed before you had this app, or without it. It is no longer offered. What you write down later still is.',
    fields: [
      { id: 'day', label: what + ' up to', kind: 'smart', value: todayOf(ctx), required: 'Say up to which day.', ...pastSmart(ctx) },
      ...(left > 0 ? [{ id: 'price', label: 'Also what is left of the fixed price', kind: 'check', value: true, amount: cashOf(ctx)(left) }] : []),
    ],
    run({ day, price = false }) {
      settleElsewhere(store, projectIds, { day, price }, ctx.now())
      ctx.sayUndo('Counted as billed', 'project')
    },
  })
}

// ---- giving it out ----

// This browser remembers which numbers are its own: by themselves, for a view that another tab keeps would take them away,
// and in memory as well, where a browser keeps nothing.
const SERIES = APP.family + ':' + APP.app + ':series:'
const known = new Map()
export function mySeries(ctx) {
  const id = ctx.store.docId
  try {
    return browserStorage().getItem(SERIES + id) || known.get(id) || null
  } catch (err) {
    return known.get(id) || null
  }
}
export function keepSeries(ctx, series) {
  const id = ctx.store.docId
  known.set(id, series)
  try {
    browserStorage().setItem(SERIES + id, series)
  } catch (err) {
    // it is asked for again the next time
  }
}
/** The first time a computer gives a number, it is asked for its name, or whether it goes on with one that is there. */
function seriesFields(ctx) {
  const { store } = ctx
  if (seriesFor(store, mySeries(ctx)).series) return []
  const there = seriesOf(store).filter((one) => one.series)
  const fresh = seriesFor(store, null)
  const nameOf_ = (one) => store.value(one.series, 'name')
  return [
    ...(there.length ? [{ id: 'series', label: 'Numbers of this computer', kind: 'pick', value: { id: 'new', label: 'A letter of its own: ' + fresh.letter }, required: 'Choose the numbers of this computer.', options: () => [{ id: 'new', label: 'A letter of its own: ' + fresh.letter }, ...there.map((one) => ({ id: one.series.id, label: 'Go on with ' + one.letter, line: [nameOf_(one), 'if this is the same computer'].filter(Boolean).join(', ') }))] }] : []),
    { id: 'name', label: 'What do you call this computer?', placeholder: 'Laptop, office\u2026', when: (now) => !now.series || now.series.id === 'new' },
  ]
}
const pickedSeries = (ctx, now) => (now.series && now.series.id !== 'new' ? now.series.id : now.series ? null : mySeries(ctx))
const HOW = [{ id: 'pdf', label: 'As a PDF' }, { id: 'print', label: 'On paper' }]
/** What was given out is saved or printed. → the words that say so */
function handOver(ctx, version, how, who) {
  const copy = ctx.store.value(ctx.store.get(version), 'copy')
  if (how === 'print') setTimeout(function later() {
    printOnce(ctx, copy) // once the window is gone
  }, 0)
  return how === 'pdf' ? '\u201c' + savePdf(ctx, copy, ctx.store.value(ctx.store.get(version), 'at')) + '\u201d is among your downloads. Send it to ' + who + '.' : ''
}

/** An invoice or a credit note gets its number and is final. */
export function issueIt(ctx, id) {
  const { store } = ctx
  const doc = store.get(id)
  const invoice = store.value(doc, 'kind') === 'invoice'
  const who = toWhom(store, doc) || 'your client'
  const day = store.value(doc, 'day') || todayOf(ctx)
  const noPay = invoice && !store.value(store.get('ws'), 'howToPay')
  openForm(ctx, {
    test: 'issue', title: 'Give it to ' + who, submit: 'Make it final',
    intro: 'It gets its number and stays as it is from then on: Undo does not reach it. What is wrong with it later is put right with a credit note.',
    fields: [
      ...(noPay ? [{ id: 'howToPay', label: 'How do they pay you?', kind: 'long', placeholder: 'Bank and account number, or who a check is made out to' }] : []),
      ...seriesFields(ctx),
      { id: 'how', label: 'How do they get it?', kind: 'choice', value: 'pdf', options: [...HOW, { id: 'none', label: 'They have it' }] },
    ],
    told: (now) => 'Number ' + serialAfter(seriesFor(store, pickedSeries(ctx, now)), day),
    run(now) {
      if (now.howToPay) store.tx('Edit how to pay', (t) => t.update('ws', { howToPay: now.howToPay }))
      const got = issue(store, id, { today: todayOf(ctx), now: ctx.now(), series: pickedSeries(ctx, now), name: now.name || null })
      keepSeries(ctx, got.series)
      ctx.layers.toast(handOver(ctx, got.version, now.how, who) || (invoice ? 'Invoice ' : 'Credit note ') + got.serial + ' is final.', { key: 'paper' })
    },
  })
}

// ---- money that comes in ----

export const WAYS = ['Bank transfer', 'Check', 'Card', 'Cash']
/** The ways to pay, those used before first. */
function wayOptions(ctx) {
  const { store } = ctx
  const used = store.list('payment').map((one) => store.value(one, 'way')).filter(Boolean).reverse()
  return Array.from(new Set([...used, ...WAYS])).map((one) => ({ id: one, label: one }))
}
const wayField = (ctx, value = null) => ({ id: 'way', label: 'How', kind: 'pick', placeholder: 'Check, bank transfer\u2026', value: value && { id: value, label: value }, options: () => wayOptions(ctx), create: (text) => text })
export const wayOf = (pick) => (!pick ? null : pick.create || pick.id)

export function enterPayment(ctx, docId = null) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const today = todayOf(ctx)
  const open = Array.from(bookOf(store).invoices.values()).filter((one) => one.open > 0).sort((a, b) => (a.due < b.due ? -1 : 1))
  const one = docId ? invoiceOf(store, docId) : null
  if (docId && !one) return
  const back = !!one && one.open < 0
  const chosen = (now) => one || (now.invoice ? invoiceOf(store, now.invoice.id) : null)
  openForm(ctx, {
    test: 'payment', title: back ? 'Money paid back' : 'Enter a payment', submit: back ? 'Enter it' : 'Enter the payment',
    intro: one ? (back ? 'More came in for invoice ' + one.serial + ' than it was for.' : 'For invoice ' + one.serial + (one.to ? ', ' + one.to : '') + '.') : open.length ? null : 'No invoice is open. An invoice is paid once somebody has it.',
    fields: [
      !one && { id: 'invoice', label: 'For which invoice?', kind: 'pick', placeholder: 'Its number, or who it is for', required: 'Choose the invoice it is for.', options: () => open.map((each) => ({ id: each.id, label: each.serial + ' ' + each.to, line: cash(each.open) + ' open' })) },
      { id: 'amount', label: 'How much?', kind: 'smart', placeholder: 'All of it', value: one ? Math.abs(one.open) : null, ...moneySmart(ctx) },
      { id: 'day', label: 'When did it ' + (back ? 'go out?' : 'come in?'), kind: 'smart', value: today, required: 'Say which day it was.', ...pastSmart(ctx) },
      wayField(ctx),
      { id: 'note', label: 'Check number or note' },
    ].filter(Boolean),
    told(now) {
      const each = chosen(now)
      if (!each) return ''
      const rest = Math.abs(each.open) - (now.amount ?? Math.abs(each.open))
      return rest === 0 ? (back ? 'Then nothing is open' : 'It is paid with that') : rest > 0 ? cash(rest) + ' stays open' : cash(-rest) + ' more than is open'
    },
    run(now) {
      const each = chosen(now)
      const cents = now.amount ?? Math.abs(each.open)
      addPayment(store, each.id, { day: now.day, amount: back ? -cents : cents, way: wayOf(now.way), note: now.note })
      const after = invoiceOf(store, each.id)
      ctx.sayUndo(cash(cents) + (back ? ' paid back' : ' entered for ' + each.serial) + (after.open === 0 ? '. It is paid' : after.open > 0 ? '. ' + cash(after.open) + ' stays open' : ''), 'paper')
    },
  })
}
export const newPayment = (ctx, about) => {
  const rec = about && ctx.store.get(about.id)
  const one = rec && rec.type === 'document' ? invoiceOf(ctx.store, rec.id) : null
  enterPayment(ctx, one && one.open > 0 ? one.id : null)
}
/** One payment, changed where it stands. */
export function openPayment(ctx, id) {
  const { store } = ctx
  if (!store.get(id)) return
  openFields(ctx, id, {
    test: 'paid', title: 'Payment',
    fields: [
      { field: 'amount', label: 'How much?', keep: true, test: 'paid-amount', ...moneySmart(ctx) },
      { field: 'day', label: 'Day', keep: true, test: 'paid-day', ...pastSmart(ctx) },
      { field: 'way', label: 'How', test: 'paid-way', placeholder: 'Check, bank transfer\u2026' },
      { field: 'note', label: 'Check number or note', test: 'paid-note' },
    ],
    remove() {
      removePayment(store, id)
      ctx.sayUndo('Payment deleted', 'paper')
    },
  })
}

export function remindOf(ctx, docId) {
  const { store } = ctx
  const one = invoiceOf(store, docId)
  if (!one) return
  const contact = one.doc ? contactFor(store, one.doc) : null
  const text = reminderText({ contact: contact ? store.value(contact, 'name') : '', serial: one.serial, day: one.day, due: one.due, total: one.billed - one.credited, open: one.open, currency: one.currency, from: businessName(store) })
  openForm(ctx, {
    test: 'remind', title: 'Remind ' + (one.to || 'them') + ' of ' + one.serial, submit: 'Copy it',
    intro: 'Copy the text into an email. That they were reminded is noted.',
    fields: [
      { id: 'text', label: 'What you write', kind: 'long', value: text },
      { id: 'pdf', label: 'Save the invoice as a PDF as well, to attach it', kind: 'check', value: true },
    ],
    async run(now) {
      try {
        await navigator.clipboard.writeText(now.text || '')
      } catch (err) {
        throw new Error('the browser does not allow copying. Select the text and press Ctrl+C.')
      }
      const name = now.pdf ? savePdf(ctx, store.value(one.last, 'copy'), store.value(one.last, 'at')) : ''
      noteReminder(store, docId, ctx.now())
      ctx.layers.toast('Copied, and noted.' + (name ? ' \u201c' + name + '\u201d is among your downloads.' : ''), { key: 'paper' })
    },
  })
}

// ---- a wrong invoice ----

/** Take an invoice back in full, and begin it again. `version`: which one, when somebody got it twice. */
export function correctIt(ctx, docId, version = null) {
  const { store } = ctx
  const one = invoiceOf(store, docId)
  if (!one || one.standing.length === 0) return
  const twice = one.standing.length > 1
  const wrong = version || one.standing[one.standing.length - 1]
  const serial = store.value(wrong, 'serial') || ''
  const who = one.to || 'your client'
  openForm(ctx, {
    test: 'correct', title: twice ? 'Take ' + serial + ' back' : 'Correct invoice ' + serial, submit: twice ? 'Take it back' : 'Take it back and begin again',
    intro: 'A credit note takes ' + serial + ' back in full, with a number of its own. ' + (twice ? 'The other one stays.' : 'Then a new draft begins with the same lines, to be put right.' + (one.paid > 0 ? ' The ' + cashOf(ctx)(one.paid) + ' they paid counts for the new one.' : '')),
    fields: [
      ...(twice ? [{ id: 'which', label: 'Which one is taken back?', kind: 'choice', value: wrong.id, options: one.standing.map((each) => ({ id: each.id, label: store.value(each, 'serial') || 'No number' })) }] : [{ id: 'again', label: 'Begin a new draft with the same lines', kind: 'check', value: true }]),
      ...seriesFields(ctx),
      { id: 'how', label: 'How do they get the credit note?', kind: 'choice', value: 'pdf', options: [...HOW, { id: 'none', label: 'Not at all' }] },
    ],
    run(now) {
      const got = correctInvoice(store, now.which || wrong.id, { again: !twice && now.again === true, today: todayOf(ctx), now: ctx.now(), series: pickedSeries(ctx, now), name: now.name || null })
      keepSeries(ctx, got.series)
      const said = handOver(ctx, got.version, now.how, who)
      ctx.layers.toast('Credit note ' + got.serial + ' is made. ' + said, { key: 'paper' })
      return got.draft ? 'document/' + got.draft : undefined
    },
  })
}
/** A credit note for a part of an invoice: a draft to be cut down. */
export function creditPart(ctx, docId) {
  const one = invoiceOf(ctx.store, docId)
  if (one && one.standing.length) ctx.act('New credit note', () => ctx.go('document/' + addCredit(ctx.store, one.standing[one.standing.length - 1].id)))
}

/** Where an invoice stands, in a word on a colour. */
export function billMark(one, today) {
  const { now, late } = billState(one, today)
  if (now === 'late') return { word: late === 1 ? '1 day late' : late + ' days late', tone: 'bad' }
  return { open: { word: 'Open', tone: 'info' }, part: { word: 'Partly paid', tone: 'info' }, paid: { word: 'Paid', tone: 'good' }, over: { word: 'Paid too much', tone: 'warn' }, back: { word: 'Taken back', tone: 'plain' } }[now]
}
export const dueWordsOf = (ctx, one) => (one.due === todayOf(ctx) ? 'due today' : 'due ' + (one.due < todayOf(ctx) ? beenWords : dayWords)(one.due, todayOf(ctx)))
export const nWorks = (works) => count(works.length, 'project', 'projects')
export const namesOf = (ctx, id) => (id && ctx.store.get(id) ? nameOf(ctx.store, ctx.store.get(id)) : 'No client')
