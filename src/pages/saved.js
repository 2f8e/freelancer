// The price list under Sales (docs/app/DESIGN.md, section 6, "What is used again"): items and texts, and templates. And its ways onto a paper: the window
// "From your list" and the star beside a block.
import { keepLine, keepSaved, keepTemplate, putSaved, putTemplate, removeSaved, removeTemplate } from '../parts/saved-actions.js'
import { linesOfTemplate, savedNamed, savedOf, templateNamed, templatesOf } from '../parts/saved-read.js'
import { paperHours } from '../parts/paper-words.js'
import { KIND, titleOfPaper } from '../parts/paper-copy.js'
import { h } from '../shell/dom.js'
import { openFields, openForm } from '../shell/forms.js'
import { createList, listPage } from '../shell/listpage.js'
import { recordCheck } from '../shell/pieces.js'
import { cashOf } from './bill-make.js'
import { newQuote, newSpec } from './paper-make.js'
import { budgetSmart, moneySmart } from './time-common.js'

const v = (ctx, rec, field) => ctx.store.value(rec, field)
const firstLine = (text) => String(text || '').trim().split('\n')[0].replace(/^- |\*\*/g, '')
/** "$90 an hour", "$800", or "No price". */
function priceWords(ctx, rec) {
  const price = v(ctx, rec, 'price')
  return price === null ? 'No price' : cashOf(ctx)(price) + (v(ctx, rec, 'hourly') ? ' an hour' : '')
}
const extras = (ctx, rec) => [!v(ctx, rec, 'hourly') && v(ctx, rec, 'unit') && 'per ' + v(ctx, rec, 'unit'), v(ctx, rec, 'minutes') && paperHours(v(ctx, rec, 'minutes')), v(ctx, rec, 'untaxed') && 'no tax'].filter(Boolean)
function templateWords(ctx, rec) {
  const names = linesOfTemplate(ctx.store, rec).filter((one) => one.role !== 'text' && one.text).map((one) => one.text)
  return names.slice(0, 4).join(', ') + (names.length > 4 ? ' and ' + (names.length - 4) + ' more' : '')
}

// ---- making and changing them ----

