// The page of a paper: written on one side, and beside it as the client will see it. Above them, where it stands and what
// comes next. On a narrow screen the two are parts of the page like the steps of a project.
import { agreeSpec, removePaper, takeAnswerBack } from '../parts/paper-actions.js'
import { missingInBill } from '../parts/bill-actions.js'
import { billCopy, invoiceOf } from '../parts/bill-read.js'
import { clientOf, KIND, numbered, toWhom } from '../parts/paper-copy.js'
import { paperCopy } from '../parts/pay.js'
import { linesOf, missingIn, papersIn, standOf, worthOf } from '../parts/paper-read.js'
import { nameOf } from '../parts/crm-read.js'
import { beenWords, dayWords } from '../parts/time-days.js'
import { amount } from '../parts/time-words.js'
import { button, fill, h } from '../shell/dom.js'
import { recordPage } from '../shell/recordpage.js'
import { billMark, correctIt, creditPart, enterPayment } from './bill-make.js'
import { mountBill, nextBill, projectsOn } from './bill.js'
import { paperMail, remindOf, sendPaper, sendVersion } from './mail.js'
import { sentWords, unsentMark } from './mail-marks.js'
import { loseIt, newFollowUp } from './make.js'
import { mountPaperEdit } from './paper-edit.js'
import { paperState, worthWords } from './paper-list.js'
import { acceptIt, declineIt, openBusiness, quoteFor } from './paper-make.js'
import { repeatIt } from './repeat.js'
import { templateIt } from './saved.js'
import { drawSheets, largerButton, printer, savePdf } from './paper-out.js'
import { count, currencyOf, todayOf } from './time-common.js'

