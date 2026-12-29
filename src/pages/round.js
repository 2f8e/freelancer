// The round (docs/app/DESIGN.md, section 15): every open project where it stands between the first call and the money, on a
// ring of five stages with what each is worth. What waits is joined to the middle, where the queue begins. What it shows
// can be read in the lists as well: every mark is a button that leads to its project, every stage one that leads to its list.
import { nameOf } from '../parts/crm-read.js'
import { billState } from '../parts/bill-read.js'
import { STAGES, stagesOf } from '../parts/round-read.js'
import { shortDay } from '../parts/time-days.js'
import { amount, hours } from '../parts/time-words.js'
import { drawing, fill, h, icon } from '../shell/dom.js'
import { tile } from '../shell/pieces.js'
import { cashOf } from './bill-make.js'
import { markOf } from './common.js'
import { count, currencyOf, todayOf } from './time-common.js'
import { shortCash } from './money-words.js'
import { standing } from '../parts/time-report.js'

const LABELS = { lead: 'Leads', quote: 'Quotes', work: 'Work', bill: 'To bill', owed: 'Owed' }
const WAYS = { lead: 'sales/leads', quote: 'sales/quotes', work: 'work/projects', bill: 'finance/invoices', owed: 'finance/invoices' }
const MOST = 3 // so many marks of a stage are on the ring at most, and fewer where they would lie over one another; the list of the stage has all its projects
const ASIDE = [0, 5, 10, 15, 20, 25] // degrees a mark that stands alone may go out of the way, upwards
const PLACES = { 2: [32, 40, 48].flatMap((span) => [[span, 0.7, 0.66], [span, 0.78, 0.74]]), 3: [50, 56, 62].flatMap((span) => [[span, 0.7, 0.66], [span, 0.78, 0.74]]) } // [degrees from the first to the last, how far out they stand]
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
const GAP = 1.6 // degrees between two stages
/** "3:10", and from ten hours on "38": it stands in little room. */
const workHours = (seconds) => (seconds < 36000 ? hours(seconds).replace(/:00$/, '') : String(Math.round(seconds / 3600)))
const round = (n) => Math.round(n * 10) / 10

/** What is said below the name of a project, by its stage. */
function wordsOf(ctx, id, { project, bill, invoice, quote }) {
  const { store } = ctx
  const today = todayOf(ctx)
  if (id === 'lead') return store.value(project, 'expected') ? 'about ' + amount(store.value(project, 'expected'), currencyOf(ctx)) : 'asked'
  if (id === 'quote') return quote.stand.waiting ? 'out for ' + count(quote.stand.waiting, 'day', 'days') : 'given out today'
  if (id === 'bill') return bill.sum ? cashOf(ctx)(bill.sum) : 'has no rate'
  if (id === 'owed') return billState(invoice, today).late ? count(billState(invoice, today).late, 'day', 'days') + ' late' : 'due ' + (invoice.due === today ? 'today' : shortDay(invoice.due))
  const { seconds, budget } = standing(store, project, ctx.now())
  return seconds === 0 && budget === null ? 'not begun' : budget === null ? workHours(seconds) + ' h' : workHours(seconds) + ' of ' + workHours(budget) + ' h'
}

