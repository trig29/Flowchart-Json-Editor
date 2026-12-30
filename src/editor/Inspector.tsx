import { ActorInput } from './ActorInput';
import { shortcut } from '../shortcuts';
import { GroupActions } from './Groups';
import { DirectionFields } from './DirectionFields';
import { LogicFields } from './Logic';
import { pageId, pages } from '../domain/logic';
import { jumpGraph } from './graph';
import { Play } from 'lucide-react';
import { useContext, useRef, useEffect } from 'react';
import { ArrowDownRight, ChevronRight, CornerLeftUp, GitMerge, Plus, Scissors, Trash2, X } from 'lucide-react';
import type { Node, RowKind } from '../models/types';
import { Tools } from './Card';
import {
  caption,
  kindOf,
  kinds,
  label,
  lines,
  link,
  merge,
  mergeTarget,
  patch,
  remove,
  setLines,
  split,
  issueTask,
  type Issue,
  type CardKind,
} from './graph';
import { splitPosition } from './layout';

function Exit({ node, owner }: { node: Node; owner: Node }) {
  const { graph, edit, locate, add, selection } = useContext(Tools);
  const { edges, cards } = graph;
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (node.tag === 'option' && selection.row === node.id) panel.current?.scrollIntoView({ block: 'nearest' });
  }, [selection.row, node.id, node.tag]);
  const current = edges.filter((e) => e.sourceNodeId === node.id);
  return (
    <div ref={panel} className="exit-config">
      <label>
        {node.tag === 'option' ? node.text || '空选项' : '后续节点'}
        <select
          aria-label={'后续 · ' + (node.text || caption(node))}
          value={
            node.gotoGraph
              ? '$graph:' + node.gotoGraph
              : (current[0]?.targetNodeId ?? '')
          }
          onChange={(e) => {
            const id = e.target.value;
            if (id.startsWith('$graph:')) {
              edit((c) => jumpGraph(c, node.id, id.slice(7)));
              return;
            }
            edit(c => link(c, node.id, id || undefined));
          }}
        >
          <option value="">{node.tag === 'jump' || owner.tag === 'present' ? '未连接' : '无后续 · 自动结束'}</option>
          {node.tag === 'jump' &&
            pages(graph.chart)
              .filter((p) => p.id !== pageId(graph.chart, node))
              .map((p) => (
                <option key={p.id} value={'$graph:' + p.id}>
                  切换到 · {p.name}
                </option>
              ))}
          {cards
            .filter(
              (t) =>
                pageId(graph.chart, t) === pageId(graph.chart, owner) &&
                (t.id !== owner.id || node.tag === 'option') &&
                t.tag !== 'root' &&
                t.tag !== 'option'
            )
            .map((t, i) => (
              <option key={t.id} value={t.id}>
                {i + 1} · {label(t)}
              </option>
            ))}
        </select>
      </label>
      {current.map((edge) => (
        <button key={edge.id} onClick={() => locate(edge.targetNodeId)}>
          <ArrowDownRight />
          定位 · {label(graph.all.get(edge.targetNodeId)!)}
        </button>
      ))}
      {node.gotoGraph && (
        <button
          onClick={() => {
            const to = cards.find((t) => t.tag === 'root' && pageId(graph.chart, t) === node.gotoGraph);
            if (to) locate(to.id);
          }}
        >
          查看目标图
        </button>
      )}
      {!current.length && !node.gotoGraph && (
        <div className="branch-buttons">
          {(['passage', 'choiceFlag', 'jump'] as CardKind[]).map((kind, i) => (
            <button key={kind} onClick={() => add(kind, node.id)}>
              <Plus />
              {['对白', '选择', '跳转'][i]}
            </button>
          ))}
        </div>
      )}
      {node.tag === 'option' && owner.tag !== 'present' && (
        <details className="branch-logic">
          <summary>
            {owner.tag === 'condition' ? '配置判断与动作' : '显示条件与动作'}
            {node.once ? ' · 仅一次' : ''}
          </summary>
          <LogicFields
            node={node}
            condition={owner.tag === 'condition'}
            fallback={owner.optionOrder?.[owner.optionOrder.length - 1] === node.id && owner.tag === 'condition'}
          />
        </details>
      )}
    </div>
  );
}

