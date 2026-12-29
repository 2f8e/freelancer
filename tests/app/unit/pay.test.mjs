// "Pay now" (docs/app/DESIGN.md, section 7): a link is for exactly what is open, what came in is entered once, on however many devices, and
// what somebody has does not change.
import { suite } from '../../lib/assert.mjs'
import { createClock } from '../../../src/core/clock.js'
import { emptyData } from '../../../src/core/format.js'
import { mergeData } from '../../../src/core/merge.js'
import { createStore } from '../../../src/core/store.js'
import { SCHEMA } from '../../../src/core/version.js'
import { addInvoice, addPayment, correctInvoice, issue, removePayment, takeBack } from '../../../src/parts/bill-actions.js'
import { billState, invoiceOf, unbilled } from '../../../src/parts/bill-read.js'
import { addClient, addWork } from '../../../src/parts/crm-actions.js'
import { askAgain, cancelMail, keepMail, linkMail, putMail } from '../../../src/parts/mail-actions.js'
import { mailFor, mailValues } from '../../../src/parts/mail-words.js'
import { layOut } from '../../../src/parts/paper-layout.js'
import { pdfOf } from '../../../src/parts/pdf.js'
import { keepLink, linkIsOff, linkOf, linksToAsk, openOn, paidOnline, paperCopy, putOnPaper, staleLinks, takePaid, unplaced, withLink } from '../../../src/parts/pay.js'

const t = suite('pay')
let seed = 11
const T0 = Date.UTC(2027, 0, 20, 15)
const DAY = 86400000
function world(data = emptyData(SCHEMA), client = 'aaaa', from = T0) {
  let ms = from
  const now = () => (ms += 2000)
  return createStore({ data, clock: createClock({ now, client }), now, rand: () => ((seed = (seed * 48271) % 2147483647) / 2147483647) })
}
const HOW = { today: '2027-01-20', now: T0 }
const ONE = { device: { id: 'one', name: 'Laptop' }, now: T0 }
const v = (store, id, field) => store.value(store.get(id), field)
const copyOf = (store, client, from) => world(JSON.parse(JSON.stringify(store.data())), client, from)
const together = (one, two) => world(mergeData(one.data(), two.data()).data, 'cccc', T0 + 900000000)
const URL1 = 'https://buy.stripe.com/abc123'
const LINK = { id: 'plink_1', url: URL1, cents: 480000 }
const PAID = [{ id: 'cs_live_a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6', cents: 480000, currency: 'USD', day: '2027-01-25' }]
const letter = (more = {}) => ({ toName: 'Anna Smith', to: 'anna@smith.example', cc: null, subject: 'Invoice', text: 'Hi Anna\n\nYou can pay online: [link]\n\nBye', pay: true, ...more })

function start(also) {
  const store = world()
  store.tx('Me', (x) => x.update('ws', { name: 'Swift Studio', howToPay: 'Bank transfer to 12 34' }))
  const client = addClient(store, { name: 'Smith Bakery', contact: 'Anna Smith', email: 'anna@smith.example' })
  addWork(store, { name: 'Shop', client: { id: client }, billing: 'fixed', price: 480000 })
  const doc = addInvoice(store, { client: { id: client }, picks: [{ work: unbilled(store)[0], price: 480000 }] })
  const { version } = issue(store, doc, { ...HOW, also: also && ((x, made) => also(x, made, store)) })
  return { store, client, doc, version, rec: () => store.get(version) }
}

