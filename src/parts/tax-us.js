// Taxes in the United States, for somebody who works alone and reports it on Schedule C (docs/app/DESIGN.md, "Tax time"). Pure. Every figure
// is that of the document named beside it, looked up on 2026-12-29. A new year is a new entry of FIGURES and nothing else. What tax.js
// asks of a system is described there. All of it is an estimate: credits, most deductions and the rules of the states are left out.
import { addDays, weekdayOf } from './time-days.js'

const ALL = [0.1, 0.12, 0.22, 0.24, 0.32, 0.35, 0.37]
const SINGLE_26 = [12400, 50400, 105700, 201775, 256225, 640600]
const SINGLE_27 = [12800, 52025, 109125, 208325, 264550, 661375]
/**
 * In dollars. brackets: where each rate ends. deduction: the standard one. qbi: [threshold, end of its range] of the deduction for business
 * income; least: [the least of it, from so much income]. base: what social security is paid on at most. miles: [[until its last day, cents a
 * mile]]. report: from so much paid to one contractor in a year a form is due.
 */
const FIGURES = Object.freeze({
  2026: { // Rev. Proc. 2025-32; wage base: SSA, Schedule SE 2026; miles and 1099: Instructions for Schedule C 2026
    brackets: { single: SINGLE_26, joint: [24800, 100800, 211400, 403550, 512450, 768700], separate: [...SINGLE_26.slice(0, 5), 384350], head: [17700, 67450, 105700, 201750, 256200, 640600] },
    deduction: { single: 16100, joint: 32200, separate: 16100, head: 24150 },
    qbi: { single: [201750, 276750], joint: [403500, 553500], separate: [201775, 276775], head: [201750, 276750] }, least: [400, 1000],
    base: 184500, miles: [['06-30', 72.5], ['12-31', 76]], report: 2000,
  },
  2027: { // Rev. Proc. 2026-35; wage base: Federal Register 2026-21796; miles: IR-2026-155
    brackets: { single: SINGLE_27, joint: [25600, 104050, 218250, 416650, 529100, 793650], separate: [...SINGLE_27.slice(0, 5), 396825], head: [18250, 69650, 109100, 208300, 264550, 661350] },
    deduction: { single: 16600, joint: 33200, separate: 16600, head: 24925 },
    qbi: { single: [208300, 283300], joint: [416600, 566600], separate: [208325, 283325], head: [208300, 283300] }, least: [415, 1030],
    base: 192300, miles: [['12-31', 76.5]], report: 2100,
  },
})
const YEARS = Object.keys(FIGURES).map(Number)
const MEDICARE = { single: 200000, joint: 250000, separate: 125000, head: 200000 } // above it 0.9 % more (Pub. 505, 2026)
const HIGH = { single: 150000, joint: 150000, separate: 75000, head: 150000 } // above it 110 % of last year's tax and not 100 % (the same)
const [FOOT, FEET] = [500, 300] // cents for a square foot of an office at home, and how many of them at most (the simplified method)
const PARTS = [['03-31', 0.225, 4], ['05-31', 0.45, 2.4], ['08-31', 0.675, 1.5], ['12-31', 0.9, 1]] // Pub. 505, worksheet 2-9: end, share of the tax, and what makes a year of the income
const figuresOf = (year) => FIGURES[year] || FIGURES[year < YEARS[0] ? YEARS[0] : YEARS[YEARS.length - 1]]
const cents = (dollars) => dollars * 100
const has = (x) => Number.isFinite(x)
const statusOf = (says) => (MEDICARE[says.status] ? says.status : 'single')

/** Income tax by the brackets, in cents. */
export function bracketTax(year, status, taxable) {
  const ends = figuresOf(year).brackets[status].map(cents)
  return ALL.reduce((sum, rate, i) => sum + rate * Math.max(0, Math.min(taxable, ends[i] ?? Infinity) - (ends[i - 1] || 0)), 0)
}

