import React, { type ComponentType } from 'react'
import ReactDOM from 'react-dom/client'

import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/400-italic.css'
import '@fontsource/jetbrains-mono/500.css'
// Bold + bold-italic faces: terminals emit ANSI bold/italic constantly (AI CLIs,
// git, prompts). Without these the browser synthesizes a faux-bold/italic, which
// renders thick and unevenly hinted next to the real 400 glyphs - that is the
// "some letters thick, some thin" artifact.
import '@fontsource/jetbrains-mono/700.css'
import '@fontsource/jetbrains-mono/700-italic.css'

// The terminal styles stay in the entry stylesheet (app 2.14.0 split App into
// its own chunk): the main window paints them with its first frame, as before.
import '@xterm/xterm/css/xterm.css'
import './styles/globals.css'
import { isNotesWindowSearch } from '@shared/notesWindow'
import { installGlobalErrorHandlers, reportRenderError, toReport } from './lib/renderErrors'
import { installDevHooks } from './lib/devHooks'
import { isSnBoundary } from './components/common/ErrorBoundary'

// Async errors (pty.onData, term.write) never reach a boundary (E4-FR-23).
installGlobalErrorHandlers()
const isDev = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV)
if (isDev) installDevHooks()

// App 2.14.0: the same page is either the app or a Notes window (`?view=notes`).
// Each loads only its own module graph: a Notes window never runs the app's
// config writes, notes prune, consoles or phone work.
const loadRoot = (): Promise<ComponentType> =>
  isNotesWindowSearch(window.location.search)
    ? import('./components/notes/NotesWindowApp').then((m) => m.default)
    : import('./App').then((m) => m.App)

void loadRoot().then((Root) => render(Root))

function render(Root: ComponentType): void {
  ReactDOM.createRoot(document.getElementById('root') as HTMLElement, {
    // React 19 unmounts the root on an uncaught render error; the ptys survive
    // it (E4-FR-36), and main gets the report.
    onUncaughtError: (error, info) => {
      reportRenderError(toReport('root', error, { componentStack: info.componentStack }))
      console.error(error)
    },
    // Our boundaries report on their own; anything else caught still goes to main.
    onCaughtError: (error, info) => {
      if (!isSnBoundary(info.errorBoundary)) reportRenderError(toReport('root', error, { componentStack: info.componentStack }))
      if (isDev) console.error(error)
    },
  }).render(
    <React.StrictMode>
      <Root />
    </React.StrictMode>,
  )
}
