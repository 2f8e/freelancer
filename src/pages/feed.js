// What was said, done and planned about a project or a client: beside the page where there is room, else a part of it.
// Follow-ups stand first, since they are to be done. Everything is changed in a small window, and saved at once.
import { stampTime } from '../core/clock.js'
import { removeNote, setDone } from '../parts/crm-actions.js'
import { aboutOf, feedOf, isFollowUp, isOpenFollowUp, nameOf, stateOf, timeOf } from '../parts/crm-read.js'
import { pastWords } from '../parts/crm-words.js'
import { dayOf } from '../parts/time-count.js'
import { button, h } from '../shell/dom.js'
import { sheetFrame } from '../shell/filesheets.js'
import { recordField, stateMark } from '../shell/pieces.js'
import { createRows, keepPlace } from '../shell/rows.js'
import { daySmart, dueState, emailSmart, followWords, kindWords, pathOf, todayOf } from './common.js'
import { newFollowUp, newNote } from './make.js'

/** A window with the fields of one record, changed where they stand. It closes when the record goes. */
function openFields(ctx, id, { test, title, fields, gone }) {
  const { store, layers } = ctx
  const made = fields.map((field) => recordField(ctx, { id: () => id, ...field }))
  let off = () => {}
  const sheet = layers.sheet(
    (body, close) => {
      const main = sheetFrame(body, close, title)
      main.append(
        h('div', { class: 'pf-stack' }, made.map((one) => one.el)),
        h('div', { class: 'pf-form-foot fl-foot' },
          button('Close', { class: 'pf-btn pf-primary', test: test + '-close', onclick: () => close() }),
          !ctx.frozen() && button('Delete', { class: 'pf-btn pf-quiet', test: test + '-delete', icon: 'trash', onclick: () => {
            close()
            ctx.act('Delete', gone)
          } })),
      )
    },
    { test, label: title, size: 'small', focus: 'textarea, input', onClose: () => off() },
  )
  const paint = () => (store.get(id) ? made.forEach((one) => one.paint()) : sheet.close())
  off = ctx.planfile.on('change', paint)
  paint()
}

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
    gone() {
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
    gone() {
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
  const past = h('ul', { class: 'fl-feed', test: 'feed-past' })
  const openHead = h('h3', null, 'To do')
  const pastHead = h('h3', null, 'What happened')
  const none = h('p', { class: 'fl-dim', test: 'feed-none' }, 'Write down what was said, and plan what comes next.')
  const began = h('p', { class: 'fl-dim', test: 'feed-began' })
  const buttons = h('div', { class: 'fl-feed-actions' },
    button('Note', { class: 'pf-btn', test: 'feed-note', icon: 'plus', onclick: () => newNote(ctx, about) }),
    button('Follow-up', { class: 'pf-btn', test: 'feed-follow', icon: 'plus', onclick: () => newFollowUp(ctx, about) }))
  const el = h('section', { class: 'pf-card fl-feed-box', test: 'feed', 'aria-label': 'Activity' }, h('h2', { class: 'fl-feed-title' }, 'Activity'), buttons, none, openHead, open, pastHead, past, began)
  const settle = keepPlace(ctx, el, '[data-id]')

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
      rows.arrange(open, feed.open.map((rec) => rows.of(rec, build)))
      rows.arrange(past, feed.past.map((rec) => rows.of(rec, build)))
      openHead.hidden = open.hidden = feed.open.length === 0
      pastHead.hidden = past.hidden = feed.past.length === 0
      none.hidden = feed.open.length + feed.past.length > 0
      buttons.hidden = ctx.frozen()
      const words = history()
      if (began.textContent !== words) began.textContent = words
      rows.sweep()
      settle()
    },
  }
}
