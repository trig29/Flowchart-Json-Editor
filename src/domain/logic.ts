import { z } from 'zod';
import type { Flowchart, Node } from '../models/types';

const scalar = z.union([z.boolean(), z.number().int().safe()]);
const id = z.string().min(1);
export const variable = z
  .object({
    id,
    name: z.string(),
    initial: scalar,
    itemId: z.string().optional(),
    binding: z.enum(['item', 'task', 'completed', 'progress']).optional(),
    gameId: z.string().optional(),
    map: z.string().optional(),
  })
  .strict();
export const rule = z
  .object({
    mode: z.enum(['all', 'any']),
    terms: z.array(
      z
        .object({
          ref: z.string(),
          chosen: z.boolean().optional(),
          op: z.enum(['==', '!=', '>=', '<=', '>', '<']),
          value: scalar,
        })
        .strict()
    ),
  })
  .strict();
export const action = z.object({ ref: z.string(), op: z.enum(['set', 'add', 'toggle']), value: scalar }).strict();
export type Variable = z.infer<typeof variable>;
export type Rule = z.infer<typeof rule>;
export type Term = Rule['terms'][number];
export type Action = z.infer<typeof action>;
export type Value = Variable['initial'];

export const pageId = (c: Flowchart, n: Node) => n.graphId ?? c.plot.event.entry;
export const pages = (c: Flowchart) => [
  { id: c.plot.event.entry, name: '主图', key: c.plot.mainKey || c.plot.event.name },
  ...(c.plot.graphs ?? []),
];
export function pageChart(c: Flowchart, id: string) {
  const nodes = c.nodes.filter((n) => pageId(c, n) === id);
  const ids = new Set(nodes.map((n) => n.id));
  return { ...c, nodes, edges: c.edges.filter((e) => ids.has(e.sourceNodeId)) };
}
export function destinations(c: Flowchart) {
  const roots = new Map(c.nodes.filter((n) => n.tag === 'root').map((n) => [pageId(c, n), n.id]));
  const out = new Map<string, string[]>();
  for (const e of c.edges) {
    const targets = out.get(e.sourceNodeId) ?? [];
    targets.push(e.targetNodeId);
    out.set(e.sourceNodeId, targets);
  }
  for (const n of c.nodes) if (n.gotoGraph && roots.has(n.gotoGraph)) out.set(n.id, [roots.get(n.gotoGraph)!]);
  return out;
}
export const roleNames = { item: '持有物品', task: '拥有任务', completed: '已完成任务', progress: '事件进度' };
export const resultNames = ['正确', '错误', '未持有'];
export const testValue = (left: Value, op: Term['op'], right: Value) => {
  switch (op) {
    case '==':
      return left === right;
    case '!=':
      return left !== right;
    case '>':
      return left > right;
    case '<':
      return left < right;
    case '>=':
      return left >= right;
    case '<=':
      return left <= right;
  }
};
