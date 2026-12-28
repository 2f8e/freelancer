// What Freelancer adds to the command-line tool (docs/PARTS.md): the commands of Time, as they are. Those of the board
// come with its pages. time.js and board.js are unchanged copies (docs/app/SHARED.md).
import { outline as boardsOf } from './board.js'
import { COMMANDS as TIME_COMMANDS, EXAMPLE as TIME_EXAMPLE, HELP as TIME_HELP, outline as projectsOf } from './time.js'

export const COMMANDS = TIME_COMMANDS
export const HELP = TIME_HELP
export const EXAMPLE = TIME_EXAMPLE

/** What `export --md` prints: the boards as Planfile prints them, then the projects as Time does, a level lower. */
export function outline(store) {
  const projects = projectsOf(store).split('\n').slice(1) // without the name of the workspace, which stands there already
  if (projects.length === 0) return boardsOf(store)
  return [boardsOf(store), '', '## Projects', ...projects.map((line) => (line.startsWith('## ') ? '#' + line : line))].join('\n')
}
