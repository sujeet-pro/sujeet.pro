// Content model: posts from the repo-root section folders, their URLs, the folder tree, and linked media.
import path from 'node:path';
import { getCollection, render, type CollectionEntry } from 'astro:content';
import { spConfig, type SectionConfig } from '../../sp.config.ts';
import { assertMediaExists } from './media/site.ts';
import { readGroupReadme, sortSeries, type GroupMeta } from './series.ts';

export type PostEntry = CollectionEntry<'posts'>;
export type PostData = PostEntry['data'];

export interface Heading {
  depth: number;
  slug: string;
  text: string;
}

export interface Post {
  entry: PostEntry;
  /** Repo-relative folder, e.g. `engineering/decisions/the-default-heuristic`. */
  id: string;
  section: SectionConfig;
  /** Folder names below the section root; the last one is the post folder. */
  segments: string[];
  url: string;
  absDir: string;
  data: PostData;
  isDraft: boolean;
  readingMinutes: number;
  wordCount: number;
  headings: Heading[];
  /** Public URLs for linked non-image media (`undefined` when not linked). */
  links: {
    audio?: string;
    chapters?: string;
    pdf?: string;
    llms?: string;
    markdown: string;
  };
}

export interface FolderNode {
  /** Repo-relative path, e.g. `engineering` or `engineering/decisions`. */
  id: string;
  section: SectionConfig;
  segments: string[];
  url: string;
  title: string;
  description?: string;
  /** README frontmatter of a group folder; section roots have none. */
  meta: GroupMeta;
  absDir: string;
  /** Direct child folders that contain posts somewhere below them. */
  folders: FolderNode[];
  /** Posts whose folder sits directly in this folder. */
  posts: Post[];
}

export const REPO_ROOT: string = import.meta.env.SP_REPO_ROOT;
const WORDS_PER_MINUTE = 230;

const sectionByDir = new Map<string, SectionConfig>(spConfig.sections.map((s) => [s.dir, s]));

/** Map `./_assets/x/y.ext` to its public URL under the post folder (the folder is mirrored, so relative links keep working). */
export function assetUrl(postUrl: string, rel: string): string {
  const clean = rel.replace(/^\.\//, '');
  if (!clean.startsWith('_assets/')) throw new Error(`media path must live in _assets/: ${rel}`);
  return `${postUrl}${clean}`;
}

export function humanize(folder: string): string {
  return folder
    .split('-')
    .filter(Boolean)
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function countWords(markdown: string): number {
  const text = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    // Image descriptions are folded into their figures, so they are not reading time.
    .replace(/^>[ \t]*\[!NOTE\][ \t]*\r?\n>[ \t]*\*\*Image description\*\*.*(?:\r?\n>.*)*/gim, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|-]/g, ' ');
  return text.split(/\s+/).filter(Boolean).length;
}

let cache: Promise<Post[]> | undefined;

async function load(): Promise<Post[]> {
  const entries = await getCollection('posts');
  const posts: Post[] = [];
  for (const entry of entries) {
    const parts = entry.id.split('/');
    const section = sectionByDir.get(parts[0]);
    if (!section) throw new Error(`[content] ${entry.id}: not inside a configured section`);
    const segments = parts.slice(1);
    if (segments.length < 1 || segments.length > spConfig.maxDepth) {
      throw new Error(
        `[content] ${entry.id}/index.md: posts must sit 1–${spConfig.maxDepth} folder levels below "${section.dir}/" (found ${segments.length})`,
      );
    }
    if (segments.some((s) => !/^[a-z0-9][a-z0-9-]*$/.test(s))) {
      throw new Error(`[content] ${entry.id}: folder names must be lowercase kebab-case`);
    }
    const url = `/${entry.id}/`;
    const absDir = path.join(REPO_ROOT, entry.id);
    const media = entry.data.media;
    assertMediaExists({ url, absDir }, media);
    const linked = (rel: string | undefined) => (rel ? assetUrl(url, rel) : undefined);
    const { headings } = await render(entry);
    const body = entry.body ?? '';
    const wordCount = countWords(body);
    posts.push({
      entry,
      id: entry.id,
      section,
      segments,
      url,
      absDir,
      data: entry.data,
      isDraft: entry.data.status !== 'published',
      wordCount,
      readingMinutes: Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE)),
      headings,
      links: {
        audio: linked(media.audio?.src),
        chapters: linked(media.audio?.chapters),
        pdf: linked(media.pdf),
        llms: linked(media.llms),
        markdown: `${url}index.md`,
      },
    });
  }
  // A post folder must not contain other posts: it holds only index.md, _assets/ and .gen/.
  const ids = new Set(posts.map((p) => p.id));
  for (const p of posts) {
    const parent = p.id.split('/').slice(0, -1).join('/');
    if (ids.has(parent)) throw new Error(`[content] ${p.id}: posts cannot be nested inside another post folder (${parent})`);
  }
  const time = (p: Post) => (p.data.updated ?? p.data.date)?.getTime() ?? 0;
  return posts.sort((a, b) => time(b) - time(a) || a.id.localeCompare(b.id));
}

export function getAllPosts(): Promise<Post[]> {
  cache ??= load();
  return cache;
}

export async function getPublishedPosts(): Promise<Post[]> {
  return (await getAllPosts()).filter((p) => !p.isDraft);
}