/** Something new for the list. `kind`: 'item' or 'text', what is chosen at first. */
export function newSaved(ctx, kind = 'item', done = null) {
  const { store } = ctx
  const item = (now) => now.kind === 'item'
  openForm(ctx, {
    test: 'new-saved', title: 'New in your price list', submit: 'Keep it',
    fields: [
      { id: 'kind', label: 'What is it?', kind: 'choice', value: kind, options: [{ id: 'item', label: 'An item' }, { id: 'text', label: 'A text' }] },
      { id: 'text', label: 'Name', required: 'Give it a name.', placeholder: 'Logo, hosting, terms of payment\u2026' },
      { id: 'price', label: 'Price', kind: 'smart', ...moneySmart(ctx), when: item },
      { id: 'per', label: 'The price is for', kind: 'choice', value: 'one', options: [{ id: 'one', label: 'One' }, { id: 'hour', label: 'An hour' }], when: item },
      { id: 'words', label: 'Words', kind: 'long', required: 'Write the text.', placeholder: 'What stands on the paper', when: (now) => !item(now) },
      { id: 'detail', label: 'Details', kind: 'long', more: true, placeholder: 'What stands below its name', when: item },
      { id: 'unit', label: 'The price is per', more: true, placeholder: 'page, piece, year\u2026', when: (now) => item(now) && now.per === 'one' },
      { id: 'minutes', label: 'How long it takes, only for you', kind: 'smart', more: true, ...budgetSmart(ctx), when: item },
      { id: 'untaxed', label: 'No tax on it', kind: 'check', more: true, when: item },
    ],
    told(now) {
      const old = now.text ? savedNamed(store, now.kind, now.text) : null
      return old ? '\u201c' + v(ctx, old, 'text') + '\u201d is in your list already. It becomes what you write here.' : ''
    },
    run(now) {
      const { was } = keepSaved(store, now.kind, item(now) ? { text: now.text, price: now.price, hourly: now.per === 'hour', detail: now.detail, unit: now.per === 'one' ? now.unit : null, minutes: now.minutes, untaxed: now.untaxed === true } : { text: now.text, detail: now.words })
      ctx.sayUndo(was === 'new' ? 'It is in your list' : 'Changed in your list', 'saved')
      if (done) return void done()
      return 'sales/prices'
    },
  })
}
export function openSaved(ctx, id) {
  const rec = ctx.store.get(id)
  if (!rec) return
  const item = v(ctx, rec, 'kind') === 'item'
  const what = item ? 'item in the price list' : 'kept text'
  const at = () => id
  const field = (name, label, more) => ({ field: name, label, what, test: 'saved-' + name, ...more })
  openFields(ctx, id, {
    test: 'saved', title: item ? 'Item in your price list' : 'Text you use again',
    fields: item
      ? [field('text', 'Name', { keep: true }), field('detail', 'Details', { long: true, placeholder: 'What stands below its name' }), field('price', 'Price', moneySmart(ctx)), recordCheck(ctx, { id: at, field: 'hourly', label: 'The price is for an hour', test: 'saved-hourly', what }), field('unit', 'Or per', { placeholder: 'page, piece, year\u2026' }), field('minutes', 'How long it takes, only for you', budgetSmart(ctx)), recordCheck(ctx, { id: at, field: 'untaxed', label: 'No tax on it', test: 'saved-untaxed', what }), { el: h('p', { class: 'fl-dim' }, 'Papers that have it already stay as they are.'), paint() {} }]
      : [field('text', 'Name', { keep: true }), field('detail', 'Words', { long: true, keep: true }), { el: h('p', { class: 'fl-dim' }, 'Papers that have it already stay as they are.'), paint() {} }],
    remove() {
      removeSaved(ctx.store, id)
      ctx.sayUndo('Deleted from your list', 'saved')
    },
  })
}
const begin = (ctx, id) => (v(ctx, ctx.store.get(id), 'kind') === 'spec' ? newSpec : newQuote)(ctx, null, id)
const beginWords = (ctx, rec) => (v(ctx, rec, 'kind') === 'spec' ? 'New spec with it' : 'New quote with it')
export function openTemplate(ctx, id) {
  const { store } = ctx
  const rec = store.get(id)
  if (!rec) return
  const cash = cashOf(ctx)
  const kind = v(ctx, rec, 'kind')
  const hourly = v(ctx, rec, 'billing') === 'hourly'
  const inside = linesOfTemplate(store, rec).filter((one) => one.text).map((one) => one.text + (one.price ? ', ' + cash(one.price) + (hourly ? ' an hour' : '') : ''))
  openFields(ctx, id, {
    test: 'template', title: 'Template of a ' + kind,
    fields: [{ field: 'name', label: 'Name', what: 'template', test: 'template-name', keep: true }, { el: h('p', { class: 'fl-inside', test: 'template-lines' }, inside.join('\n')), paint() {} }, { el: h('p', { class: 'fl-dim' }, 'To change what is in it, begin a ' + kind + ' with it, change that, and save it as a template under the same name.'), paint() {} }],
    actions: [{ label: beginWords(ctx, rec), icon: 'plus', test: 'template-use', run: () => begin(ctx, id) }],
    remove() {
      removeTemplate(store, id)
      ctx.sayUndo('Template deleted', 'saved')
    },
  })
}
/** From the menu of a spec or a quote. */
export function templateIt(ctx, docId) {
  const { store } = ctx
  const doc = store.get(docId)
  const kind = store.value(doc, 'kind')
  const own = titleOfPaper(store, doc)
  const nameOf = (pick) => (pick ? pick.create || pick.label : '')
  openForm(ctx, {
    test: 'as-template', title: 'Save as a template', submit: (now) => (templateNamed(store, kind, nameOf(now.name)) ? 'Replace the template' : 'Save it'),
    intro: 'All that is written in it is kept, with its prices. The client, the dates and the answer are not. Look whether a text names somebody.',
    fields: [{ id: 'name', label: 'Name', kind: 'pick', required: 'Give it a name.', placeholder: 'Small website, logo\u2026', value: own ? { create: own } : null, options: () => templatesOf(store, kind).map((rec) => ({ id: rec.id, label: v(ctx, rec, 'name') || 'No name' })), create: (text) => 'Save as \u201c' + text + '\u201d' }],
    run(now) {
      const { was } = keepTemplate(store, docId, nameOf(now.name))
      ctx.sayUndo((was === 'new' ? 'Saved' : 'The template is replaced') + '. The next ' + kind + ' can begin with it', 'saved')
    },
  })
}
/** The star beside a block: keep it for the next papers. */
export const keepIt = (ctx, lineId) => ctx.act('Keep in the price list', () => {
  const { id, was } = keepLine(ctx.store, lineId)
  const name = '\u201c' + v(ctx, ctx.store.get(id), 'text') + '\u201d'
  if (was === 'same') ctx.layers.toast(name + ' is in your price list as it is here.', { key: 'saved' })
  else ctx.sayUndo(name + (was === 'new' ? ' is in your price list now' : ' was in your price list, and is changed there'), 'saved')
})

// ---- the page ----

