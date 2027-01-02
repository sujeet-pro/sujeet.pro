// Mirrors each post's `_assets/` folder and raw `index.md` into the site at the same relative path,
// so relative links written for GitHub (`./_assets/x.light.png`) also resolve on sujeet.pro. The build leaves out
// original images that no page or Markdown file links to (pages use the renditions).
// Group folders' `_assets/` (series covers and social images) are mirrored the same way. Generated image
// renditions (`_assets/_opt/`, see lib/media/) are served from their staging folder in dev and copied on build.
// `.gen/` (pipeline working files) is never served.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { assetRefs, isOriginalRaster } from '../media/asset-refs.ts';
import { stagingDir } from '../media/paths.ts';

const CONTENT_TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.pdf': 'application/pdf',
};

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue;
    const abs = path.join(dir, d.name);
    if (d.isDirectory()) walk(abs, out);
    else if (d.isFile()) out.push(abs);
  }
  return out;
}

/** Post folders (those with index.md) up to `maxDepth` levels below each section. */
export function findPostDirs(repoRoot: string, sections: readonly string[], maxDepth: number): string[] {
  const out: string[] = [];
  const visit = (dir: string, depth: number) => {
    if (depth > maxDepth) return;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith('.') || d.name.startsWith('_') || d.name === 'node_modules') continue;
      const abs = path.join(dir, d.name);
      if (fs.existsSync(path.join(abs, 'index.md'))) out.push(abs);
      else visit(abs, depth + 1);
    }
  };
  for (const s of sections) {
    const abs = path.join(repoRoot, s);
    if (fs.existsSync(abs)) visit(abs, 1);
  }
  return out;
}

/** Folders between a section and its posts. */
export function findGroupDirs(repoRoot: string, sections: readonly string[], maxDepth: number): string[] {
  const out: string[] = [];
  const visit = (dir: string, depth: number) => {
    if (depth >= maxDepth) return;
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith('.') || d.name.startsWith('_') || d.name === 'node_modules') continue;
      const abs = path.join(dir, d.name);
      if (fs.existsSync(path.join(abs, 'index.md'))) continue;
      out.push(abs);
      visit(abs, depth + 1);
    }
  };
  for (const s of sections) {
    const abs = path.join(repoRoot, s);
    if (fs.existsSync(abs)) visit(abs, 1);
  }
  return out;
}

/** URL path (`/engineering/x/_assets/a.png`) → absolute source file. */
function collect(repoRoot: string, sections: readonly string[], maxDepth: number): Map<string, string> {
  const map = new Map<string, string>();
  const addAssets = (dir: string) => {
    const rel = path.relative(repoRoot, dir).split(path.sep).join('/');
    for (const file of walk(path.join(dir, '_assets'))) {
      const sub = path.relative(dir, file).split(path.sep).join('/');
      map.set(`/${rel}/${sub}`, file);
    }
  };
  for (const dir of findPostDirs(repoRoot, sections, maxDepth)) {
    const rel = path.relative(repoRoot, dir).split(path.sep).join('/');
    map.set(`/${rel}/index.md`, path.join(dir, 'index.md'));
    addAssets(dir);
  }
  findGroupDirs(repoRoot, sections, maxDepth).forEach(addAssets);
  return map;
}

export default function postAssets(opts: {
  repoRoot: string;
  siteDir: string;
  sections: readonly string[];
  maxDepth: number;
  siteUrl: string;
}): AstroIntegration {
  const { repoRoot, siteDir, sections, maxDepth, siteUrl } = opts;
  const resolveFile = (pathname: string): string | undefined => {
    if (!pathname.includes('/_assets/_opt/')) return collect(repoRoot, sections, maxDepth).get(pathname);
    const root = stagingDir(siteDir, 'dev');
    const file = path.join(root, pathname);
    return file.startsWith(root + path.sep) && fs.existsSync(file) ? file : undefined;
  };
  return {
    name: 'sp-post-assets',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use((req, res, next) => {
          if (req.method !== 'GET' && req.method !== 'HEAD') return next();
          let pathname: string;
          try {
            pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
          } catch {
            return next();
          }
          if (!pathname.includes('/_assets/') && !pathname.endsWith('/index.md')) return next();
          const file = resolveFile(pathname);
          if (!file) return next();
          const size = fs.statSync(file).size;
          res.setHeader('Content-Type', CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Accept-Ranges', 'bytes');
          const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
          if (m && (m[1] || m[2])) {
            const start = m[1] ? Number(m[1]) : Math.max(size - Number(m[2]), 0);
            const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
            if (start > end || start >= size) {
              res.statusCode = 416;
              res.setHeader('Content-Range', `bytes */${size}`);
              return res.end();
            }
            res.statusCode = 206;
            res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
            res.setHeader('Content-Length', String(end - start + 1));
            if (req.method === 'HEAD') return res.end();
            return fs.createReadStream(file, { start, end }).pipe(res);
          }
          res.setHeader('Content-Length', String(size));
          if (req.method === 'HEAD') return res.end();
          fs.createReadStream(file).pipe(res);
        });
      },
      'astro:build:start': () => {
        fs.rmSync(stagingDir(siteDir, 'build'), { recursive: true, force: true });
      },
      'astro:build:done': ({ dir }) => {
        const out = fileURLToPath(dir);
        const staged = stagingDir(siteDir, 'build');
        if (fs.existsSync(staged)) fs.cpSync(staged, out, { recursive: true });
        const assets = collect(repoRoot, sections, maxDepth);
        const copy = (url: string) => {
          const dest = path.join(out, url);
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.copyFileSync(assets.get(url)!, dest);
        };
        for (const url of assets.keys()) if (!isOriginalRaster(url)) copy(url);
        // Everything that can reference an image is in dist now.
        for (const file of walk(out)) {
          if (!/\.(html|md|txt)$/.test(file)) continue;
          const url = `/${path.relative(out, file).split(path.sep).join('/')}`;
          for (const ref of assetRefs(fs.readFileSync(file, 'utf8'), url, siteUrl)) {
            if (isOriginalRaster(ref) && assets.has(ref)) copy(ref);
          }
        }
      },
    },
  };
}
