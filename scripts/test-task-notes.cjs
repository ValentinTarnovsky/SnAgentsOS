// Task notes (app 2.13.0, E9 task mode): src/shared/taskNote.ts. The marker,
// the task table found in a note (fences, blank lines, other blocks), cell
// escaping checked against marked's own table parser, edits that keep the
// rest of the note byte for byte (CRLF too), enable and disable, state
// renames, the table edits, and the title and Markdown views skipping the
// marker. Same esbuild + vm harness as test-ws-notes.cjs.
const { buildSync } = require('esbuild')
const vm = require('node:vm')
const assert = require('node:assert/strict')
const path = require('node:path')
const { Lexer } = require('marked')
const root = path.resolve(__dirname, '..')
let checks = 0
function check(condition, label) { assert.ok(condition, label); checks++ }
function load(file) {
  const code = buildSync({ entryPoints: [path.join(root, file)], bundle: true, platform: 'node', format: 'cjs', write: false, alias: { '@shared': path.join(root, 'src/shared') } }).outputFiles[0].text
  const mod = { exports: {} }
  vm.runInNewContext(code, { module: mod, exports: mod.exports, require, console })
  return mod.exports
}
const T = load('src/shared/taskNote.ts')
const W = load('src/shared/ws-notes.ts')
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const STATES = [{ name: 'Por hacer', color: 'idle' }, { name: 'En curso', color: 'working' }, { name: 'Hecho', color: 'done' }]
const LABELS = { title: 'Tareas', task: 'Tarea', status: 'Estado', states: STATES }
const marker = T.taskMarker(STATES)

// --- the marker ---
check(marker === '<!-- snagentsos:tasks {"states":[["Por hacer","idle"],["En curso","working"],["Hecho","done"]]} -->', 'the marker holds the states as JSON')
check(T.isTaskNote(`${marker}\n# x`) && T.isTaskNote(`\n\n  ${marker}\n`) && !T.isTaskNote('# x\n' + marker) && !T.isTaskNote('hola'), 'a task note has the marker as its first non-blank line')
check(T.isTaskNote('<!-- snagentsos:tasks -->\nx'), 'a bare marker counts too')
check(same(T.parseTaskNote('<!-- snagentsos:tasks -->\n', STATES).states, STATES), 'a bare marker takes the fallback states')
check(same(T.parseTaskNote('<!-- snagentsos:tasks {nope -->\n', STATES).states, STATES), 'a broken marker takes the fallback states')
const odd = T.taskMarker([{ name: 'a --> b <c>', color: 'error' }, { name: 'A --> B <C>', color: 'idle' }, { name: '  ', color: 'done' }, { name: 'x', color: 'pink' }])
check(!odd.slice(4, -3).includes('-->') && !odd.slice(4, -3).includes('<'), 'no name can close the comment')
const oddStates = T.parseTaskNote(odd + '\n').states
check(same(oddStates, [{ name: 'a --> b <c>', color: 'error' }, { name: 'x', color: 'idle' }]), 'names come back as typed; repeats, blanks and unknown colors are cleaned')
check(T.isTaskMarkerBlock(odd + '\n\n') && !T.isTaskMarkerBlock('<!-- other -->'), 'isTaskMarkerBlock knows the marker, not other comments')
{
  const toks = Lexer.lex(`${odd}\n# Title\n\ntext`, { gfm: true })
  check(toks[0].type === 'html' && T.isTaskMarkerBlock(toks[0].raw) && toks.some((t) => t.type === 'heading'), 'marked reads the marker as one html block the views can skip')
}

// --- titles skip the marker ---
check(W.noteTitle(`${marker}\n# Sprint\n`) === 'Sprint' && W.noteTitle('<!-- x -->\n\nhola') === 'hola', 'a note title skips HTML comment lines')
check(W.noteTitle(T.starterTaskNote(LABELS)) === 'Tareas', 'a new task note is titled by its heading')

