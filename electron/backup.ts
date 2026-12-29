import { constants, createWriteStream, promises as fs } from 'node:fs';
import { join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import archiver from 'archiver';

const running = new Set<string>();

export async function backupProject(folder: string, date = new Date()) {
  if (!folder) throw Error('请选择要备份的文件夹');
  const key = resolve(folder).toLowerCase();
  if (running.has(key)) throw Error('当前文件夹正在备份');
  running.add(key);
  try {
    if (!(await fs.stat(folder)).isDirectory()) throw Error('无法找到项目目录');
    const target = join(folder, 'backups');
    await fs.mkdir(target, { recursive: true });
    const temp = await fs.mkdtemp(join(target, '.writing-'));
    const file = join(temp, 'project.zip');
    try {
      const archive = archiver('zip', { zlib: { level: 9 } });
      const done = pipeline(archive, createWriteStream(file, { flags: 'wx' }));
      archive.on('warning', error => archive.destroy(error));
      archive.glob('**/*.{json,json.bak}', {
        cwd: folder, dot: true, follow: false, nocase: true,
        ignore: ['**/backups/**', '**/node_modules/**', 'dist/**', 'dist-react/**', 'release/**', '**/.git/**'],
      });
      await Promise.all([done, archive.finalize()]);
      const stamp = date.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-') + 'Z';
      for (let n = 1; ; n++) {
        const name = join(target, 'backup-' + stamp + (n === 1 ? '' : ' (' + n + ')') + '.zip');
        try {
          await fs.copyFile(file, name, constants.COPYFILE_EXCL);
          return name;
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
        }
      }
    } finally {
      await fs.rm(temp, { recursive: true, force: true });
    }
  } finally {
    running.delete(key);
  }
}
