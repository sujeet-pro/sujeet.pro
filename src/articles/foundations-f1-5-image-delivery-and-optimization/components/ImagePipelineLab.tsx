import { useEffect, useId, useMemo, useRef, useState } from 'react';

type ImageRole = 'lcp-hero' | 'below-fold-thumb';
type FormatSet = 'jpeg' | 'webp-jpeg' | 'avif-webp-jpeg';
type LoadingMode = 'eager' | 'lazy';
type FetchPriority = 'high' | 'auto' | 'low';
type DecodingMode = 'auto' | 'sync' | 'async';
type TrafficTier = 'avg' | 'peak';
type MasterBasis = 'sku' | 'variant';

interface LintItem {
  id: string;
  level: 'error' | 'warn' | 'ok';
  title: string;
  detail: string;
}

/**
 * Explicitly labelled ASSUMPTION: representative decimal-KB payload weights
 * at a nominal 1200 px hero / 400 px thumbnail baseline (1 KB = 1,000 B).
 * Real byte weights vary sharply with image entropy, subject matter, chroma
 * subsampling, encoder implementation, and quality target.
 */
const BASE_BYTES_KB: Record<ImageRole, Record<'jpeg' | 'webp' | 'avif', number>> = {
  'lcp-hero': {
    jpeg: 160, // ASSUMPTION: 1200w photographic hero JPEG (q~80)
    webp: 115, // ASSUMPTION: ~28% smaller than JPEG (within Google WebP study 25-34% SSIM band)
    avif: 80,  // ASSUMPTION: ~50% smaller than JPEG (content/effort dependent)
  },
  'below-fold-thumb': {
    jpeg: 28,  // ASSUMPTION: 400w catalog card thumbnail JPEG (q~80)
    webp: 20,  // ASSUMPTION: ~29% smaller than JPEG
    avif: 14,  // ASSUMPTION: ~50% smaller than JPEG
  },
};

const WIDTH_LADDERS: Record<ImageRole, Record<number, number[]>> = {
  'lcp-hero': {
    2: [800, 1600],
    3: [480, 960, 1440],
    4: [480, 800, 1200, 1600],
    5: [400, 640, 960, 1280, 1600],
    6: [400, 640, 800, 1080, 1440, 1920],
  },
  'below-fold-thumb': {
    2: [320, 640],
    3: [240, 400, 640],
    4: [200, 320, 480, 640],
    5: [160, 240, 320, 480, 640],
    6: [160, 240, 320, 400, 520, 640],
  },
};

const DPR_WEIGHT_FACTOR: Record<number, number> = {
  1: 0.42, // ASSUMPTION: 1x served area relative to nominal 2x baseline
  2: 1.0,  // ASSUMPTION: nominal 2x served pixel density baseline
  3: 1.75, // ASSUMPTION: ~2.25x pixels with slightly better compression efficiency per pixel
};

// Cloudflare Images pricing verified 2026-12-08: first 5,000 unique transforms/mo free, then $0.50 / 1,000.
const CF_FREE_TRANSFORMS = 5000;
const CF_USD_PER_1K_TRANSFORMS = 0.5;

const SKU_MIN = 100;
const SKU_MAX = 1_000_000;
const VARIANTS_MIN = 1;
const VARIANTS_MAX = 100;
const IMAGES_PV_MIN = 1;
const IMAGES_PV_MAX = 48;

