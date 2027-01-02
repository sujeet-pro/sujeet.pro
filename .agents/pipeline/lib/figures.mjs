// Figures in a post body: the image line and the "Image description" note under it (content.md#figures).

const IMAGE_LINE = /^!\[.*\]\(\s*(?:\.\/)?(_assets\/[^)\s]+)(?:\s+"([^"]*)")?\s*\)\s*$/;
const MARKER = /^>\s*\[!NOTE\]\s*$/i;
const TITLE = /^>\s*\*\*Image description\*\*\s*$/;

/** Indexes of the lines that are not in fenced code. */
function proseLines(lines) {
  const out = new Set();
  let fence = null;
  lines.forEach((line, i) => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (mark && (!fence || mark.startsWith(fence))) fence = fence ? null : mark;
    else if (!fence) out.add(i);
  });
  return out;
}

/** The description note that starts on line `i`, as `{ start, end, text }`. */
function noteAt(lines, i) {
  if (!MARKER.test((lines[i] ?? '').trimEnd())) return null;
  let title = i + 1;
  while (/^>\s*$/.test(lines[title] ?? '')) title++;
  if (!TITLE.test((lines[title] ?? '').trimEnd())) return null;
  let end = title + 1;
  while (lines[end]?.startsWith('>')) end++;
  const text = lines.slice(title + 1, end).map((l) => l.replace(/^> ?/, '')).join('\n').trim();
  return { start: i, end, text };
}

const split = (body) => body.split(/\r?\n/);

/**
 * Figures on a line of their own, each with the note directly under it (or null), and the description notes that
 * do not follow an image.
 */
export function scanFigures(body) {
  const lines = split(body);
  const prose = proseLines(lines);
  const figures = [];
  const claimed = new Set();
  for (const i of prose) {
    const m = IMAGE_LINE.exec(lines[i]);
    if (!m) continue;
    let next = i + 1;
    while (next < lines.length && !lines[next].trim()) next++;
    const note = noteAt(lines, next);
    if (note) claimed.add(note.start);
    const file = m[1].split('/').pop();
    figures.push({ line: i, url: `./${m[1]}`, id: file.replace(/(\.(desktop|mobile)\.(light|dark))?\.\w+$/, ''), caption: m[2]?.trim() || null, note });
  }
  const orphans = [...prose].filter((i) => !claimed.has(i) && noteAt(lines, i)).map((i) => i + 1);
  return { figures, orphans };
}

/** The body without its description notes: what the post says in prose. */
export function stripDescriptions(body) {
  const lines = split(body);
  const notes = scanFigures(body).figures.map((f) => f.note).filter(Boolean);
  for (const { start, end } of notes.reverse()) {
    const from = start > 0 && !lines[start - 1].trim() ? start - 1 : start;
    lines.splice(from, end - from);
  }
  return lines.join(body.includes('\r\n') ? '\r\n' : '\n');
}

/**
 * `text` with a description note added under figure `id`, or null when there is nothing to do: no such image line,
 * or it already has a note. A written note is never replaced. `text` may be a whole file, frontmatter included.
 */
export function addDescription(text, id, description) {
  const figure = scanFigures(text).figures.find((f) => f.id === id && !f.note);
  if (!figure || !description?.trim()) return null;
  const lines = split(text);
  const quoted = description.trim().split(/\r?\n/).map((l) => (l ? `> ${l}` : '>'));
  const after = lines[figure.line + 1]?.trim() ? [''] : [];
  lines.splice(figure.line + 1, 0, '', '> [!NOTE]', '> **Image description**', '>', ...quoted, ...after);
  return lines.join(text.includes('\r\n') ? '\r\n' : '\n');
}
