// The window "Bring in another file" (src/parts/bring-in.js says what it does). One way in for every file of the family:
// it looks at the file first, says what would come, and does nothing until a button says so. It is opened from the page
// "Home", where the button chooses the file at once, from the "⋯" menu, and from "Merge another file" when somebody
// picks another workspace there.
import { bringIn, isEmpty, planOf, readOther, recordsFor, wordsOf } from '../parts/bring-in.js'
import { hours } from '../parts/time-words.js'
import { button, fill, h } from '../shell/dom.js'
import { filePick, readFileText, sheetFrame } from '../shell/filesheets.js'
import { closedName, errorWords } from '../shell/filewords.js'
import { menuItem } from '../shell/popover.js'
import { isTable, openBringTable } from './bring-table.js'

const count = (n, one, many) => n + ' ' + (n === 1 ? one : many)
const quote = (text) => '\u201c' + closedName(text) + '\u201d'
const list = (words) => (words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1])
const para = (text, test) => h('p', { class: 'pf-fs-text', test }, text)
const APPS = { time: 'Time', freelancer: 'Freelancer' }

/** The button that chooses a file: a real file input, so it works in every browser and by keyboard. */
export const chooser = (label, test, onFile, quiet = false) => filePick(label, { test, accept: '.html,.htm,.json,.csv,.tsv,text/html,application/json,text/csv', icon: 'folder', quiet, onFile })

