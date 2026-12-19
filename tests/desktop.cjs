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
const timeout = setTimeout(()=>{ console.error('Desktop test timed out'); app.exit(1); },20000);
app.once('browser-window-created', (_,window)=>{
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
      const el = '[...document.querySelectorAll("button")].find(b=>b.innerText.trim()===' + JSON.stringify(text) + ')';
      await until('!!'+el);
      await run(el+'.click()');
    };
    try {
      await click('打开');
      await click('确认迁移');
      await until('!!document.querySelector("[data-node=q]")');
      await click('保存');
      await until('document.querySelector(".pathPill").innerText.includes("已迁移")');
      assert.equal(fs.readFileSync(original,'utf8'),legacy);
      const data = fs.readFileSync(saved,'utf8');
      assert.equal(JSON.parse(data).schemaVersion,2);
      target = copy;
      await click('导出可编辑流程图');
      await until('document.body.innerText.includes("已导出副本")');
      assert.equal(fs.readFileSync(copy,'utf8'),data);
      await run('document.querySelector(".fabAddNode").click()');
      await until('document.querySelector(".pathPill").innerText.startsWith("●")');
      await until('!document.querySelector(".pathPill").innerText.startsWith("●")');
      assert.equal(fs.readFileSync(saved+'.bak','utf8'),data);
      assert.equal(fs.readFileSync(copy,'utf8'),data);
      source = saved+'.bak';
      await click('打开');
      await until('document.body.innerText.includes("原件受保护")');
      assert.equal(await run('document.querySelectorAll("[data-node]").length'),JSON.parse(data).graph.nodes.length);
      console.log('Desktop IPC, migrated copy, atomic autosave and .bak recovery passed');
      clearTimeout(timeout);
      app.exit(0);
    } catch(err) { console.error(err); app.exit(1); }
  });
});
require('../dist/main.js');
