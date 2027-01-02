// Remark plugins that keep content plain GFM while the site adds presentation.
import { visit, SKIP } from 'unist-util-visit';

/** Posts start with `# Title` for GitHub readability; the layout renders the title, so drop the leading H1. */
export function remarkStripLeadingH1() {
  return (tree) => {
    const first = tree.children?.[0];
    if (first?.type === 'heading' && first.depth === 1) tree.children.shift();
  };
}

const ASSET_IMAGE_RE = /^(?:\.\/)?_assets\/.+\.(png|jpe?g|webp)$/i;

export const DESCRIPTION_TITLE = 'Image description';

/**
 * Plain Markdown images from `_assets/` become `<sp-figure>` placeholders, which the post layout renders as
 * themed figures (src/lib/media/figures.ts). An "Image description" note directly after the image moves into
 * the placeholder. Linked images and images in tables or headings stay ordinary.
 */
export function remarkFigures() {
  const isFigure = (node) => node.type === 'image' && ASSET_IMAGE_RE.test(node.url);
  const placeholder = (node) => ({
    type: 'paragraph',
    data: {
      hName: 'sp-figure',
      hProperties: {
        dataSp: Buffer.from(JSON.stringify({ src: node.url, alt: node.alt ?? '', title: node.title ?? undefined })).toString('base64url'),
      },
    },
    children: [],
  });
  return (tree) => {
    visit(tree, 'paragraph', (node, index, parent) => {
      if (!parent || typeof index !== 'number' || !node.children.some(isFigure)) return;
      // A figure is block content: split the paragraph around each image.
      const blocks = [];
      let text = [];
      const flush = () => {
        if (text.some((c) => c.type !== 'break' && !(c.type === 'text' && !c.value.trim()))) {
          blocks.push({ type: 'paragraph', children: text });
        }
        text = [];
      };
      for (const child of node.children) {
        if (isFigure(child)) {
          flush();
          blocks.push(placeholder(child));
        } else text.push(child);
      }
      flush();
      const last = blocks.at(-1);
      const next = parent.children[index + 1];
      const alert = last?.data?.hName === 'sp-figure' && next ? readAlert(next) : undefined;
      if (alert?.kind === 'NOTE' && alert.title?.length === 1 && alert.title[0].value?.trim() === DESCRIPTION_TITLE) {
        last.children = alert.body;
        parent.children.splice(index + 1, 1);
      }
      parent.children.splice(index, 1, ...blocks);
      return [SKIP, index + blocks.length];
    });
  };
}

const ALERTS = {
  NOTE: 'Note',
  TIP: 'Tip',
  IMPORTANT: 'Important',
  WARNING: 'Warning',
  CAUTION: 'Caution',
};
const ALERT_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\r?\n|$)/i;

/**
 * A blockquote read as a GitHub alert, without changing it: its type, the lone bold first paragraph that
 * replaces the default title (if any), and the body.
 */
function readAlert(node) {
  if (node.type !== 'blockquote') return undefined;
  const [first, ...rest] = node.children ?? [];
  const text = first?.type === 'paragraph' ? first.children?.[0] : undefined;
  if (text?.type !== 'text') return undefined;
  const m = ALERT_RE.exec(text.value);
  if (!m) return undefined;
  const value = text.value.slice(m[0].length);
  const inline = value ? [{ ...text, value }, ...first.children.slice(1)] : first.children.slice(1);
  let body = inline.length ? [{ ...first, children: inline }, ...rest] : rest;
  const lead = body[0];
  let title;
  if (body.length > 1 && lead.type === 'paragraph' && lead.children.length === 1 && lead.children[0].type === 'strong') {
    title = lead.children[0].children;
    body = body.slice(1);
  }
  return { kind: m[1].toUpperCase(), title, body };
}

/**
 * GitHub alerts (`> [!NOTE]` …) → `<aside class="sp-alert sp-alert-note">`, named by its title. A first paragraph
 * that is only `**bold**`, with a body after it, replaces the default title.
 */
export function remarkGfmAlerts() {
  return (tree) => {
    let count = 0;
    visit(tree, 'blockquote', (node) => {
      const alert = readAlert(node);
      if (!alert) return;
      const { kind } = alert;
      const id = `sp-alert-${++count}-title`;
      node.children = [
        {
          type: 'paragraph',
          data: { hProperties: { className: ['sp-alert-title'], id } },
          children: alert.title ?? [{ type: 'text', value: ALERTS[kind] }],
        },
        ...alert.body,
      ];
      node.data = {
        ...node.data,
        hName: 'aside',
        hProperties: {
          className: ['sp-alert', `sp-alert-${kind.toLowerCase()}`],
          role: 'note',
          ariaLabelledBy: [id],
        },
      };
    });
  };
}

/** Relative links to other posts (`../other/index.md`) become site URLs (`../other/`). */
export function remarkRelativeMdLinks() {
  return (tree) => {
    visit(tree, 'link', (node) => {
      if (typeof node.url !== 'string' || /^[a-z]+:|^#|^\//i.test(node.url)) return;
      const m = /^(.*?)(?:index|README)\.md(#.*)?$/.exec(node.url);
      if (m) node.url = `${m[1] || './'}${m[2] ?? ''}`;
    });
  };
}