// ---- on the paper ----
{
  const { store, version, rec } = start()
  const before = JSON.stringify(v(store, version, 'copy'))
  t.ok(paperCopy(store, rec()) === v(store, version, 'copy'), 'without a link the paper is the copy itself')
  keepLink(store, version, LINK, true)
  const { blocks } = paperCopy(store, rec()).paper
  t.eq([blocks.map((one) => one.kind).slice(-3), blocks.at(-3).link, JSON.stringify(v(store, version, 'copy')) === before], [['pay', 'heading', 'text'], URL1, true], 'it stands above "How to pay", and the copy stays as it was')
  t.eq(withLink({ paper: { blocks: [{ kind: 'totals' }] }, howToPay: '' }, URL1).paper.blocks.map((one) => one.kind), ['totals', 'pay'], 'without "How to pay" it is the last')
  const ops = layOut(paperCopy(store, rec()).paper).pages[0].ops
  t.eq([ops.filter((op) => op.link).map((op) => [op.text, op.link]), ops.some((op) => op.text === 'Pay online: ' && op.bold)], [[[URL1, URL1]], true], 'the address is written out, and knows where it leads')
  const long = 'https://buy.stripe.com/' + 'a1B2'.repeat(60)
  const wide = layOut(withLink(v(store, version, 'copy'), long).paper)
  const parts = wide.pages[0].ops.filter((op) => op.link)
  t.eq([parts.length > 1, parts.map((op) => op.text).join(''), parts.every((op) => op.link === long && op.x + op.w <= wide.width - 53)], [true, long, true], 'a long one goes on below, inside the edge')
  t.ok(pdfOf(layOut(paperCopy(store, rec()).paper), { title: 'x', author: 'y', at: '2027-01-20T15:00:00.000Z' }, [null]).includes(URL1), 'and stands in the PDF')
  const press = (sheet, pictures = []) => Array.from(pdfOf(sheet, { title: 'x', author: 'y', at: '2027-01-20T15:00:00.000Z' }, pictures).matchAll(/\/Subtype \/Link .*?\/Rect \[([^\]]+)\].*?\/URI \(([^)]*)\)/g), (m) => [m[2], m[1].split(' ').map(Number)])
  const [[to, [left, lower, right, upper]], ...others] = press(layOut(paperCopy(store, rec()).paper))
  const op = ops.find((one) => one.link)
  t.eq([to, others.length, left <= op.x, right >= op.x + op.w - 0.01, lower < 792 - op.y, upper > 792 - op.y + 6], [URL1, 0, true, true, true, true], 'where it can be pressed, all along the address and nowhere else')
  t.eq(press(wide).map(([where]) => where), parts.map(() => long), 'each line of a long one leads to the whole of it')
  const polish = JSON.parse(JSON.stringify(paperCopy(store, rec()).paper))
  polish.subject = '\u0414\u0438\u0437\u0430\u0439\u043d'
  t.eq(press(layOut(polish), [{ jpeg: Uint8Array.from([1, 2, 3]), width: 9, height: 9 }]).map(([where]) => where), [URL1], 'also on a page that goes in as a picture')
  linkIsOff(store, version, T0)
  keepLink(store, version, { id: 'plink_2', url: 'https://buy.stripe.com/new', cents: 480000 })
  t.eq([paperCopy(store, rec()).paper.blocks.at(-3).link, linkOf(store, rec())], [URL1, 'https://buy.stripe.com/new'], 'a new link does not change what they have')
  t.eq(linksToAsk(store, T0).map((one) => one.id), ['plink_2', 'plink_1'], 'both are asked for: somebody may have paid with the old one')
}
{
  const { store, version, rec } = start()
  keepLink(store, version, LINK)
  t.eq([v(store, version, 'payOn'), linkOf(store, rec())], [null, URL1], 'a link that is made later is not on the paper they have')
  putOnPaper(store, version)
  t.eq(v(store, version, 'payOn'), URL1, 'until it goes out with it')
}

// ---- for exactly what is open ----
{
  const { store, doc, version, rec } = start()
  t.eq([openOn(store, rec()), linkOf(store, rec()), linksToAsk(store, T0)], [480000, null, []], 'the whole of it is open, without a link')
  keepLink(store, version, LINK)
  t.eq([linkOf(store, rec()), staleLinks(store)], [URL1, []], 'the link is for that')
  const check = addPayment(store, doc, { day: '2027-01-21', amount: 100000, way: 'Check' })
  t.eq([linkOf(store, rec()), staleLinks(store).map((one) => one.id), openOn(store, rec())], [null, [version], 380000], 'a check for a part of it: the link is for too much')
  removePayment(store, check)
  t.eq(linkOf(store, rec()), URL1, 'a payment that was a mistake')
  addPayment(store, doc, { day: '2027-01-21', amount: 480000 })
  t.eq([linkOf(store, rec()), staleLinks(store).length, openOn(store, rec())], [null, 1, 0], 'paid in another way: nobody should pay twice')
  linkIsOff(store, version, T0)
  t.eq([staleLinks(store), linksToAsk(store, T0 + 14 * DAY).length, linksToAsk(store, T0 + 16 * DAY).length], [[], 1, 0], 'switched off, it is asked for a while longer, since a debit takes days')
}
{
  const { store, version, rec } = start()
  keepLink(store, version, LINK)
  const { draft } = correctInvoice(store, version, { ...HOW, series: store.list('series')[0].id })
  t.eq([linkOf(store, rec()), staleLinks(store).length], [null, 1], 'taken back with a credit note, its link goes')
  t.eq(takePaid(store, version, 'plink_1', PAID, T0), { cents: 480000, foreign: false }, 'they had paid already')
  const next = issue(store, draft, { ...HOW, series: store.list('series')[0].id })
  t.eq(invoiceOf(store, draft).open, 0, 'it counts for the invoice that took its place')
  t.eq(openOn(store, store.get(next.version)), 0, 'which needs no link')
}
{
  let mail = null
  const { store, version, rec } = start((x, made, own) => (mail = putMail(x, own, made, letter(), ONE)))
  cancelMail(store, mail)
  keepLink(store, version, LINK, true)
  takeBack(store, version, T0 + 5000)
  t.eq([linkOf(store, rec()), staleLinks(store).length], [null, 1], 'an invoice that was taken back: nobody is to pay it')
}

