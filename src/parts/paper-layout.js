// A paper as pages: this text here, that line there (docs/app/DESIGN.md, section 8). The page, the print and the PDF draw
// exactly what this gives, so there is one layout and not three. Pure, and it knows no record: paper-copy.js says what
// stands on a paper.
//
// A paper that was sent looks the same for ever. Once a layout is in a release it is never changed: a new one gets the
// next number, and the old one stays for the papers that were made with it.
import { clean, encode, widthOf } from './paper-fonts.js'

export const LAYOUT = 1
export const SIZES = Object.freeze({ letter: Object.freeze([612, 792]), a4: Object.freeze([595.28, 841.89]) }) // points

const EDGE = 54
const FOOT = 30 // from the lower edge of the text to that of the footer
const INK = 0.13
const SOFT = 0.42
const RULE = 0.8
const LEAD = 1.4 // the height of a line, by its size
const BODY = 10
const SMALL = 9
const GAP = 16 // between two columns
const MANY = 14 // the lines of an item that stay on one page

const round = (n) => Math.round(n * 100) / 100

// ---- words and lines ----

const INLINE = /(\*\*|__)(?=\S)(.+?)(?<=\S)\1|(\*|_)(?=\S)(.+?)(?<=\S)\3|\[([^\]]+)\]\(([^)\s]+)\)/

/** Text with **bold** and *italic* in it → [{ text, bold, italic }]. A link is written with its address. */
function pieces(text, style = {}) {
  const m = INLINE.exec(text)
  // A star or a line inside a word is part of it: 2*3*4, a_long_name. Two stars mean bold there too
  const inside = m && m[1] !== '**' && !m[5] && (/\w$/.test(text.slice(0, m.index)) || /^\w/.test(text.slice(m.index + m[0].length)))
  if (!m) return text ? [{ text, ...style }] : []
  const rest = (at) => pieces(text.slice(at), style)
  const before = text.slice(0, m.index)
  if (inside) return [{ text: text.slice(0, m.index + m[0].length), ...style }, ...rest(m.index + m[0].length)]
  const own = m[1] ? pieces(m[2], { ...style, bold: true }) : m[3] ? pieces(m[4], { ...style, italic: true }) : [{ text: m[5] === m[6] ? m[5] : m[5] + ' (' + m[6] + ')', ...style }]
  return [...(before ? [{ text: before, ...style }] : []), ...own, ...rest(m.index + m[0].length)]
}

const measure = (part, size) => widthOf(part.text, size, part.bold)

/** A word that is wider than the line, in parts that fit: after a stroke or a dot where there is one, else anywhere. */
function split(part, width, size) {
  const out = []
  let now = ''
  for (const letter of part.text) {
    if (now && widthOf(now + letter, size, part.bold) > width) {
      const at = Math.max(...['/', '-', '.', '?', '&', '@', '_'].map((c) => now.lastIndexOf(c))) + 1
      const cut = at > now.length / 2 ? at : now.length
      out.push({ ...part, text: now.slice(0, cut) })
      now = now.slice(cut)
    }
    now += letter
  }
  if (now) out.push({ ...part, text: now })
  return out
}

/** One paragraph → its lines, each [{ text, bold, italic, x, w }] with x from the left edge of the paragraph. */
function wrap(text, width, size, style = {}, plain = false) {
  const words = [[]] // each word is one or more parts: "**Total**:" has two
  for (const part of plain ? [{ text, ...style }] : pieces(text, style)) {
    part.text.split(/ +/).forEach((bit, i) => {
      if (i > 0) words.push([])
      if (bit) words[words.length - 1].push({ ...part, text: bit })
    })
  }
  const lines = []
  let line = []
  let used = 0
  const end = () => {
    lines.push(line)
    line = []
    used = 0
  }
  for (const word of words) {
    if (word.length === 0) continue
    const wide = word.reduce((sum, part) => sum + measure(part, size), 0)
    const space = line.length > 0 ? widthOf(' ', size, line[line.length - 1].bold) : 0
    if (line.length > 0 && used + space + wide > width) end()
    else if (space) {
      line[line.length - 1].text += ' '
      used += space
    }
    const parts = wide > width ? word.flatMap((part) => split(part, width, size)) : word
    for (const part of parts) {
      const w = measure(part, size)
      if (used > 0 && used + w > width + 0.01) end()
      const last = line[line.length - 1]
      if (last && !last.bold === !part.bold && !last.italic === !part.italic) last.text += part.text
      else line.push({ ...part })
      used += w
    }
  }
  if (line.length > 0 || lines.length === 0) end()
  for (const one of lines) {
    let x = 0
    for (const run of one) {
      run.w = measure(run, size)
      run.x = x
      x += run.w
    }
  }
  return lines
}

