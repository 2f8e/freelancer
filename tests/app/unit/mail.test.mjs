// Emails (src/parts/mail-*.js, src/services/smtp2go.js): what is said, where one stands, and what the mail service is asked. The rule
// above all: what was begun and not answered never goes out again by itself.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { mergeData } from '../../../src/core/merge.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { createServices } from '../../../src/platform/services.js'
import { addInvoice, issue } from '../../../src/parts/bill-actions.js'
import { remindedAt, unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addWork, removeClient } from '../../../src/parts/crm-actions.js'
import { arrivedMail, askAgain, beginMail, cancelMail, keepMail, putMail, settleMail } from '../../../src/parts/mail-actions.js'
import { GOING_MS, goesByItself, mailOf, mailState, mailsOf, OLD_MS, readEmails } from '../../../src/parts/mail-read.js'
import { fillIn, MAIL_NAMES, MAIL_TEXTS, mailFor, mailValues } from '../../../src/parts/mail-words.js'
import { SERVICES } from '../../../src/services/index.js'

const t = suite('mail')
let seed = 5
const T0 = Date.UTC(2027, 0, 20, 15)
function world(data = emptyData(SCHEMA), client = 'aaaa', from = T0) {
  let ms = from
  const now = () => (ms += 2000)
  return createStore({ data, clock: createClock({ now, client }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
}
const HOW = { today: '2027-01-20', now: T0 }
const LAPTOP = { id: 'one', name: 'Laptop' }
const DESK = { id: 'two', name: 'Office' }
const v = (store, id, field) => store.value(store.get(id), field)
const LETTER = { toName: 'Anna Smith', to: 'anna@smith.example', cc: null, subject: 'Invoice', text: 'Hi Anna' }
/** An invoice that is given out with an email, in one step. */
function begun() {
  const store = world()
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio' }))
  const client = addClient(store, { name: 'Smith Bakery', contact: 'Anna Smith', email: 'anna@smith.example' })
  const shop = addWork(store, { name: 'Shop', client: { id: client }, billing: 'fixed', price: 480000 })
  const [work] = unbilled(store)
  const invoice = addInvoice(store, { client: { id: client }, picks: [{ work, price: 480000, times: [] }] })
  let id = null
  const got = issue(store, invoice, { ...HOW, also: (x, version, serial) => (id = putMail(x, store, version, { ...LETTER, subject: 'Invoice ' + serial }, { device: LAPTOP, now: T0 })) })
  return { store, client, shop, invoice, version: got.version, id }
}
const at = (store, id, note = null, now = T0 + 1000) => mailState(store, store.get(id), now, note)
const goes = (store, id, more = {}) => goesByItself(store, store.get(id), { now: T0 + 1000, device: 'one', note: null, ...more })

// ---- one step, and final ----
{
  const { store, client, shop, invoice, version, id } = begun()
  t.eq([v(store, id, 'subject'), v(store, id, 'version'), v(store, id, 'document'), v(store, id, 'customer'), v(store, id, 'project'), v(store, id, 'deviceName')], ['Invoice 2027-A001', version, invoice, client, shop, 'Laptop'], 'the email knows its version, whom and what it is about, and who sends it')
  while (store.canUndo) store.undo()
  t.eq([!!store.get(id), !!store.get(version)], [true, true], 'Undo reaches neither of them')
  beginMail(store, id, T0)
  settleMail(store, id, { state: 'sent', service: 'SMTP2GO', answer: 'x1', at: T0 + 500 })
  while (store.canUndo) store.undo()
  t.eq([at(store, id), v(store, id, 'doneAt'), mailOf(store, version).id], ['sent', '2027-01-20T15:00:00.500Z', id], 'nor what became of it')
  t.throws(() => askAgain(store, id, { device: LAPTOP, now: T0 }), 'E_VALIDATION', 'what was sent is not sent again')
  settleMail(store, id, { state: 'failed', at: T0 })
  t.eq(at(store, id), 'sent', 'and no late answer takes it back')
}

// ---- where it stands ----
{
  const { store, id } = begun()
  const rec = () => store.get(id)
  t.eq([at(store, id), goes(store, id), goes(store, id, { device: 'two' }), goes(store, id, { now: T0 + OLD_MS + 1 })], ['waiting', true, false, false], 'it waits, and goes out by itself on its own device, but not after days')
  const noted = { n: 1, at: T0 }
  t.eq([at(store, id, noted), at(store, id, noted, T0 + GOING_MS + 1)], ['going', 'unsure'], 'once this browser noted it, it is on its way, and later nobody knows')
  t.eq([goes(store, id, { note: noted }), goes(store, id, { note: noted, now: T0 + GOING_MS + 1 })], [false, false], 'also when the file says that it waits: an older file, or a draft that was thrown away')
  t.eq(at(store, id, { n: 1, at: T0, said: { state: 'sent' } }), 'sent', 'what this browser knows counts')
  beginMail(store, id, T0)
  t.eq([at(store, id), at(store, id, null, T0 + GOING_MS + 1), goes(store, id, { now: T0 + GOING_MS + 1 })], ['going', 'unsure', false], 'another device sees in the file that it was begun')
  t.eq(at(store, id, null, T0 - 3600000), 'unsure', 'a clock that is wrong does not leave it on its way for ever')
  settleMail(store, id, { state: 'unsure', answer: 'no answer', at: T0 })
  t.eq([at(store, id), goes(store, id)], ['unsure', false], 'nobody knows')
  askAgain(store, id, { device: DESK, now: T0 + 5000 })
  t.eq([at(store, id), store.value(rec(), 'attempt'), goes(store, id), goes(store, id, { device: 'two' })], ['waiting', 2, false, true], 'somebody has it sent from another device: it is that one now')
  t.eq(at(store, id, { n: 1, at: T0, said: { state: 'unsure' } }), 'waiting', 'what was noted about the first try does not count for the second')
  t.eq(at(store, id, { n: 1, at: T0, said: { state: 'sent' } }), 'sent', 'but when the first one arrived, there is no second')
  settleMail(store, id, { state: 'failed', service: 'SMTP2GO', answer: 'no such address', at: T0 })
  t.eq([at(store, id), v(store, id, 'answer')], ['failed', 'no such address'], 'a refusal keeps its reason')
  askAgain(store, id, { device: LAPTOP, now: T0, mail: { ...LETTER, to: 'b@smith.example' } })
  t.eq([v(store, id, 'to'), v(store, id, 'answer'), v(store, id, 'attempt')], ['b@smith.example', null, 3], 'and can be put right')
  cancelMail(store, id)
  t.eq([at(store, id), goes(store, id)], ['cancelled', false], 'one that is cancelled does not go out')
}
{
  const { store, id, invoice, version } = begun()
  settleMail(store, id, { state: 'unsure', at: T0 })
  arrivedMail(store, id, T0)
  t.eq(at(store, id), 'sent', 'somebody can say that it arrived')
  t.eq(remindedAt(store, invoice), null, 'nobody was reminded')
  const two = keepMail(store, version, { ...LETTER, kind: 'reminder' }, { device: LAPTOP, now: T0 + 86400000 })
  t.eq([remindedAt(store, invoice), mailOf(store, version).id], [null, id], 'a reminder that waits is none yet, and says nothing about whether they have the invoice')
  settleMail(store, two, { state: 'sent', at: T0 + 86400000 })
  t.eq([remindedAt(store, invoice), mailsOf(store).map((rec) => rec.id)], [T0 + 86400000, [two, id]], 'one that was sent is')
}

// ---- restoring an older state ----
{
  const { store, id, version } = begun()
  const old = store.data()
  beginMail(store, id, T0)
  settleMail(store, id, { state: 'sent', service: 'SMTP2GO', at: T0 + 500 })
  const two = keepMail(store, version, { ...LETTER, kind: 'reminder' }, { device: LAPTOP, now: T0 + 86400000 })
  store.replaceLive(old, 'Restore snapshot')
  t.eq([at(store, id), goes(store, id), !!store.get(two)], ['sent', false, true], 'an older state, in which it waited, does not make it wait again, and takes no email away')
}

// ---- two devices ----
{
  const { store, id } = begun()
  const other = world(JSON.parse(JSON.stringify(store.data())), 'bbbb', T0 + 60000)
  askAgain(other, id, { device: DESK, now: T0 + 60000 })
  settleMail(store, id, { state: 'sent', service: 'SMTP2GO', at: T0 + 90000 })
  const both = world(mergeData(store.data(), other.data()).data, 'cccc', T0 + 200000)
  t.eq([mailState(both, both.get(id), T0 + 200000), goesByItself(both, both.get(id), { now: T0 + 200000, device: 'two', note: null })], ['sent', false], 'the laptop sent it before the office did: it does not go out a second time')
}

// ---- somebody asks to be removed ----
{
  const { store, client, id } = begun()
  removeClient(store, client, { erase: true })
  t.eq([!!store.get(id), JSON.stringify(store.data().records.filter((rec) => rec.type === 'message')).includes('anna@')], [false, false], 'erasing a client empties the emails too')
  const kept = begun()
  removeClient(kept.store, kept.client)
  t.eq(v(kept.store, kept.id, 'to'), 'anna@smith.example', 'deleting one keeps what was sent')
}

// ---- words ----
{
  const { store, version } = begun()
  const values = mailValues(v(store, version, 'copy'), { business: 'Swift Studio' })
  t.eq(Object.keys(values).sort(), MAIL_NAMES.slice().sort(), 'every word in brackets that is offered has a meaning')
  t.eq(Object.values(MAIL_TEXTS).flatMap((text) => Array.from(text.matchAll(/\[(\w+)\]/g), (m) => m[1])).filter((name) => !MAIL_NAMES.includes(name)), [], 'and the usual words use no other')
  const mail = mailFor('invoice', null, values)
  t.eq([mail.subject, mail.text], ['Invoice 2027-A001: Shop', 'Hi Anna,\n\nattached is invoice 2027-A001 for \u201cShop\u201d. It comes to $4,800.00 and is due on Feb 3, 2027.\n\nKind regards\nSwift Studio'], 'an invoice')
  const late = mailFor('reminder', null, { ...mailValues(v(store, version, 'copy'), { business: 'Swift Studio', open: 6250 }) })
  t.ok(late.subject === 'Reminder: invoice 2027-A001' && late.text.includes('was due on Feb 3, 2027. $62.50 is still open.'), 'a reminder says what is still open', late)
  t.eq(mailFor('quote', 'Dear [name]: [title] [nothing] [amount]', { ...values, name: '' }).text, 'Dear: Shop [nothing] $4,800.00', 'own words; what nobody knows is left out, and what means nothing stays')
  t.eq(fillIn('[title]', { title: 'a [name] $& b', name: 'x' }), 'a [name] $& b', 'what is filled in is not read again')
  t.eq([readEmails('a@b.example; c@d.example a@b.example').value, readEmails('  ').value, 'problem' in readEmails('a@b.example, c')], ['a@b.example, c@d.example', null, true], 'several addresses')
}

// ---- SMTP2GO ----
{
  const KEY = 'api-0123456789abcdef0123456789abcdef'
  const asked = []
  let answers = {}
  const map = new Map()
  const services = createServices(SERVICES, {
    online: () => true, storage: { getItem: (key) => map.get(key) ?? null, setItem: (key, text) => void map.set(key, text), removeItem: (key) => void map.delete(key) },
    fetch: async (url, init) => {
      asked.push({ url, headers: init.headers, body: JSON.parse(init.body) })
      const answer = answers[new URL(url).pathname] || { status: 200, body: { data: ['/email/send'] } }
      if (answer.broken) throw new TypeError('Failed to fetch')
      return { status: answer.status, ok: answer.status < 300, text: async () => (typeof answer.body === 'string' ? answer.body : JSON.stringify(answer.body)) }
    },
  })
  const connect = (more) => services.connect('smtp2go', { key: KEY, from: 'me@swift.example', ...more })
  // As the service itself said to a key that does not exist, on 2026-12-28
  const NO_KEY = { status: 400, body: { request_id: 'x', data: { error: "An API User matching the passed 'api_key' was not found, Please check the key is correct and try again - Code(01JKVS9D5DPXZZZ0TM7KM84EGD)", error_code: 'E_ApiResponseCodes.API_EXCEPTION' } } }
  answers = { '/v3/api_keys/permissions': NO_KEY }
  const bad = await connect()
  t.ok(bad.refused && bad.field === 'key' && bad.why.startsWith('SMTP2GO does not know this key'), 'a key nobody knows is told in plain words', bad)
  answers = { '/v3/api_keys/permissions': { status: 200, body: { data: ['/stats/view'] } } }
  t.eq((await connect()).field, 'key', 'a key that may not send is refused before somebody relies on it')
  t.eq((await connect({ from: 'me' })).field, 'from', 'an address that is none, too')
  answers = {}
  t.eq([(await connect()).ok, services.info('smtp2go').keys], [true, { from: 'me@swift.example' }], 'a good one is taken')
  asked.length = 0
  const letter = { fromName: 'Swift "S" Studio', replyTo: 'hello@swift.example', toName: 'Anna Smith', to: 'anna@smith.example', cc: ['b@smith.example'], subject: 'Quote', text: 'Hi', files: [{ name: 'Quote.pdf', type: 'application/pdf', base64: 'JVBERg==' }] }
  const send = async (body, status = 200) => {
    answers = { '/v3/email/send': body === null ? { broken: true } : { status, body } }
    return services.run('Email', 'send', letter)
  }
  t.eq(await send({ request_id: 'r', data: { succeeded: 2, failed: 0, failures: [], email_id: '1u0SwL' } }), { id: '1u0SwL', ok: true, service: 'SMTP2GO' }, 'accepted')
  t.eq(asked.map((one) => one.url), ['https://api.smtp2go.com/v3/api_keys/permissions', 'https://api.smtp2go.com/v3/email/send'], 'something harmless is asked first')
  t.eq(asked[1].body, { api_key: KEY, sender: '"Swift \\"S\\" Studio" <me@swift.example>', to: ['"Anna Smith" <anna@smith.example>'], cc: ['b@smith.example'], subject: 'Quote', text_body: 'Hi', custom_headers: [{ header: 'Reply-To', value: 'hello@swift.example' }], attachments: [{ filename: 'Quote.pdf', fileblob: 'JVBERg==', mimetype: 'application/pdf' }] }, 'what is sent')
  t.eq(asked[1].headers, { 'Content-Type': 'application/json' }, 'and the key is not in a header')
  t.eq(await send({ data: { succeeded: 0, failed: 1, failures: ['anna@smith.example: blocked'] } }), { refused: true, why: 'anna@smith.example: blocked', service: 'SMTP2GO' }, 'it answers 200 also when it did not take it: that is a refusal')
  t.eq((await send({ data: { succeeded: 1, failed: 1, failures: ['b@smith.example'] } })).note, 'not taken for everybody: b@smith.example', 'taken for one of two')
  t.eq((await send({ data: { error: 'The sender is not verified - Code(01ABC)' } }, 400)).why, 'The sender is not verified', 'a refusal in the words of the service')
  t.eq((await send(NO_KEY.body, 400)).why.startsWith('SMTP2GO does not know this key'), true, 'a key that was taken back meanwhile')
  for (const [name, body, status] of [['no answer', null], ['an error page', '<html>', 200], ['an answer without a word about it', { data: {} }, 200], ['a failure of the service', { data: { error: 'x' } }, 502]]) t.eq((await send(body, status)).unknown, true, name + ': nobody knows')
  for (const [name, body, status] of [['a refusal', { data: { error: 'Not allowed for ' + KEY } }, 400], ['a line about somebody', { data: { succeeded: 0, failed: 1, failures: ['blocked for ' + KEY] } }, 200], ['a note', { data: { succeeded: 1, failed: 1, failures: [{ key: KEY }], email_id: KEY } }, 200]]) {
    const said = JSON.stringify(await send(body, status))
    t.eq([said.includes(KEY), said.includes('\u2022\u2022\u2022')], [false, true], name + ' that repeats the key: what is kept in the file does not hold it')
  }
  answers = { '/v3/api_keys/permissions': { broken: true } }
  asked.length = 0
  t.eq([(await services.run('Email', 'send', letter)).down, asked.length], [true, 1], 'when they cannot be reached the email does not leave, and can wait')
}

t.done()
