// Builds the site against the test-only content in ./content (series, drafts, rich Markdown) and serves it.
//   node tests/fixtures/serve.mjs <port>
// The site is copied to `.fixture/` (git-ignored) so the real content and dist/ are never touched. Packages resolve
// from the parent folder's node_modules.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const port = process.argv[2] ?? '4323';
const fixtures = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(fixtures, '../..');
const root = path.join(site, '.fixture');
const copy = path.join(root, '_site');

fs.rmSync(root, { recursive: true, force: true });
fs.cpSync(path.join(fixtures, 'content'), root, { recursive: true });
for (const entry of ['astro.config.mjs', 'sp.config.ts', 'theme.json', 'tsconfig.json', 'package.json', 'src', 'public']) {
  fs.cpSync(path.join(site, entry), path.join(copy, entry), { recursive: true });
}
const series = path.join(root, 'engineering/sample-series');
const band = { create: { width: 1600, height: 900, channels: 3, background: '#7a7a7a' } };
for (const name of ['plain', 'steps']) {
  await sharp(band).png().toFile(path.join(series, `first-part/_assets/${name}.png`));
}
for (const name of ['desktop.light', 'desktop.dark']) {
  await sharp(band).jpeg().toFile(path.join(series, `_assets/series-cover.${name}.jpg`));
}
const readme = fs.readFileSync(path.join(series, 'README.md'), 'utf8').replace(
  'series: true\n',
  `series: true
media:
  cover:
    desktop:
      light: ./_assets/series-cover.desktop.light.jpg
      dark: ./_assets/series-cover.desktop.dark.jpg
    alt: A plain grey band used as the sample series cover.
    caption: One band for the whole series
    description: A flat grey rectangle with nothing on it.
`,
);
fs.writeFileSync(path.join(series, 'README.md'), readme);

const bin = (name) => path.join(site, 'node_modules/.bin', name);
for (const [cmd, args] of [
  [bin('astro'), ['build']],
  [bin('pagefind'), ['--site', 'dist']],
]) {
  const res = spawnSync(cmd, args, { cwd: copy, stdio: ['ignore', 'ignore', 'inherit'] });
  if (res.status !== 0) process.exit(res.status ?? 1);
}
const server = spawn(bin('astro'), ['preview', '--port', port, '--ignore-lock'], { cwd: copy, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal));
server.on('exit', (code) => process.exit(code ?? 0));
