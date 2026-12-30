import {variable,rule,action} from './logic';
import { z } from 'zod';
import type { Flowchart, Node } from '../models/types';
import { getTagColor } from '../models/nodeTag';

const id = z.string().min(1);
const count = z.number().int().positive().safe();
const number = z.number().finite();
const point = z.object({ x: number, y: number }).strict();
const meta = z.record(z.unknown()).optional();
const asset = z.object({ id, name: z.string(), gameId: z.string().optional() }).passthrough();
const header = z.object({
  format: z.literal('plot-editor'),
  schemaVersion: z.literal(2),
  documentId: id,
  title: z.string(),
  event: z.object({ map: z.string(), name: z.string(), entry: id }).strict(),
  resources: z.object({ actors: z.array(asset), items: z.array(asset), flags: z.array(asset) }).strict(),
  variables: z.array(variable),
  mainKey:z.string().optional(),
  graphs:z.array(z.object({id,key:z.string(),name:z.string()}).strict()).optional(),
  nextChoice: z.record(count),
  nextStage: count,
  exportSettings: meta,
}).strict();

// Accept legacy row fields, but never include them in the current model or exports.
const logicNode = z.object({
  id, tag: z.enum(['root', 'dialogue', 'option', 'choiceFlag', 'comment', 'stage', 'passage', 'jump', 'end','condition','action','present']),
  automatic:z.boolean().optional(), graphId:id.optional(),gotoGraph:id.optional(),when:rule.optional(),once:z.boolean().optional(),actions:z.array(action).optional(),itemRef:z.string().optional(),
  text: z.string(), actor: z.string().optional(), metadata: meta,
  rows: z.array(z.object({
    actorRef:id.optional(), duration:z.number().finite().nonnegative().optional(),
    left:z.unknown().optional(),right:z.unknown().optional(),cue:z.string().optional(),cueNote:z.string().optional(),
    id,
    // Older v2 drafts used dev for notes that were emitted as script comments.
    kind: z.enum(['dialogue','stage','dev','comment']).transform(kind => kind === 'dev' ? 'comment' : kind),
    text: z.string(), actor: z.string().optional(), stageId: z.string().regex(/^S\d+$/).optional(), metadata: meta,
  }).strict().transform(({ left, right, ...row }) => row)).min(1).optional(),
  optionOrder: z.array(id).optional(), choiceId: count.optional(),
  stageId: z.string().regex(/^S\d+$/).optional(), explicitEnd: z.boolean().optional(),
}).strict();
const link = z.object({
  id, sourceNodeId: id, targetNodeId: id, sourcePointId: id, targetPointId: id, metadata: meta,
}).strict();
const graphicalNode = z.object({
  id, position: point, size: z.object({ width: number.positive(), height: number.positive() }),
  backgroundColor: z.string(), folded: z.boolean().optional(),
  connectionPoints: z.array(z.object({
    id, type: z.enum(['input', 'output']), position: point,
  }).strict()),
}).strict();
const schema = header.extend({
  graph: z.object({ id, nodes: z.array(logicNode), edges: z.array(link), metadata: meta }).strict(),
  layout: z.object({
    nodes: z.array(graphicalNode),
    edges: z.array(z.object({ id, color: z.string().optional() }).strict()),
    viewState: point.extend({ scale: number.positive() }),
    groups: z.array(z.record(z.unknown())).optional(),
  }).strict(),
});

export type PlotHeader = z.infer<typeof header> & { groups?: Record<string, unknown>[] };
export const defaultView = { x: 0, y: 0, scale: 1 };
export function newHeader(title = '未命名剧本'): PlotHeader {
  return {
    format: 'plot-editor', schemaVersion: 2, documentId: crypto.randomUUID(), title,
    event: { map: '', name: '', entry: 'main' },
    resources: { actors: [], items: [], flags: [] }, variables: [],
    nextChoice: {}, nextStage: 1,
  };
}

