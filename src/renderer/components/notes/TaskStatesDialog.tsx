/**
 * The states of a task note (app 2.13.0): name, color, order; add and
 * delete. Saving a renamed state renames its cells too. A deleted state's
 * cells keep their text (they show as a neutral pill), and the dialog says
 * how many. At least one state stays; names are unique (case-insensitive).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react'
import { TASK_COLORS, TASK_NAME_MAX, TASK_STATES_MAX, cleanCell, type TaskColor, type TaskState } from '@shared/taskNote'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/Button'
import { Tooltip } from '@/components/ui/Tooltip'
import { TASK_COLOR_LABEL, TASK_DOT } from './taskStyle'

interface Draft {
  key: number
  /** The name it had when the dialog opened; null = added here. */
  was: string | null
  name: string
  color: TaskColor
}

interface Props {
  open: boolean
  states: TaskState[]
  /** Rows per state name (lowercase), for the "keep their text" notice. */
  counts: Map<string, number>
  onSave: (states: TaskState[], renames: Array<[string, string]>) => void
  onCancel: () => void
}

const NEXT_COLOR: TaskColor[] = ['action', 'error', 'blue', 'working', 'done', 'idle']

export function TaskStatesDialog({ open, states, counts, onSave, onCancel }: Props) {
  const t = useT()
  const [draft, setDraft] = useState<Draft[]>([])
  const [seq, setSeq] = useState(0)
  const statesRef = useRef(states)
  statesRef.current = states

  // The draft starts from the states when the dialog opens; a save elsewhere meanwhile does not wipe it.
  useEffect(() => {
    if (!open) return
    const list = statesRef.current
    setDraft(list.map((s, i) => ({ key: i, was: s.name, name: s.name, color: s.color })))
    setSeq(list.length)
  }, [open])

  const names = draft.map((d) => cleanCell(d.name, TASK_NAME_MAX).toLowerCase())
  const dupes = new Set(names.filter((n, i) => n && names.indexOf(n) !== i))
  const valid = draft.length > 0 && names.every((n) => n) && dupes.size === 0
  const orphaned = useMemo(() => {
    const kept = new Set(draft.filter((d) => d.was !== null).map((d) => d.was!.toLowerCase()))
    return states.filter((s) => !kept.has(s.name.toLowerCase())).reduce((n, s) => n + (counts.get(s.name.toLowerCase()) ?? 0), 0)
  }, [draft, states, counts])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onCancel])

  if (!open) return null

  const patch = (key: number, p: Partial<Draft>): void => setDraft((list) => list.map((d) => (d.key === key ? { ...d, ...p } : d)))
  const move = (i: number, d: number): void =>
    setDraft((list) => {
      const j = i + d
      if (j < 0 || j >= list.length) return list
      const next = [...list]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  const add = (): void => {
    if (draft.length >= TASK_STATES_MAX) return
    const used = new Set(draft.map((d) => d.color))
    const color = NEXT_COLOR.find((c) => !used.has(c)) ?? 'idle'
    setDraft((list) => [...list, { key: seq, was: null, name: '', color }])
    setSeq((s) => s + 1)
  }
  const save = (): void => {
    if (!valid) return
    const next = draft.map((d) => ({ name: cleanCell(d.name, TASK_NAME_MAX), color: d.color }))
    const renames = draft.filter((d) => d.was !== null && d.was !== cleanCell(d.name, TASK_NAME_MAX)).map((d) => [d.was!, cleanCell(d.name, TASK_NAME_MAX)] as [string, string])
    onSave(next, renames)
  }

  const small = 'flex h-6 w-6 shrink-0 items-center justify-center rounded-btn text-text-secondary transition-colors hover:bg-bg-secondary hover:text-text-primary disabled:opacity-30 disabled:hover:bg-transparent'

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-black/60" onClick={onCancel} />
      <div role="dialog" aria-modal="true" aria-label={t('wsnotes.tasks.statesTitle')} className="relative z-10 flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-modal border border-border bg-card shadow-[0_20px_48px_-12px_rgba(0,0,0,0.6)]" data-task-states-dialog>
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-3">
          <h2 className="text-sm font-semibold text-text-primary">{t('wsnotes.tasks.statesTitle')}</h2>
          <button type="button" onClick={onCancel} aria-label={t('common.close')} className="text-text-secondary transition-colors hover:text-text-primary">
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-5 py-3">
          {draft.map((d, i) => {
            const clean = cleanCell(d.name, TASK_NAME_MAX).toLowerCase()
            const bad = !clean || dupes.has(clean)
            return (
              <div key={d.key} className="flex items-center gap-1.5" data-task-state-row={i}>
                <div role="radiogroup" aria-label={t('wsnotes.tasks.stateColor')} className="flex shrink-0 items-center gap-0.5">
                  {TASK_COLORS.map((c) => (
                    <Tooltip key={c} label={t(TASK_COLOR_LABEL[c])} side="bottom">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={d.color === c}
                        aria-label={t(TASK_COLOR_LABEL[c])}
                        onClick={() => patch(d.key, { color: c })}
                        className={cn('flex h-5 w-5 items-center justify-center rounded-full', d.color === c ? 'ring-2 ring-text-primary/70' : 'hover:ring-1 hover:ring-border')}
                        data-task-state-color={c}
                      >
                        <span className={cn('h-2.5 w-2.5 rounded-full', TASK_DOT[c])} />
                      </button>
                    </Tooltip>
                  ))}
                </div>
                <input
                  value={d.name}
                  maxLength={TASK_NAME_MAX}
                  autoFocus={d.was === null}
                  onChange={(e) => patch(d.key, { name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      save()
                    }
                  }}
                  placeholder={t('wsnotes.tasks.stateName')}
                  aria-label={t('wsnotes.tasks.stateName')}
                  aria-invalid={bad || undefined}
                  className={cn('h-7 min-w-0 flex-1 rounded-btn border bg-bg-secondary px-2 text-xs text-text-primary outline-none focus:border-accent-violet', bad ? 'border-state-error/70' : 'border-border')}
                  data-task-state-name
                />
                <Tooltip label={t('wsnotes.tasks.moveUp')} side="bottom">
                  <button type="button" aria-label={t('wsnotes.tasks.moveUp')} disabled={i === 0} onClick={() => move(i, -1)} className={small}>
                    <ArrowUp size={13} />
                  </button>
                </Tooltip>
                <Tooltip label={t('wsnotes.tasks.moveDown')} side="bottom">
                  <button type="button" aria-label={t('wsnotes.tasks.moveDown')} disabled={i === draft.length - 1} onClick={() => move(i, 1)} className={small}>
                    <ArrowDown size={13} />
                  </button>
                </Tooltip>
                <Tooltip label={t('wsnotes.tasks.deleteState')} side="bottom">
                  <button type="button" aria-label={t('wsnotes.tasks.deleteState')} disabled={draft.length <= 1} onClick={() => setDraft((list) => list.filter((x) => x.key !== d.key))} className={cn(small, 'hover:text-state-error')} data-task-state-delete>
                    <Trash2 size={13} />
                  </button>
                </Tooltip>
              </div>
            )
          })}
          <button type="button" onClick={add} disabled={draft.length >= TASK_STATES_MAX} className="mt-1 flex items-center gap-1.5 rounded-btn px-2 py-1 text-xs text-text-secondary transition-colors hover:bg-bg-secondary hover:text-text-primary disabled:opacity-40" data-task-state-add>
            <Plus size={13} />
            {t('wsnotes.tasks.addState')}
          </button>
          {dupes.size > 0 && <p className="text-xs text-state-error">{t('wsnotes.tasks.stateDuplicate')}</p>}
          {orphaned > 0 && <p className="text-xs text-text-secondary" data-task-states-orphaned>{t('wsnotes.tasks.stateOrphaned', { count: orphaned })}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t border-border bg-bg-secondary/40 px-5 py-3">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" disabled={!valid} onClick={save} data-task-states-save>
            {t('common.save')}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
