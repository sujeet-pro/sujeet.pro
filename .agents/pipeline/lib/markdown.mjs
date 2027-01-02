// Markdown → structured plain text (headings with the same slugs the site generates, sections, images, links).
import { marked } from 'marked';
import GithubSlugger from 'github-slugger';
import { stripDescriptions } from './figures.mjs';

function inlineText(tokens = []) {
  let out = '';
  for (const t of tokens) {
    if (t.type === 'image') out += t.text || '';
    else if (t.tokens) out += inlineText(t.tokens);
    else if (t.type === 'br') out += ' ';
    else if (t.type === 'codespan') out += t.text;
    else if (t.type === 'escape') out += t.text;
    else if (t.type === 'html') continue;
    else out += t.text ?? t.raw ?? '';
  }
  return out;
}

const clean = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

function blockText(t, acc) {
  switch (t.type) {
    case 'paragraph':
    case 'text':
      acc.push(clean(inlineText(t.tokens ?? [{ type: 'text', text: t.text }])));
      break;
    case 'list':
      for (const item of t.items) {
        const parts = [];
        for (const sub of item.tokens ?? []) blockText(sub, parts);
        acc.push(`- ${parts.join(' ')}`);
      }
      break;
    case 'blockquote':
      for (const sub of t.tokens ?? []) blockText(sub, acc);
      break;
    case 'table': {
      const head = t.header.map((h) => clean(inlineText(h.tokens)));
      for (const row of t.rows) {
        acc.push(row.map((cell, i) => `${head[i]}: ${clean(inlineText(cell.tokens))}`).join('; ') + '.');
      }
      break;
    }
    case 'code':
      acc.push('[code sample]');
      break;
    default:
      break;
  }
}

function collect(tokens, kind, out = []) {
  for (const t of tokens) {
    if (t.type === kind) out.push(t);
    if (t.tokens) collect(t.tokens, kind, out);
    if (t.items) for (const i of t.items) collect(i.tokens ?? [], kind, out);
    if (t.type === 'table') for (const c of [...t.header, ...t.rows.flat()]) collect(c.tokens ?? [], kind, out);
  }
  return out;
}

/**
 * @returns {{ title?: string, headings: Array<{depth:number,text:string,slug:string}>, intro: string,
 *   sections: Array<{title:string, slug:string, text:string, markdown:string}>, plainText: string,
 *   wordCount: number, images: Array<{alt:string,url:string}>, links: Array<{text:string,url:string}> }}
 */
export function analyzeMarkdown(body) {
  // Image descriptions belong to their figures, not to the prose (word count, monologue, agent notes).
  const tokens = marked.lexer(stripDescriptions(body), { gfm: true });
  const slugger = new GithubSlugger();
  const headings = [];
  const sections = [];
  let title;
  let intro = [];
  let current = null;
  for (const t of tokens) {
    if (t.type === 'heading') {
      const text = clean(inlineText(t.tokens));
      if (t.depth === 1 && !title && headings.length === 0) {
        title = text;
        continue;
      }
      const slug = slugger.slug(text);
      headings.push({ depth: t.depth, text, slug });
      if (t.depth === 2) {
        current = { title: text, slug, text: [], markdown: [] };
        sections.push(current);
        continue;
      }
      (current ? current.text : intro).push(text + '.');
      if (current) current.markdown.push(t.raw);
      continue;
    }
    const acc = [];
    blockText(t, acc);
    if (current) {
      current.text.push(...acc);
      current.markdown.push(t.raw);
    } else intro.push(...acc);
  }
  const sectionsOut = sections.map((s) => ({ ...s, text: s.text.filter(Boolean).join('\n'), markdown: s.markdown.join('').trim() }));
  const introText = intro.filter(Boolean).join('\n');
  const plainText = [introText, ...sectionsOut.map((s) => `${s.title}.\n${s.text}`)].join('\n\n');
  return {
    title,
    headings,
    intro: introText,
    sections: sectionsOut,
    plainText,
    wordCount: plainText.split(/\s+/).filter(Boolean).length,
    images: collect(tokens, 'image').map((i) => ({ alt: i.text, url: i.href })),
    links: collect(tokens, 'link').map((l) => ({ text: clean(inlineText(l.tokens)), url: l.href })),
  };
}

/** Body for agents: drop the leading H1, turn images into alt text, make relative links absolute. */
export function markdownForAgents(body, postUrl) {
  return body
    .replace(/^\s*#\s+.+\n+/, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt) => `*[Figure: ${alt}]*`)
    .replace(/\]\((\.{1,2}\/[^)]+)\)/g, (_m, href) => `](${new URL(href.replace(/(?:index|README)\.md(#.*)?$/, '$1'), postUrl).href})`)
    .trim();
}
