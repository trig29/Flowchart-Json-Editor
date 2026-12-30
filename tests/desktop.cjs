// Launch the built desktop app in isolation. Only file pickers are replaced.
const { app, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'plot-m1-'));
app.setPath('userData',dir);
const original = path.join(dir,'初稿.json');
const saved = path.join(dir,'已迁移.plot.json');
const copy = path.join(dir,'可编辑 副本.plot.json');
const legacy = fs.readFileSync(path.join(__dirname,'fixtures','direct.json'),'utf8');
fs.writeFileSync(original, legacy);
let target = saved;
let source = original;
dialog.showOpenDialog = async () => ({canceled:false,filePaths:[source]});
dialog.showSaveDialog = async () => ({canceled:false,filePath:target});
dialog.showMessageBoxSync = () => 1;
delete process.env.VITE_DEV_SERVER_URL;
const timeout = setTimeout(()=>{ console.error('Desktop test timed out'); app.exit(1); },45000);
app.once('browser-window-created', (_,window)=>{
  // Hidden windows still need animation frames for React Flow measurement and textarea focus.
  window.webContents.setBackgroundThrottling(false);
  window.hide();
  window.webContents.once('did-finish-load',async()=>{
    const run = script=>window.webContents.executeJavaScript(script,true);
    const until = async script=>{
      for(let i=0; i<90; ++i) {
        if(await run(script)) return;
        await new Promise(done=>setTimeout(done,50));
      }
      throw Error(script + ' failed: ' + await run('document.body.innerText.slice(0,350)'));
    };
    const click = async text=>{
      const el = '[...document.querySelectorAll("button")].find(b=>[...b.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join("").trim()===' + JSON.stringify(text) + ')';
      await until('!!'+el);
      await run(el+'.click()');
    };
    try {
      await click('文件');
      await click('打开');
      await click('确认迁移');
      await click('流程图');
      await until('!!document.querySelector("[data-node=q]")');
      await click('文件');
      await click('保存');
      await until('document.querySelector(".pathPill").innerText.includes("已迁移")');
      assert.equal(fs.readFileSync(original,'utf8'),legacy);
      const data = fs.readFileSync(saved,'utf8');
      assert.equal(JSON.parse(data).schemaVersion,2);
      target = copy;
      await click('交付');
      await click('导出可编辑副本');
      await until('document.body.innerText.includes("已导出副本")');
      assert.equal(fs.readFileSync(copy,'utf8'),data);
      await run('document.querySelector(".fabAddNode").click()');
      await until('document.querySelector(".save-state").innerText.includes("有修改")');
      await until('document.activeElement.matches("textarea")');
      await run('document.execCommand("insertText",false,"停留在输入框中自动保存")');
      await until('document.querySelector(".save-state").innerText.includes("已保存")');
      assert.ok(fs.readFileSync(saved,'utf8').includes('停留在输入框中自动保存'));
      assert.equal(fs.readFileSync(saved+'.bak','utf8'),data);
      assert.equal(fs.readFileSync(copy,'utf8'),data);
      source = saved+'.bak';
      await click('文件');
      await click('打开');
      await until('document.body.innerText.includes("原件受保护")');
      assert.equal(await run('document.querySelectorAll("[data-node]").length'),JSON.parse(data).graph.nodes.filter(n=>n.tag!=='option').length);
      for (const ext of ['docx','txt']) {
        target=path.join(dir,'剧本正文.'+ext);
        await click('交付');
        await click('导出文本剧本');
        await until('!!document.querySelector(".script-preview strong")');
        if(ext==='txt') await run('document.querySelectorAll(".script-export input[name=format]")[1].click()');
        await click(ext==='txt'?'导出 TXT':'导出 Word');
        await until('!!document.querySelector("dialog .success")');
        await click('完成');
        const bytes=fs.readFileSync(target);
        if(ext==='docx') assert.equal(bytes.subarray(0,2).toString(),'PK');
        else assert.match(bytes.toString(),/生成时间[\s\S]+请选择/);
      }
      for (const ext of ['svg','png']) {
        target=path.join(dir,'审阅图.'+ext);
        await run('document.querySelector("[title=交付与导出]").click()');
        await click('导出 '+ext.toUpperCase());
        for(let i=0;i<80 && (!fs.existsSync(target)||!fs.statSync(target).size);i++)
          await new Promise(done=>setTimeout(done,50));
        const image=fs.readFileSync(target);
        if(ext==='svg') assert.match(image.toString(),/^<svg[\s\S]*<\/svg>$/);
        else assert.equal(image.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      }
      console.log('Desktop IPC, migrated copy, atomic autosave, .bak recovery and PNG/SVG writes passed');
      clearTimeout(timeout);
      app.exit(0);
    } catch(err) { console.error(err); app.exit(1); }
  });
});
require('../dist/main.js');
