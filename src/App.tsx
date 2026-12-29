import { shortcut } from './shortcuts';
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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCheck,
  ChevronDown,
  ClipboardPaste,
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
  StopCircle,
  Undo2,
  Waypoints,
  X,
} from 'lucide-react';
import { FileExplorer } from './components/FileExplorer';
import { Guide } from './components/Guide';
import { SourceDialog } from './components/SourceDialog';
import { usePlotFiles } from './hooks/usePlotFiles';
import { useUndoRedo, type UseUndoRedoResult } from './hooks/useUndoRedo';
import type { Flowchart, Position, ViewState } from './models/types';
import { createFlowchart } from './models/flowchart';
import { compile } from './compiler';
import { generate } from './exporters/godot';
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
  type Paste,
  type Selection,
  type Update,
} from './editor/Card';
import { Inspector, Problems } from './editor/Inspector';
import { arrange, below, height, makeRoom, topLeft, width } from './editor/layout';
import {
  duplicate,
  indexGraph,
  insert,
  inspect,
  kindOf,
  kinds,
  label,
  lines,
  link,
  parseScript,
  patch,
  remove,
  setLines,
  type CardKind,
} from './editor/graph';
import { exportPicture } from './editor/picture';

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
  const [review, setReview] = useState<Review>();
  const [replay, setReplay] = useState<Replay>();
  const playing = !!replay;
  const [settings, configure] = useState(false);
  const [page, switchPage] = useState(state.plot.event.entry);
  const graph = useMemo(
    () => indexGraph(playing ? { ...state, nodes: state.nodes.map((n) => ({ ...n, folded: false })) } : state),
    [state, playing]
  );
  const issues = useMemo(() => inspect(state, graph), [state, graph]);
  const [s, select] = useState<Selection>(empty);
  const [panel, show] = useState<'search' | 'diff' | 'catalog'>();
  const [script, writeScript] = useState<Route>();
  const lastScript = useRef<Route>();
  const [minimap, showMap] = useState(false);
  const paper = useRef<HTMLDivElement>(null);
  const [problems, showProblems] = useState(false);
  const [project, showProject] = useState(false);
  const [layoutHint, hint] = useState(
    () => graph.cards.some((n) => kindOf(n) === 'passage' && !n.rows) && makeRoom(state) !== state
  );
  const [paste, setPaste] = useState<Paste>();
  const [importText, setImportText] = useState('');
  const [menu, showMenu] = useState(false);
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

  function openReview(mode: Review['mode'], startId?: string) {
    showMenu(false);
    showProblems(false);
    const snapshot = { ...stateRef.current, viewState: view.current ?? stateRef.current.viewState };
    const result = compile(snapshot, startId);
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
    requestAnimationFrame(() => void rf.setViewport({ x: 0, y: 0, zoom: 1 }));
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
  function stopReplay() {
    setReplay(undefined);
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
    files.setViewport(pos);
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
    switchPage(pageId(state, n));
    if (script) {
      if (!followRoute(graph, script).path.some((p) => p.node.id === id)) writeScript(routeTo(graph, id));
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
    const id = s.ids[0],
      row = s.row;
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
      const next = last && followRoute(graph, last).path.some((p) => p.node.id === id) ? last : routeTo(graph, id);
      if (id && row && graph.owners.has(row)) next.choices.set(id, row);
      writeScript(next);
    }
    if (id) focus(id, row);
  }
  function focus(id: string, key?: string) {
    select({ ids: [id], row: key });
    let tries = 0;
    const seek = () => {
      const box = area.current;
      if (!box) return;
      if (paper.current && !playing) {
        const page = paper.current;
        const node = page.querySelector<HTMLElement>('[data-node="' + CSS.escape(id) + '"]');
        const line = key ? node?.querySelector<HTMLElement>('[data-row="' + CSS.escape(key) + '"]') : node;
        (line ?? node)?.scrollIntoView({ block: 'center' });
        line?.querySelector('textarea')?.focus({ preventScroll: true });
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
        el.focus({ preventScroll: true });
        el.setSelectionRange(el.value.length, el.value.length);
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
      !source.explicitEnd &&
      !source.optionOrder &&
      source.tag !== 'choiceFlag' &&
      source.tag !== 'end' &&
      !state.edges.some((e) => e.sourceNodeId === source.id);
    add(tag, auto ? source.id : undefined);
  }
  function openPaste(text = '') {
    const id = selected && lines(selected).length ? selected.id : '';
    const rows = id && selected ? lines(selected) : [];
    const replace = rows.length === 1 && rows[0].kind === 'dialogue' && !rows[0].text && !rows[0].actor;
    const at = replace ? 0 : rows.length;
    setPaste({ id, at, rows: parseScript(text), replace });
    setImportText(text);
  }
  function applyPaste() {
    if (!paste?.rows.length) return;
    const n = graph.all.get(paste.id);
    let id = paste.id;
    if (n) {
      const rows = lines(n);
      const { at, replace } = paste;
      edit((c) =>
        patch(setLines(c, n, [...rows.slice(0, at), ...paste.rows, ...rows.slice(at + (replace ? 1 : 0))]), n.id, {
          folded: false,
        })
      );
    } else {
      const root = cards.length === 1 ? cards[0] : undefined;
      const result = insert(
        state,
        'passage',
        root ? below(root, graph) : center(),
        root?.id,
        undefined,
        paste.rows,
        current
      );
      edit(() => result.chart);
      id = result.id;
    }
    setPaste(undefined);
    if (script && !n) writeScript(routeTo(indexGraph(stateRef.current), id));
    focus(id, paste.rows[0].id);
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
    const fileCommand = (action: 'new' | 'open' | 'save' | 'as') => {
      if (modalOpen()) return;
      if (action === 'new') void files.newFile();
      else if (action === 'open') void files.open();
      else void files.save(action);
    };
    const unsubscribe = window.electronAPI?.onFileCommand?.(fileCommand);
    const key = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || modalOpen()) return;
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
      if (editing(e) && !(cmd && k === 'z' && !history.hasPendingChanges)) return;
      if (cmd && k === 'z') {
        e.preventDefault();
        undo(e.shiftKey);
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
    const onPaste = (e: ClipboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (editing(e)) return;
      const text = e.clipboardData?.getData('text/plain');
      if (text) {
        e.preventDefault();
        openPaste(text);
      }
    };
    window.addEventListener('keydown', key);
    window.addEventListener('paste', onPaste);
    return () => {
      unsubscribe?.();
      window.removeEventListener('keydown', key);
      window.removeEventListener('paste', onPaste);
    };
  });
  const tools: Actions = {
    actors,
    graph,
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
    paste: (v) => {
      setImportText('');
      setPaste(v);
    },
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
    (a, x) => ({ ...a, [x.level]: (a[x.level] ?? 0) + 1 }),
    {}
  );
  const name = files.path?.split(/[\\/]/).pop() || state.plot.title;
  return (
    <Tools.Provider value={tools}>
      {files.modal}
      {panel === 'catalog' ? (
        <CatalogPanel close={() => show(undefined)} project={files.project} />
      ) : (
        panel && <Lookup diff={panel === 'diff'} close={() => show(undefined)} />
      )}
      {settings && <Settings close={() => configure(false)} go={go} />}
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
      {replay && <Rehearsal session={replay} set={setReplay} close={stopReplay} />}
      {error && (
        <SourceDialog title="导出失败" close={() => setError('')}>
          <p>{error}</p>
        </SourceDialog>
      )}
      {paste && (
        <SourceDialog title="批量粘贴预览" close={() => setPaste(undefined)}>
          {!paste.rows.length || importText ? (
            <textarea
              autoFocus
              className="import-text"
              placeholder="每行一句，可使用 角色：台词、【演出】、【旁白】"
              value={importText}
              onChange={(e) => {
                setImportText(e.target.value);
                setPaste({ ...paste, rows: parseScript(e.target.value) });
              }}
            />
          ) : null}
          <p>
            将{paste.id ? '插入当前对白段' : '新建对白段'} · {paste.rows.length} 行
          </p>
          <section>
            {paste.rows.map((r) => (
              <div key={r.id} className="paste-line">
                <b>{r.actor || (r.kind === 'dialogue' ? '旁白' : kinds[r.kind])}</b>
                <span>{r.text}</span>
              </div>
            ))}
          </section>
          <footer>
            <button onClick={() => setPaste(undefined)}>取消</button>
            <button className="primary" disabled={!paste.rows.length} onClick={applyPaste}>
              插入 {paste.rows.length} 行
            </button>
          </footer>
        </SourceDialog>
      )}
      <header className="top">
        <strong className="brand">
          <span>
            <SquarePen />
          </span>
          Plot Editor
        </strong>
        <button title={shortcut('Ctrl+N')} onClick={files.newFile}>
          <FilePlus2 />
          新建
        </button>
        <button title={shortcut('Ctrl+O')} onClick={() => files.open()}>
          <FolderOpen />
          打开
        </button>
        <button onClick={() => files.open(undefined, true)}>
          <ArrowUpFromLine />
          导入副本
        </button>
        <i />
        <button title={shortcut('撤回（Ctrl+Z）')} disabled={!history.canUndo} onClick={() => undo()}>
          <Undo2 />
        </button>
        <button title={shortcut('重做（Ctrl+Shift+Z）')} disabled={!history.canRedo} onClick={() => undo(true)}>
          <Redo2 />
        </button>
        <span className="pathPill" title={files.path ?? undefined}>
          {files.dirty ? '● ' : ''}
          {name}
        </span>
        <button title={shortcut('Ctrl+S')} onClick={() => files.save()}>
          <Save />
          保存
        </button>
        <button title={shortcut('Ctrl+Shift+S')} onClick={() => files.save('as')}>另存为</button>
        <button className="primary" onClick={() => files.save('export')}>
          <ArrowDownToLine />
          导出可编辑流程图
        </button>
        <button title="更多导出与恢复" onClick={() => showMenu(!menu)}>
          更多导出 <ChevronDown />
        </button>
        {menu && (
          <>
            <div className="dismiss" onClick={() => showMenu(false)} />
            <div className="more">
              <button onClick={() => openReview('game')}>
                <FileCode2 />
                导出游戏文件
              </button>
              <button onClick={() => openReview('bundle')}>
                <Archive />
                导出完整交付包
              </button>
              <hr />
              <small>图片仅供审阅，无法重新编辑</small>
              <button onClick={() => image('png')}>
                <ImageDown />
                导出 PNG
              </button>
              <button onClick={() => image('svg')}>
                <ImageDown />
                导出 SVG
              </button>
              <button
                onClick={() => {
                  showMenu(false);
                  files.showRecovery();
                }}
              >
                <History />
                恢复草稿 · {files.draftCount}
              </button>
            </div>
          </>
        )}
      </header>
      {(files.tabs.length > 1 || (files.tabs.length > 0 && !files.path)) && (
        <nav className="file-tabs">
          {files.tabs.map((path) => (
            <div key={path} className={path === files.path ? 'current' : ''}>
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
      <main className="workspace">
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
              <div className="studio-links">
                <button onClick={() => show('search')} title={shortcut('全文搜索 Ctrl+F')}>
                  <Search />
                  全文搜索
                </button>
                <button onClick={() => show('catalog')}>
                  <Users />
                  资料
                </button>
                <button onClick={() => show('diff')}>
                  <GitCompare />
                  版本对比
                </button>
                <button onClick={() => showMap(!minimap)} aria-pressed={minimap}>
                  <MapIcon />
                  小地图
                </button>
              </div>
              <GroupList page={current} />
              <div className="graph-switch">
                <button onClick={() => configure(true)}>
                  <SlidersHorizontal />
                  变量与对白图
                </button>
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
              <button className="outline-add" onClick={() => addFromSelection('passage')}>
                <Plus />
                添加对白段
              </button>
            </div>
          )}
          <Guide openCopy={files.openLesson} />
          <button className="recovery" onClick={files.showRecovery}>
            <History />
            恢复草稿 <small>{files.draftCount}</small>
          </button>
        </aside>
        <div className="board">
          <div className="tools">
            <button className="mode-switch" onClick={switchMode}>
              <BookOpen />
              {script ? '流程图' : '剧本'}
            </button>
            {!script && (
              <>
                <button className="fabAddNode" title="添加对白段" onClick={() => addFromSelection('passage')}>
                  <MessageSquarePlus />
                  对白段
                </button>
                <button onClick={() => addFromSelection('choiceFlag')}>
                  <GitFork />
                  选择
                </button>
                <button onClick={() => addFromSelection('condition')}>
                  <Split />
                  判断
                </button>
                <button onClick={() => addFromSelection('action')}>
                  <SlidersHorizontal />
                  状态
                </button>
                <button onClick={() => addFromSelection('present')}>
                  <PackageOpen />
                  出示物品
                </button>
                <button onClick={() => addFromSelection('jump')}>
                  <Waypoints />
                  跳转
                </button>
                <button onClick={() => addFromSelection('end')}>
                  <StopCircle />
                  结束
                </button>
                <i />
              </>
            )}{' '}
            <button onClick={() => openPaste()}>
              <ClipboardPaste />
              批量粘贴
            </button>
            <span />
            <button className="play-story" onClick={() => openReview('check')}>
              <Play />
              预演
            </button>
            {!script && (
              <>
                <button title="整理画布" onClick={organize}>
                  <GalleryVerticalEnd />
                  整理
                </button>
                <button title="适应画布" onClick={fit}>
                  <Scan />
                </button>
              </>
            )}
          </div>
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
              defaultViewport={{ x: view.current?.x ?? 0, y: view.current?.y ?? 0, zoom: view.current?.scale ?? 1 }}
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
            属性
          </header>
          <Inspector />
        </aside>
      </main>
      <footer className="status">
        <span>
          <CheckCheck />
          {files.dirty ? '未保存' : files.path ? '已保存' : '新建草稿'}
        </span>
        <span className="notice">{files.notice}</span>
        <span>{words} 字</span>
        <span>{talks.length} 句对白</span>
        <span>{optionCount} 个选项</span>
        <span>{stageCount} 处演出</span>
        <button className={issueCounts['错误'] ? 'danger' : ''} onClick={() => showProblems(!problems)}>
          <AlertCircle />
          检查 · {issues.length}
          {['错误', '草稿', '提醒'].filter((k) => issueCounts[k]).map((k) => '　' + issueCounts[k] + k)}
          {problems && <X />}
        </button>
      </footer>
    </Tools.Provider>
  );
}
export default App;
