const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { extraFiles, ...build } = require('../package.json').build;

// Keep the same offline material as Windows, inside the app's resources.
module.exports = {
  ...build,
  extraResources: extraFiles,
  mac: {
    icon: 'build/mac-icon.png',
    category: 'public.app-category.productivity',
    artifactName: 'PlotEditor-${version}-mac-${arch}.${ext}',
    identity: null,
  },
  afterPack({ appOutDir }) {
    // Renaming Electron invalidates its original signature. Sign local builds
    // ad hoc without looking for a developer certificate in the keychain.
    const app = path.join(appOutDir, build.productName + '.app');
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
  },
};
