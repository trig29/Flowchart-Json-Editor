import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile } from '../src/compiler';
import { readV2, serializePlot } from '../src/domain/document';
import { generate } from '../src/exporters/godot';
import { advance } from '../src/preview/player';
import { createFlowchart } from '../src/models/flowchart';
import { insert, line, link, parseScript, patch, setLines } from '../src/editor/graph';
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
  assert.ok(result.canExport, JSON.stringify(result.issues));
  return generate(result);
}

test('M3 天台 JSON 和 GD 与手写目标逐字节一致，行号回到原文', () => {
  const c = roof();
  const files = build(c);
  for (const f of Object.values(files)) assert.equal(f.content, fixture('expected/' + f.name));
  for (const [f, pattern, row] of [
    [files.json, 'content', 'a'],
    [files.gd, 'TODO', 'turn'],
  ] as const) {
    const i = f.content.split('\n').findIndex((l) => l.includes(pattern));
    assert.equal(f.locations[i]?.row, row);
  }
  assert.deepEqual(
    build(
      arrange({
        ...c,
        nodes: [...c.nodes].reverse().map((n) => ({ ...n, folded: true })),
        edges: [...c.edges].reverse(),
      })
    ),
    files
  );
  const swapped = build(patch(c, 'answer', { optionOrder: ['b', 'a'] }));
  assert.equal(swapped.gd.content, files.gd.content);
  assert.deepEqual(
    JSON.parse(swapped.json.content).roof_talk_5[0][4].choices.map((b: any) => b.id),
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
  rows.splice(3, 0, line('comment', '创作秘闻'), line('dev', '注意灯光\rreturn'));
  const { json, gd } = build(chart);
  assert.equal(json.name, 'preroof_f3.5.json');
  assert.deepEqual(JSON.parse(json.content).test[0], [
    { actor: '甲', line: '开头' },
    { pause_flag: true },
    { actor: '乙', line: '中间' },
    { pause_flag: true },
    { actor: '', line: '散场' },
    { end_flag: true },
  ]);
  assert.equal(gd.content.match(/TODO 演出/g)?.length, 5);
  assert.equal(gd.content.match(/await continue_dialogue/g)?.length, 2);
  assert.ok(gd.content.indexOf('进场') < gd.content.indexOf('play_dialogue'));
  assert.ok(gd.content.indexOf('离开') > gd.content.lastIndexOf('continue_dialogue'));
  assert.doesNotMatch(gd.content + json.content, /创作秘闻|keep_ui_open|resume_bgm/);
  assert.match(gd.content, /# 注意灯光\n\t# return/);
  assert.doesNotMatch(gd.content, /^\s*fail_event\("x"\)/m);
  assert.equal(gd.content.match(/if not is_event_running/g)?.length, 3);
});

test('暂停后立刻选择，从继续调用取值，分支首尾纯演出不生成空块', () => {
  const c = roof(),
    q = node(c, 'q');
  const before = setLines(c, q, q.rows!.slice(0, 3));
  const branch = setLines(before, node(before, 'left'), [line('stage', '左侧转身')]);
  const { json, gd } = build(branch);
  const blocks = JSON.parse(json.content).roof_talk_5;
  assert.ok(blocks[0][3].choose_flag);
  assert.equal(blocks.length, 2);
  assert.match(gd.content, /var answer := await continue_dialogue\(\)/);
  assert.match(gd.content, /1:\s+# TODO 演出：左侧转身/);
});

test('选择开场、返回话题、明确结束及两个选项共享同一段', () => {
  const base = roof();
  const qRemoved = link(base, 'root', 'answer');
  const common = link(link(qRemoved, 'a', 'left'), 'b', 'left');
  const loop = link(common, 'left', 'answer');
  const c = link(loop, 'b', undefined, true);
  const { gd, json } = build(c);
  assert.match(gd.content, /while is_event_running\(\):/);
  assert.match(gd.content, /fail_event\("无效的剧情索引"\)/);
  const blocks = JSON.parse(json.content).roof_talk_5;
  assert.equal(blocks.length, 2);
  assert.ok(blocks[0][0].choose_flag);
  assert.doesNotMatch(json.content, /pause_flag/);
  const p = compile(c).program!;
  const start = advance(p);
  const line = advance(p, start, 1);
  assert.equal(line.step?.source.id, 'left');
  const back = advance(p, line);
  assert.equal(back.section, start.section);
  assert.equal(advance(p, back, 2).step, undefined);
  assert.throws(() => advance(p, back, 3), /无效/);
  const shared = build(common);
  assert.equal(shared.gd.content.match(/await play_dialogue\(1\)/g)?.length, 1);
  assert.equal(shared.gd.content.match(/step = 1/g)?.length, 2);
});

test('草稿可保存，缺 ID 可预演，未连线、命名错误和纯逻辑环阻止游戏交付', () => {
  const c = roof();
  c.plot.event.name = '';
  assert.ok(compile(c).program);
  assert.throws(() => generate(compile(c)), /修复/);
  for (const name of ['../secret', 'con', 'A-B', 'nul']) {
    c.plot.event.name = name;
    assert.equal(compile(c).canExport, false);
  }
  c.plot.event.name = 'roof_talk_5';
  const disconnected = link(c, 'a');
  assert.ok(readV2(JSON.parse(serializePlot(disconnected))));
  assert.equal(compile(disconnected).program, undefined);
  const a = insert(c, 'jump', pos, 'a');
  const b = insert(a.chart, 'jump', pos, a.id);
  const bad = link(b.chart, b.id, a.id);
  assert.ok(compile(bad).issues.some((i) => i.message.includes('回环')));
  assert.equal(compile(bad).program, undefined);
});

test('预演从同一份中间表示显示或跳过演出，并按稳定编号进入分支', () => {
  const p = compile(patch(roof(), 'answer', { optionOrder: ['b', 'a'] })).program!;
  const a = advance(p),
    b = advance(p, a),
    stage = advance(p, b);
  assert.equal(stage.step?.kind, 'stage');
  const after = advance(p, stage);
  assert.equal(advance(p, b, undefined, true).step?.source.row, after.step?.source.row);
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
  assert.ok(r.canExport);
  assert.ok(r.issues.some((i) => i.id === 'q' && i.message.includes('无法到达结束')));
  assert.match(generate(r).gd.content, /while is_event_running/);
});

test('顺序跳转使用独立播放索引，不产生暂停或分支调度', () => {
  const { chart, id } = linear('旁白：门开了。');
  const jump = insert(chart, 'jump', pos, id);
  const b = insert(jump.chart, 'passage', pos, jump.id, undefined, parseScript('章桐：进来吧。'));
  const { json, gd } = build(link(b.chart, b.id, chart.nodes.find((n) => n.tag === 'end')!.id));
  assert.equal(JSON.parse(json.content).test.length, 2);
  assert.doesNotMatch(gd.content, /while|continue_dialogue/);
  assert.ok(gd.content.includes('play_dialogue(0)') && gd.content.includes('play_dialogue(1)'));
});
