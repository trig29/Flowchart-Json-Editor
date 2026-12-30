import { RowMenu, useRowDrag, type MenuPoint } from './RowTools';
import { ComposedText } from './ComposedText';
import { ActorInput } from './ActorInput';
import { pages, resultNames } from '../domain/logic';
import { PackageOpen, SlidersHorizontal, Split } from 'lucide-react';
import { createContext, useContext, useLayoutEffect, useState, type KeyboardEvent } from 'react';
import {
  Handle,
  Position,
  useStore,
  useUpdateNodeInternals,
  type NodeProps,
  type Node as RFNode,
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
} from '@xyflow/react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  MoreHorizontal,
  ChevronUp,
  CircleStop,
  CornerDownLeft,
  GitFork,
  GripVertical,
  MessageSquareText,
  Play,
  Plus,
  Scissors,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { Flowchart, Node, Row, RowKind } from '../models/types';
import {
  addOption,
  caption,
  kindOf,
  kinds,
  label,
  line,
  merge,
  mergeTarget,
  lines,
  patch,
  remove,
  setLines,
  split,
  type CardKind,
  type GraphIndex,
} from './graph';
import { splitPosition, height, optionHeight, routeEdge, rowHeight, width } from './layout';

export type CardModel = RFNode<{ node: Node; bundle?: { title: string; expand: () => void } }, 'story'>;
export type Selection = { ids: string[]; row?: string; edge?: string };

export type Update = (c: Flowchart) => Flowchart;
export interface Actions {
  actors: string[];
  settings: () => void;
  properties: (id?: string, row?: string) => void;
  canvas: (id: string) => void;

  lesson: () => void;
  openFile: () => void;
  branch: (node: Node) => void;
  preview: (id: string) => void;
  graph: GraphIndex;
  selection: Selection;
  select: (s: Selection) => void;
  edit: (fn: Update) => void;
  type: (fn: Update) => void;
  begin: () => void;
  finish: () => void;
  focus: (id: string, key?: string) => void;
  add: (tag: CardKind, from?: string, edge?: string) => void;

