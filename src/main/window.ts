import { join } from 'path'
import { BrowserWindow } from 'electron'
import { BRAND } from '@shared/brand'
import { openExternalSafe } from './openExternal'
import { isPortable, portableExeFile } from './paths'

/** Background of every app window until the renderer paints. */
export const WINDOW_BACKGROUND = '#0b0f19'

/** The web preferences of every app window: the one preload, isolated and sandboxed. */
export function appWebPreferences(): Electron.WebPreferences {
  return {
    preload: join(__dirname, '../preload/index.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: false,
  }
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 860,
    minHeight: 560,
    show: false,
    backgroundColor: WINDOW_BACKGROUND,
    autoHideMenuBar: true,
    // Custom frameless title bar, controls live in the renderer (TitleBar.tsx).
    frame: false,
    title: BRAND.productName,
    webPreferences: appWebPreferences(),
  })

  win.once('ready-to-show', () => win.show())

  applyPortableDetails(win)
  hardenWebContents(win)
  loadRenderer(win)

  return win
}

/**
 * Portable (app 2.4.0): the process runs from a %TEMP% extraction, so a
 * taskbar pin would point there and break on the next launch. These details
 * make the pin (and its relaunch) target the stable portable .exe. Every app
 * window gets them, so a Notes window (app 2.14.0) groups with the main one.
 */
export function applyPortableDetails(win: BrowserWindow): void {
  const portableExe = isPortable() ? portableExeFile() : null
  if (process.platform === 'win32' && portableExe) {
    try {
      win.setAppDetails({
        appId: BRAND.appId,
        appIconPath: portableExe,
        relaunchCommand: `"${portableExe}"`,
        relaunchDisplayName: BRAND.productName,
      })
    } catch (err) {
      console.warn('[window] setAppDetails failed:', err)
    }
  }
}

/**
 * What every app window gets (the main one and the Notes windows, app
 * 2.14.0): external links go to the OS browser, never in-app, and in dev a
 * DevTools toggle.
 */
export function hardenWebContents(win: BrowserWindow): void {
  // The app ships no native menu (see Menu.setApplicationMenu(null) in main),
  // which also drops the default DevTools accelerators. Re-add a DevTools
  // toggle in dev only so debugging still works; production stays locked down.
  if (process.env.ELECTRON_RENDERER_URL) {
    win.webContents.on('before-input-event', (e, input) => {
      if (input.type !== 'keyDown') return
      const key = input.key
      // Ctrl+Shift+Alt+K kills the renderer to exercise the crash recovery
      // (E4-FR-21). Checked first so the combo never reaches DevTools.
      if (input.control && input.shift && input.alt && (key === 'K' || key === 'k')) {
        e.preventDefault()
        win.webContents.forcefullyCrashRenderer()
        return
      }
      const bareF12 = key === 'F12' && !input.control && !input.shift && !input.alt && !input.meta
      if (bareF12 || (input.control && input.shift && !input.alt && (key === 'I' || key === 'i'))) {
        win.webContents.toggleDevTools()
      }
    })
  }

  // Open external links in the OS browser, never in-app. The safe-protocol
  // filter stops stray window.open() calls (e.g. about:blank) from reaching
  // the OS and triggering a "no app for this protocol" prompt.
  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url)
    return { action: 'deny' }
  })
}

/** Loads the renderer page; a Notes window (app 2.14.0) passes its query. */
export function loadRenderer(win: BrowserWindow, query?: Record<string, string>): void {
  const dev = process.env.ELECTRON_RENDERER_URL
  if (dev) {
    if (!query) {
      win.loadURL(dev)
      return
    }
    const url = new URL(dev)
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v)
    win.loadURL(url.toString())
  } else if (query) {
    win.loadFile(join(__dirname, '../renderer/index.html'), { query })
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}
