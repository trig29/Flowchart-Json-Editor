import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readV2, reconcileIds, serializePlot, promoteStages } from '../src/domain/document';
import { openSource } from '../src/domain/open';
import { createFlowchart, addNode, createNode } from '../src/models/flowchart';

const fixture = (name: string) => readFileSync('tests/fixtures/' + name, 'utf8');
const legacy = (name = 'legacy.json') => {
  const result = openSource(fixture(name), name);
  assert.equal(result.kind, 'migration');
  return result;
};
const roundTrip = (data: string) => {
  const result = openSource(data);
  assert.equal(result.kind, 'current');
  return serializePlot(result.chart);
};

for (const name of ['minimal.plot.json','交接样例.plot.json']) {
  test('two lossless round trips · ' + name, () => {
    const data = fixture(name);
    assert.deepEqual(JSON.parse(roundTrip(roundTrip(data))), JSON.parse(data));
  });
}
for (const name of ['legacy.json','direct.json']) {
  test('migration preserves branches, loops, joins and end · ' + name, () => {
    const { chart } = legacy(name);
    const original = JSON.parse(fixture(name));
    const parent = name === 'legacy.json' ? 'flag' : 'q';
    const node = chart.nodes.find(n => n.id === parent)!;
    assert.deepEqual(node.optionOrder, ['a','b','c']);
    assert.equal(chart.nodes.find(n => n.id === 'b')!.explicitEnd, true);
    assert.deepEqual(chart.edges.map(e => [e.sourceNodeId,e.targetNodeId]),
      original.edges.map((e: typeof chart.edges[number]) => [e.sourceNodeId,e.targetNodeId]));
    for (const n of chart.nodes) {
      const input = original.nodes.find((v: { id: string }) => v.id === n.id);
      assert.equal(n.text,input.text);
      assert.deepEqual(n.metadata,input.metadata);
      assert.deepEqual(n.position,input.position);
    }
    assert.equal(chart.nodes.find(n => n.id === 'q')?.actor, '何云销');
    const data = serializePlot(chart);
    assert.deepEqual(JSON.parse(roundTrip(roundTrip(data))), JSON.parse(data));
  });
}

test('stage conversion is opt-in and keeps unmodified notes', () => {
  const { chart, suggestions } = legacy();
  assert.deepEqual(suggestions,['note']);
  assert.equal(chart.nodes.find(n => n.id === 'note')!.tag, 'comment');
  const promoted = promoteStages(chart, new Set(suggestions));
  assert.equal(promoted.nodes.find(n => n.id === 'note')!.stageId, 'S001');
  assert.equal(promoted.nodes.find(n => n.id === 'memo')!.tag, 'comment');
  assert.deepEqual(promoted.metadata,{author:'编剧'});
  assert.deepEqual(promoted.viewState,{x:20,y:-23,scale:1.1});
  assert.equal(roundTrip(serializePlot(promoted)),roundTrip(roundTrip(serializePlot(promoted))));
});

test('layout never reorders options and deletion does not recycle numbers', () => {
  const { chart } = legacy();
  const graph = JSON.parse(serializePlot(chart)).graph;
  chart.nodes.reverse().forEach((n,i) => n.position.y = 100*i);
  const updated = reconcileIds(chart);
  assert.deepEqual(updated.nodes.find(n => n.id === 'flag')?.optionOrder, ['a','b','c']);
  const before = graph.nodes.find((n: {id:string}) => n.id==='b').choiceId;
  const removed = reconcileIds({...updated, edges:updated.edges.filter(e => e.targetNodeId !== 'b'),
    nodes:updated.nodes.filter(n => n.id !== 'b')});
  const after = reconcileIds({...removed,edges:updated.edges,
    nodes:updated.nodes.map(n => n.id==='b' ? {...n,choiceId:undefined} : n)});
  assert.ok(after.nodes.find(n => n.id==='b')!.choiceId! > before);
  roundTrip(serializePlot(after));
});

