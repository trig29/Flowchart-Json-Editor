import * as fs from 'fs/promises';
import * as path from 'path';
import { checkWindowsName } from './windows';
import { randomUUID } from 'crypto';

export function plotPath(file: string) {
  return file.replace(/(?:\.plot)?\.json$/i, '').replace(/\.plot$/i, '') + '.plot.json';
}

const key = (file: string) => path.resolve(file).toLowerCase();
const writers = new Set<string>();

export async function replace(file: string, text: string | Buffer) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temp, text, { encoding: 'utf8', flag: 'wx' });
    await fs.rename(temp, file);
  } finally {
    await fs.rm(temp, { force: true });
  }
}

export function validSource(data: string) {
  const obj = JSON.parse(data.replace(/^\uFEFF/, ''));
  return obj?.format === 'plot-editor' && obj.schemaVersion === 2 && !!obj.documentId && !!obj.graph && !!obj.layout;
}

export async function writePlot(file: string, data: string, options: {
  exclude?: string[]; createOnly?: boolean; expected?: string;
} = {}) {
  if (!/\.plot\.json$/i.test(file) || !validSource(data)) throw Error('只能写入 v2 流程图源文件');
  if (process.platform === 'win32') checkWindowsName(path.basename(file));
  const target = key(file);
  if (options.exclude?.some(f => key(f) === target)) throw Error('请选择一个与原件不同的文件名');
  if (writers.has(target)) throw Error('此文件正在保存，请稍后再试');
  writers.add(target);
  try {
    const previous = await fs.readFile(file, 'utf8').catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ENOENT') throw err;
      return undefined;
    });
    if (options.expected !== undefined && previous !== options.expected)
      throw Error('磁盘文件已变化，已停止自动保存。请另存副本。');
    if (previous !== undefined) {
      if (options.createOnly) throw Error('文件已存在，请更换名称');
      if (!validSource(previous)) throw Error('不能覆盖旧版、高版本或其他类型的文件');
      if (previous === data) return;
      await replace(file + '.bak', previous);
    }
    await replace(file, data);
  } finally {
    writers.delete(target);
  }
}
