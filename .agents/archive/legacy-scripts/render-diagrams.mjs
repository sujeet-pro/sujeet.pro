#!/usr/bin/env node
// Supporting-diagrams-only renderer (safe for in-progress drafts).
//
//   node scripts/render-diagrams.mjs --slug <slug> [--port <n>]
//
// Renders ONLY `diagrams/<visual>-{light,dark}.webp` for an article with `data/evolution.json`.
// Does NOT generate thumbnails, social/linkedin-card.png, PDF, or audio, and does NOT touch
// `scripts/render-visuals.mjs` (keeping existing locked articles' inputHashes valid).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';
import sharp from 'sharp';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..');
const ASTRO_BIN = path.join(REPO_ROOT, 'node_modules/astro/bin/astro.mjs');
const WEBP_QUALITY = 82;
const DPR = 2;
const log = (msg) => process.stderr.write(`[render-diagrams] ${msg}\n`);

function parseArgs(argv) {
  const o = { slug: null, port: 4332 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--slug') o.slug = argv[++i];
    else if (a === '--port') o.port = Number(argv[++i]);
    else if (a === '-h' || a === '--help') {
      process.stdout.write('Usage: node scripts/render-diagrams.mjs --slug <slug> [--port <n>]\n');
      process.exit(0);
    } else throw new Error(`unknown argument: ${a}`);
  }
  if (!o.slug) throw new Error('pass --slug <slug>');
  return o;
}

function plannedDiagrams(articleDir) {
  const evolution = JSON.parse(fs.readFileSync(path.join(articleDir, 'data/evolution.json'), 'utf8'));
  const [, , vw, vh] = JSON.parse(fs.readFileSync(path.join(articleDir, 'data/topology.json'), 'utf8')).viewBox;
  const figW = 800 * DPR;
  const figH = Math.round((800 * vh) / vw) * DPR;
  const out = [];
  const seen = new Set();
  for (const s of evolution.stages) {
    for (const f of s.figures) {
      if (seen.has(f.visual)) continue;
      seen.add(f.visual);
      for (const scheme of ['light', 'dark']) {
        out.push({ rel: `diagrams/${f.visual}-${scheme}.webp`, shot: `diagrams/${f.visual}`, scheme, width: figW, height: figH });
      }
    }
  }
  return out;
}

function assertPortFree(port) {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', () => reject(new Error(`port ${port} is busy; stop the other server or pass --port`)));
    srv.listen(port, '127.0.0.1', () => srv.close(resolve));
  });
}

async function startDevServer(port, slug) {
  await assertPortFree(port);
  const child = spawn(process.execPath, [ASTRO_BIN, 'dev', '--port', String(port), '--host', '127.0.0.1', '--ignore-lock'], {
    cwd: REPO_ROOT,
    env: { ...process.env, SP_VISUALS_RENDER: '1', ASTRO_TELEMETRY_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  const keep = (d) => { output = (output + d.toString()).slice(-8000); };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  let exited = null;
  child.once('exit', (code, signal) => (exited = { code, signal }));

  const base = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    if (exited) throw new Error(`astro dev exited early (${JSON.stringify(exited)}):\n${output}`);
    try {
      const res = await fetch(`${base}/visuals-export/${slug}/`);
      if (res.status === 200) return { child, base };
      throw new Error(`visuals route returned HTTP ${res.status};\n${output}`);
    } catch (e) {
      if (!(e instanceof TypeError)) {
        child.kill('SIGTERM');
        throw e;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  child.kill('SIGTERM');
  throw new Error(`astro dev not ready after 120 s:\n${output}`);
}

async function main() {
  const { slug, port } = parseArgs(process.argv.slice(2));
  const found = ['src/blogs']
    .map((r) => path.join(REPO_ROOT, r, slug))
    .find((d) => fs.existsSync(path.join(d, 'data/evolution.json')));
  if (!found) {
    throw new Error(`${slug}: no data/evolution.json found under src/blogs`);
  }
  const articleDir = found;
  const diagrams = plannedDiagrams(articleDir);
  const { child, base } = await startDevServer(port, slug);
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: DPR });
    await page.goto(`${base}/visuals-export/${slug}/`, { waitUntil: 'load' });
    await page.evaluate(async () => {
      document.querySelectorAll('astro-dev-toolbar, vite-error-overlay').forEach((el) => el.remove());
      await document.fonts.ready;
    });
    await page.waitForLoadState('networkidle');
    for (const scheme of ['light', 'dark']) {
      await page.evaluate((s) => {
        document.documentElement.dataset.spScheme = s;
        document.documentElement.dataset.spSchemePref = s;
      }, scheme);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      for (const d of diagrams.filter((x) => x.scheme === scheme)) {
        const loc = page.locator(`[data-sp-shot="${d.shot}"]`);
        const png = await loc.screenshot({ type: 'png', animations: 'disabled', caret: 'hide', scale: 'device' });
        const img = sharp(png);
        const { width, height } = await img.metadata();
        if (width !== d.width || height !== d.height) throw new Error(`${d.rel}: got ${width}x${height}, expected ${d.width}x${d.height}`);
        const bytes = await img.webp({ quality: WEBP_QUALITY, effort: 6 }).toBuffer();
        const out = path.join(articleDir, d.rel);
        fs.mkdirSync(path.dirname(out), { recursive: true });
        fs.writeFileSync(out, bytes);
        log(`${slug}: wrote ${d.rel} (${(bytes.length / 1024).toFixed(1)} KiB)`);
      }
    }
    await page.close();
  } finally {
    await browser?.close();
    if (child.exitCode === null && child.signalCode === null) {
      const done = new Promise((r) => child.once('exit', r));
      child.kill('SIGTERM');
      const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
      await done;
      clearTimeout(timer);
    }
  }
}

main().catch((e) => {
  log(`ERROR: ${e.message}`);
  process.exit(1);
});
