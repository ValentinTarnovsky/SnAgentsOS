/**
 * The state picker of a task row (app 2.13.0): a small popover at the state
 * cell, Notion style. Type to filter; Enter picks the highlighted state, or
 * creates the typed one when no state has that name. "No state" clears the
 * cell and "Edit states" opens the states dialog. Esc or a click outside
 * closes it (the Esc is used up, so the drawer stays open).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, Plus, Settings2 } from 'lucide-react'
import { TASK_NAME_MAX, cleanCell, stateOf, type TaskState } from '@shared/taskNote'
import { useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { TaskDot } from './taskStyle'

interface Props {
  x: number
  y: number
  states: TaskState[]
  /** The cell's value. */
  current: string
  onPick: (name: string) => void
  onCreate: (name: string) => void
  onEditStates: () => void
  onClose: () => void
}

type Item = { kind: 'state'; state: TaskState } | { kind: 'create'; name: string } | { kind: 'clear' } | { kind: 'edit' }

export function TaskStatePicker({ x, y, states, current, onPick, onCreate, onEditStates, onClose }: Props) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const cur = stateOf(current, states)

  const items = useMemo<Item[]>(() => {
    const q = cleanCell(query, TASK_NAME_MAX)
    const key = q.toLowerCase()
    const list: Item[] = states.filter((s) => !key || s.name.toLowerCase().includes(key)).map((state) => ({ kind: 'state', state }))
    if (q && !stateOf(q, states)) list.push({ kind: 'create', name: q })
    list.push({ kind: 'clear' }, { kind: 'edit' })
    return list
  }, [states, query])

  useEffect(() => {
    setActive(0)
  }, [query])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const pad = 8
    const nx = x + r.width + pad > window.innerWidth ? window.innerWidth - r.width - pad : x
    const ny = y + r.height + pad > window.innerHeight ? Math.max(pad, y - r.height - 36) : y
    setPos({ x: Math.max(pad, nx), y: Math.max(pad, ny) })
  }, [x, y])

  const run = (item: Item): void => {
    if (item.kind === 'state') onPick(item.state.name)
    else if (item.kind === 'create') onCreate(item.name)
    else if (item.kind === 'clear') onPick('')
    else onEditStates()
    onClose()
  }

  const onKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const d = e.key === 'ArrowDown' ? 1 : -1
      setActive((a) => (a + d + items.length) % items.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      const item = items[active]
      if (item) run(item)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[60]" onMouseDown={onClose} onContextMenu={(e) => e.preventDefault()}>
      <div
        ref={ref}
        style={{ left: pos.x, top: pos.y }}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKey}
        className="fixed w-56 overflow-hidden rounded-card border border-border bg-card py-1 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.7)]"
        data-task-picker
      >
        <div className="px-2 pb-1 pt-0.5">
          <input
            autoFocus
            value={query}
            maxLength={TASK_NAME_MAX}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('wsnotes.tasks.pickerSearch')}
            aria-label={t('wsnotes.tasks.pickerSearch')}
            className="h-7 w-full rounded-btn border border-border bg-bg-secondary px-2 text-xs text-text-primary outline-none focus:border-accent-violet"
            data-task-picker-search
          />
        </div>
        <div role="listbox" aria-label={t('wsnotes.tasks.colStatus')} className="max-h-64 overflow-y-auto">
          {items.map((item, i) => {
            const base = cn('flex w-full items-center gap-2 px-3 py-1.5 text-left text-[13px] transition-colors', i === active ? 'bg-bg-secondary' : 'hover:bg-bg-secondary')
            if (item.kind === 'state') {
              const on = !!cur && cur.name === item.state.name
              return (
                <button key={`s:${item.state.name}`} type="button" role="option" aria-selected={on} onMouseEnter={() => setActive(i)} onClick={() => run(item)} className={base} data-task-picker-option={item.state.name}>
                  <TaskDot color={item.state.color} />
                  <span className="min-w-0 flex-1 truncate text-text-primary">{item.state.name}</span>
                  {on && <Check size={13} className="shrink-0 text-text-secondary" />}
                </button>
              )
            }
            if (item.kind === 'create')
              return (
                <button key="create" type="button" onMouseEnter={() => setActive(i)} onClick={() => run(item)} className={base} data-task-picker-create>
                  <Plus size={13} className="shrink-0 text-text-secondary" />
                  <span className="min-w-0 flex-1 truncate text-text-primary">{t('wsnotes.tasks.pickerCreate', { name: item.name })}</span>
                </button>
              )
            if (item.kind === 'clear')
              return (
                <button key="clear" type="button" onMouseEnter={() => setActive(i)} onClick={() => run(item)} className={cn(base, 'border-t border-border')} data-task-picker-clear>
                  <TaskDot color={null} />
                  <span className="min-w-0 flex-1 truncate text-text-secondary">{t('wsnotes.tasks.noState')}</span>
                </button>
              )
            return (
              <button key="edit" type="button" onMouseEnter={() => setActive(i)} onClick={() => run(item)} className={base} data-task-picker-edit>
                <Settings2 size={13} className="shrink-0 text-text-secondary" />
                <span className="min-w-0 flex-1 truncate text-text-secondary">{t('wsnotes.tasks.editStates')}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>,
    document.body,
  )
}
