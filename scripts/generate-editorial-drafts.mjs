#!/usr/bin/env node
// Initial, additive scaffold from the owner's topic plan. Existing article content is not replaced;
// only an unchanged, exact generated legacy-source block may be corrected on a rerun.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMP_PLAN = path.join(ROOT, '.temp', 'topics.md');
const PLAN = path.join(ROOT, 'docs', 'editorial-topic-plan.md');
const ARTICLE_ROOT = path.join(ROOT, 'src', 'articles');
const SERIES_PATH = path.join(ROOT, 'src', 'series', 'series.json');
const TODAY = new Date().toISOString().slice(0, 10);

if (!fs.existsSync(PLAN)) {
  if (!fs.existsSync(TEMP_PLAN)) throw new Error(`Missing topic plan: ${TEMP_PLAN}`);
  fs.mkdirSync(path.dirname(PLAN), { recursive: true });
  fs.copyFileSync(TEMP_PLAN, PLAN);
}
const source = fs.readFileSync(PLAN, 'utf8');
const lines = source.split(/\r?\n/);

const clean = (value) => String(value ?? '').trim().replace(/^\*\*(.*)\*\*$/, '$1').replace(/^`(.*)`$/, '$1');
const plainTitle = (value) => clean(value).replace(/^[“"](.+)[”"]$/, '$1').replace(/\s+/g, ' ');
const slugify = (value) => clean(value).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const markdownText = (value) => String(value ?? '').replace(/</g, '&lt;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');

function parseTable(linesInSection) {
  let headers;
  const rows = [];
  for (const line of linesInSection) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.replace(/^\|/, '').replace(/\|$/, '').split('|').map(clean);
    if (cells.every((cell) => /^:?-{3,}:?$/.test(cell))) continue;
    if (!headers) {
      headers = cells;
      continue;
    }
    rows.push(Object.fromEntries(headers.map((header, i) => [header, cells[i] ?? ''])));
  }
  return rows;
}

function sectionBounds(headingIndex, depth) {
  let end = lines.length;
  const nextHeading = new RegExp(`^#{1,${depth}}\\s`);
  for (let i = headingIndex + 1; i < lines.length; i++) {
    if (nextHeading.test(lines[i])) {
      end = i;
      break;
    }
  }
  return end;
}

function findHeading(fragment, depth) {
  const prefix = '#'.repeat(depth);
  return lines.findIndex((line) => line.startsWith(`${prefix} `) && line.toLowerCase().includes(fragment.toLowerCase()));
}

function rowsForHeading(fragment, depth) {
  const start = findHeading(fragment, depth);
  if (start < 0) throw new Error(`Could not find heading: ${fragment}`);
  return parseTable(lines.slice(start + 1, sectionBounds(start, depth)));
}

function introductoryText(fragment, depth) {
  const start = findHeading(fragment, depth);
  if (start < 0) return '';
  const end = sectionBounds(start, depth);
  const text = lines.slice(start + 1, end).find((line) => /^Goal:/.test(line.trim()));
  return text ? text.trim().replace(/^Goal:\s*/, '') : '';
}

function addSeries(definition) {
  const existing = seriesBySlug.get(definition.slug);
  if (existing) {
    definition.articles = [...new Set([...existing.articles, ...definition.articles])];
    definition.pillarSlug ??= existing.pillarSlug;
    definition.title = existing.title || definition.title;
    definition.description = existing.description || definition.description;
    Object.assign(existing, definition);
    return existing;
  }
  seriesBySlug.set(definition.slug, definition);
  seriesData.push(definition);
  return definition;
}

const seriesData = JSON.parse(fs.readFileSync(SERIES_PATH, 'utf8'));
const seriesBySlug = new Map(seriesData.map((entry) => [entry.slug, entry]));
const topicEntries = [];
const groups = new Map();
const legacyTitleHints = new Map([
  ['F2.1', 'Storage Choices'],
]);

function sourceTitlesFor(article) {
  const named = sourceParts(article.legacySource);
  return named.length > 0 ? named : (legacyTitleHints.has(article.itemId) ? [legacyTitleHints.get(article.itemId)] : []);
}

function createGroup({ slug, title, description, pillar = false }) {
  const group = { slug, title, description, pillar, articles: [] };
  groups.set(slug, group);
  return group;
}

