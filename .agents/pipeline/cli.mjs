#!/usr/bin/env node
// Content pipeline CLI. Run from anywhere:
//   node .agents/pipeline/cli.mjs <command> [post|series…] [flags]
//
// A <post> is a folder path, a repo id (engineering/<slug>) or a unique slug; a series is its group folder.
// `--all` selects every post and series.
//
// Step 1 (script)   prep, diagrams
// Step 2 (AI text)  notes-panel, llms, image-plan, monologue
// Step 3 (render)   images, audio, pdf
// Step 4 (link)     link        → writes frontmatter `media:`; the site shows only what is linked
// After publishing  crosspost   → previews, index and exact copies in .gen/social/ (not part of `run`)
//
// Commands and flags: see help() below.
import * as prep from './steps/prep.mjs';
import * as notesPanel from './steps/notes-panel.mjs';
import * as diagrams from './steps/diagrams.mjs';
import * as llms from './steps/llms.mjs';
import * as imagePlan from './steps/image-plan.mjs';
import * as monologue from './steps/monologue.mjs';
import * as images from './steps/images.mjs';
import { CANDIDATE_FLAGS } from './steps/image-candidates.mjs';
import * as audio from './steps/audio.mjs';
import * as audioSample from './steps/audio-sample.mjs';
import * as voiceExport from './steps/voice-export.mjs';
import * as pdf from './steps/pdf.mjs';
import * as link from './steps/link.mjs';
import * as check from './steps/check.mjs';
import * as crosspost from './steps/crosspost.mjs';
import { status } from './lib/status.mjs';
import { validateAgents } from './lib/validate-agents.mjs';
import { findGroups, findPosts, reload, resolveTarget } from './lib/post.mjs';
import { unloadAll } from './lib/ollama.mjs';
import { bold, dim, fail, green, red, warn, yellow } from './lib/log.mjs';

const STEPS = { prep, 'notes-panel': notesPanel, diagrams, llms, 'image-plan': imagePlan, monologue, images, 'voice-export': voiceExport, 'audio-sample': audioSample, audio, pdf, link, check, crosspost };
/** `run` order: text work first, then renders (image model needs the memory), then link. */
const RUN_ORDER = ['prep', 'notes-panel', 'diagrams', 'llms', 'image-plan', 'monologue', 'images', 'audio', 'pdf', 'link'];
/** Steps that apply to a series group folder. */
const GROUP_STEPS = new Set(['image-plan', 'images', 'link', 'check']);

const LIST = (v) => v.split(',').map((s) => s.trim()).filter(Boolean);
const FLAGS = {
  '--all': 'all',
  '--force': 'force',
  '--dry-run': 'dryRun',
  '--no-qa': 'noQa',
  '--fix': 'fix',
  '--reroll': 'reroll',
  '--import': 'import',
  '--print-prompts': 'printPrompts',
  '--story': 'story',
  '--revise': 'revise',
  '--import-candidates': 'importCandidates',
  '--all-candidates': 'allCandidates',
  '--strict': 'strict',
  '--allow-draft': 'allowDraft',
  '--counts': 'counts',
};
const VALUES = { '--only': ['only', LIST], '--engine': ['engine', LIST], '--profile': ['profile', LIST], '--style': ['style', String], '--targets': ['targets', LIST], '--themes': ['themes', LIST], '--ids': ['ids', LIST], '--candidates': ['candidates', Number], '--note': ['note', String], '--pick': ['pick', LIST] };

function parseArgs(argv) {
  const o = { cmd: argv[0], posts: [] };
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--prune') {
      // Optional value: image ids (a value with a slash is the post).
      const next = argv[i + 1];
      o.prune = next && !next.startsWith('-') && !next.includes('/') ? LIST(argv[++i]) : true;
    } else if (FLAGS[a]) o[FLAGS[a]] = true;
    else if (VALUES[a]) {
      const [key, parse] = VALUES[a];
      if (argv[i + 1] === undefined) throw new Error(`${a} needs a value`);
      o[key] = parse(argv[++i]);
    } else if (a.startsWith('--')) throw new Error(`unknown flag ${a}`);
    else o.posts.push(a);
  }
  return o;
}