/** Open the window; with `picked`, on that file. */
export function openBringIn(ctx, picked) {
  const { store, layers } = ctx
  const { file } = ctx.planfile
  let view = 'pick' // 'pick', 'busy' or 'plan'
  let failed = ''
  let from = null // { fileName, text, other, plan }
  let root = null
  let main = null
  const same = h('input', { type: 'checkbox', test: 'bring-same', onchange: () => draw() })
  const revive = h('input', { type: 'checkbox', test: 'bring-revive', onchange: () => draw() })
  const billed = h('input', { type: 'checkbox', test: 'bring-billed' })
  const choice = (plan) => ({ join: same.checked ? plan.pairs.map((pair) => pair.theirs) : [], revive: revive.checked, billed: billed.checked ? new Date(ctx.now()).toISOString() : null })

  async function look(chosen) {
    if (view === 'busy') return
    if (isTable(chosen)) { // a list of another program has a window of its own
      sheet.close()
      return void openBringTable(ctx, chosen)
    }
    failed = ''
    view = 'busy'
    draw()
    try {
      const text = await readFileText(chosen)
      const other = readOther(text, ctx.now())
      const plan = planOf(store, other, ctx.now())
      from = { fileName: chosen.name, text, other, plan }
      billed.checked = false
      same.checked = plan.pairs.length > 0
      revive.checked = plan.fresh.length === 0 && plan.gone.length > 0 // it was brought in before, and undone
      view = 'plan'
    } catch (err) {
      from = null
      failed = quote(chosen.name) + ' cannot be brought in: ' + ((err && err.message) || 'it could not be read') + '.'
      view = 'pick'
    }
    draw()
    if (sheet.isOpen()) (main.querySelector('[data-test="bring-go"], [data-test="bring-merge"]') || root).focus()
  }

  /** Do it, or say why not and leave the window open. */
  async function go(run) {
    if (view === 'busy') return
    view = 'busy'
    draw()
    try {
      const said = await run()
      sheet.close()
      ctx.go('home')
      said()
    } catch (err) {
      failed = errorWords(err, 'merge') || 'Nothing was brought in: ' + ((err && err.message) || 'something went wrong') + '.'
      view = 'plan'
      draw()
      if (sheet.isOpen()) root.focus()
    }
  }

  const bring = () =>
    go(async () => {
      const plan = planOf(store, from.other, ctx.now()) // the workspace may have changed since the file was looked at
      const what = choice(plan)
      if (plan.fresh.length > what.join.length) await file.mergeFrom(recordsFor(plan, what))
      bringIn(store, plan, what)
      const words = wordsOf(plan, what)
      return () => ctx.sayUndo('Brought in ' + (list(words) || 'what was deleted') + ' from ' + quote(from.fileName) + (plan.fresh.some((rec) => rec.type === 'board') ? '. Boards are under Work' : ''), 'bring-in')
    })
  const merge = () =>
    go(async () => {
      const { changes } = await file.mergeFrom(from.text)
      return () => layers.toast(changes ? 'Merged ' + quote(from.fileName) + ': ' + count(changes, 'entry', 'entries') + ' changed' : 'Nothing had to change: everything in ' + quote(from.fileName) + ' was here already', { kind: 'note', key: 'bring-in' })
    })

  const another = (label) => chooser(label, 'bring-file', look, true)

  function planView() {
    const { fileName, plan } = from
    const title = h('h3', { class: 'pf-fs-sub', test: 'bring-title' }, (plan.name ? quote(plan.name) : quote(fileName)) + ', a file of ' + (APPS[plan.app] || 'Planfile'))
    const alert = failed && h('p', { class: 'pf-fs-alert', test: 'bring-error', role: 'alert' }, failed)
    if (plan.same) {
      return [title, alert, para('This is another copy of the workspace you are in. Merging takes over what is new in it; where both changed the same thing, the later change wins. The workspace as it is now is kept in Settings, History.', 'bring-is-copy'), h('div', { class: 'pf-fs-actions' }, button('Merge this copy', { class: 'pf-btn pf-primary', test: 'bring-merge', icon: 'merge', onclick: merge }), another('Choose another file\u2026'))]
    }
    if (plan.currency) {
      return [title, h('p', { class: 'pf-fs-alert', test: 'bring-error', role: 'alert' }, 'It counts money in ' + plan.currency.theirs + ', and this workspace in ' + plan.currency.ours + '. Amounts are not converted, so they would be wrong here. Nothing was brought in.'), h('div', { class: 'pf-fs-actions' }, another('Choose another file\u2026'))]
    }
    const what = choice(plan)
    const words = wordsOf(plan, what)
    const empty = isEmpty(plan, what)
    const names = plan.pairs.map((pair) => quote(pair.name))
    return [
      title,
      alert,
      words.length ? [para('This comes into your workspace:'), h('ul', { class: 'pf-fs-lines', test: 'bring-lines' }, words.map((word) => h('li', null, word)))] : para('There is nothing new in it.', 'bring-nothing'),
      plan.here > 0 && para(count(plan.here, 'entry is', 'entries are') + ' here already and ' + (plan.here === 1 ? 'stays as it is.' : 'stay as they are.'), 'bring-here'),
      plan.pairs.length > 0 && h('div', { class: 'pf-fs-callout', test: 'bring-pairs' }, para((names.length === 1 ? 'There is a client called ' : 'There are clients called ') + list(names) + ' in both files.'), h('label', { class: 'pf-check' }, same, h('span', null, names.length === 1 ? 'It is the same client' : 'They are the same clients'))),
      plan.gone.length > 0 && h('div', { class: 'pf-fs-callout', test: 'bring-gone' }, para(count(plan.gone.length, 'entry was', 'entries were') + ' here before and ' + (plan.gone.length === 1 ? 'was' : 'were') + ' deleted.'), h('label', { class: 'pf-check' }, revive, h('span', null, 'Bring ' + (plan.gone.length === 1 ? 'it' : 'them') + ' back'))),
      plan.work && h('div', { class: 'pf-fs-callout', test: 'bring-work' }, para('There are ' + hours(plan.work.seconds) + ' h of billable time in it. They would be offered for your next invoices.'), h('label', { class: 'pf-check' }, billed, h('span', null, 'They were billed already'))),
      plan.takesCurrency && para('This workspace will count money in ' + plan.takesCurrency + ', as that file does.', 'bring-currency'),
      plan.expiring > 0 && h('p', { class: 'pf-fs-alert', test: 'bring-expiring' }, count(plan.expiring, 'archived card is', 'archived cards are') + ' older than this workspace keeps archived cards, and will be deleted here soon.'),
      plan.unread > 0 && para(count(plan.unread, 'entry', 'entries') + ' of that file could not be read and ' + (plan.unread === 1 ? 'stays' : 'stay') + ' there.', 'bring-unread'),
      !empty && para(quote(fileName) + ' itself is not changed. From then on, work in this workspace: what is added to the other file later does not come here by itself.', 'bring-after'),
      h('div', { class: 'pf-fs-actions' }, empty ? button('Close', { class: 'pf-btn pf-primary', test: 'bring-close', onclick: () => sheet.close() }) : button('Bring it in', { class: 'pf-btn pf-primary', test: 'bring-go', icon: 'merge', onclick: bring }), another('Choose another file\u2026')),
    ]
  }

  function draw() {
    if (!main || !sheet.isOpen()) return
    const held = document.activeElement
    if (view === 'busy') fill(main, h('p', { class: 'pf-fs-empty', test: 'bring-busy', role: 'status' }, 'One moment\u2026'))
    else if (view === 'plan') fill(main, planView())
    else {
      fill(
        main,
        failed && h('p', { class: 'pf-fs-alert', test: 'bring-error', role: 'alert' }, failed),
        para('Choose a file of Planfile, Time or Freelancer, or a list of clients or expenses as CSV. You see what is in it before anything changes, and Undo takes it back.', 'bring-intro'),
        h('div', { class: 'pf-fs-actions' }, chooser(failed ? 'Choose another file\u2026' : 'Choose a file\u2026', 'bring-file', look)),
      )
    }
    if ((held === same || held === revive) && held.isConnected) held.focus()
  }

  const sheet = layers.sheet(
    (body, close) => {
      root = body
      main = sheetFrame(body, close, 'Bring in another file')
    },
    { test: 'bring-sheet', label: 'Bring in another file' },
  )
  draw()
  if (picked) look(picked)
}

/** The ways in that belong to no page: the row in the "⋯" menu, and what the window "Merge another file" leads to. */
export function mountBringIn(ctx) {
  ctx.hooks.bringIn = (file) => openBringIn(ctx, file)
  ctx.menu.push((close) =>
    ctx.frozen()
      ? null
      : menuItem(
          'Bring in another file\u2026',
          () => {
            close(true)
            openBringIn(ctx)
          },
          { test: 'menu-bring-in', icon: 'merge' },
        ),
  )
}
