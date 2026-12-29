// Amounts and months as they stand in a chart, where there is little room.
import { monthWords } from '../parts/spend-read.js'
import { cashOf } from './bill-make.js'
import { currencyOf, todayOf } from './time-common.js'

/** "$4K" */
export const shortCash = (ctx) => (cents) => new Intl.NumberFormat('en-US', { style: 'currency', currency: currencyOf(ctx), notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100)
export const MONEY_SETS = Object.freeze([{ name: 'Came in', colour: 0 }, { name: 'Spent', colour: 1 }])
/** The marks of a chart of months: [{ month, came, spent }]. A whole year has room for a letter of each on a phone. */
export const monthMarks = (ctx, months, run) => months.map((one) => ({ id: one.month, short: monthWords(one.month, one.month.slice(0, 4)).slice(0, months.length > 6 ? 1 : 3), name: monthWords(one.month, todayOf(ctx).slice(0, 4)), values: [one.came, one.spent], words: [cashOf(ctx)(one.came), cashOf(ctx)(one.spent)], run }))
