/**
 * The title bar of a Notes window (app 2.14.0): a drag region with the
 * workspace's name, then (no-drag) the notes list toggle, the "always on top"
 * pin, full screen (also F11) and the window controls. Pin and full screen act
 * on this window only; main keeps the pin for the next time it opens.
 */
import { useEffect, useState } from 'react'
import { Expand, NotebookPen, PanelLeftClose, PanelLeftOpen, Pin, PinOff, Shrink } from 'lucide-react'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { Tooltip } from '@/components/ui/Tooltip'
import { WindowControls } from '@/components/titlebar/WindowControls'

interface Props {
  /** The workspace's name; null while unknown (the title is plain "Notes"). */
  name: string | null
  listHidden: boolean
  onToggleList: () => void
}

export function NotesWindowTitleBar({ name, listHidden, onToggleList }: Props) {
  const t = useT()
  const [onTop, setOnTop] = useState(false)
  const [fullScreen, setFullScreen] = useState(false)

  useEffect(() => {
    const w = window.snApi.window
    w.isAlwaysOnTop()
      .then(setOnTop)
      .catch(() => undefined)
    w.isFullScreen()
      .then(setFullScreen)
      .catch(() => undefined)
    return w.onFullScreenChange(setFullScreen)
  }, [])

  const togglePin = (): void => {
    const next = !onTop
    setOnTop(next)
    window.snApi.window.setAlwaysOnTop(next)
  }

  const tool = (on: boolean) =>
    cn('flex w-9 items-center justify-center transition-colors', on ? 'bg-accent-violet/20 text-text-primary' : 'text-text-secondary hover:bg-card hover:text-text-primary')
  const listLabel = listHidden ? t('wsnotes.window.showList') : t('wsnotes.window.hideList')
  const pinLabel = onTop ? t('wsnotes.window.unpin') : t('wsnotes.window.pin')
  const fullLabel = fullScreen ? t('wsnotes.window.exitFullScreen') : t('wsnotes.window.fullScreen')

  return (
    <div className="app-drag flex h-9 shrink-0 select-none items-center justify-between border-b border-border bg-bg-secondary pl-3" data-notes-window-titlebar>
      <div className="flex min-w-0 items-center gap-2">
        <NotebookPen size={14} className="shrink-0 text-accent-violet" />
        <span className="truncate text-xs font-medium text-text-primary" data-notes-window-title>
          {name ? t('wsnotes.window.title', { name }) : t('wsnotes.title')}
        </span>
      </div>
      <div className="app-no-drag flex h-full items-stretch">
        <Tooltip label={listLabel} side="bottom">
          <button type="button" aria-label={listLabel} aria-pressed={!listHidden} onClick={onToggleList} className={tool(false)} data-notes-window-list>
            {listHidden ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
          </button>
        </Tooltip>
        <Tooltip label={pinLabel} side="bottom">
          <button type="button" aria-label={pinLabel} aria-pressed={onTop} onClick={togglePin} className={tool(onTop)} data-notes-window-pin={onTop ? 'on' : 'off'}>
            {onTop ? <PinOff size={14} /> : <Pin size={14} />}
          </button>
        </Tooltip>
        <Tooltip label={fullLabel} side="bottom">
          <button type="button" aria-label={fullLabel} aria-pressed={fullScreen} onClick={() => window.snApi.window.toggleFullScreen()} className={tool(fullScreen)} data-notes-window-fullscreen={fullScreen ? 'on' : 'off'}>
            {fullScreen ? <Shrink size={14} /> : <Expand size={14} />}
          </button>
        </Tooltip>
        <span className="mx-1 my-2 w-px bg-border" />
        <WindowControls />
      </div>
    </div>
  )
}
