// Not part of the test run, because it needs the other repositories beside this one (docs/app/SHARED.md):
//
//   node tests/app/siblings.mjs [folder that holds skeleton, time and planfile]
//
// 1. The files that are copies are still what they are copies of.
// 2. The real tools of Time and Planfile change a file of Freelancer, and lose nothing in it.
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
} finally {
  rmSync(dir, { recursive: true, force: true })
}
t.done()
