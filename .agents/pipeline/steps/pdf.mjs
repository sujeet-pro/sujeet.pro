// Step 3: index.md + light figure variants (+ light cover) → branded A4 PDF at _assets/<slug>.pdf.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';
import { config, PIPELINE_DIR } from '../config.mjs';
import { launchBrowser } from '../lib/browser.mjs';
import { isFresh, record } from '../lib/lock.mjs';
import { assetPath, ensureDir, fileHash, hashOf } from '../lib/post.mjs';
import { log } from '../lib/log.mjs';
import { sourceInputHash } from './prep.mjs';

export const name = 'pdf';
export const describe = 'Render the post (light figures) to _assets/<slug>.pdf';

const CSS_FILE = path.join(PIPELINE_DIR, 'templates', 'pdf.css');
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const iso = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d).slice(0, 10) : '');

/** Posts link the desktop dark figure; the PDF is a light page, so use the light twin when it exists. */
function lightTwin(post, href) {
  const light = href.replace(/\.desktop\.dark\.(png|jpe?g|webp)$/i, '.desktop.light.$1');
  return light !== href && fs.existsSync(path.join(post.dir, light)) ? light : href;
}

function localImages(post) {
  const out = [];
  const re = /!\[[^\]]*\]\((\.\/[^)\s]+)(?:\s+"[^"]*")?\)/g;
  let m;
  while ((m = re.exec(post.body))) out.push(path.join(post.dir, lightTwin(post, m[1])));
  return out;
}

function coverFile(post) {
  const dir = assetPath(post);
  if (!fs.existsSync(dir)) return null;
  const f = fs.readdirSync(dir).find((n) => /^cover\.desktop\.light\.(jpe?g|png|webp)$/.test(n));
  return f ? path.join(dir, f) : null;
}

export async function run(post, opts = {}) {
  const css = fs.readFileSync(CSS_FILE, 'utf8');
  const cover = coverFile(post);
  const images = localImages(post);
  const inputHash = hashOf('pdf.v4', sourceInputHash(post), css, cover ? fileHash(cover) : null, images.map(fileHash));
  if (!opts.force && isFresh(post, name, inputHash)) return { status: 'skipped' };
  if (opts.dryRun) {
    log(name, `would render _assets/${post.slug}.pdf`);
    return { status: 'skipped' };
  }
  const d = post.data;
  // marked knows no alerts: drop their markers so they print as plain quotes.
  const body = post.body.replace(/^\s*#\s+.+\n+/, '').replace(/^> ?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\r?\n/gm, '');
  const renderer = new marked.Renderer();
  renderer.image = ({ href, text }) => {
    const src = /^\.{1,2}\//.test(href) ? pathToFileURL(path.join(post.dir, lightTwin(post, href))).href : href;
    return `<img src="${esc(src)}" alt="${esc(text)}">`;
  };
  renderer.link = function ({ href, tokens }) {
    const abs = /^\.{1,2}\//.test(href) ? new URL(href.replace(/(?:index|README)\.md(#.*)?$/, '$1'), post.url).href : href;
    return `<a href="${esc(abs)}">${this.parser.parseInline(tokens)}</a>`;
  };
  const content = marked.parse(body, { gfm: true, renderer });
  const summary = d.tldr
    ? `<section class="summary"><h2>Summary</h2><p>${esc(d.tldr)}</p>${
        d.keyTakeaways?.length ? `<ul>${d.keyTakeaways.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''
      }</section>`
    : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(d.title)} — ${esc(config.site.author)}</title><style>${css}</style></head><body>
<section class="title-page">
  ${cover ? `<img class="cover" src="${pathToFileURL(cover).href}" alt="">` : ''}
  <p class="eyebrow">sujeet.pro</p>
  <h1 class="title">${esc(d.title)}</h1>
  ${d.subtitle ? `<p class="subtitle">${esc(d.subtitle)}</p>` : ''}
  <p class="meta">${esc(config.site.author)}${d.date ? ` · ${iso(d.date)}` : ''}${d.updated ? ` · updated ${iso(d.updated)}` : ''} · <a href="${post.url}">${post.url}</a></p>
  ${summary}
</section>
<main class="content">${content}</main>
</body></html>`;

  const out = assetPath(post, `${post.slug}.pdf`);
  ensureDir(path.dirname(out));
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const tmp = path.join(post.dir, '.gen', 'cache', 'pdf.html');
    ensureDir(path.dirname(tmp));
    fs.writeFileSync(tmp, html);
    await page.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
    await page.pdf({
      path: out,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: `<div style="width:100%;font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:7pt;color:#8A8A8A;padding:0 20mm;display:flex;justify-content:space-between;"><span>sujeet.pro</span><span>${esc(d.title)}</span></div>`,
      footerTemplate: `<div style="width:100%;font-family:-apple-system,Helvetica,Arial,sans-serif;font-size:7pt;color:#8A8A8A;padding:0 20mm;display:flex;justify-content:space-between;"><span>${esc(config.site.author)} · ${esc(post.url)}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
      margin: { top: '22mm', bottom: '20mm', left: '20mm', right: '20mm' },
    });
  } finally {
    await browser.close();
  }
  record(post, name, inputHash, [`./_assets/${post.slug}.pdf`]);
  log(name, `${post.id}: wrote _assets/${post.slug}.pdf`);
  return { status: 'done' };
}
