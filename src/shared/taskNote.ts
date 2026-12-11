/**
 * Task notes (app 2.13.0, E9 task mode): a workspace note shown as a table of
 * tasks with a state each, like a Notion table. It stays a plain `.md` file
 * (ws-notes.ts), so the CLI, the phone, a share guest and an agent with the
 * note's path read and edit it as text:
 *
 *   <!-- snagentsos:tasks {"states":[["To do","idle"],["Done","done"]]} -->
 *   # Tasks
 *
 *   | Task | Status |
 *   | --- | --- |
 *   | Write the docs | To do |
 *
 * The marker is the first non-blank line; it holds the state list (name and
 * color token) and, since app 2.15.0, an optional view sort
 * (`"sort":[col,"asc"|"desc"]`, TaskSort). The task table is the first GFM table after it, outside code
 * fences: column 0 is the task, column 1 its state, the rest are free text
 * columns. Edits rewrite only the marker line and the table's lines; the
 * rest of the note keeps its bytes and its line endings. Task mode off keeps
 * the marker dormant (`snagentsos:tasks-off`), so turning it on again brings
 * the same states back; both forms are hidden in the Markdown views.
 *
 * Pure: no Node, no DOM (renderer, main and the tests use it).
 */

/** The colors a state can take: the app's state tokens and accent-blue (STYLEGUIDE 8 and 9). An unknown one reads as idle. */
export const TASK_COLORS = ['idle', 'working', 'action', 'done', 'error', 'blue'] as const
export type TaskColor = (typeof TASK_COLORS)[number]

export interface TaskState {
  name: string
  color: TaskColor
}

export type TaskAlign = 'left' | 'center' | 'right' | null

export interface TaskTable {
  headers: string[]
  align: TaskAlign[]
  /** Every row has headers.length cells. */
  rows: string[][]
}

export interface TextRange {
  from: number
  to: number
}

/**
 * How the table view sorts its rows (app 2.15.0), like a Notion view sort: a
 * view rule kept in the marker (`"sort":[col,"asc"|"desc"]`). The file keeps
 * the manual order; an older app ignores the field.
 */
export interface TaskSort {
  col: number
  dir: 'asc' | 'desc'
}

export interface ParsedTaskNote {
  /** The marker is there: the note shows as a task table. */
  tasks: boolean
  /** The marker's states (active or dormant), else the fallback. */
  states: TaskState[]
  /** The marker's sort (active or dormant), or null: the manual order. */
  sort: TaskSort | null
  /** The marker line, its line break included. */
  marker: TextRange | null
  /** The dormant marker line (task mode off), its line break included. */
  dormant: TextRange | null
  table: TaskTable | null
  /** The table's lines, without the line break after the last one. */
  tableRange: TextRange | null
}

/** Longest state name and column name kept. */
export const TASK_NAME_MAX = 40
export const TASK_HEADER_MAX = 60
/** Most states a note keeps. */
export const TASK_STATES_MAX = 24

/** The colors of the three default states (to do, in progress, done). */
export const DEFAULT_TASK_COLORS: readonly TaskColor[] = ['idle', 'working', 'done']