function savedRow(ctx, rec) {
  const item = v(ctx, rec, 'kind') === 'item'
  const detail = firstLine(v(ctx, rec, 'detail'))
  return {
    id: rec.id, title: v(ctx, rec, 'text') || 'No name', line: item ? [detail, ...extras(ctx, rec)].filter(Boolean).join(' \u00b7 ') : detail, words: v(ctx, rec, 'detail') || '',
    cells: {}, by: { amount: v(ctx, rec, 'price') }, amount: item ? priceWords(ctx, rec) : '', open: () => openSaved(ctx, rec.id),
  }
}
const templateRow = (ctx, rec) => ({
  id: rec.id, title: v(ctx, rec, 'name') || 'No name', line: KIND[v(ctx, rec, 'kind')] + (templateWords(ctx, rec) ? ': ' + templateWords(ctx, rec) : ''), cells: {}, by: { amount: null }, amount: '',
  open: () => openTemplate(ctx, rec.id), act: { label: beginWords(ctx, rec), run: () => begin(ctx, rec.id) },
})
export function mountSaved(ctx) {
  const { store } = ctx
  const parts = () => [
    { id: 'item', title: 'Items', rows: savedOf(store, 'item').map((rec) => savedRow(ctx, rec)) },
    { id: 'text', title: 'Texts', rows: savedOf(store, 'text').map((rec) => savedRow(ctx, rec)) },
    { id: 'template', title: 'Templates', rows: templatesOf(store).map((rec) => templateRow(ctx, rec)) },
  ]
  const none = {
    text: { title: 'No texts yet', text: 'Terms, what is not included, what you need from a client: what you write on every paper. The star beside a text on a paper keeps it as well.', actions: [{ label: 'New text', icon: 'plus', test: 'saved-first-text', run: () => newSaved(ctx, 'text') }] },
    template: { title: 'No templates yet', text: 'Write a spec or a quote as you like it. \u201cSave as a template\u201d stands in its menu, and the next one can begin with it.', actions: [{ label: 'New quote', icon: 'plus', test: 'saved-first-quote', run: () => newQuote(ctx) }] },
  }
  return listPage(ctx, {
    test: 'saved', title: 'Price list',
    lead: () => (store.list('saved').length + store.list('template').length ? '\u201cFrom your list\u201d puts them on a spec, a quote or an invoice.' : ''),
    action: { label: 'Add one', icon: 'plus', test: 'saved-new', run: () => newSaved(ctx) },
    search: 'Search the price list',
    filters: [{ id: 'which', label: 'Which', usual: 'all', options: [{ id: 'all', label: 'All' }, { id: 'item', label: 'Items' }, { id: 'text', label: 'Texts' }, { id: 'template', label: 'Templates' }] }],
    columns: [{ id: 'title', label: 'Name' }, { id: 'amount', label: 'Price', down: true }],
    read({ which }) {
      const all = parts()
      const one = all.find((part) => part.id === which)
      return { groups: one ? [{ ...one, title: '' }] : all, counts: { which: { all: all.reduce((sum, part) => sum + part.rows.length, 0), ...Object.fromEntries(all.map((part) => [part.id, part.rows.length])) } } }
    },
    empty: ({ which }) => none[which] || { title: 'Nothing in your list yet', text: 'What you sell again and again, with its price, and what you write on every paper. The star beside an item on a paper keeps it here as well.', actions: [{ label: 'New item', icon: 'plus', test: 'saved-first', run: () => newSaved(ctx) }] },
  })
}

// ---- onto a paper ----

/** The window "From your list". Each press puts one on the paper, and it stays open for the next; a template is all of a paper, so it closes. */
export function fromList(ctx, docId) {
  const { store } = ctx
  const kind = store.value(store.get(docId), 'kind')
  const put = new Map() // how many of each were put on it
  const add = (rec, run) => () => ctx.act('Add from the list', () => {
    put.set(rec.id, (put.get(rec.id) || 0) + 1)
    run()
  })
  const row = (rec, more) => ({ id: rec.id, state: put.has(rec.id) ? { word: put.get(rec.id) > 1 ? 'Added ' + put.get(rec.id) + ' times' : 'Added', tone: 'good' } : null, ...more })
  const list = createList(ctx, {
    test: 'from-list', search: 'Search your list',
    read: () => ({ groups: [
      { id: 'item', title: 'Items', rows: savedOf(store, 'item').map((rec) => row(rec, { ...savedRow(ctx, rec), line: firstLine(v(ctx, rec, 'detail')), cells: undefined, amount: kind === 'spec' ? '' : priceWords(ctx, rec), open: add(rec, () => putSaved(store, docId, rec.id)) })) },
      { id: 'text', title: 'Texts', rows: savedOf(store, 'text').map((rec) => row(rec, { ...savedRow(ctx, rec), cells: undefined, open: add(rec, () => putSaved(store, docId, rec.id)) })) },
      { id: 'template', title: 'Templates', rows: (kind === 'spec' || kind === 'quote' ? templatesOf(store, kind) : []).map((rec) => row(rec, { title: v(ctx, rec, 'name') || 'No name', line: templateWords(ctx, rec), open: add(rec, () => {
        putTemplate(store, docId, rec.id)
        sheet.close()
        ctx.sayUndo('All of \u201c' + v(ctx, rec, 'name') + '\u201d is on the ' + kind, 'paper')
      }) })) },
    ] }),
    empty: () => ({ title: 'Your list is empty', text: 'What you sell again and again, and what you write on every paper, can wait here. The star beside a block keeps it.', actions: [{ label: 'New item', icon: 'plus', test: 'from-list-new', run: () => newSaved(ctx, 'item', () => {}) }] }),
  })
  const sheet = openFields(ctx, docId, {
    test: 'from-list', title: 'From your list', fields: [list],
    actions: [{ label: 'Open the price list', icon: 'star', test: 'from-list-open', always: true, run: () => ctx.go('sales/prices') }],
  })
}
