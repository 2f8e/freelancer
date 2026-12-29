// Freelancer, Planfile and Time share a file format. A file of each of the others is opened, changed and joined by
// Freelancer without a loss, and no app is ever put in place of another. The others are stood in for by a file that
// says it holds them; tests/app/siblings.mjs does the same with the real ones.
import { suite } from '../../lib/assert.mjs'
import { sampleFile, tool } from '../../lib/app.mjs'
import { SAMPLE } from '../sample.mjs'
import { buildHtml } from '../../../tools/build.mjs'
import { extractDataText, extractParts, parseDataText, renderFile } from '../../../src/core/format.js'
import { mergeData } from '../../../src/core/merge.js'
import { COUNTED, TYPE_ORDER, TYPES } from '../../../src/core/registry.js'
import { countMine } from '../../../src/shell/filewords.js'

const t = suite('family')
const { html } = await buildHtml()
const mine = sampleFile(html)
const as = (app, text) => renderFile({ ...extractParts(text), app, dataText: extractDataText(text) })
const data = (text) => parseDataText(extractDataText(text))
const records = (text) => data(text).records
const get = (text, id) => records(text).find((rec) => rec.id === id)
const apply = (files, name, ops) => {
  const got = tool(files, ['apply', name, '--ops', JSON.stringify(ops)])
  if (got.code !== 0) throw new Error(got.out)
}

t.eq(TYPE_ORDER, ['workspace', 'member', 'label', 'sprint', 'board', 'list', 'card', 'check', 'comment', 'link', 'view', 'move', 'customer', 'project', 'task', 'time', 'activity', 'contact', 'document', 'expense', 'line', 'message', 'payment', 'receipt', 'repeat', 'saved', 'series', 'tax', 'template', 'version'], 'the types of the board come first, then those of Time, then its own, each by name: the order in which Time writes them')
t.eq([null, 'time', 'freelancer'].map((app) => extractParts(as(app, mine)).app), [null, 'time', 'freelancer'], 'a file says which app it holds')

// ---- a file of another member ----
for (const app of [null, 'time']) {
  const who = app || 'planfile'
  const files = { own: mine, other: as(app, mine), app: html }
  t.eq(tool(files, ['name', 'other', 'Changed']).code, 0, who + ': its file can be changed')
  t.eq([extractParts(files.other).app, records(files.other).length], [app, records(mine).length], who + ': the app in it, and every record, are left alone')
  apply(files, 'other', [{ op: 'update', id: 'c_1', fields: { title: 'Changed there' } }])
  apply(files, 'own', [{ op: 'update', id: 'h_1', fields: { minutes: 60 } }])
  const [one, two] = [{ ...files }, { ...files }]
  t.eq([tool(one, ['merge', 'own', 'other']).code, tool(two, ['merge', 'other', 'own']).code], [0, 0], who + ': two copies are joined, either way round')
  t.eq([one.own, two.other].map((text) => [get(text, 'c_1').title, get(text, 'h_1').minutes, extractParts(text).app]), [['Changed there', 60, 'freelancer'], ['Changed there', 60, app]], who + ': both changes are in both, and each file still holds its own app')
  const before = { ...files }
  for (const args of [['update-app', 'other', '--from', 'app'], ['update-app', 'other', '--from', 'app', '--force'], ['update-app', 'own', '--from', 'other', '--force']]) {
    const { code, out } = tool(files, args)
    t.ok(code === 1 && out.includes('E_OTHER_APP') && files.other === before.other && files.own === before.own, who + ': ' + args.join(' ') + ' is refused, and nothing is written', out)
  }
}

// ---- a type that Freelancer does not know: another app of the family may have one before it does ----
{
  const own = { id: 'zz_1', type: 'sticker', c: get(mine, 'c_1').c, card: 'c_1', from: 'l_1', to: 'l_1' }
  const text = extractDataText(mine)
  const files = { w: mine.replace(text, () => text.replace('"records":[', () => '"records":[\n' + JSON.stringify(own) + ',')) }
  t.eq(!TYPES.sticker && tool(files, ['validate', 'w']).code, 0, 'a file with a type that is not known is valid')
  apply(files, 'w', [{ op: 'update', id: 'c_1', fields: { title: 'Again' } }])
  t.eq([get(files.w, 'zz_1'), data(files.w).quarantine.length], [own, 0], 'and what it does not know is saved as it was')
}

// ---- time stands by itself ----
{
  const files = { w: mine }
  apply(files, 'w', [{ op: 'remove', id: 'c_1' }, { op: 'remove', id: 'p_1' }])
  t.eq(['c_1', 'k_1', 'p_1', 'a_1'].map((id) => get(files.w, id).deleted), [true, true, true, true], 'a deleted card takes its checklist with it, a deleted project its tasks')
  t.eq(['h_1', 'h_2'].map((id) => get(files.w, id)), ['h_1', 'h_2'].map((id) => get(mine, id)), 'the time spent on them is as it was, to the letter')
  t.eq(tool(files, ['validate', 'w']).code, 0, 'and the file is valid')
}

// ---- a file of boards and a file of time, two workspaces, become one ----
{
  const files = { app: html }
  for (const name of ['boards', 'hours']) tool(files, ['new', name, '--name', name, '--from', 'app'])
  const board = ['board', 'list', 'card', 'check']
  apply(files, 'boards', SAMPLE.filter((op) => board.includes(op.type)))
  apply(files, 'hours', SAMPLE.filter((op) => !board.includes(op.type)).map((op) => ({ ...op, fields: { ...op.fields, card: undefined } })))
  const before = { ...files }
  t.ok(tool(files, ['merge', 'boards', 'hours']).code === 1 && files.boards === before.boards, 'two workspaces are not joined by accident')
  for (const [a, b] of [['boards', 'hours'], ['hours', 'boards']]) {
    const got = mergeData(data(files[a]), data(files[b]), { force: true })
    const joined = (got.data || got).records.filter((rec) => rec.id !== 'ws')
    const parts = [a, b].flatMap((name) => records(files[name])).filter((rec) => rec.id !== 'ws')
    const sorted = (list) => list.map((rec) => JSON.stringify(rec)).sort()
    t.eq(sorted(joined), sorted(parts), 'when it is asked for, ' + a + ' and ' + b + ' have every record of both, to the letter')
  }
}

// ---- words ----
t.eq([COUNTED.includes('card'), COUNTED.includes('time'), countMine(7), countMine(1)], [true, true, '7 entries', '1 entry'], 'cards and time are counted together, and the sum is not called cards')
{
  const out = tool({ w: mine }, ['export', 'w', '--md']).out
  t.eq(out.split('\n').filter((line) => line !== ''), ['# Sample', '## Relaunch', '### To do', '- [ ] #1 Start page', '  - [ ] Find a photo', '- [ ] #2 About page', '## Projects', '### Website', '- Writing', '### Shop'], 'the outline has the boards and the projects')
}
t.done()
