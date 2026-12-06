// Notes windows (app 2.14.0) in isolated hidden Electron windows, driven with
// real key events, over fake window.snApi calls and in-memory notes.
//  - The Notes window (NotesWindowApp, the page with ?view=notes): the
//    workspace name in its title bar and the window title, the note from the
//    query, the list toggle (kept), the pin, full screen by button and F11,
//    a task marked done and saved, Copy path instead of Insert path, a note
//    sent by main, the look, language and name pushed again, the controls.
//  - The main window (the production WorkspaceView): "Open in a window" saves
//    the pending text first, opens the window on that note and closes the
//    drawer; while the window is open the Notes button, Ctrl+Shift+M and
//    `snaos notes open` focus it and open no drawer; a drawer open when the
//    window appears closes; with the window gone the drawer is back.
// Needs `npm run build` first (CSS). No user config or file is touched.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path')
const { spawnSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')
const { buildSync } = require('esbuild')
const root = path.resolve(__dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snagentsos-notes-window-ui-'))
const assets = path.join(root, 'out/renderer/assets')
const css = fs.readdirSync(assets).find((f) => /^index-.*\.css$/.test(f))
if (!css) throw new Error('Run npm run build first')

const harness = String.raw`
import React from 'react'; import {createRoot} from 'react-dom/client';
import {WorkspaceView} from './src/renderer/components/workspace/WorkspaceView';
import NotesWindowApp from './src/renderer/components/notes/NotesWindowApp';
import {I18nProvider} from './src/renderer/i18n';
import {useAppStore} from './src/renderer/lib/store';
import {useGlobalKeys} from './src/renderer/lib/useGlobalKeys';
import {applyTheme} from './src/renderer/themes/applyTheme';
import {openSidePanel, openNoteInPanel, dropNotesPanel} from './src/renderer/lib/sidePanels';
import {initNotesWindows} from './src/renderer/lib/notesWindows';
import {isNotesWindowSearch} from './src/shared/notesWindow';
import {isTaskNote} from './src/shared/taskNote';

const log = [];
const calls = { noteWrites: [], opens: [], onTop: [], full: 0, win: [], clip: [], ctx: [] };
const subs = { pty: [], popped: [], ctx: [], show: [], full: [] };
const noop = () => () => {};
const fallback = (base) => new Proxy(base, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' ? fallback(noop) : undefined) });
let revN = 1;
const TASKS = '<!-- snagentsos:tasks {"states":[["Por hacer","idle"],["En curso","working"],["Hecho","done"]]} -->\n# Tareas\n\n| Tarea | Estado |\n| --- | --- |\n| Escribir | Por hacer |\n| Probar | En curso |\n';
const notes = {
  'n-1': { id: 'n-1', title: 'Tareas', updatedAt: 2000, size: TASKS.length, rev: 'r1', text: TASKS, path: 'C:\\data\\notes\\w1\\n-1.md' },
  'n-2': { id: 'n-2', title: 'Plan', updatedAt: 1000, size: 12, rev: 'r2', text: '# Plan\n\nhola', path: 'C:\\data\\notes\\w1\\n-2.md' },
};
const metaOf = (n) => { const { text, path, ...m } = n; return { ...m, ...(isTaskNote(text) ? { tasks: true } : {}) } };
const titleOf = (text) => (text.match(/^#\s+(.+)$/m) || [])[1] || '';
let fullOn = false;
window.snApi = fallback({
  platform: 'win32',
  filePath: () => '',
  pty: fallback({ reattach: async () => null, spawn: async (r) => ({ ptyId: 'pty-' + r.paneId }), onData: (cb) => { subs.pty.push(cb); return () => {} }, onExit: noop, write() {}, resize() {}, flow() {}, kill: async () => {} }),
  system: fallback({ onDisplayRecovered: noop, openExternal() {} }),
  status: fallback({ reportTitle() {} }),
  git: fallback({ setWatch() {}, setConfig() {}, refresh() {}, onUpdate: () => () => {}, setPanel() {}, info: async () => ({ available: true }), status: async () => null }),
  files: fallback({ root: async () => ({ ok: false, error: 'no_root' }), watch() {}, onChanged: noop }),
  clipboard: { writeText: (t) => calls.clip.push(t), readText: async () => '' },
  wsNotes: {
    list: async () => ({ ok: true, notes: Object.values(notes).map(metaOf).sort((a, b) => b.updatedAt - a.updatedAt) }),
    read: async ({ noteId }) => (notes[noteId] ? { ok: true, note: { ...notes[noteId], ...metaOf(notes[noteId]) } } : { ok: false, error: 'not_found' }),
    write: async (req) => {
      calls.noteWrites.push(req); log.push('write:' + req.noteId);
      const n = notes[req.noteId];
      if (!n) return { ok: false, error: 'not_found' };
      if (req.baseRev !== undefined && req.baseRev !== n.rev) return { ok: false, error: 'conflict', current: { ...n } };
      Object.assign(n, { text: req.text, title: titleOf(req.text), rev: 'r' + ++revN, updatedAt: Date.now() });
      return { ok: true, note: metaOf(n) };
    },
    create: async () => ({ ok: false, error: 'io' }),
    delete: async () => ({ ok: true }), open: async () => true, prune() {},
    onChanged: noop,
  },
  notesWindow: {
    open: (ws, note) => { calls.opens.push([ws, note ?? null]); log.push('open:' + ws + ':' + (note ?? '')) },
    list: async () => [],
    onChanged: (cb) => { subs.popped.push(cb); return () => {} },
    context: async (ws) => { calls.ctx.push(ws); return { settings: { theme: 'midnight', language: 'es', fontSize: 14 }, workspace: { id: 'w1', name: 'Repo' } } },
    onContextChanged: (cb) => { subs.ctx.push(cb); return () => {} },
    onShowNote: (cb) => { subs.show.push(cb); return () => {} },
  },
  window: {
    minimize: () => calls.win.push('min'), maximize: () => calls.win.push('max'), close: () => calls.win.push('close'),
    isMaximized: async () => false, onMaximizeChange: noop, reveal: () => calls.win.push('reveal'),
    setAlwaysOnTop: (on) => calls.onTop.push(on), isAlwaysOnTop: async () => false,
    toggleFullScreen: () => { calls.full++; fullOn = !fullOn; subs.full.forEach((cb) => cb(fullOn)) },
    isFullScreen: async () => false, onFullScreenChange: (cb) => { subs.full.push(cb); return () => {} },
  },
});
window.addEventListener('error', (e) => { window.__err = String(e.message) });
const q = (s) => document.querySelector(s);
const qa = (s) => [...document.querySelectorAll(s)];
const common = {
  calls, log, notes,
  click: (s) => { const el = q(s); if (!el) return false; el.click(); return true },
  has: (s) => !!q(s),
  text: (s) => q(s)?.textContent ?? null,
  attr: (s, a) => q(s)?.getAttribute(a) ?? null,
  rows: () => qa('[data-notes-panel] [data-task-row]').map((r) => [...r.querySelectorAll('[data-task-cell]')].map((c) => c.textContent)),
  body: () => document.body.innerText,
  focusEditor: () => { const cm = q('[data-notes-panel] [data-code-editor] .cm-content'); if (!cm) return false; cm.focus(); return document.activeElement === cm },
};

if (isNotesWindowSearch(location.search)) {
  createRoot(document.getElementById('root')).render(<NotesWindowApp />);
  window.smoke = { ...common,
    page: 'notes',
    ready: () => !!q('[data-notes-window]') && !!q('[data-note-title]'),
    title: () => q('[data-notes-window-title]')?.textContent ?? null,
    docTitle: () => document.title,
    noteTitle: () => q('[data-note-title]')?.textContent ?? null,
    showNote: (id) => subs.show.forEach((cb) => cb(id)),
    pushContext: (ctx) => subs.ctx.forEach((cb) => cb(ctx)),
    scheme: () => document.documentElement.style.colorScheme,
    listKey: () => localStorage.getItem('snagentsos.notesWindow.listHidden'),
  };
} else {
  const ws = { id: 'w1', name: 'Repo', cwd: 'C:\\fixture', panes: [{ id: 'shell', type: 'shell', title: 'Consola', icon: 'terminal' }] };
  useAppStore.setState({ hydrated: true, activeWorkspaceId: 'w1', workspaces: [ws] });
  applyTheme('midnight');
  initNotesWindows((ids) => ids.forEach(dropNotesPanel));
  function Keys() { useGlobalKeys(); return null }
  function Main() {
    return <div style={{ height: '100vh' }} className="flex flex-col bg-bg-primary text-text-primary"><Keys /><div className="flex min-h-0 w-full flex-1 overflow-hidden bg-bg-primary"><main className="relative min-w-0 flex-1"><WorkspaceView workspace={ws} isActive /></main></div></div>;
  }
  createRoot(document.getElementById('root')).render(<I18nProvider lang="es"><Main /></I18nProvider>);
  window.smoke = { ...common,
    page: 'main',
    ready: () => subs.pty.length >= 1,
    drawer: () => q('[data-drawer]')?.dataset.drawer ?? null,
    openNotes: () => openSidePanel('notes'),
    openNote: (id) => openNoteInPanel('w1', id),
    popped: (ids) => subs.popped.forEach((cb) => cb(ids)),
  };
}
`

buildSync({ stdin: { contents: harness, resolveDir: root, loader: 'tsx' }, bundle: true, platform: 'browser', format: 'iife', outfile: path.join(dir, 'renderer.js'), alias: { '@shared': path.join(root, 'src/shared'), '@': path.join(root, 'src/renderer') }, jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'process.env.NODE_ENV': '"production"' } })
fs.writeFileSync(path.join(dir, 'index.html'), `<html><head><meta charset="utf-8"><link rel="stylesheet" href="${pathToFileURL(path.join(assets, css))}"></head><body><div id="root"></div><script src="renderer.js"></script></body></html>`)

const main = String.raw`
const {app,BrowserWindow}=require('electron');const fs=require('fs'),path=require('path');
app.setPath('userData',path.join(__dirname,'profile'));
// Two pages one after the other: closing the first must not quit the app.
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 let n=0;const failures=[];
 const ok=(c,label,extra)=>{if(!c)throw new Error(label+(extra!==undefined?' :: '+JSON.stringify(extra):''));n++};
 const eq=(a,b,label)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(label+': got '+JSON.stringify(a)+' expected '+JSON.stringify(b));n++};
 const wait=(ms)=>new Promise((r)=>setTimeout(r,ms));
 const page=async(query)=>{
  const w=new BrowserWindow({width:1280,height:800,show:false,webPreferences:{sandbox:true,backgroundThrottling:false}});
  w.webContents.on('console-message',(_e,level,message)=>{if(level>=3)failures.push(message)});
  const js=(s)=>w.webContents.executeJavaScript(s).catch(async(e)=>{const m=await w.webContents.executeJavaScript('(window.__err||"")+" | "+(document.body.innerText||"").slice(0,400)').catch(()=>'?');throw new Error('js failed: '+s.slice(0,120)+' :: '+m)});
  const frame=()=>js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const shot=async(name)=>{await frame();await wait(150);fs.writeFileSync(path.join(__dirname,name+'.png'),(await w.webContents.capturePage()).toPNG())};
  const press=async(keyCode,modifiers=[])=>{w.webContents.sendInputEvent({type:'keyDown',keyCode,modifiers});if(keyCode==='Return')w.webContents.sendInputEvent({type:'char',keyCode:String.fromCharCode(13),modifiers});w.webContents.sendInputEvent({type:'keyUp',keyCode,modifiers});await frame();await wait(60)};
  const type=async(text)=>{for(const ch of text){w.webContents.sendInputEvent({type:'char',keyCode:ch});await wait(5)}await frame();await wait(40)};
  const until=async(expr,label,ms=4000)=>{for(let t=0;t<ms;t+=50){if(await js(expr))return;await wait(50)}throw new Error('timeout: '+label+' ('+JSON.stringify(await js(expr))+')')};
  await w.loadFile(path.join(__dirname,'index.html'),query?{query}:undefined);
  w.webContents.focus();
  return {w,js,frame,shot,press,type,until};
 };

 // ---------- the Notes window ----------
 {
  const {w,js,shot,press,until}=await page({view:'notes',ws:'w1',note:'n-1'});
  await until('smoke.page==="notes"&&smoke.ready()','the Notes window shows its note');
  eq(await js('smoke.calls.ctx'),['w1'],'it asks main for its context');
  eq(await js('smoke.title()'),'Notas - Repo','the title bar has the workspace name');
  eq(await js('smoke.docTitle()'),'Notas - Repo','and so does the window title');
  eq(await js('smoke.noteTitle()'),'Tareas','it opens on the note in its query');
  ok(await js("smoke.has('[data-notes-panel] [data-task-grid]')"),'a task note opens on its table');
  eq(await js('smoke.scheme()'),'dark','the look from main is applied');
  eq(await js('smoke.rows()'),[['Escribir','Por hacer'],['Probar','En curso']],'the tasks');
  ok(!(await js("smoke.has('[data-drawer]')")),'no drawer chrome around it');
  await shot('notes-window');

  // The list toggle, kept for the next window.
  ok(await js("smoke.has('[data-notes-list]')"),'the notes list shows');
  await js("smoke.click('[data-notes-window-list]')");
  await until("!smoke.has('[data-notes-list]')",'the toggle hides the list');
  eq(await js('smoke.listKey()'),'1','and keeps it hidden');
  await shot('notes-window-no-list');
  await js("smoke.click('[data-notes-window-list]')");
  await until("smoke.has('[data-notes-list]')",'and shows it again');
  eq(await js('smoke.listKey()'),'0','kept shown');

  // Pin and full screen.
  await js("smoke.click('[data-notes-window-pin]')");
  await until("smoke.attr('[data-notes-window-pin]','aria-pressed')==='true'",'the pin is on');
  eq(await js('smoke.calls.onTop'),[true],'it asks main to stay on top');
  await js("smoke.click('[data-notes-window-pin]')");
  await until("smoke.attr('[data-notes-window-pin]','aria-pressed')==='false'",'and off');
  eq(await js('smoke.calls.onTop'),[true,false],'and to stop');
  await js("smoke.click('[data-notes-window-fullscreen]')");
  await until("smoke.attr('[data-notes-window-fullscreen]','data-notes-window-fullscreen')==='on'",'the full screen button turns it on');
  eq(await js("smoke.attr('[data-notes-window-fullscreen]','aria-label')"),'Salir de pantalla completa (F11)','its label offers to leave');
  await press('F11');
  await until("smoke.attr('[data-notes-window-fullscreen]','data-notes-window-fullscreen')==='off'",'F11 turns it off');
  eq(await js('smoke.calls.full'),2,'both asked main');

  // Mark a task done: saved into the note.
  await js("smoke.click('[data-notes-panel] [data-task-state=\"0\"]')");
  await until("smoke.has('[data-task-picker]')",'a click on a state opens the picker');
  await js("smoke.click('[data-task-picker-option=\"Hecho\"]')");
  await until("smoke.rows()[0][1]==='Hecho'",'the task is done');
  await until("smoke.notes['n-1'].text.includes('| Escribir | Hecho |')",'and saved into the note');

  // Copy path instead of Insert path.
  ok(!(await js("smoke.has('[data-note-insert]')")),'no Insert path (no console here)');
  await js("smoke.click('[data-note-copy-path]')");
  eq(await js('smoke.calls.clip'),['C:\\data\\notes\\w1\\n-1.md'],'Copy path copies the note path');
  await until("smoke.body().includes('Ruta copiada')",'with a toast');

  // A note sent by main.
  await js("smoke.showNote('n-2')");
  await until("smoke.noteTitle()==='Plan'",'main shows another note here');

  // The look, the language and the name again.
  await js("smoke.pushContext({settings:{theme:'light',language:'en'},workspace:{id:'w1',name:'Renamed'}})");
  await until("smoke.title()==='Notes - Renamed'",'a config save renames and translates the window');
  eq(await js('smoke.docTitle()'),'Notes - Renamed','the window title too');
  eq(await js('smoke.scheme()'),'light','and changes its look');
  eq(await js("smoke.attr('[data-notes-window-list]','aria-label')"),'Hide the notes list','its buttons follow the language');
  await shot('notes-window-light');

  // The window controls.
  await js("smoke.click('[data-window-minimize]')");await js("smoke.click('[data-window-maximize]')");await js("smoke.click('[data-window-close]')");
  eq(await js('smoke.calls.win'),['min','max','close'],'minimize, maximize and close');
  w.destroy();
 }

 // ---------- the main window ----------
 {
  const {w,js,shot,press,type,until}=await page(null);
  await until('smoke.page==="main"&&smoke.ready()','the console mounted');
  await js('smoke.openNotes()');
  await until("smoke.drawer()==='notes'&&smoke.has('[data-note-title]')",'the Notes drawer opens');
  ok(await js("smoke.has('[data-notes-popout]')"),'it offers Open in a window');
  eq(await js("smoke.attr('[data-notes-popout]','aria-label')"),'Abrir en una ventana','in Spanish');
  ok(await js("smoke.has('[data-note-insert]')")&&!(await js("smoke.has('[data-note-copy-path]')")),'the drawer keeps Insert path');
  await js("smoke.click('[data-note-row=\"n-2\"]')");
  await until("smoke.text('[data-note-title]')==='Plan'&&smoke.has('[data-notes-panel] [data-code-editor]')",'a plain note in its editor');
  ok(await js('smoke.focusEditor()'),'focus its editor');
  await press('End',['control']);
  await type(' y chau');
  await js("smoke.click('[data-notes-popout]')");
  await until('smoke.calls.opens.length===1','Open in a window asks main');
  eq(await js('smoke.calls.opens'),[['w1','n-2']],'on the note on screen');
  ok(await js("smoke.log.indexOf('write:n-2')>=0&&smoke.log.indexOf('write:n-2')<smoke.log.indexOf('open:w1:n-2')"),'the typed text is saved before the window opens',await js('smoke.log'));
  ok(await js("smoke.notes['n-2'].text==='# Plan\\n\\nhola y chau'"),'all of it');
  await until("smoke.drawer()===null",'the drawer closes');

  // Main says the window is open: the Notes button focuses it.
  await js("smoke.popped(['w1'])");
  await until("smoke.attr('[data-notes-button]','data-notes-popped')==='true'",'the Notes button knows');
  eq(await js("smoke.attr('[data-notes-button]','aria-pressed')"),'true','and shows as on');
  eq(await js("smoke.attr('[data-notes-button]','aria-label')"),'Notas (en su ventana)','its label says where');
  await shot('main-notes-popped');
  await js("smoke.click('[data-notes-button]')");
  await until('smoke.calls.opens.length===2','the Notes button focuses the window');
  eq(await js('smoke.calls.opens[1]'),['w1',null],'with no note');
  eq(await js('smoke.drawer()'),null,'no drawer');
  await press('M',['control','shift']);
  await until('smoke.calls.opens.length===3','Ctrl+Shift+M too');
  eq(await js('smoke.drawer()'),null,'still no drawer');
  await js("smoke.openNote('n-1')");
  await until('smoke.calls.opens.length===4','snaos notes open goes to the window');
  eq(await js('smoke.calls.opens[3]'),['w1','n-1'],'on its note');
  eq(await js('smoke.drawer()'),null,'and opens no drawer');

  // Window gone: the drawer is back; a drawer open when a window appears closes.
  await js("smoke.popped([])");
  await until("smoke.attr('[data-notes-button]','data-notes-popped')===null",'the window closed');
  await js("smoke.click('[data-notes-button]')");
  await until("smoke.drawer()==='notes'",'the Notes button opens the drawer again');
  eq(await js('smoke.calls.opens.length'),4,'without asking for a window');
  await js("smoke.popped(['w1'])");
  await until("smoke.drawer()===null",'a window opened elsewhere closes the Notes drawer');
  w.destroy();
 }

 if(failures.length)throw new Error(failures.join('\n'));
 console.log('PASS: '+n+' notes window UI checks (Notes window: name in its title bar and window title, note from the query, list toggle kept, pin, full screen by button and F11, a task marked done and saved, Copy path, a note sent by main, look, language and name pushed again, window controls; main window: Open in a window saves first, opens on that note and closes the drawer, the Notes button, Ctrl+Shift+M and snaos notes open focus the window, the drawer back when it closes, a drawer closed when a window appears); screenshots '+__dirname);
 app.quit();
}).catch((e)=>{console.error(e);app.exit(1)});
`
fs.writeFileSync(path.join(dir, 'main.cjs'), main)
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE
const res = spawnSync(require('electron'), [path.join(dir, 'main.cjs')], { env, windowsHide: true, encoding: 'utf8', timeout: 240000 })
process.stdout.write(res.stdout ?? ''); if (res.status !== 0) process.stderr.write(res.stderr ?? '')
process.exitCode = res.status ?? 1
