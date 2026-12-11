// Task notes (app 2.13.0, E9 task mode) in an isolated hidden Electron window:
// the production WorkspaceView with fake window.snApi.wsNotes over in-memory
// notes, driven with real key events. A new task table, quick entry of
// tasks, the state picker (pick and create), a new column renamed in place,
// Tab between cells, the state filter, the row menu (move up and down too),
// undo, dragging a row, two task notes switched back and forth (2.15.0: the
// old table stayed on screen under the new one), the view sort (button,
// column menu, a state change moving its row, a move while sorted asking to
// remove the sort), Alt+arrows moving a row,
// the states dialog renaming cells, Edit and Split keeping the editor and
// the table in step, the task toggle both ways, a read-only table, and the
// editor that comes back from Preview with what was typed (before 2.13.0 it
// came back with the text the note was opened with). Needs `npm run build`
// first (CSS). No user config or file is touched.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { spawnSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')
const { buildSync } = require('esbuild')
const root = path.resolve(__dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snagentsos-task-notes-ui-'))
const assets = path.join(root, 'out/renderer/assets')
const css = fs.readdirSync(assets).find((f) => /^index-.*\.css$/.test(f))
if (!css) throw new Error('Run npm run build first')

const harness = String.raw`
import React from 'react'; import {createRoot} from 'react-dom/client';
import {WorkspaceView} from './src/renderer/components/workspace/WorkspaceView';
import {TaskNoteView} from './src/renderer/components/notes/TaskNoteView';
import {MarkdownDoc} from './src/renderer/components/ui/MarkdownDoc';
import {I18nProvider} from './src/renderer/i18n';
import {useAppStore} from './src/renderer/lib/store';
import {useGlobalKeys} from './src/renderer/lib/useGlobalKeys';
import {applyTheme} from './src/renderer/themes/applyTheme';
import {openSidePanel, setSidePanelMaximized} from './src/renderer/lib/sidePanels';
import {isTaskNote} from './src/shared/taskNote';

const calls = { noteWrites: [], noteCreates: [] };
const subs = [];
const noop = () => () => {};
const fallback = (base) => new Proxy(base, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' ? fallback(noop) : undefined) });
const notes = {};
let noteN = 0, revN = 1;
const metaOf = (n) => { const { text, path, ...m } = n; return { ...m, ...(isTaskNote(text) ? { tasks: true } : {}) } };
const titleOf = (text) => (text.match(/^#\s+(.+)$/m) || [])[1] || '';
window.snApi = fallback({
  platform: 'win32',
  filePath: () => '',
  pty: fallback({ reattach: async () => null, spawn: async (r) => ({ ptyId: 'pty-' + r.paneId }), onData: (cb) => { subs.push(cb); return () => {} }, onExit: noop, write() {}, resize() {}, flow() {}, kill: async () => {} }),
  system: fallback({ onDisplayRecovered: noop, openExternal() {} }),
  status: fallback({ reportTitle() {} }),
  git: fallback({ setWatch() {}, setConfig() {}, refresh() {}, onUpdate: () => () => {}, setPanel() {}, info: async () => ({ available: true }), status: async () => null }),
  files: fallback({ root: async () => ({ ok: false, error: 'no_root' }), watch() {}, onChanged: noop }),
  wsNotes: {
    list: async () => ({ ok: true, notes: Object.values(notes).map(metaOf).sort((a, b) => b.updatedAt - a.updatedAt) }),
    read: async ({ noteId }) => (notes[noteId] ? { ok: true, note: { ...notes[noteId], ...metaOf(notes[noteId]) } } : { ok: false, error: 'not_found' }),
    write: async (req) => {
      calls.noteWrites.push(req);
      const n = notes[req.noteId];
      if (!n) return { ok: false, error: 'not_found' };
      if (req.baseRev !== undefined && req.baseRev !== n.rev) return { ok: false, error: 'conflict', current: { ...n } };
      Object.assign(n, { text: req.text, title: titleOf(req.text), rev: 'n' + ++revN, updatedAt: Date.now() });
      return { ok: true, note: metaOf(n) };
    },
    create: async (req) => {
      calls.noteCreates.push(req);
      const id = 'n-' + ++noteN;
      const text = req.text || '';
      notes[id] = { id, title: titleOf(text), updatedAt: Date.now() + noteN, size: text.length, rev: 'n' + ++revN, text, path: 'C:\\data\\notes\\w1\\' + id + '.md' };
      return { ok: true, note: metaOf(notes[id]) };
    },
    delete: async () => ({ ok: true }), open: async () => true, prune() {},
    onChanged: noop,
  },
});
const ws = { id: 'w1', name: 'Repo', cwd: 'C:\\fixture', panes: [{ id: 'shell', type: 'shell', title: 'Consola', icon: 'terminal' }] };
useAppStore.setState({ hydrated: true, activeWorkspaceId: 'w1', workspaces: [ws] });
applyTheme('midnight');
function Keys() { useGlobalKeys(); return null }
const RO_TEXT = '<!-- snagentsos:tasks {"states":[["Por hacer","idle"],["Hecho","done"]]} -->\n# Solo lectura\n\n| Tarea | Estado |\n| --- | --- |\n| Ver | Hecho |\n| Otra | Rara |\n';
function App() {
  return <div style={{ height: '100vh' }} className="flex flex-col bg-bg-primary text-text-primary"><Keys /><div className="flex min-h-0 w-full flex-1 overflow-hidden bg-bg-primary"><main className="relative min-w-0 flex-1"><WorkspaceView workspace={ws} isActive /></main></div>
    <div data-ro-view style={{ position: 'fixed', left: -2000, top: 0, width: 600 }}><TaskNoteView text={RO_TEXT} docKey="ro" readOnly onText={() => { window.__roWrote = true }} renderMarkdown={(md) => <MarkdownDoc text={md} />} /></div></div>;
}
createRoot(document.getElementById('root')).render(<I18nProvider lang="es"><App /></I18nProvider>);
const q = (s) => document.querySelector(s);
const qa = (s) => [...document.querySelectorAll(s)];
window.addEventListener('error',(e)=>{window.__err=String(e.message)});
const panel = '[data-notes-panel] ';
window.smoke = {
  calls, notes,
  ready: () => subs.length >= 1,
  drawer: () => q('[data-drawer]')?.dataset.drawer ?? null,
  openNotes: () => openSidePanel('notes'),
  maximize: (on) => setSidePanelMaximized('w1', on),
  pressed: () => [...document.querySelectorAll('[data-notes-panel] [data-notes-mode]')].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.notesMode),
  click: (s) => { const el = q(s); if (!el) return false; el.click(); return true },
  has: (s) => !!q(s),
  focus: (s) => { const el = q(s); el?.focus(); return document.activeElement === el },
  text: (s) => q(s)?.textContent ?? null,
  attr: (s, a) => q(s)?.getAttribute(a) ?? null,
  activeIsInput: () => document.activeElement?.hasAttribute('data-task-input') ?? false,
  inputValue: () => (document.activeElement?.hasAttribute('data-task-input') ? document.activeElement.value : null),
  rows: () => qa(panel + '[data-task-row]').map((r) => [...r.querySelectorAll('[data-task-cell]')].map((c) => c.textContent)),
  headers: () => qa(panel + '[data-task-col]').map((h) => h.textContent),
  pills: () => qa(panel + '[data-task-pill]').map((p) => p.dataset.taskPill + ':' + p.textContent),
  filters: () => qa(panel + '[data-task-filter]').map((b) => b.textContent),
  saved: () => Object.values(notes).find((n) => n.id === window.__noteId)?.text ?? '',
  noteIds: () => Object.keys(notes),
  menu: () => qa('[role=menu] [role=menuitem]').map((b) => b.textContent),
  menuClick: (label) => qa('[role=menu] [role=menuitem]').find((b) => b.textContent === label).click(),
  radios: () => qa('[role=menu] [role=menuitemradio]').map((b) => b.textContent + (b.getAttribute('aria-checked') === 'true' ? '*' : '') + (b.getAttribute('aria-disabled') === 'true' ? '!' : '')),
  radioClick: (label) => qa('[role=menu] [role=menuitemradio]').find((b) => b.textContent === label).click(),
  grids: () => qa(panel + '[data-task-grid]').length,
  sortState: () => q(panel + '[data-task-sort]')?.dataset.taskSort ?? null,
  ariaSort: () => qa(panel + 'th[data-task-col]').map((th) => th.getAttribute('aria-sort') || ''),
  activeCell: () => document.activeElement?.getAttribute('data-task-cell') ?? null,
  confirm: () => q('[data-confirm]')?.click(),
  hasConfirm: () => !!q('[data-confirm]'),
  editorText: () => { const els = qa(panel + '[data-code-editor]'); return els.length ? els[0].querySelector('.cm-content').innerText.replace(/\u00a0/g, ' ').trimEnd() : null },
  focusEditor: () => { const cm = q(panel + '[data-code-editor] .cm-content'); if (!cm) return false; cm.focus(); return document.activeElement === cm },
  previewText: () => q(panel + '[data-note-preview]')?.textContent ?? '',
  listTaskIcons: () => qa(panel + '[data-note-row] [data-note-tasks]').length,
  dragOver: (from, to, after) => {
    const dt = new DataTransfer(); window.__dt = dt;
    q(panel + '[data-task-grip="' + from + '"]').dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const tr = q(panel + '[data-task-row="' + to + '"]'); const r = tr.getBoundingClientRect();
    tr.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 60, clientY: after ? r.bottom - 2 : r.top + 2 }));
    return true;
  },
  drop: (to) => {
    const tr = q(panel + '[data-task-row="' + to + '"]'); const r = tr.getBoundingClientRect();
    tr.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: window.__dt, clientX: r.left + 60, clientY: r.top + 2 }));
    return true;
  },
  ro: {
    rows: () => qa('[data-ro-view] [data-task-row]').length,
    controls: () => qa('[data-ro-view] [data-task-new], [data-ro-view] [data-task-col-add], [data-ro-view] [data-task-grip], [data-ro-view] [data-task-col-button]').length,
    stateDisabled: () => qa('[data-ro-view] [data-task-state]').every((b) => b.disabled),
    pills: () => qa('[data-ro-view] [data-task-pill]').map((p) => p.dataset.taskPill + ':' + p.textContent),
    heading: () => q('[data-ro-view] [role=heading]')?.textContent ?? '',
    clickCell: () => q('[data-ro-view] [data-task-cell="0:0"]').click(),
    editing: () => !!q('[data-ro-view] [data-task-input]'),
  },
};
`

buildSync({ stdin: { contents: harness, resolveDir: root, loader: 'tsx' }, bundle: true, platform: 'browser', format: 'iife', outfile: path.join(dir, 'renderer.js'), alias: { '@shared': path.join(root, 'src/shared'), '@': path.join(root, 'src/renderer') }, jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' } })
fs.writeFileSync(path.join(dir, 'index.html'), `<html><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(assets, css))}"></head><body><div id="root"></div><script src="renderer.js"></script></body></html>`)

const main = String.raw`
const {app,BrowserWindow}=require('electron');const fs=require('fs'),path=require('path');
app.setPath('userData',path.join(__dirname,'profile'));
app.whenReady().then(async()=>{
 const w=new BrowserWindow({width:1280,height:800,show:false,webPreferences:{sandbox:true,backgroundThrottling:false}});
 const failures=[];w.webContents.on('console-message',(_e,level,message)=>{if(level>=3)failures.push(message)});
 const js=(s)=>w.webContents.executeJavaScript(s).catch(async(e)=>{const m=await w.webContents.executeJavaScript('(window.__err||"")+" | "+(document.body.innerText||"").slice(0,400)').catch(()=>'?');throw new Error('js failed: '+s.slice(0,120)+' :: '+m)});const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));
 const frame=()=>js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
 const shot=async(name)=>{await frame();await wait(150);fs.writeFileSync(path.join(__dirname,name+'.png'),(await w.webContents.capturePage()).toPNG())};
 let n=0;const ok=(c,label,extra)=>{if(!c)throw new Error(label+(extra!==undefined?' :: '+JSON.stringify(extra):''));n++};
 const eq=(a,b,label)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(label+': got '+JSON.stringify(a)+' expected '+JSON.stringify(b));n++};
 const press=async(keyCode,modifiers=[])=>{w.webContents.sendInputEvent({type:'keyDown',keyCode,modifiers});if(keyCode==='Return')w.webContents.sendInputEvent({type:'char',keyCode:String.fromCharCode(13),modifiers});w.webContents.sendInputEvent({type:'keyUp',keyCode,modifiers});await frame();await wait(60)};
 const type=async(text)=>{for(const ch of text){w.webContents.sendInputEvent({type:'char',keyCode:ch});await wait(5)}await frame();await wait(40)};
 const until=async(expr,label,ms=4000)=>{for(let t=0;t<ms;t+=50){if(await js(expr))return;await wait(50)}throw new Error('timeout: '+label+' ('+JSON.stringify(await js(expr))+')')};
 await w.loadFile(path.join(__dirname,'index.html'));
 w.webContents.focus();
 await until('smoke.ready()','the console mounted');

 // A read-only table (a share guest without notesWrite): shown, nothing to edit.
 eq(await js('smoke.ro.rows()'),2,'a read-only task note shows its rows');
 eq(await js('smoke.ro.controls()'),0,'and no new task, new column, grip or column menu');
 ok(await js('smoke.ro.stateDisabled()'),'its state cells do not open the picker');
 eq(await js('smoke.ro.pills()'),['done:Hecho','unknown:Rara'],'a state not in the list is a neutral pill with its text');
 eq(await js('smoke.ro.heading()'),'Solo lectura','the Markdown before the table shows, without the marker');
 await js('smoke.ro.clickCell()');await frame();
 ok(!(await js('smoke.ro.editing()'))&&!(await js('!!window.__roWrote')),'a click on a read-only cell edits nothing');

 // A new task table from the empty drawer.
 await js('smoke.openNotes()');
 await until("smoke.drawer()==='notes'&&smoke.has('[data-notes-first-tasks]')",'the empty Notes drawer offers a task table');
 await js("smoke.click('[data-notes-first-tasks]')");
 await until("smoke.calls.noteCreates.length===1&&smoke.has('[data-notes-panel] [data-task-grid]')",'a new task table opens on its table');
 const created=await js('smoke.calls.noteCreates[0].text');
 ok(created.startsWith('<!-- snagentsos:tasks {"states":[["Por hacer","idle"],["En curso","working"],["Hecho","done"]]} -->\n# Tareas\n\n| Tarea | Estado |\n| --- | --- |'),'the starter note: marker, heading, empty table',created);
 await js("window.__noteId=smoke.noteIds()[0]");
 ok(!(await js("smoke.has('[data-notes-panel] [data-code-editor]')")),'a task note opens on its table alone');
 eq(await js("smoke.attr('[data-note-tasks-toggle]','aria-pressed')"),'true','the task toggle is on');
 eq(await js("smoke.attr('[data-notes-mode=preview]','aria-label')"),'Tabla','the third mode is the table');
 eq(await js('smoke.filters()'),['Todas 0','Por hacer0','En curso0','Hecho0'],'filter chips with counts');
 ok(!(await js("smoke.previewText()")).includes('snagentsos'),'the marker never shows');
 await until('smoke.listTaskIcons()===1','the list marks the task note');

 // Quick entry: Enter adds a task and keeps the field for the next one.
 await js("smoke.click('[data-notes-panel] [data-task-new]')");
 await until('smoke.activeIsInput()','the new task field has the focus');
 await type('Escribir la doc');
 await press('Return');
 await until('smoke.rows().length===1','Enter adds the task');
 ok(await js('smoke.activeIsInput()')&&(await js('smoke.inputValue()'))==='','the field stays open and empty for the next task');
 await type('Probar la voz');
 await press('Return');
 await press('Escape');
 await until('!smoke.activeIsInput()','Esc closes the field');
 eq(await js('smoke.rows()'),[['Escribir la doc','Por hacer'],['Probar la voz','Por hacer']],'two tasks with the first state');
 await until("smoke.saved().includes('| Escribir la doc | Por hacer |\\n| Probar la voz | Por hacer |')",'the table is saved into the note');

 // The state picker: pick one, create one.
 await js("smoke.click('[data-notes-panel] [data-task-state=\"0\"]')");
 await until("smoke.has('[data-task-picker]')",'a click on a state opens the picker');
 await js("smoke.click('[data-task-picker-option=\"En curso\"]')");
 await until("!smoke.has('[data-task-picker]')&&smoke.rows()[0][1]==='En curso'",'picking a state sets it');
 eq((await js('smoke.pills()'))[0],'working:En curso','its pill has the state color and name');
 await js("smoke.click('[data-notes-panel] [data-task-state=\"1\"]')");
 await until("smoke.has('[data-task-picker-search]')",'the picker again');
 await type('Bloqueado');
 await until("smoke.has('[data-task-picker-create]')",'typing a new name offers to create it');
 await press('Return');
 await until("smoke.rows()[1][1]==='Bloqueado'",'Enter creates the state and sets it');
 eq(await js('smoke.filters()'),['Todas 2','Por hacer0','En curso1','Hecho0','Bloqueado1'],'the new state joins the list');
 await until("smoke.saved().startsWith('<!-- snagentsos:tasks {\"states\":[[\"Por hacer\",\"idle\"],[\"En curso\",\"working\"],[\"Hecho\",\"done\"],[\"Bloqueado\",\"action\"]]} -->')",'and the marker');

 // A new column, renamed in place; Tab moves between text cells.
 await js("smoke.click('[data-notes-panel] [data-task-col-add]')");
 await until("smoke.activeIsInput()&&smoke.inputValue()==='Columna 3'",'a new column opens its name for editing');
 await press('A',['control']);
 await type('Prioridad');
 await press('Return');
 await until("JSON.stringify(smoke.headers())===JSON.stringify(['Tarea','Estado','Prioridad'])",'the column is renamed');
 await js("smoke.click('[data-notes-panel] [data-task-cell=\"0:2\"]')");
 await until('smoke.activeIsInput()','a click edits a cell');
 await type('Alta');
 await press('Tab');
 ok(await js('smoke.activeIsInput()')&&(await js('smoke.inputValue()'))==='Probar la voz','Tab goes to the next text cell (the state column is skipped)');
 await press('Escape');
 await until('!smoke.activeIsInput()','Esc leaves the cell');
 eq(await js('smoke.rows()'),[['Escribir la doc','En curso','Alta'],['Probar la voz','Bloqueado','']],'Tab saved the cell it left; Esc dropped nothing typed');
 await until("smoke.saved().includes('| Tarea | Estado | Prioridad |')&&smoke.saved().includes('| Escribir la doc | En curso | Alta |')",'the column and the cell are saved');
 await shot('task-notes-table');

 // The filter.
 await js("smoke.click('[data-notes-panel] [data-task-filter=\"Bloqueado\"]')");
 await until("smoke.rows().length===1&&smoke.rows()[0][0]==='Probar la voz'",'a state chip filters the table');
 await js("smoke.click('[data-notes-panel] [data-task-filter=\"all\"]')");
 await until('smoke.rows().length===2','All shows every task again');

 // The row menu, then undo and redo.
 ok(await js("smoke.focus('[data-notes-panel] [data-task-grip=\"1\"]')"),'the grip takes the focus (as a press would)');
 await js("smoke.click('[data-notes-panel] [data-task-grip=\"1\"]')");
 await until('smoke.menu().length===6','the grip opens the row menu');
 eq(await js('smoke.menu()'),['Insertar arriba','Insertar abajo','Subir','Bajar','Duplicar','Borrar tarea'],'the row menu');
 await press('Escape');
 await until('smoke.menu().length===0','Esc closes the row menu');
 eq(await js('smoke.drawer()'),'notes','and only the menu: the drawer stays');
 await js("smoke.click('[data-notes-panel] [data-task-grip=\"1\"]')");
 await until('smoke.menu().length===6','the row menu again');
 await js("smoke.menuClick('Borrar tarea')");
 await until('smoke.rows().length===1','the task is deleted');
 ok(await js("smoke.focus('[data-notes-panel] [data-task-cell=\"0:1\"]')"),'focus on the table');
 await press('Z',['control']);
 await until('smoke.rows().length===2','Ctrl+Z brings it back');
 await press('Y',['control']);
 await until('smoke.rows().length===1','Ctrl+Y deletes it again');
 await press('Z',['control']);
 await until("smoke.rows().length===2&&smoke.rows()[1][1]==='Bloqueado'",'and Ctrl+Z once more');

 // Drag a row below the other.
 await js('smoke.dragOver(0,1,true)');await frame();
 await js('smoke.drop(1)');
 await until("smoke.rows()[0][0]==='Probar la voz'&&smoke.rows()[1][0]==='Escribir la doc'",'dragging a row moves it');

 // The states dialog: a rename renames the cells.
 await js("smoke.click('[data-notes-panel] [data-task-state=\"1\"]')");
 await until("smoke.has('[data-task-picker-edit]')",'the picker');
 await js("smoke.click('[data-task-picker-edit]')");
 await until("smoke.has('[data-task-states-dialog]')",'Edit statuses opens the dialog');
 await js("(()=>{const el=document.querySelectorAll('[data-task-state-name]')[1];el.focus();el.select()})()");
 await type('Haciendo');
 await js("smoke.click('[data-task-states-save]')");
 await until("!smoke.has('[data-task-states-dialog]')&&smoke.rows()[1][1]==='Haciendo'",'renaming a state renames its tasks');
 await until("smoke.saved().includes('[\"Haciendo\",\"working\"]')&&smoke.saved().includes('| Escribir la doc | Haciendo | Alta |')",'marker and cells saved');

 // Edit mode shows the Markdown; a raw edit shows in the table.
 await js("smoke.click('[data-notes-mode=edit]')");
 await until('smoke.editorText()!==null','Edit shows the editor');
 ok((await js('smoke.editorText()')).includes('| Escribir la doc | Haciendo | Alta |'),'the editor has the table as Markdown, with every change made in the table',await js('smoke.editorText()'));
 ok(await js('smoke.focusEditor()'),'focus the editor');
 await press('End',['control']);
 await type('| Desde el editor | hecho | |');
 await js("smoke.click('[data-notes-mode=split]')");
 await until("smoke.rows().length===3&&smoke.rows()[2][0]==='Desde el editor'",'Split: the table shows the raw edit');
 eq((await js('smoke.pills()'))[2],'done:Hecho','a state typed in any case matches its state');
 // Split: a table change goes into the editor at once.
 await js("smoke.click('[data-notes-panel] [data-task-state=\"2\"]')");
 await until("smoke.has('[data-task-picker-option=\"Por hacer\"]')",'picker in Split');
 await js("smoke.click('[data-task-picker-option=\"Por hacer\"]')");
 await until("(smoke.editorText()||'').includes('| Desde el editor | Por hacer | |')",'the editor shows the table change right away');
 await until("smoke.saved().includes('| Desde el editor | Por hacer | |')",'and it is saved');
 eq(await js('smoke.pressed()'),['split'],'Split is the pressed mode');
 eq(await js("smoke.attr('[data-note-tasks-toggle]','aria-pressed')"),'true','the task toggle stays on');
 await shot('task-notes-split');
 await js("smoke.click('[data-notes-mode=preview]')");
 await js('smoke.maximize(true)');
 await until("smoke.pressed().join()==='preview'&&!smoke.has('[data-notes-panel] [data-code-editor]')",'back to the table alone');
 await shot('task-notes-maximized');
 await js('smoke.maximize(false)');

 // Task mode off: the table stays as Markdown; on again: back to the table.
 await js("smoke.click('[data-note-tasks-toggle]')");
 await until("smoke.attr('[data-note-tasks-toggle]','aria-pressed')==='false'&&!smoke.has('[data-notes-panel] [data-task-grid]')",'the toggle turns task mode off');
 await until("smoke.saved().startsWith('<!-- snagentsos:tasks-off ')&&smoke.saved().includes('| Probar la voz | Bloqueado | |')",'the marker goes dormant, the table stays');
 ok(await js("smoke.has('[data-notes-panel] [data-note-preview] table')"),'the preview shows it as a Markdown table');
 ok(!(await js('smoke.previewText()')).includes('snagentsos'),'and never the dormant marker');
 await until('smoke.listTaskIcons()===0','the list drops the task mark');
 await js("smoke.click('[data-note-tasks-toggle]')");
 await until("smoke.has('[data-notes-panel] [data-task-grid]')&&smoke.rows().length===3",'on again, the same tasks');
 await until("smoke.saved().startsWith('<!-- snagentsos:tasks {')",'the marker is back');
 eq(await js('smoke.filters()'),['Todas 3','Por hacer1','Haciendo1','Hecho0','Bloqueado1'],'with the same custom states');
 // Insert below from the row menu opens the new row's task for typing.
 await js("smoke.click('[data-notes-panel] [data-task-grip=\"0\"]')");
 await until('smoke.menu().length===6','the row menu of the first task');
 await js("smoke.menuClick('Insertar abajo')");
 await until("smoke.rows().length===4&&smoke.activeIsInput()&&smoke.inputValue()===''",'an empty task below, its field open');
 await type('Nueva abajo');
 await press('Return');
 await until("smoke.rows()[1][0]==='Nueva abajo'&&smoke.rows()[1][1]==='Por hacer'",'typed into the inserted row, with the first state');
 await until("smoke.saved().includes('| Nueva abajo | Por hacer |')",'and saved');

 // A plain note: the editor comes back from Preview with what was typed.
 await js("smoke.click('[data-notes-new]')");
 await until("smoke.calls.noteCreates.length===2&&smoke.editorText()!==null",'a plain note opens in its editor');
 await js("window.__noteId=smoke.noteIds()[1]");
 ok(!(await js("smoke.has('[data-notes-panel] [data-task-grid]')"))&&(await js("smoke.attr('[data-note-tasks-toggle]','aria-pressed')"))==='false','a plain note has no table');
 ok(await js('smoke.focusEditor()'),'focus its editor');
 await type('uno dos');
 await js("smoke.click('[data-notes-mode=preview]')");
 await until("!smoke.has('[data-notes-panel] [data-code-editor]')",'Preview alone');
 await js("smoke.click('[data-notes-mode=edit]')");
 await until("smoke.editorText()!==null",'Edit again');
 eq(await js('smoke.editorText()'),'uno dos','the editor comes back with what was typed');
 ok(await js('smoke.focusEditor()'),'focus');
 await press('End',['control']);
 await type(' tres');
 await until("smoke.saved()==='uno dos tres'",'and the next keys save on top of it');

 // Two task notes (2.15.0): switching back and forth shows one table, the open note's, and writes nothing.
 await js("smoke.click('[data-notes-new-tasks]')");
 await until("smoke.calls.noteCreates.length===3&&smoke.has('[data-notes-panel] [data-task-grid]')",'a second task table');
 await js("window.__noteId=smoke.noteIds()[2]");
 await js("smoke.click('[data-notes-panel] [data-task-new]')");
 await until('smoke.activeIsInput()','its new task field');
 await type('Segunda nota');
 await press('Return');
 await press('Escape');
 await until("smoke.rows().length===1&&smoke.rows()[0][0]==='Segunda nota'",'the second note has its own task');
 await until("smoke.saved().includes('| Segunda nota | Por hacer |')",'and saves it');
 const writes=await js('smoke.calls.noteWrites.length');
 for(const [id,first,count] of [['n-1','Probar la voz',4],['n-3','Segunda nota',1],['n-1','Probar la voz',4],['n-3','Segunda nota',1],['n-1','Probar la voz',4]]){
  await js("smoke.click('[data-note-row=\""+id+"\"]')");
  await until("smoke.grids()===1&&smoke.rows().length==="+count+"&&smoke.rows()[0][0]==='"+first+"'",'switching to '+id+' shows its table alone');
 }
 await wait(700);
 eq(await js('smoke.calls.noteWrites.length'),writes,'switching notes writes nothing');
 await js("window.__noteId='n-1'");
 await shot('task-notes-switched');

 // The view sort: the Sort button, by state, then descending.
 eq(await js('smoke.sortState()'),'manual','no sort yet');
 await js("smoke.click('[data-notes-panel] [data-task-sort]')");
 await until('smoke.radios().length===6','the Sort menu');
 eq(await js('smoke.radios()'),['Manual (arrastrar)*','Tarea','Estado','Prioridad','Ascendente!','Descendente!'],'Manual, every column, and the direction (off while manual)');
 await js("smoke.radioClick('Estado')");
 await until("smoke.sortState()==='1:asc'",'sorted by state');
 eq((await js('smoke.rows()')).map((r)=>r[0]),['Nueva abajo','Desde el editor','Escribir la doc','Probar la voz'],'in the order of the states, ties in the manual order');
 await js("smoke.click('[data-notes-panel] [data-task-sort]')");
 await until('smoke.radios().length===6','the Sort menu again');
 eq(await js('smoke.radios()'),['Manual (arrastrar)','Tarea','Estado*','Prioridad','Ascendente*','Descendente'],'the checks follow the sort');
 await js("smoke.radioClick('Descendente')");
 await until("smoke.sortState()==='1:desc'",'descending');
 eq((await js('smoke.rows()')).map((r)=>r[0]),['Probar la voz','Escribir la doc','Nueva abajo','Desde el editor'],'the last state first');
 eq(await js('smoke.ariaSort()'),['','descending',''],'the state header shows the sort');
 await until("smoke.saved().startsWith('<!-- snagentsos:tasks {\"states\":[[\"Por hacer\",\"idle\"],[\"Haciendo\",\"working\"],[\"Hecho\",\"done\"],[\"Bloqueado\",\"action\"]],\"sort\":[1,\"desc\"]} -->')",'the sort is saved in the marker');
 ok(await js("smoke.saved().includes('| Probar la voz | Bloqueado | |\\n| Nueva abajo | Por hacer | |\\n| Escribir la doc | Haciendo | Alta |\\n| Desde el editor | Por hacer | |')"),'and the file keeps the manual order',await js('smoke.saved()'));
 // A state change moves the row to its place.
 await js("smoke.click('[data-notes-panel] [data-task-state=\"3\"]')");
 await until("smoke.has('[data-task-picker-option=\"Bloqueado\"]')",'the picker on a sorted table');
 await js("smoke.click('[data-task-picker-option=\"Bloqueado\"]')");
 await until("JSON.stringify(smoke.rows().map((r)=>r[0]))===JSON.stringify(['Probar la voz','Desde el editor','Escribir la doc','Nueva abajo'])",'a new state moves the task to its group');
 // The sort stays with the note.
 await js("smoke.click('[data-note-row=\"n-3\"]')");
 await until("smoke.grids()===1&&smoke.rows()[0][0]==='Segunda nota'&&smoke.sortState()==='manual'",'the other note has no sort');
 await js("smoke.click('[data-note-row=\"n-1\"]')");
 await until("smoke.grids()===1&&smoke.sortState()==='1:desc'&&smoke.rows()[1][0]==='Desde el editor'",'back on the first note, its sort');
 await shot('task-notes-sorted');

 // Moving a row while sorted asks to remove the sort; yes keeps the order on screen, with the move.
 await js('smoke.dragOver(0,2,true)');await frame();
 await js('smoke.drop(2)');
 await until('smoke.hasConfirm()','a drag while sorted asks first');
 await js('smoke.confirm()');
 await until("smoke.sortState()==='manual'",'the sort is gone');
 eq((await js('smoke.rows()')).map((r)=>r[0]),['Desde el editor','Escribir la doc','Probar la voz','Nueva abajo'],'the order on screen, with the move, is the manual one');
 await until("smoke.saved().includes('| Desde el editor | Bloqueado | |\\n| Escribir la doc | Haciendo | Alta |\\n| Probar la voz | Bloqueado | |\\n| Nueva abajo | Por hacer | |')&&!smoke.saved().split('\\n')[0].includes('sort')",'saved: rows in that order, no sort in the marker');
 ok(await js("smoke.focus('[data-notes-panel] [data-task-cell=\"0:1\"]')"),'focus on the table');
 await press('Z',['control']);
 await until("smoke.sortState()==='1:desc'&&smoke.rows()[0][0]==='Probar la voz'",'one Ctrl+Z brings the sort back');
 await press('Y',['control']);
 await until("smoke.sortState()==='manual'&&smoke.rows()[0][0]==='Desde el editor'",'and Ctrl+Y removes it again');

 // Alt+Down and Alt+Up move the focused task; the focus goes with it.
 ok(await js("smoke.focus('[data-notes-panel] [data-task-cell=\"0:0\"]')"),'focus the first task');
 await press('Down',['alt']);
 await until("smoke.rows()[1][0]==='Desde el editor'&&smoke.activeCell()==='1:0'",'Alt+Down moves it down, the focus follows');
 await press('Up',['alt']);
 await until("smoke.rows()[0][0]==='Desde el editor'&&smoke.activeCell()==='0:0'",'Alt+Up moves it back');
 // The row menu moves too.
 await js("smoke.click('[data-notes-panel] [data-task-grip=\"3\"]')");
 await until('smoke.menu().length===6','the row menu of the last task');
 eq(await js("[...document.querySelectorAll('[role=menu] [role=menuitem]')].filter((b)=>b.getAttribute('aria-disabled')==='true').map((b)=>b.textContent)"),['Bajar'],'the last task cannot go down');
 await js("smoke.menuClick('Subir')");
 await until("smoke.rows()[2][0]==='Nueva abajo'&&smoke.rows()[3][0]==='Probar la voz'",'Move up from the row menu');
 // The column menu sorts too, and the chip's X removes it.
 await js("smoke.click('[data-notes-panel] [data-task-col-button=\"0\"]')");
 await until("smoke.menu().includes('Ordenar descendente')",'the column menu offers the sort');
 await js("smoke.menuClick('Ordenar descendente')");
 await until("smoke.sortState()==='0:desc'",'sorted by task, descending');
 eq((await js('smoke.rows()')).map((r)=>r[0]),['Probar la voz','Nueva abajo','Escribir la doc','Desde el editor'],'by the task text');
 await js("smoke.click('[data-notes-panel] [data-task-col-button=\"0\"]')");
 await until("smoke.menu().includes('Quitar el orden')",'the sorted column offers to remove it');
 await press('Escape');
 await until('smoke.menu().length===0','menu closed');
 await js("smoke.click('[data-notes-panel] [data-task-sort-clear]')");
 await until("smoke.sortState()==='manual'&&smoke.rows()[0][0]==='Desde el editor'",'the X goes back to the manual order');
 // A filter turns moving off (the menu has no Move up / Move down).
 await js("smoke.click('[data-notes-panel] [data-task-filter=\"Bloqueado\"]')");
 await until('smoke.rows().length===2','filtered');
 await js("smoke.click('[data-notes-panel] [data-task-grip=\"0\"]')");
 await until('smoke.menu().length===4','the row menu while filtered');
 ok(!(await js("smoke.menu().includes('Subir')")),'no moves while filtered');
 await press('Escape');
 await js("smoke.click('[data-notes-panel] [data-task-filter=\"all\"]')");
 await until('smoke.rows().length===4','all again');

 if(failures.length)throw new Error(failures.join('\n'));
 console.log('PASS: '+n+' task note UI checks (new task table, quick entry, state picker pick and create, new column renamed, Tab, filter, row menu, undo and redo, drag, states dialog rename, Edit and Split in step with the table, toggle off and on, list mark, read-only table, editor back from Preview with the typed text, two task notes switched with one table, view sort, move while sorted, Alt+arrows, row menu moves); screenshots '+__dirname);
 w.destroy();app.quit();
}).catch((e)=>{console.error(e);app.exit(1)});
`
fs.writeFileSync(path.join(dir, 'main.cjs'), main)
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
const res = spawnSync(require('electron'), [path.join(dir, 'main.cjs')], { env, windowsHide: true, encoding: 'utf8', timeout: 240000 })
process.stdout.write(res.stdout ?? ''); if (res.status !== 0) process.stderr.write(res.stderr ?? '')
process.exitCode = res.status ?? 1
