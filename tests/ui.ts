import { actorInput } from './actors';
import {logicUI} from './logic-ui';
import { writing } from './writing';
import { chromium, type Page } from 'playwright-core';
import { createServer } from 'vite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

async function lab(page: Page, url: string, old: boolean) {
  await page.goto(url + '/lab/' + (old ? '?old' : '?flow'));
  await page.waitForFunction(selector => document.querySelectorAll(selector).length===200,old ? '[data-node]' : '[data-card]');
  const first = page.locator(old ? '[data-node="0"]' : '[data-card="0"]');
  const choice = page.locator(old ? '[data-node="1"]' : '[data-card="1"]');
  const ports = choice.locator(old ? '[title="输出"]' : '.react-flow__handle');
  assert.equal(await ports.count(),9);
  if (old) await first.dblclick({position:{x:130,y:120}});
  const input = first.locator('textarea');
  assert.equal((await input.inputValue()).split('\n').length,120);
  await input.fill(Array.from({length:20},(_,i) => '章桐：对白' + i).join('\n'));
  await input.dispatchEvent('keydown',{key:'Enter',isComposing:true});
  assert.ok(await input.isVisible());
  await input.press('Tab');
  const height = (await first.boundingBox())!.height;
  if (!old) {
    assert.ok(height<800);
    const y = (await ports.last().boundingBox())!.y;
    await page.getByText('设置条件').click();
    assert.ok((await ports.last().boundingBox())!.y > y);
    await page.getByLabel('修订').fill('转身。');
    await page.getByText('生成交付预览').click();
    assert.match(await page.locator('pre').innerText(), /转身。/);
  }
  const box = (await choice.boundingBox())!;
  await page.mouse.move(box.x+100,box.y+20);
  await page.mouse.down();
  await page.mouse.move(box.x+150,box.y+40,{steps:8});
  await page.mouse.up();
  await page.waitForFunction(({selector,x}) => document.querySelector(selector)!.getBoundingClientRect().x>x,
    {selector:old?'[data-node="1"]':'[data-card="1"]',x:box.x+25});
  await page.mouse.move(785,510);
  await page.mouse.wheel(0,120);
  await page.waitForFunction(({selector,width}) => document.querySelector(selector)!.getBoundingClientRect().width<width,
    {selector:old?'[data-node="1"]':'[data-card="1"]',width:box.width});
  console.log(old ? 'Original':'React Flow', '200 nodes, 9 ports, drag/zoom OK. Height after 120 → 20 lines:',height);
}