/** What a year with this profit comes to. → { rows: [{ id, label, cents, state }], total, profit } */
function estimate(year, profit, says) {
  const F = figuresOf(year)
  const status = statusOf(says)
  const [wages, other] = [says.wages || 0, says.other || 0]
  const net = Math.max(0, profit) * 0.9235
  const base = net < cents(400) ? 0 : net
  const own = 0.124 * Math.min(base, Math.max(0, cents(F.base) - wages)) + 0.029 * base
  const more = 0.009 * Math.max(0, base - Math.max(0, cents(MEDICARE[status]) - wages))
  const left = Math.max(0, profit + wages + other - own / 2)
  const before = Math.max(0, left - Math.max(cents(F.deduction[status]), says.deductions || 0))
  const business = Math.max(0, profit - own / 2)
  const [from, to] = F.qbi[status].map(cents)
  const fifth = 0.2 * Math.min(business, before) * Math.max(0, Math.min(1, 1 - (before - from) / (to - from))) // without employees nothing is left of it at the end of the range
  const cut = Math.min(before, business >= cents(F.least[1]) ? Math.max(fifth, cents(F.least[0])) : fifth)
  const income = Math.max(0, bracketTax(year, status, before - cut) - (says.credits || 0))
  const state = Math.max(0, profit) * ((says.state || 0) / 100000)
  const rows = [
    { id: 'self', label: 'Self-employment tax', cents: Math.round(own + more) },
    { id: 'income', label: 'Federal income tax', cents: Math.round(income) },
    ...(state > 0 ? [{ id: 'state', label: 'State income tax', cents: Math.round(state), state: true }] : []),
    ...(says.withheld > 0 ? [{ id: 'withheld', label: 'Taken from wages already', cents: 0 - says.withheld }] : []),
  ]
  return { rows, total: rows.reduce((sum, one) => sum + one.cents, 0), federal: Math.round(own + more) + Math.round(income) }
}

// ---- the days ----

/** Days on which a payment is not due though it is the 15th: Emancipation Day in Washington, and Martin Luther King's. */
function holiday(day) {
  const [, month, d] = day.split('-').map(Number)
  if (month === 1) return weekdayOf(day) === 1 && d >= 15 && d <= 21
  const kept = { 6: 15, 0: 17 }[weekdayOf(day.slice(0, 4) + '-04-16')] || 16 // a Saturday is kept on Friday, a Sunday on Monday
  return month === 4 && d === kept
}
function workday(day) {
  let at = day
  while ([0, 6].includes(weekdayOf(at)) || holiday(at)) at = addDays(at, 1)
  return at
}
/** When the four parts of a year are to be paid: [{ id, first, last (what they are for), day }]. */
const dues = (year) => [['q1', '01-01', '03-31', year + '-04-15'], ['q2', '04-01', '05-31', year + '-06-15'], ['q3', '06-01', '08-31', year + '-09-15'], ['q4', '09-01', '12-31', year + 1 + '-01-15']].map(([id, first, last, day]) => ({ id, first: year + '-' + first, last: year + '-' + last, day: workday(day) }))

/**
 * What has to be paid by each of the four days, all before it included, so that there is no penalty: [cents]. The smaller of two ways: what
 * the income until then says, made a whole year of; and last year's tax in four parts. `until(i)`: the profit up to the end of part i.
 */
function needed(year, until, says, expected) {
  const whole = estimate(year, expected, says)
  if (whole.federal - (says.withheld || 0) < cents(1000)) return PARTS.map(() => 0)
  return PARTS.map(([, share, times], i) => {
    const byIncome = share * estimate(year, until(i) * times, says).federal
    const byLast = has(says.lastTax) ? (says.lastTax * (says.lastIncome > cents(HIGH[statusOf(says)]) ? 1.1 : 1) * (i + 1)) / 4 : Infinity
    return Math.max(0, Math.round(Math.min(byIncome, byLast) - ((says.withheld || 0) * (i + 1)) / 4))
  })
}

// ---- Schedule C ----

const LINES = [
  ['1', 'Gross receipts'], ['8', 'Advertising'], ['9', 'Car and truck expenses'], ['10', 'Commissions and fees'], ['11', 'Contract labor'], ['13', 'Depreciation and section 179'], ['15', 'Insurance, other than health'], ['16c', 'Interest, other'],
  ['17', 'Legal and professional services'], ['18', 'Office expense'], ['20a', 'Rent: vehicles, machinery, equipment'], ['20b', 'Rent: other business property'], ['21', 'Repairs and maintenance'], ['22', 'Supplies'], ['23', 'Taxes and licenses'],
  ['24a', 'Travel'], ['24b', 'Meals, half of them'], ['25', 'Utilities'], ['27b', 'Other expenses'], ['30', 'Business use of your home'],
].map(([id, label]) => ({ id, label, picked: !['1', '30'].includes(id) }))
const USUAL = { advertising: '8', marketing: '8', car: '9', fuel: '9', gas: '9', parking: '9', fees: '10', 'contract labor': '11', contractors: '11', insurance: '15', interest: '16c', accountant: '17', legal: '17', 'office supplies': '18', office: '18', postage: '18', rent: '20b', repairs: '21', supplies: '22', materials: '22', licenses: '23', travel: '24a', meals: '24b', 'phone and internet': '25', phone: '25', internet: '25', utilities: '25' }

