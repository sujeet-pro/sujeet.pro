// Accessibility additions to rendered post HTML, applied at page-render time: heading anchors, table headers,
// captions and scroll wrappers, named code blocks and task-list checkboxes. Content stays plain GFM.
import { escapeHtml } from '../media/picture.ts';

const textOf = (html: string): string => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
/** Text taken from HTML is already entity-encoded; only a bare quote can break out of an attribute. */
const attr = (text: string): string => text.replace(/"/g, '&quot;');

/** `data-sp-scroll` marks a box that may scroll: BaseLayout keeps these attributes only while it does. */
const scrollRegion = (label: string): string => `data-sp-scroll role="region" aria-label="${label}" tabindex="0"`;

const HEADING_RE = /<h([2-4]) id="([^"]+)">([\s\S]*?)<\/h\1>/g;
// A paragraph that is only bold text, directly above a table, is that table's title.
const TABLE_RE = /(?:<p><strong>((?:(?!<\/p>)[\s\S])*?)<\/strong><\/p>\s*)?<table>([\s\S]*?)<\/table>/g;
const PRE_RE = /<pre ([^>]*?)\s*tabindex="0"([^>]*)>/g;
const TASK_RE = /<input type="checkbox"( checked)? disabled>/g;

export function enhanceProse(html: string): string {
  const used = new Map<string, number>();
  const unique = (label: string) => {
    const n = (used.get(label) ?? 0) + 1;
    used.set(label, n);
    return n === 1 ? label : `${label} (${n})`;
  };

  let heading = '';
  return (
    html
      // Headings and tables in one pass, so a table can be named after the heading above it.
      .replace(new RegExp(`${HEADING_RE.source}|${TABLE_RE.source}`, 'g'), (match, level, id, inner, title, table) => {
        if (level) {
          heading = textOf(inner);
          // The link sits beside the heading, so the heading's own name stays its text.
          return (
            `<div class="sp-heading sp-heading-${level}">${match}` +
            `<a class="sp-anchor" href="#${id}" aria-label="Link to section: ${attr(heading)}" data-pagefind-ignore>` +
            '<span aria-hidden="true">#</span></a></div>'
          );
        }
        const name = title ? textOf(title) : heading;
        const caption = title ? `<caption>${title}</caption>` : '';
        const body = table.replace(/<th(?=[\s>])/g, '<th scope="col"');
        const label = unique(attr(name ? `Table: ${name}` : 'Table'));
        return `<div class="sp-table-wrap" ${scrollRegion(label)}><table>${caption}${body}</table></div>`;
      })
      .replace(PRE_RE, (_, before: string, after: string) => {
        const lang = /data-language="([^"]*)"/.exec(`${before}${after}`)?.[1];
        const label = unique(lang && lang !== 'plaintext' ? `Code: ${escapeHtml(lang)}` : 'Code');
        return `<pre ${before}${after} ${scrollRegion(label)}>`;
      })
      .replace(TASK_RE, (_, checked?: string) => {
        const label = checked ? 'Completed task' : 'Open task';
        return `<input type="checkbox"${checked ?? ''} disabled aria-label="${label}">`;
      })
  );
}
