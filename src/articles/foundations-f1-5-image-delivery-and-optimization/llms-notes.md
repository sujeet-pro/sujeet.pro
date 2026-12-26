# Notes for LLM consumers: Image delivery and optimization

## Scope

Self-contained foundations guide covering the four-stage web image pipeline (format, responsive sizing, loading priority, decoding), layout stability (CLS), metadata/EXIF/PII stripping, transform pipeline build-vs-buy, CDN cache keys (`Vary: Accept`), arbitrary-resize DoS protection, and Northloom PDP/PLP per-minute egress calculations. Includes the offline React island `components/ImagePipelineLab.tsx` (`data-sp-image-lab`).

## Key decisions and takeaways

- **LCP vs rest inversion:** Exactly one LCP candidate gets `loading="eager"`, `fetchpriority="high"`, and (typically) `decoding="sync"`. Below-the-fold images take `loading="lazy"`, `fetchpriority="auto"`, and `decoding="async"`. Never lazy-load the LCP image.
- **Layout stability:** Set explicit `width`/`height` on `<img>` (maps to presentational hint `aspect-ratio: auto w / h`) or CSS `aspect-ratio` when intrinsic dimensions are unknown.
- **Formats (browser support checked `2026-12-22`):**
  - AVIF (AOM v1.2.0, Oct 2025): `96.58%` full (+0.02% partial); best photographic compression-per-byte subject to content/quality/effort and higher encode/decode CPU.
  - WebP (RFC 9649, Nov 2024): `97.22%` full (+0.08% partial); fast encode/decode, 8-bit only, no progressive scan.
  - JPEG XL: `62.53%` full (+15.2% partial; Chrome 155+, Firefox 158+, Safari 17.0+ partial); keep fallbacks until uniform across all major engines including Edge.
  - Animated GIFs: replace with muted looping `<video>` (WebM + MP4) or animated WebP/AVIF.
- **Responsive sizing:** Always pair `srcset` width descriptors (`w`) with `sizes` (missing defaults to `100vw`). `sizes="auto"` is valid only alongside `loading="lazy"` and explicit dimensions/CSS width. Cap DPR at `2×` for catalog photography.
- **Metadata/PII:** Sharp v0.35.6 strips EXIF/XMP/IPTC/ICC metadata by default and converts to sRGB, but defaults `autoOrient` to `false`; enable `autoOrient: true` (or `.rotate()`) before stripping EXIF so rotated phone photos do not ship sideways. Sharp `avif()` defaults to `quality: 50` and `chromaSubsampling: '4:4:4'`.
- **Transform pipeline for Northloom:** Store originals in external object storage and use on-demand transforms (`Images Transformed`: `$0.50 / 1,000` unique transforms/mo after `5,000` free, Cloudflare docs updated `2026-12-08`) with allowlisted widths and HMAC-SHA256 signed URLs rather than hosted per-delivery pricing (`Images Delivered`: `$1 / 100K` delivered = `$43,200/mo` at `4.32B` monthly deliveries).

## Verified vs assumed

| Kind | Status | Details |
| :--- | :--- | :--- |
| RFC 9649 (WebP), AOM AVIF v1.2.0, WHATWG HTML, RFC 9110/9111 | Verified `2026-12-22` | Primary specs cited inline |
| Browser support (`avif`, `webp`, `jpegxl`, `loading="lazy"`) | Verified `2026-12-22` | Raw `caniuse` feature JSON |
| Sharp v0.35.6 defaults (`avif`, `webp`, `jpeg`, `keepMetadata`, `autoOrient`, `limitInputPixels=268402689`) | Verified `2026-12-22` | Official Sharp docs |
| Cloudflare Images pricing & URL format; AWS DIT Lambda (6 MB) vs ECS (100 MB); AWS Lambda GB-s list price | Verified `2026-12-22` | Cloudflare docs updated `2026-12-08` / `2026-12-10`; AWS docs |
| `display: none` skipped by Chrome/Safari/Firefox; Chrome lazy thresholds (`1250px` 4G / `2500px` 3G) | Verified `2026-12-22` | `web.dev` updated `2024-08-13` |
| Northloom peak `100K pv/min`, `20K SKUs`, `100K variants`, byte weights (hero JPEG 160 / WebP 115 / AVIF 80 KB; thumb JPEG 28 / WebP 20 / AVIF 14 KB), `50%` lazy fetch share, `2.0 MB` masters, `85 KB` avg derivatives, alert thresholds | `ASSUMPTION:` | Design-frame calculations in decimal KB/GB; not measured production outcomes |

## How to cite

- Cite `https://sujeet.pro/foundations-f1-5-image-delivery-and-optimization/`.
- For limits, browser support percentages, or vendor pricing, cite the primary source URLs listed in References along with their verification date (`2026-12-22`).
- Never cite Northloom design-frame byte weights or egress totals as measured benchmarks.

`pricingChecked`: `2026-12-22` (Cloudflare Images page updated `2026-12-08`) · article version `2`.