// Only migration may consult coordinates. Subsequent connections append in creation order.
export function reconcileIds(chart: Flowchart, inferLegacyOrder = false): Flowchart {
  const plot = { ...chart.plot, nextChoice: { ...chart.plot.nextChoice } };
  const choices = new Map(chart.nodes.filter(n => n.tag === 'option').map(n => [n.id, n]));
  const outgoing = new Map<string, Set<string>>();
  for (const edge of chart.edges) {
    if (!choices.has(edge.targetNodeId)) continue;
    const targets = outgoing.get(edge.sourceNodeId) ?? new Set<string>();
    targets.add(edge.targetNodeId);
    outgoing.set(edge.sourceNodeId, targets);
  }
  const rank = (a: string, b: string) => {
    const p = choices.get(a)!.position, q = choices.get(b)!.position;
    return p.y - q.y || p.x - q.x || (a === b ? 0 : a < b ? -1 : 1);
  };
  const assigned = new Map<string, number>();
  // A v1 graph can share an option node between several parents. Allocate its
  // number once, in a slot free under every parent, and report ambiguity in open.ts.
  const connected = new Set(chart.edges.map(e => e.sourceNodeId));
  const parents = new Map<string, string[]>();
  const assignedByParent = new Map<string, Set<number>>();
  for (const [parent, keys] of outgoing) {
    const group = 'group:' + parent;
    assignedByParent.set(group, new Set());
    for (const key of keys) parents.set(key, [...(parents.get(key) ?? []), group]);
  }
  const nodes = chart.nodes.map(n => {
    const children = outgoing.get(n.id);
    const ordered = n.optionOrder?.filter(key => children?.has(key)) ?? [];
    const pending = [...(children ?? [])].filter(key => !ordered.includes(key));
    if (inferLegacyOrder) pending.sort(rank);
    ordered.push(...pending);
    for (const key of ordered) {
      if (assigned.has(key)) continue;
      const groups = parents.get(key)!;
      let num = choices.get(key)?.choiceId;
      if (!num || groups.some(group => assignedByParent.get(group)!.has(num!)))
        num = Math.max(...groups.map(group => plot.nextChoice[group] ?? 1));
      assigned.set(key, num);
      for (const group of groups) {
        assignedByParent.get(group)!.add(num);
        plot.nextChoice[group] = Math.max(plot.nextChoice[group] ?? 1, num + 1);
      }
    }
    const rows = n.rows?.map(row => ({
      ...row, stageId: row.kind === 'stage' ? row.stageId ?? 'S' + String(plot.nextStage++).padStart(3, '0') : undefined,
    }));
    return {
      ...n, rows, optionOrder: ordered.length ? ordered : undefined,
      stageId: n.tag === 'stage' ? n.stageId ?? 'S' + String(plot.nextStage++).padStart(3, '0') : undefined,
    };
  });
  return { ...chart, plot, nodes: nodes.map(n => ({
    ...n, choiceId: n.tag === 'option' ? assigned.get(n.id) ?? n.choiceId : undefined,
    explicitEnd: n.tag === 'option' && !connected.has(n.id) ? n.explicitEnd : undefined,
  })) };
}

function unique<T extends { id: string }>(items: T[], label: string) {
  const result = new Map(items.map(item => [item.id, item]));
  if (result.size !== items.length) throw Error(label + ' ID 重复');
  return result;
}

