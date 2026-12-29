// The windows for papers: a new one, giving one out, the answer, and what stands on all of them. Each says before what
// it will do.
import { acceptPlan, acceptQuote, addQuote, addSpec, declinePaper } from '../parts/paper-actions.js'
import { businessName, QUOTE_DAYS } from '../parts/paper-copy.js'
import { papersIn } from '../parts/paper-read.js'
import { rateWords, readRate } from '../parts/paper-words.js'
import { templatesOf } from '../parts/saved-read.js'
import { aboutOf, nameOf, projectsIn } from '../parts/crm-read.js'
import { amount } from '../parts/time-words.js'
import { h } from '../shell/dom.js'
import { openFields, openForm } from '../shell/forms.js'
import { recordField } from '../shell/pieces.js'
import { aboutLine, daysSmart, emailSmart } from './common.js'
import { clientOptions } from './make.js'
import { readShare } from '../parts/bill-words.js'
import { billFields } from './bill-settings.js'
import { mailFields } from './mail-settings.js'
import { budgetSmart, count, currencyOf, moneySmart, todayOf } from './time-common.js'

export const rateSmart = { mode: 'decimal', placeholder: 'No tax', read: readRate, show: rateWords }

// ---- a new paper ----

const projectAbout = (ctx, about) => {
  const rec = about && ctx.store.get(about.id)
  if (!rec) return null
  if (rec.type === 'project') return rec
  if (rec.type === 'document') return ctx.store.get(ctx.store.value(rec, 'project') || '-') || null
  return rec.type === 'activity' ? aboutOf(ctx.store, rec) : null
}
function askWhere(ctx, about, { test, title, submit, more = [], run }) {
  const { store } = ctx
  const rec = projectAbout(ctx, about)
  const client = about && store.get(about.id) && store.get(about.id).type === 'customer' ? store.get(about.id) : null
  openForm(ctx, {
    test, title, submit,
    fields: [
      { id: 'project', label: 'What is it for?', kind: 'pick', placeholder: 'Choose a project or lead, or type a new name', required: 'Choose a project, or type the name of a new one.', value: rec && { id: rec.id, label: nameOf(store, rec) }, options: () => projectsIn(store, 'lead', 'open').map((one) => ({ id: one.id, label: nameOf(store, one), line: aboutLine(ctx, one) })), create: (text) => 'New lead \u201c' + text + '\u201d' },
      { id: 'client', label: 'Client', kind: 'pick', placeholder: 'Choose, or type a new name', when: (now) => !!(now.project && now.project.create), value: client && { id: client.id, label: nameOf(store, client) }, options: () => clientOptions(ctx), create: (text) => 'New client \u201c' + text + '\u201d' },
      ...more,
    ],
    run: (values) => 'document/' + run(values),
  })
}
/** What it begins with, asked only of somebody who has a template. `chosen`: the one picked already. */
function templateField(ctx, kind, chosen) {
  const all = templatesOf(ctx.store, kind).map((rec) => ({ id: rec.id, label: ctx.store.value(rec, 'name') || 'No name' }))
  return all.length ? [{ id: 'template', label: 'Begin with', kind: 'pick', placeholder: kind === 'spec' ? 'The usual headings' : 'The items of the spec, or nothing', none: kind === 'spec' ? 'The usual headings' : 'No template', value: all.find((one) => one.id === chosen) || null, options: () => all }] : []
}
const templateIn = (values) => (values.template ? values.template.id : null)
/** `template`: the id of the one it begins with, when that was chosen before (the price list). */
export const newSpec = (ctx, about, template = null) => askWhere(ctx, about, { test: 'new-spec', title: 'New spec', submit: 'Write the spec', more: templateField(ctx, 'spec', template), run: (values) => addSpec(ctx.store, { project: values.project, client: values.client, template: templateIn(values) }) })
export const newQuote = (ctx, about, template = null) => askWhere(ctx, about, {
  test: 'new-quote', title: 'New quote', submit: 'Make the quote',
  more: [...templateField(ctx, 'quote', template), { id: 'billing', label: 'Price', kind: 'choice', value: 'fixed', options: [{ id: 'fixed', label: 'Fixed' }, { id: 'hourly', label: 'By the hour' }], when: (now) => !now.template }],
  run: (values) => addQuote(ctx.store, { ...values, template: templateIn(values), from: newestSpec(ctx, values.project) }),
})
/** The spec a quote of a project begins with, or null. */
function newestSpec(ctx, project) {
  const all = project && project.id ? papersIn(ctx.store, project.id, 'spec') : []
  return all.length ? all[all.length - 1].id : null
}
/** From the page of a project there is nothing to ask. */
export const specFor = (ctx, project) => ctx.act('New spec', () => ctx.go('document/' + addSpec(ctx.store, { project: { id: project } })))
export const quoteFor = (ctx, project, from = newestSpec(ctx, { id: project })) => ctx.act('New quote', () => ctx.go('document/' + addQuote(ctx.store, { project: { id: project }, from })))

