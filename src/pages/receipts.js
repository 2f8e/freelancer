// Receipts (docs/app/DESIGN.md, "Receipts"): files in a folder beside the workspace. Here are the field of an expense that adds and
// shows them, the look at one, and the window "Receipts" with what the folder and the workspace do not agree on. The folder
// is the skeleton's (planfile.folder): it never overwrites or deletes anything.
import { addReceipt, compare, FOLDER, freePath, lacksReceipt, likely, readName, receiptPath, receiptsOf, removeReceipt } from '../parts/receipt.js'
import { beenWords } from '../parts/time-days.js'
import { button, h, icon } from '../shell/dom.js'
import { filePick } from '../shell/filesheets.js'
import { openFields, openForm } from '../shell/forms.js'
import { createList } from '../shell/listpage.js'
import { notice } from '../shell/pieces.js'
import { cashOf } from './bill-make.js'
import { count, todayOf } from './time-common.js'

const ACCEPT = 'image/*,.pdf,application/pdf'
const quote = (text) => '\u201c' + text + '\u201d'
const kindOf = (path) => (/\.pdf$/i.test(path) ? 'pdf' : /\.(png|jpe?g|gif|webp)$/i.test(path) ? 'image' : null)
const folderOf = (ctx) => ctx.planfile.folder(FOLDER)
const inWords = (path) => path.split('/').slice(0, -1).map((one) => ', ' + quote(one)).join('')

/** What there is to say about the folder, and the button that goes on; null when it can be used. */
function toDo(ctx, test) {
  const folder = folderOf(ctx)
  const choose = (label) => ({ label, icon: 'folder', test: test + '-choose', run: () => ctx.act('Choose a folder', () => folder.choose()) })
  if (folder.state === 'none') return { text: 'Receipts go into a folder on this computer, sorted by year and named by day, shop and amount. Choose where, best beside your file.', actions: [choose('Choose a folder\u2026')] }
  if (folder.state === 'prompt') return { text: 'Your browser asks once more before this page may use the folder ' + quote(folder.place) + '.', actions: [{ label: 'Open the folder', icon: 'folder', test: test + '-allow', run: () => ctx.act('Open the folder', () => folder.allow()) }] }
  if (folder.state === 'lost') return { tone: 'warn', text: 'The folder ' + quote(folder.place) + ' is not there now. Is its drive connected?', actions: [{ label: 'Look again', icon: 'folder', test: test + '-again', run: () => folder.list().catch(() => {}) }, { ...choose('Choose another\u2026'), quiet: true }] }
  return null
}
const AWAY = 'This browser cannot write into a folder. The receipt goes to your downloads under the right name: move it into \u201cReceipts\u201d beside your file. On a computer, Chrome and Edge do that by themselves.'

/** Do something when the folder changes, for as long as `el` is on the page. */
function follow(ctx, el, paint) {
  let was = false
  const off = folderOf(ctx).onChange(() => {
    was = was || el.isConnected
    if (was && !el.isConnected) off()
    else paint()
  })
  folderOf(ctx).ready().then(paint)
}

/** Put a file into the folder, named after its expense: { day, payee, text, category, amount }. → what the workspace keeps of it */
export async function keepFile(ctx, expense, file) {
  const folder = folderOf(ctx)
  const names = receiptPath(expense, file.name)
  if (folder.state !== 'unsupported') return { path: await folder.save(names, file), name: file.name, size: file.size }
  const free = freePath(ctx.store, names.join('/')).split('/')
  const last = folder.download(free, file)
  ctx.layers.toast('The receipt is among your downloads: ' + quote(last) + '. Move it into ' + quote(FOLDER) + ', ' + quote(free[0]) + ', beside your file.', { key: 'receipt' })
  return { path: [...free.slice(0, -1), last].join('/'), name: file.name, size: file.size }
}

// ---- looking at one ----

