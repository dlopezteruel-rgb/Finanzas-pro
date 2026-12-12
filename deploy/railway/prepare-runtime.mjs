import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { isBuiltin } from 'node:module';
import path from 'node:path';
import { build } from 'esbuild';

// Keep the TypeScript source layout (including import.meta.url) and trace the
// pilot entry point so frontend/tooling packages stay in the build stage.
const destination = process.argv[2];
const entry = 'scripts/railwayPilot.start.ts';
const { metafile } = await build({
  entryPoints: [entry],
  bundle: true,
  packages: 'external',
  platform: 'node',
  format: 'esm',
  metafile: true,
  write: false,
});
const required = new Set(['tsx']);
for (const [file, input] of Object.entries(metafile.inputs)) {
  const target = path.join(destination, file);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(file, target);
  for (const specifier of input.imports) {
    // esbuild may mark an elided, type-only relative import as external.
    if (!specifier.external || specifier.path.startsWith('.') || isBuiltin(specifier.path)) continue;
    const segments = specifier.path.split('/');
    required.add(segments.slice(0, segments[0].startsWith('@') ? 2 : 1).join('/'));
  }
}

// npm ci resolves the smaller manifest against the same project lockfile and
// reuses the full build's npm cache offline.
const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const manifest = JSON.parse(await readFile('package.json', 'utf8'));
const dependencies = Object.fromEntries([...required].sort().map(name => {
  const version = lock.packages['node_modules/' + name]?.version;
  if (!version) throw new Error('Missing locked runtime package: ' + name);
  return [name, version];
}));
await writeFile(path.join(destination, 'package.json'), JSON.stringify({
  name: manifest.name, version: manifest.version, private: true, type: 'module',
  dependencies, overrides: manifest.overrides,
}, null, 2));
await copyFile('package-lock.json', path.join(destination, 'package-lock.json'));
