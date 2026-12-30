import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';
import assert from 'node:assert/strict';

export async function studioUI(p: Page) {
  const button = (name: string) => p.getByRole('button', { name, exact: true });
  const click = (name: string) => button(name).click();
  async function open(name: string) {
    const path = name + '.plot.json',
      data = await readFile('tests/fixtures/' + path, 'utf8');
    await p.evaluate(
      ({ path, data }) => {
        const io = (window as any).io;
        io.open = path;
        io.files[path] = data;
        io.files['before.plot.json'] = data;
      },
      { path, data }
    );
    await p.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
    await click('打开');
    await p.locator('.pathPill').getByText(path, { exact: true }).waitFor();
  }
  await open('夜班电台');
  await click('剧本');
  const ms = p.locator('.manuscript'),
    rows = ms.locator('[data-node=q] textarea.body');
  assert.equal(await rows.count(), 74);
  assert.equal(await ms.locator('textarea.body').count(), 100);
  await ms.locator('.path-index').last().click();
  assert.equal(await ms.locator('[data-node=right] textarea.body').count(), 26);
  await rows.last().fill('频率定在九十七点三。');
  await rows.last().press('Enter');
  await p.keyboard.insertText('台标在闪。');
  await rows.first().fill('调频测试开始。');
  assert.ok(
    await p
      .locator('.drawing')
      .evaluate((el) => el instanceof HTMLElement && el.inert && getComputedStyle(el).opacity === '0')
  );
  await p.screenshot({ path: '.cache/manuscript.png' });
  await click('流程图');
  await p.locator('.drawing textarea:focus').waitFor();
  assert.equal(await p.locator('.drawing textarea:focus').inputValue(), '调频测试开始。');
  await click('预演');
  await p.locator('.rehearsal').getByText('调频测试开始。', { exact: true }).waitFor();
  await p.getByTitle('退出预演').click();
  await p.getByTitle('交付与导出').click();
  await click('导出游戏文件');
  for (const text of ['调频测试开始。', '频率定在九十七点三。', '台标在闪。'])
    await p.locator('.code-view').getByText(text, { exact: false }).waitFor();
  await click('返回编辑');
  await click('项目');
  await click('版本对比');
  await p.evaluate(() => {
    (window as any).io.open = 'before.plot.json';
  });
  await click('选择旧版源文件');
  await p.locator('.entry-link').filter({ hasText: '台标在闪' }).waitFor();
  assert.equal(await p.locator('.entry-link').filter({ hasText: '移动' }).count(), 0);
  await click('关闭');
  await p.keyboard.press('ControlOrMeta+f');
  await p.getByRole('searchbox').fill('九十七');
  await p.locator('.entry-link').click();
  await p.locator('.drawing textarea:focus').waitFor();
  assert.equal(await p.locator('.drawing textarea:focus').inputValue(), '频率定在九十七点三。');
  await click('项目');
  await click('小地图');
  await p.locator('.react-flow__minimap').waitFor();
  await open('走廊回声');
  const outline = p.locator('.outline');
  await outline.getByText('走廊的回声', { exact: true }).click();
  await outline.getByText('何云销的回应', { exact: true }).click({ modifiers: ['ControlOrMeta'] });
  await click('属性');
  await click('局部整理');
  await p.getByLabel('分组名称').fill('问答');
  await click('创建分组');
  await p.getByTitle('折叠分组').click();
  await p.locator('.collapsed-group button').click();
  await p.locator('.collapsed-group').waitFor({ state: 'detached' });
  await click('剧本');
  await rows.first().focus();
  await p.getByText(/^演出设置/).click();
  await p.getByLabel('句内演出 cue').fill('door');
  await p.getByLabel('单句时长（秒）').fill('0.6');
  await p.screenshot({ path: '.cache/direction.png' });
  await click('预演');
  const panel = p.locator('.rehearsal');
  await panel.getByText(/cue · door/).waitFor();
  await panel.getByText(/演出 · S012/).waitFor();
  assert.equal(await panel.locator('select, :scope > label input[type=checkbox]').count(), 0);
  await p.waitForTimeout(1800);
  assert.ok(await panel.locator('h3.stage').isVisible());
  await panel.getByRole('button', {name:'继续', exact:true}).click();
  await panel.getByText('这里有回声。', { exact: true }).waitFor();
  await p.getByTitle('退出预演').click();
  await p.getByTitle('交付与导出').click();
  await click('导出游戏文件');
  await p.locator('.handoff summary').click();
  await p.locator('.handoff').getByText('S012', { exact: true }).waitFor();
  assert.doesNotMatch(await p.locator('.handoff').innerText(), /核对走廊环境音淡出时间/);
  await click('hall_echo.gd');
  await p
    .locator('.code-view')
    .getByText(/continue_dialogue.*AUTOMATIC/)
    .waitFor();
  await click('返回编辑');
  await click('项目');
  await click('角色与物品');
  await click('添加物品');
  await p.getByPlaceholder('物品名称').last().fill('收音机');
  await click('保存到资料库');
  await click('应用到剧本');
  await click('项目');
  await click('角色与物品');
  await p.getByPlaceholder('角色名称').first().fill('小何');
  await click('从资料库合入');
  await p.getByText(/本稿 · 小何/).waitFor();
  await click('使用外部值');
  assert.equal(await p.getByPlaceholder('角色名称').first().inputValue(), '何云销');
  await click('应用到剧本');
  await p.keyboard.press('ControlOrMeta+s');
  await p.locator('.file-tabs').getByText('夜班电台', { exact: true }).click();
  await p.locator('.pathPill').getByText('夜班电台.plot.json').waitFor();
  await p.reload();
  await p.locator('.file-tabs').getByText('走廊回声', { exact: true }).waitFor();
  console.log(
    'M5: 74/126 lines, path changes, edits across views, preview/export, diff, search, timed cues, catalog and tab restoration passed'
  );
}
