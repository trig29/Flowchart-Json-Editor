import { pageId, resultNames } from '../domain/logic';
import { indexGraph, lines } from '../domain/graph';
export * from '../domain/graph';
import { reconcileIds } from '../domain/document';
import { createNode, createEdge } from '../models/flowchart';
import { getTagColor } from '../models/nodeTag';
import type { Flowchart, Node, Position, Row, RowKind } from '../models/types';

export type CardKind = 'passage' | 'choiceFlag' | 'jump' | 'end' | 'condition' | 'action' | 'present';
export const names = {
  condition: '判断',
  action: '状态修改',
  present: '出示物品',
  passage: '对白段',
  choiceFlag: '选择',
  jump: '跳转',
  end: '结束',
  root: '开始',
  option: '选项',
};
export const uid = () => crypto.randomUUID();
export const line = (kind: RowKind = 'dialogue', text = '', actor = ''): Row => ({
  id: uid(),
  kind,
  text,
  actor: kind === 'dialogue' ? actor : undefined,
});

export const kindOf = (n: Node) =>
  n.tag === 'dialogue' || n.tag === 'comment' || n.tag === 'stage' ? 'passage' : n.tag;
export const caption = (n: Node) => (n.rows || kindOf(n) !== 'passage' ? n.text : '') || names[kindOf(n)];
export const label = (n: Node) => {
  const summary = lines(n)
    .find((r) => r.text.trim())
    ?.text.trim()
    .slice(0, 18);
  return summary && caption(n) === '对白段' ? summary : caption(n);
};
export function parseScript(text: string): Row[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((s) => s.trim())
    .map((s) => {
      const note = s.match(
        /^\s*(?:【(演出|开发备注|创作备注|备注|旁白)】|(演出|开发备注|创作备注|备注|旁白)\s*[：:])\s*(.*)$/
      );
      if (note) {
        const k = note[1] || note[2];
        return line(
          k === '旁白' ? 'dialogue' : k === '演出' ? 'stage' : k === '开发备注' ? 'dev' : 'comment',
          note[3]
        );
      }
      const speech = s.match(/^\s*([^：:\n]{1,24}?)\s*[：:]\s*(.*)$/);
      return speech ? line('dialogue', speech[2], speech[1].trim()) : line('dialogue', s);
    });
}

export function patch(c: Flowchart, id: string, fields: Partial<Node>) {
  return { ...c, nodes: c.nodes.map((n) => (n.id === id ? { ...n, ...fields } : n)) };
}
export function setLines(c: Flowchart, n: Node, rows: Row[]) {
  return reconcileIds(
    patch(c, n.id, {
      tag: 'passage',
      text: n.rows ? n.text : '',
      rows: rows.length
        ? rows.map((r) =>
            r.kind === 'dialogue'
              ? { ...r, actorRef: c.plot.resources.actors.find((a) => a.name === r.actor)?.id }
              : { id: r.id, text: r.text, kind: r.kind, stageId: r.stageId, metadata: r.metadata }
          )
        : [line()],
      actor: undefined,
      stageId: undefined,
      backgroundColor: getTagColor('passage'),
    })
  );
}

function build(tag: CardKind | 'option', position: Position, rows?: Row[]): Node {
  const n = createNode(uid(), position, { width: tag === 'end' ? 172 : 344, height: 100 });
  return {
    ...n,
    tag,
    text: '',
    actor: undefined,
    backgroundColor: getTagColor(tag),
    rows: tag === 'passage' ? (rows ?? [line()]) : undefined,
  };
}
function port(n: Node, type: 'input' | 'output') {
  const cp = n.connectionPoints.find((p) => p.type === type);
  if (!cp) throw Error('节点缺少端口 · ' + n.id);
  return cp.id;
}
const wire = (from: Node, to: Node) => createEdge(uid(), from.id, port(from, 'output'), to.id, port(to, 'input'));

