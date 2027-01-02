// Deterministic render: .gen/diagrams/<name>.mmd (+ optional <name>.mobile.mmd) →
// _assets/<name>.<desktop|mobile>.<light|dark>.png on the exact page background from _site/theme.json, at 2x.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { THEME } from '../config.mjs';
import { launchBrowser } from '../lib/browser.mjs';
import { isUndecided } from '../lib/candidates.mjs';
import { flattenTo } from '../lib/imaging.mjs';
import { isFresh, record } from '../lib/lock.mjs';
import { imagePreset, variantsFor } from '../lib/plan.mjs';
import { assetPath, ensureDir, genPath, hashOf } from '../lib/post.mjs';
import { log, warn } from '../lib/log.mjs';

export const name = 'diagrams';
export const describe = 'Render Mermaid sources (.gen/diagrams/*.mmd) to desktop/mobile, light/dark PNGs in _assets/';

const require = createRequire(import.meta.url);
const MERMAID_JS = require.resolve('mermaid/dist/mermaid.min.js');
const MERMAID_VERSION = require('mermaid/package.json').version;
const FONT = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif';

export const mermaidTheme = {
  light: {
    background: THEME.light.background,
    primaryColor: '#FFFFFF',
    primaryTextColor: THEME.light.foreground,
    primaryBorderColor: '#8A8A8A',
    secondaryColor: '#F2F2F2',
    tertiaryColor: '#F2F2F2',
    lineColor: '#5E5E5E',
    textColor: THEME.light.foreground,
    edgeLabelBackground: THEME.light.background,
    clusterBkg: '#F2F2F2',
    clusterBorder: '#D0D0D0',
    fontFamily: FONT,
    fontSize: '16px',
  },
  dark: {
    background: THEME.dark.background,
    primaryColor: '#2A2A2A',
    primaryTextColor: THEME.dark.foreground,
    primaryBorderColor: '#6B6B6B',
    secondaryColor: '#252525',
    tertiaryColor: '#252525',
    lineColor: '#A0A0A0',
    textColor: THEME.dark.foreground,
    edgeLabelBackground: THEME.dark.background,
    clusterBkg: '#252525',
    clusterBorder: '#4A4A4A',
    fontFamily: FONT,
    fontSize: '16px',
  },
};

/** Without a hand-written .mobile.mmd: left-to-right flows become top-to-bottom (labels get a larger font at render). */
export const deriveMobile = (code) =>
  code.replace(/^(\s*(?:flowchart|graph)\s+)(?:LR|RL)\b/m, '$1TB').replace(/^(\s*direction\s+)(?:LR|RL)\b/gm, '$1TB');

const FONT_SIZE = { desktop: '16px', mobile: '20px' };
const PADDING = 24;

export async function renderMermaid(browser, code, variant) {
  const { theme, layout, width, maxHeight } = variant;
  const bg = THEME[theme].background;
  const cssWidth = width / 2;
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: cssWidth, height: 400 } });
  try {
    await page.setContent(
      `<!doctype html><html><body style="margin:0;background:${bg}"><div id="wrap" style="width:${cssWidth}px;padding:${PADDING}px 0;display:flex;justify-content:center;background:${bg}"></div></body></html>`,
    );
    await page.addScriptTag({ path: MERMAID_JS });
    const scale = await page.evaluate(
      async ({ code, vars, box }) => {
        const m = window.mermaid;
        m.initialize({ startOnLoad: false, theme: 'base', themeVariables: vars, flowchart: { htmlLabels: true, padding: 12 }, securityLevel: 'strict' });
        const { svg } = await m.render('sp-diagram', code);
        const wrap = document.getElementById('wrap');
        wrap.innerHTML = svg;
        // Mermaid emits width="100%" + max-width; size the SVG to the canvas (small diagrams grow at most 1.4x).
        const el = wrap.querySelector('svg');
        const vb = el.viewBox.baseVal;
        const k = Math.min(box.width / vb.width, box.height / vb.height, 1.4);
        el.setAttribute('width', String(Math.floor(vb.width * k)));
        el.setAttribute('height', String(Math.floor(vb.height * k)));
        el.style.maxWidth = 'none';
        return k;
      },
      { code, vars: { ...mermaidTheme[theme], fontSize: FONT_SIZE[layout] }, box: { width: cssWidth - PADDING * 2, height: maxHeight / 2 - PADDING * 2 } },
    );
    const shot = await page.locator('#wrap').screenshot({ omitBackground: false });
    return { png: await flattenTo(shot, bg, 'png'), scale };
  } finally {
    await page.close();
  }
}

