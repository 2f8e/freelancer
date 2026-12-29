// A ZIP file, written and never read: several files handed over as one. Pure. Nothing is packed smaller: what is in it are PDFs and photos,
// which are that already. Names are UTF-8. The format's old limits hold: 65,535 files, and 4 GB in all.
import { PlanfileError } from '../core/errors.js'

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
export function crc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const LIMIT = 0xffffffff
/** Numbers of 2 or 4 bytes, the low one first: [[4, 0x04034b50], [2, 20], …]. */
function record(fields, name = new Uint8Array(0)) {
  const size = fields.reduce((sum, [n]) => sum + n, 0)
  const out = new Uint8Array(size + name.length)
  const view = new DataView(out.buffer)
  let at = 0
  for (const [n, value] of fields) {
    if (n === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
    at += n
  }
  out.set(name, size)
  return out
}
/** A name on the way to a file: no way out of the folder it is unpacked into, and nothing a computer refuses. */
const clean = (path) => path.split('/').map((one) => one.replace(/[\u0000-\u001f\u007f\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '')).filter(Boolean).join('/')

/**
 * createZip(when) → { add(path, bytes, body), names(), parts() }. `when`: a Date, the time of its files on the clock of this device. A path
 * that is there already gets a number. `body`: what to put into the file for the bytes, such as the Blob they were read from, so that they
 * need not stay in memory. `parts()`: what makes the file, for new Blob().
 */
export function createZip(when) {
  const time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1)
  const day = ((Math.max(1980, when.getFullYear()) - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate()
  const [body, list, taken] = [[], [], new Set()]
  let size = 0
  const push = (part, length = part.length) => {
    body.push(part)
    size += length
  }
  return {
    add(path, bytes, blob = bytes) {
      const [, base, ending] = /^(.*?)(\.[A-Za-z0-9]{1,8})?$/.exec(clean(path) || 'file')
      let name = base + (ending || '')
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = base + ' ' + n + (ending || '')
      const words = new TextEncoder().encode(name)
      if (list.length >= 0xffff || size + bytes.length + words.length + 30 > LIMIT) throw new PlanfileError('E_VALIDATION', 'this is too much for one ZIP file', {})
      taken.add(name.toLowerCase())
      const about = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, day], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, words.length], [2, 0]]
      list.push({ name, about, words, at: size })
      push(record([[4, 0x04034b50], ...about], words))
      push(blob, bytes.length)
      return name
    },
    names: () => list.map((one) => one.name),
    parts() {
      const index = list.map(({ about, words, at }) => record([[4, 0x02014b50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]], words))
      const length = index.reduce((sum, one) => sum + one.length, 0)
      if (size + length > LIMIT) throw new PlanfileError('E_VALIDATION', 'this is too much for one ZIP file', {})
      return [...body, ...index, record([[4, 0x06054b50], [2, 0], [2, 0], [2, list.length], [2, list.length], [4, length], [4, size], [2, 0]])]
    },
  }
}