export async function getDraftPosts(): Promise<Post[]> {
  return (await getAllPosts()).filter((p) => p.isDraft);
}

/** Sections with at least one published post, in configured order. */
export async function getLiveSections(): Promise<SectionConfig[]> {
  const published = await getPublishedPosts();
  return spConfig.sections.filter((s) => published.some((p) => p.section.dir === s.dir));
}

/**
 * Folder tree for one section. `published: true` keeps only published posts (listing pages);
 * folders without any remaining post are dropped.
 */
export async function getFolderTree(section: SectionConfig, opts: { published: boolean }): Promise<FolderNode> {
  const all = opts.published ? await getPublishedPosts() : await getAllPosts();
  const root: FolderNode = {
    id: section.dir,
    section,
    segments: [],
    url: `/${section.dir}/`,
    title: section.title,
    description: section.description,
    meta: { series: false },
    absDir: path.join(REPO_ROOT, section.dir),
    folders: [],
    posts: [],
  };
  const byId = new Map<string, FolderNode>([[root.id, root]]);
  for (const post of all.filter((p) => p.section.dir === section.dir)) {
    let node = root;
    for (let i = 0; i < post.segments.length - 1; i++) {
      const segs = post.segments.slice(0, i + 1);
      const id = `${section.dir}/${segs.join('/')}`;
      let child = byId.get(id);
      if (!child) {
        const absDir = path.join(REPO_ROOT, id);
        const meta = readGroupReadme(absDir);
        child = {
          id,
          section,
          segments: segs,
          url: `/${id}/`,
          title: meta.title ?? humanize(segs[segs.length - 1]),
          description: meta.description,
          meta,
          absDir,
          folders: [],
          posts: [],
        };
        assertMediaExists(child, meta.media);
        byId.set(id, child);
        node.folders.push(child);
      }
      node = child;
    }
    node.posts.push(post);
  }
  const sortNode = (n: FolderNode) => {
    n.folders.sort((a, b) => a.title.localeCompare(b.title));
    n.folders.forEach(sortNode);
  };
  sortNode(root);
  return root;
}

export function flattenFolders(node: FolderNode): FolderNode[] {
  return [node, ...node.folders.flatMap(flattenFolders)];
}

export function countPosts(node: FolderNode): number {
  return node.posts.length + node.folders.reduce((n, f) => n + countPosts(f), 0);
}

/** Breadcrumb trail (Home › Section › folders… › current). */
export async function breadcrumbs(sectionDir: string, segments: string[]): Promise<Array<{ name: string; url: string }>> {
  const section = sectionByDir.get(sectionDir)!;
  const crumbs = [
    { name: 'Home', url: '/' },
    { name: section.title, url: `/${section.dir}/` },
  ];
  for (let i = 0; i < segments.length; i++) {
    const id = `${section.dir}/${segments.slice(0, i + 1).join('/')}`;
    const readme = readGroupReadme(path.join(REPO_ROOT, id));
    crumbs.push({ name: readme.title ?? humanize(segments[i]), url: `/${id}/` });
  }
  return crumbs;
}

export interface Series {
  url: string;
  absDir: string;
  title: string;
  meta: GroupMeta;
  /** Published posts in reading order. */
  parts: Post[];
}

const seriesOrder = (posts: Post[], meta: GroupMeta) =>
  sortSeries(
    posts,
    (p) => ({ folder: p.segments[p.segments.length - 1], title: p.data.title, date: p.data.date, order: p.data.series?.order }),
    meta.order,
  );

/** Published posts of a series group in reading order. */
export const seriesParts = (node: FolderNode): Post[] => seriesOrder(node.posts.filter((p) => !p.isDraft), node.meta);

/**
 * The series a post belongs to (its parent folder). A draft is not listed anywhere, but its own page previews
 * the position it would take.
 */
export async function getSeries(post: Post): Promise<Series | undefined> {
  if (post.segments.length < 2) return undefined;
  const id = post.id.split('/').slice(0, -1).join('/');
  const absDir = path.join(REPO_ROOT, id);
  const meta = readGroupReadme(absDir);
  if (!meta.series) return undefined;
  const url = `/${id}/`;
  assertMediaExists({ url, absDir }, meta.media);
  const siblings = (await getAllPosts()).filter(
    (p) => p.id.split('/').slice(0, -1).join('/') === id && (!p.isDraft || p.id === post.id),
  );
  const title = meta.title ?? humanize(post.segments[post.segments.length - 2]);
  return { url, absDir, title, meta, parts: seriesOrder(siblings, meta) };
}

/** What still needs attention on a post: missing summary fields and unlinked media. */
export function pendingItems(post: Post): string[] {
  const d = post.data;
  const out: string[] = [];
  if (!d.date) out.push('date');
  if (!d.tldr) out.push('tldr');
  if (!d.keyTakeaways?.length) out.push('key takeaways');
  if (!d.media.cover) out.push('cover');
  if (!d.media.thumbnail) out.push('thumbnail');
  if (!d.media.audio) out.push('audio');
  if (!d.media.pdf) out.push('pdf');
  if (!d.media.llms) out.push('llms');
  return out;
}

export const formatDate = (d: Date | undefined): string =>
  d ? d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';

export const isoDate = (d: Date | undefined): string | undefined => (d ? d.toISOString().slice(0, 10) : undefined);
