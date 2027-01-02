// Deterministic image checks and transforms (sharp).
import sharp from 'sharp';

const hexToRgb = (hex) => {
  const h = hex.replace('#', '');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
};
export { hexToRgb };

const lum = (r, g, b) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

/** Mean luminance overall and over a border band (fraction of the short side). */
export async function luminanceStats(input, band = 0.04) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: ch } = info;
  const b = Math.max(2, Math.round(Math.min(w, h) * band));
  let all = 0;
  let edge = 0;
  let edgeN = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * ch;
      const l = lum(data[i], data[i + 1], data[i + 2]);
      all += l;
      if (x < b || y < b || x >= w - b || y >= h - b) {
        edge += l;
        edgeN++;
      }
    }
  }
  return { mean: all / (w * h), edge: edge / edgeN, width: w, height: h };
}

/**
 * Largest luminance jump between neighbouring segments of each side's border band. Soft studio light falls off
 * gradually and stays near zero; a paper edge, wall seam, dark wing or cut-off subject shows up as a step.
 */
export async function edgeSteps(input, band = 0.04, segments = 32) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: ch } = info;
  const b = Math.max(2, Math.round(Math.min(w, h) * band));
  const mean = (x0, y0, x1, y1) => {
    let sum = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * ch;
        sum += lum(data[i], data[i + 1], data[i + 2]);
      }
    }
    return sum / ((x1 - x0) * (y1 - y0));
  };
  const step = (length, segment) => {
    const means = Array.from({ length: segments }, (_, i) => segment(Math.floor((i * length) / segments), Math.floor(((i + 1) * length) / segments)));
    return Math.max(...means.slice(1).map((m, i) => Math.abs(m - means[i])));
  };
  return {
    top: step(w, (a, z) => mean(a, 0, z, b)),
    bottom: step(w, (a, z) => mean(a, h - b, z, h)),
    left: step(h, (a, z) => mean(0, a, b, z)),
    right: step(h, (a, z) => mean(w - b, a, w, z)),
  };
}

/** True if any pixel is not fully opaque. */
export async function hasTransparency(input) {
  const img = sharp(input);
  const meta = await img.metadata();
  if (!meta.hasAlpha) return false;
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = info.channels - 1; i < data.length; i += info.channels) if (data[i] < 255) return true;
  return false;
}

/** Average colour of the four corner patches (diagram backgrounds must match the page colour). */
export async function cornerColour(input, size = 6) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: ch } = info;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const [ox, oy] of [[0, 0], [w - size, 0], [0, h - size], [w - size, h - size]]) {
    for (let y = oy; y < oy + size; y++) {
      for (let x = ox; x < ox + size; x++) {
        const i = (y * w + x) * ch;
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
        n++;
      }
    }
  }
  return { r: r / n, g: g / n, b: b / n };
}

export const colourDistance = (a, b) => Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);

/** Resize/crop to the exact target and encode without alpha. */
export async function finalize(input, { width, height, format, quality }, background) {
  let img = sharp(input).resize(width, height, { fit: 'cover', position: 'attention' }).flatten({ background });
  img = format === 'png' ? img.png({ compressionLevel: 9 }) : img.jpeg({ quality, mozjpeg: true });
  return img.toBuffer();
}

/** Median colour of the border band (robust to a subject touching the edge). */
export async function edgeMedian(input, band = 0.04) {
  const { data, info } = await sharp(input).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: ch } = info;
  const b = Math.max(2, Math.round(Math.min(w, h) * band));
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!(x < b || y < b || x >= w - b || y >= h - b)) continue;
      const i = (y * w + x) * ch;
      hist[0][data[i]]++;
      hist[1][data[i + 1]]++;
      hist[2][data[i + 2]]++;
      n++;
    }
  }
  const median = (hst) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) if ((acc += hst[v]) >= n / 2) return v;
    return 255;
  };
  return { r: median(hist[0]), g: median(hist[1]), b: median(hist[2]) };
}

/**
 * Per-channel linear levels so the frame edge lands on the page colour.
 * Light: scale with black fixed (out = in·g). Dark: scale towards white fixed (out = 255 − (255 − in)·g).
 * Gains are capped at maxGain so a badly lit render is not forced; the luminance checks still run afterwards.
 */
export async function matchBackdrop(input, backgroundHex, theme, { format = 'jpg', quality = 88, maxGain = 1.5 } = {}) {
  const target = hexToRgb(backgroundHex);
  const edge = await edgeMedian(input);
  const a = [];
  const off = [];
  for (const c of ['r', 'g', 'b']) {
    if (theme === 'light') {
      const g = Math.min(maxGain, Math.max(1 / maxGain, target[c] / Math.max(1, edge[c])));
      a.push(g);
      off.push(0);
    } else {
      const g = Math.min(maxGain, Math.max(1 / maxGain, (255 - target[c]) / Math.max(1, 255 - edge[c])));
      a.push(g);
      off.push(255 - 255 * g);
    }
  }
  const img = sharp(input).linear(a, off);
  return (format === 'png' ? img.png({ compressionLevel: 9 }) : img.jpeg({ quality, mozjpeg: true })).toBuffer();
}

/** Flatten transparency onto a solid background, keeping format. */
export async function flattenTo(input, background, format) {
  const img = sharp(input).flatten({ background });
  return (format === 'png' ? img.png({ compressionLevel: 9 }) : img.jpeg({ quality: 90, mozjpeg: true })).toBuffer();
}
