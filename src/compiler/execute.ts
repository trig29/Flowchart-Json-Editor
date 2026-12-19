import type { Program, Step, Branch } from './index';
import { testValue, type Value, type Action } from '../domain/logic';

export type Values = Map<string, Value>;
export interface Frame {
  section: number;
  offset: number;
  step?: Exclude<Step, { kind: 'visit' | 'action' }>;
  path: string[];
  stopped?: string;
  values: Values;
  chosen: Set<string>;
}
export const LIMIT = 2000;

export function visible(branch: Branch, values: Values, chosen: Set<string>) {
  if (branch.once && chosen.has(branch.source.row!)) return false;
  const rule = branch.when;
  if (!rule?.terms.length) return true;
  const results = rule.terms.map((t) =>
    testValue(t.chosen ? chosen.has(t.ref) : values.get(t.ref)!, t.op, t.value)
  );
  return rule.mode === 'all' ? results.every(Boolean) : results.some(Boolean);
}

export function advance(program: Program, from?: Frame, answer?: number, skip = false, overrides?: Values): Frame {
  let section: number | null = from?.section ?? 0;
  let offset = from ? from.offset + 1 : 0;
  const path: string[] = [];
  const values = new Map(from?.values ?? program.variables.map((v) => [v.id, v.initial] as const));
  overrides?.forEach((value, key) => values.set(key, value));
  const chosen = new Set(from?.chosen);
  const frame = (step?: Frame['step'], stopped?: string): Frame => ({
    section: section ?? -1,
    offset,
    step,
    path,
    values,
    chosen,
    stopped,
  });
  function apply(actions: Action[] = []) {
    for (const a of actions) {
      const old = values.get(a.ref)!;
      values.set(a.ref, a.op === 'toggle' ? !old : a.op === 'add' ? Number(old) + Number(a.value) : a.value);
    }
  }
  function follow(b: Branch) {
    path.push(b.source.row!);
    apply(b.actions);
    section = b.next;
    offset = 0;
  }
  if (from?.step?.kind === 'choice' || from?.step?.kind === 'present') {
    const step = from.step;
    const choice = step.branches.find((b) => b.value === answer);
    if (!choice) throw Error('无效的选项 ID');
    if (step.kind === 'choice') chosen.add(choice.source.row!);
    follow(choice);
  }
  const seen = new Set<string>();
  outer: while (section !== null) {
    const location = section + ':' + offset;
    if (seen.has(location) || seen.size >= LIMIT) return frame(undefined, '检测到无等待回环，请检查路径');
    seen.add(location);
    const part: Program['sections'][number] = program.sections[section];
    for (; offset < part.steps.length; offset++) {
      const step = part.steps[offset];
      if (step.kind === 'visit') {
        path.push(step.source.id);
        continue;
      }
      if (step.kind === 'dev' || (skip && step.kind === 'stage')) continue;
      if (step.kind === 'action') {
        apply(step.actions);
        continue;
      }
      if (step.kind === 'condition') {
        const b = step.branches.find((b) => visible(b, values, chosen));
        if (!b) return frame(step, '判断缺少其他出口');
        follow(b);
        continue outer;
      }
      if (step.kind === 'choice') {
        const branches = step.branches.filter((b) => visible(b, values, chosen));
        return frame({ ...step, branches }, branches.length ? undefined : '所有选项都被过滤，请检查条件或回退');
      }
      if (step.kind === 'present') {
        if (!values.get(step.item)) {
          follow(step.branches[2]);
          continue outer;
        }
        return frame({ ...step, branches: step.branches.slice(0, 2) });
      }
      return frame(step);
    }
    section = part.next;
    offset = 0;
  }
  return frame();
}