/** The marker; group 1 is "-off" for a dormant one, group 2 its JSON. */
const MARKER_RE = /^\s*<!--\s*snagentsos:tasks(-off)?(?:\s+([\s\S]*?))?\s*-->\s*$/
const DELIM_CELL_RE = /^:?-+:?$/
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/
/** A line that starts another block and so ends a table's body (as marked does). */
const BLOCK_START_RE = /^ {0,3}(?:#{1,6}(?:\s|$)|>|`{3}|~{3}|[-*+]\s|\d{1,9}[.)]\s|<|(?:[-*_][ \t]*){3,}$)/

interface Line {
  text: string
  /** Offset of the first character. */
  from: number
  /** Offset after the last character, before the line break. */
  to: number
  /** Offset after the line break (= to at the end of the text). */
  next: number
}

function splitLines(text: string): Line[] {
  const out: Line[] = []
  let i = 0
  for (;;) {
    const nl = text.indexOf('\n', i)
    const end = nl === -1 ? text.length : nl
    const to = end > i && text.charCodeAt(end - 1) === 13 ? end - 1 : end
    out.push({ text: text.slice(i, to), from: i, to, next: nl === -1 ? end : nl + 1 })
    if (nl === -1) return out
    i = nl + 1
  }
}

/** The note's line break: CRLF when it already uses it. */
export function eolOf(text: string): string {
  return text.includes('\r\n') ? '\r\n' : '\n'
}

function escapedAt(s: string, i: number): boolean {
  let n = 0
  for (let j = i - 1; j >= 0 && s.charCodeAt(j) === 92; j--) n++
  return n % 2 === 1
}

/** The cells of a table line, split on unescaped pipes (marked's rule), trimmed, `\|` read as `|`. */
export function splitCells(line: string): string[] {
  let s = line.trim()
  if (s.startsWith('|')) s = s.slice(1)
  if (s.endsWith('|') && !escapedAt(s, s.length - 1)) s = s.slice(0, -1)
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (ch === '|' && !escapedAt(s, i)) {
      cells.push(cur)
      cur = ''
    } else cur += ch
  }
  cells.push(cur)
  return cells.map((c) => c.trim().replace(/\\\|/g, '|'))
}

/**
 * A cell value as table text: one line, trimmed, every pipe escaped. A pipe
 * the value already escapes (an odd run of backslashes before it, `\|`)
 * stays as typed: it reads back as `|`, which renders the same.
 */
export function escapeCell(value: string): string {
  return value
    .replace(/\r?\n|\r/g, ' ')
    .trim()
    .replace(/(\\*)\|/g, (_m, bs: string) => (bs.length % 2 === 0 ? `${bs}\\|` : `${bs}|`))
}

/** A value for a header or a cell: one line, trimmed, clipped. */
export function cleanCell(value: string, max = Infinity): string {
  const one = value.replace(/\r?\n|\r/g, ' ').replace(/\s+/g, ' ').trim()
  return one.length > max ? one.slice(0, max).trimEnd() : one
}

function alignOf(cell: string): TaskAlign {
  const l = cell.startsWith(':')
  const r = cell.endsWith(':')
  return l && r ? 'center' : r ? 'right' : l ? 'left' : null
}

function delimOf(a: TaskAlign): string {
  return a === 'center' ? ':---:' : a === 'right' ? '---:' : a === 'left' ? ':---' : '---'
}

/** The table as GFM lines (no padding, `| a | b |`). */
export function serializeTable(table: TaskTable, eol = '\n'): string {
  const row = (cells: string[]): string => `|${cells.map((c) => (c ? ` ${escapeCell(c)} ` : ' ')).join('|')}|`
  const n = table.headers.length
  const lines = [row(table.headers), `|${Array.from({ length: n }, (_, i) => ` ${delimOf(table.align[i] ?? null)} `).join('|')}|`]
  for (const r of table.rows) lines.push(row(Array.from({ length: n }, (_, i) => r[i] ?? '')))
  return lines.join(eol)
}

function isDelimiter(line: string): boolean {
  if (!/[:|]/.test(line) || !line.includes('-')) return false
  const cells = splitCells(line)
  return cells.length > 0 && cells.every((c) => DELIM_CELL_RE.test(c))
}

function leadingSpaces(s: string): number {
  let n = 0
  while (n < s.length && s[n] === ' ') n++
  return n
}

/** The first GFM table at or after line `start`, outside code fences. */
function findTable(lines: Line[], start: number): { table: TaskTable; first: number; last: number } | null {
  let fence: { ch: string; len: number } | null = null
  for (let i = start; i < lines.length; i++) {
    const text = lines[i].text
    let f = FENCE_RE.exec(text)
    if (f && f[1][0] === '`' && text.slice(text.indexOf(f[1]) + f[1].length).includes('`')) f = null
    if (fence) {
      if (f && f[1][0] === fence.ch && f[1].length >= fence.len && text.trim() === f[1]) fence = null
      continue
    }
    if (f) {
      fence = { ch: f[1][0], len: f[1].length }
      continue
    }
    if (i + 1 >= lines.length || !text.trim() || leadingSpaces(text) > 3) continue
    const delim = lines[i + 1].text
    if (leadingSpaces(delim) > 3 || !isDelimiter(delim)) continue
    const headers = splitCells(text)
    const aligns = splitCells(delim)
    if (headers.length !== aligns.length) continue
    const body: string[][] = []
    let last = i + 1
    for (let j = i + 2; j < lines.length; j++) {
      const line = lines[j].text
      if (!line.trim() || BLOCK_START_RE.test(line)) break
      body.push(splitCells(line))
      last = j
    }
    // A row with text past the header (GFM hides it) widens the table, so a rewrite never drops it.
    let n = headers.length
    for (const cells of body) for (let k = cells.length - 1; k >= n; k--) if (cells[k]) n = k + 1
    const align = aligns.map(alignOf)
    while (headers.length < n) {
      headers.push('')
      align.push(null)
    }
    const rows = body.map((cells) => Array.from({ length: n }, (_, k) => cells[k] ?? ''))
    return { table: { headers, align, rows }, first: i, last }
  }
  return null
}

