import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';

export async function actorInput(page: Page) {
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await page.locator('.top').getByRole('button',{name:'文件',exact:true}).click();
  await click('新建');
  await page.getByTitle('属性',{exact:true}).click();
  await page.locator('.fabAddNode').click();
  for (const [i,text] of ['第一句','第二句','风停了。'].entries()) {
    const row=page.locator('.drawing .script-row').nth(i);
    await row.locator('textarea:focus').waitFor();
    await row.locator('.actor').fill(['章桐','何云销',''][i]);
    await row.locator('textarea').fill(text);
    if(i<2) await page.keyboard.press('Enter');
  }
  const field = page.locator('.drawing .actor').last();
  const inspector = page.getByPlaceholder('留空为旁白');
  const list = page.getByRole('listbox', { name: '角色候选' });
  const ime = await page.context().newCDPSession(page);
  const compose = (text: string) => ime.send('Input.imeSetComposition', {
    text, selectionStart: text.length, selectionEnd: text.length,
  });
  try {
    await field.click();
    assert.deepEqual(await list.getByRole('option').allTextContents(), ['何云销', '章桐']);
    for (const text of ['z', 'zhang', '章']) {
      await compose(text);
      assert.equal(await field.inputValue(), text);
      assert.equal(await inspector.inputValue(), '');
      assert.equal(await list.count(), 0);
    }
    await field.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
    assert.ok(await field.evaluate(el => el === document.activeElement));
    await ime.send('Input.insertText', { text: '章' });
    assert.equal(await inspector.inputValue(), '章');
    assert.deepEqual(await list.getByRole('option').allTextContents(), ['章桐']);
    await field.press('ArrowDown');
    await field.press('Enter');
    await page.locator('.drawing textarea:focus').waitFor();
    assert.equal(await field.inputValue(), '章桐');
    assert.equal(await list.count(), 0);

    await inspector.fill('');
    await compose('quxiao');
    await compose('');
    assert.equal(await inspector.inputValue(), '');
    assert.equal(await list.count(), 0);
    await compose('he');
    assert.equal(await field.inputValue(), '');
    assert.equal(await list.count(), 0);
    await ime.send('Input.insertText', { text: '何' });
    await list.getByText('何云销', { exact: true }).click();
    assert.equal(await field.inputValue(), '何云销');
    assert.equal(await list.count(), 0);

    await click('剧本');
    await page.locator('.manuscript textarea:focus').waitFor();
    const script = page.locator('.manuscript .actor').last();
    await script.fill('');
    await compose('zhang');
    assert.equal(await list.count(), 0);
    assert.equal(await inspector.inputValue(), '');
    await ime.send('Input.insertText', { text: '章' });
    await list.waitFor();
    await script.press('Escape');
    assert.equal(await list.count(), 0);
    assert.equal(await script.inputValue(), '章');
    await script.fill('新角色');
    assert.equal(await list.count(), 0);
    await script.press('Tab');
    assert.equal(await inspector.inputValue(), '新角色');
    await click('流程图');
    assert.equal(await field.inputValue(), '新角色');
    console.log('Actor IME, committed suggestions, keyboard/mouse choice and free text passed in all three views');
  } finally {
    await ime.detach();
  }
}
