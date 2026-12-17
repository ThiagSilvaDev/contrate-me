import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import esbuild from 'esbuild';

/**
 * Builds one unpacked extension per browser:
 *   dist/chrome/   Chromium browsers (background.service_worker)
 *   dist/firefox/  Firefox (background.scripts)
 * Pass `--dev` to skip minification and emit inline source maps.
 */

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');
const isDev = process.argv.includes('--dev');

const TARGETS = {
  chrome: (base) => {
    const manifest = {
      ...base,
      background: { service_worker: 'background.js', type: 'module' }
    };
    // Chromium warns about the Gecko-only key.
    delete manifest.browser_specific_settings;
    return manifest;
  },
  firefox: (base) => ({
    ...base,
    background: { scripts: ['background.js'], type: 'module' }
  })
};

const ENTRIES = [
  { entry: 'src/background.ts', outfile: 'background.js', format: 'esm' },
  { entry: 'src/popup/popup.ts', outfile: 'popup.js', format: 'esm' },
  {
    entry: 'src/extract-page.ts',
    outfile: 'extract-page.js',
    // `scripting.executeScript({ files })` returns the value of the script's last expression.
    format: 'iife',
    globalName: '__contrateMeExtract',
    footer: { js: '__contrateMeExtract.extractedJob;' }
  }
];

rmSync(distDir, { recursive: true, force: true });

const baseManifest = JSON.parse(readFileSync(path.join(publicDir, 'manifest.json'), 'utf8'));
const [primaryTarget, ...otherTargets] = Object.keys(TARGETS);
const primaryDir = path.join(distDir, primaryTarget);
mkdirSync(primaryDir, { recursive: true });
cpSync(publicDir, primaryDir, { recursive: true });

// The bundles do not depend on the browser, so build them once and copy them.
await Promise.all(
  ENTRIES.map(({ entry, outfile, ...options }) =>
    esbuild.build({
      entryPoints: [path.join(rootDir, entry)],
      outfile: path.join(primaryDir, outfile),
      bundle: true,
      target: 'chrome120',
      platform: 'browser',
      minify: !isDev,
      sourcemap: isDev ? 'inline' : false,
      legalComments: 'none',
      ...options
    })
  )
);

for (const target of otherTargets) {
  cpSync(primaryDir, path.join(distDir, target), { recursive: true });
}
for (const [target, toManifest] of Object.entries(TARGETS)) {
  writeFileSync(
    path.join(distDir, target, 'manifest.json'),
    `${JSON.stringify(toManifest(baseManifest), null, 2)}\n`
  );
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`;
console.log(`Extension built (${isDev ? 'development' : 'production'}):`);
for (const { outfile } of ENTRIES) {
  const file = path.join(primaryDir, outfile);
  const size = statSync(file).size;
  const gzip = gzipSync(readFileSync(file)).length;
  console.log(`  ${outfile.padEnd(18)} ${kb(size).padStart(9)}  (gzip ${kb(gzip)})`);
}
console.log(
  `Output: ${Object.keys(TARGETS)
    .map((t) => `dist/${t}/`)
    .join(', ')}`
);
