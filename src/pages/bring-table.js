// Bringing in a list of another program or a statement of the bank (docs/app/DESIGN.md, "Lists from other programs", "The bank
// statement"): the window that takes the file, and the one that shows what would come of it, row by row. src/parts/table-in.js
// and bank.js know what comes, and bring-bank.js how a line of the bank looks. Nothing changes until somebody
// says so, and all of it is one step of undo.
import { bringBank, canBring, planBank, signOf, usualBank } from '../parts/bank.js'
import { readDays, readTable, textOfBytes } from '../parts/table.js'
import { bringExpenses, bringPeople, canCome, COLUMNS, fold, guess, planExpenses, planPeople, usual } from '../parts/table-in.js'
import { beenWords } from '../parts/time-days.js'
import { button, fill, h } from '../shell/dom.js'
import { filePick } from '../shell/filesheets.js'
import { openFields, openForm } from '../shell/forms.js'
import { createList } from '../shell/listpage.js'
import { cashOf } from './bill-make.js'
import { BANK_GROUPS, bankLine, bankWords, openLine } from './bring-bank.js'
import { count, currencyOf, todayOf } from './time-common.js'

const LARGEST = 10e6 // bytes. A list of addresses or a year of expenses is far below it
const quote = (text) => '\u201c' + text + '\u201d'
export const isTable = (file) => /\.(csv|tsv|txt|tab|ofx|qfx|qbo|xlsx?|ods|numbers)$/i.test(file.name) // the last ones are refused with words that help
const ACCEPT = '.csv,.tsv,.txt,.ofx,.qfx,.qbo,text/csv,text/tab-separated-values,text/plain'

/** The table in a file, or an error whose words say what to do instead. */
export async function tableOf(file) {
  if (file.size > LARGEST) throw new Error('it is larger than a list of this kind can be')
  const table = readTable(textOfBytes(new Uint8Array(await file.arrayBuffer())))
  if (!table.rows.length) throw new Error('there is no row in it')
  return table
}

// ---- the file ----

const TELLS = {
  list: { title: 'Bring in a list', about: 'Clients with their contacts, or expenses, from a spreadsheet or another program. You see what would come before anything changes, and Undo takes it back.', how: 'Excel: \u201cSave as\u201d, then \u201cCSV UTF-8\u201d. Google Sheets: \u201cFile\u201d, \u201cDownload\u201d, \u201cComma-separated values\u201d. Google Contacts: \u201cExport\u201d, \u201cGoogle CSV\u201d. Other programs often call it \u201cExport\u201d.' },
  bank: { title: 'Bring in a bank statement', about: 'The app looks for the lines that paid an invoice, and for expenses. You see all of them and say what is right before anything changes, and Undo takes it back.', how: 'On the page of your bank or card, look for \u201cDownload\u201d or \u201cExport\u201d beside the transactions, and choose CSV, or a file for Quicken (QFX or OFX). A PDF cannot be read. The file stays on this computer.' },
}
/** The window that takes the file; with `picked`, that file at once. `what`: 'list' or 'bank', what somebody came for. */
export function openBringTable(ctx, picked, what = 'list') {
  const alert = h('p', { class: 'pf-fs-alert', test: 'table-error', role: 'alert', hidden: true })
  async function look(file) {
    alert.hidden = true
    try {
      const table = await tableOf(file)
      if (!sheet.isOpen()) return // closed while it was read
      sheet.close()
      openPlan(ctx, file.name, table, what)
    } catch (err) {
      fill(alert, quote(file.name) + ' cannot be brought in: ' + ((err && err.message) || 'it could not be read') + '.')
      alert.hidden = false
    }
  }
  const el = h('div', { class: 'pf-stack' },
    alert,
    h('p', { class: 'pf-fs-text', test: 'table-intro' }, TELLS[what].about),
    h('div', { class: 'pf-fs-actions' }, filePick(what === 'bank' ? 'Choose the file\u2026' : 'Choose a CSV file\u2026', { test: 'table-file', accept: ACCEPT, icon: 'folder', onFile: look })),
    h('p', { class: 'fl-dim', test: 'table-how' }, TELLS[what].how),
  )
  const sheet = openFields(ctx, 'ws', { test: 'table', title: TELLS[what].title, fields: [{ el, paint() {} }] })
  if (picked) look(picked)
}

// ---- what would come ----

const GROUPS = {
  people: [['new', 'New'], ['fills', 'Here already, and gets what is missing'], ['here', 'Here already'], ['no', 'Left out']],
  expenses: [['new', 'New'], ['like', 'Looks like one you have'], ['gone', 'You deleted these'], ['here', 'Here already'], ['no', 'Left out']],
  bank: BANK_GROUPS,
}
const NEEDS = { people: [['client', 'contact', 'first', 'last']], expenses: [['day'], ['amount']], bank: [['day'], ['amount', 'out', 'in']] } // one of each has to be there
const list = (words) => (words.length < 2 ? words.join('') : words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1])

