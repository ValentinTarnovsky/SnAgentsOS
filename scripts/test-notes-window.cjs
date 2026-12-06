// Notes windows (app 2.14.0): a workspace's Notes in a window of their own.
// The pure parts (src/shared/notesWindow.ts: the query, its parse and the
// context; src/main/window/notesWindowBounds.ts: the saved places, where a
// window opens, the prune), the NotesWindows manager against an electron stub
// (one window per workspace, focus again, the place kept on close, prune,
// closeAll, crash reload then close), and the wiring in the sources.
// Same esbuild + vm harness as test-task-notes.cjs.
const { buildSync } = require('esbuild')
const vm = require('node:vm')
const fs = require('node:fs')
const os = require('node:os')
const assert = require('node:assert/strict')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
let checks = 0
function check(condition, label) { assert.ok(condition, label); checks++ }
function load(file, sandbox = {}) {
  const code = buildSync({ entryPoints: [path.join(root, file)], bundle: true, platform: 'node', format: 'cjs', write: false, external: ['electron'], alias: { '@shared': path.join(root, 'src/shared') } }).outputFiles[0].text
  const mod = { exports: {} }
  vm.runInNewContext(code, { module: mod, exports: mod.exports, require, console, process, URL, URLSearchParams, setTimeout, clearTimeout, ...sandbox })
  return mod.exports
}
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// --- the query and its parse ---
const N = load('src/shared/notesWindow.ts')
check(same(N.notesWindowQuery('ws_1'), { view: 'notes', ws: 'ws_1' }) && same(N.notesWindowQuery('ws_1', 'n-2'), { view: 'notes', ws: 'ws_1', note: 'n-2' }), 'notesWindowQuery: the workspace, and the note when given')
check(same(N.notesWindowQuery('ws_1', '../x'), { view: 'notes', ws: 'ws_1' }), 'notesWindowQuery drops a bad note id')
check(same(N.parseNotesWindowParams('?view=notes&ws=ws_1&note=n-2'), { workspaceId: 'ws_1', noteId: 'n-2' }) && same(N.parseNotesWindowParams('?view=notes&ws=ws_1'), { workspaceId: 'ws_1' }), 'parseNotesWindowParams reads the workspace and the note')
check(N.parseNotesWindowParams('') === null && N.parseNotesWindowParams('?ws=ws_1') === null && N.parseNotesWindowParams('?view=other&ws=ws_1') === null, 'the main window is no Notes window')
check(N.parseNotesWindowParams('?view=notes&ws=..%2Fx') === null && N.parseNotesWindowParams('?view=notes') === null && same(N.parseNotesWindowParams('?view=notes&ws=a&note=a%2Fb'), { workspaceId: 'a' }), 'bad ids are refused')
check(N.isNotesWindowSearch('?view=notes&ws=..') && !N.isNotesWindowSearch('?view=app') && !N.isNotesWindowSearch(''), 'isNotesWindowSearch only looks at view')
{
  const q = new URLSearchParams(N.notesWindowQuery('ws_9', 'n_1')).toString()
  check(same(N.parseNotesWindowParams('?' + q), { workspaceId: 'ws_9', noteId: 'n_1' }), 'query and parse round trip')
}

// --- the context ---
{
  const cfg = { settings: { theme: 'midnight', customColors: { bg: '#000' }, language: 'es', fontFamily: 'JetBrains Mono', fontSize: 15, remote: { secret: 'x' }, cliEnabled: true }, workspaces: [{ id: 'w1', name: 'Uno', cwd: 'C:\\a', panes: [] }, { id: 'w2', name: 'Dos' }] }
  const ctx = N.notesWindowContextOf(cfg, 'w1')
  check(same(ctx, { settings: { theme: 'midnight', customColors: { bg: '#000' }, language: 'es', fontFamily: 'JetBrains Mono', fontSize: 15 }, workspace: { id: 'w1', name: 'Uno' } }), 'the context holds the look, the language and the name, nothing else')
  check(N.notesWindowContextOf(cfg, 'gone').workspace === null && same(N.notesWindowContextOf(null, 'w1'), { settings: {}, workspace: null }), 'a gone workspace or no config: no name')
}