function addTopic(group, spec) {
  const title = plainTitle(spec.title);
  const slug = slugify(`${group.slug}-${spec.itemId}-${title}`);
  const article = {
    ...spec,
    title,
    slug,
    seriesSlug: group.slug,
    seriesTitle: group.title,
    summary: `AI-generated, self-contained outline for ${title}. It frames ${spec.scope || title} as a decision for Northloom and proposes a lab about ${spec.lab}.`,
  };
  topicEntries.push(article);
  group.articles.push(article);
  return article;
}

// Foundations track.
const foundations = createGroup({
  slug: 'foundations',
  title: 'Foundations',
  description: 'Self-contained base-knowledge articles, written just ahead of the vertical posts that need them.',
});
for (const row of rowsForHeading('Foundations track:', 2)) {
  addTopic(foundations, {
    itemId: clean(row['#']),
    title: row.Post,
    archetype: 'standard',
    scope: row.Post,
    outcome: 'Velocity (proposed; owner review required)',
    coverage: row.Post,
    lab: row.Lab,
    legacySource: row.Source,
    prerequisites: row['Needed by'],
    track: 'foundations',
  });
}

// Vertical series and their separately named pillar posts.
const verticalConfig = new Map([
  [1, { slug: 'catalog-intelligence', archetype: 'business-story' }],
  [2, { slug: 'seo-at-catalog-scale', archetype: 'standard' }],
  [3, { slug: 'answer-engine-optimization', archetype: 'standard' }],
  [4, { slug: 'experimentation-and-metrics', archetype: 'standard' }],
  [5, { slug: 'product-search-and-discovery', archetype: 'standard' }],
  [6, { slug: 'recommendations-and-personalization', archetype: 'standard' }],
  [7, { slug: 'marketing-and-growth-engineering', archetype: 'business-story' }],
  [8, { slug: 'identity-privacy-and-pii', archetype: 'standard' }],
]);

const verticalGroups = new Map();
for (let i = 0; i < lines.length; i++) {
  const match = /^###\s+(\d+)\.\s+(.+)$/.exec(lines[i].trim());
  if (!match) continue;
  const order = Number(match[1]);
  if (!verticalConfig.has(order) || i < findHeading('Vertical series', 2)) continue;
  const config = verticalConfig.get(order);
  const header = clean(match[2]);
  const goal = lines.slice(i + 1, sectionBounds(i, 3)).find((line) => /^Goal:/.test(line.trim()))?.trim().replace(/^Goal:\s*/, '') ?? header;
  const group = createGroup({ slug: config.slug, title: header.split(':')[0], description: goal });
  verticalGroups.set(order, group);
  for (const row of parseTable(lines.slice(i + 1, sectionBounds(i, 3)))) {
    const id = clean(row['#']);
    if (!/^\d+\.\d+$/.test(id)) continue;
    addTopic(group, {
      itemId: id,
      title: row['Article (the problem)'],
      archetype: config.archetype,
      scope: row['What it covers'],
      outcome: row['Outcome lever'],
      coverage: row['What it covers'],
      lab: row['Interactive / POC'],
      legacySource: '',
      prerequisites: '',
      track: 'vertical',
    });
  }
}

const pillarRows = rowsForHeading('Fit with sujeet.pro: pillars', 2);
for (const row of pillarRows) {
  const order = Number(/^\s*(\d+)/.exec(row.Series)?.[1]);
  const group = verticalGroups.get(order);
  if (!group) continue;
  const firstDeepDive = group.articles[0];
  const archetype = /`(design-x|business-story)`/.exec(row['Pillar post (archetype `design-x` or `business-story`)'] ?? '')?.[1] ?? 'business-story';
  const pillar = addTopic(group, {
    itemId: `P${order}`,
    title: row['Pillar post (archetype `design-x` or `business-story`)'],
    archetype,
    scope: row['Ladder sketch'],
    outcome: firstDeepDive?.outcome ?? 'Velocity (proposed; owner review required)',
    coverage: row['Ladder sketch'],
    lab: `An evolution-level selector that compares the proposed phases in this ladder; this interaction is not implemented yet.`,
    legacySource: '',
    prerequisites: '',
    track: 'series pillar',
  });
  group.articles.splice(group.articles.indexOf(pillar), 1);
  group.articles.unshift(pillar);
  group.pillarSlug = pillar.slug;
}

