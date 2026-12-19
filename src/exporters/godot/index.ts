import { stateEmitter } from './state';
import { ordered, type Branch, type Compilation, type Program, type Section, type Source } from '../../compiler';

import type { Portrait } from '../../models/types';
const side = (p?: Portrait) => (!p ? {} : 'clear' in p ? { clear: true } : { actor: p.actor, face: p.face });
type Line =
  | { actor: string; line: string; duration?: number; cue?: string; face?: ReturnType<typeof side>[] }
  | { pause_flag: true }
  | { end_flag: true }
  | { choose_flag: true; choices: { id: number; content: string; judge?: Record<string, boolean> }[] }
  | { present_item: { item_name: string; correct_block: number; wrong_block: number; missing_block: number } };
type Command = { source: Source } & (
  | { kind: 'play'; cues: { source: Source; text: string }[]; block: number; resume: boolean; branches?: Branch[] }
  | { kind: 'note'; text: string; stageId?: string }
);
type LocatedLine = { line: Line; source: Source; choices?: Branch[] };
export type Output = { name: string; content: string; locations: (Source | undefined)[] };
export interface Generated {
  json: Output;
  gd: Output;
}

function lower(section: Section, program: Program) {
  const lines: LocatedLine[] = [];
  const commands: Command[] = [];
  const { block, steps } = section;
  let active: Extract<Command, { kind: 'play' }> | undefined;
  const last = steps.reduce(
    (i, s, j) => (s.kind === 'dialogue' || s.kind === 'choice' || s.kind === 'present' ? j : i),
    -1
  );
  steps.forEach((s, i) => {
    if (s.kind === 'visit' || s.kind === 'action' || s.kind === 'condition') return;
    const { source } = s;
    if (s.kind === 'stage' || s.kind === 'dev') {
      // Only split a running call if there is something left to resume.
      if (s.kind === 'stage' && active && i < last) {
        lines.push({ line: { pause_flag: true }, source });
        active = undefined;
      }
      commands.push({ kind: 'note', source, text: s.text, stageId: s.stageId });
      return;
    }
    if (!active) {
      if (block === undefined) throw Error('缺少播放块');
      active = { kind: 'play', cues: [], source, block, resume: lines.length > 0 };
      commands.push(active);
    }
    const addCue = (t: Section['steps'][number]) => {
      if (t.kind === 'dialogue' && t.cue?.trim())
        active!.cues.push({
          source: t.source,
          text: 'TODO 句内演出 [' + t.cue.trim() + '] ' + (t.cueNote || t.text),
        });
    };
    if (s.kind === 'choice') {
      active.branches = s.branches;
      lines.push({
        source,
        line: {
          choose_flag: true,
          choices: s.branches.map((b) => ({
            id: b.value,
            content: b.text,
            judge: b.judge ? { [b.judge]: true } : undefined,
          })),
        },
        choices: s.branches,
      });
    } else if (s.kind === 'present') {
      const [correct_block, wrong_block, missing_block] = s.blocks!;
      for (const b of s.branches) program.sections[b.next!].steps.forEach(addCue);
      const item_name = program.variables.find((v) => v.id === s.item)!.gameId!;
      lines.push({ source, line: { present_item: { item_name, correct_block, wrong_block, missing_block } } });
    } else if (s.kind === 'dialogue') {
      addCue(s);
      lines.push({
        source,
        line: {
          actor: s.actor ?? '',
          line: s.text,
          duration: s.duration,
          cue: s.cue?.trim() || undefined,
          face: s.left || s.right ? [side(s.left), side(s.right)] : undefined,
        },
      });
      if (i === last) lines.push({ source, line: { end_flag: true } });
    }
  });
  return { commands, lines };
}

