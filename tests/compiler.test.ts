import {parseScript} from './sampleRows';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile } from '../src/compiler';
import { readV2, serializePlot } from '../src/domain/document';
import { advance } from '../src/preview/player';
import { createFlowchart } from '../src/models/flowchart';
import { insert, line, link, patch, setLines } from '../src/editor/graph';
import { arrange } from '../src/editor/layout';
import type { Flowchart } from '../src/models/types';

const fixture = (name: string) => readFileSync('tests/fixtures/' + name, 'utf8').replace(/\r\n/g, '\n');
const roof = () => readV2(JSON.parse(fixture('天台改稿.plot.json')));
const node = (c: Flowchart, id: string) => c.nodes.find((n) => n.id === id)!;
const pos = { x: 90, y: 10 };
function linear(text: string) {
  const chart = createFlowchart();
  chart.plot.event = { map: 'preroof_f3.5', name: 'test', entry: 'main' };
  const story = insert(chart, 'passage', pos, 'root', undefined, parseScript(text));
  const end = insert(story.chart, 'end', pos, story.id);
  return { chart: end.chart, id: story.id };
}
function build(c: Flowchart) {
  const result = compile(c);
  assert.ok(result.validProject, JSON.stringify(result.issues));
  return result.program!;
}

test('预演保留源行定位，排版不改变剧情，调整选项顺序保留返回编号', () => {
  const c = roof();
  const program = build(c);
  const steps = program.sections[0].steps;
  assert.equal(steps.find(s => s.kind === 'stage')?.source.row, 'turn');
  assert.deepEqual(
    build(
      arrange({
        ...c,
        nodes: [...c.nodes].reverse().map((n) => ({ ...n, folded: true })),
        edges: [...c.edges].reverse(),
      })
    ),
    program
  );
  const swapped = build(patch(c, 'answer', { optionOrder: ['b', 'a'] }));
  const choice = swapped.sections[0].steps.find(s => s.kind === 'choice');
  assert.ok(choice?.kind === 'choice');
  assert.deepEqual(
    choice.branches.map(b => b.value),
    [2, 1]
  );
});

test('开场、连续、句间及尾声演出只在需要时暂停，备注永远不能执行', () => {
  const { id, chart } = linear(
    '演出：进场\n甲：开头\n演出：回头\n演出：点头\n乙：中间\n演出：再见\n旁白：散场\n演出：离开'
  );
  const n = node(chart, id);
  const rows = n.rows!;
  rows[2].text = '回头\r\nreturn\n\t# "🕊"\\\u2028fail_event("x")';
  rows.splice(3, 0, line('comment', '创作秘闻'), line('comment', '注意灯光\rreturn'));
  const program = build(chart);
  const steps = program.sections.flatMap(s => s.steps).filter(s => s.kind !== 'visit');
  assert.deepEqual(steps.map(s => s.kind), [
    'stage', 'dialogue', 'stage', 'stage', 'dialogue', 'stage', 'dialogue', 'stage',
  ]);
  assert.doesNotMatch(JSON.stringify(program), /创作秘闻|注意灯光/);
});

test('暂停后立刻选择，纯演出分支可预演', () => {
  const c = roof(),
    q = node(c, 'q');
  const before = setLines(c, q, q.rows!.slice(0, 3));
  const branch = setLines(before, node(before, 'left'), [line('stage', '左侧转身')]);
  const p = build(branch);
  const stage = advance(p, advance(p, advance(p)));
  assert.equal(stage.step?.kind, 'stage');
  const choice = advance(p, stage);
  assert.equal(choice.step?.kind, 'choice');
  const left = advance(p, choice, 1);
  assert.ok(left.step?.kind === 'stage' && left.step.text === '左侧转身');
});

test('选择开场、返回话题、明确结束及两个选项共享同一段', () => {
  const base = roof();
  const qRemoved = link(base, 'root', 'answer');
  const common = link(link(qRemoved, 'a', 'left'), 'b', 'left');
  const loop = link(common, 'left', 'answer');
  const c = link(loop, 'b', undefined, true);
  const p = build(c);
  const start = advance(p);
  const line = advance(p, start, 1);
  assert.equal(line.step?.source.id, 'left');
  const back = advance(p, line);
  assert.equal(back.section, start.section);
  assert.equal(advance(p, back, 2).step, undefined);
  assert.throws(() => advance(p, back, 3), /无效/);
  const shared = build(common);
  const choice = advance(shared);
  assert.equal(advance(shared, choice, 1).section, advance(shared, choice, 2).section);
});

test('草稿可保存，缺 ID 可预演，未连线选项自然结束，命名错误和纯逻辑环未通过项目检查', () => {
  const c = roof();
  c.plot.event.name = '';
  assert.ok(compile(c).program);
  assert.equal(compile(c).validProject, false);
  for (const name of ['../secret', 'con', 'A-B', 'nul']) {
    c.plot.event.name = name;
    assert.equal(compile(c).validProject, false);
  }
  c.plot.event.name = 'roof_talk_5';
  const disconnected = link(c, 'a');
  assert.ok(readV2(JSON.parse(serializePlot(disconnected))));
  assert.ok(compile(disconnected).program);
  const a = insert(c, 'jump', pos, 'a');
  const b = insert(a.chart, 'jump', pos, a.id);
  const bad = link(b.chart, b.id, a.id);
  assert.ok(compile(bad).issues.some((i) => i.message.includes('回环')));
  assert.equal(compile(bad).program, undefined);
});

test('预演依次展示演出和下一句，并按稳定编号进入分支', () => {
  const p = compile(patch(roof(), 'answer', { optionOrder: ['b', 'a'] })).program!;
  const a = advance(p),
    b = advance(p, a),
    stage = advance(p, b);
  assert.equal(stage.step?.kind, 'stage');
  const after = advance(p, stage);
  assert.equal(after.step?.kind, 'dialogue');
  const choice = advance(p, after);
  assert.equal(advance(p, choice, 2).step?.source.id, 'right');
  assert.equal(advance(p, choice, 1).step?.source.id, 'left');
});

test('直接选项与无出口交互环可预演，选项 ID 稳定，循环提醒可定位', () => {
  const c = roof();
  const merged = patch(
    {
      ...c,
      nodes: c.nodes.filter((n) => n.id !== 'answer'),
      edges: c.edges
        .filter((e) => e.sourceNodeId !== 'q')
        .map((e) =>
          e.sourceNodeId === 'answer'
            ? {
                ...e,
                sourceNodeId: 'q',
                sourcePointId: node(c, 'q').connectionPoints.find((p) => p.type === 'output')!.id,
              }
            : e
        ),
    },
    'q',
    { optionOrder: ['a', 'b'] }
  );
  merged.plot.nextChoice['group:q'] = 3;
  const loop = link(link(merged, 'left', 'q'), 'right', 'q');
  const r = compile(loop);
  assert.ok(r.validProject);
  assert.ok(r.issues.some((i) => i.id === 'q' && i.message.includes('无法到达结束')));
  assert.ok(r.program);
});

test('顺序跳转使用独立播放索引，不产生暂停或分支调度', () => {
  const { chart, id } = linear('旁白：门开了。');
  const jump = insert(chart, 'jump', pos, id);
  const b = insert(jump.chart, 'passage', pos, jump.id, undefined, parseScript('章桐：进来吧。'));
  const p = build(link(b.chart, b.id, chart.nodes.find((n) => n.tag === 'end')!.id));
  const first = advance(p);
  const second = advance(p, first);
  assert.notEqual(first.section, second.section);
  assert.equal(second.step?.source.id, b.id);
  assert.equal(advance(p, second).step, undefined);
});
