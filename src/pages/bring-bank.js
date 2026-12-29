// How a line of a bank statement looks before it is brought in, and the window that says what it was for (docs/app/DESIGN.md,
// "The bank statement"). bring-table.js has the list, and src/parts/bank.js what the app thinks of each line.
import { bookOf, invoiceOf } from '../parts/bill-read.js'
import { nameOf } from '../parts/crm-read.js'
import { CATEGORIES } from '../parts/spend-read.js'
import { beenWords } from '../parts/time-days.js'
import { openForm } from '../shell/forms.js'
import { cashOf, wayOf } from './bill-make.js'
import { saidBefore } from './common.js'
import { count, currencyOf, projectOptions, todayOf } from './time-common.js'

export const BANK_GROUPS = [['pays', 'Paid an invoice'], ['in', 'Came in, and we cannot tell what for'], ['spends', 'Went out'], ['like', 'You wrote these down already'], ['gone', 'You deleted these'], ['here', 'Here already'], ['no', 'Left out']]

/** What a line is, as a row of the list. */
export function bankLine(ctx, row) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const paid = (row.pays || []).map((one) => invoiceOf(store, one.document)).filter(Boolean)
  const serials = paid.map((one) => one.serial).join(' and ')
  const project = row.fields && row.fields.project ? store.get(row.fields.project) : null
  const more = row.fields ? [row.fields.category, project && nameOf(store, project)] : [paid.length && 'invoice ' + serials]
  return {
    id: row.key, title: paid.length ? paid[0].to || row.title : row.title,
    line: [row.day && beenWords(row.day, todayOf(ctx)), ...more, row.line !== row.title && row.line].filter(Boolean).join(' \u00b7 '), words: row.line,
    amount: row.amount ? (row.amount > 0 ? '+' : '') + cash(row.amount) : '', by: { amount: row.amount },
    state: row.why ? { word: row.why, tone: 'warn' } : row.state === 'pays' && !row.sure ? { word: 'Is it this one?', tone: 'warn' } : null,
  }
}

/** "2 payments, $1,500, and 3 expenses, $27.49" */
export function bankWords(ctx, rows) {
  const cash = cashOf(ctx)
  const pays = rows.filter((row) => !row.fields).flatMap((row) => row.pays)
  const spent = rows.filter((row) => row.fields)
  const sum = (list) => cash(list.reduce((cents, one) => cents + one.amount, 0))
  return [pays.length && count(pays.length, 'payment', 'payments') + ', ' + sum(pays), spent.length && count(spent.length, 'expense', 'expenses') + ', ' + sum(spent.map((row) => row.fields))].filter(Boolean).join(', and ')
}

/** The window that says what a line was for. `done(more)`: with what is different about the row then. */
export function openLine(ctx, row, done) {
  const { store } = ctx
  const cash = cashOf(ctx)
  const about = beenWords(row.day, todayOf(ctx)) + ', ' + cash(Math.abs(row.amount)) + (row.line ? ': \u201c' + row.line + '\u201d' : '')
  if (row.amount > 0) {
    const label = (one) => one.serial + ' ' + one.to
    const open = Array.from(bookOf(store).invoices.values()).filter((one) => one.open > 0 && one.currency === currencyOf(ctx)).sort((a, b) => Math.abs(a.open - row.amount) - Math.abs(b.open - row.amount) || (a.due < b.due ? -1 : 1))
    const now = row.pays && row.pays.length === 1 ? invoiceOf(store, row.pays[0].document) : null
    return openForm(ctx, {
      test: 'bank-in', title: 'What was it for?', submit: 'It paid this invoice', intro: about,
      fields: [{ id: 'invoice', label: 'Which invoice?', kind: 'pick', placeholder: 'Its number, or who it is for', required: 'Choose the invoice, or press Cancel and leave the line out.', value: now && { id: now.id, label: label(now) }, options: () => open.map((one) => ({ id: one.id, label: label(one), line: cash(one.open) + ' open' })) }],
      told({ invoice }) {
        const one = invoice && invoiceOf(store, invoice.id)
        if (!one) return open.length ? '' : 'No invoice is open. Money that is not for an invoice is not written down.'
        const rest = one.open - row.amount
        return rest === 0 ? 'It is paid with that' : rest > 0 ? cash(rest) + ' stays open' : cash(-rest) + ' more than is open'
      },
      run: ({ invoice }) => void done({ state: 'pays', sure: true, pays: [{ document: invoice.id, amount: row.amount }] }),
    })
  }
  const { fields } = row
  const pick = (value) => (value ? { id: value, label: value } : null)
  const project = fields.project ? store.get(fields.project) : null
  return openForm(ctx, {
    test: 'bank-out', title: 'What was it for?', submit: 'Bring it in like this', intro: about,
    fields: [
      { id: 'payee', label: 'Who did you pay?', kind: 'pick', value: pick(fields.payee), options: () => saidBefore(ctx, 'expense', 'payee'), create: (text) => text },
      { id: 'category', label: 'Kind of cost', kind: 'pick', placeholder: 'Choose, or type your own', value: pick(fields.category), options: () => saidBefore(ctx, 'expense', 'category', CATEGORIES), create: (text) => text },
      { id: 'text', label: 'What for?', value: fields.text },
      { id: 'project', label: 'For a project?', kind: 'pick', placeholder: 'None, it is for the business', none: 'No project', value: project && { id: project.id, label: nameOf(store, project) }, options: () => projectOptions(ctx) },
      { id: 'billable', label: 'The client pays for it', kind: 'check', value: project ? fields.billable === true : true, when: (now) => !!now.project },
    ],
    run(now) {
      const to = now.project ? store.get(now.project.id) : null
      const payee = wayOf(now.payee)
      done({ title: payee || row.title, fields: { ...fields, payee, category: wayOf(now.category), text: now.text, project: to ? to.id : null, projectName: to ? nameOf(store, to) : null, billable: !!to && now.billable === true } })
    },
  })
}
