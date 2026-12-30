import { destinations, pageId } from './logic';
import type { Flowchart, Node, Row, RowKind } from '../models/types';
export const kinds: Record<RowKind, string> = {
  dialogue: '对白',
  stage: '演出',
  comment: '备注',
};
export function lines(node: Node): Row[] {
  if (node.rows) return node.rows;
  if (node.tag !== 'dialogue' && node.tag !== 'comment' && node.tag !== 'stage') return [];
  const { id, tag: kind, text, actor, stageId } = node;
  return [{ id, kind, text, actor, stageId }];
}

export function indexGraph(c: Flowchart) {
  const all = new Map(c.nodes.map((n) => [n.id, n]));
  const owners = new Map<string, string>();
  // Only hide structural parent → option edges. Ambiguous legacy options remain visible.
  const incoming = new Map<string, number>();
  for (const e of c.edges) incoming.set(e.targetNodeId, (incoming.get(e.targetNodeId) ?? 0) + 1);
  for (const n of c.nodes)
    for (const key of n.optionOrder ?? []) if (incoming.get(key) === 1 && n.tag !== 'option') owners.set(key, n.id);
  const cards = c.nodes.filter((n) => !owners.has(n.id));
  const edges = c.edges.filter((e) => !owners.has(e.targetNodeId));
  const parent = (id: string) => owners.get(id) ?? id;
  const options = (n: Node) =>
    (n.optionOrder ?? []).filter((key) => owners.get(key) === n.id).map((key) => all.get(key)!);
  return { chart: c, all, owners, cards, edges, parent, options };
}
export type GraphIndex = ReturnType<typeof indexGraph>;

export type Issue = { level: '错误' | '草稿' | '提醒'; message: string; id: string; row?: string; field?: 'event' | 'graph' };
export function issueTask(issue: Issue, graph: GraphIndex) {
  const n = graph.all.get(issue.id);
  if (issue.level === '提醒' || (issue.row && n && lines(n).some(r =>
    r.id === issue.row && r.kind === 'comment'))) return '创作提醒';
  if (issue.field) return '游戏配置';
  return '预演';
}

export function inspect(c: Flowchart, g = indexGraph(c)) {
  const issues: Issue[] = [];
  const out = destinations(c);
  const root = c.nodes.find((n) => n.tag === 'root' && pageId(c, n) === c.plot.event.entry)!;
  const reachable = new Set([root.id]);
  for (const id of reachable) for (const target of out.get(id) ?? []) reachable.add(target);
  if (!c.plot.event.map || !c.plot.event.name)
    issues.push({ level: '草稿', message: '待填写地图和事件 ID', id: root.id, field: 'event' });
  if (
    (c.plot.event.map && !/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/.test(c.plot.event.map)) ||
    (c.plot.event.name && !/^[a-z][a-z0-9_]*$/.test(c.plot.event.name))
  )
    issues.push({ level: '错误', message: '地图或事件 ID 格式无效', id: root.id, field: 'event' });
  for (const n of c.nodes) {
    const targets = out.get(n.id) ?? [];
    const problem = (level: Issue['level'], message: string, row?: string) => {
      const owner = g.all.get(g.parent(n.id));
      if (n.tag === 'option' && owner?.optionOrder) {
        const i = owner.optionOrder.indexOf(n.id);
        message = '选项 ' + (i + 1) + (n.text ? '「' + n.text.slice(0, 24) + '」' : '') + ' · ' + message;
      }
      issues.push({ level, message, id: g.parent(n.id), row: row ?? (n.tag === 'option' ? n.id : undefined) });
    };
    if (!reachable.has(n.id)) problem('提醒', '无法从开始节点到达');
    if (n.tag === 'choiceFlag' && !n.optionOrder?.length) problem('错误', '选择卡片没有选项');
    if (n.tag === 'option' && !n.text.trim()) problem('草稿', '选项文字为空');
    if (n.tag === 'option' && !g.owners.has(n.id)) problem('错误', '选项需要唯一的选择来源');
    if ((!n.gotoGraph && targets.some((t) => g.all.get(t)?.tag === 'root')) || targets.includes(n.id))
      problem('错误', '不能跳回开始节点或自身');
    if (
      targets.length &&
      (n.optionOrder || n.tag === 'choiceFlag' ? targets.length !== n.optionOrder?.length : targets.length > 1)
    )
      problem('错误', '分支连接有歧义，请检查出口');
    if (!targets.length && n.tag === 'jump') problem('草稿', '尚未指定跳转目标');
    if (!targets.length && n.tag === 'option' && g.all.get(g.parent(n.id))?.tag === 'present')
      problem('草稿', '请连接物品结果对白');
    for (const row of lines(n)) if (!row.text.trim()) problem('草稿', kinds[row.kind] + '内容为空', row.id);
  }
  return issues;
}
