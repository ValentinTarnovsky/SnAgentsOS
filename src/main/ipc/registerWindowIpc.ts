import { BrowserWindow, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { CH } from '@shared/ipc-channels'
import { revealWindow } from '../window/revealWindow'

/**
 * Window controls for the custom frameless title bars. The renderer drives
 * minimize/maximize/close; the main process forwards maximize-state changes
 * back so the title bar can swap its restore/maximize icon.
 *
 * App 2.14.0: a control acts on the window that sent it (the main window or a
 * Notes window), so closing a Notes window never closes or hides the main
 * one. `reveal` stays the main window's (a phone's "Show on the PC").
 */
export function registerWindowIpc(getWindow: () => BrowserWindow | null): void {
  const own = (e: IpcMainEvent | IpcMainInvokeEvent): BrowserWindow | null => {
    const win = BrowserWindow.fromWebContents(e.sender) ?? getWindow()
    return win && !win.isDestroyed() ? win : null
  }

  ipcMain.on(CH.WINDOW_MINIMIZE, (e) => own(e)?.minimize())

  ipcMain.on(CH.WINDOW_MAXIMIZE, (e) => {
    const win = own(e)
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })

  ipcMain.on(CH.WINDOW_CLOSE, (e) => own(e)?.close())

  // "Show on the PC" from a phone (E2-FR-07): the renderer reveals the pane itself.
  ipcMain.on(CH.WINDOW_REVEAL, () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) revealWindow(win)
  })

  ipcMain.handle(CH.WINDOW_IS_MAXIMIZED, (e): boolean => own(e)?.isMaximized() ?? false)

  // App 2.14.0: "always on top" and full screen (a Notes window's pin and F11).
  ipcMain.on(CH.WINDOW_SET_ON_TOP, (e, on: unknown) => {
    const win = own(e)
    if (win && typeof on === 'boolean') win.setAlwaysOnTop(on, 'floating')
  })
  ipcMain.handle(CH.WINDOW_IS_ON_TOP, (e): boolean => own(e)?.isAlwaysOnTop() ?? false)
  ipcMain.on(CH.WINDOW_TOGGLE_FULLSCREEN, (e) => {
    const win = own(e)
    if (win) win.setFullScreen(!win.isFullScreen())
  })
  ipcMain.handle(CH.WINDOW_IS_FULLSCREEN, (e): boolean => own(e)?.isFullScreen() ?? false)
}

/** Forward maximize/unmaximize events to the renderer for the given window. */
export function wireWindowMaximizeEvents(win: BrowserWindow): void {
  const send = (maximized: boolean): void => {
    if (!win.isDestroyed()) win.webContents.send(CH.WINDOW_MAXIMIZE_CHANGED, maximized)
  }
  win.on('maximize', () => send(true))
  win.on('unmaximize', () => send(false))
}

/** Forward full screen changes (app 2.14.0) to the renderer of the given window. */
export function wireWindowFullScreenEvents(win: BrowserWindow): void {
  const send = (on: boolean): void => {
    if (!win.isDestroyed()) win.webContents.send(CH.WINDOW_FULLSCREEN_CHANGED, on)
  }
  win.on('enter-full-screen', () => send(true))
  win.on('leave-full-screen', () => send(false))
}