const BASE_DIMS: Record<ImageRole, { width: number; height: number; slot: string; sizes: string; stem: string; alt: string }> = {
  'lcp-hero': {
    width: 1200,
    height: 800,
    slot: '600px',
    sizes: '(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 600px',
    stem: 'hero',
    alt: 'Merino crew sweater in slate blue on studio backdrop',
  },
  'below-fold-thumb': {
    width: 400,
    height: 500,
    slot: '200px',
    sizes: '(max-width: 640px) 50vw, 200px',
    stem: 'thumb',
    alt: 'Merino crew sweater thumbnail',
  },
};

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function fmtUsd(n: number): string {
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtGb(gb: number): string {
  return gb >= 10 ? gb.toFixed(1) : gb.toFixed(2);
}

function formatList(formatSet: FormatSet): Array<'avif' | 'webp' | 'jpeg'> {
  if (formatSet === 'avif-webp-jpeg') return ['avif', 'webp', 'jpeg'];
  if (formatSet === 'webp-jpeg') return ['webp', 'jpeg'];
  return ['jpeg'];
}

function bestFormat(formatSet: FormatSet): 'avif' | 'webp' | 'jpeg' {
  if (formatSet === 'avif-webp-jpeg') return 'avif';
  if (formatSet === 'webp-jpeg') return 'webp';
  return 'jpeg';
}

function extFor(fmt: 'avif' | 'webp' | 'jpeg'): string {
  return fmt === 'jpeg' ? 'jpg' : fmt;
}

function mimeFor(fmt: 'avif' | 'webp' | 'jpeg'): string {
  return fmt === 'jpeg' ? 'image/jpeg' : `image/${fmt}`;
}

export default function ImagePipelineLab() {
  const uid = useId();
  const [role, setRole] = useState<ImageRole>('lcp-hero');
  const [formatSet, setFormatSet] = useState<FormatSet>('avif-webp-jpeg');
  const [dprCap, setDprCap] = useState<1 | 2 | 3>(2);
  const [widthCount, setWidthCount] = useState<number>(4);
  const [skuCount, setSkuCount] = useState<number>(20000);
  const [skuDraft, setSkuDraft] = useState<string>('20000');
  const [variantsPerSku, setVariantsPerSku] = useState<number>(5);
  const [variantsDraft, setVariantsDraft] = useState<string>('5');
  const [masterBasis, setMasterBasis] = useState<MasterBasis>('variant');
  const [loading, setLoading] = useState<LoadingMode>('eager');
  const [fetchPriority, setFetchPriority] = useState<FetchPriority>('high');
  const [decoding, setDecoding] = useState<DecodingMode>('sync');
  const [hasDimensions, setHasDimensions] = useState<boolean>(true);
  const [trafficTier, setTrafficTier] = useState<TrafficTier>('avg');
  const [imagesPerPv, setImagesPerPv] = useState<number>(1);
  const [imagesDraft, setImagesDraft] = useState<string>('1');
  const [copied, setCopied] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleRoleChange = (next: ImageRole) => {
    setRole(next);
    if (next === 'lcp-hero') {
      setLoading('eager');
      setFetchPriority('high');
      setDecoding('sync');
      setImagesPerPv(1);
      setImagesDraft('1');
    } else {
      setLoading('lazy');
      setFetchPriority('auto');
      setDecoding('async');
      setImagesPerPv(8);
      setImagesDraft('8');
    }
  };

  const derived = useMemo(() => {
    const formats = formatList(formatSet);
    const ladder = WIDTH_LADDERS[role][widthCount] ?? WIDTH_LADDERS[role][4];
    const effectiveMaxWidth = role === 'lcp-hero' ? 600 * dprCap : 200 * dprCap;
    const activeWidths = ladder.filter((w, idx) => w <= effectiveMaxWidth || idx === 0);
    const appliedWidths = activeWidths.length > 0 ? activeWidths : [ladder[0]];

    const catalogVariants = Math.max(1, skuCount) * Math.max(1, variantsPerSku);
    const masters = masterBasis === 'sku' ? Math.max(1, skuCount) : catalogVariants;
    const totalDerivatives = masters * appliedWidths.length * formats.length;
    const totalStoredObjects = masters + totalDerivatives;
    const billableTransforms = Math.max(0, totalDerivatives - CF_FREE_TRANSFORMS);
    const cfColdMonthUsd = (billableTransforms / 1000) * CF_USD_PER_1K_TRANSFORMS;

    const chosenFormat = bestFormat(formatSet);
    const baseKb = BASE_BYTES_KB[role][chosenFormat];
    const jpegBaseKb = BASE_BYTES_KB[role].jpeg;
    const dprMult = DPR_WEIGHT_FACTOR[dprCap];
    // Assume DPR-capped selection lands near the effective DPR weight.
    const perImageKb = Math.round(baseKb * dprMult * 10) / 10;
    const jpegPerImageKb = Math.round(jpegBaseKb * dprMult * 10) / 10;

    const pvPerMin = trafficTier === 'avg' ? 20_000 : 100_000;
    const fetchFraction = role === 'below-fold-thumb' && loading === 'lazy' ? 0.5 : 1; // ASSUMPTION: lazy defers ~50% of below-fold thumbs
    const effectiveImagesPerPv = Math.max(1, imagesPerPv) * fetchFraction;
    const kbPerPv = perImageKb * effectiveImagesPerPv;
    const jpegKbPerPv = jpegPerImageKb * effectiveImagesPerPv;
    const totalGbPerMin = (pvPerMin * kbPerPv) / 1_000_000;
    const jpegGbPerMin = (pvPerMin * jpegKbPerPv) / 1_000_000;
    const totalGbps = (totalGbPerMin * 8) / 60;
    const savedPct = jpegGbPerMin > 0 ? ((jpegGbPerMin - totalGbPerMin) / jpegGbPerMin) * 100 : 0;

    // Generate clean HTML snippet
    const meta = BASE_DIMS[role];
    const srcsetLines = (fmt: 'avif' | 'webp' | 'jpeg') =>
      appliedWidths.map((w) => `      /img/${meta.stem}-${w}.${extFor(fmt)} ${w}w`).join(',\n');

    const sizesPrefix = loading === 'lazy' && hasDimensions ? 'auto, ' : '';
    const imgAttrs: string[] = [
      `src="/img/${meta.stem}-${appliedWidths[Math.min(1, appliedWidths.length - 1)]}.jpg"`,
    ];
    if (formats.length === 1) {
      imgAttrs.push(
        `srcset="${appliedWidths.map((w) => `/img/${meta.stem}-${w}.jpg ${w}w`).join(', ')}"`,
        `sizes="${sizesPrefix}${meta.sizes}"`,
      );
    }
    imgAttrs.push(`alt="${meta.alt}"`);
    if (hasDimensions) {
      imgAttrs.push(`width="${meta.width}"`, `height="${meta.height}"`);
    }
    imgAttrs.push(`loading="${loading}"`, `fetchpriority="${fetchPriority}"`, `decoding="${decoding}"`);

    let markup = '';
    if (formats.length === 1) {
      markup = `<img\n  ${imgAttrs.join('\n  ')}\n/>`;
    } else {
      const sourceBlocks = formats
        .slice(0, -1)
        .map(
          (fmt) =>
            `  <source\n    type="${mimeFor(fmt)}"\n    srcset="\n${srcsetLines(fmt)}\n    "\n    sizes="${sizesPrefix}${meta.sizes}"\n  />`,
        )
        .join('\n');
      const fallbackAttrs = [
        `src="/img/${meta.stem}-${appliedWidths[Math.min(1, appliedWidths.length - 1)]}.jpg"`,
        `srcset="${appliedWidths.map((w) => `/img/${meta.stem}-${w}.jpg ${w}w`).join(', ')}"`,
        `sizes="${sizesPrefix}${meta.sizes}"`,
        `alt="${meta.alt}"`,
        ...(hasDimensions ? [`width="${meta.width}"`, `height="${meta.height}"`] : []),
        `loading="${loading}"`,
        `fetchpriority="${fetchPriority}"`,
        `decoding="${decoding}"`,
      ];
      markup = `<picture>\n${sourceBlocks}\n  <img\n    ${fallbackAttrs.join('\n    ')}\n  />\n</picture>`;
    }

    // LCP & delivery anti-pattern linter
    const lints: LintItem[] = [];
    if (role === 'lcp-hero' && loading === 'lazy') {
      lints.push({
        id: 'lazy-lcp',
        level: 'error',
        title: 'loading="lazy" on LCP hero',
        detail: 'Delays image fetch until layout resolves intersection, pushing the hero request off the preload scanner critical path.',
      });
    }
    if (!hasDimensions) {
      lints.push({
        id: 'missing-dims',
        level: 'error',
        title: 'Missing width and height attributes',
        detail: 'Causes layout shift (CLS) when pixels arrive and prevents the browser from reserving space (or evaluating lazy distance reliably).',
      });
    }
    if (loading === 'lazy' && !hasDimensions) {
      lints.push({
        id: 'lazy-missing-dims',
        level: 'warn',
        title: 'loading="lazy" without explicit dimensions',
        detail: 'sizes="auto" is omitted because it requires explicit dimensions (width/height or CSS width) before layout resolves lazy-load distance.',
      });
    }
    if (role === 'lcp-hero' && fetchPriority === 'low') {
      lints.push({
        id: 'low-prio-lcp',
        level: 'error',
        title: 'fetchpriority="low" on LCP hero',
        detail: 'Explicitly deprioritizes the largest above-the-fold paint candidate behind other network requests.',
      });
    } else if (role === 'lcp-hero' && fetchPriority !== 'high') {
      lints.push({
        id: 'auto-prio-lcp',
        level: 'warn',
        title: 'LCP hero is missing fetchpriority="high"',
        detail: 'Browser heuristics may queue hero bytes behind scripts or non-critical above-the-fold assets.',
      });
    }
    if (role === 'lcp-hero' && loading === 'eager' && fetchPriority === 'high' && decoding === 'async') {
      lints.push({
        id: 'lcp-decoding-async',
        level: 'warn',
        title: 'decoding="async" on LCP hero',
        detail: 'Permits surrounding text to paint before the hero bitmap finishes decoding; sync keeps the first hero frame atomic on small-to-medium heroes.',
      });
    }
    if (role === 'below-fold-thumb' && fetchPriority === 'high') {
      lints.push({
        id: 'high-prio-thumb',
        level: 'warn',
        title: 'fetchpriority="high" on below-fold thumbnail',
        detail: 'Competes directly with the true LCP candidate for scheduler priority and bandwidth.',
      });
    }
    if (role === 'below-fold-thumb' && loading === 'eager') {
      lints.push({
        id: 'eager-thumb',
        level: 'warn',
        title: 'loading="eager" on below-fold thumbnail',
        detail: 'Downloads off-screen thumbnails during initial page load, raising initial egress and delaying LCP on constrained links.',
      });
    }
    if (dprCap === 3) {
      lints.push({
        id: 'dpr-3x',
        level: 'warn',
        title: 'DPR cap set to 3×',
        detail: 'Ships ~75% more estimated bytes than 2× (ASSUMPTION:) for marginal perceptual gain on handheld screens; consider capping at 2× for catalog photos.',
      });
    }
    if (appliedWidths.length < ladder.length) {
      lints.push({
        id: 'dpr-trimmed',
        level: 'ok',
        title: `DPR cap trimmed ${ladder.length - appliedWidths.length} oversized width(s)`,
        detail: `Serving ${appliedWidths.join('w, ')}w avoids generating widths above ${effectiveMaxWidth}px for a ${meta.slot} slot at ${dprCap}× DPR.`,
      });
    }
    if (lints.every((l) => l.level === 'ok')) {
      lints.push({
        id: 'all-good',
        level: 'ok',
        title: 'No LCP, CLS, or priority anti-patterns detected',
        detail: `${formats.length > 1 ? `Negotiates ${formats.map((f) => f.toUpperCase()).join(' → ')}` : 'JPEG-only baseline'} with ${appliedWidths.length} width variant(s) and reserved dimensions.`,
      });
    }

    return {
      formats,
      appliedWidths,
      catalogVariants,
      masters,
      totalDerivatives,
      totalStoredObjects,
      billableTransforms,
      cfColdMonthUsd,
      chosenFormat,
      perImageKb,
      jpegPerImageKb,
      pvPerMin,
      fetchFraction,
      effectiveImagesPerPv,
      totalGbPerMin,
      jpegGbPerMin,
      totalGbps,
      savedPct,
      markup,
      lints,
    };
  }, [role, formatSet, dprCap, widthCount, skuCount, variantsPerSku, masterBasis, loading, fetchPriority, decoding, hasDimensions, trafficTier, imagesPerPv]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(derived.markup);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      setCopied(false);
    }
  };

  const errorCount = derived.lints.filter((l) => l.level === 'error').length;
  const warnCount = derived.lints.filter((l) => l.level === 'warn').length;
  const lintSummary =
    errorCount > 0 || warnCount > 0
      ? `${errorCount} error(s), ${warnCount} warning(s)`
      : 'no anti-pattern warnings';

  return (
    <section
      className="sp-imglab"
      data-sp-image-lab
      aria-labelledby={`${uid}-title`}
    >
      <style>{`
        .sp-imglab {
          margin: 1.8rem 0;
          border: 1px solid var(--sp-border);
          border-radius: var(--sp-radius-lg);
          background: var(--sp-surface);
          box-shadow: var(--sp-shadow-sm);
          overflow: hidden;
        }
        .sp-imglab-head {
          padding: 16px 20px;
          border-bottom: 1px solid var(--sp-border);
          background: var(--sp-surface-subtle);
          display: flex;
          flex-wrap: wrap;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px 16px;
        }
        .sp-imglab-title {
          margin: 0;
          font-size: 1.05rem;
          font-weight: 700;
          color: var(--sp-ink);
        }
        .sp-imglab-sub {
          margin: 0;
          font-size: 0.78rem;
          color: var(--sp-ink-secondary);
          font-family: var(--sp-font-mono);
        }
        .sp-imglab-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.05fr) minmax(0, 1.25fr);
          gap: 0;
        }
        @media (max-width: 860px) {
          .sp-imglab-grid {
            grid-template-columns: minmax(0, 1fr);
          }
          .sp-imglab-controls {
            border-right: none !important;
            border-bottom: 1px solid var(--sp-border);
          }
        }
        .sp-imglab-controls {
          padding: 18px 20px;
          border-right: 1px solid var(--sp-border);
          display: grid;
          gap: 14px;
          align-content: start;
        }
        .sp-imglab-field {
          display: grid;
          gap: 6px;
        }
        .sp-imglab-label {
          font-family: var(--sp-font-mono);
          font-size: 0.72rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--sp-ink-muted);
        }
        .sp-imglab-seg {
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
        }
        .sp-imglab-btn {
          padding: 6px 10px;
          border-radius: var(--sp-radius-sm);
          border: 1px solid var(--sp-border-strong);
          background: var(--sp-surface);
          color: var(--sp-ink-secondary);
          font-size: 0.82rem;
          font-weight: 500;
        }
        .sp-imglab-btn:hover {
          border-color: var(--sp-accent);
          color: var(--sp-ink);
        }
        .sp-imglab-btn[aria-pressed="true"] {
          background: var(--sp-accent);
          border-color: var(--sp-accent);
          color: var(--sp-bg);
          font-weight: 600;
        }
        .sp-imglab-row2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }
        .sp-imglab-input,
        .sp-imglab-select {
          width: 100%;
          padding: 6px 9px;
          border-radius: var(--sp-radius-sm);
          border: 1px solid var(--sp-border-strong);
          background: var(--sp-bg);
          color: var(--sp-ink);
          font-family: var(--sp-font-mono);
          font-size: 0.84rem;
        }
        .sp-imglab-range {
          width: 100%;
          accent-color: var(--sp-accent);
        }
        .sp-imglab-check {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 0.86rem;
          color: var(--sp-ink);
          cursor: pointer;
        }
        .sp-imglab-check input {
          width: 16px;
          height: 16px;
          accent-color: var(--sp-accent);
        }
        .sp-imglab-out {
          padding: 18px 20px;
          display: grid;
          gap: 16px;
          align-content: start;
          min-width: 0;
        }
        .sp-imglab-kpis {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }
        @media (max-width: 560px) {
          .sp-imglab-kpis {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .sp-imglab-kpi {
          padding: 12px;
          border-radius: var(--sp-radius-md);
          border: 1px solid var(--sp-border);
          background: var(--sp-surface-subtle);
        }
        .sp-imglab-kpi-k {
          display: block;
          font-family: var(--sp-font-mono);
          font-size: 0.68rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: var(--sp-ink-secondary);
          margin-bottom: 4px;
        }
        .sp-imglab-kpi-v {
          display: block;
          font-family: var(--sp-font-mono);
          font-size: 1.15rem;
          font-weight: 700;
          color: var(--sp-ink);
        }
        .sp-imglab-kpi-note {
          display: block;
          font-size: 0.74rem;
          color: var(--sp-ink-secondary);
          margin-top: 3px;
        }
        .sp-imglab-math {
          padding: 10px 12px;
          border-radius: var(--sp-radius-sm);
          border: 1px solid var(--sp-border);
          background: var(--sp-code-bg);
          font-family: var(--sp-font-mono);
          font-size: 0.78rem;
          line-height: 1.55;
          color: var(--sp-ink-secondary);
          overflow-wrap: anywhere;
        }
        .sp-imglab-lints {
          list-style: none;
          margin: 0;
          padding: 0;
          display: grid;
          gap: 8px;
        }
        .sp-imglab-lint {
          padding: 9px 12px;
          border-radius: var(--sp-radius-sm);
          border: 1px solid var(--sp-border);
          border-left-width: 3px;
          font-size: 0.84rem;
          line-height: 1.45;
        }
        .sp-imglab-lint-error {
          border-left-color: var(--sp-status-failed);
          background: var(--sp-status-failed-soft);
        }
        .sp-imglab-lint-warn {
          border-left-color: var(--sp-status-degraded);
          background: var(--sp-status-degraded-soft);
        }
        .sp-imglab-lint-ok {
          border-left-color: var(--sp-status-healthy);
          background: var(--sp-status-healthy-soft);
        }
        .sp-imglab-lint strong {
          display: block;
          color: var(--sp-ink);
          margin-bottom: 2px;
        }
        .sp-imglab-codehead {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 6px;
        }
        .sp-imglab-pre {
          margin: 0;
          padding: 12px;
          border-radius: var(--sp-radius-md);
          border: 1px solid var(--sp-code-border);
          background: var(--sp-code-bg);
          color: var(--sp-ink);
          font-family: var(--sp-font-mono);
          font-size: 0.76rem;
          line-height: 1.5;
          overflow-x: auto;
        }
        .sp-imglab-status {
          margin: 0;
          font-family: var(--sp-font-mono);
          font-size: 0.74rem;
          color: var(--sp-ink-secondary);
        }
        .sp-imglab-foot {
          padding: 10px 20px;
          border-top: 1px solid var(--sp-border);
          background: var(--sp-surface-subtle);
          font-size: 0.75rem;
          color: var(--sp-ink-secondary);
        }
      `}</style>

      <div className="sp-imglab-head">
        <h3 className="sp-imglab-title" id={`${uid}-title`}>
          Responsive Variant &amp; Bandwidth Calculator
        </h3>
        <p className="sp-imglab-sub">Offline model · decimal KB/GB · pricing checked 2026-12-08</p>
      </div>

      <div className="sp-imglab-grid">
        <div className="sp-imglab-controls">
          <div className="sp-imglab-field" role="group" aria-labelledby={`${uid}-role`}>
            <span className="sp-imglab-label" id={`${uid}-role`}>Image role</span>
            <div className="sp-imglab-seg">
              <button
                type="button"
                className="sp-imglab-btn"
                aria-pressed={role === 'lcp-hero'}
                onClick={() => handleRoleChange('lcp-hero')}
              >
                LCP Hero
              </button>
              <button
                type="button"
                className="sp-imglab-btn"
                aria-pressed={role === 'below-fold-thumb'}
                onClick={() => handleRoleChange('below-fold-thumb')}
              >
                Below-fold Thumbnail
              </button>
            </div>
          </div>

          <div className="sp-imglab-field" role="group" aria-labelledby={`${uid}-fmt`}>
            <span className="sp-imglab-label" id={`${uid}-fmt`}>Format stack</span>
            <div className="sp-imglab-seg">
              <button
                type="button"
                className="sp-imglab-btn"
                aria-pressed={formatSet === 'jpeg'}
                onClick={() => setFormatSet('jpeg')}
              >
                JPEG only
              </button>
              <button
                type="button"
                className="sp-imglab-btn"
                aria-pressed={formatSet === 'webp-jpeg'}
                onClick={() => setFormatSet('webp-jpeg')}
              >
                WebP + JPEG
              </button>
              <button
                type="button"
                className="sp-imglab-btn"
                aria-pressed={formatSet === 'avif-webp-jpeg'}
                onClick={() => setFormatSet('avif-webp-jpeg')}
              >
                AVIF + WebP + JPEG
              </button>
            </div>
          </div>

          <div className="sp-imglab-row2">
            <div className="sp-imglab-field" role="group" aria-labelledby={`${uid}-dpr`}>
              <span className="sp-imglab-label" id={`${uid}-dpr`}>DPR cap</span>
              <div className="sp-imglab-seg">
                {([1, 2, 3] as const).map((dpr) => (
                  <button
                    key={dpr}
                    type="button"
                    className="sp-imglab-btn"
                    aria-pressed={dprCap === dpr}
                    onClick={() => setDprCap(dpr)}
                  >
                    {dpr}×
                  </button>
                ))}
              </div>
            </div>

            <div className="sp-imglab-field">
              <label className="sp-imglab-label" htmlFor={`${uid}-widths`}>
                Width ladder ({widthCount})
              </label>
              <input
                id={`${uid}-widths`}
                type="range"
                min={2}
                max={6}
                step={1}
                value={widthCount}
                className="sp-imglab-range"
                onChange={(e) => setWidthCount(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="sp-imglab-row2">
            <div className="sp-imglab-field">
              <label className="sp-imglab-label" htmlFor={`${uid}-skus`}>
                SKUs (ASSUMPTION:)
              </label>
              <input
                id={`${uid}-skus`}
                type="number"
                min={SKU_MIN}
                max={SKU_MAX}
                step={100}
                value={skuDraft}
                className="sp-imglab-input"
                onChange={(e) => {
                  const val = e.target.value;
                  setSkuDraft(val);
                  const parsed = Number.parseInt(val, 10);
                  if (!Number.isNaN(parsed)) {
                    setSkuCount(Math.min(SKU_MAX, Math.max(SKU_MIN, parsed)));
                  }
                }}
                onBlur={() => {
                  const next = clampInt(skuDraft, SKU_MIN, SKU_MAX, SKU_MIN);
                  setSkuCount(next);
                  setSkuDraft(String(next));
                }}
              />
            </div>
            <div className="sp-imglab-field">
              <label className="sp-imglab-label" htmlFor={`${uid}-vps`}>
                Variants / SKU (ASSUMPTION:)
              </label>
              <input
                id={`${uid}-vps`}
                type="number"
                min={VARIANTS_MIN}
                max={VARIANTS_MAX}
                step={1}
                value={variantsDraft}
                className="sp-imglab-input"
                onChange={(e) => {
                  const val = e.target.value;
                  setVariantsDraft(val);
                  const parsed = Number.parseInt(val, 10);
                  if (!Number.isNaN(parsed)) {
                    setVariantsPerSku(Math.min(VARIANTS_MAX, Math.max(VARIANTS_MIN, parsed)));
                  }
                }}
                onBlur={() => {
                  const next = clampInt(variantsDraft, VARIANTS_MIN, VARIANTS_MAX, VARIANTS_MIN);
                  setVariantsPerSku(next);
                  setVariantsDraft(String(next));
                }}
              />
            </div>
          </div>

          <div className="sp-imglab-field" role="group" aria-labelledby={`${uid}-basis`}>
            <span className="sp-imglab-label" id={`${uid}-basis`}>Master image basis</span>
            <div className="sp-imglab-seg">
              <button
                type="button"
                className="sp-imglab-btn"
                aria-pressed={masterBasis === 'sku'}
                onClick={() => setMasterBasis('sku')}
              >
                1 per SKU ({fmtInt(skuCount)})
              </button>
              <button
                type="button"
                className="sp-imglab-btn"
                aria-pressed={masterBasis === 'variant'}
                onClick={() => setMasterBasis('variant')}
              >
                1 per variant ({fmtInt(derived.catalogVariants)})
              </button>
            </div>
          </div>

          <div className="sp-imglab-row2">
            <div className="sp-imglab-field">
              <label className="sp-imglab-label" htmlFor={`${uid}-loading`}>loading</label>
              <select
                id={`${uid}-loading`}
                className="sp-imglab-select"
                value={loading}
                onChange={(e) => setLoading(e.target.value as LoadingMode)}
              >
                <option value="eager">eager</option>
                <option value="lazy">lazy</option>
              </select>
            </div>
            <div className="sp-imglab-field">
              <label className="sp-imglab-label" htmlFor={`${uid}-prio`}>fetchpriority</label>
              <select
                id={`${uid}-prio`}
                className="sp-imglab-select"
                value={fetchPriority}
                onChange={(e) => setFetchPriority(e.target.value as FetchPriority)}
              >
                <option value="high">high</option>
                <option value="auto">auto</option>
                <option value="low">low</option>
              </select>
            </div>
          </div>

          <div className="sp-imglab-row2">
            <div className="sp-imglab-field">
              <label className="sp-imglab-label" htmlFor={`${uid}-dec`}>decoding</label>
              <select
                id={`${uid}-dec`}
                className="sp-imglab-select"
                value={decoding}
                onChange={(e) => setDecoding(e.target.value as DecodingMode)}
              >
                <option value="sync">sync</option>
                <option value="async">async</option>
                <option value="auto">auto</option>
              </select>
            </div>
            <div className="sp-imglab-field">
              <label className="sp-imglab-label" htmlFor={`${uid}-qty`}>Images of role / pv</label>
              <input
                id={`${uid}-qty`}
                type="number"
                min={IMAGES_PV_MIN}
                max={IMAGES_PV_MAX}
                step={1}
                value={imagesDraft}
                className="sp-imglab-input"
                onChange={(e) => {
                  const val = e.target.value;
                  setImagesDraft(val);
                  const parsed = Number.parseInt(val, 10);
                  if (!Number.isNaN(parsed)) {
                    setImagesPerPv(Math.min(IMAGES_PV_MAX, Math.max(IMAGES_PV_MIN, parsed)));
                  }
                }}
                onBlur={() => {
                  const next = clampInt(imagesDraft, IMAGES_PV_MIN, IMAGES_PV_MAX, IMAGES_PV_MIN);
                  setImagesPerPv(next);
                  setImagesDraft(String(next));
                }}
              />
            </div>
          </div>

          <div className="sp-imglab-field" role="group" aria-labelledby={`${uid}-traffic`}>
            <span className="sp-imglab-label" id={`${uid}-traffic`}>Northloom traffic rate</span>
            <div className="sp-imglab-seg">
              <button
                type="button"
                className="sp-imglab-btn"
                aria-pressed={trafficTier === 'avg'}
                onClick={() => setTrafficTier('avg')}
              >
                Avg: 20K pv/min
              </button>
              <button
                type="button"
                className="sp-imglab-btn"
                aria-pressed={trafficTier === 'peak'}
                onClick={() => setTrafficTier('peak')}
              >
                Peak: 100K pv/min
              </button>
            </div>
          </div>

          <label className="sp-imglab-check">
            <input
              type="checkbox"
              checked={hasDimensions}
              onChange={(e) => setHasDimensions(e.target.checked)}
            />
            Include explicit <code>width</code> &amp; <code>height</code> attributes
          </label>
        </div>

        <div className="sp-imglab-out">
          <p className="sp-imglab-status" role="status" aria-live="polite" data-sp-status>
            Summary: {fmtInt(derived.totalDerivatives)} cache variants · {fmtGb(derived.totalGbPerMin)} GB/min · {fmtUsd(derived.cfColdMonthUsd)} cold-month transforms · {lintSummary}.
          </p>
          <div className="sp-imglab-kpis">
            <div className="sp-imglab-kpi">
              <span className="sp-imglab-kpi-k">Cache variants</span>
              <span className="sp-imglab-kpi-v" data-sp-variant-count>
                {fmtInt(derived.totalDerivatives)}
              </span>
              <span className="sp-imglab-kpi-note">
                {fmtInt(derived.masters)} masters × {derived.appliedWidths.length}w × {derived.formats.length} fmt
              </span>
            </div>

            <div className="sp-imglab-kpi">
              <span className="sp-imglab-kpi-k">Egress / minute</span>
              <span className="sp-imglab-kpi-v" data-sp-egress-gb>
                {fmtGb(derived.totalGbPerMin)} GB/min
              </span>
              <span className="sp-imglab-kpi-note">
                ~{derived.totalGbps.toFixed(2)} Gbps · {derived.savedPct.toFixed(0)}% vs JPEG
              </span>
            </div>

            <div className="sp-imglab-kpi">
              <span className="sp-imglab-kpi-k">Cold-month transforms</span>
              <span className="sp-imglab-kpi-v" data-sp-transform-cost>
                {fmtUsd(derived.cfColdMonthUsd)}
              </span>
              <span className="sp-imglab-kpi-note">
                Cloudflare Images list ($0.50/1K &gt; 5K)
              </span>
            </div>
          </div>

          <div className="sp-imglab-math" data-sp-math>
            <div>
              <strong>Egress math:</strong>{' '}
              {fmtInt(derived.pvPerMin)} pv/min × {derived.effectiveImagesPerPv} {derived.fetchFraction < 1 ? 'avg fetched img/pv' : 'fetched img/pv'} ({role === 'below-fold-thumb' && loading === 'lazy' ? 'ASSUMPTION: 50% lazy fetch' : '100% fetched'}) ×{' '}
              {derived.perImageKb} KB ({derived.chosenFormat.toUpperCase()}, {dprCap}× DPR, ASSUMPTION:) ÷ 1,000,000 ={' '}
              <strong>{fmtGb(derived.totalGbPerMin)} GB/min</strong>
            </div>
            <div>
              <strong>Stored total:</strong> {fmtInt(derived.masters)} originals + {fmtInt(derived.totalDerivatives)} derivatives ={' '}
              <strong>{fmtInt(derived.totalStoredObjects)} objects</strong>
            </div>
          </div>

          <ul className="sp-imglab-lints" data-sp-lint-list>
            {derived.lints.map((item) => (
              <li key={item.id} className={`sp-imglab-lint sp-imglab-lint-${item.level}`} data-sp-lint-id={item.id}>
                <strong>{item.title}</strong>
                <span>{item.detail}</span>
              </li>
            ))}
          </ul>

          <div>
            <div className="sp-imglab-codehead">
              <span className="sp-imglab-label">Generated markup</span>
              <button
                type="button"
                className="sp-imglab-btn"
                onClick={handleCopy}
                aria-label="Copy generated HTML snippet"
              >
                {copied ? 'Copied' : 'Copy markup'}
              </button>
            </div>
            <pre
              className="sp-imglab-pre"
              data-sp-markup
              tabIndex={0}
              role="region"
              aria-label="Generated HTML snippet"
            >
              <code>{derived.markup}</code>
            </pre>
          </div>
        </div>
      </div>

      <div className="sp-imglab-foot">
        <strong>ASSUMPTION:</strong> Byte weights (hero: JPEG 160 KB / WebP 115 KB / AVIF 80 KB; thumb: JPEG 28 KB / WebP 20 KB / AVIF 14 KB at 2× DPR baseline),
        100K peak pv/min (5× avg), 20K SKUs / 100K variants, and 50% lazy fetch ratio are illustrative design-frame values—benchmark on your own image corpus.
        Cloudflare Images pricing from official docs (updated 2026-12-08).
      </div>
    </section>
  );
}
