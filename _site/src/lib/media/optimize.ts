// Build-time image renditions with sharp. Output names depend only on the source bytes and encoder settings.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { renditionCacheDir, stagingDir, type ImageMode } from './paths.ts';

export type Format = 'avif' | 'webp' | 'jpg';

export interface Rendition {
  url: string;
  width: number;
  height: number;
}

export interface Optimizer {
  /** Renditions of `file` at the given widths (never upscaled), published under `<baseUrl>_assets/_opt/`. */
  widths(file: string, widths: readonly number[], format: Format): Promise<Rendition[]>;
  /** One centre-cropped rendition at an exact size. */
  crop(file: string, width: number, height: number, format: Format): Promise<Rendition>;
}

/** Bump when encoder settings change so cached renditions are rebuilt. */
const SETTINGS_VERSION = '1';

interface Source {
  hash: string;
  width: number;
  height: number;
  /** PNG sources are diagrams and text figures: encode without visible colour drift so they keep blending. */
  flat: boolean;
}

const sources = new Map<string, Promise<Source>>();
const jobs = new Map<string, Promise<void>>();

function inspect(file: string): Promise<Source> {
  const stat = fs.statSync(file);
  const key = `${file}:${stat.mtimeMs}:${stat.size}`;
  let source = sources.get(key);
  if (!source) {
    source = (async () => {
      const bytes = await fs.promises.readFile(file);
      const meta = await sharp(bytes).metadata();
      return {
        hash: createHash('sha256').update(SETTINGS_VERSION).update(bytes).digest('hex').slice(0, 10),
        width: meta.autoOrient.width,
        height: meta.autoOrient.height,
        flat: meta.format === 'png',
      };
    })();
    sources.set(key, source);
  }
  return source;
}

function encode(file: string, source: Source, width: number, height: number, format: Format, dest: string): Promise<void> {
  let job = jobs.get(dest);
  if (!job) {
    job = (async () => {
      if (fs.existsSync(dest)) return;
      await fs.promises.mkdir(path.dirname(dest), { recursive: true });
      const image = sharp(file).autoOrient().resize({ width, height, fit: 'cover' });
      if (format === 'avif') image.avif({ quality: source.flat ? 70 : 55, effort: 4 });
      else if (format === 'webp') image.webp(source.flat ? { nearLossless: true, quality: 80 } : { quality: 80 });
      else image.jpeg({ quality: 85, mozjpeg: true });
      const tmp = `${dest}.${randomUUID()}.tmp`;
      await image.toFile(tmp);
      await fs.promises.rename(tmp, dest);
    })();
    jobs.set(dest, job);
    // Only deduplicate concurrent work: a later call re-checks the disk (the cache may have been cleared).
    void job.finally(() => jobs.delete(dest)).catch(() => {});
  }
  return job;
}

export function createOptimizer(opts: { siteDir: string; mode: ImageMode; baseUrl: string }): Optimizer {
  const { siteDir, mode, baseUrl } = opts;

  async function emit(file: string, source: Source, width: number, height: number, format: Format, suffix: string) {
    const stem = path.basename(file, path.extname(file));
    const url = `${baseUrl}_assets/_opt/${stem}-${suffix}.${source.hash}.${format}`;
    const cached = path.join(renditionCacheDir(siteDir), `${source.hash}-${suffix}.${format}`);
    await encode(file, source, width, height, format, cached);
    const staged = path.join(stagingDir(siteDir, mode), url);
    if (!fs.existsSync(staged)) {
      await fs.promises.mkdir(path.dirname(staged), { recursive: true });
      await fs.promises.copyFile(cached, staged);
    }
    return { url, width, height };
  }

  return {
    async widths(file, widths, format) {
      const source = await inspect(file);
      const clamped = [...new Set(widths.map((w) => Math.min(w, source.width)))].sort((a, b) => a - b);
      return Promise.all(
        clamped.map((w) => emit(file, source, w, Math.round((source.height * w) / source.width), format, `${w}w`)),
      );
    },
    async crop(file, width, height, format) {
      return emit(file, await inspect(file), width, height, format, `${width}x${height}`);
    },
  };
}