  locate: (id: string, key?: string) => void;
}
export const Tools = createContext<Actions>(null!);
export const icons = {
  condition: Split,
  action: SlidersHorizontal,
  present: PackageOpen,
  root: Play,
  passage: MessageSquareText,
  choiceFlag: GitFork,
  option: GitFork,
  jump: Undo2,
  end: CircleStop,
};
export function Output({ id, side = false }: { id: string; side?: boolean }) {
  return (
    <Handle
      type="source"
      position={side ? Position.Right : Position.Bottom}
      id={id}
      title="拖到目标节点，或拖至空白处添加对白段"
    />
  );
}
function move<T>(arr: T[], from: number, to: number) {
  const next = arr.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

export function ScriptLines({ node: n, script = false, initial }: { node: Node; script?: boolean; initial?: Flowchart }) {
  const { graph, actors, edit, type, begin, finish, focus, select, selection, branch, lesson, openFile } = useContext(Tools);
  const rows = lines(n);
  const [menu, setMenu] = useState<MenuPoint>();
  function openMenu(el: HTMLElement, id: string) {
    const rect = el.getBoundingClientRect();
    setMenu({id, x:rect.left, y:rect.bottom+4});
  }
  const base = (c: Flowchart) => initial && !c.nodes.some(t => t.id === n.id)
    ? { ...c, nodes: [...c.nodes, n], edges: [...c.edges, ...initial.edges.filter(e => e.targetNodeId === n.id)] } : c;
  const write = (next: Row[]) => edit((c) => setLines(base(c), n, next));
  const drag = useRowDrag((from,to) => {
    write(move(rows,from,to));
    focus(n.id,rows[from].id);
  });
  function insert(at: number, kind: RowKind = 'dialogue', actor = '') {
    const r = line(kind, '', actor);
    write([...rows.slice(0, at), r, ...rows.slice(at)]);
    focus(n.id, r.id);
  }
  function update(i: number, partial: Partial<Row>) {
    type((c) =>
      setLines(
        base(c),
        n,
        rows.map((r, j) => (i === j ? { ...r, ...partial } : r))
      )
    );
  }
  function key(e: KeyboardEvent<HTMLTextAreaElement>, row: Row, i: number) {
    if (e.key === 'Enter') e.stopPropagation();
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === '/' && !row.text) {
      e.preventDefault();
      openMenu(e.currentTarget, row.id);
      return;
    }
    if (e.key === 'Escape') setMenu(undefined);
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const to = i + (e.key === 'ArrowUp' ? -1 : 1);
      if (rows[to]) { write(move(rows,i,to)); focus(n.id,row.id); }
      return;
    }
    if (e.key === 'Enter' && initial) { e.preventDefault(); return; }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      setMenu(undefined);
      insert(i + 1, 'dialogue', row.actor);
    }
    if (e.key === 'Backspace' && !row.text && rows.length > 1 && i > 0) {
      e.preventDefault();
      write(rows.filter((r) => r.id !== row.id));
      focus(n.id, rows[i - 1].id);
    }
  }
  if (!script && n.folded)
    return (
      <button className="summary nodrag" onClick={() => edit((c) => patch(c, n.id, { folded: false }))}>
        {rows.length} 行 · {rows.filter((r) => r.kind === 'stage').length} 处演出　{rows[0]?.text}
      </button>
    );
  return (
    <div className="writing nodrag" onClick={(e) => e.stopPropagation()}>
      {rows.map((r, i) => {
        const isLine = r.kind === 'dialogue';
        const activate = () => select({ ids: [n.id], row: r.id });
        return (
          <div
            key={r.id}
            className={'script-row ' + r.kind + (selection.row === r.id ? ' current' : '')}
            style={script ? undefined : { height: rowHeight(r) }}
            data-row={r.id}
            onClick={activate}
            {...drag.row(i)}
            onContextMenu={e=>{
              e.preventDefault();
              e.stopPropagation();
              activate();
              setMenu({id:r.id,x:e.clientX,y:e.clientY});
            }}
          >
            <span className="grip" {...drag.handle(i,(isLine?r.actor||'旁白':kinds[r.kind])+' · '+(r.text||'空行'),!initial && rows.length>1)}>
              <GripVertical size={13} />
            </span>
            {isLine ? (
              <ActorInput
                actors={actors}
                value={r.actor ?? ''}
                onChange={actor => update(i, { actor })}
                onFocus={() => {
                  activate();
                  begin();
                }}
                onBlur={finish}
                onEnter={() => focus(n.id, r.id)}
              />
            ) : (
              <span className="type-label" title={r.stageId}>
                {kinds[r.kind]}
              </span>
            )}
            <ComposedText
              autoFocus={!!initial}
              measure={(el) => {
                if (
                  script &&
                  el &&
                  el.offsetWidth &&
                  (el.dataset.sized !== r.text || el.dataset.width !== String(el.offsetWidth))
                ) {
                  el.dataset.sized = r.text;
                  el.dataset.width = String(el.offsetWidth);
                  el.style.height = '0px';
                  el.style.height = el.scrollHeight + 2 + 'px';
                }
              }}
              className="body"
              aria-label={isLine ? '台词' : kinds[r.kind]}
              placeholder={initial ? '写下第一句，回车继续' : isLine ? '输入台词，/ 插入标记' : '填写' + kinds[r.kind]}
              value={r.text}
              rows={1}
              onFocus={() => {
                activate();
                begin();
              }}
              onBlur={finish}
              onText={(text) => {
                setMenu(undefined);
                update(i, { text });
              }}
              onKeyDown={(e) => key(e, r, i)}
            />
            {!initial && <button
              className="reveal"
              tabIndex={-1}
              title="行操作"
              aria-haspopup="menu"
              aria-expanded={menu?.id===r.id}
              onClick={e=>openMenu(e.currentTarget,r.id)}
            ><MoreHorizontal size={16}/></button>}
            {menu?.id === r.id && (
              <RowMenu point={menu} close={()=>setMenu(undefined)}>
                {(Object.keys(kinds) as RowKind[]).map((k) => (
                  <button
                    key={k}
                    onClick={() => {
                      if (!r.text) {
                        write(
                          rows.map((t) =>
                            t.id === r.id ? { ...t, kind: k, actor: k === 'dialogue' ? t.actor : undefined } : t
                          )
                        );
                        focus(n.id, r.id);
                      } else insert(i + 1, k);
                    }}
                  >
                    {!r.text ? '设为' : '下方插入'}
                    {kinds[k]}
                  </button>
                ))}
                {(rows.length > 1 || mergeTarget(graph.chart,n)) && <hr/>}
                {i > 0 && (
                  <button
                    onClick={() => {
                      const result = splitChart(n, i);
                      edit(() => result.chart);
                      focus(result.id, r.id);
                    }}
                  >
                    <Scissors />
                    从此行拆分
                  </button>
                )}
                {[-1, 1].map(d => rows[i+d] && <button key={d} onClick={() => {
                  write(move(rows, i, i+d)); focus(n.id, r.id);
                }}>{d < 0 ? '上移一行' : '下移一行'}</button>)}
                {mergeTarget(graph.chart, n) && <button onClick={() => {
                  edit(c => merge(c, n)); focus(n.id, r.id);
                }}>合并下一段</button>}
                {!initial && <><hr/><button className="delete-line" onClick={() => {
                  const next = rows.filter(t => t.id !== r.id);
                  if (!next.length) next.push(line());
                  write(next); focus(n.id, next[Math.min(i,next.length-1)].id);
                }}>
                  <Trash2 />
                  删除行
                </button></>}
              </RowMenu>
            )}
          </div>
        );
      })}
      {initial ? <div className="first-actions">
        <p>Enter 续写　·　Shift + Enter 换行　·　说话人留空为旁白</p>
        <button onClick={openFile}>打开文件</button>
        <button onClick={lesson}>试写教学副本</button>
      </div> : <div className="row-actions">
        {(['dialogue','stage','comment'] as const).map(kind =>
          <button key={kind} className={'add-row '+kind}
            onClick={()=>insert(rows.length,kind,kind==='dialogue'?rows[rows.length-1]?.actor:undefined)}>
            <Plus/>{script?'添加':''}{kinds[kind]}
          </button>)}
        {script && !n.optionOrder?.length && <button className="add-branch" onClick={() => branch(n)}><GitFork/>添加选择</button>}
      </div>}
    </div>
  );

  function splitChart(node: Node, i: number) {
    return split(graph.chart, node, i, splitPosition(node, graph, i));
  }
}

