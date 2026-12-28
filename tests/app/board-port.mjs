// The board of Freelancer is Planfile's, made from its source by this script (docs/app/SHARED.md):
//
//   node tests/app/board-port.mjs [folder of planfile]            write src/pages/board/, its styles and its tests
//   node tests/app/board-port.mjs [folder of planfile] --check    only say what is not as it would be written
//
// So nobody edits those files by hand: what has to be different here is a line of this script, with the reason beside
// it, and what Planfile does next comes along by running it again. A line that no longer finds its place stops the
// script. It only reads Planfile.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** The modules that come along. What the skeleton has instead: dom, popover, text, markdown, state, the files, Settings. */
const MODULES = ['actions', 'actions-archive', 'actions-board', 'actions-canvas', 'actions-card', 'actions-comments', 'actions-dates', 'actions-labels', 'actions-list', 'actions-looks', 'actions-members', 'actions-select', 'actions-templates', 'archive', 'comments', 'covers', 'dialog', 'drag', 'due', 'estimates', 'filter', 'keys', 'labels', 'lists', 'members', 'menus', 'model', 'select', 'templates', 'timeline', 'times']
const SHELL = ['dom', 'popover', 'text', 'markdown']

/** The styles, in the order they have to stand in. */
const STYLES = ['board', 'dialog', 'labels', 'menus', 'archive', 'members', 'comments', 'looks', 'templates', 'dates', 'select', 'timeline']

/** Tests that need no browser and look at nothing else of Planfile. */
const TESTS = ['m8-actions', 'm8-archive', 'm8-boards', 'm8-canvas', 'm8-comments', 'm8-dates', 'm8-dialog', 'm8-labels', 'm8-looks', 'm8-many', 'm8-members', 'm8-menus', 'm8-model', 'm8-select', 'm8-templates', 'm19-moves', 'm20-times']

/** Classes that mean something else in this app. */
const NAMES = { 'pf-card': 'pf-bd-card', 'pf-list': 'pf-bd-list', 'pf-list-foot': 'pf-bd-foot', 'pf-count': 'pf-bd-count', 'pf-seg': 'pf-bd-seg', 'pf-seg-btn': 'pf-bd-seg-btn' }

/** What is different here, by module: [what stands there, what it becomes], or [where it begins, where it ends, what it becomes]. */
const EDITS = {
  // The frame of the skeleton has the shortcuts sheet, undo, redo and saving, and "/" is Search on every page: the board
  // only acts on its own keys, and only while one is on show, since its canvas is kept when another page is.
  keys: [
    ['export function mountKeys(ctx) {', 'export function mountBoardKeys(ctx) {'], // the frame has one of that name
    ["import { button, fill, h } from './dom.js'\n", ''],
    ["import { menuItem } from './popover.js'\n", ''],
    ['const CAPS = {', '/**\n * The name a key press', ''],
    ['/** A name in its parts, for the key caps', 'const laidOut =', ''],
    ["  let sheet = null // the shortcuts sheet while it is open: { list, shown }\n", ''],
    ["keys: ['/', 'f']", "keys: ['f']"],
    ["    { id: 'undo', group: 'board'", '  ]\n  // Within its group', ''],
    ["    if (event.defaultPrevented || event.isComposing || (event.metaKey && !mac)) return true\n", "    if (!ctx.board() || event.defaultPrevented || event.isComposing || (event.metaKey && !mac)) return true\n"],
    ['  // ---- the shortcuts sheet ----', '  Promise.resolve().then(table)', `  // ---- the shortcuts sheet ----

  // It is the frame's (src/shell/keys.js), and so is the table it is drawn from. The rows of the board stand in front of
  // the others there, so a key that both ask for is the board's while one is on show. They are only listed: what they do
  // is done here.
  function list() {
    const { rows, titles } = table()
    ctx.keys.unshift(
      ...Array.from(titles).flatMap(([group, title]) =>
        rows.filter((entry) => entry.group === group).sort((a, b) => a.order - b.order).map((entry) => ({ id: 'board-' + entry.id, group: title, text: entry.text, keys: entry.keys, can: () => !!ctx.board() && entry.can() })),
      ),
    )
  }
`],
    ['  Promise.resolve().then(table) //', '  Promise.resolve().then(list) //'],
    ['    if (sheet) paintSheet()', '    settle()\n    paints++', ''],
  ],
  // It stands beside "Archive board" in the same menu: this row opens what was put away.
  archive: [["    const row = menuItem(\n      'Archive',", "    const row = menuItem(\n      'What is archived\u2026',"]],
  // The board on show, not the first one there is: on another page there is none.
  select: [
    ["import { boardsOf, cardsOf, listsOf, pickBoard } from './model.js'", "import { boardsOf, cardsOf, listsOf } from './model.js'"],
    ["  const boardNow = () => (ctx.frozen() ? null : pickBoard(store, ctx.state.get('boardId')))", '  const boardNow = () => (ctx.frozen() ? null : ctx.board())'],
  ],
  // Tests: this app has a name of its own, and the module of texts is in the shell.
  'm8-boards.test': [["titleOf(store.data())], [undefined, 'Planfile']", "titleOf(store.data())], [undefined, 'Freelancer']"], ["[true, undefined, null, 'Planfile']", "[true, undefined, null, 'Freelancer']"]],
  'm8-members.test': [["['./text.js', '../../core/registry.js']", "['../../shell/text.js', '../../core/registry.js']"]],
  // The way to the timeline stands above every board. In Planfile it is in the "⋯" menu, or in the look "Panels".
  timeline: [
    ["    const panels = state.get('look') === 'panels'\n", ''],
    ['    bar.hidden = !board || !(live || panels)\n    strip.hidden = !board || !(live || panels)\n', "    bar.hidden = !board\n    toBoard.setAttribute('aria-pressed', String(!live))\n    toTime.setAttribute('aria-pressed', String(live))\n    addBtn.hidden = scope.hidden = strip.hidden = !live\n"],
    ['    if (!board || !(live || panels)) {', '    if (!live) {'],
    ["    toBoard.setAttribute('aria-pressed', String(!live))\n    toTime.setAttribute('aria-pressed', String(live))\n    scope.hidden = !live\n    scope.value", '    scope.value'],
    ['addBtn.hidden = !live || everything()', 'addBtn.hidden = everything()'],
    ['      if (live) {\n        draw(groups, now)\n        drawRail(groups, now, everything() ? null : board.id)\n      } else fill(box)\n', '      draw(groups, now)\n      drawRail(groups, now, everything() ? null : board.id)\n'],
  ],
}

