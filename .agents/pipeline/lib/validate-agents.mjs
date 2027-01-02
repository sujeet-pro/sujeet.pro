// Checks agent wiring: skills, rules, custom agents, guideline system-prompt blocks, relative links, and stale references.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { AGENTS_DIR, GUIDELINES_DIR, REPO_ROOT, SECTIONS, config, readPreset } from '../config.mjs';
import { KINDS_FILE, kinds } from './kinds.mjs';
import { fail, green, log } from './log.mjs';

const PIPELINE_GUIDELINES = ['image-plan', 'monologue-script', 'llms-file', 'writing'];
const REQUIRED_GUIDELINES = ['writing-engineering', 'writing-life', 'content', 'review', 'workflow', 'crosspost'];
/** Skills each content kind needs: `<kind>-post`, `<kind>-write`, `<kind>-review`; plus the shared router and cross-poster. */
const REQUIRED_SKILLS = ['post', 'post-crosspost', 'engineering-research'];
const KIND_SKILLS = ['post', 'write', 'review'];
const RULE_TRIGGERS = ['always_on', 'model_decision', 'glob', 'manual'];
const MAX_DESCRIPTION = 1024;
const STALE = [
  [/src\/blogs/, 'src/blogs (posts live in <section>/<…>/index.md)'],
  [/article\.json/, 'article.json (frontmatter only)'],
  [/\bai-guidelines\//, 'ai-guidelines/ (moved to .agents/guidelines/)'],
  [/pages\/index\.mdx/, 'pages/index.mdx (posts are plain index.md)'],
  [/#gh-(light|dark)-mode-only/, '#gh-*-mode-only (reference the desktop.dark figure; the site pairs the variants)'],
  [/Work in progress/i, 'WIP banner'],
  [/(<name>|\bx)\.(light|dark)\.(png|jpg|webp|<ext>|\()/, 'x.light.png naming (use <name>.<layout>.<theme>.<ext>)'],
  [/\bnoteSource\b/, 'noteSource (use notes: [{ url, title }])'],
  [/\bnotes:\s*\{\s*url/, 'notes: { url } object (notes is a list: [{ url, title }])'],
  [/Research notes\*{0,2} (panel|aside)|sp-notes-panel/i, 'fixed notes panel (write the "Sujeet\'s Notes" alert in the post body)'],
  [/\bprompts\.json\b/, 'prompts.json (use .gen/images/plan.json)'],
  [/\bpost-research(er)?\b/, 'post-research (use engineering-research)'],
  [/\bpost-write\b/, 'post-write (use engineering-write or life-write)'],
  [/\bpost-review(er)?\b/, 'post-review (use engineering-review or life-review)'],
  [/\bpost-social\b/, 'post-social (use post-crosspost)'],
  [/\bsocial\.md\b/, 'social.md (moved to crosspost.md)'],
  [/_assets\/<name>\.md|\bsidecar\b/i, 'figure sidecar .md (write the "Image description" note under the image)'],
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'archive'].includes(d.name)) continue;
    const abs = path.join(dir, d.name);
    if (d.isDirectory()) walk(abs, out);
    else if (d.name.endsWith('.md')) out.push(abs);
  }
  return out;
}

function frontmatter(file) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(file, 'utf8'));
  if (!m) return null;
  try {
    return YAML.parse(m[1]);
  } catch {
    return null;
  }
}

/** Antigravity matches on the description: it must be third person and, for look-alike skills, say when not to use it. */
function checkDescription(rel, description, errors) {
  if (typeof description !== 'string' || !description.trim()) {
    errors.push(`${rel}: description is missing`);
    return;
  }
  if (/^(use\s|you\b|i\b)/i.test(description.trim())) errors.push(`${rel}: description must be third person ("Writes…", not "Use when…"/"You…")`);
  if (description.length > MAX_DESCRIPTION) errors.push(`${rel}: description is ${description.length} characters (max ${MAX_DESCRIPTION})`);
}

function checkSkills(skillsDir, errors) {
  const skills = fs.existsSync(skillsDir) ? fs.readdirSync(skillsDir).filter((d) => fs.statSync(path.join(skillsDir, d)).isDirectory()) : [];
  for (const s of skills) {
    const rel = `.agents/skills/${s}/SKILL.md`;
    const file = path.join(skillsDir, s, 'SKILL.md');
    if (!fs.existsSync(file)) {
      errors.push(`.agents/skills/${s}: missing SKILL.md`);
      continue;
    }
    const fm = frontmatter(file);
    if (!fm?.name) errors.push(`${rel}: frontmatter needs a name`);
    else if (fm.name !== s) errors.push(`${rel}: name "${fm.name}" must match the folder`);
    checkDescription(rel, fm?.description, errors);
    if (/^(post(-|$)|engineering-|life-)/.test(s) && !/Don't use/.test(fm?.description ?? '')) {
      errors.push(`${rel}: description needs a "Don't use for …" clause (overlaps sibling skills)`);
    }
  }
  return skills;
}