test('ambiguous mixed outputs remain in the report', () => {
  const data = JSON.parse(fixture('direct.json'));
  data.edges.push({id:'mixed',sourceNodeId:'q',targetNodeId:'loop'});
  const result = openSource(JSON.stringify(data));
  assert.equal(result.kind,'migration');
  assert.ok(result.report.some(line => line.includes('歧义')));
  assert.ok(result.chart.edges.some(edge => edge.id === 'mixed'));
});

test('incomplete drafts and resource snapshots are portable', () => {
  const chart = addNode(createFlowchart(),createNode('unlinked',{x:0,y:0}));
  chart.plot.variables.push({id:'count',name:'次数',initial:0});
  chart.plot.resources.items.push({id:'book',name:'书',gameId:'a_book'});
  const data = serializePlot(chart);
  assert.deepEqual(JSON.parse(roundTrip(data)),JSON.parse(data));
});

test('future format is read-only, other data and malformed references fail closed', () => {
  assert.equal(openSource('{"format":"plot-editor","schemaVersion":9}').kind,'future');
  assert.throws(() => openSource(fixture('expected/roof.json')), /游戏对白/);
  assert.throws(() => openSource('{'), /损坏/);
  assert.throws(() => openSource('{"nodes":[{}],"edges":[]}'), /损坏/);
  const source = JSON.parse(fixture('交接样例.plot.json'));
  source.graph.edges[0].targetPointId = 'missing';
  assert.throws(() => readV2(source), /端口/);
});

test('M0 contract · source, expected JSON and hand-off script agree', () => {
  const chart = readV2(JSON.parse(fixture('交接样例.plot.json')));
  const blocks = JSON.parse(fixture('expected/roof.json'))[chart.plot.event.name];
  const script = fixture('expected/roof_talk_5.gd');
  const stage = chart.nodes.find(n => n.tag === 'stage')!;
  assert.ok(script.includes('# TODO 演出：' + stage.text + ' [' + stage.stageId + ']'));
  assert.match(script,/play_dialogue\(0\)[\s\S]*# TODO[\s\S]*await continue_dialogue\(\)/);
  assert.deepEqual(blocks[0][2],{pause_flag:true});
  for (const n of chart.nodes.filter(n => n.tag === 'option')) {
    assert.ok(blocks[0][4].choices.some((c: {id:number;content:string}) => c.id===n.choiceId && c.content===n.text));
    const next = chart.edges.find(e => e.sourceNodeId === n.id)!;
    assert.equal(blocks[n.choiceId!][0].line,chart.nodes.find(t => t.id === next.targetNodeId)?.text);
  }
});

test('shared options do not collide when old groups overlap', () => {
  const data = JSON.parse(fixture('legacy.json'));
  data.nodes.push({id:'other',tag:'choiceFlag'}, {id:'first',tag:'option'});
  data.edges.push({id:'one',sourceNodeId:'other',targetNodeId:'first'},
    {id:'two',sourceNodeId:'other',targetNodeId:'a'});
  const result = openSource(JSON.stringify(data));
  assert.equal(result.kind,'migration');
  assert.ok(result.report.some(line=>line.includes('歧义')));
  roundTrip(serializePlot(result.chart));
});

test('new documents have distinct IDs and source data contains no editing session fields', () => {
  const first = createFlowchart();
  assert.notEqual(first.plot.documentId, createFlowchart().plot.documentId);
  const data = serializePlot(Object.assign(first,{ currentFilePath:'personal-directory', history:['private draft'] }));
  assert.doesNotMatch(data,/personal-directory|private draft/);
});

test('v1 notes with code-like text remain literal, including line breaks', () => {
  const data = JSON.parse(fixture('legacy.json'));
  const text = '【演出】夜幕降临。\n"转身" 🦉\n# pass';
  data.nodes.find((n:{id:string})=>n.id==='note').text = text;
  const result = openSource(JSON.stringify(data));
  assert.equal(result.kind,'migration');
  const saved = roundTrip(serializePlot(promoteStages(result.chart,new Set(result.suggestions))));
  assert.equal(readV2(JSON.parse(saved)).nodes.find(n=>n.id==='note')?.text,text);
});
