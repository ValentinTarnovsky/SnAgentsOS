/**
 * The table of a task note (app 2.13.0), Notion style: one row per task, the
 * task and its state first, then free text columns.
 *
 * - A cell edits in place: a click, Enter, F2 or typing starts; Enter saves,
 *   Tab / Shift+Tab save and go to the next / previous text cell, Esc drops
 *   the edit, leaving the field saves. Arrow keys move between cells.
 * - The state cell opens TaskStatePicker.
 * - A row's grip drags it (the line shows the gap, the order changes on
 *   drop) and opens its menu (also on right click): insert above or below,
 *   move up or down, duplicate, delete. Alt+Up / Alt+Down move the row of the
 *   focused cell (app 2.15.0).
 * - Sort (app 2.15.0, like a Notion view sort): the Sort button or a
 *   column's menu sorts the view by a column; the rule is kept in the note's
 *   marker and the file keeps the manual order. Moving a row while sorted asks
 *   to remove the sort and keep the order on screen as the manual one.
 * - A header opens the column menu: rename, insert left or right, delete.
 *   The task and state columns stay first and are never deleted; deleting a
 *   column with text asks first.
 * - The chips filter by state (moving rows is off while filtered, a new task
 *   takes the filtered state).
 *
 * Every change goes up as a whole new table (taskNote.ts edits); the caller
 * writes it into the note. `readOnly` shows the table without any control.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react'
import { ArrowDown, ArrowDownToLine, ArrowLeftToLine, ArrowRightToLine, ArrowUp, ArrowUpDown, ArrowUpToLine, Copy, GripVertical, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  TASK_HEADER_MAX,
  TASK_STATES_MAX,
  cleanCell,
  deleteColumn,
  deleteRow,
  duplicateRow,
  freshColumnName,
  insertColumn,
  insertRow,
  renameColumn,
  reorderRows,
  setCell,
  sortAfterDelete,
  sortAfterInsert,
  sortedRowOrder,
  stateOf,
  type TaskColor,
  type TaskSort,
  type TaskState,
  type TaskTable,
} from '@shared/taskNote'
import { useLang, useT } from '@/i18n'
import { cn } from '@/lib/cn'
import { ContextMenu, type ContextMenuItem } from '@/components/ui/ContextMenu'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Tooltip } from '@/components/ui/Tooltip'
import { TaskStatePicker } from './TaskStatePicker'
import { TaskDot, TaskStatePill } from './taskStyle'

const ROW_MIME = 'application/x-snagentsos-task-row'
// Column widths (px): the task column takes the rest. Task and state fit the drawer's default width; more columns scroll.
const GRIP_W = 22
const TASK_MIN_W = 140
const STATE_W = 128
const EXTRA_W = 120
const ADD_W = 30

export interface TaskGridChange {
  table?: TaskTable
  states?: TaskState[]
  /** A new view sort (null: the manual order); undefined leaves it. */
  sort?: TaskSort | null
}

interface Props {
  /** At least the task and the state columns. */
  table: TaskTable
  states: TaskState[]
  /** The note's view sort, or null (the manual order). */
  sort?: TaskSort | null
  readOnly?: boolean
  onChange: (change: TaskGridChange) => void
  onEditStates: () => void
}

type Edit = { kind: 'cell'; row: number; col: number } | { kind: 'header'; col: number } | { kind: 'new' }
type Menu = { kind: 'row'; row: number; x: number; y: number } | { kind: 'col'; col: number; x: number; y: number } | { kind: 'sort'; x: number; y: number }

const NEW_STATE_COLORS: TaskColor[] = ['action', 'error', 'blue', 'working', 'done', 'idle']

/** `order` with the item at `from` moved to the gap before position `gap` (0..order.length). */
function placeAt(order: readonly number[], from: number, gap: number): number[] {
  const g = Math.max(0, Math.min(order.length, gap))
  const to = g > from ? g - 1 : g
  const next = [...order]
  const [x] = next.splice(from, 1)
  next.splice(to, 0, x)
  return next
}

