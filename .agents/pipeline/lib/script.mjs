// Parse/serialize .gen/audio/script.md (frontmatter + `## Chapter` blocks of plain paragraphs).
import YAML from 'yaml';
import GithubSlugger from 'github-slugger';

export const AUDIO_TAG_RE = /\[(?:[a-z][a-z ,'-]{1,40})\]\s*/gi;

/** Text for engines that do not perform ElevenLabs audio tags. */
export const stripAudioTags = (s) => s.replace(AUDIO_TAG_RE, '').replace(/\s+/g, ' ').trim();

export function parseScript(raw) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  const meta = m ? (YAML.parse(m[1]) ?? {}) : {};
  const body = m ? raw.slice(m[0].length) : raw;
  const slugger = new GithubSlugger();
  const chapters = [];
  let cur = null;
  for (const block of body.split(/\r?\n\s*\r?\n/)) {
    const text = block.trim();
    if (!text) continue;
    const h = /^##\s+(.+)$/m.exec(text);
    if (h && text.startsWith('##')) {
      const title = h[1].trim();
      cur = { id: slugger.slug(title), title, paragraphs: [] };
      chapters.push(cur);
      const rest = text.slice(h[0].length).trim();
      if (rest) cur.paragraphs.push(rest.replace(/\s*\n\s*/g, ' '));
      continue;
    }
    if (!cur) {
      cur = { id: 'intro', title: 'Intro', paragraphs: [] };
      chapters.push(cur);
    }
    cur.paragraphs.push(text.replace(/\s*\n\s*/g, ' '));
  }
  return { meta, chapters };
}

export function serializeScript(meta, chapters) {
  const fm = YAML.stringify(meta, { lineWidth: 0 }).trim();
  const body = chapters.map((c) => [`## ${c.title}`, ...c.paragraphs].join('\n\n')).join('\n\n');
  return `---\n${fm}\n---\n\n${body}\n`;
}

export const wordCount = (s) => s.split(/\s+/).filter(Boolean).length;

/** Split a paragraph at its audio tags: local engines cannot perform them, but some map to a pause before the text. */
export function tagSegments(paragraph) {
  const out = [];
  let tags = [];
  for (const part of paragraph.split(/(\[[a-z][a-z ,'-]{1,40}\])/gi)) {
    if (/^\[[a-z][a-z ,'-]{1,40}\]$/i.test(part)) tags.push(part.slice(1, -1).toLowerCase());
    else {
      const text = part.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      out.push({ tags, text });
      tags = [];
    }
  }
  return out;
}

/** One sentence per entry; sentences shorter than minWords join the next one (the last joins the previous). */
export function sentenceChunks(text, minWords = 1) {
  const sentences = text.split(/(?<=[.!?…]["'”’)]?)\s+(?=["'“‘(]?[A-Z0-9])/).map((s) => s.trim()).filter(Boolean);
  const out = [];
  let carry = '';
  for (const s of sentences) {
    const joined = carry ? `${carry} ${s}` : s;
    if (wordCount(joined) < minWords) carry = joined;
    else {
      out.push(joined);
      carry = '';
    }
  }
  if (carry) out.length ? (out[out.length - 1] += ` ${carry}`) : out.push(carry);
  return out;
}
