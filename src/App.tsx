import { fileKey } from './domain/filePath';
import { readPosition, rememberPosition } from './editor/reading';
import lesson from '../docs/教学剧本/source/plot_lesson.plot.json?raw';
import { isWindows, shortcut } from './shortcuts';
import { MiniMap } from '@xyflow/react';
import { BookOpen, Search, Map as MapIcon, Users, GitCompare } from 'lucide-react';
import { followRoute, routeTo, type Route } from './domain/manuscript';
import { Lookup, Manuscript } from './editor/Manuscript';
import { CatalogPanel } from './editor/CatalogPanel';
import { GroupList, groups, changeGroup } from './editor/Groups';
import './editor/studio.css';
import { Settings } from './editor/Logic';
import { pageId, pages, pageChart } from './domain/logic';
import { SlidersHorizontal, PackageOpen, Split } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type NodeChange,
  type EdgeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Play,
  Archive,
  FileCode2,
  FileText,
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  PanelLeft, PanelRight, Network,
  ChevronDown,
  FilePlus2,
  FolderOpen,
  FolderTree,
  GalleryVerticalEnd,
  GitFork,
  History,
  ImageDown,
  LayoutList,
  ListTree,
  MessageSquarePlus,
  Plus,
  Redo2,
  Save,
  Scan,
  SquarePen,
  Undo2,
  Waypoints,
  X,
} from 'lucide-react';
import { FileExplorer } from './components/FileExplorer';
import { SourceDialog } from './components/SourceDialog';
import { usePlotFiles } from './hooks/usePlotFiles';
import { useUndoRedo, type UseUndoRedoResult } from './hooks/useUndoRedo';
import type { Flowchart, Position, ViewState } from './models/types';
import { createFlowchart } from './models/flowchart';
import { compile } from './compiler';
import { generate } from './exporters/godot';
import { ScriptExport } from './editor/ScriptExport';
import { Delivery, type Review } from './editor/Delivery';
import { Rehearsal, start, type Replay } from './preview/Rehearsal';
import { serializePlot, reconcileIds } from './domain/document';
import {
  Tools,
  edgeTypes,
  icons,
  nodeTypes,
  type Actions,
  type CardModel,
  type Selection,
  type Update,
} from './editor/Card';
import { Inspector, Problems } from './editor/Inspector';
import { arrange, below, height, makeRoom, topLeft, width } from './editor/layout';
import {
  branchAfter,
  duplicate,
  indexGraph,
  insert,
  inspect,
  issueTask,
  kindOf,
  label,
  lines,
  link,
  patch,
  remove,
  type CardKind,
} from './editor/graph';
import { exportPicture } from './editor/picture';

const Guide = lazy(() => import('./components/Guide'));

type WorkspaceProps = {
  history: UseUndoRedoResult<Flowchart>;
  files: ReturnType<typeof usePlotFiles>;
  view: React.MutableRefObject<ViewState | null>;
  clipboard: React.MutableRefObject<{ chart: Flowchart; ids: string[] } | null>;
};
const empty = { ids: [] };
function App() {
  const [initial] = useState(() => createFlowchart());
  const history = useUndoRedo(initial);
  const view = useRef<ViewState | null>(null);
  const files = usePlotFiles(history, view);
  const clipboard = useRef<WorkspaceProps['clipboard']['current']>(null);
  return (
    <ReactFlowProvider key={files.session}>
      <Workspace files={files} history={history} view={view} clipboard={clipboard} />
    </ReactFlowProvider>
  );
}

