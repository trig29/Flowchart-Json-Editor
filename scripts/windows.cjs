const fs = require('node:fs');
const path = require('node:path');
const { Data, NtExecutable, NtExecutableResource, Resource } = require('resedit');
const { build, version, description } = require('../package.json');

// The Electron installed by npm is only usable on the matching host and CPU.
// Otherwise let builder download the locked target or use an extracted offline runtime.
const { electronDist, ...base } = build;
const native = process.platform === 'win32' && process.arch === 'x64';
const icon = 'build/windows.ico';
module.exports = {
  ...base,
  directories: { ...base.directories, output: 'release/windows' },
  electronDist: process.env.PLOT_WINDOWS_DIST || (native ? electronDist : undefined),
  win: { ...base.win, icon },
  nsis: { ...base.nsis, packElevateHelper: false },
  // Set the bundled app's own Windows resources without launching Wine on macOS.
  afterPack({ appOutDir }) {
    const name = build.productName + '.exe';
    const file = path.join(appOutDir, name);
    const binary = fs.readFileSync(file);
    if (binary.readUInt16LE(binary.readUInt32LE(0x3c) + 4) !== 0x8664) {
      throw Error('Windows x64 packaging requires an x64 Electron runtime');
    }
    const exe = NtExecutable.from(binary);
    const resources = NtExecutableResource.from(exe);
    const icons = Data.IconFile.from(fs.readFileSync(icon)).icons.map(item => item.data);
    const [group] = Resource.IconGroupEntry.fromEntries(resources.entries);
    Resource.IconGroupEntry.replaceIconsForResource(resources.entries, group.id, group.lang, icons);
    const [info] = Resource.VersionInfo.fromEntries(resources.entries);
    const numeric = version.split('-')[0];
    info.setFileVersion(numeric);
    info.setProductVersion(numeric);
    for (const language of info.getAllLanguagesForStringValues()) {
      info.setStringValues(language, {
        CompanyName: 'PlotEditor', ProductName: build.productName, FileDescription: description,
        FileVersion: version, ProductVersion: version, OriginalFilename: name, InternalName: name,
      });
    }
    info.outputToResourceEntries(resources.entries);
    resources.outputResource(exe);
    fs.writeFileSync(file, Buffer.from(exe.generate()));
  },
};