export function Inspector() {
  const {
    actors,
    graph: g,
    selection: s,
    select,
    edit,
    type,
    begin,
    finish,
    focus,
    locate,
    add,
    preview,
  } = useContext(Tools);
  const n = g.all.get(s.ids[0]);
  const edge = g.edges.find((e) => e.id === s.edge);
  const props = { onFocus: begin, onBlur: finish };
  const plot = g.chart.plot;
  const removeSelection = () => {
    edit((c) => remove(c, s.ids));
    select({ ids: [] });
  };
  if (edge)
    return (
      <section className="fields">
        <h3>连线</h3>
        <button onClick={() => locate(g.parent(edge.sourceNodeId))}>
          来源 · {label(g.all.get(edge.sourceNodeId)!)}
        </button>
        <button onClick={() => locate(edge.targetNodeId)}>目标 · {label(g.all.get(edge.targetNodeId)!)}</button>
        <button onClick={() => add('passage', undefined, edge.id)}>
          <Plus />
          在中间插入对白段
        </button>
        <label>
          连线颜色
          <input
            type="color"
            value={edge.color || '#939bb6'}
            onChange={(e) =>
              edit((c) => ({
                ...c,
                edges: c.edges.map((t) => (t.id === edge.id ? { ...t, color: e.target.value } : t)),
              }))
            }
          />
        </label>
        <button
          className="danger"
          onClick={() => {
            edit((c) => ({ ...c, edges: c.edges.filter((t) => t.id !== edge.id) }));
            select({ ids: [] });
          }}
        >
          <Trash2 />
          断开连线
        </button>
      </section>
    );
  if (s.ids.length > 1)
    return (
      <section className="fields">
        <h3>已选择 {s.ids.length} 个节点</h3>
        <GroupActions />
        <p>{shortcut('Ctrl+C 复制，Ctrl+V 粘贴。')}所选范围内的连线会一起复制。</p>
        <button onClick={removeSelection} className="danger">
          <Trash2 />
          删除选中节点
        </button>
      </section>
    );
  if (!n)
    return (
      <section className="fields">
        <h3>流程图信息</h3>
        <label>
          剧本名称
          <input
            {...props}
            value={plot.title}
            onChange={(e) => type((c) => ({ ...c, plot: { ...plot, title: e.target.value } }))}
          />
        </label>
        <label>
          地图 ID
          <input
            {...props}
            placeholder="可稍后填写，如 roof"
            value={plot.event.map}
            onChange={(e) =>
              type((c) => ({ ...c, plot: { ...plot, event: { ...plot.event, map: e.target.value } } }))
            }
          />
        </label>
        <label>
          事件 ID
          <input
            {...props}
            placeholder="可稍后填写，如 roof_talk_5"
            value={plot.event.name}
            onChange={(e) =>
              type((c) => ({ ...c, plot: { ...plot, event: { ...plot.event, name: e.target.value } } }))
            }
          />
        </label>
        <hr />
        <h4>写作快捷键</h4>
        {[
          ['下一句', 'Enter'],
          ['句内换行', 'Shift + Enter'],
          ['插入标记', '/'],
          ['多选', 'Shift + 拖动'],
          ['保存', shortcut('Ctrl+S')],
        ].map(([name, key]) => (
          <div className="shortcut" key={name}>
            {name}
            <kbd>{key}</kbd>
          </div>
        ))}
      </section>
    );
  const rows = lines(n),
    row = rows.find((t) => t.id === s.row);
  const options = g.options(n);
  const from = g.edges.filter((e) => e.targetNodeId === n.id);
  const target = mergeTarget(g.chart, n);
  const i = rows.findIndex((r) => r.id === s.row);
  return (
    <section className="fields">
      <h3>
        {caption(n)}
        <button title="查看流程图信息" onClick={() => select({ ids: [] })}>
          <X />
        </button>
      </h3>
      {(n.tag === 'present' || n.tag === 'action') && <LogicFields node={n} />}
      {n.tag === 'condition' && <p>按从上到下的顺序判断，进入首个匹配的分支。均不满足时进入「其他」。</p>}
      {row && (
        <>
          <h4>
            第 {i + 1} 行　{row.stageId}
          </h4>
          <label>
            类型
            <select
              value={row.kind}
              onChange={(e) => {
                const kind = e.target.value as RowKind;
                edit((c) =>
                  setLines(
                    c,
                    n,
                    rows.map((r) =>
                      r.id === row.id ? { ...r, kind, actor: kind === 'dialogue' ? r.actor : undefined } : r
                    )
                  )
                );
              }}
            >
              {Object.entries(kinds).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {row.kind === 'dialogue' && (
            <label>
              说话人
              <ActorInput
                key={row.id}
                actors={actors}
                {...props}
                value={row.actor ?? ''}
                onChange={(actor) =>
                  type((c) =>
                    setLines(
                      c,
                      n,
                      rows.map((r) => (r.id === row.id ? { ...r, actor } : r))
                    )
                  )
                }
              />
            </label>
          )}
          {row.kind === 'stage' && <p>演出描述会保留在源文件中，供后续生成脚本 TODO。</p>}
          {row.kind === 'comment' && <p>备注只保存在可编辑源稿中，收到源稿的人可以看到。</p>}
          {i > 0 && (
            <button
              onClick={() => {
                const result = split(g.chart, n, i, splitPosition(n, g, i));
                edit(() => result.chart);
                focus(result.id, row.id);
              }}
            >
              <Scissors />
              从此行拆分
            </button>
          )}
        </>
      )}
      {target && (
        <button onClick={() => edit((c) => merge(c, n))}>
          <GitMerge />
          合并下一段
        </button>
      )}
      <hr />
      {options.length > 0
        ? options.map((o) => <Exit key={o.id} node={o} owner={n} />)
        : n.tag !== 'end' && n.tag !== 'choiceFlag' && <Exit node={n} owner={n} />}
      {n.tag !== 'end' && <button onClick={() => preview(n.id)}><Play/>从此节点预演</button>}
      {row?.kind === 'dialogue' && <details className="field-group">
        <summary>演出设置{row.duration || row.cue ? ' · 已设置':''}</summary>
        <DirectionFields node={n} row={row}/>
      </details>}
      <details className="field-group">
        <summary>节点设置{n.automatic?' · 自动演出':''}</summary>
      {(n.tag === 'passage' || n.tag === 'choiceFlag' || n.tag === 'jump') && (
        <label>
          节点名称
          <input
            {...props}
            value={n.text}
            placeholder="可选"
            onChange={(e) => type((c) => patch(c, n.id, { text: e.target.value }))}
          />
        </label>
      )}
      {rows.length > 0 && (
        <label>
          整段播放
          <select
            value={n.automatic ? 'auto' : 'normal'}
            onChange={(e) => edit((c) => patch(c, n.id, { automatic: e.target.value === 'auto' || undefined }))}
          >
            <option value="normal">普通阅读</option>
            <option value="auto">自动演出</option>
          </select>
        </label>
      )}
      </details>
      {row && <button
            onClick={() => {
              edit((c) =>
                setLines(
                  c,
                  n,
                  rows.filter((r) => r.id !== row.id)
                )
              );
              select({ ids: [n.id] });
            }}
          >
            <Trash2 />
            删除此行
          </button>}
      {!!from.length && (
        <>
          <h4>跳入来源 · {from.length}</h4>
          {from.map((e) => (
            <button key={e.id} onClick={() => locate(g.parent(e.sourceNodeId), e.sourceNodeId)}>
              <CornerLeftUp />
              {label(g.all.get(e.sourceNodeId)!)}
            </button>
          ))}
        </>
      )}
      {kindOf(n) !== 'root' && (
        <>
          <hr />
          <button className="danger" onClick={removeSelection}>
            <Trash2 />
            删除节点
          </button>
        </>
      )}
    </section>
  );
}

export function Problems({ issues, close }: { issues: Issue[]; close: () => void }) {
  const { graph, locate, properties } = useContext(Tools);
  return (
    <section className="problems">
      <header>
        <h3>检查结果 · {issues.length}</h3>
        <button title="关闭问题" onClick={close}>
          <X />
        </button>
      </header>
      <p>源文件随时可保存。没有后续的对白和选项会自动结束。导出剧本文件和 Word 文档无需填写游戏 ID。</p>
      {!issues.length && <p>未发现基础结构问题。</p>}
      {issues.map((issue, i) => (
        <button
          className="issue"
          key={i}
          onClick={() => {
            close();
            if (issue.field === 'event') properties();
            else locate(issue.id, issue.row);
          }}
        >
          <em data-level={issueTask(issue,graph)==='预演'?'错误':issue.level}>{issueTask(issue,graph)}</em>
          <span>
            {issue.message}
            <small>{label(graph.all.get(issue.id)!)}</small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </section>
  );
}
