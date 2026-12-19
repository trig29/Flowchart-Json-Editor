const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const archiver = require('archiver');

async function pack() {
  const base = path.resolve('release/m3');
  const out = path.join(base, 'PlotEditor-M3-win-x64.zip');
  const archive = archiver('zip', { zlib: { level: 6 } });
  const done = pipeline(archive, fs.createWriteStream(out));
  archive.on('warning', (error) => archive.destroy(error));
  archive.directory(path.join(base, 'win-unpacked'), 'PlotEditor');
  archive.file('docs/试用说明.txt', { name: 'PlotEditor/试用说明.txt' });
  archive.file('tests/fixtures/天台改稿.plot.json', { name: 'PlotEditor/天台改稿.plot.json' });
  await Promise.all([done, archive.finalize()]);
  console.log(out);
}
pack().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
