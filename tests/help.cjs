// Run the bundled help offline, including a renderer extracted from an installed app.
const {chromium}=require('playwright-core');
const path=require('node:path');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'.');
async function run(){
  const browser=await chromium.launch({headless:true,channel:process.env.PLOT_BROWSER||(process.platform==='darwin'?'chrome':'msedge')});
  const p=await browser.newPage({viewport:{width:1280,height:780}});
  const emulateWindows = process.env.PLOT_WINDOWS_UI === '1';
  const mod = emulateWindows ? 'Control' : 'ControlOrMeta';
  if (emulateWindows) await p.addInitScript(()=>Object.defineProperty(navigator, 'platform', {value:'Win32'}));
  const errors=[];
  p.setDefaultTimeout(4000);
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(u.origin!=='https://plot.test'||!/^\/(index\.html|assets\/[\w.-]+)$/.test(u.pathname)){
      errors.push(u.href);return r.abort();
    }
    return r.fulfill({path:path.join(root,'dist-react',u.pathname)});
  });
  const dialog=p.locator('.help-center');
  const btn=(name,loc=dialog)=>loc.getByRole('button',{name,exact:true});
  const nav=dialog.locator('.hc-nav');
  const shot=async(name)=>{
    if(process.env.PLOT_SHOTS){
      await p.mouse.move(1,1);
      await p.waitForTimeout(120);
      await p.screenshot({path:'.cache/help/'+name+'.png'});
    }
  };
  try{
    await p.goto('https://plot.test/index.html');
    await p.context().setOffline(true);
    await btn('帮助中心',p).click();
    await dialog.waitFor();
    const photo=dialog.locator('.hc-picture img');
    await photo.evaluate(img=>img.decode());
    await shot('home');
    await btn('放大截图').click();await p.locator('.hc-lightbox[open]').waitFor();
    await p.keyboard.press('Escape');await p.locator('.hc-lightbox').waitFor({state:'detached'});
    assert.ok(await dialog.isVisible());
    await btn('了解写作区').click();
    await dialog.getByRole('heading',{name:'对白、演出和备注'}).waitFor();
    let count=0,photos=0,graphs=0;
    for(let i=0;i<7;i++){
      const chapter=nav.locator('.hc-chapter').nth(i);
      if(await chapter.getAttribute('aria-expanded')!=='true')await chapter.click();
      for(const item of await nav.locator('.hc-sub button').all()){
        await item.click();
        assert.equal(await dialog.locator('article h2').innerText(),await item.innerText());
        if(await photo.count()){
          await photo.evaluate(img=>img.decode());
          photos++;
        }
        const panel=dialog.locator('.hc-diagram');
        if(await panel.count()){
          const before=await panel.locator('.hc-output').innerText();
          await panel.locator('button').last().click();
          assert.notEqual(before,await panel.locator('.hc-output').innerText());
          graphs++;
        }
        const title=await item.innerText();
        if(title.includes('添加选择'))await shot('choice');
        if(title.includes('有什么区别'))await shot('diagram');
        if(title.includes('模拟变量'))await shot('bag');
        assert.ok(await dialog.locator('.hc-content').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        count++;
      }
    }
    assert.deepEqual([count,photos,graphs],[22,10,3]);
    await btn('开发者合入').click();
    assert.match(await dialog.innerText(),/Event Creator/);
    await btn('迁移与恢复').click();
    assert.match(await dialog.innerText(),/旧版流程图/);
    const search=dialog.getByRole('searchbox');
    await p.keyboard.press(mod+'+f');
    assert.ok(await search.evaluate(e=>e===document.activeElement));
    await search.fill('为什么预演里少了一个选项');
    await search.press('Enter');
    await dialog.locator('details[open]').waitFor();
    assert.equal(await dialog.locator('details').count(),12);
    await dialog.locator('details[open] button').click();
    await dialog.getByRole('heading',{name:'只选一次与解锁新选项'}).waitFor();
    await search.fill('备份');await shot('search');
    await search.fill('不会出现的测试字符xyz');
    await dialog.getByText('没有找到相关内容').waitFor();
    await search.press('Escape');
    await nav.getByText('示例剧本',{exact:false}).click();
    assert.equal(await dialog.locator('.hc-sample').count(),7);
    await shot('samples');
    await btn('关闭帮助中心').click();
    const first=p.locator('.manuscript textarea.body').first();
    await first.fill('尚未存盘的原稿');
    await p.keyboard.press('F1');
    await btn('打开副本 · 放学以后').click();
    await btn('取消').click();
    await btn('打开副本 · 放学以后').click();
    await btn('打开副本').click();
    await p.locator('.pathPill').getByText('放学以后').waitFor();
    await p.locator('.library .recovery').last().click();
    await btn('恢复为副本',p).first().click();
    await p.waitForFunction(()=>document.querySelector('.manuscript textarea.body')?.value==='尚未存盘的原稿');
    await p.setViewportSize({width:760,height:600});
    await btn('项目',p.locator('.top')).click();await btn('帮助中心',p.locator('.top')).click();
    await nav.locator('.hc-chapter').nth(2).click();await photo.evaluate(img=>img.decode());await shot('small');
    assert.ok(await dialog.locator('.hc-content').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await p.keyboard.press('Escape');
    for(const title of ['放学以后','今晚的星空','第几次来这里','聊点什么','遗失的钥匙','广播结束之前','天台上的纸飞机']){
      await p.keyboard.press('F1');await nav.getByText('示例剧本').click();
      await btn('打开副本 · '+title).click();
      if(await dialog.locator('.hc-confirm').count())await btn('打开副本').click();
      await p.locator('.pathPill').getByText(title,{exact:true}).waitFor();
      await btn('预演',p.locator('.top')).click();
      await p.locator('.rehearsal').waitFor();await p.keyboard.press('Escape');
    }
    assert.deepEqual(errors,[]);
    console.log('Offline help passed: 22 articles, 10 screenshots, 3 diagrams, 12 FAQs, 7 rehearsals, draft recovery and narrow windows.');
  }catch(e){
    fs.mkdirSync('.cache/help',{recursive:true});
    await p.screenshot({path:'.cache/help/failure.png'});
    console.error(errors, (await p.locator('body').innerText()).slice(0,440));throw e
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
