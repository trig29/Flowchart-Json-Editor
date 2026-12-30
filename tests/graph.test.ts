import {parseScript} from './sampleRows';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readV2, serializePlot } from '../src/domain/document';
import type { Flowchart } from '../src/models/types';
import { createFlowchart } from '../src/models/flowchart';
import {
  addOption,
  duplicate,
  indexGraph,
  insert,
  inspect,
  line,
  lines,
  link,
  merge,
  patch,
  remove,
  setLines,
  split,
} from '../src/editor/graph';
import { arrange, makeRoom } from '../src/editor/layout';
import { picture } from '../src/editor/picture';

const pos = { x: 400, y: 360 };
const node = (c: Flowchart, id: string) => c.nodes.find((n) => n.id === id)!;
const reload = (c: Flowchart) => readV2(JSON.parse(serializePlot(c)));
const next = (c: Flowchart, id: string) => c.edges.filter((e) => e.sourceNodeId === id).map((e) => e.targetNodeId);
const script =
  '章桐：……\r\n演出：转身\n何云销: 看这里。\n【开发备注】停顿\n【创作备注】待改\n【旁白】风起了。\n  <未识别 & 原文> ';
function sample() {
  const a = insert(createFlowchart(), 'passage', pos, 'root', undefined, parseScript(script));
  const b = insert(a.chart, 'choiceFlag', pos, a.id);
  const [left, right] = node(b.chart, b.id).optionOrder!;
  const end = insert(b.chart, 'end', pos, left);
  const c = link(end.chart, right, a.id);
  return { c, passage: a.id, choice: b.id, left, right, end: end.id };
}

test('测试样稿合并旧备注类型，保留未识别原文和角色', () => {
  const rows = parseScript(script);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ['dialogue', 'stage', 'dialogue', 'comment', 'comment', 'dialogue', 'dialogue']
  );
  assert.equal(parseScript('备注：仅供参考')[0].kind, 'comment');
  assert.equal(rows[2].actor, '何云销');
  assert.equal(rows[5].actor, '');
  assert.equal(rows[6].text, '  <未识别 & 原文> ');
  assert.equal(new Set(rows.map((r) => r.id)).size, 7);
});

test('拆段、重排、整理、重开和合并保留行、演出短编号与回跳', () => {
  const { c, passage, choice, left, right, end } = sample();
  const original = serializePlot(c);
  const rows = node(reload(c), passage).rows!;
  const b = split(c, node(c, passage), 1, pos);
  const chart = reload(arrange(patch(b.chart, choice, { optionOrder: [right, left] })));
  assert.deepEqual(next(chart, passage), [b.id]);
  assert.deepEqual(next(chart, b.id), [choice]);
  assert.equal(node(chart, b.id).rows![0].stageId, 'S001');
  const merged = reload(merge(chart, node(chart, passage)));
  assert.deepEqual(node(merged, passage).rows, rows);
  assert.deepEqual(next(merged, passage), [choice]);
  assert.deepEqual(next(merged, right), [passage]);
  assert.deepEqual(next(merged, left), [end]);
  assert.deepEqual(
    indexGraph(merged)
      .options(node(merged, choice))
      .map((n) => n.choiceId),
    [2, 1]
  );
  assert.equal(serializePlot(c), original);
});

test('汇合点禁止并入单个分支，在线中插入只改变所选路径', () => {
  const { c, passage, left, right } = sample();
  const joined = link(c, left, passage);
  const edge = joined.edges.find((e) => e.sourceNodeId === right)!;
  const mid = insert(joined, 'passage', pos, undefined, edge.id);
  const chart = reload(mid.chart);
  assert.deepEqual(next(chart, right), [mid.id]);
  assert.deepEqual(next(chart, mid.id), [passage]);
  assert.deepEqual(next(chart, left), [passage]);
  assert.equal(merge(chart, node(chart, mid.id)), chart);
});

