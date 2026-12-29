// A ZIP file (src/parts/zip.js), read back by a program that is not ours: Python's, when it is there, and by hand in any case.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { suite } from '../../lib/assert.mjs'
import { crc32, createZip } from '../../../src/parts/zip.js'

const t = suite('zip')
const bytes = (text) => new TextEncoder().encode(text)
t.eq([crc32(bytes('123456789')), crc32(bytes(''))], [0xcbf43926, 0], 'the check sum is the one everybody uses')

const zip = createZip(new Date(2027, 0, 20, 15, 30, 10))
t.eq([zip.add('Read me.txt', bytes('Hello')), zip.add('Receipts/2027/Caf\u00e9 12.50.pdf', bytes('%PDF')), zip.add('receipts/2027/caf\u00e9 12.50.pdf', bytes('two')), zip.add('empty.csv', bytes(''))], ['Read me.txt', 'Receipts/2027/Caf\u00e9 12.50.pdf', 'receipts/2027/caf\u00e9 12.50 2.pdf', 'empty.csv'], 'a name that is there already gets a number, whatever its capitals')
t.eq([zip.add('../../etc/a:b?.txt', bytes('x')), zip.add('..', bytes('x'))], ['etc/a b .txt', 'file'], 'no name leads out of the folder')
const whole = Buffer.concat(zip.parts())
t.eq([whole.readUInt32LE(0), whole.readUInt32LE(whole.length - 22), whole.readUInt16LE(whole.length - 12)], [0x04034b50, 0x06054b50, 6], 'it begins and ends as one, and says how many there are')
t.eq(createZip(new Date(2027, 0, 1)).parts().length, 1, 'an empty one is one too')

const dir = mkdtempSync(join(tmpdir(), 'zip-test-'))
try {
  const file = join(dir, 'a.zip')
  writeFileSync(file, whole)
  const got = spawnSync('python3', ['-I', '-c', 'import sys, zipfile, json\nz = zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nprint(json.dumps([[i.filename, z.read(i).decode(), list(i.date_time)] for i in z.infolist()]))', file], { encoding: 'utf8' })
  if (got.error) t.note ? t.note('no Python here') : console.log('no Python here: not read back')
  else t.eq(JSON.parse(got.stdout || 'null'), [['Read me.txt', 'Hello'], ['Receipts/2027/Caf\u00e9 12.50.pdf', '%PDF'], ['receipts/2027/caf\u00e9 12.50 2.pdf', 'two'], ['empty.csv', ''], ['etc/a b .txt', 'x'], ['file', 'x']].map((one) => [...one, [2027, 1, 20, 15, 30, 10]]), 'another program reads all of it')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
t.done()