export function readV2(raw: unknown): Flowchart {
  const checked = schema.safeParse(raw);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw Error('流程图字段损坏 ' + issue.path.join('.') + ' · ' + issue.message);
  }
  const { graph, layout, ...plot } = checked.data;
  const ids=unique([{id:graph.id},...(plot.graphs??[])],'对白图');
  if (graph.id !== plot.event.entry || graph.nodes.some(n=>!ids.has(n.graphId??graph.id)) ||
    [...ids.keys()].some(key=>graph.nodes.filter(n=>n.tag==='root' && (n.graphId??graph.id)===key).length!==1))
    throw Error('入口图或开始节点无效');
  unique(plot.variables, '局部变量');
  for (const entries of Object.values(plot.resources)) unique(entries, '资料');
  const logic = unique(graph.nodes, '节点');
  unique(graph.edges, '连线');
  const boxes = unique(layout.nodes, '节点布局');
  const styles = unique(layout.edges, '连线布局');
  if (boxes.size !== graph.nodes.length || styles.size !== graph.edges.length) throw Error('布局数量不匹配');
  const children = new Map<string, Set<string>>();
  const edges = graph.edges.map(edge => {
    const { sourceNodeId: from, targetNodeId: to } = edge;
    if (!styles.has(edge.id) || !boxes.get(from)?.connectionPoints.some(p => p.type === 'output' && p.id === edge.sourcePointId)
        || !boxes.get(to)?.connectionPoints.some(p => p.type === 'input' && p.id === edge.targetPointId))
      throw Error('连线引用了不存在的节点或端口 · ' + edge.id);
    if((logic.get(from)?.graphId??graph.id)!==(logic.get(to)?.graphId??graph.id))throw Error('跨图连接请使用跳转');
    const group = children.get(from) ?? new Set<string>();
    group.add(to);
    children.set(from, group);
    return { ...edge, ...styles.get(edge.id) };
  });
  const stages = new Set<number>();
  const rowIds = new Set<string>();
  function checkStage(key: string, stageId?: string) {
    const num = Number(stageId?.slice(1));
    if (!num || stages.has(num) || num >= plot.nextStage) throw Error('演出编号无效 · ' + key);
    stages.add(num);
  }
  const nodes = graph.nodes.map<Node>(n => {
    const box = boxes.get(n.id);
    if (!box) throw Error('缺少节点布局 · ' + n.id);
    unique(box.connectionPoints, '端口');
    const options = [...(children.get(n.id) ?? [])].filter(k => logic.get(k)?.tag === 'option');
    const order = n.optionOrder ?? [];
    if (order.length !== options.length || options.some(key => !order.includes(key)))
      throw Error('选项顺序与连线不符 · ' + n.id);
    if (options.length) {
      const numbers = new Set<number>();
      const next = plot.nextChoice['group:' + n.id];
      for (const option of options) {
        const value = logic.get(option)!.choiceId;
        if (!next || !value || numbers.has(value) || value >= next) throw Error('选项编号无效 · ' + option);
        numbers.add(value);
      }
    }
    if ((n.tag === 'passage') !== !!n.rows) throw Error('对白段内容无效 · ' + n.id);
    if (n.tag === 'stage') checkStage(n.id, n.stageId);
    for (const row of n.rows ?? []) {
      if (rowIds.has(row.id) || (logic.has(row.id) && logic.get(row.id)?.tag !== 'passage'))
        throw Error('对白行 ID 重复 · ' + row.id);
      rowIds.add(row.id);
      if (row.kind === 'stage') checkStage(row.id, row.stageId);
    }
    return { ...n, ...box, childCount: n.tag === 'choiceFlag' ? children.get(n.id)?.size ?? 0 : undefined };
  });
  return { plot: { ...plot, groups: layout.groups }, nodes, edges, viewState: layout.viewState, metadata: graph.metadata };
}

export function serializePlot(chart: Flowchart): string {
  const { groups, ...plot } = chart.plot;
  const nodes = chart.nodes.map(({ position, size, connectionPoints, backgroundColor, folded, childCount, ...n }) => n);
  const edges = chart.edges.map(({ color, ...e }) => e);
  return JSON.stringify({
    ...plot, graph: { id: plot.event.entry, nodes, edges, metadata: chart.metadata },
    layout: {
      nodes: chart.nodes.map(({ id, position, size, connectionPoints, backgroundColor, folded }) =>
        ({ id, position, size, connectionPoints, backgroundColor, folded })),
      edges: chart.edges.map(({ id, color }) => ({ id, color })),
      viewState: chart.viewState ?? defaultView, groups,
    },
  }, null, 2) + '\n';
}

export function promoteStages(chart: Flowchart, ids: Set<string>): Flowchart {
  return reconcileIds({ ...chart, nodes: chart.nodes.map(n =>
    n.tag === 'comment' && ids.has(n.id) ? { ...n, tag: 'stage', backgroundColor: getTagColor('stage') } : n) });
}
