import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { path7za } from '7zip-bin';
import { readV2 } from '../src/domain/document';
import { indexGraph } from '../src/domain/graph';
import { routeTo } from '../src/domain/manuscript';
import { scriptDocument, scriptTimestamp } from '../src/exporters/script';
import { saveScript, scriptBytes } from '../electron/scriptExport';

const graph = (name: string) => indexGraph(readV2(JSON.parse(readFileSync('tests/fixtures/' + name + '.plot.json','utf8'))));
const defaults = { stage:true, comment:false };

test('当前阅读路径遵循剧本选择，独立草稿单独导出，不泄露备注或 cue', () => {
  const g = graph('天台改稿');
  g.all.get('q')!.rows!.push({id:'private', kind:'comment', text:'内部备注'});
  g.all.get('q')!.rows![0].cueNote = '内部提示';
  const right = scriptDocument(g, {...defaults, route:routeTo(g,'right')});
  assert.match(JSON.stringify(right), /等风停了再说吧/);
  assert.doesNotMatch(JSON.stringify(right), /我只是好奇|风太大了|内部/);
  assert.match(JSON.stringify(right), /（这里章桐转身看向何云销）/);
  assert.ok(right.paragraphs.every(p => !p.branch && p.kind !== 'option'));
  assert.ok(right.paragraphs.some(p => p.text === '我想听听你的想法。'));
  const review = scriptDocument(g,{stage:false,comment:true});
  assert.doesNotMatch(JSON.stringify(review), /转身看向|内部提示/);
  assert.match(JSON.stringify(review), /内部备注/);
  const isolated = indexGraph({...g.chart, edges:g.chart.edges.filter(e => e.targetNodeId !== 'right')});
  assert.doesNotMatch(JSON.stringify(scriptDocument(isolated,defaults)), /等风停了再说吧/);
  assert.match(JSON.stringify(scriptDocument(isolated,{...defaults,route:routeTo(isolated,'right')})), /等风停了再说吧/);
  assert.deepEqual(scriptDocument(graph('minimal'),defaults).paragraphs, []);
});

test('跨图判断按作者顺序排列，合流正文只输出一次，回环以文字提示', () => {
  const {paragraphs} = scriptDocument(graph('天台随身物品'),defaults);
  const talks = paragraphs.filter(p => p.kind === 'dialogue');
  assert.deepEqual(talks.map(p => p.text), ['看看带了什么。','拿出书。','拿出零食。','拿出指甲钳。','吹了一会儿风。']);
  assert.ok(talks.every(p => !p.label));
  assert.deepEqual(talks.map(p => p.branch?.id),[undefined,1,2,3,undefined]);
  assert.deepEqual(paragraphs.filter(p => p.kind === 'option').map(p => p.label), ['条件一　','条件二　','条件三　','条件四　']);
  const g = graph('天台话题');
  const doc = scriptDocument(g,{...defaults, route:routeTo(g)});
  assert.equal(doc.paragraphs[doc.paragraphs.length-1].text,'（返回选项）');
  assert.equal(scriptDocument(g,defaults).paragraphs.filter(p => p.text === '（返回选项）').length, 8);
});

test('嵌套分支合流后回到父级缩进，外层合流回到正文，不依赖画布或连线顺序', () => {
  const {nodes,edges,plot} = graph('天台改稿').chart;
  const clone = (id:string, source:string) => ({...nodes.find(n => n.id === source)!,id});
  const wire = (sourceNodeId:string,targetNodeId:string) => ({...edges[0],id:sourceNodeId+targetNodeId,sourceNodeId,targetNodeId});
  const g = indexGraph({plot,nodes:[
    ...nodes, {...clone('inner','answer'),optionOrder:['y','x']},clone('x','a'),clone('y','b'),
    {...clone('xy','left'),rows:[{id:'xy',kind:'dialogue',text:'内部合流'}]},
    {...clone('done','left'),rows:[{id:'done',kind:'dialogue',text:'共同结尾'}]},
  ],edges:[
    ...edges.filter(e => !['left','right'].includes(e.sourceNodeId)),
    wire('left','inner'),wire('inner','x'),wire('inner','y'),wire('x','xy'),wire('y','xy'),
    wire('xy','done'),wire('right','done'),
  ]});
  const {paragraphs} = scriptDocument(g,defaults);
  const choices = paragraphs.filter(p => p.kind==='option');
  assert.deepEqual(choices.map(p => p.branch?.level),[1,2,2,1]);
  assert.deepEqual(choices.map(p => p.label),['选项一　','选项一　','选项二　','选项二　']);
  assert.equal(choices[1].text,'我想听听你的想法。');
  assert.equal(paragraphs.find(p => p.text==='内部合流')?.branch?.id,choices[0].branch?.id);
  assert.equal(paragraphs.filter(p => p.text==='共同结尾').length,1);
  assert.equal(paragraphs[paragraphs.length-1].branch,undefined);
});

test('DOCX 复现简洁剧本样式，TXT 保留分支缩进，补后缀不覆盖文件', async () => {
  const dir = await mkdtemp(join(tmpdir(),'剧本文本-'));
  try {
    const g = graph('天台改稿');
    g.all.get('q')!.rows![0].text = '雨 < 风 & 雪 > 🌧\r\n\t等一等。\x00';
    const doc = scriptDocument(g, defaults);
    const base = join(dir,'第一 幕');
    const file = await saveScript(base, doc, 'docx');
    assert.equal(file,base + '.docx');
    const unpack = (entry:string) => execFileSync(path7za,['x','-so',file,entry],{encoding:'utf8',windowsHide:true});
    const body = unpack('word/document.xml');
    assert.match(body,/雨 &lt; 风 &amp; 雪 &gt; 🌧/);
    assert.match(body,/<w:br\/>.*<w:tab\/>.*等一等。/);
    assert.doesNotMatch(body,/\x00/);
    assert.doesNotMatch(body,/Heading1|天台上的提问|对白段|全部分支|转到第|结束|【演出】/);
    assert.match(body,/选项一　/);
    assert.match(body,/w:space="20" w:color="A6ADCE"/);
    assert.match(body,/w:space="20" w:color="86B7B3"/);
    assert.equal(body.match(/w:left="860"/g)?.length,4);
    assert.equal(body.match(/w:line="320"/g)?.length,2);
    assert.match(body,/w:val="Speaker"/);
    assert.match(body,/w:val="Stage"/);
    const styles=unpack('word/styles.xml');
    assert.match(styles,/w:line="420"/);
    assert.match(styles,/w:styleId="Subtitle"[\s\S]*?<w:sz w:val="18"/);
    assert.match(styles,/<w:i\/><w:color w:val="5B626C"/);
    const before = await readFile(file);
    await assert.rejects(saveScript(base,{...doc,title:'改名'},'docx'), /EEXIST/);
    assert.deepEqual(await readFile(file),before);
    const txt = await saveScript(base,doc,'txt');
    assert.deepEqual(await readFile(txt),await scriptBytes(doc,'txt'));
    const plain=await readFile(txt,'utf8');
    assert.equal(scriptTimestamp(new Date(2026,0,2,3,4,5)),'生成时间　2026-01-02 03:04:05');
    assert.ok(plain.startsWith('\uFEFF天台第五次交谈\r\n\r\n'+doc.timestamp+'\r\n\r\n\r\n'));
    assert.match(plain,/　　选项一　我只是好奇。\r\n　　何云销：风太大了。/);
    await saveScript(txt,{...doc,title:'新标题'},'txt');
    assert.match(await readFile(txt,'utf8'), /^\uFEFF新标题/);
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
});
