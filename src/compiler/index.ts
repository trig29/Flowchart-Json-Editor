import { destinations, pages, pageId, type Action, type Variable, type Rule } from '../domain/logic';
import { checkLogic, checkItems, checkCycles, checkVisibility } from './checks';
import { readV2, serializePlot } from '../domain/document';
import { indexGraph, inspect, lines, type Issue } from '../domain/graph';
import type { Flowchart, Node, Row } from '../models/types';

export type Source = { id: string; row?: string };
export type Branch = {
  when?: Rule;
  once?: boolean;
  actions?: Action[];
  judge?: string;
  source: Source;
  value: number;
  text: string;
  next: number | null;
};
export type Step =
  | { kind: 'visit'; source: Source }
  | (Omit<Row, 'kind' | 'id'> & { kind: 'dialogue' | 'stage' | 'dev'; source: Source; automatic?: boolean })
  | { kind: 'action'; source: Source; actions: Action[] }
  | { kind: 'condition' | 'choice'; source: Source; branches: Branch[] }
  | { kind: 'present'; source: Source; branches: Branch[]; item: string; blocks?: number[] };
export interface Section {
  automatic?: boolean;
  key: string;
  source: Source;
  title: string;
  steps: Step[];
  next: number | null;
  // A control-flow section may contain only TODOs or a jump. It needs no JSON block.
  block?: number;
}
export interface Program {
  entry: string;
  sections: Section[];
  variables: Variable[];
  keys: string[];
  event: string;
  map: string;
}
export interface Compilation {
  program?: Program;
  issues: Issue[];
  canExport: boolean;
}
export const ordered = (options: Branch[]) => [...options].sort((a, b) => a.value - b.value);
const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