// ---- what stands on every paper ----

/** The fields about the business, for Settings and for the window that opens where one is missing. */
export function businessFields(ctx, prefix = 'biz') {
  const field = (name, label, more = {}) => recordField(ctx, { id: () => 'ws', field: name, label, what: 'your business', test: prefix + '-' + name, ...more })
  return [
    field('business', 'Name on your papers', { placeholder: businessName(ctx.store) || 'Swift Studio, or your own name' }),
    field('address', 'Address', { long: true }),
    field('email', 'Email', emailSmart),
    field('phone', 'Phone', { type: 'tel' }),
    field('website', 'Website'),
    field('taxNumber', 'Tax number', { placeholder: 'As it should stand there, such as \u201cEIN 12-3456789\u201d' }),
  ]
}
export function openBusiness(ctx) {
  openFields(ctx, 'ws', { test: 'business', title: 'Your business', fields: [...businessFields(ctx), { el: h('p', { class: 'fl-dim' }, 'It stands on every paper. You find it again in Settings, Business.'), paint() {} }] })
}
/** The page "Business" of Settings. */
export const BUSINESS_TAB = { id: 'business', label: 'Business', icon: 'user', group: 'This workspace', words: 'company name address phone website tax vat quote valid terms paper size letter a4 invoice number days to pay bank computer email texts reminder credit note', note: 'What stands on your specs, quotes and invoices. Kept in the file, so it is the same for everybody who uses it.', page(ctx) {
  const { store } = ctx
  const id = () => 'ws'
  const fields = businessFields(ctx, 'set-biz')
  const quotes = [
    recordField(ctx, { id, field: 'quoteDays', label: 'A quote is valid for', what: 'days a quote is valid', test: 'set-biz-quoteDays', value: (ws) => store.value(ws, 'quoteDays') ?? QUOTE_DAYS, ...daysSmart }),
    recordField(ctx, { id, field: 'quoteTerms', label: 'Terms at the end of a new quote', what: 'terms', long: true, test: 'set-biz-quoteTerms', placeholder: 'Half when we begin, the rest on delivery.' }),
  ]
  const taxes = [
    recordField(ctx, { id, field: 'taxRate', label: 'Tax on new quotes and invoices', what: 'tax rate', test: 'set-biz-taxRate', ...rateSmart }),
    recordField(ctx, { id, field: 'taxName', label: 'What the tax is called', what: 'name of the tax', test: 'set-biz-taxName', placeholder: 'Tax' }),
  ]
  const part = (title, list, more) => h('section', { class: 'pf-stack' }, h('h2', { class: 'fl-set-head' }, title), list.map((one) => one.el), more)
  const bills = billFields(ctx)
  const mails = mailFields(ctx)
  const size = h('select', { class: 'pf-input', test: 'set-biz-paperSize', onchange: () => ctx.act('Change paper size', () => store.tx('Change paper size', (t) => t.update('ws', { paperSize: size.value }))) }, h('option', { value: 'letter' }, 'US Letter'), h('option', { value: 'a4' }, 'A4'))
  return {
    kids: [h('div', { class: 'pf-stack' }, fields.map((one) => one.el), part('Quotes', quotes), part('Tax and paper', taxes, h('label', { class: 'pf-field' }, h('span', { class: 'pf-field-label' }, 'Paper size'), size)), bills.el, mails.el)],
    draw() {
      for (const one of [...fields, ...quotes, ...taxes]) one.paint()
      bills.paint()
      mails.paint()
      size.value = store.value(store.get('ws'), 'paperSize')
      size.disabled = ctx.frozen()
    },
  }
} }

