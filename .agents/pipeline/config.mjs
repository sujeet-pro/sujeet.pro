// Pipeline configuration. Constants below are the defaults; `.agents/pipeline/.env` (gitignored, see
// `.env.example`) or real environment variables override them. Precedence: CLI flag > env > .env > default.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PIPELINE_DIR = path.dirname(fileURLToPath(import.meta.url));
/** `SP_REPO_ROOT` points the pipeline at another checkout or a test fixture. */
export const REPO_ROOT = process.env.SP_REPO_ROOT ? path.resolve(process.env.SP_REPO_ROOT) : path.resolve(PIPELINE_DIR, '..', '..');
export const AGENTS_DIR = path.join(REPO_ROOT, '.agents');
export const GUIDELINES_DIR = path.join(AGENTS_DIR, 'guidelines');

const envFile = path.join(PIPELINE_DIR, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const env = (key, fallback) => {
  const v = process.env[key];
  return v === undefined || v === '' ? fallback : v;
};
const home = (p) => p.replace(/^~(?=\/|$)/, os.homedir());
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

/** Content sections scanned for posts (mirrors _site/sp.config.ts). */
export const SECTIONS = ['engineering', 'leadership', 'life', 'fiction', 'tom'];
export const MAX_DEPTH = 3;

/** Page colours shared with the site (single source: _site/theme.json). */
export const THEME = readJson(path.join(REPO_ROOT, '_site', 'theme.json'));

export const config = {
  comfyui: {
    // ComfyUI's default port is 8188.
    url: env('COMFYUI_URL', 'http://127.0.0.1:8188').replace(/\/+$/, ''),
    timeoutSec: Number(env('COMFYUI_TIMEOUT_SEC', 900)),
    /** Free ComfyUI models after a render batch so the vision model has memory. */
    freeAfterBatch: env('COMFYUI_FREE_AFTER_BATCH', 'true') === 'true',
  },
  ollama: {
    url: env('OLLAMA_URL', 'http://127.0.0.1:11434').replace(/\/+$/, ''),
    /** Writes the image plan, the monologue script and the llms summary. */
    textModel: env('TEXT_MODEL', 'qwen4-deep:latest'),
    /** Checks rendered images. Must be vision-capable. */
    visionModel: env('VISION_MODEL', 'cydonia-vision:latest'),
    timeoutSec: Number(env('OLLAMA_TIMEOUT_SEC', 600)),
  },
  images: {
    /** Total attempts per image (first render + retries). */
    maxAttempts: Number(env('IMAGE_MAX_ATTEMPTS', 3)),
    /** Preset file with targets, styles and ComfyUI model/sampling settings. */
    presetFile: path.join(PIPELINE_DIR, 'presets', 'image.json'),
  },
  tts: {
    presetFile: path.join(PIPELINE_DIR, 'presets', 'tts.json'),
    /** Engine from presets/tts.json; unset uses the profile's or `defaultEngine`. */
    engine: env('TTS_ENGINE', undefined),
    /** Python interpreter of the mlx-audio virtualenv. */
    python: home(env('MLX_AUDIO_PYTHON', '~/installations/mlx-audio/.venv/bin/python')),
    /** Voice-cloning reference clip and its exact transcript. */
    refAudio: home(env('TTS_REF_AUDIO', '~/ai-gen/voice/sujeet-ref-clean.wav')),
    refText: home(env('TTS_REF_TEXT', '~/ai-gen/voice/sujeet-ref.txt')),
    /** Speech-to-text model for transcript QA. Never downloaded by the pipeline. */
    sttModel: env('STT_MODEL', 'mlx-community/whisper-large-v3-turbo-asr-fp16'),
    werMax: Number(env('WER_MAX', 0.15)),
    ffmpeg: env('FFMPEG_BIN', 'ffmpeg'),
  },
  notes: {
    /** Local clone of the notes repo that `notes-panel` reads. */
    dir: home(env('NOTES_DIR', '~/workspace/notes')),
    url: 'https://notes.sujeet.pro',
  },
  browser: {
    /** Playwright browser for Mermaid and PDF renders: bundled Chromium if installed, else this channel. */
    channel: env('BROWSER_CHANNEL', 'chrome'),
  },
  site: {
    url: 'https://sujeet.pro',
    author: 'Sujeet Jaiswal',
  },
};

export const readPreset = (file) => readJson(file);
