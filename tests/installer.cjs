// Verify the actual NSIS payload without making any changes to the current Windows installation.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { version } = require('../package.json');

const zipTool = process.env.SEVEN_ZIP || path.join(process.env.ProgramFiles, '7-Zip', '7z.exe');
const base = path.resolve('release/m6', 'PlotEditor-' + version + '-win-x64');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), '安装包检查 离线 '));
const target = path.join(dir, '应用 程序');
const archive = base + '-Setup.exe';
function unpack(...args) {
  execFileSync(zipTool, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
}
try {
  unpack('e', '-y', archive, '$PLUGINSDIR\\app-64.7z', '-o' + dir);
  unpack('x', '-y', path.join(dir, 'app-64.7z'), '-o' + target);
  const portable = path.join(dir, 'PlotEditor');
  execFileSync('tar', ['-xf', base + '.zip', '-C', dir], { windowsHide: true });
  function compare(relative = '') {
    const folder = path.join(portable, relative);
    const names = fs.readdirSync(folder);
    assert.deepEqual(fs.readdirSync(path.join(target, relative)), names, 'Directory differs: ' + relative);
    for (const name of names) {
      const file = path.join(relative, name);
      if (fs.statSync(path.join(portable, file)).isDirectory()) compare(file);
      else
        assert.ok(
          fs.readFileSync(path.join(portable, file)).equals(fs.readFileSync(path.join(target, file))),
          'Payload differs: ' + file
        );
    }
  }
  compare();
  console.log('NSIS payload matches every portable file. Launching extracted app.');
  execFileSync(process.execPath, ['tests/trial.cjs', path.join(target, 'PlotEditor.exe')], {
    stdio: 'inherit',
    windowsHide: true,
  });
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 });
}
