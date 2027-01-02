// Direct ComfyUI HTTP API client. Inputs are only: prompt text, width, height, seed.
// No LoRAs, planners, wildcards or negative prompts; model files and sampling come from presets/image.json.
//   GET  /system_stats        health
//   GET  /object_info/<node>  model file availability
//   POST /prompt              queue the graph → prompt_id
//   GET  /history/<id>        poll until done
//   GET  /view?filename=…     fetch the PNG
//   POST /free                unload models after a batch
import { randomUUID } from 'node:crypto';
import { config } from '../config.mjs';

const base = () => config.comfyui.url;

async function http(pathname, { method = 'GET', body, timeoutMs = 60_000, raw = false } = {}) {
  const res = await fetch(`${base()}${pathname}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`ComfyUI ${method} ${pathname} → HTTP ${res.status}: ${(await res.text()).slice(0, 600)}`);
  return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
}

export async function comfyUp() {
  try {
    await http('/system_stats', { timeoutMs: 3000 });
    return true;
  } catch {
    return false;
  }
}

/** Fail early with a clear message when a model file from the preset is not installed in ComfyUI. */
export async function verifyModels(model) {
  const checks = [
    ['UNETLoader', 'unet_name', model.unet],
    ['CLIPLoader', 'clip_name', model.textEncoder],
    ['VAELoader', 'vae_name', model.vae],
  ];
  for (const [node, input, file] of checks) {
    const info = await http(`/object_info/${node}`);
    const options = info?.[node]?.input?.required?.[input]?.[0] ?? [];
    if (!options.includes(file)) {
      throw new Error(`ComfyUI has no ${node}.${input} "${file}". Installed: ${options.join(', ') || '(none)'}. Update presets/image.json.`);
    }
  }
}

/** Text-to-image graph in ComfyUI API format. */
export function buildGraph({ prompt, width, height, seed }, { model, sampling, filenamePrefix }) {
  return {
    1: { class_type: 'UNETLoader', inputs: { unet_name: model.unet, weight_dtype: model.weightDtype } },
    2: { class_type: 'CLIPLoader', inputs: { clip_name: model.textEncoder, type: model.textEncoderType, device: 'default' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: model.vae } },
    4: { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['1', 0], shift: sampling.shift } },
    5: { class_type: 'CLIPTextEncode', inputs: { clip: ['2', 0], text: prompt } },
    6: { class_type: 'ConditioningZeroOut', inputs: { conditioning: ['5', 0] } },
    7: { class_type: 'EmptyLatentImage', inputs: { width, height, batch_size: 1 } },
    8: {
      class_type: 'KSampler',
      inputs: {
        model: ['4', 0],
        positive: ['5', 0],
        negative: ['6', 0],
        latent_image: ['7', 0],
        seed,
        steps: sampling.steps,
        cfg: sampling.cfg,
        sampler_name: sampling.sampler,
        scheduler: sampling.scheduler,
        denoise: 1.0,
      },
    },
    9: { class_type: 'VAEDecode', inputs: { samples: ['8', 0], vae: ['3', 0] } },
    10: { class_type: 'SaveImage', inputs: { images: ['9', 0], filename_prefix: filenamePrefix } },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Queue one render and return the PNG bytes. */
export async function render(job, comfySettings) {
  if (job.width % 16 || job.height % 16) throw new Error(`render size ${job.width}x${job.height} must be a multiple of 16`);
  const graph = buildGraph(job, comfySettings);
  const queued = await http('/prompt', { method: 'POST', body: { prompt: graph, client_id: randomUUID() } });
  const id = queued.prompt_id;
  if (!id) throw new Error(`ComfyUI rejected the job: ${JSON.stringify(queued).slice(0, 600)}`);
  const deadline = Date.now() + config.comfyui.timeoutSec * 1000;
  let entry;
  while (!entry) {
    if (Date.now() > deadline) throw new Error(`ComfyUI render ${id} timed out after ${config.comfyui.timeoutSec}s`);
    await sleep(1000);
    const history = await http(`/history/${id}`);
    entry = history[id];
  }
  if (entry.status?.status_str !== 'success') {
    const err = (entry.status?.messages ?? []).find((m) => m[0] === 'execution_error')?.[1];
    throw new Error(`ComfyUI render failed: ${err ? `${err.exception_type}: ${String(err.exception_message).slice(0, 300)}` : 'unknown error'}`);
  }
  for (const out of Object.values(entry.outputs ?? {})) {
    for (const img of out.images ?? []) {
      const q = new URLSearchParams({ filename: img.filename, subfolder: img.subfolder ?? '', type: img.type ?? 'output' });
      return http(`/view?${q}`, { raw: true, timeoutMs: 120_000 });
    }
  }
  throw new Error('ComfyUI render finished without an image');
}

export async function freeMemory() {
  try {
    await http('/free', { method: 'POST', body: { unload_models: true, free_memory: true }, timeoutMs: 30_000 });
  } catch {
    /* best effort */
  }
}
