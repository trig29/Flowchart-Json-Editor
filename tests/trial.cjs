// Run the packaged build with fresh Windows profiles. Only native pickers are stubbed.
const { _electron } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'Plot M5 '));
const exe = process.argv[2] ? path.resolve(process.argv[2]) : path.join(dir, 'PlotEditor', 'PlotEditor.exe');
if (!process.argv[2]) {
  execFileSync('tar', ['-xf', 'release/m5/PlotEditor-M5-win-x64.zip', '-C', dir]);
  assert.ok(fs.existsSync(path.join(dir, 'PlotEditor', '天台改稿.plot.json')));
}
const shared = path.join(dir, '天台第五次交谈.plot.json');
const copy = path.join(dir, '开发者修订版.plot.json');
const errors = [];
const button = (loc, name) => loc.getByRole('button', { name, exact: true });
async function run(profile, task, source = shared) {
  const user = path.join(dir, profile);
  fs.mkdirSync(user);
  const env = { ...process.env, APPDATA: user, LOCALAPPDATA: user };
  for (const key of Object.keys(env))
    if (/^path$|^node_|^python|^godot|^electron_run_as_node/i.test(key)) delete env[key];
  env.Path = process.env.SystemRoot + '\\System32';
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
    page.setDefaultTimeout(5500);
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
      { dir, shared: source, save: profile === '编剧' ? shared : copy }
    );
    assert.ok(packaged);
    await page.locator('.top').waitFor();
    assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 0);
    await task(page);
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
async function writer(p) {
  const tool = (name) => button(p.locator('.tools'), name);
  await p.getByLabel('剧本名称').fill('天台第五次交谈');
  await tool('批量粘贴').click();
  await p
    .locator('.import-text')
    .fill('何云销：想过离开吗？\n演出：这里章桐转身看向何云销\n章桐：为什么突然问这个？');
  await button(p, '插入 3 行').click();
  await p.locator('.script-row textarea:focus').waitFor();
  await tool('选择').click();
  const options = p.locator('.option textarea');
  await options.first().fill('我只是好奇。');
  await options.last().fill('我想听听你的想法。');
  const exits = p.locator('.exit-config');
  await button(exits.first(), '对白').click();
  await p.locator('article.passage').nth(1).locator('textarea:focus').waitFor();
  await p.keyboard.insertText('风太大了。');
  await tool('结束').click();
  await p.locator('article.end').waitFor();
  await button(p.locator('.outline'), '选择').click();
  await button(exits.last(), '对白').click();
  await p.locator('article.passage').last().locator('textarea:focus').waitFor();
  await p.keyboard.insertText('等风停了再说吧。');
  await exits.locator('select').selectOption({ label: '4 · 结束' });
  await tool('预演').click();
  await p.locator('.rehearsal').waitFor();
  await p.getByTitle('退出预演').click();
  await p.getByTitle('更多导出与恢复').click();
  await button(p, '导出游戏文件').click();
  await p.getByText('导出前检查').waitFor();
  await button(p, '返回编辑').click();
  await button(p, '导出可编辑流程图').click();
  await p.getByText(/已导出副本/).waitFor();
}
async function developer(p) {
  await button(p, '导入副本').click();
  await p.getByText('开发者修订版.plot.json', { exact: true }).waitFor();
  await p.getByLabel('地图 ID').fill('roof');
  await p.getByLabel('事件 ID').fill('roof_talk_5');
  const rows = p.locator('article.passage').first().locator('.script-row');
  await rows.first().locator('textarea').fill('你有没有想过离开这里？');
  await p.keyboard.press('Enter');
  await rows.nth(1).locator('textarea:focus').waitFor();
  await p.keyboard.insertText('……');
  await rows.nth(1).locator('.actor').fill('章桐');
  await button(p.locator('.outline'), '选择').click();
  await p.getByTitle('上移选项').last().click();
  await button(p.locator('.top'), '保存').click();
  await button(p.locator('.tools'), '预演').click();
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
  await panel.getByRole('checkbox').check();
  await click('下一句');
  await click('下一句');
  await panel.getByText('为什么突然问这个？', { exact: true }).waitFor();
  await p.getByTitle('退出预演').click();
  await p.getByTitle('更多导出与恢复').click();
  await button(p, '导出游戏文件').click();
  await button(p, 'roof_talk_5.gd').click();
  await p.screenshot({ path: '.cache/delivery.png' });
  await p
    .locator('.code-view')
    .getByText(/TODO 演出/)
    .click();
  await rows.nth(2).locator('textarea:focus').waitFor();
  await p.getByTitle('更多导出与恢复').click();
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
  await p.getByTitle('更多导出与恢复').click();
  await button(p, '导出完整交付包').click();
  await button(p, '保存交付包').click();
  await p.locator('.success').waitFor();
  const unzip = (entry) =>
    execFileSync('tar', ['-xOf', path.join(dir, 'roof_talk_5.zip'), entry], { encoding: 'utf8' });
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
  const topicSource = process.argv[2]
    ? path.resolve('tests/fixtures/天台话题.plot.json')
    : path.join(dir, 'PlotEditor', '天台话题.plot.json');
  await run(
    '多图验证',
    async (p) => {
      await button(p.locator('.top'), '打开').click();
      await p.getByText('天台话题.plot.json', { exact: true }).waitFor();
      await button(p.locator('.tools'), '预演').click();
      const panel = p.locator('.rehearsal');
      await button(panel, '下一句').click();
      assert.equal(await panel.locator('.preview-option').count(), 3);
      await p.getByTitle('退出预演').click();
      await p.getByTitle('更多导出与恢复').click();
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
  const example = process.argv[2]
    ? path.resolve('tests/fixtures/走廊回声.plot.json')
    : path.join(dir, 'PlotEditor', '走廊回声.plot.json');
  const manuscript = path.join(dir, '修订走廊.plot.json');
  fs.copyFileSync(example, manuscript);
  await run(
    '剧本编辑',
    async (p) => {
      await button(p.locator('.top'), '打开').click();
      await p.getByText('修订走廊.plot.json', { exact: true }).waitFor();
      await button(p.locator('.tools'), '剧本').click();
      await p.locator('.manuscript textarea.body').first().fill('楼道里还有谁？');
      await button(p.locator('.top'), '保存').click();
      await p.getByTitle('更多导出与恢复').click();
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
  console.log(
    'Packaged app: script editing, timed dialogue, multi-key export, four clean profiles, one source, revision, preview, both paths, source links, JSON/GD and ZIP OK'
  );
  fs.rmSync(dir, { recursive: true, force: true });
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