// --- finding the table ---
const note = [marker, '# Sprint', '', 'Intro **bold**', '', '| Tarea | Estado | Prioridad |', '| :--- | :---: | ---: |', '| Uno | En curso | Alta |', '| Dos \\| tres | hecho |', '', 'Despues', ''].join('\n')
let p = T.parseTaskNote(note, STATES)
check(p.tasks && same(p.states, STATES), 'the states come from the marker')
check(same(p.table.headers, ['Tarea', 'Estado', 'Prioridad']) && same(p.table.align, ['left', 'center', 'right']), 'headers and alignment')
check(same(p.table.rows, [['Uno', 'En curso', 'Alta'], ['Dos | tres', 'hecho', '']]), 'cells: escaped pipes read back, a short row padded')
check(note.slice(p.tableRange.from, p.tableRange.to) === note.split('\n').slice(5, 9).join('\n'), 'the range is the table lines, without the last line break')
check(T.stateOf('hecho', STATES).name === 'Hecho' && T.stateOf('HECHO ', STATES).name === 'Hecho' && T.stateOf('Bloqueado', STATES) === null && T.stateOf('', STATES) === null, 'a state cell matches case-insensitively')
const around = T.aroundTable(note, p)
check(around.before === '# Sprint\n\nIntro **bold**\n\n' && around.after === '\n\nDespues\n', 'the Markdown around the table, without the marker')

const fenced = [marker, '```md', '| a | b |', '| - | - |', '```', '', '| c | d |', '| --- | --- |', '| 1 | 2 |'].join('\n')
p = T.parseTaskNote(fenced)
check(same(p.table.headers, ['c', 'd']) && same(p.table.rows, [['1', '2']]), 'a table inside a code fence is skipped')
check(T.parseTaskNote('a | b\n--|--\n1 | 2\n# h').table.rows.length === 1, 'pipes without outer bars; a heading ends the body')
check(T.parseTaskNote('| a |\n| --- |\n| 1 |\n\n| 2 |').table.rows.length === 1, 'a blank line ends the body')
check(T.parseTaskNote('Title\n---\n').table === null && T.parseTaskNote('| a | b |\n| --- |\n').table === null, 'a setext heading or a delimiter with another count is no table')
check(T.parseTaskNote('para\n| a | b |\n| - | - |\n').table && T.parseTaskNote('para\n| a | b |\n| - | - |\n').table.headers[0] === 'a', 'a table right after a paragraph line')

// --- cells: escaping agrees with marked ---
function markedCells(md) {
  const tok = Lexer.lex(md, { gfm: true }).find((t) => t.type === 'table')
  return tok ? [tok.header.map((c) => c.text), ...tok.rows.map((r) => r.map((c) => c.text))] : null
}
const alphabet = ['a', ' ', '|', '\\', '`', 'x', '\\|']
let seed = 7
const rnd = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n)
for (let i = 0; i < 400; i++) {
  const cell = () => Array.from({ length: 1 + rnd(8) }, () => alphabet[rnd(alphabet.length)]).join('')
  const table = { headers: [cell(), cell()], align: [null, null], rows: [[cell(), cell()], [cell(), cell()]] }
  const md = T.serializeTable(table)
  const back = T.parseTaskNote(md).table
  const ours = [back.headers, ...back.rows]
  check(same(ours, markedCells(md)), `our split matches marked's for ${JSON.stringify(md)}`)
  const again = T.serializeTable(back)
  check(again === T.serializeTable(T.parseTaskNote(again).table), 'serialize after parse is stable')
  const plain = [table.headers, ...table.rows].every((r) => r.every((c) => !/(^|[^\\])(\\\\)*\\\|/.test(c)))
  if (plain) check(same(ours, [table.headers, ...table.rows].map((r) => r.map((c) => T.cleanCell(c)))), 'a value with no odd backslash run before a pipe comes back as typed')
}
check(T.escapeCell('a\nb | c') === 'a b \\| c', 'a cell is one line with escaped pipes')
check(T.escapeCell('a\\|b') === 'a\\|b' && T.parseTaskNote('| x |\n| - |\n| ' + T.escapeCell('a\\|b') + ' |').table.rows[0][0] === 'a|b', 'a pipe the value already escapes stays as typed and reads back as a pipe (renders the same)')