export function link(c: Flowchart, source: string, target?: string, end = false) {
  const a = c.nodes.find((n) => n.id === source);
  const b = c.nodes.find((n) => n.id === target);
  if (
    !a ||
    (b && pageId(c, a) !== pageId(c, b)) ||
    a.tag === 'end' ||
    a.tag === 'choiceFlag' ||
    a.optionOrder?.length ||
    b?.tag === 'root' ||
    b?.tag === 'option' ||
    source === target ||
    (target && !b)
  )
    return c;
  const edges = c.edges.filter((e) => e.sourceNodeId !== source);
  if (b) edges.push(wire(a, b));
  return reconcileIds({ ...patch(c, source, { explicitEnd: end || undefined, gotoGraph: undefined }), edges });
}

export function addOption(c: Flowchart, owner: Node) {
  const item = build('option', owner.position);
  item.graphId = owner.graphId;
  const chart = reconcileIds({ ...c, nodes: [...c.nodes, item], edges: [...c.edges, wire(owner, item)] });
  return { chart, id: item.id };
}

export function insert(
  c: Flowchart,
  tag: CardKind,
  position: Position,
  from?: string,
  edgeId?: string,
  rows?: Row[],
  graphId?: string
) {
  const n = build(tag, position, rows);
  let chart = { ...c, nodes: [...c.nodes, n] };
  const old = c.edges.find((e) => e.id === edgeId);
  const page = c.nodes.find((t) => t.id === (old?.sourceNodeId ?? from))?.graphId ?? graphId;
  n.graphId = page === c.plot.event.entry ? undefined : page;
  if (old) {
    const previous = c.nodes.find((node) => node.id === old.sourceNodeId)!;
    const target = c.nodes.find((node) => node.id === old.targetNodeId)!;
    chart.edges = [
      ...c.edges.filter((e) => e.id !== old.id),
      wire(previous, n),
      { ...wire(n, target), metadata: old.metadata, color: old.color },
    ];
  } else if (from) chart = link(chart, from, n.id);
  if (tag === 'condition' || tag === 'present') {
    for (const text of tag === 'condition' ? ['条件 1', '其他'] : resultNames) {
      const item = addOption(chart, n);
      chart = patch(item.chart, item.id, { text });
    }
  }
  if (tag === 'choiceFlag') {
    chart = addOption(chart, n).chart;
    chart = addOption(chart, n).chart;
  }
  return { chart: reconcileIds(chart), id: n.id };
}

export function split(c: Flowchart, n: Node, at: number, position: Position) {
  const rows = lines(n);
  if (at < 1 || at >= rows.length) return { chart: c, id: n.id };
  const next = build('passage', position, rows.slice(at));
  next.graphId = n.graphId;
  next.automatic = n.automatic;
  next.optionOrder = n.optionOrder;
  const chart = setLines(c, n, rows.slice(0, at));
  chart.nodes.push(next);
  chart.edges = [
    ...chart.edges.map((e) =>
      e.sourceNodeId === n.id ? { ...e, sourceNodeId: next.id, sourcePointId: port(next, 'output') } : e
    ),
    wire(n, next),
  ];
  chart.plot.nextChoice['group:' + next.id] = c.plot.nextChoice['group:' + n.id] ?? 1;
  return { chart: reconcileIds(chart), id: next.id };
}
export function mergeTarget(c: Flowchart, n: Node) {
  if (!lines(n).length) return;
  const out = c.edges.filter((e) => e.sourceNodeId === n.id);
  if (out.length !== 1) return;
  const target = c.nodes.find((t) => t.id === out[0].targetNodeId);
  if (
    !target ||
    target.id === n.id ||
    !lines(target).length ||
    !!target.automatic !== !!n.automatic ||
    c.edges.some((e) => e.sourceNodeId === target.id && e.targetNodeId === n.id) ||
    c.edges.filter((e) => e.targetNodeId === target.id).length !== 1
  )
    return;
  return target;
}
export function merge(c: Flowchart, n: Node) {
  const target = mergeTarget(c, n);
  if (!target) return c;
  const chart = setLines(c, n, [...lines(n), ...lines(target)]);
  chart.nodes = chart.nodes
    .filter((t) => t.id !== target.id)
    .map((t) =>
      t.id !== n.id
        ? t
        : {
            ...t,
            optionOrder: target.optionOrder,
            folded: false,
            metadata: target.metadata ? { ...t.metadata, merged: { ...target.metadata } } : t.metadata,
          }
    );
  chart.edges = chart.edges
    .filter((e) => e.targetNodeId !== target.id)
    .map((e) =>
      e.sourceNodeId === target.id ? { ...e, sourceNodeId: n.id, sourcePointId: port(n, 'output') } : e
    );
  chart.plot.nextChoice['group:' + n.id] = Math.max(
    chart.plot.nextChoice['group:' + n.id] ?? 1,
    c.plot.nextChoice['group:' + target.id] ?? 1
  );
  return reconcileIds(chart);
}