export const mermaidSources = (post) => {
  const dir = genPath(post, 'diagrams');
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.mmd') && !f.endsWith('.mobile.mmd')).map((f) => f.slice(0, -4)) : [];
};

/** Render the named diagrams (all four variants each). `code` supplies a source for names that have no .mmd yet. */
export async function renderDiagrams(post, names, opts = {}, code = {}) {
  const preset = imagePreset();
  const dir = genPath(post, 'diagrams');
  const todo = [];
  const failed = [];
  for (const base of names) {
    const src = path.join(dir, `${base}.mmd`);
    if (!fs.existsSync(src)) {
      if (!code[base]) {
        failed.push(base);
        warn(name, `${post.id}: no .gen/diagrams/${base}.mmd`);
        continue;
      }
      if (!opts.dryRun) {
        ensureDir(dir);
        fs.writeFileSync(src, `${code[base].trim()}\n`);
      }
    }
    const desktop = fs.existsSync(src) ? fs.readFileSync(src, 'utf8') : code[base];
    const mobileFile = path.join(dir, `${base}.mobile.mmd`);
    const mobile = fs.existsSync(mobileFile) ? fs.readFileSync(mobileFile, 'utf8') : deriveMobile(desktop);
    const variants = variantsFor({ id: base, kind: 'figure', renderer: 'mermaid' }, preset);
    const inputHash = hashOf('diagrams.v3', desktop, mobile, THEME, mermaidTheme, MERMAID_VERSION, variants);
    const key = `diagrams:${base}`;
    if (!opts.force && isFresh(post, key, inputHash)) continue;
    todo.push({ base, desktop, mobile, variants: variants.filter((v) => !opts.themes || opts.themes.includes(v.theme)), partial: !!opts.themes, inputHash, key });
  }
  if (!todo.length) return { rendered: 0, failed };
  if (opts.dryRun) {
    log(name, `would render: ${todo.map((t) => t.base).join(', ')}`);
    return { rendered: 0, failed };
  }
  ensureDir(assetPath(post));
  const browser = await launchBrowser();
  let rendered = 0;
  try {
    for (const t of todo) {
      try {
        for (const v of t.variants) {
          const { png, scale } = await renderMermaid(browser, v.layout === 'mobile' ? t.mobile : t.desktop, v);
          fs.writeFileSync(path.join(post.dir, v.file), png);
          if (scale < 0.75 && v.theme !== 'dark') warn(name, `${t.base} ${v.layout}: diagram scaled to ${Math.round(scale * 100)}% to fit; simplify it or add ${t.base}.mobile.mmd`);
        }
        if (!t.partial) record(post, t.key, t.inputHash, t.variants.map((v) => v.file));
        rendered++;
        log(name, `${post.id}: ${t.base} → ${t.variants.length} variants`);
      } catch (err) {
        failed.push(t.base);
        warn(name, `${post.id}: ${t.base}: ${err.message.split('\n')[0]}`);
      }
    }
  } finally {
    await browser.close();
  }
  return { rendered, failed };
}

export async function run(post, opts = {}) {
  // A diagram being revised keeps its published render until a candidate is picked.
  const sources = mermaidSources(post).filter((id) => opts.force || !isUndecided(post, id));
  if (!sources.length) return { status: 'skipped', note: 'no .gen/diagrams/*.mmd' };
  const { rendered, failed } = await renderDiagrams(post, sources, opts);
  if (failed.length) return { status: 'failed', note: `diagrams failed: ${failed.join(', ')}` };
  return { status: rendered ? 'done' : 'skipped' };
}