// --- rows wider than the header, fences with backticks in the info string ---
p = T.parseTaskNote('| T | E |\n| - | - |\n| a | b | extra |\n| c | d | |\n')
check(same(p.table.headers, ['T', 'E', '']) && same(p.table.rows, [['a', 'b', 'extra'], ['c', 'd', '']]) && p.table.align.length === 3, 'text past the header widens the table (an empty header) instead of being lost')
check(T.withTable('| T | E |\n| - | - |\n| a | b | extra |\n', T.setCell(T.parseTaskNote('| T | E |\n| - | - |\n| a | b | extra |\n').table, 0, 0, 'z')).includes('| z | b | extra |'), 'and a rewrite keeps it')
check(same(T.parseTaskNote('| T | E |\n| - | - |\n| a | b | |\n').table.headers, ['T', 'E']), 'an empty trailing cell does not widen it')
check(T.parseTaskNote('```x``` inline\n\n| a | b |\n| - | - |\n| 1 | 2 |\n').table?.rows.length === 1, 'a backtick run with a backtick after it is no fence (CommonMark)')
check(T.parseTaskNote('~~~x`y\n| a | b |\n| - | - |\n~~~\n').table === null, 'a tilde fence may have backticks in its info string')

// --- edits keep the rest of the note ---
p = T.parseTaskNote(note, STATES)
let edited = T.withTable(note, T.setCell(p.table, 0, 1, 'Hecho'))
check(edited.startsWith(note.slice(0, p.tableRange.from)) && edited.endsWith(note.slice(p.tableRange.to)), 'a table edit keeps the text before and after byte for byte')
check(edited.includes('| :--- | :---: | ---: |') && edited.includes('| Uno | Hecho | Alta |'), 'and keeps the alignment')
const crlf = note.replace(/\n/g, '\r\n')
edited = T.withTable(crlf, T.insertRow(T.parseTaskNote(crlf).table, 2, ['Tres', 'Por hacer']))
check(!/[^\r]\n/.test(edited) && edited.includes('| Tres | Por hacer | |\r\n'), 'a CRLF note stays CRLF')
check(T.withTable('# A\nhola', { headers: ['T', 'E'], align: [null, null], rows: [] }) === '# A\nhola\n\n| T | E |\n| --- | --- |\n', 'a note without a table gets one at the end, after a blank line')

