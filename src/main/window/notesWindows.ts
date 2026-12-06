/**
 * Notes windows (app 2.14.0): a workspace's Notes in a window of their own,
 * one per workspace, so a task table can go full screen or to another
 * monitor. The window loads the same renderer page with `?view=notes&ws=..`
 * (NotesWindowApp) and the same preload; the notes IPC is the drawer's.
 *
 * - Opening a workspace's window again focuses it (on a note, when asked).
 * - Its size, place, maximized state and pin come back the next time
 *   (notesWindowBounds.ts, dataDir()/notes-windows.json).
 * - The main renderer hears the open set (it sends the Notes button there).
 * - It follows the look and language of the app: every config save pushes it.
 * - It closes when its workspace is deleted, and when the main window closes
 *   for real (so the app still quits on the last window).
 * - A crash reloads it; a second crash within 30 s closes it (a note saves
 *   600 ms after typing, losing the window costs nothing).
 */
import { BrowserWindow, screen, type WebContents } from 'electron'
import { mkdirSync, readFileSync } from 'fs'
import { dirname } from 'path'
import { CH } from '@shared/ipc-channels'
import { notesWindowContextOf, notesWindowQuery, type NotesWindowContext } from '@shared/notesWindow'
import type { ConfigFile } from '@shared/types'
import { WS_NOTE_ID_RE } from '@shared/ws-notes'
import { writeAtomicSync } from '../fsAtomic'
import { wireWindowFullScreenEvents, wireWindowMaximizeEvents } from '../ipc/registerWindowIpc'
import { WINDOW_BACKGROUND, appWebPreferences, applyPortableDetails, hardenWebContents, loadRenderer } from '../window'
import { NOTES_WINDOW_MIN_SIZE, parseNotesWindowsFile, placeNotesWindow, pruneNotesWindows, type NotesWindowsFile, type Rect } from './notesWindowBounds'
import { revealWindow } from './revealWindow'

const CRASH_WINDOW_MS = 30_000

export interface NotesWindowsDeps {
  /** dataDir()/notes-windows.json, resolved on use (after the legacy migration). */
  file: () => string
  getMainWindow: () => BrowserWindow | null
  /** The newest config: the last one the renderer saved, else the one on disk. */
  getConfig: () => ConfigFile | null
}

const isId = (v: unknown): v is string => typeof v === 'string' && WS_NOTE_ID_RE.test(v)

export class NotesWindows {
  private readonly wins = new Map<string, BrowserWindow>()
  private readonly lastCrash = new Map<string, number>()
  private saved: NotesWindowsFile | null = null

  constructor(private readonly deps: NotesWindowsDeps) {}

  /** Opens a workspace's Notes window, or brings it up (on `noteId` when given). False on bad ids. */
  open(workspaceId: unknown, noteId?: unknown): boolean {
    if (!isId(workspaceId)) return false
    const note = isId(noteId) ? noteId : undefined
    const existing = this.wins.get(workspaceId)
    if (existing && !existing.isDestroyed()) {
      revealWindow(existing)
      if (note && !existing.webContents.isLoading()) existing.webContents.send(CH.NOTES_WINDOW_SHOW_NOTE, note)
      return true
    }
    this.create(workspaceId, note)
    return true
  }

  /** Workspaces with a Notes window. */
  list(): string[] {
    return [...this.wins.keys()]
  }

  /** Every Notes window's webContents (for the notes change events). */
  webContents(): WebContents[] {
    const out: WebContents[] = []
    for (const w of this.wins.values()) if (!w.isDestroyed()) out.push(w.webContents)
    return out
  }

  context(workspaceId: unknown): NotesWindowContext {
    return notesWindowContextOf(this.deps.getConfig(), isId(workspaceId) ? workspaceId : '')
  }

  /** After a config save: every window gets its look, language and workspace name again. */
  pushContext(config: ConfigFile | null): void {
    for (const [id, w] of this.wins) {
      if (!w.isDestroyed()) w.webContents.send(CH.NOTES_WINDOW_CONTEXT_CHANGED, notesWindowContextOf(config, id))
    }
  }

