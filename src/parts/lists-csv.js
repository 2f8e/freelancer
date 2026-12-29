// The lists of the app as CSV files, for a spreadsheet or somebody else's program. Pure. Each is made from the records and
// not from what a row on the screen says, so a day is a day, an amount a plain number, and nothing is rounded for reading.
// Notes, what somebody asked for and why work was lost are in none of them: those are in the data as JSON (data-json.js).
import { billState, bookOf, moneyOf } from './bill-read.js'
import { boardName, projectOf, timeByCard } from './board-home.js'
import { clientOf, contactOf, contactsOf, nameOf, stateOf } from './crm-read.js'
import { clientOf as paperFor, titleOfPaper, totalsOf } from './paper-copy.js'
import { itemsOf, standOf, takenBack } from './paper-read.js'
import { receiptWords } from './receipt.js'
import { csvField, spent } from './time-report.js'
import { plainMoney } from './time-words.js'

const has = (x) => x !== null && x !== undefined
const currencyOf = (store) => (store.get('ws') && store.value(store.get('ws'), 'currency')) || 'USD'
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

// ---- what a cell can be ----

const text = (value) => csvField(has(value) ? value : '')
const plain = (value) => csvField(has(value) ? value : '', false) // a day, a number or an id of our own
const cash = (cents) => (has(cents) ? plainMoney(cents) : '')
const inHours = (seconds) => (seconds / 3600).toFixed(2)
const yes = (value) => (value === true ? 'yes' : 'no')

/** `columns`: [[name, (one) => cell]] → { csv, rows }. It begins with a mark by which Excel knows it is UTF-8. */
function sheet(list, columns) {
  const lines = [columns.map(([name]) => name), ...list.map((one) => columns.map(([, cell]) => cell(one)))]
  return { csv: '\ufeff' + lines.map((cells) => cells.join(',')).join('\r\n') + '\r\n', rows: list.length }
}

// ---- the lists ----

/** Clients: one row for each contact, so that every address to write to has its own, and one for a client without any. */
export function clientsCsv(store, clients) {
  const v = (rec, field) => (rec ? store.value(rec, field) : null)
  const list = clients.flatMap((client) => {
    const people = contactsOf(store, client.id)
    return (people.length ? people : [null]).map((contact) => ({ client, contact }))
  })
  const made = sheet(list, [
    ['client', ({ client }) => text(v(client, 'name'))],
    ['contact', ({ contact }) => text(v(contact, 'name'))],
    ['role', ({ contact }) => text(v(contact, 'role'))],
    ['contact_email', ({ contact }) => text(v(contact, 'email'))],
    ['contact_phone', ({ contact }) => text(v(contact, 'phone'))],
    ['client_email', ({ client }) => text(v(client, 'email'))],
    ['client_phone', ({ client }) => text(v(client, 'phone'))],
    ['website', ({ client }) => text(v(client, 'website'))],
    ['address', ({ client }) => text(v(client, 'address'))],
    ['client_id', ({ client }) => plain(client.id)],
  ])
  return { ...made, rows: clients.length }
}

export function projectsCsv(store, projects) {
  const v = (rec, field) => store.value(rec, field)
  const times = spent(store)
  const fixed = (rec) => v(rec, 'billing') === 'fixed'
  return sheet(projects.map((rec) => ({ rec, ...moneyOf(store, rec.id) })), [
    ['project', ({ rec }) => text(nameOf(store, rec))],
    ['client', ({ rec }) => text(nameOf(store, clientOf(store, rec)))],
    ['contact', ({ rec }) => text(nameOf(store, contactOf(store, rec)))],
    ['state', ({ rec }) => stateOf(store, rec)],
    ['billing', ({ rec }) => v(rec, 'billing')],
    ['rate', ({ rec }) => (fixed(rec) ? '' : cash(v(rec, 'rate')))],
    ['price', ({ rec }) => (fixed(rec) ? cash(v(rec, 'price')) : '')],
    ['budget_hours', ({ rec }) => (has(v(rec, 'budget')) ? (v(rec, 'budget') / 60).toFixed(2) : '')],
    ['begins', ({ rec }) => v(rec, 'start') || ''],
    ['finish_by', ({ rec }) => v(rec, 'due') || ''],
    ['hours', ({ rec }) => inHours(times.get(rec.id) || 0)],
    ['billed_before_tax', ({ billed }) => cash(billed)],
    ['paid_before_tax', ({ paid }) => cash(paid)],
    ['currency', () => text(currencyOf(store))],
    ['source', ({ rec }) => text(v(rec, 'source'))],
    ['id', ({ rec }) => plain(rec.id)],
  ])
}