function firstContentLine(lines: Line[]): number {
  for (let i = 0; i < lines.length; i++) if (lines[i].text.trim()) return i
  return -1
}

function asColor(v: unknown): TaskColor {
  return typeof v === 'string' && (TASK_COLORS as readonly string[]).includes(v) ? (v as TaskColor) : 'idle'
}

/** A clean state list: named, one line, clipped, no repeated names (case-insensitive), capped. */
export function cleanStates(list: readonly TaskState[]): TaskState[] {
  const seen = new Set<string>()
  const out: TaskState[] = []
  for (const s of list) {
    const name = cleanCell(s.name, TASK_NAME_MAX)
    const key = name.toLowerCase()
    if (!name || seen.has(key)) continue
    seen.add(key)
    out.push({ name, color: asColor(s.color) })
    if (out.length >= TASK_STATES_MAX) break
  }
  return out
}

function markerStates(payload: string | undefined): TaskState[] | null {
  if (!payload) return null
  try {
    const data = JSON.parse(payload) as { states?: unknown }
    if (!data || !Array.isArray(data.states)) return null
    const list: TaskState[] = []
    for (const s of data.states) {
      if (Array.isArray(s) && typeof s[0] === 'string') list.push({ name: s[0], color: asColor(s[1]) })
    }
    const clean = cleanStates(list)
    return clean.length ? clean : null
  } catch {
    return null
  }
}

/** A valid sort, or null. */
export function cleanSort(v: unknown): TaskSort | null {
  if (!v || typeof v !== 'object') return null
  const s = v as { col?: unknown; dir?: unknown }
  if (typeof s.col !== 'number' || !Number.isInteger(s.col) || s.col < 0 || (s.dir !== 'asc' && s.dir !== 'desc')) return null
  return { col: s.col, dir: s.dir }
}

function markerSort(payload: string | undefined): TaskSort | null {
  if (!payload) return null
  try {
    const data = JSON.parse(payload) as { sort?: unknown }
    return data && Array.isArray(data.sort) ? cleanSort({ col: data.sort[0], dir: data.sort[1] }) : null
  } catch {
    return null
  }
}

/**
 * The marker line for a state list (`off`: the dormant one) and its sort.
 * `<` and `>` are written as \u escapes, so no name ends the comment.
 */
export function taskMarker(states: readonly TaskState[], off = false, sort: TaskSort | null = null): string {
  const s = cleanSort(sort)
  const json = JSON.stringify({ states: cleanStates(states).map((x) => [x.name, x.color]), ...(s ? { sort: [s.col, s.dir] } : {}) })
  return `<!-- snagentsos:tasks${off ? '-off' : ''} ${json.replace(/</g, '\\u003c').replace(/>/g, '\\u003e')} -->`
}

/**
 * A Markdown block (a `marked` html token's raw) that is the task marker,
 * active or dormant: the Markdown views skip it, everything else raw stays
 * shown as typed.
 */
export function isTaskMarkerBlock(raw: string): boolean {
  return MARKER_RE.test(raw.trim())
}

/** The text starts with the task marker (its first non-blank line). `head` may be only the top of the note. */
export function isTaskNote(head: string): boolean {
  const line = /^\s*([^\r\n]*)/.exec(head)
  const m = line ? MARKER_RE.exec(line[1]) : null
  return !!m && !m[1]
}

