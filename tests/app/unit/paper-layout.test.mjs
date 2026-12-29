// The layout of a paper and its PDF (src/parts/paper-layout.js, and pdf.js of the skeleton's part "pdf"): nothing is lost, cut off or on the wrong
// page, and what was sent once looks the same for ever.
import { createHash } from 'node:crypto'
import { suite } from '../../lib/assert.mjs'
import { layOut, LAYOUT, SIZES } from '../../../src/parts/paper-layout.js'
import { pdfOf } from '../../../src/parts/pdf.js'

const t = suite('paper-layout')
const item = (i, more) => ({ kind: 'item', text: 'Item ' + i + ' with a name', detail: 'What is in it, said in a line that is long enough to be broken into two when it stands beside three columns of numbers. Number ' + i, cells: ['3 pages', '$' + i + '.00', '$' + 3 * i + '.00'], ...more })
const PAPER = {
  title: 'Quote', mark: 'Version 2',
  from: { name: 'Swift Studio', lines: ['12 Harbour Lane', 'Portland, ME 04101', 'hello@swift.example \u00b7 555 0100'] },
  to: { label: 'For', name: 'Smith & Sons (Bakery)', lines: ['Anna M\u00fcller', '4 Mill Lane'] },
  facts: [['Date', 'Jan 4, 2027'], ['Valid until', 'Feb 3, 2027']],
  subject: 'Online shop', columns: ['Quantity', 'Price', 'Amount'],
  blocks: [
    { kind: 'heading', text: 'Goal' },
    { kind: 'text', text: 'Orders come in **before 6 pm** and are *ready* the next day.\n\n- One list\n- Another point that goes on for so long that it needs a second line, which begins below the first word and not below its dot\n\nSee https://smith.example/a/very/long/address/that/has/no/space/in/it/and/is/wider/than/a/line/of/the/paper/could/ever/be' },
    { kind: 'heading', text: 'What you get' },
    ...Array.from({ length: 24 }, (_, i) => item(i + 1)),
    { kind: 'totals', rows: [{ label: 'Subtotal', value: '$900.00' }, { label: 'Tax 5.5%', value: '$49.50' }, { label: 'Total', value: '$949.50', strong: true }] },
    { kind: 'heading', text: 'Terms' },
    { kind: 'text', text: 'Half when we begin.' },
    { kind: 'sign', labels: ['Accepted by', 'Date'] },
  ],
  foot: 'Swift Studio \u00b7 Quote \u00b7 Online shop',
}
const texts = (page) => page.ops.filter((op) => op.text)

for (const size of Object.keys(SIZES)) {
  const sheet = layOut(PAPER, size)
  t.eq([sheet.layout, sheet.width, sheet.height, sheet.pages.length > 2], [LAYOUT, ...SIZES[size], true], size + ': a long paper has several pages')
  t.eq(sheet.pages.flatMap((page, i) => page.ops.filter((op) => op.x < 53.99 || op.x + op.w > sheet.width - 53.99 || op.y < 40 || op.y > sheet.height - 20).map((op) => i + ' ' + JSON.stringify(op))), [], size + ': nothing stands outside the edges')
  const all = sheet.pages.flatMap(texts).map((op) => op.text).join(' ')
  t.eq(Array.from({ length: 24 }, (_, i) => i + 1).filter((i) => !all.includes('Item ' + i + ' ') || !all.includes('Number ' + i) || !all.includes('$' + 3 * i + '.00')), [], size + ': every item is there with its amount')
  t.eq(sheet.pages.map((page, i) => texts(page).some((op) => op.text === 'Page ' + (i + 1) + ' of ' + sheet.pages.length)), sheet.pages.map(() => true), size + ': every page says which it is')
  t.eq(sheet.pages.filter((page) => { const own = texts(page).filter((op) => op.y < sheet.height - 60); return ['Goal', 'What you get', 'Terms'].includes(own[own.length - 1].text) }).length, 0, size + ': no heading is left alone at the end of a page')
  t.eq(sheet.pages.filter((page) => texts(page).some((op) => /^\$\d/.test(op.text)) && !texts(page).some((op) => op.text === 'Amount')).length, 0, size + ': wherever there are amounts, the columns are named')
}

// What somebody was given is drawn again from its copy, years later. When this fails, a paper that was sent looks another
// way: leave layout 1 as it is, and give the change the next number.
const print = (size) => createHash('sha256').update(JSON.stringify(layOut(PAPER, size))).digest('hex').slice(0, 16)
t.eq([LAYOUT, print('letter'), print('a4')], [1, '4cd9f842598bfdd9', '37fd43428264e8f7'], 'layout 1 is as it was released')
{
  // a paper with two tables, of which the second has no hours: its head leaves that name out, also on the next page
  const row = (more) => ({ kind: 'item', text: 'Work', detail: '', cells: ['1 h', '$90.00'], ...more })
  const two = layOut({ title: 'Report', from: { name: 'A', lines: [] }, to: { name: 'B', lines: [] }, columns: ['Hours', 'Amount'], blocks: [{ kind: 'heading', text: 'Time' }, row(), { kind: 'heading', text: 'Expenses' }, ...Array.from({ length: 40 }, () => row({ cells: ['', '$9.00'], names: ['', 'Amount'] }))] })
  const heads = (name) => two.pages.map((page) => page.ops.filter((op) => op.text === name).length)
  t.eq([heads('Hours'), heads('Amount')], [[1, 0, 0], [2, 1, 1]], 'a table can leave out the name of a column it has nothing in')
}

{
  const pdf = pdfOf(layOut(PAPER, 'letter'), { title: 'Quote', author: 'Swift Studio', at: '2027-01-04T15:00:00.000Z' }, [])
  t.eq(createHash('sha256').update(pdf).digest('hex').slice(0, 16), 'c6574be060996ac5', 'the PDF is to the byte as it was released: what is sent again is what was sent')
  t.ok(/^[\x0a\x20-\x7e]*$/.test(pdf) && pdf.startsWith('%PDF-1.'), 'the PDF is plain text')
  const start = Number(/startxref\n(\d+)\n%%EOF\s*$/.exec(pdf)[1])
  const rows = pdf.slice(start).split('\n').filter((row) => /^\d{10} 00000 n/.test(row))
  t.eq([pdf.slice(start, start + 4), rows.length > 5, rows.filter((row, i) => !pdf.startsWith(i + 1 + ' 0 obj', Number(row.slice(0, 10))))], ['xref', true, []], 'its table of contents points at its parts')
  t.ok(pdf.includes('(Smith & Sons \\(Bakery\\))') && pdf.includes('(Anna M\\374ller)'), 'brackets and umlauts are written as a PDF wants them')
}
t.done()
