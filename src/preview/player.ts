import type { Program, Step } from '../compiler';

export interface Frame {
  section: number;
  offset: number;
  step?: Exclude<Step, { kind: 'visit' }>;
  // Only store this transition. Backtracking discards its visits and chosen branch together.
  path: string[];
  stopped?: string;
}
export const LIMIT = 2000;

export function advance(program: Program, from?: Frame, answer?: number, skip = false): Frame {
  let section: number | null = from?.section ?? 0;
  let offset = from ? from.offset + 1 : 0;
  const path: string[] = [];
  if (from?.step?.kind === 'choice') {
    const chosen = from.step.branches.find((b) => b.value === answer);
    if (!chosen) throw Error('无效的选项 ID');
    path.push(chosen.source.row!);
    section = chosen.next;
    offset = 0;
  }
  // Protect fast-forward from a malformed or future non-interactive cycle.
  const seen = new Set<number>();
  while (section !== null) {
    if (seen.has(section)) return { section, offset, path, stopped: '跳过演出时检测到重复路径' };
    seen.add(section);
    const part = program.sections[section];
    for (; offset < part.steps.length; offset++) {
      const step = part.steps[offset];
      if (step.kind === 'visit') {
        path.push(step.source.id);
        continue;
      }
      if (step.kind === 'dev' || (skip && step.kind === 'stage')) continue;
      return { section, offset, step, path };
    }
    section = part.next;
    offset = 0;
  }
  return { section: -1, offset: 0, path };
}