function Options({ node: n }: { node: Node }) {
  const { graph, edit, type, begin, finish, focus, select, selection } = useContext(Tools);
  const items = graph.options(n);
  const condition = n.tag === 'condition',
    present = n.tag === 'present';
  function add() {
    if (present) return;
    const result = addOption(graph.chart, n);
    if (condition) {
      const order = n.optionOrder!;
      result.chart = patch(patch(result.chart, result.id, { text: '条件 ' + items.length }), n.id, {
        optionOrder: [...order.slice(0, -1), result.id, order[order.length - 1]],
      });
    }
    edit(() => result.chart);
    focus(n.id, result.id);
  }
  const reorder = (from: number, to: number) => {
    if (present || (condition && Math.max(from, to) >= items.length - 1)) return;
    const order = n.optionOrder!;
    edit((c) =>
      patch(c, n.id, { optionOrder: move(order, order.indexOf(items[from].id), order.indexOf(items[to].id)) })
    );
  };
  const drag = useRowDrag(reorder);
  return (
    <div className="choice-list nodrag" onClick={(e) => e.stopPropagation()}>
      {items.map((o, i) => (
        <div
          className={'script-row option' + (selection.row === o.id ? ' current' : '')}
          data-row={o.id}
          key={o.id}
          style={{ height: optionHeight(o.text) }}
          {...(!present && !(condition && i===items.length-1) ? drag.row(i) : {})}
        >
          <span className="grip" {...drag.handle(i, (i+1)+' · '+o.text, !present && !(condition && i===items.length-1))}>
            <GripVertical size={13} />
          </span>
          <span className="option-num" title={'返回值 ' + o.choiceId}>
            {i + 1}
          </span>
          <ComposedText
            rows={1}
            className="body"
            aria-label="选项正文"
            placeholder="填写选项"
            readOnly={present || (condition && i === items.length - 1)}
            value={present ? resultNames[i] : o.text}
            onFocus={() => {
              select({ ids: [n.id], row: o.id });
              begin();
            }}
            onBlur={finish}
            onText={text => type(c => patch(c, o.id, { text }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                add();
              }
            }}
          />
          {o.once || o.when || o.actions?.length ? (
            <small className="rule-mark">{o.once ? '一次' : o.when ? '条件' : '动作'}</small>
          ) : null}
          {!present && !(condition && i === items.length - 1) && (
            <div className="small-actions">
              <button disabled={!i} onClick={() => reorder(i, i - 1)} title="上移选项">
                <ArrowUp />
              </button>
              <button
                disabled={i === items.length - (condition ? 2 : 1)}
                onClick={() => reorder(i, i + 1)}
                title="下移选项"
              >
                <ArrowDown />
              </button>
              <button title="删除选项" onClick={() => edit((c) => remove(c, [o.id]))}>
                <Trash2 />
              </button>
            </div>
          )}
          {!present && !graph.edges.some(e=>e.sourceNodeId===o.id) && <span className="end-label">结束</span>}
          <Output id={o.id} side />
        </div>
      ))}
      <div className="row-actions">
        {present ? (
          <small>目标 · {graph.chart.plot.variables.find((v) => v.id === n.itemRef)?.name || '待选择物品'}</small>
        ) : (
          <button onClick={add}>
            <Plus />
            {condition ? '添加判断分支' : '添加选项'}
          </button>
        )}
      </div>
    </div>
  );
}

