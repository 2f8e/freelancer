// What was said, done and planned about a project or a client: beside the page where there is room, else a part of it.
// Follow-ups stand first, since they are to be done. Everything is changed in a small window, and saved at once.
import { stampTime } from '../core/clock.js'
import { removeNote, setDone } from '../parts/crm-actions.js'
import { eventsOf } from '../parts/clients-read.js'
import { KIND, numbered } from '../parts/paper-copy.js'
import { amount } from '../parts/time-words.js'
import { aboutOf, feedOf, isFollowUp, isOpenFollowUp, nameOf, stateOf, timeOf } from '../parts/crm-read.js'
import { pastWords } from '../parts/time-days.js'
import { dayOf } from '../parts/time-count.js'
import { button, h } from '../shell/dom.js'
import { openFields } from '../shell/forms.js'
import { stateMark } from '../shell/pieces.js'
import { createRows, keepPlace } from '../shell/rows.js'
import { daySmart, dueState, emailSmart, followWords, kindWords, pathOf } from './common.js'
import { todayOf } from './time-common.js'
import { openPayment } from './bill-make.js'
import { openCopy } from './paper-list.js'
import { currencyOf } from './time-common.js'
import { openMail } from './mail.js'
import { mailMark } from './mail-marks.js'
import { newFollowUp, newNote } from './make.js'

export function openNote(ctx, id) {
  const { store } = ctx
  const rec = store.get(id)
  if (!rec) return
  const follow = isFollowUp(store, rec)
  openFields(ctx, id, {
    test: 'edit-note', title: kindWords(store, rec),
    fields: [
      { field: 'text', label: follow ? 'Next step' : 'What was said or done', what: follow ? 'follow-up' : 'note', long: true, test: 'edit-note-text' },
      ...(follow ? [{ field: 'due', label: 'When', what: 'follow-up', test: 'edit-note-due', keep: true, ...daySmart(ctx) }] : []),
    ],
    remove() {
      removeNote(store, id)
      ctx.sayUndo(follow ? 'Follow-up deleted' : 'Note deleted', 'note')
    },
  })
}
export function openContact(ctx, id) {
  openFields(ctx, id, {
    test: 'edit-contact', title: 'Contact',
    fields: [
      { field: 'name', label: 'Name', what: 'contact', keep: true, test: 'edit-contact-name' },
      { field: 'role', label: 'Role', what: 'contact', test: 'edit-contact-role' },
      { field: 'email', label: 'Email', what: 'contact', test: 'edit-contact-email', ...emailSmart },
      { field: 'phone', label: 'Phone', what: 'contact', type: 'tel', test: 'edit-contact-phone' },
    ],
    remove() {
      ctx.store.tx('Delete contact', (t) => t.remove(id))
      ctx.sayUndo('Contact deleted', 'contact')
    },
  })
}

/** Tick a follow-up off, and say so with Undo. */
export function finishFollowUp(ctx, id) {
  ctx.act('Follow-up done', () => {
    setDone(ctx.store, id, true, ctx.now())
    ctx.sayUndo('Follow-up done', 'note')
  })
}

