// A paper on its way out of the app: as a PDF and in print. Both are drawn from the copy (src/parts/paper-copy.js) by the
// layout the preview uses, so all three are the same.
import { layOut } from '../parts/paper-layout.js'
import { pdfOf } from '../parts/pdf.js'
import { button, h } from '../shell/dom.js'
import { drawSheet, pictureSheet } from '../shell/sheet.js'

export const pagesOf = (copy) => layOut(copy.paper, copy.size)
/** The pages as elements, one below the other. */
export function drawSheets(copy) {
  const sheet = pagesOf(copy)
  return sheet.pages.map((page, i) => drawSheet(sheet, page.ops, 'Page ' + (i + 1) + ' of ' + sheet.pages.length))
}

/** The button that makes the pages in `sheets` large enough to read on a phone; elsewhere they are, and it is not there. */
export function largerButton(sheets, test) {
  const size = button('Larger', { class: 'pf-btn fl-size', test, icon: 'search', 'aria-pressed': 'false', onclick: () => {
    const large = !sheets.classList.contains('fl-large')
    sheets.classList.toggle('fl-large', large)
    size.setAttribute('aria-pressed', String(large))
  } })
  return size
}

/** What the file is called: "Quote Online shop, Smith Bakery, version 2". */
export const fileName = (copy) => [copy.paper.title + ' ' + (copy.serial || copy.paper.subject || ''), copy.to.name, copy.paper.mark].filter(Boolean).join(', ').trim()

/** The paper as a PDF, as text. `at`: when it was made. The same copy and time give the same bytes: what is sent is what is saved. */
export function pdfText(copy, at) {
  const sheet = pagesOf(copy)
  const pictures = sheet.pages.map((page) => (page.foreign ? pictureSheet(sheet, page.ops) : null))
  return pdfOf(sheet, { title: fileName(copy), author: copy.paper.from.name, at, words: true }, pictures)
}
/** The paper as a PDF among the downloads. → the name of the file */
export const savePdf = (ctx, copy, at) => ctx.planfile.file.downloadText(fileName(copy) + '.pdf', pdfText(copy, at), 'application/pdf')
/** The paper as a file for something else to take along: { name, bytes }. */
export const pdfBytes = (copy, at) => ({ name: fileName(copy).replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() + '.pdf', bytes: new TextEncoder().encode(pdfText(copy, at)) })
/** The same as something an email brings along: { name, type, base64 } */
export function pdfFile(copy, at) {
  const { name, bytes } = pdfBytes(copy, at)
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return { name, type: 'application/pdf', base64: btoa(text) }
}

let box = null // what is being printed; one paper at a time
let once = null // the copy printOnce() asked for: it goes before that of the page
/**
 * Print a paper and nothing else, whatever is on the page. The browser draws what is printed after "beforeprint", so the
 * pages are put beside the app then, and taken away afterwards; that is how they come out with the browser's own menu, too.
 * `copyNow()`: the copy to print. → { print(), leave() }
 */
export function printer(ctx, copyNow) {
  const on = () => {
    if (box) return
    const copy = once || copyNow()
    if (!copy) return
    box = h('div', { class: 'fl-print', test: 'print-sheets', 'data-size': copy.size }, drawSheets(copy))
    document.body.append(box)
  }
  const off = () => {
    if (box) box.remove()
    box = null
  }
  window.addEventListener('beforeprint', on)
  window.addEventListener('afterprint', off)
  return {
    print: () => ctx.print(),
    leave() {
      off()
      window.removeEventListener('beforeprint', on)
      window.removeEventListener('afterprint', off)
    },
  }
}
/** Print one paper from a place that does not show it. */
export function printOnce(ctx, copy) {
  once = copy
  const one = printer(ctx, () => copy)
  window.addEventListener('afterprint', () => {
    once = null
    one.leave()
  }, { once: true })
  one.print()
}
