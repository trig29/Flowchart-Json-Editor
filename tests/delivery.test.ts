import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { path7za } from '7zip-bin';
import { deliver } from '../electron/delivery';
import { compile } from '../src/compiler';
import { readV2 } from '../src/domain/document';
import { generate } from '../src/exporters/godot';

test('双文件失败回滚，同名手写内容保留，ZIP 三个文件属于同一份快照', async () => {
  const parent = await mkdtemp(join(tmpdir(), '剧本 交付-'));
  try {
    const source = await readFile('tests/fixtures/天台改稿.plot.json', 'utf8');
    const { json, gd } = generate(compile(readV2(JSON.parse(source))));
    const data = { map: 'roof', event: 'roof_talk_5', json: json.content, script: gd.content };
    const first = await deliver(parent, data);
    const manual = join(first, gd.name);
    await writeFile(manual, '手写演出');
    await assert.rejects(
      deliver(parent, data, async (file, text) => {
        if (file.endsWith('.gd')) throw Error('模拟磁盘故障');
        await writeFile(file, text);
      }),
      /模拟磁盘故障/
    );
    await assert.rejects(deliver(parent, { ...data, map: '../outside' }));
    await assert.rejects(deliver(parent, { ...data, source: '{}' }));
    assert.deepEqual(await readdir(parent), ['roof_talk_5']);
    const second = await deliver(parent, data);
    assert.equal(await readFile(manual, 'utf8'), '手写演出');
    assert.equal(await readFile(join(second, gd.name), 'utf8'), gd.content);
    assert.equal(await readFile(join(second, json.name), 'utf8'), json.content);
    const zip = await deliver(parent, { ...data, source });
    const unzip = (entry: string) => execFileSync(path7za, ['x', '-so', zip, entry], { encoding: 'utf8', windowsHide: true });
    assert.equal(unzip('source/roof_talk_5.plot.json'), source);
    assert.equal(unzip('game/' + gd.name), gd.content);
    assert.equal(unzip('game/' + json.name), json.content);
    assert.notEqual(await deliver(parent, { ...data, source }), zip);
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