function help() {
  console.log(`${bold('Content pipeline')}  node .agents/pipeline/cli.mjs <command> [post|series…] [flags]

${bold('Commands')}
  status [post…]           plan, images, voice and linked media (default: everything)
  run <post…>|--all        ${RUN_ORDER.join(' → ')}
${Object.entries(STEPS)
  .map(([k, m]) => `  ${k.padEnd(24)} ${m.describe}`)
  .join('\n')}
  validate-agents          check .agents/skills, guidelines and AGENTS.md wiring
  image-prompts            deprecated alias of image-plan

${bold('Flags')}
  --all                    every post and series       --force        ignore the lock and redo
  --dry-run                show what would run         --only a,b     limit \`run\` to these steps
  --ids cover,social       images: these plan ids      --targets figure,social  images: ids or kinds
  --themes light,dark      images: limit themes        --reroll       images: new seed on the first attempt
  --import                 images: only finalize .gen/images/incoming/ files (Nano Banana)
  --print-prompts          images: every file, size and prompt to produce; renders nothing
  --no-qa                  images: skip vision QA (and publish imports that fail checks)
  --revise                 images: save the --ids plan entries before editing them
  --candidates <n>         images: n options for --ids into .gen/images/candidates/ (_assets/ untouched)
  --note <text>            images: record why, with the candidates
  --import-candidates      images: candidates from .gen/images/candidates/<id>/incoming/<n>.<theme>.png
  --pick <id>@c003         images: publish that candidate and pin its seed
  --prune [id,…]           images: delete candidates (keeps the picked candidate.json)
  --all-candidates         images: with --prune, delete the history too
  --strict                 check: fail a published post that still has candidates
  --force                  notes-panel: overwrite a hand-edited panel
  --style <preset>         image-plan: presets/image.json style    --story  image-plan: add the 1080x1920 story
  --allow-draft            crosspost: also write the exact copies of a draft (test only; do not post)
  --counts                 crosspost: only measure the written pieces against the limits; writes nothing
  --engine a[,b]           audio, audio-sample: presets/tts.json engine (audio-sample compares each)
  --profile a[,b]          voice steps: override the profile of the post's kind
  --fix                    check: flatten transparent figures

Config: .agents/pipeline/config.mjs (defaults) + .agents/pipeline/.env (overrides). See .env.example.`);
}

async function runSteps(target, names, opts) {
  const results = [];
  for (const n of names) {
    const step = STEPS[n];
    if (target.type === 'group' && !GROUP_STEPS.has(n)) {
      results.push({ step: n, status: 'skipped', note: 'not a series step' });
      continue;
    }
    try {
      const fresh = reload(target); // earlier steps may have changed files
      const r = await step.run(fresh, opts);
      results.push({ step: n, ...r });
    } catch (err) {
      fail(n, `${target.id}: ${err.message}`);
      results.push({ step: n, status: 'failed', note: err.message });
    }
  }
  return results;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.cmd || opts.cmd === 'help' || opts.cmd === '--help' || opts.cmd === '-h') return help();
  if (opts.cmd === 'validate-agents') return process.exit((await validateAgents()) ? 0 : 1);
  if (opts.cmd === 'image-prompts') {
    warn('image-prompts', 'deprecated: use image-plan (writes .gen/images/plan.json)');
    opts.cmd = 'image-plan';
  }

  if (CANDIDATE_FLAGS.some((f) => opts[f]) && opts.cmd !== 'images') throw new Error('candidate flags work with the images command only');

  const everything = opts.all || (opts.posts.length === 0 && ['status', 'check'].includes(opts.cmd));
  const targets = everything ? [...findPosts(), ...findGroups()] : opts.posts.map(resolveTarget);
  if (opts.cmd === 'status') return status(targets);
  if (!targets.length) throw new Error('no posts selected (pass <post> or --all)');

  let names;
  if (opts.cmd === 'run') names = opts.only ? RUN_ORDER.filter((n) => opts.only.includes(n)) : RUN_ORDER;
  else if (STEPS[opts.cmd]) names = [opts.cmd];
  else throw new Error(`unknown command "${opts.cmd}" (see --help)`);

  let failed = false;
  const summary = [];
  for (const target of targets) {
    const results = await runSteps(target, names, opts);
    summary.push({ target, results });
    if (results.some((r) => r.status === 'failed')) failed = true;
  }
  if (names.some((n) => ['notes-panel', 'llms', 'image-plan', 'monologue', 'images'].includes(n)) && !opts.dryRun) await unloadAll();
  if (names.length > 1 || targets.length > 1) {
    console.log(`\n${bold('Summary')}`);
    for (const { target, results } of summary) {
      const cells = results.map((r) => {
        const c = r.status === 'done' ? green : r.status === 'failed' ? red : dim;
        return c(`${r.step}:${r.status}`);
      });
      console.log(`  ${target.id}  ${cells.join('  ')}`);
      for (const r of results.filter((x) => x.note && x.status !== 'done' && x.note !== 'not a series step')) console.log(`    ${yellow(r.step)} ${dim(r.note)}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(red(err.message));
  process.exit(1);
});
