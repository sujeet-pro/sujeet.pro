// .gen/audio/script.md → .gen/audio/elevenlabs/: per-chapter text (tags kept) and API request body,
// a PLS pronunciation lexicon, and instructions.
import fs from 'node:fs';
import { loadPronunciations } from '../lib/pronunciations.mjs';
import { ensureDir, genPath, writeIfChanged } from '../lib/post.mjs';
import { parseScript, sentenceChunks, tagSegments } from '../lib/script.mjs';
import { ttsPreset } from '../lib/tts.mjs';
import { voiceSetup } from '../lib/voice-profiles.mjs';
import { log, warn } from '../lib/log.mjs';
import { scriptFile } from './monologue.mjs';

export const name = 'voice-export';
export const describe = 'Export the script for ElevenLabs: .gen/audio/elevenlabs/ (chapters, requests, PLS lexicon)';

export const exportDir = (post) => genPath(post, 'audio', 'elevenlabs');

const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const lexicon = (pairs) => `<?xml version="1.0" encoding="UTF-8"?>
<lexicon version="1.0" xmlns="http://www.w3.org/2005/01/pronunciation-lexicon" alphabet="ipa" xml:lang="en-US">
${pairs.map(([word, alias]) => `  <lexeme>\n    <grapheme>${xml(word)}</grapheme>\n    <alias>${xml(alias)}</alias>\n  </lexeme>`).join('\n')}
</lexicon>
`;

/** Keep each request under the limit: whole paragraphs, then sentences for an oversized paragraph. */
function splitChapter(paragraphs, max) {
  const parts = [];
  let cur = '';
  for (const p of paragraphs.flatMap((p) => (p.length > max ? sentenceChunks(p) : [p]))) {
    if (cur && cur.length + p.length + 2 > max) {
      parts.push(cur);
      cur = p;
    } else cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur) parts.push(cur);
  return parts;
}

export async function run(post, opts = {}) {
  const file = scriptFile(post);
  if (!fs.existsSync(file)) return { status: 'skipped', note: 'no .gen/audio/script.md (run monologue first)' };
  const preset = ttsPreset().elevenlabs;
  const { profileName, profile } = voiceSetup(post, { profile: opts.profile?.[0] });
  const { voiceSettings, tags } = profile.elevenlabs;
  const { meta, chapters } = parseScript(fs.readFileSync(file, 'utf8'));
  const allowed = new Set([...tags.documented, ...tags.assumed, 'pause', 'short pause', 'long pause']);
  const used = [...new Set(chapters.flatMap((c) => c.paragraphs.flatMap((p) => tagSegments(p).flatMap((s) => s.tags))))];
  const unlisted = used.filter((t) => !allowed.has(t));
  const pairs = loadPronunciations(post);
  const files = {};
  const rows = [];
  let n = 0;
  for (const chapter of chapters) {
    const parts = splitChapter(chapter.paragraphs, preset.maxChapterChars);
    parts.forEach((text, i) => {
      const stem = `chapter-${String(++n).padStart(2, '0')}`;
      files[`${stem}.txt`] = `${text}\n`;
      files[`${stem}.request.json`] = `${JSON.stringify(
        {
          text,
          model_id: preset.modelId,
          voice_settings: voiceSettings,
          ...(pairs.length ? { pronunciation_dictionary_locators: [{ pronunciation_dictionary_id: 'REPLACE_WITH_DICTIONARY_ID', version_id: 'REPLACE_WITH_VERSION_ID' }] } : {}),
        },
        null,
        2,
      )}\n`;
      rows.push(`| ${stem} | ${chapter.title}${parts.length > 1 ? ` (${i + 1}/${parts.length})` : ''} | ${text.length} |`);
    });
  }
  if (pairs.length) files['pronunciations.pls'] = lexicon(pairs);
  files['README.md'] = `# ElevenLabs export: ${meta.title ?? post.data.title}

Model \`${preset.modelId}\`. Audio tags in square brackets are performed by Eleven v3 and v4; keep them.

## Settings (${profileName} profile)

| Setting | Value | In the API |
| :--- | :--- | :--- |
| Stability | ${voiceSettings.stability} | \`voice_settings.stability\` |
| Similarity | ${voiceSettings.similarity_boost} | \`voice_settings.similarity_boost\` |

Eleven v4 has these two settings only. The values are starting points (ASSUMPTION): adjust by ear.

Tags for this profile. Documented by ElevenLabs: ${tags.documented.map((t) => `\`[${t}]\``).join(', ')}. ASSUMPTION (descriptive tags, listen before publishing): ${tags.assumed.map((t) => `\`[${t}]\``).join(', ')}.

| File | Chapter | Characters |
| :--- | :--- | ---: |
${rows.join('\n')}

## In the web app

1. Open Text to Speech, choose your voice and the model \`${preset.modelId}\`, and set the settings above.
${pairs.length ? '2. Upload `pronunciations.pls` under Pronunciation Dictionaries and enable it.\n3' : '2'}. Paste one \`chapter-NN.txt\` per generation, and download the files in order.

## With the API

\`\`\`sh
export ELEVENLABS_API_KEY=…  VOICE_ID=…
${pairs.length ? '# First upload pronunciations.pls (POST /v1/pronunciation-dictionaries/add-from-file) and put the returned\n# id and version_id into each request file, or delete "pronunciation_dictionary_locators".\n' : ''}for f in chapter-*.request.json; do
  curl -sS --fail "https://api.elevenlabs.io/v1/text-to-speech/$VOICE_ID?output_format=${preset.outputFormat}" \\
    -H "xi-api-key: $ELEVENLABS_API_KEY" -H "Content-Type: application/json" \\
    -d @"$f" -o "\${f%.request.json}.mp3"
done
\`\`\`
`;
  if (opts.dryRun) {
    log(name, `would write ${Object.keys(files).length} files to .gen/audio/elevenlabs/`);
    return { status: 'skipped' };
  }
  if (unlisted.length) warn(name, `tags outside the ${profileName} list: ${unlisted.map((t) => `[${t}]`).join(', ')}`);
  const dir = ensureDir(exportDir(post));
  let changed = 0;
  for (const f of fs.readdirSync(dir)) {
    if (/^(chapter-\d+\.(txt|request\.json)|pronunciations\.pls)$/.test(f) && !files[f]) {
      fs.rmSync(`${dir}/${f}`);
      changed++;
    }
  }
  for (const [f, content] of Object.entries(files)) if (writeIfChanged(`${dir}/${f}`, content)) changed++;
  if (!changed) return { status: 'skipped' };
  log(name, `${post.id}: ${n} request(s) → .gen/audio/elevenlabs/`);
  return { status: 'done' };
}
