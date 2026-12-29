// The screen "Overview" (docs/app/DESIGN.md, section 5): the head of a list page, and below it figures, drawings and short lists
// that each lead to where they come from. Home and the first page of Finance are one. Nothing is filtered or sorted here.
import { h } from '../shell/dom.js'
import { pageHead } from '../shell/listpage.js'

/** `head`: as pageHead() takes it. `parts`: what stands below, in their order. → { el, head }; whoever mounts it paints both. */
export function overviewPage(ctx, { head, parts }) {
  const top = pageHead(ctx, head)
  return { head: top, el: h('div', { class: 'pf-page', test: head.test + '-page' }, h('div', { class: 'pf-page-in' }, top.el, parts)) }
}
