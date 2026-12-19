import * as fs from 'fs/promises';
import { createWriteStream, constants } from 'fs';
import { join } from 'path';
import { pipeline } from 'stream/promises';
import archiver from 'archiver';

export interface Delivery {
  map: string;
  event: string;
  json: string;
  script: string;
  source?: string;
}
function verify(data: Delivery) {
  const { map, event, json, script, source } = data;
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
  if (
    typeof map !== 'string' ||
    typeof event !== 'string' ||
    !/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/.test(map) ||
    !/^[a-z][a-z0-9_]*$/.test(event) ||
    reserved.test(map) ||
    reserved.test(event)
  )
    throw Error('地图或事件文件名无效');
  const parsed = JSON.parse(json);
  if (
    !Object.keys(parsed).length ||
    Object.entries(parsed).some(
      ([key, blocks]) =>
        !/^[a-z][a-z0-9_]*$/.test(key) ||
        !Array.isArray(blocks) ||
        !blocks.length ||
        blocks.some((b) => !Array.isArray(b) || !b.length)
    ) ||
    !script.startsWith('extends EventBase\n')
  )
    throw Error('游戏导出内容无效');
  if (source !== undefined) {
    const doc = JSON.parse(source);
    if (
      doc.format !== 'plot-editor' ||
      doc.schemaVersion !== 2 ||
      doc.event.map !== map ||
      doc.event.name !== event
    )
      throw Error('源文件和游戏文件不属于同一事件');
  }
}

async function zip(file: string, data: Delivery) {
  const archive = archiver('zip', { zlib: { level: 9 } });
  const done = pipeline(archive, createWriteStream(file, { flags: 'wx' }));
  archive.on('warning', (e) => archive.destroy(e));
  archive.append(data.source!, { name: 'source/' + data.event + '.plot.json' });
  archive.append(data.json, { name: 'game/' + data.map + '.json' });
  archive.append(data.script, { name: 'game/' + data.event + '.gd' });
  await Promise.all([done, archive.finalize()]);
}

// Stage both writes beside the destination. Publish the complete folder in one rename.
// ZIP files are copied exclusively so even a simultaneous export cannot replace a file.
export async function deliver(
  parent: string,
  data: Delivery,
  write = async (file: string, text: string) => {
    await fs.writeFile(file, text, { flag: 'wx', encoding: 'utf8' });
  }
) {
  verify(data);
  const bundle = data.source !== undefined;
  const temp = await fs.mkdtemp(join(parent, '.plot-delivery-'));
  let published = false;
  try {
    const archive = join(temp, 'delivery.zip');
    if (bundle) await zip(archive, data);
    else {
      for (const [file, text] of [
        [data.map + '.json', data.json],
        [data.event + '.gd', data.script],
      ]) {
        const path = join(temp, file);
        await write(path, text);
        if ((await fs.readFile(path, 'utf8')) !== text) throw Error('文件写入不完整 · ' + file);
      }
    }
    for (let i = 1; i <= 9999; i++) {
      const path = join(parent, data.event + (i === 1 ? '' : ' (' + i + ')') + (bundle ? '.zip' : ''));
      try {
        await fs.lstat(path);
        continue;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      }
      try {
        if (bundle) await fs.copyFile(archive, path, constants.COPYFILE_EXCL);
        else {
          await fs.rename(temp, path);
          published = true;
        }
        return path;
      } catch (e) {
        if (!['EEXIST', 'ENOTEMPTY'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e;
      }
    }
    throw Error('同名版本过多，请更换输出目录');
  } finally {
    if (!published) await fs.rm(temp, { recursive: true, force: true });
  }
}
