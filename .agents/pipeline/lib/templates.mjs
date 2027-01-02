// HTML templates in templates/images/ rendered with Playwright at exact sizes, on the theme.json colours.
import fs from 'node:fs';
import path from 'node:path';
import { PIPELINE_DIR, THEME } from '../config.mjs';
import { fileHash, hashOf } from './post.mjs';

const DIR = path.join(PIPELINE_DIR, 'templates', 'images');
export const FIGURE_TEMPLATES = ['concept-2x2', 'flow-3step', 'compare'];
export const templateHash = (name) => hashOf(fileHash(path.join(DIR, `${name}.html`)), fileHash(path.join(DIR, 'base.css')));

function html(name, theme, layout, data) {
  const file = path.join(DIR, `${name}.html`);
  if (!fs.existsSync(file)) throw new Error(`unknown image template "${name}" (templates/images/)`);
  const colours = `:root{--bg:${THEME[theme].background};--fg:${THEME[theme].foreground}}`;
  const runtime = `window.SP = {
    data: ${JSON.stringify(data).replace(/</g, '\\u003c')},
    mobile: ${layout === 'mobile'},
    get root() { return document.getElementById('root'); },
    el(tag, cls, kids) {
      const node = document.createElement(tag);
      if (cls) node.className = cls;
      for (const k of [].concat(kids ?? [])) if (k) node.append(k);
      return node;
    },
  };`;
  return fs
    .readFileSync(file, 'utf8')
    .replace('/*BASE*/', () => `${colours}\n${fs.readFileSync(path.join(DIR, 'base.css'), 'utf8')}`)
    .replace('<body>', () => `<body class="${theme} ${layout}">\n<script>${runtime}</script>`);
}

async function withPage(browser, options, fn) {
  const page = await browser.newPage(options);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    const out = await fn(page);
    if (errors.length) throw new Error(`template script failed: ${errors[0]}`);
    return out;
  } finally {
    await page.close();
  }
}

/** A figure: exact width, height fits the content up to the variant's maxHeight. Returns a PNG at 2x. */
export function renderFigureTemplate(browser, name, data, variant) {
  const width = variant.width / 2;
  return withPage(browser, { deviceScaleFactor: 2, viewport: { width, height: 200 } }, async (page) => {
    await page.setContent(html(name, variant.theme, variant.layout, data), { waitUntil: 'load' });
    const height = await page.evaluate(() => Math.ceil(document.getElementById('root').getBoundingClientRect().height));
    if (height * 2 > variant.maxHeight) throw new Error(`${variant.file}: content is ${height * 2}px tall (max ${variant.maxHeight}); shorten the figure text`);
    await page.setViewportSize({ width, height });
    return page.screenshot();
  });
}

/** A social card at exactly width × height. Returns a PNG. */
export function renderSocialTemplate(browser, data, variant) {
  return withPage(browser, { deviceScaleFactor: 1, viewport: { width: variant.width, height: variant.height } }, async (page) => {
    await page.setContent(html('social', 'dark', variant.layout, data), { waitUntil: 'load' });
    if (data.art) await page.evaluate((src) => new Promise((r) => Object.assign(new Image(), { onload: r, onerror: r, src })), data.art);
    return page.screenshot();
  });
}
