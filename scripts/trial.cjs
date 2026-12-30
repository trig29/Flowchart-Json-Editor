const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const archiver = require('archiver');

async function pack() {
  const base = path.resolve('release/windows');
  const out = path.join(base, 'PlotEditor-'+require('../package.json').version+'-win-x64.zip');
  const archive = archiver('zip', { zlib: { level: 6 } });
  const done = pipeline(archive, fs.createWriteStream(out));
  archive.on('warning', (error) => archive.destroy(error));
  archive.directory(path.join(base, 'win-unpacked'), 'PlotEditor');
  await Promise.all([done, archive.finalize()]);
  console.log(out);
}
pack().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
