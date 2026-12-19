import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readV2, serializePlot } from '../src/domain/document';
import { compile } from '../src/compiler';
import { generate } from '../src/exporters/godot';
import { advance, type Frame } from '../src/preview/player';
import { insert, patch, link, line } from '../src/editor/graph';
import type { Flowchart } from '../src/models/types';

const fixture = (name: string) => readV2(JSON.parse(readFileSync('tests/fixtures/' + name + '.plot.json', 'utf8')));
const options = (f: Frame) => (f.step && 'branches' in f.step ? f.step.branches.map((b) => b.value) : []);
const text = (f: Frame) => (f.step && 'text' in f.step ? f.step.text : '');
const build = (c: Flowchart) => {
  const result = compile(c);
  assert.ok(result.canExport, JSON.stringify(result.issues));
  return { p: result.program!, ...generate(result) };
};
for (const route of [
  [1, 2, 6, 5, 3],
  [6, 5, 8, 7, 2],
])
  test('天台话题解锁、仅一次和快照回退 · ' + route, () => {
    const c = fixture('天台话题');
    const { p, json, gd } = build(c);
    const data = JSON.parse(json.content);
    assert.deepEqual(Object.keys(data), ['roof_talk_2_intro', 'roof_talk_2_content']);
    assert.match(gd.content, /auto_load_dialogue = false/);
    const topics = data.roof_talk_2_content[0][0].choices;
    assert.equal(topics.length, 9);
    for (const t of topics) assert.ok(gd.content.includes('"' + Object.keys(t.judge)[0] + '": '));
    assert.ok(
      gd.content.indexOf('set_choice_judges') > gd.content.indexOf('dialogue_init(map_name, "roof_talk_2_content")')
    );
    assert.match(gd.content, /local_0 >= 4/);
    let f = advance(p, advance(p));
    assert.deepEqual(options(f), [1, 2, 6]);
    const used = new Set<number>();
    for (const [i, id] of route.entries()) {
      const old = f;
      assert.ok(options(old).includes(id));
      const branch = advance(p, f, id);
      assert.equal(branch.values.get('talks'), i + 1);
      f = advance(p, branch);
      used.add(id);
      assert.ok(!options(f).some((x) => used.has(x)));
      assert.equal(options(f).includes(9), i >= 3);
      assert.equal(options(f).includes(4), i >= 4);
      assert.equal(old.values.get('talks'), i);
      assert.equal(old.chosen.size, i);
      assert.equal(options(old).includes(9), i >= 4);
    }
    assert.equal(text(advance(p, f, 9)), '下次见。');
    assert.equal(advance(p, advance(p, f, 9)).step, undefined);
    const selected = c.nodes.find((n) => n.tag === 'choiceFlag')!;
    const from = compile(c, selected.id).program!;
    assert.deepEqual(options(advance(from)), [1, 2, 6]);
    assert.equal(advance(p, advance(p)).chosen.size, 0);
    assert.deepEqual(build(readV2(JSON.parse(serializePlot(c)))).json, json);
  });