/** Quotes, by their papers and by versions whose paper was deleted. An amount is what somebody was sent, else what is written now. */
export function quotesCsv(store, records, today) {
  const v = (rec, field) => store.value(rec, field)
  const list = records.map((rec) => {
    if (rec.type === 'version') {
      const copy = v(rec, 'copy')
      return { rec, copy, state: 'deleted', title: copy.paper.subject || '', client: copy.to ? copy.to.name : '', number: v(rec, 'number'), totals: copy.totals, currency: copy.currency }
    }
    const stand = standOf(store, rec, today)
    const held = stand.answered || stand.last
    const copy = held ? v(held, 'copy') : null
    const state = { draft: 'draft', out: 'waiting', late: 'expired', accepted: 'accepted', declined: 'declined' }[stand.now]
    return { rec, copy, state, title: titleOfPaper(store, rec), client: copy ? copy.to.name : nameOf(store, paperFor(store, rec)), number: held ? v(held, 'number') : null, totals: copy ? copy.totals : totalsOf(itemsOf(store, rec), v(rec, 'taxRate')), currency: copy ? copy.currency : currencyOf(store) }
  })
  return sheet(list, [
    ['client', (one) => text(one.client)],
    ['title', (one) => text(one.title)],
    ['version', (one) => plain(one.number)],
    ['state', (one) => one.state],
    ['date', (one) => plain(one.copy && one.copy.day)],
    ['valid_until', (one) => plain(one.copy && one.copy.until)],
    ['answered', (one) => plain(one.rec.type === 'document' ? v(one.rec, 'answerDay') : null)],
    ['net', (one) => cash(one.totals.net)],
    ['tax', (one) => cash(one.totals.tax)],
    ['total', (one) => cash(one.totals.total)],
    ['currency', (one) => text(one.currency)],
    ['id', (one) => plain(one.rec.id)],
  ])
}

const BILL_WORDS = { open: 'open', part: 'partly paid', late: 'late', paid: 'paid', over: 'paid too much', back: 'taken back' }
/**
 * What was given out: a row for each number, a credit note below zero. What was paid and what is open stands once for each
 * invoice, on its last number, so every column can be added up. A draft is no invoice and is left out.
 * An invoice that was taken back before anybody got it has its number and no amount.
 */
export function invoicesCsv(store, today) {
  const v = (rec, field) => store.value(rec, field)
  const book = bookOf(store)
  const row = (version, sign, one) => ({ version, copy: v(version, 'copy'), sign, one: one && one.last.id === version.id ? one : null, whose: one })
  const list = [
    ...Array.from(book.invoices.values()).flatMap((one) => one.versions.map((version) => row(version, 1, one))),
    ...book.notes.map((version) => row(version, -1, null)),
    ...takenBack(store).map((version) => ({ version, sign: 1, unsent: true, copy: { ...(v(version, 'copy') || { day: String(v(version, 'at') || '').slice(0, 10), paper: {} }), totals: {} } })),
  ].sort((a, b) => byText(a.copy.day || '', b.copy.day || '') || byText(v(a.version, 'serial') || '', v(b.version, 'serial') || ''))
  return sheet(list, [
    ['number', ({ version }) => text(v(version, 'serial'))],
    ['type', ({ sign }) => (sign < 0 ? 'credit note' : 'invoice')],
    ['date', ({ copy }) => plain(copy.day)],
    ['due', ({ copy, sign }) => (sign < 0 ? '' : plain(copy.due))],
    ['client', ({ copy }) => text(copy.to && copy.to.name)],
    ['title', ({ copy }) => text(copy.paper.subject)],
    ['net', ({ copy, sign, unsent }) => (unsent ? '' : cash(sign * (copy.totals.net || 0)))],
    ['tax', ({ copy, sign, unsent }) => (unsent ? '' : cash(sign * (copy.totals.tax || 0)))],
    ['total', ({ copy, sign, unsent }) => (unsent ? '' : cash(sign * (copy.totals.total || 0)))],
    ['paid', ({ one }) => (one ? cash(one.paid) : '')],
    ['open', ({ one }) => (one ? cash(one.open) : '')],
    ['currency', ({ copy }) => text(copy.currency)],
    ['state', ({ version, one, whose, unsent }) => (unsent ? 'never sent' : one ? BILL_WORDS[billState(one, today).now] : whose && !whose.standing.includes(version) ? 'taken back' : '')],
    ['corrects', ({ copy }) => text(copy.corrects && copy.corrects.serial)],
    ['id', ({ version }) => plain(version.id)],
  ])
}

