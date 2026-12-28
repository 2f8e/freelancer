// Specs and quotes as a part of an app (docs/app/DESIGN.md, sections 6 and 9), later also invoices. Declarations only.
//
// A document is what is being written, with its lines. A version is what somebody got: a complete copy that nothing
// changes any more. What was sent, agreed or is late is never stored as such, it is read from these (paper-read.js).
//
// The types stand in the order of their names, as an app that does not know them writes them.
import { bool, date, instant, int, json, oneOf, ref, str, text } from '../core/kinds.js'

export const PAPER = Object.freeze({
  name: 'paper',
  // What stands on every paper. business: the name on it, when that is not the name of the workspace. taxRate:
  // thousandths of a percent, 8875 for 8.875 %, null for no tax. quoteDays: how long a quote is valid
  workspace: { business: str, address: text, email: str, phone: str, website: str, taxNumber: str, taxName: str, taxRate: int, quoteDays: int, quoteTerms: text, paperSize: oneOf(['letter', 'a4'], 'letter') },
  types: {
    // customer: only when it is not that of its project. day: the day on it, null for the day it is given out. until: valid until, null for that day and quoteDays. billing:
    // whether its items have a price each, or hours and a rate. answered: the version the answer is about. from: the
    // paper it was made from
    document: {
      prefix: 'd', parent: null, ordered: false,
      fields: {
        kind: oneOf(['spec', 'quote', 'invoice', 'credit'], 'spec'), customer: ref('customer'), project: ref('project'), contact: ref('contact'),
        title: str, day: date, until: date, billing: oneOf(['fixed', 'hourly'], 'fixed'), taxRate: int,
        answer: oneOf(['none', 'accepted', 'declined'], 'none'), answerDay: date, answered: ref('version'), from: ref('document'),
      },
    },
    // A block of a paper. An item has `text` as its name and `detail` below it. quantity: hundredths, null for one.
    // unit: "pages". price: cents, for one of them or for an hour. minutes: how long it may take. optional: it is
    // offered beside the rest and not in the sum. from: the line it came from
    line: {
      prefix: 'q', parent: 'document', ordered: true,
      fields: { document: ref('document', true), role: oneOf(['text', 'heading', 'item'], 'text'), text, detail: text, quantity: int, unit: str, price: int, minutes: int, optional: bool, from: ref('line') },
    },
    // number: which one of its document. layout: the one it is drawn with (paper-layout.js). copy: all that stands on it
    // (paper-copy.js). It belongs to nothing, so it stays when its document, project or client is deleted
    version: {
      prefix: 'vs', parent: null, ordered: false,
      fields: { document: ref('document'), kind: oneOf(['spec', 'quote', 'invoice', 'credit'], 'spec'), number: int, at: instant, title: str, customer: ref('customer'), project: ref('project'), layout: int, copy: json },
    },
  },
  contains: { document: [['line', 'document']], project: [['document', 'project']] },
  lasting: ['version'],
  words: {
    document: { one: 'paper', many: 'papers', title: 'title' },
    line: { one: 'line of a paper', many: 'lines of papers', title: 'text' },
    version: { one: 'version of a paper', many: 'versions of papers', title: 'title' },
  },
  fieldWords: {
    business: 'business name', website: 'website', taxNumber: 'tax number', taxName: 'name of the tax', taxRate: 'tax rate', quoteDays: 'days a quote is valid', quoteTerms: 'terms of a quote', paperSize: 'size of the paper',
    title: 'title', until: 'last day', answer: 'answer', answerDay: 'day of the answer', answered: 'version that was answered', from: 'where it came from', text: 'text', detail: 'details', quantity: 'quantity', unit: 'unit',
    minutes: 'length', optional: 'optional mark', number: 'number', layout: 'layout', copy: 'copy',
  },
})
