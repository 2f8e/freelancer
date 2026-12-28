// Not part of the test run, because it needs the other repositories beside this one (docs/app/SHARED.md):
//
//   node tests/app/siblings.mjs [folder that holds skeleton, time and planfile]
//
// 1. The files that are copies are still what they are copies of.
// 2. The real tools of Time and Planfile change a file of Freelancer, and lose nothing in it.
// 3. A file made by the real Planfile and one made by the real Time come into one, with nothing missing.
// It only reads the other repositories; what it writes is in a temporary folder.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { suite } from '../lib/assert.mjs'
import { sampleFile } from '../lib/app.mjs'
import { buildHtml } from '../../tools/build.mjs'
import { extractDataText, extractParts, parseDataText } from '../../src/core/format.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const beside = resolve(process.argv[2] || join(ROOT, '..'))
const t = suite('siblings')

/** here → where it comes from. docs/app/SHARED.md has the same list in words. */
const COPIES = {
  'src/parts/board.js': 'skeleton/src/parts/board.js',
  'src/commands/board.js': 'skeleton/src/commands/index.js',
  'src/commands/time.js': 'time/src/commands/index.js',
  ...Object.fromEntries(['time', 'time-actions', 'time-count', 'time-report', 'time-words', 'migrations'].map((name) => ['src/parts/' + name + '.js', 'time/src/parts/' + name + '.js'])),
  ...Object.fromEntries(['lib.mjs', 'unit/actions.test.mjs', 'unit/commands.test.mjs', 'unit/count.test.mjs', 'unit/merge.test.mjs'].map((name) => ['tests/app/' + name, 'time/tests/app/' + name])),
}
for (const [here, there] of Object.entries(COPIES)) t.ok(readFileSync(join(ROOT, here), 'utf8') === readFileSync(join(beside, there), 'utf8'), here + ' is ' + there)

const dir = mkdtempSync(join(tmpdir(), 'freelancer-'))
try {
  const { html } = await buildHtml()
  const mine = sampleFile(html)
  const lines = (text, but) => parseDataText(extractDataText(text)).records.filter((rec) => rec.id !== but).map((rec) => JSON.stringify(rec)).sort()
  for (const app of ['time', 'planfile']) {
    const file = join(dir, app + '.html')
    writeFileSync(file, mine)
    const r = spawnSync(process.execPath, [join(beside, app, 'tools/planfile.mjs'), 'name', file, 'Renamed'], { encoding: 'utf8' })
    const after = readFileSync(file, 'utf8')
    t.eq([r.status, parseDataText(extractDataText(after)).records.find((rec) => rec.id === 'ws').name], [0, 'Renamed'], app + ' changes a file of Freelancer')
    t.eq([extractParts(after).app, lines(after, 'ws')], ['freelancer', lines(mine, 'ws')], app + ': every other record is as it was, to the letter, and so is the app')
  }
  const run = (app, ...args) => {
    const r = spawnSync(process.execPath, [join(app === 'freelancer' ? ROOT : join(beside, app), 'tools/planfile.mjs'), ...args], { encoding: 'utf8' })
    if (r.status !== 0) throw new Error(app + ' ' + args.join(' ') + ': ' + r.stderr)
  }
  const [work, boards, hours] = ['work', 'boards', 'hours'].map((name) => join(dir, name + '.html'))
  const ops = (list) => JSON.stringify(list.map(([type, id, fields]) => ({ op: 'create', type, id, fields })))
  writeFileSync(join(dir, 'app.html'), html)
  run('freelancer', 'new', work, '--name', 'Work', '--from', join(dir, 'app.html'))
  run('planfile', 'new', boards, '--name', 'Boards', '--from', join(beside, 'planfile/dist/planfile.html'))
  run('planfile', 'apply', boards, '--ops', ops([['board', 'b_1', { name: 'Shop' }], ['list', 'l_1', { board: 'b_1', name: 'To do' }], ['list', 'l_2', { board: 'b_1', name: 'Done' }], ['card', 'c_1', { list: 'l_1', title: 'Checkout' }]]))
  run('planfile', 'apply', boards, '--ops', JSON.stringify([{ op: 'move', id: 'c_1', parent: 'l_2' }]))
  run('time', 'new', hours, '--name', 'Hours', '--from', join(beside, 'time/dist/time.html'))
  run('time', 'projects', hours, '--add', 'Shop', '--customer', 'Smith', '--rate', '90')
  run('time', 'log', hours, 'Shop', '1:30')
  const read = (path) => parseDataText(extractDataText(readFileSync(path, 'utf8'))).records.filter((rec) => rec.id !== 'ws' && !rec.deleted)
  const were = [boards, hours].map((path) => readFileSync(path, 'utf8'))
  for (const other of [boards, hours]) run('freelancer', 'bring-in', work, other)
  const plain = (rec) => JSON.stringify(Object.keys(rec).filter((key) => key !== 'fu').sort().map((key) => [key, rec[key]]))
  t.eq(read(work).map(plain).sort(), read(boards).concat(read(hours)).map(plain).sort(), 'files made by Planfile and by Time come into one: ' + read(work).map((rec) => rec.type).join(', '))
  t.eq([boards, hours].map((path) => readFileSync(path, 'utf8')), were, 'and are as they were')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
t.done()