// Building-block mini-series: one pillar outline plus an independent outline per listed part.
const buildRows = rowsForHeading('Build your own: building blocks', 2);
let buildIndex = 0;
for (const row of buildRows) {
  buildIndex++;
  const title = plainTitle(row['Mini-series']);
  const slug = slugify(title);
  const group = createGroup({
    slug,
    title,
    description: `Build each part as a working component for ${row['E-commerce tie-in']}; compare with a production system only after a reproducible benchmark exists.`,
    pillar: true,
  });
  const parts = row.Parts.split(' · ').map(clean).filter(Boolean);
  const pillar = addTopic(group, {
    itemId: `BP${buildIndex}`,
    title,
    archetype: 'building-block',
    scope: `${parts.length} planned parts: ${parts.join('; ')}`,
    outcome: 'Velocity (proposed; owner review required)',
    coverage: row['E-commerce tie-in'],
    lab: 'A part selector that exposes the state and behavior of each built step; no runnable implementation exists yet.',
    legacySource: `Leans on existing articles: ${row['Leans on existing articles']}`,
    prerequisites: '',
    track: 'building-block pillar',
  });
  group.pillarSlug = pillar.slug;
  group.articles.splice(group.articles.indexOf(pillar), 1);
  group.articles.unshift(pillar);
  parts.forEach((part, partIndex) => addTopic(group, {
    itemId: `B${buildIndex}.${partIndex + 1}`,
    title: `${title}: ${part}`,
    archetype: 'building-block',
    scope: part,
    outcome: 'Velocity (proposed; owner review required)',
    coverage: `${part}. E-commerce tie-in: ${row['E-commerce tie-in']}.`,
    lab: `A runnable, keyboard-accessible build step for ${part}, followed by a documented correctness check; this is a proposal, not an existing lab.`,
    legacySource: `Leans on existing articles: ${row['Leans on existing articles']}`,
    prerequisites: '',
    track: 'building-block',
  }));
}

// E-commerce design scenarios.
const designGoal = introductoryText('Design e-commerce', 2) || 'Scenario-driven system designs for e-commerce flows, each scoped around one difficult decision and its evolution triggers.';
const designGroup = createGroup({ slug: 'design-ecommerce', title: 'Design e-commerce', description: designGoal });
for (const row of rowsForHeading('Design e-commerce', 2)) {
  const id = clean(row['#']);
  if (!/^10\.\d+$/.test(id)) continue;
  addTopic(designGroup, {
    itemId: id,
    title: row.Scenario,
    archetype: 'design-x',
    scope: row['The hard part'],
    outcome: row['Outcome lever'],
    coverage: row['The hard part'],
    lab: `An evolution-level selector and failure-injection proposal focused on ${row['The hard part']}; no runnable lab exists yet.`,
    legacySource: '',
    prerequisites: '',
    track: 'design scenario',
  });
}

// Capstones.
const capstoneGroup = createGroup({
  slug: 'capstones',
  title: 'Capstones',
  description: 'End-to-end case studies that join earlier topics while preserving a self-contained brief and decision.',
});
const capstoneLevers = ['Revenue', 'Velocity', 'Revenue', 'Risk'];
rowsForHeading('Capstones and roadmap', 2).forEach((row, i) => {
  if (!row.Capstone) return;
  addTopic(capstoneGroup, {
    itemId: `11.${i + 1}`,
    title: row.Capstone,
    archetype: 'business-story',
    scope: row.Combines,
    outcome: `${capstoneLevers[i]} (proposed; owner review required)`,
    coverage: `${row['The headline outcome']}. Combines topics ${row.Combines}.`,
    lab: `An end-to-end phase and metric walkthrough for ${row['The headline outcome']}; this is a proposed interaction only.`,
    legacySource: '',
    prerequisites: row.Combines,
    track: 'capstone',
  });
});

// Put each group into the validated series catalog; article order starts with its pillar where one exists.
for (const group of groups.values()) {
  const articleSlugs = group.articles.map((article) => article.slug);
  addSeries({
    slug: group.slug,
    title: group.title,
    description: group.description,
    ...(group.pillarSlug ? { pillarSlug: group.pillarSlug } : {}),
    articles: articleSlugs,
  });
}

