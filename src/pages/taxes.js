// The page "Taxes" of Finance (docs/app/DESIGN.md, section 15, "Tax time"): what to set aside, what to pay by when, which line of the tax
// return a cost goes to, and one file with all of it for the accountant. It knows no country: that is src/parts/tax-*.js.
import { paperCopy } from '../parts/pay.js'
import { FOLDER } from '../parts/receipt.js'
import { takenBack } from '../parts/paper-read.js'
import { yearsOf } from '../parts/spend-read.js'
import { SYSTEMS } from '../parts/tax.js'
import { lineName, papersFor, readMe, receiptPaths, tablesOf } from '../parts/tax-pack.js'
import { addTax, lineFor, removeTax, saysOf, setLine, setSystem, taxSystem, taxWaiting, taxYear } from '../parts/tax-read.js'
import { shortDay } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { createZip } from '../parts/zip.js'
import { barList, figureRow } from '../shell/charts.js'
import { button, h } from '../shell/dom.js'
import { openForm } from '../shell/forms.js'
import { createList } from '../shell/listpage.js'
import { notice } from '../shell/pieces.js'
import { cashOf } from './bill-make.js'
import { dateWords } from './common.js'
import { overviewPage } from './overview.js'
import { rateSmart } from './paper-make.js'
import { pdfBytes } from './paper-out.js'
import { count, currencyOf, moneySmart, pastSmart, todayOf } from './time-common.js'
import { yearStep } from './year.js'

const PLAIN = { mode: 'numeric', read: (text) => {
  const m = /^\d{1,3}(?:,?\d{3})*$|^\d{1,7}$/.exec(String(text).trim())
  return m ? { value: Number(m[0].replace(/,/g, '')) } : { problem: 'Not a number. Try \u201c1200\u201d.' }
}, show: (n) => String(n) }
const hundredth = (share) => Math.round(share * 100) + '%'

/** The questions of a system for a year. Only the first ones are asked at once. */
export function askTaxes(ctx, system, year) {
  const { store } = ctx
  const says = saysOf(store, year)
  const asked = system.ask(year)
  const kinds = { money: moneySmart(ctx), rate: rateSmart, number: PLAIN }
  openForm(ctx, {
    test: 'taxes', title: 'Your taxes in ' + year, submit: 'Keep it', intro: system.about,
    fields: asked.map(({ kind, hint, value = null, ...one }) => (kind === 'choice' ? { ...one, kind, value: says[one.id] || value } : { ...one, kind: 'smart', value: says[one.id] ?? value, ...kinds[kind], placeholder: hint || '' })),
    run(values) {
      const next = { ...says }
      for (const { id } of asked) {
        if (values[id] === null || values[id] === undefined) delete next[id]
        else next[id] = values[id]
      }
      setSystem(store, system.id, year, next)
      ctx.sayUndo('Your taxes are worked out from that', 'taxes')
    },
  })
}

/** Tax that somebody paid, for a year. `about`: { amount } to begin with. */
export function payTax(ctx, year, about = {}) {
  const { store } = ctx
  const system = taxSystem(store)
  openForm(ctx, {
    test: 'tax-paid', title: 'Tax you paid for ' + year, submit: 'Enter it', intro: 'You pay it with your tax office. Here it is only written down, and it is no expense.',
    fields: [
      { id: 'amount', label: 'How much?', kind: 'smart', value: about.amount || null, required: 'Say how much it was.', ...moneySmart(ctx) },
      { id: 'day', label: 'When did you pay it?', kind: 'smart', value: todayOf(ctx), required: 'Say which day it was.', ...pastSmart(ctx) },
      system.states && { id: 'to', label: 'Who got it?', kind: 'choice', value: 'federal', options: [{ id: 'federal', label: 'The IRS' }, { id: 'state', label: 'Your state' }] },
      { id: 'note', label: 'Confirmation number or note', more: true },
    ].filter(Boolean),
    run({ amount: cents, day, to, note }) {
      if (!(cents > 0)) throw new Error('say how much it was')
      addTax(store, { year, day, amount: cents, to: to === 'state' ? 'state' : null, note })
      ctx.sayUndo(cashOf(ctx)(cents) + ' entered for ' + year, 'taxes')
    },
  })
}