/** What the ticked rows would make: "2 clients and 3 contacts, and 1 gets what is missing". */
function peopleWords(rows) {
  const clients = new Set(rows.filter((one) => one.state === 'new' && !one.clientId).map((one) => fold(one.name))).size
  const contacts = rows.filter((one) => one.state === 'new' && one.fill.contact && !one.contactId).length
  const fills = rows.filter((one) => one.state === 'fills').length
  return list([clients && count(clients, 'client', 'clients'), contacts && count(contacts, 'contact', 'contacts')].filter(Boolean)) + (fills ? (clients + contacts ? ', and ' : '') + fills + (fills === 1 ? ' gets' : ' get') + ' what is missing' : '')
}

function openPlan(ctx, name, table, what) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const first = guess(table)
  if (what === 'bank' && first.columns.bank.day !== null) first.kind = 'bank'
  const said = { people: new Map(), expenses: new Map(), bank: new Map() } // key of a row → whether somebody ticked it
  const changed = new Map() // key of a line of the bank → what somebody said it was
  let now = null // the values of the form
  let kept = null // { key, plan, fits }

  const column = (kind, id) => kind + '-' + id
  const columnsOf = (values, kind) => Object.fromEntries(COLUMNS[kind].map(([id]) => {
    const picked = id === 'id' ? first.columns[kind].id : values[column(kind, id)]
    return [id, picked === null || picked === undefined ? null : typeof picked === 'object' ? Number(picked.id) : picked]
  }))
  const dayCells = (values) => {
    const at = columnsOf(values, values.kind).day
    return at === null ? [] : table.rows.map((row) => row[at] || '')
  }
  const unsure = (values) => values.kind !== 'people' && readDays(dayCells(values)).unsure
  /** What would come of it, as the form stands. */
  function planOf(values) {
    const key = JSON.stringify(values)
    if (kept && kept.key === key) return kept
    const columns = columnsOf(values, values.kind)
    const how = { order: unsure(values) ? values.order : null, spent: values.spent, currency: currencyOf(ctx) }
    if (values.kind === 'bank') {
      const lines = planBank(store, table, columns, how).rows
      kept = { key, rows: lines.map((row) => ({ ...row, ...changed.get(row.key) })), fits: usualBank(lines), can: canBring }
      return kept
    }
    const rows = values.kind === 'people' ? planPeople(store, table, columns, { solo: values.solo !== false }) : planExpenses(store, table, columns, how).rows
    kept = { key, rows, fits: usual(rows), can: canCome }
    return kept
  }
  const ticked = (row) => kept.can(row) && (said[now.kind].has(row.key) ? said[now.kind].get(row.key) : kept.fits(row))
  const chosen = () => planOf(now).rows.filter(ticked)

  function rowOf(row) {
    const turn = () => {
      said[now.kind].set(row.key, !ticked(row))
      paint()
    }
    const can = kept.can(row)
    const tick = can ? { on: ticked(row), label: 'Bring in', run: turn } : null
    const no = () => ctx.layers.toast(row.state === 'here' ? 'This is here already.' : row.title + ' is left out: ' + row.why.toLowerCase() + '.', { key: 'table' })
    if (now.kind === 'bank') {
      const say = () => openLine(ctx, row, (more) => {
        changed.set(row.key, more)
        said.bank.set(row.key, true)
        kept = null
        paint()
      })
      const fixed = row.state === 'here' || row.state === 'bad'
      return { ...bankLine(ctx, row), tick, open: fixed ? no : say, act: row.state === 'in' && !row.pays ? { label: 'What for?', run: say } : null }
    }
    return {
      id: row.key, title: row.title, line: [row.day && beenWords(row.day, todayOf(ctx)), row.line].filter(Boolean).join(' \u00b7 '), amount: row.amount ? cash(row.amount) : '',
      state: row.state !== 'new' && row.why ? { word: row.why, tone: can || row.state === 'here' ? 'plain' : 'warn' } : null,
      tick, open: can ? turn : no,
    }
  }
  const rows = createList(ctx, {
    test: 'table-rows', search: 'Search the list',
    read() {
      const plan = planOf(now)
      const at = (row) => (['bad', 'alone', 'back'].includes(row.state) ? 'no' : row.state)
      return { groups: GROUPS[now.kind].map(([id, title]) => ({ id, title, rows: plan.rows.filter((row) => at(row) === id).map(rowOf) })).map((group) => ({ ...group, sum: group.rows.length ? String(group.rows.length) : '' })) }
    },
    empty: () => ({ title: 'There is nothing in it', text: 'Choose another file.' }),
  })
  const sum = h('p', { class: 'fl-table-sum', test: 'table-sum', 'aria-live': 'polite' })
  const hint = h('p', { class: 'fl-dim' })
  const allWords = h('span')
  const all = button('', { class: 'pf-btn pf-quiet', test: 'table-all', onclick: () => {
    const shown = rows.rows().filter((row) => row.tick) // with a search, those it found
    const on = !shown.some((row) => row.tick.on)
    for (const row of shown) said[now.kind].set(row.id, on)
    paint()
  } })
  all.append(allWords)
  const box = h('div', { class: 'fl-table-in', test: 'table-box' }, rows.el)
  box.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target.matches('input')) event.preventDefault() // Enter in the search does not bring it in
  })
  box.addEventListener('input', () => paint())
  function paint() {
    rows.paint()
    const some = chosen()
    const words = !some.length ? 'Nothing is ticked.' : (now.kind === 'people' ? peopleWords(some) : now.kind === 'bank' ? bankWords(ctx, some) : count(some.length, 'expense', 'expenses') + ', together ' + cash(some.reduce((cents, one) => cents + one.amount, 0))) + '.'
    if (sum.textContent !== words) sum.textContent = words
    const shown = rows.rows().filter((row) => row.tick)
    all.hidden = shown.length < 2
    hint.textContent = (now.kind === 'bank' ? 'Press a line to say what it was for. ' : '') + 'Something in the wrong place? Which column is what stands under \u201cMore\u201d.'
    allWords.textContent = shown.some((row) => row.tick.on) ? 'Untick all' : 'Tick all'
  }

  const sample = (i) => (table.rows.find((row) => row[i]) || [])[i] || ''
  const options = () => table.head.map((label, i) => ({ id: String(i), label, line: sample(i).split('\n')[0].slice(0, 40) }))
  const pick = (kind, [id, label]) => {
    const at = first.columns[kind][id]
    const group = NEEDS[kind].find((one) => one.includes(id))
    const lacks = group && group.every((one) => first.columns[kind][one] === null) && !['first', 'last', 'out', 'in'].includes(id) // what it cannot do without is in sight
    return { id: column(kind, id), label, kind: 'pick', placeholder: 'Not in it', none: 'Not in it', options, value: at === null ? null : { id: String(at), label: table.head[at] }, more: !lacks, when: (values) => values.kind === kind, required: lacks && group.length === 1 ? 'Say which column it is.' : undefined }
  }
  const dayAt = first.columns[first.kind].day ?? first.columns.expenses.day
  const cells = dayAt === null ? [] : table.rows.map((row) => row[dayAt] || '')
  const either = readDays(cells).unsure ? (cells.find((cell) => /^\d{1,2}\D\d{1,2}\D/.test(cell) && cell.split(/\D/)[0] !== cell.split(/\D/)[1]) || '3/4') : '3/4'
  openForm(ctx, {
    test: 'table-plan', title: 'What would come from ' + quote(name), size: 'wide', submit: 'Bring them in',
    fields: [
      { id: 'kind', label: 'What is in it?', kind: 'choice', value: first.kind, options: [{ id: 'people', label: 'Clients and contacts' }, { id: 'expenses', label: 'Expenses' }, { id: 'bank', label: 'A bank statement' }] },
      { id: 'order', label: 'Which comes first in ' + quote(either) + '?', kind: 'choice', value: 'mdy', options: [{ id: 'mdy', label: 'The month' }, { id: 'dmy', label: 'The day' }], when: unsure },
      { id: 'spent', label: 'How does it write what you spent?', kind: 'choice', value: signOf(table, first.columns.bank), options: [{ id: 'minus', label: 'With a minus' }, { id: 'plus', label: 'Without one' }], when: (values) => {
        const { amount, out } = columnsOf(values, values.kind)
        return values.kind === 'bank' && !table.signed && amount !== null && out === null
      } },
      { id: 'solo', label: 'Somebody without a company is a client too', kind: 'check', value: true, when: (values) => values.kind === 'people' && planPeople(store, table, columnsOf(values, 'people'), { solo: false }).some((one) => one.state === 'alone') },
      ...Object.keys(COLUMNS).flatMap((kind) => COLUMNS[kind].filter(([id]) => id !== 'id').map((one) => pick(kind, one))),
      { id: 'rows', kind: 'own', el: h('div', { class: 'pf-stack' }, h('div', { class: 'fl-table-head' }, sum, all), box, hint), paint(values) {
        now = values
        paint()
      } },
    ],
    run(values) {
      kept = null // the workspace may have changed since
      now = values
      const some = chosen()
      if (!some.length) throw new Error('nothing is ticked')
      if (values.kind === 'people') {
        const words = peopleWords(some)
        bringPeople(store, some)
        ctx.sayUndo('Brought in: ' + words, 'bring-table')
        return 'sales/clients'
      }
      if (values.kind === 'bank') {
        const words = bankWords(ctx, some)
        const done = bringBank(store, some)
        ctx.sayUndo('Written down: ' + words, 'bring-table')
        return done.payments ? 'finance/invoices' : 'finance/expenses'
      }
      ctx.sayUndo('Brought in ' + count(bringExpenses(store, some), 'expense', 'expenses'), 'bring-table')
      return 'finance/expenses'
    },
  })
}

/** The button of a page that has such a list. `type`: of its records; the empty page has a button of its own. */
export const bringButton = (ctx, test, type) => ({ label: 'Bring in a list', icon: 'merge', test, when: () => ctx.store.list(type).length > 0, run: () => openBringTable(ctx) })
export const bringFirst = (ctx, test) => ({ label: 'Bring in a list', icon: 'merge', test, run: () => openBringTable(ctx) })
export const bankButton = (ctx, test) => ({ label: 'Bank statement', icon: 'merge', test, run: () => openBringTable(ctx, null, 'bank') })
