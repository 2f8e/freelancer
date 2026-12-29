// Papers in lists: the quotes under Sales, and the specs or quotes of one project as a step of it.
import { paperCopy } from '../parts/pay.js'
import { restorePaper } from '../parts/paper-actions.js'
import { clientOf } from '../parts/paper-copy.js'
import { isBack, orphanVersions, papersIn, standOf, worthOf } from '../parts/paper-read.js'
import { nameOf, nextFollowUp, stateOf } from '../parts/crm-read.js'
import { quotesOf, QUIET } from '../parts/sales-read.js'
import { beenWords, dayWords, daysBetween, shortDay } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { openFields } from '../shell/forms.js'
import { createList, listPage } from '../shell/listpage.js'
import { cashOf } from './bill-make.js'
import { dateWords, many, markOf } from './common.js'
import { csvButton } from './export.js'
import { unsentMark } from './mail-marks.js'
import { newFollowUp } from './make.js'
import { drawSheets, printOnce, savePdf } from './paper-out.js'
import { acceptIt, declineIt, newQuote, quoteFor, specFor } from './paper-make.js'
import { count, currencyOf, todayOf } from './time-common.js'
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
    stand, project,
    ...(kind === 'quote' && waits ? { menu: () => [{ label: 'Accepted', icon: 'check', test: 'quote-accept', run: () => acceptIt(ctx, doc.id) }, { label: 'Declined', icon: 'x', test: 'quote-decline', run: () => declineIt(ctx, doc.id) }, project && { label: 'Plan a follow-up', icon: 'calendar', test: 'quote-follow', run: () => newFollowUp(ctx, { type: 'project', id: project.id }) }] } : {}),
  }
}

