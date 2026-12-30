// Headless, no Electron UI. Exercise the production renderer with real isolated files.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');

const { tmpdir } = require('node:os');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || '.');
const {writePlot} = require(path.join(root,'dist/storage.js'));
const dir = fs.mkdtempSync(path.join(tmpdir(),'plot-m10-'));
const source = path.join(dir,'测试稿.plot.json');
const url = 'https://plot.test/index.html';
async function main(){
  const browser=await chromium.launch({channel:process.env.PLOT_BROWSER || (process.platform==='darwin'?'chrome':'msedge'),headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:730}});
  await page.route('**/*', route=>{
    const u=new URL(route.request().url());
    if(u.origin !== 'https://plot.test' || !/^\/(index\.html|assets\/[\w.-]+)$/.test(u.pathname)) return route.abort();
    return route.fulfill({path:path.join(root,'dist-react',u.pathname)});
  });
  const emulateWindows = process.env.PLOT_WINDOWS_UI === '1';
  const mod = emulateWindows ? 'Control' : 'ControlOrMeta';
  if (emulateWindows) await page.addInitScript(()=>Object.defineProperty(navigator, 'platform', {value:'Win32'}));
  const errors=[];
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
  page.setDefaultTimeout(4000);
  const click=(name,scope='body')=>page.locator(scope).getByRole('button',{name,exact:true}).click();
  const header=name=>click(name,'.top');
  const shot=async name=>{if(process.env.PLOT_SHOTS)await page.screenshot({path:'.cache/m10/'+name+'.png'})};
  let calls=0;
  await page.exposeFunction('writeTest',async(data,expected)=>{
    calls++; await writePlot(source,data,{expected});return {success:true,path:source};
  });
  await page.exposeFunction('readTest',()=>({success:true,path:source,data:fs.readFileSync(source,'utf8')}));
  const {saveScript}=require(path.join(root,'dist/scriptExport.js'));
  const exported=path.join(dir,'送审稿');
  let canceled=true;
  await page.exposeFunction('exportTest',async(doc)=>{
    if(canceled){canceled=false;return {success:false}}
    return {success:true,path:await saveScript(exported+'.docx',doc)};
  });
  await page.addInitScript(()=>{
    window.electronAPI={exportScript:window.exportTest,saveFile:data=>window.writeTest(data),saveFileToPath:(_,data,expected)=>window.writeTest(data,expected),loadFile:window.readTest};
  });
  const status=text=>page.locator('.save-state').getByText(text,{exact:true}).or(page.locator('.save-state').filter({hasText:text})).first().waitFor();
  try{
    await page.goto(url);await page.locator('.manuscript textarea:focus').waitFor();
    await shot('blank');
    const win = emulateWindows || process.platform==='win32';
    if(win) {
      assert.ok(await page.locator('html.windows').count());
      assert.match(await page.locator('.save-state').getAttribute('title'),/Ctrl\+S/);
      await page.keyboard.press('Control+Alt+s');
      assert.equal(calls,0);
    }
    const rows=page.locator('.manuscript textarea.body');
    const ime=await page.context().newCDPSession(page);
    await ime.send('Input.imeSetComposition',{text:'yu',selectionStart:2,selectionEnd:2});
    await page.waitForTimeout(340);
    assert.equal(await page.locator('.save-state').innerText(),'新建草稿');
    await ime.send('Input.insertText',{text:'雨停之前，你会等我吗？'});
    await ime.detach();
    assert.equal(await rows.first().inputValue(),'雨停之前，你会等我吗？');
    await page.locator('.manuscript .actor').first().fill('章桐');
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    await rows.nth(1).locator('xpath=self::*').waitFor();
    await page.waitForFunction(()=>document.querySelectorAll('.manuscript textarea')[1]===document.activeElement);
    await page.keyboard.insertText('再等五分钟吧。');
    assert.equal(await page.locator('.manuscript .actor').last().inputValue(),'章桐');
    await shot('written');
    const manuscript=page.locator('.manuscript');
    assert.deepEqual(await manuscript.locator('.row-actions button').allTextContents(),['添加对白','添加演出','添加备注','添加选择']);
    await rows.first().click({button:'right'});
    const menu=page.getByRole('menu',{name:'行操作'});
    await menu.waitFor();
    assert.ok(!(await menu.innerText()).includes('设为旁白'));
    await shot('context');
    await page.keyboard.press('Escape');
    const dragFrom=await manuscript.locator('.grip').nth(1).boundingBox();
    const dragTo=await rows.first().boundingBox();
    await page.mouse.move(dragFrom.x+4,dragFrom.y+8);
    await page.mouse.down();
    await page.mouse.move(dragTo.x+12,dragTo.y+5,{steps:10});
    await page.mouse.move(dragTo.x+13,dragTo.y+4);
    await manuscript.locator('[data-insert="before"]').waitFor();
    await page.waitForTimeout(180);await shot('drag');
    await page.mouse.up();
    assert.equal(await rows.first().inputValue(),'再等五分钟吧。');
    await page.keyboard.press(mod+'+z');
    assert.equal(await rows.first().inputValue(),'雨停之前，你会等我吗？');
    if(win){
      await page.keyboard.press('Control+y');
      assert.equal(await rows.first().inputValue(),'再等五分钟吧。');
      await page.keyboard.press('Control+z');
      assert.equal(await rows.first().inputValue(),'雨停之前，你会等我吗？');
    }
    await click('添加备注','.manuscript');
    await rows.nth(2).fill('仅自己可见的测试内容');
    await header('交付');
    assert.deepEqual(await page.locator('.app-menu button').allTextContents(),
      ['导出剧本文件','导出 Word 文档','导出 PNG']);
    await click('导出 Word 文档','.app-menu');
    assert.equal(await page.locator('.script-export input[name=format]').count(),0);
    assert.doesNotMatch(await page.locator('dialog').innerText(),/纯文本|TXT|文件格式/);
    const excerpt=page.locator('.script-preview');
    assert.match(await excerpt.innerText(),/【备注】仅自己可见/);
    assert.match(await page.locator('.script-export .danger').innerText(),/1 条备注/);
    await page.getByLabel('包含备注').uncheck();
    assert.doesNotMatch(await excerpt.innerText(),/仅自己可见/);
    assert.equal(await page.locator('.script-export .danger').count(),0);
    await click('取消','dialog');
    await rows.nth(2).click({button:'right'});
    await menu.getByText('删除行').click();
    assert.equal(await rows.count(),2);

    await header('预演');await click('下一句');await click('下一句');await page.getByText('剧情结束',{exact:true}).waitFor();
    await click('返回编辑');await click('添加选择','.manuscript');
    const opts=page.locator('.story-option');
    await opts.nth(0).locator('textarea').fill('我等你。');
    await opts.nth(1).locator('textarea').fill('先走吧。');
    await header('预演');
    await click('下一句');await click('下一句');
    await page.locator('.preview-option').first().click();
    await page.getByText('剧情结束',{exact:true}).waitFor();
    await click('返回编辑');
    await opts.first().getByText('接着写').click();
    await rows.nth(2).waitFor();await rows.nth(2).fill('那我就陪你等到最后一班车。');
    await opts.last().getByText('切换到此分支').click();
    assert.equal(await rows.count(),2);
    await opts.first().getByText('切换到此分支').click();
    assert.equal(await rows.count(),3);
    assert.equal(await manuscript.locator('button.current-route').count(),0);
    await page.locator('.manuscript').evaluate(e=>e.scrollTop=130);
    await shot('choices');
    await header('交付');await click('导出 Word 文档','.app-menu');
    assert.match(await excerpt.innerText(),/最后一班车/);
    assert.doesNotMatch(await excerpt.innerText(),/先走吧/);
    await shot('export-script');
    await click('导出 Word 文档','dialog');
    await page.locator('dialog button.primary:enabled').waitFor();
    assert.ok(!fs.existsSync(exported+'.docx'));
    await page.getByLabel('全部分支',{exact:true}).check();
    assert.match(await excerpt.innerText(),/先走吧/);
    assert.match(await excerpt.innerText(),/生成时间/);
    assert.doesNotMatch(await excerpt.innerText(),/转到第|结束|对白段|旁白：/);
    assert.equal(await excerpt.locator('.excerpt-option[data-level="1"]').count(),2);
    assert.equal(await excerpt.locator('.excerpt-dialogue[data-level="1"]').count(),1);
    await click('导出 Word 文档','dialog');await click('完成','dialog');
    assert.equal(fs.readFileSync(exported+'.docx').subarray(0,2).toString(),'PK');
    assert.ok(!fs.existsSync(exported+'.txt'));
    assert.equal(calls,0);
    await page.locator('.choice-block .block-trash').click();
    await click('取消','dialog');assert.equal(await opts.count(),2);
    await page.locator('.choice-block .block-trash').click();
    await page.locator('dialog select').selectOption({index:1});
    await click('删除整块','dialog');
    assert.equal(await opts.count(),0);assert.equal(await rows.count(),3);
    await page.keyboard.press(mod+'+z');
    await opts.nth(1).waitFor();

    await header('预演');await click('下一句');await click('下一句');
    await shot('play');await page.locator('.preview-option').first().click();
    await page.locator('.rehearsal').getByText('那我就陪你等到最后一班车。',{exact:true}).waitFor();
    await click('上一步');await page.locator('.preview-option').last().click();await page.getByText('剧情结束',{exact:true}).waitFor();
    await click('返回编辑');
    await page.keyboard.press(mod+'+s');await status('已保存');
    const before=fs.readFileSync(source,'utf8');
    await rows.first().fill('车站的雨还没有停。');await status('有修改');
    await status('已保存');const after=fs.readFileSync(source,'utf8');
    assert.notEqual(before,after);
    assert.equal(fs.readFileSync(source+'.bak','utf8'),before);
    await header('流程图');await page.getByTitle('适应画布').click();await shot('flow');
    await page.waitForTimeout(2600);assert.equal(calls,2);await header('剧本');
    await page.reload();await page.keyboard.press(mod+'+o');await status('已保存');
    await rows.first().waitFor();
    assert.equal(await rows.first().inputValue(),'车站的雨还没有停。');
    assert.equal(fs.readFileSync(source+'.bak','utf8'),before);
    for(const width of [1280,1151,1024,941,900,760]){
      await page.setViewportSize({width,height:600});await page.waitForTimeout(100);
      assert.ok(await page.locator('.top').evaluate(el=>el.scrollWidth<=innerWidth));
      await header('预演');await page.locator('dialog.rehearsal').waitFor();
      assert.ok(await page.locator('.rehearsal footer').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
      if(width===760)await shot('small');
      await page.keyboard.press('Escape');await page.locator('dialog').waitFor({state:'detached'});
    }
    assert.equal(calls,2);
    await page.keyboard.press(mod+'+n');
    await page.locator('.manuscript textarea:focus').waitFor();
    await rows.first().fill('等一下。');
    await click('添加演出','.manuscript');
    await rows.nth(1).fill('她转过身。');
    await click('添加对白','.manuscript');
    await rows.nth(2).fill('还有什么事？');
    await header('预演');
    const preview=page.locator('.rehearsal');
    await click('下一句','.rehearsal');
    await preview.locator('h3.stage').waitFor();
    assert.equal(await preview.locator('select,input[type=checkbox]').count(),0);
    await page.waitForTimeout(1800);
    assert.equal(await preview.locator('section p').innerText(),'她转过身。');
    await click('继续','.rehearsal');
    assert.equal(await preview.locator('section p').innerText(),'还有什么事？');
    await click('上一步','.rehearsal');
    await page.keyboard.press('ArrowRight');
    assert.equal(await preview.locator('section p').innerText(),'还有什么事？');
    assert.equal(await preview.getByText(/访问记录/).count(),0);
    assert.equal(await preview.locator(':scope > details').count(),0);
    await click('上一步','.rehearsal');
    await click('编辑此处','.rehearsal');
    await preview.waitFor({state:'detached'});
    await page.locator('.manuscript textarea:focus').waitFor();
    assert.equal(await page.locator('.manuscript textarea:focus').inputValue(),'她转过身。');
    console.log('Manual stage continuation, back, keyboard and edit-here without visit list passed');
    assert.deepEqual(errors,[]);
    console.log('M10: first IME, auto speaker, partial read, two routes, isolated save/.bak, view-only navigation, reopen and six widths passed');
  }catch(err){await page.screenshot({path:'.cache/m10/failure.png'});console.log((await page.locator('body').innerText()).slice(0,520));throw err}
  finally {await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
