import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createExample, examples, type ExampleId } from '../src/help/examples';
import { readV2 } from '../src/domain/document';
import { compile } from '../src/compiler';
import { advance } from '../src/compiler/execute';
import { generate } from '../src/exporters/godot';

function sample(id:Exclude<ExampleId,'paper'>) {
  return readV2(JSON.parse(createExample(id)));
}
for (const id of Object.keys(examples) as ExampleId[]) {
  if(id==='paper') continue;
  test('帮助中心独立副本 · '+examples[id].title,()=>{
    const chart=sample(id);
    assert.equal(chart.plot.title, examples[id].title);
    assert.notEqual(chart.plot.documentId,sample(id).plot.documentId);
    const result=compile(chart);
    assert.ok(result.canExport,JSON.stringify(result.issues));
    assert.ok(generate(result).gd.content.length);
    assert.ok(advance(result.program!).step);
  });
}
test('观星分支在钟声处汇合，第三次来访改变招呼',()=>{
  const p=compile(sample('stars')).program!;
  const choice=advance(p,advance(p));
  const left=advance(p,choice,1),right=advance(p,choice,2);
  assert.notEqual(left.step?.source.id,right.step?.source.id);
  const end=advance(p,left);
  assert.equal(end.step?.source.id,advance(p,right).step?.source.id);
  assert.ok(end.step?.kind==='dialogue'&&end.step.text.includes('钟响'));
  const v=compile(sample('visits')).program!;
  for(const n of [0,1,2]){
    const f=advance(v,advance(v,undefined,undefined,new Map([['visits',n]])));
    assert.equal(f.values.get('visits'),n+1);
    assert.ok(f.step?.kind==='dialogue' && f.step.text.includes(n===2?'老位置':'欢迎'));
  }
});
test('两个话题只能各聊一次，解锁明天，告别时跨图',()=>{
  const p=compile(sample('chat')).program!;
  let f=advance(p,advance(p));
  for(const i of [1,2]){
    assert.ok(f.step?.kind==='choice');
    assert.deepEqual(f.step.branches.map(b=>b.value),i===1?[1,2,4]:[2,4]);
    f=advance(p,advance(p,f,i));
  }
  assert.ok(f.step?.kind==='choice');
  assert.deepEqual(f.step.branches.map(b=>b.value),[3,4]);
  const bye=advance(p,f,4);
  assert.equal(bye.values.get('talks'),2);
  assert.equal(p.sections[bye.section].key,'lesson_chat_bye');
});
test('钥匙的三种结果和广播的定时、演出暂停',()=>{
  const k=compile(sample('key')).program!;
  const missing=advance(k,advance(k));
  assert.ok(missing.step?.kind==='dialogue'&&missing.step.text.includes('课桌'));
  const prompt=advance(k,advance(k,undefined,undefined,new Map([['key',true]])));
  for(const [i,value] of ['蓝色','自行车'].entries()){
    const f=advance(k,prompt,i+1);
    assert.ok(f.step?.kind==='dialogue'&&f.step.text.includes(value));
  }
  const p=compile(sample('radio')).program!;
  const f=advance(p);
  assert.ok(f.step?.kind==='dialogue'&&f.step.cue==='bell'&&f.step.duration===3);
  assert.equal(advance(p,advance(p,f)).step?.kind,'stage');
});
