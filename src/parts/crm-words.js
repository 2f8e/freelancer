// Email addresses and numbers of days, as people type them. Pure. Days and amounts are read and written by the part of
// Time (time-days.js, time-words.js).

/** An email address, only as far as it can be told from looking → { value } or { problem }. */
export function readEmail(text) {
  const word = String(text).trim()
  return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(word) ? { value: word } : { problem: 'Not an email address. It looks like anna@smith.example.' }
}
/** A whole number of days → { value } or { problem }. */
export function readDays(text) {
  const m = /^(\d{1,3})(?: ?days?)?$/.exec(String(text).trim().toLowerCase())
  return m ? { value: Number(m[1]) } : { problem: 'Not a number of days. Try \u201c14\u201d.' }
}