export function mountFeed(ctx, about) {
  const { store } = ctx
  const rows = createRows(store)
  const open = h('ul', { class: 'fl-feed', test: 'feed-open' })
  const past = h('ul', { class: 'fl-feed fl-feed-past', test: 'feed-past' })
  const openHead = h('h3', null, 'To do')
  const pastHead = h('h3', null, 'What happened')
  const none = h('p', { class: 'fl-dim', test: 'feed-none' }, 'Write down what was said, and plan what comes next.')
  const began = h('p', { class: 'fl-dim', test: 'feed-began' })
  const buttons = h('div', { class: 'fl-feed-actions' },
    button('Note', { class: 'pf-btn', test: 'feed-note', icon: 'plus', onclick: () => newNote(ctx, about) }),
    button('Follow-up', { class: 'pf-btn', test: 'feed-follow', icon: 'plus', onclick: () => newFollowUp(ctx, about) }))
  const el = h('section', { class: 'pf-card fl-feed-box', test: 'feed', 'aria-label': 'Activity' }, h('h2', { class: 'fl-feed-title' }, 'Activity'), buttons, none, openHead, open, pastHead, past, began)
  const settle = keepPlace(ctx, el, '[data-id]')

  /** What was written to them by email stands among what was said: a click shows it whole. */
  function buildMail({ id }) {
    const text = h('span', { class: 'fl-feed-text', test: 'feed-text' })
    const head = h('span', { class: 'fl-feed-head', test: 'feed-head' })
    const state = stateMark('feed-mail')
    const main = h('button', { type: 'button', class: 'fl-feed-main', test: 'feed-email', title: 'Read it', onclick: () => openMail(ctx, id) }, text, head)
    return {
      el: h('li', { class: 'fl-feed-row', test: 'feed-row', id }, main, h('span', { class: 'fl-feed-side' }, state.el)),
      paint(rec) {
        const mark = mailMark(ctx, rec)
        const words = 'Email to ' + (store.value(rec, 'toName') || store.value(rec, 'to')) + ' \u00b7 ' + pastWords(dayOf(mailTime(rec)), todayOf(ctx))
        if (text.textContent !== store.value(rec, 'subject')) text.textContent = store.value(rec, 'subject')
        if (head.textContent !== words) head.textContent = words
        state.paint(mark.tone === 'good' ? null : mark)
      },
    }
  }
  /** What the papers and payments say happened: "Quote accepted", "$2,400 came in for 2026-A012". A press leads to it. */
  const wordsOf = (one) => {
    if (one.kind === 'paid') {
      const cents = store.value(one.payment, 'amount') || 0
      return amount(Math.abs(cents), one.bill.currency || currencyOf(ctx)) + (cents < 0 ? ' paid back for ' : ' came in for ') + (one.bill.serial || 'an invoice')
    }
    if (one.kind === 'answer') return KIND[store.value(one.doc, 'kind')] + ' ' + (one.answer === 'declined' ? 'declined' : store.value(one.doc, 'kind') === 'spec' ? 'agreed' : 'accepted')
    const kind = store.value(one.version, 'kind')
    const number = store.value(one.version, 'number')
    return KIND[kind] + (numbered(kind) ? ' ' + (store.value(one.version, 'serial') || '') : number > 1 ? ', version ' + number : '') + ' given out'
  }
  function openEvent(one) {
    if (one.kind === 'paid') return openPayment(ctx, one.payment.id)
    const doc = one.kind === 'answer' ? one.doc : store.get(store.value(one.version, 'document') || '-')
    if (doc) ctx.go('document/' + doc.id)
    else openCopy(ctx, one.version)
  }
  const events = new Map() // id → its row, made once
  function eventRow(one) {
    if (!events.has(one.id)) {
      let now = one
      const text = h('span', { class: 'fl-feed-text', test: 'feed-text' })
      const head = h('span', { class: 'fl-feed-head', test: 'feed-head' })
      events.set(one.id, { el: h('li', { class: 'fl-feed-row', test: 'feed-row', id: one.id, 'data-event': one.kind }, h('button', { type: 'button', class: 'fl-feed-main', test: 'feed-event', onclick: () => openEvent(now) }, text, head)), paint(next) {
        now = next
        if (text.textContent !== wordsOf(now)) text.textContent = wordsOf(now)
        const day = pastWords(now.day, todayOf(ctx))
        if (head.textContent !== day) head.textContent = day
      } })
    }
    events.get(one.id).paint(one)
    return events.get(one.id).el
  }
  const mailTime = (rec) => Date.parse(store.value(rec, 'doneAt') || store.value(rec, 'at')) || 0
  const mails = () => store.list('message', { where: { [about.type]: about.id } })

  function build({ id }) {
    const head = h('span', { class: 'fl-feed-head', test: 'feed-head' })
    const due = stateMark('feed-due')
    const text = h('span', { class: 'fl-feed-text', test: 'feed-text' })
    const main = h('button', { type: 'button', class: 'fl-feed-main', test: 'feed-edit', title: 'Change', onclick: () => openNote(ctx, id) }, text, head)
    const where = button('', { class: 'fl-feed-where', test: 'feed-where', onclick: () => ctx.go(pathOf(aboutOf(store, store.get(id)))) })
    const done = button('Done', { class: 'pf-btn', test: 'feed-done', onclick: () => finishFollowUp(ctx, id) })
    const again = button('Not done', { class: 'pf-btn pf-quiet', test: 'feed-again', onclick: () => ctx.act('Follow-up not done', () => setDone(store, id, false, ctx.now())) })
    return {
      el: h('li', { class: 'fl-feed-row', test: 'feed-row', id }, main, where, h('span', { class: 'fl-feed-side' }, due.el, done, again)),
      paint(rec) {
        const waiting = isOpenFollowUp(store, rec)
        const on = aboutOf(store, rec)
        const day = pastWords(dayOf(timeOf(store, rec)), todayOf(ctx))
        const say = (node, words) => {
          if (node.textContent !== words) node.textContent = words
        }
        say(text, isFollowUp(store, rec) ? followWords(store, rec) : store.value(rec, 'text') || 'Empty note')
        say(head, waiting ? '' : kindWords(store, rec) + (isFollowUp(store, rec) ? ' done' : '') + ' \u00b7 ' + day)
        head.hidden = waiting
        due.paint(waiting ? dueState(ctx, rec) : null)
        done.hidden = !waiting || ctx.frozen()
        again.hidden = waiting || !isFollowUp(store, rec) || ctx.frozen()
        // On the page of a client, a note about a project says which
        where.hidden = !on || on.id === about.id
        if (!where.hidden) say(where, nameOf(store, on))
      },
    }
  }
  /** Where it began, and what was decided last: the records say when that was. */
  function history() {
    const rec = store.get(about.id)
    if (!rec) return ''
    const said = (words, stamp) => words + ' ' + pastWords(dayOf(stampTime(stamp)), todayOf(ctx))
    const state = rec.type === 'project' && rec.fu && rec.fu.state && rec.fu.state !== rec.c ? { lead: 'Back to a lead', open: 'Work began', done: 'Finished', lost: 'Lost' }[stateOf(store, rec)] : ''
    return [state && said(state, rec.fu.state), said('Added', rec.c)].filter(Boolean).join(' \u00b7 ')
  }
  return {
    el,
    paint() {
      const feed = feedOf(store, about)
      const story = eventsOf(store, about)
      const when = (rec) => (rec.at && !rec.type ? rec.at : rec.type === 'message' ? mailTime(rec) : timeOf(store, rec))
      const happened = [...feed.past, ...mails(), ...story].sort((a, b) => when(b) - when(a))
      for (const id of events.keys()) if (!story.some((one) => one.id === id)) events.delete(id)
      rows.arrange(open, feed.open.map((rec) => rows.of(rec, build)))
      rows.arrange(past, happened.map((rec) => (rec.type ? rows.of(rec, rec.type === 'message' ? buildMail : build) : eventRow(rec))))
      openHead.hidden = open.hidden = feed.open.length === 0
      pastHead.hidden = past.hidden = happened.length === 0
      none.hidden = feed.open.length + happened.length > 0
      buttons.hidden = ctx.frozen()
      const words = history()
      if (began.textContent !== words) began.textContent = words
      rows.sweep()
      settle()
    },
  }
}