test('复制选择和对白段只保留范围内连线，重建行、端口、演出 ID', () => {
  const { c, passage, choice } = sample();
  const result = duplicate(c, c, ['root', passage, choice], pos);
  const chart = reload(result.chart);
  const [copy, group] = result.ids;
  assert.equal(result.ids.length, 2);
  assert.deepEqual(next(chart, copy), [group]);
  const [a, b] = node(chart, group).optionOrder!;
  assert.deepEqual(next(chart, a), []);
  assert.deepEqual(next(chart, b), [copy]);
  assert.equal(node(chart, copy).rows![1].stageId, 'S002');
  assert.notEqual(node(chart, copy).rows![1].id, node(c, passage).rows![1].id);
});

test('M1 的单句节点编辑后保留身份，拆分选项组后不重用删除的编号', () => {
  const old = readV2(JSON.parse(readFileSync('tests/fixtures/交接样例.plot.json', 'utf8')));
  const first = old.nodes.find((n) => n.tag === 'dialogue')!;
  const updated = reload(setLines(old, first, [...lines(first), line('stage', '停顿')]));
  assert.equal(node(updated, first.id).rows![0].id, first.id);
  assert.deepEqual(next(updated, first.id), next(old, first.id));
  const { chart: c, id: passage } = insert(
    createFlowchart(),
    'passage',
    pos,
    'root',
    undefined,
    parseScript(script)
  );
  const one = addOption(c, node(c, passage));
  const two = addOption(one.chart, node(one.chart, passage));
  const minus = remove(two.chart, [two.id]);
  const part = split(minus, node(minus, passage), 1, pos);
  const extra = addOption(part.chart, node(part.chart, part.id));
  assert.equal(node(reload(extra.chart), extra.id).choiceId, 3);
});

test('草稿、错误、提醒可分别定位，错误图仍可保存', () => {
  const group = insert(createFlowchart(), 'choiceFlag', pos, 'root');
  const empty = remove(group.chart, node(group.chart, group.id).optionOrder!);
  const { chart, id } = insert(empty, 'jump', pos);
  const issues = inspect(reload(chart));
  assert.ok(issues.some((i) => i.id === id && i.level === '提醒'));
  assert.ok(issues.some((i) => i.id === id && i.level === '草稿'));
  assert.ok(issues.some((i) => i.id === group.id && i.level === '错误'));
});

test('演出和对白 ID 冲突被拒绝，图片展开折叠行且转义 XML', () => {
  const { c, passage } = sample();
  const rows = node(c, passage).rows!;
  assert.throws(() => reload(setLines(c, node(c, passage), [...rows, rows[0]])), /对白行 ID 重复/);
  assert.throws(
    () => reload(setLines(c, node(c, passage), [...rows, { ...line('stage'), stageId: 'S001' }])),
    /演出编号/
  );
  const folded = patch(c, passage, { folded: true });
  const { svg } = picture(folded);
  assert.match(svg, /转身/);
  assert.match(svg, /&lt;未识别 &amp; 原文&gt;/);
  assert.doesNotMatch(svg, /<未识别|停顿|待改/);
  const renamed = patch(c, passage, { text: '新题目' });
  assert.equal(makeRoom(renamed, c), renamed);
});

test('天台改稿样例在演出前插行、拆段后，两条选项仍在同一结束节点汇合', () => {
  const c = readV2(JSON.parse(readFileSync('tests/fixtures/天台改稿.plot.json', 'utf8')));
  assert.deepEqual(inspect(c), []);
  const q = node(c, 'q');
  const rows = lines(q);
  const changed = setLines(c, q, [...rows.slice(0, 2), line('dialogue', '等等。', '章桐'), ...rows.slice(2)]);
  const part = split(changed, node(changed, 'q'), 3, pos);
  const result = reload(arrange(part.chart));
  assert.equal(node(result, part.id).rows![0].stageId, 'S012');
  assert.deepEqual(next(result, part.id), ['answer']);
  assert.deepEqual(next(result, 'a'), ['left']);
  assert.deepEqual(next(result, 'b'), ['right']);
  assert.deepEqual(next(result, 'left'), next(result, 'right'));
  assert.equal(node(result, next(result, 'left')[0]).tag, 'end');
  assert.deepEqual(inspect(result), []);
});
