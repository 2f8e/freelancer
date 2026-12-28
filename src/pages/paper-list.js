// Papers in lists: the quotes under Finances, and the specs or quotes of one project as a step of it.
import { restorePaper } from '../parts/paper-actions.js'
import { clientOf } from '../parts/paper-copy.js'
import { orphanVersions, papersIn, standOf, worthOf } from '../parts/paper-read.js'
import { nameOf } from '../parts/crm-read.js'
import { beenWords, dayWords } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { openFields } from '../shell/forms.js'
import { createList, listPage } from '../shell/listpage.js'
import { csvButton } from './export.js'
import { unsentMark } from './mail-marks.js'
import { newFollowUp } from './make.js'
import { drawSheets, printOnce, savePdf } from './paper-out.js'
import { acceptIt, declineIt, newQuote, quoteFor, specFor } from './paper-make.js'
import { currencyOf, todayOf } from './time-common.js'
import { button, h } from '../shell/dom.js'

/** Where a paper stands, in a word on a colour. */
export function paperState(kind, stand) {
  if (stand.now === 'accepted') return { word: kind === 'spec' ? 'Agreed' : 'Accepted', tone: 'good' }
  if (stand.now === 'declined') return { word: 'Declined', tone: 'plain' }
  if (stand.now === 'late') return { word: 'Expired', tone: 'warn' }
  return stand.now === 'out' ? { word: 'With the client', tone: 'info' } : { word: 'Draft', tone: 'plain' }
}
export const worthWords = (ctx, worth) => (worth ? amount(worth.total, worth.currency || currencyOf(ctx)) : '')
const since = (days) => (days === 0 ? 'given out today' : days === 1 ? 'for a day' : 'for ' + days + ' days')

export function paperRow(ctx, doc) {
  const { store } = ctx
  const today = todayOf(ctx)
  const kind = store.value(doc, 'kind')
  const stand = standOf(store, doc, today)
  const project = store.get(store.value(doc, 'project') || '-')
  const client = clientOf(store, doc)
  const waits = ['out', 'late'].includes(stand.now)
  return {
    id: doc.id,
    title: store.value(doc, 'title') || nameOf(store, project),
    line: [client && nameOf(store, client), project && nameOf(store, project) !== store.value(doc, 'title') && nameOf(store, project)].filter(Boolean).join(' \u00b7 '),
    facts: [
      stand.versions.length > 1 && 'version ' + stand.versions.length,
      waits && since(stand.waiting),
      kind === 'quote' && waits && (stand.now === 'late' ? 'was valid until ' : 'valid until ') + dayWords(stand.until, today),
      ['accepted', 'declined'].includes(stand.now) && store.value(doc, 'answerDay') && beenWords(store.value(doc, 'answerDay'), today),
      stand.changed && 'changed since',
    ],
    state: unsentMark(ctx, stand.last) || paperState(kind, stand),
    amount: kind === 'quote' ? worthWords(ctx, worthOf(store, doc, stand)) : '',
    path: 'document/' + doc.id,
    stand,
    ...(kind === 'quote' && waits ? { menu: () => [{ label: 'Accepted', icon: 'check', test: 'quote-accept', run: () => acceptIt(ctx, doc.id) }, { label: 'Declined', icon: 'x', test: 'quote-decline', run: () => declineIt(ctx, doc.id) }, project && { label: 'Plan a follow-up', icon: 'calendar', test: 'quote-follow', run: () => newFollowUp(ctx, { type: 'project', id: project.id }) }] } : {}),
  }
}

/** What somebody has, as a window: it can be read, saved and printed also when the paper itself is gone. */
export function openCopy(ctx, version) {
  const { store } = ctx
  const copy = store.value(version, 'copy')
  openFields(ctx, version.id, {
    test: 'sent-copy', title: copy.paper.title + (copy.serial ? ' ' + copy.serial : ', version ' + store.value(version, 'number')),
    fields: [{ el: h('div', { class: 'fl-sheets', test: 'sent-sheets' }, drawSheets(copy)), paint() {} }],
    actions: [{ label: 'Save as PDF', icon: 'download', test: 'sent-pdf', always: true, run: () => ctx.act('Save as PDF', () => ctx.layers.toast('\u201c' + savePdf(ctx, copy, store.value(version, 'at')) + '\u201d is among your downloads.')) }, { label: 'Print', icon: 'print', test: 'sent-print', always: true, run: () => printOnce(ctx, copy) }],
  })
}
/** What somebody was sent, when the paper itself was deleted. */
function lostRow(ctx, version) {
  const { store } = ctx
  const copy = store.value(version, 'copy')
  const doc = store.get(store.value(version, 'document') || '-', { deleted: true })
  const back = () => ctx.act('Bring the paper back', () => {
    restorePaper(store, doc.id)
    ctx.sayUndo('The paper is back', 'paper')
  })
  return {
    id: version.id, title: copy.paper.subject || copy.paper.title, line: copy.to.name, facts: ['version ' + store.value(version, 'number')], amount: copy.items.some((one) => one.sum !== null) ? amount(copy.totals.total, copy.currency) : '', state: { word: 'Deleted', tone: 'plain' }, done: true,
    open: () => openCopy(ctx, version),
    act: doc ? { label: 'Bring it back', run: back } : null,
  }
}

