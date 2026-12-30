import { fileKey, inTree, joinFile } from '../domain/filePath';
import { forEditing } from '../editor/graph';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import type { Flowchart, ViewState } from '../models/types';
import { createFlowchart } from '../models/flowchart';
import { defaultView, readV2, serializePlot } from '../domain/document';
import { openSource, type Migration } from '../domain/open';
import { MigrationDialog, SourceDialog } from '../components/SourceDialog';
import type { UseUndoRedoResult } from './useUndoRedo';

type Pending = { migration: Migration; path: string; copy: boolean };
const prefix = 'plot-v2-draft/';
const basename = (path: string) => path.split(/[\\/]/).pop()!;
const parent = (path: string) => path.slice(0, path.length - basename(path).length);
const friendly = (error: unknown) => error instanceof Error ? error.message : String(error);

function drafts() {
  return Object.keys(localStorage).filter(k => k.startsWith(prefix)).map(key => {
    const value = localStorage.getItem(key)!;
    try {
      const { title, time } = JSON.parse(value);
      return { key, title: String(title), time: Number(time) };
    } catch { return { key, title: '损坏的草稿', time: 0 }; }
  }).sort((a,b) => b.time - a.time);
}

export function usePlotFiles(history: UseUndoRedoResult<Flowchart>, view: MutableRefObject<ViewState | null>) {
  const { state, stateRef, switchDocument } = history;
  const [path, setPath] = useState<string | null>(null);
  const [project, setProject] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending>();
  const [future, setFuture] = useState<string>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [recover, setRecover] = useState(false);
  const [saved, setSaved] = useState(() => serializePlot(state));
  const [revision, refresh] = useState(0);
  const [tabs,setTabs]=useState<string[]>(()=>{try{const list=JSON.parse(localStorage.getItem('plot-tabs')||'[]');return Array.isArray(list)?list.filter(item=>typeof item==='string'):[];}catch{return [];}});
  function updateTabs(list:string[]){
    const recent=Array.from(new Map(list.map(file => [fileKey(file),file])).values()).slice(-12);
    setTabs(recent);
    try{localStorage.setItem('plot-tabs',JSON.stringify(recent))}catch{setNotice('无法记住标签页');}
  }
  useEffect(()=>{if(path&&!tabs.some(t=>fileKey(t)===fileKey(path)))updateTabs([...tabs,path]);},[path]);
  const [session, resetCanvas] = useState(0);
  const [draftCount, count] = useState(() => drafts().length);
  const rawDisk = useRef<string>();
  const protectedPath = useRef<string>();
  const draftKey = useRef(prefix + crypto.randomUUID());
  const busy = useRef(false);
  const blocked = useRef(false);
  const composing = useRef(false);
  useEffect(() => {
    const start = () => { composing.current = true; };
    const end = () => { composing.current = false; };
    document.addEventListener('compositionstart', start);
    document.addEventListener('compositionend', end);
    document.addEventListener('focusout', end);
    return () => {
      document.removeEventListener('compositionstart', start);
      document.removeEventListener('compositionend', end);
      document.removeEventListener('focusout', end);
    };
  }, []);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [drafted, setDrafted] = useState<string>();
  // Pan/zoom and reading positions live outside the document and its undo stack.

  const snapshot = () => serializePlot(stateRef.current);
  const current = useMemo(() => serializePlot(state), [state]);
  const dirty = current !== saved;

  const status = saving ? '保存中…' : failed ? '保存失败' : path
    ? dirty ? '有修改' : '已保存'
    : !dirty ? '新建草稿' : drafted === current ? '仅本机草稿' : '尚未存盘';
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  function remember(data: string) {
    localStorage.setItem(draftKey.current, JSON.stringify({
      title: path ? basename(path) : stateRef.current.plot.title, time: Date.now(), data,
    }));
    setDrafted(data);
    count(drafts().length);
  }

  function forget(key: string) {
    localStorage.removeItem(key);
    count(drafts().length);
  }

  async function run(action: () => Promise<void>) {
    if (busy.current || composing.current) return;
    busy.current = true;
    setNotice('');
    try { await action(); }
    catch (err) { setError(friendly(err)); }
    finally { busy.current = false; }
  }

  async function overwrite(data: string) {
    readV2(JSON.parse(data));
    if (data === saved) return;
    setSaving(true);
    try {
      const result = await window.electronAPI.saveFileToPath(path!, data, rawDisk.current);
      if (!result.success) throw Error(result.error || '无法保存文件，请另存副本');
      setFailed(false);
    } catch (err) {
      blocked.current = true;
      setFailed(true);
      throw err;
    } finally { setSaving(false); }
    rawDisk.current = data;
    blocked.current = false;
    setSaved(data);
    if (snapshot() === data) forget(draftKey.current);
  }

  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => {
      const data = snapshot();
      if (data === saved) return;
      event.preventDefault();
      event.returnValue = false;
      try { remember(data); } catch { setNotice('恢复空间不足，请手动另存'); }
    };
    window.addEventListener('beforeunload', unload);
    if (!dirty) {
      if (localStorage.getItem(draftKey.current)) forget(draftKey.current);
      return () => window.removeEventListener('beforeunload', unload);
    }
    const backup = setTimeout(() => {
      if (composing.current) return;
      try { remember(snapshot()); }
      catch { setNotice('恢复空间不足，请手动另存'); }
    }, 250);
    const auto = setInterval(() => {
      // Text transactions last until blur. Save idle text without committing undo history.
      const dragging = history.isTransactionActive() && !document.activeElement?.matches('input, textarea');
      if (!path || busy.current || blocked.current || document.querySelector('dialog[open]') || composing.current || dragging) return;
      void run(async () => {
        try { await overwrite(snapshot()); }
        catch (err) { blocked.current = true; throw err; }
      });
    }, 2000);
    return () => {
      clearTimeout(backup);
      clearInterval(auto);
      window.removeEventListener('beforeunload', unload);
    };
  }, [state, saved, path, dirty]);

  async function leave() {
    const data = snapshot();
    if (data === saved) return;
    if (path) {
      if (blocked.current) throw Error('上次保存失败，请先另存副本。');
      await overwrite(data);
      if (data !== snapshot()) throw Error("保存时内容发生变化，请再次切换文档。");
    }
    else remember(data);
  }

  function activate(chart: Flowchart, file: string | null, raw?: string, original?: string, existingDraft?: string) {
    chart = forEditing(chart);
    const pos = chart.viewState ?? defaultView;
    view.current = pos;
    setFailed(false);
    setDrafted(undefined);
    switchDocument(chart, path && fileKey(path), file && fileKey(file), raw, rawDisk.current);
    resetCanvas(n => n + 1);
    setPath(file);
    rawDisk.current = raw;
    protectedPath.current = original;
    draftKey.current = existingDraft ?? prefix + crypto.randomUUID();
    blocked.current = false;
    setSaved(!file && (original || existingDraft) ? '' : serializePlot(chart));
    setNotice(original ? (file ? '已导入副本' : '原件受保护，请另存新版') : '');
  }

  async function chooseTarget(chart: Flowchart, data: string, copy: boolean, original?: string) {
    readV2(JSON.parse(data));
    const title = (original ? basename(original).replace(/(\.plot)?\.json(\.bak)?$/i, '') : chart.plot.title)
      .replace(/[\\/:*?"<>|]/g, '_').trim() || '未命名流程图';
    const folder = project || (path && parent(path)) || (original && parent(original)) || '';
    const suggestion = joinFile(folder, title + (copy ? ' - 副本' : '') + '.plot.json');
    const exclude = [path, protectedPath.current, original].filter((v): v is string => !!v);
    setSaving(true);
    const result = await window.electronAPI.saveFile(data, suggestion, exclude).finally(() => setSaving(false));
    if (!result.success || !result.path) return;
    refresh(n => n + 1);
    return result.path;
  }

  const save = (mode: 'save' | 'as' | 'export' = 'save') => run(async () => {
    const chart = stateRef.current;
    const data = snapshot();
    if (!window.electronAPI) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
      link.download = chart.plot.title + '.plot.json';
      link.click();
      URL.revokeObjectURL(link.href);
      return;
    }
    if (mode === 'save' && path && !failed) {
      await overwrite(data);
      return;
    }
    if (mode === 'export' && chart.nodes.some(n => n.tag === 'comment' || n.rows?.some(row => row.kind === 'comment')) &&
      !confirm('可编辑源稿含备注，接收者可以看到。继续导出？')) return;
    const target = await chooseTarget(chart, data, mode === 'export' || !!path);
    if (!target) return;
    if (mode === 'export') {
      setNotice('已导出副本，继续编辑原稿 · ' + basename(target));
      return;
    }
    if (snapshot() === data) forget(draftKey.current);
    if (path) protectedPath.current = path;
    setPath(target);
    rawDisk.current = data;
    blocked.current = false;
    setSaved(data);
    setFailed(false);
  });


  async function accept(chart: Flowchart, file: string, copy: boolean, raw?: string) {
    await leave();
    if (copy) {
      const data = serializePlot(forEditing(chart));
      const target = await chooseTarget(chart, data, true, file);
      if (!target) return;
      activate(chart, target, data, file);
    } else if (!raw || !/\.plot\.json$/i.test(file)) {
      activate(chart, null, undefined, file);
    } else {
      activate(chart, file, raw);
    }
    setPending(undefined);
  }

  const open = (file?: string, copy = false) => run(async () => {
    if (!window.electronAPI) throw Error('请使用桌面版打开本地文件');
    if (file && path && fileKey(file) === fileKey(path)) return;
    const result = file ? await window.electronAPI.loadFileFromPath(file) : await window.electronAPI.loadFile();
    if (!result.success && !file) return;
    if (!result.path || result.data === undefined) throw Error('文件读取失败');
    if (path && fileKey(result.path) === fileKey(path)) {
      if (copy) await accept(stateRef.current, result.path, true);
      return;
    }
    const parsed = openSource(result.data, basename(result.path));
    if (parsed.kind === 'future') setFuture(parsed.source);
    else if (parsed.kind === 'migration') setPending({ migration: parsed, path: result.path, copy });
    else await accept(parsed.chart, result.path, copy, result.data);
  });

  const openLesson = (source: string) => run(async () => {
    const chart = readV2(JSON.parse(source));
    await leave();
    activate(chart, null);
    setNotice('已打开教学副本，首次保存时请选择工作目录');
  });

  const newFile = () => run(async () => { await leave(); activate(createFlowchart(), null); });
  const folder = (create = false) => run(async () => {
    if (!window.electronAPI) throw Error('请使用桌面版管理文件夹');
    const chosen = await (create ? window.electronAPI.createProjectFolder() : window.electronAPI.openProjectFolder());
    if (chosen.path) setProject(chosen.path);
  });
  const modal = error ?
    <SourceDialog title="文件操作未完成" close={() => setError('')}><p>{error}</p></SourceDialog>
    : future ? <SourceDialog title="高版本流程图 · 只读" close={() => setFuture(undefined)}>
      <p>请使用新版编辑器修改。当前工作文件未改变。</p><pre>{future}</pre></SourceDialog>
    : pending ? <MigrationDialog migration={pending.migration} close={() => setPending(undefined)}
      accept={chart => run(() => accept(chart, pending.path, pending.copy))} />
    : recover ? <SourceDialog title="恢复草稿" close={() => setRecover(false)}>
      <p>恢复后请另存副本。也可用「打开」读取源文件旁的 .bak。</p>
      {drafts().map(item => <div className="plot-row" key={item.key}>
        <span>{item.title} · {new Date(item.time).toLocaleString()}</span>
        <button onClick={() => run(async () => {
          const chart = readV2(JSON.parse(JSON.parse(localStorage.getItem(item.key)!).data));
          await leave();
          activate(chart, null, undefined, undefined, item.key);
          setRecover(false);
        })}>恢复为副本</button>
        <button onClick={() => { if (confirm('移除这份恢复草稿？')) forget(item.key); }}>移除</button>
      </div>)}
    </SourceDialog> : null;

  function renamed(old: string, next: string) {
    const moved = (file: string) => inTree(file, old) ? next + file.slice(old.length) : file;
    updateTabs(tabs.map(moved));
    if (path) setPath(moved(path));
    if (protectedPath.current) protectedPath.current = moved(protectedPath.current);
  }

  const closeTab=(file:string)=>run(async()=>{
    const rest=tabs.filter(t=>fileKey(t)!==fileKey(file));
    if(path && fileKey(path)===fileKey(file)){await leave();activate(createFlowchart(),null);}
    updateTabs(rest);
  });
  return { openLesson,tabs,closeTab,path, project, session, revision, renamed, save, open, newFile, folder, modal, draftCount,
    showRecovery: () => setRecover(true), notice, dirty, status, composing, failed };
}
