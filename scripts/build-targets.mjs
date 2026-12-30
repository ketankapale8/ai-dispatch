import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(process.cwd());
const distEdge = resolve(root, 'dist');
const distFirefox = resolve(root, 'dist-firefox');

// Ensure manifest.firefox.json does not linger inside the Chromium/Edge bundle.
const extraManifestInEdge = resolve(distEdge, 'manifest.firefox.json');
if (existsSync(extraManifestInEdge)) {
  rmSync(extraManifestInEdge, { force: true });
}

// Mirror the compiled bundle for Firefox and swap in the Gecko MV3 manifest.
rmSync(distFirefox, { recursive: true, force: true });
mkdirSync(distFirefox, { recursive: true });
cpSync(distEdge, distFirefox, { recursive: true });
cpSync(
  resolve(root, 'public', 'manifest.firefox.json'),
  resolve(distFirefox, 'manifest.json')
);

console.log('✓ Built Chromium/Edge bundle -> dist/');
console.log('✓ Built Firefox bundle       -> dist-firefox/');
