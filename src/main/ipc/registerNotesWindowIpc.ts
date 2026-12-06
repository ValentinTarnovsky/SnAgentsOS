import { ipcMain } from 'electron'
import { CH } from '@shared/ipc-channels'
import type { NotesWindows } from '../window/notesWindows'

/**
 * Notes windows (app 2.14.0): open (or focus) a workspace's window, list the
 * open ones, and a window's context (look, language, workspace name). The
 * notes themselves go through the wsNotes channels like the drawer's.
 */
export function registerNotesWindowIpc(windows: NotesWindows): void {
  ipcMain.on(CH.NOTES_WINDOW_OPEN, (_e, req: unknown) => {
    if (!req || typeof req !== 'object') return
    const r = req as { workspaceId?: unknown; noteId?: unknown }
    windows.open(r.workspaceId, r.noteId)
  })
  ipcMain.handle(CH.NOTES_WINDOW_LIST, (): string[] => windows.list())
  ipcMain.handle(CH.NOTES_WINDOW_CONTEXT, (_e, workspaceId: unknown) => windows.context(workspaceId))
}
