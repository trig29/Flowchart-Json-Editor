// Run the packaged build with fresh user profiles. Only native pickers are stubbed.
const { _electron } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { path7za } = require('7zip-bin');
const { version } = require('../package.json');
fs.mkdirSync('.cache', { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), '剧情编辑器 离线 '));
const mac = process.platform === 'darwin';
const exe = process.argv[2] ? path.resolve(process.argv[2]) : mac
  ? path.join(dir, 'PlotEditor.app', 'Contents', 'MacOS', 'PlotEditor')
  : path.join(dir, 'PlotEditor', 'PlotEditor.exe');
if (!process.argv[2]) {
  const suffix = mac ? 'mac-' + process.arch : 'win-x64';
  const zip = (mac ? 'release/m6/' : 'release/windows/') + 'PlotEditor-' + version + '-' + suffix + '.zip';
  if (mac) execFileSync('ditto', ['-x', '-k', zip, dir]);
  else execFileSync(path7za, ['x', '-y', zip, '-o' + dir], { windowsHide: true });
}
const contents = path.dirname(path.dirname(exe));
if (mac) execFileSync('codesign', ['--verify', '--deep', '--strict', path.dirname(contents)]);
const base = mac ? path.join(contents, 'Resources') : path.dirname(exe);
const sample = (name) => path.join(base, '样例', name + '.plot.json');
for (const name of ['天台改稿', '天台话题', '天台随身物品', '花园水壶', '夜班电台', '走廊回声'])
  assert.ok(fs.existsSync(sample(name)));
for (const name of ['编剧快速上手', '开发者接收与合入', '迁移与恢复'])
  assert.ok(fs.statSync(path.join(base, '使用指南', name + '.txt')).size > 300);
