import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'vite';

const root = path.resolve(import.meta.dirname, '..');
const destination = path.join(root, 'build/beta/FinanZas-Beta.html');
const { output } = await build({
  root,
  publicDir: false,
  envDir: false,
  envPrefix: [],
  logLevel: 'warn',
  build: {
    write: false,
    modulePreload: false,
    cssCodeSplit: false,
    license: { fileName: 'licenses.json' },
    rolldownOptions: {
      input: path.join(root, 'src/beta/main.tsx'),
      output: { codeSplitting: false },
    },
  },
});

const entry = output.find(item => item.type === 'chunk' && item.isEntry);
const styles = output.find(item => item.type === 'asset' && item.fileName.endsWith('.css'));
const licenses = output.find(item => item.fileName === 'licenses.json');
// Rolldown also lists lazy imports inlined into the entry as self-references.
if (output.length !== 3 || !entry || !styles || !licenses || entry.imports.length ||
    entry.dynamicImports.some(file => file !== entry.fileName)) {
  throw new Error('La beta requiere un único script y una hoja de estilos autocontenidos.');
}

const readText = file => readFile(path.join(root, file), 'utf8');
const notices = [
  'FinanZas • src/App.tsx (Apache-2.0)',
  await readText('node_modules/typescript/LICENSE'),
  await readText('public/chart-licenses.txt'),
  'Tailwind CSS (MIT)',
  await readText('node_modules/tailwindcss/LICENSE'),
];
for (const dependency of JSON.parse(licenses.source)) {
  if (['d3-path', 'd3-shape'].includes(dependency.name)) continue;
  if (!dependency.text) throw new Error('Falta el aviso de licencia de ' + dependency.name);
  notices.push(dependency.name + ' ' + dependency.version, dependency.text);
}
const credits = notices.join('\n\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;');

// HTML normalizes CRLF before the browser checks the script digest.
const script = entry.code.replace(/\r\n?/g, '\n').replace(/<\/script/gi, '<\\/script');
const hash = createHash('sha256').update(script).digest('base64');
const css = styles.source.toString().replace(/<\/style/gi, '<\\/style');
const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
  <meta name="referrer" content="no-referrer">
  <meta name="robots" content="noindex,nofollow">
  <meta name="description" content="Organiza tus cuentas, movimientos y presupuestos. Guarda tus cambios en este navegador y descarga copias de seguridad.">
  <link rel="icon" href="data:,">
  <title>FinanZas · Beta</title>
  <style>${css}</style>
</head>
<body>
  <div id="root"></div>
  <noscript>Activa JavaScript para probar FinanZas.</noscript>
  <pre hidden id="licencias">${credits}</pre>
  <script type="module">${script}</script>
</body>
</html>
`;
await mkdir(path.dirname(destination), { recursive: true });
await writeFile(destination, html, 'utf8');
console.log(destination, Buffer.byteLength(html), 'bytes');
