// Step 2 (AI): write the ElevenLabs-ready monologue script chapter by chapter → .gen/audio/script.md
import fs from 'node:fs';
import { config, readPreset } from '../config.mjs';
import { systemPrompt } from '../lib/guidelines.mjs';
import { isFresh, record } from '../lib/lock.mjs';
import { kindOf } from '../lib/kinds.mjs';
import { chat } from '../lib/ollama.mjs';
import { genPath, hashOf, writeIfChanged } from '../lib/post.mjs';
import { parseScript, serializeScript, wordCount } from '../lib/script.mjs';
import { log, warn } from '../lib/log.mjs';
import { voiceSetup } from '../lib/voice-profiles.mjs';
import { loadSource } from './prep.mjs';

export const name = 'monologue';
export const describe = 'Write the first-person monologue script (AI) into .gen/audio/script.md';

const SCHEMA = {
  type: 'object',
  properties: { paragraphs: { type: 'array', items: { type: 'string' } } },
  required: ['paragraphs'],
};
const SKIP_SECTION = /^(sources|references|further reading|sources and further reading)$/i;

export const scriptFile = (post) => genPath(post, 'audio', 'script.md');

/** At most one allowed audio tag per chapter, attached to a sentence; stray or unknown tags are dropped. */
function normalizeTags(paragraphs, allowed) {
  let used = false;
  let carry = null;
  const out = [];
  for (const p of paragraphs) {
    let text = p.replace(/\[([a-z ]+)\]\s*/gi, (_, tag) => {
      const t = tag.trim().toLowerCase();
      if (!used && allowed.has(t)) {
        used = true;
        carry = carry ?? t;
      }
      return '';
    }).trim();
    if (!text) continue; // tag-only paragraph: its tag moves to the next sentence
    if (carry) {
      text = `[${carry}] ${text}`;
      carry = null;
    }
    out.push(text);
  }
  return out;
}

/** Acronyms said as words; every other 2–5 letter all-caps word is spelled out ("RPC" → "R P C", "RFCs" → "R F Cs"). */
const SPOKEN_AS_WORDS = new Set(['NASA', 'NATO', 'JSON', 'YAML', 'GIF', 'RAM', 'ROM', 'SaaS', 'LUFS', 'OK', 'TL']);
const spellAcronyms = (s) =>
  s.replace(/\b([A-Z]{2,5})(s?)\b/g, (m, word, plural) => (SPOKEN_AS_WORDS.has(word) ? m : `${word.split('').join(' ')}${plural}`));

