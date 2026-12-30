import type { GraphIndex, Issue } from '../domain/graph';
import { pageId, pages } from '../domain/logic';
import { advance, LIMIT, type Frame } from './execute';
import type { Program, Section } from './index';

export function checkLogic(
  g: GraphIndex,
  reachable: Set<string>,
  error: (id: string, message: string) => void,
  exportOnly: Issue[]
) {
  const c = g.chart;
  const variables = new Map(c.plot.variables.map((v) => [v.id, v]));
  const used = new Set<string>(),
    names = new Set<string>();
  const need = (ref: string, id: string) => {
    const v = variables.get(ref);
    if (!v) {
      error(id, '找不到引用的变量，请重新选择');
      return;
    }
    if (used.has(ref)) return v;
    used.add(ref);
    if (
      (v.binding === 'progress' && typeof v.initial !== 'number') ||
      (v.binding && v.binding !== 'progress' && typeof v.initial !== 'boolean')
    )
      error(id, '外部条件类型不匹配');
    if (
      v.binding &&
      (!/^[a-zA-Z0-9_]+$/.test(v.gameId ?? '') ||
        (v.binding === 'progress' && !/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/.test(v.map ?? '')))
    )
      exportOnly.push({ level: '错误', id: g.parent(id), message: '请在变量面板补全游戏绑定 · ' + v.name });
    return v;
  };
  for (const p of pages(c)) {
    const root = c.nodes.find((n) => n.tag === 'root' && pageId(c, n) === p.id)!;
    if (!reachable.has(root.id)) continue;
    if ((p.key || p.id !== c.plot.event.entry) && (!/^[a-z][a-z0-9_]*$/.test(p.key) || names.has(p.key)))
      exportOnly.push({ level: '错误', id: root.id, field: 'graph', message: '请设置有效且唯一的对白键 · ' + p.name });
    names.add(p.key);
  }
  for (const id of reachable) {
    const n = g.all.get(id)!;
    const owner = g.all.get(g.parent(id))!;
    const options = g.options(n);
    if (
      n.gotoGraph &&
      (n.tag !== 'jump' ||
        pageId(c, n) === n.gotoGraph ||
        c.edges.some((e) => e.sourceNodeId === id) ||
        !pages(c).some((p) => p.id === n.gotoGraph))
    )
      error(id, '跨图跳转目标无效或存在多条出口');
    if (n.tag === 'condition') {
      if (options.length < 2 || options[options.length - 1].when)
        error(id, '判断需要条件分支和最后一条「其他」出口');
      options.slice(0, -1).forEach((o) => {
        if (!o.when?.terms.length) error(o.id, '请填写判断条件');
      });
    }
    if (n.tag === 'present') {
      if (options.length !== 3) error(id, '请分别连接正确、错误、未持有三个结果');
      if (need(n.itemRef ?? '', id)?.binding !== 'item') error(id, '请选择出示的物品');
    }
    if (n.tag === 'action' && !n.actions?.length) error(id, '请添加状态修改');
    if (n.when || n.once) {
      if (n.tag !== 'option' || owner.tag === 'present' || (n.once && owner.tag === 'condition'))
        error(id, '此出口不支持选项条件');
      for (const t of n.when?.terms ?? []) {
        const v = t.chosen ? undefined : need(t.ref, id);
        if (
          t.chosen &&
          (g.all.get(t.ref)?.tag !== 'option' ||
            ['condition', 'present'].includes(g.all.get(g.parent(t.ref))?.tag ?? ''))
        )
          error(id, '已选择记录的来源不存在');
        if (
          (t.chosen ? typeof t.value !== 'boolean' : typeof t.value !== typeof v?.initial) ||
          (typeof t.value === 'boolean' && !['==', '!='].includes(t.op))
        )
          error(id, '条件类型与变量不匹配');
      }
    }
    for (const a of n.actions ?? []) {
      const v = need(a.ref, id);
      if (
        !v ||
        v.binding ||
        !['action', 'option'].includes(n.tag) ||
        owner.tag === 'present' ||
        (a.op === 'toggle'
          ? typeof v.initial !== 'boolean'
          : typeof a.value !== typeof v.initial || (a.op === 'add' && typeof v.initial !== 'number'))
      )
        error(id, '动作需要类型匹配的局部变量');
    }
  }
}