// --- enable and disable ---
const plainNote = '# Plan\n\n| Tarea | Estado |\n| --- | --- |\n| A | Hecho |\n'
const on = T.enableTasks(plainNote, LABELS)
check(on === `${marker}\n${plainNote}` && T.isTaskNote(on), 'enabling adds the marker on top and keeps an existing table')
const off = T.disableTasks(on)
check(off === `${T.taskMarker(STATES, true)}\n${plainNote}` && !T.isTaskNote(off), 'disabling leaves the note as it was under a dormant marker')
check(T.parseTaskNote(off).dormant && !T.parseTaskNote(off).marker && W.noteTitle(off) === 'Plan', 'the dormant marker is no title and no active marker')
check(T.isTaskMarkerBlock(T.taskMarker(STATES, true)) && Lexer.lex(off, { gfm: true })[0].type === 'html', 'the Markdown views hide the dormant marker too')
check(T.enableTasks(off, LABELS) === on, 'enabling again gives the same note back')
check(T.enableTasks(on, LABELS) === on, 'enabling twice changes nothing')
const custom = T.withStates(on, [{ name: 'Pendiente', color: 'blue' }, { name: 'Listo', color: 'done' }])
const back = T.enableTasks(T.disableTasks(custom), LABELS)
check(back === custom && same(T.parseTaskNote(back).states.map((s) => s.name + ':' + s.color), ['Pendiente:blue', 'Listo:done']), 'task mode off and on keeps custom states, names and colors')
check(T.disableTasks(plainNote) === plainNote && T.withStates(off, STATES) === off, 'nothing to disable, and withStates leaves a dormant note alone')
check(T.enableTasks(T.taskMarker([{ name: 'X', color: 'error' }], true) + '\n', LABELS) === T.starterTaskNote({ ...LABELS, states: [{ name: 'X', color: 'error' }] }), 'a note that is only a dormant marker wakes up as a starter note with its states')
const crOff = T.disableTasks(on.replace(/\n/g, '\r\n'))
check(crOff.startsWith(T.taskMarker(STATES, true) + '\r\n') && !/[^\r]\n/.test(crOff), 'the dormant marker keeps CRLF')
const prose = 'Solo texto\n'
const onProse = T.enableTasks(prose, LABELS)
check(T.parseTaskNote(onProse).table && same(T.parseTaskNote(onProse).table.headers, ['Tarea', 'Estado']) && T.disableTasks(onProse).includes(prose), 'a note without a table gets an empty task table; disabling keeps the table')
check(T.enableTasks('', LABELS) === T.starterTaskNote(LABELS) && T.enableTasks('  \n', LABELS) === T.starterTaskNote(LABELS), 'an empty note becomes a starter note')
const oneCol = T.enableTasks('| Cosas |\n| --- |\n| a |\n', LABELS)
check(same(T.parseTaskNote(oneCol).table.headers, ['Cosas', 'Estado']) && same(T.parseTaskNote(oneCol).table.rows, [['a', '']]), 'a one-column table gets the state column')
const starter = T.parseTaskNote(T.starterTaskNote(LABELS))
check(starter.tasks && same(starter.table.headers, ['Tarea', 'Estado']) && starter.table.rows.length === 0 && same(starter.states, STATES), 'the starter note: marker, heading, empty table')

// --- states ---
const renamed = T.withStates(note, [{ name: 'Pendiente', color: 'idle' }, { name: 'En curso', color: 'action' }, { name: 'Listo', color: 'done' }], [['Hecho', 'Listo'], ['Por hacer', 'Pendiente']])
p = T.parseTaskNote(renamed)
check(same(p.states.map((s) => s.name), ['Pendiente', 'En curso', 'Listo']) && p.states[1].color === 'action', 'withStates writes the new list in the marker')
check(same(p.table.rows.map((r) => r[1]), ['En curso', 'Listo']), 'a renamed state renames its cells (case-insensitive), others stay')
check(renamed.endsWith('\n\nDespues\n') && renamed.includes('Intro **bold**'), 'and the rest of the note stays')
check(T.withStates('# no marker', STATES) === '# no marker', 'withStates needs the marker')
check(T.cleanStates(Array.from({ length: 40 }, (_, i) => ({ name: `s${i}`, color: 'idle' }))).length === T.TASK_STATES_MAX, 'the state list is capped')