// ---- pages ----

/**
 * `paper`:
 *   title, mark        'Quote', and a word beside it: 'Draft'
 *   from, to           { label, name, lines }
 *   facts              [[label, value]]: day, valid until
 *   subject            what it is about
 *   columns            the names of the columns with numbers, [] for none
 *   blocks             [{ kind: 'heading', text } | { kind: 'text', text } | { kind: 'item', text, detail, cells }
 *                       | { kind: 'totals', rows: [{ label, value, strong }] } | { kind: 'sign', labels }
 *                       | { kind: 'pay', text, link }: where it is paid online, with the address written out]
 *                      `names` of an item: what stands above its table instead of `columns`, '' for one it has nothing in
 *   foot               at the lower edge of every page, left of its number
 * → { layout, width, height, pages: [{ ops, foreign }] }. An op is { text, x, y, w, size, bold, italic, gray }, y being
 *   the line the letters stand on, from the top, or { rule: true, x, y, w, gray, thick }. One with `link` leads there. `foreign`: the page has letters
 *   that the fonts of a PDF reader lack
 */
export function layOut(paper, size = 'letter') {
  const [width, height] = SIZES[size] || SIZES.letter
  const inner = width - 2 * EDGE
  const bottom = height - EDGE - FOOT + 12
  const right = width - EDGE
  const pages = []
  let ops = null
  let y = 0

  // ---- drawing ----

  const put = (runs, x, base, at, gray = INK) => {
    for (const run of runs) ops.push({ text: run.text, x: round(x + run.x), y: round(base), w: round(run.w), size: at, bold: !!run.bold, italic: !!run.italic, gray, ...(run.link ? { link: run.link } : {}) })
  }
  const say = (text, x, base, at, { bold = false, gray = INK, to = null } = {}) => {
    const w = widthOf(text, at, bold)
    put([{ text, bold, x: 0, w }], to === null ? x : to - w, base, at, gray)
  }
  const rule = (x, base, w, gray = RULE, thick = 0.75) => ops.push({ rule: true, x: round(x), y: round(base), w: round(w), gray, thick })
  const page = () => {
    ops = []
    pages.push({ ops })
    y = EDGE
  }

  // ---- the head ----

  function head() {
    const half = inner * 0.56
    const side = inner - half - GAP
    const column = (what, x, w, top) => {
      let at = top
      if (what.label) {
        say(what.label, x, at + 8, 8, { gray: SOFT })
        at += 14
      }
      for (const line of wrap(clean(what.name || ''), w, 12, { bold: true }, true)) {
        put(line, x, at + 11, 12)
        at += 16
      }
      for (const text of what.lines || []) {
        for (const line of wrap(clean(text), w, SMALL, {}, true)) {
          put(line, x, at + SMALL, SMALL, SOFT)
          at += SMALL * LEAD
        }
      }
      return at
    }
    let left = column(paper.from, EDGE, half, y)
    say(clean(paper.title), 0, y + 17, 22, { bold: true, to: right })
    let far = y + 26
    if (paper.mark) {
      say(clean(paper.mark), 0, far + 8, 10, { gray: SOFT, to: right })
      far += 16
    }
    y = Math.max(left, far) + 22
    left = column(paper.to, EDGE, half, y)
    far = y
    for (const [label, value] of paper.facts || []) {
      const said = clean(value)
      const w = Math.min(side * 0.62, widthOf(said, SMALL + 0.5))
      const lines = wrap(said, side * 0.62, SMALL + 0.5, {}, true)
      say(clean(label), 0, far + SMALL, SMALL, { gray: SOFT, to: right - Math.max(w, side * 0.42) - 10 })
      for (const line of lines) {
        const wide = line.reduce((sum, run) => sum + run.w, 0)
        put(line, right - wide, far + SMALL, SMALL + 0.5)
        far += 14
      }
    }
    y = Math.max(left, far) + 24
    if (paper.subject) {
      for (const line of wrap(clean(paper.subject), inner, 15, { bold: true }, true)) {
        put(line, EDGE, y + 14, 15)
        y += 20
      }
      y += 4
    }
  }

  // ---- what flows from page to page: pieces with a height, which may ask to stay with the next one ----

  const columns = (paper.columns || []).map(clean)
  const cellsOf = (block) => columns.map((_, i) => clean((block.cells || [])[i] || ''))
  const items = paper.blocks.filter((block) => block.kind === 'item')
  const wide = columns.map((name, i) => Math.max(widthOf(name, 8, true), ...items.map((block) => widthOf(cellsOf(block)[i], BODY)))) // of the numbers
  const numbers = wide.reduce((sum, w) => sum + w + GAP, 0)
  const names = Math.max(inner - numbers, inner * 0.3)
  const ends = wide.map((_, i) => right - wide.slice(i + 1).reduce((sum, w) => sum + w + GAP, 0))

  const tableHead = (names = columns) => ({ h: 20, before: 0, keep: true, table: 'head', draw(at) {
    names.forEach((name, i) => name && say(clean(name), 0, at + 9, 8, { bold: true, gray: SOFT, to: ends[i] }))
    rule(EDGE, at + 15, inner, 0.5)
  } })

  function textFlow(text, out) {
    let gap = 0
    for (const raw of clean(text).split('\n')) {
      const m = /^(\s*)(?:([-*+])|(\d{1,3}[.)]))\s+(.*)$/.exec(raw)
      const title = /^#{1,6}\s+(.*)$/.exec(raw)
      if (!raw.trim()) {
        gap = 7
        continue
      }
      const deep = m ? 12 * Math.min(3, Math.floor(m[1].length / 2)) : 0
      const mark = m ? (m[2] ? '\u2022' : m[3]) : ''
      const inset = m ? deep + Math.max(12, widthOf(mark + ' ', BODY)) : 0
      const lines = wrap(m ? m[4] : title ? title[1] : raw.trim(), inner - inset, BODY, title ? { bold: true } : {})
      lines.forEach((line, i) => out.push({
        h: BODY * LEAD,
        before: i === 0 ? gap + (m && gap === 0 ? 2 : 0) : 0,
        // never one line alone at the foot of a page, nor at the top of the next
        keep: !!title || (lines.length > 1 && (i === 0 || i === lines.length - 2)),
        draw(at) {
          if (i === 0 && mark) say(mark, EDGE + deep, at + BODY, BODY)
          put(line, EDGE + inset, at + BODY, BODY)
        },
      }))
      gap = title ? 2 : 0
    }
  }

  function itemFlow(block, out, first) {
    const names2 = wrap(clean(block.text || ''), names, BODY, { bold: true }, true)
    const more = block.detail ? clean(block.detail).split('\n').flatMap((text) => (text.trim() ? wrap(text.trim().replace(/^[-*+]\s+/, '\u2022 '), names, SMALL) : [])) : []
    const lines = [...names2.map((line) => ({ line, size: BODY, gray: INK })), ...more.map((line) => ({ line, size: SMALL, gray: SOFT }))]
    lines.forEach((one, i) => {
      const last = i === lines.length - 1
      const top = i === 0 ? 7 : 0
      out.push({
        h: top + one.size * LEAD + (last ? 7 : 0),
        before: 0,
        keep: !last && (lines.length <= MANY || i < 2 || i === lines.length - 2),
        table: 'row',
        draw(at, fresh) { // fresh: right below the names of the columns
          if (i === 0 && !first && !fresh) rule(EDGE, at, inner)
          put(one.line, EDGE, at + top + one.size, one.size, one.gray)
          if (i === 0) cellsOf(block).forEach((cell, n) => cell && say(cell, 0, at + top + BODY, BODY, { to: ends[n] }))
        },
      })
    })
  }

  function flow() {
    const out = []
    paper.blocks.forEach((block, i) => {
      const before = paper.blocks[i - 1]
      const start = out.length
      let gap = i === 0 ? 0 : 12
      if (block.kind === 'heading') {
        const lines = wrap(clean(block.text || ''), inner, 12, { bold: true }, true)
        lines.forEach((line) => out.push({ h: 12 * LEAD, before: 0, keep: true, draw: (at) => put(line, EDGE, at + 12, 12) }))
        out[out.length - 1].h += 2
        gap = i === 0 ? 0 : 20
      } else if (block.kind === 'text') {
        textFlow(block.text || '', out)
        if (before && before.kind === 'heading') gap = 2
      } else if (block.kind === 'item') {
        const first = !before || before.kind !== 'item'
        if (first && columns.length > 0) out.push(tableHead(block.names))
        const from = out.length
        itemFlow(block, out, first)
        for (const one of out.slice(from)) one.names = block.names
        if (!first) gap = 0
        else if (before && before.kind === 'heading') gap = 4
      } else if (block.kind === 'totals') {
        if (out.length > 0) out[out.length - 1].keep = true // a sum never stands alone on its page
        const label = Math.max(...block.rows.map((row) => widthOf(clean(row.value), row.strong ? 12 : BODY, !!row.strong)))
        block.rows.forEach((row, n) => out.push({
          h: row.strong ? 24 : 16,
          before: 0,
          keep: n < block.rows.length - 1,
          draw(at) {
            const size2 = row.strong ? 12 : BODY
            const base = at + (row.strong ? 18 : 11)
            const w = widthOf(clean(row.label), size2, !!row.strong)
            if (row.strong || n === 0) rule(right - Math.max(180, label + GAP + w), at, Math.max(180, label + GAP + w), row.strong ? 0.5 : RULE)
            say(clean(row.label), 0, base, size2, { bold: !!row.strong, gray: row.strong ? INK : SOFT, to: right - label - GAP })
            say(clean(row.value), 0, base, size2, { bold: !!row.strong, to: right })
          },
        }))
        gap = 0
      } else if (block.kind === 'pay') {
        const label = clean(block.text) + ': '
        const from = widthOf(label, BODY, true)
        const address = wrap(clean(block.link), inner - from, BODY, { link: block.link }, true)
        address.forEach((line, n) => out.push({ h: BODY * LEAD, before: 0, keep: n < address.length - 1, draw(at) {
          if (n === 0) say(label, EDGE, at + BODY, BODY, { bold: true })
          put(line, EDGE + from, at + BODY, BODY)
        } }))
        gap = 20
      } else if (block.kind === 'sign') {
        out.push({ h: 50, before: 0, keep: false, draw(at) {
          const w = (inner - GAP * (block.labels.length - 1)) / block.labels.length
          block.labels.forEach((text, n) => {
            rule(EDGE + n * (w + GAP), at + 34, w, 0.5)
            say(clean(text), EDGE + n * (w + GAP), at + 45, 8, { gray: SOFT })
          })
        } })
        gap = 18
      }
      if (out.length > start) out[start].before = gap
    })
    return out
  }

  page()
  head()
  const list = flow()
  const room = bottom - EDGE
  list.forEach((one, i) => {
    let need = one.before + one.h
    for (let n = i; list[n].keep && list[n + 1]; n++) need += list[n + 1].before + list[n + 1].h
    const fresh = () => y <= EDGE + 0.01
    let headed = false
    if (!fresh() && (y + one.before + one.h > bottom || (y + need > bottom && need <= room))) {
      page()
      if (one.table === 'row' && columns.length > 0) {
        const names = tableHead(one.names)
        names.draw(y)
        y += names.h
        headed = true
      }
    } else if (!fresh()) y += one.before
    one.draw(y, headed)
    y += one.h
  })

  pages.forEach((one, i) => {
    ops = one.ops
    const base = height - EDGE + 6
    const at = 'Page ' + (i + 1) + ' of ' + pages.length
    say(at, 0, base, 8, { gray: SOFT, to: right })
    const [line] = wrap(clean(paper.foot || ''), inner - widthOf(at, 8) - GAP, 8, {}, true)
    put(line, EDGE, base, 8, SOFT)
    one.foreign = ops.some((op) => op.text && encode(op.text) === null)
  })
  return { layout: LAYOUT, width, height, pages }
}
