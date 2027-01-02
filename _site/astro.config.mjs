// @ts-check
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import { unified } from '@astrojs/markdown-remark';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import postAssets, { findPostDirs } from './src/lib/integrations/post-assets.ts';
import {
  remarkFigures,
  remarkGfmAlerts,
  remarkRelativeMdLinks,
  remarkStripLeadingH1,
} from './src/lib/markdown/remark-plugins.mjs';
import { spConfig } from './sp.config.ts';

const siteDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(siteDir, '..');
const sectionDirs = spConfig.sections.map((s) => s.dir);

// Drafts are built (reachable by direct URL, noindex) but never listed in the sitemap. Folder listing pages are
// listed only when they contain at least one published post.
const postPaths = findPostDirs(repoRoot, sectionDirs, spConfig.maxDepth).map((dir) => {
  const raw = fs.readFileSync(path.join(dir, 'index.md'), 'utf8');
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(raw)?.[1] ?? '';
  return {
    url: `/${path.relative(repoRoot, dir).split(path.sep).join('/')}/`,
    published: /^status:\s*['"]?published['"]?\s*$/m.test(fm),
  };
});
const publishedUrls = postPaths.filter((p) => p.published).map((p) => p.url);
const draftUrls = new Set(postPaths.filter((p) => !p.published).map((p) => p.url));
/** @param {string} pathname */
const isListed = (pathname) => {
  if (/^\/(drafts|404)\/?$/.test(pathname) || draftUrls.has(pathname)) return false;
  if (sectionDirs.some((s) => pathname.startsWith(`/${s}/`))) return publishedUrls.some((u) => u.startsWith(pathname));
  return true;
};

export default defineConfig({
  site: spConfig.siteUrl,
  trailingSlash: 'always',
  build: { format: 'directory' },
  prerenderConflictBehavior: 'error',
  vite: {
    plugins: [tailwindcss()],
    define: { 'import.meta.env.SP_REPO_ROOT': JSON.stringify(repoRoot) },
    server: { fs: { allow: [repoRoot] } },
  },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkStripLeadingH1, remarkFigures, remarkGfmAlerts, remarkRelativeMdLinks],
    }),
    shikiConfig: {
      // The plain GitHub themes miss 4.5:1 on comments and constants.
      themes: { light: 'github-light-high-contrast', dark: 'github-dark-high-contrast' },
      defaultColor: false,
    },
  },
  integrations: [
    react(),
    postAssets({ repoRoot, siteDir, sections: sectionDirs, maxDepth: spConfig.maxDepth, siteUrl: spConfig.siteUrl }),
    sitemap({ filter: (page) => isListed(new URL(page).pathname) }),
  ],
});