/** Classes that the page around the board has (src/pages/board.js). */
const PAGE = ['pf-stage']

/** Styles that belong to Planfile's own frame: its top bar, its looks and themes. */
const NOT_HERE = /data-look="panels"|data-palette|data-still|^\.pf-main$|\.pf-top\b|^\.pf-(?:mark|slot|file|ws|brand|crumb|switch|sidebar)\b|^\.pf-diag-|^textarea\.pf-input$/

const renamed = (text) => Object.entries(NAMES).reduce((all, [from, to]) => all.replace(new RegExp('(?<![\\w-])' + from + '(?![\\w-])', 'g'), to), text)

function edited(name, text) {
  for (const [from, till, to] of EDITS[name] || []) {
    if (text.split(from).length !== 2) throw new Error(name + ': this is not there once any more: ' + from.slice(0, 80))
    const at = text.indexOf(from)
    const end = to === undefined ? at + from.length : text.indexOf(till, at)
    if (end < 0) throw new Error(name + ': nothing ends at: ' + till.slice(0, 80))
    text = text.slice(0, at) + (to === undefined ? till : to) + text.slice(end)
  }
  return text
}

/** `text` with its imports leading to where the modules are here. `up` leads from the file to src/. */
function moved(text, up) {
  return text
    .replace(new RegExp("'\\./(" + SHELL.join('|') + ")\\.js'", 'g'), (all, one) => "'" + up + 'shell/' + one + ".js'")
    .replace(/'\.\.\/\.\.\/core\//g, "'" + up + 'core/')
}

/** Styles as a list of { at (the @ rules around it), select, body, text }, and what stands between them. */
function rulesOf(css) {
  const out = []
  const around = []
  let i = 0
  let start = 0
  while (i < css.length) {
    if (css.startsWith('/*', i)) {
      i = css.indexOf('*/', i) + 2
      continue
    }
    if (css[i] === '{') {
      const head = css.slice(start, i)
      const select = head.replace(/\/\*[^]*?\*\//g, '').trim().replace(/\s+/g, ' ')
      if (/^@(?:media|supports|container)/.test(select)) {
        around.push(select)
        out.push({ open: head.trimEnd() + ' {' })
        start = ++i
        continue
      }
      let depth = 1
      let k = i + 1
      while (depth) depth += css[k] === '{' ? 1 : css[k] === '}' ? -1 : 0, k++
      out.push({ at: around.join(' '), select, head, body: css.slice(i, k) })
      start = i = k
      continue
    }
    if (css[i] === '}') {
      around.pop()
      out.push({ close: true })
      start = ++i
      continue
    }
    i++
  }
  return out
}
/** What both have looks as the skeleton has it, which is not how Planfile looks: only the place of a rule counts, not what it says. */
const places = (rule) => selectors(rule.select).map((one) => rule.at + '|' + one)
/** A rule that names colours of the board stands on the page like others do, and is none of them. */
const names = (rule) => /^\{\s*--pf-/.test(rule.body.replace(/\/\*[^]*?\*\//g, ''))
/** The selectors of a rule: split at the commas that are not inside brackets. */
const selectors = (select) => select.split(/,\s*(?![^(]*\))/)

/** Selectors that were left out although they name a class of the board: `--dropped` prints them, to be read. */
const dropped = []

function styled(css, have, used, mine) {
  let out = ''
  // The filter stands on the board here, not in the top bar: what it says about pointing at it and focus goes along.
  for (const rule of rulesOf(renamed(css).replace(/\.pf-top (?=\.pf-filter(?:\[data-|-field:focus))/g, '.fl-board '))) {
    if (rule.open) out += rule.open
    else if (rule.close) out = /\{\s*$/.test(out) ? out.replace(/(?:\/\*[^*]*\*\/\s*)?@[^{}]*\{\s*$/, '') : out.trimEnd() + '\n}'
    else if (rule.select.startsWith('@')) out += rule.head + rule.body
    else {
      if (!names(rule) && places(rule).every((one) => have.has(one))) continue
      const kept = selectors(rule.select).filter((one) => !NOT_HERE.test(one) && Array.from(one.matchAll(/\.(pf-[\w-]+)/g)).every(([, name]) => used.has(name)))
      for (const one of selectors(rule.select)) if (!kept.includes(one) && Array.from(one.matchAll(/\.(pf-[\w-]+)/g)).some(([, name]) => mine.has(name))) dropped.push((rule.at ? rule.at + ' ' : '') + one + ' ' + rule.body.replace(/\s+/g, ' '))
      if (!kept.length) continue
      const head = kept.length === selectors(rule.select).length ? rule.head : rule.head.slice(0, rule.head.length - rule.head.trimStart().length) + (rule.at ? '  ' : '') + kept.join(', ') + ' '
      out += (kept.length === selectors(rule.select).length ? head : head.replace(/^(\s*) {2}/, '$1')) + rule.body
    }
  }
  return out.trimStart().trimEnd() + '\n'
}

/** Every file this script writes: path → text. */
export function port(planfile) {
  const read = (path) => readFileSync(join(planfile, path), 'utf8')
  const files = new Map()
  for (const name of MODULES) files.set('src/pages/board/' + name + '.js', renamed(moved(edited(name, read('src/app/board/' + name + '.js')), '../../')).replaceAll('docs/BOARD.md', "Planfile's docs/BOARD.md").replaceAll('src/app/board/', 'src/pages/board/'))
  const mine = new Set(Array.from([...files.values()].join('\n').matchAll(/(?<![\w-])pf-[\w-]+/g), ([one]) => one))
  const js = [...files.values(), ...readdirSync(join(ROOT, 'src/shell')).map((name) => readFileSync(join(ROOT, 'src/shell', name), 'utf8'))].join('\n')
  const used = new Set([...PAGE, ...Array.from(js.matchAll(/(?<![\w-])pf-[\w-]+/g), ([one]) => one)])
  const have = new Set()
  for (const name of readdirSync(join(ROOT, 'src/css')).filter((one) => one.endsWith('.css') && one !== 'app.css')) for (const rule of rulesOf(readFileSync(join(ROOT, 'src/css', name), 'utf8'))) if (rule.select) for (const one of places(rule)) have.add(one)
  STYLES.forEach((name, i) => files.set('src/css/parts/board-' + String(i + 1).padStart(2, '0') + '-' + name + '.css', styled(read('src/css/' + name + '.css'), have, used, mine).replaceAll('docs/BOARD.md', "Planfile's docs/BOARD.md").replaceAll('src/app/board/', 'src/pages/board/')))
  for (const name of [...TESTS.map((one) => one + '.test'), 'fixtures']) {
    const from = name === 'fixtures' ? 'tests/lib/fixtures.mjs' : 'tests/unit/' + name + '.mjs'
    files.set(name === 'fixtures' ? 'tests/app/board-fixtures.mjs' : 'tests/app/unit/board-' + name.replace(/^m\d+-/, '') + '.mjs', name === 'fixtures' ? read(from) : tested(name, read(from)))
  }
  return files
}

/** A test with everything where it is here. */
function tested(name, text) {
  return edited(name, text)
    .replace(new RegExp("'\\.\\./\\.\\./src/app/board/(" + SHELL.join('|') + ")\\.js'", 'g'), "'../../../src/shell/$1.js'")
    .replaceAll("'../../src/app/board/", "'../../../src/pages/board/")
    .replaceAll("'../../src/core/", "'../../../src/core/")
    .replaceAll("'../lib/fixtures.mjs'", "'../board-fixtures.mjs'")
    .replaceAll("'../lib/", "'../../lib/")
    .replaceAll("import.meta.url)), '..', '..')", "import.meta.url)), '..', '..', '..')")
    .replaceAll('src/app/board', 'src/pages/board')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const files = port(resolve(args.find((one) => !one.startsWith('--')) || join(ROOT, '..', 'planfile')))
  if (args.includes('--dropped')) console.log(dropped.join('\n'))
  const other = Array.from(files).filter(([path, text]) => !existsSync(join(ROOT, path)) || readFileSync(join(ROOT, path), 'utf8') !== text).map(([path]) => path)
  if (args.includes('--check')) {
    console.log(other.length ? 'Not as Planfile has it:\n' + other.join('\n') : 'The board is as Planfile has it: ' + files.size + ' files')
    process.exitCode = other.length ? 1 : 0
  } else {
    for (const path of other) {
      mkdirSync(dirname(join(ROOT, path)), { recursive: true })
      writeFileSync(join(ROOT, path), files.get(path))
    }
    console.log(other.length + ' of ' + files.size + ' files written')
  }
}