// --- table edits ---
const tb = { headers: ['T', 'E', 'X'], align: [null, null, 'right'], rows: [['a', '1', ''], ['b', '2', ''], ['c', '3', '']] }
check(same(T.moveRow(tb, 0, 3).rows.map((r) => r[0]), ['b', 'c', 'a']) && same(T.moveRow(tb, 2, 0).rows.map((r) => r[0]), ['c', 'a', 'b']) && T.moveRow(tb, 1, 1) === tb && T.moveRow(tb, 1, 2) === tb, 'moveRow drops into the gap')
check(same(T.insertRow(tb, 1, ['n', 'E']).rows[1], ['n', 'E', '']) && T.insertRow(tb, 99).rows.length === 4, 'insertRow')
check(same(T.duplicateRow(tb, 0).rows.map((r) => r[0]), ['a', 'a', 'b', 'c']) && T.deleteRow(tb, 1).rows.length === 2 && T.deleteRow(tb, 9) === tb, 'duplicateRow and deleteRow')
check(T.setCell(tb, 0, 0, '  x\ny ').rows[0][0] === 'x y' && T.setCell(tb, 0, 0, 'a') === tb && T.setCell(tb, 5, 0, 'z') === tb, 'setCell cleans and skips no-ops')
check(same(T.insertColumn(tb, 0, 'N').headers, ['T', 'E', 'N', 'X']) && same(T.insertColumn(tb, 3, 'N').headers, ['T', 'E', 'X', 'N']) && T.insertColumn(tb, 2, 'N').rows.every((r) => r.length === 4), 'a column never goes before the task and state columns')
check(T.deleteColumn(tb, 1) === tb && T.deleteColumn(tb, 0) === tb && same(T.deleteColumn(tb, 2).headers, ['T', 'E']) && same(T.deleteColumn(tb, 2).align, [null, null]), 'the task and state columns are never deleted')
check(T.renameColumn(tb, 2, ' Prio ').headers[2] === 'Prio' && T.renameColumn(tb, 2, '  ') === tb, 'renameColumn keeps a name')
check(T.freshColumnName(tb, 'Columna {n}') === 'Columna 4' && T.freshColumnName({ ...tb, headers: ['T', 'E', 'Columna 4'] }, 'Columna {n}') === 'Columna 5', 'freshColumnName picks an unused name')
check(same(T.withStatusColumn({ headers: ['T'], align: ['left'], rows: [['a']] }, 'Estado'), { headers: ['T', 'Estado'], align: ['left', null], rows: [['a', '']] }) && T.withStatusColumn(tb, 'E') === tb, 'withStatusColumn')

// --- the view sort (app 2.15.0) ---
const sortMarker = T.taskMarker(STATES, false, { col: 1, dir: 'desc' })
check(sortMarker === '<!-- snagentsos:tasks {"states":[["Por hacer","idle"],["En curso","working"],["Hecho","done"]],"sort":[1,"desc"]} -->', 'the marker keeps the sort as [col, dir]')
check(T.taskMarker(STATES, false, null) === marker && T.taskMarker(STATES, false, { col: -1, dir: 'asc' }) === marker && T.taskMarker(STATES, false, { col: 1, dir: 'up' }) === marker, 'no sort, or a bad one, writes the 2.13 marker')
check(same(T.parseTaskNote(`${sortMarker}\n`).sort, { col: 1, dir: 'desc' }) && T.parseTaskNote(`${marker}\n`).sort === null, 'parseTaskNote reads the sort')
for (const bad of ['"sort":[1.5,"asc"]', '"sort":["1","asc"]', '"sort":[1,"down"]', '"sort":{"col":1}', '"sort":[-2,"asc"]'])
  check(T.parseTaskNote(`<!-- snagentsos:tasks {"states":[["A","idle"]],${bad}} -->\n`).sort === null, `a bad sort is ignored: ${bad}`)
check(T.isTaskNote(`${sortMarker}\n`) && T.isTaskMarkerBlock(sortMarker) && W.noteTitle(`${sortMarker}\n# S\n`) === 'S', 'a marker with a sort is still the marker for the views and the title')
const sorted = T.withSort(note, { col: 1, dir: 'asc' })
check(sorted === note.replace(marker, T.taskMarker(STATES, false, { col: 1, dir: 'asc' })), 'withSort rewrites only the marker line')
check(T.withSort(sorted, null) === note && T.withSort('# no marker', { col: 1, dir: 'asc' }) === '# no marker', 'withSort null drops it; a plain note stays')
const crSorted = T.withSort(note.replace(/\n/g, '\r\n'), { col: 0, dir: 'asc' })
check(!/[^\r]\n/.test(crSorted) && same(T.parseTaskNote(crSorted).sort, { col: 0, dir: 'asc' }), 'withSort keeps CRLF')
check(same(T.parseTaskNote(T.withStates(sorted, STATES.slice(0, 2))).sort, { col: 1, dir: 'asc' }), 'withStates keeps the sort')
const sortOff = T.disableTasks(sorted)
check(same(T.parseTaskNote(sortOff).sort, { col: 1, dir: 'asc' }) && T.enableTasks(sortOff, LABELS) === sorted, 'task mode off and on keeps the sort')
check(same(T.parseTaskNote(T.withTable(sorted, T.insertRow(T.parseTaskNote(sorted).table, 0, ['x', 'Hecho']))).sort, { col: 1, dir: 'asc' }), 'a table edit keeps the sort')

