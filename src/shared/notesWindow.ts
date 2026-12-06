/**
 * Notes windows (app 2.14.0): the Notes of one workspace in a window of their
 * own (one per workspace), so a task table can go full screen or to another
 * monitor. The window loads the same renderer page with `?view=notes&ws=..`
 * (and `&note=..` to open on a note). Pure: no Node, no DOM.
 */
import type { Settings } from './types'
import { WS_NOTE_ID_RE } from './ws-notes'

/** The query value that turns the renderer page into a Notes window. */
export const NOTES_WINDOW_VIEW = 'notes'

/** The settings a Notes window follows: its look and its language. */
export type NotesWindowSettings = Partial<Pick<Settings, 'theme' | 'customColors' | 'language' | 'fontFamily' | 'fontSize'>>

/** What main tells a Notes window about the app (again on every config save). */
export interface NotesWindowContext {
  settings: NotesWindowSettings
  /** Null when the workspace is gone (the window closes soon after). */
  workspace: { id: string; name: string } | null
}

export interface NotesWindowParams {
  workspaceId: string
  noteId?: string
}

/** The query of a Notes window, for loadFile({ query }) or a dev URL. */
export function notesWindowQuery(workspaceId: string, noteId?: string): Record<string, string> {
  const q: Record<string, string> = { view: NOTES_WINDOW_VIEW, ws: workspaceId }
  if (noteId && WS_NOTE_ID_RE.test(noteId)) q.note = noteId
  return q
}

/** The Notes window a page search string asks for, or null (the main window, or bad ids). */
export function parseNotesWindowParams(search: string): NotesWindowParams | null {
  const p = new URLSearchParams(search)
  if (p.get('view') !== NOTES_WINDOW_VIEW) return null
  const ws = p.get('ws') ?? ''
  if (!WS_NOTE_ID_RE.test(ws)) return null
  const note = p.get('note') ?? ''
  return WS_NOTE_ID_RE.test(note) ? { workspaceId: ws, noteId: note } : { workspaceId: ws }
}

/** Whether a page search string is a Notes window at all (even with bad ids). */
export function isNotesWindowSearch(search: string): boolean {
  return new URLSearchParams(search).get('view') === NOTES_WINDOW_VIEW
}

/** The part of a config a Notes window follows. */
export function notesWindowContextOf(
  config: { settings?: Partial<Settings> | null; workspaces?: ReadonlyArray<{ id: string; name: string }> | null } | null,
  workspaceId: string,
): NotesWindowContext {
  const s = config?.settings ?? {}
  const settings: NotesWindowSettings = {}
  if (s.theme !== undefined) settings.theme = s.theme
  if (s.customColors !== undefined) settings.customColors = s.customColors
  if (s.language !== undefined) settings.language = s.language
  if (s.fontFamily !== undefined) settings.fontFamily = s.fontFamily
  if (s.fontSize !== undefined) settings.fontSize = s.fontSize
  const ws = config?.workspaces?.find((w) => w.id === workspaceId)
  return { settings, workspace: ws ? { id: ws.id, name: ws.name } : null }
}
