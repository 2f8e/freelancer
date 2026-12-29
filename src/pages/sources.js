// Where a client or a lead came from: what was written before can be chosen again, so that the same is called the same and
// "Where work comes from" (leads.js) can count it.
import { sourcesUsed } from '../parts/sales-read.js'
import { pickButton } from '../shell/picker.js'

const SOURCES = ['Referral', 'Repeat client', 'Website', 'Search', 'Social media', 'Event']
/** What a picker gave as words, or null. */
export const saidOf = (pick) => (pick ? pick.create || pick.id : null)

/** What was written before, then what is usual. */
const sourceOptions = (ctx) => {
  const used = sourcesUsed(ctx.store)
  return [...used, ...SOURCES.filter((one) => !used.some((other) => other.toLowerCase() === one.toLowerCase()))].map((one) => ({ id: one, label: one }))
}
/** Where a client or a project came from, as a field of its record. */
export const sourceButton = (ctx, id, test) => pickButton(ctx, {
  test, label: 'Where they came from', placeholder: 'Choose, or type your own', none: 'Not known', options: () => sourceOptions(ctx), create: (text) => text, text: () => ctx.store.value(ctx.store.get(id), 'source') || 'Not known',
  onPick: (value) => ctx.act('Edit where they came from', () => ctx.store.tx('Edit where they came from', (t) => t.update(id, { source: saidOf(value) }))),
})

/** The same for openForm. */
export const sourceField = (ctx) => ({ id: 'source', label: 'Where they came from', kind: 'pick', placeholder: 'Choose, or type your own', options: () => sourceOptions(ctx), create: (text) => text, more: true })