// --- where a window opens ---
const B = load('src/main/window/notesWindowBounds.ts')
const A = { x: 0, y: 0, width: 1920, height: 1040 }
const A2 = { x: 1920, y: 0, width: 2560, height: 1400 }
check(same(B.parseNotesWindowsFile({ w1: { x: 10, y: 20, width: 900, height: 600, maximized: true, onTop: true } }), { w1: { x: 10, y: 20, width: 900, height: 600, maximized: true, onTop: true } }), 'a saved place parses')
check(same(B.parseNotesWindowsFile({ w1: { x: 1, y: 1, width: 100, height: 50 } }).w1, { x: 1, y: 1, width: 520, height: 380, maximized: false, onTop: false }), 'too small grows to the minimum; flags default off')
check(same(B.parseNotesWindowsFile({ '../x': { x: 1, y: 1, width: 900, height: 600 }, w2: { x: 'a', y: 1, width: 900, height: 600 }, w3: { x: 1, y: 1, width: -5, height: 600 }, w4: null, w5: { x: 1e9, y: 0, width: 900, height: 600 } }), {}), 'bad ids, values and absurd numbers are dropped')
check(same(B.parseNotesWindowsFile(null), {}) && same(B.parseNotesWindowsFile([1]), {}) && same(B.parseNotesWindowsFile('x'), {}), 'junk is an empty file, never a throw')
{
  const saved = { x: 2000, y: 100, width: 1200, height: 900, maximized: false, onTop: true }
  check(same(B.placeNotesWindow(saved, [A, A2], A), saved), 'a place on the second monitor comes back')
  const off = B.placeNotesWindow(saved, [A], A)
  check(same(off, { x: 410, y: 140, width: 1100, height: 760, maximized: false, onTop: true }), `a monitor that is gone: default size, centered on the main display, pin kept (${JSON.stringify(off)})`)
  const big = B.placeNotesWindow({ x: 0, y: 0, width: 4000, height: 3000, maximized: true, onTop: false }, [A], A)
  check(big.width === 1920 && big.height === 1040 && big.maximized, 'never larger than its display')
  check(same(B.placeNotesWindow(undefined, [A, A2], A2), { x: 2650, y: 320, width: 1100, height: 760, maximized: false, onTop: false }), 'no saved place: default size, centered on the main display')
  check(same(B.placeNotesWindow(undefined, [], { x: 0, y: 0, width: 800, height: 600 }), { x: 0, y: 0, width: 800, height: 600, maximized: false, onTop: false }), 'a small display: the default shrinks to it')
  const edge = B.placeNotesWindow({ x: 1900, y: 10, width: 900, height: 600, maximized: false, onTop: false }, [A], A)
  check(edge.x !== 1900, 'only 20 px of the title bar on screen does not count')
  const top = B.placeNotesWindow({ x: 100, y: -30, width: 900, height: 600, maximized: false, onTop: false }, [A], A)
  check(top.x !== 100, 'a title bar above the screen does not count')
}
{
  const file = { w1: { x: 0, y: 0, width: 900, height: 600, maximized: false, onTop: false }, w2: { x: 0, y: 0, width: 900, height: 600, maximized: false, onTop: false } }
  check(B.pruneNotesWindows(file, ['w1', 'w2', 'w3']) === file, 'prune with nothing gone keeps the same object')
  check(same(Object.keys(B.pruneNotesWindows(file, ['w2'])), ['w2']) && same(Object.keys(file), ['w1', 'w2']), 'prune drops the gone workspaces without touching the input')
}