const st = { headers: ['T', 'E', 'N'], align: [null, null, null], rows: [['a', 'Hecho', 'item 10'], ['b', '', 'item 2'], ['c', 'Por hacer', ''], ['d', 'Raro', 'Item 1'], ['e', 'hecho', 'item 2'], ['f', 'En curso', 'b']] }
const names = (order) => order.map((i) => st.rows[i][0]).join('')
check(names(T.sortedRowOrder(st, STATES, null)) === 'abcdef' && names(T.sortedRowOrder(st, STATES, { col: 9, dir: 'asc' })) === 'abcdef', 'no sort, or a column that is gone: the file order')
check(names(T.sortedRowOrder(st, STATES, { col: 1, dir: 'asc' })) === 'cfaebd', 'by state: the order of the states, ties in file order, empty and unknown last')
check(names(T.sortedRowOrder(st, STATES, { col: 1, dir: 'desc' })) === 'aefcbd', 'by state descending: Done first, empty and unknown still last')
check(names(T.sortedRowOrder(st, [STATES[2], STATES[0], STATES[1]], { col: 1, dir: 'asc' })) === 'aecfbd', 'the states dialog order is the sort order')
check(names(T.sortedRowOrder(st, STATES, { col: 2, dir: 'asc' }, 'es')) === 'fdbeac', 'by text: numbers as numbers, case-insensitive, stable, empty last')
check(names(T.sortedRowOrder(st, STATES, { col: 2, dir: 'desc' }, 'es')) === 'abedfc', 'by text descending, empty still last')
check(names(T.sortedRowOrder(st, STATES, { col: 0, dir: 'desc' }, 'es')) === 'fedcba', 'by the task column')
check(st.rows.map((r) => r[0]).join('') === 'abcdef', 'sorting never touches the table')
check(same(T.reorderRows(st, [2, 0, 1, 3, 4, 5]).rows.map((r) => r[0]), ['c', 'a', 'b', 'd', 'e', 'f']) && T.reorderRows(st, [0, 1, 2, 3, 4, 5]) === st, 'reorderRows')
check(same(T.reorderRows(st, [5, 5, 9, -1, 4]).rows.map((r) => r[0]), ['f', 'e', 'a', 'b', 'c', 'd']), 'reorderRows skips repeats and bad indexes, keeps the rows it misses')
check(same(T.sortAfterInsert({ col: 2, dir: 'asc' }, 2), { col: 3, dir: 'asc' }) && same(T.sortAfterInsert({ col: 1, dir: 'asc' }, 2), { col: 1, dir: 'asc' }) && T.sortAfterInsert(null, 2) === null, 'a column inserted before the sorted one moves the sort')
check(T.sortAfterDelete({ col: 2, dir: 'asc' }, 2) === null && same(T.sortAfterDelete({ col: 3, dir: 'desc' }, 2), { col: 2, dir: 'desc' }) && same(T.sortAfterDelete({ col: 1, dir: 'asc' }, 2), { col: 1, dir: 'asc' }), 'deleting the sorted column drops the sort; a later one shifts')

// --- the meta that travels ---
const meta = { id: 'n-1', title: 'x', updatedAt: 1, size: 2, rev: '1-2', tasks: true }
check(same(W.wireNoteMeta(meta), { id: 'n-1', title: 'x', updatedAt: 1, size: 2, rev: '1-2' }), 'wireNoteMeta keeps only the fields phones and guests know')

console.log(`test-task-notes: ${checks} checks passed`)