/** Draw a picture as wide as it needs to be read, the right way up. What is no picture says so. */
async function draw(canvas, file) {
  try {
    const image = await createImageBitmap(file)
    const scale = Math.min(1, 1600 / image.width)
    canvas.width = Math.round(image.width * scale)
    canvas.height = Math.round(image.height * scale)
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    image.close()
  } catch {
    canvas.replaceWith(h('p', { class: 'fl-dim', test: 'receipt-broken' }, 'This picture cannot be read.'))
  }
}

/** What a file looks like, or that it cannot be shown here. `more`: a second button. */
function preview(ctx, path, file, more = null) {
  const kind = kindOf(path)
  if (!kind) return h('div', { class: 'pf-stack' }, h('p', { class: 'fl-dim' }, 'A file of this kind cannot be shown here.'), more && h('div', { class: 'pf-fs-actions' }, more))
  const open = h('div', { class: 'pf-fs-actions' }, button('Open in a tab', { class: 'pf-btn', test: 'receipt-tab', icon: 'text', onclick: () => folderOf(ctx).show(path, file) }), more)
  if (kind === 'pdf') return open
  const canvas = h('canvas', { class: 'fl-receipt', test: 'receipt-image', role: 'img', 'aria-label': 'The receipt' })
  draw(canvas, file)
  return h('div', { class: 'pf-stack' }, canvas, open)
}
const notHere = (ctx, path) => (folderOf(ctx).state === 'unsupported' ? 'This browser cannot look into folders. The receipt is ' : 'It is not in the folder on this computer. It belongs into ') + quote(FOLDER) + inWords(path) + ' as ' + quote(path.split('/').pop()) + '.'

export const showReceipt = (ctx, path) => ctx.act('Open the receipt', async () => {
  const folder = folderOf(ctx)
  if (folder.state === 'prompt') await folder.allow() // the press on the row is the click the browser asks for
  const file = folder.state === 'unsupported' ? null : await folder.file(path)
  if (!file) return void ctx.layers.toast(notHere(ctx, path), { key: 'receipt' })
  openFields(ctx, 'ws', { test: 'receipt', title: path.split('/').pop(), size: 'wide', fields: [{ el: preview(ctx, path, file, button('Save a copy', { class: 'pf-btn', test: 'receipt-copy', icon: 'download', onclick: () => folder.download(path.split('/'), file) })), paint() {} }] })
})

// ---- the field of an expense ----

/** The button that takes a file, or what has to be done before. */
function adder(ctx, test, label, onFile) {
  const first = notice(test + '-folder')
  const pick = h('div', { class: 'pf-fs-actions' }, filePick(label, { test: test + '-file', accept: ACCEPT, icon: 'plus', quiet: true, onFile }))
  const away = h('p', { class: 'fl-dim', test: test + '-away' }, AWAY)
  return { els: [first.el, pick, away], paint() {
    const now = toDo(ctx, test)
    const frozen = ctx.frozen()
    first.paint(frozen ? null : now)
    pick.hidden = !!now || frozen
    away.hidden = folderOf(ctx).state !== 'unsupported' || frozen
  } }
}