  /** The workspaces still in the store: the windows and saved places of the others go. */
  prune(keep: unknown): void {
    if (!Array.isArray(keep) || !keep.every((v) => typeof v === 'string')) return
    const alive = new Set(keep as string[])
    // destroy, not close: a close would keep the place of a deleted workspace again (its notes went to the trash).
    for (const [id, w] of [...this.wins]) if (!alive.has(id) && !w.isDestroyed()) w.destroy()
    const file = this.load()
    const next = pruneNotesWindows(file, keep as string[])
    if (next !== file) this.write(next)
  }

  /** The main window closed for real: the Notes windows go with it. */
  closeAll(): void {
    for (const w of [...this.wins.values()]) if (!w.isDestroyed()) w.close()
  }

  private create(workspaceId: string, noteId: string | undefined): void {
    const displays = screen.getAllDisplays()
    const main = this.deps.getMainWindow()
    const anchor: Rect = (main && !main.isDestroyed() ? screen.getDisplayMatching(main.getBounds()) : screen.getPrimaryDisplay()).workArea
    const place = placeNotesWindow(this.load()[workspaceId], displays.map((d) => d.workArea), anchor)
    const win = new BrowserWindow({
      x: place.x,
      y: place.y,
      width: place.width,
      height: place.height,
      minWidth: NOTES_WINDOW_MIN_SIZE.width,
      minHeight: NOTES_WINDOW_MIN_SIZE.height,
      show: false,
      backgroundColor: WINDOW_BACKGROUND,
      autoHideMenuBar: true,
      // Its own frameless title bar (NotesWindowTitleBar.tsx).
      frame: false,
      webPreferences: appWebPreferences(),
    })
    this.wins.set(workspaceId, win)
    if (place.onTop) win.setAlwaysOnTop(true, 'floating')
    win.once('ready-to-show', () => {
      if (place.maximized) win.maximize()
      win.show()
    })
    applyPortableDetails(win)
    hardenWebContents(win)
    wireWindowMaximizeEvents(win)
    wireWindowFullScreenEvents(win)
    win.webContents.on('render-process-gone', (_e, details) => {
      if (details.reason === 'clean-exit' || win.isDestroyed()) return
      const now = Date.now()
      const last = this.lastCrash.get(workspaceId)
      this.lastCrash.set(workspaceId, now)
      if (last !== undefined && now - last < CRASH_WINDOW_MS) win.destroy()
      else win.webContents.reload()
    })
    win.on('close', () => this.remember(workspaceId, win))
    win.on('closed', () => {
      if (this.wins.get(workspaceId) === win) this.wins.delete(workspaceId)
      this.lastCrash.delete(workspaceId)
      this.notifyMain()
    })
    loadRenderer(win, notesWindowQuery(workspaceId, noteId))
    this.notifyMain()
  }

  private remember(workspaceId: string, win: BrowserWindow): void {
    if (win.isDestroyed()) return
    try {
      const b = win.getNormalBounds()
      this.write({ ...this.load(), [workspaceId]: { x: b.x, y: b.y, width: b.width, height: b.height, maximized: win.isMaximized(), onTop: win.isAlwaysOnTop() } })
    } catch (err) {
      console.warn('[notesWindows] could not keep the window place:', err)
    }
  }

  private notifyMain(): void {
    const main = this.deps.getMainWindow()
    if (main && !main.isDestroyed()) main.webContents.send(CH.NOTES_WINDOW_CHANGED, this.list())
  }

  private load(): NotesWindowsFile {
    if (this.saved) return this.saved
    try {
      this.saved = parseNotesWindowsFile(JSON.parse(readFileSync(this.deps.file(), 'utf8')))
    } catch {
      this.saved = {}
    }
    return this.saved
  }

  private write(next: NotesWindowsFile): void {
    this.saved = next
    try {
      const file = this.deps.file()
      mkdirSync(dirname(file), { recursive: true })
      writeAtomicSync(file, JSON.stringify(next, null, 2))
    } catch (err) {
      console.warn('[notesWindows] could not write the window places:', err)
    }
  }
}
