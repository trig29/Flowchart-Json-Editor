import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readV2, serializePlot } from '../src/domain/document';
import { compile } from '../src/compiler';
import { advance } from '../src/compiler/execute';
import { applyCatalog, mergeCatalog } from '../src/domain/catalog';
import { compare, followRoute, handoff, routeTo } from '../src/domain/manuscript';
import { indexGraph, split, link, mergeTarget, patch } from '../src/editor/graph';
import { localArrange } from '../src/editor/Groups';
const fixture = (name = '走廊回声') =>
  readV2(JSON.parse(readFileSync('tests/fixtures/' + name + '.plot.json', 'utf8')));
test('旧版开发备注仅保留在可编辑源稿，不出现在预演或演出清单', () => {
  const chart = fixture();
  const row = chart.nodes.flatMap(n => n.rows ?? []).find(r => r.id === 'dev-note')!;
  assert.equal(row.kind, 'comment');
  assert.equal(row.text, '核对走廊环境音淡出时间。');
  const saved = serializePlot(chart);
  assert.ok(saved.includes(row.text));
  const reopened = readV2(JSON.parse(saved));
  const result = compile(reopened);
  for (const text of [JSON.stringify(result.program), JSON.stringify(handoff(reopened))])
    assert.ok(!text.includes(row.text));
});

test('暂停后显式继续自动播放，保留单句时长并忽略旧立绘，cue 不插入额外暂停', () => {
  const c = fixture();
  const result = compile(c);
  assert.ok(c.nodes.every(n=>n.rows?.every(r=>!('left' in r || 'right' in r)) ?? true));
  assert.equal(result.program!.sections.flatMap(s => s.steps).filter(s => s.kind === 'stage').length, 1);
  const first = advance(result.program!).step;
  assert.ok(first?.kind === 'dialogue' && first.duration === 2.5 && first.automatic && first.cue === 'sound');
  const notes = handoff(c);
  assert.deepEqual(
    notes.map((e) => e.title),
    ['cue · sound', 'S012']
  );
  const row = c.nodes.find((n) => n.id === 'q')!.rows![0];
  row.cueNote = '测试\npass';
  row.duration = 0;
  const updated = advance(compile(c).program!).step;
  assert.ok(updated?.kind === 'dialogue' && updated.duration === 0 && updated.cueNote === row.cueNote);
  assert.equal(compile(c).validProject, true);
  assert.ok(compile(c).program);
});
test('模式变化时分块，拆分沿用自动模式，跨模式合并不丢设置', () => {
  const c = fixture(),
    n = c.nodes.find((n) => n.id === 'q')!;
  const s = split(c, n, 2, { x: 50, y: 900 });
  assert.ok(s.chart.nodes.find((t) => t.id === s.id)?.automatic);
  const normal = patch(s.chart, s.id, { automatic: false });
  assert.equal(mergeTarget(normal, n), undefined);
  const sections = compile(normal).program!.sections;
  assert.equal(sections[0].automatic, true);
  assert.equal(sections[sections[0].next!].automatic, false);
});
test('126 句两条路线，切换到指定分支、汇合与回环时只展开一次', () => {
  const c = fixture('夜班电台'),
    g = indexGraph(c);
  assert.equal(c.nodes.flatMap((n) => n.rows ?? []).length, 126);
  for (const id of ['left', 'right']) {
    const { path } = followRoute(g, routeTo(g, id));
    assert.equal(path.flatMap((p) => p.node.rows ?? []).length, 100);
    assert.ok(path.some((p) => p.node.id === id));
    assert.ok(path.at(-1)?.shared);
  }
  const loop = indexGraph(link(c, 'left', 'answer'));
  assert.equal(followRoute(loop, routeTo(loop)).loop, 'answer');
});
test('插入不误报移动，改写与演出移位定位到稳定行 ID', () => {
  const c = fixture(),
    next = structuredClone(c),
    rows = next.nodes.find((n) => n.id === 'q')!.rows!;
  rows.unshift({ id: 'new', kind: 'dialogue', text: '喂？' });
  rows[1].text = '听得清吗？';
  rows.push(rows.splice(3, 1)[0]);
  rows.splice(2, 1);
  const changes = compare(c, readV2(JSON.parse(serializePlot(next))));
  assert.deepEqual(
    changes.map((t) => [t.kind, t.entry.row]),
    [
      ['新增', 'new'],
      ['改写', 'q'],
      ['移动', 'turn'],
      ['删除', 'wait'],
    ]
  );
});
test('相邻演出和对白调序时按演出编号定位', () => {
  const c = fixture(),
    after = structuredClone(c),
    rows = after.nodes.find((n) => n.id === 'q')!.rows!;
  [rows[2], rows[3]] = [rows[3], rows[2]];
  assert.deepEqual(
    compare(c, after).map((t) => [t.kind, t.entry.title]),
    [['移动', 'S012']]
  );
});
test('资料冲突保留源稿，指定替换后同步角色和物品引用', () => {
  const c = fixture();
  c.plot.variables = [
    { id: 'item', name: '书', initial: false, binding: 'item', itemId: 'book', gameId: 'a_book' },
  ];
  const incoming = {
    actors: [{ id: 'he', name: '小何', gameId: 'he_new' }],
    items: [{ id: 'book', gameId: 'another', name: '书' }],
  };
  const { merged, conflicts } = mergeCatalog(c.plot.resources, incoming);
  assert.equal(conflicts.length, 2);
  assert.equal(merged.actors[0].name, '何云销');
  const next = applyCatalog(c, { actors: [incoming.actors[0], merged.actors[1]], items: incoming.items });
  const row = next.nodes.find((n) => n.id === 'q')!.rows![0];
  assert.equal(row.actor, '小何');
  assert.equal(next.plot.variables[0].gameId, 'another');
});
test('分组、局部整理与折叠不改变预演', () => {
  const c = fixture();
  c.plot.groups = [{ id: 'group', name: '测试', members: ['q', 'answer'], collapsed: true }];
  const moved = localArrange(c, ['q', 'answer']);
  assert.deepEqual(
    moved.nodes.find((n) => n.id === 'left'),
    c.nodes.find((n) => n.id === 'left')
  );
  const next = readV2(JSON.parse(serializePlot(moved)));
  assert.deepEqual(next.plot.groups, c.plot.groups);
  assert.deepEqual(compile(next).program, compile(c).program);
});