function articleBody(article) {
  const text = markdownText;
  const sourceTitles = sourceTitlesFor(article);
  const sourceCandidates = sourceTitles.length > 0
    ? `\n${sourceTitles.map((title) => `- ${text(title)}`).join('\n')}\n`
    : '\n- No specific v6 article was named for this topic in the source plan.\n';
  const extraScope = article.coverage && article.coverage !== article.scope
    ? `\n**Additional scope:** ${text(article.coverage)}\n`
    : '';
  return `> **Planning status:** AI-generated outline in phase \`idea\`. It has not been owner-reviewed or fact-checked. The lab below is proposed; no runnable implementation or result exists yet.\n\n## Summary\n\n${text(article.summary)}\n\n## Reader contract\n\nThis post will define its own problem, constraints, terms, options, decision, trade-offs, metric, and evidence. It must remain useful without reading another post; prerequisite links may add depth but cannot carry required context.\n\n## Situation to resolve\n\nFrame a specific Northloom decision around **${text(article.title)}**. Start from the request as it arrives, list the unanswered questions and stakeholders, and distinguish known constraints from assumptions. No production outcome is claimed.\n\n**Proposed primary outcome lever:** ${text(article.outcome)}. Choose one during discussion if the source plan lists more than one.\n\n**Design frame:** Northloom is fictional. The topic plan supplies 50M MAU and 20K average page views/min; the 100K page views/min peak is \`ASSUMPTION:\` (5× average), and 20K SKUs / 100K variants are \`ASSUMPTION:\`. State units per minute and recompute every derived number before publication.\n\n## Decision scope\n\n${text(article.scope)}\n${extraScope}\nThe article should compare realistic options, including the smallest viable choice, then state why the proposed pick fits the current constraint, what it defers, who owns the trade-off, and what observable signal would change the decision.\n\n## Proposed lab specification (not implemented)\n\n- **Question:** ${text(article.lab)}\n- **Inputs and defaults:** Specify in the build phase; use only sourced or explicitly labelled assumptions.\n- **Outputs:** Make the decision consequence visible, not decorative.\n- **Model and data:** Document the algorithm, sample data, source, and arithmetic before adding controls.\n- **Accessibility:** Keyboard operation and offline behavior are required.\n\n## Planned article sections\n\n1. Summary and mental model.\n2. Situation, clarifying questions, constraints, and success/guardrail metrics.\n3. Up to three foundations, with their context restated here.\n4. Candidate options, mechanisms, trade-offs, time to first value, and sourced cost.\n5. Decision matrix, rejected option, and what would change the call.\n6. Independently useful phases, adopters, costs, budget guardrails, and exit signals.\n7. Implementation, data flow, scale breakpoints, ownership, rollout, and rollback.\n8. Failure modes, day-2 operations, metric direction, glossary, and references.\n\n## Legacy material to inspect\n${sourceCandidates}\nCandidate titles are navigation aids, not verified evidence. Check \`docs/legacy-v6-source-map.md\` for exact local file matches. Recompute legacy calculations and independently verify mutable claims against primary sources before using them.\n\n## Open work\n\n- Confirm the brief, one primary outcome lever, adopter, scope, and archetype with the owner.\n- Research every consequential factual claim; cite primary sources or leave it as an explicit research task.\n- Agree the phase ladder and deferrals before prototyping.\n- Implement and test the lab only after its question, model, inputs, and data are agreed.\n- Do not mark this draft published without explicit owner approval.\n`;
}

let createdArticles = 0;
for (const article of topicEntries) {
  const directory = path.join(ARTICLE_ROOT, article.slug);
  const manifestPath = path.join(directory, 'article.json');
  const pagePath = path.join(directory, 'pages', 'index.mdx');
  if (fs.existsSync(manifestPath) || fs.existsSync(pagePath)) continue;
  const summary = article.summary;
  const manifest = {
    slug: article.slug,
    archetype: article.archetype,
    title: article.title,
    subtitle: 'AI-generated planning outline; owner, technical, and factual review required.',
    summary,
    phase: 'idea',
    primarySeries: article.seriesSlug,
    tags: [article.track, 'northloom-planning'],
    concepts: [],
    version: 1,
    updatedAt: TODAY,
    features: { audio: false, pdf: false, thumbnails: false },
    pages: [{ title: article.title, entry: 'pages/index.mdx', summary }],
  };
  fs.mkdirSync(path.dirname(pagePath), { recursive: true });
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(pagePath, articleBody(article));
  createdArticles++;
}