/** Remove anything that is not speakable plain text. */
function sanitize(p) {
  return spellAcronyms(p)
    .replace(/<[^>]+>/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_`#>]/g, '')
    .replace(/\s*\(([^)]*)\)/g, ', $1,')
    .replace(/,\s*,/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function run(post, opts = {}) {
  const preset = readPreset(config.tts.presetFile).script;
  const source = await loadSource(post);
  const file = scriptFile(post);
  const existing = fs.existsSync(file) ? parseScript(fs.readFileSync(file, 'utf8')) : null;
  if (existing?.meta.locked && !opts.force) return { status: 'skipped', note: 'script.md is locked' };
  const system = systemPrompt('monologue-script', kindOf(post.dir));
  const { tags } = voiceSetup(post).profile.elevenlabs;
  const allowedTags = [...tags.documented, ...tags.assumed];
  const inputHash = hashOf('monologue.v4', source.sourceHash, system, allowedTags, preset, config.ollama.textModel);
  if (!opts.force && existing && isFresh(post, name, inputHash)) return { status: 'skipped' };
  if (opts.dryRun) {
    log(name, `would write .gen/audio/script.md with ${config.ollama.textModel}`);
    return { status: 'skipped' };
  }

  const sections = source.sections.filter((s) => !SKIP_SECTION.test(s.title) && s.text.trim());
  const target = Math.min(preset.maxWords, Math.max(preset.minWords, Math.round(source.wordCount * preset.wordsPerArticleWord)));
  const introWords = Math.round(Math.min(160, target * 0.1));
  const outroWords = Math.round(Math.min(180, target * 0.12));
  const bodyWords = target - introWords - outroWords;
  const sectionWords = sections.reduce((n, s) => n + wordCount(s.text), 0) || 1;

  const outline = sections.map((s, i) => `${i + 1}. ${s.title}`).join('\n');
  const context = [
    `Post title: ${source.title}`,
    `Description: ${source.description}`,
    source.tldr ? `TL;DR: ${source.tldr}` : '',
    `Audio tags you may use: ${allowedTags.map((t) => `[${t}]`).join(', ')}`,
    `Chapter outline:\n0. Intro\n${outline}\n${sections.length + 1}. Outro`,
  ]
    .filter(Boolean)
    .join('\n');

  const briefs = [
    {
      title: 'Intro',
      words: introWords,
      brief: `Chapter brief: Intro. Hook the listener and say what they will get.\nPost intro text:\n${source.intro}`,
    },
    ...sections.map((s) => ({
      title: s.title,
      section: s.slug,
      words: Math.max(80, Math.round((bodyWords * wordCount(s.text)) / sectionWords)),
      brief: `Chapter brief: the section "${s.title}".\nSection text:\n${s.text}`,
    })),
    {
      title: 'Wrapping up',
      words: outroWords,
      brief: `Chapter brief: Outro.\nKey takeaways from the post:\n${(source.keyTakeaways ?? []).map((k) => `- ${k}`).join('\n') || source.description}`,
    },
  ];

  log(name, `${post.id}: ~${target} words in ${briefs.length} chapters with ${config.ollama.textModel}…`);
  const chapters = [];
  const openings = [];
  let previous = '';
  for (const b of briefs) {
    const prompt = [
      context,
      b.brief,
      previous ? `The previous chapter ended with: "${previous}"` : 'This is the first chapter.',
      openings.length ? `Earlier chapters opened with these sentences; open differently and do not reuse their phrases:\n${openings.map((o) => `- ${o}`).join('\n')}` : '',
      `Word budget for this chapter: about ${b.words} words.`,
    ]
      .filter(Boolean)
      .join('\n\n');
    const reply = await chat({ system, prompt, format: SCHEMA, temperature: 0.7 });
    const paragraphs = normalizeTags((reply.paragraphs ?? []).map(sanitize).filter(Boolean), new Set(allowedTags));
    openings.push(paragraphs[0].replace(/^\[[a-z ]+\]\s*/, '').split(/(?<=[.!?])\s+/)[0]);
    if (!paragraphs.length) throw new Error(`empty chapter "${b.title}" from ${config.ollama.textModel}`);
    const chars = paragraphs.join('\n\n').length;
    if (chars > preset.maxChapterChars) warn(name, `chapter "${b.title}" is ${chars} chars (> ${preset.maxChapterChars}); split it before using ElevenLabs`);
    chapters.push({ title: b.title, section: b.section, paragraphs });
    previous = paragraphs[paragraphs.length - 1].split(/(?<=[.!?])\s+/).slice(-1)[0];
    log(name, `  ${b.title}: ${wordCount(paragraphs.join(' '))} words`);
  }

  const meta = {
    title: source.title,
    source: post.id,
    sourceHash: source.sourceHash,
    model: config.ollama.textModel,
    locked: false,
    words: wordCount(chapters.flatMap((c) => c.paragraphs).join(' ')),
    sections: Object.fromEntries(
      parseScript(serializeScript({}, chapters)).chapters.flatMap((c, i) => (chapters[i].section ? [[c.id, chapters[i].section]] : [])),
    ),
  };
  writeIfChanged(file, serializeScript(meta, chapters));
  record(post, name, inputHash, ['.gen/audio/script.md'], { model: config.ollama.textModel });
  log(name, `${post.id}: wrote .gen/audio/script.md (${meta.words} words)`);
  return { status: 'done' };
}
