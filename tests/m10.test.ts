import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/compiler';
import { advance } from '../src/compiler/execute';
import { createFlowchart } from '../src/models/flowchart';
import { branchAfter, insert, line, patch, indexGraph, deleteBlock, forEditing } from '../src/editor/graph';
import { readV2, serializePlot } from '../src/domain/document';

function sample() {
  const blank = createFlowchart();
  blank.plot.event.map = 'station';
  blank.plot.event.name = 'rain';
  return insert(blank, 'passage', {x:400,y:340}, blank.nodes[0].id, undefined,
    [line('dialogue','一起等雨停吧。','章桐')]);
}

test('没有后续时预演自然结束，原稿保持不变', () => {
  const {chart}=sample();
  const before = serializePlot(chart);
  const read = compile(chart,undefined,'read');
  assert.ok(read.program);
  assert.equal(read.validProject,false);
  const frame = advance(read.program);
  assert.equal(advance(read.program,frame).step,undefined);
  assert.equal(compile(chart).validProject,true);
  assert.equal(before,serializePlot(chart));
});

test('插入选择保留原下文与边，试读和项目配置分别检查', () => {
  const passage = sample();
  const ending=insert(passage.chart,'end',{x:400,y:600},passage.id);
  const original=serializePlot(ending.chart);
  const node=indexGraph(ending.chart).all.get(passage.id)!;
  assert.throws(()=>branchAfter(ending.chart,node,{x:400,y:470}));
  const next=branchAfter(ending.chart,node,{x:400,y:470},1);
  const chart=readV2(JSON.parse(serializePlot(next.chart)));
  const g=indexGraph(chart);
  const [a,b]=g.options(g.all.get(next.id)!);
  assert.equal(next.option,b.id);
  assert.equal(g.edges.find(e=>e.sourceNodeId===b.id)?.targetNodeId,ending.id);
  assert.equal(serializePlot(ending.chart),original);
  const filled=patch(patch(chart,a.id,{text:'我等你'}),b.id,{text:'先走吧'});
  filled.plot.event.name='';
  const read=compile(filled,undefined,'read');
  assert.ok(read.program);
  assert.equal(read.issues.length,0);
  const finished=forEditing(filled);
  assert.ok(!finished.nodes.some(n=>n.tag==='end'));
  const restored = deleteBlock(filled,g.all.get(next.id)!,ending.id);
  assert.equal(restored.edges.find(e=>e.sourceNodeId===passage.id)?.targetNodeId,ending.id);
  assert.ok(!restored.nodes.some(n=>n.tag==='option'));
  assert.ok(compile(finished,undefined,'read').program);
  assert.equal(compile(finished).validProject,false);
  finished.plot.event.name='rain';
  assert.equal(compile(finished).validProject,true);
});

test('未设置目标的跳转仍然拦截试读',()=>{
  const p=sample();
  const result=insert(p.chart,'jump',{x:400,y:460},p.id);
  const read=compile(result.chart,undefined,'read');
  assert.equal(read.program,undefined);
  assert.ok(read.issues.some(i=>i.id===result.id && i.message.includes('跳转目标')));
});