/** `pick(id of a waiting thing)`: it is put on the card. `begin()`: the keyboard goes to the card. → { el, paint(waiting), chosen(project id) } */
export function mountRound(ctx, { pick, begin }) {
  const { store } = ctx
  const lines = drawing()
  const many = h('strong')
  const words = h('span')
  const hub = h('button', { type: 'button', class: 'fl-hub', test: 'round-hub', onclick: () => begin() }, many, words)
  const box = h('div', { class: 'fl-round', test: 'round' }, lines.el, hub)
  const stages = new Map(STAGES.map((id) => {
    const sum = h('b')
    const el = h('button', { type: 'button', class: 'fl-stage', test: 'stage-' + id, onclick: () => ctx.go(WAYS[id]) }, h('span', null, LABELS[id]), sum)
    box.append(el)
    return [id, { el, sum }]
  }))
  const nodes = new Map() // key → { el, paint }
  let waiting = []

  function nodeOf(key) {
    if (!nodes.has(key)) {
      let now = null
      const mark = tile()
      const name = h('b')
      const line = h('span')
      const more = h('i', { 'aria-hidden': 'true' })
      const el = h('button', { type: 'button', class: 'fl-node', test: 'round-project', onclick: () => (now.waits ? pick(now.waits) : ctx.go(now.path)) }, mark.el, more, name, line)
      box.append(el)
      nodes.set(key, { el, paint(next) {
        now = next
        el.setAttribute('data-id', now.id)
        el.setAttribute('data-waits', now.waits ? 'true' : 'false')
        el.setAttribute('aria-label', now.name + ', ' + now.stage + (now.line ? ', ' + now.line : '') + (now.waits ? ', waiting for you' : '') + (now.more ? ', and ' + now.more + ' more' : ''))
        more.hidden = !now.more
        more.textContent = now.more ? '+' + now.more : ''
        mark.paint(now.mark)
        if (name.textContent !== now.name) name.textContent = now.name
        if (line.textContent !== now.line) line.textContent = now.line
        el.style.transform = 'translate(' + now.x + 'px, ' + now.y + 'px)'
      } })
    }
    return nodes.get(key)
  }

  function draw() {
    const [width, height] = [box.clientWidth, box.clientHeight]
    if (!width || !height) return
    const big = width > 560
    const [cx, cy] = [width / 2, height / 2]
    const [rx, ry] = [Math.min(cx - (big ? 62 : 34), 460), cy - (big ? 20 : 26)]
    const at = (deg, a, b) => [round(cx + a * Math.cos((deg * Math.PI) / 180)), round(cy + b * Math.sin((deg * Math.PI) / 180))]
    const arc = (from, to, a, b) => 'M' + at(from, a, b).join(' ') + 'A' + round(a) + ' ' + round(b) + ' 0 0 1 ' + at(to, a, b).join(' ')
    const hubSize = hub.offsetWidth / 2
    const shapes = []
    const now = stagesOf(store, todayOf(ctx))
    const waits = new Map() // project → the first thing that waits about it
    for (const one of waiting) if (one.project && !waits.has(one.project)) waits.set(one.project, one.id)
    const seen = new Set()
    const taken = [{ left: cx - hubSize - 12, right: cx + hubSize + 12, top: cy - hubSize - 12, bottom: cy + hubSize + 12 }] // the middle, and below it the names of the stages
    now.forEach((stage, i) => {
      const from = -90 + i * 72 + GAP
      const { el, sum } = stages.get(stage.id)
      shapes.push({ d: arc(from, from + 72 - 2 * GAP, rx, ry), kind: stage.projects.some((one) => waits.has(one.project.id)) ? 'ring-waits' : 'ring' })
      const said = stage.amount ? (stage.id === 'lead' ? '~' : '') + (big ? cashOf : shortCash)(ctx)(stage.amount) : stage.projects.length ? String(stage.projects.length) : stage.amount === null && stage.id === 'owed' ? 'several' : 'none'
      if (sum.textContent !== said) sum.textContent = said
      el.setAttribute('aria-label', LABELS[stage.id] + ': ' + said + (stage.projects.length ? ', ' + count(stage.projects.length, 'project', 'projects') : ''))
      const [half, high] = [el.offsetWidth / 2, el.offsetHeight / 2]
      const [x, y] = at(from + 36 - GAP + (big ? [0, 9, 0, -9, 0] : [0, 16, 0, -16, 0])[i], rx, ry)
      const mid = Math.max(half - 6, Math.min(width - half + 6, x)) // the panel is a little wider than the round
      el.style.left = round(mid) + 'px'
      el.style.top = y + 'px'
      taken.push({ left: mid - half, right: mid + half, top: y - high, bottom: y + high })
    })
    // Every stage has one mark. Then each gets a second and a third, as long as nothing comes to lie over anything else.
    const side = big ? 62 : width > 324 ? 52 : 40 // half of what .fl-node is wide
    const boxOf = ([x, y]) => ({ left: x - side, right: x + side, top: y - 28, bottom: y + (big ? 62 : 56) }) // its picture and two lines
    const alone = (i, aside) => [at(-54 + i * 72 + (big ? 0 : [0, -9, 0, 9, 0][i]) + aside * [0, -1, 0, 1, 0][i], rx * (big ? 0.7 : 0.66), ry * (big ? 0.66 : [0.68, 0.6, 0.58, 0.6, 0.68][i]))]
    const placed = now.map((stage, i) => (stage.projects.length ? alone(i, 0) : []))
    const free = (spots, i) => {
      const boxes = spots.map(boxOf)
      const others = taken.concat(placed.flatMap((list, k) => (k === i ? [] : list.map(boxOf))))
      return boxes.every((box, k) => others.every((other) => apart(box, other)) && boxes.slice(k + 1).every((other) => apart(box, other)))
    }
    now.forEach((stage, i) => {
      if (stage.projects.length) placed[i] = ASIDE.map((aside) => alone(i, aside)).find((spots) => free(spots, i)) || placed[i]
    })
    if (big) for (let n = 2; n <= MOST; n++) now.forEach((stage, i) => {
      if (stage.projects.length < n) return
      const fits = PLACES[n].map(([span, a, b]) => Array.from({ length: n }, (_, k) => at(-54 + i * 72 + (span / (n - 1)) * k - span / 2, rx * a, ry * b))).find((spots) => free(spots, i))
      if (fits) placed[i] = fits
    })
    now.forEach((stage, i) => {
      const n = placed[i].length
      const list = stage.projects.slice().sort((a, b) => Number(waits.has(b.project.id)) - Number(waits.has(a.project.id)))
      // where there is room for one, it stands for all of its stage and says how many there are besides
      const shown = list.length > n && n > 1 ? list.slice(0, n - 1) : list.slice(0, n)
      const spots = shown.map((one) => ({ key: one.project.id, id: one.project.id, name: nameOf(store, one.project), line: wordsOf(ctx, stage.id, one), mark: markOf(ctx, one.project), waits: waits.get(one.project.id) || null, path: 'project/' + one.project.id, more: n === 1 ? list.length - 1 : 0 }))
      if (n > 1 && list.length > shown.length) spots.push({ key: 'more ' + stage.id, id: 'more-' + stage.id, name: 'and ' + (list.length - shown.length) + ' more', line: '', mark: { text: '+' + (list.length - shown.length), colour: null }, waits: null, path: WAYS[stage.id], more: 0 })
      spots.forEach((spot, k) => {
        const [nx, ny] = placed[i][k]
        seen.add(spot.key)
        nodeOf(spot.key).paint({ ...spot, stage: LABELS[stage.id], x: nx, y: ny })
        if (!spot.waits) return
        const far = Math.hypot(cx - nx, cy - ny) || 1
        const part = (hubSize + 14) / far
        shapes.push({ d: 'M' + nx + ' ' + ny + 'L' + round(cx + (nx - cx) * part) + ' ' + round(cy + (ny - cy) * part), kind: 'line', colour: spot.mark.colour })
      })
    })
    const parts = waiting.slice(0, 12)
    parts.forEach((one, i) => {
      const step = 360 / parts.length
      const from = -90 + step * i
      shapes.push(parts.length === 1 ? { d: arc(-90, 90, hubSize + 9, hubSize + 9) + 'A' + (hubSize + 9) + ' ' + (hubSize + 9) + ' 0 0 1 ' + at(-90, hubSize + 9, hubSize + 9).join(' '), kind: 'wait', colour: one.mark && one.mark.colour } : { d: arc(from + 4, from + step - 4, hubSize + 9, hubSize + 9), kind: 'wait', colour: one.mark && one.mark.colour })
    })
    lines.paint(width, height, shapes)
    for (const [key, node] of nodes) {
      if (seen.has(key)) continue
      node.el.remove()
      nodes.delete(key)
    }
  }
  new ResizeObserver(draw).observe(box)
  let said = -1
  return {
    el: box,
    paint(list) {
      waiting = list
      if (said !== list.length) {
        said = list.length
        fill(many, list.length ? String(list.length) : icon('check'))
        words.textContent = list.length ? 'waiting for you' : 'nothing waits'
        hub.disabled = !list.length
      }
      draw()
    },
    chosen(project) {
      for (const [key, node] of nodes) node.el.setAttribute('data-on', key === project ? 'true' : 'false')
    },
  }
}