export function mountPaper(ctx, at) {
  const { store } = ctx
  const doc = () => store.get(at.id)
  const kindOf = (rec) => store.value(rec, 'kind')
  const stand = () => standOf(store, doc(), todayOf(ctx))
  const project = (rec) => store.get(store.value(rec, 'project') || '-') || null
  const bill = !!doc() && numbered(kindOf(doc()))
  const isOut = () => stand().versions.length > 0
  let looking = null // the id of the version on show, or null for the paper as it is now

  /** What is on show: a version, or the paper as it is now. Once nothing is new, that is the last version. */
  function shownNow() {
    const rec = doc()
    if (!rec) return null
    const { versions, last, changed } = standOf(store, rec, todayOf(ctx))
    const picked = versions.find((one) => one.id === looking) || (changed ? null : last)
    return { version: picked, versions, changed, copy: picked ? paperCopy(store, picked) : billCopy(store, rec, { today: todayOf(ctx) }) }
  }
  const paper = printer(ctx, () => (doc() ? shownNow().copy : null))
  const save = () => ctx.act('Save as PDF', () => {
    const { copy, version } = shownNow()
    const name = savePdf(ctx, copy, version ? store.value(version, 'at') : new Date(ctx.now()).toISOString())
    ctx.layers.toast('\u201c' + name + '\u201d is among your downloads.' + (version ? '' : ' It says \u201cDraft\u201d.'), { key: 'paper' })
  })

  function mountPreview() {
    const seg = h('div', { class: 'pf-seg', role: 'group', 'aria-label': 'Version', test: 'paper-versions' })
    const words = h('p', { class: 'fl-dim', test: 'preview-words' })
    const sheets = h('div', { class: 'fl-sheets', test: 'preview' })
    const size = largerButton(sheets, 'preview-size')
    let drawn = ''
    let drawnSeg = ''
    const el = h('div', { class: 'pf-stack fl-preview' }, h('div', { class: 'fl-adds' }, button('Save as PDF', { class: 'pf-btn', test: 'paper-pdf', icon: 'download', onclick: () => save() }), button('Print', { class: 'pf-btn', test: 'paper-print', icon: 'print', onclick: () => paper.print() }), size), seg, words, sheets)
    return { el, paint() {
      if (!doc()) return
      const { version, versions, changed, copy } = shownNow()
      const choices = [...(changed || versions.length === 0 ? [[null, versions.length ? 'Now' : 'Draft']] : []), ...versions.slice().reverse().map((one) => [one.id, bill ? store.value(one, 'serial') || 'No number' : 'Version ' + store.value(one, 'number')])]
      const key = JSON.stringify([choices, version && version.id])
      seg.hidden = choices.length < 2
      if (key !== drawnSeg) {
        drawnSeg = key
        const had = seg.contains(document.activeElement)
        fill(seg, choices.map(([id, label]) => h('button', { type: 'button', class: 'pf-seg-btn', test: 'version-' + (id ? (bill ? label : label.slice(8)) : 'now'), 'aria-pressed': String((version ? version.id : null) === id), onclick: () => {
          looking = id
          ctx.schedule()
        } }, label)))
        if (had) seg.querySelector('[aria-pressed="true"]').focus()
      }
      words.textContent = version ? 'Given out on ' + beenWords(store.value(version, 'copy').day, todayOf(ctx)) + (sentWords(ctx, version) ? ', ' + sentWords(ctx, version) : '') + '. It stays like this.' : 'This is how they will see it.'
      const text = JSON.stringify([copy.size, copy.paper])
      if (text === drawn) return
      drawn = text
      fill(sheets, drawSheets(copy))
    } }
  }

  const accepted = { label: 'Accepted\u2026', test: 'paper-accept', icon: 'check', run: () => acceptIt(ctx, at.id) }
  const declined = { label: 'Declined', test: 'paper-decline', quiet: true, run: () => declineIt(ctx, at.id) }
  const quote = (rec) => ({ label: papersIn(store, store.value(rec, 'project'), 'quote').length ? 'Make another quote' : 'Make the quote', test: 'paper-quote', icon: 'plus', run: () => quoteFor(ctx, store.value(rec, 'project'), at.id) })
  const agreed = { label: 'Agreed', test: 'paper-agree', icon: 'check', run: () => ctx.act('Spec agreed', () => {
    agreeSpec(store, at.id, todayOf(ctx))
    ctx.sayUndo('Marked as agreed', 'paper')
  }) }

  function next(rec) {
    const mail = paperMail(ctx, at.id, stand().last)
    if (mail) return mail
    if (bill) return nextBill(ctx, rec, missingInBill(store, rec)[0], openBusiness)
    const now = stand()
    const spec = kindOf(rec) === 'spec'
    const to = toWhom(store, rec)
    const give = (n) => ({ label: (n > 1 ? 'Send version ' + n : 'Send it' + (to ? ' to ' + to : '')) + '\u2026', test: 'paper-give', run: () => {
      looking = null // the page shows what is given out
      sendPaper(ctx, at.id)
    } })
    const [missing] = missingIn(store, rec)
    const n = now.versions.length
    if (now.now === 'draft') {
      if (!missing) return { text: 'A draft. Nobody has it yet.', actions: [give(1), ...(spec && project(rec) ? [{ ...quote(rec), quiet: true }] : [])] }
      if (missing.what === 'business') return { text: missing.words, tone: 'warn', actions: [{ label: 'Add your details', test: 'paper-business', run: () => openBusiness(ctx) }] }
      return { text: 'A draft. ' + missing.words, tone: 'info', actions: [] }
    }
    const newer = now.changed && !missing ? [give(n + 1)] : []
    const quieter = (list) => list.map((one) => ({ ...one, quiet: true }))
    const changed = now.changed ? ' What you changed since is not given out.' : ''
    if (now.now === 'accepted') {
      const which = n > 1 && now.answered ? 'Version ' + store.value(now.answered, 'number') : spec ? 'The spec' : 'The quote'
      const when = store.value(rec, 'answerDay') ? ' on ' + beenWords(store.value(rec, 'answerDay'), todayOf(ctx)) : ''
      const go = project(rec) && { label: 'To the project', test: 'paper-project', icon: 'folder', run: () => ctx.go('project/' + project(rec).id + '/work') }
      return { text: which + ' was ' + (spec ? 'agreed' : 'accepted') + when + '.' + changed, tone: 'good', actions: [...(spec ? project(rec) ? [quote(rec)] : [] : go ? [go] : []), ...quieter(newer)] }
    }
    if (now.now === 'declined') return { text: 'They said no.' + (now.changed ? changed : ' Change it, and give out the next version.'), tone: 'plain', actions: [...newer, ...(project(rec) ? [{ label: 'Lost\u2026', test: 'paper-lost', quiet: true, run: () => loseIt(ctx, project(rec).id) }] : [])] }
    const has = (to || 'Your client') + ' has ' + (n > 1 ? 'version ' + n : 'it') + ' since ' + beenWords(store.value(now.last, 'copy').day, todayOf(ctx)) + '.'
    const about = project(rec) && { label: 'Plan a follow-up', test: 'paper-follow', quiet: true, run: () => newFollowUp(ctx, { type: 'project', id: project(rec).id }) }
    if (spec) return { text: has + changed, tone: 'info', actions: [...newer, ...(newer.length ? quieter([agreed]) : [agreed]), { ...quote(rec), quiet: true }].filter((one) => project(rec) || one.test !== 'paper-quote') }
    return { text: has + (now.now === 'late' ? ' It was valid until ' + beenWords(now.until, todayOf(ctx)) + '.' : ' Valid until ' + dayWords(now.until, todayOf(ctx)) + '.') + changed, tone: now.now === 'late' ? 'warn' : 'info', actions: [...(newer.length ? [...newer, ...quieter([accepted])] : [accepted]), declined, about].filter(Boolean) }
  }

  /** What was given out is not written on any more: its place is taken by what came in for it. */
  function mountInvoice() {
    const el = h('div')
    const made = {}
    return { el, paint() {
      const which = isOut() ? 'out' : 'draft'
      if (which === 'out' && kindOf(doc()) === 'credit') return void fill(el, h('div', { class: 'pf-card' }, h('p', null, 'What a credit note says stays as it is. It counts for the invoice from the day it was given out.')))
      if (!made[which]) made[which] = which === 'out' ? mountBill(ctx, at.id) : mountPaperEdit(ctx, at.id)
      if (el.firstChild !== made[which].el) fill(el, made[which].el)
      made[which].paint()
    } }
  }
  /** Beside its name on a phone: what is open once somebody has it, before that how much is on it. */
  function billPart(rec) {
    const out = bill ? invoiceOf(store, rec.id) : null
    if (out) return out.open > 0 ? { word: worthWords(ctx, { total: out.open, currency: out.currency }) + ' open', tone: 'info' } : out.payments.length ? { word: count(out.payments.length, 'payment', 'payments'), tone: 'plain' } : null
    return bill && !isOut() ? { word: count(linesOf(store, rec.id).length, 'line', 'lines'), tone: 'plain' } : null
  }
  const billsPath = (rec) => (projectsOn(store, rec.id).length === 1 ? 'project/' + projectsOn(store, rec.id)[0] + '/invoices' : 'finance/invoices')

  const page = recordPage(ctx, at, {
    test: 'paper-page',
    what: 'paper',
    name: 'title',
    up: (rec) => (bill ? (projectsOn(store, rec.id).length === 1 ? { label: nameOf(store, store.get(projectsOn(store, rec.id)[0])), path: billsPath(rec) } : { label: 'Invoices', path: billsPath(rec) }) : project(rec) ? { label: nameOf(store, project(rec)), path: 'project/' + project(rec).id + '/' + kindOf(rec) } : { label: 'Quotes', path: 'sales/quotes' }),
    state: (rec) => unsentMark(ctx, stand().last) || (invoiceOf(store, rec.id) ? billMark(invoiceOf(store, rec.id), todayOf(ctx)) : bill && isOut() ? { word: 'Given out', tone: 'plain' } : paperState(kindOf(rec), stand())),
    facts(rec) {
      const client = clientOf(store, rec)
      return [{ icon: 'comment', text: [KIND[kindOf(rec)], ...(bill ? stand().versions.map((one) => store.value(one, 'serial')) : [])].filter(Boolean).join(' ') }, { icon: 'user', text: client ? nameOf(store, client) : '' }, { icon: 'tag', text: kindOf(rec) !== 'spec' ? worthWords(ctx, worthOf(store, rec, stand())) : '' }]
    },
    next,
    tabs: [
      { id: 'write', label: bill ? KIND[kindOf(doc())] : 'Write', state: (rec) => billPart(rec), mount: () => (bill ? mountInvoice() : mountPaperEdit(ctx, at.id)) },
      { id: 'preview', label: 'Preview', aside: true, mount: mountPreview },
    ],
    first: () => 'write',
    menu(rec) {
      const now = stand()
      const out = invoiceOf(store, rec.id)
      return [
        { label: 'Save as PDF', icon: 'download', test: 'paper-menu-pdf', run: save },
        { label: 'Print', icon: 'print', test: 'paper-menu-print', run: () => paper.print() },
        kindOf(rec) === 'invoice' && { label: 'Repeat this invoice\u2026', icon: 'repeat', test: 'paper-repeat', run: () => repeatIt(ctx, at.id) },
        out && { label: out.open < 0 ? 'Enter money paid back' : 'Enter a payment', icon: 'check', test: 'paper-menu-pay', run: () => enterPayment(ctx, at.id) },
        out && out.open > 0 && { label: 'Remind them\u2026', icon: 'comment', test: 'paper-menu-remind', run: () => remindOf(ctx, at.id) },
        out && out.standing.length > 0 && out.notes.length === 0 && { label: 'Correct\u2026', icon: 'pen', test: 'paper-menu-correct', run: () => correctIt(ctx, at.id) },
        out && out.standing.length === 1 && { label: 'Credit a part\u2026', icon: 'minus', test: 'paper-menu-credit', run: () => creditPart(ctx, at.id) },
        now.last && { label: 'Send it by email\u2026', icon: 'comment', test: 'paper-menu-send', run: () => sendVersion(ctx, now.last.id) },
        project(rec) && { label: 'Copy into a new quote', icon: 'plus', test: 'paper-copy', run: () => quoteFor(ctx, project(rec).id, at.id) },
        !bill && { label: 'Save as a template\u2026', icon: 'star', test: 'paper-template', run: () => templateIt(ctx, at.id) },
        ['accepted', 'declined'].includes(now.now) && { label: 'Take the answer back', icon: 'undo', test: 'paper-unanswer', run: () => ctx.act('Take the answer back', () => {
          const off = takeAnswerBack(store, at.id)
          ctx.sayUndo('There is no answer any more' + (off.price ? ', and ' + amount(off.price, currencyOf(ctx)) + ' is off the price of the project' : off.minutes ? ', and its time is off the project' : ''), 'paper')
        }) },
        !(bill && now.versions.length) && { label: 'Delete ' + KIND[kindOf(rec)].toLowerCase(), icon: 'trash', danger: true, test: 'paper-delete', run: () => ctx.act('Delete', () => {
          const path = bill ? billsPath(rec) : project(rec) ? 'project/' + project(rec).id + '/' + kindOf(rec) : 'sales/quotes'
          const kept = now.versions.length > 0
          removePaper(store, at.id)
          ctx.go(path)
          ctx.sayUndo(KIND[kindOf(rec)] + ' deleted' + (kept ? '. What was given out is kept' : ''), 'paper')
        }) },
      ]
    },
  })
  return { ...page, leave() {
    paper.leave()
    page.leave()
  } }
}