test('多对白图按顺序匹配物品，其他出口和三条支线均进入共同后续', () => {
  const c = fixture('天台随身物品');
  const { p, json, gd } = build(c);
  assert.equal(Object.keys(JSON.parse(json.content)).length, 5);
  for (const [bag, key] of [
    [['a_book', 'a_snack'], 'book'],
    [['a_snack', 'a_clipper'], 'snack'],
    [['a_clipper'], 'nail_clipper'],
    [[], 'followup'],
  ] as const) {
    const intro = advance(p, undefined, undefined, false, new Map(bag.map((k) => [k, true])));
    const f = advance(p, intro);
    assert.ok(p.sections[f.section].key.endsWith('_' + key));
    assert.equal(text(key === 'followup' ? f : advance(p, f)), '吹了一会儿风。');
  }
  assert.match(gd.content, /GameManager.has_item\("a_book"\)/);
  assert.equal(gd.content.match(/dialogue_init\(/g)?.length, 5);
  c.plot.graphs![0].key = c.plot.mainKey!;
  assert.equal(compile(c).canExport, false);
});

test('出示物品只调用一次，库存不消耗，结果在同一调用内跳转，随后播放公共块', () => {
  const c = fixture('花园水壶');
  const { p, json, gd } = build(c);
  const blocks = JSON.parse(json.content).show_kettle;
  const marker = blocks[0][1].present_item;
  assert.deepEqual(marker, { item_name: 'kettle', correct_block: 1, wrong_block: 2, missing_block: 3 });
  assert.doesNotMatch(json.content, /choose_flag/);
  assert.deepEqual(gd.content.match(/await play_dialogue\(\d+\)/g), [
    'await play_dialogue(0)',
    'await play_dialogue(4)',
  ]);
  const missing = advance(p, advance(p));
  assert.equal(text(missing), '没带水壶。');
  const prompt = advance(p, advance(p, undefined, undefined, false, new Map([['kettle', true]])));
  assert.equal(prompt.step?.kind, 'present');
  for (const id of [1, 2]) {
    const result = advance(p, prompt, id);
    assert.equal(result.values.get('kettle'), true);
    assert.equal(text(result), blocks[id][0].line);
    assert.equal(text(advance(p, result)), text(advance(p, missing)));
  }
});

test('物品缺口、空目标、未绑定、独立演出和分歧后续阻断导出，保留草稿', () => {
  const c = fixture('花园水壶');
  const [a] = c.nodes.find((n) => n.tag === 'present')!.optionOrder!;
  const dest = c.edges.find((e) => e.sourceNodeId === a)!.targetNodeId;
  const divergent = compile(link(c, dest, c.nodes.find((n) => n.tag === 'end')!.id));
  assert.ok(!divergent.canExport && divergent.issues.some((i) => i.message.includes('汇入同一')));
  const broken = [
    link(c, a),
    link(c, a, undefined, true),
    link(c, dest, undefined),
    patch(c, dest, { rows: [line('stage', '停顿')] }),
  ];
  for (const chart of broken) {
    assert.equal(compile(chart).canExport, false);
    assert.ok(serializePlot(chart));
  }
  c.plot.variables[0].gameId = '';
  const unbound = compile(c);
  assert.ok(unbound.program);
  assert.equal(unbound.canExport, false);
  assert.ok(unbound.issues.some((i) => i.message.includes('绑定')));
});

test('状态节点、条件组、任务与事件进度绑定、选后动作及已选记录', () => {
  let c = fixture('天台改稿');
  c.plot.variables = [
    { id: 'flag', name: '开关', initial: false },
    { id: 'count', name: '次数', initial: 1 },
    { id: 'done', name: '完成', binding: 'completed', initial: false, gameId: 'task_a' },
    { id: 'prog', name: '进度', binding: 'progress', initial: 0, map: 'preroof_f3.5', gameId: 'door' },
    { id: 'active', name: '接取', binding: 'task', initial: false, gameId: 'task_b' },
  ];
  const action = insert(
    c,
    'action',
    { x: 20, y: 20 },
    undefined,
    c.edges.find((e) => e.sourceNodeId === 'root')!.id
  );
  c = patch(action.chart, action.id, {
    actions: [
      { ref: 'flag', op: 'toggle', value: false },
      { ref: 'count', op: 'set', value: 2 },
    ],
  });
  c = patch(c, 'a', {
    actions: [{ ref: 'count', op: 'add', value: 1 }],
    when: {
      mode: 'all',
      terms: [
        { ref: 'flag', op: '==', value: true },
        { ref: 'count', op: '==', value: 2 },
      ],
    },
  });
  c = patch(c, 'b', {
    when: {
      mode: 'any',
      terms: [
        { ref: 'a', chosen: true, op: '==', value: true },
        { ref: 'done', op: '==', value: true },
        { ref: 'prog', op: '>=', value: 2 },
        { ref: 'active', op: '==', value: true },
      ],
    },
  });
  c = link(c, 'left', 'answer');
  const { p, gd } = build(c);
  let f = advance(p);
  for (let i = 0; i < 4; i++) f = advance(p, f);
  assert.deepEqual(options(f), [1]);
  const after = advance(p, advance(p, f, 1));
  assert.deepEqual(options(after), [2]);
  assert.equal(f.values.get('count'), 2);
  assert.equal(after.values.get('count'), 3);
  assert.match(gd.content, /GameManager.has_completed_task/);
  assert.match(gd.content, /GameManager.has_task/);
  assert.match(gd.content, /GameManager.get_event_progress\("preroof_f3.5", "door"\)/);
  assert.match(gd.content, /local_0 = not local_0/);
  assert.match(gd.content, /fail_event\("当前选择没有可见选项"\)/);
});

test('本地必然无选项时阻止交付，模拟值导致无选项时提醒并允许调整重演', () => {
  let c = fixture('天台改稿');
  c.plot.variables = [{ id: 'flag', name: '开关', initial: false }];
  for (const id of ['a', 'b'])
    c = patch(c, id, { when: { mode: 'all', terms: [{ ref: 'flag', op: '==', value: true }] } });
  const result = compile(c);
  assert.ok(result.program && !result.canExport);
  assert.ok(result.issues.some((i) => i.level === '错误' && i.message.includes('所有选项')));
  c.plot.variables[0].binding = 'item';
  c.plot.variables[0].gameId = 'kettle';
  const simulated = compile(c);
  assert.ok(
    simulated.canExport && simulated.issues.some((i) => i.level === '提醒' && i.message.includes('模拟值'))
  );
  let f = advance(simulated.program!);
  for (let i = 0; i < 4; i++) f = advance(simulated.program!, f);
  assert.match(f.stopped!, /所有选项/);
});

test('条件未选来源时仍能保存并重新打开草稿', () => {
  const c = patch(fixture('天台改稿'), 'a', { when: { mode: 'all', terms: [{ ref: '', op: '==', value: 0 }] } });
  const reopened = readV2(JSON.parse(serializePlot(c)));
  assert.ok(compile(reopened).issues.some((i) => i.message.includes('找不到引用')));
});
