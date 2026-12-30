import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import type { Page } from 'playwright-core';

export async function logicUI(p: Page) {
  const click = async (name: string) => p.getByRole('button', { name, exact: true }).click();
  const tool = async (name: string) => p.locator(name === '预演' ? '.top' : '.tools').getByRole('button', { name, exact: true }).click();
  async function open(name: string) {
    const raw = await readFile('tests/fixtures/' + name + '.plot.json', 'utf8');
    await p.evaluate(
      ({ raw, name }) => {
        const io = (window as any).io;
        io.open = name + '.plot.json';
        io.files[io.open] = raw;
      },
      { raw, name }
    );
    await p.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await p.locator('.top').getByRole('button', { name: '打开', exact: true }).click();
    await p.getByText(name + '.plot.json', { exact: true }).waitFor();
  }
  await open('天台话题');
  await tool('预演');
  const panel = p.locator('.rehearsal');
  const next = () => click('下一句');
  await next();
  assert.equal(await panel.locator('.preview-option').count(), 3);
  await panel.getByText('变量与模拟背包').click();
  for (const label of ['声音', '鹅', '钢琴', '成人']) {
    await panel.locator('.preview-option').filter({ hasText: label }).click();
    await next();
    assert.equal(await panel.locator('.preview-option').filter({ hasText: label }).count(), 0);
  }
  await panel.locator('.preview-option').filter({ hasText: '结束交谈' }).waitFor();
  assert.equal(await panel.locator('.sim b').first().textContent(), '4');
  await p.screenshot({ path: '.cache/topics.png' });
  await click('上一步');
  await click('上一步');
  assert.equal(await panel.locator('.sim b').first().textContent(), '3');
  assert.equal(await panel.locator('.preview-option').filter({ hasText: '结束交谈' }).count(), 0);
  await p.getByTitle('退出预演').click();
  await p.getByLabel('切换对白图').selectOption('topics');
  await p.locator('.option textarea').nth(2).focus();
  await click('属性');
  await p.locator('.branch-logic summary').nth(2).click();
  await p.locator('details[open] .once input').waitFor();
  assert.ok(await p.locator('details[open] .once input').isChecked());
  await click('从此节点预演');
  await panel.getByText('请选择').waitFor();
  await p.getByTitle('退出预演').click();
  await open('花园水壶');
  await tool('预演');
  await next();
  await panel.getByText('没带水壶。', { exact: true }).waitFor();
  await panel.getByText('变量与模拟背包').click();
  await panel.locator('.sim input[type=checkbox]').check();
  await click('应用模拟值并重演');
  await next();
  await panel.getByText('出示其他物品').click();
  await panel.getByText('拿错了。', { exact: true }).waitFor();
  await click('上一步');
  await panel.getByText('出示目标物品').click();
  await panel.getByText('正是这个。', { exact: true }).waitFor();
  await p.getByTitle('退出预演').click();
  await open('天台随身物品');
  await click('项目');
  await click('变量与对白图');
  await p.locator('.variable').first().getByLabel('值').selectOption('true');
  await p.screenshot({ path: '.cache/logic-settings.png' });
  await click('应用设置');
  await tool('预演');
  await next();
  await panel.getByText('拿出书。', { exact: true }).waitFor();
  await next();
  await panel.getByText('吹了一会儿风。', { exact: true }).waitFor();
  await p.getByTitle('退出预演').click();
  await p.getByTitle('交付与导出').click();
  await click('导出 Word 文档');
  await p.getByLabel('全部分支',{exact:true}).check();
  assert.match(await p.locator('.script-preview').innerText(), /拿出书。/);
  await click('取消');
  await p.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await p.locator('.top').getByRole('button', { name: '新建' }).click();
  await click('项目');
  await click('变量与对白图');
  await p.getByLabel('新变量名').fill('交谈次数');
  await click('添加变量');
  await click('添加对白图');
  await p.getByLabel('对白键').last().fill('chapter_2');
  await click('应用设置');
  await tool('更多节点');
  await tool('状态');
  await click('属性');
  await click('添加动作');
  await p.getByLabel('切换对白图').selectOption('main');
  await tool('选择');
  await p.locator('.branch-logic summary').first().click();
  await p.locator('details[open] .once input').check();
  const active = p.locator('details[open]');
  await active.getByText('添加条件').click();
  await active.getByLabel('比较').selectOption('>=');
  await active.getByLabel('值').fill('4');
  await active.getByText('选择后动作').click();
  await p.screenshot({ path: '.cache/logic-editor.png' });
  await p.evaluate(() => {
    (window as any).io.save = 'ui-test.plot.json';
  });
  await p.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await click('另存为');
  await p.waitForFunction(() => !!(window as any).io.files['ui-test.plot.json']);
  const result = await p.evaluate(() => JSON.parse((window as any).io.files['ui-test.plot.json']));
  const o = result.graph.nodes.find((n: any) => n.once);
  assert.equal(o.when.terms[0].value, 4);
  assert.equal(o.actions[0].op, 'add');
  assert.equal(result.graphs[0].key, 'chapter_2');
  const action = result.graph.nodes.find((n: any) => n.tag === 'action');
  assert.equal(action.graphId, result.graphs[0].id);
  assert.equal(action.actions[0].ref, result.variables[0].id);
  console.log(
    'M4: interactive topic unlock, back, node start, item outcomes, multi-graph Word preview, settings and editing passed'
  );
}