// ---- what came in ----
{
  const { store, doc, version, rec } = start()
  keepLink(store, version, LINK)
  const other = copyOf(store, 'bbbb', T0 + 5000000)
  t.eq(takePaid(store, version, 'plink_1', PAID, T0), { cents: 480000, foreign: false }, 'paid')
  const [payment] = store.list('payment')
  t.eq([billState(invoiceOf(store, doc), '2027-01-26').now, v(store, payment.id, 'way'), v(store, payment.id, 'day'), payment.id.length <= 40, paidOnline(store, doc)], ['paid', 'Stripe', '2027-01-25', true, true], 'the invoice is, on that day')
  t.eq([!!v(store, version, 'payOff'), staleLinks(store), linksToAsk(store, T0)], [true, [], []], 'the link is used up, and nobody is asked again')
  t.eq([takePaid(store, version, 'plink_1', PAID, T0).cents, store.list('payment').length], [0, 1], 'told twice, it is there once')
  takePaid(other, version, 'plink_1', PAID, T0)
  const both = together(store, other)
  t.eq([both.list('payment').length, invoiceOf(both, doc).open], [1, 0], 'noticed by two devices, it is there once')
  while (store.canUndo) store.undo()
  t.eq([linkOf(store, rec()), store.list('payment').length, invoiceOf(store, doc).open], [null, 1, 0], 'Undo takes neither the money nor the link away')
  removePayment(store, payment.id)
  t.eq([takePaid(store, version, 'plink_1', PAID, T0).cents, store.list('payment').length], [0, 0], 'what somebody deleted does not come back')
}
{
  const { store, version } = start()
  keepLink(store, version, LINK)
  t.eq([takePaid(store, version, 'plink_1', [{ ...PAID[0], currency: 'EUR' }], T0), store.list('payment').length], [{ cents: 0, foreign: true }, 0], 'another currency is not entered as if it were ours')
}

// ---- in the email ----
{
  const { store, version } = start()
  const values = (pay) => mailValues(v(store, version, 'copy'), { business: 'Swift Studio', pay })
  t.eq(mailFor('invoice', null, values(true)).text, 'Hi Anna,\n\nattached is invoice 2027-A001 for \u201cShop\u201d. It comes to $4,800.00 and is due on Feb 3, 2027.\n\nYou can pay online: [link]\n\nKind regards\nSwift Studio', 'the usual words, with a place for the address')
  t.eq(mailFor('invoice', null, values(false)).text, 'Hi Anna,\n\nattached is invoice 2027-A001 for \u201cShop\u201d. It comes to $4,800.00 and is due on Feb 3, 2027.\n\nKind regards\nSwift Studio', 'without a link they are as before')
  t.eq([mailFor('invoice', 'Hi, here it is.', values(true)).text, mailFor('invoice', 'Hi, here it is.', values(false)).text], ['Hi, here it is.\n\nYou can pay online: [link]', 'Hi, here it is.'], 'own words get it at their end')
  t.eq(unplaced(mailFor('reminder', null, values(true)).text), mailFor('reminder', null, values(false)).text, 'taking the line out again leaves no gap')
  const id = keepMail(store, version, letter(), ONE)
  linkMail(store, id, URL1)
  t.eq([v(store, id, 'text'), v(store, id, 'pay')], ['Hi Anna\n\nYou can pay online: ' + URL1 + '\n\nBye', true], 'the address takes its place, and what was sent can be read')
  const none = keepMail(store, version, letter(), ONE)
  linkMail(store, none, null)
  t.eq([v(store, none, 'text'), v(store, none, 'pay')], ['Hi Anna\n\nBye', false], 'or the email leaves without it')
  askAgain(store, none, { ...ONE, mail: letter({ pay: false, text: 'Hi' }) })
  t.eq([v(store, none, 'pay'), v(store, keepMail(store, version, letter({ pay: undefined }), ONE), 'pay')], [false, false], 'only when somebody asked for it')
}

t.done()
