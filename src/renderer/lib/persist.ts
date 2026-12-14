import { CONFIG_VERSION, type ConfigFile } from '@shared/types'
import { type AppState, useAppStore } from './store'
import { withPanesHome } from './paneHome'

function toConfig(state: AppState): ConfigFile {
  return {
    version: CONFIG_VERSION,
    // A console moved to another workspace is saved at home: the move lasts this session only.
    workspaces: withPanesHome(state.workspaces, state.paneHome),
    presets: state.presets,
    settings: { ...state.settings, sidebarCollapsed: state.sidebarCollapsed },
    activeWorkspaceId: state.activeWorkspaceId,
    quickCommands: state.quickCommands,
    keyButtons: state.keyButtons,
    connections: state.connections,
  }
}

/**
 * The store slices that end up in config.json; compared by reference to gate
 * writes (same pattern as remoteSnapshot's relevant()). Transient state such
 * as paneStatus, paneAttention or mountedWorkspaces never triggers a write.
 */
function relevant(s: AppState): unknown[] {
  return [
    s.workspaces,
    s.presets,
    s.settings,
    s.quickCommands,
    s.keyButtons,
    s.connections,
    s.activeWorkspaceId,
    s.sidebarCollapsed,
  ]
}

/** A snapshot of the current config (for export). */
export function snapshotConfig(): ConfigFile {
  return toConfig(useAppStore.getState())
}

/**
 * Recargar ventana (app 2.16.1): the config is saved first (the persistence debounce would lose the last change),
 * then main reloads the window (`app:reload`, manualReload). The consoles keep running and reattach (E4-FR-36):
 * the way out of consoles a GPU crash left blank, where a console's own Redraw cannot help.
 */
export function reloadWindow(): void {
  if (useAppStore.getState().hydrated) window.snApi.config.save(snapshotConfig())
  window.snApi.app.reload()
}

/**
 * Debounced persistence: writes the full config blob whenever a persisted
 * slice changes by reference, but only after hydration (so we never overwrite
 * saved data with the initial empty state). Returns an unsubscribe function.
 */
export function startPersistence(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let prev = relevant(useAppStore.getState())
  return useAppStore.subscribe((state) => {
    if (!state.hydrated) return
    const next = relevant(state)
    if (next.every((v, i) => v === prev[i])) return
    prev = next
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      window.snApi.config.save(toConfig(useAppStore.getState()))
    }, 400)
  })
}
