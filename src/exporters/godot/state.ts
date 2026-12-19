import type { Branch, Program, Source } from '../../compiler';
import type { Action, Variable } from '../../domain/logic';

export type Emit = (depth: number, text: string, source?: Source) => void;

// Names, actor text and designer labels are never executable expressions.
export function stateEmitter(program: Program, emit: Emit) {
  const local = new Map(program.variables.map((v, i) => [v.id, 'local_' + i]));
  const vars = new Map(program.variables.map((v) => [v.id, v]));
  const records = new Map<string, string>();
  const used = new Set<string>();
  const track = (id: string) => {
    if (!records.has(id)) records.set(id, 'picked_' + records.size);
  };
  for (const part of program.sections)
    for (const step of part.steps) {
      if (step.kind === 'action') step.actions.forEach((a) => used.add(a.ref));
      if ('branches' in step)
        for (const b of step.branches) {
          if (b.once) track(b.source.row!);
          b.when?.terms.forEach((t) => (t.chosen ? track(t.ref) : used.add(t.ref)));
          b.actions?.forEach((a) => used.add(a.ref));
        }
    }
  function read(v: Variable) {
    switch (v.binding) {
      case 'item':
        return 'GameManager.has_item("' + v.gameId + '")';
      case 'task':
        return 'GameManager.has_task("' + v.gameId + '")';
      case 'completed':
        return 'GameManager.has_completed_task("' + v.gameId + '")';
      case 'progress':
        return 'GameManager.get_event_progress("' + v.map + '", "' + v.gameId + '")';
      default:
        return local.get(v.id)!;
    }
  }
  function declare() {
    for (const v of program.variables)
      if (!v.binding && used.has(v.id))
        emit(
          1,
          'var ' + local.get(v.id) + ': ' + (typeof v.initial === 'boolean' ? 'bool' : 'int') + ' = ' + v.initial
        );
    for (const name of records.values()) emit(1, 'var ' + name + ' := false');
  }
  function predicate(b: Branch) {
    const parts: string[] = [];
    if (b.once) parts.push('not ' + records.get(b.source.row!));
    if (b.when?.terms.length) {
      const terms = b.when.terms.map(
        (t) => (t.chosen ? records.get(t.ref) : read(vars.get(t.ref)!)) + ' ' + t.op + ' ' + t.value
      );
      parts.push('(' + terms.join(b.when.mode === 'all' ? ' and ' : ' or ') + ')');
    }
    return parts.join(' and ') || 'true';
  }
  function judges(branches: Branch[], depth: number) {
    const flags = branches.filter((b) => b.judge);
    if (!flags.length) return;
    for (const b of flags) emit(depth, 'var ' + b.judge + ': bool = ' + predicate(b), b.source);
    if (flags.length === branches.length) {
      emit(depth, 'if not (' + flags.map((b) => b.judge).join(' or ') + '):', flags[0].source);
      emit(depth + 1, 'fail_event("当前选择没有可见选项")');
      emit(depth + 1, 'return');
    }
    emit(
      depth,
      'set_choice_judges({' + flags.map((b) => '"' + b.judge + '": ' + b.judge).join(', ') + '})',
      flags[0].source
    );
  }
  function actions(list: Action[] | undefined, depth: number, source: Source) {
    for (const a of list ?? []) {
      const key = local.get(a.ref)!;
      emit(
        depth,
        key + (a.op === 'toggle' ? ' = not ' + key : a.op === 'add' ? ' += ' + a.value : ' = ' + a.value),
        source
      );
    }
  }
  function pick(b: Branch, depth: number) {
    const name = records.get(b.source.row!);
    if (name) emit(depth, name + ' = true', b.source);
    actions(b.actions, depth, b.source);
  }
  return { declare, predicate, judges, actions, pick };
}
