// The tax systems (docs/app/DESIGN.md, "Tax time"). Pure. A system is one object, and nothing outside its file knows a country. It has
//   id, name, about, currency (or null), years (those it has figures for, or null)
//   ask(year) → the questions, { id, label, kind: 'choice', 'money', 'rate' or 'number', options, value, more, hint }
//   lines     the lines of the form that costs go to, [{ id, label, picked: somebody can choose it }], or null: then the kinds stand by themselves
//   lineOf(kind), other, counts(line, cents), extra(year, says), report(year)   for those lines (tax-us.js)
//   estimate(year, profit, says) → { rows: [{ id, label, cents }], total }
//   large     { kind, cents, line }: one cost of this kind above so much belongs on that line, or null
//   dues(year) → [{ id, first, last, day }], and needed(year, until, says, expected) → cents by each of them; [] without days
//   notes(year) → sentences about what it leaves out
// To add a country: its file, one entry here, and a test with an example of its tax office.
import { US } from './tax-us.js'

/** For every other country: somebody knows, or asked, which share of what is left goes to the state. */
const SHARE = Object.freeze({
  id: 'share', name: 'Another country', currency: null, years: null,
  about: 'You say which share of what is left you put aside. Ask your tax office or an accountant what it should be.',
  ask: () => [
    { id: 'share', label: 'Which share do you put aside?', kind: 'rate', value: 30000, required: 'Say a share, such as 30 %.' },
    { id: 'expected', label: 'What you expect to have left this year, before taxes', kind: 'money', hint: 'Worked out from what came in' },
  ],
  lines: null, other: null, large: null, lineOf: () => null, counts: (_, spent) => spent, extra: () => [], report: () => null,
  estimate(_, profit, says) {
    const cents = Math.round(Math.max(0, profit) * ((says.share || 0) / 100000))
    return { rows: [{ id: 'share', label: 'The share you chose', cents }], total: cents }
  },
  dues: () => [], needed: () => [],
  notes: () => ['Sales tax you collected is neither income nor a cost here.'],
})

export const SYSTEMS = Object.freeze([US, SHARE])
export const systemOf = (id) => SYSTEMS.find((one) => one.id === id) || null
