// Invoices in Settings, Business: days to pay, how to pay, and the numbers each computer gives.
import { setSeries } from '../parts/bill-actions.js'
import { seriesFor, seriesOf, serialAfter } from '../parts/bill-read.js'
import { PAY_DAYS } from '../parts/paper-copy.js'
import { button, fill, h } from '../shell/dom.js'
import { recordField } from '../shell/pieces.js'
import { keepSeries, mySeries } from './bill-make.js'
import { daysSmart } from './common.js'
import { paySetting } from './pay.js'
import { todayOf } from './time-common.js'

const numberSmart = (from) => ({
  mode: 'numeric',
  read(text) {
    const n = /^\d{1,6}$/.test(text.trim()) ? Number(text) : 0
    return n > from().last ? { value: n } : { problem: 'A number above ' + from().last + ', the last one given.' }
  },
  show: (n) => String(n),
})

/** → { els, paint() } */
export function billFields(ctx) {
  const { store } = ctx
  const id = () => 'ws'
  const mine = () => seriesFor(store, mySeries(ctx))
  const keep = (patch) => {
    keepSeries(ctx, setSeries(store, { series: mySeries(ctx), ...patch }))
    paint() // that these are the numbers of this browser is no change of a record
  }
  const days = recordField(ctx, { id, field: 'payDays', label: 'Days to pay an invoice', what: 'days to pay', test: 'set-biz-payDays', value: (ws) => store.value(ws, 'payDays') ?? PAY_DAYS, ...daysSmart })
  const how = recordField(ctx, { id, field: 'howToPay', label: 'How to pay, on every invoice', what: 'how to pay', long: true, test: 'set-biz-howToPay', placeholder: 'Bank and account number, or who a check is made out to' })
  const next = recordField(ctx, { id, field: 'number', label: 'Next number', what: 'next number', test: 'set-biz-next', keep: true, value: () => mine().last + 1, save: (n) => keep({ next: n }), ...numberSmart(mine) })
  const name = recordField(ctx, { id, field: 'computer', label: 'What you call this computer', what: 'name of this computer', test: 'set-biz-computer', placeholder: 'Laptop, office\u2026', value: () => (mine().series ? store.value(mine().series, 'name') : null), save: (words) => keep({ name: words }) })
  const says = h('p', { class: 'fl-dim', test: 'set-biz-serial' })
  const others = h('div', { class: 'pf-stack', test: 'set-biz-series' })
  const online = paySetting(ctx)
  let drawn = ''
  const el = h('section', { class: 'pf-stack' }, h('h2', { class: 'fl-set-head' }, 'Invoices'), days.el, how.el, online.el, h('div', { class: 'pf-pair' }, next.el, name.el), says, others)
  function paint() {
    for (const one of [days, how, online, next, name]) one.paint()
    const now = mine()
    says.textContent = 'The next invoice from this computer is ' + serialAfter(now, todayOf(ctx)) + '. Every computer has a letter of its own, so that two never give the same number, also without a connection.'
    const rest = seriesOf(store).filter((one) => one.series && one.letter !== now.letter)
    others.hidden = rest.length === 0
    const key = JSON.stringify([rest.map((one) => [one.letter, one.last, store.value(one.series, 'name')]), !!now.series, ctx.frozen()])
    if (key === drawn) return
    drawn = key
    fill(others, rest.map((one) => h('div', { class: 'fl-line-from' }, h('span', null, one.letter + ': ' + (store.value(one.series, 'name') || 'another computer') + ', last number ' + one.last), !now.series && !ctx.frozen() && button('This is that computer', { class: 'pf-btn', test: 'set-biz-take-' + one.letter, onclick: () => {
      keepSeries(ctx, one.series.id)
      paint()
    } }))))
  }
  return { el, paint }
}