// --- the manager, against an electron stub ---
{
  const sent = []
  const created = []
  let focusCount = 0
  class FakeWebContents {
    constructor(win) { this.win = win; this.handlers = {}; this.reloads = 0 }
    on(evt, fn) { this.handlers[evt] = fn }
    send(ch, payload) { sent.push({ to: this.win.label, ch, payload }) }
    isDestroyed() { return this.win.destroyed }
    isLoading() { return false }
    reload() { this.reloads++ }
    setWindowOpenHandler() {}
  }
  class BrowserWindow {
    constructor(opts) {
      this.opts = opts; this.label = `notes${created.length}`; this.handlers = {}; this.onceHandlers = {}; this.destroyed = false
      this.bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height }; this.maxed = false; this.onTop = false; this.query = null
      this.webContents = new FakeWebContents(this)
      created.push(this)
    }
    on(evt, fn) { this.handlers[evt] = fn }
    once(evt, fn) { this.onceHandlers[evt] = fn }
    isDestroyed() { return this.destroyed }
    isMinimized() { return false }
    restore() {}
    show() { this.shown = true }
    focus() { focusCount++ }
    isFocused() { return true }
    flashFrame() {}
    maximize() { this.maxed = true }
    isMaximized() { return this.maxed }
    setAlwaysOnTop(on) { this.onTop = on }
    isAlwaysOnTop() { return this.onTop }
    getNormalBounds() { return this.bounds }
    getBounds() { return this.bounds }
    loadFile(_f, o) { this.query = o && o.query }
    loadURL(u) { this.url = u }
    close() { this.handlers.close && this.handlers.close(); this.destroy() }
    destroy() { if (this.destroyed) return; this.destroyed = true; this.handlers.closed && this.handlers.closed() }
  }
  const mainSent = []
  const main = { isDestroyed: () => false, getBounds: () => A, webContents: { send: (ch, p) => mainSent.push({ ch, p }) } }
  const screen = { getAllDisplays: () => [{ workArea: A }, { workArea: A2 }], getDisplayMatching: () => ({ workArea: A }), getPrimaryDisplay: () => ({ workArea: A }) }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'snagentsos-notes-window-'))
  const file = path.join(tmp, 'sub', 'notes-windows.json')
  const { ELECTRON_RENDERER_URL: _dev, ...env } = process.env
  const M = load('src/main/window/notesWindows.ts', {
    require: (id) => (id === 'electron' ? { BrowserWindow, screen, ipcMain: { on() {}, handle() {} }, shell: { openExternal() {} } } : require(id)),
    process: { ...process, env },
    __dirname: path.join(root, 'out/main'),
  })
  const config = { settings: { theme: 'light', language: 'es' }, workspaces: [{ id: 'w1', name: 'Uno' }, { id: 'w2', name: 'Dos' }] }
  const W = new M.NotesWindows({ file: () => file, getMainWindow: () => main, getConfig: () => config })

  check(W.open('../x') === false && W.open(5) === false && created.length === 0, 'bad workspace ids open nothing')
  check(W.open('w1', 'n1') === true && created.length === 1, 'open creates the window')
  const w1 = created[0]
  check(same(w1.query, { view: 'notes', ws: 'w1', note: 'n1' }), 'it loads the renderer page with its query')
  check(w1.opts.frame === false && w1.opts.show === false && w1.opts.webPreferences.sandbox === true && w1.opts.webPreferences.contextIsolation === true && /preload[\\/]index\.js$/.test(w1.opts.webPreferences.preload), 'frameless, hidden until ready, the one sandboxed preload')
  check(w1.opts.width === 1100 && w1.opts.height === 760 && w1.opts.minWidth === 520 && w1.opts.minHeight === 380, 'first time: the default size and the minimum')
  check(same(mainSent.at(-1), { ch: 'notesWindow:changed', p: ['w1'] }), 'the main renderer hears the open set')
  w1.onceHandlers['ready-to-show']()
  check(w1.shown && !w1.maxed, 'it shows when ready')
  check(W.open('w1', 'n2') === true && created.length === 1 && focusCount === 1, 'opening again focuses the same window')
  check(same(sent.at(-1), { to: 'notes0', ch: 'notesWindow:showNote', payload: 'n2' }), 'and shows the note asked for')
  check(same(W.list(), ['w1']) && W.webContents().length === 1, 'list and webContents')
  check(same(W.context('w1'), { settings: { theme: 'light', language: 'es' }, workspace: { id: 'w1', name: 'Uno' } }) && W.context('../x').workspace === null, 'context from the newest config')
  W.pushContext({ settings: { theme: 'midnight' }, workspaces: [{ id: 'w1', name: 'Renamed' }] })
  check(same(sent.at(-1), { to: 'notes0', ch: 'notesWindow:contextChanged', payload: { settings: { theme: 'midnight' }, workspace: { id: 'w1', name: 'Renamed' } } }), 'a config save pushes the context')

  // The place is kept on close and comes back.
  w1.bounds = { x: 2100, y: 50, width: 1300, height: 900 }
  w1.onTop = true
  w1.close()
  check(W.list().length === 0 && same(mainSent.at(-1), { ch: 'notesWindow:changed', p: [] }), 'closed: out of the set, main told')
  const savedFile = JSON.parse(fs.readFileSync(file, 'utf8'))
  check(same(savedFile, { w1: { x: 2100, y: 50, width: 1300, height: 900, maximized: false, onTop: true } }), 'the place and the pin are written on close')
  const W2 = new M.NotesWindows({ file: () => file, getMainWindow: () => main, getConfig: () => config })
  W2.open('w1')
  const again = created.at(-1)
  check(again.opts.x === 2100 && again.opts.width === 1300 && again.onTop === true, 'reopened in the same place, still on top')
  check(same(again.query, { view: 'notes', ws: 'w1' }), 'no note: the window picks its last one')

  // A crash reloads; a second within 30 s closes.
  again.webContents.handlers['render-process-gone']({}, { reason: 'crashed' })
  check(again.webContents.reloads === 1 && !again.destroyed, 'a crash reloads the window')
  again.webContents.handlers['render-process-gone']({}, { reason: 'clean-exit' })
  check(again.webContents.reloads === 1 && !again.destroyed, 'a clean exit is no crash')
  again.webContents.handlers['render-process-gone']({}, { reason: 'oom' })
  check(again.destroyed && W2.list().length === 0, 'a second crash within 30 s closes it')

  // prune and closeAll.
  W2.open('w1')
  W2.open('w2')
  const [p1, p2] = created.slice(-2)
  W2.prune(['w2'])
  check(p1.destroyed && !p2.destroyed && same(W2.list(), ['w2']), 'prune closes the windows of deleted workspaces')
  check(same(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))), []), 'and forgets their places, never written back by the close')
  W2.prune('junk')
  check(!p2.destroyed, 'a junk keep list prunes nothing')
  W2.closeAll()
  check(p2.destroyed && W2.list().length === 0, 'closeAll closes every Notes window')
  fs.rmSync(tmp, { recursive: true, force: true })
}

