import { strict as assert } from 'node:assert';
import type { Page } from 'playwright-core';

export async function writing(page: Page) {
  const top = (name: string) => page.locator('.top').getByRole('button', { name, exact: true });
  const tool = (name: string) => page.locator('.tools').getByRole('button', { name, exact: true });
  const rows = page.locator('.script-row:not(.option)');
  const cards = page.locator('article.passage');
  const snapshot = async () => JSON.parse(await page.evaluate(() => (window as any).io.files['剧本.plot.json']));
  await page.evaluate(() => {
    const w = window as any;
    w.io.save = '剧本.plot.json';
    w.io.open = w.io.save;
    w.electronAPI.exportImage = async (data: string, format: string) => {
      w.io[format] = data;
      return { success: true };
    };
  });
  await top('文件').click();
  await top('新建').click();
  await page.getByRole('button', { name: '添加首段对白' }).click();
  const first = rows.first();
  await first.locator('textarea:focus').waitFor();
  await first.locator('.actor').fill('章桐');
  await page.keyboard.press('Tab');
  assert.equal(await first.locator('textarea:focus').count(), 1);
  await first.locator('textarea').dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  assert.equal(await rows.count(), 1);
  await page.keyboard.insertText('待撤销');
  await page.keyboard.press('ControlOrMeta+z');
  assert.equal(await first.locator('textarea').inputValue(), '');
  await first.locator('textarea').fill('第1句');
  for (let i = 2; i <= 20; i++) {
    await page.keyboard.press('Enter');
    await rows
      .nth(i - 1)
      .locator('textarea:focus')
      .waitFor();
    await page.keyboard.insertText('第' + i + '句');
  }
  assert.equal(await rows.count(), 20);
  assert.equal(await cards.count(), 1);
  assert.equal(await rows.last().locator('.actor').inputValue(), '章桐');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.insertText('换行');
  assert.equal(await rows.last().locator('textarea').inputValue(), '第20句\n换行');
  const addRow=async(kind:string, text:string, actor='')=>{
    await cards.last().locator('.row-actions').getByRole('button',{name:kind,exact:true}).click();
    await rows.last().locator('textarea:focus').waitFor();
    if(kind==='对白') await rows.last().locator('.actor').fill(actor);
    await rows.last().locator('textarea').fill(text);
  };
  await addRow('对白','看这里。','何云销');
  await addRow('演出','转身');
  await addRow('备注','稍作停顿');
  await addRow('备注','待改');
  await addRow('对白','风起了。');
  assert.equal(await rows.count(),25);
  await rows.nth(21).locator('textarea').focus();
  await top('属性').click();
  await page.locator('.fields').getByText('从此行拆分').click();
  await cards.nth(1).waitFor();
  assert.equal(await rows.count(), 25);
  await cards.nth(1).locator('textarea:focus').waitFor();
  await page.locator('.outline button').filter({ hasText: '第1句' }).click();
  await page.getByRole('button', { name: '合并下一段' }).click();
  assert.equal(await cards.count(), 1);
  await tool('选择').click();
  const opts = page.locator('.option textarea');
  await opts.nth(0).fill('留下');
  await opts.nth(1).fill('离开');
  await page.locator('[title=上移选项]').last().click();
  assert.equal(await opts.first().inputValue(), '离开');
  assert.equal(await page.locator('.exit-config select').first().inputValue(),'');
  await page.locator('.exit-config select').last().selectOption({ index: 1 });
  const pane = page.locator('.react-flow__pane');
  const p = (await pane.boundingBox())!;
  await page.mouse.move(p.x + 84, p.y + 85);
  await page.mouse.down();
  await page.mouse.move(p.x + 142, p.y + 126, { steps: 8 });
  await page.mouse.up();
  await top('文件').click();
  await top('另存为').click();
  await page.waitForFunction(() => !!(window as any).io.files['剧本.plot.json']);
  const before = await snapshot();
  const passage = before.graph.nodes.find((n: any) => n.tag === 'passage');
  const choice = before.graph.nodes.find((n: any) => n.tag === 'choiceFlag');
  const [exit, back] = choice.optionOrder;
  assert.ok(!before.graph.edges.some((e: any) => e.sourceNodeId === exit));
  assert.ok(before.graph.edges.some((e: any) => e.sourceNodeId === back && e.targetNodeId === passage.id));
  assert.equal(passage.rows[21].stageId, 'S001');
  assert.equal(passage.rows[22].kind, 'comment');
  assert.equal(passage.rows[23].kind, 'comment');
  await top('文件').click();
  await top('新建').click();
  await top('文件').click();
  await top('打开').click();
  await opts.nth(1).waitFor();
  assert.equal(await rows.count(), 25);
  assert.equal(await opts.first().inputValue(), '离开');
  assert.equal(await rows.nth(21).locator('textarea').inputValue(), '转身');
  await page.getByTitle('交付与导出').click();
  await page.getByText('导出 SVG').click();
  await page.waitForFunction(() => (window as any).io.svg?.includes('转身'));
  await page.getByTitle('交付与导出').click();
  await page.getByText('导出 PNG').click();
  await page.waitForFunction(() => (window as any).io.png?.startsWith('data:image/png;base64,'));
  const valid = await page.evaluate(async () => {
    const { svg, png } = (window as any).io;
    if (/稍作停顿|待改/.test(svg)) return false;
    const img = new Image();
    img.src = png;
    await img.decode();
    return (
      img.width > 200 &&
      img.height > 500 &&
      !new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')
    );
  });
  assert.ok(valid);
  await page.locator('.status button').click();
  await page.locator('.issue').first().click();
  await top('文件').click();
  await top('新建').click();
  await tool('对白段').click();
  await first.locator('textarea:focus').waitFor();
  await first.locator('.actor').fill('何云销');
  await first.locator('textarea').fill('你有没有想过离开这里？');
  await addRow('对白','……','章桐');
  await addRow('演出','章桐转身看向何云销。');
  await addRow('对白','为什么突然问这个？','章桐');
  await tool('选择').click();
  await opts.first().fill('我只是好奇。');
  await opts.last().fill('我想听听你的想法。');
  await page.getByTitle('适应画布').click();
  await page.waitForTimeout(350);
  await page.screenshot({ path: '.cache/dialogue.png' });
  await cards.first().locator('header').click();
  await page.locator('article.choiceFlag header').click({ modifiers: ['ControlOrMeta'] });
  await top('属性').click();
  await page.getByText('已选择 2 个节点').waitFor();
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await cards.nth(1).waitFor();
  assert.equal(await opts.count(), 4);
  await page.keyboard.press('ControlOrMeta+z');
  assert.equal(await opts.count(), 2);
  await rows.nth(2).locator('.grip').dragTo(rows.nth(1),{targetPosition:{x:40,y:5}});
  assert.equal(await rows.nth(1).locator('textarea').inputValue(), '章桐转身看向何云销。');
  await page.keyboard.press('ControlOrMeta+z');
  assert.equal(await rows.nth(2).locator('textarea').inputValue(), '章桐转身看向何云销。');
  const optionRows = page.locator('.script-row.option');
  await optionRows.first().locator('.grip').dragTo(optionRows.last(),{targetPosition:{x:40,y:35}});
  assert.equal(await opts.first().inputValue(), '我想听听你的想法。');
  await page.keyboard.press('ControlOrMeta+z');
  await page.locator('.edge-insert').last().click();
  await cards.nth(1).waitFor();
  await page.getByTitle('适应画布').click();
  await page.waitForTimeout(300);
  const port = optionRows.first().locator('.react-flow__handle');
  const target = cards.first().locator('.react-flow__handle-top');
  await port.dragTo(target);
  await page.locator('.edge-insert').nth(3).waitFor();
  await cards.first().locator('header').click();
  await page.getByText('跳入来源 · 2').waitFor();
  await page.locator('.fields button').filter({ hasText: '我只是好奇。' }).click();
  await optionRows.first().locator('textarea:focus').waitFor();
  await top('文件').click();
  await top('新建').click();
  await tool('对白段').click();
  await first.locator('textarea:focus').waitFor();
  await page.keyboard.press('/');
  await page.getByRole('menuitem', { name: '设为演出', exact: true }).click();
  await first.locator('textarea:focus').waitFor();
  await page.keyboard.insertText('推开门。');
  await page.keyboard.press('Enter');
  await rows.last().locator('textarea:focus').waitFor();
  await page.keyboard.insertText('章桐：你来了。\n【旁白】风停了。');
  assert.equal(await rows.count(),2);
  assert.equal(await rows.last().locator('textarea').inputValue(),'章桐：你来了。\n【旁白】风停了。');
  assert.equal(await first.locator('textarea').inputValue(), '推开门。');
  await page.getByTitle('折叠', { exact: true }).click();
  await page.getByTitle('展开', { exact: true }).click();
  assert.equal(await rows.count(), 2);
  console.log(
    'M2: 20 consecutive lines, paste and undo, split, merge, ports, reassignment, reopen, PNG/SVG, diagnostics and insertion passed'
  );
}
