/**
 * The table view of a task note (app 2.13.0, taskNote.ts): the note's
 * Markdown before the task table, the table itself (TaskGrid), and the
 * Markdown after it. Both drawers use it: the local Notes drawer renders the
 * Markdown with MarkdownDoc, a share guest with SharedMarkdown (links
 * confirmed), through `renderMarkdown`.
 *
 * Every table edit becomes new note text through `onText`. Ctrl+Z / Ctrl+Y
 * (or Ctrl+Shift+Z) undo and redo the table's own edits while the focus is
 * in the view and not in a field; a change from elsewhere (typing in the
 * editor, a reload, an agent's write) starts the history over.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { aroundTable, parseTaskNote, stateOf, withSort, withStates, withStatusColumn, withTable, type TaskState } from '@shared/taskNote'
import { useT } from '@/i18n'
import { TaskGrid, type TaskGridChange } from './TaskGrid'
import { TaskStatesDialog } from './TaskStatesDialog'
import { useDefaultTaskStates } from './useTaskNote'

const UNDO_MAX = 50

interface Props {
  text: string
  /** The open document (its id and load): a new one drops the undo history. */
  docKey: string
  readOnly?: boolean
  onText: (next: string) => void
  renderMarkdown: (text: string) => ReactNode
}

const lf = (s: string): string => s.replace(/\r\n?/g, '\n')

export function TaskNoteView({ text, docKey, readOnly = false, onText, renderMarkdown }: Props) {
  const t = useT()
  const defaults = useDefaultTaskStates()
  const parsed = useMemo(() => parseTaskNote(text, defaults), [text, defaults])
  const table = useMemo(() => (parsed.table ? withStatusColumn(parsed.table, t('wsnotes.tasks.colStatus')) : null), [parsed.table, t])
  const { before, after } = useMemo(() => aroundTable(text, parsed), [text, parsed])
  const [statesOpen, setStatesOpen] = useState(false)
  const textRef = useRef(text)
  textRef.current = text
  const undo = useRef<string[]>([])
  const redo = useRef<string[]>([])
  /** The last text this view wrote ("\n" line breaks: the editor may have normalized it). */
  const own = useRef<string | null>(null)

  useEffect(() => {
    undo.current = []
    redo.current = []
    setStatesOpen(false)
  }, [docKey])
  useEffect(() => {
    if (own.current === null || lf(text) !== own.current) {
      undo.current = []
      redo.current = []
      own.current = null
    }
  }, [text])

  const write = (next: string): void => {
    own.current = lf(next)
    onText(next)
  }

  const emit = (next: string): void => {
    const cur = textRef.current
    if (next === cur || readOnly) return
    undo.current.push(cur)
    if (undo.current.length > UNDO_MAX) undo.current.shift()
    redo.current = []
    write(next)
  }

  const onChange = (c: TaskGridChange): void => {
    let out = textRef.current
    if (c.states) out = withStates(out, c.states)
    if (c.sort !== undefined) out = withSort(out, c.sort)
    if (c.table) out = withTable(out, c.table)
    emit(out)
  }

  const saveStates = (states: TaskState[], renames: Array<[string, string]>): void => {
    setStatesOpen(false)
    emit(withStates(textRef.current, states, renames))
  }

  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of table?.rows ?? []) {
      const key = (stateOf(r[1], parsed.states)?.name ?? r[1]).trim().toLowerCase()
      if (key) m.set(key, (m.get(key) ?? 0) + 1)
    }
    return m
  }, [table, parsed.states])

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (readOnly || !(e.ctrlKey || e.metaKey) || e.altKey) return
    // Keys from a portaled picker, menu or dialog bubble here through React: only the view's own count.
    if (!e.currentTarget.contains(e.target as Node)) return
    const tag = (e.target as HTMLElement).tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    const k = e.key.toLowerCase()
    const isUndo = k === 'z' && !e.shiftKey
    const isRedo = k === 'y' || (k === 'z' && e.shiftKey)
    if (!isUndo && !isRedo) return
    const from = isUndo ? undo.current : redo.current
    const to = isUndo ? redo.current : undo.current
    const prev = from.pop()
    if (prev === undefined) return
    e.preventDefault()
    to.push(textRef.current)
    write(prev)
  }

  return (
    <div className="min-w-0" onKeyDown={onKey} data-task-note>
      {before.trim() && <div className="mb-3">{renderMarkdown(before)}</div>}
      {table ? (
        // A new document (a reload, another note) starts the table over: an edit, picker or dialog open on an old row index ends.
        // Its key must differ from the states dialog's (a sibling): with the same key React lost track of the old
        // table on a switch and left it on screen, live, under the new one (app 2.15.0).
        <TaskGrid key={`grid:${docKey}`} table={table} states={parsed.states} sort={parsed.sort} readOnly={readOnly} onChange={onChange} onEditStates={() => setStatesOpen(true)} />
      ) : (
        <div className="flex flex-col items-start gap-2 rounded-card border border-dashed border-border px-4 py-3 text-xs text-text-secondary" data-task-no-table>
          <p>{t('wsnotes.tasks.noTable')}</p>
          {!readOnly && (
            <button
              type="button"
              onClick={() => emit(withTable(textRef.current, { headers: [t('wsnotes.tasks.colTask'), t('wsnotes.tasks.colStatus')], align: [null, null], rows: [] }))}
              className="flex items-center gap-1.5 rounded-btn border border-border px-2.5 py-1 text-text-primary transition-colors hover:bg-card"
              data-task-add-table
            >
              <Plus size={13} />
              {t('wsnotes.tasks.addTable')}
            </button>
          )}
        </div>
      )}
      {after.trim() && <div className="mt-3">{renderMarkdown(after)}</div>}
      <TaskStatesDialog key={`states:${docKey}`} open={statesOpen} states={parsed.states} counts={counts} onSave={saveStates} onCancel={() => setStatesOpen(false)} />
    </div>
  )
}