export const US = Object.freeze({
  id: 'us', name: 'United States', currency: 'USD', years: YEARS, states: true,
  about: 'For somebody who works alone, pays with Form 1040 and Schedule C, and counts money on the day it moves.',
  /** What has to be known for a year. `kind`: choice, money, rate or number. `more`: it can wait. */
  ask: (year) => [
    { id: 'status', label: 'How do you file?', kind: 'choice', value: 'single', options: [{ id: 'single', label: 'Single' }, { id: 'joint', label: 'Jointly' }, { id: 'separate', label: 'Separately' }, { id: 'head', label: 'Head of household' }] },
    { id: 'state', label: 'State income tax', kind: 'rate', hint: 'None', say: 'The share your state takes, about' },
    { id: 'expected', label: 'What you expect to have left this year, before taxes', kind: 'money', hint: 'Worked out from what came in' },
    { id: 'lastTax', label: 'Your whole federal tax for ' + (year - 1), kind: 'money', more: true, hint: 'Form 1040, line 24' },
    { id: 'lastIncome', label: 'Your adjusted gross income in ' + (year - 1), kind: 'money', more: true, hint: 'Form 1040, line 11' },
    { id: 'wages', label: 'Your own wages this year', kind: 'money', more: true },
    { id: 'other', label: 'Other income, also of your spouse if you file jointly', kind: 'money', more: true },
    { id: 'withheld', label: 'Federal tax taken from wages', kind: 'money', more: true },
    { id: 'deductions', label: 'Deductions, if more than the standard ones', kind: 'money', more: true },
    { id: 'credits', label: 'Tax credits, such as for children', kind: 'money', more: true },
    ...figuresOf(year).miles.map(([until], i, all) => ({ id: 'miles' + i, label: 'Business miles' + (all.length === 1 ? '' : i ? ' from July' : ' until June'), kind: 'number', more: true })),
    { id: 'feet', label: 'Office at home, square feet', kind: 'number', more: true, hint: 'At most ' + FEET },
  ],
  lines: LINES,
  other: '27b',
  lineOf: (kind) => USUAL[String(kind || '').trim().toLowerCase()] || '27b',
  /** What counts of the costs on a line. */
  counts: (line, spent) => (line === '24b' ? Math.round(spent / 2) : spent),
  /** Costs nobody pays a bill for: [{ line, cents, words }]. */
  extra(year, says) {
    const miles = figuresOf(year).miles.map(([, rate], i) => ({ miles: says['miles' + i] || 0, rate })).filter((one) => one.miles > 0)
    const feet = Math.min(FEET, says.feet || 0)
    return [
      ...miles.map((one) => ({ line: '9', cents: Math.round(one.miles * one.rate), words: one.miles + ' miles at ' + one.rate + ' cents' })),
      ...(feet > 0 ? [{ line: '30', cents: feet * FOOT, words: feet + ' square feet at $5' }] : []),
    ]
  },
  estimate, dues, needed,
  /** From so much paid to one of them in a year, a form about it is due: { line, cents, words }. */
  report: (year) => ({ line: '11', cents: cents(figuresOf(year).report), words: 'Form 1099-NEC' }),
  /** One of this kind that cost more belongs on another line (the de minimis safe harbor, Instructions for Schedule C 2026). */
  large: { kind: 'equipment', cents: 250000, line: '13' },
  notes: (year) => [
    !FIGURES[year] && 'The figures for ' + year + ' are not in this version: those of ' + (year < YEARS[0] ? YEARS[0] : YEARS[YEARS.length - 1]) + ' are used.',
    'Sales tax you collected is neither income nor a cost here, and half of what meals cost counts.',
    'A state has days and rules of its own.',
  ].filter(Boolean),
})
