/**
 * The Notes drawer of a workspace (v2.2, E9): NotesBody (the notes list, the
 * editor and the task table) in a RightDrawer. `snaos notes open` (app 2.3.0)
 * asks for a note through `useSidePanels.noteRequest`.
 *
 * App 2.14.0: "Open in a window" moves the workspace's Notes to a window of
 * their own (NotesWindowApp) on the same note and closes the drawer; while
 * that window is open, the Notes button focuses it (sidePanels.ts).
 */
import { useRef } from 'react'
import { AppWindow, NotebookPen } from 'lucide-react'
import type { Workspace } from '@shared/types'
import { useT } from '@/i18n'
import { useSidePanels, closeSidePanel, clearNoteRequest, setSidePanelMaximized } from '@/lib/sidePanels'
import { popOutNotes } from '@/lib/notesWindows'
import { RightDrawer } from '@/components/ui/RightDrawer'
import { Tooltip } from '@/components/ui/Tooltip'
import { NotesBody, type NotesBodyHandle } from './NotesBody'

export default function NotesPanel({ workspace }: { workspace: Workspace }) {
  const t = useT()
  const wsId = workspace.id
  const maximized = useSidePanels((s) => !!s.maximized[wsId])
  // The store's own object: a stable reference until the next ask.
  const request = useSidePanels((s) => (s.noteRequest && s.noteRequest.workspaceId === wsId ? s.noteRequest : null))
  const body = useRef<NotesBodyHandle>(null)

  const popOut = async (): Promise<void> => {
    const handle = body.current
    await handle?.flush()
    popOutNotes(wsId, handle?.openNoteId() ?? undefined)
    closeSidePanel({ refocus: false })
  }

  return (
    <RightDrawer
      id="notes"
      pinScope={wsId}
      title={t('wsnotes.title')}
      icon={<NotebookPen size={15} className="shrink-0 text-accent-violet" />}
      actions={
        <Tooltip label={t('wsnotes.window.popOut')} side="bottom">
          <button
            type="button"
            aria-label={t('wsnotes.window.popOut')}
            onClick={() => void popOut()}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-btn text-text-secondary transition-colors hover:bg-card hover:text-text-primary"
            data-notes-popout
          >
            <AppWindow size={14} />
          </button>
        </Tooltip>
      }
      defaultWidth="clamp(540px, 46%, 980px)"
      maximized={maximized}
      onMaximize={(on) => setSidePanelMaximized(wsId, on)}
      onClose={closeSidePanel}
    >
      <NotesBody workspaceId={wsId} request={request} onRequestTaken={clearNoteRequest} pathAction="insert" handleRef={body} />
    </RightDrawer>
  )
}