function renderJson(program: Program, sets: Map<string, LocatedLine[][]>): Output {
  const data = Object.fromEntries([...sets].map(([key, blocks]) => [key, blocks.map((b) => b.map((l) => l.line))]));
  const content = JSON.stringify(data, null, 2) + '\n';
  const locations: Output['locations'] = [];
  let cursor = 1;
  for (const blocks of sets.values()) {
    cursor++;
    for (const block of blocks) {
      locations[cursor++] = block[0].source;
      for (const entry of block) {
        const end = cursor + JSON.stringify(entry.line, null, 2).split('\n').length;
        while (cursor < end) locations[cursor++] = entry.source;
        if (entry.choices) {
          let at = end - 2;
          for (const b of [...entry.choices].reverse()) {
            const endChoice = at;
            at -= b.judge ? 7 : 4;
            locations.fill(b.source, at, endChoice);
          }
        }
      }
      locations[cursor++] = block[block.length - 1].source;
    }
    cursor++;
  }
  return { name: program.map + '.json', content, locations };
}

// A line of author text is always emitted inside its own comment, including pasted CR/LF.
function commentLines(text: string) {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/[\n\u0085\u2028\u2029]/)
    .map((t) => t.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' '));
}
function renderScript(program: Program, groups: Command[][]): Output {
  const rows: string[] = [];
  const locations: Output['locations'] = [];
  function emit(depth: number, text: string, source?: Source) {
    rows.push(text ? '\t'.repeat(depth) + text : '');
    locations.push(source);
  }
  const { sections } = program;
  const targets = groups[0].flatMap((c) =>
    c.kind === 'play' && c.branches ? c.branches.flatMap((b) => b.next ?? []) : []
  );
  const multi = program.keys.length !== 1 || program.keys[0] !== program.event;
  const state = stateEmitter(program, emit);
  const control =
    multi || sections.some((s) => s.steps.some((t) => ['action', 'condition', 'present'].includes(t.kind)));
  const linear =
    !control &&
    sections.every(
      (s, i) =>
        s.next === (i === sections.length - 1 ? null : i + 1) &&
        !groups[i].some((c) => c.kind === 'play' && c.branches)
    );
  const simple =
    linear ||
    (!control &&
      sections[0].next === null &&
      !targets.includes(0) &&
      new Set(targets).size === targets.length &&
      sections
        .slice(1)
        .every((s, i) => s.next === null && !groups[i + 1].some((c) => c.kind === 'play' && c.branches)));
  emit(0, 'extends EventBase');
  emit(0, '');
  if (multi) {
    emit(0, 'func before_ready() -> void:');
    emit(1, 'auto_load_dialogue = false');
    emit(0, '');
  }
  emit(0, 'func run_event() -> void:');
  if (multi) emit(1, 'var loaded_key := ""');
  state.declare();
  function transition(to: number | null, depth: number, source: Source) {
    if (to === null) emit(depth, 'return', source);
    else emit(depth, 'step = ' + to, source);
  }
  function body(index: number, depth: number) {
    const group = groups[index],
      section = sections[index];
    if (multi && section.block !== undefined) {
      emit(depth, 'if loaded_key != "' + section.key + '":', section.source);
      emit(depth + 1, 'dialogue_init(map_name, "' + section.key + '")', section.source);
      emit(depth + 1, 'loaded_key = "' + section.key + '"');
    }
    for (const step of section.steps) {
      if (step.kind === 'action') state.actions(step.actions, depth, step.source);
      if (step.kind === 'condition') {
        step.branches.forEach((b, i) => {
          emit(
            depth,
            i === step.branches.length - 1 ? 'else:' : (i ? 'elif ' : 'if ') + state.predicate(b) + ':',
            b.source
          );
          state.actions(b.actions, depth + 1, b.source);
          transition(b.next, depth + 1, b.source);
        });
        return;
      }
    }
    let hasChoice = false;
    let executable = false;
    for (const c of group) {
      if (c.kind === 'note') {
        if (c.stageId && rows[rows.length - 1]) emit(0, '');
        const parts = commentLines(c.text);
        parts.forEach((t, i) => {
          const note =
            c.stageId && i === 0 ? 'TODO 演出：' + t.replace(/^\s*演出[：:]\s*/, '') + ' [' + c.stageId + ']' : t;
          emit(depth, '# ' + note, c.source);
        });
        if (c.stageId) emit(0, '');
        continue;
      }
      executable = true;
      if (c.branches) state.judges(c.branches, depth);
      for (const cue of c.cues) for (const text of commentLines(cue.text)) emit(depth, '# ' + text, cue.source);
      const mode = 'false, DialogueModule.PlaybackMode.AUTOMATIC';
      const call = c.resume
        ? 'continue_dialogue(' + (section.automatic ? mode : '') + ')'
        : 'play_dialogue(' + c.block + (section.automatic ? ', ' + mode : '') + ')';
      const answer = simple ? 'answer' : 'answer_' + index;
      emit(depth, (c.branches ? 'var ' + answer + ' := ' : '') + 'await ' + call, c.source);
      emit(depth, 'if not is_event_running():', c.source);
      emit(depth + 1, 'return', c.source);
      if (c.branches) {
        hasChoice = true;
        emit(depth, 'match ' + answer + ':', c.branches[0].source);
        for (const b of ordered(c.branches)) {
          if (!simple) emit(depth + 1, '# ' + commentLines(b.text).join(' '), b.source);
          emit(depth + 1, b.value + ':', b.source);
          state.pick(b, depth + 2);
          if (simple && b.next !== null) body(b.next, depth + 2);
          else transition(b.next, depth + 2, b.source);
        }
        emit(depth + 1, '_:');
        emit(depth + 2, 'fail_event("无效的选项 ID")');
        emit(depth + 2, 'return');
      }
    }
    if (!hasChoice && (!simple || (!linear && !executable))) transition(section.next, depth, section.source);
  }
  if (linear) sections.forEach((_, i) => body(i, 1));
  else if (simple) body(0, 1);
  else {
    emit(1, 'var step := 0');
    emit(1, 'while is_event_running():');
    emit(2, 'match step:');
    const run = new Set([0]);
    for (const i of run) {
      const section = sections[i];
      if (section.next !== null) run.add(section.next);
      for (const step of section.steps)
        if (step.kind === 'choice' || step.kind === 'condition')
          for (const b of step.branches) if (b.next !== null) run.add(b.next);
    }
    sections.forEach((section, i) => {
      if (!run.has(i)) return;
      const first = section.steps.find((s) => s.kind === 'dialogue');
      const title = [section.title, first && 'text' in first ? first.text.slice(0, 32) : '']
        .filter(Boolean)
        .join(' · ');
      if (title) emit(3, '# ' + commentLines(title).join(' '), section.source);
      emit(3, i + ':', section.source);
      body(i, 4);
    });
    emit(3, '_:');
    emit(4, 'fail_event("无效的剧情索引")');
    emit(4, 'return');
  }
  return { name: program.event + '.gd', content: rows.join('\n').trimEnd() + '\n', locations };
}

export function generate(result: Compilation): Generated {
  if (!result.canExport || !result.program) throw Error('请先修复导出问题');
  const program = result.program;
  const groups = program.sections.map((s) => lower(s, program));
  const sets = new Map<string, LocatedLine[][]>();
  for (const [i, { commands, lines }] of groups.entries()) {
    if (!lines.length) continue;
    const key = program.sections[i].key;
    const blocks = sets.get(key) ?? [];
    const block = blocks.length;
    blocks.push(lines);
    sets.set(key, blocks);
    const plays = commands.filter((c) => c.kind === 'play');
    const last = lines[lines.length - 1].line;
    if (
      plays.length !== 1 + lines.filter((l) => 'pause_flag' in l.line).length ||
      plays.some((p, i) => p.block !== block || p.resume !== i > 0) ||
      ('choose_flag' in last && last.choices.some((v, i) => v.id !== plays[plays.length - 1].branches?.[i].value))
    ) {
      throw Error('播放块与脚本不一致 · ' + block);
    }
  }
  return {
    json: renderJson(program, sets),
    gd: renderScript(
      program,
      groups.map((g) => g.commands)
    ),
  };
}
