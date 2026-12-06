/**
 * Where a Notes window (app 2.14.0) opens: the size, place, maximized state
 * and "always on top" pin each workspace's window had when it closed, kept in
 * dataDir()/notes-windows.json. A saved place that no display shows any more
 * (a monitor unplugged, the resolution changed) falls back to the default
 * size, centered on the main window's display. Pure: no Electron, no fs.
 */
import { WS_NOTE_ID_RE } from '@shared/ws-notes'

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface SavedNotesWindow extends Rect {
  maximized: boolean
  onTop: boolean
}

/** Workspace id -> its Notes window's last place. */
export type NotesWindowsFile = Record<string, SavedNotesWindow>

export const NOTES_WINDOW_DEFAULT_SIZE = { width: 1100, height: 760 } as const
export const NOTES_WINDOW_MIN_SIZE = { width: 520, height: 380 } as const
/** How much of the title bar must sit on a display for a saved place to count. */
const TITLE_STRIP = 36
const VISIBLE_W = 120
const VISIBLE_H = 24
/** A sane upper bound for any coordinate or size (8 x 8K). */
const COORD_MAX = 65_536

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= COORD_MAX

/** The saved places of a parsed JSON file; anything malformed is dropped, never thrown. */
export function parseNotesWindowsFile(raw: unknown): NotesWindowsFile {
  const out: NotesWindowsFile = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!WS_NOTE_ID_RE.test(id) || !v || typeof v !== 'object') continue
    const e = v as Record<string, unknown>
    if (!isInt(e.x) || !isInt(e.y) || !isInt(e.width) || !isInt(e.height)) continue
    if (e.width <= 0 || e.height <= 0) continue
    out[id] = {
      x: Math.round(e.x),
      y: Math.round(e.y),
      width: Math.round(Math.max(NOTES_WINDOW_MIN_SIZE.width, e.width)),
      height: Math.round(Math.max(NOTES_WINDOW_MIN_SIZE.height, e.height)),
      maximized: e.maximized === true,
      onTop: e.onTop === true,
    }
  }
  return out
}

function overlap(a: Rect, b: Rect): { w: number; h: number } {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return { w: Math.max(0, w), h: Math.max(0, h) }
}

/** The default place: the default size (never larger than the area), centered in `area`. */
export function centeredIn(area: Rect): Rect {
  const width = Math.min(NOTES_WINDOW_DEFAULT_SIZE.width, area.width)
  const height = Math.min(NOTES_WINDOW_DEFAULT_SIZE.height, area.height)
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height,
  }
}

/**
 * Where a workspace's Notes window opens. `workAreas` are the displays' work
 * areas; `anchor` is the work area of the main window's display.
 */
export function placeNotesWindow(saved: SavedNotesWindow | undefined, workAreas: readonly Rect[], anchor: Rect): SavedNotesWindow {
  if (saved) {
    const strip: Rect = { x: saved.x, y: saved.y, width: saved.width, height: TITLE_STRIP }
    const home = workAreas.find((a) => {
      const o = overlap(strip, a)
      return o.w >= Math.min(VISIBLE_W, saved.width) && o.h >= VISIBLE_H
    })
    if (home) {
      // Never larger than the display it is on.
      const width = Math.min(saved.width, home.width)
      const height = Math.min(saved.height, home.height)
      return { x: saved.x, y: saved.y, width, height, maximized: saved.maximized, onTop: saved.onTop }
    }
  }
  return { ...centeredIn(anchor), maximized: saved?.maximized ?? false, onTop: saved?.onTop ?? false }
}

/** The file without the workspaces that no longer exist. Same object when nothing goes. */
export function pruneNotesWindows(file: NotesWindowsFile, keep: readonly string[]): NotesWindowsFile {
  const alive = new Set(keep)
  const gone = Object.keys(file).filter((id) => !alive.has(id))
  if (!gone.length) return file
  const next = { ...file }
  for (const id of gone) delete next[id]
  return next
}
