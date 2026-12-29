// A screen is put together from the pieces there are (docs/app/DESIGN.md, sections 5 and 12): lists, record pages and
// windows come from the skeleton, so that they are the same everywhere and are not built three times. Whoever needs one
// that does not fit changes the design and the piece first, and not this list.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { suite } from '../../lib/assert.mjs'

const t = suite('pages')
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'src', 'pages')
/** What a page would build its own of, and who may: bring-in.js is a window that leads through steps, feed.js is the piece "Activity", paper-edit.js the piece "Blocks", overview.js the screen "Overview", time-week.js the screen "Week", board.js the screen "Board", whose menu takes the rows that the modules of the board add. */
const OWN = [
  ['a window', /\bsheetFrame\b|\blayers\s*\.\s*(sheet|open)\b|\.sheet\s*\(/, ['bring-in.js', 'board.js']],
  ['a list', /\bcreateRows\b|\bh\(\s*'(ul|ol|table|li)'/, ['feed.js', 'bring-in.js', 'time-week.js', 'paper-edit.js']],
  ['tabs or a record page', /role:\s*'tab|'pf-step|'pf-record/, []],
  ['a page of its own', /'pf-page[ ']/, ['overview.js', 'time-week.js', 'board.js']],
]
const find = (name, code) => OWN.filter(([, sign, may]) => sign.test(code) && !may.includes(name)).map(([what]) => name + ' builds ' + what)
const files = readdirSync(dir).filter((name) => name.endsWith('.js'))
t.eq(files.flatMap((name) => find(name, readFileSync(join(dir, name), 'utf8'))), [], 'no page builds its own list, window, tabs or page')
t.eq(["ctx.layers.sheet((body) => {})", "h('ul', null)", "h('nav', { role: 'tablist' })", "h('div', { class: 'pf-page' })"].map((code) => find('new.js', code).length), [1, 1, 1, 1], 'control: one that did would be found')
t.done()
