// The windows for papers: a new one, giving one out, the answer, and what stands on all of them. Each says before what
// it will do.
import { acceptPlan, acceptQuote, addQuote, addSpec, declinePaper, giveOut } from '../parts/paper-actions.js'
import { businessName, KIND, QUOTE_DAYS, toWhom } from '../parts/paper-copy.js'
import { papersIn, standOf } from '../parts/paper-read.js'
import { rateWords, readRate } from '../parts/paper-words.js'
import { aboutOf, nameOf, projectsIn } from '../parts/crm-read.js'
import { amount } from '../parts/time-words.js'
import { h } from '../shell/dom.js'
import { openFields, openForm } from '../shell/forms.js'
import { recordField } from '../shell/pieces.js'
import { aboutLine, daysSmart, emailSmart } from './common.js'
import { clientOptions } from './make.js'
import { printOnce, savePdf } from './paper-out.js'
import { readShare } from '../parts/bill-words.js'
import { billFields } from './bill-settings.js'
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
export const newSpec = (ctx, about) => askWhere(ctx, about, { test: 'new-spec', title: 'New spec', submit: 'Write the spec', run: (values) => addSpec(ctx.store, values) })
export const newQuote = (ctx, about) => askWhere(ctx, about, {
  test: 'new-quote', title: 'New quote', submit: 'Make the quote',
  more: [{ id: 'billing', label: 'Price', kind: 'choice', value: 'fixed', options: [{ id: 'fixed', label: 'Fixed' }, { id: 'hourly', label: 'By the hour' }] }],
  run: (values) => addQuote(ctx.store, { ...values, from: newestSpec(ctx, values.project) }),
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
export const BUSINESS_TAB = { id: 'business', label: 'Business', icon: 'user', group: 'This workspace', note: 'What stands on your specs, quotes and invoices. Kept in the file, so it is the same for everybody who uses it.', page(ctx) {
  const { store } = ctx
  const id = () => 'ws'
  const fields = [
    ...businessFields(ctx, 'set-biz'),
    recordField(ctx, { id, field: 'quoteDays', label: 'A quote is valid for', what: 'days a quote is valid', test: 'set-biz-quoteDays', value: (ws) => store.value(ws, 'quoteDays') ?? QUOTE_DAYS, ...daysSmart }),
    recordField(ctx, { id, field: 'quoteTerms', label: 'Terms at the end of a new quote', what: 'terms', long: true, test: 'set-biz-quoteTerms', placeholder: 'Half when we begin, the rest on delivery.' }),
    recordField(ctx, { id, field: 'taxRate', label: 'Tax on new quotes and invoices', what: 'tax rate', test: 'set-biz-taxRate', ...rateSmart }),
    recordField(ctx, { id, field: 'taxName', label: 'What the tax is called', what: 'name of the tax', test: 'set-biz-taxName', placeholder: 'Tax' }),
  ]
  const bills = billFields(ctx)
  const size = h('select', { class: 'pf-input', test: 'set-biz-paperSize', onchange: () => ctx.act('Change paper size', () => store.tx('Change paper size', (t) => t.update('ws', { paperSize: size.value }))) }, h('option', { value: 'letter' }, 'US Letter'), h('option', { value: 'a4' }, 'A4'))
  return {
    kids: [h('div', { class: 'pf-stack' }, fields.map((one) => one.el), h('label', { class: 'pf-field' }, h('span', { class: 'pf-field-label' }, 'Paper size'), size), bills.el)],
    draw() {
      for (const one of fields) one.paint()
      bills.paint()
      size.value = store.value(store.get('ws'), 'paperSize')
      size.disabled = ctx.frozen()
    },
  }
} }

// ---- giving it out ----

const who = (ctx, doc) => toWhom(ctx.store, doc) || 'your client'
/** The version is made, and only then saved or printed: what somebody holds is what is kept. */
export function giveItOut(ctx, id) {
  const { store } = ctx
  const doc = store.get(id)
  const number = standOf(store, doc, todayOf(ctx)).versions.length + 1
  openForm(ctx, {
    test: 'give', title: 'Give it to ' + who(ctx, doc), submit: 'Make ' + (number === 1 ? 'it final' : 'version ' + number + ' final'),
    intro: 'What you give out is kept as it is now, whatever you change later. Undo does not reach it. You can go on writing, and give out the next version.',
    fields: [{ id: 'how', label: 'How do they get it?', kind: 'choice', value: 'pdf', options: [{ id: 'pdf', label: 'As a PDF' }, { id: 'print', label: 'On paper' }, { id: 'none', label: 'They have it already' }] }],
    run({ how }) {
      const version = store.get(giveOut(store, id, { today: todayOf(ctx), now: ctx.now() }))
      const copy = store.value(version, 'copy')
      if (how === 'print') setTimeout(function later() {
        printOnce(ctx, copy) // once the window is gone
      }, 0)
      const name = how === 'pdf' ? savePdf(ctx, copy, store.value(version, 'at')) : ''
      ctx.layers.toast(name ? '\u201c' + name + '\u201d is among your downloads. Send it to ' + who(ctx, doc) + '.' : KIND[store.value(doc, 'kind')] + ' for ' + who(ctx, doc) + ': version ' + number + ' is kept.', { key: 'paper' })
    },
  })
}

// ---- the answer ----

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
  const picked = (values) => items.filter((one) => !one.optional || values['take-' + one.id]).map((one) => one.id)
  const firm = plan.items.length
  openForm(ctx, {
    test: 'accept', title: 'The quote is accepted', submit: 'Accepted',
    intro: (project ? '\u201c' + nameOf(store, project) + '\u201d becomes an open project' + (firm ? ' with ' + count(firm, 'task', 'tasks') : '') + (plan.first ? '.' : '. It has accepted quotes already, so this one comes on top.') : 'Its project was deleted, so only the answer is kept.') + ' Undo takes it back.',
    fields: [
      ...optional.map((one) => ({ id: 'take-' + one.id, label: 'Also taken: ' + one.text + (one.sum === null ? '' : ', ' + cash(one.sum)), kind: 'check' })),
      ...(!project ? [] : hourly
        ? [{ id: 'rate', label: 'Rate per hour', kind: 'smart', value: plan.rate, ...moneySmart(ctx) }]
        : [{ id: 'price', label: 'Price of the project' + (taxRate ? ', before tax' : '') + (optional.length ? ', without what is ticked above' : ''), kind: 'smart', value: plan.price, ...moneySmart(ctx) }]),
      ...(!project ? [] : [{ id: 'budget', label: 'Time it may take', kind: 'smart', value: plan.budget, ...budgetSmart(ctx) }, { id: 'tasks', label: 'Make a task of each item', kind: 'check', value: true }]),
      ...(!project || hourly || !plan.total ? [] : [
        { id: 'deposit', label: 'Begin an invoice for a deposit', kind: 'check' },
        { id: 'share', label: 'How much of ' + cash(plan.total) + '?', kind: 'smart', value: Math.round(plan.total / 2), required: 'Say how much, such as \u201c50%\u201d.', read: (text) => readShare(text, plan.total, plan.total), show: cash, when: (now) => now.deposit === true },
      ]),
    ],
    run(values) {
      const ids = picked(values)
      const all = acceptPlan(store, id, today, ids)
      const more = (field) => (values[field] === null ? null : values[field] + ((all[field] || 0) - (plan[field] || 0))) // what is ticked comes on top of what stands there
      const made = acceptQuote(store, id, { picked: ids, billing: plan.billing, price: hourly ? null : more('price'), rate: hourly ? values.rate : null, budget: values.budget === null && all.budget ? all.budget - (plan.budget || 0) || null : more('budget'), tasks: values.tasks === true, deposit: values.deposit ? values.share : null }, today)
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