const sumOf = (ctx, rows) => {
  const all = rows.map((row) => worthOf(ctx.store, ctx.store.get(row.id), row.stand)).filter(Boolean)
  return all.length > 1 && new Set(all.map((one) => one.currency || currencyOf(ctx))).size === 1 ? amount(all.reduce((sum, one) => sum + one.total, 0), all[0].currency || currencyOf(ctx)) : ''
}
export function mountQuotes(ctx) {
  const { store } = ctx
  return listPage(ctx, {
    test: 'quotes', title: 'Quotes',
    action: { label: 'New quote', icon: 'plus', test: 'quotes-new', run: () => newQuote(ctx) },
    others: [csvButton(ctx, 'quotes-csv', 'quotes')],
    read() {
      const rows = store.list('document').filter((doc) => store.value(doc, 'kind') === 'quote').sort((a, b) => (a.c < b.c ? 1 : -1)).map((doc) => paperRow(ctx, doc))
      const group = (id, title, ...states) => {
        const mine = rows.filter((row) => states.includes(row.stand.now))
        return { id, title, sum: sumOf(ctx, mine), rows: mine }
      }
      const lost = new Map(orphanVersions(store, 'quote').map((one) => [store.value(one, 'document') || one.id, one])) // the newest of each paper
      return { groups: [group('out', 'Waiting for an answer', 'late', 'out'), group('draft', 'Not given out yet', 'draft'), group('accepted', 'Accepted', 'accepted'), group('declined', 'Declined', 'declined'), { id: 'lost', title: 'Deleted, but somebody has them', rows: [...lost.values()].map((one) => lostRow(ctx, one)) }] }
    },
    empty: () => ({ title: 'No quotes yet', text: 'Say what somebody gets and what it costs. An accepted quote becomes the project, with its tasks and its budget.', actions: [{ label: 'New quote', test: 'quotes-first', icon: 'plus', run: () => newQuote(ctx) }] }),
  })
}
/** How many quotes somebody should look after. */
export const quotesWaiting = (ctx) => ctx.store.list('document').filter((doc) => ctx.store.value(doc, 'kind') === 'quote').map((doc) => standOf(ctx.store, doc, todayOf(ctx))).filter((stand) => stand.now === 'late' || (stand.now === 'out' && stand.waiting >= 7)).length

/** The specs or the quotes of a project, as a step of it. */
export function mountPapers(ctx, projectId, kind) {
  const { store } = ctx
  const spec = kind === 'spec'
  const list = createList(ctx, {
    test: spec ? 'project-specs' : 'project-quotes',
    read: () => ({ groups: [{ id: 'all', rows: papersIn(store, projectId, kind).reverse().map((doc) => ({ ...paperRow(ctx, doc), line: '' })) }] }),
    empty() {
      const specs = papersIn(store, projectId, 'spec').length
      if (spec) return { title: 'No spec', text: 'Write down what they get, what is not included and what you need from them. Its items become the quote. Or go on without one.', actions: [{ label: 'Write the spec', test: 'spec-first', icon: 'plus', run: () => specFor(ctx, projectId) }, { label: 'Make a quote', test: 'spec-quote', run: () => quoteFor(ctx, projectId) }] }
      return { title: 'No quote', text: specs ? 'It begins with the items of the spec: only the prices are missing.' : 'Say what they get and what it costs. When it is accepted, each item becomes a task.', actions: [{ label: specs ? 'Make the quote from the spec' : 'Make a quote', test: 'quote-first', icon: 'plus', run: () => quoteFor(ctx, projectId) }] }
    },
  })
  const add = button(spec ? 'Another spec' : 'Another quote', { class: 'pf-btn', test: spec ? 'spec-more' : 'quote-more', icon: 'plus', onclick: () => (spec ? specFor(ctx, projectId) : quoteFor(ctx, projectId, null)) })
  const quote = button('Make a quote from it', { class: 'pf-btn pf-primary', test: 'spec-to-quote', icon: 'plus', onclick: () => quoteFor(ctx, projectId) })
  const row = h('div', { class: 'fl-adds' }, spec && quote, add)
  return { el: h('div', { class: 'pf-stack' }, list.el, row), paint() {
    list.paint()
    row.hidden = papersIn(store, projectId, kind).length === 0 || ctx.frozen()
    if (spec) quote.hidden = papersIn(store, projectId, 'quote').length > 0
  } }
}
/** The step as a word: that of the newest paper. */
export function stepState(ctx, projectId, kind) {
  const all = papersIn(ctx.store, projectId, kind)
  if (all.length === 0) return null
  const best = all.map((doc) => standOf(ctx.store, doc, todayOf(ctx)))
  return paperState(kind, best[best.length - 1])
}