/** The receipts of an expense that is there. */
export function receiptsField(ctx, expenseId) {
  const { store } = ctx
  const seen = new Map() // path → whether it is in the folder
  const add = adder(ctx, 'receipts', 'Add a receipt\u2026', (file) => ctx.act('Add the receipt', async () => {
    const v = (field) => store.value(store.get(expenseId), field)
    const kept = await keepFile(ctx, { day: v('day') || todayOf(ctx), payee: v('payee'), text: v('text'), category: v('category'), amount: v('amount') || 0 }, file)
    addReceipt(store, expenseId, kept)
    seen.delete(kept.path)
    ctx.sayUndo('The receipt is ' + (folderOf(ctx).state === 'unsupported' ? 'written down' : 'in the folder'), 'receipts')
  }))
  const list = createList(ctx, {
    test: 'receipts',
    read: () => ({ groups: [{ id: 'all', rows: receiptsOf(store, expenseId).map((rec) => {
      const path = store.value(rec, 'path')
      return {
        id: rec.id, title: path.split('/').pop(), line: store.value(rec, 'name') && store.value(rec, 'name') !== path.split('/').pop() ? 'was ' + quote(store.value(rec, 'name')) : '',
        state: seen.get(path) === false ? { word: 'Not in the folder here', tone: 'warn' } : null, open: () => showReceipt(ctx, path),
        menu: () => [{ label: 'Take it off', icon: 'x', test: 'receipt-off', run: () => ctx.act('Take the receipt off', () => {
          removeReceipt(store, rec.id)
          ctx.sayUndo('Taken off. The file stays in the folder', 'receipts')
        }) }],
      }
    }) }] }),
    empty: () => ({ title: '', text: 'No receipt yet.' }),
  })
  const el = h('div', { class: 'pf-stack', test: 'expense-receipts' }, h('span', { class: 'pf-field-label' }, 'Receipts'), list.el, add.els)
  function paint() {
    if (!store.get(expenseId)) return
    list.paint()
    list.el.hidden = !receiptsOf(store, expenseId).length
    add.paint()
    if (folderOf(ctx).state !== 'ready') return
    for (const rec of receiptsOf(store, expenseId)) {
      const path = store.value(rec, 'path')
      if (seen.has(path)) continue
      seen.set(path, null)
      folderOf(ctx).file(path).then((file) => {
        seen.set(path, !!file)
        paint()
      }, () => seen.delete(path))
    }
  }
  follow(ctx, el, paint)
  return { el, paint }
}

/** The field of an expense that is only being written: it holds the file until `keep(expense)`. */
export function receiptHolder(ctx) {
  let file = null
  const name = h('span', { class: 'fl-receipt-name', test: 'new-expense-receipt-name' })
  const held = h('div', { class: 'fl-receipt-held' }, icon('check'), name, button('', { class: 'pf-icon-btn', test: 'new-expense-receipt-off', icon: 'x', label: 'Take the receipt off', onclick: () => {
    file = null
    paint()
  } }))
  const add = adder(ctx, 'new-expense-receipt', 'Add the receipt\u2026', (picked) => {
    file = picked
    paint()
  })
  const el = h('div', { class: 'pf-stack', test: 'new-expense-receipts' }, h('span', { class: 'pf-field-label' }, 'Receipt'), held, add.els)
  function paint() {
    held.hidden = !file
    name.textContent = file ? file.name : ''
    add.paint()
    if (file) for (const one of add.els) one.hidden = true
  }
  follow(ctx, el, paint)
  return { el, paint, keep: async (expense) => (file ? [await keepFile(ctx, expense, file)] : []) }
}

// ---- the window ----

/** Give a file that is in the folder to an expense. */
async function giveTo(ctx, path) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const file = await folderOf(ctx).file(path)
  if (!file) return void ctx.layers.toast(notHere(ctx, path), { key: 'receipt' })
  const says = readName(path)
  const label = (rec) => [store.value(rec, 'payee') || store.value(rec, 'text') || store.value(rec, 'category') || 'Expense', cash(store.value(rec, 'amount') || 0)].join(', ')
  const all = likely(store, says)
  const sure = all[0] && says.amount !== null && store.value(all[0], 'amount') === says.amount && lacksReceipt(store, all[0]) ? all[0] : null
  openForm(ctx, {
    test: 'give-receipt', title: path.split('/').pop(), submit: 'It belongs to this one', size: 'wide',
    fields: [
      { id: 'look', kind: 'own', el: preview(ctx, path, file) },
      { id: 'expense', label: 'For which expense?', kind: 'pick', placeholder: 'Who was paid, or how much', required: 'Choose the expense it belongs to.', value: sure && { id: sure.id, label: label(sure) }, options: () => all.map((rec) => ({ id: rec.id, label: label(rec), line: [store.value(rec, 'day') && beenWords(store.value(rec, 'day'), todayOf(ctx)), !lacksReceipt(store, rec) && 'has one'].filter(Boolean).join(' \u00b7 ') })) },
    ],
    run({ expense }) {
      addReceipt(store, expense.id, { path, name: path.split('/').pop(), size: file.size })
      ctx.sayUndo('It belongs to ' + label(store.get(expense.id)) + ' now', 'receipts')
    },
  })
}

