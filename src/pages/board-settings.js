// What boards add to Settings: labels, the people on cards, and how boards count and clean up. The pages of labels and
// people are the board's own (src/pages/board/labels.js and members.js), as in Planfile.
import { button, fill, h } from '../shell/dom.js'
import { IN_FILE, WORKSPACE, act, field, quiet, show, typed } from '../shell/settingspages.js'
import { CLEANUP_DAYS, ageText, archiveDays, expiredCards, setArchiveDays } from './board/actions-archive.js'
import { UNITS, estimateUnit, setEstimateUnit } from './board/actions-looks.js'

function boards(ctx, tools) {
  const { store } = ctx
  const unit = h('input', { type: 'text', class: 'pf-input', test: 'set-unit', placeholder: UNITS[0], autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', onkeydown: (event) => typed(event), onchange: () => act(ctx, tools, 'Change estimate unit', () => setEstimateUnit(store, unit.value), () => 'Estimates are now counted in \u201c' + estimateUnit(store) + '\u201d') })
  const clean = h('select', { class: 'pf-input', test: 'set-clean', onchange: () => tools.redraw() })
  const note = quiet('', 'set-clean-note')
  const apply = button('Use this age', { class: 'pf-btn pf-primary', test: 'set-clean-apply', onclick: () => {
    const days = Number(clean.value)
    clean.focus()
    act(ctx, tools, 'Change archive clean-up', () => setArchiveDays(store, days), () => (days ? 'Archived cards are now deleted after ' + ageText(days) : 'Archived cards are now kept'))
  } })
  let held = null // the age the list of ages was made for
  return {
    kids: [field('Count estimates in', unit), quiet('What a card is guessed to take: hours, days, points or a word of your own. The time that was spent on it is counted apart, by the timer.'), field('Delete archived cards', clean), note, h('div', { class: 'pf-fs-actions' }, apply)],
    draw() {
      const now = archiveDays(store)
      if (held !== now) { // changed here, by Undo or on another device: a choice that was not used yet is dropped
        held = now
        fill(clean, Array.from(new Set([...CLEANUP_DAYS, now])).sort((a, b) => a - b).map((days) => h('option', { value: String(days) }, days ? 'After ' + ageText(days) : 'Never')))
        clean.value = String(now)
      }
      const days = Number(clean.value)
      const over = expiredCards(store, days, ctx.now())
      const doomed = over ? ' ' + (over === 1 ? '1 card is' : over + ' cards are') + ' over that age now.' : ''
      note.textContent = days ? 'Cards are deleted for good ' + ageText(days) + ' after they were archived, on every board. That cannot be undone. Time spent on them stays.' + doomed : 'Archived cards are kept until you delete them.'
      unit.disabled = clean.disabled = ctx.frozen()
      show(unit, estimateUnit(store))
      apply.hidden = clean.disabled || days === now
    },
  }
}

export const BOARD_TABS = [
  { id: 'boards', group: WORKSPACE, label: 'Boards', icon: 'board', words: 'cards estimates points hours archived delete', note: IN_FILE, page: boards },
  { id: 'labels', group: WORKSPACE, label: 'Labels', icon: 'tag', words: 'tags cards colours colors', note: 'For cards, and shared by all boards.', page: (ctx, tools) => ctx.hooks.labelsPage(tools) },
  { id: 'members', group: WORKSPACE, label: 'People', icon: 'user', words: 'members team cards me', note: 'Who can be put on a card. There are no accounts: it is a name you agree on. Clients and their contacts are kept under Clients.', page: (ctx, tools) => ctx.hooks.membersPage(tools) },
]
