const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const archiver = require('archiver');

async function pack() {
  const base = path.resolve('release/m5');
  const out = path.join(base, 'PlotEditor-M5-win-x64.zip');
  const archive = archiver('zip', { zlib: { level: 6 } });
  const done = pipeline(archive, fs.createWriteStream(out));
  archive.on('warning', (error) => archive.destroy(error));
  archive.directory(path.join(base, 'win-unpacked'), 'PlotEditor');
  archive.file('docs/试用说明.txt', { name: 'PlotEditor/试用说明.txt' });
  for (const title of ['天台改稿', '天台话题', '天台随身物品', '花园水壶', '夜班电台', '走廊回声'])
    archive.file('tests/fixtures/' + title + '.plot.json', { name: 'PlotEditor/' + title + '.plot.json' });
  await Promise.all([done, archive.finalize()]);
  console.log(out);
}
pack().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
