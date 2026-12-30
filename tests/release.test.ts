import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readFile, mkdir, writeFile, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { path7za } from '7zip-bin';
import { backupProject } from '../electron/backup';
import { readV2 } from '../src/domain/document';
import { compile } from '../src/compiler';
import { advance } from '../src/compiler/execute';
import { generate } from '../src/exporters/godot';

test('教学稿两条分支在落点汇合，生成文件与随包范例一致', async () => {
  const base = 'docs/教学剧本/';
  const c = readV2(JSON.parse(await readFile(base + 'source/plot_lesson.plot.json', 'utf8')));
  const result = compile(c);
  assert.ok(result.canExport);
  const p = result.program!;
  const first = advance(p);
  const stage = advance(p, first);
  assert.equal(stage.step?.kind, 'stage');
  const question = advance(p, advance(p, stage));
  assert.equal(question.step?.kind, 'choice');
  for (const [answer, expected] of [
    [1, '满分？那更该让它飞一次。'],
    [2, '趁风还没停。'],
  ] as const) {
    const reply = advance(p, question, answer);
    assert.ok(reply.step?.kind === 'dialogue' && reply.step.text === expected);
    const final = advance(p, reply);
    assert.ok(final.step?.kind === 'dialogue' && final.step.text === '纸飞机绕了半圈，落在两人脚边。');
    assert.equal(advance(p, final).step, undefined);
  }
  const { json, gd } = generate(result);
  for (const file of [json, gd]) {
    assert.equal(file.content, (await readFile(base + 'game/' + file.name, 'utf8')).replace(/\r\n/g, '\n'));
    assert.doesNotMatch(file.content, /只随源稿交付|两条分支在这里汇合，风声只播放一次/);
  }
  assert.match(gd.content, /play_dialogue\(0\)[\s\S]+TODO 演出：.*\[S001\][\s\S]+continue_dialogue\(\)/);
});

test('项目备份不会相互覆盖，解压中文路径及上一版后可继续打开', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), '编剧 归档 '));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const chapter = join(folder, '第一 章');
  await mkdir(chapter);
  const name = '初稿.plot.json';
  const original = await readFile('docs/教学剧本/source/plot_lesson.plot.json', 'utf8');
  const changed = original.replace('数学卷子', '物理卷子');
  await writeFile(join(chapter, name), original);
  await writeFile(join(chapter, name + '.bak'), original);
  const now = new Date();
  const first = backupProject(folder, now);
  await assert.rejects(backupProject(folder, now), /正在备份/);
  await assert.rejects(backupProject(folder, now), /正在备份/);
  const old = await first;
  await writeFile(join(chapter, name), changed);
  const next = await backupProject(folder, now);
  assert.notEqual(old, next);
  for (const [i, zip] of [old, next].entries()) {
    const dest = join(folder, '恢复 ' + i);
    await mkdir(dest);
    execFileSync(path7za, ['x', '-y', zip, '-o' + dest], { windowsHide: true });
    assert.deepEqual(await readdir(dest), ['第一 章']);
    const file = join(dest, '第一 章', name);
    const data = await readFile(file, 'utf8');
    assert.equal(data, i ? changed : original);
    assert.equal(await readFile(file + '.bak', 'utf8'), original);
    assert.ok(compile(readV2(JSON.parse(data))).canExport);
  }
  assert.equal((await readdir(join(folder, 'backups'))).length, 2);
});