export function expensesCsv(store, expenses) {
  const v = (rec, field) => store.value(rec, field)
  const book = bookOf(store)
  const projectOn = (rec) => (has(v(rec, 'project')) ? store.get(v(rec, 'project')) : undefined)
  const list = expenses.slice().sort((a, b) => byText(v(a, 'day') || '', v(b, 'day') || '') || byText(a.id, b.id))
  return sheet(list, [
    ['date', (rec) => plain(v(rec, 'day'))],
    ['payee', (rec) => text(v(rec, 'payee'))],
    ['what', (rec) => text(v(rec, 'text'))],
    ['category', (rec) => text(v(rec, 'category'))],
    ['amount', (rec) => cash(v(rec, 'amount'))],
    ['currency', () => text(currencyOf(store))],
    ['way', (rec) => text(v(rec, 'way'))],
    ['receipt', (rec) => text(receiptWords(store, rec))],
    ['project', (rec) => text(projectOn(rec) ? nameOf(store, projectOn(rec)) : v(rec, 'projectName'))],
    ['client', (rec) => text(projectOn(rec) && nameOf(store, clientOf(store, projectOn(rec))))],
    ['billable', (rec) => yes(v(rec, 'billable'))],
    ['billed_on', (rec) => text((book.spent.get(rec.id) || []).filter((one) => one.sent).map((one) => one.serial).join(' '))],
    ['id', (rec) => plain(rec.id)],
  ])
}

/** The cards of these boards, list by list. What is archived and what is only a pattern for new cards is left out. */
export function cardsCsv(store, boards) {
  const v = (rec, field) => store.value(rec, field)
  const names = (ids) => (Array.isArray(ids) ? ids : []).map((id) => store.get(id)).filter(Boolean).map((rec) => nameOf(store, rec)).join('; ')
  const times = timeByCard(store)
  const list = boards.flatMap((board) => store.children(board.id, 'list').filter((rec) => v(rec, 'archived') !== true).map((on) => ({ board, on })))
    .flatMap(({ board, on }) => store.children(on.id, 'card').filter((card) => v(card, 'archived') !== true && v(card, 'template') !== true).map((card) => ({ board, on, card, checks: store.children(card.id, 'check') })))
  return sheet(list, [
    ['board', ({ board }) => text(boardName(store, board))],
    ['project', ({ board }) => text(projectOf(store, board) && nameOf(store, projectOf(store, board)))],
    ['list', ({ on }) => text(v(on, 'name'))],
    ['card', ({ card }) => text(v(card, 'title'))],
    ['done', ({ card }) => yes(v(card, 'done'))],
    ['start', ({ card }) => plain(v(card, 'start'))],
    ['due', ({ card }) => plain(v(card, 'due'))],
    ['labels', ({ card }) => text(names(v(card, 'labels')))],
    ['people', ({ card }) => text(names(v(card, 'assignees')))],
    ['estimate', ({ card }) => plain(v(card, 'estimate'))],
    ['hours', ({ card }) => inHours((times.get(card.id) || { seconds: 0 }).seconds)],
    ['checks_done', ({ checks }) => plain(checks.filter((one) => v(one, 'done') === true).length)],
    ['checks', ({ checks }) => plain(checks.length)],
    ['id', ({ card }) => plain(card.id)],
  ])
}
