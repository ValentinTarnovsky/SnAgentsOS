/**
 * The root of a Notes window (app 2.14.0): the page main loads with
 * `?view=notes&ws=..` shows one workspace's Notes (NotesBody: the list, the
 * editor, the task table) under its own title bar, so a task table can go
 * full screen or to another monitor.
 *
 * It is not the app: no config writes, no notes prune, no consoles, no phone
 * or update work (main.tsx never loads App here). Main gives it the look, the
 * language and the workspace name, and sends them again on every config save.
 * It has no console to type a path into, so the path button copies it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { parseNotesWindowParams, type NotesWindowContext } from '@shared/notesWindow'
import { useAppStore } from '@/lib/store'
import { applyTheme } from '@/themes'
import { I18nProvider, translate } from '@/i18n'
import { AppErrorBoundary } from '@/components/common/ErrorBoundary'
import { NotificationStack } from '@/components/ui/NotificationStack'
import { NotesBody, type NotesRequest } from './NotesBody'
import { NotesWindowTitleBar } from './NotesWindowTitleBar'
import { noteStorage } from './noteMode'

const LIST_KEY = 'snagentsos.notesWindow.listHidden'

function loadListHidden(): boolean {
  try {
    return noteStorage()?.getItem(LIST_KEY) === '1'
  } catch {
    return false
  }
}

export default function NotesWindowApp() {
  const params = useMemo(() => parseNotesWindowParams(window.location.search), [])
  const hydrated = useAppStore((s) => s.hydrated)
  const theme = useAppStore((s) => s.settings.theme)
  const customColors = useAppStore((s) => s.settings.customColors)
  const language = useAppStore((s) => s.settings.language)
  const [name, setName] = useState<string | null>(null)
  const [listHidden, setListHidden] = useState(loadListHidden)
  const seq = useRef(0)
  const [request, setRequest] = useState<NotesRequest | null>(() => (params?.noteId ? { noteId: params.noteId, seq: ++seq.current } : null))
  const wsId = params?.workspaceId ?? null

  // Main's context: the look, the language and the workspace name (again on every config save).
  useEffect(() => {
    if (!wsId) return
    const api = window.snApi.notesWindow
    let alive = true
    const apply = (ctx: NotesWindowContext | null): void => {
      if (!alive) return
      useAppStore.setState((s) => ({ settings: { ...s.settings, ...(ctx?.settings ?? {}) }, hydrated: true }))
      setName(ctx?.workspace?.name ?? null)
    }
    const off = api.onContextChanged(apply)
    api
      .context(wsId)
      .then(apply)
      .catch(() => apply(null))
    return () => {
      alive = false
      off()
    }
  }, [wsId])

  // Its Notes button or `snaos notes open` in the main window: show that note here.
  useEffect(
    () =>
      window.snApi.notesWindow.onShowNote((noteId) => {
        if (typeof noteId === 'string' && noteId) setRequest({ noteId, seq: ++seq.current })
      }),
    [],
  )

  useEffect(() => {
    applyTheme(theme, customColors)
  }, [theme, customColors])

  // The window and taskbar title.
  useEffect(() => {
    document.title = name ? translate(language, 'wsnotes.window.title', { name }) : translate(language, 'wsnotes.title')
  }, [name, language])

  // F11: full screen on or off.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'F11' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
      e.preventDefault()
      window.snApi.window.toggleFullScreen()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onRequestTaken = useCallback((taken: number) => setRequest((r) => (r?.seq === taken ? null : r)), [])

  const toggleList = (): void => {
    const next = !listHidden
    setListHidden(next)
    try {
      noteStorage()?.setItem(LIST_KEY, next ? '1' : '0')
    } catch {
      /* blocked storage */
    }
  }

  if (!wsId) {
    return <div className="flex h-full w-full items-center justify-center bg-bg-primary p-6 text-xs text-text-secondary" data-notes-window-bad />
  }
  if (!hydrated) return <div className="h-full w-full bg-bg-primary" />

  return (
    <I18nProvider lang={language}>
      <div className="flex h-full w-full flex-col bg-bg-primary text-text-primary" data-notes-window={wsId}>
        <NotesWindowTitleBar name={name} listHidden={listHidden} onToggleList={toggleList} />
        <AppErrorBoundary>
          <div className="flex min-h-0 flex-1">
            <NotesBody workspaceId={wsId} request={request} onRequestTaken={onRequestTaken} listHidden={listHidden} pathAction="copy" />
          </div>
        </AppErrorBoundary>
      </div>
      <NotificationStack />
    </I18nProvider>
  )
}