const shared = path.join(dir, '天台第五次交谈.plot.json');
const copy = path.join(dir, '开发者修订版.plot.json');
const errors = [];
const button = (loc, name) => loc.getByRole('button', { name, exact: true });
async function run(profile, task, source = shared, save = profile === '编剧' ? shared : copy) {
  const user = path.join(dir, profile);
  fs.mkdirSync(user);
  const env = { ...process.env, APPDATA: user, LOCALAPPDATA: user };
  for (const key of Object.keys(env))
    if (/^path$|^node_|^python|^godot|^electron_run_as_node/i.test(key)) delete env[key];
  if (mac) env.PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
  else env.Path = process.env.SystemRoot + '\\System32';
  const app = await _electron.launch({
    executablePath: exe,
    cwd: user,
    args: ['--user-data-dir=' + user],
    env,
    timeout: 18000,
  });
  let page;
  try {
    page = await app.firstWindow({ timeout: 10000 });
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => {
      if (d.type() !== 'beforeunload') void d.accept();
    });
    const packaged = await app.evaluate(
      ({ app, dialog }, p) => {
        dialog.showOpenDialog = async (_, options) => ({
          canceled: false,
          filePaths: [options.properties.includes('openDirectory') ? p.dir : p.shared],
        });
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: p.save });
        dialog.showMessageBoxSync = () => 1;
        return app.isPackaged;
      },
      { dir, shared: source, save }
    );
    assert.ok(packaged);
    if (!mac) {
      const menu = await app.evaluate(({Menu}) => Menu.getApplicationMenu().items.map(item=>item.label));
      assert.ok(menu.some(label=>label.startsWith('文件')) && menu.some(label=>label.startsWith('帮助')));
      assert.match(await page.locator('.save-state').getAttribute('title'), /Ctrl\+S/);
    }
    await page.locator('.top').waitFor();
    assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 0);
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('External request ' + r.url());
    });
    await page.context().setOffline(true);
    await page.reload();
    await page.locator('.top').waitFor();
    assert.equal(await page.evaluate(() => navigator.onLine), false);
    assert.equal(new URL(page.url()).protocol, 'file:');
    await task(page, app);
    assert.deepEqual(errors, []);
  } catch (e) {
    if (page) {
      await page.screenshot({ path: '.cache/trial-error.png' });
      console.error(errors, (await page.locator('body').innerText()).slice(0, 510));
    }
    throw e;
  } finally {
    await app.close();
  }
}
// Hosted Windows desktops may start below the breakpoint for two sidebars.
async function selectChoice(p) {
  if (!await p.locator('.outline').isVisible()) await p.getByTitle('大纲与文件').click();
  await button(p.locator('.outline'), '选择').click();
}
async function writer(p) {
  const tool = (name) => button(p.locator(name === '预演' ? '.top' : '.tools'), name);
  await button(p.locator('.top'),'流程图').click();
  await button(p.locator('.top'),'属性').click();
  await p.getByLabel('剧本名称').fill('天台第五次交谈');
  await tool('对白段').click();
  const passage=p.locator('.story-card.passage');
  await passage.locator('textarea:focus').waitFor();
  await passage.locator('.actor').fill('何云销');
  await passage.locator('textarea').fill('想过离开吗？');
  await button(passage.locator('.row-actions'),'演出').click();
  await passage.locator('textarea:focus').waitFor();
  await p.keyboard.insertText('这里章桐转身看向何云销');
  await button(passage.locator('.row-actions'),'对白').click();
  await passage.locator('textarea:focus').waitFor();
  await passage.locator('.actor').last().fill('章桐');
  await passage.locator('textarea').last().fill('为什么突然问这个？');
  await tool('选择').click();
  const options = p.locator('.option textarea');
  await options.first().fill('我只是好奇。');
  await options.last().fill('我想听听你的想法。');
  const exits = p.locator('.exit-config');
  await button(exits.first(), '对白').click();
  await p.locator('article.passage').nth(1).locator('textarea:focus').waitFor();
  await p.keyboard.insertText('风太大了。');
  await selectChoice(p);
  if (!await p.locator('.inspector').isVisible()) await p.getByTitle('属性', {exact:true}).click();
  await button(exits.last(), '对白').click();
  await p.locator('article.passage').last().locator('textarea:focus').waitFor();
  await p.keyboard.insertText('等风停了再说吧。');
  await tool('预演').click();
  await p.locator('.rehearsal').waitFor();
  await p.getByTitle('退出预演').click();
  await p.getByTitle('交付与导出').click();
  await button(p, '导出游戏文件').click();
  await p.getByText('导出前检查').waitFor();
  await button(p, '返回编辑').click();
  await p.getByTitle('交付与导出').click();
  await button(p, '导出可编辑副本').click();
  await p.getByText(/已导出副本/).waitFor();
}
async function developer(p) {
  await button(p.locator('.top'),'文件').click();
  await button(p, '打开为副本').click();
  await p.getByText('开发者修订版.plot.json', { exact: true }).waitFor();
  await button(p.locator('.top'),'流程图').click();
  await button(p.locator('.top'),'属性').click();
  await p.getByLabel('地图 ID').fill('roof');
  await p.getByLabel('事件 ID').fill('roof_talk_5');
  const rows = p.locator('article.passage').first().locator('.script-row');
  await rows.first().locator('textarea').fill('你有没有想过离开这里？');
  await p.keyboard.press('Enter');
  await rows.nth(1).locator('textarea:focus').waitFor();
  await p.keyboard.insertText('……');
  await rows.nth(1).locator('.actor').fill('章桐');
  await selectChoice(p);
  await p.getByTitle('上移选项').last().click();
  await p.keyboard.press('ControlOrMeta+s');
  await button(p.locator('.top'), '预演').click();
  const panel = p.locator('.rehearsal');
  const click = async (name) => button(panel, name).click();
  await click('下一句');
  await click('下一句');
  await panel.getByText('这里章桐转身看向何云销', { exact: true }).waitFor();
  await p.locator('.story-card.active .stage.current').waitFor();
  await p.screenshot({ path: '.cache/rehearsal.png' });
  await click('继续');
  await click('下一句');
  await panel.locator('.preview-option').first().click();
  await panel.getByText('等风停了再说吧。', { exact: true }).waitFor();
  await click('上一步');
  await panel.locator('.preview-option').last().click();
  await panel.getByText('风太大了。', { exact: true }).waitFor();
  await click('下一句');
  await panel.getByText('剧情结束', { exact: true }).waitFor();
  await panel.getByTitle('重新开始').click();
  await click('下一句');
  await click('下一句');
  await panel.locator('h3.stage').waitFor();
  await click('继续');
  await panel.getByText('为什么突然问这个？', { exact: true }).waitFor();
  await p.getByTitle('退出预演').click();
  await p.getByTitle('交付与导出').click();
  await button(p, '导出游戏文件').click();
  await button(p, 'roof_talk_5.gd').click();
  await p.screenshot({ path: '.cache/delivery.png' });
  await p
    .locator('.code-view')
    .getByText(/TODO 演出/)
    .click();
  await rows.nth(2).locator('textarea:focus').waitFor();
  await p.getByTitle('交付与导出').click();
  await button(p, '导出游戏文件').click();
  await button(p, '保存游戏文件').click();
  await p.locator('.success').waitFor();
  const saved = path.join(dir, 'roof_talk_5');
  const script = fs.readFileSync(path.join(saved, 'roof_talk_5.gd'), 'utf8');
  const json = fs.readFileSync(path.join(saved, 'roof.json'), 'utf8');
  assert.match(script, /TODO 演出：这里章桐转身看向何云销 \[S001\]/);
  assert.deepEqual(
    JSON.parse(json).roof_talk_5[0][4].choices.map((b) => b.id),
    [2, 1]
  );
  const handwritten = path.join(saved, 'roof_talk_5.gd');
  fs.appendFileSync(handwritten, '# 手工补写的演出');
  await button(p, '保存游戏文件').click();
  await p.locator('.success').filter({ hasText: '(2)' }).waitFor();
  assert.ok(fs.readFileSync(handwritten, 'utf8').endsWith('# 手工补写的演出'));
  assert.equal(fs.readFileSync(path.join(dir, 'roof_talk_5 (2)', 'roof_talk_5.gd'), 'utf8'), script);
  await button(p, '返回编辑').click();
  await p.getByTitle('交付与导出').click();
  await button(p, '导出完整交付包').click();
  await button(p, '保存交付包').click();
  await p.locator('.success').waitFor();
  const unzip = (entry) =>
    execFileSync(path7za, ['x', '-so', path.join(dir, 'roof_talk_5.zip'), entry], { encoding: 'utf8', windowsHide: true });
  assert.equal(unzip('game/roof.json'), json);
  assert.equal(unzip('game/roof_talk_5.gd'), script);
  assert.deepEqual(
    JSON.parse(unzip('source/roof_talk_5.plot.json')).graph,
    JSON.parse(fs.readFileSync(copy, 'utf8')).graph
  );
}
(async () => {
  await run('编剧', writer);
  const raw = fs.readFileSync(shared, 'utf8');
  assert.equal(JSON.parse(raw).event.name, '');
  await run('开发者', developer);
  assert.equal(fs.readFileSync(shared, 'utf8'), raw);
  const topicSource = sample('天台话题');
  await run(
    '多图验证',
    async (p) => {
      await p.keyboard.press('ControlOrMeta+o');
      await p.getByText('天台话题.plot.json', { exact: true }).waitFor();
      await button(p.locator('.top'), '预演').click();
      const panel = p.locator('.rehearsal');
      await button(panel, '下一句').click();
      assert.equal(await panel.locator('.preview-option').count(), 3);
      await p.getByTitle('退出预演').click();
      await p.getByTitle('交付与导出').click();
      await button(p, '导出游戏文件').click();
      await button(p, '保存游戏文件').click();
      await p.locator('.success').waitFor();
      const event = path.join(dir, 'roof_talk_2');
      assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(event, 'roof.json'), 'utf8'))), [
        'roof_talk_2_intro',
        'roof_talk_2_content',
      ]);
      assert.match(fs.readFileSync(path.join(event, 'roof_talk_2.gd'), 'utf8'), /set_choice_judges/);
    },
    topicSource
  );
  const example = sample('走廊回声');
  const manuscript = path.join(dir, '修订走廊.plot.json');
  fs.copyFileSync(example, manuscript);
  await run(
    '剧本编辑',
    async (p) => {
      await p.keyboard.press('ControlOrMeta+o');
      await p.getByText('修订走廊.plot.json', { exact: true }).waitFor();
      await button(p.locator('.top'), '剧本').click();
      await p.locator('.manuscript textarea.body').first().fill('楼道里还有谁？');
      await p.keyboard.press('ControlOrMeta+s');
      await p.getByTitle('交付与导出').click();
      await button(p, '导出游戏文件').click();
      await button(p, '保存游戏文件').click();
      await p.locator('.success').waitFor();
      const folder = path.join(dir, 'hall_echo');
      const data = JSON.parse(fs.readFileSync(path.join(folder, 'roof.json'), 'utf8'));
      assert.equal(data.hall_echo[0][0].line, '楼道里还有谁？');
      assert.equal(data.hall_echo[0][0].cue, 'sound');
      assert.match(
        fs.readFileSync(path.join(folder, 'hall_echo.gd'), 'utf8'),
        /continue_dialogue\(false, DialogueModule.PlaybackMode.AUTOMATIC\)/
      );
      assert.match(fs.readFileSync(manuscript, 'utf8'), /楼道里还有谁/);
    },
    manuscript
  );
  const practice = path.join(dir, '练习 副本.plot.json');
  await run(
    '教学 演练',
    async (p) => {
      await p.keyboard.press('F1');
      await p.locator('dialog').getByText(new RegExp(version)).waitFor();
      await button(p, '开发者合入').click();
      await p
        .locator('.help-center')
        .getByText(/Event Creator/)
        .waitFor();
      await button(p, '迁移与恢复').click();
      await p.locator('.help-center').getByText('旧版流程图', { exact: true }).waitFor();
      await button(p, '打开教学副本').click();
      await p.getByText('天台上的纸飞机', { exact: true }).waitFor();
      await p.keyboard.press('ControlOrMeta+s');
      await p.getByText('练习 副本.plot.json', { exact: true }).waitFor();
      const lesson = path.join(base, '教学剧本');
      // The bundled lesson predates automatic endings. Only its leaf end card is retired.
      const original = JSON.parse(fs.readFileSync(path.join(lesson, 'source', 'plot_lesson.plot.json'), 'utf8')).graph;
      const retired = new Set(original.nodes.filter(n => n.tag === 'end').map(n => n.id));
      assert.deepEqual(JSON.parse(fs.readFileSync(practice, 'utf8')).graph, {
        ...original,
        nodes: original.nodes.filter(n => !retired.has(n.id)),
        edges: original.edges.filter(e => !retired.has(e.targetNodeId)),
      });
      await p.getByTitle('交付与导出').click();
      await button(p, '导出游戏文件').click();
      await button(p, '保存游戏文件').click();
      await p.locator('.success').waitFor();
      for (const name of ['roof.json', 'plot_lesson.gd']) {
        const fromDisk = (folder) => fs.readFileSync(path.join(folder, name), 'utf8').replace(/\r\n/g, '\n');
        assert.equal(fromDisk(path.join(dir, 'plot_lesson')), fromDisk(path.join(lesson, 'game')));
      }
    },
    shared,
    practice
  );
  const old = path.join(dir, '旧图 1.1.json'),
    saved = path.join(dir, '迁移 副本.plot.json');
  const legacy = fs.readFileSync('tests/fixtures/legacy.json', 'utf8');
  fs.writeFileSync(old, legacy);
  await run(
    '迁移 恢复',
    async (p, app) => {
      const top = (name) => p.keyboard.press(name==='打开'?'ControlOrMeta+o':'ControlOrMeta+s');
      await p.keyboard.press('ControlOrMeta+o');
      await p.locator('dialog input[type=checkbox]').first().check();
      await button(p, '确认迁移').click();
      if (mac) {
        await button(p.locator('.top'),'文件').click();
        assert.equal(await button(p.locator('.top'), '另存为').getAttribute('title'), '⇧⌘S');
        await p.keyboard.press('Escape');
        await app.evaluate(({ Menu }) => {
          const fileMenu = Menu.getApplicationMenu().items.find(item => item.label === '文件');
          const saveAs = fileMenu.submenu.items.find(item => item.accelerator === 'CmdOrCtrl+Shift+S');
          saveAs.click();
        });
      } else await top('保存');
      await p.getByText('迁移 副本.plot.json', { exact: true }).waitFor();
      const initial = fs.readFileSync(saved, 'utf8');
      assert.ok(JSON.parse(initial).graph.nodes.some((n) => n.stageId));
      await button(p.locator('.top'),'流程图').click();
      await p.locator('.fabAddNode').click();
      await p.locator('textarea:focus').waitFor();
      await p.keyboard.insertText('这是修改后的内容');
      await top('保存');
      await p.locator('.save-state').filter({hasText:'已保存'}).waitFor();
      const bak = saved + '.bak';
      assert.equal(fs.readFileSync(bak, 'utf8'), initial);
      const recovered = path.join(dir, '已恢复 副本.plot.json');
      await app.evaluate(
        ({ dialog }, files) => {
          dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [files.bak] });
          dialog.showSaveDialog = async () => ({ canceled: false, filePath: files.recovered });
        },
        { bak, recovered }
      );
      await top('打开');
      await p.getByText(/原件受保护/).waitFor();
      await top('保存');
      await p.getByText('已恢复 副本.plot.json', { exact: true }).waitFor();
      assert.deepEqual(JSON.parse(fs.readFileSync(recovered, 'utf8')).graph, JSON.parse(initial).graph);
      assert.equal(fs.readFileSync(old, 'utf8'), legacy);
      assert.match(fs.readFileSync(saved, 'utf8'), /这是修改后的内容/);
    },
    old,
    saved
  );
  console.log(
    'Packaged app: offline renderer, tutorial, migration, backup recovery, script editing, timed dialogue, multi-key export, six clean profiles, one source, revision, preview, both paths, source links, JSON/GD and ZIP OK'
  );
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