export function TaskGrid({ table, states, sort = null, readOnly = false, onChange, onEditStates }: Props) {
  const t = useT()
  const lang = useLang()
  const root = useRef<HTMLDivElement>(null)
  const [edit, setEdit] = useState<Edit | null>(null)
  const [draft, setDraft] = useState('')
  /** One commit per edit: Enter, Tab and Esc end it before the field's blur. */
  const settled = useRef(false)
  /** Bumped by every new edit: the blur of a field that is no longer the edit does nothing. */
  const editSeq = useRef(0)
  /** The cell's value when its edit began: a cell changed meanwhile (an agent wrote the note) is not overwritten. */
  const origin = useRef<string | null>(null)
  const [picker, setPicker] = useState<{ row: number; x: number; y: number } | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [filter, setFilter] = useState<string | null>(null)
  const [confirmCol, setConfirmCol] = useState<number | null>(null)
  const dragFrom = useRef<number | null>(null)
  /** The drop line: a gap between the rows on screen (0..visible.length). */
  const [dropGap, setDropGap] = useState<number | null>(null)
  const [focusKey, setFocusKey] = useState<string | null>(null)
  /** A move made while sorted: the order on screen, waiting for "remove the sort". */
  const [pending, setPending] = useState<{ table: TaskTable; order: number[]; focus: string | null } | null>(null)

  const cols = table.headers.length
  const extras = Math.max(0, cols - 2)
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of table.rows) {
      const s = stateOf(r[1], states)
      if (s) m.set(s.name.toLowerCase(), (m.get(s.name.toLowerCase()) ?? 0) + 1)
    }
    return m
  }, [table.rows, states])
  // A filter on a state that is gone (renamed, deleted) shows all again.
  const activeFilter = filter && states.some((s) => s.name.toLowerCase() === filter) ? filter : null
  // A sort on a column the table no longer has (a raw edit) shows the manual order.
  const activeSort = sort && sort.col < cols ? sort : null
  /** The rows on screen, as row indexes of the table: sorted, then filtered. */
  const visible = useMemo(
    () => sortedRowOrder(table, states, activeSort, lang).filter((i) => !activeFilter || stateOf(table.rows[i][1], states)?.name.toLowerCase() === activeFilter),
    [table, states, activeSort, lang, activeFilter],
  )
  const newState = activeFilter ? (states.find((s) => s.name.toLowerCase() === activeFilter)?.name ?? '') : (states[0]?.name ?? '')
  /** Rows move (drag, menu, Alt+arrows) unless filtered: a sorted table asks to remove the sort first. */
  const canMove = !readOnly && !activeFilter

  useEffect(() => {
    if (!focusKey) return
    root.current?.querySelector<HTMLElement>(`[data-task-cell="${focusKey}"]`)?.focus()
    setFocusKey(null)
  }, [focusKey])

  // Esc with a row or column menu open closes only the menu, not the drawer under it.
  useEffect(() => {
    if (!menu) return
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setMenu(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [menu])

  // An edit whose row or column went away (a raw edit, a reload) ends.
  useEffect(() => {
    if (edit?.kind === 'cell' && (edit.row >= table.rows.length || edit.col >= cols)) setEdit(null)
    if (edit?.kind === 'header' && edit.col >= cols) setEdit(null)
  }, [edit, table.rows.length, cols])

  const emit = (next: TaskTable): void => {
    if (next !== table) onChange({ table: next })
  }

  /** A table change that may also move the sort's column (a column inserted or deleted). */
  const emitWithSort = (next: TaskTable, nextSort: TaskSort | null): void => {
    if (nextSort === sort || (nextSort && sort && nextSort.col === sort.col && nextSort.dir === sort.dir)) emit(next)
    else onChange({ table: next, sort: nextSort })
  }

  const setSort = (next: TaskSort | null): void => {
    if (next === activeSort || (next && activeSort && next.col === activeSort.col && next.dir === activeSort.dir)) return
    onChange({ sort: next })
  }

  /** The rows in the order on screen with one moved: saved now, or after "remove the sort" when sorted. */
  const applyOrder = (order: number[], focus: string | null): void => {
    if (order.every((r, i) => r === visible[i])) return
    if (activeSort) {
      setPending({ table, order, focus })
      return
    }
    emit(reorderRows(table, order))
    if (focus) setFocusKey(focus)
  }

  /** Alt+Up / Alt+Down and the row menu: one place up or down on screen. */
  const moveBy = (row: number, delta: -1 | 1, col: number | null): void => {
    if (!canMove) return
    const pos = visible.indexOf(row)
    const to = pos + delta
    if (pos < 0 || to < 0 || to >= visible.length) return
    // The moved row's index once the order is saved: its place on screen (nothing is filtered).
    applyOrder(placeAt(visible, pos, delta > 0 ? pos + 2 : pos - 1), col === null ? null : `${to}:${col}`)
  }

  /** `fresh`: the value of a row or column inserted in this same event (the table here is still the one before it). */
  const begin = (e: Edit, initial?: string, fresh?: string): void => {
    if (readOnly) return
    settled.current = false
    editSeq.current++
    origin.current = fresh ?? (e.kind === 'cell' ? (table.rows[e.row]?.[e.col] ?? null) : e.kind === 'header' ? (table.headers[e.col] ?? null) : null)
    setEdit(e)
    setDraft(initial ?? (e.kind === 'cell' ? table.rows[e.row]?.[e.col] ?? '' : e.kind === 'header' ? table.headers[e.col] ?? '' : ''))
  }

  /** Saves the open edit (once). */
  const commit = (): void => {
    if (!edit || settled.current) return
    settled.current = true
    if (edit.kind === 'cell') {
      if (table.rows[edit.row]?.[edit.col] === origin.current) emit(setCell(table, edit.row, edit.col, draft))
    } else if (edit.kind === 'header') {
      if (table.headers[edit.col] === origin.current) emit(renameColumn(table, edit.col, draft))
    }
    else if (cleanCell(draft)) emit(insertRow(table, table.rows.length, [draft, newState]))
  }

  const cancel = (): void => {
    settled.current = true
    setEdit(null)
  }

  /** The text cells in order (row by row, the state column skipped). */
  const textCells = useMemo(() => {
    const out: Array<[number, number]> = []
    for (const r of visible) for (let c = 0; c < cols; c++) if (c !== 1) out.push([r, c])
    return out
  }, [visible, cols])

  const onFieldKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.nativeEvent.isComposing) {
      // Esc ends the composition here; it must not reach the drawer and close it.
      if (e.key === 'Escape') e.stopPropagation()
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      const was = edit
      cancel()
      if (was?.kind === 'cell') setFocusKey(`${was.row}:${was.col}`)
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      const was = edit
      commit()
      if (was?.kind === 'new' && cleanCell(draft)) {
        // Quick entry: the next new task right away (Enter on an empty one closes it).
        settled.current = false
        setDraft('')
        return
      }
      setEdit(null)
      if (was?.kind === 'cell') setFocusKey(`${was.row}:${was.col}`)
      return
    }
    if (e.key === 'Tab' && edit?.kind === 'cell') {
      e.preventDefault()
      const at = textCells.findIndex(([r, c]) => r === edit.row && c === edit.col)
      const next = textCells[at + (e.shiftKey ? -1 : 1)]
      commit()
      if (next) {
        settled.current = false
        editSeq.current++
        origin.current = table.rows[next[0]]?.[next[1]] ?? null
        setEdit({ kind: 'cell', row: next[0], col: next[1] })
        setDraft(table.rows[next[0]]?.[next[1]] ?? '')
      } else setEdit(null)
    }
  }

  const onBlur = (seq: number): void => {
    if (seq !== editSeq.current) return
    commit()
    setEdit(null)
  }

  /** Arrow keys, Enter, F2 and typing on a focused cell. */
  const onCellKey = (e: KeyboardEvent<HTMLElement>, row: number, col: number): void => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      moveBy(row, e.key === 'ArrowUp' ? -1 : 1, col)
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const vi = visible.indexOf(row)
    const go = (r: number | undefined, c: number): void => {
      if (r === undefined || c < 0 || c >= cols) return
      e.preventDefault()
      root.current?.querySelector<HTMLElement>(`[data-task-cell="${r}:${c}"]`)?.focus()
    }
    if (e.key === 'ArrowUp') return go(visible[vi - 1], col)
    if (e.key === 'ArrowDown') return go(visible[vi + 1], col)
    if (e.key === 'ArrowLeft') return go(row, col - 1)
    if (e.key === 'ArrowRight') return go(row, col + 1)
    if (readOnly || col === 1) return
    if (e.key === 'F2') {
      e.preventDefault()
      begin({ kind: 'cell', row, col })
    } else if (e.key.length === 1 && e.key !== ' ') {
      e.preventDefault()
      begin({ kind: 'cell', row, col }, e.key)
    }
  }

  const openPicker = (e: MouseEvent<HTMLElement>, row: number): void => {
    if (readOnly) return
    const r = e.currentTarget.getBoundingClientRect()
    setPicker({ row, x: r.left, y: r.bottom + 4 })
  }

  const createState = (row: number, name: string): void => {
    if (states.length >= TASK_STATES_MAX) return
    const used = new Set(states.map((s) => s.color))
    const color = NEW_STATE_COLORS.find((c) => !used.has(c)) ?? 'idle'
    onChange({ states: [...states, { name, color }], table: setCell(table, row, 1, name) })
  }

  const rowMenu = (row: number): ContextMenuItem[] => {
    const pos = visible.indexOf(row)
    const moves: ContextMenuItem[] = canMove
      ? [
          { label: t('wsnotes.tasks.moveUp'), icon: ArrowUp, disabled: pos <= 0, separated: true, onClick: () => moveBy(row, -1, null) },
          { label: t('wsnotes.tasks.moveDown'), icon: ArrowDown, disabled: pos < 0 || pos >= visible.length - 1, onClick: () => moveBy(row, 1, null) },
        ]
      : []
    return [
    {
      label: t('wsnotes.tasks.insertAbove'),
      icon: ArrowUpToLine,
      onClick: () => {
        emit(insertRow(table, row, ['', newState]))
        begin({ kind: 'cell', row, col: 0 }, '', '')
      },
    },
    {
      label: t('wsnotes.tasks.insertBelow'),
      icon: ArrowDownToLine,
      onClick: () => {
        emit(insertRow(table, row + 1, ['', newState]))
        begin({ kind: 'cell', row: row + 1, col: 0 }, '', '')
      },
    },
    ...moves,
    { label: t('wsnotes.tasks.duplicate'), icon: Copy, separated: moves.length > 0, onClick: () => emit(duplicateRow(table, row)) },
    { label: t('wsnotes.tasks.deleteTask'), icon: Trash2, danger: true, separated: true, onClick: () => emit(deleteRow(table, row)) },
    ]
  }

  const addColumn = (at: number): void => {
    const name = freshColumnName(table, t('wsnotes.tasks.newColumn'))
    const col = Math.max(2, Math.min(cols, at))
    emitWithSort(insertColumn(table, at, name), sortAfterInsert(sort, col))
    begin({ kind: 'header', col }, name, name)
  }

  const removeColumn = (col: number): void => {
    if (table.rows.some((r) => r[col]?.trim())) setConfirmCol(col)
    else emitWithSort(deleteColumn(table, col), sortAfterDelete(sort, col))
  }

  const colMenu = (col: number): ContextMenuItem[] => {
    const items: ContextMenuItem[] = [
      { label: t('wsnotes.tasks.renameColumn'), icon: Pencil, onClick: () => begin({ kind: 'header', col }) },
      { label: t('wsnotes.tasks.sortColAsc'), icon: ArrowUp, separated: true, onClick: () => setSort({ col, dir: 'asc' }) },
      { label: t('wsnotes.tasks.sortColDesc'), icon: ArrowDown, onClick: () => setSort({ col, dir: 'desc' }) },
    ]
    if (activeSort?.col === col) items.push({ label: t('wsnotes.tasks.sortClear'), icon: X, onClick: () => setSort(null) })
    // The insert items start a group: "Insert left" when there is one (text columns), else "Insert right".
    if (col >= 2) items.push({ label: t('wsnotes.tasks.insertLeft'), icon: ArrowLeftToLine, separated: true, onClick: () => addColumn(col) })
    if (col >= 1) items.push({ label: t('wsnotes.tasks.insertRight'), icon: ArrowRightToLine, separated: col < 2, onClick: () => addColumn(col + 1) })
    if (col >= 2) items.push({ label: t('wsnotes.tasks.deleteColumn'), icon: Trash2, danger: true, separated: true, onClick: () => removeColumn(col) })
    return items
  }

  // --- drag a row -----------------------------------------------------------
  const onDragStart = (e: DragEvent<HTMLElement>, row: number): void => {
    if (!canMove) return
    dragFrom.current = row
    e.dataTransfer.setData(ROW_MIME, String(row))
    e.dataTransfer.effectAllowed = 'move'
    const tr = e.currentTarget.closest('tr')
    if (tr) e.dataTransfer.setDragImage(tr, 12, 12)
  }
  /** `pos`: the row's place on screen; the gap is above or below it. */
  const onDragOver = (e: DragEvent<HTMLTableRowElement>, pos: number): void => {
    if (dragFrom.current === null) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const r = e.currentTarget.getBoundingClientRect()
    const gap = e.clientY < r.top + r.height / 2 ? pos : pos + 1
    if (gap !== dropGap) setDropGap(gap)
  }
  const endDrag = (): void => {
    dragFrom.current = null
    setDropGap(null)
  }
  const onDrop = (e: DragEvent<HTMLElement>): void => {
    const from = dragFrom.current
    if (from === null) return
    e.preventDefault()
    const pos = visible.indexOf(from)
    if (dropGap !== null && pos >= 0) applyOrder(placeAt(visible, pos, dropGap), null)
    endDrag()
  }

  const field = (label: string) => {
    const seq = editSeq.current
    return (
    <input
      autoFocus
      value={draft}
      maxLength={edit?.kind === 'header' ? TASK_HEADER_MAX : undefined}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={onFieldKey}
      onBlur={() => onBlur(seq)}
      aria-label={label}
      className="h-full min-h-[30px] w-full rounded-[4px] bg-bg-secondary px-2 py-1 text-[13px] text-text-primary outline-none ring-1 ring-accent-violet"
      data-task-input
    />
    )
  }

  const minWidth = GRIP_W + TASK_MIN_W + STATE_W + extras * EXTRA_W + ADD_W
  const sortName = activeSort ? table.headers[activeSort.col] || (activeSort.col === 0 ? t('wsnotes.tasks.colTask') : activeSort.col === 1 ? t('wsnotes.tasks.colStatus') : '') : ''
  const SortDir = activeSort?.dir === 'desc' ? ArrowDown : ArrowUp

  const sortMenu = (): ContextMenuItem[] => [
    { label: t('wsnotes.tasks.sortManual'), checked: !activeSort, onClick: () => setSort(null) },
    ...table.headers.map((h, c) => ({
      label: h || (c === 0 ? t('wsnotes.tasks.colTask') : c === 1 ? t('wsnotes.tasks.colStatus') : t('wsnotes.tasks.newColumn', { n: c + 1 })),
      checked: activeSort?.col === c,
      separated: c === 0,
      onClick: () => setSort({ col: c, dir: activeSort?.dir ?? 'asc' }),
    })),
    { label: t('wsnotes.tasks.sortAsc'), checked: activeSort?.dir === 'asc', disabled: !activeSort, separated: true, onClick: () => activeSort && setSort({ col: activeSort.col, dir: 'asc' }) },
    { label: t('wsnotes.tasks.sortDesc'), checked: activeSort?.dir === 'desc', disabled: !activeSort, onClick: () => activeSort && setSort({ col: activeSort.col, dir: 'desc' }) },
  ]

  return (
    <div ref={root} className="min-w-0" data-task-grid data-task-readonly={readOnly ? 'true' : 'false'}>
      <div className="mb-2 flex flex-wrap items-center gap-1" role="group" aria-label={t('wsnotes.tasks.filter')}>
        <button
          type="button"
          aria-pressed={!activeFilter}
          onClick={() => setFilter(null)}
          className={cn('rounded-full border px-2.5 py-0.5 text-[12px] transition-colors', !activeFilter ? 'border-accent-violet/50 bg-accent-violet/15 text-text-primary' : 'border-border text-text-secondary hover:bg-card hover:text-text-primary')}
          data-task-filter="all"
        >
          {t('wsnotes.tasks.filterAll', { count: table.rows.length })}
        </button>
        {states.map((s) => {
          const key = s.name.toLowerCase()
          const on = activeFilter === key
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(on ? null : key)}
              className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] transition-colors', on ? 'border-accent-violet/50 bg-accent-violet/15 text-text-primary' : 'border-border text-text-secondary hover:bg-card hover:text-text-primary')}
              data-task-filter={s.name}
            >
              <TaskDot color={s.color} />
              {s.name}
              <span className="tabular-nums text-text-secondary">{counts.get(key) ?? 0}</span>
            </button>
          )
        })}
        <div className="ml-auto flex items-center">
          {readOnly ? (
            activeSort && (
              <span className="flex items-center gap-1 px-1 text-[12px] text-text-secondary" data-task-sort={`${activeSort.col}:${activeSort.dir}`}>
                <ArrowUpDown size={12} />
                {sortName}
                <SortDir size={11} />
              </span>
            )
          ) : (
            <>
              <button
                type="button"
                aria-haspopup="menu"
                aria-label={activeSort ? t('wsnotes.tasks.sortBy', { name: sortName }) : t('wsnotes.tasks.sort')}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect()
                  setMenu({ kind: 'sort', x: r.left, y: r.bottom + 4 })
                }}
                className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] transition-colors', activeSort ? 'border-accent-violet/50 bg-accent-violet/15 text-text-primary' : 'border-border text-text-secondary hover:bg-card hover:text-text-primary')}
                data-task-sort={activeSort ? `${activeSort.col}:${activeSort.dir}` : 'manual'}
              >
                <ArrowUpDown size={12} />
                {activeSort ? sortName : t('wsnotes.tasks.sort')}
                {activeSort && <SortDir size={11} />}
              </button>
              {activeSort && (
                <Tooltip label={t('wsnotes.tasks.sortClear')} side="bottom">
                  <button type="button" aria-label={t('wsnotes.tasks.sortClear')} onClick={() => setSort(null)} className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-card hover:text-text-primary" data-task-sort-clear>
                    <X size={12} />
                  </button>
                </Tooltip>
              )}
            </>
          )}
        </div>
      </div>
      <div className="max-w-full overflow-x-auto rounded-card border border-border">
        <table className="w-full table-fixed border-collapse text-[13px]" style={{ minWidth }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropGap(null) }}>
          <colgroup>
            <col style={{ width: GRIP_W }} />
            <col />
            <col style={{ width: STATE_W }} />
            {Array.from({ length: extras }, (_, i) => (
              <col key={i} style={{ width: EXTRA_W }} />
            ))}
            <col style={{ width: ADD_W }} />
          </colgroup>
          <thead>
            <tr className="bg-bg-secondary/60">
              <th aria-hidden />
              {table.headers.map((h, c) => (
                <th
                  key={c}
                  scope="col"
                  aria-sort={activeSort?.col === c ? (activeSort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                  className={cn('p-0 text-left text-[12px] font-medium text-text-secondary', c > 0 && 'border-l border-border')}
                  data-task-col={c}
                >
                  {edit?.kind === 'header' && edit.col === c ? (
                    <div className="p-0.5">{field(t('wsnotes.tasks.renameColumn'))}</div>
                  ) : readOnly ? (
                    <div className="flex items-center gap-1 px-2 py-1.5">
                      <span className="min-w-0 truncate">{h || ' '}</span>
                      {activeSort?.col === c && <SortDir size={11} className="shrink-0 text-accent-violet" aria-hidden />}
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        const r = e.currentTarget.getBoundingClientRect()
                        setMenu({ kind: 'col', col: c, x: r.left, y: r.bottom + 2 })
                      }}
                      onDoubleClick={() => begin({ kind: 'header', col: c })}
                      aria-haspopup="menu"
                      className="flex w-full items-center gap-1 px-2 py-1.5 text-left transition-colors hover:bg-card hover:text-text-primary"
                      data-task-col-button={c}
                    >
                      <span className="min-w-0 truncate">{h || ' '}</span>
                      {activeSort?.col === c && <SortDir size={11} className="shrink-0 text-accent-violet" aria-hidden />}
                    </button>
                  )}
                </th>
              ))}
              <th className="border-l border-border p-0">
                {!readOnly && (
                  <Tooltip label={t('wsnotes.tasks.addColumn')} side="bottom">
                    <button type="button" aria-label={t('wsnotes.tasks.addColumn')} onClick={() => addColumn(cols)} className="flex h-full w-full items-center justify-center py-1.5 text-text-secondary transition-colors hover:bg-card hover:text-text-primary" data-task-col-add>
                      <Plus size={13} />
                    </button>
                  </Tooltip>
                )}
              </th>
            </tr>
          </thead>
          <tbody onDrop={onDrop} onDragOver={(e) => dragFrom.current !== null && e.preventDefault()}>
            {visible.map((ri, vi) => {
              const row = table.rows[ri]
              const st = stateOf(row[1], states)
              const gapLine = dropGap === vi ? '[&>td]:shadow-[inset_0_2px_0_0_var(--color-accent-violet)]' : dropGap === visible.length && vi === visible.length - 1 ? '[&>td]:shadow-[inset_0_-2px_0_0_var(--color-accent-violet)]' : ''
              return (
                <tr
                  key={ri}
                  className={cn('group border-t border-border', gapLine)}
                  onDragOver={(e) => onDragOver(e, vi)}
                  onContextMenu={(e) => {
                    if (readOnly || edit) return
                    e.preventDefault()
                    setMenu({ kind: 'row', row: ri, x: e.clientX, y: e.clientY })
                  }}
                  data-task-row={ri}
                >
                  <td className="p-0 align-top">
                    {!readOnly && (
                      <button
                        type="button"
                        draggable={canMove}
                        onDragStart={(e) => onDragStart(e, ri)}
                        onDragEnd={endDrag}
                        onClick={(e) => {
                          const r = e.currentTarget.getBoundingClientRect()
                          setMenu({ kind: 'row', row: ri, x: r.right, y: r.top })
                        }}
                        aria-label={t('wsnotes.tasks.rowMenu')}
                        aria-haspopup="menu"
                        className={cn('flex h-[30px] w-full items-center justify-center text-text-secondary opacity-30 transition-opacity hover:text-text-primary focus-visible:opacity-100 group-hover:opacity-100', canMove ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer')}
                        data-task-grip={ri}
                      >
                        <GripVertical size={13} />
                      </button>
                    )}
                  </td>
                  {row.map((cell, c) => {
                    const editing = edit?.kind === 'cell' && edit.row === ri && edit.col === c
                    const tdCls = cn('p-0 align-top', c > 0 && 'border-l border-border')
                    if (c === 1)
                      return (
                        <td key={c} className={tdCls}>
                          <button
                            type="button"
                            disabled={readOnly}
                            onClick={(e) => openPicker(e, ri)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ' || e.key === 'F2') return
                              onCellKey(e, ri, c)
                            }}
                            aria-haspopup="listbox"
                            aria-label={st ? `${table.headers[1]}: ${st.name}` : cell ? `${table.headers[1]}: ${cell}` : t('wsnotes.tasks.noState')}
                            className="flex min-h-[30px] w-full items-center px-2 py-1 text-left outline-none transition-colors focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent-violet enabled:hover:bg-card disabled:cursor-default"
                            data-task-cell={`${ri}:${c}`}
                            data-task-state={ri}
                          >
                            {cell ? <TaskStatePill value={cell} state={st} /> : null}
                          </button>
                        </td>
                      )
                    return (
                      <td key={c} className={tdCls}>
                        {editing ? (
                          field(table.headers[c] || t('wsnotes.tasks.colTask'))
                        ) : (
                          <div
                            role={readOnly ? undefined : 'button'}
                            tabIndex={0}
                            onClick={() => begin({ kind: 'cell', row: ri, col: c })}
                            onKeyDown={(e) => {
                              if (!readOnly && e.key === 'Enter') {
                                e.preventDefault()
                                begin({ kind: 'cell', row: ri, col: c })
                                return
                              }
                              onCellKey(e, ri, c)
                            }}
                            className={cn('min-h-[30px] whitespace-pre-wrap break-words px-2 py-1.5 leading-[18px] outline-none [overflow-wrap:anywhere] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent-violet', c === 0 ? 'text-text-primary' : 'text-text-primary/90', !readOnly && 'cursor-text hover:bg-card')}
                            data-task-cell={`${ri}:${c}`}
                          >
                            {cell}
                          </div>
                        )}
                      </td>
                    )
                  })}
                  <td className="border-l border-border p-0" />
                </tr>
              )
            })}
            {visible.length === 0 && (
              <tr className="border-t border-border">
                <td />
                <td colSpan={cols + 1} className="px-2 py-3 text-xs text-text-secondary" data-task-empty>
                  {activeFilter ? t('wsnotes.tasks.noneInFilter') : t('wsnotes.tasks.empty')}
                </td>
              </tr>
            )}
            {!readOnly && (
              <tr className="border-t border-border">
                <td />
                <td colSpan={cols + 1} className="p-0">
                  {edit?.kind === 'new' ? (
                    <div className="flex items-center gap-2 py-0.5 pr-2">
                      <div className="min-w-0 flex-1">{field(t('wsnotes.tasks.newTask'))}</div>
                      {newState && <TaskStatePill value={newState} state={stateOf(newState, states)} />}
                    </div>
                  ) : (
                    <button type="button" onClick={() => begin({ kind: 'new' })} className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-[13px] text-text-secondary transition-colors hover:bg-card hover:text-text-primary" data-task-new>
                      <Plus size={13} />
                      {t('wsnotes.tasks.newTask')}
                    </button>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {picker && table.rows[picker.row] && (
        <TaskStatePicker
          x={picker.x}
          y={picker.y}
          states={states}
          current={table.rows[picker.row][1]}
          onPick={(name) => emit(setCell(table, picker.row, 1, name))}
          onCreate={(name) => createState(picker.row, name)}
          onEditStates={onEditStates}
          onClose={() => {
            const row = picker.row
            setPicker(null)
            setFocusKey(`${row}:1`)
          }}
        />
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label={menu.kind === 'row' ? t('wsnotes.tasks.rowMenu') : menu.kind === 'col' ? t('wsnotes.tasks.colMenu') : t('wsnotes.tasks.sort')}
          items={menu.kind === 'row' ? rowMenu(menu.row) : menu.kind === 'col' ? colMenu(menu.col) : sortMenu()}
          onClose={() => setMenu(null)}
        />
      )}
      <ConfirmDialog
        open={confirmCol !== null}
        title={t('wsnotes.tasks.deleteColumnTitle')}
        message={t('wsnotes.tasks.deleteColumnBody', { name: confirmCol !== null ? table.headers[confirmCol] ?? '' : '' })}
        confirmLabel={t('wsnotes.tasks.deleteColumn')}
        cancelLabel={t('common.cancel')}
        danger
        onConfirm={() => {
          if (confirmCol !== null) emitWithSort(deleteColumn(table, confirmCol), sortAfterDelete(sort, confirmCol))
          setConfirmCol(null)
        }}
        onCancel={() => setConfirmCol(null)}
      />
      <ConfirmDialog
        open={pending !== null}
        title={t('wsnotes.tasks.removeSortTitle')}
        message={t('wsnotes.tasks.removeSortBody', { name: sortName })}
        confirmLabel={t('wsnotes.tasks.removeSortConfirm')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          const p = pending
          setPending(null)
          // The note changed meanwhile (an agent, the editor): that order no longer fits the rows.
          if (!p || (p.table !== table && JSON.stringify(p.table.rows) !== JSON.stringify(table.rows))) return
          // One change, one Ctrl+Z: the order on screen becomes the file's, and the sort goes.
          onChange({ table: reorderRows(table, p.order), sort: null })
          if (p.focus) setFocusKey(p.focus)
        }}
        onCancel={() => setPending(null)}
      />
    </div>
  )
}
