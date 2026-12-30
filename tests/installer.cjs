// Verify the actual NSIS payload without making any changes to the current Windows installation.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { version } = require('../package.json');

const windows = process.platform === 'win32';
const zipTool = process.env.SEVEN_ZIP || (windows && path.join(process.env.ProgramFiles, '7-Zip', '7z.exe'));
const base = path.resolve('release/windows', 'PlotEditor-' + version + '-win-x64');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), '安装包检查 离线 '));
const target = path.join(dir, '应用 程序');
const archive = base + '-Setup.exe';
function unpack(...args) {
  execFileSync(zipTool, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] });
}
try {
  if (zipTool) {
    unpack('e', '-y', archive, '$PLUGINSDIR\\app-64.7z', '-o' + dir);
    unpack('x', '-y', path.join(dir, 'app-64.7z'), '-o' + target);
  } else {
    // macOS bsdtar can read the embedded 7z archive directly.
    fs.mkdirSync(target);
    execFileSync('tar', ['-xf', archive, '-C', target]);
  }
  const portable = path.join(dir, 'PlotEditor');
  execFileSync(require('7zip-bin').path7za, ['x', '-y', base + '.zip', '-o' + dir], { windowsHide: true });
  function compare(relative = '') {
    const folder = path.join(portable, relative);
    const names = fs.readdirSync(folder).sort();
    assert.deepEqual(fs.readdirSync(path.join(target, relative)).sort(), names, 'Directory differs: ' + relative);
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
  console.log('NSIS payload matches every portable file.');
  const binary = fs.readFileSync(path.join(target, 'PlotEditor.exe'));
  const pe = binary.readUInt32LE(0x3c);
  assert.equal(binary.readUInt32LE(pe), 0x4550);
  assert.equal(binary.readUInt16LE(pe+4), 0x8664);
  const { NtExecutable, NtExecutableResource, Resource } = require('resedit');
  const { entries } = NtExecutableResource.from(NtExecutable.from(binary));
  const [info] = Resource.VersionInfo.fromEntries(entries);
  const values = info.getStringValues(info.getAvailableLanguages()[0]);
  assert.equal(values.ProductVersion, version);
  assert.equal(values.ProductName, 'PlotEditor');
  assert.ok(Resource.IconGroupEntry.fromEntries(entries)[0].icons.length >= 4);
  const asar = require('@electron/asar');
  const bundle = path.join(target, 'resources', 'app.asar');
  const integrity = entries.find(e => e.type === 'INTEGRITY' && e.id === 'ELECTRONASAR');
  const hash = require('node:crypto').createHash('sha256').update(asar.getRawHeader(bundle).headerString).digest('hex');
  assert.equal(JSON.parse(Buffer.from(integrity.bin).toString())[0].value, hash);
  const files = asar.listPackage(bundle).map(name => name.split(path.sep).join('/'));
  assert.ok(files.includes('/dist/main.js') && files.includes('/dist/preload.js'));
  assert.ok(files.filter(f => f.startsWith('/dist-react/assets/') && f.endsWith('.png')).length >= 10);
  assert.equal(JSON.parse(asar.extractFile(bundle,'package.json')).version,version);
  console.log('Verified Windows x64 executable, version, icons, ASAR integrity and help screenshots.');
  if (windows) {
    execFileSync(process.execPath, ['tests/trial.cjs', path.join(target, 'PlotEditor.exe')], {
      stdio: 'inherit', windowsHide: true,
    });
  } else {
    // Exercise the packaged renderer without opening desktop windows on the builder.
    const extracted = path.join(dir,'renderer');
    for (const f of files.filter(f => /^\/dist(-react)?\/.*\.(js|html|css|png)$/.test(f))) {
      const out = path.join(extracted, f);
      fs.mkdirSync(path.dirname(out), {recursive:true});
      fs.writeFileSync(out, asar.extractFile(bundle, f.slice(1)));
    }
    for (const suite of ['tests/m10.cjs','tests/help.cjs']) {
      execFileSync(process.execPath,[suite,extracted],{stdio:'inherit',env:{...process.env,NODE_PATH:path.resolve('node_modules'),PLOT_WINDOWS_UI:'1'}});
    }
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 });
}
