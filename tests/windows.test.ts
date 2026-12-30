import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkWindowsName, windowsSuggestion } from '../electron/windows';
import { fileKey, inTree, joinFile } from '../src/domain/filePath';

test('Windows 名称保留字、扩展名、尾部空格和中文路径', () => {
  for (const name of ['CON', 'PRN.json', 'nul.plot.json', 'aux .txt', 'COM1', 'Lpt9.svg', 'a:b', '稿件?', '..', '新建.', '1 ', 'a/b', 'x\\y'])
    assert.throws(() => checkWindowsName(name), /Windows/);
  for (const name of ['第一 章', 'CON测试.plot.json', 'com10', 'LPT.1', 'Nulled.png']) checkWindowsName(name);
  const folder = 'D:\\编剧 资料';
  assert.equal(windowsSuggestion('NUL.plot.json', folder), 'D:\\编剧 资料\\_NUL.plot.json');
  assert.equal(windowsSuggestion('C:/中文/test?.png',folder), 'C:\\中文\\test_.png');
  assert.equal(windowsSuggestion('a'.repeat(300) + '.plot.json',folder), folder+'\\'+'a'.repeat(160)+'.plot.json');
  assert.equal(windowsSuggestion('\\\\server\\共享\\第一幕.plot.json',folder),'\\\\server\\共享\\第一幕.plot.json');
});

test('Windows 同一文件与父目录识别兼容盘符大小写、混合分隔符及 UNC',()=>{
  assert.equal(fileKey('D:\\Work\\天台.plot.json'),fileKey('d:/work/天台.PLOT.JSON'));
  assert.ok(inTree('D:\\WORK\\天台.plot.json','d:/work'));
  assert.ok(!inTree('D:\\WORK2\\天台.plot.json','d:/work'));
  assert.ok(inTree('\\\\Server\\共享\\hello.plot.json','\\\\server\\共享'));
  assert.notEqual(fileKey('/Users/A'),fileKey('/Users/a'));
  assert.equal(joinFile('C:\\','故事.plot.json'),'C:\\故事.plot.json');
  assert.equal(joinFile('\\\\主机\\共享','a'),'\\\\主机\\共享\\a');
  assert.equal(joinFile('/','稿件'),'/稿件');
});