/** What somebody has, as a window: it can be read, saved and printed also when the paper itself is gone. */
export function openCopy(ctx, version) {
  const { store } = ctx
  const copy = paperCopy(store, version)
  openFields(ctx, version.id, {
    test: 'sent-copy', title: copy.paper.title + (copy.serial ? ' ' + copy.serial : ', version ' + store.value(version, 'number')),
    fields: [...(isBack(store, version) ? [{ el: h('p', { class: 'fl-dim', test: 'sent-back' }, 'Taken back, never sent. Its number is not used again.'), paint() {} }] : []), { el: h('div', { class: 'fl-sheets', test: 'sent-sheets' }, drawSheets(copy)), paint() {} }],
    actions: isBack(store, version) ? [] : [{ label: 'Save as PDF', icon: 'download', test: 'sent-pdf', always: true, run: () => ctx.act('Save as PDF', () => ctx.layers.toast('\u201c' + savePdf(ctx, copy, store.value(version, 'at')) + '\u201d is among your downloads.')) }, { label: 'Print', icon: 'print', test: 'sent-print', always: true, run: () => printOnce(ctx, copy) }],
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
    id: version.id, title: copy.paper.subject || copy.paper.title, line: [copy.to.name, 'version ' + store.value(version, 'number')].filter(Boolean).join(' \u00b7 '), mark: markOf(ctx, null, copy.paper.subject || copy.paper.title), cells: { out: dateWords(copy.day, todayOf(ctx)) }, by: { out: copy.day, amount: copy.items.some((one) => one.sum !== null) ? copy.totals.total : null }, amount: copy.items.some((one) => one.sum !== null) ? amount(copy.totals.total, copy.currency) : '', state: { word: 'Deleted', tone: 'plain' }, done: true,
    open: () => openCopy(ctx, version),
    act: doc ? { label: 'Bring it back', run: back } : null,
  }
}

const sumOf = (ctx, rows) => {
  const all = rows.map((row) => worthOf(ctx.store, ctx.store.get(row.id), row.stand)).filter(Boolean)
  return all.length > 1 && new Set(all.map((one) => one.currency || currencyOf(ctx))).size === 1 ? amount(all.reduce((sum, one) => sum + one.total, 0), all[0].currency || currencyOf(ctx)) : ''
}
/** A quote as a line of the table: when it went out, and what came back or for how long nothing has. */
function quoteRow(ctx, doc) {
  const { store } = ctx
  const today = todayOf(ctx)
  const row = paperRow(ctx, doc)
  const { stand, project } = row
  const [waits, answered] = [['out', 'late'].includes(stand.now), ['accepted', 'declined'].includes(stand.now)]
  const day = answered && store.value(doc, 'answerDay')
  const out = stand.last && store.value(stand.last, 'copy').day
  const old = waits && (stand.now === 'late' || stand.waiting >= QUIET)
  const next = waits && project && nextFollowUp(store, { type: 'project', id: project.id })
  const worth = worthOf(store, doc, stand)
  return {
    ...row, facts: [], mark: markOf(ctx, project, project ? undefined : row.title),
    line: [row.line, stand.versions.length > 1 && 'version ' + stand.versions.length, stand.changed && 'changed since'].filter(Boolean).join(' \u00b7 '),
    cells: {
      out: out ? dateWords(out, today) : '',
      answer: waits ? { text: stand.waiting ? 'waiting ' + count(stand.waiting, 'day', 'days') : 'since today', tone: old ? 'warn' : 'plain' } : day ? dateWords(day, today) : '',
      until: waits ? dateWords(stand.until, today) : '',
    },
    // those that wait longest, then those that were answered, the last answer first
    by: { out: out || null, until: (waits && stand.until) || null, answer: waits ? stand.waiting : day ? -1 - Math.max(0, daysBetween(day, today)) : null, amount: worth ? worth.total : null },
    act: old && project && !next ? { label: 'Plan a follow-up', run: () => newFollowUp(ctx, { type: 'project', id: project.id }) } : null,
  }
}
function quotesLead(ctx, rows) {
  const { out } = quotesOf(ctx.store, todayOf(ctx))
  if (!out.n) return rows.length ? 'Nobody has a quote to answer.' : ''
  const longest = Math.max(...rows.filter((row) => ['out', 'late'].includes(row.stand.now)).map((row) => row.stand.waiting))
  const late = !out.old ? '' : out.old === 1 ? (out.n === 1 ? ' It' : ' One') + ' has had no answer for ' + count(longest, 'day', 'days') + '.' : ' ' + many(out.old) + ' have had no answer for too long, the oldest for ' + count(longest, 'day', 'days') + '.'
  return many(out.n) + (out.n === 1 ? ' is' : ' are') + ' out' + (out.cents ? ', worth ' + cashOf(ctx)(out.cents) : '') + '.' + late
}
const GROUPS = [['out', 'Waiting for an answer', 'late', 'out'], ['draft', 'Not given out yet', 'draft'], ['accepted', 'Accepted', 'accepted'], ['declined', 'Declined', 'declined']]
const NONE = { out: 'No quote waits for an answer', draft: 'Every quote was given out', accepted: 'No quote was accepted yet', declined: 'No quote was declined' }

export function mountQuotes(ctx) {
  const { store } = ctx
  const all = () => store.list('document').filter((doc) => store.value(doc, 'kind') === 'quote').sort((a, b) => (a.c < b.c ? 1 : -1)).map((doc) => quoteRow(ctx, doc))
  let rows = []
  return listPage(ctx, {
    test: 'quotes', title: 'Quotes',
    lead: () => quotesLead(ctx, rows),
    action: { label: 'New quote', icon: 'plus', test: 'quotes-new', run: () => newQuote(ctx) },
    others: [csvButton(ctx, 'quotes-csv', 'quotes')],
    search: 'Search quotes',
    filters: [{ id: 'which', label: 'Which', usual: 'all', options: [{ id: 'all', label: 'All' }, { id: 'out', label: 'Waiting' }, { id: 'draft', label: 'Not given out' }, { id: 'accepted', label: 'Accepted' }, { id: 'declined', label: 'Declined' }] }],
    columns: [{ id: 'title', label: 'Quote' }, { id: 'state', label: 'State' }, { id: 'out', label: 'Given out', wide: true, down: true }, { id: 'answer', label: 'Answer', down: true }, { id: 'until', label: 'Valid until', wide: true }, { id: 'amount', label: 'Amount', down: true }],
    read({ which }) {
      rows = all()
      const lost = Array.from(new Map(orphanVersions(store, 'quote').map((one) => [store.value(one, 'document') || one.id, one])).values()).map((one) => lostRow(ctx, one)) // the newest of each paper
      const parts = GROUPS.map(([id, title, ...states]) => {
        const mine = rows.filter((row) => states.includes(row.stand.now))
        return { id, title, sum: sumOf(ctx, mine), rows: id === 'out' ? mine.sort((a, b) => b.stand.waiting - a.stand.waiting) : mine }
      })
      const picked = parts.find((one) => one.id === which)
      return {
        groups: picked ? [{ ...picked, title: '', sum: '' }] : [...parts, { id: 'lost', title: 'Deleted, but somebody has them', rows: lost }],
        counts: { which: { all: rows.length + lost.length, ...Object.fromEntries(parts.map((one) => [one.id, one.rows.length])) } },
        foot: picked && picked.sum ? 'Together ' + picked.sum : '',
      }
    },
    empty: ({ which }) => (rows.length ? { title: NONE[which] || 'No quotes' } : { title: 'No quotes yet', text: 'Say what somebody gets and what it costs. An accepted quote becomes the project, with its tasks and its budget.', actions: [{ label: 'New quote', test: 'quotes-first', icon: 'plus', run: () => newQuote(ctx) }] }),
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
  const extra = !spec && button('Extra work\u2026', { class: 'pf-btn', test: 'quote-extra', icon: 'plus', onclick: () => ctx.hooks.newExtra(projectId) })
  const quote = button('Make a quote from it', { class: 'pf-btn pf-primary', test: 'spec-to-quote', icon: 'plus', onclick: () => quoteFor(ctx, projectId) })
  const row = h('div', { class: 'fl-adds' }, spec && quote, extra, add)
  return { el: h('div', { class: 'pf-stack' }, list.el, row), paint() {
    list.paint()
    row.hidden = papersIn(store, projectId, kind).length === 0 || ctx.frozen()
    if (extra) extra.hidden = stateOf(store, store.get(projectId)) !== 'open'
    if (spec) quote.hidden = papersIn(store, projectId, 'quote').length > 0
  } }
}
/** The step in words, "Accepted, version 2" or "Agreed Nov 28": of the newest paper. It is over once somebody said yes. */
export function stepState(ctx, projectId, kind) {
  const all = papersIn(ctx.store, projectId, kind)
  if (all.length === 0) return null
  const doc = all[all.length - 1]
  const stand = standOf(ctx.store, doc, todayOf(ctx))
  const state = paperState(kind, stand)
  if (stand.now !== 'accepted') return state
  const version = stand.answered ? stand.versions.indexOf(stand.answered) + 1 : 0
  const on = ctx.store.value(doc, 'answerDay')
  return { ...state, word: state.word + (version > 1 ? ', version ' + version : on ? ' ' + shortDay(on) : ''), done: true }
}
