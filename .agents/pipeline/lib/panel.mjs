// The "Sujeet's Notes" alert in a post body (content.md#research-notes): find, place and check it.
import { config } from '../config.mjs';

/** Line range [start, end) of the panel, ignoring fenced code; null when there is none. */
export function findPanel(body) {
  const lines = body.split('\n');
  const start = outsideCode(lines).find((i) => /^>\s*\[!NOTE\]\s*$/i.test(lines[i].trimEnd()) && /^>\s*\*\*Sujeet[’']s Notes\*\*\s*$/.test((lines[i + 1] ?? '').trimEnd()));
  if (start === undefined) return null;
  let end = start + 2;
  while (end < lines.length && lines[end].startsWith('>')) end++;
  return { start, end, text: lines.slice(start, end).map((l) => l.trimEnd()).join('\n') };
}

function outsideCode(lines) {
  const out = [];
  let fence = null;
  lines.forEach((l, i) => {
    const m = /^\s*(```|~~~)/.exec(l);
    if (m && (!fence || m[1] === fence)) fence = fence ? null : m[1];
    else if (!fence) out.push(i);
  });
  return out;
}

export const renderPanel = (text) => ['> [!NOTE]', "> **Sujeet's Notes**", '>', `> ${text}`].join('\n');

/** The body without its panel (what the panel is written from). */
export function withoutPanel(body) {
  const found = findPanel(body);
  if (!found) return body;
  const lines = body.split('\n');
  lines.splice(found.start, found.end - found.start);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n');
}

/** Replace the panel, or insert it after the intro: before the first `##` (and before a `---` that closes the intro). */
export function placePanel(body, block) {
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const lines = body.split(/\r?\n/);
  const found = findPanel(lines.join('\n'));
  const add = block.split('\n');
  if (found) lines.splice(found.start, found.end - found.start, ...add);
  else {
    let at = outsideCode(lines).find((i) => /^##\s/.test(lines[i])) ?? lines.length;
    let back = at;
    while (back > 0 && !lines[back - 1].trim()) back--;
    if (/^(-{3,}|\*{3,})$/.test(lines[back - 1]?.trim() ?? '')) at = back - 1;
    const before = at > 0 && lines[at - 1].trim() ? [''] : [];
    lines.splice(at, 0, ...before, ...add, '');
  }
  return lines.join(eol);
}

export const normalizeUrl = (url) => String(url).replace(/[?#].*$/, '').replace(/\/+$/, '');

export const noteLinks = (text) => [...text.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]);
const isNote = (url) => url.startsWith(`${config.notes.url}/`) || url === config.notes.url;

export function checkPanel(post) {
  const notes = post.data.notes ?? [];
  const found = findPanel(post.body);
  if (!found) return notes.length ? ["notes is set but the body has no \"Sujeet's Notes\" panel (cli.mjs notes-panel)"] : [];
  const errors = [];
  const linked = new Set(noteLinks(found.text).map(normalizeUrl));
  const listed = new Set(notes.map((n) => normalizeUrl(n.url)));
  for (const url of listed) if (!linked.has(url)) errors.push(`note is not linked in the Sujeet's Notes panel: ${url}`);
  for (const url of linked) if (isNote(url) && !listed.has(url)) errors.push(`panel links a note that is not in frontmatter notes: ${url}`);
  return errors;
}