// Match only exact or unambiguous title-prefix references in the local legacy repository.
function normalizeTitle(value) {
  return plainTitle(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
function readLegacyIndex() {
  const root = path.resolve(ROOT, '../legacy-personal-site/v6/content/articles');
  if (!fs.existsSync(root)) return [];
  const entries = [];
  for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const readme = path.join(root, dir.name, 'README.md');
    if (!fs.existsSync(readme)) continue;
    const text = fs.readFileSync(readme, 'utf8');
    const titleLine = /^title:\s*(.+)$/m.exec(text)?.[1];
    if (!titleLine) continue;
    const title = titleLine.trim().replace(/^['"]|['"]$/g, '');
    entries.push({ title, file: path.relative(ROOT, readme).split(path.sep).join('/') });
  }
  return entries;
}
const legacyIndex = readLegacyIndex();
function sourceParts(value) {
  const source = clean(value)
    .replace(/^leans on existing articles:\s*/i, '')
    .replace(/^(?:rewrite|rewrites?)\s*:?\s*/i, '')
    .trim();
  if (!source || /^(?:new|rewrite)$/i.test(source)) return [];
  if (/^merges?\s/i.test(source)) return [source];
  return source.split(/;\s*|,\s*(?=[A-Z])/).map(clean).filter(Boolean);
}
function verifiedLegacyMatches(value) {
  return sourceParts(value).flatMap((candidate) => {
    const normalized = normalizeTitle(candidate);
    if (!normalized || /^(new|merges?\s)/i.test(normalized)) return [];
    const matches = legacyIndex.filter((entry) => {
      const title = normalizeTitle(entry.title);
      return title === normalized || title.startsWith(`${normalized} `) || normalized.startsWith(`${title} `);
    });
    return matches.length === 1 ? matches : [];
  });
}

const sourceSectionTail = '\nCandidate titles are navigation aids, not verified evidence. Check `docs/legacy-v6-source-map.md` for exact local file matches. Recompute legacy calculations and independently verify mutable claims against primary sources before using them.';
function legacySection(article) {
  const candidates = sourceTitlesFor(article);
  const sourceLines = candidates.length
    ? candidates.map((title) => `- ${markdownText(title)}`).join('\n')
    : '- No specific v6 article was named for this topic in the source plan.';
  return `\n## Legacy material to inspect\n\n${sourceLines}\n${sourceSectionTail}`;
}

// Correct only the exact machine-generated source block; leave any later author edits untouched.
for (const article of topicEntries) {
  const pagePath = path.join(ARTICLE_ROOT, article.slug, 'pages', 'index.mdx');
  if (!fs.existsSync(pagePath)) continue;
  const page = fs.readFileSync(pagePath, 'utf8');
  const heading = '## Legacy material to inspect';
  const start = page.indexOf(heading);
  const end = page.indexOf('\n## Open work', start);
  if (start < 0 || end < 0) continue;
  const currentSection = page.slice(start, end).trimEnd();
  const previousSource = article.legacySource
    ? `- ${markdownText(article.legacySource)}`
    : '- No specific v6 article was named for this topic in the source plan.';
  const previousSection = `${heading}\n\n${previousSource}\n\n${sourceSectionTail.trimStart()}`;
  if (currentSection === previousSection) {
    const updatedPage = `${page.slice(0, start)}${legacySection(article).trimStart()}${page.slice(end)}`;
    fs.writeFileSync(pagePath, updatedPage);
  }
}

function writeIfMissing(file, contents) {
  if (fs.existsSync(file)) return false;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
  return true;
}

const queue = [];
const queued = new Set();
const byItemId = new Map(topicEntries.map((article) => [article.itemId, article]));
function take(id) {
  const article = byItemId.get(id);
  if (article && !queued.has(article.slug)) {
    queued.add(article.slug);
    queue.push(article);
  }
}
function takeSeries(slug, excluded = []) {
  const omit = new Set(excluded);
  for (const article of groups.get(slug)?.articles ?? []) if (!omit.has(article.itemId)) take(article.itemId);
}

// Apply the owner's stated pilot and roadmap, then append all remaining entries in source/series order.
['F8.3', 'F8.4', '1.1', '1.2', '2.3', '4.1'].forEach(take);
['F8.6', 'F8.7', 'F1.1', 'F1.2', 'F1.3'].forEach(take);
['P1', 'P2', 'P3'].forEach(take);
takeSeries('catalog-intelligence', ['P1', '1.1', '1.2']);
takeSeries('seo-at-catalog-scale', ['P2', '2.3']);
takeSeries('answer-engine-optimization', ['P3']);
['F4.4', 'F7.1', 'F7.2', 'F7.3'].forEach(take);
['F8.1', 'F8.2', 'F4.3'].forEach(take);
take('P5');
takeSeries('product-search-and-discovery', ['P5']);
take('BP2');
takeSeries('build-search-engine', ['BP2']);
['F8.5', 'F2.5', 'F6.1', 'F6.2', 'F6.3', 'F8.8'].forEach(take);
take('P4');
takeSeries('experimentation-and-metrics', ['P4', '4.1']);
take('P6');
takeSeries('recommendations-and-personalization', ['P6']);
take('P8');
takeSeries('identity-privacy-and-pii', ['P8']);
take('BP1');
takeSeries('build-valkey-like-key-value-store', ['BP1']);
take('P7');
takeSeries('marketing-and-growth-engineering', ['P7']);
takeSeries('design-ecommerce');
takeSeries('capstones');
for (const article of topicEntries) take(article.itemId);

const queueRows = queue.map((article, index) =>
  `| ${index + 1} | ${article.itemId} | ${article.track} | ${article.seriesTitle} | ${article.title.replace(/\|/g, '\\|')} | \`${article.slug}\` | [ ] |`,
).join('\n');
const queueDoc = `# Editorial queue\n\nPick the first unchecked row unless the owner explicitly selects another topic. The order follows the pilot and roadmap in [the preserved topic plan](editorial-topic-plan.md); remaining topics retain their planned series order. This list tracks editorial completion only: every generated route remains \`phase: "idea"\` until moved through the article workflow.\n\nAll rows are AI-generated outline drafts, not reviewed articles. The lab column in each draft is a proposal, not an implemented feature. For verified legacy file matches, see [the v6 source map](legacy-v6-source-map.md).\n\n| Order | Topic ID | Track | Series | Topic | Draft slug | Finalized |\n| ---: | :--- | :--- | :--- | :--- | :--- | :---: |\n${queueRows}\n\nSelection rule: choose the first \`[ ]\`, review the local source and open facts, then update the article's phase and session log under \`ai-guidelines/workflows/article.md\`. Do not change \`phase\` to \`published\` based on a checked box.\n`;
writeIfMissing(path.join(ROOT, 'docs', 'editorial-queue.md'), queueDoc);

const sourceRows = topicEntries.filter((article) => article.legacySource || legacyTitleHints.has(article.itemId)).map((article) => {
  const candidates = sourceTitlesFor(article);
  const matches = verifiedLegacyMatches(candidates.join('; '));
  const fileList = matches.length
    ? [...new Set(matches.map((entry) => `\`${entry.file}\` (${entry.title})`))].join('<br>')
    : 'No exact or unambiguous title match; locate and review manually.';
  const sourceTitles = candidates.length ? candidates.join('; ') : 'No source title named in plan.';
  return `| ${article.itemId} | ${article.title.replace(/\|/g, '\\|')} | ${sourceTitles.replace(/\|/g, '\\|')} | ${fileList} |`;
});
const sourceMapDoc = `# Legacy v6 source map\n\nPaths in this map are included only when a local \`README.md\` title matched an explicit source title or a conservative title hint. A source title without an exact, unambiguous match remains a search hint; no file path is guessed.\n\nThe repository lives beside this project at \`../legacy-personal-site/v6/\`. Legacy content is reading material, not current fact validation. Recheck all figures and claims against primary sources before reuse.\n\n| Topic ID | sujeet.pro draft | Source title or hint | Verified local file(s) |\n| :--- | :--- | :--- | :--- |\n${sourceRows.join('\n')}\n`;
fs.writeFileSync(path.join(ROOT, 'docs', 'legacy-v6-source-map.md'), sourceMapDoc);

fs.writeFileSync(SERIES_PATH, `${JSON.stringify(seriesData, null, 2)}\n`);
console.log(`Editorial scaffold: ${createdArticles} article drafts created; ${topicEntries.length - createdArticles} existing topic drafts preserved; ${topicEntries.length} roadmap entries; ${queue.length} ordered queue rows; ${groups.size} series.`);