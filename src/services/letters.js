// What the mail services have in common: names and addresses as an email writes them, and a whole email as one text (RFC 5322, 2045 to
// 2047 and 2231), for those that take nothing else. Pure.
export const str = (x) => (typeof x === 'string' ? x : '')
export const ADDRESS = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/
const line = (text) => str(text).replace(/[\r\n\0]+/g, ' ').trim()
const bytesOf = (text) => new TextEncoder().encode(text)
const base64 = (bytes) => {
  let all = ''
  for (const byte of bytes) all += String.fromCharCode(byte)
  return btoa(all)
}
const plain = (text) => /^[\x20-\x7e]*$/.test(text)
/** A name before an address, as an email writes it. */
export const named = (name, address) => (name ? '"' + line(name).replace(/(["\\])/g, '\\$1') + '" <' + address + '>' : address)

/** Words of a header that are not all ASCII, in pieces of at most 75 characters, none of which cuts a letter in two. */
function encoded(text) {
  const words = []
  let piece = ''
  for (const letter of text) {
    if (bytesOf(piece + letter).length > 42) {
      words.push(piece)
      piece = ''
    }
    piece += letter
  }
  return [...words, piece].map((one) => '=?UTF-8?B?' + base64(bytesOf(one)) + '?=').join('\r\n ')
}
const words = (text) => (plain(line(text)) && line(text).length < 900 ? line(text) : encoded(line(text)))
const mailbox = (name, address) => (!name ? line(address) : plain(line(name)) ? named(name, line(address)) : encoded(line(name)) + '\r\n <' + line(address) + '>')
const wrapped = (text) => text.replace(/.{76}(?=.)/g, '$&\r\n')
const escaped = (text) => Array.from(bytesOf(text), (byte) => (/[A-Za-z0-9._-]/.test(String.fromCharCode(byte)) ? String.fromCharCode(byte) : '%' + byte.toString(16).toUpperCase().padStart(2, '0'))).join('')
const quoted = (name) => '"' + line(name).replace(/["\\]/g, '\\$&') + '"'
/** The name of a file, as { type, place } to put behind the two headers of its part. One with other letters than ASCII stands in both as each has it. */
const fileNames = (name) => (plain(line(name)) ? { type: '; name=' + quoted(name), place: '; filename=' + quoted(name) } : { type: ';\r\n name="' + encoded(line(name)) + '"', place: ";\r\n filename*=UTF-8''" + escaped(line(name)) })

/** `letter` with { from }: the whole email. `boundary`: a text that is in none of its parts. */
export function mimeOf(letter, boundary) {
  const heads = [
    letter.from && 'From: ' + mailbox(letter.fromName, letter.from),
    'To: ' + mailbox(letter.toName, letter.to),
    letter.cc.length && 'Cc: ' + letter.cc.map(line).join(',\r\n '),
    letter.replyTo && letter.replyTo !== letter.from && 'Reply-To: ' + line(letter.replyTo),
    'Subject: ' + words(letter.subject),
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="' + boundary + '"',
  ].filter(Boolean)
  const part = (type, more, body) => ['--' + boundary, 'Content-Type: ' + type, 'Content-Transfer-Encoding: base64', ...more, '', wrapped(body)].join('\r\n')
  return [
    heads.join('\r\n'), '',
    part('text/plain; charset=UTF-8', [], base64(bytesOf(str(letter.text).replace(/\r?\n/g, '\r\n')))),
    ...letter.files.map((file) => part(file.type + fileNames(file.name).type, ['Content-Disposition: attachment' + fileNames(file.name).place], file.base64)),
    '--' + boundary + '--', '',
  ].join('\r\n')
}
/** The same as Gmail takes it. It is ASCII from end to end. */
export const base64url = (text) => btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