/** What accepting does, with everything that can be put right before. */
export function acceptIt(ctx, id) {
  const { store } = ctx
  const today = todayOf(ctx)
  const plan = acceptPlan(store, id, today)
  if (!plan) return
  const { items, taxRate } = store.value(plan.version, 'copy')
  const cash = (cents) => amount(cents, currencyOf(ctx))
  const project = store.get(store.value(store.get(id), 'project') || '-')
  const optional = items.filter((one) => one.optional)
  const hourly = plan.billing === 'hourly'
  const was = !plan.first && project && !hourly ? store.value(project, 'price') : null
  const picked = (values) => items.filter((one) => !one.optional || values['take-' + one.id]).map((one) => one.id)
  const firm = plan.items.length
  openForm(ctx, {
    test: 'accept', title: 'The quote is accepted', submit: 'Accepted',
    intro: (project ? '\u201c' + nameOf(store, project) + (plan.first ? '\u201d becomes an open project' + (firm ? ' with ' + count(firm, 'task', 'tasks') : '') : '\u201d gets ' + count(firm, 'more task', 'more tasks')) + (plan.first ? '.' : plan.aside ? '. It is billed by the hour, and stays so. This price is billed by itself, and time on its tasks is not billed again.' : plan.quoted === 'hourly' && plan.billing === 'fixed' ? '. It has a fixed price, and stays so: what these hours come to is added to it.' : '. It comes on top of what was agreed before.') : 'Its project was deleted, so only the answer is kept.') + ' Undo takes it back.',
    fields: [
      ...optional.map((one) => ({ id: 'take-' + one.id, label: 'Also taken: ' + one.text + (one.sum === null ? '' : ', ' + cash(one.sum)), kind: 'check' })),
      ...(!project || (hourly && !plan.first) ? [] : hourly
        ? [{ id: 'rate', label: 'Rate per hour', kind: 'smart', value: plan.rate, ...moneySmart(ctx) }]
        : [{ id: 'price', label: 'Price of the project' + (was ? ', ' + cash(was) + ' until now' : '') + (taxRate ? ', before tax' : '') + (optional.length ? ', without what is ticked above' : ''), kind: 'smart', value: plan.price, ...moneySmart(ctx) }]),
      ...(!project ? [] : [{ id: 'budget', label: 'Time it may take', kind: 'smart', value: plan.budget, ...budgetSmart(ctx) }, { id: 'tasks', label: 'Make a task of each item', kind: 'check', value: true }]),
      ...(plan.aside && project ? [{ id: 'bill', label: 'Begin the invoice for it: ' + cash(plan.total), kind: 'check', value: true }] : []),
      ...(!project || hourly || !plan.total ? [] : [
        { id: 'deposit', label: 'Begin an invoice for a deposit', kind: 'check' },
        { id: 'share', label: 'How much of ' + cash(plan.total) + '?', kind: 'smart', value: Math.round(plan.total / 2), required: 'Say how much, such as \u201c50%\u201d.', read: (text) => readShare(text, plan.total, plan.total), show: cash, when: (now) => now.deposit === true },
      ]),
    ],
    run(values) {
      const ids = picked(values)
      const all = acceptPlan(store, id, today, ids)
      const more = (field) => (values[field] === null ? null : values[field] + ((all[field] || 0) - (plan[field] || 0))) // what is ticked comes on top of what stands there
      const made = acceptQuote(store, id, { picked: ids, billing: plan.billing, price: hourly ? null : more('price'), rate: !hourly ? null : plan.first ? values.rate : plan.rate, bill: values.bill === true, budget: values.budget === null && all.budget ? all.budget - (plan.budget || 0) || null : more('budget'), tasks: values.tasks === true, deposit: values.deposit ? values.share : null }, today)
      ctx.sayUndo('Accepted' + (made.tasks ? ', and ' + count(made.tasks, 'task', 'tasks') + ' made' : ''), 'paper')
      return made.invoice ? 'document/' + made.invoice : project ? 'project/' + project.id + '/work' : undefined
    },
  })
}
export function declineIt(ctx, id) {
  ctx.act('Quote declined', () => {
    declinePaper(ctx.store, id, todayOf(ctx))
    ctx.sayUndo('Marked as declined', 'paper')
  })
}