function Workspace({ history, files, view, clipboard }: WorkspaceProps) {
  const { state, stateRef, setState, setStateWithHistory, startTransaction, commitTransaction } = history;
  const [exportingScript, setExportingScript] = useState(false);
  const [review, setReview] = useState<Review>();
  const [replay, setReplay] = useState<Replay>();
  const playing = !!replay;
  const [settings, configure] = useState(false);
  const [help, showHelp] = useState(false);
  const key = 'plot-position/' + JSON.stringify([files.path && fileKey(files.path), state.plot.documentId]);
  const [resume] = useState(() => files.path ? readPosition(key) : {});
  const [page, switchPage] = useState(() => pages(state).find(p => p.id === resume.page)?.id ?? state.plot.event.entry);
  const [library, setLibrary] = useState(() => window.innerWidth >= 960);
  const [inspector, setInspector] = useState(false);
  const [inherit, setInherit] = useState<string>();
  const views = useRef(resume.views ?? {});
  const caret = useRef(resume.caret);
  const scroll = useRef(resume.scroll ?? 0);
  const [initialView] = useState(() => views.current[page] ?? state.viewState ?? {x:0,y:0,scale:1});
  const compact = () => window.innerWidth < 960;
  function properties(id?: string, row?: string) {
    select(id ? {ids:[id],row} : empty);
    if (window.innerWidth < 1200) setLibrary(false);
    setInspector(true);
  }
  useEffect(() => {
    function resize() {
      if (compact() || (window.innerWidth < 1200 && inspector)) setLibrary(false);
    }
    window.addEventListener('resize',resize);
    return () => window.removeEventListener('resize',resize);
  }, [inspector]);
  const graph = useMemo(
    () => indexGraph(playing ? { ...state, nodes: state.nodes.map((n) => ({ ...n, folded: false })) } : state),
    [state, playing]
  );
  const issues = useMemo(() => state.nodes.length === 1 ? [] : inspect(state, graph), [state, graph]);
  const [s, select] = useState<Selection>(() => resume.selection?.ids?.every(id => graph.all.has(id)) ? resume.selection : empty);
  const [panel, show] = useState<'search' | 'diff' | 'catalog'>();
  const [script, writeScript] = useState<Route | undefined>(() => {
    if ((resume.mode ?? readPosition('plot-mode').mode) === 'flow') return;
    return resume.start && graph.all.has(resume.start)
      ? {start:resume.start, choices:new Map(resume.choices)} : routeTo(graph,s.ids[0]);
  });
  const lastScript = useRef<Route>();
  const [minimap, showMap] = useState(false);
  const paper = useRef<HTMLDivElement>(null);
  const [problems, showProblems] = useState(false);
  const [project, showProject] = useState(false);
  const [layoutHint, hint] = useState(
    () => graph.cards.some((n) => kindOf(n) === 'passage' && !n.rows) && makeRoom(state) !== state
  );
  const [menu, showMenu] = useState<false | 'file' | 'project' | 'delivery' | 'nodes'>(false);
  const [error, setError] = useState('');
  const rf = useReactFlow<CardModel>();
  const area = useRef<HTMLDivElement | null>(null);
  const drag = useRef(false);
  const lastPointer = useRef<Position>();
  const allRows = state.nodes.flatMap((n) => lines(n));
  const actors = Array.from(
    new Set([
      ...allRows
        .slice()
        .reverse()
        .flatMap((r) => (r.actor ? [r.actor] : [])),
      ...state.plot.resources.actors.map((a) => a.name),
    ])
  );
  const stageCount = allRows.filter((r) => r.kind === 'stage').length;
  const optionCount = state.nodes.filter((n) => n.tag === 'option').length;
  const talks = allRows.filter((r) => r.kind === 'dialogue');
  const words = talks.reduce((sum, r) => sum + r.text.replace(/\s/g, '').length, 0);
  const selected = graph.all.get(s.ids[0]);

  useEffect(() => {
    view.current = initialView;
    const frame = requestAnimationFrame(() => {
      const scroller = paper.current?.querySelector('.manuscript');
      if (scroller && scroll.current) scroller.scrollTop = scroll.current;
      if (resume.selection?.row && s.ids[0]) focus(s.ids[0],resume.selection.row);
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => {
    if (!files.path || playing) return;
    const store = () => rememberPosition(key, { mode:script?'script':'flow',page,views:views.current,
      selection:s, start:script?.start, choices:script ? [...script.choices] : undefined, scroll:scroll.current, caret:caret.current });
    window.addEventListener('beforeunload',store);
    return () => { window.removeEventListener('beforeunload',store); store(); };
  }, [files.path, playing, script, page, s, key]);
  function canvas(id: string) {
    lastScript.current = script;
    writeScript(undefined);
    rememberPosition('plot-mode',{mode:'flow'});
    const n = graph.all.get(id);
    if (n) {
      select({ids:[id]}); switchPage(pageId(state,n));
      requestAnimationFrame(() => void rf.setCenter(n.position.x,n.position.y,{zoom:1}));
    }
  }
  function placeChoice(n: Flowchart['nodes'][number], branch?: 0 | 1) {
    const old = state.edges.filter(e => e.sourceNodeId === n.id);
    if (old.length > 1 || n.gotoGraph || n.optionOrder?.length) return canvas(n.id);
    if (old.length && branch === undefined) { setInherit(n.id); return; }
    const next = branchAfter(stateRef.current,n,below(n,graph),branch);
    edit(() => next.chart);
    setInherit(undefined);
    if (script) writeScript({...script, choices:new Map(script.choices).set(next.id,next.option)});
    focus(next.id,next.option);
  }
  function openReview(mode: Review['mode'], startId?: string) {
    showMenu(false);
    showProblems(false);
    if (compact()) {setLibrary(false); setInspector(false);}
    const snapshot = stateRef.current;
    const result = compile(snapshot, startId, mode === 'check' ? 'read' : 'game');
    if (mode === 'check' && result.program) {
      setReplay(start(result.program));
      return;
    }
    try {
      setReview({
        result,
        mode,
        source: serializePlot(snapshot),
        files: result.canExport ? generate(result) : undefined,
      });
    } catch (err) {
      setError(String(err));
    }
  }
  const frame = replay?.frames[replay.frames.length - 1];
  const active = frame?.step?.source;
  const route = replay ? [replay.program.entry, ...replay.frames.flatMap((f) => f.path)] : [];
  if (playing && !frame?.step) {
    const exit = state.edges.find((e) => e.sourceNodeId === route[route.length - 1]);
    if (exit) route.push(exit.targetNodeId);
  }
  const cursorId = graph.parent(active?.id ?? route[route.length - 1] ?? '');
  const current = playing
    ? (graph.all.get(cursorId)?.graphId ?? state.plot.event.entry)
    : pages(state).some((p) => p.id === page)
      ? page
      : state.plot.event.entry;
  const cards = graph.cards.filter((n) => pageId(state, n) === current);
  const collapsed = new Map<string, { id: string; name: string; first: string; count: number }>();
  if (!playing)
    for (const g of groups(state))
      if (g.collapsed) {
        const ids = g.members.filter((id) => cards.some((n) => n.id === id));
        for (const id of ids) collapsed.set(id, { first: ids[0], id: g.id, name: g.name, count: ids.length });
      }
  function go(id: string) {
    if (script)
      writeScript({
        start: state.nodes.find((n) => n.tag === 'root' && pageId(state, n) === id)!.id,
        choices: new Map(),
      });
    switchPage(id);
    select(empty);
    showProblems(false);
    if (compact()) setLibrary(false);
    const pos = views.current[id] ?? {x:0,y:0,scale:1};
    view.current = pos;
    requestAnimationFrame(() => void rf.setViewport({x:pos.x,y:pos.y,zoom:pos.scale}));
  }
  const visited = new Set(route);
  const pairs = new Set(route.slice(1).map((id, i) => JSON.stringify([route[i], id])));
  useEffect(() => {
    if (!replay) return;
    const id = cursorId;
    const n = graph.all.get(id);
    if (!n) return;
    const animation = requestAnimationFrame(() => {
      const card = area.current?.querySelector<HTMLElement>('[data-node="' + CSS.escape(id) + '"]');
      const row = active?.row && card?.querySelector<HTMLElement>('[data-row="' + CSS.escape(active.row) + '"]');
      const y =
        topLeft(n).y +
        (row
          ? (row.getBoundingClientRect().top - card!.getBoundingClientRect().top) / rf.getZoom() +
            row.offsetHeight / 2
          : Math.min(160, height(n, graph) / 2));
      void rf.setCenter(n.position.x + 46, y, { zoom: 0.94 });
    });
    return () => cancelAnimationFrame(animation);
  }, [replay, graph, rf]);
  function stopReplay(restore = true) {
    setReplay(undefined);
    if (restore && script) requestAnimationFrame(() => {
      const panel = paper.current?.querySelector('.manuscript');
      if (panel) panel.scrollTop = scroll.current;
      if (s.ids[0] && s.row) focus(s.ids[0],s.row);
    });
    const { x, y, scale } = view.current ?? stateRef.current.viewState ?? { x: 0, y: 0, scale: 1 };
    void rf.setViewport({ x, y, zoom: scale });
  }

  const edit = useCallback(
    (fn: Update) => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      commitTransaction();
      const prev = stateRef.current;
      const next = fn(prev);
      if (next !== prev) setStateWithHistory(makeRoom(next, prev));
    },
    [commitTransaction, setStateWithHistory, stateRef]
  );
  const type = (fn: Update) => setState(makeRoom(fn(stateRef.current), stateRef.current));
  const viewport = (pos: ViewState) => {
    view.current = pos;
    views.current[page] = pos;
  };
  const fit = () => requestAnimationFrame(() => void rf.fitView({ padding: 0.16, maxZoom: 1, duration: 200 }));
  const organize = () => {
    hint(false);
    edit((c) => {
      const arranged = indexGraph(arrange(pageChart(c, current)));
      return { ...c, nodes: c.nodes.map((n) => arranged.all.get(n.id) ?? n) };
    });
    fit();
  };
  const locate = (id: string, row?: string) => {
    const n = graph.all.get(id);
    if (!n) return;
    if (compact()) { setLibrary(false); setInspector(false); }
    switchPage(pageId(state, n));
    if (script) {
      const next = followRoute(graph,script).path.some(p=>p.node.id===id) ? script : routeTo(graph,id);
      if (row && graph.owners.get(row) === id) writeScript({...next, choices:new Map(next.choices).set(id,row)});
      else writeScript(next);
      focus(id, row);
      return;
    }
    const group = collapsed.get(id);
    if (group || (row && n.folded))
      edit((c) => {
        const expanded = group ? changeGroup(c, group.id, { collapsed: false }) : c;
        return row && n.folded ? patch(expanded, id, { folded: false }) : expanded;
      });
    select({ ids: [id], row });
    const size = area.current!.clientHeight;
    void rf.setCenter(n.position.x, topLeft(n).y + Math.min(height(n, graph), size - 100) / 2, { zoom: 1 });
    if (row) focus(id, row);
  };
  function switchMode() {
    if (files.composing.current) return;
    rememberPosition('plot-mode',{mode:script?'flow':'script'});
    const id = graph.all.has(s.ids[0]) ? s.ids[0] : undefined,
      row = id ? s.row : undefined;
    if (script) {
      lastScript.current = script;
      writeScript(undefined);
      if (id) {
        const n = graph.all.get(id);
        if (n) switchPage(pageId(state, n));
        const group = collapsed.get(id);
        if (group || n?.folded)
          edit((c) => patch(group ? changeGroup(c, group.id, { collapsed: false }) : c, id, { folded: false }));
        if (n) void rf.setCenter(n.position.x, n.position.y, { zoom: 1 });
      }
    } else {
      const last = lastScript.current;
      const next = last && graph.all.has(last.start) && followRoute(graph, last).path.some((p) => p.node.id === id) ? last : routeTo(graph, id);
      if (id && row && graph.owners.has(row)) next.choices.set(id, row);
      writeScript(next);
      requestAnimationFrame(() => {
        const scroller = paper.current?.querySelector('.manuscript');
        if (scroller) scroller.scrollTop = scroll.current;
      });
    }
    if (id) focus(id, row);
  }
  function focus(id: string, key?: string) {
    select({ ids: [id], row: key });
    let tries = 0;
    const originalFocus = document.activeElement;
    const placeCaret = (el: HTMLTextAreaElement) => {
      const saved = caret.current;
      el.focus({preventScroll:true});
      if (key && saved?.row === key) el.setSelectionRange(saved.start,saved.end);
      else el.setSelectionRange(el.value.length,el.value.length);
    };
    const seek = () => {
      const box = area.current;
      if (!box) return;
      const activeElement = document.activeElement;
      if (activeElement !== originalFocus && activeElement instanceof HTMLInputElement && activeElement.closest('.actor-field')) return;
      if (paper.current && !paper.current.hidden) {
        const page = paper.current;
        const node = page.querySelector<HTMLElement>('[data-node="' + CSS.escape(id) + '"]');
        const line = key ? node?.querySelector<HTMLElement>('[data-row="' + CSS.escape(key) + '"]') : node;
        const target = line ?? node;
        if (target) {
          const r = target.getBoundingClientRect(), box = page.getBoundingClientRect();
          const scroller = page.querySelector('.manuscript');
          if (scroller && (r.top < box.top || r.bottom > box.bottom - 40))
            scroller.scrollTop += !line || r.top < box.top ? r.top - box.top - 24 : r.bottom - box.bottom + 90;
        }
        const el = line?.querySelector('textarea');
        if (el) placeCaret(el);
        return;
      }
      const card = box.querySelector<HTMLElement>('[data-node="' + CSS.escape(id) + '"]');
      const el = key
        ? card?.querySelector<HTMLTextAreaElement>('[data-row="' + CSS.escape(key) + '"] textarea')
        : card;
      if ((!el || !el.offsetWidth || getComputedStyle(el).visibility === 'hidden') && ++tries < 10) {
        requestAnimationFrame(seek);
        return;
      }
      const target = el ?? card;
      if (!target) return;
      if (el instanceof HTMLTextAreaElement) {
        placeCaret(el);
      }
      const r = target.getBoundingClientRect(),
        a = box.getBoundingClientRect();
      const v = rf.getViewport();
      const dy = r.bottom > a.bottom - 80 ? a.bottom - 140 - r.bottom : r.top < a.top + 40 ? a.top + 90 - r.top : 0;
      const dx = r.left < a.left + 32 || r.right > a.right - 32 ? (a.left + a.right - r.left - r.right) / 2 : 0;
      if (dx || dy) void rf.setViewport({ ...v, x: v.x + dx, y: v.y + dy });
    };
    requestAnimationFrame(seek);
  }
  function center() {
    const a = area.current!.getBoundingClientRect();
    return rf.screenToFlowPosition({ x: a.left + a.width / 2, y: a.top + a.height / 2 });
  }
  function add(tag: CardKind, from?: string, edge?: string, pos?: Position) {
    const old = graph.edges.find((e) => e.id === edge);
    const source = old?.sourceNodeId ?? from;
    const owner = source && graph.all.get(graph.parent(source));
    let at = pos ?? center();
    if (owner && !pos) {
      const choices = graph.options(owner);
      at = below(
        owner,
        graph,
        choices.length ? (choices.findIndex((o) => o.id === source) - (choices.length - 1) / 2) * 398 : 0
      );
      if (old) {
        const dest = graph.all.get(old.targetNodeId)!;
        if (topLeft(dest).y > topLeft(owner).y)
          at = { x: dest.position.x, y: Math.min(at.y, topLeft(dest).y + 48) };
        else at.x += 395;
      }
    }
    const result = insert(stateRef.current, tag, at, source, edge, undefined, current);
    edit(() => result.chart);
    const n = result.chart.nodes.find((t) => t.id === result.id)!;
    if (script) {
      const updated = indexGraph(result.chart);
      const ownerId = from && graph.owners.get(from);
      const next = ownerId && from ? {...script, choices:new Map(script.choices).set(ownerId,from)} : script;
      writeScript(followRoute(updated,next).path.some(p=>p.node.id===n.id) ? next : routeTo(updated,n.id));
    }
    focus(n.id, n.rows?.[0]?.id ?? n.optionOrder?.[0]);
  }
  function addFromSelection(tag: CardKind) {
    if (s.edge && tag === 'passage') {
      add(tag, undefined, s.edge);
      return;
    }
    const only = cards.length === 1 ? cards[0] : undefined;
    const source = graph.all.get(s.row ?? '')?.tag === 'option' ? graph.all.get(s.row!) : (selected ?? only);
    const auto =
      source &&
      !source.gotoGraph &&
      pageId(state, source) === current &&
      !source.optionOrder &&
      source.tag !== 'choiceFlag' &&
      source.tag !== 'end' &&
      !state.edges.some((e) => e.sourceNodeId === source.id);
    add(tag, auto ? source.id : undefined);
  }
  function undo(redo = false) {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    commitTransaction();
    if (redo) history.redo();
    else history.undo();
    select(empty);
  }
  function discard() {
    if (s.edge) edit((c) => reconcileIds({ ...c, edges: c.edges.filter((e) => e.id !== s.edge) }));
    else if (s.ids.length) edit((c) => remove(c, s.ids));
    select(empty);
  }
  function pasteCards() {
    const data = clipboard.current;
    if (!data) return;
    const cards = data.chart.nodes.filter((n) => data.ids.includes(n.id));
    if (!cards.length) return;
    const dest = lastPointer.current ?? center();
    const offset = { x: dest.x - cards[0].position.x + 32, y: dest.y - cards[0].position.y + 32 };
    const result = duplicate(state, data.chart, data.ids, offset, current);
    edit(() => result.chart);
    select({ ids: result.ids });
    lastPointer.current = { x: dest.x + 34, y: dest.y + 34 };
  }
  useEffect(() => {
    const editing = (e: Event) =>
      e.target instanceof HTMLElement &&
      !!e.target.closest('textarea,input,select,[contenteditable=true],dialog,.modalBackdrop');
    const modalOpen = () => !!document.querySelector('dialog[open],.modalBackdrop');
    const fileCommand = (action: 'new' | 'open' | 'save' | 'as' | 'help') => {
      if (files.composing.current || modalOpen()) return;
      showMenu(false);
      if (action === 'help') { showHelp(true); return; }
      if (action === 'new') void files.newFile();
      else if (action === 'open') void files.open();
      else void files.save(action);
    };
    const unsubscribe = window.electronAPI?.onFileCommand?.(fileCommand);
    const key = (e: KeyboardEvent) => {
      if (files.composing.current || e.isComposing || e.keyCode === 229 || modalOpen()) return;
      if (e.key === 'F1') { e.preventDefault(); fileCommand('help'); return; }
      if (e.key === 'Escape' && menu) {showMenu(false);return;}
      if (e.key === 'Escape' && compact() && (library || inspector)) {setLibrary(false); setInspector(false); return;}
      // AltGr produces Ctrl+Alt on some Windows keyboard layouts.
      if (isWindows && (e.metaKey || e.altKey)) return;
      const cmd = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (cmd && !e.shiftKey && (k === 'n' || k === 'o')) {
        e.preventDefault();
        fileCommand(k === 'n' ? 'new' : 'open');
        return;
      }
      if (cmd && k === 'f') {
        e.preventDefault();
        show('search');
        return;
      }
      if (cmd && k === 's') {
        e.preventDefault();
        fileCommand(e.shiftKey ? 'as' : 'save');
        return;
      }
      if (editing(e) && cmd && (k === 'c' || k === 'x')) clipboard.current = null;
      const redoKey = isWindows && cmd && k === 'y' && !e.shiftKey;
      const historyKey = (cmd && k === 'z') || redoKey;
      if (editing(e) && !(historyKey && !history.hasPendingChanges)) return;
      if (historyKey) {
        e.preventDefault();
        undo(redoKey || e.shiftKey);
      } else if (script) {
        return;
      } else if (cmd && (k === 'c' || k === 'x') && s.ids.length) {
        e.preventDefault();
        clipboard.current = { chart: state, ids: s.ids };
        if (k === 'x') discard();
      } else if (cmd && k === 'v' && clipboard.current) {
        e.preventDefault();
        pasteCards();
      } else if (k === 'delete' || k === 'backspace') {
        e.preventDefault();
        discard();
      } else if (k === 'escape') {
        select(empty);
        showMenu(false);
        showProblems(false);
      }
    };
    window.addEventListener('keydown', key);
    return () => {
      unsubscribe?.();
      window.removeEventListener('keydown', key);
    };
  });
  const tools: Actions = {
    actors,
    graph,
    properties,
    canvas,
    branch: placeChoice,
    openFile: () => void files.open(),
    lesson: () => void files.openLesson(lesson),
    settings: () => configure(true),
    preview: (id) => openReview('check', id),
    selection: playing ? { ids: [cursorId], row: active?.row } : s,
    select,
    edit,
    type,
    begin: startTransaction,
    finish: commitTransaction,
    focus,
    add,
    locate,
  };
  const nodes: CardModel[] = cards
    .filter((n) => !collapsed.has(n.id) || collapsed.get(n.id)?.first === n.id)
    .map((n) => ({
      id: n.id,
      type: 'story',
      position: topLeft(n),
      data: {
        node: n,
        bundle: collapsed.has(n.id)
          ? {
              title: collapsed.get(n.id)!.name + ' · ' + collapsed.get(n.id)!.count + ' 节点',
              expand: () => edit((c) => changeGroup(c, collapsed.get(n.id)!.id, { collapsed: false })),
            }
          : undefined,
      },
      draggable: !collapsed.has(n.id),
      selectable: !collapsed.has(n.id),
      measured: { width: width(n), height: height(n, graph) },
      dragHandle: '.card-grab',
      className: playing && visited.has(n.id) ? 'visited' : '',
      selected: playing ? cursorId === n.id : s.ids.includes(n.id),
      deletable: n.tag !== 'root',
    }));
  const edges = graph.edges
    .filter((e) => pageId(state, graph.all.get(e.sourceNodeId)!) === current)
    .map((e) => {
      const a = collapsed.get(graph.parent(e.sourceNodeId)),
        b = collapsed.get(e.targetNodeId);
      const selected = playing ? pairs.has(JSON.stringify([e.sourceNodeId, e.targetNodeId])) : e.id === s.edge;
      const color = selected ? '#6353cc' : e.color || '#929bb7';
      return {
        id: e.id,
        type: a || b ? 'default' : 'story',
        hidden: !!a && a.id === b?.id,
        selectable: !a && !b,
        source: a?.first ?? graph.parent(e.sourceNodeId),
        sourceHandle: a?.first ?? e.sourceNodeId,
        target: b?.first ?? e.targetNodeId,
        targetHandle: 'enter',
        selected,
        markerEnd: { type: MarkerType.ArrowClosed, color },
        style: {
          stroke: color,
          strokeWidth: selected ? 2.6 : 1.8,
          strokeDasharray: graph.all.get(e.sourceNodeId)?.tag === 'jump' ? '6 4' : '',
        },
      };
    });
  function onNodesChange(changes: NodeChange<CardModel>[]) {
    const movements = new Map<string, Position>();
    const picking = changes.filter((c) => c.type === 'select');
    if (picking.length)
      select((old) => {
        const ids = new Set(old.ids);
        for (const c of picking)
          if (c.type === 'select') {
            if (c.selected) ids.add(c.id);
            else ids.delete(c.id);
          }
        return { ids: [...ids] };
      });
    for (const c of changes) if (c.type === 'position' && c.position) movements.set(c.id, c.position);
    if (movements.size) {
      const current = stateRef.current;
      const changed = {
        ...current,
        nodes: current.nodes.map((n) => {
          const p = movements.get(n.id);
          return p ? { ...n, position: { x: p.x + width(n) / 2, y: p.y + n.size.height / 2 } } : n;
        }),
      };
      if (drag.current) setState(changed);
      else setStateWithHistory(changed);
    }
  }
  function onEdgesChange(changes: EdgeChange[]) {
    for (const c of changes) if (c.type === 'select' && c.selected) select({ ids: [], edge: c.id });
  }
  const image = async (format: 'svg' | 'png') => {
    showMenu(false);
    try {
      await exportPicture(pageChart(state, current), format);
    } catch (e) {
      setError(String(e));
    }
  };
  const issueCounts = issues.reduce<Record<string, number>>(
    (a, x) => {
      const task = issueTask(x,graph);
      a[task] = (a[task] ?? 0) + 1;
      return a;
    },
    {}
  );
  const pendingBranch = inherit && graph.all.get(inherit);
  const name = files.path?.split(/[\\/]/).pop() || state.plot.title;
  return (
    <Tools.Provider value={tools}>
      {files.modal}
      {help && <Suspense fallback={null}><Guide close={()=>showHelp(false)} openCopy={files.openLesson}
        dirty={files.dirty} savedFile={!!files.path}/></Suspense>}
      {pendingBranch && <SourceDialog title="哪一项沿用原来的下文？" close={() => setInherit(undefined)}>
        <p>原下文 · {label(graph.all.get(state.edges.find(e=>e.sourceNodeId===pendingBranch.id)!.targetNodeId)!)}</p>
        <footer><button onClick={()=>setInherit(undefined)}>取消</button>
          <button onClick={()=>placeChoice(pendingBranch,0)}>选项 1</button>
          <button onClick={()=>placeChoice(pendingBranch,1)}>选项 2</button></footer>
      </SourceDialog>}
      {panel === 'catalog' ? (
        <CatalogPanel close={() => show(undefined)} project={files.project} />
      ) : (
        panel && <Lookup diff={panel === 'diff'} close={() => show(undefined)} />
      )}
      {settings && <Settings close={() => configure(false)} go={go} />}
      {exportingScript && <ScriptExport graph={graph} route={script} close={() => setExportingScript(false)} />}
      {review && (
        <Delivery
          review={review}
          close={() => setReview(undefined)}
          play={() => {
            setReview(undefined);
            setReplay(start(review.result.program!));
          }}
        />
      )}
      {replay && <Rehearsal session={replay} set={setReplay} close={() => stopReplay()} editHere={(id,row) => {
        stopReplay(false);
        if (script) writeScript(routeTo(graph,id));
        focus(id,row);
      }} />}
      {error && (
        <SourceDialog title="导出失败" close={() => setError('')}>
          <p>{error}</p>
        </SourceDialog>
      )}
      <header className="top">
        <span className="app-mark" title="Plot Editor · M10"><SquarePen /></span>
        <button className="toggle" title="大纲与文件" aria-pressed={library} onClick={() => {
          if (!library && window.innerWidth < 1200) setInspector(false);
          setLibrary(!library);
        }}><PanelLeft/></button>
        <button aria-expanded={menu==='file'} onClick={()=>showMenu('file')}>文件<ChevronDown/></button>
        <button aria-expanded={menu==='project'} onClick={()=>showMenu('project')}>项目<ChevronDown/></button>
        <div className="undo-pair">
          <button title={shortcut('撤回（Ctrl+Z）')} disabled={!history.canUndo} onClick={() => undo()}><Undo2/></button>
          <button title={isWindows ? '重做（Ctrl+Y / Ctrl+Shift+Z）' : shortcut('重做（Ctrl+Shift+Z）')} disabled={!history.canRedo} onClick={() => undo(true)}><Redo2/></button>
        </div>
        <div className="document-name">
          <span className="pathPill" title={files.path ?? name}>{name}</span>
          <button className={'save-state'+(files.failed?' danger':'')} title={shortcut('保存 · Ctrl+S')} onClick={() => files.save()}>
            <Save/>{files.status}
          </button>
        </div>
        <div className="modes">
          <button aria-pressed={!!script} onClick={() => !script && switchMode()}><BookOpen/>剧本</button>
          <button aria-pressed={!script} onClick={() => script && switchMode()}><Network/>流程图</button>
        </div>
        <button className="toggle" title="属性" aria-pressed={inspector} onClick={() => {
          if (!inspector && window.innerWidth < 1200) setLibrary(false);
          setInspector(!inspector);
        }}><PanelRight/><span>属性</span></button>
        <button title="交付与导出" aria-expanded={menu==='delivery'} onClick={()=>showMenu('delivery')}>交付<ChevronDown/></button>
        <button className="primary play-story" disabled={state.nodes.length===1} title={state.nodes.length===1?'写下第一句后即可预演':undefined} onClick={() => openReview('check')}><Play/>预演</button>
        {menu && menu!=='nodes' && <>
          <div className="dismiss" onClick={()=>showMenu(false)}/>
          <div className={'more app-menu ' + menu} onClick={()=>showMenu(false)}>
            {menu==='file' && <>
              <button onClick={files.newFile}><FilePlus2/>新建<small aria-hidden="true">{shortcut('Ctrl+N')}</small></button>
              <button onClick={()=>files.open()}><FolderOpen/>打开<small aria-hidden="true">{shortcut('Ctrl+O')}</small></button>
              <button onClick={()=>files.open(undefined,true)}><ArrowUpFromLine/>打开为副本<small aria-hidden="true">保留原件</small></button>
              <hr/>
              <button onClick={()=>files.save()}><Save/>保存<small aria-hidden="true">{shortcut('Ctrl+S')}</small></button>
              <button title={shortcut('Ctrl+Shift+S')} onClick={()=>files.save('as')}><Save/>另存为<small aria-hidden="true">切换到新文件</small></button>
              <button onClick={files.showRecovery}><History/>恢复草稿 · {files.draftCount}</button>
              <button onClick={()=>{setLibrary(true);showProject(true);if(window.innerWidth<1200)setInspector(false);}}><FolderTree/>项目文件夹</button>
              <hr/>
              <button onClick={()=>undo()} disabled={!history.canUndo}><Undo2/>撤回</button>
              <button onClick={()=>undo(true)} disabled={!history.canRedo}><Redo2/>重做</button>
            </>}
            {menu==='project' && <>
              <button onClick={()=>properties()}><LayoutList/>剧本与游戏信息</button>
              <button onClick={()=>show('search')}><Search/>全文搜索<small aria-hidden="true">{shortcut('Ctrl+F')}</small></button>
              <button onClick={()=>show('catalog')}><Users/>角色与物品</button>
              <button onClick={()=>configure(true)}><SlidersHorizontal/>变量与对白图</button>
              <button onClick={()=>show('diff')}><GitCompare/>版本对比</button>
              <button onClick={()=>showMap(!minimap)} aria-pressed={minimap}><MapIcon/>小地图</button>
              <button onClick={()=>{setLibrary(true);showProject(false);if(window.innerWidth<1200)setInspector(false);}}><ListTree/>打开大纲</button>
              <button onClick={()=>showHelp(true)}><BookOpen/>帮助中心<small aria-hidden="true">F1</small></button>
            </>}
            {menu==='delivery' && <>
              <button onClick={()=>files.save('export')}><ArrowDownToLine/>导出可编辑副本</button>
              <small>发给编剧 · 继续编辑当前稿件</small>
              <hr/>
              <button onClick={()=>setExportingScript(true)}><FileText/>导出文本剧本</button>
              <small>Word 文档或纯文本</small>
              <hr/>
              <button onClick={()=>image('png')}><ImageDown/>导出 PNG</button>
              <button onClick={()=>image('svg')}><ImageDown/>导出 SVG</button>
              <small>发给审阅者 · 图片不可编辑</small>
              <hr/>
              <button onClick={()=>openReview('game')}><FileCode2/>导出游戏文件</button>
              <button onClick={()=>openReview('bundle')}><Archive/>导出完整交付包</button>
              <small>交给开发者 · JSON、GD 或 ZIP</small>
            </>}
          </div>
        </>}
      </header>
      {(files.tabs.length > 1 || (files.tabs.length > 0 && !files.path)) && (
        <nav className="file-tabs">
          {files.tabs.map((path) => (
            <div key={path} className={files.path && fileKey(path) === fileKey(files.path) ? 'current' : ''}>
              <button aria-label={'切换文件 · ' + path} title={path} onClick={() => files.open(path)}>
                {path
                  .split(/[\\/]/)
                  .pop()!
                  .replace(/\.plot\.json$/i, '')}
              </button>
              <button title="关闭标签" onClick={() => files.closeTab(path)}>
                <X />
              </button>
            </div>
          ))}
          {!files.path && <div className="current">当前草稿</div>}
        </nav>
      )}
      <main className={'workspace studio' + (library ? ' with-library' : '') + (inspector ? ' with-inspector' : '') + (playing ? ' is-playing' : '')}
        onSelect={e => {
          const el = e.target;
          if (!(el instanceof HTMLTextAreaElement) || playing) return;
          const row = el.closest<HTMLElement>('[data-row]')?.dataset.row;
          if (row) caret.current = {row,start:el.selectionStart,end:el.selectionEnd};
        }}
        onScrollCapture={e => {
          if (!playing && e.target instanceof HTMLElement && e.target.matches('.manuscript')) scroll.current = e.target.scrollTop;
        }}>
        {(library || inspector) && <div className="drawer-dismiss" onClick={()=>{setLibrary(false); setInspector(false)}}/>}
        <aside className="library">
          <div className="tabs">
            <button className={!project ? 'chosen' : ''} onClick={() => showProject(false)}>
              <ListTree />
              大纲
            </button>
            <button className={project ? 'chosen' : ''} onClick={() => showProject(true)}>
              <FolderTree />
              文件
            </button>
          </div>
          <div hidden={!project} className="explorer-wrap">
            <FileExplorer
              projectPath={files.project}
              onNewProject={() => files.folder(true)}
              onOpenProject={() => files.folder()}
              onLoadFile={(file) => files.open(file)}
              revision={files.revision}
              currentPath={files.path}
              onFilePathChanged={files.renamed}
            />
          </div>
          {!project && (
            <div className="outline">
              <button className="search-link" onClick={() => show('search')} title={shortcut('全文搜索 Ctrl+F')}>
                <Search/>全文搜索<small aria-hidden="true">{shortcut('Ctrl+F')}</small>
              </button>
              <GroupList page={current} />
              <div className="graph-switch">
                {state.plot.graphs?.length ? (
                  <select aria-label="切换对白图" value={current} onChange={(e) => go(e.target.value)}>
                    {pages(state).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.key || '未命名'}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
              <h4>
                剧情节点 <small>{cards.length}</small>
              </h4>
              {cards.map((n) => {
                const Icon = icons[kindOf(n)];
                return (
                  <button
                    key={n.id}
                    className={tools.selection.ids.includes(n.id) ? 'chosen' : ''}
                    onClick={(e) => {
                      if (e.ctrlKey || e.metaKey)
                        select({
                          ids: s.ids.includes(n.id) ? s.ids.filter((id) => id !== n.id) : [...s.ids, n.id],
                        });
                      else locate(n.id);
                    }}
                  >
                    <Icon className={kindOf(n)} />
                    <span>{label(n)}</span>
                    {n.rows && <small>{n.rows.length}</small>}
                  </button>
                );
              })}
              {!script && <button className="outline-add" onClick={() => addFromSelection('passage')}>
                <Plus />
                添加对白段
              </button>}
            </div>
          )}
          <button className="recovery" title="帮助中心（F1）" onClick={()=>showHelp(true)}><BookOpen/>帮助中心<small aria-hidden="true">F1</small></button>
          <button className="recovery" onClick={files.showRecovery}>
            <History />
            恢复草稿 <small>{files.draftCount}</small>
          </button>
        </aside>
        <div className="board">
          {!script && <div className="tools">
            <button className="fabAddNode" title="添加对白段" onClick={()=>addFromSelection('passage')}><MessageSquarePlus/>对白段</button>
            <button onClick={()=>addFromSelection('choiceFlag')}><GitFork/>选择</button>
            <button aria-expanded={menu==='nodes'} onClick={()=>showMenu('nodes')}>更多节点<ChevronDown/></button>
            {menu==='nodes' && <>
              <div className="dismiss" onClick={()=>showMenu(false)}/>
              <div className="more node-menu" onClick={()=>showMenu(false)}>
                <button onClick={()=>addFromSelection('condition')}><Split/>判断</button>
                <button onClick={()=>addFromSelection('action')}><SlidersHorizontal/>状态</button>
                <button onClick={()=>addFromSelection('present')}><PackageOpen/>出示物品</button>
                <button onClick={()=>addFromSelection('jump')}><Waypoints/>跳转</button>
              </div>
            </>}
            <span/>
            <button title="整理画布" onClick={organize}><GalleryVerticalEnd/><b>整理</b></button>
            <button title="适应画布" onClick={fit}><Scan/></button>
          </div>}
          {script && (
            <div hidden={playing} className="paper" ref={paper}>
              <Manuscript route={script} change={writeScript} />
            </div>
          )}
          <div
            aria-hidden={!!script && !playing}
            ref={(el) => {
              area.current = el;
              if (el) el.inert = !!script && !playing;
            }}
            style={
              script && !playing ? { opacity: 0, position: 'absolute', inset: 0, pointerEvents: 'none' } : undefined
            }
            className="drawing"
            onMouseMove={(e) => {
              lastPointer.current = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
            }}
          >
            <ReactFlow<CardModel>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              defaultViewport={{ x: initialView.x, y: initialView.y, zoom: initialView.scale }}
              onMoveEnd={(_, v) => !playing && viewport({ x: v.x, y: v.y, scale: v.zoom })}
              onNodesChange={playing ? undefined : onNodesChange}
              onEdgesChange={playing ? undefined : onEdgesChange}
              onPaneClick={() => select(empty)}
              onNodeDragStart={() => {
                drag.current = true;
                startTransaction();
              }}
              onNodeDragStop={() => {
                drag.current = false;
                commitTransaction();
              }}
              onEdgeClick={(_, e) => select({ ids: [], edge: e.id })}
              onConnect={(con) => edit((c) => link(c, con.sourceHandle ?? con.source, con.target))}
              onConnectEnd={(ev, c) => {
                if (c.isValid || c.toNode || !c.fromNode || c.fromHandle?.type !== 'source' || !('clientX' in ev))
                  return;
                const pos = rf.screenToFlowPosition({ x: ev.clientX, y: ev.clientY });
                add('passage', c.fromHandle.id ?? c.fromNode.id, undefined, { x: pos.x, y: pos.y + 50 });
              }}
              minZoom={0.12}
              maxZoom={2}
              deleteKeyCode={null}
              selectionMode={SelectionMode.Partial}
              multiSelectionKeyCode={['Control', 'Meta']}
              selectionKeyCode="Shift"
              panActivationKeyCode="Space"
              onNodeClick={(ev, n) => {
                if (
                  !collapsed.has(n.id) &&
                  !ev.ctrlKey &&
                  !ev.metaKey &&
                  !ev.shiftKey &&
                  !(ev.target as HTMLElement).closest('.nodrag')
                )
                  select({ ids: [n.id] });
              }}
            >
              {minimap && <MiniMap pannable zoomable nodeColor={(n) => (n.selected ? '#6252d8' : '#a4abd0')} />}
              <Background gap={20} size={1.25} color="#ced2e1" />
              <Controls showInteractive={false} position="bottom-left" />
            </ReactFlow>
          </div>
          {layoutHint && (
            <div className="layout-hint">
              旧图卡片间距较小
              <button onClick={organize}>整理画布</button>
              <button title="保留原布局" onClick={() => hint(false)}>
                <X />
              </button>
            </div>
          )}
          {problems && <Problems issues={issues} close={() => showProblems(false)} />}
        </div>
        <aside className="inspector">
          <header>
            <LayoutList />
            属性<button title="收起属性" onClick={()=>setInspector(false)}><X/></button>
          </header>
          <Inspector key={s.ids[0]}/>
        </aside>
      </main>
      <footer className="status">
        <span className="notice">{files.notice}</span>
        <span>{words} 字</span>
        <span>{talks.length} 句对白</span>
        <span>{optionCount} 个选项</span>
        <span>{stageCount} 处演出</span>
        <button className={issueCounts['预演'] ? 'danger' : ''} onClick={() => showProblems(!problems)}>
          <AlertCircle />
          检查
          {['预演', '游戏导出', '创作提醒'].filter(k => issueCounts[k]).map(k => '　' + k + ' ' + issueCounts[k])}
          {problems && <X />}
        </button>
      </footer>
    </Tools.Provider>
  );
}
export default App;