/** Which line of the tax return a kind of cost goes to. */
function chooseLine(ctx, system, kind) {
  const { store } = ctx
  const now = lineFor(store, system, kind)
  const none = { id: 'none', label: 'Not a cost of the business' }
  const lines = system.lines ? system.lines.filter((one) => one.picked).map((one) => ({ id: one.id, label: one.label, line: 'Line ' + one.id })) : [{ id: 'yes', label: 'A cost of the business' }]
  const all = [...lines, none]
  const given = all.find((one) => one.id === now) || all[0]
  openForm(ctx, {
    test: 'tax-line', title: kind || 'Without a kind', submit: 'Keep it', intro: 'All expenses of this kind go there, in every year.',
    fields: [system.lines ? { id: 'line', label: 'Line of your tax return', kind: 'pick', value: given, required: 'Choose a line.', options: () => all } : { id: 'line', label: 'What is it?', kind: 'choice', value: given.id, options: all }],
    run({ line }) {
      const id = line.id || line
      setLine(store, system, kind, id === 'yes' ? null : id)
      ctx.sayUndo((kind || 'Costs without a kind') + ': ' + (id === 'none' ? 'not counted' : id === 'yes' ? 'counted' : 'line ' + id), 'taxes')
    },
  })
}

/** All of a year in one file. Receipts come out of the folder; what is not there is named in it. */
async function pack(ctx, year) {
  const { store } = ctx
  const folder = ctx.planfile.folder(FOLDER)
  const now = taxYear(store, year, todayOf(ctx))
  const at = new Date(ctx.now()).toISOString()
  const paths = Array.from(new Set(receiptPaths(store, now)))
  if (paths.length && folder.state === 'prompt') await folder.allow() // the press on the button is the click the browser asks for
  const zip = createZip(new Date(ctx.now()))
  const papers = papersFor(store, year)
  const gone = []
  for (const path of paths) {
    const file = folder.state === 'ready' ? await folder.file(path) : null
    if (file) zip.add('Receipts/' + path, new Uint8Array(await file.arrayBuffer()), file)
    else gone.push(path)
  }
  for (const { name, text } of tablesOf(store, now)) zip.add(name, new TextEncoder().encode(text))
  for (const version of papers) {
    const { name, bytes } = pdfBytes(paperCopy(store, version), at)
    zip.add('Invoices/' + name.replace(/\//g, ' '), bytes)
  }
  const receipts = paths.length - gone.length
  const words = readMe(now, { business: store.value(store.get('ws'), 'name') || '', currency: currencyOf(ctx), day: todayOf(ctx), unsent: takenBack(store).filter((one) => String(store.value(one, 'at')).startsWith(String(now.year))).map((one) => store.value(one, 'serial')), papers: papers.length, receipts, gone, others: now.books.others.map((one) => amount(one.came, one.currency)) })
  zip.add('Read me.txt', new TextEncoder().encode('\ufeff' + words))
  const name = folder.download(['Taxes ' + year + '.zip'], new Blob(zip.parts(), { type: 'application/zip' }))
  ctx.layers.toast('\u201c' + name + '\u201d is among your downloads, with ' + count(papers.length, 'invoice', 'invoices') + ' and ' + count(receipts, 'receipt', 'receipts') + '.' + (gone.length ? ' ' + count(gone.length, 'receipt was', 'receipts were') + ' not found: \u201cRead me.txt\u201d names ' + (gone.length === 1 ? 'it' : 'them') + '.' : ''), { key: 'export' })
}

/** The card on Home for a day to pay that is near or has passed. */
export function taxCards(ctx) {
  const found = taxWaiting(ctx.store, todayOf(ctx))
  if (!found || ctx.frozen()) return []
  const { year, due } = found
  const late = due.state === 'late'
  return [{
    id: 'tax-' + due.id, kind: 'tax', title: 'Your estimated tax ' + (late ? 'was' : 'is') + ' due ' + dateWords(due.day, todayOf(ctx)), text: 'For ' + shortDay(due.first) + ' to ' + shortDay(due.last) + ', ' + year + '. It is an estimate.', amount: cashOf(ctx)(due.rest), name: 'Taxes ' + year, line: taxSystem(ctx.store).name, mark: { text: '%', colour: null },
    state: late ? { word: 'Late', tone: 'bad' } : null, open: () => showTaxes(ctx, year), act: { label: 'I paid it\u2026', icon: 'check', run: () => payTax(ctx, year, { amount: due.rest }) },
  }]
}
export function showTaxes(ctx, year) {
  ctx.state.set({ 'year:shown': year })
  ctx.go('finance/taxes')
}

export function mountTaxes(ctx) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const today = () => todayOf(ctx)
  const year = yearStep(ctx, 'taxes')
  let now = null
  const card = (test, title, words, ...kids) => h('section', { class: 'pf-card', test }, h('header', { class: 'fl-card-head' }, h('h2', null, title), words), kids)
  const dim = (test) => h('p', { class: 'fl-dim', test })
  const say = (el, words) => {
    if (el.textContent !== words) el.textContent = words
    el.hidden = !words
  }

  const figures = figureRow('taxes-figures')
  const bars = barList('taxes-parts')
  const from = dim('taxes-from')
  const answers = button('Change what it comes from\u2026', { class: 'pf-btn', test: 'taxes-answers', icon: 'pen', onclick: () => askTaxes(ctx, now.system, now.year) })
  const other = button('', { class: 'pf-btn pf-quiet', test: 'taxes-other', onclick: () => askTaxes(ctx, SYSTEMS.find((one) => one.id !== now.system.id), now.year) })
  const cost = card('taxes-year', 'What the year comes to', h('span', { class: 'fl-dim' }, 'an estimate'), bars.el, from, h('div', { class: 'fl-adds' }, answers, other))
  function paintYear() {
    bars.paint(now.estimate.rows.map((one, i) => ({ id: one.id, label: one.label, words: cash(one.cents), value: Math.max(0, one.cents), colour: i === 0 ? 0 : i === 1 ? 3 : 5 })))
    const left = cash(now.expected)
    say(from, { over: left + ' was left in ' + now.year + ', before taxes.', said: 'You expect ' + left + ' to be left this year, before taxes.', last: 'The year has only begun: this is for ' + left + ', as much as was left last year.', 'so far': 'If the year goes on as it did, ' + left + ' is left at its end, before taxes.' }[now.guess])
    for (const one of [answers, other]) one.hidden = ctx.frozen()
    other.textContent = SYSTEMS.find((one) => one.id !== now.system.id).name
  }

  const STATES = { paid: { word: 'Covered', tone: 'good' }, late: { word: 'Late', tone: 'bad' }, next: { word: 'Next', tone: 'info' }, later: { word: 'Later', tone: 'plain' } }
  const dues = createList(ctx, {
    test: 'taxes-dues',
    read: () => ({ groups: [{ id: 'all', rows: now.dues.map((one) => ({
      id: one.id, title: dateWords(one.day, today()), line: 'for ' + shortDay(one.first) + ' to ' + shortDay(one.last), state: STATES[one.state], amount: one.rest > 0 ? cash(one.rest) : '',
      act: ['late', 'next'].includes(one.state) ? { label: 'I paid it', run: () => payTax(ctx, now.year, { amount: one.rest }) } : null,
    })) }] }),
    empty: () => ({ title: '', text: '' }),
  })
  const paid = createList(ctx, {
    test: 'taxes-paid',
    read: () => ({ groups: [{ id: 'paid', title: 'What you paid', sum: cash(now.paid), rows: now.payments.map((rec) => ({
      id: rec.id, title: cash(store.value(rec, 'amount') || 0), line: [dateWords(store.value(rec, 'day'), today()), store.value(rec, 'to') === 'state' && 'to your state', store.value(rec, 'note')].filter(Boolean).join(' \u00b7 '),
      menu: () => [{ label: 'Delete', icon: 'trash', test: 'tax-delete', danger: true, run: () => ctx.act('Delete the payment', () => {
        removeTax(store, rec.id)
        ctx.sayUndo('Tax payment deleted', 'taxes')
      }) }],
    })) }] }),
    empty: () => ({ title: '', text: '' }),
  })
  const when = card('taxes-when', 'When to pay', null, dues.el, paid.el)

  const lines = createList(ctx, {
    test: 'taxes-lines',
    read() {
      const { system, books } = now
      const row = (one, line) => ({ id: line.id + ' ' + one.kind, title: one.kind || 'Without a kind', amount: cash(one.spent), done: line.id === 'none', act: { label: 'Change', run: () => chooseLine(ctx, system, one.kind) } })
      const extra = (one, line, i) => ({ id: line.id + ' extra ' + i, title: one.words, line: 'from your answers', amount: cash(one.cents), act: { label: 'Change', run: () => askTaxes(ctx, system, now.year) } })
      return { groups: books.lines.map((line) => ({ id: 'line ' + line.id, title: (system.lines && line.id !== 'none' ? 'Line ' + line.id + ', ' : '') + lineName(system, line.id), sum: line.id === 'none' ? 'not counted' : cash(line.cents), rows: [...line.kinds.map((one) => row(one, line)), ...line.extra.map((one, i) => extra(one, line, i))] })) }
    },
    empty: () => ({ title: 'No costs in ' + now.year, text: 'What you spend stands here by the line of your tax return it belongs to.', actions: [{ label: 'To the expenses', test: 'taxes-expenses', run: () => ctx.go('finance/expenses') }] }),
  })
  const large = notice('taxes-large')
  const costs = h('section', { class: 'fl-ahead-list', test: 'taxes-costs' }, h('h2', { class: 'fl-ahead-title' }, 'What counts as a cost'), large.el, lines.el)

  const packSays = dim('taxes-pack-says')
  const notes = dim('taxes-notes')
  const go = button('Make the file (ZIP)', { class: 'pf-btn pf-primary', test: 'taxes-pack-go', icon: 'download', onclick: async () => {
    go.disabled = true // many receipts take a while
    try {
      await ctx.act('Make the file for your accountant', () => pack(ctx, now.year))
    } finally {
      go.disabled = false
    }
  } })
  const hand = card('taxes-pack', 'For your accountant', null, packSays, h('div', { class: 'fl-adds' }, go), notes)
  const money = notice('taxes-currency')
  const over = h('div', { class: 'fl-over', 'data-even': 'true' }, cost, when)

  const none = createList(ctx, {
    test: 'taxes-none',
    read: () => ({ groups: [] }),
    empty: () => ({ title: 'Know what to set aside', text: 'From what comes in and what you spend, this page works out how much of it goes to taxes, what to pay by when, and puts everything for your accountant into one file. Where do you pay taxes?', actions: ctx.frozen() ? [] : SYSTEMS.map((one) => ({ label: one.name, test: 'taxes-' + one.id, run: () => askTaxes(ctx, one, year.shown()) })) }),
  })
  const { el, head } = overviewPage(ctx, {
    head: { test: 'taxes', title: 'Taxes', others: [{ label: 'Enter a tax payment', icon: 'check', test: 'taxes-pay', when: () => !!now, run: () => payTax(ctx, now.year) }] },
    parts: [year.el, money.el, figures.el, over, costs, hand, none.el],
  })
  function paintFigures() {
    const next = now.dues.find((one) => one.rest > 0 && ['late', 'next'].includes(one.state))
    figures.paint([
      { id: 'aside', label: now.over ? 'Still to pay' : 'Set aside now', value: cash(now.aside), line: now.paid > 0 ? cash(now.paid) + ' is paid already' : 'for ' + cash(Math.max(0, now.books.profit)) + ' that is left so far' },
      { id: 'share', label: 'Of what is left', value: hundredth(now.share), line: 'goes to taxes, about' },
      { id: 'whole', label: 'The whole year', value: cash(now.estimate.total), line: 'if ' + cash(now.expected) + ' is left' },
      ...(now.dues.length ? [{ id: 'next', label: 'Next payment', value: next ? cash(next.rest) : 'None', line: next ? (next.state === 'late' ? 'was due ' : 'by ') + dateWords(next.day, today()) : 'nothing is needed now', tone: next && next.state === 'late' ? 'bad' : null }] : []),
    ])
  }
  return {
    el,
    paint() {
      now = taxYear(store, year.shown(), today())
      year.paint(yearsOf(store, Number(today().slice(0, 4))))
      for (const one of [year.el, costs, hand]) one.hidden = !now
      const able = !!now && now.currency
      for (const one of [figures.el, over]) one.hidden = !able
      none.el.hidden = !!now
      head.paint(now ? 'An estimate, and no tax advice.' + (now.system.currency ? ' ' + now.system.name + '.' : '') : '')
      if (!now) return void none.paint()
      money.paint(able ? null : { tone: 'warn', text: 'What is worked out for the ' + now.system.name + ' is in ' + now.system.currency + ', and this workspace counts in ' + currencyOf(ctx) + '. So there is no estimate, only your costs and the file.', actions: ctx.frozen() ? [] : [{ label: 'Choose another country', test: 'taxes-currency-other', run: () => askTaxes(ctx, SYSTEMS.find((one) => !one.currency), now.year) }] })
      if (able) {
        paintFigures()
        paintYear()
        when.querySelector('h2').textContent = now.dues.length ? 'When to pay' : 'Paid ahead'
        when.hidden = !now.dues.length && !now.payments.length
        over.setAttribute('data-one', String(when.hidden))
        dues.el.hidden = !now.dues.length
        dues.paint()
        paid.el.hidden = !now.payments.length
        paid.paint()
      }
      const { system } = now
      large.paint(now.large.length ? { text: count(now.large.length, 'thing', 'things') + ' you bought cost more than ' + cash(system.large.cents) + ': ' + now.large.map((one) => (one.text || one.who || one.category).split('\n')[0]).join(', ') + '. That usually belongs on line ' + system.large.line + ' and may count over several years. Ask your accountant.' } : null)
      lines.paint()
      const [papers, receipts] = [papersFor(store, now.year).length, receiptPaths(store, now).length]
      say(packSays, 'One file with a summary, what came in, what you spent' + (papers ? ', ' + count(papers, 'invoice', 'invoices') : '') + (receipts ? ', ' + count(receipts, 'receipt', 'receipts') : '') + '. It stays on your computer until you send it to somebody.' + (now.contractors.length ? ' You paid ' + now.contractors.map((one) => one.name).join(', ') + ' ' + cash(now.report.cents) + ' or more: ' + now.report.words + ' may be due.' : ''))
      say(notes, [...system.notes(now.year), now.books.undated ? count(now.books.undated, 'payment or expense has no day and is', 'payments or expenses have no day and are') + ' not in here.' : ''].filter(Boolean).join(' '))
    },
  }
}
