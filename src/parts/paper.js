// Specs, quotes and invoices as a part of an app (docs/app/DESIGN.md, sections 6 and 9). Declarations only.
//
// A document is what is being written, with its lines. A version is what somebody got: a complete copy that nothing
// changes any more. What was sent, agreed, is late or paid is never stored as such, it is read from these (paper-read.js,
// bill-read.js).
//
// The types stand in the order of their names, as an app that does not know them writes them.
import { bool, counter, date, instant, int, json, oneOf, ref, str, text } from '../core/kinds.js'

export const PAPER = Object.freeze({
  name: 'paper',
  // What stands on every paper. business: the name on it, when that is not the name of the workspace. taxRate:
  // thousandths of a percent, 8875 for 8.875 %, null for no tax. quoteDays: how long a quote is valid. payDays: days to
  // pay an invoice. howToPay: stands at the end of every invoice. mail…: what an email with such a paper says, null for the usual words (mail-words.js)
  workspace: { business: str, address: text, email: str, phone: str, website: str, taxNumber: str, taxName: str, taxRate: int, quoteDays: int, quoteTerms: text, payDays: int, howToPay: text, mailSpec: text, mailQuote: text, mailInvoice: text, mailCredit: text, mailReminder: text, paperSize: oneOf(['letter', 'a4'], 'letter'), taxSystem: str, taxYears: json, taxLines: json },
  types: {
    // customer: only when it is not that of its project. day: the day on it, null for the day it is given out. until: valid until, null for that day and quoteDays. billing:
    // whether its items have a price each, or hours and a rate. answered: the version the answer is about. from: the
    // paper it was made from; for an invoice the one it replaces. due: the last day to pay, null for the day and so many days
    // after it. replaces: the id of that invoice as plain words, since its draft may be gone. corrects: the version of an invoice that a credit note takes back. An invoice names no project, its lines do.
    // extra: a quote for what comes on top of what was agreed before. addedPrice, addedBudget: by how much an accepted quote raised the price
    // of its project and the time it may take, so that it can be taken off again. priceBefore: the price it found (extra-read.js)
    document: {
      prefix: 'd', parent: null, ordered: false,
      fields: {
        kind: oneOf(['spec', 'quote', 'invoice', 'credit'], 'spec'), customer: ref('customer'), project: ref('project'), contact: ref('contact'),
        title: str, day: date, until: date, billing: oneOf(['fixed', 'hourly'], 'fixed'), taxRate: int,
        answer: oneOf(['none', 'accepted', 'declined'], 'none'), answerDay: date, answered: ref('version'), from: ref('document'), due: date, replaces: str, corrects: ref('version'),
        extra: bool, addedPrice: int, addedBudget: int, priceBefore: int,
      },
    },
    // Money that was spent. day: when it was paid. text: what for. category: which kind of cost, in the person's own words.
    // receipt: where the receipt is. billable: the client pays for it, so it is offered for an invoice; the line of the
    // invoice names it, and nothing is written here. projectName: as it was called, for when the project is gone. origin: a mark of the
    // line of a spreadsheet or a bank statement it came from (table-in.js), so that the same line never comes twice
    expense: { prefix: 'ex', parent: null, ordered: false, fields: { day: date, amount: int, payee: str, text, category: str, way: str, receipt: str, project: ref('project'), projectName: str, billable: bool, origin: str } },
    // A block of a paper. An item has `text` as its name and `detail` below it. quantity: hundredths, null for one.
    // unit: "pages". price: cents, for one of them or for an hour. minutes: how long it may take. optional: it is
    // offered beside the rest and not in the sum. from: the line it came from. takes: the id of the line a credit note takes back,
    // as plain words, since that line may be gone. On invoices, a line with minutes is billed by
    // the hour. bills: what it takes from: the fixed price of `project`, the time in `times` (seconds by the id of the
    // entry, as they were), the `expense`, or nothing of these. untaxed: no tax on it. included: how many minutes of `times` a
    // retainer covers, so `minutes` are those above it
    line: {
      prefix: 'q', parent: 'document', ordered: true,
      fields: { document: ref('document', true), role: oneOf(['text', 'heading', 'item'], 'text'), text, detail: text, quantity: int, unit: str, price: int, minutes: int, optional: bool, from: ref('line'), takes: str, project: ref('project'), bills: oneOf(['else', 'price', 'time', 'expense'], 'else'), times: json, expense: ref('expense'), untaxed: bool, included: int },
    },
    // An email with a paper, or that reminds of an invoice (docs/app/DESIGN.md, section 7). version: what is attached. toName, to: who gets it. cc: copies,
    // with commas. device: the browser that sends it, and nobody else, with its name. attempt: how often somebody asked for it to be
    // sent. tried, triedAt: the last of these that was begun: after that nobody knows whether it arrived until state says so (mail-read.js).
    // service, answer: who took it, and what they said. doubt: the first try after which it may have come, 0 when all were refused.
    // pay: it leaves with a link to pay online, which takes the place of [link] in the text. It belongs to nothing, as a version
    message: {
      prefix: 'ms', parent: null, ordered: false,
      fields: {
        kind: oneOf(['paper', 'reminder'], 'paper'), version: ref('version'), document: ref('document'), customer: ref('customer'), project: ref('project'), toName: str, to: str, cc: str, subject: str, text,
        state: oneOf(['waiting', 'sent', 'failed', 'unsure', 'cancelled'], 'waiting'), device: str, deviceName: str, at: instant, attempt: int, tried: int, triedAt: instant, doubt: int, doneAt: instant, service: str, answer: text, pay: bool,
      },
    },
    // Money that came in for an invoice, or went back: then it is below zero. origin: as with an expense. It belongs to nothing, as a version
    payment: { prefix: 'y', parent: null, ordered: false, fields: { document: ref('document'), day: date, amount: int, way: str, note: text, origin: str } },
    // A receipt of an expense: a file in the folder beside the workspace, never in it (receipt.js). path: where in that folder, 'a/b.pdf'.
    // name: as it was called before. size: in bytes
    receipt: { prefix: 'rc', parent: 'expense', ordered: false, fields: { expense: ref('expense', true), path: str, name: str, size: int } },
    // An invoice that comes again (repeat-plan.js). first: the day of the first one, then every so many weeks, months or years, and none
    // after `until`. covers: whether it is for the time ahead of its day or behind it. through: the day of the last one somebody
    // dealt with. skipped: the days of those that were left out. lines: what stands on each, [{ role, text, detail, quantity, unit,
    // price, untaxed }]. minutes: a retainer, the time on `project` it includes; what is above costs `rate`, or that of the project
    repeat: {
      prefix: 'rp', parent: null, ordered: false,
      fields: {
        customer: ref('customer'), contact: ref('contact'), project: ref('project'), title: str, lines: json, taxRate: int, first: date, unit: oneOf(['week', 'month', 'year'], 'month'), every: int,
        covers: oneOf(['next', 'past'], 'next'), until: date, through: date, skipped: json, minutes: int, rate: int,
      },
    },
    // What is put on papers again and again (saved-read.js). text: its name. detail: what stands below it, and for a text all of its
    // words. price: cents, for one of them or, with `hourly`, for an hour. minutes: how long it takes
    saved: { prefix: 'sv', parent: null, ordered: false, fields: { kind: oneOf(['item', 'text'], 'item'), text: str, detail: text, price: int, hourly: bool, unit: str, minutes: int, untaxed: bool } },
    // The numbers one computer gives to invoices: "2027-A014" has its letter and the number that comes after `last`
    series: { prefix: 'sr', parent: null, ordered: false, fields: { letter: str, last: counter, name: str } },
    // Tax somebody paid for a year of the business: no cost of it, so it stands among no expenses (tax-read.js). to: null, or 'state'
    tax: { prefix: 'tx', parent: null, ordered: false, fields: { year: int, day: date, amount: int, to: str, note: text } },
    // What a spec or a quote can begin with. lines: its blocks, [{ role, text, detail, quantity, unit, price, minutes, optional, untaxed }]
    template: { prefix: 'tp', parent: null, ordered: false, fields: { kind: oneOf(['spec', 'quote'], 'quote'), name: str, billing: oneOf(['fixed', 'hourly'], 'fixed'), lines: json } },
    // serial: the number of an invoice or a credit note. number: which one of its document. layout: the one it is drawn with (paper-layout.js). copy: all that stands on it
    // (paper-copy.js). handed: when it was given to them without an email. back: when an invoice that never left was taken back (paper-read.js, takenBack).
    // payLink: where it can be paid online (pay.js), payId: what the service calls that, payCents: for how much, payOff: since when it is switched off,
    // payWas: the ids of those before it. payOn: the link that stands on the paper they have.
    // It belongs to nothing, so it stays when its document, project or client is deleted
    version: {
      prefix: 'vs', parent: null, ordered: false,
      fields: { document: ref('document'), kind: oneOf(['spec', 'quote', 'invoice', 'credit'], 'spec'), number: int, at: instant, title: str, serial: str, customer: ref('customer'), project: ref('project'), layout: int, copy: json, handed: instant, back: instant, payOn: str, payLink: str, payId: str, payCents: int, payOff: instant, payWas: str },
    },
  },
  contains: { document: [['line', 'document']], expense: [['receipt', 'expense']], project: [['document', 'project']] },
  lasting: ['message', 'payment', 'series', 'tax', 'version'],
  words: {
    document: { one: 'paper', many: 'papers', title: 'title' },
    expense: { one: 'expense', many: 'expenses', title: 'payee' },
    line: { one: 'line of a paper', many: 'lines of papers', title: 'text' },
    message: { one: 'email', many: 'emails', title: 'subject' },
    payment: { one: 'payment', many: 'payments', title: 'note' },
    receipt: { one: 'receipt', many: 'receipts', title: 'name' },
    repeat: { one: 'repeating invoice', many: 'repeating invoices', title: 'title' },
    saved: { one: 'saved item or text', many: 'saved items and texts', title: 'text' },
    series: { one: 'series of numbers', many: 'series of numbers' },
    tax: { one: 'tax payment', many: 'tax payments', title: 'note' },
    template: { one: 'template', many: 'templates', title: 'name' },
    version: { one: 'version of a paper', many: 'versions of papers', title: 'title' },
  },
  fieldWords: {
    business: 'business name', website: 'website', taxNumber: 'tax number', taxName: 'name of the tax', taxRate: 'tax rate', quoteDays: 'days a quote is valid', quoteTerms: 'terms of a quote', paperSize: 'size of the paper', taxSystem: 'country for taxes', taxYears: 'what taxes are worked out from', taxLines: 'lines that costs go to', year: 'year',
    title: 'title', until: 'last day', answer: 'answer', answerDay: 'day of the answer', answered: 'version that was answered', from: 'where it came from', text: 'text', detail: 'details', quantity: 'quantity', unit: 'unit',
    minutes: 'length', optional: 'optional mark', number: 'number', layout: 'layout', copy: 'copy',
    payDays: 'days to pay', howToPay: 'how to pay', due: 'last day to pay', corrects: 'invoice it corrects', bills: 'what it bills', times: 'time it bills', untaxed: 'mark for no tax', amount: 'amount', way: 'way it was paid', letter: 'letter', hourly: 'mark for a price per hour', last: 'last number', serial: 'number', payee: 'who was paid', category: 'category', receipt: 'place of the receipt', path: 'place in the folder', size: 'size', origin: 'mark of the line it came from', expense: 'expense it bills', included: 'time a retainer includes', extra: 'mark for extra work', addedPrice: 'what it added to the price', addedBudget: 'time it added', priceBefore: 'price it was added to', lines: 'what stands on it', first: 'first day', every: 'how often it comes', covers: 'which time it is for', through: 'last one dealt with', skipped: 'those left out', takes: 'line it takes back', replaces: 'invoice it replaces',
    mailSpec: 'words of an email with a spec', mailQuote: 'words of an email with a quote', mailInvoice: 'words of an email with an invoice', mailCredit: 'words of an email with a credit note', mailReminder: 'words of a reminder',
    toName: 'who gets it', to: 'address', cc: 'copies', subject: 'subject', deviceName: 'device that sends it', attempt: 'number of tries', doneAt: 'when it was sent', service: 'mail service', pay: 'mark for a link to pay', payLink: 'payment link', payCents: 'amount of the payment link'
  },
})