/** The marker, the states and the task table of a note. `fallback`: the states when the marker has none. */
export function parseTaskNote(text: string, fallback: readonly TaskState[] = []): ParsedTaskNote {
  const lines = splitLines(text)
  const at = firstContentLine(lines)
  const m = at >= 0 ? MARKER_RE.exec(lines[at].text) : null
  const range = m ? { from: lines[at].from, to: lines[at].next } : null
  const states = (m && markerStates(m[2])) || cleanStates(fallback)
  const found = findTable(lines, m ? at + 1 : 0)
  return {
    tasks: !!m && !m[1],
    states,
    sort: m ? markerSort(m[2]) : null,
    marker: m && !m[1] ? range : null,
    dormant: m && m[1] ? range : null,
    table: found ? found.table : null,
    tableRange: found ? { from: lines[found.first].from, to: lines[found.last].to } : null,
  }
}

/** The state a cell names (trimmed, case-insensitive), or null. */
export function stateOf(value: string, states: readonly TaskState[]): TaskState | null {
  const key = value.trim().toLowerCase()
  if (!key) return null
  return states.find((s) => s.name.toLowerCase() === key) ?? null
}

/** The table with at least the task and the state columns. */
export function withStatusColumn(table: TaskTable, statusHeader: string): TaskTable {
  if (table.headers.length >= 2) return table
  const headers = table.headers.length ? [...table.headers] : ['']
  return {
    headers: [...headers, statusHeader],
    align: [...(table.align.length ? table.align : [null]), null],
    rows: table.rows.map((r) => [r[0] ?? '', '']),
  }
}

/** `text` with a blank line at its end, ready for a block after it ('' stays ''). */
function withBlankEnd(text: string, eol: string): string {
  if (!text) return ''
  let out = text
  if (!out.endsWith('\n')) out += eol
  if (!/\n[ \t]*\r?\n$/.test(out) && out.trim()) out += eol
  return out
}

/** The note with its task table replaced, or appended at the end when it has none. */
export function withTable(text: string, table: TaskTable): string {
  const eol = eolOf(text)
  const p = parseTaskNote(text)
  const body = serializeTable(table, eol)
  if (p.tableRange) return text.slice(0, p.tableRange.from) + body + text.slice(p.tableRange.to)
  return `${withBlankEnd(text, eol)}${body}${eol}`
}

/**
 * The note with a new state list in its marker. `renames` (old name, new
 * name) also rename the state cells that named the old one, the way Notion
 * renames an option everywhere.
 */
export function withStates(text: string, states: readonly TaskState[], renames: ReadonlyArray<readonly [string, string]> = []): string {
  const p = parseTaskNote(text)
  if (!p.marker) return text
  let out = replaceLine(text, p.marker, taskMarker(states, false, p.sort))
  const map = new Map(renames.filter(([a, b]) => a.trim() && b.trim() && a !== b).map(([a, b]) => [a.trim().toLowerCase(), cleanCell(b, TASK_NAME_MAX)]))
  if (map.size && p.table && p.table.headers.length >= 2) {
    let changed = false
    const rows = p.table.rows.map((r) => {
      const to = map.get(r[1].trim().toLowerCase())
      if (to === undefined) return r
      changed = true
      const next = [...r]
      next[1] = to
      return next
    })
    if (changed) out = withTable(out, { ...p.table, rows })
  }
  return out
}

/** The note with a new sort in its marker (null: the manual order). Only the marker line changes. */
export function withSort(text: string, sort: TaskSort | null): string {
  const p = parseTaskNote(text)
  if (!p.marker) return text
  return replaceLine(text, p.marker, taskMarker(p.states, false, sort))
}

export interface TaskLabels {
  /** The note's heading for a new task note. */
  title: string
  task: string
  status: string
  states: readonly TaskState[]
}

/** A new task note: the marker, a heading and an empty table. */
export function starterTaskNote(labels: TaskLabels): string {
  const table: TaskTable = { headers: [labels.task, labels.status], align: [null, null], rows: [] }
  return `${taskMarker(labels.states)}\n# ${cleanCell(labels.title, TASK_HEADER_MAX)}\n\n${serializeTable(table)}\n`
}