// A present_item jump stays inside DialogueModule. Only the shared continuation is visible to GD.
export function checkItems(sections: Section[], errors: Issue[]) {
  for (const part of sections)
    for (const item of part.steps)
      if (item.kind === 'present') {
        const targets = item.branches.map((b) => (b.next === null ? undefined : sections[b.next]));
        const bad = (message: string) => errors.push({ level: '错误', id: item.source.id, message });
        if (targets.some((t) => !t || t.key !== part.key || !t.steps.some((s) => s.kind === 'dialogue'))) {
          bad('出示物品的三个出口都必须指向同图的非空对白块');
          continue;
        }
        if (
          targets.some(
            (t) => t!.steps.some((s) => !['visit', 'dialogue'].includes(s.kind)) || t!.next !== targets[0]!.next
          )
        ) {
          bad('游戏不会返回物品结果编号。三个结果块只能播放对白，并一起结束或汇入同一后续节点');
          continue;
        }
        if (targets.some((t) => !!t!.automatic !== !!part.automatic))
          bad('出示与结果在同一次播放中，请统一播放模式');
        part.next = targets[0]!.next;
        item.blocks = targets.map((t) => t!.block!);
      }
}

// Peel all acyclic non-playing steps. Any remaining cycle could monopolise the event thread.
export function checkCycles(sections: Section[], error: (id: string, message: string) => void) {
  const next = new Map<number, number[]>();
  const incoming = sections.map(() => 0);
  sections.forEach((s, i) => {
    if (s.block !== undefined) return;
    const condition = s.steps.find((t) => t.kind === 'condition');
    const targets = condition && 'branches' in condition ? condition.branches.map((b) => b.next) : [s.next];
    const edges = targets.filter((t): t is number => t !== null && sections[t].block === undefined);
    edges.forEach((t) => incoming[t]++);
    next.set(i, edges);
  });
  const queue = Array.from(next.keys()).filter((i) => !incoming[i]);
  for (const i of queue) {
    for (const t of next.get(i)!) if (--incoming[t] === 0) queue.push(t);
    next.delete(i);
  }
  if (next.size) error(sections[next.keys().next().value!].source.id, '回环中没有对白或选择，运行时无法等待输入');
}

// Bound exploration for scripts with counters or many independent choices.
// The generated event also checks visibility with the player's live state.
export function checkVisibility(program: Program, issues: Issue[]) {
  if (!program.sections.some((p) => p.steps.some((s) => s.kind === 'choice' && s.branches.every((b) => b.judge))))
    return;
  const external = program.variables.some((v) => v.binding);
  const reported = new Set<string>(),
    seen = new Set<string>();
  const queue: Frame[] = [];
  function enqueue(frame: Frame) {
    if (!frame.step) return;
    const key = JSON.stringify([frame.section, frame.offset, [...frame.values.values()], [...frame.chosen].sort()]);
    if (seen.has(key)) return;
    seen.add(key);
    queue.push(frame);
  }
  enqueue(advance(program));
  for (const frame of queue) {
    const step = frame.step!;
    if (step.kind === 'choice' && !step.branches.length && !reported.has(step.source.id)) {
      reported.add(step.source.id);
      issues.push({
        id: step.source.id,
        level: external ? '提醒' : '错误',
        message: (external ? '按当前模拟值，' : '') + '有路径会让所有选项都被过滤，请保留一个可用出口',
      });
    }
    if (frame.stopped || queue.length >= LIMIT) continue;
    if (step.kind === 'choice' || step.kind === 'present') {
      for (const b of step.branches) {
        if (queue.length >= LIMIT) break;
        enqueue(advance(program, frame, b.value));
      }
    } else enqueue(advance(program, frame));
  }
}
