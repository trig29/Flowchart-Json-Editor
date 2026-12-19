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
  lines,
  parseScript,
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
export type Paste = { id: string; at: number; rows: Row[]; replace: boolean };
export type Update = (c: Flowchart) => Flowchart;
export interface Actions {
  settings: () => void;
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
  paste: (v: Paste) => void;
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

export function ScriptLines({ node: n, script = false }: { node: Node; script?: boolean }) {
  const { graph, edit, type, begin, finish, focus, select, selection, paste } = useContext(Tools);
  const rows = lines(n);
  const [menu, setMenu] = useState('');
  const [above, placeAbove] = useState(false);
  function openMenu(el: HTMLElement, id: string) {
    const rect = el.getBoundingClientRect();
    const bottom = el.closest('.drawing,.manuscript')!.getBoundingClientRect().bottom;
    placeAbove(bottom - rect.bottom < 280 && rect.top > 320);
    setMenu(id);
  }
  const write = (next: Row[]) => edit((c) => setLines(c, n, next));
  function insert(at: number, kind: RowKind = 'dialogue', actor = '') {
    const r = line(kind, '', actor);
    write([...rows.slice(0, at), r, ...rows.slice(at)]);
    focus(n.id, r.id);
  }
  function update(i: number, partial: Partial<Row>) {
    type((c) =>
      setLines(
        c,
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
    if (e.key === 'Escape') setMenu('');
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      setMenu('');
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
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const from = rows.findIndex((t) => t.id === e.dataTransfer.getData('plot/row'));
              if (from >= 0 && from !== i) write(move(rows, from, i));
            }}
          >
            <span
              className="grip"
              draggable
              title="拖排行"
              onDragStart={(e) => e.dataTransfer.setData('plot/row', r.id)}
            >
              <GripVertical size={13} />
            </span>
            {isLine ? (
              <input
                className="actor"
                placeholder="旁白"
                list="actors"
                aria-label="说话人"
                value={r.actor ?? ''}
                onChange={(e) => update(i, { actor: e.target.value })}
                onFocus={() => {
                  activate();
                  begin();
                }}
                onBlur={finish}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                    e.preventDefault();
                    focus(n.id, r.id);
                  }
                }}
              />
            ) : (
              <span className="type-label" title={r.stageId}>
                {kinds[r.kind]}
              </span>
            )}
            <textarea
              ref={(el) => {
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
              placeholder={isLine ? '输入台词，/ 插入标记' : '填写' + kinds[r.kind]}
              value={r.text}
              rows={1}
              onFocus={() => {
                activate();
                begin();
              }}
              onBlur={finish}
              onChange={(e) => {
                setMenu('');
                update(i, { text: e.target.value });
              }}
              onKeyDown={(e) => key(e, r, i)}
              onPaste={(e) => {
                const value = e.clipboardData.getData('text');
                if (!/[\r\n]/.test(value) && !/^(【.+?】|[^：:]{1,24}[：:])/.test(value)) return;
                const parsed = parseScript(value);
                if (!parsed.length) return;
                e.preventDefault();
                paste({
                  id: n.id,
                  at: r.text || !isLine || r.actor ? i + 1 : i,
                  rows: parsed,
                  replace: !r.text && isLine && !r.actor,
                });
              }}
            />
            <button
              className="reveal"
              tabIndex={-1}
              title="行操作"
              onClick={(e) => openMenu(e.currentTarget, menu === r.id ? '' : r.id)}
            >
              <ChevronDown size={15} />
            </button>
            {menu === r.id && (
              <div
                className={above ? 'row-menu above' : 'row-menu'}
                onClick={(e) => {
                  e.stopPropagation();
                  setMenu('');
                }}
              >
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
                {isLine && (
                  <button
                    onClick={() => {
                      write(rows.map((t) => (t.id === r.id ? { ...t, actor: '' } : t)));
                      focus(n.id, r.id);
                    }}
                  >
                    设为旁白
                  </button>
                )}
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
                <button onClick={() => write(rows.filter((t) => t.id !== r.id))}>
                  <Trash2 />
                  删除行
                </button>
                <button>关闭</button>
              </div>
            )}
          </div>
        );
      })}
      <div className="row-actions">
        <button onClick={() => insert(rows.length, 'dialogue', rows[rows.length - 1]?.actor)}>
          <Plus />
          对白
        </button>
        <button onClick={() => insert(rows.length, 'stage')}>演出</button>
        <button onClick={() => insert(rows.length, 'dev')}>开发备注</button>
        <button onClick={() => insert(rows.length, 'comment')}>创作备注</button>
      </div>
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
  return (
    <div className="choice-list nodrag" onClick={(e) => e.stopPropagation()}>
      {items.map((o, i) => (
        <div
          className={'script-row option' + (selection.row === o.id ? ' current' : '')}
          data-row={o.id}
          key={o.id}
          style={{ height: optionHeight(o.text) }}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            const from = items.findIndex((t) => t.id === e.dataTransfer.getData('plot/option'));
            if (from >= 0) reorder(from, i);
          }}
        >
          <span className="grip" draggable onDragStart={(e) => e.dataTransfer.setData('plot/option', o.id)}>
            <GripVertical size={13} />
          </span>
          <span className="option-num" title={'返回值 ' + o.choiceId}>
            {i + 1}
          </span>
          <textarea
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
            onChange={(e) => type((c) => patch(c, o.id, { text: e.target.value }))}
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
          {o.explicitEnd && <span className="end-label">结束</span>}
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