export function StoryCard({ data: { node: original, bundle }, selected }: NodeProps<CardModel>) {
  const { graph, edit, add, locate, select } = useContext(Tools);
  const n = graph.all.get(original.id) ?? original;
  const kind = kindOf(n),
    Icon = icons[kind];
  const items = graph.options(n);
  const hasChoice = kind === 'choiceFlag' || !!items.length;
  const update = useUpdateNodeInternals();
  const density = useStore((s) => (s.transform[2] < 0.36 ? 0 : s.transform[2] < 0.64 ? 1 : 2));
  const h = height(n, graph);
  const signature = items.map((t) => t.id + ':' + optionHeight(t.text)).join(',');
  useLayoutEffect(() => {
    update(n.id);
  }, [n.id, update, h, signature, density, bundle?.title]);
  if (bundle)
    return (
      <article className="collapsed-group">
        <Handle type="target" position={Position.Top} id="enter" isConnectable={false} />
        <button className="nodrag" onClick={bundle.expand}>
          展开 · {bundle.title}
        </button>
        <Handle type="source" position={Position.Bottom} id={n.id} isConnectable={false} />
      </article>
    );
  const target = graph.edges.find((e) => e.sourceNodeId === n.id)?.targetNodeId;
  const simple = (kind === 'root' && !hasChoice) || kind === 'end';
  return (
    <article
      className={'story-card ' + kind + (selected ? ' active' : '')}
      data-node={n.id}
      style={{ width: width(n) }}
    >
      {kind !== 'root' && <Handle type="target" position={Position.Top} id="enter" title="入口" />}
      <header className="card-grab">
        <Icon size={16} />
        <b>{caption(n)}</b>
        {kind === 'passage' && (
          <>
            <small>
              {n.automatic ? '自动 · ' : ''}
              {lines(n).length} 行
            </small>
            <button
              className="nodrag"
              title={n.folded ? '展开' : '折叠'}
              onClick={() => edit((c) => patch(c, n.id, { folded: !n.folded }))}
            >
              {n.folded ? <ChevronDown /> : <ChevronUp />}
            </button>
          </>
        )}
      </header>
      {kind === 'passage' &&
        (density === 2 || selected ? (
          <ScriptLines node={n} />
        ) : (
          <button className="compact-story nodrag" onClick={() => locate(n.id)}>
            {density
              ? (lines(n).find((r) => r.kind === 'dialogue')?.text || lines(n)[0]?.text || '') +
                ' · ' +
                lines(n).filter((r) => r.kind === 'stage').length +
                ' 处演出'
              : caption(n)}
          </button>
        ))}
      {hasChoice && <Options node={n} />}
      {!simple && !hasChoice && kind !== 'passage' && (
        <button className="summary nodrag" onClick={() => (target ? locate(target) : select({ ids: [n.id] }))}>
          <CornerDownLeft />
          {kind === 'action'
            ? '修改状态 · ' + (n.actions?.length ?? 0) + ' 项'
            : n.gotoGraph
              ? '转到 · ' + pages(graph.chart).find((p) => p.id === n.gotoGraph)?.name
              : target
                ? '定位 · ' + label(graph.all.get(target)!)
                : '在右侧选择目标'}
        </button>
      )}
      {kind !== 'end' && !n.gotoGraph && (!hasChoice || target) && <Output id={n.id} />}
      {kind === 'root' && !target && !hasChoice && (
        <button
          className="first-node nodrag"
          onClick={(e) => {
            e.stopPropagation();
            add('passage', n.id);
          }}
        >
          <Plus />
          添加首段对白
        </button>
      )}
    </article>
  );
}

export function StoryEdge(props: EdgeProps) {
  const { add, graph } = useContext(Tools);
  const route = routeEdge(
    graph,
    props.sourceHandleId ?? props.source,
    { x: props.sourceX, y: props.sourceY },
    { x: props.targetX, y: props.targetY }
  );
  const [path, x, y] = route ? [route.d, route.x, route.y] : getBezierPath(props);
  return (
    <>
      <BaseEdge path={path} markerEnd={props.markerEnd} style={props.style} interactionWidth={24} />
      <EdgeLabelRenderer>
        <button
          className="edge-insert nodrag nopan"
          style={{ transform: 'translate(-50%, -50%) translate(' + x + 'px,' + y + 'px)' }}
          title="在线中插入对白段"
          onClick={() => add('passage', undefined, props.id)}
        >
          <Plus />
        </button>
      </EdgeLabelRenderer>
    </>
  );
}
export const nodeTypes = { story: StoryCard };
export const edgeTypes = { story: StoryEdge };
