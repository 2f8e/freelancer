// Pages (paper-layout.js) as a PDF, written by hand: what this app needs of the format is small, and it has no
// dependencies. Pure. The file is plain ASCII, so it can be handled as text on its way out.
import { codeWidths, encode } from './paper-fonts.js'

const FACES = [['Helvetica', false], ['Helvetica-Bold', true], ['Helvetica-Oblique', false], ['Helvetica-BoldOblique', true]]
const faceOf = (op) => 'F' + (1 + (op.bold ? 1 : 0) + (op.italic ? 2 : 0))
const num = (n) => String(Math.round(n * 100) / 100)

/** The codes of a text as a string of the PDF. */
const literal = (codes) => '(' + codes.map((c) => (c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 127 ? String.fromCharCode(c) : '\\' + c.toString(8))).join('') + ')'
/** Any text, for the title of the document. */
const wideText = (text) => '<FEFF' + Array.from({ length: text.length }, (_, i) => text.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase() + '>'

/** Bytes as letters, five for every four. */
export function ascii85(bytes) {
  const out = []
  let line = ''
  for (let i = 0; i < bytes.length; i += 4) {
    const n = Math.min(4, bytes.length - i)
    let v = 0
    for (let k = 0; k < 4; k++) v = v * 256 + (k < n ? bytes[i + k] : 0)
    let five = ''
    for (let k = 0; k < 5; k++) {
      five = String.fromCharCode(33 + (v % 85)) + five
      v = Math.floor(v / 85)
    }
    line += n === 4 && five === '!!!!!' ? 'z' : five.slice(0, n + 1)
    if (line.length >= 100) {
      out.push(line)
      line = ''
    }
  }
  return out.join('\n') + (out.length ? '\n' : '') + line + '~>'
}

function drawn(page, height) {
  const out = []
  for (const op of page.ops) {
    if (op.rule) out.push(num(op.gray) + ' G ' + num(op.thick) + ' w ' + num(op.x) + ' ' + num(height - op.y) + ' m ' + num(op.x + op.w) + ' ' + num(height - op.y) + ' l S')
    else out.push('BT ' + num(op.gray) + ' g /' + faceOf(op) + ' ' + num(op.size) + ' Tf ' + num(op.x) + ' ' + num(height - op.y) + ' Td ' + literal(encode(op.text)) + ' Tj ET')
  }
  return out.join('\n')
}

/**
 * `sheet`: what layOut gives. `info`: { title, author, at }, `at` an instant in UTC. `pictures[i]`: { jpeg, width, height }
 * for a page whose letters the fonts lack (`foreign`): it goes in as a picture. → the PDF as text
 */
export function pdfOf(sheet, info, pictures = []) {
  const objects = [] // the text of each, number 1 first
  const add = (text) => objects.push(text)
  const stream = (dict, text) => '<< ' + dict + '/Length ' + text.length + ' >>\nstream\n' + text + '\nendstream'
  const root = add('')
  const tree = add('')
  const fonts = FACES.map(([name, bold]) => {
    const about = add('<< /Type /FontDescriptor /FontName /' + name + ' /Flags ' + (name.includes('Oblique') ? 96 : 32) + ' /FontBBox [-170 -228 1003 962] /ItalicAngle ' + (name.includes('Oblique') ? -12 : 0) + ' /Ascent 718 /Descent -207 /CapHeight 718 /StemV ' + (bold ? 140 : 88) + ' >>')
    return add('<< /Type /Font /Subtype /Type1 /BaseFont /' + name + ' /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 255 /FontDescriptor ' + about + ' 0 R /Widths [' + codeWidths(bold).join(' ') + '] >>')
  })
  const kids = sheet.pages.map((page, i) => {
    const picture = page.foreign ? pictures[i] : null
    if (page.foreign && !picture) throw new Error('page ' + (i + 1) + ' has letters that need a picture')
    const image = picture && add(stream('/Type /XObject /Subtype /Image /Width ' + picture.width + ' /Height ' + picture.height + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCII85Decode /DCTDecode] ', ascii85(picture.jpeg)))
    const content = add(stream('', picture ? 'q ' + num(sheet.width) + ' 0 0 ' + num(sheet.height) + ' 0 0 cm /Im Do Q' : drawn(page, sheet.height)))
    const uses = picture ? '/XObject << /Im ' + image + ' 0 R >>' : '/Font << ' + fonts.map((n, k) => '/F' + (k + 1) + ' ' + n + ' 0 R').join(' ') + ' >>'
    return add('<< /Type /Page /Parent ' + tree + ' 0 R /MediaBox [0 0 ' + num(sheet.width) + ' ' + num(sheet.height) + '] /Resources << ' + uses + ' >> /Contents ' + content + ' 0 R >>')
  })
  const day = 'D:' + info.at.replace(/[-:T]/g, '').slice(0, 14) + 'Z'
  const about = add('<< /Title ' + wideText(info.title || '') + ' /Author ' + wideText(info.author || '') + ' /CreationDate (' + day + ') >>')
  objects[root - 1] = '<< /Type /Catalog /Pages ' + tree + ' 0 R /Lang (en) /ViewerPreferences << /DisplayDocTitle true >> >>'
  objects[tree - 1] = '<< /Type /Pages /Count ' + kids.length + ' /Kids [' + kids.map((n) => n + ' 0 R').join(' ') + '] >>'

  let out = '%PDF-1.4\n'
  const at = objects.map((text, i) => {
    const from = out.length
    out += i + 1 + ' 0 obj\n' + text + '\nendobj\n'
    return from
  })
  const table = out.length
  out += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' + at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('')
  return out + 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root ' + root + ' 0 R /Info ' + about + ' 0 R >>\nstartxref\n' + table + '\n%%EOF\n'
}
