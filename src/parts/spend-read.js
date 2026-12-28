// What the pages read from expenses. Pure, and nothing here is stored.

/** Usual kinds of cost of somebody who works for themselves. They are proposals: anything can be typed. */
export const CATEGORIES = Object.freeze(['Software', 'Equipment', 'Office supplies', 'Travel', 'Meals', 'Phone and internet', 'Advertising', 'Insurance', 'Fees', 'Contract labor', 'Training', 'Rent', 'Other'])
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "March", and with its year when that is not `year`. */
export const monthWords = (month, year) => MONTHS[Number(month.slice(5, 7)) - 1] + (month.slice(0, 4) === year ? '' : ' ' + month.slice(0, 4))

/** Expenses by month, the newest first: [{ id: '2027-01', title, list }]. */
export function monthsOf(store, expenses, year) {
  const months = new Map()
  const day = (rec) => store.value(rec, 'day') || ''
  for (const rec of expenses.slice().sort((a, b) => (day(a) < day(b) ? 1 : day(a) > day(b) ? -1 : a.c < b.c ? 1 : -1))) {
    const id = day(rec).slice(0, 7)
    if (!months.has(id)) months.set(id, [])
    months.get(id).push(rec)
  }
  return Array.from(months, ([id, list]) => ({ id: id || 'none', title: id ? monthWords(id, year) : 'Without a day', list }))
}