/** The window "Receipts": the folder, and what it and the workspace do not agree on. `newExpense(found)`: write one down for a file. */
export function openReceipts(ctx, newExpense) {
  const { store } = ctx
  const folder = folderOf(ctx)
  let paths = null // what is in the folder, once it was looked at
  let looking = false
  const first = notice('receipts-folder')
  const lead = h('p', { class: 'pf-fs-text', test: 'receipts-lead' })
  const fresh = (path) => ctx.act('New expense', async () => {
    const file = await folder.file(path)
    newExpense({ path, name: path.split('/').pop(), size: file ? file.size : null, ...readName(path) })
  })
  const list = createList(ctx, {
    test: 'receipts-odd', search: 'Search the files',
    read() {
      if (paths === null) return { groups: [] }
      const { lone, gone } = compare(store, paths)
      return { groups: [
        { id: 'lone', title: 'In the folder, and with no expense', rows: lone.map((path) => ({ id: path, title: path.split('/').pop(), line: path.split('/').slice(0, -1).join(', '), open: () => ctx.act('Open the receipt', () => giveTo(ctx, path)), act: { label: 'New expense', run: () => fresh(path) } })) },
        { id: 'gone', title: 'Not in the folder on this computer', rows: gone.map((rec) => ({ id: rec.id, title: store.value(rec, 'path').split('/').pop(), line: store.value(store.get(store.value(rec, 'expense')) || rec, 'payee') || '', open: () => ctx.layers.toast(notHere(ctx, store.value(rec, 'path')), { key: 'receipt' }) })) },
      ] }
    },
    empty: () => (paths === null ? { text: '' } : { title: 'Everything is where it belongs', text: 'Files you put into that folder yourself, such as photos from your phone, are listed here, to be given to an expense.' }),
  })
  const other = button('Another folder\u2026', { class: 'pf-btn', test: 'receipts-other', icon: 'folder', onclick: () => ctx.act('Choose a folder', () => folder.choose()) })
  const stop = button('Stop using it', { class: 'pf-btn pf-quiet', test: 'receipts-stop', onclick: () => ctx.act('Stop using the folder', async () => {
    await folder.forget()
    ctx.layers.toast('The folder is no longer used here. What is in it stays.', { key: 'receipt' })
  }) })
  const ways = h('div', { class: 'pf-fs-actions' }, other, stop)
  const el = h('div', { class: 'pf-stack' }, first.el, lead, list.el, ways)
  function paint() {
    const now = toDo(ctx, 'receipts')
    first.paint(folder.state === 'unsupported' ? { text: AWAY } : now)
    const ready = folder.state === 'ready'
    for (const one of [lead, list.el, ways]) one.hidden = !ready
    if (!ready) return void (paths = null)
    const bare = store.list('expense').filter((rec) => lacksReceipt(store, rec)).length
    const n = paths === null ? 0 : compare(store, paths).found
    lead.textContent = paths === null ? 'Looking into the folder\u2026' : (n ? count(n, 'receipt is', 'receipts are') : 'No receipt is') + ' in ' + quote(folder.place) + (folder.place.toLowerCase() === FOLDER.toLowerCase() ? '' : ', in ' + quote(FOLDER)) + '. ' + (bare ? count(bare, 'expense has', 'expenses have') + ' none yet.' : 'No expense is without one.')
    list.paint()
  }
  async function look() {
    if (looking || folder.state !== 'ready') return
    looking = true
    paths = await folder.list().catch(() => null)
    looking = false
    paint()
  }
  follow(ctx, el, () => {
    paint()
    look()
  })
  openFields(ctx, 'ws', { test: 'receipts-window', title: 'Receipts', size: 'wide', fields: [{ el, paint }] })
}
