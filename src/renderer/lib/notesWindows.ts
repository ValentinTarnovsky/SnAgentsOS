import { create } from 'zustand'

/**
 * Notes windows (app 2.14.0), seen from the main window: which workspaces
 * have their Notes in a window of their own. While one does, its Notes button,
 * Ctrl+Shift+M, the palette and `snaos notes open` focus that window instead
 * of opening the drawer (sidePanels.ts); a drawer of notes still open there
 * closes. Main owns the set: a renderer reload asks for it again.
 */
interface NotesWindowsState {
  popped: Record<string, true>
}

export const useNotesWindows = create<NotesWindowsState>(() => ({ popped: {} }))

const toRecord = (ids: readonly string[]): Record<string, true> => {
  const rec: Record<string, true> = {}
  for (const id of ids) if (typeof id === 'string') rec[id] = true
  return rec
}

/** Hears main's set for the app lifetime. `onPopped` gets the workspaces whose window just opened. */
export function initNotesWindows(onPopped?: (workspaceIds: string[]) => void): () => void {
  const api = window.snApi.notesWindow
  let alive = true
  const apply = (ids: readonly string[]): void => {
    if (!alive || !Array.isArray(ids)) return
    const before = useNotesWindows.getState().popped
    const popped = toRecord(ids)
    useNotesWindows.setState({ popped })
    const fresh = Object.keys(popped).filter((id) => !before[id])
    if (fresh.length) onPopped?.(fresh)
  }
  void api
    .list()
    .then(apply)
    .catch(() => undefined)
  const off = api.onChanged(apply)
  return () => {
    alive = false
    off()
  }
}

/** Whether a workspace's Notes are in their own window. */
export function isNotesPopped(workspaceId: string | null | undefined): boolean {
  return !!workspaceId && !!useNotesWindows.getState().popped[workspaceId]
}

/** Opens a workspace's Notes window (on a note), or focuses it. */
export function popOutNotes(workspaceId: string, noteId?: string): void {
  window.snApi.notesWindow.open(workspaceId, noteId)
}
