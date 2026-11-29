/**
 * What the local Notes drawer and a share guest's Notes drawer need for task
 * notes (app 2.13.0, taskNote.ts): whether the open note is one, its own
 * Edit / Split / Table mode, the task labels in the UI language, and
 * `applyText`, the one way the table and the task toggle change the text.
 *
 * `applyText` goes through the editor when it is mounted (Split, Edit): only
 * the changed span is dispatched, so the editor shows it at once and its
 * Ctrl+Z undoes it; the editor's own onChange then saves it. Without an
 * editor (the table alone) it calls `onChange` straight.
 */
import { useCallback, useMemo, useRef, useState } from 'react'
import type { EditorView } from '@codemirror/view'
import { DEFAULT_TASK_COLORS, disableTasks, enableTasks, isTaskNote, starterTaskNote, type TaskLabels, type TaskState } from '@shared/taskNote'
import { useT } from '@/i18n'
import { loadTaskNoteMode, saveTaskNoteMode, type NoteMode } from './noteMode'

export interface TaskNoteControls {
  isTask: boolean
  /** The mode of task notes (plain notes keep theirs). */
  taskMode: NoteMode
  setTaskMode: (m: NoteMode) => void
  labels: TaskLabels
  /** For CodeEditor's onView. */
  onView: (v: EditorView | null) => void
  applyText: (next: string) => void
  /** Task mode on or off for the open note. */
  toggleTasks: () => void
  /** The text of a new task note. */
  starter: () => string
}

/** The three default states, in the UI language. */
export function useDefaultTaskStates(): TaskState[] {
  const t = useT()
  return useMemo(
    () => [t('wsnotes.tasks.stateTodo'), t('wsnotes.tasks.stateDoing'), t('wsnotes.tasks.stateDone')].map((name, i) => ({ name, color: DEFAULT_TASK_COLORS[i] })),
    [t],
  )
}

export function useTaskNote(text: string, textRef: { current: string }, onChange: (next: string) => void): TaskNoteControls {
  const t = useT()
  const states = useDefaultTaskStates()
  const [taskMode, setMode] = useState<NoteMode>(loadTaskNoteMode)
  const view = useRef<EditorView | null>(null)
  const changeRef = useRef(onChange)
  changeRef.current = onChange
  const isTask = useMemo(() => isTaskNote(text), [text])
  const labels = useMemo<TaskLabels>(
    () => ({ title: t('wsnotes.tasks.starterTitle'), task: t('wsnotes.tasks.colTask'), status: t('wsnotes.tasks.colStatus'), states }),
    [t, states],
  )

  const onView = useCallback((v: EditorView | null) => {
    view.current = v
  }, [])

  const applyText = useCallback((next: string) => {
    const v = view.current
    if (!v) {
      if (next !== textRef.current) changeRef.current(next)
      return
    }
    // The editor keeps "\n" line breaks: compare and dispatch in its terms.
    const want = next.replace(/\r\n?/g, '\n')
    const cur = v.state.doc.toString()
    if (want === cur) return
    const max = Math.min(cur.length, want.length)
    let a = 0
    while (a < max && cur.charCodeAt(a) === want.charCodeAt(a)) a++
    let b = 0
    while (b < max - a && cur.charCodeAt(cur.length - 1 - b) === want.charCodeAt(want.length - 1 - b)) b++
    v.dispatch({ changes: { from: a, to: cur.length - b, insert: want.slice(a, want.length - b) }, userEvent: 'input.tasks' })
  }, [textRef])

  const toggleTasks = useCallback(() => {
    const cur = textRef.current
    applyText(isTaskNote(cur) ? disableTasks(cur) : enableTasks(cur, labels))
  }, [applyText, labels, textRef])

  const setTaskMode = useCallback((m: NoteMode) => {
    setMode(m)
    saveTaskNoteMode(m)
  }, [])

  const starter = useCallback(() => starterTaskNote(labels), [labels])

  return { isTask, taskMode, setTaskMode, labels, onView, applyText, toggleTasks, starter }
}