// --- the wiring ---
{
  const win = read('src/main/ipc/registerWindowIpc.ts')
  check(/BrowserWindow\.fromWebContents\(e\.sender\)/.test(win) && /ipcMain\.on\(CH\.WINDOW_CLOSE, \(e\) => own\(e\)\?\.close\(\)\)/.test(win), 'window controls act on the sender window')
  check(/CH\.WINDOW_REVEAL, \(\) => \{\s*const win = getWindow\(\)/.test(win), 'reveal stays the main window')
  const notesIpc = read('src/main/ipc/registerWsNotesIpc.ts')
  check(/for \(const wc of deps\.getSenders\(\)\)/.test(notesIpc) && /deps\.onPrune\?\.\(keep\)/.test(notesIpc), 'note changes go to every window; prune is heard')
  const index = read('src/main/index.ts')
  check(/getSenders: \(\) => \[mainWindow\?\.webContents, \.\.\.notesWindows\.webContents\(\)\]/.test(index), 'main and the Notes windows hear note changes')
  check(/mainWindow = null\s*\/\/[^\n]*\n\s*notesWindows\.closeAll\(\)/.test(index), 'the Notes windows close with the main window')
  check(/onPrune: \(keep\) => notesWindows\.prune\(keep\)/.test(index) && /notesWindows\.pushContext\(config\)/.test(index) && /registerNotesWindowIpc\(notesWindows\)/.test(index), 'prune, config push and the IPC are wired')
  const mainTsx = read('src/renderer/main.tsx')
  check(/isNotesWindowSearch\(window\.location\.search\)/.test(mainTsx) && /import\('\.\/components\/notes\/NotesWindowApp'\)/.test(mainTsx) && /import\('\.\/App'\)/.test(mainTsx) && !/^import \{ App \}/m.test(mainTsx), 'main.tsx loads either the app or the Notes window, never both')
  const app = read('src/renderer/components/notes/NotesWindowApp.tsx')
  for (const banned of ["from '@/App'", 'startPersistence', 'startWsNotesSync', '.prune(', 'config.save', 'config.load', 'hydrate(']) check(!app.includes(banned), `the Notes window never uses ${banned}`)
  const body = read('src/renderer/components/notes/NotesBody.tsx')
  check(!body.includes("from '@/lib/sidePanels'"), 'NotesBody does not depend on the drawer store')
  const side = read('src/renderer/lib/sidePanels.ts')
  check(/if \(isNotesPopped\(workspaceId\)\) \{\s*popOutNotes\(workspaceId, noteId\)/.test(side) && /kind === 'notes' && isNotesPopped\(s\.activeWorkspaceId\)/.test(side), 'the drawer redirects to the Notes window')
  const ctl = read('src/renderer/lib/ctlCommands.ts')
  check(/if \(isNotesPopped\(op\.workspaceId\)\) \{\s*openNoteInPanel\(op\.workspaceId, op\.noteId\)\s*return \{ ok: true \}\s*\}\s*window\.snApi\.window\.reveal\(\)/.test(ctl), 'snaos notes open does not bring up the main window for a Notes window')
  const preload = read('src/preload/index.ts')
  check(/notesWindow: \{/.test(preload) && /CH\.NOTES_WINDOW_OPEN/.test(preload) && /CH\.WINDOW_TOGGLE_FULLSCREEN/.test(preload) && /CH\.WINDOW_SET_ON_TOP/.test(preload), 'the preload exposes the Notes window and window calls')
}

// --- i18n ---
{
  const { en } = load('src/renderer/i18n/en.ts')
  const { es } = load('src/renderer/i18n/es.ts')
  const keys = Object.keys(en).filter((k) => k.startsWith('wsnotes.window.'))
  check(keys.length === 12 && keys.every((k) => typeof es[k] === 'string' && es[k] && es[k] !== en[k] || k === 'wsnotes.window.title'), 'every wsnotes.window.* key in es')
  check(en['wsnotes.window.title'].includes('{name}') && es['wsnotes.window.title'].includes('{name}'), 'the window title takes the workspace name')
}

console.log(`PASS: ${checks} notes window checks (query and parse, context, saved places, placement on monitors that changed, prune, the manager on an electron stub: one window per workspace, focus again on a note, place and pin kept, crash reload then close, closeAll; window IPC per sender, note changes to every window, the Notes window never loads the app)`)