function checkRules(rulesDir, errors) {
  if (!fs.existsSync(rulesDir)) return [];
  const rules = fs.readdirSync(rulesDir).filter((f) => f.endsWith('.md'));
  for (const r of rules) {
    const rel = `.agents/rules/${r}`;
    const fm = frontmatter(path.join(rulesDir, r));
    if (!RULE_TRIGGERS.includes(fm?.trigger)) {
      errors.push(`${rel}: trigger must be one of ${RULE_TRIGGERS.join(', ')} (Antigravity silently drops the rule otherwise)`);
      continue;
    }
    if (fm.trigger === 'glob' && (typeof (fm.globs ?? fm.glob) !== 'string' || !(fm.globs ?? fm.glob).trim())) {
      errors.push(`${rel}: trigger glob needs a comma-separated "globs" string`);
    }
    if (fm.trigger === 'model_decision' && !fm.description) errors.push(`${rel}: trigger model_decision needs a description`);
  }
  return rules;
}

function checkCustomAgents(dir, errors) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const rel = `.agents/agents/${f}`;
    const fm = frontmatter(path.join(dir, f));
    if (fm?.name !== f.slice(0, -3)) errors.push(`${rel}: frontmatter name must match the file name`);
    checkDescription(rel, fm?.description, errors);
    for (const dep of fm?.skills ?? []) {
      const target = dep.startsWith('//') ? path.join(REPO_ROOT, dep.slice(2)) : path.resolve(dir, dep);
      if (!fs.existsSync(target)) errors.push(`${rel}: missing skill ${dep}`);
    }
  }
}

function checkKinds(skills, errors) {
  const rel = path.relative(REPO_ROOT, KINDS_FILE);
  let all;
  try {
    all = kinds();
  } catch (err) {
    errors.push(`${rel}: ${err.message}`);
    return;
  }
  const { styles } = readPreset(config.images.presetFile);
  for (const section of SECTIONS) {
    const owners = Object.values(all).filter((k) => k.sections?.includes(section)).length;
    if (owners !== 1) errors.push(`${rel}: section "${section}" must belong to exactly one kind (found ${owners})`);
  }
  for (const [kind, k] of Object.entries(all)) {
    if (!k.voiceProfile) errors.push(`${rel}: ${kind} needs a voiceProfile`);
    if (!styles[k.imageStyle]) errors.push(`${rel}: ${kind}.imageStyle "${k.imageStyle}" is not a style in presets/image.json`);
    for (const skill of KIND_SKILLS.map((s) => `${kind}-${s}`)) if (!skills.includes(skill)) errors.push(`.agents/skills/${skill}: missing (needed by kind "${kind}")`);
  }
  for (const skill of REQUIRED_SKILLS) if (!skills.includes(skill)) errors.push(`.agents/skills/${skill}: missing`);
}

export async function validateAgents() {
  const errors = [];
  const skillsDir = path.join(AGENTS_DIR, 'skills');
  const rulesDir = path.join(AGENTS_DIR, 'rules');
  const agentsDir = path.join(AGENTS_DIR, 'agents');
  const skills = checkSkills(skillsDir, errors);
  const rules = checkRules(rulesDir, errors);
  checkCustomAgents(agentsDir, errors);
  checkKinds(skills, errors);
  for (const g of REQUIRED_GUIDELINES) {
    if (!fs.existsSync(path.join(GUIDELINES_DIR, `${g}.md`))) errors.push(`.agents/guidelines/${g}.md is missing`);
  }
  for (const g of PIPELINE_GUIDELINES) {
    const file = path.join(GUIDELINES_DIR, `${g}.md`);
    if (!fs.existsSync(file)) errors.push(`.agents/guidelines/${g}.md is missing (used as a pipeline system prompt)`);
    else if (!/^<!-- system-prompt:start -->$[\s\S]+^<!-- system-prompt:end -->$/m.test(fs.readFileSync(file, 'utf8'))) {
      errors.push(`.agents/guidelines/${g}.md: missing system-prompt block`);
    }
  }
  const docs = [
    path.join(REPO_ROOT, 'AGENTS.md'),
    path.join(REPO_ROOT, 'README.md'),
    ...walk(skillsDir),
    ...walk(rulesDir),
    ...walk(agentsDir),
    ...walk(GUIDELINES_DIR),
    path.join(AGENTS_DIR, 'pipeline', 'README.md'),
  ].filter((f) => fs.existsSync(f));
  for (const file of docs) {
    const rel = path.relative(REPO_ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    for (const [re, label] of STALE) {
      // Allow a stale term when the line explicitly marks it as legacy or deprecated.
      for (const line of text.split('\n')) if (re.test(line) && !/legacy|deprecated|never|not |no /i.test(line)) errors.push(`${rel}: stale reference to ${label}`);
    }
    const prose = text.replace(/^(\s*)```[\s\S]*?^\1```/gm, '').replace(/`[^`\n]*`/g, '');
    for (const [, target] of prose.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (/^[a-z]+:/i.test(target) || target.startsWith('<')) continue;
      if (!fs.existsSync(path.resolve(path.dirname(file), target))) errors.push(`${rel}: broken link ${target}`);
    }
  }
  for (const e of [...new Set(errors)]) fail('validate-agents', e);
  if (!errors.length) log('validate-agents', green(`ok — ${skills.length} skills, ${rules.length} rules, ${docs.length} docs`));
  return errors.length === 0;
}
