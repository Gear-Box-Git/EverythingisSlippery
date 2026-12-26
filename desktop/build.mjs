/** Makes the Windows exe and zip from dist/. Run it with `npm run build:windows`. Works on Linux, macOS and Windows. */
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { Platform, build } from 'electron-builder';
import { build as pack } from 'vite';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
await pack({ configFile: 'desktop/vite.config.ts' });
cpSync('dist', 'dist-desktop/game', { recursive: true });
cpSync('desktop/preload.cjs', 'dist-desktop/preload.cjs');
writeFileSync(
  'dist-desktop/package.json',
  JSON.stringify({ name: 'everything-is-slippery', productName: 'Everything Is Slippery', description: 'Everything Is Slippery', author: 'Everything Is Slippery', version, type: 'module', main: 'main.js' }),
);

const files = await build({
  targets: Platform.WINDOWS.createTarget(['portable', 'zip']),
  publish: 'never',
  config: {
    appId: 'game.slippery.desktop',
    productName: 'Everything Is Slippery',
    electronVersion: JSON.parse(readFileSync('node_modules/electron/package.json', 'utf8')).version,
    directories: { app: 'dist-desktop', output: 'release', buildResources: 'desktop' },
    electronLanguages: ['en-US', 'en-GB'],
    npmRebuild: false,
    win: { icon: 'desktop/icon.png', artifactName: 'EverythingIsSlippery-${version}.${ext}' },
    // Always unpack to the same place, or Windows Firewall would ask again at every start.
    portable: { unpackDirName: 'EverythingIsSlippery', artifactName: 'EverythingIsSlippery-${version}.${ext}' },
  },
});
console.log(files.join('\n'));