function expand(c: Flowchart, keys: string[]) {
  const { owners, all } = indexGraph(c);
  const selected = new Set(keys.filter((id) => all.get(id)?.tag !== 'root'));
  for (const [option, owner] of owners) if (selected.has(owner)) selected.add(option);
  return selected;
}
export function remove(c: Flowchart, keys: string[]) {
  const ids = expand(c, keys);
  return reconcileIds({
    ...c,
    plot: {
      ...c.plot,
      groups: c.plot.groups?.flatMap((g) => {
        if (!Array.isArray(g.members)) return [g];
        const members = g.members.filter((id) => !ids.has(id));
        return members.length ? [{ ...g, members }] : [];
      }),
    },
    nodes: c.nodes.filter((n) => !ids.has(n.id)),
    edges: c.edges.filter((e) => !ids.has(e.sourceNodeId) && !ids.has(e.targetNodeId)),
  });
}
export function duplicate(c: Flowchart, source: Flowchart, keys: string[], offset: Position, destination?: string) {
  const ids = expand(source, keys);
  const mapping = new Map([...ids].map((id) => [id, uid()]));
  const copies = source.nodes
    .filter((n) => ids.has(n.id))
    .map((n) => {
      const id = mapping.get(n.id)!;
      return {
        ...n,
        id,
        position: { x: n.position.x + offset.x, y: n.position.y + offset.y },
        graphId: destination ? (destination === c.plot.event.entry ? undefined : destination) : n.graphId,
        when: n.when && {
          ...n.when,
          terms: n.when.terms.map((t) => (t.chosen ? { ...t, ref: mapping.get(t.ref) ?? t.ref } : t)),
        },
        connectionPoints: n.connectionPoints.map((p) => ({ ...p, id: id + '-' + p.id })),
        rows: n.rows?.map((row) => ({ ...row, id: uid(), stageId: undefined })),
        stageId: undefined,
        choiceId: undefined,
        optionOrder: n.optionOrder?.flatMap((k) => mapping.get(k) ?? []),
      };
    });
  const links = source.edges
    .filter((e) => ids.has(e.sourceNodeId) && ids.has(e.targetNodeId))
    .map((e) => {
      const from = mapping.get(e.sourceNodeId)!,
        to = mapping.get(e.targetNodeId)!;
      return {
        ...e,
        id: uid(),
        sourceNodeId: from,
        targetNodeId: to,
        sourcePointId: from + '-' + e.sourcePointId,
        targetPointId: to + '-' + e.targetPointId,
      };
    });
  return {
    chart: reconcileIds({ ...c, nodes: [...c.nodes, ...copies], edges: [...c.edges, ...links] }),
    ids: keys.flatMap((k) => mapping.get(k) ?? []),
  };
}

export function addGraph(c: Flowchart, name: string, key: string, id: string = uid()) {
  const root = {
    ...createNode(uid(), { x: 400, y: 200 }, { width: 180, height: 80 }),
    graphId: id,
    tag: 'root' as const,
    text: '对话开始',
    backgroundColor: getTagColor('root'),
  };
  return {
    id,
    chart: {
      ...c,
      nodes: [...c.nodes, root],
      plot: { ...c.plot, graphs: [...(c.plot.graphs ?? []), { id, name, key }] },
    },
  };
}
export function jumpGraph(c: Flowchart, id: string, to: string) {
  return patch(link(c, id), id, { gotoGraph: to || undefined });
}
