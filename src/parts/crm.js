// Clients and projects as a part of an app (docs/app/DESIGN.md, section 9): what Freelancer adds to the customers and
// projects of Time, and the records of its own. Declarations only. Time and Planfile do not know these fields and types,
// and keep them as they are.
//
// The types stand in the order of their names, as an app that does not know them writes them.
import { bool, date, instant, int, json, oneOf, ref, str, text } from '../core/kinds.js'

export const CRM = Object.freeze({
  name: 'crm',
  adds: {
    // what the work on a board is for; the time spent on its cards is booked there
    board: { project: ref('project') },
    // payDays: days to pay an invoice. rate: cents per hour, what a new project of theirs begins with
    customer: { address: text, email: str, phone: str, website: str, notes: text, source: str, payDays: int, rate: int },
    // state: what a person decided. A project that is done or lost is also archived, so that Time stops offering it.
    // What it says together with `archived` is read by stateOf (crm-read.js). expected: cents, a guess before there is a price.
    // settled: time and expenses up to this day were billed before or elsewhere, as far as they were in the file at settledAt.
    // settledPrice: cents of the fixed price that were. start, due: the days the work begins and is to be finished, as somebody plans it (ahead-read.js)
    project: { state: oneOf(['lead', 'open', 'done', 'lost'], 'open'), contact: ref('contact'), asked: text, source: str, expected: int, lost: str, settled: date, settledAt: instant, settledPrice: int, start: date, due: date },
  },
  // weekMinutes: how long somebody works for clients in a week. weekOthers: the weeks that differ, { <their Monday>: minutes }
  workspace: { weekMinutes: int, weekOthers: json },
  types: {
    // Something that was said or done, or is to be done: a follow-up. It belongs to a project or to a client. at: when it
    // happened, or when a follow-up was done. due: the day of a follow-up. document: the invoice somebody was reminded of
    activity: { prefix: 'g', parent: null, ordered: false, fields: { customer: ref('customer'), project: ref('project'), kind: oneOf(['note', 'call', 'meeting', 'follow-up'], 'note'), text, at: instant, due: date, done: bool, document: ref('document') } },
    contact: { prefix: 'o', parent: 'customer', ordered: true, fields: { customer: ref('customer', true), name: str, role: str, email: str, phone: str } },
  },
  contains: { customer: [['contact', 'customer'], ['activity', 'customer']], project: [['activity', 'project']] },
  words: {
    activity: { one: 'note', many: 'notes and follow-ups', title: 'text' },
    contact: { one: 'contact', many: 'contacts' },
  },
  fieldWords: {
    address: 'address', email: 'email address', phone: 'phone number', website: 'website', notes: 'notes', source: 'where they came from', payDays: 'days to pay',
    state: 'state', contact: 'contact', asked: 'what was asked for', expected: 'expected amount', lost: 'why it was lost', at: 'time it happened', due: 'due day', role: 'role', kind: 'kind',
    settled: 'day up to which time was billed elsewhere', settledAt: 'time that was said', settledPrice: 'price billed elsewhere', weekMinutes: 'hours a week', weekOthers: 'weeks with other hours', document: 'paper it is about',
  },
})