/** `text` with the marker line at `at` replaced by `line` (its line break kept). */
function replaceLine(text: string, at: TextRange, line: string): string {
  const eol = text.slice(at.from, at.to).endsWith('\n') ? eolOf(text) : ''
  return text.slice(0, at.from) + line + eol + text.slice(at.to)
}

/**
 * The note in task mode: the marker on top (a dormant one wakes up with its
 * states); a note without a table gets an empty one at the end, a one-column
 * table gets the state column. An empty note becomes a starter note.
 */
export function enableTasks(text: string, labels: TaskLabels): string {
  if (isTaskNote(text)) return text
  const p0 = parseTaskNote(text, labels.states)
  if (!text.trim() || (p0.dormant && !text.slice(p0.dormant.to).trim())) return starterTaskNote({ ...labels, states: p0.states })
  const eol = eolOf(text)
  const marked = p0.dormant ? replaceLine(text, p0.dormant, taskMarker(p0.states, false, p0.sort)) : `${taskMarker(labels.states)}${eol}${text}`
  const p = parseTaskNote(marked)
  if (!p.table) return withTable(marked, { headers: [labels.task, labels.status], align: [null, null], rows: [] })
  if (p.table.headers.length < 2) return withTable(marked, withStatusColumn(p.table, labels.status))
  return marked
}

/**
 * The note back to plain Markdown: the table stays, the marker goes dormant
 * with its states (hidden in the Markdown views), so task mode on again
 * brings them back.
 */
export function disableTasks(text: string): string {
  const p = parseTaskNote(text)
  if (!p.marker) return text
  return replaceLine(text, p.marker, taskMarker(p.states, true, p.sort))
}

/** The Markdown before the table (without the marker) and after it, for the table view. */
export function aroundTable(text: string, p: ParsedTaskNote): { before: string; after: string } {
  const start = (p.marker ?? p.dormant)?.to ?? 0
  if (!p.tableRange) return { before: text.slice(start), after: '' }
  return { before: text.slice(start, p.tableRange.from), after: text.slice(p.tableRange.to) }
}

// --- Table edits (pure, for the table view) ---------------------------------

function blankRow(n: number): string[] {
  return Array.from({ length: n }, () => '')
}

/** A new row at `at` (clamped); `cells` fills it from the left. */
export function insertRow(table: TaskTable, at: number, cells: readonly string[] = []): TaskTable {
  const n = table.headers.length
  const row = blankRow(n).map((_, i) => cleanCell(cells[i] ?? ''))
  const i = Math.max(0, Math.min(table.rows.length, at))
  return { ...table, rows: [...table.rows.slice(0, i), row, ...table.rows.slice(i)] }
}

export function deleteRow(table: TaskTable, row: number): TaskTable {
  if (row < 0 || row >= table.rows.length) return table
  return { ...table, rows: table.rows.filter((_, i) => i !== row) }
}

export function duplicateRow(table: TaskTable, row: number): TaskTable {
  if (row < 0 || row >= table.rows.length) return table
  return insertRow(table, row + 1, table.rows[row])
}

/** Moves a row to the gap before row `gap` (0..rows.length): the drop line of a drag. */
export function moveRow(table: TaskTable, from: number, gap: number): TaskTable {
  if (from < 0 || from >= table.rows.length) return table
  const g = Math.max(0, Math.min(table.rows.length, gap))
  const to = g > from ? g - 1 : g
  if (to === from) return table
  const rows = [...table.rows]
  const [r] = rows.splice(from, 1)
  rows.splice(to, 0, r)
  return { ...table, rows }
}

export function setCell(table: TaskTable, row: number, col: number, value: string): TaskTable {
  if (row < 0 || row >= table.rows.length || col < 0 || col >= table.headers.length) return table
  const v = cleanCell(value)
  if (table.rows[row][col] === v) return table
  return { ...table, rows: table.rows.map((r, i) => (i === row ? r.map((c, j) => (j === col ? v : c)) : r)) }
}

/** A text column at `at`, never before the task and state columns (at >= 2). */
export function insertColumn(table: TaskTable, at: number, name: string): TaskTable {
  const i = Math.max(2, Math.min(table.headers.length, at))
  const h = cleanCell(name, TASK_HEADER_MAX)
  return {
    headers: [...table.headers.slice(0, i), h, ...table.headers.slice(i)],
    align: [...table.align.slice(0, i), null, ...table.align.slice(i)],
    rows: table.rows.map((r) => [...r.slice(0, i), '', ...r.slice(i)]),
  }
}

