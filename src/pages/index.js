// The screen of Freelancer (docs/PARTS.md).
import { mountDiagnostics } from '../shell/diagnostics.js'
import { FIRST_TABS, HISTORY_TAB, LAST_TABS, workspaceTab } from '../shell/settingspages.js'
import { mountBringIn } from './bring-in.js'
import { mountOverview } from './overview.js'

export const SCREEN = {
  pages: [{ id: 'overview', label: 'Overview', icon: 'board', mount: mountOverview }],
  features: [mountBringIn],
  tabs: [...FIRST_TABS, workspaceTab(), HISTORY_TAB, ...LAST_TABS],
  diagnostics: mountDiagnostics,
}