async function editor(page: Page, url: string) {
  const fixture = await readFile('tests/fixtures/legacy.json','utf8');
  await page.addInitScript({content: `const legacy = ${JSON.stringify(fixture)};

    const files = { 'old.json':legacy,'future.json':'{"format":"plot-editor","schemaVersion":5}' };
    const io = { files, open:'old.json', save:'第一次.plot.json' };
    Object.assign(window, { io, electronAPI:{
      loadFileFromPath:async(path)=>({success:true,path,data:files[path]}),
      loadFile:async()=>({success:true,path:io.open,data:files[io.open]}),
      saveFile:async(data)=>{files[io.save]=data;return {success:true,path:io.save};},
      saveFileToPath:async(path,data)=>{files[path]=data;return {success:true,path};},
    }});
  `});
  await page.goto(url);
  await page.locator('.top .modes button').last().click();
  const button = (name:string) => page.getByRole('button',{name,exact:true});
  const choose = (open:string,save:string) => page.evaluate(vals=>Object.assign((window as any).io,vals),{open,save});
  const read = (path:string) => page.evaluate(key=>(window as any).io.files[key],path);
  await page.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await button('打开').click();
  await page.locator('dialog input').check();
  await button('下移').first().click();
  await button('确认迁移').click();
  await page.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await button('另存为').click();
  await page.getByText('第一次.plot.json',{exact:true}).waitFor();
  const first = JSON.parse(await read('第一次.plot.json'));
  assert.equal(first.graph.nodes.find((n:any)=>n.id==='note').tag,'stage');
  assert.deepEqual(first.graph.nodes.find((n:any)=>n.id==='flag').optionOrder,['b','a','c']);
  assert.equal(await read('old.json'),fixture);
  await choose('第一次.plot.json','副本.plot.json');
  await page.locator('.fabAddNode').click();
  const node = page.locator(".story-card.passage").last();
  const input = node.locator('textarea');
  await input.focus();
  const session = await page.context().newCDPSession(page);
  await session.send('Input.imeSetComposition', { text: '中文', selectionStart: 2, selectionEnd: 2 });
  await input.dispatchEvent('keydown',{key:'Enter',isComposing:true});
  assert.ok(await input.isVisible());
  await session.send('Input.insertText', { text: '最后一行中文🌱' });
  await session.detach();
  await input.dispatchEvent('keydown',{key:'Enter',isComposing:true});
  assert.ok(await input.isVisible());
  await input.press('ControlOrMeta+s');
  await page.waitForFunction(()=>(window as any).io.files['第一次.plot.json'].includes('最后一行中文'));
  await page.locator('.top').getByRole('button',{name:'交付',exact:true}).click();
  await button('导出可编辑副本').click();
  await page.waitForFunction(()=>!!(window as any).io.files['副本.plot.json']);
  assert.equal(await read('副本.plot.json'),await read('第一次.plot.json'));
  assert.equal(await page.locator('.pathPill').innerText(),'第一次.plot.json');
  await choose('副本.plot.json','导入.plot.json');
  await page.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await button('打开为副本').click();
  await page.getByText('导入.plot.json',{exact:true}).waitFor();
  const undo = page.locator('button[title^="撤回"]');
  assert.ok(await undo.isDisabled());
  await choose('第一次.plot.json','另存.plot.json');
  await page.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await button('打开').click();
  await page.getByText('第一次.plot.json',{exact:true}).waitFor();
  assert.ok(await undo.isEnabled());
  await undo.click();
  await page.waitForFunction(()=>!(window as any).io.files['第一次.plot.json'].includes('最后一行中文'));
  assert.ok((await read('副本.plot.json')).includes('最后一行中文'));
  await choose('future.json','future.json');
  await page.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await button('打开').click();
  await page.getByText('高版本流程图 · 只读').waitFor();
  await button('关闭').click();
  await page.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await button('新建').click();
  await page.locator('.fabAddNode').click();
  await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith('plot-v2-draft/')));
  await page.reload();
  await page.getByText(/恢复草稿/).click();
  await button('恢复为副本').first().click();
  await page.locator(".story-card.passage").waitFor();
  assert.equal(await page.locator("[data-node]").count(),2);
  console.log('Migration, copy/import, Chinese composition, save shortcut, undo isolation, autosave, recovery and future protection OK');
}

import {studioUI} from './studio-ui';
async function main() {
  const server = await createServer({server:{host:'127.0.0.1',port:0},logLevel:'error'});
  await server.listen();
  try {
    const browser = await chromium.launch({headless:true,channel:process.env.PLOT_BROWSER || (process.platform === 'darwin' ? 'chrome' : 'msedge')});
    try {
      const page = await browser.newPage({viewport:{width:1440,height:920}});
      page.setDefaultTimeout(6000);
      const errors:string[]=[];
      page.on('pageerror',err=>errors.push(err.message));
      page.on('dialog',d=>d.accept());
      const url = server.resolvedUrls!.local[0].replace(/\/$/,'');
      try {
        await lab(page,url,true);
        await lab(page,url,false);
        await editor(page,url);
        await writing(page);
        await actorInput(page);
        await logicUI(page);
        await studioUI(page);
        assert.deepEqual(errors,[]);
      } catch(err) {
        await page.screenshot({path:'.cache/failure.png'});
        console.error(errors.slice(0,4), (await page.locator('body').innerText()).slice(0,400));
        throw err;
      }
    } finally { await browser.close(); }
  } finally { await server.close(); }
}
main().catch(err=>{console.error(err);process.exitCode=1;});