/** Drops a text column; the task and state columns stay. */
export function deleteColumn(table: TaskTable, col: number): TaskTable {
  if (col < 2 || col >= table.headers.length) return table
  return {
    headers: table.headers.filter((_, i) => i !== col),
    align: table.align.filter((_, i) => i !== col),
    rows: table.rows.map((r) => r.filter((_, i) => i !== col)),
  }
}

export function renameColumn(table: TaskTable, col: number, name: string): TaskTable {
  const h = cleanCell(name, TASK_HEADER_MAX)
  if (col < 0 || col >= table.headers.length || !h || table.headers[col] === h) return table
  return { ...table, headers: table.headers.map((x, i) => (i === col ? h : x)) }
}

/** The rows in a new order (`order`: row indexes; a row it misses keeps its place after the others). */
export function reorderRows(table: TaskTable, order: readonly number[]): TaskTable {
  const seen = new Set<number>()
  const rows: string[][] = []
  for (const i of order) {
    if (i < 0 || i >= table.rows.length || seen.has(i)) continue
    seen.add(i)
    rows.push(table.rows[i])
  }
  table.rows.forEach((r, i) => {
    if (!seen.has(i)) rows.push(r)
  })
  return rows.every((r, i) => r === table.rows[i]) ? table : { ...table, rows }
}

// --- The view sort (app 2.15.0) ---------------------------------------------

/**
 * The row indexes in the order the table shows them under `sort`: the state
 * column by the order of the states (the one the states dialog edits), any
 * other column as text (numbers in it compare as numbers). An empty cell or
 * an unknown state always goes last; ties keep the manual order (the file's).
 * No sort, or a column the table no longer has: the file's order.
 */
export function sortedRowOrder(table: TaskTable, states: readonly TaskState[], sort: TaskSort | null, lang?: string): number[] {
  const order = table.rows.map((_, i) => i)
  const s = cleanSort(sort)
  if (!s || s.col >= table.headers.length) return order
  const sign = s.dir === 'desc' ? -1 : 1
  if (s.col === 1) {
    const rank = new Map(states.map((st, i) => [st.name.toLowerCase(), i]))
    const key = table.rows.map((r) => rank.get((r[1] ?? '').trim().toLowerCase()) ?? -1)
    return order.sort((a, b) => {
      const ka = key[a]
      const kb = key[b]
      if (ka < 0 || kb < 0) return ka < 0 && kb < 0 ? a - b : ka < 0 ? 1 : -1
      return (ka - kb) * sign || a - b
    })
  }
  let cmp: (x: string, y: string) => number
  try {
    cmp = new Intl.Collator(lang, { numeric: true, sensitivity: 'base' }).compare
  } catch {
    cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0)
  }
  const val = table.rows.map((r) => (r[s.col] ?? '').trim())
  return order.sort((a, b) => {
    const va = val[a]
    const vb = val[b]
    if (!va || !vb) return !va && !vb ? a - b : !va ? 1 : -1
    return cmp(va, vb) * sign || a - b
  })
}

/** The sort after a column was inserted at `at` (insertColumn's clamped index). */
export function sortAfterInsert(sort: TaskSort | null, at: number): TaskSort | null {
  if (!sort) return null
  return sort.col >= at ? { ...sort, col: sort.col + 1 } : sort
}

/** The sort after column `col` was deleted: gone with its column. */
export function sortAfterDelete(sort: TaskSort | null, col: number): TaskSort | null {
  if (!sort || sort.col === col) return null
  return sort.col > col ? { ...sort, col: sort.col - 1 } : sort
}

/** A column name not used yet: "Column 3", "Column 4"... from a template with {n}. */
export function freshColumnName(table: TaskTable, template: string): string {
  const used = new Set(table.headers.map((h) => h.toLowerCase()))
  for (let n = table.headers.length + 1; ; n++) {
    const name = template.replace('{n}', String(n))
    if (!used.has(name.toLowerCase())) return name
  }
}