export function compile(input: Flowchart, startId?: string): Compilation {
  const rootId =
    startId ?? input.nodes.find((n) => n.tag === 'root' && pageId(input, n) === input.plot.event.entry)?.id ?? '';
  let chart: Flowchart;
  try {
    chart = readV2(JSON.parse(serializePlot(input)));
  } catch (error) {
    return { canExport: false, issues: [{ level: '错误', message: String(error), id: rootId }] };
  }
  const { map, name: event } = chart.plot.event;
  const g = indexGraph(chart);
  const root = g.all.get(rootId);
  if (!root || root.tag === 'option')
    return { issues: [{ id: rootId, level: '错误', message: '预演起点无效' }], canExport: false };
  const outgoing = destinations(chart);
  const reachable = new Set([root.id]);
  for (const id of reachable) for (const target of outgoing.get(id) ?? []) reachable.add(target);
  const issues: Issue[] = [];
  const error = (id: string, message: string) =>
    issues.push({ id: g.parent(id), row: g.owners.has(id) ? id : undefined, level: '错误', message });
  // Names are required only by the exporter. Writers can rehearse an untitled event.
  const exportIssues: Issue[] = [];
  for (const issue of inspect(chart, g)) {
    if (issue.field === 'event') {
      exportIssues.push({ ...issue, level: '错误' });
      continue;
    }
    if ((!reachable.has(issue.id) && issue.level !== '提醒') || (reachable.has(issue.id) && issue.level === '提醒'))
      continue;
    const row = issue.row && lines(g.all.get(issue.id)!).find((r) => r.id === issue.row);
    if (row && (row.kind === 'comment' || row.kind === 'dev')) continue;
    issues.push({ ...issue, level: issue.level === '草稿' ? '错误' : issue.level });
  }
  if (reserved.test(map) || reserved.test(event))
    exportIssues.push({
      level: '错误',
      field: 'event',
      id: rootId,
      message: '地图或事件 ID 使用了 Windows 保留文件名',
    });
  for (const id of reachable) {
    const n = g.all.get(id)!;
    const targets = outgoing.get(id) ?? [];
    if (n.explicitEnd && (n.tag !== 'option' || targets.length)) error(id, '仅未连线的选项可标记在此结束');
    if (n.tag === 'end' && targets.length) error(id, '结束节点不能有后续');
    if (n.optionOrder?.length && ['jump', 'end', 'option'].includes(n.tag)) error(id, '选项来源无效');
    if (n.tag === 'option' && (!n.choiceId || !g.owners.has(id))) error(id, '选项缺少所属选择或返回编号');
  }
  checkLogic(g, reachable, error, exportIssues);
  const failed = (): Compilation => ({ issues: [...issues, ...exportIssues], canExport: false });
  if (issues.some((i) => i.level === '错误')) return failed();

  const first = (id: string) => outgoing.get(id)?.[0];
  const incoming = new Map<string, number>();
  for (const id of reachable)
    for (const to of outgoing.get(id) ?? []) incoming.set(to, (incoming.get(to) ?? 0) + 1);
  const sections: Section[] = [];
  const registered = new Map<string, number>();
  // Allocate entries before walking them. A returning edge can point to an unfinished section.
  function register(id?: string): number | null {
    if (id === undefined || g.all.get(id)!.tag === 'end') return null;
    const known = registered.get(id);
    if (known !== undefined) return known;
    const index = sections.length;
    registered.set(id, index);
    const key = pages(chart).find((p) => p.id === pageId(chart, g.all.get(id)!))!.key;
    sections.push({ key, source: { id }, steps: [], title: '', next: null });
    return index;
  }
  register(root.tag !== 'root' || root.optionOrder?.length || incoming.has(root.id) ? root.id : first(root.id));
  const counts = new Map<string, number>();
  let blocks = 0;
  for (const section of sections) {
    let n: Node = g.all.get(section.source.id)!;
    const pushRow = (row: Row) => {
      if (row.kind === 'comment') return;
      const source = { id: n.id, row: row.id };
      if (row.kind === 'dialogue') {
        section.automatic = !!n.automatic;
        for (const face of [row.left, row.right])
          if (face && 'actor' in face && !face.actor.trim())
            exportIssues.push({ ...source, level: '错误', message: '请填写立绘角色键或改为保持' });
        if (row.cueNote?.trim() && !row.cue?.trim())
          exportIssues.push({ ...source, level: '错误', message: '句内演出缺少 cue 键' });
      }
      section.steps.push({
        kind: row.kind,
        source,
        text: row.text,
        actor: row.actor,
        stageId: row.stageId,
        automatic: n.automatic,
        duration: row.duration,
        cue: row.cue,
        cueNote: row.cueNote,
        left: row.left,
        right: row.right,
      });
    };
    while (true) {
      const source = { id: n.id };
      section.steps.push({ kind: 'visit', source });
      if (!section.title && (n.tag === 'passage' || n.tag === 'choiceFlag' || n.tag === 'jump'))
        section.title = n.text;
      lines(n).forEach(pushRow);
      if (n.tag === 'action') section.steps.push({ kind: 'action', source, actions: n.actions! });
      if (n.optionOrder?.length) {
        const branches: Branch[] = g.options(n).map((o) => ({
          source: { id: n.id, row: o.id },
          value: o.choiceId!,
          text: o.text,
          next: null,
          when: o.when,
          once: o.once,
          actions: o.actions,
          judge:
            n.tag !== 'condition' && (o.when?.terms.length || o.once)
              ? 'opt_' + registered.get(section.source.id) + '_' + o.choiceId
              : undefined,
        }));
        // Display order belongs to the writer. Block numbering follows stable return values.
        for (const branch of ordered(branches)) branch.next = register(first(branch.source.row!));
        if (n.tag === 'present') section.steps.push({ kind: 'present', source, branches, item: n.itemRef! });
        else section.steps.push({ kind: n.tag === 'condition' ? 'condition' : 'choice', source, branches });
        break;
      }
      const to = first(n.id);
      if (!to || g.all.get(to)!.tag === 'end') break;
      if (
        (section.automatic !== undefined &&
          lines(g.all.get(to)!).some((r) => r.kind === 'dialogue') &&
          !!g.all.get(to)!.automatic !== section.automatic) ||
        n.tag === 'jump' ||
        n.tag === 'action' ||
        ['condition', 'action'].includes(g.all.get(to)!.tag) ||
        incoming.get(to)! > 1 ||
        registered.has(to)
      ) {
        section.next = register(to);
        break;
      }
      n = g.all.get(to)!;
    }
    if (section.steps.some((s) => s.kind === 'dialogue' || s.kind === 'choice' || s.kind === 'present')) {
      section.block = counts.get(section.key) ?? 0;
      counts.set(section.key, section.block + 1);
      blocks++;
    }
  }
  checkCycles(sections, error);
  checkItems(sections, exportIssues);
  // A cycle with interactions can be rehearsed, but a branch with no route to an end deserves a warning.
  const predecessors = new Map<string, string[]>();
  const terminating = new Set<string>();
  for (const id of reachable) {
    if (!outgoing.has(id)) terminating.add(id);
    for (const target of outgoing.get(id) ?? []) {
      const prev = predecessors.get(target) ?? [];
      prev.push(id);
      predecessors.set(target, prev);
    }
  }
  for (const id of terminating) for (const parent of predecessors.get(id) ?? []) terminating.add(parent);
  for (const section of sections)
    if (section.block !== undefined && !terminating.has(section.source.id))
      issues.push({ level: '提醒', id: section.source.id, message: '此路径无法到达结束，请检查是否需要退出选项' });
  if (!blocks) error(root.id, '入口没有可播放的对白或选择');
  if (issues.some((i) => i.level === '错误')) return failed();
  const program: Program = {
    entry: root.id,
    sections,
    map,
    event,
    variables: chart.plot.variables,
    keys: [...counts.keys()],
  };
  checkVisibility(program, exportIssues);
  return {
    program,
    issues: [...issues, ...exportIssues],
    canExport: !startId && !exportIssues.some((i) => i.level === '错误'),
  };
}
